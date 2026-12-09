import { useCallback, useEffect, useRef, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import type { Lang } from "./crops";
import { conditionTextForSpeech } from "./tts-speech-text";
import { detectMood, findVoice } from "./voices";

export type MitraSpeechPrefs = {
  /** Mitra voice identity saved on the farmer's profile. */
  voiceId: string;
  /** Farmer speed preference. */
  speed: number;
  volume: number;
  /** Allow mood-matched delivery. */
  expressive: boolean;
};

const FALLBACK_LOCALE: Record<Lang, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  en: "en-IN",
};

const MALE_VOICE_HINTS = ["male", "man", "manohar", "madhur", "prabhat", "hemant", "ravi"];
const FEMALE_VOICE_HINTS = [
  "female",
  "woman",
  "aarohi",
  "swara",
  "neerja",
  "aditi",
  "veena",
  "isha",
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function pickFallbackBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: Lang,
  gender: "female" | "male",
): SpeechSynthesisVoice | null {
  const target = FALLBACK_LOCALE[lang].toLowerCase();
  const base = target.split("-")[0] ?? "en";
  const exact = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === target);
  const sameBase = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  const pool = exact.length > 0 ? exact : sameBase;
  if (pool.length === 0) return null;

  const hints = gender === "male" ? MALE_VOICE_HINTS : FEMALE_VOICE_HINTS;
  const preferred = pool.find((v) => hints.some((hint) => v.name.toLowerCase().includes(hint)));
  return preferred ?? pool[0] ?? null;
}

/**
 * Speaks Mitra answers using the server-side Microsoft Edge Neural TTS endpoint
 * (`/api/tts`, returning `audio/mpeg`), with a silent offline fallback to the
 * browser's `window.speechSynthesis` (`mr-IN` / `hi-IN` / `en-IN`).
 */
export function useMitraSpeech(prefs: MitraSpeechPrefs, lang: Lang) {
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);

  const releaseAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    releaseAudio();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore browser speechSynthesis cancellation errors */
      }
    }
    setSpeaking(false);
    setLoading(false);
  }, [releaseAudio]);

  useEffect(() => stop, [stop]);

  const speakWithBrowserFallback = useCallback(
    (rawText: string, token: number, gender: "female" | "male") => {
      if (token !== requestRef.current) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setSpeaking(false);
        return;
      }

      const spokenText = conditionTextForSpeech(rawText, lang);
      if (!spokenText) {
        setSpeaking(false);
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(spokenText.slice(0, 1500));
        const voices = window.speechSynthesis.getVoices();
        const matched = pickFallbackBrowserVoice(voices, lang, gender);
        if (matched) utterance.voice = matched;
        utterance.lang = matched?.lang ?? FALLBACK_LOCALE[lang];
        utterance.rate = clamp(prefs.speed * 0.96, 0.7, 1.4);
        utterance.pitch = 1.02;
        utterance.volume = clamp(prefs.volume, 0, 1);
        utterance.onend = () => {
          if (token === requestRef.current) setSpeaking(false);
        };
        utterance.onerror = () => {
          if (token === requestRef.current) setSpeaking(false);
        };
        setSpeaking(true);
        window.speechSynthesis.speak(utterance);
      } catch {
        if (token === requestRef.current) setSpeaking(false);
      }
    },
    [lang, prefs.speed, prefs.volume],
  );

  const speak = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      stop();

      const token = requestRef.current;
      const voice = findVoice(prefs.voiceId);
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      setLoading(true);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (!accessToken) {
          if (token === requestRef.current) {
            setLoading(false);
            speakWithBrowserFallback(trimmed, token, voice.gender);
          }
          return;
        }

        const response = await fetch("/api/tts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            text: trimmed.slice(0, 2000),
            lang,
            voiceId: voice.id,
            mood: prefs.expressive ? detectMood(trimmed) : "informative",
            speed: prefs.speed,
          }),
          signal: controller.signal,
        });

        if (token !== requestRef.current) return;
        if (!response.ok) {
          throw new Error(`TTS endpoint responded with status ${response.status}`);
        }

        const blob = await response.blob();
        if (token !== requestRef.current) return;
        if (blob.size === 0) {
          throw new Error("Empty audio payload");
        }

        const objectUrl = URL.createObjectURL(blob);
        objectUrlRef.current = objectUrl;

        const audio = new Audio(objectUrl);
        audio.volume = clamp(prefs.volume, 0, 1);
        audio.onended = () => {
          if (token !== requestRef.current) return;
          releaseAudio();
          setSpeaking(false);
        };
        audio.onerror = () => {
          if (token !== requestRef.current) return;
          releaseAudio();
          speakWithBrowserFallback(trimmed, token, voice.gender);
        };

        audioRef.current = audio;
        setLoading(false);
        setSpeaking(true);
        await audio.play();
      } catch (cause) {
        if (token !== requestRef.current) return;
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        releaseAudio();
        setLoading(false);
        speakWithBrowserFallback(trimmed, token, voice.gender);
      } finally {
        if (token === requestRef.current) {
          setLoading(false);
        }
      }
    },
    [
      lang,
      prefs.expressive,
      prefs.speed,
      prefs.voiceId,
      prefs.volume,
      releaseAudio,
      speakWithBrowserFallback,
      stop,
    ],
  );

  return { speak, stop, speaking, loading, error, clearError: () => setError(null) };
}
