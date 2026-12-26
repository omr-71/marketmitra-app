import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { crops } from "@/lib/crops";
import { geocodePlace } from "@/lib/geocode";
import { locateMarketSync } from "@/lib/market-geo";
import {
  aggregateMarketPrices,
  fetchAgmarknetHistory,
  readRollingMarketRecordsFromDb,
  type PriceRecord,
} from "@/lib/market-providers.server";
import { ANDROID_CHANNEL_IDS } from "@/lib/notification-delivery-policy";
import {
  dispatchNotificationUnchecked,
  NotificationDiagnosticError,
  type DispatchData,
} from "@/lib/notification.server";
import {
  buildDefaultIntelligencePreference,
  collectKeysetPages,
  evaluateIntradayPriceMoves,
  fetchValidatedWeatherForecast,
  forEachIsolatedUser,
  formatIntradayPriceMoveNotification,
  formatMorningSummaryNotification,
  INTRADAY_MIN_ABS_MOVE_RS,
  INTRADAY_MIN_PCT_MOVE,
  isDailySummaryWindow,
  isIntradayMarketWindow,
  isOutlierModalPrice,
  isValidRealMarketRecord,
  LOCAL_RADIUS_KM,
  normalizeMandiKey,
  normalizeNotificationLang,
  selectDailySummaryCrops,
  type IntradayMoveCandidate,
  type MorningMarketRunnerUp,
  type MorningMarketSummaryItem,
  type PriceAlertLogEntry,
  type WeatherForecastResult,
} from "@/lib/notification-intelligence-policy";
import { isCurrentMarketDate } from "@/lib/market-freshness";
import { roadDistanceKm, type Coords } from "@/lib/transport";

export type IntelligenceJob =
  "daily_summary" | "market_monitor" | "weather_monitor" | "intraday_price_alerts";

type JobOptions = { testUserId?: string; forceWindow?: boolean };

type IntelligencePreference = {
  user_id: string;
  enabled?: boolean;
  daily_summary_enabled: boolean;
  crop_alerts_enabled: boolean;
  weather_alerts: boolean;
  weather_intelligence_enabled: boolean;
  market_updates: boolean;
  selected_crops: string[] | null;
  preferred_state: string | null;
  preferred_district: string | null;
  preferred_market: string | null;
  price_threshold_percent: number;
  quiet_hours_enabled: boolean;
  quiet_from: string | null;
  quiet_to: string | null;
};

type IntelligenceProfile = {
  id: string;
  state: string | null;
  district: string | null;
  saved_crops: string[] | null;
  latitude: number | null;
  longitude: number | null;
  language?: string | null;
  full_name?: string | null;
};

type IntelligenceUser = {
  id: string;
  profile: IntelligenceProfile;
  preference: IntelligencePreference;
};

type IntelligenceJobResult = {
  generated: number;
  accepted: number;
  eligibleUsers: number;
  eligibleDevices: number;
  attemptedSends: number;
  failedDeliveries: number;
  freshness: Array<string | null>;
  skippedOutsideWindow?: boolean;
  istTime?: string;
  skippedQuietHours?: number;
  skipReasons: Record<string, number>;
  failureReasons: Record<string, number>;
  providerFailures?: Record<string, number>;
  processingFailures?: Record<string, number>;
  usersMissingProfile?: number;
};

const PREFERENCES_PAGE_SIZE = 500;
const FALLBACK_DAILY_STAPLE_CROPS = ["onion", "tomato", "wheat"] as const;
const PRICE_ALERT_CHANNEL_ID = ANDROID_CHANNEL_IDS.priceAlerts;

function addCount(bucket: Record<string, number>, key: string, amount = 1) {
  if (!amount) return;
  bucket[key] = (bucket[key] ?? 0) + amount;
}

function mergeCounts(target: Record<string, number>, source?: Record<string, number>) {
  if (!source) return;
  for (const [key, count] of Object.entries(source)) {
    if (count > 0) addCount(target, key, count);
  }
}

function classifyProcessingError(error: unknown): string {
  if (error instanceof NotificationDiagnosticError) {
    const stage = error.details?.stage ? `:${error.details.stage}` : "";
    return `${error.code.toLowerCase()}${stage}`;
  }
  if (error instanceof Error) {
    if (/AGMARKNET_API_KEY/i.test(error.message)) return "agmarknet_key_missing";
    if (/intelligence event/i.test(error.message)) return "event_record_error";
  }
  return "user_processing_error";
}

function istDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function istMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

function withinQuietHours(now: string, from?: string, to?: string) {
  if (!from || !to) return false;
  const [hour = 0, minute = 0] = now.split(":").map(Number);
  const value = hour * 60 + minute;
  const [fromHour = 0, fromMinute = 0] = from.split(":").map(Number);
  const [toHour = 0, toMinute = 0] = to.split(":").map(Number);
  const start = fromHour * 60 + fromMinute;
  const end = toHour * 60 + toMinute;
  return start <= end ? value >= start && value < end : value >= start || value < end;
}

