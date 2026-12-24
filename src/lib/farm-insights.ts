import type { Lang } from "./crops";
import type { HourlyForecast, WeatherDay, WeatherResult } from "./weather.functions";
import { formatIstHour, formatIstTime, formatIstWeekday, istDate } from "./format";

type Ok = Extract<WeatherResult, { ok: true }>;

/* ============================================================================
   1. UNIFIED CONDITION LABELS (Shared by Home, /weather, and notifications)
   ============================================================================ */

export function conditionLabel(code: number | null, lang: Lang = "en"): string {
  if (code === null) {
    return lang === "mr"
      ? "माहिती उपलब्ध नाही"
      : lang === "hi"
        ? "जानकारी उपलब्ध नहीं"
        : "Unavailable";
  }
  if (code === 0) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Clear sky";
  if (code === 1)
    return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Mainly clear";
  if (code === 2)
    return lang === "mr" ? "अंशतः ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
  if (code === 3) return lang === "mr" ? "ढगाळ" : lang === "hi" ? "घने बादल" : "Overcast";
  if (code <= 48) return lang === "mr" ? "धुके" : lang === "hi" ? "कोहरा" : "Fog";
  if (code <= 57) return lang === "mr" ? "रिमझिम पाऊस" : lang === "hi" ? "बूंदाबांदी" : "Drizzle";
  if (code <= 67) return lang === "mr" ? "पाऊस" : lang === "hi" ? "बारिश" : "Rain";
  if (code <= 77) return lang === "mr" ? "बर्फवृष्टी" : lang === "hi" ? "बर्फ़बारी" : "Snow";
  if (code <= 82) return lang === "mr" ? "पावसाच्या सरी" : lang === "hi" ? "बौछारें" : "Showers";
  if (code <= 86)
    return lang === "mr" ? "बर्फाच्या सरी" : lang === "hi" ? "बर्फ़बारी" : "Snow showers";
  return lang === "mr" ? "वादळी पाऊस" : lang === "hi" ? "आँधी-तूफ़ान" : "Thunderstorm";
}

/**
 * Compact condition label for Home quick tile — uses the EXACT same condition wording
 * as `conditionLabel` for WMO codes so Home and /weather never contradict ("Cloudy" vs "Overcast").
 */
export function shortConditionLabel(code: number | null, lang: Lang = "en"): string {
  if (code === null) return lang === "mr" ? "हवामान" : lang === "hi" ? "मौसम" : "Weather";
  if (code <= 1) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Clear sky";
  if (code === 2)
    return lang === "mr" ? "अंशतः ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
  if (code === 3) return lang === "mr" ? "ढगाळ" : lang === "hi" ? "घने बादल" : "Overcast";
  return conditionLabel(code, lang);
}

/* ============================================================================
   2. UNIFIED WIND, PRESSURE, UV & FUNGAL RISK CLASSIFIERS
   ============================================================================ */

export type WindClassification = {
  label: string;
  tone: "emerald" | "amber" | "red";
  avoidSpray: boolean;
};

/**
 * Single shared Beaufort / agri wind scale used for BOTH sustained wind AND gusts
 * so gusts can never display a calmer label than a slower sustained wind.
 */
export function classifyWindSpeed(
  kmh: number | null | undefined,
  lang: Lang = "en",
): WindClassification {
  if (kmh == null || !Number.isFinite(kmh)) {
    return {
      label: lang === "mr" ? "—" : lang === "hi" ? "—" : "—",
      tone: "emerald",
      avoidSpray: false,
    };
  }
  if (kmh < 6) {
    return {
      label: lang === "mr" ? "शांत" : lang === "hi" ? "शांत" : "Calm",
      tone: "emerald",
      avoidSpray: false,
    };
  }
  if (kmh <= 11) {
    return {
      label: lang === "mr" ? "मंद वारा" : lang === "hi" ? "हल्की हवा" : "Light",
      tone: "emerald",
      avoidSpray: false,
    };
  }
  if (kmh <= 19) {
    return {
      label: lang === "mr" ? "हलकी झुळूक" : lang === "hi" ? "धीमी तेज़" : "Gentle",
      tone: "emerald",
      avoidSpray: false,
    };
  }
  if (kmh <= 29) {
    return {
      label: lang === "mr" ? "मध्यम वारा" : lang === "hi" ? "मध्यम हवा" : "Moderate",
      tone: "amber",
      avoidSpray: true,
    };
  }
  if (kmh <= 39) {
    return {
      label:
        lang === "mr"
          ? "जोराचा — फवारणी टाळा"
          : lang === "hi"
            ? "तेज़ — छिड़काव रोकें"
            : "Strong · avoid spray",
      tone: "red",
      avoidSpray: true,
    };
  }
  return {
    label: lang === "mr" ? "वादळी वारा" : lang === "hi" ? "तेज़ आँधी" : "High wind",
    tone: "red",
    avoidSpray: true,
  };
}

export function compassDirection(deg: number | null | undefined, lang: Lang = "en"): string {
  if (deg == null || !Number.isFinite(deg)) return "";
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  const dirs: Record<Lang, readonly string[]> = {
    en: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
    mr: ["उत्तर", "ईशान्य", "पूर्व", "आग्नेय", "दक्षिण", "नैऋत्य", "पश्चिम", "वायव्य"],
    hi: ["उत्तर", "उ-पू", "पूर्व", "द-पू", "दक्षिण", "द-प", "पश्चिम", "उ-प"],
  };
  return dirs[lang][idx] ?? "N";
}

export function uvLabel(
  uv: number | null,
  lang: Lang = "en",
  isDay: boolean | null = true,
): string {
  if (isDay === false) {
    return lang === "mr" ? "नाही (रात्र)" : lang === "hi" ? "शून्य (रात)" : "None (Night)";
  }
  if (uv === null) {
    return lang === "mr" ? "उपलब्ध नाही" : lang === "hi" ? "उपलब्ध नहीं" : "Unavailable";
  }
  if (uv < 1) return lang === "mr" ? "किमान" : lang === "hi" ? "न्यूनतम" : "Minimal";
  if (uv < 3) return lang === "mr" ? "कमी" : lang === "hi" ? "कम" : "Low";
  if (uv < 6) return lang === "mr" ? "मध्यम" : lang === "hi" ? "मध्यम" : "Moderate";
  if (uv < 8) return lang === "mr" ? "जास्त" : lang === "hi" ? "तेज़" : "High";
  if (uv < 11) return lang === "mr" ? "खूप जास्त" : lang === "hi" ? "बहुत तेज़" : "Very high";
  return lang === "mr" ? "अति तीव्र" : lang === "hi" ? "बेहद तेज़" : "Extreme";
}

