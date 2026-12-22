import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  CloudSun,
  FileCheck2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { MitraLiveOrb } from "@/components/MitraLiveOrb";
import {
  MITRA_LIVE_VOICES,
  useMitraLive,
  type MitraLiveCaption,
  type MitraLiveLanguagePref,
  type MitraLiveStatus,
} from "@/hooks/useMitraLive";
import type { Lang } from "@/lib/crops";
import type { ReadinessTone } from "@/lib/farm-insights";
import { inr } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { localizeMarketName } from "@/lib/market-locale";
import type {
  MitraLiveCardData,
  MitraLiveMandiCard,
  MitraLiveSchemeCard,
  MitraLiveWeatherCard,
} from "@/lib/mitra-live-tools";
import { useReducedMotion } from "@/lib/motion";
import { useSchemeDocChecklist } from "@/lib/schemes-client";

export type MitraLiveDisplayMode = "call" | "popup";

const COPY: Record<
  Lang,
  {
    typePlaceholder: string;
    privacyNote: string;
    allowMicStart: string;
    mute: string;
    unmute: string;
    endVoice: string;
    retry: string;
    retryIn: (sec: number) => string;
    openSettings: string;
    limitNote: string;
    connecting: string;
    switching: string;
    listening: string;
    speaking: string;
    thinkingPrices: string;
    thinkingWeather: string;
    thinkingScheme: string;
    thinking: string;
    muted: string;
    voiceSettings: string;
    maleLabel: string;
    femaleLabel: string;
    languageLabel: string;
    autoDetect: string;
    appliesNextCall: string;
    switchVoice: string;
    closeSettings: string;
    quickActionsLabel: string;
    quickMandi: { label: string; chip: string; prompt: string };
    quickWeather: { label: string; chip: string; prompt: string };
    quickSchemes: { label: string; chip: string; prompt: string };
    netInHand: string;
    bestNet: string;
    fuelEst: string;
    todaysWork: string;
    bestWindow: string;
    docsChecklist: string;
    docsReady: (done: number, total: number) => string;
    openDetails: string;
  }
> = {
  en: {
    typePlaceholder: "Type",
    privacyNote:
      "Mic audio is used solely for the live reply — avoid sharing sensitive personal details.",
    allowMicStart: "Start",
    mute: "Mute microphone",
    unmute: "Unmute microphone",
    endVoice: "End voice mode",
    retry: "Retry",
    retryIn: (sec) => `Retry (${sec}s)`,
    openSettings: "Open Settings",
    limitNote: "Voice limit hit — try again shortly or after daily reset.",
    connecting: "Connecting",
    switching: "Switching voice",
    listening: "Listening",
    speaking: "Speaking",
    thinkingPrices: "Checking live rates",
    thinkingWeather: "Checking weather",
    thinkingScheme: "Checking scheme checklist",
    thinking: "Checking",
    muted: "Muted",
    voiceSettings: "Voice settings",
    maleLabel: "Male",
    femaleLabel: "Female",
    languageLabel: "Language",
    autoDetect: "Auto-detect",
    appliesNextCall: "Applies on next call",
    switchVoice: "Switch voice",
    closeSettings: "Close settings",
    quickActionsLabel: "Quick topics",
    quickMandi: {
      label: "Mandi rates",
      chip: "Today's onion mandi rate",
      prompt: "Check today's onion mandi prices and net in hand near me.",
    },
    quickWeather: {
      label: "Today's weather",
      chip: "Spray safe today?",
      prompt: "Check today's farm weather and spray window for my area.",
    },
    quickSchemes: {
      label: "Scheme checklist",
      chip: "PM-KISAN checklist",
      prompt: "Show the documents checklist for PM-KISAN.",
    },
    netInHand: "Net in Hand",
    bestNet: "Best net",
    fuelEst: "fuel",
    todaysWork: "Today's Work",
    bestWindow: "Best window",
    docsChecklist: "Documents Checklist",
    docsReady: (done, total) => `${done}/${total} ready`,
    openDetails: "Open",
  },
  mr: {
    typePlaceholder: "लिहा",
    privacyNote:
      "माइकचा आवाज फक्त थेट उत्तरासाठी वापरला जातो — संवेदनशील वैयक्तिक माहिती शेअर करू नका.",
    allowMicStart: "सुरू करा",
    mute: "माइक म्यूट करा",
    unmute: "माइक सुरू करा",
    endVoice: "व्हॉइस बंद करा",
    retry: "पुन्हा प्रयत्न",
    retryIn: (sec) => `पुन्हा प्रयत्न (${sec}s)`,
    openSettings: "सेटिंग्ज उघडा",
    limitNote: "व्हॉइस मर्यादा संपली आहे — थोड्या वेळाने पुन्हा प्रयत्न करा.",
    connecting: "जोडत आहे",
    switching: "आवाज बदलत आहे",
    listening: "ऐकत आहे",
    speaking: "बोलत आहे",
    thinkingPrices: "थेट बाजारभाव तपासत आहे",
    thinkingWeather: "हवामान तपासत आहे",
    thinkingScheme: "योजना कागदपत्रे तपासत आहे",
    thinking: "तपासत आहे",
    muted: "म्यूट",
    voiceSettings: "व्हॉइस सेटिंग्ज",
    maleLabel: "पुरुष",
    femaleLabel: "महिला",
    languageLabel: "भाषा",
    autoDetect: "स्वयं ओळख",
    appliesNextCall: "पुढील कॉलपासून लागू होईल",
    switchVoice: "आवाज बदला",
    closeSettings: "सेटिंग्ज बंद करा",
    quickActionsLabel: "झटपट विषय",
    quickMandi: {
      label: "बाजारभाव",
      chip: "आजचा कांदा भाव",
      prompt: "माझ्या जवळचे आजचे कांदा बाजारभाव आणि हातात निव्वळ किंमत सांगा.",
    },
    quickWeather: {
      label: "आजचे हवामान",
      chip: "आज फवारणी योग्य का?",
      prompt: "आजचे हवामान आणि फवारणीसाठी योग्य वेळ सांगा.",
    },
    quickSchemes: {
      label: "योजना यादी",
      chip: "PM-KISAN यादी",
      prompt: "PM-KISAN साठी लागणाऱ्या कागदपत्रांची यादी दाखवा.",
    },
    netInHand: "हातात निव्वळ",
    bestNet: "सर्वाधिक निव्वळ",
    fuelEst: "इंधन",
    todaysWork: "आजची शेती कामे",
    bestWindow: "उत्तम वेळ",
    docsChecklist: "कागदपत्रांची यादी",
    docsReady: (done, total) => `${done}/${total} तयार`,
    openDetails: "उघडा",
  },
  hi: {
    typePlaceholder: "लिखें",
    privacyNote:
      "माइक की आवाज़ केवल लाइव जवाब के लिए उपयोग होती है — संवेदनशील निजी जानकारी साझा न करें।",
    allowMicStart: "शुरू करें",
    mute: "माइक म्यूट करें",
    unmute: "माइक चालू करें",
    endVoice: "वॉइस बंद करें",
    retry: "फिर कोशिश करें",
    retryIn: (sec) => `फिर कोशिश करें (${sec}s)`,
    openSettings: "सेटिंग्स खोलें",
    limitNote: "वॉइस सीमा पूरी हो गई है — थोड़ी देर बाद फिर प्रयास करें।",
    connecting: "जुड़ रहा है",
    switching: "आवाज़ बदल रही है",
    listening: "सुन रहा है",
    speaking: "बोल रहा है",
    thinkingPrices: "लाइव मंडी भाव जाँच रहा है",
    thinkingWeather: "मौसम जाँच रहा है",
    thinkingScheme: "योजना कागज़ात जाँच रहा है",
    thinking: "जाँच रहा है",
    muted: "म्यूट",
    voiceSettings: "वॉइस सेटिंग्स",
    maleLabel: "पुरुष",
    femaleLabel: "महिला",
    languageLabel: "भाषा",
    autoDetect: "ऑटो-डिटेक्ट",
    appliesNextCall: "अगली कॉल पर लागू होगा",
    switchVoice: "आवाज़ बदलें",
    closeSettings: "सेटिंग्स बंद करें",
    quickActionsLabel: "त्वरित विषय",
    quickMandi: {
      label: "मंडी भाव",
      chip: "आज का कांदा भाव",
      prompt: "मेरे आस-पास आज के प्याज़ मंडी भाव और हाथ में शुद्ध रकम बताओ।",
    },
    quickWeather: {
      label: "आज का मौसम",
      chip: "आज छिड़काव सुरक्षित है?",
      prompt: "आज का मौसम और छिड़काव का सही समय बताओ।",
    },
    quickSchemes: {
      label: "योजना सूची",
      chip: "PM-KISAN कागज़ात",
      prompt: "PM-KISAN के लिए ज़रूरी कागज़ात की सूची दिखाओ।",
    },
    netInHand: "हाथ में शुद्ध",
    bestNet: "सबसे ज़्यादा",
    fuelEst: "ईंधन",
    todaysWork: "आज के खेत काम",
    bestWindow: "सबसे अच्छा समय",
    docsChecklist: "ज़रूरी कागज़ात",
    docsReady: (done, total) => `${done}/${total} तैयार`,
    openDetails: "खोलें",
  },
};