function hhmm(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function userInQuietHours(preference: IntelligencePreference) {
  if (!preference.quiet_hours_enabled) return false;
  const from = (preference.quiet_from ?? "").slice(0, 5);
  const to = (preference.quiet_to ?? "").slice(0, 5);
  if (!from || !to) return false;
  return withinQuietHours(hhmm(istMinutes()), from, to);
}

async function recordEvent(userId: string, eventType: string, eventKey: string, observation: Json) {
  const { error } = await supabaseAdmin.from("notification_intelligence_events").upsert(
    {
      user_id: userId,
      event_type: eventType,
      event_key: eventKey,
      observation,
    },
    { onConflict: "user_id,event_type,event_key", ignoreDuplicates: true },
  );
  if (error) throw new Error("Notification intelligence event could not be recorded.");
}

async function sendDataNotification(userId: string, data: DispatchData) {
  return dispatchNotificationUnchecked({ ...data, userId });
}

function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .* does not exist|could not find the table/i.test(error.message ?? "")
  );
}

async function loadRecentPriceAlertLogs(
  userId: string,
  daysBack = 7,
): Promise<{ logs: PriceAlertLogEntry[]; tableMissing: boolean }> {
  const sinceIso = new Date(Date.now() - daysBack * 86_400_000).toISOString();
  try {
    const { data, error } = await (
      supabaseAdmin.from("price_alert_log" as never) as unknown as {
        select: (cols: string) => {
          eq: (
            c: string,
            v: string,
          ) => {
            gte: (
              c: string,
              v: string,
            ) => {
              order: (
                c: string,
                opts: { ascending: boolean },
              ) => {
                limit: (n: number) => Promise<{
                  data: PriceAlertLogEntry[] | null;
                  error: { code?: string; message?: string } | null;
                }>;
              };
            };
          };
        };
      }
    )
      .select("crop,mandi,price_date,last_alerted_modal,sent_at")
      .eq("user_id", userId)
      .gte("sent_at", sinceIso)
      .order("sent_at", { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingTableError(error)) {
        return { logs: [], tableMissing: true };
      }
      console.warn("[notifications] price_alert_log read failed", error.message);
      return { logs: [], tableMissing: false };
    }
    return { logs: data ?? [], tableMissing: false };
  } catch {
    return { logs: [], tableMissing: false };
  }
}

async function persistPriceAlertLogs(
  userId: string,
  notificationId: string | null,
  moves: Array<{
    cropId: string;
    mandiKey: string;
    marketDisplay: string;
    date: string;
    currentModal: number;
    previousModal: number;
    deltaRs: number;
    deltaPct: number;
  }>,
): Promise<{ ok: boolean; tableMissing: boolean }> {
  if (moves.length === 0) return { ok: true, tableMissing: false };
  const nowIso = new Date().toISOString();
  const payload = moves.map((m) => ({
    user_id: userId,
    crop: m.cropId,
    mandi: m.mandiKey,
    market_display: m.marketDisplay,
    price_date: m.date,
    last_alerted_modal: Math.round(m.currentModal),
    previous_modal: Math.round(m.previousModal),
    delta_rs: Math.round(m.deltaRs),
    delta_pct: Number(m.deltaPct.toFixed(2)),
    notification_id: notificationId,
    sent_at: nowIso,
  }));

  try {
    const { error } = await (
      supabaseAdmin.from("price_alert_log" as never) as unknown as {
        upsert: (
          rows: Record<string, unknown>[],
          opts: { onConflict: string; ignoreDuplicates: boolean },
        ) => Promise<{ error: { code?: string; message?: string } | null }>;
      }
    ).upsert(payload, {
      onConflict: "user_id,crop,mandi,price_date,last_alerted_modal",
      ignoreDuplicates: true,
    });

    if (error) {
      if (isMissingTableError(error)) {
        return { ok: false, tableMissing: true };
      }
      console.warn("[notifications] price_alert_log write failed", error.message);
      return { ok: false, tableMissing: false };
    }
    return { ok: true, tableMissing: false };
  } catch {
    return { ok: false, tableMissing: false };
  }
}

function estimateDistanceKm(
  userCoords: Coords | null,
  record: Pick<PriceRecord, "market" | "district" | "state">,
): number | null {
  if (!userCoords) return null;
  const mandiCoords = locateMarketSync(record.market, record.district, record.state);
  if (!mandiCoords) return null;
  return roadDistanceKm(userCoords, mandiCoords);
}

async function marketCropRecord(
  profile: IntelligenceProfile,
  preference: IntelligencePreference,
  cropId: string,
) {
  const crop = crops.find((item) => item.id === cropId);
  const state = String(preference.preferred_state || profile.state || "").trim();
  const district = String(preference.preferred_district || profile.district || "").trim();
  const market = String(preference.preferred_market || "").trim();
  if (!crop || !state) return null;
  const result = await aggregateMarketPrices({
    commodity: crop.commodity,
    state,
    district: district || undefined,
    market: market || undefined,
  });
  return { crop, records: result.records, latestDate: result.latestDate, source: result.source };
}