export type PressureAssessment = {
  label: string;
  trendArrow: "" | "↑" | "↓";
  isUnsettled: boolean;
  tone: "emerald" | "amber";
};

/** Evaluates Mean Sea-Level Pressure (`pressure_msl`, hPa) + 6h delta — never false-alarms on Deccan elevation. */
export function classifySeaLevelPressure(
  mslHpa: number | null,
  delta6h: number | null | undefined,
  lang: Lang = "en",
): PressureAssessment {
  if (mslHpa === null) {
    return { label: "—", trendArrow: "", isUnsettled: false, tone: "emerald" };
  }
  const rapidDrop = delta6h != null && delta6h <= -4;
  const lowMsl = mslHpa < 1005;
  const trendArrow: "" | "↑" | "↓" =
    delta6h != null && delta6h >= 2 ? "↑" : delta6h != null && delta6h <= -2 ? "↓" : "";

  if (lowMsl || rapidDrop) {
    return {
      label:
        lang === "mr"
          ? "कमी · हवामान बदलू शकते"
          : lang === "hi"
            ? "कम · मौसम बदल सकता है"
            : "Low · unsettled",
      trendArrow,
      isUnsettled: true,
      tone: "amber",
    };
  }
  if (mslHpa >= 1020) {
    return {
      label:
        lang === "mr"
          ? "जास्त · स्थिर हवामान"
          : lang === "hi"
            ? "उच्च · स्थिर मौसम"
            : "High · stable",
      trendArrow,
      isUnsettled: false,
      tone: "emerald",
    };
  }
  return {
    label:
      lang === "mr" ? "सामान्य · स्थिर" : lang === "hi" ? "सामान्य · स्थिर" : "Normal · steady",
    trendArrow,
    isUnsettled: false,
    tone: "emerald",
  };
}

export type FungalRiskAssessment = {
  level: "low" | "moderate" | "high";
  label: string;
  tone: "emerald" | "amber" | "red";
};

export function assessFungalRisk(
  tempC: number | null,
  dewPointC: number | null | undefined,
  humidity: number | null,
  lang: Lang = "en",
): FungalRiskAssessment {
  const spread = tempC !== null && dewPointC != null ? tempC - dewPointC : null;
  if ((spread !== null && spread <= 2.5) || (humidity !== null && humidity >= 85)) {
    return {
      level: "high",
      label:
        lang === "mr" ? "जास्त बुरशी धोका" : lang === "hi" ? "अधिक फफूंद खतरा" : "High fungal risk",
      tone: "red",
    };
  }
  if ((spread !== null && spread <= 5.5) || (humidity !== null && humidity >= 72)) {
    return {
      level: "moderate",
      label:
        lang === "mr" ? "मध्यम दव/बुरशी" : lang === "hi" ? "मध्यम ओस/फफूंद" : "Moderate dew risk",
      tone: "amber",
    };
  }
  return {
    level: "low",
    label: lang === "mr" ? "कमी बुरशी धोका" : lang === "hi" ? "कम फफूंद खतरा" : "Low fungal risk",
    tone: "emerald",
  };
}

/* ============================================================================
   3. HOURLY SPRAY SAFETY & TIME-AWARE NEXT OPTIMAL WINDOW
   ============================================================================ */

export type SpraySafety = "good" | "caution" | "avoid" | "night";

/**
 * Single source of truth for Today's High / Low temperatures shared by BOTH
 * the Weather Hero card (`H / L`) AND the `Today` forecast row so they ALWAYS
 * match identically on first paint with zero stale jump.
 */
export function getHeroHighLow(data: Ok): { high: number | null; low: number | null } {
  const today = data.days[0];
  if (today && today.max !== null && today.min !== null) {
    return { high: Math.round(today.max), low: Math.round(today.min) };
  }
  const todayDate = (today?.date || data.observedAt || "").slice(0, 10);
  const matchingHours = data.hourly.filter(
    (h) => (!todayDate || h.time.slice(0, 10) === todayDate) && Number.isFinite(h.temperature),
  );
  const temps = matchingHours.map((h) => Math.round(h.temperature));
  if (temps.length === 0) {
    return {
      high: today?.max != null ? Math.round(today.max) : null,
      low: today?.min != null ? Math.round(today.min) : null,
    };
  }
  return {
    high: today?.max != null ? Math.round(today.max) : Math.max(...temps),
    low: today?.min != null ? Math.round(today.min) : Math.min(...temps),
  };
}

/**
 * Single source of truth for hourly spray suitability across both the Spray tile and
 * the 24h `Wind & Spray` timeline:
 * - Night (`isDay === false`): muted `night` (NEVER green `good`)
 * - Wind >= 18 km/h, gusts > 24 km/h, or rain >= 20%: red `avoid`
 * - Hot/high-UV midday (temp >= 30°C or UV >= 6), wind 12–17, gusts 19–24, rain >= 15%, or RH >= 85%: amber `caution`
 * - Calm (<= 11 km/h), dry, mild daylight hours only: emerald `good`
 */
export function evaluateHourSprayStatus(hour: HourlyForecast): SpraySafety {
  if (hour.isDay === false) {
    return "night";
  }
  const wind = hour.wind ?? 0;
  const gust = hour.windGust ?? wind;
  const rain = hour.rainChance ?? 0;
  const temp = hour.temperature;
  const uv = hour.uvIndex ?? null;
  const hum = hour.humidity ?? 50;

  if (wind >= 18 || gust > 24 || rain >= 20) {
    return "avoid";
  }
  if (
    temp >= 30 ||
    (uv !== null && uv >= 6) ||
    wind >= 12 ||
    gust >= 19 ||
    rain >= 15 ||
    hum >= 85
  ) {
    return "caution";
  }
  return "good";
}

