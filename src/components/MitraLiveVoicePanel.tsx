import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  CloudSun,
  FileCheck2,
  Maximize2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  MITRA_LIVE_VOICES,
  useMitraLive,
  type MitraAudioLevels,
  type MitraLiveCaption,
  type MitraLiveLanguagePref,
  type MitraLiveStatus,
} from "@/hooks/useMitraLive";
import type { Lang } from "@/lib/crops";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import type { ReadinessTone } from "@/lib/farm-insights";
import { inr } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { localizeMarketName } from "@/lib/market-locale";
import type {
  MitraLiveCardData,
  MitraLiveMandiCard,
  MitraLiveSchemeCard,
  MitraLiveWeatherCard,
} from "@/lib/mitra-live-tools";
import { useReducedMotion } from "@/lib/motion";
import { useSchemeDocChecklist } from "@/lib/schemes-client";

const WAVE_BAR_HEIGHTS_FULL = [22, 36, 52, 44, 62, 44, 52, 36, 22] as const;
const WAVE_BAR_HEIGHTS_COMPACT = [14, 24, 30, 22, 14] as const;
const VOICE_LANG_OPTIONS = [
  { id: "auto", label: "Auto" },
  { id: "mr-IN", label: "मराठी" },
  { id: "hi-IN", label: "हिंदी" },
  { id: "en-IN", label: "EN" },
] as const;

function cleanVoiceContextToken(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s || /^(?:none|null|undefined|n\/a|na|-+)$/i.test(s)) return null;
  return s;
}

/**
 * Fluid 4-state iOS 26 Acoustic Visualizer:
 * Drives 9 slender capsule bars directly via DOM refs in `requestAnimationFrame`
 * (ZERO React `setState` per frame, pure GPU `transform: scaleY(...)`).
 */