async function fetchFreshCropRecordsForIntraday(
  profile: IntelligenceProfile,
  preference: IntelligencePreference,
  cropId: string,
) {
  const crop = crops.find((item) => item.id === cropId);
  const state = String(preference.preferred_state || profile.state || "").trim();
  const district = String(preference.preferred_district || profile.district || "").trim();
  const market = String(preference.preferred_market || "").trim();
  if (!crop || !state) return null;

  const [aggregated, dbRecent, history] = await Promise.all([
    aggregateMarketPrices({
      commodity: crop.commodity,
      state,
      district: district || undefined,
      market: market || undefined,
    }).catch(() => null),
    readRollingMarketRecordsFromDb(crop.commodity, {
      state,
      district: district || undefined,
      market: market || undefined,
      lookbackDays: 4,
    }).catch(() => [] as PriceRecord[]),
    district
      ? fetchAgmarknetHistory({
          commodity: crop.commodity,
          state,
          district,
          market: market || undefined,
        }).catch(() => [] as PriceRecord[])
      : Promise.resolve([] as PriceRecord[]),
  ]);

  const merged: PriceRecord[] = [];
  if (aggregated?.records?.length) merged.push(...aggregated.records);
  if (dbRecent.length) merged.push(...dbRecent);
  if (history.length) merged.push(...history);
  return { crop, records: merged };
}

