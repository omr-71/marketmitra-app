import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { crops } from "@/lib/crops";
import { geocodePlace } from "@/lib/geocode";
import { aggregateMarketPrices, fetchAgmarknetHistory } from "@/lib/market-providers.server";
import {
  dispatchNotificationUnchecked,
  NotificationDiagnosticError,
  type DispatchData,
} from "@/lib/notification.server";
import {
  buildDefaultIntelligencePreference,
  collectKeysetPages,
  comparableMarketMovements,
  fetchValidatedWeatherForecast,
  forEachIsolatedUser,
  formatMorningSummaryNotification,
  isDailySummaryWindow,
  isValidRealMarketRecord,
  normalizeNotificationLang,
  selectDailySummaryCrops,
  type MorningMarketSummaryItem,
  type WeatherForecastDay,
  type WeatherForecastResult,
} from "@/lib/notification-intelligence-policy";

type IntelligenceJob = "daily_summary" | "market_monitor" | "weather_monitor";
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
  const { error } = await supabaseAdmin.from("notification_intelligence_events").upsert({
    user_id: userId,
    event_type: eventType,
    event_key: eventKey,
    observation,
  }, { onConflict: "user_id,event_type,event_key", ignoreDuplicates: true });
  if (error) throw new Error("Notification intelligence event could not be recorded.");
}

async function sendDataNotification(userId: string, data: DispatchData) {
  return dispatchNotificationUnchecked({ ...data, userId });
}

