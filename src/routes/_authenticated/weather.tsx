import { lazy, memo, Suspense, useEffect, useMemo, useState } from "react";
import { createFileRoute, useCanGoBack, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Crosshair,
  Droplets,
  ExternalLink,
  Eye,
  MapPin,
  Moon,
  RefreshCw,
  ShieldCheck,
  Snowflake,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Wheat,
  Wind,
} from "lucide-react";

import { Screen, useShell } from "@/components/app-shell";
import { CardSkeleton, StatSkeleton } from "@/components/skeletons";
import { track } from "@/lib/analytics";
import {
  assessFungalRisk,
  buildCropWeatherActions,
  classifySeaLevelPressure,
  classifyWindSpeed,
  compassDirection,
  computeFarmReadiness,
  conditionLabel,
  evaluateHourSprayStatus,
  heroFarmerVerdict,
  summarizeDayForFarmer,
  uvLabel,
  type FarmActionTile,
  type ReadinessTone,
  type SpraySafety,
} from "@/lib/farm-insights";
import {
  formatIstHour,
  formatIstTime,
  formatIstWeekday,
  istDate,
} from "@/lib/format";
import { useLang, type Lang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { localizeLocationLine } from "@/lib/market-locale";
import { buildPageHead } from "@/lib/seo";
import { useSession } from "@/lib/session";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { HourlyForecast, WeatherDay, WeatherResult } from "@/lib/weather.functions";

const LazyLocationDialog = lazy(() =>
  import("@/components/location-dialog").then((mod) => ({
    default: mod.LocationDialog,
  })),
);

export const Route = createFileRoute("/_authenticated/weather")({
  head: () =>
    buildPageHead({
      title: "Farm Weather | MarketMitra",
      description:
        "Simple, farmer-first weather for Indian farms: spray, irrigation, and harvest readiness, 24h wind & rain timeline, and 14-day outlook.",
      path: "/weather",
    }),
  component: WeatherPage,
});

type OkWeather = Extract<WeatherResult, { ok: true }>;

/* ============================================================================
   UI COPY (en / mr / hi — Simple farmer language, Western digits 0-9)
   ============================================================================ */

const WEATHER_COPY: Record<
  Lang,
  {
    pageTitle: string;
    chooseLocation: string;
    locating: string;
    feelsLike: string;
    highShort: string;
    lowShort: string;
    humidity: string;
    wind: string;
    rain: string;
    farmActionHeading: string;
    tapHint: string;
    nextBestWindow: string;
    hourlyHeading: string;
    tabTempRain: string;
    tabWindSpray: string;
    nowLabel: string;
    legendGood: string;
    legendCaution: string;
    legendAvoid: string;
    legendNight: string;
    next7DaysHeading: string;
    week2Heading: string;
    show14Day: string;
    showLess7: string;
    todayLabel: string;
    tomorrowLabel: string;
    dayRain: string;
    dayWind: string;
    cropTipTitle: (crop: string | null) => string;
    diseaseRiskTitle: string;
    riskLow: string;
    riskMedium: string;
    riskHigh: string;
    diseaseSubDryNight: string;
    diseaseSubDryDay: string;
    diseaseSubWatch: string;
    windGustsTitle: string;
    visibilityTitle: string;
    visMandiClear: string;
    visHazy: string;
    visLow: string;
    sunriseTitle: string;
    sunsetTitle: string;
    inApproxHours: (hrs: number, mins: number) => string;
    moreDetailsTitle: string;
    pressureLabel: string;
    evaporationLabel: string;
    dewPointLabel: string;
    uvLabelTitle: string;
    peakToday: (val: number) => string;
    peakTomorrow: (val: number) => string;
    imdLinkLabel: string;
    checkImdWarnings: string;
    updatedLabel: (time: string) => string;
    noLocationTitle: string;
    noLocationBody: string;
    pickLocationBtn: string;
    useGpsBtn: string;
    retryBtn: string;
    errorFallback: string;
  }
> = {
  en: {
    pageTitle: "Weather",
    chooseLocation: "Choose location",
    locating: "Locating…",
    feelsLike: "Feels",
    highShort: "H",
    lowShort: "L",
    humidity: "Humidity",
    wind: "Wind",
    rain: "Rain",
    farmActionHeading: "Farm Action Now",
    tapHint: "Tap for details",
    nextBestWindow: "Best next window",
    hourlyHeading: "Next 24 Hours",
    tabTempRain: "Temp & Rain",
    tabWindSpray: "Wind & Spray",
    nowLabel: "Now",
    legendGood: "Good",
    legendCaution: "Caution",
    legendAvoid: "Avoid",
    legendNight: "Night",
    next7DaysHeading: "Next 7 days",
    week2Heading: "Week 2 · Rough trend",
    show14Day: "Show 14-day outlook",
    showLess7: "Show less (7 days)",
    todayLabel: "Today",
    tomorrowLabel: "Tomorrow",
    dayRain: "Rain",
    dayWind: "Wind / Gusts",
    cropTipTitle: (crop) => (crop ? `${crop} Tip` : "Field Tip"),
    diseaseRiskTitle: "Disease risk",
    riskLow: "Low",
    riskMedium: "Medium",
    riskHigh: "High",
    diseaseSubDryNight: "Dry night air",
    diseaseSubDryDay: "Dry, clean air",
    diseaseSubWatch: "Watch leaf spots",
    windGustsTitle: "Wind & gusts",
    visibilityTitle: "Visibility",
    visMandiClear: "Clear for mandi",
    visHazy: "Light haze",
    visLow: "Low visibility",
    sunriseTitle: "Sunrise",
    sunsetTitle: "Sunset",
    inApproxHours: (h, m) => (m >= 30 ? `in ~${h + 1}h` : `in ~${h}h`),
    moreDetailsTitle: "More details",
    pressureLabel: "Sea-level pressure",
    evaporationLabel: "Evaporation (ET₀)",
    dewPointLabel: "Dew point",
    uvLabelTitle: "UV index",
    peakToday: (v) => `Peak ${v} today`,
    peakTomorrow: (v) => `Peak ${v} tomorrow`,
    imdLinkLabel: "IMD alerts",
    checkImdWarnings: "Check IMD warnings",
    updatedLabel: (t) => `Updated ${t}`,
    noLocationTitle: "Select your farm location",
    noLocationBody: "Pick your village or use GPS to see spray timing and local weather.",
    pickLocationBtn: "Choose location",
    useGpsBtn: "Use GPS",
    retryBtn: "Try again",
    errorFallback: "Could not load live weather right now.",
  },
  mr: {
    pageTitle: "हवामान",
    chooseLocation: "ठिकाण निवडा",
    locating: "शोधत आहे…",
    feelsLike: "जाणवणारे",
    highShort: "कमाल",
    lowShort: "किमान",
    humidity: "आर्द्रता",
    wind: "वारा",
    rain: "पाऊस",
    farmActionHeading: "आजची शेती सज्जता",
    tapHint: "तपशीलासाठी टॅप करा",
    nextBestWindow: "पुढील उत्तम वेळ",
    hourlyHeading: "पुढील 24 तास",
    tabTempRain: "तापमान व पाऊस",
    tabWindSpray: "वारा व फवारणी",
    nowLabel: "आत्ता",
    legendGood: "योग्य",
    legendCaution: "सावध",
    legendAvoid: "टाळा",
    legendNight: "रात्र",
    next7DaysHeading: "पुढील 7 दिवस",
    week2Heading: "आठवडा 2 · प्राथमिक कल",
    show14Day: "14 दिवसांचा अंदाज पहा",
    showLess7: "कमी पहा (7 दिवस)",
    todayLabel: "आज",
    tomorrowLabel: "उद्या",
    dayRain: "पाऊस",
    dayWind: "वारा / झोत",
    cropTipTitle: (crop) => (crop ? `${crop} सल्ला` : "शेती सल्ला"),
    diseaseRiskTitle: "रोग धोका",
    riskLow: "कमी",
    riskMedium: "मध्यम",
    riskHigh: "जास्त",
    diseaseSubDryNight: "कोरडी रात्र",
    diseaseSubDryDay: "कोरडी स्वच्छ हवा",
    diseaseSubWatch: "पानांवरील डाग तपासा",
    windGustsTitle: "वारा व झोत",
    visibilityTitle: "दृश्यमानता",
    visMandiClear: "प्रवासासाठी स्वच्छ",
    visHazy: "हलके धूसर",
    visLow: "कमी दृश्यमानता",
    sunriseTitle: "सूर्योदय",
    sunsetTitle: "सूर्यास्त",
    inApproxHours: (h, m) => `सुमारे ${m >= 30 ? h + 1 : h} तासांत`,
    moreDetailsTitle: "अधिक तपशील",
    pressureLabel: "समुद्रसपाटी दाब",
    evaporationLabel: "बाष्पीभवन (ET₀)",
    dewPointLabel: "दवबिंदू",
    uvLabelTitle: "UV निर्देशांक",
    peakToday: (v) => `आज कमाल ${v}`,
    peakTomorrow: (v) => `उद्या कमाल ${v}`,
    imdLinkLabel: "IMD इशारे",
    checkImdWarnings: "अधिकृत IMD इशारे पहा",
    updatedLabel: (t) => `अपडेट ${t}`,
    noLocationTitle: "तुमचे शेताचे ठिकाण निवडा",
    noLocationBody: "फवारणीची वेळ आणि स्थानिक हवामान पाहण्यासाठी गाव निवडा किंवा GPS वापरा.",
    pickLocationBtn: "ठिकाण निवडा",
    useGpsBtn: "GPS वापरा",
    retryBtn: "पुन्हा प्रयत्न करा",
    errorFallback: "सध्या हवामान माहिती लोड होऊ शकली नाही.",
  },
  hi: {
    pageTitle: "मौसम",
    chooseLocation: "स्थान चुनें",
    locating: "खोज रहा है…",
    feelsLike: "महसूस",
    highShort: "अधिकतम",
    lowShort: "न्यूनतम",
    humidity: "नमी",
    wind: "हवा",
    rain: "बारिश",
    farmActionHeading: "आज की खेती तैयारी",
    tapHint: "विवरण के लिए टैप करें",
    nextBestWindow: "अगला बढ़िया समय",
    hourlyHeading: "अगले 24 घंटे",
    tabTempRain: "तापमान व बारिश",
    tabWindSpray: "हवा व छिड़काव",
    nowLabel: "अभी",
    legendGood: "बढ़िया",
    legendCaution: "सावधान",
    legendAvoid: "टालें",
    legendNight: "रात",
    next7DaysHeading: "अगले 7 दिन",
    week2Heading: "सप्ताह 2 · मोटा रुझान",
    show14Day: "14 दिन का रुझान देखें",
    showLess7: "कम देखें (7 दिन)",
    todayLabel: "आज",
    tomorrowLabel: "कल",
    dayRain: "बारिश",
    dayWind: "हवा / झोंके",
    cropTipTitle: (crop) => (crop ? `${crop} सलाह` : "खेत सलाह"),
    diseaseRiskTitle: "रोग खतरा",
    riskLow: "कम",
    riskMedium: "मध्यम",
    riskHigh: "अधिक",
    diseaseSubDryNight: "सूखी रात की हवा",
    diseaseSubDryDay: "सूखी साफ़ हवा",
    diseaseSubWatch: "पत्तियों पर धब्बे जाँचें",
    windGustsTitle: "हवा व झोंके",
    visibilityTitle: "दृश्यता",
    visMandiClear: "मंडी जाने को साफ़",
    visHazy: "हल्की धुंध",
    visLow: "कम दृश्यता",
    sunriseTitle: "सूर्योदय",
    sunsetTitle: "सूर्यास्त",
    inApproxHours: (h, m) => `लगभग ${m >= 30 ? h + 1 : h} घंटे में`,
    moreDetailsTitle: "अधिक विवरण",
    pressureLabel: "समुद्र-तल दबाव",
    evaporationLabel: "वाष्पीकरण (ET₀)",
    dewPointLabel: "ओस बिंदु",
    uvLabelTitle: "UV इंडेक्स",
    peakToday: (v) => `आज अधिकतम ${v}`,
    peakTomorrow: (v) => `कल अधिकतम ${v}`,
    imdLinkLabel: "IMD अलर्ट",
    checkImdWarnings: "IMD चेतावनी देखें",
    updatedLabel: (t) => `अपडेट ${t}`,
    noLocationTitle: "अपने खेत का स्थान चुनें",
    noLocationBody: "छिड़काव का समय और स्थानीय मौसम देखने के लिए गाँव चुनें या GPS चालू करें।",
    pickLocationBtn: "स्थान चुनें",
    useGpsBtn: "GPS उपयोग करें",
    retryBtn: "फिर कोशिश करें",
    errorFallback: "अभी मौसम की जानकारी लोड नहीं हो सकी।",
  },
};

/* ============================================================================
   ICONS & TONE HELPERS (Strict day/night icon discipline — never sun at night!)
   ============================================================================ */

function WeatherIcon({
  code,
  isDay,
  className = "size-5",
}: {
  code: number | null;
  isDay?: boolean | null;
  className?: string;
}) {
  if (code === null) return <Cloud className={`${className} text-slate-400`} />;
  if (isDay === false) {
    if (code <= 1) return <Moon className={`${className} text-sky-200`} />;
    if (code <= 3) return <CloudMoon className={`${className} text-sky-200`} />;
  }
  if (code === 0) return <Sun className={`${className} text-amber-500 dark:text-amber-400`} />;
  if (code <= 2) return <CloudSun className={`${className} text-amber-500 dark:text-amber-300`} />;
  if (code === 3) return <Cloud className={`${className} text-slate-400 dark:text-slate-300`} />;
  if (code <= 48) return <CloudFog className={`${className} text-slate-400`} />;
  if (code <= 57) return <CloudDrizzle className={`${className} text-sky-500 dark:text-sky-400`} />;
  if (code <= 67) return <CloudRain className={`${className} text-blue-500 dark:text-blue-400`} />;
  if (code <= 77) return <CloudSnow className={`${className} text-sky-300`} />;
  if (code <= 82) return <CloudRain className={`${className} text-blue-500`} />;
  if (code <= 86) return <Snowflake className={`${className} text-sky-300`} />;
  return <CloudLightning className={`${className} text-amber-500`} />;
}

function tonePillClass(tone: ReadinessTone): string {
  switch (tone) {
    case "emerald":
      return "bg-[#15803D]/12 text-[#15803D] dark:bg-emerald-500/18 dark:text-[#34D399]";
    case "amber":
      return "bg-amber-500/15 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300";
    case "red":
      return "bg-rose-500/14 text-rose-700 dark:bg-rose-500/18 dark:text-rose-300";
  }
}

function toneDotClass(tone: ReadinessTone): string {
  switch (tone) {
    case "emerald":
      return "bg-[#15803D] dark:bg-[#34D399]";
    case "amber":
      return "bg-amber-500 dark:bg-amber-400";
    case "red":
      return "bg-rose-500 dark:bg-rose-400";
  }
}

function sprayDotClass(safety: SpraySafety): string {
  switch (safety) {
    case "good":
      return "bg-[#15803D] dark:bg-[#34D399]";
    case "caution":
      return "bg-amber-500 dark:bg-amber-400";
    case "avoid":
      return "bg-rose-500 dark:bg-rose-400";
    case "night":
      return "bg-slate-400/75 dark:bg-slate-500";
  }
}

function formatDayRowDate(isoDate: string, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  const dayNum = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  const months: Record<Lang, readonly string[]> = {
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    mr: ["जाने", "फेब्रु", "मार्च", "एप्रि", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
    hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुल", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
  };
  return `${dayNum} ${months[lang][monthIdx] ?? ""}`;
}

/* ============================================================================
   MEMOIZED SUB-SECTIONS
   ============================================================================ */

const FarmActionStrip = memo(function FarmActionStrip({
  tiles,
  lang,
}: {
  tiles: FarmActionTile[];
  lang: Lang;
}) {
  const copy = WEATHER_COPY[lang];
  const [selectedId, setSelectedId] = useState<FarmActionTile["id"] | null>(null);
  const selectedTile = tiles.find((t) => t.id === selectedId) ?? null;

  const tileIcon = (id: FarmActionTile["id"]) => {
    if (id === "spray") return <Wind className="size-3.5" />;
    if (id === "irrigate") return <Droplets className="size-3.5" />;
    return <Wheat className="size-3.5" />;
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[13.5px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.farmActionHeading}
        </h2>
        <span className="text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
          {copy.tapHint}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {tiles.map((tile) => {
          const active = tile.id === selectedId;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setSelectedId((prev) => (prev === tile.id ? null : tile.id))}
              aria-expanded={active}
              className={`flex flex-col items-start justify-between rounded-2xl border p-3 text-left transition-transform duration-150 ease-out active:scale-[0.97] ${
                active
                  ? "border-[#15803D] bg-[#15803D]/[0.06] dark:border-[#22C55E] dark:bg-[#10261B]"
                  : "border-border/75 bg-card dark:border-white/[0.08] dark:bg-[#141A17]"
              }`}
              style={{ WebkitTapHighlightColor: "transparent" }}
            >
              <div className="flex w-full items-center justify-between gap-1 text-muted-foreground dark:text-[#9AA8A0]">
                <span className="truncate text-[11px] font-semibold">{tile.title}</span>
                {tileIcon(tile.id)}
              </div>

              <span
                className={`mt-2 inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tonePillClass(tile.tone)}`}
              >
                <span className={`size-1.5 shrink-0 rounded-full ${toneDotClass(tile.tone)}`} />
                <span className="truncate">{tile.status}</span>
              </span>

              <span className="mt-1.5 w-full truncate text-[11px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                {tile.subline}
              </span>
            </button>
          );
        })}
      </div>

      {selectedTile && (
        <div className="rounded-2xl border border-[#15803D]/25 bg-[#15803D]/[0.05] px-3.5 py-3 text-[12.5px] leading-snug dark:border-[#22C55E]/30 dark:bg-[#10261B]">
          <p className="font-medium text-foreground dark:text-[#F2F5F3]">{selectedTile.detail}</p>
          {selectedTile.bestWindow && (
            <p className="mt-1.5 text-[11.5px] font-semibold tabular-nums text-[#15803D] dark:text-[#34D399]">
              {copy.nextBestWindow}: {selectedTile.bestWindow}
            </p>
          )}
        </div>
      )}
    </section>
  );
});

