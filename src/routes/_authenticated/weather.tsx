import { lazy, memo, Suspense, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Crosshair,
  Droplets,
  ExternalLink,
  Eye,
  Gauge,
  Loader2,
  MapPin,
  Moon,
  RefreshCw,
  Snowflake,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wheat,
  Wind,
} from "lucide-react";

import { Screen } from "@/components/app-shell";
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
  forecastConfidenceForDay,
  heroFarmerVerdict,
  summarizeDayForFarmer,
  uvLabel,
  type FarmActionTile,
  type ReadinessTone,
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
      title: "Farm Weather Intelligence | MarketMitra",
      description:
        "Agri-weather intelligence for Indian farmers: spray/irrigation/harvest readiness, 24h wind & rain timeline, 14-day outlook, ET0, dew point, and sea-level pressure.",
      path: "/weather",
    }),
  component: WeatherPage,
});

type OkWeather = Extract<WeatherResult, { ok: true }>;

/* ============================================================================
   UI COPY (en / mr / hi — Western digits 0-9)
   ============================================================================ */

const WEATHER_COPY: Record<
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
    farmActionHeading: string;
    tapForReason: string;
    nextBestWindow: string;
    hourlyHeading: string;
    tabTempRain: string;
    tabWindSpray: string;
    nowLabel: string;
    sprayLegendGood: string;
    sprayLegendCaution: string;
    sprayLegendAvoid: string;
    forecastHeading: string;
    show14Day: string;
    show7Day: string;
    todayLabel: string;
    tomorrowLabel: string;
    dayRain: string;
    dayWind: string;
    dayPeakUv: string;
    cropCardHeading: string;
    generalFarmBadge: string;
    detailsHeading: string;
    dewPointTitle: string;
    et0Title: string;
    et0Low: string;
    et0Mod: string;
    et0High: string;
    gustsTitle: string;
    pressureTitle: string;
    uvTitle: string;
    peakToday: (val: number) => string;
    peakTomorrow: (val: number) => string;
    visibilityTitle: string;
    visClear: string;
    visHazy: string;
    visLow: string;
    soilMoistureTitle: string;
    soilDry: string;
    soilBalanced: string;
    soilWet: string;
    daylightTitle: string;
    nightTitle: string;
    sunriseLabel: string;
    sunsetLabel: string;
    nextSunriseIn: (hrs: number, mins: number) => string;
    imdLinkLabel: string;
    checkImdWarnings: string;
    updatedLabel: (time: string) => string;
    outlookDays: (count: number) => string;
    noLocationTitle: string;
    noLocationBody: string;
    pickLocationBtn: string;
    useGpsBtn: string;
    retryBtn: string;
    errorFallback: string;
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
    farmActionHeading: "Farm Action Now",
    tapForReason: "Tap a tile for timing",
    nextBestWindow: "Best next window",
    hourlyHeading: "Next 24 Hours",
    tabTempRain: "Temp & Rain",
    tabWindSpray: "Wind & Spray",
    nowLabel: "Now",
    sprayLegendGood: "Good",
    sprayLegendCaution: "Caution",
    sprayLegendAvoid: "Avoid",
    forecastHeading: "Forecast",
    show14Day: "Show 14-day outlook",
    show7Day: "Show 7 days",
    todayLabel: "Today",
    tomorrowLabel: "Tomorrow",
    dayRain: "Rain",
    dayWind: "Wind / Gust",
    dayPeakUv: "Peak UV",
    cropCardHeading: "Crop & Field Actions",
    generalFarmBadge: "General farm",
    detailsHeading: "Agri-Weather Details",
    dewPointTitle: "Dew Point & Fungal",
    et0Title: "Evaporation (ET₀)",
    et0Low: "Low water loss",
    et0Mod: "Moderate loss",
    et0High: "High water loss",
    gustsTitle: "Gusts & Wind Dir",
    pressureTitle: "Sea-Level Pressure",
    uvTitle: "Live UV Index",
    peakToday: (v) => `Peak ${v} today`,
    peakTomorrow: (v) => `Peak ${v} tomorrow`,
    visibilityTitle: "Visibility",
    visClear: "Clear view",
    visHazy: "Light haze",
    visLow: "Low visibility",
    soilMoistureTitle: "Topsoil Moisture",
    soilDry: "Dry topsoil",
    soilBalanced: "Balanced",
    soilWet: "Moist topsoil",
    daylightTitle: "Daylight",
    nightTitle: "Nighttime",
    sunriseLabel: "Sunrise",
    sunsetLabel: "Sunset",
    nextSunriseIn: (h, m) => `Next sunrise in ${h}h ${m}m`,
    imdLinkLabel: "IMD alerts",
    checkImdWarnings: "Check IMD warnings",
    updatedLabel: (t) => `Updated ${t}`,
    outlookDays: (n) => `${n}-day outlook`,
    noLocationTitle: "Select your farm location",
    noLocationBody: "Pick your village or use GPS to load live spray windows and 14-day weather.",
    pickLocationBtn: "Choose location",
    useGpsBtn: "Use GPS",
    retryBtn: "Try again",
    errorFallback: "Could not load live weather right now.",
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
    farmActionHeading: "आजची शेती सज्जता",
    tapForReason: "कारणासाठी टॅप करा",
    nextBestWindow: "पुढील उत्तम वेळ",
    hourlyHeading: "पुढील 24 तास",
    tabTempRain: "तापमान व पाऊस",
    tabWindSpray: "वारा व फवारणी",
    nowLabel: "आत्ता",
    sprayLegendGood: "योग्य",
    sprayLegendCaution: "सावध",
    sprayLegendAvoid: "टाळा",
    forecastHeading: "हवामान अंदाज",
    show14Day: "14 दिवसांचा अंदाज पहा",
    show7Day: "फक्त 7 दिवस पहा",
    todayLabel: "आज",
    tomorrowLabel: "उद्या",
    dayRain: "पाऊस",
    dayWind: "वारा / झोत",
    dayPeakUv: "कमाल UV",
    cropCardHeading: "पीक व शेती सल्ला",
    generalFarmBadge: "सामान्य शेती",
    detailsHeading: "कृषी-हवामान तपशील",
    dewPointTitle: "दवबिंदू व बुरशी धोका",
    et0Title: "बाष्पीभवन (ET₀)",
    et0Low: "कमी पाणी घट",
    et0Mod: "मध्यम पाणी घट",
    et0High: "जास्त पाणी घट",
    gustsTitle: "वाऱ्याचा झोत व दिशा",
    pressureTitle: "समुद्रसपाटी दाब",
    uvTitle: "सध्याचा UV निर्देशांक",
    peakToday: (v) => `आज कमाल ${v}`,
    peakTomorrow: (v) => `उद्या कमाल ${v}`,
    visibilityTitle: "दृश्यमानता",
    visClear: "स्वच्छ दृश्य",
    visHazy: "हलके धूसर",
    visLow: "कमी दृश्यमानता",
    soilMoistureTitle: "वरच्या थरातील ओलावा",
    soilDry: "कोरडी माती",
    soilBalanced: "संतुलित ओलावा",
    soilWet: "ओलसर माती",
    daylightTitle: "दिवसाचा कालावधी",
    nightTitle: "रात्रीची वेळ",
    sunriseLabel: "सूर्योदय",
    sunsetLabel: "सूर्यास्त",
    nextSunriseIn: (h, m) => `पुढील सूर्योदय ${h} ता ${m} मि`,
    imdLinkLabel: "IMD इशारे",
    checkImdWarnings: "अधिकृत IMD इशारे पहा",
    updatedLabel: (t) => `अपडेट ${t}`,
    outlookDays: (n) => `${n} दिवसांचा अंदाज`,
    noLocationTitle: "तुमचे शेताचे ठिकाण निवडा",
    noLocationBody: "फवारणीची वेळ आणि 14 दिवसांचा हवामान अंदाज पाहण्यासाठी गाव निवडा किंवा GPS वापरा.",
    pickLocationBtn: "ठिकाण निवडा",
    useGpsBtn: "GPS वापरा",
    retryBtn: "पुन्हा प्रयत्न करा",
    errorFallback: "सध्या हवामान माहिती लोड होऊ शकली नाही.",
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
    farmActionHeading: "आज की खेती तैयारी",
    tapForReason: "कारण जानने को टैप करें",
    nextBestWindow: "अगला बढ़िया समय",
    hourlyHeading: "अगले 24 घंटे",
    tabTempRain: "तापमान व बारिश",
    tabWindSpray: "हवा व छिड़काव",
    nowLabel: "अभी",
    sprayLegendGood: "बढ़िया",
    sprayLegendCaution: "सावधान",
    sprayLegendAvoid: "टालें",
    forecastHeading: "मौसम पूर्वानुमान",
    show14Day: "14 दिन का रुझान देखें",
    show7Day: "7 दिन देखें",
    todayLabel: "आज",
    tomorrowLabel: "कल",
    dayRain: "बारिश",
    dayWind: "हवा / झोंके",
    dayPeakUv: "अधिकतम UV",
    cropCardHeading: "फसल और खेत सलाह",
    generalFarmBadge: "सामान्य खेती",
    detailsHeading: "कृषि-मौसम विवरण",
    dewPointTitle: "ओस बिंदु व फफूंद",
    et0Title: "वाष्पीकरण (ET₀)",
    et0Low: "कम पानी हानि",
    et0Mod: "मध्यम पानी हानि",
    et0High: "अधिक पानी हानि",
    gustsTitle: "हवा के झोंके व दिशा",
    pressureTitle: "समुद्र-तल दबाव",
    uvTitle: "लाइव UV इंडेक्स",
    peakToday: (v) => `आज अधिकतम ${v}`,
    peakTomorrow: (v) => `कल अधिकतम ${v}`,
    visibilityTitle: "दृश्यता",
    visClear: "साफ़ दृश्य",
    visHazy: "हल्की धुंध",
    visLow: "कम दृश्यता",
    soilMoistureTitle: "ऊपरी मिट्टी की नमी",
    soilDry: "सूखी मिट्टी",
    soilBalanced: "संतुलित नमी",
    soilWet: "गीली मिट्टी",
    daylightTitle: "दिन की रोशनी",
    nightTitle: "रात का समय",
    sunriseLabel: "सूर्योदय",
    sunsetLabel: "सूर्यास्त",
    nextSunriseIn: (h, m) => `अगला सूर्योदय ${h} घं ${m} मि में`,
    imdLinkLabel: "IMD अलर्ट",
    checkImdWarnings: "IMD चेतावनी देखें",
    updatedLabel: (t) => `अपडेट ${t}`,
    outlookDays: (n) => `${n} दिन का रुझान`,
    noLocationTitle: "अपने खेत का स्थान चुनें",
    noLocationBody: "छिड़काव का सही समय और 14 दिन का मौसम देखने के लिए गाँव चुनें या GPS चालू करें।",
    pickLocationBtn: "स्थान चुनें",
    useGpsBtn: "GPS उपयोग करें",
    retryBtn: "फिर कोशिश करें",
    errorFallback: "अभी मौसम की जानकारी लोड नहीं हो सकी।",
  },
};