async function marketCropRecord(profile: IntelligenceProfile, preference: IntelligencePreference, cropId: string) {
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
    url.searchParams.set("daily", "temperature_2m_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max");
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
  geocodeCache: Map<string, Promise<{ latitude: number; longitude: number } | null>>,
): Promise<{ latitude: number; longitude: number } | null> {
  const latitude = profile.latitude ?? Number.NaN;
  const longitude = profile.longitude ?? Number.NaN;
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return { latitude, longitude };
  }
  const state = String(preference.preferred_state || profile.state || "").trim();
  const district = String(preference.preferred_district || profile.district || "").trim();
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
  const weatherCache = new Map<string, Promise<WeatherForecastResult>>();
  const geocodeCache = new Map<string, Promise<{ latitude: number; longitude: number } | null>>();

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

  await forEachIsolatedUser(users, async (user) => {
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

    const preferredCropIds = selectDailySummaryCrops(preference.selected_crops, user.profile.saved_crops, 4);
    const hasLocation = Boolean(
      String(preference.preferred_state || user.profile.state || "").trim(),
    );
    const cropIds = preferredCropIds.length > 0
      ? preferredCropIds
      : hasLocation
        ? [...FALLBACK_DAILY_STAPLE_CROPS]
        : [];
    const coords = await resolveCoordsForUser(user.profile, preference, geocodeCache);

    const [marketResults, weatherResult] = await Promise.all([
      Promise.all(cropIds.map((cropId) => getCachedMarketRecord(user.profile, preference, cropId))),
      coords ? fetchDailyWeatherForCoords(coords.latitude, coords.longitude, weatherCache) : Promise.resolve(null),
    ]);

    const lang = normalizeNotificationLang(user.profile.language);
    const today = istDate();
    const marketItems: MorningMarketSummaryItem[] = [];
    for (const data of marketResults) {
      if (!data?.records.length) continue;
      const validRecords = data.records.filter(isValidRealMarketRecord);
      const sorted = [...validRecords].sort((a, b) => b.date.localeCompare(a.date));
      const record = sorted[0];
      if (!record) continue;
      freshness.push(record.date);
      const previous = sorted.find(
        (candidate) =>
          candidate.date < record.date &&
          candidate.market.trim().toLowerCase() === record.market.trim().toLowerCase() &&
          candidate.modalPrice > 0,
      );
      const changePercent = previous
        ? ((record.modalPrice - previous.modalPrice) / previous.modalPrice) * 100
        : null;
      marketItems.push({
        cropName: data.crop.name[lang] || data.crop.commodity,
        modalPrice: record.modalPrice,
        market: record.market,
        date: record.date,
        changePercent,
      });
    }

    let weatherForecast: WeatherForecastDay | null = null;
    if (weatherResult) {
      if (weatherResult.ok) {
        freshness.push(weatherResult.forecast.date);
        weatherForecast = weatherResult.forecast;
      } else {
        addCount(providerFailures, weatherResult.reason);
      }
    }

    if (!marketItems.length && !weatherForecast) {
      addCount(skipReasons, hasLocation || coords ? "no_verified_market_or_weather_data" : "missing_location_and_crops");
      return;
    }

    const formatted = formatMorningSummaryNotification({
      lang,
      fullName: user.profile.full_name ?? null,
      marketItems,
      weather: weatherForecast,
      today,
    });

    const eventKey = today;
    await recordEvent(user.id, "daily_summary", eventKey, {
      crops: formatted.marketLines,
      weather: formatted.weatherLine,
    });

    const hasMarket = marketItems.length > 0;
    const result = await sendDataNotification(user.id, {
      category: hasMarket ? "market" : preference.weather_alerts ? "weather" : "general",
      title: formatted.title,
      body: formatted.body,
      url: hasMarket ? "/markets" : "/weather",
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
  }, (error) => {
    const code = classifyProcessingError(error);
    addCount(processingFailures, code);
    addCount(failureReasons, code);
    failedDeliveries += 1;
  });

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

async function runMarketAlerts(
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
  const processingFailures: Record<string, number> = {};

  await forEachIsolatedUser(users, async (user) => {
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
    const cropIds = selectDailySummaryCrops(preference.selected_crops, user.profile.saved_crops, 5);
    const state = String(preference.preferred_state || user.profile.state || "").trim();
    const district = String(preference.preferred_district || user.profile.district || "").trim();
    const market = String(preference.preferred_market || "").trim();
    if (!cropIds.length || !state || !district) {
      addCount(skipReasons, "missing_crops_or_district");
      return;
    }
    eligibleUsers += 1;
    const threshold = Number(preference.price_threshold_percent ?? 10);
    let userMatchedMovements = 0;
    for (const cropId of cropIds) {
      const crop = crops.find((item) => item.id === cropId);
      if (!crop) continue;
      const history = await fetchAgmarknetHistory({
        commodity: crop.commodity,
        state,
        district,
        market: market || undefined,
      });
      for (const { current, previous } of comparableMarketMovements(history, market || undefined)) {
        freshness.push(current.date);
        const change = ((current.modalPrice - previous.modalPrice) / previous.modalPrice) * 100;
        if (Math.abs(change) < threshold) continue;
        userMatchedMovements += 1;
        const direction = change >= 0 ? "increased" : "decreased";
        const eventKey = [
          crop.commodity,
          current.commodity,
          current.variety ?? "",
          current.grade ?? "",
          current.state,
          current.district,
          current.market,
          previous.date,
          current.date,
          current.modalPrice,
        ].join(":");
        await recordEvent(user.id, "market_movement", eventKey, {
          crop: crop.commodity,
          commodity: current.commodity,
          variety: current.variety,
          grade: current.grade,
          market: current.market,
          previousPrice: previous.modalPrice,
          currentPrice: current.modalPrice,
          changePercent: Number(change.toFixed(2)),
          previousDate: previous.date,
          currentDate: current.date,
          source: current.source,
        });
        const result = await sendDataNotification(user.id, {
          category: "market",
          title: `Price Alert: ${crop.commodity} ${direction}`,
          body: `${crop.commodity} at ${current.market} ${direction} ${Math.abs(change).toFixed(1)}%, from ₹${previous.modalPrice} on ${previous.date} to ₹${current.modalPrice} on ${current.date}. Source: ${current.source}.`,
          url: `/markets?crop=${encodeURIComponent(cropId)}&market=${encodeURIComponent(current.market)}`,
          dedupeKey: `market-alert:${eventKey}`,
        });
        generated += 1;
        accepted += result.accepted;
        eligibleDevices += result.eligibleDevices;
        attemptedSends += result.attemptedSends;
        mergeCounts(skipReasons, result.skipReasons);
        mergeCounts(failureReasons, result.failureReasons);
        if (result.status === "delivery_error") failedDeliveries += 1;
      }
    }
    if (userMatchedMovements === 0) {
      addCount(skipReasons, "no_threshold_price_movement");
    }
  }, (error) => {
    const code = classifyProcessingError(error);
    addCount(processingFailures, code);
    addCount(failureReasons, code);
    failedDeliveries += 1;
  });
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
  const geocodeCache = new Map<string, Promise<{ latitude: number; longitude: number } | null>>();

  await forEachIsolatedUser(users, async (user) => {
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
    const parsed = await fetchDailyWeatherForCoords(coords.latitude, coords.longitude, weatherCache);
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
  }, (error) => {
    const code = classifyProcessingError(error);
    addCount(processingFailures, code);
    addCount(failureReasons, code);
    failedDeliveries += 1;
  });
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

export async function runNotificationIntelligence(jobType: IntelligenceJob, options: JobOptions = {}) {
  const preferences = await collectKeysetPages<IntelligencePreference>(async (afterUserId, pageSize) => {
    let usersQuery = supabaseAdmin
      .from("notification_preferences")
      .select("user_id,enabled,daily_summary_enabled,crop_alerts_enabled,weather_alerts,weather_intelligence_enabled,market_updates,summary_time,price_threshold_percent,selected_crops,preferred_state,preferred_district,preferred_market,quiet_hours_enabled,quiet_from,quiet_to")
      .order("user_id", { ascending: true })
      .limit(pageSize);
    if (afterUserId) usersQuery = usersQuery.gt("user_id", afterUserId);
    if (options.testUserId) usersQuery = usersQuery.eq("user_id", options.testUserId);
    const { data, error } = await usersQuery;
    if (error) throw new Error("Notification preferences could not be loaded.");
    return data ?? [];
  }, PREFERENCES_PAGE_SIZE);

  // Also include users who registered an active Android FCM device even if their
  // notification_preferences row has not been created yet (matches dispatch default-enabled behavior).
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
  const result: IntelligenceJobResult = jobType === "daily_summary"
    ? await runDailySummaries(users, options)
    : jobType === "market_monitor"
      ? await runMarketAlerts(users, options)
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