const HourlyTimelineCard = memo(function HourlyTimelineCard({
  hourly,
  lang,
}: {
  hourly: HourlyForecast[];
  lang: Lang;
}) {
  const copy = WEATHER_COPY[lang];
  const [mode, setMode] = useState<"temp" | "spray">("temp");
  const next24 = useMemo(() => hourly.slice(0, 24), [hourly]);

  if (next24.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.hourlyHeading}
        </h2>

        <div
          role="tablist"
          aria-label="Hourly view mode"
          className="inline-flex rounded-lg border border-border/70 bg-muted/55 p-0.5 dark:border-white/[0.08] dark:bg-[#1C2420]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "temp"}
            onClick={() => setMode("temp")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-transform duration-150 active:scale-95 ${
              mode === "temp"
                ? "bg-card text-foreground shadow-xs dark:bg-[#141A17] dark:text-[#F2F5F3]"
                : "text-muted-foreground dark:text-[#9AA8A0]"
            }`}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {copy.tabTempRain}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "spray"}
            onClick={() => setMode("spray")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-transform duration-150 active:scale-95 ${
              mode === "spray"
                ? "bg-[#15803D] text-white dark:bg-[#10B981] dark:text-[#04140B]"
                : "text-muted-foreground dark:text-[#9AA8A0]"
            }`}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {copy.tabWindSpray}
          </button>
        </div>
      </div>

      {mode === "spray" && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
            {copy.legendGood}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-amber-500 dark:bg-amber-400" />
            {copy.legendCaution}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-rose-500 dark:bg-rose-400" />
            {copy.legendAvoid}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-slate-400/75 dark:bg-slate-500" />
            {copy.legendNight}
          </span>
        </div>
      )}

      <div
        data-no-tab-swipe
        className="-mx-3.5 mt-3 flex gap-2 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {next24.map((h, i) => {
          const isNow = i === 0;
          const rainPct = h.rainChance ?? 0;
          const safety = evaluateHourSprayStatus(h);
          const isNightHour = safety === "night";

          return (
            <div
              key={h.time}
              className={`flex w-[66px] shrink-0 flex-col items-center rounded-xl border px-2 py-2.5 text-center ${
                isNow
                  ? "border-[#15803D]/35 bg-[#15803D]/[0.07] dark:border-[#22C55E]/35 dark:bg-[#10261B]"
                  : "border-border/60 bg-muted/25 dark:border-white/[0.06] dark:bg-[#1C2420]"
              }`}
            >
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  isNow
                    ? "text-[#15803D] dark:text-[#34D399]"
                    : "text-muted-foreground dark:text-[#9AA8A0]"
                }`}
              >
                {isNow ? copy.nowLabel : formatIstHour(h.time, lang)}
              </span>

              {mode === "temp" ? (
                <>
                  <div className="my-2">
                    <WeatherIcon code={h.code} isDay={h.isDay} className="size-5" />
                  </div>
                  <span className="text-[14px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                    {h.temperature}°
                  </span>
                  <span className="mt-1 h-3.5 text-[10.5px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                    {rainPct >= 10 ? `${rainPct}%` : ""}
                  </span>
                </>
              ) : (
                <>
                  <div className="my-2 flex items-center justify-center">
                    <span className={`size-2.5 rounded-full ${sprayDotClass(safety)}`} />
                  </div>
                  <span
                    className={`text-[13px] font-bold tabular-nums ${
                      isNightHour
                        ? "text-muted-foreground dark:text-[#9AA8A0]"
                        : "text-foreground dark:text-[#F2F5F3]"
                    }`}
                  >
                    {h.wind ?? "—"}
                    <span className="text-[9px] font-medium text-muted-foreground"> km/h</span>
                  </span>
                  <span className="mt-1 text-[10px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                    {isNightHour
                      ? copy.legendNight
                      : h.windGust != null
                        ? `G ${h.windGust}`
                        : `${h.temperature}°`}
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});

const ForecastListCard = memo(function ForecastListCard({
  days,
  lang,
}: {
  days: WeatherDay[];
  lang: Lang;
}) {
  const copy = WEATHER_COPY[lang];
  const [showExtended, setShowExtended] = useState(false);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);

  const visibleDays = useMemo(
    () => (showExtended ? days.slice(0, 14) : days.slice(0, 7)),
    [days, showExtended],
  );

  const { weekMin, weekSpan } = useMemo(() => {
    const mins = visibleDays.map((d) => d.min).filter((v): v is number => v !== null);
    const maxs = visibleDays.map((d) => d.max).filter((v): v is number => v !== null);
    const min = mins.length ? Math.min(...mins) : 15;
    const max = maxs.length ? Math.max(...maxs) : 35;
    return { weekMin: min, weekSpan: Math.max(1, max - min) };
  }, [visibleDays]);

  if (days.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
      <div className="flex items-center justify-between gap-2 pb-1.5">
        <h2 className="text-[14px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.next7DaysHeading}
        </h2>
      </div>

      <div className="divide-y divide-border/60 dark:divide-white/[0.06]">
        {visibleDays.map((day, idx) => {
          const isExpanded = expandedDate === day.date;
          const rainPct = day.rainChance ?? 0;
          const leftPct =
            day.min !== null ? Math.max(0, ((day.min - weekMin) / weekSpan) * 100) : 0;
          const widthPct =
            day.min !== null && day.max !== null
              ? Math.max(12, ((day.max - day.min) / weekSpan) * 100)
              : 40;

          const dayLabel =
            idx === 0
              ? copy.todayLabel
              : idx === 1
                ? copy.tomorrowLabel
                : formatIstWeekday(day.date, lang);

          const summary = isExpanded ? summarizeDayForFarmer(day, lang) : null;

          return (
            <div key={day.date}>
              {idx === 7 && (
                <div className="pt-3 pb-1.5">
                  <span className="text-[11.5px] font-bold text-muted-foreground dark:text-[#9AA8A0]">
                    {copy.week2Heading}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setExpandedDate((prev) => (prev === day.date ? null : day.date))}
                aria-expanded={isExpanded}
                className="flex w-full items-center gap-2 py-2.5 text-left transition-colors active:bg-muted/40 dark:active:bg-white/[0.03]"
                style={{ WebkitTapHighlightColor: "transparent" }}
              >
                <div className="w-[74px] shrink-0">
                  <p className="truncate text-[13px] font-semibold text-foreground dark:text-[#F2F5F3]">
                    {dayLabel}
                  </p>
                  <p className="text-[10.5px] tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                    {formatDayRowDate(day.date, lang)}
                  </p>
                </div>

                <div className="flex w-[52px] shrink-0 items-center gap-1">
                  <WeatherIcon code={day.code} isDay={true} className="size-4.5 shrink-0" />
                  {rainPct >= 10 && (
                    <span className="text-[11px] font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                      {rainPct}%
                    </span>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="w-7 text-right text-[12px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                    {day.min !== null ? `${day.min}°` : "—"}
                  </span>
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted dark:bg-[#1C2420]">
                    <div
                      className="absolute top-0 h-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-500 to-amber-500"
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                      }}
                    />
                  </div>
                  <span className="w-7 text-[12.5px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                    {day.max !== null ? `${day.max}°` : "—"}
                  </span>
                </div>

                <ChevronDown
                  className={`size-4 shrink-0 text-muted-foreground/70 transition-transform duration-150 ${
                    isExpanded ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isExpanded && summary && (
                <div className="mb-2.5 rounded-xl border border-border/65 bg-muted/30 p-3 text-[12px] dark:border-white/[0.07] dark:bg-[#1C2420]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${tonePillClass(summary.sprayOk ? "emerald" : "amber")}`}
                    >
                      {summary.sprayTag}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${tonePillClass(summary.harvestOk ? "emerald" : "red")}`}
                    >
                      {summary.harvestTag}
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11.5px]">
                    <div>
                      <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.dayRain}</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                        {rainPct >= 10 ? `${rainPct}% · ${day.rainMm ?? 0} mm` : "0 mm"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.dayWind}</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                        {day.windMax ?? "—"}
                        {day.windGustMax != null ? ` / ${day.windGustMax}` : ""} km/h
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 border-t border-border/55 pt-2 text-[11.5px] font-medium text-muted-foreground dark:border-white/[0.06] dark:text-[#9AA8A0]">
                    {summary.irrigationNote}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {days.length > 7 && (
        <button
          type="button"
          onClick={() => setShowExtended((prev) => !prev)}
          className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border/75 bg-muted/40 text-[12.5px] font-semibold text-foreground transition-transform duration-150 active:scale-[0.985] dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
          style={{ WebkitTapHighlightColor: "transparent" }}
        >
          <span>{showExtended ? copy.showLess7 : copy.show14Day}</span>
          <ChevronDown
            className={`size-3.5 transition-transform duration-150 ${showExtended ? "rotate-180" : ""}`}
          />
        </button>
      )}
    </section>
  );
});

/* ============================================================================
   MAIN WEATHER PAGE
   ============================================================================ */

export function WeatherPage() {
  const { lang } = useLang();
  const copy = WEATHER_COPY[lang];
  const { location, status: locStatus, detect, setManual } = useLocationContext();
  const { profile } = useSession();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { goToTab } = useShell();
  const [dialogOpen, setDialogOpen] = useState(false);

  const weatherQuery = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));
  const data = weatherQuery.data?.ok ? weatherQuery.data : null;

  useEffect(() => {
    if (location?.district) {
      track("weather_lookup", { label: location.district });
    }
  }, [location?.district]);

  const handleBack = () => {
    if (goToTab?.(0)) return;
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/home" });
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
  const primaryCropId = profile?.saved_crops?.[0] ?? null;

  const readinessTiles = useMemo(
    () => (data ? computeFarmReadiness(data, lang) : []),
    [data, lang],
  );

  const cropActions = useMemo(
    () => (data ? buildCropWeatherActions(data, primaryCropId, lang) : null),
    [data, primaryCropId, lang],
  );

  // Genuine severe-weather banner ONLY (uses pressure_msl silently in background)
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

  return (
    <Screen className="bg-background dark:bg-[#0B0F0D]">
      {/* Restored Clean Floating Rounded Pill Header (Single crisp border, zero shadow clipping!) */}
      <div className="sticky top-0 z-30 -mx-1 mb-3 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.25rem)]">
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-2 py-1.5 shadow-[0_2px_10px_rgba(15,23,42,0.06)] dark:border-white/[0.10] dark:bg-[#141A17] dark:shadow-none">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-slate-200/80 bg-slate-50/80 text-[#14532D] transition-transform duration-150 active:scale-90 dark:border-white/[0.10] dark:bg-[#1C2420] dark:text-[#34D399]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <ChevronLeft className="size-5" />
          </button>

          <div className="flex min-w-0 flex-col items-center justify-center text-center">
            <h1 className="text-[14.5px] font-bold leading-tight text-foreground dark:text-[#F2F5F3]">
              {copy.pageTitle}
            </h1>
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-[#15803D] transition-transform duration-150 active:scale-95 dark:text-[#34D399]"
              style={{ WebkitTapHighlightColor: "transparent" }}
            >
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">
                {locStatus === "locating" ? copy.locating : placeLabel}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-80" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void weatherQuery.refetch()}
            disabled={weatherQuery.isFetching || !location}
            aria-label="Refresh weather"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-slate-200/80 bg-slate-50/80 text-[#14532D] transition-transform duration-150 active:scale-90 disabled:opacity-50 dark:border-white/[0.10] dark:bg-[#1C2420] dark:text-[#34D399]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <RefreshCw className={`size-4 ${weatherQuery.isFetching ? "animate-spin" : ""}`} />
          </button>
        </header>
      </div>

      {!location ? (
        <div className="rounded-2xl border border-border/75 bg-card p-6 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
          <MapPin className="mx-auto size-8 text-[#15803D] dark:text-[#34D399]" />
          <h2 className="mt-3 text-[16px] font-bold text-foreground dark:text-[#F2F5F3]">
            {copy.noLocationTitle}
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground dark:text-[#9AA8A0]">
            {copy.noLocationBody}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void detect()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-[13px] font-semibold text-white dark:bg-[#10B981] dark:text-[#04140B]"
            >
              <Crosshair className="size-4" />
              {copy.useGpsBtn}
            </button>
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-[13px] font-semibold text-foreground dark:border-white/[0.10] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
            >
              {copy.pickLocationBtn}
            </button>
          </div>
        </div>
      ) : weatherQuery.isLoading && !data ? (
        <div className="space-y-3">
          <CardSkeleton />
          <div className="grid grid-cols-3 gap-2">
            <StatSkeleton />
            <StatSkeleton />
            <StatSkeleton />
          </div>
          <CardSkeleton />
        </div>
      ) : !data ? (
        <div className="rounded-2xl border border-border/75 bg-card p-6 text-center dark:border-white/[0.08] dark:bg-[#141A17]">
          <p className="text-[14px] font-semibold text-foreground dark:text-[#F2F5F3]">
            {copy.errorFallback}
          </p>
          <button
            type="button"
            onClick={() => void weatherQuery.refetch()}
            className="mt-4 inline-flex h-9 items-center rounded-xl bg-[#15803D] px-4 text-[13px] font-semibold text-white dark:bg-[#10B981] dark:text-[#04140B]"
          >
            {copy.retryBtn}
          </button>
        </div>
      ) : (
        <WeatherContent
          data={data}
          lang={lang}
          readinessTiles={readinessTiles}
          cropActions={cropActions}
          severeBanner={severeBanner}
        />
      )}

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
    </Screen>
  );
}

const WeatherContent = memo(function WeatherContent({
  data,
  lang,
  readinessTiles,
  cropActions,
  severeBanner,
}: {
  data: OkWeather;
  lang: Lang;
  readinessTiles: FarmActionTile[];
  cropActions: { cropBadge: string | null; bullets: string[] } | null;
  severeBanner: string | null;
}) {
  const copy = WEATHER_COPY[lang];
  const [moreOpen, setMoreOpen] = useState(false);

  const cur = data.current;
  const today = data.days[0];
  const isNight = cur.isDay === false;

  const gustClass = classifyWindSpeed(cur.windGust ?? cur.wind, lang);
  const windDir = compassDirection(cur.windDirection, lang);
  const pressureInfo = classifySeaLevelPressure(cur.pressure, cur.pressureDelta6h, lang);
  const fungalInfo = assessFungalRisk(cur.temperature, cur.dewPoint, cur.humidity, lang);
  const updatedTime = data.observedAt
    ? formatIstTime(istDate(data.observedAt), lang)
    : formatIstTime(new Date(data.updatedAt), lang);

  // Simple disease risk headline + subline
  const diseaseValue =
    fungalInfo.level === "high"
      ? copy.riskHigh
      : fungalInfo.level === "moderate"
        ? copy.riskMedium
        : copy.riskLow;
  const diseaseSub =
    fungalInfo.level === "low"
      ? isNight
        ? copy.diseaseSubDryNight
        : copy.diseaseSubDryDay
      : copy.diseaseSubWatch;

  // Sunrise / Sunset tile (shows next sunrise at night, sunset during daytime)
  const sunTile = useMemo(() => {
    const nowDate = data.observedAt ? istDate(data.observedAt) : new Date();
    if (isNight && data.sunrise) {
      const todaySr = istDate(data.sunrise);
      let target = data.nextSunrise ? istDate(data.nextSunrise) : todaySr;
      if (target.getTime() <= nowDate.getTime()) {
        target = new Date(todaySr.getTime() + 24 * 3600_000);
      }
      const diffMs = Math.max(0, target.getTime() - nowDate.getTime());
      const hrs = Math.floor(diffMs / 3600_000);
      const mins = Math.round((diffMs % 3600_000) / 60_000);
      return {
        isSunrise: true,
        title: copy.sunriseTitle,
        value: formatIstTime(target, lang),
        sub: `${copy.tomorrowLabel} · ${copy.inApproxHours(hrs, mins)}`,
      };
    }
    if (data.sunset) {
      const ss = istDate(data.sunset);
      const srStr = data.sunrise ? `${copy.sunriseTitle} ${formatIstTime(istDate(data.sunrise), lang)}` : copy.todayLabel;
      return {
        isSunrise: false,
        title: copy.sunsetTitle,
        value: formatIstTime(ss, lang),
        sub: srStr,
      };
    }
    return null;
  }, [copy, data.nextSunrise, data.observedAt, data.sunrise, data.sunset, isNight, lang]);

  const peakUvValue = isNight
    ? (cur.uvPeakTomorrow ?? cur.uvPeakToday ?? null)
    : (cur.uvPeakToday ?? null);
  const peakUvText =
    peakUvValue !== null
      ? isNight
        ? copy.peakTomorrow(peakUvValue)
        : copy.peakToday(peakUvValue)
      : null;

  const et0Value = cur.et0Today ?? today?.et0Mm ?? null;

  return (
    <div className="space-y-3.5 pb-24">
      {/* 1. MarketMitra-Native Hero Card (Soft Moonlit Dusk at Night, Airy Sky-Mint in Day, Obsidian-Emerald in Dark Mode) */}
      <section
        className={`relative overflow-hidden rounded-[22px] border p-4 ${
          isNight
            ? "border-[#385068]/50 bg-gradient-to-br from-[#273B4E] via-[#213447] to-[#1C2E3F] text-white dark:border-white/[0.08] dark:from-[#16241E] dark:via-[#14201B] dark:to-[#111A16] dark:text-[#F2F5F3]"
            : "border-[#CBE5F5]/80 bg-gradient-to-br from-[#EAF6FF] via-[#F2FBF8] to-[#E6F7F0] text-[#0E241C] dark:border-white/[0.08] dark:from-[#16241E] dark:via-[#14201B] dark:to-[#111A16] dark:text-[#F2F5F3]"
        }`}
      >
        {/* Subtle ambient decorative glow (static GPU layer, zero filter lag) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-10 -right-10 size-36 rounded-full ${
            isNight
              ? "bg-sky-300/12 dark:bg-emerald-400/10"
              : "bg-amber-300/20 dark:bg-emerald-400/10"
          }`}
        />

        <div className="relative flex items-start justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[48px] font-bold leading-none tracking-tight tabular-nums">
                {cur.temperature}°
              </span>
              <span
                className={`text-[15.5px] font-semibold ${
                  isNight
                    ? "text-sky-100 dark:text-[#D7E2DC]"
                    : "text-[#1A3A2E] dark:text-[#D7E2DC]"
                }`}
              >
                {conditionLabel(cur.code, lang)}
              </span>
            </div>

            <p
              className={`mt-1.5 text-[12.5px] font-medium tabular-nums ${
                isNight
                  ? "text-[#B9D0E4] dark:text-[#9AA8A0]"
                  : "text-[#3D5E52] dark:text-[#9AA8A0]"
              }`}
            >
              {cur.apparent !== null ? `${copy.feelsLike} ${cur.apparent}°` : ""}
              {today?.max !== null && today?.max !== undefined
                ? ` · ${copy.highShort} ${today.max}°`
                : ""}
              {today?.min !== null && today?.min !== undefined
                ? ` · ${copy.lowShort} ${today.min}°`
                : ""}
            </p>
          </div>

          <div
            className={`flex size-13 shrink-0 items-center justify-center rounded-2xl ${
              isNight
                ? "bg-white/10 dark:bg-white/[0.07]"
                : "bg-white/75 dark:bg-white/[0.07]"
            }`}
          >
            <WeatherIcon code={cur.code} isDay={cur.isDay} className="size-7" />
          </div>
        </div>

        {/* Single plain farmer verdict line */}
        <p
          className={`relative mt-3 text-[12.5px] font-medium leading-snug ${
            isNight
              ? "text-emerald-200 dark:text-[#34D399]"
              : "text-[#15803D] dark:text-[#34D399]"
          }`}
        >
          {heroFarmerVerdict(data, lang)}
        </p>

        {/* Compact translucent 3-stat strip inside hero */}
        <div
          className={`relative mt-3.5 grid grid-cols-3 divide-x rounded-xl py-2 ${
            isNight
              ? "divide-white/15 bg-white/[0.08] dark:divide-white/10 dark:bg-white/[0.04]"
              : "divide-[#0E241C]/10 bg-white/65 dark:divide-white/10 dark:bg-white/[0.04]"
          }`}
        >
          <div className="px-2.5 text-center">
            <p
              className={`text-[10.5px] font-medium ${
                isNight
                  ? "text-[#B9D0E4] dark:text-[#9AA8A0]"
                  : "text-[#496A5E] dark:text-[#9AA8A0]"
              }`}
            >
              {copy.humidity}
            </p>
            <p className="mt-0.5 text-[13.5px] font-bold tabular-nums">
              {cur.humidity !== null ? `${cur.humidity}%` : "—"}
            </p>
          </div>
          <div className="px-2.5 text-center">
            <p
              className={`text-[10.5px] font-medium ${
                isNight
                  ? "text-[#B9D0E4] dark:text-[#9AA8A0]"
                  : "text-[#496A5E] dark:text-[#9AA8A0]"
              }`}
            >
              {copy.wind}
            </p>
            <p className="mt-0.5 text-[13.5px] font-bold tabular-nums">
              {cur.wind !== null ? `${cur.wind} km/h` : "—"}
            </p>
          </div>
          <div className="px-2.5 text-center">
            <p
              className={`text-[10.5px] font-medium ${
                isNight
                  ? "text-[#B9D0E4] dark:text-[#9AA8A0]"
                  : "text-[#496A5E] dark:text-[#9AA8A0]"
              }`}
            >
              {copy.rain}
            </p>
            <p className="mt-0.5 text-[13.5px] font-bold tabular-nums">
              {today?.rainChance !== null && today?.rainChance !== undefined
                ? `${today.rainChance}%`
                : "0%"}
            </p>
          </div>
        </div>
      </section>

      {/* Genuine Severe Weather Banner ONLY when real threshold triggers */}
      {severeBanner && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 dark:border-amber-400/30 dark:bg-amber-400/10">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="space-y-1">
            <p className="text-[12.5px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
              {severeBanner}
            </p>
            <a
              href="https://mausam.imd.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] font-bold text-amber-800 underline underline-offset-2 dark:text-amber-300"
            >
              <span>{copy.checkImdWarnings}</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      )}

      {/* 2. "Farm Action Now" 3-Tile Strip (Zero ET0 / hPa / RH jargon!) */}
      <FarmActionStrip tiles={readinessTiles} lang={lang} />

      {/* 3. Next 24h Hourly Timeline (Temp & Rain | Wind & Spray with Night grey dots!) */}
      <HourlyTimelineCard hourly={data.hourly} lang={lang} />

      {/* 4. Interactive 14-Day Forecast Card (Simple Next 7 days + Week 2 · Rough trend + Show less) */}
      <ForecastListCard days={data.days} lang={lang} />

      {/* 5. Single-Purpose `{Crop} Tip` Card (Max 2 short crop-specific lines, zero duplication!) */}
      {cropActions && cropActions.bullets.length > 0 && (
        <section className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
          <div className="flex items-center gap-2">
            <Sprout className="size-4 text-[#15803D] dark:text-[#34D399]" />
            <h2 className="text-[14px] font-bold text-foreground dark:text-[#F2F5F3]">
              {copy.cropTipTitle(cropActions.cropBadge)}
            </h2>
          </div>

          <ul className="mt-2 space-y-1.5">
            {cropActions.bullets.map((line, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-[13px] leading-snug text-foreground/90 dark:text-[#F2F5F3]/90"
              >
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. 4 Ultra-Simple Everyday Tiles (2x2: Disease risk · Wind & gusts · Visibility · Sunrise/Sunset) */}
      <section className="grid grid-cols-2 gap-2.5">
        {/* Tile 1: Disease risk */}
        <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
            <ShieldCheck className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
            <span className="truncate">{copy.diseaseRiskTitle}</span>
          </div>
          <p className="mt-1.5 text-[18px] font-bold text-foreground dark:text-[#F2F5F3]">
            {diseaseValue}
          </p>
          <p
            className={`mt-0.5 text-[11.5px] font-medium ${
              fungalInfo.level === "high"
                ? "text-rose-600 dark:text-rose-400"
                : fungalInfo.level === "moderate"
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-muted-foreground dark:text-[#9AA8A0]"
            }`}
          >
            {diseaseSub}
          </p>
        </div>

        {/* Tile 2: Wind & gusts */}
        <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
            <Wind className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
            <span className="truncate">{copy.windGustsTitle}</span>
          </div>
          <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
            {windDir ? `${windDir} · ` : ""}
            {cur.windGust ?? cur.wind ?? "—"}{" "}
            <span className="text-[12px] font-semibold">km/h</span>
          </p>
          <p
            className={`mt-0.5 text-[11.5px] font-medium ${
              gustClass.tone === "red"
                ? "text-rose-600 dark:text-rose-400"
                : gustClass.tone === "amber"
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-muted-foreground dark:text-[#9AA8A0]"
            }`}
          >
            {gustClass.label}
          </p>
        </div>

        {/* Tile 3: Visibility */}
        <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
            <Eye className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
            <span className="truncate">{copy.visibilityTitle}</span>
          </div>
          <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
            {cur.visibility !== null ? `${cur.visibility} km` : "—"}
          </p>
          <p className="mt-0.5 text-[11.5px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
            {cur.visibility === null
              ? "—"
              : cur.visibility >= 10
                ? copy.visMandiClear
                : cur.visibility >= 4
                  ? copy.visHazy
                  : copy.visLow}
          </p>
        </div>

        {/* Tile 4: Sunrise (at night) or Sunset (during daytime) */}
        {sunTile && (
          <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
              {sunTile.isSunrise ? (
                <Sunrise className="size-3.5 text-amber-500" />
              ) : (
                <Sunset className="size-3.5 text-orange-500" />
              )}
              <span className="truncate">{sunTile.title}</span>
            </div>
            <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
              {sunTile.value}
            </p>
            <p className="mt-0.5 truncate text-[11.5px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
              {sunTile.sub}
            </p>
          </div>
        )}
      </section>

      {/* 7. Optional Collapsed-by-Default "More details" Accordion (Raw metrics tucked neatly away!) */}
      <section className="rounded-2xl border border-border/75 bg-card dark:border-white/[0.08] dark:bg-[#141A17]">
        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-[13px] font-semibold text-muted-foreground dark:text-[#9AA8A0]"
          style={{ WebkitTapHighlightColor: "transparent" }}
        >
          <span>{copy.moreDetailsTitle}</span>
          <ChevronDown
            className={`size-4 transition-transform duration-150 ${moreOpen ? "rotate-180" : ""}`}
          />
        </button>

        {moreOpen && (
          <div className="grid grid-cols-2 gap-3 border-t border-border/60 px-4 py-3 text-[12px] dark:border-white/[0.06]">
            {cur.pressure !== null && (
              <div>
                <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.pressureLabel}</p>
                <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                  {cur.pressure} hPa {pressureInfo.trendArrow}
                </p>
                <p className="text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
                  {pressureInfo.label}
                </p>
              </div>
            )}

            {et0Value !== null && (
              <div>
                <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.evaporationLabel}</p>
                <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                  {et0Value} mm/day
                </p>
              </div>
            )}

            {cur.dewPoint != null && (
              <div>
                <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.dewPointLabel}</p>
                <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                  {Math.round(cur.dewPoint)}°C
                </p>
              </div>
            )}

            <div>
              <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.uvLabelTitle}</p>
              <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {cur.uvIndex !== null ? cur.uvIndex : "—"} · {uvLabel(cur.uvIndex, lang, cur.isDay)}
              </p>
              {peakUvText && (
                <p className="text-[11px] tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                  {peakUvText}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 8. Single Clean Footer Line (Well clear of bottom nav!) */}
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 pt-0.5 text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
        <span className="tabular-nums">
          {data.source} · {copy.updatedLabel(updatedTime)}
        </span>
        <a
          href="https://mausam.imd.gov.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#34D399]"
        >
          <span>{copy.imdLinkLabel}</span>
          <ExternalLink className="size-3" />
        </a>
      </footer>
    </div>
  );
});
