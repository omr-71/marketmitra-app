import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import type {
  InteractionWebRTCConnection,
  InteractionWebRTCTransport,
  ServerEvent,
} from "@google/genai";

import { supabase } from "@/integrations/supabase/client";
import { isCapacitorNative } from "@/lib/capacitor-bridge";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { executeMitraLiveTool, type MitraLiveCardData } from "@/lib/mitra-live-tools";
import { useSession } from "@/lib/session";

export type MitraMicErrorKind = "denied" | "not_found" | "unsupported" | null;

type NativeSurfaceBridgeWindow = Window & {
  MarketMitraSystemSurface?: {
    openAppSettings?: () => void;
  };
};

export type MitraLiveStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "limit_reached"
  | "error";

export type MitraLiveCaption = {
  id: string;
  speaker: "user" | "model";
  text: string;
  isFinal: boolean;
};

export type MitraAudioLevels = {
  /** Local microphone RMS level (0..1) */
  mic: number;
  /** Remote WebRTC model speech RMS level (0..1) */
  remote: number;
};

export type MitraLiveLanguagePref = "auto" | "mr-IN" | "hi-IN" | "en-IN";

export type MitraVoiceGender = "male" | "female";

export type MitraVoiceId = "Achird" | "Charon" | "Sulafat" | "Aoede";

export type MitraVoiceOption = {
  id: MitraVoiceId;
  label: string;
  gender: MitraVoiceGender;
  tone: string;
};

export const DEFAULT_MITRA_VOICE: MitraVoiceId = "Achird";

/** 4 verified official `gemini-live-1` core prebuilt voices (2 Male + 2 Female). */
export const MITRA_LIVE_VOICES: readonly MitraVoiceOption[] = [
  { id: "Achird", label: "Achird", gender: "male", tone: "Friendly, warm" },
  { id: "Charon", label: "Charon", gender: "male", tone: "Calm, steady" },
  { id: "Sulafat", label: "Sulafat", gender: "female", tone: "Warm" },
  { id: "Aoede", label: "Aoede", gender: "female", tone: "Breezy" },
] as const;

export type MitraLivePreferences = {
  voiceName: MitraVoiceId;
  language: MitraLiveLanguagePref;
};

type LiveSessionCredentials = {
  interactionId: string;
  authToken: string;
  expiresAt: string;
  activeVoice?: string;
  activeLanguage?: string;
};

type TranscriptBuffer = {
  speaker: "user" | "model";
  committed: string;
  interim: string;
  isFinal: boolean;
};

const IDLE_TIMEOUT_MS = 90_000;
const AUTO_START_DEDUPE_MS = 2500;
const SLOW_CONNECT_MS = 5_000;
const SWITCH_TEARDOWN_COOLDOWN_MS = 150;
const RETRY_COOLDOWN_429_SECONDS = 3;
const PRIVACY_ACK_STORAGE_KEY = "mm-mitra-live-privacy-ack:v1";
const VOICE_PREFS_STORAGE_KEY = "mm-mitra-live-prefs:v1";

const VALID_SHORT_WORDS = new Set([
  "hi",
  "ok",
  "no",
  "yo",
  "ho",
  "na",
  "ha",
  "हो",
  "ना",
  "हा",
  "जी",
  "हाँ",
]);

/**
 * Merges incoming ASR transcript chunks cleanly without duplicating cumulative interim updates
 * (fixes `"el"` / `"el\nel"` glitches from Gemini Live overlapping deltas).
 */
function mergeTranscriptChunk(existing: string, incoming: string): string {
  const prev = existing;
  const next = incoming;
  if (!next) return prev;
  if (!prev) return next;

  const prevTrim = prev.trim();
  const nextTrim = next.trim();
  if (!nextTrim) return prev;
  if (prevTrim === nextTrim) return prev;

  // Cumulative replacement: incoming contains or starts with existing text
  if (nextTrim.toLowerCase().startsWith(prevTrim.toLowerCase())) return next;
  // Stale duplicate prefix already captured
  if (prevTrim.toLowerCase().endsWith(nextTrim.toLowerCase())) return prev;

  // Overlap merge: find longest suffix of prev matching prefix of next
  const maxOverlap = Math.min(prevTrim.length, nextTrim.length);
  for (let len = maxOverlap; len >= 2; len--) {
    if (prevTrim.slice(-len).toLowerCase() === nextTrim.slice(0, len).toLowerCase()) {
      return `${prevTrim}${nextTrim.slice(len)}`;
    }
  }
  return `${prev}${next}`;
}

function isMeaningfulTranscript(speaker: "user" | "model", text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (speaker === "model") return true;
  if (clean.length <= 2 && !VALID_SHORT_WORDS.has(clean.toLowerCase())) return false;
  return true;
}

// Module-level guard against React StrictMode double-mount firing two POST requests back-to-back
let lastAutoStartAt = 0;

/**
 * Synthesizes a subtle 25–40ms Web Audio harmonic UI chime (zero external MP3s).
 * Automatically skipped when `prefers-reduced-motion` is enabled or audio is blocked.
 */