function sameIstDay(isoA: string, isoB: string): boolean {
  return isoA.slice(0, 10) === isoB.slice(0, 10);
}

/**
 * Finds the next upcoming daylight optimal spraying/field window from live hourly data.
 * Uses the exact same contiguous green `good` hourly slots shown in `Wind & Spray`
 * and formats both start & end with `formatIstHour` so time formats never mix.
 */
export function findNextOptimalSprayWindow(
  data: Ok,
  lang: Lang = "en",
): { label: string; shortLabel: string; isTomorrow: boolean } | null {
  const todayDate = (data.observedAt || data.days[0]?.date || "").slice(0, 10);
  const syncedHourly = data.hourly.map((h, i) =>
    i === 0
      ? {
          ...h,
          isDay: data.current.isDay !== null ? data.current.isDay : h.isDay,
          wind: data.current.wind !== null ? data.current.wind : (h.wind ?? null),
          windGust: data.current.windGust !== null ? data.current.windGust : (h.windGust ?? null),
        }
      : h,
  );

  const daylightHours = syncedHourly
    .map((h, idx) => ({ h, idx, safety: evaluateHourSprayStatus(h) }))
    .filter((entry) => entry.h.isDay === true);

  if (daylightHours.length === 0) return null;

  const findFirstFullRun = (allowed: Set<SpraySafety>) => {
    let best: typeof daylightHours = [];
    let current: typeof daylightHours = [];
    for (const item of daylightHours) {
      if (allowed.has(item.safety)) {
        if (current.length === 0 || item.idx === current[current.length - 1]!.idx + 1) {
          current.push(item);
        } else {
          // Return the earliest usable 2h+ contiguous run once it completes (never truncate mid-run!)
          if (current.length >= 2) return current;
          if (current.length > best.length) best = current;
          current = [item];
        }
      } else {
        if (current.length >= 2) return current;
        if (current.length > best.length) best = current;
        current = [];
      }
    }
    if (current.length >= 2) return current;
    if (current.length > best.length) best = current;
    return best;
  };

  let run = findFirstFullRun(new Set<SpraySafety>(["good"]));
  if (run.length === 0) {
    run = findFirstFullRun(new Set<SpraySafety>(["good", "caution"]));
  }
  if (run.length === 0) return null;

  const first = run[0]!.h;
  const last = run[run.length - 1]!.h;
  const isTomorrow = Boolean(todayDate) && !sameIstDay(first.time, todayDate);

  const dayWord = isTomorrow
    ? lang === "mr"
      ? "उद्या"
      : lang === "hi"
        ? "कल"
        : "Tomorrow"
    : lang === "mr"
      ? "आज"
      : lang === "hi"
        ? "आज"
        : "Today";

  const shortDayWord = isTomorrow
    ? lang === "mr"
      ? "उद्या"
      : lang === "hi"
        ? "कल"
        : "tomorrow"
    : lang === "mr"
      ? "आज"
      : lang === "hi"
        ? "आज"
        : "today";

  const startStr = formatIstHour(first.time, lang);
  // If single hour, show start to start+1h using formatIstHour; if multi-hour, show first–last green slot cleanly
  const endStr =
    run.length === 1
      ? formatIstHour(new Date(istDate(first.time).getTime() + 3600_000).toISOString(), lang)
      : formatIstHour(last.time, lang);

  return {
    label: `${dayWord} · ${startStr} – ${endStr}`,
    shortLabel: lang === "en" ? `${startStr} ${shortDayWord}` : `${shortDayWord} ${startStr}`,
    isTomorrow,
  };
}

/** Backward-compatible time-aware farming window helper. */
export function bestFarmingWindow(data: Ok, lang: Lang = "en") {
  const nextWin = findNextOptimalSprayWindow(data, lang);
  if (nextWin) {
    return {
      window: nextWin.label,
      reason:
        lang === "mr"
          ? "मंद वारा, कमी पावसाचा धोका आणि आल्हाददायक तापमान — फवारणी व शेती कामासाठी सर्वोत्तम वेळ."
          : lang === "hi"
            ? "हल्की हवा, बारिश का कम खतरा और सही तापमान — छिड़काव और खेत के काम का सबसे अच्छा समय।"
            : "Light wind, low rain risk, and comfortable temperature — best upcoming window for spraying and field work.",
    };
  }
  if (!data.sunrise || !data.sunset) return null;
  const refSunrise =
    data.current.isDay === false && data.nextSunrise ? data.nextSunrise : data.sunrise;
  const sunrise = istDate(refSunrise);
  const isTom = data.current.isDay === false;
  const prefix = isTom
    ? lang === "mr"
      ? "उद्या · "
      : lang === "hi"
        ? "कल · "
        : "Tomorrow · "
    : "";
  const fmt = (d: Date, addHours: number) =>
    formatIstTime(new Date(d.getTime() + addHours * 3600_000), lang);
  return {
    window: `${prefix}${fmt(sunrise, 0.5)} – ${fmt(sunrise, 4)}`,
    reason:
      lang === "mr"
        ? "सकाळी लवकर तापमान व वारा शांत असतो."
        : lang === "hi"
          ? "सुबह जल्दी तापमान और हवा शांत रहती है।"
          : "Cooler temperatures and calmer winds in the morning.",
  };
}

/* ============================================================================
   4. "FARM ACTION NOW" 3-TILE READINESS ENGINE (Spray · Irrigate · Harvest/Dry)
   ============================================================================ */

export type ReadinessTone = "emerald" | "amber" | "red";

export type FarmActionTile = {
  id: "spray" | "irrigate" | "harvest";
  title: string;
  status: string;
  tone: ReadinessTone;
  subline: string;
  detail: string;
  bestWindow?: string;
};

