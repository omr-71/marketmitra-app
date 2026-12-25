import { Link, useRouter } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudRain,
  Droplets,
  Landmark,
  MapPin,
  Mic,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sun,
  TrendingUp,
  X,
} from "lucide-react";

import { SideNav, BottomNav, useShell } from "@/components/app-shell";
import { MARKETMITRA_LOGO_SRC } from "@/components/brand";
import { CropStudioIcon } from "@/components/CropStudioIcon";
import { openMitraAI, preloadMitraAI } from "@/components/mitra-ai-launcher";
import { MitraBrandMark } from "@/components/MitraBrandMark";
import { supabase } from "@/integrations/supabase/client";
import { shouldShowMobileChromeApkBanner } from "@/lib/android-app-download-policy";
import { getCacheBustedDownloadUrl, useAndroidRelease } from "@/lib/android-release";
import { crops, findCrop, type Crop, type Lang } from "@/lib/crops";
import {
  computeFarmReadiness,
  conditionLabel,
  findNextOptimalSprayWindow,
  getHeroHighLow,
  type ReadinessTone,
} from "@/lib/farm-insights";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { featureKeyForPath, MaintenanceNotice, useFeature } from "@/lib/features";
import { inr } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { marketDistrictMatches } from "@/lib/market-district";
import { istToday, marketRecordAgeDays } from "@/lib/market-freshness";
import {
  locateMarketSyncWithMeta,
  lookupDistrictCoords,
  type MarketCoordMatch,
} from "@/lib/market-geo";
import {
  formatShortChartDate,
  localizeDistrict,
  localizeMarketName,
  localizeVariety,
  localizeVehicle,
} from "@/lib/market-locale";
import {
  DEFAULT_DIESEL_PRICE_PER_LITRE,
  DEFAULT_MARKET_FEE_PERCENT,
  autoSelectVehicleForLoad,
  calculateMarketNet,
  normalizeRouteDistanceKm,
} from "@/lib/market-math";
import {
  latestRollingPerMarket,
  prefetchCommonCrops,
  readCachedFuelRates,
  readCachedRoadRoute,
  scopedMarketPricesQuery,
  type CachedRoadRoute,
} from "@/lib/market-queries";
import type { AggregateResult, PriceRecord } from "@/lib/market-types";
import { fetchPriceHistory, type PricePoint } from "@/lib/market.functions";
import { useSession } from "@/lib/session";
import { readSwrCache, writeSwrCache } from "@/lib/swr-cache";
import { roadDistanceKm, type Coords } from "@/lib/transport";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import type { WeatherResult } from "@/lib/weather.functions";

const LazyMitraLiveVoicePanel = lazy(() =>
  import("@/components/MitraLiveVoicePanel").then((mod) => ({
    default: mod.MitraLiveVoicePanel,
  })),
);

/* =========================================================
   CONSTANTS & HELPERS
========================================================= */

const HOME_TREND_SWR_TTL_MS = 12 * 60 * 60 * 1000;
const FRESH_WINDOW_DAYS = 3;
const HERO_QTY_PRESETS = [10, 20, 40] as const;
const MAX_PINNED_CROPS = 6;
const PTR_MAX_PX = 76;
const PTR_TRIGGER_PX = 48;

// Play entrance stagger ONLY once per app session so returning from /weather or /markets
// paints at opacity: 1 immediately with zero faded flash.
let hasHomeMountedOnce = false;

// In-memory ONLY (NOT localStorage / sessionStorage):
// Dismissing with × keeps the APK banner hidden across tab switches during this load,
// and resets automatically on a full page refresh or fresh revisit.
let apkBannerDismissedThisLoad = false;

/**
 * Single typed helper for rotating Mitra AI command-bar placeholders across EN / HI / MR.
 * Eliminates any `copy.mitraPlaceholders is not a function` runtime mismatch.
 */
function getMitraPlaceholders(lang: Lang, cropName: string, qty: number): readonly string[] {
  const safeCrop = cropName?.trim() || (lang === "mr" ? "पीक" : lang === "hi" ? "फसल" : "crop");
  const safeQty = Number.isFinite(qty) && qty > 0 ? Math.round(qty) : 20;
  if (lang === "mr") {
    return [`उत्तम ${safeQty}q ${safeCrop} बाजार?`, "फवारणी वेळ?", "PM-KISAN स्थिती?"];
  }
  if (lang === "hi") {
    return [`बेस्ट ${safeQty}q ${safeCrop} मंडी?`, "स्प्रे समय?", "PM-KISAN स्थिति?"];
  }
  return [`Best ${safeQty}q ${safeCrop} mandi?`, "Spray window today?", "PM-KISAN status?"];
}

type ChartRange = "7D" | "1M";
type ActiveWeather = Extract<WeatherResult, { ok: true }>;

type HomeCopy = {
  morning: string;
  afternoon: string;
  evening: string;
  farmerFallback: string;
  alertsAria: string;
  selectDistrict: string;
  pickDistrictHint: string;
  noMarketData: string;
  trendBuilding: string;
  singlePointNote: string;
  vs7dAvg: string;
  vs30dAvg: string;
  vsDaysAvg: (days: number) => string;
  onlyDaysHistory: (days: number) => string;
  netInHand: string;
  compareAllMarkets: string;
  perQuintalShort: string;
  weatherTitle: string;
  windShort: string;
  sprayLabel: string;
  nextPrefix: string;
  waitNight: string;
  schemesTitle: string;
  schemesPrimary: string;
  schemesSubtitle: string;
  schemesCta: string;
  mitraTitle: string;
  mitraLangBadge: string;
  mitraLiveHelp: string;
  mitraSubtitle: string;
  mitraPlaceholder: string;
  mitraStarterChips: (
    crop: string,
    qty: number,
  ) => readonly { icon: "trend" | "spray" | "doc"; label: string; prompt: string }[];
  startVoiceAria: string;
  closeVoiceAria: string;
  addCropAria: string;
  sheetTitle: string;
  sheetPinned: (count: number, max: number) => string;
  sheetSearch: string;
  sheetDone: string;
  sheetChangeLocation: string;
  sheetMinOneNote: string;
  sheetMaxNote: (max: number) => string;
  sheetNoMatch: string;
  payoutTitle: string;
  payoutGross: string;
  payoutFee: (pct: number) => string;
  payoutTransport: (vehicle: string, kmLabel: string) => string;
  payoutNet: string;
  payoutRunnerUps: string;
  payoutOpenMarket: string;
  briefingToday: string;
  briefingPeaks: (crop: string, mandi: string, net: string) => string;
  briefingSpraySafeNow: string;
  briefingSprayNext: (window: string) => string;
  briefingSprayWait: (status: string) => string;
  voiceButtonLabel: string;
  sparseDataNote: (count: number) => string;
  apkTitle: string;
  apkSubtitle: (version?: string) => string;
  apkInstall: string;
  apkDismissAria: string;
};

const HOME_COPY: Record<Lang, HomeCopy> = {
  en: {
    morning: "Good morning",
    afternoon: "Good afternoon",
    evening: "Good evening",
    farmerFallback: "Farmer",
    alertsAria: "Price alerts & notifications",
    selectDistrict: "Select district",
    pickDistrictHint: "Set your district to view nearby APMC rates",
    noMarketData: "No verified mandi prices yet",
    trendBuilding: "Trend builds as mandi prices arrive",
    singlePointNote: "Latest verified quote",
    vs7dAvg: "vs 7d avg",
    vs30dAvg: "vs 30d avg",
    vsDaysAvg: (days) => `vs ${days}d avg`,
    onlyDaysHistory: (days) => `Only ${days}d history available`,
    netInHand: "Net in hand",
    compareAllMarkets: "Compare all markets",
    perQuintalShort: "/q",
    weatherTitle: "Weather",
    windShort: "Wind",
    sprayLabel: "Spray",
    nextPrefix: "Next",
    waitNight: "Wait · Night",
    schemesTitle: "Govt Schemes",
    schemesPrimary: "Subsidies & Aid",
    schemesSubtitle: "PM-KISAN, KCC & more",
    schemesCta: "Check benefits",
    mitraTitle: "Mitra AI",
    mitraLangBadge: "MR · HI · EN",
    mitraLiveHelp: "Live help",
    mitraSubtitle: "Rates, spray & schemes",
    mitraPlaceholder: "Ask Mitra AI...",
    mitraStarterChips: (crop, qty) => [
      {
        icon: "trend",
        label: `Best mandi · ${qty}q ${crop}`,
        prompt: `Which nearby APMC mandi gives the highest net in hand for ${qty}q ${crop} today?`,
      },
      {
        icon: "spray",
        label: "Spray time today",
        prompt: `When is the safest spray window for ${crop} today based on wind and rain?`,
      },
      {
        icon: "doc",
        label: "PM-KISAN checklist",
        prompt: "Show the required documents checklist for PM-KISAN.",
      },
    ],
    startVoiceAria: "Start Mitra Live Voice",
    closeVoiceAria: "Close live voice",
    addCropAria: "Add and pin crops",
    sheetTitle: "Your crops",
    sheetPinned: (count, max) => `${count} / ${max} pinned`,
    sheetSearch: "Find crop...",
    sheetDone: "Done",
    sheetChangeLocation: "Change village / location",
    sheetMinOneNote: "Keep at least 1 crop pinned",
    sheetMaxNote: (max) => `Up to ${max} crops can be pinned`,
    sheetNoMatch: "No matching crops",
    payoutTitle: "Net payout breakdown",
    payoutGross: "Gross sale value",
    payoutFee: (pct) => `Market fee (${pct}%)`,
    payoutTransport: (vehicle, kmLabel) => `${vehicle}${kmLabel ? ` · ${kmLabel}` : ""}`,
    payoutNet: "Estimated net in hand",
    payoutRunnerUps: "Next best mandis",
    payoutOpenMarket: "Open market details",
    briefingToday: "Today:",
    briefingPeaks: (crop, mandi, net) => `${crop} peaks at ${mandi} (${net} net)`,
    briefingSpraySafeNow: "spray safe now",
    briefingSprayNext: (window) => `spray next ${window}`,
    briefingSprayWait: (status) => `spray: ${status}`,
    voiceButtonLabel: "Voice",
    sparseDataNote: (count) => `Recent ${count} records`,
    apkTitle: "Get MarketMitra App",
    apkSubtitle: (version) => (version ? `Android APK · v${version}` : "Android APK"),
    apkInstall: "Install",
    apkDismissAria: "Dismiss install banner",
  },
  hi: {
    morning: "सुप्रभात",
    afternoon: "नमस्ते",
    evening: "शुभ संध्या",
    farmerFallback: "किसान मित्र",
    alertsAria: "भाव अलर्ट और सूचनाएँ",
    selectDistrict: "ज़िला चुनें",
    pickDistrictHint: "पास के मंडी भाव देखने के लिए ज़िला चुनें",
    noMarketData: "अभी सत्यापित मंडी भाव उपलब्ध नहीं",
    trendBuilding: "मंडी भाव आते ही रुझान दिखेगा",
    singlePointNote: "नवीनतम सत्यापित भाव",
    vs7dAvg: "7 दिन औसत से",
    vs30dAvg: "30 दिन औसत से",
    vsDaysAvg: (days) => `${days} दिन औसत से`,
    onlyDaysHistory: (days) => `केवल ${days} दिन का डेटा उपलब्ध`,
    netInHand: "हाथ में शुद्ध",
    compareAllMarkets: "सभी मंडियाँ तुलना करें",
    perQuintalShort: "/q",
    weatherTitle: "मौसम",
    windShort: "हवा",
    sprayLabel: "छिड़काव",
    nextPrefix: "अगला",
    waitNight: "रुकें · रात",
    schemesTitle: "सरकारी योजनाएं",
    schemesPrimary: "सब्सिडी व मदद",
    schemesSubtitle: "PM-KISAN, KCC व अन्य",
    schemesCta: "लाभ देखें",
    mitraTitle: "मित्रा AI",
    mitraLangBadge: "MR · HI · EN",
    mitraLiveHelp: "लाइव मदद",
    mitraSubtitle: "भाव, छिड़काव और योजनाएँ",
    mitraPlaceholder: "मित्रा AI से पूछें...",
    mitraStarterChips: (crop, qty) => [
      {
        icon: "trend",
        label: `मंडी भाव · ${qty}q ${crop}`,
        prompt: `आज ${qty}q ${crop} बेचने पर किस मंडी में हाथ में सबसे ज़्यादा शुद्ध कमाई मिलेगी?`,
      },
      {
        icon: "spray",
        label: "आज छिड़काव समय",
        prompt: `हवा और बारिश के हिसाब से आज ${crop} पर छिड़काव का सुरक्षित समय कब है?`,
      },
      {
        icon: "doc",
        label: "PM-KISAN कागज़ात",
        prompt: "PM-KISAN के लिए ज़रूरी कागज़ात की सूची दिखाएं।",
      },
    ],
    startVoiceAria: "मित्रा लाइव वॉइस शुरू करें",
    closeVoiceAria: "लाइव वॉइस बंद करें",
    addCropAria: "फसलें जोड़ें और पिन करें",
    sheetTitle: "आपकी फसलें",
    sheetPinned: (count, max) => `${count} / ${max} पिन की गईं`,
    sheetSearch: "फसल खोजें...",
    sheetDone: "हो गया",
    sheetChangeLocation: "गाँव / स्थान बदलें",
    sheetMinOneNote: "कम से कम 1 फसल पिन रखें",
    sheetMaxNote: (max) => `अधिकतम ${max} फसलें पिन हो सकती हैं`,
    sheetNoMatch: "कोई फसल नहीं मिली",
    payoutTitle: "शुद्ध कमाई का हिसाब",
    payoutGross: "कुल बिक्री मूल्य",
    payoutFee: (pct) => `मंडी शुल्क (${pct}%)`,
    payoutTransport: (vehicle, kmLabel) => `${vehicle}${kmLabel ? ` · ${kmLabel}` : ""}`,
    payoutNet: "अनुमानित शुद्ध कमाई",
    payoutRunnerUps: "अगली बेहतरीन मंडियाँ",
    payoutOpenMarket: "मंडी विवरण खोलें",
    briefingToday: "आज:",
    briefingPeaks: (crop, mandi, net) => `${crop} सबसे ऊपर ${mandi} (${net} शुद्ध)`,
    briefingSpraySafeNow: "अभी छिड़काव सुरक्षित",
    briefingSprayNext: (window) => `छिड़काव अगला ${window}`,
    briefingSprayWait: (status) => `छिड़काव: ${status}`,
    voiceButtonLabel: "वॉइस",
    sparseDataNote: (count) => `हाल के ${count} रिकॉर्ड`,
    apkTitle: "MarketMitra ऐप लें",
    apkSubtitle: (version) => (version ? `Android APK · v${version}` : "Android APK"),
    apkInstall: "इंस्टॉल",
    apkDismissAria: "इंस्टॉल बैनर बंद करें",
  },
  mr: {
    morning: "शुभ सकाळ",
    afternoon: "नमस्कार",
    evening: "शुभ संध्याकाळ",
    farmerFallback: "शेतकरी मित्र",
    alertsAria: "भाव अलर्ट आणि सूचना",
    selectDistrict: "जिल्हा निवडा",
    pickDistrictHint: "जवळचे बाजारभाव पाहण्यासाठी जिल्हा निवडा",
    noMarketData: "अद्याप सत्यापित बाजारभाव उपलब्ध नाहीत",
    trendBuilding: "बाजारभाव येताच कल दिसेल",
    singlePointNote: "ताजा सत्यापित भाव",
    vs7dAvg: "7 दिवसांच्या सरासरीपेक्षा",
    vs30dAvg: "30 दिवसांच्या सरासरीपेक्षा",
    vsDaysAvg: (days) => `${days} दिवसांच्या सरासरीपेक्षा`,
    onlyDaysHistory: (days) => `फक्त ${days} दिवसांचा डेटा उपलब्ध`,
    netInHand: "हातात निव्वळ",
    compareAllMarkets: "सर्व बाजार तुलना करा",
    perQuintalShort: "/q",
    weatherTitle: "हवामान",
    windShort: "वारा",
    sprayLabel: "फवारणी",
    nextPrefix: "पुढील",
    waitNight: "थांबा · रात्र",
    schemesTitle: "शासकीय योजना",
    schemesPrimary: "अनुदान व मदत",
    schemesSubtitle: "PM-KISAN, KCC व इतर",
    schemesCta: "लाभ पाहा",
    mitraTitle: "मित्रा AI",
    mitraLangBadge: "MR · HI · EN",
    mitraLiveHelp: "लाइव्ह मदत",
    mitraSubtitle: "भाव, फवारणी आणि योजना",
    mitraPlaceholder: "मित्रा AI ला विचारा...",
    mitraStarterChips: (crop, qty) => [
      {
        icon: "trend",
        label: `उत्तम बाजार · ${qty}q ${crop}`,
        prompt: `आज ${qty}q ${crop} साठी कोणत्या बाजारात हातात सर्वाधिक निव्वळ रक्कम मिळेल?`,
      },
      {
        icon: "spray",
        label: "आज फवारणी वेळ",
        prompt: `वारा आणि पावसानुसार आज ${crop} वर फवारणीसाठी सुरक्षित वेळ कोणती?`,
      },
      {
        icon: "doc",
        label: "PM-KISAN यादी",
        prompt: "PM-KISAN साठी लागणाऱ्या कागदपत्रांची यादी दाखवा.",
      },
    ],
    startVoiceAria: "मित्रा लाइव्ह व्हॉइस सुरू करा",
    closeVoiceAria: "लाइव्ह व्हॉइस बंद करा",
    addCropAria: "पिके जोडा आणि पिन करा",
    sheetTitle: "तुमची पिके",
    sheetPinned: (count, max) => `${count} / ${max} पिन केलेली`,
    sheetSearch: "पीक शोधा...",
    sheetDone: "पूर्ण झाले",
    sheetChangeLocation: "गाव / ठिकाण बदला",
    sheetMinOneNote: "किमान 1 पीक पिन ठेवा",
    sheetMaxNote: (max) => `कमाल ${max} पिके पिन करता येतात`,
    sheetNoMatch: "कोणतेही पीक सापडले नाही",
    payoutTitle: "निव्वळ रकमेचा तपशील",
    payoutGross: "एकूण विक्री मूल्य",
    payoutFee: (pct) => `बाजार शुल्क (${pct}%)`,
    payoutTransport: (vehicle, kmLabel) => `${vehicle}${kmLabel ? ` · ${kmLabel}` : ""}`,
    payoutNet: "अंदाजित निव्वळ रक्कम",
    payoutRunnerUps: "पुढील उत्तम बाजार",
    payoutOpenMarket: "बाजार तपशील पहा",
    briefingToday: "आज:",
    briefingPeaks: (crop, mandi, net) => `${crop} अव्वल ${mandi} (${net} निव्वळ)`,
    briefingSpraySafeNow: "आत्ता फवारणी सुरक्षित",
    briefingSprayNext: (window) => `फवारणी पुढील ${window}`,
    briefingSprayWait: (status) => `फवारणी: ${status}`,
    voiceButtonLabel: "व्हॉइस",
    sparseDataNote: (count) => `ताज्या ${count} नोंदी`,
    apkTitle: "MarketMitra ॲप घ्या",
    apkSubtitle: (version) => (version ? `Android APK · v${version}` : "Android APK"),
    apkInstall: "डाऊनलोड",
    apkDismissAria: "डाऊनलोड बॅनर बंद करा",
  },
};

