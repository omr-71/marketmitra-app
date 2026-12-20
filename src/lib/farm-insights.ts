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
  if (code === 1) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Mainly clear";
  if (code === 2) return lang === "mr" ? "अंशतः ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
  if (code === 3) return lang === "mr" ? "ढगाळ" : lang === "hi" ? "घने बादल" : "Overcast";
  if (code <= 48) return lang === "mr" ? "धुके" : lang === "hi" ? "कोहरा" : "Fog";
  if (code <= 57) return lang === "mr" ? "रिमझिम पाऊस" : lang === "hi" ? "बूंदाबांदी" : "Drizzle";
  if (code <= 67) return lang === "mr" ? "पाऊस" : lang === "hi" ? "बारिश" : "Rain";
  if (code <= 77) return lang === "mr" ? "बर्फवृष्टी" : lang === "hi" ? "बर्फ़बारी" : "Snow";
  if (code <= 82) return lang === "mr" ? "पावसाच्या सरी" : lang === "hi" ? "बौछारें" : "Showers";
  if (code <= 86) return lang === "mr" ? "बर्फाच्या सरी" : lang === "hi" ? "बर्फ़बारी" : "Snow showers";
  return lang === "mr" ? "वादळी पाऊस" : lang === "hi" ? "आँधी-तूफ़ान" : "Thunderstorm";
}

/**
 * Compact condition label for Home quick tile — uses the EXACT same condition wording
 * as `conditionLabel` for WMO codes so Home and /weather never contradict ("Cloudy" vs "Overcast").
 */