export function computeFarmReadiness(data: Ok, lang: Lang = "en"): FarmActionTile[] {
  const cur = data.current;
  const next6h = data.hourly.slice(0, 6);
  const next24hRainMm = data.days[0]?.rainMm ?? 0;
  const next48hRainMm = (data.days[0]?.rainMm ?? 0) + (data.days[1]?.rainMm ?? 0);
  const next48hMaxRainProb = Math.max(data.days[0]?.rainChance ?? 0, data.days[1]?.rainChance ?? 0);
  const rainNext6hProb = Math.max(cur.rainChance ?? 0, ...next6h.map((h) => h.rainChance ?? 0));
  const wind = cur.wind ?? 0;
  const gust = cur.windGust ?? wind;
  const temp = cur.temperature;
  const uvNow = cur.uvIndex ?? 0;
  const hum = cur.humidity ?? 50;
  const maxTempToday = data.days[0]?.max ?? temp;
  const et0 = cur.et0Today ?? data.days[0]?.et0Mm ?? null;
  const fungal = assessFungalRisk(temp, cur.dewPoint, hum, lang);
  const nextSprayWin = findNextOptimalSprayWindow(data, lang);

  // 1. SPRAY
  let sprayStatus: string;
  let sprayTone: ReadinessTone;
  let sprayDetail: string;

  if (rainNext6hProb >= 20 || (cur.precipitation ?? 0) > 0) {
    sprayStatus = lang === "mr" ? "टाळा" : lang === "hi" ? "टालें" : "Avoid";
    sprayTone = "red";
    sprayDetail =
      lang === "mr"
        ? "पुढील काही तासांत पावसाची शक्यता आहे — औषध वाहून जाऊ शकते."
        : lang === "hi"
          ? "अगले कुछ घंटों में बारिश के आसार हैं — दवा धुल सकती है।"
          : "Rain is possible in the next few hours and can wash off sprays.";
  } else if (wind > 18 || gust > 24) {
    sprayStatus = lang === "mr" ? "टाळा" : lang === "hi" ? "टालें" : "Avoid";
    sprayTone = "red";
    sprayDetail =
      lang === "mr"
        ? `वारा जोरात आहे (${wind} km/h, झोत ${gust} km/h) — औषध दुसरीकडे उडू शकते.`
        : lang === "hi"
          ? `हवा तेज़ है (${wind} km/h, झोंके ${gust} km/h) — दवा उड़ने का खतरा है।`
          : `Winds are strong (${wind} km/h, gusts ${gust} km/h) and will drift spray off crop.`;
  } else if (cur.isDay === false) {
    sprayStatus = lang === "mr" ? "थांबा" : lang === "hi" ? "रुकें" : "Wait";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? "रात्री फवारणी करू नका — उद्या सकाळी उजेडल्यावर शांत वाऱ्यात फवारणी करा."
        : lang === "hi"
          ? "रात में छिड़काव न करें — कल सुबह रोशनी में शांत हवा के समय करें।"
          : "Wait until morning daylight for safe, even spraying.";
  } else if (temp >= 30 || uvNow >= 6) {
    sprayStatus = lang === "mr" ? "सावध" : lang === "hi" ? "सावधान" : "Caution";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? "दुपारचे कडक ऊन आहे — पाने करपू नयेत म्हणून संध्याकाळी किंवा उद्या सकाळी फवारणी करा."
        : lang === "hi"
          ? "धूप तेज़ है — पत्तियाँ न झुलसें इसलिए शाम को या कल सुबह छिड़काव करें।"
          : "Strong sun right now — wait for cooler late afternoon or early morning.";
  } else if (wind >= 13 || gust >= 19 || rainNext6hProb >= 15) {
    sprayStatus = lang === "mr" ? "सावध" : lang === "hi" ? "सावधान" : "Caution";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? `वाऱ्याचे झोत ${gust} km/h पर्यंत आहेत — नोझल खाली ठेवून हळू फवारणी करा.`
        : lang === "hi"
          ? `हवा के झोंके ${gust} km/h तक हैं — नोज़ल नीचे रखकर धीरे छिड़काव करें।`
          : `Gusts around ${gust} km/h — keep nozzles low to limit spray drift.`;
  } else {
    sprayStatus = lang === "mr" ? "योग्य" : lang === "hi" ? "बढ़िया" : "Good";
    sprayTone = "emerald";
    sprayDetail =
      lang === "mr"
        ? "मंद वारा, कोरडे हवामान आणि सौम्य ऊन — फवारणीसाठी उत्तम वेळ आहे."
        : lang === "hi"
          ? "हल्की हवा, सूखा मौसम और नरम धूप — छिड़काव के लिए बढ़िया समय है।"
          : "Calm wind, dry air, and mild sun — great conditions for spraying now.";
  }

  // 2. WATERING (One clear action + plain 3–4 word reason, NEVER Light + Normal contradiction!)
  let irrStatus: string;
  let irrTone: ReadinessTone;
  let irrSub: string;
  let irrDetail: string;

  if (next48hRainMm >= 12 || next48hMaxRainProb >= 65) {
    irrStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Skip";
    irrTone = "amber";
    irrSub = lang === "mr" ? "पाऊस शक्य" : lang === "hi" ? "बारिश संभव" : "Rain likely";
    irrDetail =
      lang === "mr"
        ? "पुढील 2 दिवसांत पावसाची शक्यता आहे — आता पाणी देणे थांबवून पाणी वाचवा."
        : lang === "hi"
          ? "अगले 2 दिनों में बारिश के आसार हैं — अभी सिंचाई रोककर पानी बचाएँ।"
          : "Rain is expected in the next 2 days — skip watering to save water.";
  } else if ((et0 !== null && et0 >= 5.5) || maxTempToday >= 36) {
    irrStatus = lang === "mr" ? "पाणी द्या" : lang === "hi" ? "सिंचाई करें" : "Water";
    irrTone = "emerald";
    irrSub = lang === "mr" ? "उष्ण कोरडा दिवस" : lang === "hi" ? "गर्म सूखा दिन" : "Warm, dry day";
    irrDetail =
      lang === "mr"
        ? "दिवसा कडक ऊन असल्यामुळे पाणी लवकर सुकते — सकाळी लवकर किंवा संध्याकाळी पाणी द्या."
        : lang === "hi"
          ? "तेज़ धूप से नमी जल्दी उड़ती है — सुबह जल्दी या शाम को सिंचाई करें।"
          : "Warm sun dries soil faster — water early morning or after sunset.";
  } else if (next24hRainMm >= 3) {
    irrStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Skip";
    irrTone = "emerald";
    irrSub = lang === "mr" ? "माती ओलसर" : lang === "hi" ? "नमी बनी है" : "Soil still damp";
    irrDetail =
      lang === "mr"
        ? "हलक्या पावसामुळे जमिनीत ओलावा राहील — आज अतिरिक्त पाण्याची गरज नाही."
        : lang === "hi"
          ? "हल्की बारिश से नमी बनी रहेगी — आज अतिरिक्त पानी की ज़रूरत नहीं।"
          : "Light rain keeps soil damp — hold extra watering unless crops wilt.";
  } else {
    irrStatus = lang === "mr" ? "हलके पाणी" : lang === "hi" ? "हल्की सिंचाई" : "Light";
    irrTone = "emerald";
    irrSub =
      lang === "mr"
        ? "कोरडी हवा · पाऊस नाही"
        : lang === "hi"
          ? "सूखी हवा · बारिश नहीं"
          : "Dry air · no rain";
    irrDetail =
      lang === "mr"
        ? "लवकर पावसाची शक्यता नाही. आज हलके पाणी द्या किंवा नेहमीप्रमाणे ठिबक सुरू ठेवा."
        : lang === "hi"
          ? "जल्द बारिश के आसार नहीं हैं। हल्की सिंचाई दें, या रोज़ की तरह ड्रिप चलाएँ।"
          : "No rain expected soon. Give light watering, or run drip as usual.";
  }

  // 3. HARVEST
  let harStatus: string;
  let harTone: ReadinessTone;
  let harSub: string;
  let harDetail: string;

  if (next48hMaxRainProb >= 45 || next48hRainMm >= 5) {
    harStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Hold";
    harTone = "red";
    harSub = lang === "mr" ? "पाऊस शक्य" : lang === "hi" ? "बारिश संभव" : "Rain likely";
    harDetail =
      lang === "mr"
        ? "पुढील 2 दिवसांत पावसाचा धोका आहे — उघड्यावर माल वाळवू नका व पोती झाकून ठेवा."
        : lang === "hi"
          ? "अगले 2 दिनों में बारिश का खतरा है — खुले में फसल न सुखाएँ और बोरियाँ ढककर रखें।"
          : "Rain is possible in the next 2 days — hold open-yard drying and keep bags covered.";
  } else if (fungal.level === "high" || hum >= 75) {
    harStatus = lang === "mr" ? "दव तपासा" : lang === "hi" ? "ओस जाँचें" : "Check dew";
    harTone = "amber";
    harSub = lang === "mr" ? "सकाळी दव" : lang === "hi" ? "सुबह ओस" : "Damp morning";
    harDetail =
      lang === "mr"
        ? "हवेत दमटपणा जास्त आहे — सकाळचे दव पूर्ण सुकल्यावरच कापणी व पोती भरणे करा."
        : lang === "hi"
          ? "हवा में नमी ज़्यादा है — सुबह की ओस सूखने के बाद ही कटाई और भराई करें।"
          : "Moisture is up — let morning dew dry off before harvesting or bagging.";
  } else {
    harStatus = lang === "mr" ? "योग्य" : lang === "hi" ? "बढ़िया" : "Good";
    harTone = "emerald";
    harSub = lang === "mr" ? "कोरडी हवा" : lang === "hi" ? "सूखी हवा" : "Dry air ahead";
    harDetail =
      lang === "mr"
        ? "पुढील 2 दिवस हवामान कोरडे राहील — कापणी, वाळवणी आणि बाजार वाहतुकीसाठी उत्तम वेळ."
        : lang === "hi"
          ? "अगले 2 दिन मौसम सूखा रहेगा — कटाई, सुखाने और मार्केट ले जाने के लिए बढ़िया समय।"
          : "Dry weather ahead — great for harvesting, drying, and early travel.";
  }

  return [
    {
      id: "spray",
      title: lang === "mr" ? "फवारणी" : lang === "hi" ? "छिड़काव" : "Spray",
      status: sprayStatus,
      tone: sprayTone,
      subline: nextSprayWin ? nextSprayWin.shortLabel : `${wind} km/h`,
      detail: sprayDetail,
      ...(nextSprayWin ? { bestWindow: nextSprayWin.label } : {}),
    },
    {
      id: "irrigate",
      title: lang === "mr" ? "पाणी" : lang === "hi" ? "सिंचाई" : "Watering",
      status: irrStatus,
      tone: irrTone,
      subline: irrSub,
      detail: irrDetail,
    },
    {
      id: "harvest",
      title: lang === "mr" ? "कापणी" : lang === "hi" ? "कटाई" : "Harvest",
      status: harStatus,
      tone: harTone,
      subline: harSub,
      detail: harDetail,
    },
  ];
}

