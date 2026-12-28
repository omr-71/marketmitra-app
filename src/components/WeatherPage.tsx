import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  MapPin,
  RefreshCw,
  Sprout,
} from "lucide-react";

import "@/styles/weather-liquid-glass.css";
import { useShell } from "@/components/app-shell";
import { track } from "@/lib/analytics";
import { ANDROID_BACK_EVENT } from "@/lib/apk-back-navigation";
import {
  buildCropWeatherActions,
  classifySeaLevelPressure,
  computeFarmReadiness,
  conditionLabel,
  evaluateHourSprayStatus,
  findNextOptimalSprayWindow,
  getHeroHighLow,
  heroFarmerVerdict,
  shortConditionLabel,
  type FarmActionTile,
  type ReadinessTone,
  type SpraySafety,
} from "@/lib/farm-insights";
import { formatIstHour, formatIstTime, istDate } from "@/lib/format";
import { useLang, type Lang } from "@/lib/i18n";
import { useLocationContext, type FarmLocation } from "@/lib/location";
import { localizeLocationLine } from "@/lib/market-locale";
import { useSession } from "@/lib/session";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { HourlyForecast, WeatherResult } from "@/lib/weather.functions";
import { WeatherBentoAndExtra } from "./weather/WeatherBentoWidgets";
import { DailyForecastSection, HourlyForecastSection } from "./weather/WeatherForecastSections";
import {
  WeatherSheets,
  type ActiveWeatherSheet,
  type WeatherSkyPreference,
  type WeatherSkyTheme,
} from "./weather/WeatherSheets";

const LazyLocationDialog = lazy(() =>
  import("@/components/location-dialog").then((mod) => ({
    default: mod.LocationDialog,
  })),
);

type OkWeather = Extract<WeatherResult, { ok: true }>;

const WEATHER_CROP_STORAGE_KEY = "mm-weather-crop:v1";
const WEATHER_SKY_STORAGE_KEY = "mm-weather-sky:v1";
const WEATHER_RECENT_LOCS_KEY = "mm-weather-recent-locs:v1";

const WEATHER_CROP_OPTIONS: ReadonlyArray<{ id: string; label: Record<Lang, string> }> = [
  { id: "onion", label: { en: "Onion", mr: "कांदा", hi: "प्याज़" } },
  { id: "tomato", label: { en: "Tomato", mr: "टोमॅटो", hi: "टमाटर" } },
  { id: "grapes", label: { en: "Grapes", mr: "द्राक्षे", hi: "अंगूर" } },
  { id: "pomegranate", label: { en: "Pomegranate", mr: "डाळिंब", hi: "अनार" } },
  { id: "cotton", label: { en: "Cotton", mr: "कापूस", hi: "कपास" } },
  { id: "soybean", label: { en: "Soybean", mr: "सोयाबीन", hi: "सोयाबीन" } },
  { id: "wheat", label: { en: "Wheat", mr: "गहू", hi: "गेहूँ" } },
  { id: "sugarcane", label: { en: "Sugarcane", mr: "ऊस", hi: "गन्ना" } },
  { id: "potato", label: { en: "Potato", mr: "बटाटा", hi: "आलू" } },
  { id: "chilli", label: { en: "Chilli", mr: "मिरची", hi: "मिर्च" } },
  { id: "banana", label: { en: "Banana", mr: "केळी", hi: "केला" } },
  { id: "maize", label: { en: "Maize", mr: "मका", hi: "मक्का" } },
  { id: "all", label: { en: "All Crops", mr: "सर्व पिके", hi: "सभी फसलें" } },
];