export function shortConditionLabel(code: number | null, lang: Lang = "en"): string {
  if (code === null) return lang === "mr" ? "हवामान" : lang === "hi" ? "मौसम" : "Weather";
  if (code <= 1) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Clear sky";
  if (code === 2) return lang === "mr" ? "अंशतः ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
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
export function classifyWindSpeed(kmh: number | null | undefined, lang: Lang = "en"): WindClassification {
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

export function uvLabel(uv: number | null, lang: Lang = "en", isDay: boolean | null = true): string {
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
      lang === "mr"
        ? "सामान्य · स्थिर"
        : lang === "hi"
          ? "सामान्य · स्थिर"
          : "Normal · steady",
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
      label: lang === "mr" ? "जास्त बुरशी धोका" : lang === "hi" ? "अधिक फफूंद खतरा" : "High fungal risk",
      tone: "red",
    };
  }
  if ((spread !== null && spread <= 5.5) || (humidity !== null && humidity >= 72)) {
    return {
      level: "moderate",
      label: lang === "mr" ? "मध्यम दव/बुरशी" : lang === "hi" ? "मध्यम ओस/फफूंद" : "Moderate dew risk",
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

export type SpraySafety = "good" | "caution" | "avoid";

export function evaluateHourSprayStatus(hour: HourlyForecast): SpraySafety {
  const wind = hour.wind ?? 0;
  const gust = hour.windGust ?? wind;
  const rain = hour.rainChance ?? 0;
  const temp = hour.temperature;
  const hum = hour.humidity ?? 50;

  if (wind > 18 || gust > 22 || rain >= 25 || temp > 34) {
    return "avoid";
  }
  if (wind > 12 || gust > 17 || rain >= 15 || temp > 31 || hum >= 85) {
    return "caution";
  }
  return "good";
}

function sameIstDay(isoA: string, isoB: string): boolean {
  return isoA.slice(0, 10) === isoB.slice(0, 10);
}

/**
 * Finds the next upcoming daylight optimal spraying/field window from live hourly data.
 * Never returns an elapsed morning window at night — always prefixes "Today" or "Tomorrow".
 */
export function findNextOptimalSprayWindow(
  data: Ok,
  lang: Lang = "en",
): { label: string; shortLabel: string; isTomorrow: boolean } | null {
  const todayDate = (data.observedAt || data.days[0]?.date || "").slice(0, 10);
  const daylightHours = data.hourly
    .map((h, idx) => ({ h, idx, safety: evaluateHourSprayStatus(h) }))
    .filter((entry) => entry.h.isDay === true);

  if (daylightHours.length === 0) return null;

  const findBestRun = (allowed: Set<SpraySafety>) => {
    let best: typeof daylightHours = [];
    let current: typeof daylightHours = [];
    for (const item of daylightHours) {
      if (allowed.has(item.safety)) {
        if (current.length === 0 || item.idx === current[current.length - 1]!.idx + 1) {
          current.push(item);
        } else {
          if (current.length > best.length) best = current;
          current = [item];
        }
        // Prefer the earliest usable 2h+ window so farmers get actionable next timing
        if (current.length >= 3) {
          return current.slice(0, 4);
        }
      } else {
        if (current.length > best.length) best = current;
        current = [];
      }
    }
    if (current.length > best.length) best = current;
    return best;
  };

  let run = findBestRun(new Set<SpraySafety>(["good"]));
  if (run.length === 0) {
    run = findBestRun(new Set<SpraySafety>(["good", "caution"]));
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
        : "Tom"
    : lang === "mr"
      ? "आज"
      : lang === "hi"
        ? "आज"
        : "Today";

  const startStr = formatIstHour(first.time, lang);
  const endDate = new Date(istDate(last.time).getTime() + 3600_000);
  const endStr = formatIstTime(endDate, lang);

  return {
    label: `${dayWord} · ${startStr} – ${endStr}`,
    shortLabel: `${shortDayWord} · ${startStr}`,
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
  const refSunrise = data.current.isDay === false && data.nextSunrise ? data.nextSunrise : data.sunrise;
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
  const rainNext6hProb = Math.max(
    cur.rainChance ?? 0,
    ...next6h.map((h) => h.rainChance ?? 0),
  );
  const wind = cur.wind ?? 0;
  const gust = cur.windGust ?? wind;
  const temp = cur.temperature;
  const hum = cur.humidity ?? 50;
  const maxTempToday = data.days[0]?.max ?? temp;
  const et0 = cur.et0Today ?? data.days[0]?.et0Mm ?? null;
  const soil = cur.soilMoisture ?? null;
  const fungal = assessFungalRisk(temp, cur.dewPoint, hum, lang);
  const nextSprayWin = findNextOptimalSprayWindow(data, lang);

  // 1. SPRAY
  let sprayStatus: string;
  let sprayTone: ReadinessTone;
  let sprayDetail: string;

  if (rainNext6hProb >= 25 || (cur.precipitation ?? 0) > 0) {
    sprayStatus = lang === "mr" ? "टाळा" : lang === "hi" ? "टालें" : "Avoid";
    sprayTone = "red";
    sprayDetail =
      lang === "mr"
        ? `पुढील 6 तासांत पावसाची शक्यता (${rainNext6hProb}%) — औषध वाहून जाऊ शकते.`
        : lang === "hi"
          ? `अगले 6 घंटों में बारिश के आसार (${rainNext6hProb}%) — दवा धुल सकती है।`
          : `Rain risk (${rainNext6hProb}%) in the next 6h can wash off sprays.`;
  } else if (wind > 18 || gust > 22) {
    sprayStatus = lang === "mr" ? "टाळा" : lang === "hi" ? "टालें" : "Avoid";
    sprayTone = "red";
    sprayDetail =
      lang === "mr"
        ? `वारा ${wind} km/h (झोत ${gust} km/h) — औषध दुसरीकडे उडू शकते.`
        : lang === "hi"
          ? `हवा ${wind} km/h (झोंके ${gust} km/h) — दवा उड़ने का खतरा है।`
          : `Wind ${wind} km/h (gusts ${gust} km/h) causes spray drift.`;
  } else if (cur.isDay === false) {
    sprayStatus = lang === "mr" ? "सकाळी करा" : lang === "hi" ? "सुबह करें" : "Wait AM";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? "रात्री फवारणी करू नका — पहाटे वारा शांत झाल्यावर करा."
        : lang === "hi"
          ? "रात में छिड़काव न करें — सुबह शांत हवा में करें।"
          : "Hold until daylight for even coverage and safer handling.";
  } else if (temp > 32) {
    sprayStatus = lang === "mr" ? "सावध" : lang === "hi" ? "सावधान" : "Caution";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? `तापमान ${temp}°C आहे — कडक उन्हात पानांवर डाग पडू शकतात, संध्याकाळी फवारणी करा.`
        : lang === "hi"
          ? `तापमान ${temp}°C है — तेज़ धूप में पत्तियाँ झुलस सकती हैं, शाम को छिड़काव करें।`
          : `At ${temp}°C, heat can scorch leaves — wait for late afternoon.`;
  } else if (wind > 12 || gust > 17 || rainNext6hProb >= 15) {
    sprayStatus = lang === "mr" ? "सावध" : lang === "hi" ? "सावधान" : "Caution";
    sprayTone = "amber";
    sprayDetail =
      lang === "mr"
        ? `वाऱ्याचे झोत ${gust} km/h पर्यंत आहेत — कमी दाबाचे नोझल वापरा.`
        : lang === "hi"
          ? `हवा के झोंके ${gust} km/h तक हैं — कम दबाव वाले नोज़ल से धीरे छिड़काव करें।`
          : `Gusts up to ${gust} km/h — keep nozzles low to limit drift.`;
  } else {
    sprayStatus = lang === "mr" ? "योग्य" : lang === "hi" ? "बढ़िया" : "Good";
    sprayTone = "emerald";
    sprayDetail =
      lang === "mr"
        ? `मंद वारा (${wind} km/h) व पावसाचा धोका कमी — फवारणीसाठी योग्य वेळ.`
        : lang === "hi"
          ? `हल्की हवा (${wind} km/h) और बारिश का खतरा कम — छिड़काव के लिए सही समय।`
          : `Light wind (${wind} km/h) and low rain risk — good spraying conditions.`;
  }

  // 2. IRRIGATE
  let irrStatus: string;
  let irrTone: ReadinessTone;
  let irrSub: string;
  let irrDetail: string;

  if (next48hRainMm >= 12 || next48hMaxRainProb >= 65) {
    irrStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Skip";
    irrTone = "amber";
    irrSub =
      lang === "mr"
        ? `${next48hRainMm.toFixed(0)} mm पाऊस`
        : lang === "hi"
          ? `${next48hRainMm.toFixed(0)} mm बारिश`
          : `${next48hRainMm.toFixed(0)} mm rain`;
    irrDetail =
      lang === "mr"
        ? `पुढील 48 तासांत पाऊस अपेक्षित आहे (${next48hMaxRainProb}% शक्यता) — पाणी वाचवा.`
        : lang === "hi"
          ? `अगले 48 घंटों में बारिश के आसार (${next48hMaxRainProb}%) — सिंचाई रोककर पानी बचाएँ।`
          : `Rain forecast in the next 48h (${next48hMaxRainProb}% chance) — skip irrigation.`;
  } else if ((et0 !== null && et0 >= 5.5) || maxTempToday >= 36 || (soil !== null && soil < 0.16)) {
    irrStatus = lang === "mr" ? "पाणी द्या" : lang === "hi" ? "सिंचाई करें" : "Water";
    irrTone = "emerald";
    irrSub =
      et0 !== null
        ? `ET₀ ${et0} mm`
        : `${maxTempToday}°C ${lang === "mr" ? "कमाल" : lang === "hi" ? "अधिकतम" : "high"}`;
    irrDetail =
      lang === "mr"
        ? `बाष्पीभवन जास्त आहे${et0 !== null ? ` (${et0} mm/दिवस)` : ""} — सकाळी लवकर किंवा संध्याकाळी पाणी द्या.`
        : lang === "hi"
          ? `पानी तेज़ी से उड़ रहा है${et0 !== null ? ` (${et0} mm/दिन)` : ""} — सुबह जल्दी या शाम को सिंचाई करें।`
          : `Higher crop water demand${et0 !== null ? ` (ET₀ ${et0} mm/day)` : ""} — irrigate early morning or evening.`;
  } else if (next24hRainMm >= 3 || (soil !== null && soil >= 0.34)) {
    irrStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Skip";
    irrTone = "emerald";
    irrSub =
      lang === "mr" ? "ओलावा पुरेसा" : lang === "hi" ? "नमी पर्याप्त" : "Moisture OK";
    irrDetail =
      lang === "mr"
        ? "जमिनीत पुरेसा ओलावा आहे — आज अतिरिक्त पाण्याची गरज नाही."
        : lang === "hi"
          ? "मिट्टी में पर्याप्त नमी है — आज अतिरिक्त सिंचाई की ज़रूरत नहीं।"
          : "Surface moisture looks adequate — hold irrigation unless crop shows wilt.";
  } else {
    irrStatus = lang === "mr" ? "हलके पाणी" : lang === "hi" ? "हल्की सिंचाई" : "Light";
    irrTone = "emerald";
    irrSub = et0 !== null ? `ET₀ ${et0} mm` : lang === "mr" ? "नेहमीप्रमाणे" : lang === "hi" ? "सामान्य" : "Normal";
    irrDetail =
      lang === "mr"
        ? `मध्यम बाष्पीभवन${et0 !== null ? ` (${et0} mm/दिवस)` : ""} — ठिबक किंवा हलके पाणी नेहमीच्या वेळापत्रकानुसार द्या.`
        : lang === "hi"
          ? `मध्यम वाष्पीकरण${et0 !== null ? ` (${et0} mm/दिन)` : ""} — ड्रिप या हल्की सिंचाई तय समय से करें।`
          : `Moderate water loss${et0 !== null ? ` (ET₀ ${et0} mm/day)` : ""} — follow regular light or drip schedule.`;
  }

  // 3. HARVEST / DRY
  let harStatus: string;
  let harTone: ReadinessTone;
  let harSub: string;
  let harDetail: string;

  if (next48hMaxRainProb >= 45 || next48hRainMm >= 5) {
    harStatus = lang === "mr" ? "थांबवा" : lang === "hi" ? "रोकें" : "Hold";
    harTone = "red";
    harSub = `${next48hMaxRainProb}% ${lang === "mr" ? "पाऊस" : lang === "hi" ? "बारिश" : "rain"}`;
    harDetail =
      lang === "mr"
        ? "पुढील 48 तासांत पावसाचा धोका आहे — उघड्यावर माल वाळवू नका व पोती झाकून ठेवा."
        : lang === "hi"
          ? "अगले 48 घंटों में बारिश का खतरा है — खुले में उपज न सुखाएँ और बोरियाँ ढककर रखें।"
          : "Rain risk in the next 48h — hold open-yard drying and keep harvested produce covered.";
  } else if (fungal.level === "high" || hum >= 75) {
    harStatus = lang === "mr" ? "दव तपासा" : lang === "hi" ? "ओस जाँचें" : "Check dew";
    harTone = "amber";
    harSub = `${hum}% ${lang === "mr" ? "आर्द्रता" : lang === "hi" ? "नमी" : "RH"}`;
    harDetail =
      lang === "mr"
        ? `आर्द्रता ${hum}% आहे — सकाळचे दव सुकल्यावरच कापणी व प्रतवारी करा.`
        : lang === "hi"
          ? `नमी ${hum}% है — सुबह की ओस सूखने के बाद ही कटाई व छँटाई करें।`
          : `Humidity at ${hum}% — let morning dew dry off before harvesting or bagging.`;
  } else {
    harStatus = lang === "mr" ? "योग्य" : lang === "hi" ? "बढ़िया" : "Good";
    harTone = "emerald";
    harSub =
      lang === "mr" ? "कोरडे हवामान" : lang === "hi" ? "सूखा मौसम" : "Dry air";
    harDetail =
      lang === "mr"
        ? `कोरडे हवामान (${hum}% आर्द्रता) व पुढील 48 तास पावसाचा धोका कमी — कापणी, वाळवणी व बाजार वाहतुकीसाठी उत्तम.`
        : lang === "hi"
          ? `सूखा मौसम (${hum}% नमी) और 48 घंटे बारिश का खतरा कम — कटाई, सुखाने और मंडी ले जाने के लिए बढ़िया।`
          : `Dry air (${hum}% RH) and clear 48h outlook — great for harvesting, curing, and mandi transport.`;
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
      title: lang === "mr" ? "सिंचन" : lang === "hi" ? "सिंचाई" : "Irrigate",
      status: irrStatus,
      tone: irrTone,
      subline: irrSub,
      detail: irrDetail,
    },
    {
      id: "harvest",
      title: lang === "mr" ? "कापणी / वाळवणी" : lang === "hi" ? "कटाई / सुखाना" : "Harvest",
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
      ? "शांत कोरडी रात्र · माल भरणी व सकाळच्या बाजारफेरीसाठी योग्य"
      : lang === "hi"
        ? "शांत सूखी रात · भराई और सुबह मंडी जाने के लिए बढ़िया"
        : "Calm dry night · good for loading & morning mandi";
  }
  if (maxT >= 38) {
    return lang === "mr"
      ? `उन्हाची तीव्रता जास्त (${maxT}°C) · सकाळी लवकर किंवा संध्याकाळी काम करा`
      : lang === "hi"
        ? `तेज़ गर्मी (${maxT}°C) · सुबह जल्दी या शाम को खेत का काम करें`
        : `Hot day (${maxT}°C) · finish heavy work early or late afternoon`;
  }
  return lang === "mr"
    ? "कोरडे व स्थिर हवामान · कापणी, फवारणी व वाहतुकीसाठी चांगला दिवस"
    : lang === "hi"
      ? "सूखा और स्थिर मौसम · कटाई, छिड़काव और मंडी के लिए बढ़िया दिन"
      : "Calm dry weather · good for field work and mandi trips";
}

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
  const maxT = today?.max ?? cur.temperature;
  const minT = today?.min ?? cur.temperature;
  const fungal = assessFungalRisk(cur.temperature, cur.dewPoint, hum, lang);
  const nextSpray = findNextOptimalSprayWindow(data, lang);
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

  // Bullet 1: Crop-specific curing / disease / storage tip
  if (key === "onion") {
    if (next48hRainProb >= 40 || next48hRainMm >= 5) {
      bullets.push(
        lang === "mr"
          ? "कांदा काढलेला असल्यास ताडपत्रीने झाकून ठेवा — ओलावा लागल्यास चाळीत सड वाढते."
          : lang === "hi"
            ? "निकाला हुआ प्याज़ तिरपाल से ढककर रखें — भीगने से भंडारण में सड़न बढ़ती है।"
            : "Cover harvested onion lots with tarpaulin — moisture accelerates rot in storage.",
      );
    } else if (fungal.level !== "low") {
      bullets.push(
        lang === "mr"
          ? `दव व आर्द्रता (${hum}%) लक्षात घेता कांद्यावर करपा (Purple Blotch) साठी सकाळी पाहणी करा.`
          : lang === "hi"
            ? `ओस और नमी (${hum}%) देखते हुए प्याज़ में बैंगनी धब्बा (Purple Blotch) की सुबह जाँच करें।`
            : `Watch onion foliage for Purple Blotch under ${hum}% humidity; keep storage chawl ventilated.`,
      );
    } else {
      bullets.push(
        lang === "mr"
          ? `कोरडे हवामान (${hum}% आर्द्रता) कांदा सुकवणी, मान कापणी आणि चाळ हवेशीर ठेवण्यासाठी उत्तम आहे.`
          : lang === "hi"
            ? `सूखा मौसम (${hum}% नमी) प्याज़ की सुखाई, गर्दन कटाई और भंडारण में हवा देने के लिए बढ़िया है।`
            : `Dry air (${hum}% RH) is ideal for onion curing, neck drying, and airing out storage chawls.`,
      );
    }
  } else if (key === "grape" || key === "grapes") {
    bullets.push(
      fungal.level !== "low" || next48hRainProb >= 35
        ? lang === "mr"
          ? "द्राक्ष बागेत दव व ढगाळ हवामानामुळे डाऊनी मिल्ड्यूचा धोका तपासत राहा."
          : lang === "hi"
            ? "अंगूर बाग़ में ओस व बादलों से डाउनी मिल्ड्यू का खतरा जाँचते रहें।"
            : "Scout grape canopies early for downy mildew under damp or cloudy spells."
        : lang === "mr"
          ? "कोरडे स्वच्छ हवामान द्राक्ष बागेतील छाटणी, फवारणी व घड वाढीसाठी अनुकूल आहे."
          : lang === "hi"
            ? "सूखा मौसम अंगूर बाग़ में कटाई-छँटाई और गुच्छों की बढ़वार के लिए अनुकूल है।"
            : "Dry weather supports clean canopy airflow and steady berry development.",
    );
  } else if (key === "tomato" || key === "potato" || key === "chilli") {
    bullets.push(
      fungal.level !== "low"
        ? lang === "mr"
          ? `आर्द्रता ${hum}% असल्याने करपा (Early/Late Blight) लक्षणे पानांच्या खालच्या बाजूने तपासा.`
          : lang === "hi"
            ? `नमी ${hum}% होने से झुलसा (Blight) के शुरुआती लक्षण पत्तियों पर जाँचें।`
            : `Check undersides of leaves for early blight while humidity sits near ${hum}%.`
        : lang === "mr"
          ? "हवामान कोरडे आहे — सकाळी तोडणी करून माल सावलीत प्रतवारी करा."
          : lang === "hi"
            ? "मौसम सूखा है — सुबह तुड़ाई करके छाया में ग्रेडिंग करें।"
            : "Dry conditions favour morning picking and shade grading before market dispatch.",
    );
  } else if (key === "cotton" || key === "soybean" || key === "wheat") {
    bullets.push(
      next48hRainProb >= 40
        ? lang === "mr"
          ? "पुढील 48 तासांत पावसाची शक्यता असल्याने कापणी व मळणी सुरक्षित वेळीच करा."
          : lang === "hi"
            ? "अगले 48 घंटों में बारिश के आसार हैं — कटाई और थ्रेसिंग सुरक्षित समय में करें।"
            : "Rain possible in 48h — protect threshed grain or picked cotton from open dampness."
        : lang === "mr"
          ? "पुढील 2 दिवस कोरडे राहतील — कापणी, मळणी व वाळवणीसाठी चांगली संधी आहे."
          : lang === "hi"
            ? "अगले 2 दिन सूखे रहेंगे — कटाई, थ्रेसिंग और सुखाने के लिए बढ़िया समय है।"
            : "Dry 48h window ahead — good conditions for harvesting, threshing, and sun-drying.",
    );
  }

  // Bullet 2: Next upcoming best spraying / field window (time-aware!)
  if (nextSpray) {
    bullets.push(
      lang === "mr"
        ? `फवारणी व शेती कामाची पुढील उत्तम वेळ: ${nextSpray.label}.`
        : lang === "hi"
          ? `छिड़काव और खेत के काम का अगला सबसे अच्छा समय: ${nextSpray.label}।`
          : `Next optimal spray & field window: ${nextSpray.label}.`,
    );
  }

  // Bullet 3: Temperature / ET0 water guidance (only when meaningful)
  const et0 = cur.et0Today ?? today?.et0Mm ?? null;
  if (maxT >= 36) {
    bullets.push(
      lang === "mr"
        ? `दिवसा कमाल ${maxT}°C राहील — बाष्पीभवन टाळण्यासाठी सूर्योदयापूर्वी किंवा संध्याकाळी पाणी द्या.`
        : lang === "hi"
          ? `दिन का तापमान ${maxT}°C तक जाएगा — पानी बचाने के लिए सुबह जल्दी या शाम को सिंचाई करें।`
          : `Daytime peak near ${maxT}°C — irrigate before sunrise or after sunset to reduce water loss.`,
    );
  } else if (minT <= 11) {
    bullets.push(
      lang === "mr"
        ? `रात्री किमान तापमान ${minT}°C पर्यंत खाली जाईल — नाजूक भाजीपाल्याला संध्याकाळी हलके पाणी द्या.`
        : lang === "hi"
          ? `रात का तापमान ${minT}°C तक गिरेगा — नाज़ुक सब्ज़ियों को शाम में हल्की सिंचाई दें।`
          : `Cool night down to ${minT}°C — light evening irrigation helps buffer tender vegetable crops.`,
    );
  } else if (et0 !== null && bullets.length < 3) {
    bullets.push(
      lang === "mr"
        ? `आजचे बाष्पीभवन (ET₀) ${et0} mm/दिवस आहे — पिकाच्या अवस्थेनुसार नियमित ठिबक सुरू ठेवा.`
        : lang === "hi"
          ? `आज का वाष्पीकरण (ET₀) ${et0} mm/दिन है — फसल की अवस्था अनुसार नियमित ड्रिप चलाएँ।`
          : `Today's evaporation (ET₀) is ${et0} mm/day — keep regular drip/irrigation schedule.`,
    );
  }

  // Pressure alert ONLY when genuine sea-level low pressure or rapid drop
  const pres = classifySeaLevelPressure(cur.pressure, cur.pressureDelta6h, lang);
  if (pres.isUnsettled && bullets.length < 3) {
    bullets.push(
      lang === "mr"
        ? `समुद्रसपाटी दाब कमी (${cur.pressure} hPa) आहे — पुढील 24 तासांत ढग किंवा वारा वाढू शकतो.`
        : lang === "hi"
          ? `समुद्र-तल दबाव कम (${cur.pressure} hPa) है — अगले 24 घंटों में बादल या हवा बढ़ सकती है।`
          : `Sea-level pressure is low (${cur.pressure} hPa) — watch for shifting clouds or gusty winds.`,
    );
  }

  return { cropBadge, bullets: bullets.slice(0, 3) };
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
        ? "पावसामुळे सिंचन टाळा"
        : lang === "hi"
          ? "बारिश के कारण सिंचाई रोकें"
          : "Skip irrigation (rain expected)"
      : day.et0Mm != null && day.et0Mm >= 5
        ? lang === "mr"
          ? `जास्त बाष्पीभवन (${day.et0Mm} mm) · सकाळी पाणी द्या`
          : lang === "hi"
            ? `अधिक वाष्पीकरण (${day.et0Mm} mm) · सुबह सिंचाई करें`
            : `Higher water loss (ET₀ ${day.et0Mm} mm) · irrigate AM`
        : lang === "mr"
          ? "नेहमीचे हलके/ठिबक सिंचन"
          : lang === "hi"
            ? "सामान्य हल्की/ड्रिप सिंचाई"
            : "Normal light or drip schedule";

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