function playLiveChime(kind: "connected" | "ended", existingCtx?: AudioContext | null): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  let ctx = existingCtx && existingCtx.state !== "closed" ? existingCtx : null;
  let ownedCtx = false;
  try {
    if (!ctx) {
      ctx = new AudioCtx();
      ownedCtx = true;
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime + 0.004;
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmGain = ctx.createGain();

    osc.type = "sine";
    harm.type = "sine";

    if (kind === "connected") {
      // Soft rising emerald harmonic blip (~38ms)
      osc.frequency.setValueAtTime(528, now);
      osc.frequency.exponentialRampToValueAtTime(792, now + 0.036);
      harm.frequency.setValueAtTime(1056, now);
      harm.frequency.exponentialRampToValueAtTime(1584, now + 0.036);
    } else {
      // Soft calm down-blip (~34ms)
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(415, now + 0.034);
      harm.frequency.setValueAtTime(930, now);
      harm.frequency.exponentialRampToValueAtTime(622, now + 0.034);
    }

    const peakGain = kind === "connected" ? 0.042 : 0.036;
    const duration = kind === "connected" ? 0.04 : 0.036;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    harmGain.gain.setValueAtTime(0.0001, now);
    harmGain.gain.linearRampToValueAtTime(peakGain * 0.28, now + 0.008);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    harm.connect(harmGain);
    gain.connect(ctx.destination);
    harmGain.connect(ctx.destination);

    osc.start(now);
    harm.start(now);
    osc.stop(now + duration + 0.01);
    harm.stop(now + duration + 0.01);

    if (ownedCtx) {
      const tempCtx = ctx;
      window.setTimeout(() => {
        if (tempCtx.state !== "closed") {
          void tempCtx.close().catch(() => undefined);
        }
      }, 160);
    }
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}

function normalizeVoiceId(input: unknown): MitraVoiceId {
  if (typeof input === "string") {
    const cleaned = input.trim().toLowerCase();
    const match = MITRA_LIVE_VOICES.find((v) => v.id.toLowerCase() === cleaned);
    if (match) return match.id;
  }
  return DEFAULT_MITRA_VOICE;
}

function readVoicePrefs(): MitraLivePreferences {
  if (typeof window === "undefined") {
    return { voiceName: DEFAULT_MITRA_VOICE, language: "auto" };
  }
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return { voiceName: DEFAULT_MITRA_VOICE, language: "auto" };
    const parsed = JSON.parse(raw) as Partial<MitraLivePreferences>;
    const voiceName = normalizeVoiceId(parsed.voiceName);
    const language: MitraLiveLanguagePref =
      parsed.language === "mr-IN" ||
      parsed.language === "hi-IN" ||
      parsed.language === "en-IN" ||
      parsed.language === "auto"
        ? parsed.language
        : "auto";
    return { voiceName, language };
  } catch {
    return { voiceName: DEFAULT_MITRA_VOICE, language: "auto" };
  }
}

function writeVoicePrefs(prefs: MitraLivePreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage restriction
  }
}

function readPrivacyAck(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PRIVACY_ACK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writePrivacyAck(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRIVACY_ACK_STORAGE_KEY, "1");
  } catch {
    // Ignore storage restriction
  }
}

function isQuotaStatusOrMessage(status: number | null | undefined, message: string): boolean {
  if (status === 429) return true;
  return /429|quota|rate_limit|resource_exhausted|budget_exceeded|too many requests/i.test(message);
}

async function parseInvokeError(error: unknown): Promise<{
  status: number | null;
  code: string;
  message: string;
  retryAfterSec: number | null;
}> {
  const errObj = error as {
    message?: string;
    context?: Response | { status?: number };
  } | null;
  const fallbackMsg = typeof errObj?.message === "string" ? errObj.message : "";
  const ctx = errObj?.context;
  const status = typeof ctx?.status === "number" ? ctx.status : null;

  if (ctx && typeof (ctx as Response).clone === "function") {
    try {
      const payload = (await (ctx as Response).clone().json()) as {
        error?: unknown;
        message?: unknown;
        retryAfterSec?: unknown;
      };
      return {
        status,
        code: typeof payload.error === "string" ? payload.error : "",
        message: typeof payload.message === "string" ? payload.message : fallbackMsg,
        retryAfterSec:
          typeof payload.retryAfterSec === "number" && Number.isFinite(payload.retryAfterSec)
            ? payload.retryAfterSec
            : null,
      };
    } catch {
      // Response body was not JSON (e.g. gateway/CORS error)
    }
  }

  return { status, code: "", message: fallbackMsg, retryAfterSec: null };
}

function computeAnalyserRms(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const norm = (buffer[i]! - 128) / 128;
    sumSq += norm * norm;
  }
  return Math.min(1, Math.sqrt(sumSq / buffer.length) * 4.5);
}