function IosAcousticWaveform({
  status,
  audioLevelsRef,
  compact = false,
  onClick,
  ariaLabel,
}: {
  status: MitraLiveStatus;
  audioLevelsRef?: React.RefObject<MitraAudioLevels>;
  compact?: boolean;
  onClick?: () => void;
  ariaLabel: string;
}) {
  const bars = compact ? WAVE_BAR_HEIGHTS_COMPACT : WAVE_BAR_HEIGHTS_FULL;
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) return;

    let rafId = 0;
    const start = performance.now();
    const n = bars.length;
    const mid = (n - 1) / 2;

    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const cur = statusRef.current;
      const levels = audioLevelsRef?.current;
      const micEnergy = levels ? Math.min(1, Math.max(0, levels.mic * 2.8)) : 0;
      const remoteEnergy = levels ? Math.min(1, Math.max(0, levels.remote * 2.6)) : 0;

      for (let i = 0; i < n; i += 1) {
        const el = barRefs.current[i];
        if (!el) continue;
        const distFromMid = Math.abs(i - mid) / Math.max(1, mid);
        let sy = 0.24;

        if (cur === "connecting") {
          // Smooth traveling sine shimmer across all bars
          sy = 0.26 + 0.38 * (0.5 + 0.5 * Math.sin(t * 4.4 - i * 0.65));
        } else if (cur === "listening") {
          // Audio-reactive mic amplitude + subtle organic breathing floor
          const breath = 0.24 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.8 + i * 0.55));
          const voice =
            micEnergy * (1 - distFromMid * 0.35) * (0.72 + 0.28 * Math.sin(t * 11 + i * 1.3));
          sy = Math.min(1, Math.max(0.2, breath + voice * 0.85));
        } else if (cur === "thinking") {
          // Cohesive center-outward harmonic pulse
          sy = 0.28 + 0.48 * (0.5 + 0.5 * Math.sin(t * 5.2 - distFromMid * 2.6));
        } else if (cur === "speaking") {
          // Warm fluid multi-frequency vocal wave synced to remote TTS RMS
          const carrier =
            0.35 +
            0.32 * (0.5 + 0.5 * Math.sin(t * 7.4 + i * 0.9)) +
            0.2 * (0.5 + 0.5 * Math.cos(t * 4.2 - i * 0.7));
          const boost = remoteEnergy > 0.04 ? 0.35 + remoteEnergy * 0.75 : 0.72;
          sy = Math.min(1, Math.max(0.22, carrier * boost * (1 - distFromMid * 0.2)));
        } else if (cur === "muted") {
          sy = 0.2;
        } else {
          // Calm idle breathing
          sy = 0.24 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.9 + i * 0.45));
        }

        el.style.transform = `scaleY(${sy.toFixed(3)})`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [bars.length, audioLevelsRef]);

  const isMuted = status === "muted";
  const isThinking = status === "thinking";
  const isSpeaking = status === "speaking";
  const isListening = status === "listening";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={
        compact
          ? "inline-flex h-10 items-center justify-center gap-[3px] rounded-full bg-emerald-600/10 px-3 transition-transform active:scale-[0.94] dark:bg-emerald-400/15"
          : "relative inline-flex h-[104px] min-w-[200px] items-center justify-center gap-[7px] rounded-full px-6 transition-transform active:scale-[0.96]"
      }
    >
      {!compact && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-full ${
            isListening || isSpeaking || isThinking ? "mm-voice-aura" : "opacity-40"
          }`}
          style={{
            background: isThinking
              ? "radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(16,185,129,0.08) 52%, transparent 74%)"
              : isSpeaking
                ? "radial-gradient(circle, rgba(16,185,129,0.22) 0%, rgba(56,189,248,0.12) 52%, transparent 74%)"
                : isMuted
                  ? "radial-gradient(circle, rgba(113,113,122,0.12) 0%, transparent 70%)"
                  : "radial-gradient(circle, rgba(16,185,129,0.18) 0%, transparent 72%)",
          }}
        />
      )}
      {bars.map((h, idx) => (
        <span
          key={idx}
          ref={(el) => {
            barRefs.current[idx] = el;
          }}
          aria-hidden="true"
          style={{
            height: `${h}px`,
            transform: "scaleY(0.28)",
          }}
          className={`mm-voice-bar relative z-10 w-[4.5px] rounded-full transition-colors duration-200 ${
            isMuted
              ? "bg-neutral-400/60 dark:bg-neutral-500/60"
              : isThinking
                ? "bg-gradient-to-t from-[#0b6e46] to-[#0284c7] dark:from-[#28d18a] dark:to-[#38bdf8]"
                : isSpeaking
                  ? "bg-gradient-to-t from-[#0b6e46] to-[#10b981] dark:from-[#28d18a] dark:to-[#38bdf8]"
                  : "bg-[#0b6e46] dark:bg-[#28d18a]"
          }`}
        />
      ))}
    </button>
  );
}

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
    slowConnect: string;
    switching: string;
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
    slowConnect: "Taking a moment to connect...",
    switching: "Switching voice...",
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
      label: "Market rates",
      chip: "Today's onion market rate",
      prompt: "Check today's onion market prices and net in hand near me.",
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
    slowConnect: "जोडायला थोडा वेळ लागत आहे...",
    switching: "आवाज बदलत आहे...",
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
    slowConnect: "जुड़ने में थोड़ा समय लग रहा है...",
    switching: "आवाज़ बदल रही है...",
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
      label: "बाजारभाव",
      chip: "आज का कांदा भाव",
      prompt: "मेरे आस-पास आज के प्याज़ के बाजारभाव और हाथ में शुद्ध रकम बताओ।",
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

function inlineStatusNotice(
  status: MitraLiveStatus,
  isSlowConnect: boolean,
  isSwitchingVoice: boolean,
  copy: (typeof COPY)["en"],
): string | null {
  if (isSwitchingVoice) return copy.switching;
  if (status === "connecting" && isSlowConnect) return copy.slowConnect;
  if (status === "muted") return copy.muted;
  return null;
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
    <div className="w-full max-w-[440px] rounded-[22px] border border-black/[0.06] bg-[#F4F5F7] p-3.5 dark:border-white/[0.08] dark:bg-[#141416]">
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
    <div className="w-full max-w-[440px] rounded-[22px] border border-black/[0.06] bg-[#F4F5F7] p-3.5 dark:border-white/[0.08] dark:bg-[#141416]">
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
    <div className="w-full max-w-[440px] rounded-[22px] border border-black/[0.06] bg-[#F4F5F7] p-3.5 dark:border-white/[0.08] dark:bg-[#141416]">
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

function formatVoiceStatusLabel(
  status: MitraLiveStatus,
  isSlowConnect: boolean,
  isSwitchingVoice: boolean,
  voiceName: string | null,
  lang: Lang,
): string | null {
  if (isSwitchingVoice) {
    return lang === "mr"
      ? `${voiceName ?? "आवाज"} बदलत आहे...`
      : lang === "hi"
        ? `${voiceName ?? "आवाज़"} बदल रही है...`
        : `Switching to ${voiceName ?? "voice"}...`;
  }
  if (status === "connecting") {
    return isSlowConnect
      ? lang === "mr"
        ? "जोडायला थोडा वेळ लागत आहे..."
        : lang === "hi"
          ? "जुड़ने में थोड़ा समय लग रहा है..."
          : "Taking a moment to connect..."
      : lang === "mr"
        ? "जोडत आहे..."
        : lang === "hi"
          ? "जोड़ रहा है..."
          : "Connecting...";
  }
  if (status === "thinking") {
    return lang === "mr" ? "विचार करत आहे..." : lang === "hi" ? "सोच रहा है..." : "Thinking...";
  }
  if (status === "speaking") {
    return lang === "mr" ? "बोलत आहे..." : lang === "hi" ? "बोल रहा है..." : "Speaking...";
  }
  if (status === "listening") {
    return lang === "mr" ? "ऐकत आहे..." : lang === "hi" ? "सुन रहा है..." : "Listening...";
  }
  if (status === "muted") {
    return lang === "mr" ? "माइक म्यूट" : lang === "hi" ? "माइक म्यूट" : "Mic muted";
  }
  return null;
}

export function MitraLiveVoicePanel({
  mode = "call",
  onExit,
  onExpand,
  onNavigateClose,
  onSyncTurns,
  onFlushTurns,
}: {
  /** `"call"` = Main Call view (bottom orb + silk ribbons + composer); `"popup"` = sleek floating bottom voice dock over active chat. */
  mode?: MitraLiveDisplayMode;
  /** Smoothly returns to normal Mitra AI text chat after ending the live session. */
  onExit: () => void;
  /** Optional expand callback in `"popup"` mode to pop up into full-screen `"call"`. */
  onExpand?: () => void;
  /** Called when tapping a data-card link to navigate away from Mitra AI cleanly. */
  onNavigateClose: () => void;
  /** Streams live voice turns inline into the active chat thread in `"popup"` mode. */
  onSyncTurns?: (turns: MitraLiveCaption[]) => void;
  /** Persists any remaining spoken turns into the chat thread when ending `"popup"` mode. */
  onFlushTurns?: (turns: MitraLiveCaption[]) => void;
}) {
  // ALL React hooks strictly unconditional at the very top before any conditional logic or return
  const { lang } = useLang();
  const { location } = useLocationContext();
  const { memory: farmMemory, quintals: farmQty } = useSyncedFarmMemory();
  const reducedMotion = useReducedMotion();
  const {
    status,
    isActive,
    isConnected,
    isSlowConnect,
    isMuted,
    errorMessage,
    micErrorKind,
    canOpenAppSettings,
    openAppSettings,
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

  const [quickOpen, setQuickOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const captionScrollRef = useRef<HTMLDivElement | null>(null);

  // Smoothly auto-scroll live captions viewport as words stream in
  useEffect(() => {
    const el = captionScrollRef.current;
    if (!el || !captionsEnabled) return;
    const rafId = window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [captions, captionsEnabled]);

  const initialPrivacyAcceptedRef = useRef(privacyAccepted);
  const autoStartedRef = useRef(false);
  const statusRef = useRef<MitraLiveStatus>(status);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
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
      setQuickOpen(false);
      if (isActive && !isSwitchingVoice) {
        await sendTextTurn(cleaned);
      }
    },
    [isActive, isSwitchingVoice, sendTextTurn],
  );

  const c = COPY[lang];
  const isPopup = mode === "popup";
  const statusNotice = inlineStatusNotice(status, isSlowConnect, isSwitchingVoice, c);
  const latestCaptions = captions.slice(-2);
  const showFirstTimePrivacy = !privacyAccepted && status === "idle";
  const isRetryDisabled = retryCooldownSec > 0 || isSwitchingVoice;
  // Strictly tie crimson/red mic styling ONLY to an active muted state (zero flicker during connecting/listening)
  const isMutedActive = isMuted === true && isConnected;
  const isLiveListeningPulse = status === "listening" && !isMutedActive;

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
          <LiveResultCard card={card} lang={lang} onNavigate={handleNavigateCard} />
        </motion.div>
      )}
    </AnimatePresence>
  );

  return isPopup ? (
    /* MODE A: IN-CHAT FLOATING VOICE DOCK (ChatGPT-exact active-chat inline voice capsule)
       Keeps the entire chat thread visible & scrollable above while voice connects/streams. */
    <div className="pointer-events-none relative flex w-full flex-col items-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-2">
      {liveCardBlock}

      {/* Soft rising ambient emerald glow behind active dock (pure lightweight CSS gradient) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 bottom-1 h-20 rounded-full opacity-60 transition-opacity duration-300"
        style={{
          background:
            status === "error" || status === "limit_reached"
              ? "radial-gradient(ellipse at center bottom, rgba(225, 29, 72, 0.14) 0%, transparent 72%)"
              : "radial-gradient(ellipse at center bottom, rgba(16, 185, 129, 0.24) 0%, transparent 72%)",
        }}
      />

      {/* Inline error pill with Switch to Text + Retry (never a frozen grey spinner) */}
      {(status === "error" || status === "limit_reached") && (
        <div className="pointer-events-auto relative z-10 mb-2 flex w-full max-w-[440px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.08] bg-white px-3.5 py-2 text-[12px] text-[#5D5D5D] shadow-[0_6px_20px_-8px_rgba(0,0,0,0.16)] dark:border-white/[0.1] dark:bg-[#181E1B] dark:text-[#A3A3A3]">
          <span className="min-w-0 flex-1">{displayErrorText}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={isRetryDisabled}
              onClick={handleManualStart}
              className="rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700 disabled:opacity-45 dark:bg-emerald-400/15 dark:text-emerald-300"
            >
              {retryCooldownSec > 0 ? c.retryIn(retryCooldownSec) : c.retry}
            </button>
            <button
              type="button"
              onClick={() => void handleEnd()}
              className="rounded-full border border-black/[0.09] px-2.5 py-1 text-[11.5px] font-medium text-[#0D0D0D] dark:border-white/[0.12] dark:text-[#ECECEC]"
            >
              {lang === "mr" ? "टाइप करा" : lang === "hi" ? "टेक्स्ट पर जाएँ" : "Switch to Text"}
            </button>
          </div>
        </div>
      )}

      {privacyInlineBlock}

      {/* Compact Live Caption Strip above inline dock (speech NEVER lands inside + Type!) */}
      {latestCaptions.length > 0 && (
        <div className="pointer-events-auto relative z-10 mb-2 w-full max-w-[440px] rounded-[18px] border border-black/[0.07] bg-white/90 px-3.5 py-2 text-left shadow-[0_6px_18px_-6px_rgba(12,18,14,0.14)] backdrop-blur-md dark:border-white/[0.12] dark:bg-[#1c1c20]/92">
          {(() => {
            const latest = latestCaptions[latestCaptions.length - 1]!;
            return (
              <p
                className={`line-clamp-2 text-[13px] leading-snug ${
                  latest.speaker === "user"
                    ? `font-medium text-[#5b6460] dark:text-[#a1a1a6] ${latest.isFinal ? "opacity-100" : "opacity-65"}`
                    : "font-semibold text-[#0c120e] dark:text-white"
                }`}
              >
                <span className="mr-1.5 text-[10.5px] font-bold uppercase tracking-[0.06em] opacity-65">
                  {latest.speaker === "user"
                    ? lang === "mr"
                      ? "तुम्ही:"
                      : lang === "hi"
                        ? "आप:"
                        : "You:"
                    : "Mitra:"}
                </span>
                {latest.text}
              </p>
            );
          })()}
        </div>
      )}

      {/* Sleek iOS 26 Liquid Glass Inline Floating Voice Dock (+ Type | Waveform | Mic | ×) */}
      <div className="mm-mitra-composer pointer-events-auto relative z-10 flex min-h-[54px] w-full max-w-[440px] items-center justify-between gap-2 rounded-[28px] px-2 py-1.5">
        {/* Left: + Type pill (returns cleanly to text composer keeping chat history!) */}
        <button
          type="button"
          onClick={() => void handleEnd()}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12.5px] font-semibold text-[#0c120e] transition-transform active:scale-[0.94] dark:bg-white/[0.10] dark:text-white"
        >
          <Plus className="size-3.5" strokeWidth={2.2} />
          <span>{lang === "mr" ? "टाइप" : lang === "hi" ? "टाइप" : "Type"}</span>
        </button>

        {/* Center: Compact 5-bar GPU-animated Audio-Reactive Waveform (clickable to interrupt) */}
        <div className="flex min-w-0 flex-1 items-center justify-center">
          <IosAcousticWaveform
            compact
            status={isSwitchingVoice ? "connecting" : status}
            audioLevelsRef={audioLevelsRef}
            onClick={() => {
              if (status === "idle" || status === "error" || status === "limit_reached") {
                handleManualStart();
              } else if (isConnected) {
                handleMuteToggle();
              }
            }}
            ariaLabel={isMutedActive ? c.unmute : c.mute}
          />
        </div>

        {/* Right: Circular Mic/Mute + Circular × End Voice */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!isConnected && status !== "idle" && status !== "error"}
            onClick={() => {
              if (status === "idle" || status === "error" || status === "limit_reached") {
                handleManualStart();
              } else {
                handleMuteToggle();
              }
            }}
            aria-label={isMutedActive ? c.unmute : c.mute}
            className={`grid size-9.5 place-items-center rounded-full transition-transform duration-150 active:scale-[0.92] disabled:opacity-45 ${
              isMutedActive
                ? "bg-rose-500/15 text-rose-600 dark:bg-rose-500/22 dark:text-rose-400"
                : `bg-[#0b6e46] text-white dark:bg-[#28d18a] dark:text-[#04160e] ${
                    isLiveListeningPulse
                      ? "ring-2 ring-emerald-500/30 dark:ring-emerald-400/35"
                      : ""
                  }`
            }`}
          >
            {isMutedActive ? (
              <MicOff className="size-[17px]" strokeWidth={2} />
            ) : (
              <Mic className="size-[17px]" strokeWidth={2} />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleEnd()}
            aria-label={c.endVoice}
            className="grid size-9.5 place-items-center rounded-full bg-black/[0.06] text-[#0c120e] transition-transform duration-150 active:scale-[0.92] dark:bg-white/[0.10] dark:text-white"
          >
            <X className="size-[17px]" strokeWidth={2.2} />
          </button>
        </div>
      </div>
    </div>
  ) : (
    /* MODE B: MAIN CALL MODE — Authentic Apple iOS 26 Liquid Glass Voice UI (ZERO glowing orb!) */
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col justify-between overflow-x-clip overflow-y-hidden bg-transparent text-[#0c120e] dark:text-[#ffffff]">
      {/* Top-Right Subtitles CC Toggle + Voice Settings Trigger */}
      <div ref={settingsMenuRef} className="absolute top-2 right-4 z-40 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            triggerHapticTap();
            setCaptionsEnabled((prev) => !prev);
          }}
          aria-pressed={captionsEnabled}
          aria-label="Toggle live subtitles"
          className={`mm-mitra-lg-btn !h-9 !w-auto !px-2.5 text-[11.5px] font-bold tracking-tight ${
            captionsEnabled
              ? "!border-emerald-600/35 !text-[#0b6e46] dark:!border-emerald-400/40 dark:!text-[#28d18a]"
              : "opacity-65"
          }`}
        >
          CC
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHapticTap();
            setQuickOpen(false);
            setSettingsOpen((prev) => !prev);
          }}
          aria-label={c.voiceSettings}
          aria-expanded={settingsOpen}
          className="mm-mitra-lg-btn relative !size-9"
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

      {/* 4. Upper-Middle Segmented Glass Language Control + Dedicated Live Captions Stage */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center overflow-hidden px-4 pt-13 pb-1">
        {/* Sleek iOS 26 Segmented Glass Language Strip (Auto | मराठी | हिंदी | EN — spring-sliding thumb, zero matra clip!) */}
        {(() => {
          const activeIdx = Math.max(
            0,
            VOICE_LANG_OPTIONS.findIndex((o) => o.id === voicePrefs.language),
          );
          return (
            <div
              role="group"
              aria-label={c.languageLabel}
              className="mm-mitra-seg relative mb-2.5 grid h-[40px] w-full max-w-[344px] shrink-0 grid-cols-4 items-center rounded-full p-[3px]"
            >
              <span
                aria-hidden="true"
                className="mm-mitra-seg-active pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full transition-transform duration-[280ms] ease-[cubic-bezier(0.32,1.24,0.45,1)]"
                style={{ transform: `translate3d(${activeIdx * 100}%, 0, 0)` }}
              />
              {VOICE_LANG_OPTIONS.map((opt) => {
                const selected = voicePrefs.language === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isSwitchingVoice}
                    onClick={() => {
                      triggerHapticTap();
                      if (selected) return;
                      updateVoicePrefs({ language: opt.id });
                      if (isActive) {
                        void applyPrefsAndReconnect();
                      }
                    }}
                    className={`relative z-10 flex h-full min-w-[68px] items-center justify-center whitespace-nowrap rounded-full px-1.5 text-[12.5px] font-semibold leading-[1.4] transition-colors disabled:opacity-50 ${
                      selected
                        ? "text-[#0b6e46] dark:text-[#28d18a]"
                        : "text-[#5b6460] hover:text-[#0c120e] dark:text-[#a1a1a6] dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* Clean Context Line — NEVER renders "None", "null", or "undefined" */}
        {(() => {
          const tokens = [
            cleanVoiceContextToken(farmMemory.crop),
            cleanVoiceContextToken(location?.district || farmMemory.district),
            farmQty > 0 ? `${farmQty}q` : null,
          ].filter((tok): tok is string => Boolean(tok));
          if (tokens.length === 0) return null;
          return (
            <p className="mb-2 max-w-[320px] truncate text-[12px] font-medium text-[#5b6460] dark:text-[#a1a1a6]">
              {tokens.join(" · ")}
            </p>
          );
        })()}

        {/* Companion Frosted Live Card */}
        {card && <div className="mb-2.5 flex w-full shrink-0 justify-center">{liveCardBlock}</div>}

        {/* Dedicated Centered Live Captions Viewport (iOS Live Captions style — NEVER inside + Type!) */}
        <div
          ref={captionScrollRef}
          aria-live="polite"
          className="mm-voice-caption-scroll flex min-h-0 w-full max-w-[340px] flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-1 py-4 text-center"
        >
          <AnimatePresence initial={false}>
            {captionsEnabled &&
              latestCaptions.map((cap) => (
                <motion.div
                  key={cap.id}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="flex w-full flex-col items-center gap-0.5"
                >
                  <span
                    className="text-[10px] font-bold uppercase tracking-[0.08em]"
                    style={{ color: "var(--mm-m-dim)" }}
                  >
                    {cap.speaker === "user"
                      ? lang === "mr"
                        ? "तुम्ही"
                        : lang === "hi"
                          ? "आप"
                          : "You"
                      : "Mitra"}
                  </span>
                  <p
                    className={
                      cap.speaker === "user"
                        ? `max-w-[320px] text-[15px] font-medium leading-snug text-[#0c120e] transition-opacity duration-150 dark:text-white ${
                            cap.isFinal ? "opacity-100" : "opacity-60"
                          }`
                        : "max-w-[330px] text-[19px] font-semibold leading-[1.45] tracking-[-0.02em] text-[#0c120e] dark:text-white"
                    }
                  >
                    {cap.text}
                  </p>
                </motion.div>
              ))}
          </AnimatePresence>

          {errorInlineBlock}
          {privacyInlineBlock}
        </div>
      </div>

      {/* 5. LOWER STAGE — Fluid Audio-Reactive Acoustic Visualizer + Single Clean Bottom Dock */}
      <div className="relative z-10 mt-auto flex shrink-0 flex-col items-center gap-3 overflow-visible px-4 pt-1 pb-[max(1rem,calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+0.75rem))] md:px-6 md:pb-6">
        {/* Max 3 Non-Overlapping Single-Row Idle Chips (fade out immediately when speaking/active) */}
        <AnimatePresence>
          {showIdleQuickChips && status !== "speaking" && status !== "thinking" && (
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full max-w-[400px] flex-nowrap items-center justify-start gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:justify-center"
            >
              {quickItems.slice(0, 3).map(({ item }) => (
                <button
                  key={item.chip}
                  type="button"
                  disabled={!isActive || isSwitchingVoice}
                  onClick={() => {
                    triggerHapticTap();
                    void handleSendText(item.prompt);
                  }}
                  className="mm-mitra-pill shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-45"
                >
                  {item.chip}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Fluid 4-State Audio-Reactive Acoustic Visualizer (GPU scaleY, zero neon orb!) */}
        <div className="flex flex-col items-center justify-center">
          <IosAcousticWaveform
            status={isSwitchingVoice ? "connecting" : status}
            audioLevelsRef={audioLevelsRef}
            onClick={() => {
              if (status === "idle" || status === "error" || status === "limit_reached") {
                handleManualStart();
              } else if (isConnected) {
                handleMuteToggle();
              }
            }}
            ariaLabel={isMutedActive ? c.unmute : c.mute}
          />
          {(() => {
            const label = formatVoiceStatusLabel(
              status,
              isSlowConnect,
              isSwitchingVoice,
              voicePrefs.voiceName,
              lang,
            );
            return (
              <p className="mt-1 text-[12.5px] font-semibold text-[#5b6460] dark:text-[#a1a1a6]">
                {label ||
                  (status === "speaking"
                    ? lang === "mr"
                      ? "थांबवण्यासाठी टॅप करा"
                      : lang === "hi"
                        ? "रोकने के लिए टैप करें"
                        : "Tap to interrupt"
                    : "")}
              </p>
            );
          })()}
        </div>

        {/* Single Clean Bottom Control Dock: + Type pill (left) | Mic/Mute 48x48 (right) — NO duplicate ×! */}
        <div className="flex w-full max-w-[360px] items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleEnd()}
            className="mm-mitra-composer inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 text-[14.5px] font-semibold text-[#0c120e] transition-transform active:scale-[0.96] dark:text-white"
          >
            <Plus className="size-4" strokeWidth={2.2} />
            <span>{lang === "mr" ? "टाइप करा" : lang === "hi" ? "टाइप करें" : "Type"}</span>
          </button>

          <button
            type="button"
            disabled={!isConnected && status !== "idle" && status !== "error"}
            onClick={() => {
              if (status === "idle" || status === "error" || status === "limit_reached") {
                handleManualStart();
              } else {
                handleMuteToggle();
              }
            }}
            aria-label={isMutedActive ? c.unmute : c.mute}
            className={`relative grid size-12 shrink-0 place-items-center rounded-full transition-transform duration-150 active:scale-[0.92] disabled:opacity-45 ${
              isMutedActive
                ? "border border-red-500/30 bg-red-500/15 text-red-600 dark:border-red-500/35 dark:bg-red-500/20 dark:text-red-400"
                : `bg-[#0b6e46] text-white shadow-[0_6px_18px_-4px_rgba(11,110,70,0.48)] dark:bg-[#28d18a] dark:text-[#04160e] ${
                    isLiveListeningPulse
                      ? "ring-4 ring-emerald-500/25 dark:ring-emerald-400/25"
                      : ""
                  }`
            }`}
          >
            {isMutedActive ? (
              <MicOff className="size-5" strokeWidth={2.1} />
            ) : (
              <Mic className="size-5" strokeWidth={2.1} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