/* ============================================================================
   5. TIME-AWARE HERO VERDICT & UNIFIED CROP ACTION CARD
   ============================================================================ */

export function heroFarmerVerdict(data: Ok, lang: Lang = "en"): string {
  const cur = data.current;
  const today = data.days[0];
  const isNight = cur.isDay === false;
  const rainProb = today?.rainChance ?? cur.rainChance ?? 0;
  const rainMm = today?.rainMm ?? 0;
  const wind = cur.wind ?? 0;
  const gust = cur.windGust ?? wind;
  const maxT = today?.max ?? cur.temperature;

  if ((cur.code ?? 0) >= 95) {
    return lang === "mr"
      ? "वादळी हवामान · सुरक्षित ठिकाणी राहा व शेतातील कामे थांबवा"
      : lang === "hi"
        ? "आँधी-तूफ़ान के आसार · सुरक्षित रहें और खेत का काम रोकें"
        : "Storm risk · stay indoors and pause field work";
  }
  if (rainMm >= 10 || rainProb >= 55) {
    return lang === "mr"
      ? "पावसाची शक्यता · कापलेला माल झाका व फवारणी पुढे ढकला"
      : lang === "hi"
        ? "बारिश के आसार · कटी फसल ढकें और छिड़काव टालें"
        : "Rain expected · cover harvested stock & delay spraying";
  }
  if (gust >= 30 || wind >= 25) {
    return lang === "mr"
      ? "जोराचा वारा · औषध उडू नये म्हणून फवारणी थांबवा"
      : lang === "hi"
        ? "तेज़ हवा · दवा उड़ने से बचाने के लिए छिड़काव रोकें"
        : "Windy conditions · avoid spraying due to drift";
  }
  if (isNight) {
    return lang === "mr"
      ? "शांत, कोरडी रात्र. पॅकिंग किंवा पहाटे प्रवासासाठी सुरक्षित."
      : lang === "hi"
        ? "शांत, सूखी रात। पैकिंग या सुबह जल्दी निकलने के लिए सुरक्षित।"
        : "Calm, dry night. Safe to pack or travel early.";
  }
  if (maxT >= 38) {
    return lang === "mr"
      ? `दिवसा कडक ऊन (${maxT}°C). सकाळी लवकर किंवा संध्याकाळी काम करा.`
      : lang === "hi"
        ? `दिन में तेज़ गर्मी (${maxT}°C)। सुबह जल्दी या शाम को काम करें।`
        : `Hot day (${maxT}°C). Do heavy work early morning or evening.`;
  }
  return lang === "mr"
    ? "शांत, कोरडे हवामान. शेती कामे व बाजार प्रवासासाठी चांगला दिवस."
    : lang === "hi"
      ? "शांत, सूखा मौसम। खेत के काम और मार्केट जाने के लिए बढ़िया दिन।"
      : "Calm, dry weather. Good day for field work and market trips.";
}