export function useMitraLive() {
  const { lang } = useLang();
  const { location } = useLocationContext();
  const { profile } = useSession();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [status, setStatus] = useState<MitraLiveStatus>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micErrorKind, setMicErrorKind] = useState<MitraMicErrorKind>(null);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [captions, setCaptions] = useState<MitraLiveCaption[]>([]);
  const [sessionTurns, setSessionTurns] = useState<MitraLiveCaption[]>([]);
  const [card, setCard] = useState<MitraLiveCardData | null>(null);
  const [privacyAccepted, setPrivacyAccepted] = useState<boolean>(() => readPrivacyAck());
  const [voicePrefs, setVoicePrefs] = useState<MitraLivePreferences>(() => readVoicePrefs());
  const [appliedPrefs, setAppliedPrefs] = useState<MitraLivePreferences | null>(null);
  const [activeVoice, setActiveVoice] = useState<MitraVoiceId | null>(null);
  const [activeLanguage, setActiveLanguage] = useState<string | null>(null);
  const [retryCooldownSec, setRetryCooldownSec] = useState(0);
  const [isSwitchingVoice, setIsSwitchingVoice] = useState(false);
  const [isSlowConnect, setIsSlowConnect] = useState(false);

  const voicePrefsRef = useRef<MitraLivePreferences>(voicePrefs);
  voicePrefsRef.current = voicePrefs;

  /** Live 60fps ref updated by local + remote Web Audio AnalyserNodes */
  const audioLevelsRef = useRef<MitraAudioLevels>({ mic: 0, remote: 0 });

  const sessionRef = useRef<InteractionWebRTCConnection | null>(null);
  const transportRef = useRef<InteractionWebRTCTransport | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const meterRafRef = useRef<number>(0);
  const idleTimerRef = useRef<number>(0);
  const slowConnectTimerRef = useRef<number>(0);
  const retryTimerRef = useRef<number>(0);
  const connectedChimeGenRef = useRef<number>(0);
  const credentialsRef = useRef<LiveSessionCredentials | null>(null);
  const transcriptsRef = useRef<Map<string, TranscriptBuffer>>(new Map());
  const sessionGenerationRef = useRef(0);
  const closingRef = useRef(false);
  const startInFlightRef = useRef(false);
  const reconnectInFlightRef = useRef(false);
  const hasErroredRef = useRef(false);
  const isMutedRef = useRef(false);
  const statusRef = useRef<MitraLiveStatus>("idle");
  const inFlightToolsRef = useRef(0);
  const startPathnameRef = useRef<string | null>(null);
  const pathnameRef = useRef(pathname);
  const suppressAsrUntilRef = useRef(0);

  statusRef.current = status;
  isMutedRef.current = isMuted;
  pathnameRef.current = pathname;

  const latestContextRef = useRef({
    lang,
    location,
    profileState: profile.state,
    profileDistrict: profile.district,
    savedCrops: profile.saved_crops,
  });
  latestContextRef.current = {
    lang,
    location,
    profileState: profile.state,
    profileDistrict: profile.district,
    savedCrops: profile.saved_crops,
  };

  const clearSlowConnectTimer = useCallback(() => {
    if (slowConnectTimerRef.current) {
      window.clearTimeout(slowConnectTimerRef.current);
      slowConnectTimerRef.current = 0;
    }
    setIsSlowConnect(false);
  }, []);

  const startSlowConnectTimer = useCallback(() => {
    clearSlowConnectTimer();
    slowConnectTimerRef.current = window.setTimeout(() => {
      if (statusRef.current === "connecting") {
        setIsSlowConnect(true);
      }
    }, SLOW_CONNECT_MS);
  }, [clearSlowConnectTimer]);

  const markConnectedOnce = useCallback(
    (generation: number) => {
      clearSlowConnectTimer();
      if (connectedChimeGenRef.current !== generation) {
        connectedChimeGenRef.current = generation;
        playLiveChime("connected", audioCtxRef.current);
      }
    },
    [clearSlowConnectTimer],
  );

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = 0;
    }
  }, []);

  const stopAudioMeters = useCallback(() => {
    if (meterRafRef.current) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = 0;
    }
    localAnalyserRef.current = null;
    remoteAnalyserRef.current = null;
    if (remoteSourceNodeRef.current) {
      try {
        remoteSourceNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      remoteSourceNodeRef.current = null;
    }
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => undefined);
    }
    audioLevelsRef.current.mic = 0;
    audioLevelsRef.current.remote = 0;
  }, []);

  const stopMediaTracks = useCallback(() => {
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
    }
    const audioEl = audioElRef.current;
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
      } catch {
        // Ignore audio cleanup errors
      }
    }
  }, []);

  const clearRetryCooldown = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearInterval(retryTimerRef.current);
      retryTimerRef.current = 0;
    }
    setRetryCooldownSec(0);
  }, []);

  const startRetryCooldown = useCallback(
    (seconds = RETRY_COOLDOWN_429_SECONDS) => {
      clearRetryCooldown();
      let remaining = Math.max(1, Math.round(seconds));
      setRetryCooldownSec(remaining);
      retryTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearRetryCooldown();
        } else {
          setRetryCooldownSec(remaining);
        }
      }, 1000);
    },
    [clearRetryCooldown],
  );

  const syncCaptionsFromBuffers = useCallback(() => {
    const entries: MitraLiveCaption[] = [];
    for (const [id, buf] of transcriptsRef.current.entries()) {
      const merged = mergeTranscriptChunk(buf.committed, buf.interim).trim();
      if (!merged) continue;
      if (buf.isFinal && !isMeaningfulTranscript(buf.speaker, merged)) continue;

      const prev = entries[entries.length - 1];
      // Deduplicate consecutive identical final captions (fixes repeated `"el\nel"` lines)
      if (
        prev &&
        prev.speaker === buf.speaker &&
        prev.text.toLowerCase() === merged.toLowerCase()
      ) {
        continue;
      }

      entries.push({
        id,
        speaker: buf.speaker,
        text: merged,
        isFinal: buf.isFinal,
      });
    }
    setSessionTurns(entries);
    setCaptions(entries.slice(-3));
  }, []);

  const revokeAuthTokenBestEffort = useCallback(async (creds: LiveSessionCredentials | null) => {
    if (!creds) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      await supabase.functions.invoke("mitra-live-session", {
        method: "DELETE",
        body: {
          interactionId: creds.interactionId,
          authToken: creds.authToken,
        },
        ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
      });
    } catch {
      // Best-effort token revocation on teardown
    }
  }, []);

  const endSession = useCallback(
    async (reason: "user" | "idle" | "navigate" | "error" | "limit" | "switch" = "user") => {
      if (closingRef.current && reason !== "error" && reason !== "limit") return;
      closingRef.current = true;
      sessionGenerationRef.current += 1;

      const wasLiveOrConnecting =
        Boolean(sessionRef.current) ||
        statusRef.current === "connecting" ||
        statusRef.current === "listening" ||
        statusRef.current === "speaking" ||
        statusRef.current === "thinking" ||
        statusRef.current === "muted";

      if (reason === "user" && wasLiveOrConnecting) {
        playLiveChime("ended", audioCtxRef.current);
      }

      clearSlowConnectTimer();
      clearIdleTimer();
      stopAudioMeters();

      const activeSession = sessionRef.current;
      const activeTransport = transportRef.current;
      const activeCreds = credentialsRef.current;
      sessionRef.current = null;
      transportRef.current = null;
      credentialsRef.current = null;
      inFlightToolsRef.current = 0;
      startPathnameRef.current = null;
      setActiveToolName(null);
      setIsMuted(false);

      if (activeSession) {
        const completeTimeoutMs = reason === "switch" ? 300 : 800;
        try {
          await Promise.race([
            activeSession.complete(),
            new Promise<void>((resolve) => window.setTimeout(resolve, completeTimeoutMs)),
          ]);
        } catch {
          // Fall back to local detach if DataChannel is already closed
        }
        try {
          activeSession.detach();
        } catch {
          // Ignore detach error
        }
      }

      if (activeTransport) {
        try {
          activeTransport.close();
        } catch {
          // Ignore transport close error
        }
      }

      stopMediaTracks();

      if (activeCreds) {
        void revokeAuthTokenBestEffort(activeCreds);
      }

      if (reason === "limit") {
        setStatus("limit_reached");
        startRetryCooldown(RETRY_COOLDOWN_429_SECONDS);
      } else if (reason === "error") {
        setStatus("error");
      } else {
        setStatus("idle");
        setErrorMessage(null);
        setActiveVoice(null);
        setActiveLanguage(null);
        transcriptsRef.current.clear();
        setSessionTurns([]);
        setCaptions([]);
        setCard(null);
      }

      closingRef.current = false;
    },
    [
      clearIdleTimer,
      clearSlowConnectTimer,
      revokeAuthTokenBestEffort,
      startRetryCooldown,
      stopAudioMeters,
      stopMediaTracks,
    ],
  );

  const resetIdleTimer = useCallback(() => {
    clearIdleTimer();
    idleTimerRef.current = window.setTimeout(() => {
      void endSession("idle");
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, endSession]);

  /** Attaches a remote WebRTC MediaStreamTrack to the shared AudioContext's remote AnalyserNode. */
  const attachRemoteAudioAnalyser = useCallback((remoteTrack: MediaStreamTrack) => {
    const ctx = audioCtxRef.current;
    if (!ctx || ctx.state === "closed" || remoteTrack.kind !== "audio") return;
    try {
      if (remoteSourceNodeRef.current) {
        remoteSourceNodeRef.current.disconnect();
        remoteSourceNodeRef.current = null;
      }
      const stream = new MediaStream([remoteTrack]);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      // Intentionally NOT connected to ctx.destination because <audio autoplay> plays the WebRTC stream
      source.connect(analyser);
      remoteSourceNodeRef.current = source;
      remoteAnalyserRef.current = analyser;
    } catch {
      // Remote metering is purely visual; never interrupt playback
    }
  }, []);

  const startAudioMeters = useCallback(
    (localStream: MediaStream) => {
      stopAudioMeters();
      if (typeof window === "undefined") return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => undefined);
        }

        const localSource = ctx.createMediaStreamSource(localStream);
        const localAnalyser = ctx.createAnalyser();
        localAnalyser.fftSize = 128;
        localAnalyser.smoothingTimeConstant = 0.72;
        localSource.connect(localAnalyser);

        audioCtxRef.current = ctx;
        localAnalyserRef.current = localAnalyser;

        const localBuf = new Uint8Array(new ArrayBuffer(localAnalyser.fftSize));
        const remoteBuf = new Uint8Array(new ArrayBuffer(128));
        let lastActivityBump = 0;

        const tick = () => {
          const loc = localAnalyserRef.current;
          const rem = remoteAnalyserRef.current;
          if (!loc && !rem) return;

          const nextMic = loc && !isMutedRef.current ? computeAnalyserRms(loc, localBuf) : 0;
          const nextRemote = rem ? computeAnalyserRms(rem, remoteBuf) : 0;

          // Smooth exponential interpolation for liquid 60fps shader response
          audioLevelsRef.current.mic = audioLevelsRef.current.mic * 0.65 + nextMic * 0.35;
          audioLevelsRef.current.remote = audioLevelsRef.current.remote * 0.6 + nextRemote * 0.4;

          const now = Date.now();
          if ((nextMic > 0.14 || nextRemote > 0.1) && now - lastActivityBump > 2500) {
            lastActivityBump = now;
            resetIdleTimer();
          }

          meterRafRef.current = window.requestAnimationFrame(tick);
        };

        meterRafRef.current = window.requestAnimationFrame(tick);
      } catch {
        // Visual metering failure must never block voice session
      }
    },
    [resetIdleTimer, stopAudioMeters],
  );

  const ensureAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioElRef.current && typeof document !== "undefined") {
      const el = document.createElement("audio");
      el.autoplay = true;
      el.setAttribute("playsinline", "true");
      audioElRef.current = el;
    }
    return audioElRef.current!;
  }, []);

  const handleServerEvent = useCallback(
    async (
      event: ServerEvent,
      session: InteractionWebRTCConnection,
      generation: number,
    ): Promise<{ shouldReconnect?: boolean }> => {
      if (generation !== sessionGenerationRef.current) return {};

      switch (event.event_type) {
        case "interaction.connected":
        case "interaction.created": {
          resetIdleTimer();
          markConnectedOnce(generation);
          setStatus(isMutedRef.current ? "muted" : "listening");
          return {};
        }

        case "output.transcript.start": {
          resetIdleTimer();
          const id = event.transcript_id || `tr_${Date.now()}`;
          const speaker: "user" | "model" = event.source === "user" ? "user" : "model";
          transcriptsRef.current.set(id, {
            speaker,
            committed: "",
            interim: "",
            isFinal: false,
          });
          if (speaker === "model") {
            setStatus("speaking");
          } else if (inFlightToolsRef.current === 0 && !isMutedRef.current) {
            setStatus("listening");
          }
          return {};
        }

        case "output.transcript.delta": {
          resetIdleTimer();
          const id = event.transcript_id || "tr_latest";
          const existing = transcriptsRef.current.get(id) ?? {
            speaker: "model" as const,
            committed: "",
            interim: "",
            isFinal: false,
          };
          // Suppress stale in-flight mic ASR deltas immediately after a user submits typed text
          if (existing.speaker === "user" && Date.now() < suppressAsrUntilRef.current) {
            return {};
          }
          const deltaText = typeof event.text === "string" ? event.text : "";
          if (event.transcription_type === "interim") {
            existing.interim =
              deltaText === "" ? "" : mergeTranscriptChunk(existing.interim, deltaText);
          } else {
            existing.committed = mergeTranscriptChunk(existing.committed, deltaText);
            existing.interim = "";
          }
          transcriptsRef.current.set(id, existing);
          if (existing.speaker === "model") {
            setStatus("speaking");
          }
          syncCaptionsFromBuffers();
          return {};
        }

        case "output.transcript.stop": {
          resetIdleTimer();
          const id = event.transcript_id;
          if (id && transcriptsRef.current.has(id)) {
            const buf = transcriptsRef.current.get(id)!;
            if (buf.interim) {
              buf.committed = mergeTranscriptChunk(buf.committed, buf.interim);
              buf.interim = "";
            }
            buf.isFinal = true;
            transcriptsRef.current.set(id, buf);
            syncCaptionsFromBuffers();
            if (buf.speaker === "model" && inFlightToolsRef.current === 0) {
              setStatus(isMutedRef.current ? "muted" : "listening");
            }
          }
          return {};
        }

        case "output.interrupted": {
          // User barged in mid-sentence: flush pending model caption & return to listening
          resetIdleTimer();
          for (const [id, buf] of transcriptsRef.current.entries()) {
            if (buf.speaker === "model" && !buf.isFinal) {
              buf.interim = "";
              buf.isFinal = true;
              transcriptsRef.current.set(id, buf);
            }
          }
          syncCaptionsFromBuffers();
          if (inFlightToolsRef.current === 0) {
            setStatus(isMutedRef.current ? "muted" : "listening");
          }
          return {};
        }

        case "function_call": {
          resetIdleTimer();
          const callId = event.call_id;
          const toolName = event.name;
          if (!toolName) return {};

          inFlightToolsRef.current += 1;
          setActiveToolName(toolName);
          setStatus("thinking");

          const ctxSnapshot = latestContextRef.current;
          try {
            const outcome = await executeMitraLiveTool(toolName, event.arguments, {
              lang: ctxSnapshot.lang,
              location: ctxSnapshot.location,
              profileState: ctxSnapshot.profileState,
              profileDistrict: ctxSnapshot.profileDistrict,
              queryClient,
            });

            if (generation !== sessionGenerationRef.current) return {};

            if (outcome.card) {
              setCard(outcome.card);
            }

            await session.send({
              event_type: "function_result",
              call_id: callId,
              name: toolName,
              is_error: outcome.isError,
              result: outcome.payload,
            });
          } catch (err) {
            if (generation === sessionGenerationRef.current) {
              try {
                await session.send({
                  event_type: "function_result",
                  call_id: callId,
                  name: toolName,
                  is_error: true,
                  result: { error: err instanceof Error ? err.message : "Tool execution failed" },
                });
              } catch {
                // Ignore send errors if channel closed
              }
            }
          } finally {
            inFlightToolsRef.current = Math.max(0, inFlightToolsRef.current - 1);
            if (generation === sessionGenerationRef.current && inFlightToolsRef.current === 0) {
              setActiveToolName(null);
            }
          }
          return {};
        }

        case "interaction.requires_reconnection": {
          return { shouldReconnect: true };
        }

        case "interaction.status_update": {
          resetIdleTimer();
          if (event.status === "idle") {
            if (inFlightToolsRef.current === 0) {
              setStatus(isMutedRef.current ? "muted" : "listening");
            }
          } else if (event.status === "budget_exceeded") {
            setErrorMessage(null);
            void endSession("limit");
          } else if (event.status === "failed") {
            setErrorMessage("Connection paused. Please try again.");
            void endSession("error");
          } else if (event.status === "completed" || event.status === "cancelled") {
            void endSession("user");
          }
          return {};
        }

        case "error": {
          const code = event.error?.code ?? "";
          const msg = event.error?.message ?? "Connection interrupted.";
          if (isQuotaStatusOrMessage(null, `${code} ${msg}`)) {
            setErrorMessage(null);
            void endSession("limit");
          } else {
            setErrorMessage(msg);
            void endSession("error");
          }
          return {};
        }

        case "interaction.completed":
        case "interaction.cancelled": {
          void endSession("user");
          return {};
        }

        default:
          return {};
      }
    },
    [endSession, markConnectedOnce, queryClient, resetIdleTimer, syncCaptionsFromBuffers],
  );

  const connectWebRtcLoop = useCallback(
    async (creds: LiveSessionCredentials, mediaStream: MediaStream, generation: number) => {
      const { GoogleGenAI, InteractionWebRTCTransport } = await import("@google/genai");
      const audioElement = ensureAudioElement();

      let reconnectAttempts = 0;

      while (generation === sessionGenerationRef.current) {
        const ai = new GoogleGenAI({
          apiKey: creds.authToken,
          apiVersion: "v1beta",
        });

        const transport = new InteractionWebRTCTransport({
          mediaStream,
          audioElement,
          onPeerConnection: (pc) => {
            pc.addEventListener("track", (ev) => {
              const track = (ev as RTCTrackEvent).track;
              if (track && track.kind === "audio") {
                attachRemoteAudioAnalyser(track);
              }
            });
          },
        });
        transportRef.current = transport;

        let session: InteractionWebRTCConnection;
        try {
          session = await ai.interactions.connect(
            creds.interactionId,
            {
              transport,
              api_version: "v1beta",
            },
            { timeout_ms: 25_000 },
          );
        } catch (err) {
          if (generation !== sessionGenerationRef.current) return;
          const errMsg = err instanceof Error ? err.message : String(err);
          const statusMatch = /\b(429|403|401|503)\b/.exec(errMsg);
          const httpStatus = statusMatch ? Number(statusMatch[1]) : null;
          if (isQuotaStatusOrMessage(httpStatus, errMsg)) {
            setErrorMessage(null);
            await endSession("limit");
          } else {
            setErrorMessage("Could not connect right now. Please try again.");
            await endSession("error");
          }
          return;
        }

        if (generation !== sessionGenerationRef.current) {
          try {
            await session.complete();
          } catch {
            session.detach();
          }
          return;
        }

        // Fallback hookup if remote tracks arrived synchronously during SDP negotiation
        const existingRemoteTrack = transport.remoteMediaStream?.getAudioTracks?.()[0];
        if (existingRemoteTrack && !remoteAnalyserRef.current) {
          attachRemoteAudioAnalyser(existingRemoteTrack as MediaStreamTrack);
        }

        sessionRef.current = session;
        if (isMutedRef.current) {
          session.transport.setAudioEnabled(false);
        }
        markConnectedOnce(generation);
        setStatus(isMutedRef.current ? "muted" : "listening");
        resetIdleTimer();

        let reconnectRequested = false;

        try {
          for await (const event of session.receive()) {
            if (generation !== sessionGenerationRef.current) break;
            const outcome = await handleServerEvent(event, session, generation);
            if (outcome.shouldReconnect) {
              reconnectRequested = true;
            }
          }
        } catch (err) {
          if (generation !== sessionGenerationRef.current) return;
          const errMsg = err instanceof Error ? err.message : String(err);
          if (isQuotaStatusOrMessage(null, errMsg)) {
            setErrorMessage(null);
            await endSession("limit");
            return;
          }
          if (!reconnectRequested) {
            setErrorMessage("Connection dropped. Tap retry to reconnect.");
            await endSession("error");
            return;
          }
        }

        if (generation !== sessionGenerationRef.current) return;

        if (reconnectRequested && reconnectAttempts < 2) {
          reconnectAttempts += 1;
          setStatus("connecting");
          try {
            session.detach();
          } catch {
            // Ignore detach error
          }
          try {
            transport.close();
          } catch {
            // Ignore close error
          }
          await new Promise((resolve) => window.setTimeout(resolve, 350));
          continue;
        }

        break;
      }
    },
    [
      attachRemoteAudioAnalyser,
      endSession,
      ensureAudioElement,
      handleServerEvent,
      markConnectedOnce,
      resetIdleTimer,
    ],
  );

  const acceptPrivacy = useCallback(() => {
    writePrivacyAck();
    setPrivacyAccepted(true);
  }, []);

  const startSession = useCallback(
    async (options?: { manual?: boolean }) => {
      const isManual = Boolean(options?.manual);

      // Strict single-flight guard: never allow overlapping session starts
      if (startInFlightRef.current) return;

      if (
        statusRef.current !== "idle" &&
        statusRef.current !== "error" &&
        statusRef.current !== "limit_reached"
      ) {
        return;
      }

      if (!isManual) {
        // Never auto-retry after an error/limit failure, and dedupe StrictMode double-mounts
        if (hasErroredRef.current) return;
        const now = Date.now();
        if (now - lastAutoStartAt < AUTO_START_DEDUPE_MS) return;
        lastAutoStartAt = now;
      } else {
        hasErroredRef.current = false;
      }

      startInFlightRef.current = true;

      try {
        writePrivacyAck();
        setPrivacyAccepted(true);

        const generation = ++sessionGenerationRef.current;
        closingRef.current = false;
        clearRetryCooldown();
        setErrorMessage(null);
        setMicErrorKind(null);
        setStatus("connecting");
        startSlowConnectTimer();
        setIsMuted(false);
        transcriptsRef.current.clear();
        setSessionTurns([]);
        setCaptions([]);
        setCard(null);
        setActiveToolName(null);
        startPathnameRef.current = pathnameRef.current;

        // Pre-warm auth session + WebRTC SDK chunk in parallel with microphone prompt to minimize startup latency
        const authSessionPromise = supabase.auth
          .getSession()
          .catch(() => ({ data: { session: null } }));
        void import("@google/genai").catch(() => undefined);

        // 1. Capture microphone inside user gesture (never auto-retry on denial)
        let mediaStream: MediaStream;
        try {
          if (typeof window !== "undefined" && window.isSecureContext === false) {
            setMicErrorKind("unsupported");
            throw new DOMException(
              "Secure HTTPS context required for microphone.",
              "SecurityError",
            );
          }
          if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            setMicErrorKind("unsupported");
            throw new DOMException(
              "Microphone capture is unavailable in this WebView or browser.",
              "NotSupportedError",
            );
          }
          mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch (err) {
          if (generation !== sessionGenerationRef.current) return;
          clearSlowConnectTimer();
          hasErroredRef.current = true;
          const nativeApp = isCapacitorNative();
          const errName = err instanceof DOMException || err instanceof Error ? err.name : "";
          const errMsg = err instanceof Error ? err.message : "";
          const isDenied =
            errName === "NotAllowedError" ||
            errName === "PermissionDeniedError" ||
            /permission\s+denied|not\s+allowed/i.test(errMsg);
          const isNotFound =
            errName === "NotFoundError" ||
            errName === "DevicesNotFoundError" ||
            /requested\s+device\s+not\s+found|no\s+audio\s+input/i.test(errMsg);
          const isUnsupported =
            errName === "SecurityError" ||
            errName === "NotSupportedError" ||
            (typeof window !== "undefined" && window.isSecureContext === false);

          if (isDenied) {
            setMicErrorKind("denied");
            setErrorMessage(
              nativeApp
                ? "Microphone permission denied. Allow Microphone in Android App Info → Permissions, then tap Retry."
                : "Microphone access is blocked. Allow microphone permission in your browser site settings, then tap Retry.",
            );
          } else if (isNotFound) {
            setMicErrorKind("not_found");
            setErrorMessage(
              "No working microphone was detected on this device. Check your mic or headset and try again.",
            );
          } else if (isUnsupported) {
            setMicErrorKind("unsupported");
            setErrorMessage(
              nativeApp
                ? "Voice microphone isn't enabled in this app build. Update to the latest MarketMitra APK."
                : "Microphone access requires a secure HTTPS connection and a supported browser.",
            );
          } else {
            setMicErrorKind("denied");
            setErrorMessage(
              nativeApp
                ? "Could not access microphone. Check Android App Info → Permissions → Microphone."
                : "Could not access microphone. Please check your device audio settings.",
            );
          }
          setStatus("error");
          return;
        }

        if (generation !== sessionGenerationRef.current) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = mediaStream;
        startAudioMeters(mediaStream);

        // 2. Mint ephemeral interaction + auth token strictly from Supabase Edge Function.
        // On ANY HTTP/CORS/network failure, stop immediately with zero automatic retries.
        const ctxSnap = latestContextRef.current;
        const prefsSnap = voicePrefsRef.current;
        let creds: LiveSessionCredentials;
        try {
          const { data: authData } = await authSessionPromise;
          const accessToken = authData.session?.access_token;

          const { data, error } = await supabase.functions.invoke<LiveSessionCredentials>(
            "mitra-live-session",
            {
              body: {
                lang: ctxSnap.lang,
                language: prefsSnap.language,
                voiceName: prefsSnap.voiceName,
                context: {
                  district: ctxSnap.location?.district || ctxSnap.profileDistrict || undefined,
                  state: ctxSnap.location?.state || ctxSnap.profileState || undefined,
                  savedCrops: ctxSnap.savedCrops?.slice(0, 6) ?? undefined,
                },
              },
              ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
            },
          );

          if (error || !data?.interactionId || !data?.authToken) {
            hasErroredRef.current = true;
            const parsed = await parseInvokeError(error);
            const combinedText = `${parsed.code} ${parsed.message}`;
            if (isQuotaStatusOrMessage(parsed.status, combinedText)) {
              setErrorMessage(
                parsed.code === "rate_limit_exceeded"
                  ? parsed.message || "Too many quick voice requests — wait a moment and try again."
                  : parsed.message || "Voice limit hit — try again shortly or after daily reset.",
              );
              await endSession("limit");
              if (parsed.retryAfterSec && parsed.retryAfterSec > RETRY_COOLDOWN_429_SECONDS) {
                startRetryCooldown(Math.min(15, parsed.retryAfterSec));
              }
              return;
            }
            setErrorMessage(
              parsed.status === 401
                ? "Please sign in again to start voice mode."
                : parsed.status === 503
                  ? "Mitra voice is temporarily unconfigured on the server."
                  : parsed.message && !/non-2xx|failed to send/i.test(parsed.message)
                    ? parsed.message
                    : "Voice service is currently unavailable. Tap Retry shortly.",
            );
            await endSession("error");
            return;
          }

          creds = data;
        } catch (err) {
          if (generation !== sessionGenerationRef.current) return;
          hasErroredRef.current = true;
          const msg = err instanceof Error ? err.message : "Could not start live voice session.";
          if (isQuotaStatusOrMessage(null, msg)) {
            setErrorMessage("Voice limit hit — try again shortly or after daily reset.");
            await endSession("limit");
          } else {
            setErrorMessage("Voice service is currently unavailable. Tap Retry shortly.");
            await endSession("error");
          }
          return;
        }

        if (generation !== sessionGenerationRef.current) {
          void revokeAuthTokenBestEffort(creds);
          return;
        }

        credentialsRef.current = creds;
        setActiveVoice(normalizeVoiceId(creds.activeVoice ?? prefsSnap.voiceName));
        setActiveLanguage(creds.activeLanguage ?? null);
        setAppliedPrefs(prefsSnap);
        void connectWebRtcLoop(creds, mediaStream, generation);
      } finally {
        startInFlightRef.current = false;
      }
    },
    [
      clearRetryCooldown,
      clearSlowConnectTimer,
      connectWebRtcLoop,
      endSession,
      revokeAuthTokenBestEffort,
      startAudioMeters,
      startRetryCooldown,
      startSlowConnectTimer,
    ],
  );

  /** Sends a discrete text turn directly into the active WebRTC session via DataChannel `input`. */
  const sendTextTurn = useCallback(
    async (rawText: string): Promise<boolean> => {
      const trimmed = rawText.trim();
      const activeSession = sessionRef.current;
      if (!trimmed || !activeSession) return false;

      resetIdleTimer();
      // Cancel/suppress any in-flight ASR no-match / silence fallback while processing typed text
      suppressAsrUntilRef.current = Date.now() + 2600;
      for (const [id, buf] of transcriptsRef.current.entries()) {
        if (buf.speaker === "user" && !buf.isFinal) {
          transcriptsRef.current.delete(id);
        }
      }
      const localId = `user_text_${Date.now()}`;
      transcriptsRef.current.set(localId, {
        speaker: "user",
        committed: trimmed,
        interim: "",
        isFinal: true,
      });
      syncCaptionsFromBuffers();

      try {
        // Strictly preserve explicit locked language (e.g. मराठी / हिंदी) on typed English turns
        const lockedLang = voicePrefsRef.current.language;
        const wireText =
          lockedLang === "mr-IN"
            ? `[Reply strictly in natural Marathi (मराठी)] ${trimmed}`
            : lockedLang === "hi-IN"
              ? `[Reply strictly in natural Hindi (हिंदी)] ${trimmed}`
              : lockedLang === "en-IN"
                ? `[Reply strictly in natural Indian English] ${trimmed}`
                : trimmed;

        await activeSession.send({
          event_type: "input",
          content: [{ type: "text", text: wireText }],
        });
        return true;
      } catch {
        return false;
      }
    },
    [resetIdleTimer, syncCaptionsFromBuffers],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    // WebRTC rule: mute/unmute ONLY via transport.setAudioEnabled (or micTrack.enabled)
    const activeSession = sessionRef.current;
    if (activeSession?.transport) {
      activeSession.transport.setAudioEnabled(!nextMuted);
    } else if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }

    if (nextMuted) {
      setStatus("muted");
    } else if (statusRef.current === "muted") {
      setStatus(inFlightToolsRef.current > 0 ? "thinking" : "listening");
      resetIdleTimer();
    }
  }, [resetIdleTimer]);

  const clearCard = useCallback(() => {
    setCard(null);
  }, []);

  /**
   * Saves Voice / Language preference locally.
   * NEVER sends `interaction.update` over DataChannel (rejected with PERMISSION_DENIED on auth_tokens).
   */
  const updateVoicePrefs = useCallback((patch: Partial<MitraLivePreferences>) => {
    setVoicePrefs((prev) => {
      const next: MitraLivePreferences = {
        voiceName:
          patch.voiceName !== undefined ? normalizeVoiceId(patch.voiceName) : prev.voiceName,
        language: patch.language !== undefined ? patch.language : prev.language,
      };
      voicePrefsRef.current = next;
      writeVoicePrefs(next);
      return next;
    });
  }, []);

  /**
   * Gracefully completes the current session, tears down mic/WebRTC tracks,
   * enforces a ~900ms teardown cooldown + in-flight mutex so two POST calls can never overlap,
   * and starts a single fresh session with the updated preferences.
   */
  const applyPrefsAndReconnect = useCallback(async () => {
    if (reconnectInFlightRef.current || startInFlightRef.current) return;
    reconnectInFlightRef.current = true;
    setIsSwitchingVoice(true);
    try {
      await endSession("switch");
      await new Promise<void>((resolve) => window.setTimeout(resolve, SWITCH_TEARDOWN_COOLDOWN_MS));
      await startSession({ manual: true });
    } finally {
      reconnectInFlightRef.current = false;
      setIsSwitchingVoice(false);
    }
  }, [endSession, startSession]);

  const endSessionRef = useRef(endSession);
  const stopMediaTracksRef = useRef(stopMediaTracks);
  const clearRetryCooldownRef = useRef(clearRetryCooldown);
  const clearSlowConnectTimerRef = useRef(clearSlowConnectTimer);
  endSessionRef.current = endSession;
  stopMediaTracksRef.current = stopMediaTracks;
  clearRetryCooldownRef.current = clearRetryCooldown;
  clearSlowConnectTimerRef.current = clearSlowConnectTimer;

  // End live session cleanly if the user navigates away to another page
  useEffect(() => {
    if (startPathnameRef.current && startPathnameRef.current !== pathname && sessionRef.current) {
      void endSessionRef.current("navigate");
    }
  }, [pathname]);

  // Complete session cleanly ONLY on true unmount or page unload so quota isn't wasted
  useEffect(() => {
    const handleUnload = () => {
      const active = sessionRef.current;
      if (active) {
        void active.complete().catch(() => undefined);
      }
      stopMediaTracksRef.current();
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
      clearRetryCooldownRef.current();
      clearSlowConnectTimerRef.current();
      if (sessionRef.current || mediaStreamRef.current || transportRef.current) {
        void endSessionRef.current("navigate");
      }
    };
  }, []);

  const isConnected =
    status === "listening" || status === "thinking" || status === "speaking" || status === "muted";

  const isActive = status === "connecting" || isConnected;

  const hasPendingPrefsChange = Boolean(
    isActive &&
    appliedPrefs &&
    (appliedPrefs.voiceName !== voicePrefs.voiceName ||
      appliedPrefs.language !== voicePrefs.language),
  );

  const openAppSettings = useCallback(() => {
    if (typeof window === "undefined") return;
    const bridge = (window as NativeSurfaceBridgeWindow).MarketMitraSystemSurface;
    if (typeof bridge?.openAppSettings === "function") {
      try {
        bridge.openAppSettings();
      } catch {
        // Ignore bridge invocation error
      }
    }
  }, []);

  const canOpenAppSettings =
    typeof window !== "undefined" &&
    typeof (window as NativeSurfaceBridgeWindow).MarketMitraSystemSurface?.openAppSettings ===
      "function";

  return {
    status,
    isActive,
    isConnected,
    isSlowConnect,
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
    activeLanguage,
    hasPendingPrefsChange,
    retryCooldownSec,
    isSwitchingVoice,
    acceptPrivacy,
    updateVoicePrefs,
    applyPrefsAndReconnect,
    startSession,
    sendTextTurn,
    endSession,
    toggleMute,
    clearCard,
  };
}