/* ============================================================================
   ICONS & TONE HELPERS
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
  if (isDay === false && code <= 1) return <Moon className={`${className} text-indigo-300`} />;
  if (isDay === false && code <= 3) return <Cloud className={`${className} text-slate-300`} />;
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
   MEMOIZED SUB-SECTIONS (Zero unnecessary re-renders on .cap-native)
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
          {copy.tapForReason}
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
                className={`mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-bold ${tonePillClass(tile.tone)}`}
              >
                <span className={`size-1.5 rounded-full ${toneDotClass(tile.tone)}`} />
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
        <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#15803D] dark:bg-[#34D399]" />
            {copy.sprayLegendGood}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-amber-500 dark:bg-amber-400" />
            {copy.sprayLegendCaution}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-rose-500 dark:bg-rose-400" />
            {copy.sprayLegendAvoid}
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
          const safetyTone: ReadinessTone =
            safety === "good" ? "emerald" : safety === "caution" ? "amber" : "red";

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
                  <div className="my-2 flex items-center justify-center gap-1">
                    <span className={`size-2.5 rounded-full ${toneDotClass(safetyTone)}`} />
                  </div>
                  <span className="text-[13px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                    {h.wind ?? "—"}
                    <span className="text-[9.5px] font-medium text-muted-foreground"> km/h</span>
                  </span>
                  <span className="mt-1 text-[10px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                    {h.windGust != null ? `G ${h.windGust}` : `${h.temperature}°`}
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
      <div className="flex items-center justify-between gap-2 pb-2">
        <h2 className="text-[14px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.forecastHeading}
        </h2>
        <span className="text-[11px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
          {copy.outlookDays(visibleDays.length)}
        </span>
      </div>

      <div className="divide-y divide-border/60 dark:divide-white/[0.06]">
        {visibleDays.map((day, idx) => {
          const isExpanded = expandedDate === day.date;
          const conf = forecastConfidenceForDay(idx, lang);
          const showSectionHeader = idx === 0 || idx === 3 || idx === 7;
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
              {showSectionHeader && (
                <div className="flex items-center justify-between pt-2.5 pb-1 first:pt-0">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground dark:text-[#9AA8A0]">
                    {idx === 0
                      ? lang === "mr"
                        ? "दिवस 1–3"
                        : lang === "hi"
                          ? "दिन 1–3"
                          : "Days 1–3"
                      : idx === 3
                        ? lang === "mr"
                          ? "दिवस 4–7"
                          : lang === "hi"
                            ? "दिन 4–7"
                            : "Days 4–7"
                        : lang === "mr"
                          ? "दिवस 8–14"
                          : lang === "hi"
                            ? "दिन 8–14"
                            : "Days 8–14"}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      conf.tier === "high"
                        ? "bg-[#15803D]/10 text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]"
                        : conf.tier === "medium"
                          ? "bg-muted text-muted-foreground dark:bg-[#1C2420] dark:text-[#9AA8A0]"
                          : "bg-amber-500/10 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
                    }`}
                  >
                    {conf.label}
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

                {/* Proportional thermal range bar */}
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

                  <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11.5px]">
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
                    <div>
                      <p className="text-muted-foreground dark:text-[#9AA8A0]">{copy.dayPeakUv}</p>
                      <p className="mt-0.5 font-semibold tabular-nums text-foreground dark:text-[#F2F5F3]">
                        {day.uvIndex !== null ? day.uvIndex : "—"}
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
          <span>{showExtended ? copy.show7Day : copy.show14Day}</span>
          <ChevronDown
            className={`size-3.5 transition-transform duration-150 ${showExtended ? "rotate-180" : ""}`}
          />
        </button>
      )}
    </section>
  );
});