function hapticTap() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(6);
    } catch {
      // Ignore blocked vibration calls
    }
  }
}

function getIstHour24(): number {
  try {
    const part = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .find((p) => p.type === "hour")?.value;
    const h = Number(part);
    return Number.isFinite(h) ? h % 24 : 9;
  } catch {
    return new Date().getHours();
  }
}

function isFreshAuctionDate(isoDate: string): boolean {
  const age = marketRecordAgeDays(isoDate);
  return age !== null && age >= 0 && age <= FRESH_WINDOW_DAYS;
}

function homeTrendCacheKey(
  state: string | undefined,
  district: string | undefined,
  commodity: string,
  market: string | undefined,
): string {
  return `mm-home-trend:v2:${(state ?? "").toLowerCase()}:${(district ?? "").toLowerCase()}:${commodity.toLowerCase()}:${(market ?? "").toLowerCase()}`;
}

function compactMandiLabel(raw: string, lang: Lang): string {
  const localized = localizeMarketName(raw, lang) || raw;
  return localized
    .replace(/\b(APMC|Market Committee|Agricultural Produce Market Committee|बाजार समिती)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchCropIdByName(name: string | undefined): string | null {
  if (!name?.trim()) return null;
  const clean = name.trim().toLowerCase();
  const hit = crops.find(
    (c) =>
      c.id === clean ||
      c.name.en.toLowerCase() === clean ||
      c.name.mr.toLowerCase() === clean ||
      c.name.hi.toLowerCase() === clean ||
      c.commodity.toLowerCase() === clean,
  );
  return hit?.id ?? null;
}

function buildMonotoneCurvePath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  if (n === 2) {
    return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)} L ${pts[1]!.x.toFixed(1)} ${pts[1]!.y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(pts[i + 1]!.x - pts[i]!.x, 0.001);
    const dyi = pts[i + 1]!.y - pts[i]!.y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(dyi / dxi);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = m[0]!;
  tangents[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const mPrev = m[i - 1]!;
    const mNext = m[i]!;
    if (mPrev * mNext <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i]! + dx[i - 1]!;
      const w2 = dx[i]! + 2 * dx[i - 1]!;
      tangents[i] = (w1 + w2) / (w1 / mPrev + w2 / mNext);
    }
  }

  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const h = dx[i]!;
    const cp1x = p0.x + h / 3;
    const cp1y = p0.y + (tangents[i]! * h) / 3;
    const cp2x = p1.x - h / 3;
    const cp2y = p1.y - (tangents[i + 1]! * h) / 3;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

type ChartWindowResult = {
  points: PricePoint[];
  isSparse: boolean;
  sparseCount: number;
};

/**
 * Slices strictly by actual calendar window (latest `calendarDays` ending at latest report date).
 * Never blindly takes `.slice(-7)` across sparse rows that stretch 40+ days back!
 * When fewer than 2 points exist inside the calendar window, returns up to 3 recent records
 * flagged with `isSparse: true` so the chart discloses it honestly.
 */
function buildStrictLatestDatePoints(
  points: readonly PricePoint[] | null | undefined,
  latestRecord: PriceRecord | null | undefined,
  calendarDays: number,
): ChartWindowResult {
  const byDate = new Map<string, PricePoint>();
  for (const p of points ?? []) {
    if (p.date && Number.isFinite(p.modal) && p.modal > 0) {
      byDate.set(p.date, {
        date: p.date,
        min: Number.isFinite(p.min) && p.min > 0 ? p.min : p.modal,
        max: Number.isFinite(p.max) && p.max > 0 ? p.max : p.modal,
        modal: p.modal,
      });
    }
  }

  if (
    latestRecord &&
    latestRecord.providerId !== "market_benchmark" &&
    latestRecord.providerId !== "market_fallback" &&
    latestRecord.date &&
    Number.isFinite(latestRecord.modalPrice) &&
    latestRecord.modalPrice > 0
  ) {
    byDate.set(latestRecord.date, {
      date: latestRecord.date,
      min: latestRecord.minPrice,
      max: latestRecord.maxPrice,
      modal: latestRecord.modalPrice,
    });
  }

  const sorted = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (sorted.length === 0) {
    return { points: [], isSparse: false, sparseCount: 0 };
  }

  const latestDateStr = sorted[sorted.length - 1]!.date;
  const latestMs = Date.parse(`${latestDateStr.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(latestMs)) {
    const sliced = sorted.slice(-Math.min(sorted.length, calendarDays));
    return { points: sliced, isSparse: false, sparseCount: sliced.length };
  }

  const cutoffMs = latestMs - (calendarDays - 1) * 86_400_000;
  const inWindow = sorted.filter((p) => {
    const ms = Date.parse(`${p.date.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(ms) && ms >= cutoffMs && ms <= latestMs;
  });

  if (inWindow.length >= 2) {
    return { points: inWindow, isSparse: false, sparseCount: inWindow.length };
  }

  const fallbackRecent = sorted.slice(-Math.min(sorted.length, 3));
  return {
    points: fallbackRecent,
    isSparse: fallbackRecent.length >= 2,
    sparseCount: fallbackRecent.length,
  };
}

type RankedMandiRow = {
  record: PriceRecord;
  grossValue: number;
  marketFee: number;
  transportCost: number;
  netInHand: number;
  distanceKm: number | null;
  isExactRoute: boolean;
  vehicleLabel: string;
  feePercent: number;
};

/* =========================================================
   HOME PAGE
========================================================= */

export function HomePage() {
  const { lang } = useLang();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasOuterShell } = useShell();
  const flag = useFeature(featureKeyForPath("/home"));
  const disabledFlag = flag && !flag.enabled ? flag : null;
  const { profile } = useSession();
  const { location } = useLocationContext();
  const {
    memory: farmMemory,
    quintals: syncedQty,
    updateMemory: updateFarmMemory,
  } = useSyncedFarmMemory();
  const mitraFeature = useFeature("mitra_ai");
  const showMitraEntry = mitraFeature?.enabled !== false;

  const isIndic = lang === "hi" || lang === "mr";
  const copy = HOME_COPY[lang];

  // Play staggered entrance strictly on first mount in session (zero faded flash on back-nav)
  const [playEnter] = useState(() => !hasHomeMountedOnce);
  useEffect(() => {
    hasHomeMountedOnce = true;
  }, []);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroSentinelRef = useRef<HTMLDivElement | null>(null);
  const [chartRange, setChartRange] = useState<ChartRange>("7D");
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [cropsSheetOpen, setCropsSheetOpen] = useState(false);
  const [payoutSheetOpen, setPayoutSheetOpen] = useState(false);
  const [showTicker, setShowTicker] = useState(false);
  const [micRippleKey, setMicRippleKey] = useState(0);

  // Mobile Android Chrome ONLY APK install banner (in-memory dismiss ONLY)
  const androidRelease = useAndroidRelease();
  const [showChromeApkBanner, setShowChromeApkBanner] = useState(false);
  const [apkBannerDismissed, setApkBannerDismissed] = useState(() => apkBannerDismissedThisLoad);

  useEffect(() => {
    setShowChromeApkBanner(shouldShowMobileChromeApkBanner());
  }, []);

  // Pull-to-refresh state (GPU transform only)
  const [pullPx, setPullPx] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pullStartYRef = useRef<number | null>(null);
  const pullActiveRef = useRef(false);

  /* ----- Pinned Crops Watchlist (shared localStorage store, 1..6 crops) ----- */
  const pinnedCropIds = useMemo(() => {
    const stored = farmMemory.pinnedCrops;
    const raw = stored?.length
      ? stored
      : profile?.saved_crops?.length
        ? profile.saved_crops
        : ["onion"];
    const valid = Array.from(new Set(raw.filter((id) => Boolean(findCrop(id))))).slice(
      0,
      MAX_PINNED_CROPS,
    );
    return valid.length > 0 ? valid : ["onion"];
  }, [farmMemory.pinnedCrops, profile?.saved_crops]);

  const pinnedCrops = useMemo(
    () => pinnedCropIds.map((id) => findCrop(id)).filter((c): c is Crop => Boolean(c)),
    [pinnedCropIds],
  );

  // Initialize from shared farmMemory crop if it's pinned, so /home and Mitra AI start in sync
  const [selectedCropId, setSelectedCropId] = useState<string>(() => {
    const memId = matchCropIdByName(farmMemory.crop);
    if (memId && pinnedCropIds.includes(memId)) return memId;
    return pinnedCropIds[0] ?? "onion";
  });

  useEffect(() => {
    if (!pinnedCropIds.includes(selectedCropId)) {
      setSelectedCropId(pinnedCropIds[0] ?? "onion");
    }
  }, [pinnedCropIds, selectedCropId]);

  const activeCrop = useMemo(
    () => findCrop(selectedCropId) ?? pinnedCrops[0] ?? crops[0]!,
    [selectedCropId, pinnedCrops],
  );

  useEffect(() => {
    setScrubIndex(null);
  }, [activeCrop.id, chartRange]);

  // Zero-JS-on-scroll header flip via single 1px IntersectionObserver sentinel beneath Hero rate
  useEffect(() => {
    const sentinel = heroSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const scrollParent = rootRef.current?.closest(".mm-tab-panel") as HTMLElement | null;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowTicker(!entry.isIntersecting && entry.boundingClientRect.top < 120);
      },
      {
        root: scrollParent ?? null,
        rootMargin: "-68px 0px 0px 0px",
        threshold: 0,
      },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Background route & crop prefetch after /home paints
  useEffect(() => {
    if (typeof window === "undefined") return;
    const routeTimer = window.setTimeout(() => {
      void router.preloadRoute({ to: "/markets" }).catch(() => undefined);
      void router.preloadRoute({ to: "/weather" }).catch(() => undefined);
      if (showMitraEntry) preloadMitraAI();
    }, 1500);
    return () => window.clearTimeout(routeTimer);
  }, [router, showMitraEntry]);

  useEffect(() => {
    if (!location?.state || !location?.district) return;
    let cancelPrefetch: (() => void) | undefined;
    const pinnedCommodities = pinnedCrops.map((c) => c.commodity);
    const timer = window.setTimeout(() => {
      cancelPrefetch = prefetchCommonCrops(queryClient, {
        state: location.state,
        district: location.district,
        extraCommodities: [activeCrop.commodity, ...pinnedCommodities],
      });
    }, 2000);
    return () => {
      window.clearTimeout(timer);
      cancelPrefetch?.();
    };
  }, [queryClient, location?.state, location?.district, activeCrop.commodity, pinnedCrops]);

  /* ----- Real Unread Alerts Count ----- */
  const unreadAlertsQuery = useQuery({
    queryKey: ["home-unread-alerts"],
    queryFn: async (): Promise<number> => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session?.user) return 0;
        const { count, error } = await supabase
          .from("notification_history")
          .select("id", { count: "exact", head: true })
          .eq("is_read", false);
        if (error) return 0;
        return count ?? 0;
      } catch {
        return 0;
      }
    },
    staleTime: 2 * 60 * 1000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const unreadAlertsCount = unreadAlertsQuery.data ?? 0;

  /* ----- SINGLE Unified Market Query (Exact same key & pool as /crops and Compare Markets) ----- */
  const currentDistrict = location?.district ?? "";
  const currentState = location?.state ?? "";

  const scopedQuery = useQuery({
    ...scopedMarketPricesQuery({
      commodity: activeCrop.commodity,
      ...(currentState ? { state: currentState } : {}),
      ...(currentDistrict ? { district: currentDistrict } : {}),
      userLat: location?.latitude ?? null,
      userLon: location?.longitude ?? null,
    }),
    enabled: Boolean(currentState && currentDistrict),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

  const poolRecords = useMemo(() => {
    const scopedRaw = scopedQuery.data?.records;
    if (!scopedRaw?.length || !currentDistrict) return [];
    const deduped = latestRollingPerMarket(scopedRaw);
    const districtScoped = deduped.filter((r) =>
      marketDistrictMatches(r.district, currentDistrict),
    );
    const pool = districtScoped.length > 0 ? districtScoped : deduped;
    const fresh = pool.filter((r) => isFreshAuctionDate(r.date));
    return fresh.length > 0 ? fresh : pool;
  }, [scopedQuery.data?.records, currentDistrict]);

  const pricesLoading =
    Boolean(currentDistrict) && scopedQuery.isPending && poolRecords.length === 0;

  /* ----- Exact Shared Net-in-Hand Ranking ----- */
  const origin = useMemo<Coords | null>(() => {
    if (location?.latitude != null && location?.longitude != null) {
      return { latitude: location.latitude, longitude: location.longitude };
    }
    return currentDistrict ? lookupDistrictCoords(currentDistrict) : null;
  }, [location?.latitude, location?.longitude, currentDistrict]);

  const cachedFuel = useMemo(
    () =>
      currentState && currentDistrict ? readCachedFuelRates(currentState, currentDistrict) : null,
    [currentState, currentDistrict],
  );
  const effectiveFuelPrice = cachedFuel?.diesel ?? DEFAULT_DIESEL_PRICE_PER_LITRE;

  const rankedRows = useMemo<RankedMandiRow[]>(() => {
    if (poolRecords.length === 0) return [];
    const vehicleId = autoSelectVehicleForLoad(syncedQty);
    const vehicleLabel = localizeVehicle(vehicleId, lang);

    const mapped = poolRecords.map((record) => {
      const coordMatch: MarketCoordMatch | null =
        locateMarketSyncWithMeta(record.market, record.district, record.state) ??
        (() => {
          const fallback = lookupDistrictCoords(record.district);
          return fallback ? { coords: fallback, precision: "centroid" as const } : null;
        })();

      const cachedExactRoute: CachedRoadRoute | null = origin
        ? readCachedRoadRoute(origin, record.market)
        : null;
      const fallbackKm = origin && coordMatch ? roadDistanceKm(origin, coordMatch.coords) : null;
      const cachedKmValid =
        cachedExactRoute?.exact &&
        coordMatch?.precision === "exact" &&
        Number.isFinite(cachedExactRoute.distanceKm) &&
        (fallbackKm === null ||
          fallbackKm <= 10 ||
          cachedExactRoute.distanceKm >= fallbackKm * 0.35);
      const isExactRoute = Boolean(cachedKmValid);
      const rawKm = isExactRoute ? cachedExactRoute!.distanceKm : fallbackKm;
      const roundedKm = normalizeRouteDistanceKm(rawKm);

      const netCalc = calculateMarketNet({
        modalPrice: record.modalPrice,
        quintals: syncedQty,
        distanceKm: roundedKm,
        vehicleId,
        trips: 1,
        fuelPricePerLitre: effectiveFuelPrice,
        feePercent: DEFAULT_MARKET_FEE_PERCENT,
        durationMin: isExactRoute ? (cachedExactRoute?.durationMin ?? null) : null,
        isExactRoute,
      });

      return {
        record,
        grossValue: netCalc.grossValue,
        marketFee: netCalc.marketFee,
        transportCost: netCalc.transportCost,
        netInHand: netCalc.netInHand,
        distanceKm: netCalc.distanceKm,
        isExactRoute,
        vehicleLabel,
        feePercent: netCalc.feePercent,
      };
    });

    mapped.sort((a, b) => {
      const netDiff = b.netInHand - a.netInHand;
      if (netDiff !== 0) return netDiff;
      return b.record.modalPrice - a.record.modalPrice;
    });

    const seenMarkets = new Set<string>();
    const uniqueMarkets: RankedMandiRow[] = [];
    for (const row of mapped) {
      const key = compactMandiLabel(row.record.market, "en").toLowerCase();
      if (seenMarkets.has(key)) continue;
      seenMarkets.add(key);
      uniqueMarkets.push(row);
    }

    return uniqueMarkets;
  }, [poolRecords, syncedQty, lang, origin, effectiveFuelPrice]);

  const winnerRow = rankedRows[0] ?? null;
  const runnerUps = useMemo(() => rankedRows.slice(1, 3), [rankedRows]);
  const best = winnerRow?.record ?? null;

  /* ----- Historical Price Trend (Strictly Latest 7 / 30 Calendar-Clamped Days) ----- */
  const trendState = best?.state ?? currentState;
  const trendDistrict = best?.district ?? currentDistrict;
  const trendMarket = best?.market ?? "";
  const trendSwrKey = homeTrendCacheKey(
    trendState,
    trendDistrict,
    activeCrop.commodity,
    trendMarket,
  );

  const cachedTrendPoints = useMemo(() => {
    if (!trendMarket) return null;
    const entry = readSwrCache<PricePoint[]>(trendSwrKey, HOME_TREND_SWR_TTL_MS);
    return entry?.data?.length ? entry.data : null;
  }, [trendSwrKey, trendMarket]);

  const trendHistoryQuery = useQuery({
    queryKey: ["history", activeCrop.commodity, trendState, trendDistrict, trendMarket],
    queryFn: () =>
      fetchPriceHistory({
        data: {
          commodity: activeCrop.commodity,
          state: trendState,
          district: trendDistrict,
          market: trendMarket,
        },
      }),
    enabled: Boolean(trendState && trendDistrict && trendMarket),
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const pts = trendHistoryQuery.data?.points;
    if (trendMarket && pts?.length) {
      writeSwrCache(trendSwrKey, pts);
    }
  }, [trendSwrKey, trendMarket, trendHistoryQuery.data?.points]);

  const chartWindow = useMemo(() => {
    const sourcePoints = trendHistoryQuery.data?.points?.length
      ? trendHistoryQuery.data.points
      : (cachedTrendPoints ?? []);
    const days = chartRange === "7D" ? 7 : 30;
    return buildStrictLatestDatePoints(sourcePoints, best, days);
  }, [trendHistoryQuery.data?.points, cachedTrendPoints, best, chartRange]);
  const chartPoints = chartWindow.points;

  const chartLoading =
    pricesLoading ||
    (Boolean(trendMarket) && trendHistoryQuery.isPending && chartPoints.length === 0);

  const activePoint =
    scrubIndex != null && scrubIndex >= 0 && scrubIndex < chartPoints.length
      ? chartPoints[scrubIndex]!
      : null;

  // Strict lockstep: Hero price and sticky top pill read the exact same integer (zero overshoot!)
  const displayedPrice = activePoint ? Math.round(activePoint.modal) : (best?.modalPrice ?? null);
  const displayedNet = winnerRow?.netInHand ?? null;

  const displayedDateLabel = activePoint
    ? formatShortChartDate(activePoint.date, lang)
    : best?.date
      ? formatShortChartDate(best.date, lang)
      : "";

  const isBestOlderThanToday = best?.date ? (marketRecordAgeDays(best.date) ?? 0) > 0 : false;

  const chartSpanDays = useMemo(() => {
    if (chartPoints.length < 2) return chartPoints.length;
    const firstMs = Date.parse(`${chartPoints[0]!.date.slice(0, 10)}T00:00:00Z`);
    const lastMs = Date.parse(
      `${chartPoints[chartPoints.length - 1]!.date.slice(0, 10)}T00:00:00Z`,
    );
    if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs) || lastMs < firstMs) {
      return chartPoints.length;
    }
    return Math.max(1, Math.round((lastMs - firstMs) / 86_400_000) + 1);
  }, [chartPoints]);

  const isShort1MHistory = chartRange === "1M" && chartPoints.length >= 2 && chartSpanDays < 10;

  const avgDelta = useMemo(() => {
    if (chartPoints.length < 2) return null;
    const avg = chartPoints.reduce((sum, p) => sum + p.modal, 0) / chartPoints.length;
    if (!Number.isFinite(avg) || avg <= 0) return null;
    const compare = activePoint ? activePoint.modal : chartPoints[chartPoints.length - 1]!.modal;
    if (!Number.isFinite(compare)) return null;
    const pct = ((compare - avg) / avg) * 100;
    const label =
      chartRange === "7D"
        ? chartSpanDays <= 7
          ? copy.vs7dAvg
          : copy.vsDaysAvg(chartSpanDays)
        : chartSpanDays >= 20
          ? copy.vs30dAvg
          : copy.vsDaysAvg(chartSpanDays);
    return {
      pct,
      label,
    };
  }, [chartPoints, activePoint, chartRange, chartSpanDays, copy]);

  /* ----- Pre-seed Market Detail cache on tap/pointerDown ----- */
  const preseedMarketDetail = useCallback(
    (record: PriceRecord) => {
      const detailKey = [
        "market-prices",
        istToday(),
        activeCrop.commodity,
        record.state,
        record.district,
        record.market,
      ];
      if (!queryClient.getQueryData<AggregateResult>(detailKey)) {
        const seed: AggregateResult = {
          records: [record],
          todayRecords: isFreshAuctionDate(record.date) ? [record] : [],
          yesterdayRecords: [],
          todayAvailable: isFreshAuctionDate(record.date),
          attempts: [],
          providerId: record.providerId,
          source: record.source,
          archive: false,
          latestDate: record.date,
          sourceUpdatedAt: record.sourceUpdatedAt,
          fetchedAt: record.fetchedAt,
          freshness: {
            level: "today",
            label: "CACHED",
            ageDays: marketRecordAgeDays(record.date) ?? 0,
          },
          corroboratedBy: [],
          consensus: "single",
        };
        queryClient.setQueryData(detailKey, seed);
      }
      void queryClient.prefetchQuery({
        queryKey: ["history", activeCrop.commodity, record.state, record.district, record.market],
        queryFn: () =>
          fetchPriceHistory({
            data: {
              commodity: activeCrop.commodity,
              state: record.state,
              district: record.district,
              market: record.market,
            },
          }),
        staleTime: 10 * 60 * 1000,
      });
    },
    [queryClient, activeCrop.commodity],
  );

  /* ----- Unified Weather Query (EXACT same query & SWR cache as WeatherPage.tsx!) ----- */
  const weatherQuery = useQuery({
    ...weatherQueryOptions(location?.latitude, location?.longitude),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

  const weather: ActiveWeather | null = weatherQuery.data?.ok ? weatherQuery.data : null;
  const weatherLoading =
    location?.latitude != null && location?.longitude != null && weatherQuery.isPending && !weather;

  const weatherHiLo = useMemo(() => (weather ? getHeroHighLow(weather) : null), [weather]);
  const sprayTile = useMemo(() => {
    if (!weather) return null;
    return computeFarmReadiness(weather, lang).find((item) => item.id === "spray") ?? null;
  }, [weather, lang]);
  const nextSprayWindow = useMemo(
    () => (weather ? findNextOptimalSprayWindow(weather, lang) : null),
    [weather, lang],
  );

  /* ----- Sync Active /home Farm Context into shared store for Mitra AI / Live Voice ----- */
  const syncActiveFarmContext = useCallback(() => {
    updateFarmMemory({
      crop: activeCrop.name.en,
      ...(currentDistrict ? { district: currentDistrict } : {}),
      quintals: syncedQty,
    });
  }, [updateFarmMemory, activeCrop.name.en, currentDistrict, syncedQty]);

  /* ----- Greeting, Rotating Placeholders, Starter Chips & Synced Spray Summary ----- */
  const hour24 = getIstHour24();
  const greetingPrefix = hour24 < 12 ? copy.morning : hour24 < 17 ? copy.afternoon : copy.evening;
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || copy.farmerFallback;
  const placeholders = useMemo(
    () => getMitraPlaceholders(lang, activeCrop.name[lang], syncedQty),
    [lang, activeCrop.name, syncedQty],
  );

  // Single unified spray status for BOTH the Weather pill AND the Spray quick tile
  const spraySummary = useMemo(() => {
    if (!sprayTile || !weather) return null;
    const isNight = weather.current.isDay === false;
    const nextLabel = nextSprayWindow?.shortLabel ?? null;
    if (sprayTile.tone === "emerald") {
      return {
        tone: sprayTile.tone,
        pillText: `${copy.sprayLabel}: ${sprayTile.status}`,
        briefingText: copy.briefingSpraySafeNow,
      };
    }
    if (isNight) {
      return {
        tone: sprayTile.tone,
        pillText: nextLabel ? `${copy.nextPrefix}: ${nextLabel}` : copy.waitNight,
        briefingText: nextLabel ? copy.briefingSprayNext(nextLabel) : copy.waitNight,
      };
    }
    return {
      tone: sprayTile.tone,
      pillText: nextLabel
        ? `${copy.nextPrefix}: ${nextLabel}`
        : `${copy.sprayLabel}: ${sprayTile.status}`,
      briefingText: nextLabel
        ? copy.briefingSprayNext(nextLabel)
        : copy.briefingSprayWait(sprayTile.status),
    };
  }, [sprayTile, weather, nextSprayWindow?.shortLabel, copy]);

  // Sliding thumb index for `10q | 20q | 40q` (clamped if user picked 60q elsewhere)
  const qtyThumbIdx = Math.max(
    0,
    HERO_QTY_PRESETS.findIndex((q) => q === syncedQty),
  );
  const showQtyThumb = HERO_QTY_PRESETS.some((q) => q === syncedQty);

  /* ----- Touch-safe Pull-to-Refresh ----- */
  const handlePtrStart = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      if (isRefreshing || cropsSheetOpen || payoutSheetOpen || liveVoiceOpen) return;
      const target = e.target as Element | null;
      if (target?.closest("[data-no-tab-swipe='true']")) return;
      const scrollParent = rootRef.current?.closest(".mm-tab-panel") as HTMLElement | null;
      const y = scrollParent ? scrollParent.scrollTop : window.scrollY;
      if (y > 0) return;
      pullStartYRef.current = e.touches[0]?.clientY ?? null;
      pullActiveRef.current = true;
    },
    [isRefreshing, cropsSheetOpen, payoutSheetOpen, liveVoiceOpen],
  );

  const handlePtrMove = useCallback((e: ReactTouchEvent<HTMLDivElement>) => {
    if (!pullActiveRef.current || pullStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? pullStartYRef.current;
    const delta = currentY - pullStartYRef.current;
    if (delta <= 0) {
      setPullPx(0);
      return;
    }
    const damped = Math.min(PTR_MAX_PX, delta * 0.45);
    setPullPx(damped);
  }, []);

  const handlePtrEnd = useCallback(async () => {
    if (!pullActiveRef.current) return;
    pullActiveRef.current = false;
    pullStartYRef.current = null;
    if (pullPx >= PTR_TRIGGER_PX) {
      hapticTap();
      setIsRefreshing(true);
      setPullPx(44);
      await Promise.allSettled([
        scopedQuery.refetch(),
        weatherQuery.refetch(),
        unreadAlertsQuery.refetch(),
      ]);
      setIsRefreshing(false);
    }
    setPullPx(0);
  }, [pullPx, scopedQuery, weatherQuery, unreadAlertsQuery]);

  /* ----- Actions ----- */
  const handleCropSelect = useCallback(
    (cropId: string) => {
      hapticTap();
      setSelectedCropId(cropId);
      const found = findCrop(cropId);
      if (found) {
        updateFarmMemory({ crop: found.name.en });
      }
    },
    [updateFarmMemory],
  );

  const handleQtySelect = useCallback(
    (qty: number) => {
      hapticTap();
      updateFarmMemory({ quintals: qty });
    },
    [updateFarmMemory],
  );

  const handleRangeChange = useCallback((next: ChartRange) => {
    hapticTap();
    setChartRange(next);
  }, []);

  const handleOpenLiveVoice = useCallback(() => {
    hapticTap();
    setMicRippleKey((k) => k + 1);
    syncActiveFarmContext();
    setLiveVoiceOpen(true);
  }, [syncActiveFarmContext]);

  const handleOpenMitraChat = useCallback(
    (prompt?: string, options?: { openHistory?: boolean }) => {
      hapticTap();
      syncActiveFarmContext();
      openMitraAI(prompt, options);
    },
    [syncActiveFarmContext],
  );

  const handleMitraBestMandi = useCallback(() => {
    handleOpenMitraChat(
      lang === "mr"
        ? `आज ${syncedQty}q ${activeCrop.name[lang]} साठी सर्वोत्तम बाजार परतावा कोणता?`
        : lang === "hi"
          ? `आज ${syncedQty}q ${activeCrop.name[lang]} के लिए सबसे अच्छा मंडी भुगतान क्या है?`
          : `Best mandi payout for ${syncedQty}q ${activeCrop.name.en} today?`,
    );
  }, [handleOpenMitraChat, lang, syncedQty, activeCrop.name]);

  const handleMitraSprayNow = useCallback(() => {
    handleOpenMitraChat(
      lang === "mr"
        ? `आत्ता ${activeCrop.name[lang]} वर फवारणी करणे सुरक्षित आहे का?`
        : lang === "hi"
          ? `क्या अभी ${activeCrop.name[lang]} पर छिड़काव करना सुरक्षित है?`
          : `Is it safe to spray ${activeCrop.name.en} right now?`,
    );
  }, [handleOpenMitraChat, lang, activeCrop.name]);

  const handleMitraPmKisan = useCallback(() => {
    handleOpenMitraChat(
      lang === "mr"
        ? `${activeCrop.name[lang]} शेतकऱ्यांसाठी PM-KISAN पात्रता आणि कागदपत्रे सांगा.`
        : lang === "hi"
          ? `${activeCrop.name[lang]} किसानों के लिए PM-KISAN पात्रता और कागज़ात बताएं।`
          : `PM-KISAN eligibility and checklist for ${activeCrop.name.en} farmers.`,
    );
  }, [handleOpenMitraChat, lang, activeCrop.name]);

  const handleMitraOpenBar = useCallback(() => handleOpenMitraChat(), [handleOpenMitraChat]);
  const handleMitraOpenHistory = useCallback(
    () => handleOpenMitraChat(undefined, { openHistory: true }),
    [handleOpenMitraChat],
  );

  const handleSavePinnedCrops = useCallback(
    (nextIds: string[], selectId?: string) => {
      const sameList =
        nextIds.length === pinnedCropIds.length &&
        nextIds.every((id, idx) => id === pinnedCropIds[idx]);
      const nextSelected =
        selectId && nextIds.includes(selectId)
          ? selectId
          : !nextIds.includes(selectedCropId)
            ? (nextIds[0] ?? "onion")
            : selectedCropId;
      const patch: { pinnedCrops?: string[]; crop?: string } = {};
      if (!sameList) patch.pinnedCrops = nextIds;
      if (nextSelected !== selectedCropId) {
        const found = findCrop(nextSelected);
        if (found) patch.crop = found.name.en;
        setSelectedCropId(nextSelected);
      }
      if (patch.pinnedCrops || patch.crop) {
        updateFarmMemory(patch);
      }
    },
    [updateFarmMemory, pinnedCropIds, selectedCropId],
  );

  const enterClass = (delay: "d1" | "d2" | "d3" | "d4") => (playEnter ? `enter ${delay}` : "");

  const innerContent = disabledFlag ? (
    <div className="mx-auto w-full max-w-lg px-3.5 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+24px)] pb-28">
      <MaintenanceNotice flag={disabledFlag} />
    </div>
  ) : (
    <div
      ref={rootRef}
      onTouchStart={handlePtrStart}
      onTouchMove={handlePtrMove}
      onTouchEnd={() => void handlePtrEnd()}
      onTouchCancel={() => {
        pullActiveRef.current = false;
        pullStartYRef.current = null;
        setPullPx(0);
      }}
      className={`mm-home-scope relative min-h-[100dvh] w-full ${isIndic ? "lang-indic" : ""}`}
    >
      {/* Top fade scrim pinned via sticky wrapper so scrolled content never bleeds above pill */}
      <header className="sticky top-0 z-40 mx-auto w-full max-w-[488px] px-3 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+10px)]">
        <div className="glass-pill flex h-[56px] items-center justify-between gap-2 rounded-full pl-2 pr-2">
          {/* Leading logo icon flips cleanly alongside the vertical slot track */}
          <div className="relative size-9 shrink-0 overflow-hidden rounded-xl">
            <span
              className="absolute inset-0 grid place-items-center bg-white/95 dark:bg-white/[0.08]"
              style={{
                opacity: showTicker && best ? 0 : 1,
                transform: showTicker && best ? "translate3d(0,-110%,0)" : "translate3d(0,0%,0)",
                transition: "transform 240ms cubic-bezier(0.22,1,0.36,1), opacity 180ms ease",
              }}
            >
              <img
                src={MARKETMITRA_LOGO_SRC}
                alt="MarketMitra"
                width={36}
                height={36}
                loading="eager"
                decoding="sync"
                className="size-9 scale-[1.16] object-contain"
              />
            </span>
            {best && (
              <span
                className="mm-well absolute inset-0 grid place-items-center rounded-full"
                style={{
                  opacity: showTicker ? 1 : 0,
                  transform: showTicker ? "translate3d(0,0%,0)" : "translate3d(0,110%,0)",
                  transition: "transform 240ms cubic-bezier(0.22,1,0.36,1), opacity 180ms ease",
                }}
              >
                <CropStudioIcon id={activeCrop.id} emoji={activeCrop.emoji} className="size-5" />
              </span>
            )}
          </div>

          {/* Strict clipped 30px vertical slot track — generous descender & Devanagari matra clearance */}
          <div className="relative h-[30px] min-w-0 flex-1 overflow-hidden py-[2px]">
            <p
              className="absolute inset-0 flex items-center text-[16px] font-bold leading-[1.35] tracking-[-0.02em] text-[var(--ink)]"
              style={{
                opacity: showTicker && best ? 0 : 1,
                transform: showTicker && best ? "translate3d(0,-110%,0)" : "translate3d(0,0%,0)",
                transition: "transform 240ms cubic-bezier(0.22,1,0.36,1), opacity 180ms ease",
                pointerEvents: showTicker && best ? "none" : "auto",
              }}
            >
              <span className="w-full min-w-0 truncate pr-1">
                {greetingPrefix}, {firstName}
              </span>
            </p>

            {best && (
              <p
                className="tabular-nums absolute inset-0 flex items-center text-[13.5px] font-bold leading-[1.35] text-[var(--ink)]"
                style={{
                  opacity: showTicker ? 1 : 0,
                  transform: showTicker ? "translate3d(0,0%,0)" : "translate3d(0,110%,0)",
                  transition: "transform 240ms cubic-bezier(0.22,1,0.36,1), opacity 180ms ease",
                  pointerEvents: showTicker ? "auto" : "none",
                }}
              >
                <span className="w-full min-w-0 truncate pr-1">
                  {activeCrop.name[lang]}
                  <span className="mm-muted mx-1.5">·</span>
                  <span className="mm-accent">{inr(best.modalPrice)}/q</span>
                  <span className="mm-muted mx-1.5">·</span>
                  <span className="mm-muted font-semibold">
                    {compactMandiLabel(best.market, lang)}
                  </span>
                </span>
              </p>
            )}
          </div>

          <Link
            to="/notifications"
            aria-label={copy.alertsAria}
            onClick={hapticTap}
            className="mm-well tap relative grid size-10 shrink-0 place-items-center rounded-full border border-[var(--hairline)] text-[var(--ink)]"
          >
            <Bell className="size-[18px]" strokeWidth={2} />
            {unreadAlertsCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-2.5 top-2.5 size-2 rounded-full bg-[#10b981] ring-2 ring-[var(--surface)]"
              />
            )}
          </Link>
        </div>
      </header>

      {/* Subtle GPU Pull-to-Refresh Indicator */}
      {(pullPx > 4 || isRefreshing) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+70px)] z-20 flex justify-center"
          style={{
            transform: `translate3d(0, ${Math.min(28, pullPx * 0.45)}px, 0) scale(${
              isRefreshing ? 1 : Math.min(1, pullPx / PTR_TRIGGER_PX)
            })`,
            opacity: isRefreshing ? 1 : Math.min(1, pullPx / 32),
          }}
        >
          <span className="mm-accent grid size-8 place-items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--surface)] shadow-sm">
            <RefreshCw
              className={`size-4 ${isRefreshing ? "animate-spin" : ""}`}
              style={
                isRefreshing ? undefined : { transform: `rotate(${Math.round(pullPx * 4)}deg)` }
              }
            />
          </span>
        </div>
      )}

      {/* ===== SCROLLABLE MAIN CONTENT (STRICT TOP-TO-BOTTOM ORDER) ===== */}
      <main
        className="mx-auto w-full max-w-lg space-y-3 px-3.5 pt-3 pb-[calc(148px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))]"
        style={
          pullPx > 0
            ? { transform: `translate3d(0, ${pullPx * 0.35}px, 0)`, transition: "none" }
            : {
                transform: "translate3d(0,0,0)",
                transition: "transform 220ms cubic-bezier(0.22,1,0.36,1)",
              }
        }
      >
        {/* ===== 2. MOBILE ANDROID CHROME-ONLY COMPACT APK INSTALL BANNER ===== */}
        <AnimatePresence initial={false}>
          {showChromeApkBanner && !apkBannerDismissed && (
            <motion.div
              key="mm-home-apk-banner"
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mm-apk-banner flex items-center gap-2.5 rounded-[18px] px-3 py-2.5"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#059669] text-white">
                <Smartphone className="size-4.5" strokeWidth={2.1} aria-hidden="true" />
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold leading-tight text-[var(--ink)]">
                  {copy.apkTitle}
                </p>
                <p className="mm-muted mt-0.5 truncate text-[11px] font-medium leading-tight">
                  {copy.apkSubtitle(androidRelease?.versionName)}
                </p>
              </div>

              <a
                href={
                  androidRelease?.available
                    ? getCacheBustedDownloadUrl(androidRelease)
                    : "/downloads/MarketMitra.apk"
                }
                download="MarketMitra.apk"
                onClick={hapticTap}
                className="mm-btn-primary tap inline-flex h-8 shrink-0 items-center justify-center rounded-full px-3 text-[11.5px] font-bold whitespace-nowrap"
              >
                {copy.apkInstall}
              </a>

              <button
                type="button"
                aria-label={copy.apkDismissAria}
                onClick={() => {
                  hapticTap();
                  apkBannerDismissedThisLoad = true;
                  setApkBannerDismissed(true);
                }}
                className="mm-apk-close tap grid size-7 shrink-0 place-items-center rounded-full"
              >
                <X className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===== 3. HERO MARKET STAGE ===== */}
        <section className={`hero-stage ${enterClass("d1")} rounded-[28px] p-4`}>
          {/* Top Row: Pinned Crops (`mm-well` track) + Sliding `7D | 1M` */}
          <div className="flex items-center justify-between gap-2.5">
            <div
              data-no-tab-swipe="true"
              className="no-scrollbar scroll-fade-r mm-well flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-full border border-[var(--hairline)] p-1 pr-3"
            >
              {pinnedCrops.map((crop) => {
                const active = crop.id === activeCrop.id;
                return (
                  <button
                    key={crop.id}
                    type="button"
                    onClick={() => handleCropSelect(crop.id)}
                    className={`tap inline-flex h-[28px] shrink-0 items-center gap-1.5 rounded-full pl-1.5 pr-2.5 text-[12px] font-semibold transition-colors ${
                      active ? "mm-h-card mm-accent" : "mm-muted"
                    }`}
                  >
                    <CropStudioIcon
                      id={crop.id}
                      emoji={crop.emoji}
                      eager
                      className="size-[19px] shrink-0"
                    />
                    <span className="whitespace-nowrap">{crop.name[lang]}</span>
                  </button>
                );
              })}

              <button
                type="button"
                aria-label={copy.addCropAria}
                onClick={() => {
                  hapticTap();
                  setCropsSheetOpen(true);
                }}
                className="tap grid size-7 shrink-0 place-items-center rounded-full bg-[var(--surface-elevated)] text-[var(--ink)] shadow-xs"
              >
                <Plus className="size-3.5" strokeWidth={2.4} />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Chart range"
              className="seg-track w-[76px] shrink-0 grid-cols-2"
            >
              <span
                aria-hidden="true"
                className="seg-thumb"
                style={{
                  width: "calc(50% - 3px)",
                  transform: chartRange === "1M" ? "translateX(100%)" : "translateX(0%)",
                }}
              />
              {(["7D", "1M"] as const).map((r) => {
                const active = chartRange === r;
                return (
                  <button
                    key={r}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => handleRangeChange(r)}
                    className={`relative z-10 h-[25px] rounded-full text-[11px] font-bold transition-colors ${
                      active ? "mm-accent" : "mm-muted"
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hero Content */}
          {!currentDistrict ? (
            <div className="py-6 text-center">
              <MapPin className="mm-muted mx-auto size-6" />
              <p className="mt-2 text-[14px] font-semibold text-[var(--ink)]">
                {copy.selectDistrict}
              </p>
              <p className="mm-muted mx-auto mt-1 max-w-[240px] text-[12px]">
                {copy.pickDistrictHint}
              </p>
              <Link
                to="/profile"
                className="mm-btn-primary tap mt-3 inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-bold"
              >
                <span>{copy.selectDistrict}</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : pricesLoading ? (
            <div className="mt-3 space-y-2.5" role="status" aria-busy="true">
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="mm-well h-9 w-32 animate-pulse rounded-xl" />
                  <div className="mm-well h-5 w-40 animate-pulse rounded-full" />
                </div>
                <div className="mm-well h-6 w-24 animate-pulse rounded-full" />
              </div>
              <div className="mm-well h-[88px] w-full animate-pulse rounded-2xl" />
              <div className="mm-well h-11 w-full animate-pulse rounded-2xl" />
            </div>
          ) : !best || !winnerRow ? (
            <div className="py-6 text-center">
              <p className="text-[14px] font-semibold text-[var(--ink)]">{copy.noMarketData}</p>
              <Link
                to="/markets"
                search={{ crop: activeCrop.id, qty: syncedQty }}
                className="mm-accent tap mt-2.5 inline-flex items-center gap-1 text-[13px] font-semibold"
              >
                <span>{copy.compareAllMarkets}</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* Hero Price + Mandi/Variety Pill + Inline Trend Delta */}
              <div className="mt-3.5 flex items-start justify-between gap-2.5">
                <Link
                  to="/market/$marketId"
                  params={{ marketId: best.market }}
                  search={{
                    crop: activeCrop.id,
                    state: best.state,
                    district: best.district,
                    ...(best.variety ? { variety: best.variety } : {}),
                    qty: syncedQty,
                  }}
                  onPointerDown={() => preseedMarketDetail(best)}
                  onTouchStart={() => preseedMarketDetail(best)}
                  className="tap min-w-0 flex-1"
                >
                  <div className="flex items-baseline gap-1">
                    <span className="tabular-nums text-[38px] font-extrabold leading-none tracking-[-0.035em] text-[var(--ink)]">
                      {displayedPrice !== null ? inr(displayedPrice) : "—"}
                    </span>
                    <span className="mm-muted text-[13px] font-semibold">
                      {copy.perQuintalShort}
                    </span>
                  </div>
                  <div className="mt-2 inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--hairline)] bg-[var(--well)] px-2.5 py-0.5 text-[11.5px] font-semibold">
                    <span className="truncate text-[var(--ink)]">
                      {compactMandiLabel(best.market, lang)}
                    </span>
                    {best.variety && (
                      <span className="mm-muted shrink-0">
                        · {localizeVariety(best.variety, lang)}
                      </span>
                    )}
                    {activePoint ? (
                      <span className="mm-muted shrink-0">· {displayedDateLabel}</span>
                    ) : (
                      isBestOlderThanToday &&
                      displayedDateLabel && (
                        <span className="mm-muted shrink-0">· {displayedDateLabel}</span>
                      )
                    )}
                  </div>
                </Link>

                {avgDelta && (
                  <span
                    className="tabular-nums inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-none"
                    style={
                      avgDelta.pct >= 0
                        ? {
                            background: "var(--emerald-soft)",
                            color: "var(--emerald-ink)",
                          }
                        : {
                            background: "var(--rose-soft)",
                            color: "var(--rose-ink)",
                          }
                    }
                  >
                    {avgDelta.pct > 0 ? "+" : avgDelta.pct < 0 ? "−" : ""}
                    {Math.abs(avgDelta.pct).toFixed(1)}% {avgDelta.label}
                  </span>
                )}
              </div>

              {/* 1px IntersectionObserver sentinel — flips header ticker cleanly with zero onScroll JS */}
              <div ref={heroSentinelRef} aria-hidden="true" className="h-px w-full" />

              {/* Scrubbable Monotone Spline Chart (`h-[88px]`) */}
              <div className="mt-3">
                <ScrubbableTrendChart
                  points={chartPoints}
                  range={chartRange}
                  loading={chartLoading && chartPoints.length === 0}
                  scrubIndex={scrubIndex}
                  onScrub={setScrubIndex}
                  isNegative={Boolean(avgDelta && avgDelta.pct < 0)}
                  lang={lang}
                  emptyText={copy.trendBuilding}
                  singlePointText={copy.singlePointNote}
                  sparseNote={
                    isShort1MHistory
                      ? copy.onlyDaysHistory(chartSpanDays)
                      : chartWindow.isSparse
                        ? copy.sparseDataNote(chartWindow.sparseCount)
                        : null
                  }
                />
              </div>

              {/* Compact Net-in-Hand Strip: Sliding `10q | 20q | 40q` + Clickable Payout Breakdown */}
              <div className="mm-hairline-t mt-3 flex items-center justify-between gap-2 pt-3">
                <div
                  role="radiogroup"
                  aria-label="Quantity"
                  className="seg-track w-[142px] shrink-0 grid-cols-3"
                >
                  {showQtyThumb && (
                    <span
                      aria-hidden="true"
                      className="seg-thumb"
                      style={{
                        width: "calc(33.333% - 2px)",
                        transform: `translateX(${qtyThumbIdx * 100}%)`,
                      }}
                    />
                  )}
                  {HERO_QTY_PRESETS.map((q) => {
                    const active = syncedQty === q;
                    return (
                      <button
                        key={q}
                        role="radio"
                        type="button"
                        aria-checked={active}
                        onClick={() => handleQtySelect(q)}
                        className={`tabular-nums relative z-10 h-[28px] rounded-full text-[11.5px] font-bold transition-colors ${
                          active ? "mm-accent" : "mm-muted"
                        }`}
                      >
                        {q}q
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setPayoutSheetOpen(true);
                  }}
                  className="tap min-w-0 shrink-0 text-right"
                >
                  <p className="mm-accent tabular-nums text-[16px] font-extrabold leading-tight tracking-[-0.02em]">
                    {displayedNet !== null ? inr(displayedNet) : "—"}
                  </p>
                  <p className="mm-muted inline-flex items-center justify-end gap-0.5 text-[11px] font-semibold leading-tight">
                    <span>
                      {copy.netInHand} · {winnerRow.vehicleLabel}
                    </span>
                    <ChevronRight className="size-3 shrink-0" strokeWidth={2.3} />
                  </p>
                </button>
              </div>

              {/* Single Compact Bottom Link */}
              <Link
                to="/markets"
                search={{
                  crop: activeCrop.id,
                  qty: syncedQty,
                  ...(currentDistrict ? { district: currentDistrict } : {}),
                  ...(currentState ? { state: currentState } : {}),
                }}
                onClick={hapticTap}
                className="mm-hairline-t tap mt-2.5 flex items-center justify-between pt-2.5 text-[12.5px] font-bold text-[var(--ink)]"
              >
                <span>{copy.compareAllMarkets}</span>
                <ArrowRight className="mm-muted size-4" strokeWidth={2} />
              </Link>
            </>
          )}
        </section>

        {/* ===== 4. DEEP BOTANICAL-EMERALD MITRA AI FLAGSHIP STAGE ===== */}
        {showMitraEntry && (
          <MitraAIStage
            enterClassName={enterClass("d2")}
            lang={lang}
            title={copy.mitraTitle}
            subtitle={copy.mitraSubtitle}
            startVoiceAria={copy.startVoiceAria}
            placeholders={placeholders}
            micRippleKey={micRippleKey}
            onOpenHistory={handleMitraOpenHistory}
            onOpenBar={handleMitraOpenBar}
            onOpenVoice={handleOpenLiveVoice}
            onBestMandi={handleMitraBestMandi}
            onSprayNow={handleMitraSprayNow}
            onPmKisan={handleMitraPmKisan}
          />
        )}

        {/* ===== 5. WEATHER | GOVT SCHEMES 2-COLUMN BENTO (ALWAYS opacity: 1, CLEAR OF DOCK) ===== */}
        <section className="grid grid-cols-2 items-stretch gap-3" style={{ opacity: 1 }}>
          <WeatherBentoCard
            weather={weather}
            hiLo={weatherHiLo}
            spraySummary={spraySummary}
            loading={weatherLoading}
            lang={lang}
            title={copy.weatherTitle}
            windShort={copy.windShort}
          />

          <SchemesBentoCard
            title={copy.schemesTitle}
            primary={copy.schemesPrimary}
            subtitle={copy.schemesSubtitle}
            cta={copy.schemesCta}
          />
        </section>
      </main>

      {/* In-Place "Your Crops" Multi-Select Bottom Sheet */}
      {typeof document !== "undefined" &&
        createPortal(
          <YourCropsBottomSheet
            open={cropsSheetOpen}
            onClose={() => setCropsSheetOpen(false)}
            pinnedIds={pinnedCropIds}
            onSave={handleSavePinnedCrops}
            lang={lang}
            copy={copy}
          />,
          document.body,
        )}

      {/* Net Payout Breakdown Bottom Sheet */}
      {typeof document !== "undefined" &&
        createPortal(
          <NetPayoutBreakdownSheet
            open={payoutSheetOpen}
            onClose={() => setPayoutSheetOpen(false)}
            winner={winnerRow}
            runnerUps={runnerUps}
            activeCrop={activeCrop}
            qty={syncedQty}
            lang={lang}
            copy={copy}
            onPreseed={preseedMarketDetail}
          />,
          document.body,
        )}

      {/* Smooth Animated Mitra Live Voice Overlay via Portal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {liveVoiceOpen && (
              <motion.div
                key="mm-home-live-voice"
                role="dialog"
                aria-modal="true"
                aria-label={copy.startVoiceAria}
                data-no-tab-swipe="true"
                initial={{ opacity: 0, y: 22, scale: 0.97 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  y: 22,
                  scale: 0.97,
                  transition: { duration: 0.19, ease: [0.22, 1, 0.36, 1] },
                }}
                className="fixed inset-0 z-[90] flex flex-col bg-[#FFFFFF] will-change-[transform,opacity] dark:bg-[#0A0B0B]"
              >
                <div className="pointer-events-none absolute left-3 top-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.625rem)] z-[95]">
                  <button
                    type="button"
                    onClick={() => setLiveVoiceOpen(false)}
                    aria-label={copy.closeVoiceAria}
                    className="pointer-events-auto grid size-10 place-items-center rounded-full border border-black/[0.08] bg-[#F3F4F6] text-[#111827] transition-transform duration-150 active:scale-95 dark:border-white/[0.12] dark:bg-[#141616] dark:text-[#F3F4F6]"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                </div>
                <Suspense
                  fallback={
                    <div className="flex flex-1 items-center justify-center bg-[#FFFFFF] dark:bg-[#0A0B0B]" />
                  }
                >
                  <LazyMitraLiveVoicePanel
                    mode="call"
                    onExit={() => setLiveVoiceOpen(false)}
                    onNavigateClose={() => setLiveVoiceOpen(false)}
                  />
                </Suspense>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );

  if (hasOuterShell) {
    return innerContent;
  }

  return (
    <div className="min-h-screen overflow-x-clip">
      <SideNav />
      <div className="min-w-0 flex-1 lg:pl-[18rem]">{innerContent}</div>
      <BottomNav />
    </div>
  );
}

/* =========================================================
   NET PAYOUT BREAKDOWN BOTTOM SHEET (Exact market-math.ts)
========================================================= */

const NetPayoutBreakdownSheet = memo(function NetPayoutBreakdownSheet({
  open,
  onClose,
  winner,
  runnerUps,
  activeCrop,
  qty,
  lang,
  copy,
  onPreseed,
}: {
  open: boolean;
  onClose: () => void;
  winner: RankedMandiRow | null;
  runnerUps: RankedMandiRow[];
  activeCrop: Crop;
  qty: number;
  lang: Lang;
  copy: HomeCopy;
  onPreseed: (record: PriceRecord) => void;
}) {
  const kmLabel =
    winner && winner.distanceKm !== null
      ? `${winner.isExactRoute ? "" : "~"}${winner.distanceKm} km`
      : "";

  return (
    <AnimatePresence>
      {open && winner && (
        <div
          className="fixed inset-0 z-[90] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={copy.payoutTitle}
          data-no-tab-swipe="true"
        >
          <motion.button
            type="button"
            aria-label="Close"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="absolute inset-0 bg-black/45"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mx-auto w-full max-w-lg rounded-t-[28px] border-t border-black/[0.08] bg-white px-4 pt-3 pb-[calc(1rem+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] shadow-[0_-18px_48px_-16px_rgba(0,0,0,0.28)] will-change-transform dark:border-white/[0.1] dark:bg-[#0E1311]"
          >
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20" />

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-[#0B120E] dark:text-[#F4F7F5]">
                  {copy.payoutTitle}
                </h2>
                <p className="mt-0.5 truncate text-[12px] font-medium text-[#506258] dark:text-[#93A69B]">
                  {compactMandiLabel(winner.record.market, lang)} · {qty}q {activeCrop.name[lang]} ·{" "}
                  {inr(winner.record.modalPrice)}/q
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-[#EBF0ED] text-[#0B120E] dark:bg-[#161D1A] dark:text-[#F4F7F5]"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-2 rounded-2xl bg-[#F2F5F3] p-3.5 text-[13px] tabular-nums dark:bg-[#161D1A]">
              <div className="flex items-center justify-between">
                <span className="text-[#506258] dark:text-[#93A69B]">{copy.payoutGross}</span>
                <span className="font-semibold text-[#0B120E] dark:text-[#F4F7F5]">
                  {inr(winner.grossValue)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#506258] dark:text-[#93A69B]">
                  {copy.payoutFee(winner.feePercent)}
                </span>
                <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                  −{inr(winner.marketFee)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#506258] dark:text-[#93A69B]">
                  {copy.payoutTransport(winner.vehicleLabel, kmLabel)}
                </span>
                <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                  {winner.transportCost > 0 ? `−${inr(winner.transportCost)}` : inr(0)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-black/[0.08] pt-2 dark:border-white/[0.08]">
                <span className="font-bold text-[#0B120E] dark:text-[#F4F7F5]">
                  {copy.payoutNet}
                </span>
                <span className="text-[17px] font-extrabold text-[#059669] dark:text-[#10B981]">
                  {inr(winner.netInHand)}
                </span>
              </div>
            </div>

            {runnerUps.length > 0 && (
              <div className="mt-3.5">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#506258] dark:text-[#93A69B]">
                  {copy.payoutRunnerUps}
                </p>
                <div className="divide-y divide-black/[0.06] rounded-2xl border border-black/[0.06] dark:divide-white/[0.08] dark:border-white/[0.08]">
                  {runnerUps.map((row) => {
                    const diff = row.netInHand - winner.netInHand;
                    return (
                      <Link
                        key={`${row.record.market}-${row.record.date}`}
                        to="/market/$marketId"
                        params={{ marketId: row.record.market }}
                        search={{
                          crop: activeCrop.id,
                          state: row.record.state,
                          district: row.record.district,
                          ...(row.record.variety ? { variety: row.record.variety } : {}),
                          qty,
                        }}
                        onPointerDown={() => onPreseed(row.record)}
                        onClick={onClose}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-bold text-[#0B120E] dark:text-[#F4F7F5]">
                            {compactMandiLabel(row.record.market, lang)}
                          </p>
                          <p className="truncate text-[11px] font-medium tabular-nums text-[#506258] dark:text-[#93A69B]">
                            {row.distanceKm !== null
                              ? `${row.isExactRoute ? "" : "~"}${row.distanceKm} km`
                              : localizeDistrict(row.record.district, lang)}
                            {" · "}
                            {inr(row.record.modalPrice)}/q
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-[13px] font-bold text-[#0B120E] dark:text-[#F4F7F5]">
                            {inr(row.netInHand)}
                          </p>
                          <p className="text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            {diff === 0 ? "—" : `${diff < 0 ? "−" : "+"}${inr(Math.abs(diff))}`}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <Link
              to="/market/$marketId"
              params={{ marketId: winner.record.market }}
              search={{
                crop: activeCrop.id,
                state: winner.record.state,
                district: winner.record.district,
                ...(winner.record.variety ? { variety: winner.record.variety } : {}),
                qty,
              }}
              onPointerDown={() => onPreseed(winner.record)}
              onClick={onClose}
              className="mt-3.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#059669] text-[13.5px] font-bold text-white transition-transform active:scale-[0.98] dark:bg-[#10B981] dark:text-[#03150E]"
            >
              <span>{copy.payoutOpenMarket}</span>
              <ArrowRight className="size-4" />
            </Link>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});

/* =========================================================
   IN-PLACE "YOUR CROPS" MULTI-SELECT BOTTOM SHEET
========================================================= */

const YourCropsBottomSheet = memo(function YourCropsBottomSheet({
  open,
  onClose,
  pinnedIds,
  onSave,
  lang,
  copy,
}: {
  open: boolean;
  onClose: () => void;
  pinnedIds: string[];
  onSave: (nextIds: string[], selectId?: string) => void;
  lang: Lang;
  copy: HomeCopy;
}) {
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<string[]>(pinnedIds);
  const [notice, setNotice] = useState<string | null>(null);
  const lastAddedRef = useRef<string | undefined>(undefined);
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  useEffect(() => {
    if (open) {
      setDraft(pinnedIds);
      setSearch("");
      setNotice(null);
      setDragOffset(0);
      lastAddedRef.current = undefined;
    }
  }, [open, pinnedIds]);

  const filteredCrops = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return crops;
    return crops.filter(
      (c) =>
        c.name.en.toLowerCase().includes(q) ||
        c.name.mr.toLowerCase().includes(q) ||
        c.name.hi.toLowerCase().includes(q) ||
        c.commodity.toLowerCase().includes(q),
    );
  }, [search]);

  const toggleCrop = useCallback(
    (cropId: string) => {
      hapticTap();
      setNotice(null);
      setDraft((prev) => {
        if (prev.includes(cropId)) {
          if (prev.length <= 1) {
            setNotice(copy.sheetMinOneNote);
            return prev;
          }
          return prev.filter((id) => id !== cropId);
        }
        if (prev.length >= MAX_PINNED_CROPS) {
          setNotice(copy.sheetMaxNote(MAX_PINNED_CROPS));
          return prev;
        }
        lastAddedRef.current = cropId;
        return [...prev, cropId];
      });
    },
    [copy],
  );

  const handleDone = useCallback(() => {
    hapticTap();
    onSave(draft, lastAddedRef.current);
    onClose();
  }, [draft, onSave, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={copy.sheetTitle}
          data-no-tab-swipe="true"
        >
          <motion.button
            type="button"
            aria-label="Close"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="absolute inset-0 bg-black/45"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: dragOffset }}
            exit={{ y: "100%" }}
            transition={{
              duration: dragOffset > 0 ? 0 : 0.26,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 mx-auto flex max-h-[82dvh] w-full max-w-lg flex-col rounded-t-[28px] border-t border-black/[0.08] bg-white shadow-[0_-18px_48px_-16px_rgba(0,0,0,0.28)] will-change-transform dark:border-white/[0.1] dark:bg-[#0E1311]"
          >
            <div
              onTouchStart={(e) => {
                dragStartYRef.current = e.touches[0]?.clientY ?? null;
              }}
              onTouchMove={(e) => {
                if (dragStartYRef.current === null) return;
                const d = (e.touches[0]?.clientY ?? dragStartYRef.current) - dragStartYRef.current;
                setDragOffset(d > 0 ? d : 0);
              }}
              onTouchEnd={() => {
                if (dragOffset > 80) {
                  onClose();
                } else {
                  setDragOffset(0);
                }
                dragStartYRef.current = null;
              }}
              className="flex cursor-grab flex-col items-center pt-2.5 pb-1"
            >
              <span className="h-1 w-10 rounded-full bg-black/15 dark:bg-white/20" />
            </div>

            <div className="flex items-center justify-between px-4 pb-3 pt-1">
              <div>
                <h2 className="text-[18px] font-extrabold tracking-[-0.02em] text-[#0B120E] dark:text-[#F4F7F5]">
                  {copy.sheetTitle}
                </h2>
                <p className="text-[12px] font-medium text-[#506258] dark:text-[#93A69B]">
                  {notice ?? copy.sheetPinned(draft.length, MAX_PINNED_CROPS)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid size-9 place-items-center rounded-full bg-[#EBF0ED] text-[#0B120E] transition-transform active:scale-95 dark:bg-[#161D1A] dark:text-[#F4F7F5]"
              >
                <X className="size-4.5" />
              </button>
            </div>

            <div className="px-4 pb-3">
              <div className="flex h-10 items-center gap-2 rounded-full border border-black/[0.06] bg-[#F2F5F3] px-3.5 dark:border-white/[0.08] dark:bg-[#161D1A]">
                <Search className="size-4 shrink-0 text-[#506258] dark:text-[#93A69B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={copy.sheetSearch}
                  className="w-full bg-transparent text-[13.5px] font-medium text-[#0B120E] placeholder:text-[#506258] focus:outline-none dark:text-[#F4F7F5] dark:placeholder:text-[#93A69B]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="text-[#506258] dark:text-[#93A69B]"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
              {filteredCrops.length === 0 ? (
                <p className="py-10 text-center text-[13px] font-medium text-[#506258] dark:text-[#93A69B]">
                  {copy.sheetNoMatch}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  {filteredCrops.map((crop) => {
                    const isPinned = draft.includes(crop.id);
                    return (
                      <button
                        key={crop.id}
                        type="button"
                        aria-pressed={isPinned}
                        onClick={() => toggleCrop(crop.id)}
                        className={`relative flex flex-col items-center rounded-[18px] border px-2 py-2.5 transition-[transform,background-color,box-shadow] duration-150 active:scale-[0.96] ${
                          isPinned
                            ? "border-transparent bg-[#ECFDF5] ring-[1.5px] ring-[#059669] dark:bg-[#0B261B] dark:ring-[#10B981]"
                            : "border-black/[0.06] bg-[#F8FAF9] dark:border-white/[0.08] dark:bg-[#171E1B]"
                        }`}
                      >
                        {isPinned && (
                          <span className="absolute right-1.5 top-1.5 grid size-4.5 place-items-center rounded-full bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#03150E]">
                            <Check className="size-2.5" strokeWidth={3.2} />
                          </span>
                        )}
                        <span className="grid size-[44px] place-items-center rounded-full bg-white dark:bg-[#1F2924]">
                          <CropStudioIcon id={crop.id} emoji={crop.emoji} className="size-9" />
                        </span>
                        <span className="mt-1.5 w-full truncate text-center text-[12px] font-semibold text-[#0B120E] dark:text-[#F4F7F5]">
                          {crop.name[lang]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-black/[0.06] px-4 pt-3 pb-[calc(1rem+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={handleDone}
                className="flex h-11 w-full items-center justify-center rounded-full bg-[#059669] text-[14px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(5,150,105,0.6)] transition-transform active:scale-[0.98] dark:bg-[#10B981] dark:text-[#03150E]"
              >
                {copy.sheetDone}
              </button>
              <Link
                to="/crops"
                onClick={onClose}
                className="mt-2.5 flex items-center justify-center gap-1 text-[12.5px] font-semibold text-[#506258] dark:text-[#93A69B]"
              >
                <span>{copy.sheetChangeLocation}</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});

/* =========================================================
   SCRUBBABLE MONOTONE SPLINE CHART (`h-[88px]`, ZERO NaN)
========================================================= */

const ScrubbableTrendChart = memo(function ScrubbableTrendChart({
  points,
  range,
  loading,
  scrubIndex,
  onScrub,
  isNegative,
  lang,
  emptyText,
  singlePointText,
  sparseNote,
}: {
  points: PricePoint[];
  range: ChartRange;
  loading: boolean;
  scrubIndex: number | null;
  onScrub: (idx: number | null) => void;
  isNegative: boolean;
  lang: Lang;
  emptyText: string;
  singlePointText: string;
  sparseNote?: string | null;
}) {
  const strokeVar = isNegative ? "var(--rose)" : "var(--accent)";
  const glowVar = isNegative ? "var(--rose-glow)" : "var(--accent-glow)";
  const rawGradId = useId();
  const gradId = `mm-h-cg-${rawGradId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const chartModel = useMemo(() => {
    const clean = points.filter((p) => Boolean(p.date) && Number.isFinite(p.modal) && p.modal > 0);
    if (clean.length === 0) return { kind: "empty" as const };

    const width = 320;
    const height = 88;
    const padX = 10;
    const padTop = 10;
    const padBottom = 18;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;
    const baseY = padTop + plotH;

    if (clean.length === 1) {
      const only = clean[0]!;
      return {
        kind: "single" as const,
        width,
        height,
        padX,
        midY: padTop + plotH / 2,
        point: {
          x: width / 2,
          y: padTop + plotH / 2,
          label: formatShortChartDate(only.date, lang),
          price: Math.round(only.modal),
        },
      };
    }

    const vals = clean.map((p) => p.modal);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const isFlat = minVal === maxVal;
    const spanY = isFlat ? 1 : maxVal - minVal;

    const coords = clean.map((p, i) => {
      const x = padX + (i / (clean.length - 1)) * plotW;
      const y = isFlat
        ? padTop + plotH / 2
        : padTop + plotH - ((p.modal - minVal) / spanY) * (plotH - 8) - 4;
      return {
        x,
        y,
        date: p.date,
        label: formatShortChartDate(p.date, lang),
        price: Math.round(p.modal),
      };
    });

    const linePath = buildMonotoneCurvePath(coords);
    const first = coords[0]!;
    const last = coords[coords.length - 1]!;
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;

    return {
      kind: "series" as const,
      width,
      height,
      padX,
      padTop,
      baseY,
      coords,
      linePath,
      areaPath,
      firstLabel: first.label,
      midLabel: "",
      lastLabel: last.label,
    };
  }, [points, lang]);

  const resolveScrubIndex = useCallback(
    (clientX: number) => {
      if (chartModel.kind !== "series" || !containerRef.current) return null;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return Math.round(ratio * (chartModel.coords.length - 1));
    },
    [chartModel],
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (chartModel.kind !== "series") return;
      draggingRef.current = true;
      const idx = resolveScrubIndex(e.clientX);
      if (idx !== null) onScrub(idx);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    },
    [chartModel.kind, resolveScrubIndex, onScrub],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current && e.pointerType !== "mouse") return;
      if (chartModel.kind !== "series") return;
      const idx = resolveScrubIndex(e.clientX);
      if (idx !== null) onScrub(idx);
    },
    [chartModel.kind, resolveScrubIndex, onScrub],
  );

  const handlePointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      draggingRef.current = false;
      onScrub(null);
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore release failure
      }
    },
    [onScrub],
  );

  if (loading) {
    return <div className="mm-well h-[88px] w-full animate-pulse rounded-2xl" />;
  }

  if (chartModel.kind === "empty") {
    return (
      <div className="flex h-[88px] w-full items-center justify-center rounded-2xl border border-dashed border-[var(--hairline-strong)] px-4 text-center">
        <p className="mm-muted text-[12px] font-medium">{emptyText}</p>
      </div>
    );
  }

  if (chartModel.kind === "single") {
    return (
      <div className="relative h-[88px] w-full">
        <svg
          viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
          className="h-full w-full"
          aria-hidden="true"
        >
          <line
            x1={chartModel.padX}
            x2={chartModel.width - chartModel.padX}
            y1={chartModel.midY}
            y2={chartModel.midY}
            stroke="var(--accent)"
            strokeOpacity={0.3}
            strokeDasharray="4 4"
            strokeWidth={1.5}
          />
          <circle
            cx={chartModel.point.x}
            cy={chartModel.point.y}
            r={8}
            fill="var(--accent-glow)"
            fillOpacity={0.22}
          />
          <circle
            cx={chartModel.point.x}
            cy={chartModel.point.y}
            r={4.2}
            fill="var(--accent)"
            stroke="var(--surface)"
            strokeWidth={2}
          />
        </svg>
        <p className="mm-muted pointer-events-none absolute inset-x-0 bottom-0 text-center text-[10px] font-medium">
          {singlePointText} · {chartModel.point.label} · {inr(chartModel.point.price)}
        </p>
      </div>
    );
  }

  const lastPt = chartModel.coords[chartModel.coords.length - 1]!;
  const isScrubbing =
    scrubIndex !== null && scrubIndex >= 0 && scrubIndex < chartModel.coords.length;
  const activePt = isScrubbing ? chartModel.coords[scrubIndex]! : lastPt;
  const lineKey = `${range}-${points.length}-${chartModel.firstLabel}-${chartModel.lastLabel}`;
  const activePctX = (activePt.x / chartModel.width) * 100;

  return (
    <div
      ref={containerRef}
      data-no-tab-swipe="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      style={{ touchAction: "pan-y" }}
      className="relative h-[88px] w-full cursor-crosshair select-none"
      role="img"
      aria-label={`${range} price trend chart`}
    >
      <svg
        key={lineKey}
        viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
        className="block h-full w-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={glowVar} stopOpacity={0.24} />
            <stop offset="100%" stopColor={glowVar} stopOpacity={0} />
          </linearGradient>
        </defs>

        <line
          x1={chartModel.padX}
          x2={chartModel.width - chartModel.padX}
          y1={chartModel.baseY}
          y2={chartModel.baseY}
          stroke="var(--hairline)"
          strokeWidth={1}
        />

        <path d={chartModel.areaPath} fill={`url(#${gradId})`} />

        <path
          d={chartModel.linePath}
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1}
          fill="none"
          stroke={strokeVar}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="chart-stroke"
        />

        {isScrubbing && (
          <line
            x1={activePt.x}
            x2={activePt.x}
            y1={chartModel.padTop - 4}
            y2={chartModel.baseY}
            stroke={strokeVar}
            strokeOpacity={0.55}
            strokeDasharray="3 3"
            strokeWidth={1.25}
          />
        )}
      </svg>

      {/* Honest subtle badge when fewer than 2 points exist inside calendar window */}
      {sparseNote && !isScrubbing && (
        <span
          aria-hidden="true"
          className="mm-muted pointer-events-none absolute left-1/2 -top-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--hairline)] bg-[var(--well)] px-2 py-0.5 text-[9.5px] font-semibold"
        >
          {sparseNote}
        </span>
      )}

      {/* Floating scrub tooltip */}
      {isScrubbing && (
        <span
          aria-hidden="true"
          className="tabular-nums pointer-events-none absolute -top-2 z-10 whitespace-nowrap rounded-full border border-[var(--hairline-strong)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--ink)] shadow-sm"
          style={{
            left: `${Math.min(84, Math.max(16, activePctX))}%`,
            transform: "translateX(-50%)",
          }}
        >
          {activePt.label} · {inr(activePt.price)}
        </span>
      )}

      {/* Circular HTML dot (no SVG oval distortion) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        style={{
          left: `${activePctX}%`,
          top: `${(activePt.y / chartModel.height) * 100}%`,
        }}
      >
        <span
          className={`absolute inset-0 rounded-full ${
            isScrubbing ? "scale-[2.3] opacity-30" : "live-dot opacity-45"
          }`}
          style={{ background: glowVar }}
        />
        <span
          className="relative block size-[9px] rounded-full ring-2 ring-[var(--surface)]"
          style={{ background: strokeVar }}
        />
      </span>

      <div className="mm-muted pointer-events-none absolute inset-x-2 bottom-0 flex items-center justify-between text-[10px] font-semibold">
        <span className="tabular-nums">{chartModel.firstLabel}</span>
        {chartModel.midLabel && <span className="tabular-nums">{chartModel.midLabel}</span>}
        <span className="tabular-nums">{chartModel.lastLabel}</span>
      </div>
    </div>
  );
});

/* =========================================================
   MODULE 2 LEFT — LIVING WEATHER & SPRAY CARD
========================================================= */

function sprayToneStyle(tone: ReadinessTone) {
  if (tone === "emerald") {
    return { background: "var(--emerald-soft)", color: "var(--emerald-ink)" };
  }
  if (tone === "red") {
    return { background: "var(--rose-soft)", color: "var(--rose-ink)" };
  }
  return { background: "var(--amber-soft)", color: "var(--amber-ink)" };
}

const WeatherBentoCard = memo(function WeatherBentoCard({
  weather,
  hiLo,
  spraySummary,
  loading,
  lang,
  title,
  windShort,
}: {
  weather: ActiveWeather | null;
  hiLo: { high: number | null; low: number | null } | null;
  spraySummary: { tone: ReadinessTone; pillText: string; briefingText: string } | null;
  loading: boolean;
  lang: Lang;
  title: string;
  windShort: string;
}) {
  const code = weather?.current.code ?? null;
  const isNight = weather?.current.isDay === false;
  const isRainy = code !== null && code >= 51;
  const isClear = code !== null && code <= 1;

  const WeatherIcon = isRainy ? CloudRain : isNight ? Moon : isClear ? Sun : Cloud;
  const dotColor =
    spraySummary?.tone === "emerald"
      ? "#059669"
      : spraySummary?.tone === "red"
        ? "#BE123C"
        : "#D97706";

  const windHumParts: string[] = [];
  if (weather?.current.wind != null && Number.isFinite(weather.current.wind)) {
    windHumParts.push(`${windShort} ${Math.round(weather.current.wind)} km/h`);
  }
  if (weather?.current.humidity != null && Number.isFinite(weather.current.humidity)) {
    windHumParts.push(`${Math.round(weather.current.humidity)}%`);
  }

  return (
    <Link
      to="/weather"
      onClick={hapticTap}
      className="weather-stage tap relative flex min-h-[164px] flex-col justify-between overflow-hidden rounded-[22px] p-3.5"
      style={{ opacity: 1 }}
    >
      {/* Top Row — crisp aligned icon, zero background haze */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span
          className="whitespace-nowrap text-[12.5px] font-semibold leading-tight"
          style={{ color: "var(--weather-muted)" }}
        >
          {title}
        </span>
        <WeatherIcon
          className="size-6 shrink-0"
          strokeWidth={1.8}
          style={{ color: "var(--weather-muted)" }}
          aria-hidden="true"
        />
      </div>

      {/* Middle Stack (Razor-sharp high-contrast ink) */}
      <div className="relative z-10 my-2">
        {loading ? (
          <div className="space-y-1.5">
            <div className="mm-well h-7 w-14 animate-pulse rounded-lg" />
            <div className="mm-well h-3 w-20 animate-pulse rounded" />
            <div className="mm-well h-3 w-24 animate-pulse rounded" />
          </div>
        ) : !weather ? (
          <p
            className="text-[28px] font-extrabold leading-none"
            style={{ color: "var(--weather-ink)" }}
          >
            —
          </p>
        ) : (
          <>
            <div className="flex items-baseline gap-1.5">
              <span
                className="tabular-nums text-[28px] font-extrabold leading-none tracking-[-0.03em]"
                style={{ color: "var(--weather-ink)" }}
              >
                {Math.round(weather.current.temperature)}°
              </span>
              <span
                className="truncate text-[12px] font-semibold"
                style={{ color: "var(--weather-ink)", opacity: 0.78 }}
              >
                {conditionLabel(weather.current.code, lang)}
              </span>
            </div>

            {hiLo && hiLo.high !== null && hiLo.low !== null && (
              <p
                className="tabular-nums mt-1 text-[11px] font-medium"
                style={{ color: "var(--weather-muted)" }}
              >
                H {hiLo.high}° · L {hiLo.low}°
              </p>
            )}

            {windHumParts.length > 0 && (
              <p
                className="tabular-nums mt-0.5 truncate text-[11px] font-medium"
                style={{ color: "var(--weather-muted)" }}
              >
                {windHumParts.join(" · ")}
              </p>
            )}
          </>
        )}
      </div>

      {/* Bottom Anchor Pill (Matches Schemes baseline identically) */}
      {spraySummary && (
        <span
          className="relative z-10 inline-flex h-[24px] max-w-full items-center gap-1.5 self-start whitespace-nowrap rounded-full px-2.5 text-[10.5px] font-semibold leading-none"
          style={sprayToneStyle(spraySummary.tone)}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full"
            style={{ background: dotColor }}
          />
          <span className="truncate">{spraySummary.pillText}</span>
        </span>
      )}
    </Link>
  );
});

/* =========================================================
   TAILORED SIBLING — GOVT SCHEMES CARD (EXPLICIT INLINE STYLES)
========================================================= */

const SchemesBentoCard = memo(function SchemesBentoCard({
  title,
  subtitle,
  cta,
}: {
  title: string;
  primary: string;
  subtitle: string;
  cta: string;
}) {
  return (
    <Link
      to="/schemes"
      onClick={hapticTap}
      className="schemes-stage tap flex min-h-[164px] flex-col justify-between rounded-[22px] p-3.5"
      style={{ opacity: 1 }}
    >
      {/* Top Centered 3-Card Fanned Emerald GOVT Benefit Deck (explicit inline styles) */}
      <div
        style={{
          position: "relative",
          height: 60,
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 4,
          flexShrink: 0,
          overflow: "visible",
        }}
      >
        <div
          aria-hidden="true"
          className="deck-card deck-back-1"
          style={{
            position: "absolute",
            width: 76,
            height: 44,
            borderRadius: 11,
            background: "linear-gradient(135deg, #064E3B 0%, #022C22 100%)",
            border: "1px solid rgba(52, 211, 153, 0.35)",
            transform: "translate(-12px, 4px) rotate(-9deg)",
            opacity: 1,
          }}
        />
        <div
          aria-hidden="true"
          className="deck-card deck-back-2"
          style={{
            position: "absolute",
            width: 76,
            height: 44,
            borderRadius: 11,
            background: "linear-gradient(135deg, #047857 0%, #065F46 100%)",
            border: "1px solid rgba(110, 231, 183, 0.40)",
            transform: "translate(12px, 4px) rotate(8deg)",
            opacity: 1,
          }}
        />
        <div
          className="deck-card deck-front"
          style={{
            position: "relative",
            zIndex: 2,
            width: 88,
            height: 50,
            borderRadius: 12,
            padding: "6px 8px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "linear-gradient(140deg, #34D399 0%, #059669 65%, #047857 100%)",
            border: "1px solid rgba(255, 255, 255, 0.42)",
            boxShadow: "0 8px 18px -6px rgba(5, 150, 105, 0.52)",
            opacity: 1,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span
              aria-hidden="true"
              style={{
                width: 16,
                height: 4,
                borderRadius: 999,
                background: "rgba(255, 255, 255, 0.75)",
              }}
            />
            <span
              style={{
                fontSize: 8,
                fontWeight: 800,
                color: "#022C22",
                letterSpacing: "0.04em",
              }}
            >
              GOVT
            </span>
          </div>
          <p
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              color: "#022C22",
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              margin: 0,
            }}
          >
            ₹6,000/yr
          </p>
        </div>
      </div>

      {/* Bottom Text Zone */}
      <div className="min-w-0">
        <p
          className="text-[15px] font-bold leading-snug tracking-[-0.015em]"
          style={{ color: "var(--weather-ink)" }}
        >
          {title}
        </p>
        <p
          className="mt-0.5 truncate text-[11px] font-medium"
          style={{ color: "var(--weather-muted)" }}
        >
          {subtitle}
        </p>
      </div>

      {/* Bottom Anchor Pill (Locks horizontally with Weather's Spray pill) */}
      <span
        className="mt-2 inline-flex h-[24px] max-w-full items-center gap-1 self-start whitespace-nowrap rounded-full px-2.5 text-[10.5px] font-semibold leading-none"
        style={{ background: "var(--emerald-soft)", color: "var(--emerald-ink)" }}
      >
        <span>{cta}</span>
        <ArrowRight className="size-3 shrink-0" strokeWidth={2.2} aria-hidden="true" />
      </span>
    </Link>
  );
});

const MitraAIStage = memo(function MitraAIStage({
  enterClassName,
  lang,
  title,
  subtitle,
  startVoiceAria,
  placeholders,
  micRippleKey,
  onOpenHistory,
  onOpenBar,
  onOpenVoice,
  onBestMandi,
  onSprayNow,
  onPmKisan,
}: {
  enterClassName: string;
  lang: Lang;
  title: string;
  subtitle: string;
  startVoiceAria: string;
  placeholders: readonly string[];
  micRippleKey: number;
  onOpenHistory: () => void;
  onOpenBar: () => void;
  onOpenVoice: () => void;
  onBestMandi: () => void;
  onSprayNow: () => void;
  onPmKisan: () => void;
}) {
  return (
    <section className={`mm-mitra-stage ${enterClassName}`}>
      {/* Whisper-subtle architectural hairline arc (top-right, zero blur halo) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 180"
        className="pointer-events-none absolute -top-12 -right-12 z-0 size-[170px]"
      >
        <circle
          cx="90"
          cy="90"
          r="72"
          fill="none"
          stroke="rgba(52, 211, 153, 0.10)"
          strokeWidth="1"
        />
        <circle
          cx="90"
          cy="90"
          r="52"
          fill="none"
          stroke="rgba(52, 211, 153, 0.08)"
          strokeWidth="1"
        />
      </svg>

      {/* Row 1 — Brand Identity Header */}
      <div className="relative z-10 mb-3.5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MitraBrandMark size={40} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="shrink-0 text-[17px] font-extrabold leading-tight tracking-[-0.02em] text-[#F4F7F5]">
                {title}
              </h2>
              <span className="mm-mitra-lang-badge shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[9.5px] font-semibold tracking-wide">
                MR · HI · EN
              </span>
            </div>
            <p className="mm-mitra-subtitle mt-0.5 truncate text-[11.5px] font-medium">
              {subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={lang === "mr" ? "चॅट इतिहास" : lang === "hi" ? "चैट इतिहास" : "Chat history"}
          onPointerDown={preloadMitraAI}
          onTouchStart={preloadMitraAI}
          onClick={onOpenHistory}
          className="mm-mitra-frosted-hist tap grid size-9 shrink-0 place-items-center rounded-full active:scale-[0.94]"
        >
          <Clock className="size-4" strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>

      {/* Row 2 — Crisp Frosted Ask Bar + Vibrant Emerald Mic */}
      <div className="mm-mitra-ask-bar relative z-10 flex h-[50px] items-center gap-2.5 rounded-full pl-4 pr-1.5">
        <button
          type="button"
          onPointerDown={preloadMitraAI}
          onTouchStart={preloadMitraAI}
          onClick={onOpenBar}
          className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <Search className="size-4 shrink-0 text-[#6EE7B7]" strokeWidth={2} aria-hidden="true" />
          <MitraRotatingPrompt placeholders={placeholders} />
        </button>

        <button
          type="button"
          onClick={onOpenVoice}
          aria-label={startVoiceAria}
          className="mm-mitra-emerald-mic tap relative grid size-9 shrink-0 place-items-center rounded-full"
        >
          {micRippleKey > 0 && (
            <span
              key={micRippleKey}
              aria-hidden="true"
              className="mm-mic-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-[#34D399]"
            />
          )}
          <Mic className="relative z-10 size-[17px]" strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Row 3 — 3 Equal-Width Unclipped Chips (PM-KISAN never cuts off!) */}
      <div className="relative z-10 mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onPointerDown={preloadMitraAI}
          onTouchStart={preloadMitraAI}
          onClick={onBestMandi}
          className="mm-mitra-grid-chip tap flex min-w-0 items-center justify-center gap-1"
        >
          <TrendingUp
            className="size-3 shrink-0 text-[#6EE7B7]"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span className="truncate">
            {lang === "mr" ? "सर्वोत्तम दर" : lang === "hi" ? "बेस्ट मंडी" : "Best mandi"}
          </span>
        </button>

        <button
          type="button"
          onPointerDown={preloadMitraAI}
          onTouchStart={preloadMitraAI}
          onClick={onSprayNow}
          className="mm-mitra-grid-chip tap flex min-w-0 items-center justify-center gap-1"
        >
          <Droplets className="size-3 shrink-0 text-[#6EE7B7]" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">
            {lang === "mr" ? "फवारणी?" : lang === "hi" ? "स्प्रे समय" : "Spray now"}
          </span>
        </button>

        <button
          type="button"
          onPointerDown={preloadMitraAI}
          onTouchStart={preloadMitraAI}
          onClick={onPmKisan}
          className="mm-mitra-grid-chip tap flex min-w-0 items-center justify-center gap-1"
        >
          <Landmark className="size-3 shrink-0 text-[#6EE7B7]" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">PM-KISAN</span>
        </button>
      </div>
    </section>
  );
});

const MitraRotatingPrompt = memo(function MitraRotatingPrompt({
  placeholders,
}: {
  placeholders: readonly string[];
}) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [placeholders]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      placeholders.length <= 1 ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setIdx((prev) => (prev + 1) % placeholders.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [placeholders.length]);

  const text = placeholders[idx % placeholders.length] ?? placeholders[0] ?? "";
  return (
    <span
      key={`${idx}-${text}`}
      className="mm-prompt-roll min-w-0 flex-1 truncate whitespace-nowrap text-[13.5px] font-medium"
    >
      {text}
    </span>
  );
});

export default HomePage;