/**
 * Single-purpose `{Crop} Tip` (max 2 concise crop-specific practical lines).
 * Deliberately avoids repeating Spray/Irrigate/Harvest tiles and avoids ET0/hPa/RH jargon.
 */
export function buildCropWeatherActions(
  data: Ok,
  cropId: string | null | undefined,
  lang: Lang = "en",
): { cropBadge: string | null; bullets: string[] } {
  const cur = data.current;
  const today = data.days[0];
  const next48hRainMm = (data.days[0]?.rainMm ?? 0) + (data.days[1]?.rainMm ?? 0);
  const next48hRainProb = Math.max(data.days[0]?.rainChance ?? 0, data.days[1]?.rainChance ?? 0);
  const hum = cur.humidity ?? 50;
  const minT = today?.min ?? cur.temperature;
  const fungal = assessFungalRisk(cur.temperature, cur.dewPoint, hum, lang);
  const key = (cropId ?? "").toLowerCase();

  const cropNames: Record<string, Record<Lang, string>> = {
    onion: { en: "Onion", mr: "कांदा", hi: "प्याज़" },
    tomato: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" },
    grape: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    grapes: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" },
    pomegranate: { en: "Pomegranate", mr: "डाळिंब", hi: "अनार" },
    cotton: { en: "Cotton", mr: "कापूस", hi: "कपास" },
    soybean: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" },
    wheat: { en: "Wheat", mr: "गहू", hi: "गेहूँ" },
    sugarcane: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" },
    potato: { en: "Potato", mr: "बटाटा", hi: "आलू" },
    chilli: { en: "Chilli", mr: "मिरची", hi: "मिर्च" },
    banana: { en: "Banana", mr: "केळी", hi: "केला" },
    maize: { en: "Maize", mr: "मका", hi: "मक्का" },
  };

  const cropBadge = key && cropNames[key] ? cropNames[key]![lang] : null;
  const bullets: string[] = [];

  if (key === "onion") {
    if (next48hRainProb >= 40 || next48hRainMm >= 5) {
      bullets.push(
        lang === "mr"
          ? "काढलेला कांदा ताडपत्रीने झाकून ठेवा — ओलावा लागल्यास चाळीत सड लवकर वाढते."
          : lang === "hi"
            ? "निकाला हुआ प्याज़ तिरपाल से ढक दें — भीगने पर भंडारण में सड़न जल्दी बढ़ती है।"
            : "Cover harvested onion lots with tarpaulin so dampness does not cause storage rot.",
      );
      bullets.push(
        lang === "mr"
          ? "चाळीच्या बाजूला पाणी साचणार नाही याची काळजी घ्या."
          : lang === "hi"
            ? "भंडार के चारों ओर पानी जमा न होने दें।"
            : "Keep drainage clear around your storage chawl.",
      );
    } else if (fungal.level !== "low") {
      bullets.push(
        lang === "mr"
          ? "दमट हवेमुळे कांद्याच्या पातीवर करपा (Purple Blotch) साठी सकाळी पाहणी करा."
          : lang === "hi"
            ? "नम हवा में प्याज़ की पत्तियों पर बैंगनी धब्बा (Purple Blotch) की सुबह जाँच करें।"
            : "Higher moisture raises Purple Blotch risk — check onion leaves in the morning.",
      );
      bullets.push(
        lang === "mr"
          ? "चाळीतील कांद्याला हवा खेळती राहील असे पाहा."
          : lang === "hi"
            ? "भंडार में प्याज़ के बीच हवा आती-जाती रखें।"
            : "Keep storage vents open so bulbs stay dry.",
      );
    } else {
      bullets.push(
        lang === "mr"
          ? "कोरडी हवा कांदा सुकवणी व मान वाळण्यासाठी उत्तम आहे."
          : lang === "hi"
            ? "सूखी हवा प्याज़ की सुखाई और गर्दन सूखने के लिए बढ़िया है।"
            : "Dry air is great for onion curing and clean neck drying.",
      );
      bullets.push(
        lang === "mr"
          ? "चाळीत हवा खेळती ठेवा — सध्या बुरशीचा धोका कमी आहे."
          : lang === "hi"
            ? "भंडार में हवा खुला रखें — अभी फफूंद का खतरा कम है।"
            : "Good time to air out storage chawls while disease risk is low.",
      );
    }
  } else if (key === "grape" || key === "grapes") {
    if (fungal.level !== "low" || next48hRainProb >= 35) {
      bullets.push(
        lang === "mr"
          ? "दव व ढगाळ हवामानामुळे द्राक्ष बागेत डाऊनी मिल्ड्यूची सकाळी तपासणी करा."
          : lang === "hi"
            ? "ओस और बादलों में अंगूर बाग़ में डाउनी मिल्ड्यू की सुबह जाँच करें।"
            : "Check grape leaves early for downy mildew during damp or cloudy spells.",
      );
      bullets.push(
        lang === "mr"
          ? "वेलीतील अनावश्यक पाने काढून हवा खेळती ठेवा."
          : lang === "hi"
            ? "बेलों के बीच हवा आने के लिए घनी पत्तियाँ हल्की करें।"
            : "Keep canopy open so air dries leaves quickly after morning dew.",
      );
    } else {
      bullets.push(
        lang === "mr"
          ? "कोरड्या हवेमुळे द्राक्ष वेलीत हवा खेळती राहील व घड निरोगी वाढतील."
          : lang === "hi"
            ? "सूखे मौसम में अंगूर बेलों में हवा अच्छी रहेगी और गुच्छे स्वस्थ बढ़ेंगे।"
            : "Dry air keeps grape canopies healthy with low leaf-spot pressure.",
      );
      bullets.push(
        lang === "mr"
          ? "सकाळी लवकर बागेची पाहणी करून घडांना पुरेसा आधार द्या."
          : lang === "hi"
            ? "सुबह बाग़ का मुआयना करें और गुच्छों को सही सहारा दें।"
            : "Good clear spell for canopy work, bunch thinning, and clean harvesting.",
      );
    }
  } else if (key === "tomato" || key === "potato" || key === "chilli") {
    if (fungal.level !== "low") {
      bullets.push(
        lang === "mr"
          ? "दमटपणामुळे पानांच्या खालच्या बाजूला करपा (Blight) डाग तपासा."
          : lang === "hi"
            ? "नमी बढ़ने पर पत्तियों के नीचे झुलसा (Blight) के धब्बे जाँचें।"
            : "Check undersides of leaves for early blight spots while moisture is up.",
      );
      bullets.push(
        lang === "mr"
          ? "पानांवर पाणी पडणार नाही असे मुळाशीच पाणी द्या."
          : lang === "hi"
            ? "पत्तियों को गीला किए बिना जड़ के पास ही सिंचाई करें।"
            : "Water at the root zone instead of wetting foliage.",
      );
    } else {
      bullets.push(
        lang === "mr"
          ? "सकाळी तोडणी करून माल सावलीत प्रतवारी केल्यास ताजेपणा टिकतो."
          : lang === "hi"
            ? "सुबह तुड़ाई कर छाया में छँटाई करने से उपज ताज़ा रहती है।"
            : "Pick in the cool morning and grade in the shade to keep produce firm.",
      );
      bullets.push(
        lang === "mr"
          ? "कोरड्या हवेमुळे करप्याचा धोका कमी आहे — मुळाशी ओलावा समान ठेवा."
          : lang === "hi"
            ? "सूखे मौसम में झुलसा का खतरा कम है — जड़ों में हल्की नमी बनाए रखें।"
            : "Dry air keeps blight risk low — keep root moisture steady to avoid fruit cracking.",
      );
    }
  } else if (key === "cotton" || key === "soybean" || key === "wheat") {
    if (next48hRainProb >= 40) {
      bullets.push(
        lang === "mr"
          ? "पावसाचा धोका असल्याने मळलेला माल किंवा कापूस झाकून ठेवा."
          : lang === "hi"
            ? "बारिश के आसार देखते हुए अनाज या कपास को ढककर रखें।"
            : "Keep picked cotton or threshed grain covered away from dampness.",
      );
      bullets.push(
        lang === "mr"
          ? "पोती थेट जमिनीवर न ठेवता फळीवर किंवा उंच जागी ठेवा."
          : lang === "hi"
            ? "बोरियाँ सीधे ज़मीन पर न रखकर लकड़ी या ऊँची जगह पर रखें।"
            : "Stack bags off the ground on pallets or dry sheets.",
      );
    } else {
      bullets.push(
        lang === "mr"
          ? "कोरड्या दिवसांत माल वाळवून सुरक्षित साठवणूक करण्यास चांगली संधी आहे."
          : lang === "hi"
            ? "सूखे दिनों में उपज अच्छी तरह सुखाकर भंडारण करने का बढ़िया समय है।"
            : "Dry spell ahead is ideal for sun-drying and clean storage.",
      );
      bullets.push(
        lang === "mr"
          ? "पोत्यात भरण्यापूर्वी दाण्यातील ओलावा हाताने तपासून घ्या."
          : lang === "hi"
            ? "बोरियों में भरने से पहले अनाज पूरी तरह सूखा है यह जाँच लें।"
            : "Check grain dryness before bagging to prevent storage pests.",
      );
    }
  } else {
    if (fungal.level !== "low") {
      bullets.push(
        lang === "mr"
          ? "हवेत दमटपणा असल्याने कोवळ्या पानांवर बुरशी किंवा डाग तपासा."
          : lang === "hi"
            ? "नमी होने के कारण नई पत्तियों पर फफूंद या धब्बे जाँचते रहें।"
            : "Watch tender leaves for early fungal spots under damp air.",
      );
      bullets.push(
        lang === "mr"
          ? "साठवलेल्या मालाला हवा खेळती ठेवा व ओलावा लागू देऊ नका."
          : lang === "hi"
            ? "भंडारित फसल में हवा आने दें और नमी से बचाएँ।"
            : "Keep stored produce airy and off damp floors.",
      );
    } else {
      bullets.push(
        lang === "mr"
          ? "हवामान कोरडे व स्वच्छ आहे — साठवलेला माल हवेशीर ठेवा."
          : lang === "hi"
            ? "मौसम सूखा और साफ़ है — भंडारित फसल में हवा आने दें।"
            : "Dry, calm air keeps stored produce fresh and fungal pressure low.",
      );
      bullets.push(
        lang === "mr"
          ? "पिकांच्या मुळाशी हलके मल्चिंग किंवा ओलावा टिकवण्यावर लक्ष द्या."
          : lang === "hi"
            ? "पौधों की जड़ों के पास हल्की नमी और मल्चिंग बनाए रखें।"
            : "Good clear stretch for weeding, top-dressing, and checking field bunds.",
      );
    }
  }

  if (minT <= 11 && bullets.length < 2) {
    bullets.push(
      lang === "mr"
        ? `रात्री थंडी (${minT}°C) जाणवेल — नाजूक रोपांना संध्याकाळी हलके पाणी द्या.`
        : lang === "hi"
          ? `रात में ठंड (${minT}°C) रहेगी — नाज़ुक पौधों को शाम को हल्की सिंचाई दें।`
          : `Cool night down to ${minT}°C — light evening watering protects tender seedlings.`,
    );
  }

  return { cropBadge, bullets: bullets.slice(0, 2) };
}