const DaylightCard = memo(function DaylightCard({
  data,
  lang,
}: {
  data: OkWeather;
  lang: Lang;
}) {
  const copy = WEATHER_COPY[lang];
  if (!data.sunrise || !data.sunset) return null;

  const isDay = data.current.isDay !== false;
  const nowDate = data.observedAt ? istDate(data.observedAt) : new Date();
  const sunriseDate = istDate(data.sunrise);
  const sunsetDate = istDate(data.sunset);
  const nextSunriseDate = data.nextSunrise ? istDate(data.nextSunrise) : null;

  if (!isDay) {
    // Clean Moonlight / Next sunrise countdown card (never an empty dead arc!)
    let targetSunrise = nextSunriseDate ?? sunriseDate;
    if (targetSunrise.getTime() <= nowDate.getTime()) {
      targetSunrise = new Date(sunriseDate.getTime() + 24 * 3600_000);
    }
    const diffMs = Math.max(0, targetSunrise.getTime() - nowDate.getTime());
    const hrs = Math.floor(diffMs / 3600_000);
    const mins = Math.round((diffMs % 3600_000) / 60_000);

    return (
      <section className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
              <Moon className="size-4" />
            </div>
            <div>
              <p className="text-[13px] font-bold text-foreground dark:text-[#F2F5F3]">
                {copy.nextSunriseIn(hrs, mins)}
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                {copy.sunriseLabel}: {formatIstTime(targetSunrise, lang)} · {copy.sunsetLabel}:{" "}
                {formatIstTime(sunsetDate, lang)}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Live daylight semicircular SVG arc with glowing sun marker
  const span = Math.max(1, sunsetDate.getTime() - sunriseDate.getTime());
  const progress = Math.min(1, Math.max(0, (nowDate.getTime() - sunriseDate.getTime()) / span));
  const angle = Math.PI * (1 - progress);
  const cx = 100 + 80 * Math.cos(angle);
  const cy = 84 - 66 * Math.sin(angle);

  return (
    <section className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
      <div className="flex items-center justify-between">
        <h3 className="text-[13.5px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.daylightTitle}
        </h3>
        {data.days[0]?.sunshineHours != null && (
          <span className="text-[11px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
            {data.days[0].sunshineHours}h sun
          </span>
        )}
      </div>

      <div className="mt-1 flex flex-col items-center">
        <svg viewBox="0 0 200 94" className="h-20 w-full max-w-[260px]" aria-hidden="true">
          <path
            d="M 20 84 A 80 66 0 0 1 180 84"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray="4 4"
            className="text-border dark:text-white/15"
          />
          <line
            x1="14"
            y1="84"
            x2="186"
            y2="84"
            stroke="currentColor"
            strokeWidth="1"
            className="text-border/70 dark:text-white/10"
          />
          <circle cx={cx} cy={cy} r="9" className="fill-amber-400/25" />
          <circle cx={cx} cy={cy} r="5" className="fill-amber-500 dark:fill-amber-400" />
        </svg>

        <div className="flex w-full items-center justify-between text-[11.5px] tabular-nums">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground dark:text-[#F2F5F3]">
            <Sunrise className="size-3.5 text-amber-500" />
            {formatIstTime(sunriseDate, lang)}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-foreground dark:text-[#F2F5F3]">
            {formatIstTime(sunsetDate, lang)}
            <Sunset className="size-3.5 text-orange-500" />
          </span>
        </div>
      </div>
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
  const [dialogOpen, setDialogOpen] = useState(false);

  const weatherQuery = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));
  const data = weatherQuery.data?.ok ? weatherQuery.data : null;

  useEffect(() => {
    if (location?.district) {
      track("weather_lookup", { label: location.district });
    }
  }, [location?.district]);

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

  // Genuine severe-weather banner only (never triggered by normal plateau pressure!)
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
        ? `समुद्रसपाटी हवेचा दाब कमी (${cur.pressure} hPa) — पुढील 24 तासांत हवामान बदलू शकते.`
        : lang === "hi"
          ? `समुद्र-तल दबाव कम (${cur.pressure} hPa) — अगले 24 घंटों में मौसम बदल सकता है।`
          : `Low sea-level pressure (${cur.pressure} hPa) — watch for unsettled weather.`;
    }
    return null;
  }, [data, lang]);

  return (
    <Screen className="bg-background dark:bg-[#0B0F0D]">
      {/* Slim Sticky Top Bar with Inline Location Pill + GPS + Refresh (Replaces giant LocationCard!) */}
      <header className="sticky top-0 z-30 -mx-4 mb-3 flex items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 dark:border-white/[0.08] dark:bg-[#0B0F0D]/95">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            to="/home"
            aria-label="Back to Home"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/75 bg-card text-foreground transition-transform duration-150 active:scale-95 dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#F2F5F3]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <ArrowLeft className="size-4" />
          </Link>

          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="inline-flex h-9 min-w-0 max-w-[195px] items-center gap-1.5 rounded-xl border border-border/75 bg-card px-3 text-left transition-transform duration-150 active:scale-[0.98] dark:border-white/[0.10] dark:bg-[#141A17]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <MapPin className="size-3.5 shrink-0 text-[#15803D] dark:text-[#34D399]" />
            <span className="truncate text-[13.5px] font-bold text-foreground dark:text-[#F2F5F3]">
              {locStatus === "locating" ? copy.locating : placeLabel}
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground dark:text-[#9AA8A0]" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void detect()}
            disabled={locStatus === "locating"}
            aria-label={copy.useGpsBtn}
            className="flex size-9 items-center justify-center rounded-xl border border-border/75 bg-card text-foreground transition-transform duration-150 active:scale-95 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#F2F5F3]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {locStatus === "locating" ? (
              <Loader2 className="size-4 animate-spin text-[#15803D] dark:text-[#34D399]" />
            ) : (
              <Crosshair className="size-4 text-[#15803D] dark:text-[#34D399]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void weatherQuery.refetch()}
            disabled={weatherQuery.isFetching || !location}
            aria-label="Refresh weather"
            className="flex size-9 items-center justify-center rounded-xl border border-border/75 bg-card text-foreground transition-transform duration-150 active:scale-95 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#F2F5F3]"
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <RefreshCw
              className={`size-4 ${weatherQuery.isFetching ? "animate-spin text-[#15803D] dark:text-[#34D399]" : ""}`}
            />
          </button>
        </div>
      </header>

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

  // Peak UV context: daytime shows today's peak; night shows tomorrow's peak (fallback today)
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
  const et0Sub =
    et0Value !== null
      ? et0Value >= 5.5
        ? copy.et0High
        : et0Value >= 3
          ? copy.et0Mod
          : copy.et0Low
      : null;

  const soilPct = cur.soilMoisture != null ? Math.round(cur.soilMoisture * 100) : null;
  const soilSub =
    soilPct !== null
      ? soilPct < 18
        ? copy.soilDry
        : soilPct > 35
          ? copy.soilWet
          : copy.soilBalanced
      : null;

  return (
    <div className="space-y-3.5 pb-8">
      {/* 1. Dynamic Day/Night Hero Weather Card */}
      <section
        className={`relative overflow-hidden rounded-2xl border p-4 ${
          isNight
            ? "border-white/[0.10] bg-gradient-to-br from-[#0F1B24] via-[#12201C] to-[#0D1613] text-[#F2F5F3]"
            : "border-border/75 bg-gradient-to-br from-sky-50/90 via-white to-emerald-50/60 text-foreground dark:border-white/[0.08] dark:from-[#10231B] dark:via-[#141A17] dark:to-[#111C17] dark:text-[#F2F5F3]"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[46px] font-bold leading-none tracking-tight tabular-nums">
                {cur.temperature}°
              </span>
              <span
                className={`text-[15px] font-semibold ${
                  isNight ? "text-[#D7E2DC]" : "text-foreground/85 dark:text-[#D7E2DC]"
                }`}
              >
                {conditionLabel(cur.code, lang)}
              </span>
            </div>

            <p
              className={`mt-1.5 text-[12.5px] font-medium tabular-nums ${
                isNight ? "text-[#9AA8A0]" : "text-muted-foreground dark:text-[#9AA8A0]"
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
            className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${
              isNight
                ? "bg-white/[0.07]"
                : "bg-white/80 dark:bg-white/[0.06]"
            }`}
          >
            <WeatherIcon code={cur.code} isDay={cur.isDay} className="size-7" />
          </div>
        </div>

        {/* Single-line time-aware farmer verdict */}
        <p
          className={`mt-3 text-[12.5px] font-medium leading-snug ${
            isNight ? "text-[#34D399]" : "text-[#15803D] dark:text-[#34D399]"
          }`}
        >
          {heroFarmerVerdict(data, lang)}
        </p>

        {/* Sleek 3-stat strip (Humidity · Wind · Rain — NOT duplicated in details grid below!) */}
        <div
          className={`mt-3 grid grid-cols-3 gap-2 border-t pt-3 ${
            isNight ? "border-white/[0.10]" : "border-border/60 dark:border-white/[0.08]"
          }`}
        >
          <div>
            <p
              className={`text-[10.5px] font-medium ${
                isNight ? "text-[#9AA8A0]" : "text-muted-foreground dark:text-[#9AA8A0]"
              }`}
            >
              {copy.humidity}
            </p>
            <p className="mt-0.5 text-[14px] font-bold tabular-nums">
              {cur.humidity !== null ? `${cur.humidity}%` : "—"}
            </p>
          </div>
          <div>
            <p
              className={`text-[10.5px] font-medium ${
                isNight ? "text-[#9AA8A0]" : "text-muted-foreground dark:text-[#9AA8A0]"
              }`}
            >
              {copy.wind}
            </p>
            <p className="mt-0.5 text-[14px] font-bold tabular-nums">
              {cur.wind !== null ? `${cur.wind} km/h` : "—"}
            </p>
          </div>
          <div>
            <p
              className={`text-[10.5px] font-medium ${
                isNight ? "text-[#9AA8A0]" : "text-muted-foreground dark:text-[#9AA8A0]"
              }`}
            >
              {copy.rain}
            </p>
            <p className="mt-0.5 text-[14px] font-bold tabular-nums">
              {today?.rainChance !== null && today?.rainChance !== undefined
                ? `${today.rainChance}%`
                : "0%"}
            </p>
          </div>
        </div>
      </section>

      {/* Genuine Severe Weather Banner + IMD official link (only when real threshold triggers) */}
      {severeBanner && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 dark:border-amber-400/30 dark:bg-amber-400/10">
          <div className="flex items-start gap-2.5">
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
        </div>
      )}

      {/* 2. STAR FEATURE: "Farm Action Now" 3-Tile Readiness Strip */}
      <FarmActionStrip tiles={readinessTiles} lang={lang} />

      {/* 3. Next 24h Hourly Timeline (Temp & Rain | Wind & Spray) */}
      <HourlyTimelineCard hourly={data.hourly} lang={lang} />

      {/* 4. Interactive 14-Day Forecast Card with Honest Confidence Badges */}
      <ForecastListCard days={data.days} lang={lang} />

      {/* 5. Single Unified "Crop & Field Actions" Card */}
      {cropActions && cropActions.bullets.length > 0 && (
        <section className="rounded-2xl border border-border/75 bg-card p-4 dark:border-white/[0.08] dark:bg-[#141A17]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="size-4 text-[#15803D] dark:text-[#34D399]" />
              <h2 className="text-[14px] font-bold text-foreground dark:text-[#F2F5F3]">
                {copy.cropCardHeading}
              </h2>
            </div>
            <span className="rounded-md bg-[#15803D]/10 px-2 py-0.5 text-[11px] font-semibold text-[#15803D] dark:bg-emerald-500/15 dark:text-[#34D399]">
              {cropActions.cropBadge ?? copy.generalFarmBadge}
            </span>
          </div>

          <ul className="mt-2.5 space-y-2">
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

      {/* 6. Clean Non-Duplicated 2-Column Agri-Weather Details Grid */}
      <section className="space-y-2">
        <h2 className="px-0.5 text-[13.5px] font-bold text-foreground dark:text-[#F2F5F3]">
          {copy.detailsHeading}
        </h2>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Dew Point & Fungal Risk */}
          {cur.dewPoint != null && (
            <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                <Thermometer className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                <span className="truncate">{copy.dewPointTitle}</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {Math.round(cur.dewPoint)}°C
              </p>
              <span
                className={`mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${tonePillClass(fungalInfo.tone)}`}
              >
                {fungalInfo.label}
              </span>
            </div>
          )}

          {/* Evaporation (ET0) */}
          {et0Value !== null && (
            <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                <Droplets className="size-3.5 text-sky-600 dark:text-sky-400" />
                <span className="truncate">{copy.et0Title}</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {et0Value} <span className="text-[12px] font-semibold">mm/day</span>
              </p>
              <p className="mt-1 text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
                {et0Sub}
              </p>
            </div>
          )}

          {/* Gusts & Wind Direction (Unified wind classifier — never contradicts sustained wind!) */}
          <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
              <Wind className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
              <span className="truncate">{copy.gustsTitle}</span>
            </div>
            <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
              {windDir ? `${windDir} · ` : ""}
              {cur.windGust ?? cur.wind ?? "—"}{" "}
              <span className="text-[12px] font-semibold">km/h</span>
            </p>
            <p
              className={`mt-1 text-[11px] font-semibold ${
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

          {/* Sea-Level Pressure (pressure_msl, NEVER 952 hPa plateau surface_pressure!) */}
          {cur.pressure !== null && (
            <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                <Gauge className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                <span className="truncate">{copy.pressureTitle}</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {cur.pressure} <span className="text-[12px] font-semibold">hPa</span>
                {pressureInfo.trendArrow && (
                  <span className="ml-1 text-[14px] text-[#15803D] dark:text-[#34D399]">
                    {pressureInfo.trendArrow}
                  </span>
                )}
              </p>
              <p
                className={`mt-1 text-[11px] font-medium ${
                  pressureInfo.isUnsettled
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-muted-foreground dark:text-[#9AA8A0]"
                }`}
              >
                {pressureInfo.label}
              </p>
            </div>
          )}

          {/* Live UV Index (0 / None at Night + Today/Tomorrow Peak) */}
          <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
              <Sun className="size-3.5 text-amber-500" />
              <span className="truncate">{copy.uvTitle}</span>
            </div>
            <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
              {cur.uvIndex !== null ? cur.uvIndex : "—"}{" "}
              <span className="text-[12px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                · {uvLabel(cur.uvIndex, lang, cur.isDay)}
              </span>
            </p>
            {peakUvText && (
              <p className="mt-1 text-[11px] font-medium tabular-nums text-muted-foreground dark:text-[#9AA8A0]">
                {peakUvText}
              </p>
            )}
          </div>

          {/* Visibility */}
          {cur.visibility !== null && (
            <div className="rounded-2xl border border-border/75 bg-card p-3.5 dark:border-white/[0.08] dark:bg-[#141A17]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                <Eye className="size-3.5 text-[#15803D] dark:text-[#34D399]" />
                <span className="truncate">{copy.visibilityTitle}</span>
              </div>
              <p className="mt-1.5 text-[18px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {cur.visibility} <span className="text-[12px] font-semibold">km</span>
              </p>
              <p className="mt-1 text-[11px] font-medium text-muted-foreground dark:text-[#9AA8A0]">
                {cur.visibility >= 10
                  ? copy.visClear
                  : cur.visibility >= 4
                    ? copy.visHazy
                    : copy.visLow}
              </p>
            </div>
          )}

          {/* Optional Topsoil Moisture (rendered ONLY when Open-Meteo returns valid non-null data) */}
          {soilPct !== null && soilSub && (
            <div className="col-span-2 flex items-center justify-between rounded-2xl border border-border/75 bg-card px-3.5 py-3 dark:border-white/[0.08] dark:bg-[#141A17]">
              <div className="flex items-center gap-2">
                <Sprout className="size-4 text-[#15803D] dark:text-[#34D399]" />
                <div>
                  <p className="text-[11.5px] font-semibold text-muted-foreground dark:text-[#9AA8A0]">
                    {copy.soilMoistureTitle}
                  </p>
                  <p className="text-[11px] text-muted-foreground dark:text-[#9AA8A0]">{soilSub}</p>
                </div>
              </div>
              <span className="text-[17px] font-bold tabular-nums text-foreground dark:text-[#F2F5F3]">
                {soilPct}%
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 7. Compact Daylight Sun Arc / Nighttime Sunrise Countdown */}
      <DaylightCard data={data} lang={lang} />

      {/* 8. Single Clean Footer Line (Zero Edge Clipping) + Quiet IMD Official Link */}
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 pt-1 text-[11px] text-muted-foreground dark:text-[#9AA8A0]">
        <span className="tabular-nums">
          {data.source} · {copy.updatedLabel(updatedTime)} · {copy.outlookDays(data.days.length)}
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