async function fetchDailyWeatherForCoords(
  latitude: number,
  longitude: number,
  cache: Map<string, Promise<WeatherForecastResult>>,
): Promise<WeatherForecastResult> {
  const key = `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
  let pending = cache.get(key);
  if (!pending) {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set(
      "daily",
      "temperature_2m_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
    );
    url.searchParams.set("timezone", "Asia/Kolkata");
    url.searchParams.set("forecast_days", "2");
    pending = fetchValidatedWeatherForecast(url);
    cache.set(key, pending);
  }
  return pending;
}

async function resolveCoordsForUser(
  profile: IntelligenceProfile,
  preference: IntelligencePreference,
  geocodeCache: Map<string, Promise<Coords | null>>,
): Promise<Coords | null> {
  const latitude = profile.latitude ?? Number.NaN;
  const longitude = profile.longitude ?? Number.NaN;
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return { latitude, longitude };
  }
  const state = String(preference.preferred_state || profile.state || "").trim();
  const district = String(preference.preferred_district || profile.district || "").trim();
  if (district) {
    const syncCoords = locateMarketSync(district, district, state);
    if (syncCoords) return syncCoords;
  }
  if (!state && !district) return null;
  const key = `${state.toLowerCase()}|${district.toLowerCase()}`;
  let pending = geocodeCache.get(key);
  if (!pending) {
    pending = geocodePlace({
      ...(district ? { district } : {}),
      ...(state ? { state } : {}),
    })
      .then((hit) => (hit ? { latitude: hit.latitude, longitude: hit.longitude } : null))
      .catch(() => null);
    geocodeCache.set(key, pending);
  }
  return pending;
}

function selectBestLocalCropRecords(
  records: PriceRecord[],
  userCoords: Coords | null,
  preferredMarket: string,
): {
  top: PriceRecord;
  previous: PriceRecord | null;
  distanceKm: number | null;
  runnerUps: MorningMarketRunnerUp[];
} | null {
  const valid = records.filter(isValidRealMarketRecord);
  if (!valid.length) return null;

  const withDist = valid
    .map((r) => ({ record: r, distanceKm: estimateDistanceKm(userCoords, r) }))
    .filter((item) => item.distanceKm === null || item.distanceKm <= LOCAL_RADIUS_KM);
  if (!withDist.length) return null;

  // Group by normalized mandi to keep the latest row + previous close per mandi
  const byMandi = new Map<string, Array<{ record: PriceRecord; distanceKm: number | null }>>();
  for (const entry of withDist) {
    const key = normalizeMandiKey(entry.record.market);
    if (!key) continue;
    const list = byMandi.get(key) ?? [];
    list.push(entry);
    byMandi.set(key, list);
  }

  const latestEntries: Array<{
    mandiKey: string;
    record: PriceRecord;
    previous: PriceRecord | null;
    distanceKm: number | null;
  }> = [];

  for (const [mandiKey, list] of byMandi.entries()) {
    list.sort((a, b) => b.record.date.localeCompare(a.record.date));
    const latest = list[0]!;
    const prev =
      list.find(
        (candidate) =>
          candidate.record.date < latest.record.date && candidate.record.modalPrice > 0,
      )?.record ?? null;
    latestEntries.push({
      mandiKey,
      record: latest.record,
      previous: prev,
      distanceKm: latest.distanceKm,
    });
  }

  if (!latestEntries.length) return null;

  // Outlier quarantine against local belt median modal
  const allModals = latestEntries.map((e) => e.record.modalPrice);
  const cleanEntries = latestEntries.filter(
    (e) => !isOutlierModalPrice(e.record.modalPrice, allModals, e.previous?.modalPrice ?? null),
  );
  if (!cleanEntries.length) return null;

  const preferredKey = normalizeMandiKey(preferredMarket);
  cleanEntries.sort((a, b) => {
    const aPref = preferredKey && a.mandiKey === preferredKey ? 1 : 0;
    const bPref = preferredKey && b.mandiKey === preferredKey ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    // Prefer freshest date first, then highest modal price (best rate for farmer)
    if (a.record.date !== b.record.date) return b.record.date.localeCompare(a.record.date);
    return b.record.modalPrice - a.record.modalPrice;
  });

  const winner = cleanEntries[0]!;
  const runnerUps: MorningMarketRunnerUp[] = cleanEntries.slice(1, 3).map((e) => ({
    market: e.record.market,
    modalPrice: e.record.modalPrice,
    distanceKm: e.distanceKm,
  }));

  return {
    top: winner.record,
    previous: winner.previous,
    distanceKm: winner.distanceKm,
    runnerUps,
  };
}

/**
 * Morning digest notification: ZERO weather, ZERO "Good morning" greeting, ZERO robotic filler.
 * Schedule / trigger window (06:00–12:00 IST, Vercel cron 30 1 * * *) is completely unchanged.
 */
async function runDailySummaries(
  users: IntelligenceUser[],
  options: JobOptions = {},
): Promise<IntelligenceJobResult> {
  let generated = 0;
  let accepted = 0;
  let eligibleUsers = 0;
  let eligibleDevices = 0;
  let attemptedSends = 0;
  let failedDeliveries = 0;
  let skippedQuietHours = 0;
  const freshness: Array<string | null> = [];
  const skipReasons: Record<string, number> = {};
  const failureReasons: Record<string, number> = {};
  const providerFailures: Record<string, number> = {};
  const processingFailures: Record<string, number> = {};
  const istTime = hhmm(istMinutes());

  if (!options.testUserId && !options.forceWindow && !isDailySummaryWindow()) {
    addCount(skipReasons, "outside_daily_summary_window", users.length || 1);
    return {
      generated,
      accepted,
      eligibleUsers,
      eligibleDevices,
      attemptedSends,
      failedDeliveries,
      freshness,
      skippedOutsideWindow: true,
      istTime,
      skippedQuietHours,
      skipReasons,
      failureReasons,
      providerFailures,
      processingFailures,
    };
  }

  const marketCache = new Map<string, ReturnType<typeof marketCropRecord>>();
  const geocodeCache = new Map<string, Promise<Coords | null>>();

  const getCachedMarketRecord = (
    profile: IntelligenceProfile,
    preference: IntelligencePreference,
    cropId: string,
  ) => {
    const state = String(preference.preferred_state || profile.state || "").trim();
    const district = String(preference.preferred_district || profile.district || "").trim();
    const market = String(preference.preferred_market || "").trim();
    const cacheKey = `${cropId}|${state.toLowerCase()}|${district.toLowerCase()}|${market.toLowerCase()}`;
    let pending = marketCache.get(cacheKey);
    if (!pending) {
      pending = marketCropRecord(profile, preference, cropId).catch(() => {
        addCount(providerFailures, "market_fetch_error");
        return null;
      });
      marketCache.set(cacheKey, pending);
    }
    return pending;
  };

  await forEachIsolatedUser(
    users,
    async (user) => {
      const preference = user.preference;
      if (preference.enabled === false) {
        addCount(skipReasons, "notifications_disabled");
        return;
      }
      if (preference.daily_summary_enabled !== true) {
        addCount(skipReasons, "daily_summary_disabled");
        return;
      }
      if (!options.testUserId && !options.forceWindow && userInQuietHours(preference)) {
        skippedQuietHours += 1;
        addCount(skipReasons, "quiet_hours");
        return;
      }
      eligibleUsers += 1;

      const preferredCropIds = selectDailySummaryCrops(
        preference.selected_crops,
        user.profile.saved_crops,
        4,
      );
      const hasLocation = Boolean(
        String(preference.preferred_state || user.profile.state || "").trim(),
      );
      const cropIds =
        preferredCropIds.length > 0
          ? preferredCropIds
          : hasLocation
            ? [...FALLBACK_DAILY_STAPLE_CROPS]
            : [];

      if (!cropIds.length || !hasLocation) {
        addCount(skipReasons, "missing_location_and_crops");
        return;
      }

      const [userCoords, marketResults] = await Promise.all([
        resolveCoordsForUser(user.profile, preference, geocodeCache),
        Promise.all(
          cropIds.map((cropId) => getCachedMarketRecord(user.profile, preference, cropId)),
        ),
      ]);

      const lang = normalizeNotificationLang(user.profile.language);
      const today = istDate();
      const preferredMarket = String(preference.preferred_market || "").trim();

      const marketItems: MorningMarketSummaryItem[] = [];
      let topCropId: string | null = null;
      let topMarketRaw = "";
      let topRunnerUps: MorningMarketRunnerUp[] = [];

      for (const data of marketResults) {
        if (!data?.records.length) continue;
        const selected = selectBestLocalCropRecords(data.records, userCoords, preferredMarket);
        if (!selected) continue;

        freshness.push(selected.top.date);
        const changePercent = selected.previous
          ? ((selected.top.modalPrice - selected.previous.modalPrice) /
              selected.previous.modalPrice) *
            100
          : null;

        if (!topCropId) {
          topCropId = data.crop.id;
          topMarketRaw = selected.top.market;
          topRunnerUps = selected.runnerUps;
        }

        marketItems.push({
          cropId: data.crop.id,
          cropName: data.crop.name[lang] || data.crop.commodity,
          modalPrice: selected.top.modalPrice,
          previousModalPrice: selected.previous?.modalPrice ?? null,
          market: selected.top.market,
          date: selected.top.date,
          changePercent,
          distanceKm: selected.distanceKm,
        });
      }

      if (!marketItems.length) {
        addCount(skipReasons, "no_verified_market_data");
        return;
      }

      const formatted = formatMorningSummaryNotification({
        lang,
        marketItems,
        runnerUps: topRunnerUps,
        today,
      });
      if (!formatted) {
        addCount(skipReasons, "no_valid_formatted_morning_payload");
        return;
      }

      const eventKey = today;
      await recordEvent(user.id, "daily_summary", eventKey, {
        crops: formatted.marketLines,
        title: formatted.title,
        expanded_body: formatted.expandedBody,
      });

      const deepLinkUrl = topCropId
        ? `/markets?crop=${encodeURIComponent(topCropId)}&market=${encodeURIComponent(topMarketRaw)}`
        : "/markets";

      // Keeps exact existing morning channel (no channelId override).
      const result = await sendDataNotification(user.id, {
        category: "market",
        title: formatted.title,
        body: formatted.body,
        expandedBody: formatted.expandedBody,
        url: deepLinkUrl,
        dedupeKey: `daily-summary:${today}`,
        userId: user.id,
      });
      generated += 1;
      accepted += result.accepted;
      eligibleDevices += result.eligibleDevices;
      attemptedSends += result.attemptedSends;
      mergeCounts(skipReasons, result.skipReasons);
      mergeCounts(failureReasons, result.failureReasons);
      if (result.status === "delivery_error") failedDeliveries += 1;
    },
    (error) => {
      const code = classifyProcessingError(error);
      addCount(processingFailures, code);
      addCount(failureReasons, code);
      failedDeliveries += 1;
    },
  );

  return {
    generated,
    accepted,
    eligibleUsers,
    eligibleDevices,
    attemptedSends,
    failedDeliveries,
    freshness,
    skippedOutsideWindow: false,
    istTime,
    skippedQuietHours,
    skipReasons,
    failureReasons,
    providerFailures,
    processingFailures,
  };
}

function buildCandidatesFromRecords(
  cropId: string,
  cropName: string,
  records: PriceRecord[],
  userCoords: Coords | null,
  now: Date,
): IntradayMoveCandidate[] {
  const byMandi = new Map<string, PriceRecord[]>();
  for (const r of records) {
    if (!isValidRealMarketRecord(r)) continue;
    const mandiKey = normalizeMandiKey(r.market);
    if (!mandiKey) continue;
    const list = byMandi.get(mandiKey) ?? [];
    list.push(r);
    byMandi.set(mandiKey, list);
  }

  const candidates: IntradayMoveCandidate[] = [];
  for (const list of byMandi.values()) {
    // Sort newest date first, then freshest fetchedAt
    list.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.fetchedAt ?? "").localeCompare(a.fetchedAt ?? "");
    });
    const current = list[0]!;
    if (!isCurrentMarketDate(current.date, now)) continue;
    const previous = list.find(
      (r) => r.date < current.date && Number.isFinite(r.modalPrice) && r.modalPrice > 0,
    );
    const distanceKm = estimateDistanceKm(userCoords, current);
    candidates.push({
      cropId,
      cropName,
      market: current.market,
      district: current.district,
      state: current.state,
      date: current.date,
      modalPrice: current.modalPrice,
      previousModalPrice: previous?.modalPrice ?? null,
      previousDate: previous?.date ?? null,
      distanceKm,
      providerId: current.providerId,
      source: current.source,
    });
  }
  return candidates;
}

/**
 * Automated intraday price-move watcher (runs every 30 min during 08:30–18:30 IST, Mon–Sat).
 * - Deduplicates via `price_alert_log` (never duplicates exact crop+mandi+date+modal).
 * - Quarantines outliers (> 1.75x or < 0.45x belt median/baseline).
 * - Batches 2+ moves in the same sweep into one clean push notification.
 * - Routes to dedicated Android channel `price_alerts` ("Price Moves").
 */
async function runPriceMoveWatcher(
  users: IntelligenceUser[],
  options: JobOptions & { enforceIntradayWindow: boolean },
): Promise<IntelligenceJobResult> {
  let generated = 0;
  let accepted = 0;
  let eligibleUsers = 0;
  let eligibleDevices = 0;
  let attemptedSends = 0;
  let failedDeliveries = 0;
  let skippedQuietHours = 0;
  const freshness: Array<string | null> = [];
  const skipReasons: Record<string, number> = {};
  const failureReasons: Record<string, number> = {};
  const providerFailures: Record<string, number> = {};
  const processingFailures: Record<string, number> = {};
  const now = new Date();
  const istTime = hhmm(istMinutes(now));

  if (
    options.enforceIntradayWindow &&
    !options.testUserId &&
    !options.forceWindow &&
    !isIntradayMarketWindow(now)
  ) {
    addCount(skipReasons, "outside_intraday_market_window", users.length || 1);
    return {
      generated,
      accepted,
      eligibleUsers,
      eligibleDevices,
      attemptedSends,
      failedDeliveries,
      freshness,
      skippedOutsideWindow: true,
      istTime,
      skippedQuietHours,
      skipReasons,
      failureReasons,
      providerFailures,
      processingFailures,
    };
  }

  const cropCache = new Map<string, ReturnType<typeof fetchFreshCropRecordsForIntraday>>();
  const geocodeCache = new Map<string, Promise<Coords | null>>();

  const getCachedCropRecords = (
    profile: IntelligenceProfile,
    preference: IntelligencePreference,
    cropId: string,
  ) => {
    const state = String(preference.preferred_state || profile.state || "").trim();
    const district = String(preference.preferred_district || profile.district || "").trim();
    const market = String(preference.preferred_market || "").trim();
    const cacheKey = `${cropId}|${state.toLowerCase()}|${district.toLowerCase()}|${market.toLowerCase()}`;
    let pending = cropCache.get(cacheKey);
    if (!pending) {
      pending = fetchFreshCropRecordsForIntraday(profile, preference, cropId).catch(() => {
        addCount(providerFailures, "market_fetch_error");
        return null;
      });
      cropCache.set(cacheKey, pending);
    }
    return pending;
  };

  await forEachIsolatedUser(
    users,
    async (user) => {
      const preference = user.preference;
      if (preference.enabled === false) {
        addCount(skipReasons, "notifications_disabled");
        return;
      }
      if (preference.crop_alerts_enabled !== true || preference.market_updates !== true) {
        addCount(skipReasons, "market_alerts_disabled");
        return;
      }
      if (!options.testUserId && !options.forceWindow && userInQuietHours(preference)) {
        skippedQuietHours += 1;
        addCount(skipReasons, "quiet_hours");
        return;
      }

      const cropIds = selectDailySummaryCrops(
        preference.selected_crops,
        user.profile.saved_crops,
        5,
      );
      const state = String(preference.preferred_state || user.profile.state || "").trim();
      const district = String(preference.preferred_district || user.profile.district || "").trim();
      if (!cropIds.length || !state) {
        addCount(skipReasons, "missing_crops_or_state");
        return;
      }

      eligibleUsers += 1;
      const lang = normalizeNotificationLang(user.profile.language);

      const [userCoords, cropResults, logState] = await Promise.all([
        resolveCoordsForUser(user.profile, preference, geocodeCache),
        Promise.all(
          cropIds.map((cropId) => getCachedCropRecords(user.profile, preference, cropId)),
        ),
        loadRecentPriceAlertLogs(user.id, 7),
      ]);

      if (logState.tableMissing) {
        addCount(providerFailures, "price_alert_log_table_missing");
      }

      const candidates: IntradayMoveCandidate[] = [];
      for (const entry of cropResults) {
        if (!entry?.records.length) continue;
        const built = buildCandidatesFromRecords(
          entry.crop.id,
          entry.crop.name[lang] || entry.crop.commodity,
          entry.records,
          userCoords,
          now,
        );
        for (const c of built) freshness.push(c.date);
        candidates.push(...built);
      }

      const evaluation = evaluateIntradayPriceMoves({
        lang,
        candidates,
        priorLogs: logState.logs,
        now,
        minAbsMoveRs: INTRADAY_MIN_ABS_MOVE_RS,
        minPctMove: INTRADAY_MIN_PCT_MOVE,
      });

      if (evaluation.quarantined > 0)
        addCount(skipReasons, "outlier_quarantined", evaluation.quarantined);
      if (evaluation.skippedBelowThreshold > 0) {
        addCount(skipReasons, "below_move_threshold", evaluation.skippedBelowThreshold);
      }
      if (evaluation.skippedDuplicate > 0) {
        addCount(skipReasons, "duplicate_price_alert", evaluation.skippedDuplicate);
      }
      if (evaluation.skippedCooldown > 0) {
        addCount(skipReasons, "crop_cooldown_active", evaluation.skippedCooldown);
      }
      if (evaluation.skippedStale > 0) {
        addCount(skipReasons, "stale_market_date", evaluation.skippedStale);
      }
      if (evaluation.skippedOutOfRadius > 0) {
        addCount(skipReasons, "outside_local_radius", evaluation.skippedOutOfRadius);
      }

      if (evaluation.moves.length === 0) {
        addCount(skipReasons, "no_threshold_price_movement");
        return;
      }

      const formatted = formatIntradayPriceMoveNotification({
        lang,
        district: district || null,
        moves: evaluation.moves,
      });
      if (!formatted) return;

      const batchKey = evaluation.moves
        .map((m) => `${m.cropId}:${m.mandiKey}:${m.date}:${m.currentModal}`)
        .sort()
        .join("|");
      const dedupeKey = `intraday-move:${batchKey}`.slice(0, 155);

      await recordEvent(user.id, "intraday_price_move", batchKey.slice(0, 240), {
        moves: evaluation.moves.map((m) => ({
          crop: m.cropId,
          market: m.marketDisplay,
          previousPrice: m.previousModal,
          currentPrice: m.currentModal,
          deltaRs: m.deltaRs,
          deltaPct: m.deltaPct,
          date: m.date,
        })),
      });

      const result = await sendDataNotification(user.id, {
        category: "market",
        title: formatted.title,
        body: formatted.body,
        expandedBody: formatted.expandedBody,
        channelId: PRICE_ALERT_CHANNEL_ID,
        url: formatted.url,
        dedupeKey,
      });

      if (result.accepted > 0 || result.status === "accepted") {
        await persistPriceAlertLogs(
          user.id,
          "historyId" in result ? (result.historyId ?? null) : null,
          evaluation.moves,
        );
      }

      generated += 1;
      accepted += result.accepted;
      eligibleDevices += result.eligibleDevices;
      attemptedSends += result.attemptedSends;
      mergeCounts(skipReasons, result.skipReasons);
      mergeCounts(failureReasons, result.failureReasons);
      if (result.status === "delivery_error") failedDeliveries += 1;
    },
    (error) => {
      const code = classifyProcessingError(error);
      addCount(processingFailures, code);
      addCount(failureReasons, code);
      failedDeliveries += 1;
    },
  );

  return {
    generated,
    accepted,
    eligibleUsers,
    eligibleDevices,
    attemptedSends,
    failedDeliveries,
    freshness,
    skippedOutsideWindow: false,
    istTime,
    skippedQuietHours,
    skipReasons,
    failureReasons,
    providerFailures,
    processingFailures,
  };
}

async function runWeatherAlerts(
  users: IntelligenceUser[],
  options: JobOptions = {},
): Promise<IntelligenceJobResult> {
  let generated = 0;
  let accepted = 0;
  let eligibleUsers = 0;
  let eligibleDevices = 0;
  let attemptedSends = 0;
  let failedDeliveries = 0;
  let skippedQuietHours = 0;
  const freshness: string[] = [];
  const skipReasons: Record<string, number> = {};
  const failureReasons: Record<string, number> = {};
  const providerFailures: Record<string, number> = {};
  const processingFailures: Record<string, number> = {};
  const weatherCache = new Map<string, Promise<WeatherForecastResult>>();
  const geocodeCache = new Map<string, Promise<Coords | null>>();

  await forEachIsolatedUser(
    users,
    async (user) => {
      const preference = user.preference;
      if (preference.enabled === false) {
        addCount(skipReasons, "notifications_disabled");
        return;
      }
      if (preference.weather_alerts !== true || preference.weather_intelligence_enabled !== true) {
        addCount(skipReasons, "weather_alerts_disabled");
        return;
      }
      if (!options.testUserId && !options.forceWindow && userInQuietHours(preference)) {
        skippedQuietHours += 1;
        addCount(skipReasons, "quiet_hours");
        return;
      }
      const coords = await resolveCoordsForUser(user.profile, preference, geocodeCache);
      if (!coords) {
        addCount(skipReasons, "missing_coordinates");
        return;
      }
      eligibleUsers += 1;
      const parsed = await fetchDailyWeatherForCoords(
        coords.latitude,
        coords.longitude,
        weatherCache,
      );
      if (!parsed.ok) {
        addCount(providerFailures, parsed.reason);
        addCount(skipReasons, `weather_${parsed.reason}`);
        return;
      }
      const {
        date,
        precipitationProbabilityMax: rain,
        precipitationSum: rainMm,
        windSpeedMax: wind,
        temperatureMax: high,
      } = parsed.forecast;
      freshness.push(date);
      const alerts: Array<{ type: string; message: string }> = [];
      if (rain >= 70 && rainMm >= 20) {
        alerts.push({
          type: "heavy_rain",
          message: `Heavy rainfall is forecast: ${rain}% probability and ${rainMm.toFixed(1)} mm possible for ${date}.`,
        });
      }
      if (wind >= 40) {
        alerts.push({
          type: "strong_wind",
          message: `Strong winds up to ${wind.toFixed(0)} km/h are forecast for ${date}.`,
        });
      }
      if (high >= 40) {
        alerts.push({
          type: "extreme_heat",
          message: `High temperature of ${high.toFixed(0)}°C is forecast for ${date}.`,
        });
      }
      if (!alerts.length) {
        addCount(skipReasons, "no_severe_weather_threshold");
        return;
      }
      for (const alert of alerts) {
        const eventKey = `${date}:${alert.type}`;
        await recordEvent(user.id, "weather_alert", eventKey, {
          date,
          source: "Open-Meteo",
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
        const result = await sendDataNotification(user.id, {
          category: "weather",
          title: "Weather Alert",
          body: alert.message,
          url: "/weather",
          dedupeKey: `weather-alert:${eventKey}`,
        });
        generated += 1;
        accepted += result.accepted;
        eligibleDevices += result.eligibleDevices;
        attemptedSends += result.attemptedSends;
        mergeCounts(skipReasons, result.skipReasons);
        mergeCounts(failureReasons, result.failureReasons);
        if (result.status === "delivery_error") failedDeliveries += 1;
      }
    },
    (error) => {
      const code = classifyProcessingError(error);
      addCount(processingFailures, code);
      addCount(failureReasons, code);
      failedDeliveries += 1;
    },
  );
  return {
    generated,
    accepted,
    eligibleUsers,
    eligibleDevices,
    attemptedSends,
    failedDeliveries,
    freshness,
    skippedQuietHours,
    skipReasons,
    failureReasons,
    providerFailures,
    processingFailures,
  };
}

export async function runNotificationIntelligence(
  jobType: IntelligenceJob,
  options: JobOptions = {},
) {
  const preferences = await collectKeysetPages<IntelligencePreference>(
    async (afterUserId, pageSize) => {
      let usersQuery = supabaseAdmin
        .from("notification_preferences")
        .select(
          "user_id,enabled,daily_summary_enabled,crop_alerts_enabled,weather_alerts,weather_intelligence_enabled,market_updates,summary_time,price_threshold_percent,selected_crops,preferred_state,preferred_district,preferred_market,quiet_hours_enabled,quiet_from,quiet_to",
        )
        .order("user_id", { ascending: true })
        .limit(pageSize);
      if (afterUserId) usersQuery = usersQuery.gt("user_id", afterUserId);
      if (options.testUserId) usersQuery = usersQuery.eq("user_id", options.testUserId);
      const { data, error } = await usersQuery;
      if (error) throw new Error("Notification preferences could not be loaded.");
      return data ?? [];
    },
    PREFERENCES_PAGE_SIZE,
  );

  // Include users with an active Android FCM device even if notification_preferences row is missing.
  const prefUserIds = new Set(preferences.map((item) => item.user_id));
  let activeDevicesQuery = supabaseAdmin
    .from("notification_devices")
    .select("user_id")
    .eq("provider", "fcm")
    .eq("disabled", false)
    .not("fcm_token", "is", null)
    .not("user_id", "is", null);
  if (options.testUserId) activeDevicesQuery = activeDevicesQuery.eq("user_id", options.testUserId);
  const { data: activeDevices, error: activeDevicesError } = await activeDevicesQuery;
  if (activeDevicesError) throw new Error("Active notification devices could not be loaded.");

  const deviceOnlyUserIds = new Set<string>();
  for (const row of activeDevices ?? []) {
    if (row.user_id && !prefUserIds.has(row.user_id)) {
      deviceOnlyUserIds.add(row.user_id);
    }
  }
  const allPreferences: IntelligencePreference[] = [
    ...preferences,
    ...[...deviceOnlyUserIds].map((userId) => buildDefaultIntelligencePreference(userId)),
  ];

  const userIds = allPreferences.map((item) => item.user_id);
  const profileMap = new Map<string, IntelligenceProfile>();
  for (let offset = 0; offset < userIds.length; offset += 100) {
    const profileIds = userIds.slice(offset, offset + 100);
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id,state,district,saved_crops,latitude,longitude,language,full_name")
      .in("id", profileIds);
    if (profilesError) throw new Error("Notification profiles could not be loaded.");
    for (const profile of profiles ?? []) profileMap.set(profile.id, profile);
  }
  let usersMissingProfile = 0;
  const users = allPreferences.flatMap((preference) => {
    const profile = profileMap.get(preference.user_id);
    if (!profile) {
      usersMissingProfile += 1;
      return [];
    }
    return [{ id: preference.user_id, profile, preference }];
  });

  const result: IntelligenceJobResult =
    jobType === "daily_summary"
      ? await runDailySummaries(users, options)
      : jobType === "intraday_price_alerts"
        ? await runPriceMoveWatcher(users, { ...options, enforceIntradayWindow: true })
        : jobType === "market_monitor"
          ? await runPriceMoveWatcher(users, { ...options, enforceIntradayWindow: false })
          : await runWeatherAlerts(users, options);

  return {
    jobType,
    matchedUsers: allPreferences.length,
    usersFromPreferences: preferences.length,
    usersFromActiveDevicesWithoutPrefs: deviceOnlyUserIds.size,
    usersEvaluated: users.length,
    usersMissingProfile,
    ...result,
  };
}