/* ============================================================================
   6. EXPANDABLE 14-DAY FORECAST DAY SUMMARY & CONFIDENCE HORIZON
   ============================================================================ */

export type DayConfidence = {
  tier: "high" | "medium" | "outlook";
  label: string;
};

export function forecastConfidenceForDay(dayIndex: number, lang: Lang = "en"): DayConfidence {
  if (dayIndex <= 2) {
    return {
      tier: "high",
      label: lang === "mr" ? "उच्च अचूकता" : lang === "hi" ? "उच्च सटीकता" : "High",
    };
  }
  if (dayIndex <= 6) {
    return {
      tier: "medium",
      label: lang === "mr" ? "मध्यम अंदाज" : lang === "hi" ? "मध्यम अनुमान" : "Medium",
    };
  }
  return {
    tier: "outlook",
    label: lang === "mr" ? "प्राथमिक कल" : lang === "hi" ? "लंबा रुझान" : "Outlook",
  };
}

export function summarizeDayForFarmer(day: WeatherDay, lang: Lang = "en") {
  const rainProb = day.rainChance ?? 0;
  const rainMm = day.rainMm ?? 0;
  const wind = day.windMax ?? 0;
  const gust = day.windGustMax ?? wind;
  const maxT = day.max ?? 28;

  const sprayOk = rainProb < 25 && wind <= 18 && gust <= 24 && maxT <= 35;
  const harvestOk = rainProb < 35 && rainMm < 3;

  const sprayTag = sprayOk
    ? lang === "mr"
      ? "फवारणी योग्य"
      : lang === "hi"
        ? "छिड़काव ठीक"
        : "Spray OK"
    : lang === "mr"
      ? "फवारणी सावध"
      : lang === "hi"
        ? "छिड़काव सावधान"
        : "Spray caution";

  const harvestTag = harvestOk
    ? lang === "mr"
      ? "कापणी / वाळवणी योग्य"
      : lang === "hi"
        ? "कटाई / सुखाना ठीक"
        : "Dry for harvest"
    : lang === "mr"
      ? "माल झाकून ठेवा"
      : lang === "hi"
        ? "फसल ढककर रखें"
        : "Cover harvest";

  const irrigationNote =
    rainMm >= 8 || rainProb >= 60
      ? lang === "mr"
        ? "पावसामुळे आज पाणी देणे थांबवा."
        : lang === "hi"
          ? "बारिश के आसार हैं — आज सिंचाई रोक दें।"
          : "Skip watering — rain is expected."
      : maxT >= 36 || (day.et0Mm != null && day.et0Mm >= 5.5)
        ? lang === "mr"
          ? "उष्ण दिवस — सकाळी लवकर किंवा संध्याकाळी पाणी द्या."
          : lang === "hi"
            ? "गर्म दिन — सुबह जल्दी या शाम को सिंचाई करें।"
            : "Warm day — water early morning or evening."
        : lang === "mr"
          ? "आज हलके पाणी द्या किंवा ठिबक सुरू ठेवा."
          : lang === "hi"
            ? "आज हल्की सिंचाई दें या ड्रिप चलाएँ।"
            : "Give light watering or use drip today.";

  return {
    sprayOk,
    harvestOk,
    sprayTag,
    harvestTag,
    irrigationNote,
  };
}