function triggerHapticTap(): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(8);
    } catch {
      // Ignore vibration permission blocks
    }
  }
}

function tonePillClass(tone: ReadinessTone): string {
  if (tone === "emerald") {
    return "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/12 dark:text-emerald-300";
  }
  if (tone === "amber") {
    return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/12 dark:text-amber-300";
  }
  return "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/25 dark:bg-rose-400/12 dark:text-rose-300";
}

function liveStatusPhrase(
  status: MitraLiveStatus,
  activeToolName: string | null,
  isSwitchingVoice: boolean,
  copy: (typeof COPY)["en"],
): string | null {
  if (isSwitchingVoice) return copy.switching;
  switch (status) {
    case "connecting":
      return copy.connecting;
    case "listening":
      return copy.listening;
    case "speaking":
      return copy.speaking;
    case "muted":
      return copy.muted;
    case "thinking":
      if (activeToolName === "get_mandi_prices") return copy.thinkingPrices;
      if (activeToolName === "get_weather_today") return copy.thinkingWeather;
      if (activeToolName === "get_scheme_checklist") return copy.thinkingScheme;
      return copy.thinking;
    default:
      return null;
  }
}

function MandiResultCard({
  data,
  lang,
  onNavigate,
}: {
  data: MitraLiveMandiCard;
  lang: Lang;
  onNavigate: () => void;
}) {
  const c = COPY[lang];
  return (
    <div className="w-full max-w-[440px] rounded-[22px] border border-emerald-600/20 bg-white/95 p-3.5 shadow-[0_12px_32px_-20px_rgba(5,150,105,0.22)] backdrop-blur-xl dark:border-emerald-400/20 dark:bg-[#0D1110]/95 dark:shadow-none">
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300">
            <Store className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold tracking-tight text-slate-950 dark:text-white">
              {data.cropName} · {data.quantityQuintals} q
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
              {data.locationLabel || data.latestDate}
              {data.latestDate ? ` · ${data.latestDate}` : ""}
            </p>
          </div>
        </div>
        <Link
          to="/markets"
          search={{ crop: data.cropId, qty: data.quantityQuintals }}
          onClick={onNavigate}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition-transform hover:bg-black/[0.08] active:scale-[0.94] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.14]"
        >
          <span>{c.openDetails}</span>
          <ArrowUpRight className="size-3" />
        </Link>
      </div>

      <div className="mt-2.5 space-y-2">
        {data.rows.map((row, idx) => {
          const isBest = idx === 0;
          return (
            <div
              key={`${row.market}-${row.variety ?? idx}`}
              className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2 ${
                isBest
                  ? "border-emerald-600/25 bg-emerald-50/75 dark:border-emerald-400/25 dark:bg-emerald-500/[0.09]"
                  : "border-black/[0.06] bg-neutral-50/85 dark:border-white/[0.07] dark:bg-white/[0.03]"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-[13px] font-semibold text-slate-950 dark:text-white">
                    {localizeMarketName(row.market, lang)}
                  </p>
                  {isBest && (
                    <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white dark:bg-emerald-400 dark:text-[#051A11]">
                      {c.bestNet}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-neutral-400">
                  {inr(row.modalPrice)}/q
                  {row.distanceKm !== null ? ` · ~${row.distanceKm} km` : ""}
                  {row.transportCost > 0 ? ` · -${inr(row.transportCost)} ${c.fuelEst}` : ""}
                  {` · ${row.sourceLabel}`}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  {c.netInHand}
                </p>
                <p className="text-[14px] font-bold tabular-nums text-slate-950 dark:text-white">
                  {inr(row.netInHand)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeatherResultCard({
  data,
  lang,
  onNavigate,
}: {
  data: MitraLiveWeatherCard;
  lang: Lang;
  onNavigate: () => void;
}) {
  const c = COPY[lang];
  return (
    <div className="w-full max-w-[440px] rounded-[22px] border border-emerald-600/20 bg-white/95 p-3.5 shadow-[0_12px_32px_-20px_rgba(5,150,105,0.22)] backdrop-blur-xl dark:border-emerald-400/20 dark:bg-[#0D1110]/95 dark:shadow-none">
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300">
            <CloudSun className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold tracking-tight text-slate-950 dark:text-white">
              {c.todaysWork} · {data.temperature}°C
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
              {data.locationLabel} · {data.condition}
              {data.rainChance !== null ? ` · ${data.rainChance}%` : ""}
            </p>
          </div>
        </div>
        <Link
          to="/weather"
          onClick={onNavigate}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition-transform hover:bg-black/[0.08] active:scale-[0.94] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.14]"
        >
          <span>{c.openDetails}</span>
          <ArrowUpRight className="size-3" />
        </Link>
      </div>

      <p className="mt-2.5 text-[12px] leading-snug text-slate-700 dark:text-neutral-200">
        {data.verdict}
      </p>

      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {data.actions.map((tile) => (
          <div
            key={tile.id}
            className="rounded-2xl border border-black/[0.06] bg-neutral-50/85 p-2 text-center dark:border-white/[0.07] dark:bg-white/[0.03]"
          >
            <p className="text-[11px] font-medium text-slate-600 dark:text-neutral-400">
              {tile.title}
            </p>
            <span
              className={`mt-1 inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tonePillClass(tile.tone)}`}
            >
              {tile.status}
            </span>
            <p className="mt-1 truncate text-[10px] text-slate-500 dark:text-neutral-400">
              {tile.subline}
            </p>
          </div>
        ))}
      </div>

      {data.bestWindow && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-black/[0.05] bg-black/[0.03] px-2.5 py-1.5 text-[11px] dark:border-white/[0.07] dark:bg-white/[0.04]">
          <span className="font-medium text-slate-500 dark:text-neutral-400">{c.bestWindow}</span>
          <span className="font-semibold text-slate-900 dark:text-white">{data.bestWindow}</span>
        </div>
      )}
    </div>
  );
}

function SchemeResultCard({
  data,
  lang,
  onNavigate,
}: {
  data: MitraLiveSchemeCard;
  lang: Lang;
  onNavigate: () => void;
}) {
  const { scheme } = data;
  const { checkedIds, toggleDoc } = useSchemeDocChecklist(scheme.slug);
  const c = COPY[lang];
  const checkedSet = new Set(checkedIds);
  const doneCount = scheme.documents.filter((doc) => checkedSet.has(doc.id)).length;

  return (
    <div className="w-full max-w-[440px] rounded-[22px] border border-emerald-600/20 bg-white/95 p-3.5 shadow-[0_12px_32px_-20px_rgba(5,150,105,0.22)] backdrop-blur-xl dark:border-emerald-400/20 dark:bg-[#0D1110]/95 dark:shadow-none">
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300">
            <FileCheck2 className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold tracking-tight text-slate-950 dark:text-white">
              {scheme.shortTitle[lang] || scheme.title[lang]}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
              {scheme.benefitHeadline[lang]}
            </p>
          </div>
        </div>
        <Link
          to="/schemes/$schemeId"
          params={{ schemeId: scheme.slug }}
          onClick={onNavigate}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition-transform hover:bg-black/[0.08] active:scale-[0.94] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.14]"
        >
          <span>{c.openDetails}</span>
          <ArrowUpRight className="size-3" />
        </Link>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-slate-600 dark:text-neutral-400">
          {c.docsChecklist}
        </span>
        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-semibold text-slate-800 dark:bg-white/[0.08] dark:text-neutral-200">
          {c.docsReady(doneCount, scheme.documents.length)}
        </span>
      </div>

      <div className="mt-2 space-y-1.5">
        {scheme.documents.slice(0, 6).map((doc) => {
          const checked = checkedSet.has(doc.id);
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => toggleDoc(doc.id)}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-[12px] transition-colors active:scale-[0.99] ${
                checked
                  ? "border-emerald-600/25 bg-emerald-50/75 text-slate-900 dark:border-emerald-400/25 dark:bg-emerald-500/[0.09] dark:text-white"
                  : "border-black/[0.06] bg-neutral-50/85 text-slate-700 hover:bg-neutral-100 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-neutral-200 dark:hover:bg-white/[0.06]"
              }`}
            >
              <span
                className={`grid size-4.5 shrink-0 place-items-center rounded-full border transition-colors ${
                  checked
                    ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-[#051A11]"
                    : "border-neutral-300 bg-white dark:border-white/25 dark:bg-transparent"
                }`}
              >
                {checked && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className={checked ? "line-through opacity-75" : ""}>
                {doc.label[lang] || doc.label.en}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LiveResultCard({
  card,
  lang,
  onNavigate,
}: {
  card: MitraLiveCardData;
  lang: Lang;
  onNavigate: () => void;
}) {
  if (card.kind === "mandi") {
    return <MandiResultCard data={card} lang={lang} onNavigate={onNavigate} />;
  }
  if (card.kind === "weather") {
    return <WeatherResultCard data={card} lang={lang} onNavigate={onNavigate} />;
  }
  return <SchemeResultCard data={card} lang={lang} onNavigate={onNavigate} />;
}

const MALE_VOICES = MITRA_LIVE_VOICES.filter((v) => v.gender === "male");
const FEMALE_VOICES = MITRA_LIVE_VOICES.filter((v) => v.gender === "female");

export function MitraLiveVoicePanel({
  mode = "call",
  onExit,
  onNavigateClose,
  onSyncTurns,
  onFlushTurns,
}: {
  /** `"call"` = Main Call view (bottom orb + silk ribbons + composer); `"popup"` = transparent floating orb above existing chat. */
  mode?: MitraLiveDisplayMode;
  /** Smoothly returns to normal Mitra AI text chat after ending the live session. */
  onExit: () => void;
  /** Called when tapping a data-card link to navigate away from Mitra AI cleanly. */
  onNavigateClose: () => void;
  /** Streams live voice turns inline into the active chat thread in `"popup"` mode. */
  onSyncTurns?: (turns: MitraLiveCaption[]) => void;
  /** Persists any remaining spoken turns into the chat thread when ending `"popup"` mode. */
  onFlushTurns?: (turns: MitraLiveCaption[]) => void;
}) {
  // ALL React hooks strictly unconditional at the very top before any conditional logic or return
  const { lang } = useLang();
  const reducedMotion = useReducedMotion();
  const {
    status,
    isActive,
    isMuted,
    errorMessage,
    micErrorKind,
    canOpenAppSettings,
    openAppSettings,
    activeToolName,
    audioLevelsRef,
    captions,
    sessionTurns,
    card,
    privacyAccepted,
    voicePrefs,
    activeVoice,
    hasPendingPrefsChange,
    retryCooldownSec,
    isSwitchingVoice,
    updateVoicePrefs,
    applyPrefsAndReconnect,
    startSession,
    sendTextTurn,
    endSession,
    toggleMute,
  } = useMitraLive();

  const [draft, setDraft] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const initialPrivacyAcceptedRef = useRef(privacyAccepted);
  const autoStartedRef = useRef(false);
  const statusRef = useRef<MitraLiveStatus>(status);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const backdropAuraRef = useRef<HTMLDivElement | null>(null);
  const bottomRimRef = useRef<HTMLDivElement | null>(null);
  const onSyncTurnsRef = useRef(onSyncTurns);
  const onFlushTurnsRef = useRef(onFlushTurns);
  const sessionTurnsRef = useRef(sessionTurns);
  const modeRef = useRef(mode);

  statusRef.current = status;
  onSyncTurnsRef.current = onSyncTurns;
  onFlushTurnsRef.current = onFlushTurns;
  sessionTurnsRef.current = sessionTurns;
  modeRef.current = mode;

  // Auto-connect ONCE on mount ONLY if the user had already accepted the 1-line privacy note before.
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    if (initialPrivacyAcceptedRef.current) {
      void startSession({ manual: false });
    }
  }, [startSession]);

  // 60fps direct-DOM breathing emerald ambient halo + bottom rim glow in Main Call (ZERO React re-renders)
  useEffect(() => {
    if (mode !== "call") return;
    let rafId = 0;
    let smoothAura = 0;
    let smoothRim = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = statusRef.current;
      const levels = audioLevelsRef.current;
      const isDark =
        typeof document !== "undefined" && document.documentElement.classList.contains("dark");

      const rawEnergy =
        cur === "speaking"
          ? Math.max(levels.remote, 0.24 + 0.1 * Math.sin(now * 0.0055))
          : cur === "listening"
            ? Math.max(levels.mic, 0.1)
            : cur === "thinking"
              ? 0.24 + 0.08 * Math.sin(now * 0.004)
              : cur === "connecting"
                ? 0.12 + 0.05 * Math.sin(now * 0.003)
                : 0;

      const targetRim =
        cur === "speaking"
          ? 0.55 + Math.min(0.45, levels.remote * 0.85)
          : cur === "listening"
            ? 0.24 + Math.min(0.65, levels.mic * 0.95)
            : cur === "thinking"
              ? 0.28
              : 0;

      smoothAura += (rawEnergy - smoothAura) * (1 - Math.exp(-6.2 * dt));
      smoothRim += (targetRim - smoothRim) * (1 - Math.exp(-5.5 * dt));

      const auraEl = backdropAuraRef.current;
      if (auraEl) {
        const minOpacity = isDark ? 0.06 : 0.045;
        const maxOpacity = isDark ? 0.15 : 0.1;
        const activeFactor =
          cur === "muted" || cur === "error" || cur === "limit_reached" || cur === "idle"
            ? 0.32
            : 1;
        const nextOpacity =
          (minOpacity + (maxOpacity - minOpacity) * Math.min(1, smoothAura * 1.15)) * activeFactor;
        const nextScale = reducedMotion ? 1 : 0.95 + smoothAura * 0.22;
        auraEl.style.opacity = nextOpacity.toFixed(3);
        auraEl.style.transform = `translate3d(-50%, -50%, 0) scale(${nextScale.toFixed(4)})`;
      }

      const rimEl = bottomRimRef.current;
      if (rimEl) {
        const rimAlpha = (isDark ? 0.22 : 0.12) * smoothRim;
        const rimScaleX = reducedMotion ? 1 : 0.94 + smoothRim * 0.12;
        rimEl.style.opacity = rimAlpha.toFixed(3);
        rimEl.style.transform = `translate3d(-50%, 0, 0) scaleX(${rimScaleX.toFixed(4)})`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioLevelsRef, mode, reducedMotion]);

  // Stream spoken turns inline into the chat thread during In-Chat Popup mode
  useEffect(() => {
    if (mode === "popup" && onSyncTurnsRef.current) {
      onSyncTurnsRef.current(sessionTurns);
    }
  }, [mode, sessionTurns]);

  // Flush any remaining turns if unmounted while in In-Chat Popup mode
  useEffect(() => {
    return () => {
      if (modeRef.current === "popup" && onFlushTurnsRef.current) {
        onFlushTurnsRef.current(sessionTurnsRef.current);
      }
    };
  }, []);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!quickOpen && !settingsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (quickOpen && quickMenuRef.current && !quickMenuRef.current.contains(target)) {
        setQuickOpen(false);
      }
      if (settingsOpen && settingsMenuRef.current && !settingsMenuRef.current.contains(target)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setQuickOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [quickOpen, settingsOpen]);

  const handleEnd = useCallback(async () => {
    triggerHapticTap();
    setQuickOpen(false);
    setSettingsOpen(false);
    if (modeRef.current === "popup" && onFlushTurnsRef.current) {
      onFlushTurnsRef.current(sessionTurnsRef.current);
    }
    await endSession("user");
    onExit();
  }, [endSession, onExit]);

  const handleMuteToggle = useCallback(() => {
    triggerHapticTap();
    toggleMute();
  }, [toggleMute]);

  const handleManualStart = useCallback(() => {
    if (retryCooldownSec > 0 || isSwitchingVoice) return;
    triggerHapticTap();
    void startSession({ manual: true });
  }, [isSwitchingVoice, retryCooldownSec, startSession]);

  const handleSwitchPrefs = useCallback(() => {
    if (isSwitchingVoice) return;
    triggerHapticTap();
    setSettingsOpen(false);
    void applyPrefsAndReconnect();
  }, [applyPrefsAndReconnect, isSwitchingVoice]);

  const handleNavigateCard = useCallback(() => {
    if (modeRef.current === "popup" && onFlushTurnsRef.current) {
      onFlushTurnsRef.current(sessionTurnsRef.current);
    }
    void endSession("navigate");
    onNavigateClose();
  }, [endSession, onNavigateClose]);

  const handleSendText = useCallback(
    async (textToSend: string) => {
      const cleaned = textToSend.trim();
      if (!cleaned) return;
      setDraft("");
      setQuickOpen(false);
      if (isActive) {
        await sendTextTurn(cleaned);
      }
    },
    [isActive, sendTextTurn],
  );

  const c = COPY[lang];
  const isPopup = mode === "popup";
  const statusPhrase = liveStatusPhrase(status, activeToolName, isSwitchingVoice, c);
  const latestCaptions = captions.slice(-2);
  const showFirstTimePrivacy = !privacyAccepted && status === "idle";
  const isRetryDisabled = retryCooldownSec > 0 || isSwitchingVoice;
  const activeInterimCaption =
    status === "speaking" || status === "listening"
      ? ([...captions].reverse().find((cap) => !cap.isFinal && cap.text.trim().length > 0) ?? null)
      : null;

  const showIdleQuickChips =
    !isPopup &&
    !card &&
    sessionTurns.length === 0 &&
    !showFirstTimePrivacy &&
    status !== "error" &&
    status !== "limit_reached";

  const languageOptions: ReadonlyArray<{ id: MitraLiveLanguagePref; label: string }> = [
    { id: "auto", label: c.autoDetect },
    { id: "mr-IN", label: "मराठी" },
    { id: "hi-IN", label: "हिंदी" },
    { id: "en-IN", label: "English" },
  ];

  const quickItems = [
    { icon: Store, item: c.quickMandi },
    { icon: CloudSun, item: c.quickWeather },
    { icon: FileCheck2, item: c.quickSchemes },
  ];

  const displayErrorText = errorMessage || (status === "limit_reached" ? c.limitNote : null);

  const errorInlineBlock = (status === "error" || status === "limit_reached") && (
    <div className="pointer-events-auto mt-1.5 flex max-w-[360px] flex-wrap items-center justify-center gap-2 rounded-2xl border border-black/[0.07] bg-white/92 px-3.5 py-2 text-center text-[12px] text-neutral-600 shadow-xs backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#141817]/94 dark:text-neutral-300">
      <span>{displayErrorText}</span>
      <div className="flex items-center gap-1.5">
        {micErrorKind === "denied" && canOpenAppSettings && (
          <button
            type="button"
            onClick={() => {
              triggerHapticTap();
              openAppSettings();
            }}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11.5px] font-semibold text-white transition-all hover:bg-emerald-700 active:scale-[0.94] dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
          >
            <span>{c.openSettings}</span>
          </button>
        )}
        <button
          type="button"
          disabled={isRetryDisabled}
          onClick={handleManualStart}
          className="inline-flex items-center gap-1 rounded-full border border-zinc-900/15 bg-zinc-900/[0.06] px-2.5 py-0.5 text-[11.5px] font-semibold text-zinc-900 transition-all hover:bg-zinc-900/[0.12] active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/15 dark:bg-white/[0.1] dark:text-zinc-100 dark:hover:bg-white/[0.16]"
        >
          <RotateCcw className="size-3" />
          <span>{retryCooldownSec > 0 ? c.retryIn(retryCooldownSec) : c.retry}</span>
        </button>
      </div>
    </div>
  );

  const privacyInlineBlock = showFirstTimePrivacy && (
    <div className="pointer-events-auto mt-1.5 flex flex-col items-center gap-2 rounded-2xl border border-black/[0.06] bg-white/92 px-4 py-2.5 text-center shadow-xs backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#121615]/92">
      <p className="max-w-[330px] text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400">
        {c.privacyNote}
      </p>
      <button
        type="button"
        onClick={handleManualStart}
        className="rounded-full bg-zinc-900 px-5 py-1.5 text-[12.5px] font-semibold text-white transition-all hover:bg-zinc-800 active:scale-[0.94] dark:bg-white dark:text-zinc-950 dark:hover:bg-neutral-200"
      >
        {c.allowMicStart}
      </button>
    </div>
  );

  const liveCardBlock = (
    <AnimatePresence mode="wait">
      {card && (
        <motion.div
          key={`${card.kind}-${card.kind === "mandi" ? card.commodity : card.kind === "scheme" ? card.scheme.slug : card.locationLabel}`}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 360, damping: 28 }}
          className={`pointer-events-auto relative flex w-full max-w-[440px] shrink-0 justify-center overflow-y-auto rounded-[22px] ${
            isPopup ? "mb-3 max-h-[30vh]" : "max-h-[36vh]"
          }`}
        >
          {!reducedMotion && (
            <motion.span
              aria-hidden="true"
              initial={{ opacity: 0.65 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.85, ease: "easeOut" }}
              className="pointer-events-none absolute inset-0 z-10 rounded-[22px] ring-1 ring-inset ring-emerald-400/60"
            />
          )}
          <LiveResultCard card={card} lang={lang} onNavigate={handleNavigateCard} />
        </motion.div>
      )}
    </AnimatePresence>
  );

  return isPopup ? (
    /* MODE A: IN-CHAT POPUP MODE
       Transparent floating bottom overlay directly over the scrollable chat thread:
       NO opaque drawer wall, NO horizontal waveform lines, NO `+ Type` bar, NO heavy boxed card. */
    <div className="pointer-events-none flex w-full flex-col items-center px-4 pb-[max(1.1rem,calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+0.75rem))] pt-2">
      {liveCardBlock}

      {/* Light floating 1-line caption chip ONLY while someone is actively speaking */}
      <div className="mb-2.5 flex min-h-[28px] w-full max-w-[360px] items-center justify-center">
        <AnimatePresence mode="wait">
          {activeInterimCaption && (
            <motion.p
              key={activeInterimCaption.id}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="max-w-full truncate rounded-full border border-black/[0.07] bg-white/86 px-3.5 py-1 text-[12.5px] font-medium text-neutral-800 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.22)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#111514]/88 dark:text-neutral-100"
            >
              {activeInterimCaption.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {errorInlineBlock}
      {privacyInlineBlock}

      {/* Floating Luminous Botanical Emerald Orb (`gola`, ~102-110px) */}
      <div className="pointer-events-auto mt-1 flex items-center justify-center">
        <MitraLiveOrb
          mode="orb"
          size="popup"
          status={status}
          audioLevelsRef={audioLevelsRef}
          onClick={() => {
            if (status === "idle" || status === "error" || status === "limit_reached") {
              handleManualStart();
            } else if (isActive) {
              handleMuteToggle();
            }
          }}
          ariaLabel={isMuted ? c.unmute : c.mute}
        />
      </div>

      {/* Two tiny translucent glass round pills: Mute + X End */}
      <div className="pointer-events-auto mt-3.5 flex items-center justify-center gap-3">
        <button
          type="button"
          disabled={!isActive}
          onClick={handleMuteToggle}
          aria-label={isMuted ? c.unmute : c.mute}
          title={isMuted ? c.unmute : c.mute}
          className={`relative grid size-10 place-items-center rounded-full border backdrop-blur-xl transition-all duration-200 active:scale-[0.94] disabled:opacity-40 ${
            isMuted
              ? "border-red-500/30 bg-red-500/18 text-red-600 shadow-[0_8px_20px_-8px_rgba(220,38,38,0.35)] hover:bg-red-500/24 dark:border-red-500/35 dark:bg-red-500/22 dark:text-red-400"
              : "border-black/[0.08] bg-white/82 text-neutral-800 shadow-[0_8px_22px_-10px_rgba(0,0,0,0.22)] hover:bg-white dark:border-white/[0.14] dark:bg-[#141817]/84 dark:text-white dark:hover:bg-[#1D2321]"
          }`}
        >
          {isActive && !isMuted && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
            />
          )}
          {isMuted ? (
            <MicOff className="size-[17px]" strokeWidth={2} />
          ) : (
            <Mic className="size-[17px]" strokeWidth={2} />
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleEnd()}
          aria-label={c.endVoice}
          title={c.endVoice}
          className="grid size-10 place-items-center rounded-full bg-zinc-900/92 text-white shadow-[0_8px_22px_-8px_rgba(0,0,0,0.35)] backdrop-blur-xl transition-all hover:bg-zinc-900 active:scale-[0.94] dark:bg-white/92 dark:text-zinc-950 dark:hover:bg-white"
        >
          <X className="size-[18px]" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  ) : (
    /* MODE B: MAIN CALL MODE (from empty fresh Mitra AI screen)
       Pure #FFFFFF / #000000 canvas, ambient halo + rim glow, 3 subtle idle chips,
       bottom-anchored compact emerald orb (`gola`) flanked by dual-tone silk ribbons,
       and rounded frosted-glass composer pill (`dabba`). */
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col justify-between overflow-hidden bg-[#FFFFFF] text-slate-950 dark:bg-[#000000] dark:text-white">
      {/* 1. Soft Breathing Radial Emerald/Mint Ambient Halo (GPU-only, zero React re-renders) */}
      <div
        ref={backdropAuraRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-[68%] left-1/2 h-[340px] w-[340px] rounded-full opacity-0 will-change-[transform,opacity] md:h-[440px] md:w-[440px]"
        style={{
          transform: "translate3d(-50%, -50%, 0)",
          background:
            "radial-gradient(circle, rgba(16,185,129,1) 0%, rgba(52,211,153,0.48) 40%, rgba(5,150,105,0) 72%)",
        }}
      />

      {/* 2. Delicate Lower-Edge Soundwave Rim Glow (GPU-only) */}
      <div
        ref={bottomRimRef}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/2 h-[120px] w-[120%] max-w-[780px] opacity-0 will-change-[transform,opacity]"
        style={{
          transform: "translate3d(-50%, 0, 0)",
          background:
            "radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.9) 0%, rgba(5,150,105,0.35) 45%, rgba(5,150,105,0) 74%)",
        }}
      />

      {/* 3. Top-Right Voice Settings Glass Trigger & Popover (4 verified voices + Language) */}
      <div ref={settingsMenuRef} className="absolute top-3 right-3.5 z-30">
        <button
          type="button"
          onClick={() => {
            triggerHapticTap();
            setQuickOpen(false);
            setSettingsOpen((prev) => !prev);
          }}
          aria-label={c.voiceSettings}
          aria-expanded={settingsOpen}
          className="relative grid size-9 place-items-center rounded-full border border-black/[0.08] bg-white/85 text-neutral-600 backdrop-blur-xl transition-all hover:bg-white hover:text-neutral-950 active:scale-[0.94] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/[0.12] dark:hover:text-white"
        >
          <SlidersHorizontal className="size-4" strokeWidth={1.9} />
          {hasPendingPrefsChange && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
            />
          )}
        </button>

        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              role="dialog"
              aria-label={c.voiceSettings}
              className="absolute top-11 right-0 z-40 w-[268px] origin-top-right rounded-2xl border border-black/[0.09] bg-white/95 p-3.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.22)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#111413]/96 dark:shadow-[0_18px_44px_-12px_rgba(0,0,0,0.88)]"
            >
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold tracking-tight text-slate-950 dark:text-white">
                    {c.voiceSettings}
                  </span>
                  {activeVoice && (
                    <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                      {activeVoice}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label={c.closeSettings}
                  className="grid size-6 place-items-center rounded-full text-neutral-500 transition-colors hover:bg-black/[0.06] hover:text-neutral-900 active:scale-[0.94] dark:text-neutral-400 dark:hover:bg-white/[0.1] dark:hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>

              {/* 4 Verified Official Voices (2 Male + 2 Female) */}
              <div className="mt-3 space-y-2.5">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    {c.maleLabel}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {MALE_VOICES.map((opt) => {
                      const selected = voicePrefs.voiceName === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHapticTap();
                            updateVoicePrefs({ voiceName: opt.id });
                          }}
                          className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition-all active:scale-[0.95] ${
                            selected
                              ? "border-emerald-600/40 bg-emerald-600/12 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-100"
                              : "border-black/[0.07] bg-black/[0.025] text-neutral-800 hover:bg-black/[0.055] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.09]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="truncate text-[12px] font-semibold leading-tight">
                              {opt.label}
                            </span>
                            {selected && (
                              <Check
                                className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                                strokeWidth={2.8}
                              />
                            )}
                          </div>
                          <span className="mt-0.5 truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400">
                            {opt.tone}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                    {c.femaleLabel}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {FEMALE_VOICES.map((opt) => {
                      const selected = voicePrefs.voiceName === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHapticTap();
                            updateVoicePrefs({ voiceName: opt.id });
                          }}
                          className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition-all active:scale-[0.95] ${
                            selected
                              ? "border-emerald-600/40 bg-emerald-600/12 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-100"
                              : "border-black/[0.07] bg-black/[0.025] text-neutral-800 hover:bg-black/[0.055] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.09]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="truncate text-[12px] font-semibold leading-tight">
                              {opt.label}
                            </span>
                            {selected && (
                              <Check
                                className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                                strokeWidth={2.8}
                              />
                            )}
                          </div>
                          <span className="mt-0.5 truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400">
                            {opt.tone}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Language Selector */}
              <div className="mt-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                  {c.languageLabel}
                </p>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {languageOptions.map((opt) => {
                    const selected = voicePrefs.language === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          triggerHapticTap();
                          updateVoicePrefs({ language: opt.id });
                        }}
                        className={`rounded-xl border px-2.5 py-1.5 text-[11.5px] font-medium transition-all active:scale-[0.95] ${
                          selected
                            ? "border-emerald-600/40 bg-emerald-600/12 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-100"
                            : "border-black/[0.07] bg-black/[0.025] text-neutral-700 hover:bg-black/[0.06] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.09]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Safe Live Interactions Handling: NEVER sends `interaction.update` */}
              {hasPendingPrefsChange && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-black/[0.03] px-2.5 py-2 dark:border-white/[0.08] dark:bg-white/[0.04]">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {c.appliesNextCall}
                  </span>
                  <button
                    type="button"
                    disabled={isSwitchingVoice}
                    onClick={handleSwitchPrefs}
                    className="shrink-0 rounded-full bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white transition-all hover:bg-zinc-800 active:scale-[0.94] disabled:opacity-45 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                  >
                    {c.switchVoice}
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Upper-Mid Stage: Idle Quick-Idea Chips OR Live Data Card + Status & Captions */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-between overflow-y-auto px-4 pt-14 pb-2">
        <div className="flex w-full flex-1 flex-col items-center justify-center">
          {/* 3 Subtle Frosted Quick-Idea Chips before first turn (fade out smoothly once conversation or card appears) */}
          <AnimatePresence>
            {showIdleQuickChips && (
              <motion.div
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="flex max-w-[420px] flex-wrap items-center justify-center gap-2"
              >
                {quickItems.map(({ icon: Icon, item }) => (
                  <button
                    key={item.chip}
                    type="button"
                    disabled={!isActive}
                    onClick={() => {
                      triggerHapticTap();
                      void handleSendText(item.prompt);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/75 px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-700 shadow-[0_6px_18px_-12px_rgba(0,0,0,0.16)] backdrop-blur-xl transition-all hover:border-emerald-500/30 hover:bg-emerald-50/70 hover:text-emerald-900 active:scale-[0.95] disabled:opacity-45 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-neutral-200 dark:shadow-none dark:hover:border-emerald-400/35 dark:hover:bg-emerald-500/12 dark:hover:text-emerald-100"
                  >
                    <Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{item.chip}</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {liveCardBlock}
        </div>

        {/* Minimal Pulsing Status Pill + Blur-to-Sharp Rolling Captions */}
        <div className="mt-2 flex w-full max-w-[520px] shrink-0 flex-col items-center text-center">
          <div className="mb-1.5 flex h-6 items-center justify-center">
            <AnimatePresence mode="wait">
              {statusPhrase && (
                <motion.div
                  key={statusPhrase}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-white/85 px-2.5 py-0.5 text-[11.5px] font-medium text-neutral-600 backdrop-blur-md dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-neutral-300"
                >
                  <span
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${
                      status === "muted"
                        ? "bg-red-500 dark:bg-red-400"
                        : status === "speaking"
                          ? "animate-pulse bg-amber-500 dark:bg-amber-400"
                          : status === "thinking"
                            ? "animate-pulse bg-amber-400"
                            : status === "listening"
                              ? "animate-pulse bg-emerald-500 dark:bg-emerald-400"
                              : "bg-neutral-400 dark:bg-neutral-500"
                    }`}
                  />
                  <span>{statusPhrase}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div
            aria-live="polite"
            className="flex max-h-[64px] min-h-[28px] w-full flex-col items-center justify-end gap-1 overflow-hidden px-1"
            style={
              latestCaptions.length > 1
                ? {
                    WebkitMaskImage:
                      "linear-gradient(to bottom, transparent 0%, black 28%, black 100%)",
                    maskImage: "linear-gradient(to bottom, transparent 0%, black 28%, black 100%)",
                  }
                : undefined
            }
          >
            <AnimatePresence initial={false}>
              {latestCaptions.map((cap) => (
                <motion.p
                  key={cap.id}
                  initial={
                    reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, filter: "blur(3px)" }
                  }
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className={`line-clamp-2 max-w-[460px] text-[14px] leading-snug tracking-[-0.01em] ${
                    cap.speaker === "user"
                      ? "text-neutral-500 dark:text-neutral-400"
                      : "font-medium text-neutral-900 dark:text-neutral-100"
                  }`}
                >
                  {cap.text}
                </motion.p>
              ))}
            </AnimatePresence>
          </div>

          {errorInlineBlock}
          {privacyInlineBlock}
        </div>
      </div>

      {/* 5. Bottom Anchored Stage: Dual-Tone Silk Ribbons Flanking Compact Emerald Orb + Glass Composer Pill */}
      <div className="relative z-10 flex shrink-0 flex-col items-center px-3.5 pt-1 pb-[max(1rem,calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+0.65rem))] md:px-6 md:pb-6">
        {/* Orb + Horizontal Dual-Tone Silk-Ribbon Stage */}
        <div className="relative mb-4 flex h-[126px] w-full max-w-[740px] items-center justify-center md:h-[144px]">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <MitraLiveOrb mode="ribbons" status={status} audioLevelsRef={audioLevelsRef} />
          </div>
          <div className="relative z-10">
            <MitraLiveOrb
              mode="orb"
              size="call"
              status={status}
              audioLevelsRef={audioLevelsRef}
              onClick={() => {
                if (status === "idle" || status === "error" || status === "limit_reached") {
                  handleManualStart();
                } else if (isActive) {
                  handleMuteToggle();
                }
              }}
              ariaLabel={isMuted ? c.unmute : c.mute}
            />
          </div>
        </div>

        {/* Rounded Frosted-Glass Composer Pill (`dabba`) */}
        <div className="relative w-full max-w-[680px]">
          <AnimatePresence>
            {quickOpen && (
              <motion.div
                ref={quickMenuRef}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                role="menu"
                aria-label={c.quickActionsLabel}
                className="absolute bottom-full left-0 z-20 mb-2.5 flex flex-wrap items-center gap-1 rounded-2xl border border-black/[0.08] bg-white/95 p-1.5 shadow-[0_14px_32px_-12px_rgba(0,0,0,0.18)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#121514]/96 dark:shadow-[0_14px_32px_-10px_rgba(0,0,0,0.8)]"
              >
                {quickItems.map(({ icon: Icon, item }, idx) => (
                  <motion.button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    disabled={!isActive}
                    initial={reducedMotion ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 26,
                      delay: idx * 0.035,
                    }}
                    onClick={() => {
                      triggerHapticTap();
                      void handleSendText(item.prompt);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium text-neutral-800 transition-all hover:bg-emerald-500/10 hover:text-emerald-800 active:scale-[0.94] disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-emerald-400/12 dark:hover:text-emerald-200"
                  >
                    <Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{item.label}</span>
                  </motion.button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleSendText(draft);
            }}
            className="flex h-[54px] w-full items-center gap-2 rounded-full border border-black/[0.09] bg-neutral-100/88 px-2 shadow-[0_10px_30px_-14px_rgba(0,0,0,0.14),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl transition-[border-color,box-shadow] focus-within:border-emerald-600/45 focus-within:ring-2 focus-within:ring-emerald-500/15 dark:border-white/[0.12] dark:bg-[#151817]/94 dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] dark:focus-within:border-emerald-400/45 dark:focus-within:ring-emerald-400/15"
          >
            <button
              type="button"
              onClick={() => {
                triggerHapticTap();
                setSettingsOpen(false);
                setQuickOpen((prev) => !prev);
              }}
              aria-label={c.quickActionsLabel}
              aria-expanded={quickOpen}
              className="grid size-9 shrink-0 place-items-center rounded-full text-neutral-600 transition-all hover:bg-black/[0.06] hover:text-neutral-950 active:scale-[0.94] dark:text-neutral-300 dark:hover:bg-white/[0.1] dark:hover:text-white"
            >
              <Plus
                className={`size-[18px] transition-transform duration-200 ${quickOpen ? "rotate-45" : ""}`}
              />
            </button>

            <input
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={!isActive}
              placeholder={c.typePlaceholder}
              className="h-full min-w-0 flex-1 border-0 bg-transparent px-1 text-[15px] text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:ring-0 disabled:opacity-45 dark:text-white dark:placeholder:text-neutral-500"
            />

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={!isActive}
                onClick={handleMuteToggle}
                aria-label={isMuted ? c.unmute : c.mute}
                title={isMuted ? c.unmute : c.mute}
                className={`relative grid size-9.5 place-items-center rounded-full border transition-all duration-200 active:scale-[0.94] disabled:opacity-40 ${
                  isMuted
                    ? "border-red-500/25 bg-red-500/15 text-red-600 hover:bg-red-500/22 dark:border-red-500/30 dark:bg-red-500/20 dark:text-red-400 dark:hover:bg-red-500/28"
                    : "border-transparent bg-black/[0.06] text-neutral-800 hover:bg-black/[0.11] dark:bg-white/[0.1] dark:text-white dark:hover:bg-white/[0.16]"
                }`}
              >
                {isActive && !isMuted && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
                  />
                )}
                {isMuted ? (
                  <MicOff className="size-[17px]" strokeWidth={2} />
                ) : (
                  <Mic className="size-[17px]" strokeWidth={2} />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleEnd()}
                aria-label={c.endVoice}
                title={c.endVoice}
                className="grid size-9.5 place-items-center rounded-full bg-zinc-900 text-white shadow-xs transition-all hover:bg-zinc-800 active:scale-[0.94] dark:bg-white dark:text-zinc-950 dark:hover:bg-neutral-200"
              >
                <X className="size-[18px]" strokeWidth={2.4} />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