// Deterministic atmospheric particle positions (SSR-safe, zero hydration mismatch)
const STARS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 37 + 11) % 96}%`,
  top: `${(i * 19 + 4) % 44}%`,
  size: i % 3 === 0 ? 2.4 : 1.6,
  tw: `${2.6 + (i % 5) * 0.55}s`,
  dl: `${(i % 7) * 0.42}s`,
}));

const RAIN_DROPS = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: `${(i * 41 + 5) % 98}%`,
  rf: `${0.75 + (i % 4) * 0.14}s`,
  dl: `${(i % 8) * 0.14}s`,
}));

function normalizeWeatherCropId(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean || clean === "general" || clean === "all" || clean === "all crops") return "all";
  if (clean === "grape") return "grapes";
  const matched = WEATHER_CROP_OPTIONS.find(
    (opt) => opt.id === clean || opt.label.en.toLowerCase() === clean,
  );
  return matched ? matched.id : "all";
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readLocalString(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalString(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function deriveAutoSky(data: OkWeather | null): WeatherSkyTheme {
  if (!data) return "day";
  const cur = data.current;
  const code = cur.code ?? 0;

  // Rain / drizzle / showers / thunderstorm
  if (code >= 51) return "rain";

  // Check sunrise / sunset golden window (±45 minutes)
  const nowMs = (data.observedAt ? istDate(data.observedAt) : new Date()).getTime();
  const windowMs = 45 * 60_000;
  if (data.sunset) {
    const ssMs = istDate(data.sunset).getTime();
    if (Math.abs(nowMs - ssMs) <= windowMs) return "sunset";
  }
  if (data.sunrise) {
    const srMs = istDate(data.sunrise).getTime();
    if (Math.abs(nowMs - srMs) <= windowMs) return "sunset";
  }

  if (cur.isDay === false) return "night";
  return "day";
}

function safetyHex(safety: SpraySafety): string {
  switch (safety) {
    case "good":
      return "#10b981";
    case "caution":
      return "#f59e0b";
    case "avoid":
      return "#f43f5e";
    case "night":
      return "#64748b";
  }
}

function toneToBadgeClass(tone: ReadinessTone): string {
  if (tone === "emerald") return "st-good";
  if (tone === "amber") return "st-light";
  return "st-avoid";
}

function formatScrubReadout(
  h: HourlyForecast | undefined,
  idx: number,
  lang: Lang,
  nowWord: string,
): string {
  if (!h) return "—";
  const timeTxt = idx === 0 ? nowWord : formatIstHour(h.time, lang);
  const safety = evaluateHourSprayStatus(h);
  const statusWord =
    safety === "good"
      ? lang === "mr"
        ? "फवारणी योग्य"
        : lang === "hi"
          ? "छिड़काव बढ़िया"
          : "Good to spray"
      : safety === "caution"
        ? lang === "mr"
          ? "सावधगिरी"
          : lang === "hi"
            ? "सावधान"
            : "Light caution"
        : safety === "night"
          ? lang === "mr"
            ? "रात्र"
            : lang === "hi"
              ? "रात"
              : "Night"
          : lang === "mr"
            ? "फवारणी टाळा"
            : lang === "hi"
              ? "छिड़काव टालें"
              : "Avoid spray";
  const windPart = h.wind != null ? ` · ${h.wind} km/h` : "";
  return `${timeTxt} · ${statusWord}${windPart}`;
}

const COPY: Record<
  Lang,
  {
    chooseLocation: string;
    locating: string;
    feelsLike: string;
    highShort: string;
    lowShort: string;
    humidity: string;
    wind: string;
    rain: string;
    todaysWork: string;
    timingBtn: string;
    scrubLabel: string;
    hourlyHeading: string;
    tabTempRain: string;
    tabWindSpray: string;
    now: string;
    gustShort: string;
    nightLabel: string;
    heading7: string;
    heading14: string;
    today: string;
    tomorrow: string;
    show14: string;
    show7: string;
    morningAftNgt: string;
    windSpray: string;
    humidityRain: string;
    cropTip: string;
    diseaseTitle: string;
    riskLow: string;
    riskMedium: string;
    riskHigh: string;
    diseaseDryNight: string;
    diseaseDryDay: string;
    diseaseWatch: string;
    windTitle: string;
    gustPrefix: string;
    visibilityTitle: string;
    visClear: string;
    visHazy: string;
    visLow: string;
    sunriseTitle: string;
    sunsetTitle: string;
    leftSuffix: (h: number, m: number) => string;
    inSuffix: (h: number, m: number) => string;
    extraTitle: string;
    pressure: string;
    dewPoint: string;
    uvIndex: string;
    soilWaterLoss: string;
    soilMoisture: string;
    checkImdWarnings: string;
    imdAlerts: string;
    updatedLabel: (t: string) => string;
    locationsTitle: string;
    skyThemeHeading: string;
    skyAuto: string;
    skyDay: string;
    skySunset: string;
    skyNight: string;
    skyRain: string;
    skyPearl: string;
    useGps: string;
    searchPlace: string;
    recentPlaces: string;
    cropSheetTitle: string;
    workSheetTitle: string;
    nextBestPrefix: string;
    imdSheetTitle: string;
    imdNormalNote: string;
    openImdBtn: string;
    noLocationTitle: string;
    noLocationBody: string;
    pickLocationBtn: string;
    retryBtn: string;
    errorFallback: string;
    toastUpdated: string;
  }
> = {
  en: {
    chooseLocation: "Choose location",
    locating: "Locating…",
    feelsLike: "Feels",
    highShort: "H",
    lowShort: "L",
    humidity: "Humidity",
    wind: "Wind",
    rain: "Rain",
    todaysWork: "Today's Work",
    timingBtn: "Timing",
    scrubLabel: "24h Field Window",
    hourlyHeading: "Next 24 Hours",
    tabTempRain: "Temp & Rain",
    tabWindSpray: "Wind & Spray",
    now: "Now",
    gustShort: "Gust",
    nightLabel: "Night",
    heading7: "Next 7 Days",
    heading14: "Next 14 Days",
    today: "Today",
    tomorrow: "Tomorrow",
    show14: "Show 14-day outlook",
    show7: "Show 7-day outlook",
    morningAftNgt: "Morn / Aft / Ngt",
    windSpray: "Max Wind",
    humidityRain: "Rain",
    cropTip: "Crop Tip",
    diseaseTitle: "Disease risk",
    riskLow: "Low",
    riskMedium: "Medium",
    riskHigh: "High",
    diseaseDryNight: "Dry night air",
    diseaseDryDay: "Dry, clean air",
    diseaseWatch: "Watch leaf spots",
    windTitle: "Wind & gusts",
    gustPrefix: "Gust",
    visibilityTitle: "Visibility",
    visClear: "Clear view",
    visHazy: "Light haze",
    visLow: "Low visibility",
    sunriseTitle: "Sunrise",
    sunsetTitle: "Sunset",
    leftSuffix: (h, m) => `${h}h ${m}m left`,
    inSuffix: (h, m) => `in ${h}h ${m}m`,
    extraTitle: "Extra weather info",
    pressure: "Pressure",
    dewPoint: "Dew point",
    uvIndex: "UV index",
    soilWaterLoss: "Soil water loss",
    soilMoisture: "Soil moisture",
    checkImdWarnings: "Check IMD warnings",
    imdAlerts: "IMD alerts",
    updatedLabel: (t) => `Updated ${t}`,
    locationsTitle: "Locations & Sky",
    skyThemeHeading: "Sky Preview",
    skyAuto: "Auto",
    skyDay: "Day",
    skySunset: "Golden",
    skyNight: "Night",
    skyRain: "Monsoon",
    skyPearl: "Pearl",
    useGps: "Use current GPS",
    searchPlace: "Search any village or city",
    recentPlaces: "Recent locations",
    cropSheetTitle: "Select Crop",
    workSheetTitle: "Field Work Timing",
    nextBestPrefix: "Best next window",
    imdSheetTitle: "IMD Advisory",
    imdNormalNote:
      "No severe local warning triggered right now. Check official IMD bulletins for district updates.",
    openImdBtn: "Open Official IMD Portal",
    noLocationTitle: "Select your farm location",
    noLocationBody: "Pick your village or use GPS to see spray timing and live local weather.",
    pickLocationBtn: "Choose location",
    retryBtn: "Try again",
    errorFallback: "Could not load live weather right now.",
    toastUpdated: "Weather updated",
  },
  mr: {
    chooseLocation: "ठिकाण निवडा",
    locating: "शोधत आहे…",
    feelsLike: "जाणवणारे",
    highShort: "कमाल",
    lowShort: "किमान",
    humidity: "आर्द्रता",
    wind: "वारा",
    rain: "पाऊस",
    todaysWork: "आजची कामे",
    timingBtn: "वेळ पहा",
    scrubLabel: "24 तास फवारणी वेळ",
    hourlyHeading: "पुढील 24 तास",
    tabTempRain: "तापमान व पाऊस",
    tabWindSpray: "वारा व फवारणी",
    now: "आत्ता",
    gustShort: "झोत",
    nightLabel: "रात्र",
    heading7: "पुढील 7 दिवस",
    heading14: "पुढील 14 दिवस",
    today: "आज",
    tomorrow: "उद्या",
    show14: "14 दिवसांचा अंदाज पहा",
    show7: "7 दिवसांचा अंदाज पहा",
    morningAftNgt: "सकाळ / दुपार / रात्र",
    windSpray: "कमाल वारा",
    humidityRain: "पाऊस",
    cropTip: "पीक सल्ला",
    diseaseTitle: "रोग धोका",
    riskLow: "कमी",
    riskMedium: "मध्यम",
    riskHigh: "जास्त",
    diseaseDryNight: "कोरडी रात्र",
    diseaseDryDay: "कोरडी स्वच्छ हवा",
    diseaseWatch: "पानांवरील डाग तपासा",
    windTitle: "वारा व झोत",
    gustPrefix: "झोत",
    visibilityTitle: "दृश्यमानता",
    visClear: "स्वच्छ दृश्य",
    visHazy: "हलके धूसर",
    visLow: "कमी दृश्यमानता",
    sunriseTitle: "सूर्योदय",
    sunsetTitle: "सूर्यास्त",
    leftSuffix: (h, m) => `${h} ता ${m} मि बाकी`,
    inSuffix: (h, m) => `${h} ता ${m} मि मध्ये`,
    extraTitle: "अधिक हवामान माहिती",
    pressure: "हवेचा दाब",
    dewPoint: "दव तापमान",
    uvIndex: "UV निर्देशांक",
    soilWaterLoss: "जमिनीतील पाणी घट",
    soilMoisture: "जमिनीतील ओलावा",
    checkImdWarnings: "अधिकृत IMD इशारे पहा",
    imdAlerts: "IMD इशारे",
    updatedLabel: (t) => `अपडेट ${t}`,
    locationsTitle: "ठिकाण व आकाश थीम",
    skyThemeHeading: "आकाश थीम",
    skyAuto: "ऑटो",
    skyDay: "दिवस",
    skySunset: "संध्याकाळ",
    skyNight: "रात्र",
    skyRain: "पावसाळी",
    skyPearl: "पर्ल",
    useGps: "सध्याचे GPS वापरा",
    searchPlace: "गाव किंवा शहर शोधा",
    recentPlaces: "अलीकडील ठिकाणे",
    cropSheetTitle: "पीक निवडा",
    workSheetTitle: "शेती कामाची वेळ",
    nextBestPrefix: "पुढील उत्तम वेळ",
    imdSheetTitle: "IMD हवामान इशारा",
    imdNormalNote:
      "सध्या कोणताही गंभीर स्थानिक इशारा नाही. जिल्हा अपडेट्ससाठी अधिकृत IMD पोर्टल पहा.",
    openImdBtn: "अधिकृत IMD पोर्टल उघडा",
    noLocationTitle: "तुमचे शेताचे ठिकाण निवडा",
    noLocationBody: "फवारणीची वेळ आणि स्थानिक हवामान पाहण्यासाठी गाव निवडा किंवा GPS वापरा.",
    pickLocationBtn: "ठिकाण निवडा",
    retryBtn: "पुन्हा प्रयत्न करा",
    errorFallback: "सध्या हवामान माहिती लोड होऊ शकली नाही.",
    toastUpdated: "हवामान अपडेट झाले",
  },
  hi: {
    chooseLocation: "स्थान चुनें",
    locating: "खोज रहा है…",
    feelsLike: "महसूस",
    highShort: "अधिकतम",
    lowShort: "न्यूनतम",
    humidity: "नमी",
    wind: "हवा",
    rain: "बारिश",
    todaysWork: "आज का काम",
    timingBtn: "समय देखें",
    scrubLabel: "24 घंटे छिड़काव विंडो",
    hourlyHeading: "अगले 24 घंटे",
    tabTempRain: "तापमान व बारिश",
    tabWindSpray: "हवा व छिड़काव",
    now: "अभी",
    gustShort: "झोंके",
    nightLabel: "रात",
    heading7: "अगले 7 दिन",
    heading14: "अगले 14 दिन",
    today: "आज",
    tomorrow: "कल",
    show14: "14 दिन का रुझान देखें",
    show7: "7 दिन का रुझान देखें",
    morningAftNgt: "सुबह / दोपहर / रात",
    windSpray: "अधिकतम हवा",
    humidityRain: "बारिश",
    cropTip: "फसल सलाह",
    diseaseTitle: "रोग खतरा",
    riskLow: "कम",
    riskMedium: "मध्यम",
    riskHigh: "अधिक",
    diseaseDryNight: "सूखी रात की हवा",
    diseaseDryDay: "सूखी साफ़ हवा",
    diseaseWatch: "पत्तियों पर धब्बे जाँचें",
    windTitle: "हवा व झोंके",
    gustPrefix: "झोंके",
    visibilityTitle: "दृश्यता",
    visClear: "साफ़ दृश्य",
    visHazy: "हल्की धुंध",
    visLow: "कम दृश्यता",
    sunriseTitle: "सूर्योदय",
    sunsetTitle: "सूर्यास्त",
    leftSuffix: (h, m) => `${h} घं ${m} मि बाकी`,
    inSuffix: (h, m) => `${h} घं ${m} मि में`,
    extraTitle: "अतिरिक्त मौसम जानकारी",
    pressure: "हवा का दबाव",
    dewPoint: "ओस तापमान",
    uvIndex: "UV सूचकांक",
    soilWaterLoss: "मिट्टी से पानी हानि",
    soilMoisture: "मिट्टी की नमी",
    checkImdWarnings: "IMD चेतावनी देखें",
    imdAlerts: "IMD अलर्ट",
    updatedLabel: (t) => `अपडेट ${t}`,
    locationsTitle: "स्थान व आकाश थीम",
    skyThemeHeading: "आकाश थीम",
    skyAuto: "ऑटो",
    skyDay: "दिन",
    skySunset: "शाम",
    skyNight: "रात",
    skyRain: "मानसून",
    skyPearl: "पर्ल",
    useGps: "वर्तमान GPS उपयोग करें",
    searchPlace: "गाँव या शहर खोजें",
    recentPlaces: "हाल के स्थान",
    cropSheetTitle: "फसल चुनें",
    workSheetTitle: "खेती कार्य समय",
    nextBestPrefix: "अगला बढ़िया समय",
    imdSheetTitle: "IMD सलाह",
    imdNormalNote:
      "अभी कोई गंभीर स्थानीय चेतावनी नहीं है। ज़िला अपडेट के लिए आधिकारिक IMD पोर्टल देखें।",
    openImdBtn: "आधिकारिक IMD पोर्टल खोलें",
    noLocationTitle: "अपने खेत का स्थान चुनें",
    noLocationBody: "छिड़काव का समय और स्थानीय मौसम देखने के लिए गाँव चुनें या GPS चालू करें।",
    pickLocationBtn: "स्थान चुनें",
    retryBtn: "फिर कोशिश करें",
    errorFallback: "अभी मौसम की जानकारी लोड नहीं हो सकी।",
    toastUpdated: "मौसम अपडेट हुआ",
  },
};

const AtmosphericBackdrop = memo(function AtmosphericBackdrop() {
  return (
    <div className="atmo" aria-hidden="true">
      <div className="wisp w1" />
      <div className="wisp w2" />
      {STARS.map((s) => (
        <span
          key={s.id}
          className="star"
          style={
            {
              left: s.left,
              top: s.top,
              width: s.size,
              height: s.size,
              "--tw": s.tw,
              "--dl": s.dl,
            } as CSSProperties
          }
        />
      ))}
      {RAIN_DROPS.map((d) => (
        <span
          key={d.id}
          className="drop"
          style={
            {
              left: d.left,
              "--rf": d.rf,
              "--dl": d.dl,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
});

export function WeatherPage() {
  const { lang } = useLang();
  const copy = COPY[lang];
  const { location, status: locStatus, detect, setManual } = useLocationContext();
  const { profile } = useSession();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { goToTab } = useShell();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [activeSheet, setActiveSheet] = useState<ActiveWeatherSheet>(null);
  const [activeHour, setActiveHour] = useState(0);
  const [refreshPulse, setRefreshPulse] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [cropFading, setCropFading] = useState(false);
  const [recentLocs, setRecentLocs] = useState<FarmLocation[]>(() =>
    readLocalJson<FarmLocation[]>(WEATHER_RECENT_LOCS_KEY, []),
  );

  const [skyPref, setSkyPref] = useState<WeatherSkyPreference>(() => {
    const saved = readLocalString(WEATHER_SKY_STORAGE_KEY);
    if (
      saved === "auto" ||
      saved === "day" ||
      saved === "sunset" ||
      saved === "night" ||
      saved === "rain" ||
      saved === "pearl"
    ) {
      return saved;
    }
    return "auto";
  });

  const [selectedCrop, setSelectedCrop] = useState<string>(() => {
    const saved = readLocalString(WEATHER_CROP_STORAGE_KEY);
    if (saved) return normalizeWeatherCropId(saved);
    const profCrop = profile?.saved_crops?.[0];
    return profCrop ? normalizeWeatherCropId(profCrop) : "onion";
  });

  const topBarRef = useRef<HTMLElement | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubThumbRef = useRef<HTMLDivElement | null>(null);
  const scrubReadoutRef = useRef<HTMLSpanElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const scrubDragRef = useRef<{
    active: boolean;
    pointerId: number;
    lastIdx: number;
  }>({ active: false, pointerId: -1, lastIdx: 0 });

  const weatherQuery = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));
  const data: OkWeather | null = weatherQuery.data?.ok ? weatherQuery.data : null;

  const activeSky: WeatherSkyTheme = useMemo(
    () => (skyPref === "auto" ? deriveAutoSky(data) : skyPref),
    [data, skyPref],
  );

  // Sync recent locations when user switches to a real location
  useEffect(() => {
    if (!location?.place && !location?.district) return;
    setRecentLocs((prev) => {
      const filtered = prev.filter(
        (item) => !(item.place === location.place && item.district === location.district),
      );
      const next = [location, ...filtered].slice(0, 4);
      writeLocalString(WEATHER_RECENT_LOCS_KEY, JSON.stringify(next));
      return next;
    });
  }, [location]);

  useEffect(() => {
    if (location?.district) {
      track("weather_lookup", { label: location.district });
    }
  }, [location?.district]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = 0;
      setToastMsg(null);
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Zero-re-render passive rAF scroll handler for top-bar scrolled state + hero collapse
  useEffect(() => {
    let rafId = 0;
    let prevScrolled = false;

    const applyScroll = () => {
      rafId = 0;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const nextScrolled = y > 88;
      if (nextScrolled !== prevScrolled) {
        prevScrolled = nextScrolled;
        topBarRef.current?.classList.toggle("scrolled", nextScrolled);
      }
      if (heroRef.current) {
        const p = Math.min(1, Math.max(0, y / 160));
        heroRef.current.style.opacity = `${(1 - p * 0.65).toFixed(3)}`;
        heroRef.current.style.transform = `translate3d(0, ${(p * -12).toFixed(1)}px, 0) scale(${(1 - p * 0.04).toFixed(3)})`;
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(applyScroll);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Sheet scroll-lock safety (always unlocks on close/unmount)
  useEffect(() => {
    if (!activeSheet || typeof document === "undefined") return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [activeSheet]);

  // Esc key & Android hardware back button close open sheet without leaving /weather
  useEffect(() => {
    const dismiss = (): boolean => {
      if (activeSheet) {
        setActiveSheet(null);
        return true;
      }
      if (dialogOpen) {
        setDialogOpen(false);
        return true;
      }
      return false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismiss()) e.preventDefault();
    };
    const onAndroidBack = (e: Event) => {
      if (dismiss()) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(ANDROID_BACK_EVENT, onAndroidBack);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(ANDROID_BACK_EVENT, onAndroidBack);
    };
  }, [activeSheet, dialogOpen]);

  const handleBack = () => {
    if (goToTab?.(0)) return;
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/home" });
  };

  const handleRefresh = async () => {
    if (!location || weatherQuery.isFetching) return;
    setRefreshPulse(true);
    await weatherQuery.refetch();
    window.setTimeout(() => setRefreshPulse(false), 550);
    showToast(copy.toastUpdated);
  };

  const handleSelectSky = (pref: WeatherSkyPreference) => {
    setSkyPref(pref);
    writeLocalString(WEATHER_SKY_STORAGE_KEY, pref);
  };

  const handleSelectCrop = (cropId: string) => {
    const clean = normalizeWeatherCropId(cropId);
    setCropFading(true);
    window.setTimeout(() => {
      setSelectedCrop(clean);
      writeLocalString(WEATHER_CROP_STORAGE_KEY, clean);
      setCropFading(false);
    }, 120);
  };

  // Synced 24h hourly array (index 0 matches live current fields)
  const next24 = useMemo<HourlyForecast[]>(() => {
    if (!data || data.hourly.length === 0) return [];
    const cur = data.current;
    const slice = data.hourly.slice(0, 24);
    const first = slice[0]!;
    return [
      {
        ...first,
        temperature: cur.temperature,
        isDay: cur.isDay !== null ? cur.isDay : first.isDay,
        humidity: cur.humidity !== null ? cur.humidity : (first.humidity ?? null),
        rainChance: cur.rainChance !== null ? cur.rainChance : (first.rainChance ?? null),
        uvIndex: cur.uvIndex !== null ? cur.uvIndex : (first.uvIndex ?? null),
        wind: cur.wind !== null ? cur.wind : (first.wind ?? null),
        windGust: cur.windGust !== null ? cur.windGust : (first.windGust ?? null),
      },
      ...slice.slice(1),
    ];
  }, [data]);

  // Dynamic scrub track gradient from real hourly spray statuses
  const scrubGradient = useMemo(() => {
    if (next24.length < 2) return "linear-gradient(90deg, #10b981 0%, #f59e0b 100%)";
    const stops = next24.map((h, i) => {
      const pct = Math.round((i / (next24.length - 1)) * 100);
      return `${safetyHex(evaluateHourSprayStatus(h))} ${pct}%`;
    });
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  }, [next24]);

  // Keep scrub thumb & readout synced when activeHour changes (from tapping hourly columns)
  useEffect(() => {
    const track = scrubTrackRef.current;
    const thumb = scrubThumbRef.current;
    const readout = scrubReadoutRef.current;
    if (!track || !thumb || next24.length === 0) return;
    const maxIdx = Math.max(1, next24.length - 1);
    const clamped = Math.min(Math.max(0, activeHour), next24.length - 1);
    const px = (clamped / maxIdx) * track.clientWidth;
    thumb.style.transform = `translate3d(${px}px, 0, 0)`;
    if (readout) {
      readout.textContent = formatScrubReadout(next24[clamped], clamped, lang, copy.now);
    }
  }, [activeHour, next24, lang, copy.now]);

  const updateScrubFromClientX = useCallback(
    (clientX: number): number => {
      const track = scrubTrackRef.current;
      const thumb = scrubThumbRef.current;
      const readout = scrubReadoutRef.current;
      if (!track || !thumb || next24.length === 0) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      const idx = Math.round(ratio * Math.max(0, next24.length - 1));
      const px = ratio * rect.width;
      thumb.style.transform = `translate3d(${px}px, 0, 0)`;
      if (readout) {
        readout.textContent = formatScrubReadout(next24[idx], idx, lang, copy.now);
      }
      return idx;
    },
    [copy.now, lang, next24],
  );

  const onScrubPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubThumbRef.current?.classList.add("dragging");
    const idx = updateScrubFromClientX(e.clientX);
    scrubDragRef.current = { active: true, pointerId: e.pointerId, lastIdx: idx };
  };

  const onScrubPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = scrubDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.lastIdx = updateScrubFromClientX(e.clientX);
  };

  const onScrubPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = scrubDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = -1;
    scrubThumbRef.current?.classList.remove("dragging");
    setActiveHour(st.lastIdx);
  };

  const localizedLoc = useMemo(() => {
    if (!location) return null;
    return localizeLocationLine(
      {
        place: location.city || location.place || location.district,
        district: location.district,
        state: location.state,
      },
      lang,
    );
  }, [location, lang]);

  const placeLabel = localizedLoc?.primary || copy.chooseLocation;

  const readinessTiles = useMemo<FarmActionTile[]>(
    () => (data ? computeFarmReadiness(data, lang) : []),
    [data, lang],
  );

  const heroHighLow = useMemo(
    () => (data ? getHeroHighLow(data) : { high: null, low: null }),
    [data],
  );
  const nextSafeSpray = useMemo(
    () => (data ? findNextOptimalSprayWindow(data, lang) : null),
    [data, lang],
  );

  const cropActions = useMemo(
    () =>
      data
        ? buildCropWeatherActions(data, selectedCrop === "all" ? null : selectedCrop, lang)
        : null,
    [data, lang, selectedCrop],
  );

  const activeCropOption =
    WEATHER_CROP_OPTIONS.find((c) => c.id === selectedCrop) ??
    WEATHER_CROP_OPTIONS[WEATHER_CROP_OPTIONS.length - 1]!;

  // Real severe-weather advisory (never hardcoded!)
  const severeBanner = useMemo(() => {
    if (!data) return null;
    const cur = data.current;
    const today = data.days[0];
    const pres = classifySeaLevelPressure(cur.pressure, cur.pressureDelta6h, lang);

    if ((cur.code ?? 0) >= 95) {
      return lang === "mr"
        ? "वादळी पाऊस व विजांचा धोका — सुरक्षित ठिकाणी राहा."
        : lang === "hi"
          ? "आँधी-तूफ़ान और बिजली का खतरा — सुरक्षित स्थान पर रहें।"
          : "Thunderstorm alert — stay indoors and avoid open fields.";
    }
    if ((today?.rainMm ?? 0) >= 30) {
      return lang === "mr"
        ? `जोरदार पावसाची शक्यता (${today?.rainMm} mm) — कापलेला माल सुरक्षित ठेवा.`
        : lang === "hi"
          ? `तेज़ बारिश के आसार (${today?.rainMm} mm) — कटी फसल सुरक्षित रखें।`
          : `Heavy rainfall forecast (${today?.rainMm} mm) — protect harvested produce.`;
    }
    if ((today?.max ?? 0) >= 41) {
      return lang === "mr"
        ? `उष्णतेची लाट (${today?.max}°C) — दुपारी 11–4 उन्हातील काम टाळा.`
        : lang === "hi"
          ? `लू / भीषण गर्मी (${today?.max}°C) — दोपहर 11–4 धूप में काम न करें।`
          : `Heatwave conditions (${today?.max}°C) — avoid fieldwork 11 AM–4 PM.`;
    }
    if ((cur.windGust ?? 0) >= 38 || (cur.wind ?? 0) >= 32) {
      return lang === "mr"
        ? `जोराचा वारा (झोत ${cur.windGust ?? cur.wind} km/h) — फवारणी थांबवा.`
        : lang === "hi"
          ? `तेज़ हवा (झोंके ${cur.windGust ?? cur.wind} km/h) — छिड़काव रोकें।`
          : `Strong winds (gusts ${cur.windGust ?? cur.wind} km/h) — avoid spraying.`;
    }
    if (pres.isUnsettled) {
      return lang === "mr"
        ? "हवेचा दाब कमी आहे — पुढील 24 तासांत ढग किंवा वारा वाढू शकतो."
        : lang === "hi"
          ? "हवा का दबाव कम है — अगले 24 घंटों में बादल या हवा बढ़ सकती है।"
          : "Unsettled weather system nearby — watch for shifting clouds or gusts.";
    }
    return null;
  }, [data, lang]);

  const updatedTime = useMemo(() => {
    if (!data) return "";
    return data.observedAt
      ? formatIstTime(istDate(data.observedAt), lang)
      : formatIstTime(new Date(data.updatedAt), lang);
  }, [data, lang]);

  const scrubTickLabels = useMemo(() => {
    if (next24.length < 4) return [copy.now, "+6h", "+12h", "+18h", "+23h"];
    return [
      copy.now,
      formatIstHour(next24[6]?.time ?? "", lang),
      formatIstHour(next24[12]?.time ?? "", lang),
      formatIstHour(next24[18]?.time ?? "", lang),
      formatIstHour(next24[next24.length - 1]?.time ?? "", lang),
    ];
  }, [copy.now, lang, next24]);

  return (
    <div className="mm-weather-root" data-sky={activeSky} data-lang={lang}>
      <div className="shell">
        <AtmosphericBackdrop />

        {/* Floating Top Bar */}
        <header ref={topBarRef} className="top-bar">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="nav-circle lg-pill"
          >
            <ChevronLeft className="size-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet("locations")}
            className="loc-capsule lg-pill"
          >
            <span className="loc-dot" aria-hidden="true" />
            <span className="loc-name">
              {locStatus === "locating" ? copy.locating : placeLabel}
            </span>
            {data && (
              <span className="loc-mini tabular">
                · {data.current.temperature}° {shortConditionLabel(data.current.code, lang)}
              </span>
            )}
            <ChevronDown className="size-3.5 shrink-0 opacity-75" />
          </button>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={weatherQuery.isFetching || !location}
            aria-label="Refresh weather"
            className={`nav-circle lg-pill${weatherQuery.isFetching ? " spinning" : ""}`}
          >
            <RefreshCw className="size-4" />
          </button>
        </header>

        <main className={`main${refreshPulse ? " refreshing" : ""}`}>
          {!location ? (
            <section className="card mt-6 py-8 text-center">
              <MapPin className="mx-auto size-8" style={{ color: "var(--emerald)" }} />
              <h2 className="mt-3 text-[17px] font-bold">{copy.noLocationTitle}</h2>
              <p className="mt-1.5 text-[13px]" style={{ color: "var(--ink-sec)" }}>
                {copy.noLocationBody}
              </p>
              <div className="mt-5 flex justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void detect()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold text-white"
                  style={{ background: "var(--emerald)" }}
                >
                  <Crosshair className="size-4" />
                  <span>{copy.useGps}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDialogOpen(true)}
                  className="inline-flex h-10 items-center rounded-full px-4 text-[13px] font-bold"
                  style={{ background: "var(--seg-track)", color: "var(--ink)" }}
                >
                  {copy.pickLocationBtn}
                </button>
              </div>
            </section>
          ) : weatherQuery.isLoading && !data ? (
            <section className="card mt-6 space-y-3 py-8 text-center">
              <div className="mx-auto h-14 w-28 animate-pulse rounded-2xl bg-current opacity-15" />
              <div className="mx-auto h-4 w-44 animate-pulse rounded-full bg-current opacity-15" />
              <div className="mx-auto h-8 w-56 animate-pulse rounded-full bg-current opacity-10" />
            </section>
          ) : !data ? (
            <section className="card mt-6 py-8 text-center">
              <p className="text-[14px] font-semibold">{copy.errorFallback}</p>
              <button
                type="button"
                onClick={() => void weatherQuery.refetch()}
                className="mt-4 inline-flex h-10 items-center rounded-full px-5 text-[13px] font-bold text-white"
                style={{ background: "var(--emerald)" }}
              >
                {copy.retryBtn}
              </button>
            </section>
          ) : (
            <>
              {/* Hero */}
              <section ref={heroRef} className="hero">
                <p className="hero-temp tabular">{data.current.temperature}°</p>
                <h1 className="hero-cond">{conditionLabel(data.current.code, lang)}</h1>
                <p className="hero-meta tabular">
                  {data.current.apparent !== null
                    ? `${copy.feelsLike} ${data.current.apparent}°`
                    : ""}
                  {heroHighLow.high !== null ? ` · ${copy.highShort} ${heroHighLow.high}°` : ""}
                  {heroHighLow.low !== null ? ` · ${copy.lowShort} ${heroHighLow.low}°` : ""}
                </p>

                <div className="insight-pill">
                  <span className="insight-dot" aria-hidden="true" />
                  <span>{heroFarmerVerdict(data, lang)}</span>
                </div>

                <div className="stat-row">
                  <div className="stat-cap">
                    <div className="stat-lbl">{copy.humidity}</div>
                    <div className="stat-val tabular">
                      {data.current.humidity !== null ? `${data.current.humidity}%` : "—"}
                    </div>
                  </div>
                  <div className="stat-cap">
                    <div className="stat-lbl">{copy.wind}</div>
                    <div className="stat-val tabular">
                      {data.current.wind !== null ? `${data.current.wind} km/h` : "—"}
                    </div>
                  </div>
                  <div className="stat-cap">
                    <div className="stat-lbl">{copy.rain}</div>
                    <div className="stat-val tabular">
                      {data.days[0]?.rainChance != null ? `${data.days[0].rainChance}%` : "0%"}
                    </div>
                  </div>
                </div>
              </section>

              {/* Severe Advisory Banner (only when real threshold triggers) */}
              {severeBanner && (
                <section className="advisory">
                  <AlertTriangle className="advisory-icon size-4.5" />
                  <div className="min-w-0 flex-1">
                    <div className="advisory-text">{severeBanner}</div>
                    <button
                      type="button"
                      onClick={() => setActiveSheet("imd")}
                      className="advisory-cta"
                    >
                      <span>{copy.checkImdWarnings}</span>
                      <ExternalLink className="size-3" />
                    </button>
                  </div>
                </section>
              )}

              {/* Today's Work + Signature 24h Field Window Scrub Timeline */}
              <section className="card">
                <div className="card-head">
                  <h2 className="card-title">{copy.todaysWork}</h2>
                  <button
                    type="button"
                    onClick={() => setActiveSheet("work")}
                    className="card-link"
                  >
                    <span>{copy.timingBtn}</span>
                    <ChevronRight className="size-3.5" />
                  </button>
                </div>

                <div className="work-grid">
                  {readinessTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => setActiveSheet("work")}
                      className="work-tile"
                    >
                      <span className="work-name">{tile.title}</span>
                      <span className={`work-badge ${toneToBadgeClass(tile.tone)}`}>
                        {tile.status}
                      </span>
                      <span className="work-sub tabular">{tile.subline}</span>
                    </button>
                  ))}
                </div>

                <div className="hairline-div" />

                <div className="scrub-zone">
                  <div className="scrub-head">
                    <span className="scrub-label">{copy.scrubLabel}</span>
                    <span ref={scrubReadoutRef} className="scrub-readout tabular">
                      {formatScrubReadout(next24[activeHour], activeHour, lang, copy.now)}
                    </span>
                  </div>

                  <div
                    ref={scrubTrackRef}
                    role="slider"
                    aria-label={copy.scrubLabel}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(0, next24.length - 1)}
                    aria-valuenow={activeHour}
                    tabIndex={0}
                    onPointerDown={onScrubPointerDown}
                    onPointerMove={onScrubPointerMove}
                    onPointerUp={onScrubPointerEnd}
                    onPointerCancel={onScrubPointerEnd}
                    className="scrub-track"
                    style={{ background: scrubGradient }}
                  >
                    <div ref={scrubThumbRef} aria-hidden="true" className="scrub-thumb" />
                  </div>

                  <div className="scrub-ticks tabular">
                    {scrubTickLabels.map((lbl, idx) => (
                      <span key={idx}>{lbl}</span>
                    ))}
                  </div>
                </div>
              </section>

              {/* Next 24 Hours Morphing SVG Spline */}
              <HourlyForecastSection
                hourly={next24}
                activeHour={activeHour}
                onSelectHour={setActiveHour}
                lang={lang}
                labels={{
                  heading: copy.hourlyHeading,
                  tabTempRain: copy.tabTempRain,
                  tabWindSpray: copy.tabWindSpray,
                  now: copy.now,
                  gustShort: copy.gustShort,
                  nightLabel: copy.nightLabel,
                }}
              />

              {/* Next 7 / 14 Days Global-Scale Forecast */}
              <DailyForecastSection
                days={data.days}
                currentTemp={data.current.temperature}
                heroHighLow={heroHighLow}
                lang={lang}
                labels={{
                  heading7: copy.heading7,
                  heading14: copy.heading14,
                  today: copy.today,
                  tomorrow: copy.tomorrow,
                  show14: copy.show14,
                  show7: copy.show7,
                  morningAftNgt: copy.morningAftNgt,
                  windSpray: copy.windSpray,
                  humidityRain: copy.humidityRain,
                }}
              />

              {/* Crop Tip Card */}
              {cropActions && (
                <section className="card">
                  <div className="card-head">
                    <h2 className="card-title">
                      <Sprout className="size-3.5" style={{ color: "#10b981" }} />
                      <span>{copy.cropTip}</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveSheet("crop")}
                      className="crop-pill"
                    >
                      <span>{activeCropOption.label[lang]}</span>
                      <ChevronDown className="size-3" />
                    </button>
                  </div>

                  <div className="crop-body" style={{ opacity: cropFading ? 0.35 : 1 }}>
                    {cropActions.bullets.map((line, i) => (
                      <div key={i} className="crop-line">
                        <span className="crop-dot" aria-hidden="true" />
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 2x2 Bento Micro-Widgets + Extra Weather Info Drawer */}
              <WeatherBentoAndExtra
                data={data}
                lang={lang}
                labels={{
                  diseaseTitle: copy.diseaseTitle,
                  riskLow: copy.riskLow,
                  riskMedium: copy.riskMedium,
                  riskHigh: copy.riskHigh,
                  diseaseDryNight: copy.diseaseDryNight,
                  diseaseDryDay: copy.diseaseDryDay,
                  diseaseWatch: copy.diseaseWatch,
                  windTitle: copy.windTitle,
                  gustPrefix: copy.gustPrefix,
                  visibilityTitle: copy.visibilityTitle,
                  visClear: copy.visClear,
                  visHazy: copy.visHazy,
                  visLow: copy.visLow,
                  sunriseTitle: copy.sunriseTitle,
                  sunsetTitle: copy.sunsetTitle,
                  leftSuffix: copy.leftSuffix,
                  inSuffix: copy.inSuffix,
                  extraTitle: copy.extraTitle,
                  pressure: copy.pressure,
                  dewPoint: copy.dewPoint,
                  uvIndex: copy.uvIndex,
                  soilWaterLoss: copy.soilWaterLoss,
                  soilMoisture: copy.soilMoisture,
                }}
              />

              {/* Footer */}
              <footer className="footer">
                <span className="tabular">
                  {data.source} · {copy.updatedLabel(updatedTime)}
                </span>
                <button type="button" onClick={() => setActiveSheet("imd")} className="footer-link">
                  <span>{copy.imdAlerts}</span>
                  <ExternalLink className="size-3" />
                </button>
              </footer>
            </>
          )}
        </main>
      </div>

      {/* Portaled Toast */}
      {toastMsg &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="mm-weather-portal" data-sky={activeSky} data-lang={lang}>
            <div role="status" aria-live="polite" className="toast">
              {toastMsg}
            </div>
          </div>,
          document.body,
        )}

      {/* 4 Solid Opaque Drag-to-Dismiss Sheets */}
      <WeatherSheets
        activeSheet={activeSheet}
        activeSky={activeSky}
        skyPref={skyPref}
        lang={lang}
        currentLocation={location}
        recentLocations={recentLocs}
        cropOptions={WEATHER_CROP_OPTIONS}
        selectedCrop={selectedCrop}
        readinessTiles={readinessTiles}
        nextBestWindow={nextSafeSpray?.label ?? null}
        severeBanner={severeBanner}
        onClose={() => setActiveSheet(null)}
        onSelectSky={handleSelectSky}
        onDetectGps={() => void detect()}
        onOpenLocationSearch={() => setDialogOpen(true)}
        onSelectRecentLocation={(loc) => {
          void setManual({
            state: loc.state,
            district: loc.district,
            city: loc.city || loc.place,
            latitude: loc.latitude,
            longitude: loc.longitude,
          });
        }}
        onSelectCrop={handleSelectCrop}
        labels={{
          locationsTitle: copy.locationsTitle,
          skyThemeHeading: copy.skyThemeHeading,
          skyAuto: copy.skyAuto,
          skyDay: copy.skyDay,
          skySunset: copy.skySunset,
          skyNight: copy.skyNight,
          skyRain: copy.skyRain,
          skyPearl: copy.skyPearl,
          useGps: copy.useGps,
          searchPlace: copy.searchPlace,
          recentPlaces: copy.recentPlaces,
          cropSheetTitle: copy.cropSheetTitle,
          workSheetTitle: copy.workSheetTitle,
          nextBestPrefix: copy.nextBestPrefix,
          imdSheetTitle: copy.imdSheetTitle,
          imdNormalNote: copy.imdNormalNote,
          openImdBtn: copy.openImdBtn,
        }}
      />

      {/* Real Village/City Search Dialog */}
      {dialogOpen && (
        <Suspense fallback={null}>
          <LazyLocationDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            currentLocation={location}
            onSave={async (sel) => {
              await setManual({
                state: sel.state,
                district: sel.district,
                city: sel.village || sel.taluka,
                taluka: sel.taluka,
                village: sel.village,
                ...(sel.latitude != null && sel.longitude != null
                  ? { latitude: sel.latitude, longitude: sel.longitude }
                  : {}),
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