/* ============================================================================
   7. BACKWARD-COMPATIBLE HELPERS (Used by other callers if any)
   ============================================================================ */

export function todayInsight(data: Ok, lang: Lang = "en"): string {
  return heroFarmerVerdict(data, lang);
}

export function farmingTips(data: Ok, lang: Lang = "en"): string[] {
  return buildCropWeatherActions(data, null, lang).bullets;
}

export function harvestAdvice(days: WeatherDay[], lang: Lang = "en"): string[] {
  const advice: string[] = [];
  const next7 = days.slice(0, 7);
  const dry = next7.filter((d) => d.rainChance !== null && d.rainChance < 25);
  const wet = next7.filter((d) => d.rainChance !== null && d.rainChance >= 60);
  const hot = next7.filter((d) => d.max !== null && d.max >= 38);

  if (dry.length > 0) {
    const dryDays = dry
      .slice(0, 3)
      .map((d) => formatIstWeekday(d.date, lang))
      .join(", ");
    advice.push(
      lang === "mr"
        ? `${dryDays} रोजी कोरडे हवामान राहील — कापणी आणि माल वाळवण्यासाठी उत्तम दिवस आहेत.`
        : lang === "hi"
          ? `${dryDays} को मौसम सूखा रहेगा — कटाई और फसल सुखाने के लिए बढ़िया दिन हैं।`
          : `Dry window on ${dryDays} — best for harvesting and drying.`,
    );
  }
  if (wet.length > 0) {
    const wetDays = wet.map((d) => formatIstWeekday(d.date, lang)).join(", ");
    advice.push(
      lang === "mr"
        ? `${wetDays} रोजी उघड्यावर माल वाळवू नका.`
        : lang === "hi"
          ? `${wetDays} को खुले में फसल न सुखाएँ।`
          : `Avoid open-yard drying on ${wetDays}.`,
    );
  }
  if (hot.length > 0) {
    const hotDays = hot.map((d) => formatIstWeekday(d.date, lang)).join(", ");
    advice.push(
      lang === "mr"
        ? `${hotDays} रोजी तापमान 38°C पेक्षा जास्त असेल — सकाळी लवकर पाणी द्या.`
        : lang === "hi"
          ? `${hotDays} को तापमान 38°C से ऊपर रहेगा — सुबह जल्दी सिंचाई करें।`
          : `Heat above 38°C on ${hotDays} — irrigate early morning.`,
    );
  }
  return advice;
}
