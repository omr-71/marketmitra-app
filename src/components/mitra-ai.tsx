import { useChat } from "@ai-sdk/react";
import { useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { DefaultChatTransport } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUp,
  AudioLines,
  Check,
  ChevronLeft,
  Droplets,
  GripHorizontal,
  MessageSquare,
  Mic,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Square,
  Store,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { preloadMessageResponse } from "@/components/ai-elements/message-response-loader";
import {
  AttachedImagePreviewPill,
  MitraAttachMenu,
  MitraReplyActionBar,
  vibrateLight,
  type AttachedChatImage,
} from "@/components/MitraChatControls";
import { MitraBrandMark } from "@/components/MitraBrandMark";
import {
  MitraFarmMemoryPill,
  readStoredFarmMemory,
  writeStoredFarmMemory,
  type MitraFarmMemory,
} from "@/components/MitraFarmMemoryPill";
import {
  MitraFollowUpChips,
  MitraInlineCards,
  extractToolArtifacts,
} from "@/components/MitraInlineCards";
import { MitraFlipCardLoader } from "@/components/MitraFlipCardLoader";
import { MitraLiveVoicePanel, type MitraLiveDisplayMode } from "@/components/MitraLiveVoicePanel";
import { MitraThinkingTrace, extractRealThinkingTrace } from "@/components/MitraThinkingTrace";
import type { MitraLiveCaption } from "@/hooks/useMitraLive";
import { track } from "@/lib/analytics";
import { useFeature } from "@/lib/features";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { latestDiagnosisContext } from "@/lib/diagnose.functions";
import { resolveLang, useSettings } from "@/lib/settings";
import { useSpeechRecognition } from "@/lib/voice";
import { useMitraSpeech } from "@/lib/mitra-speech";
import { useAuth } from "@/lib/auth";
import { useSession } from "@/lib/session";
import {
  createThread,
  deleteThread,
  deleteThreads,
  deleteThreadMessages,
  isEmptyOrGreetingTitle,
  isGreetingOnlyText,
  listUserConversations,
  loadThread,
  saveMessage,
  titleThread,
  type ChatSessionMeta,
} from "@/lib/chat-history";
import { CropStudioIcon } from "@/components/CropStudioIcon";
import { consumePendingMitraPrompt } from "@/components/mitra-ai-launcher";
import { findCrop, type Lang } from "@/lib/crops";
import { useReducedMotion } from "@/lib/motion";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

const ORB_STORAGE_KEY = "market-mitra-mitra-orb-v2";
const PANEL_STORAGE_KEY = "market-mitra-mitra-panel-v2";
const PANEL_SIZE_STORAGE_KEY = "market-mitra-mitra-panel-size-v1";
const SESSION_CHAT_STORAGE_PREFIX = "mm-mitra-session-chat:";
const PINNED_THREADS_STORAGE_KEY = "mm-mitra-pinned-threads:v1";

function readPinnedThreadIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PINNED_THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writePinnedThreadIds(ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PINNED_THREADS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage restriction
  }
}

function formatMitraError(err: unknown, lang: Lang): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const lower = raw.toLowerCase();

  // Extract JSON { error } if DefaultChatTransport wrapped response text
  if (raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error && parsed.error.length < 180) {
        return parsed.error;
      }
    } catch {
      // Fall through to keyword checks
    }
  }

  if (lower.includes("429") || lower.includes("rate limit") || lower.includes("high demand")) {
    return lang === "mr"
      ? "सध्या बरेच शेतकरी वापरत आहेत. काही सेकंदांनी पुन्हा प्रयत्न करा."
      : lang === "hi"
        ? "अभी ज़्यादा अनुरोध आ रहे हैं। कुछ सेकंड बाद फिर कोशिश करें।"
        : "Mitra is busy right now. Wait a few seconds and tap Retry.";
  }

  if (lower.includes("504") || lower.includes("timed out") || lower.includes("timeout")) {
    return lang === "mr"
      ? "बाजारभाव किंवा हवामान सर्व्हरला वेळ लागला. पुन्हा प्रयत्न करा."
      : lang === "hi"
        ? "लाइव डेटा सर्वर से जवाब मिलने में देर हुई। फिर कोशिश करें।"
        : "Live data lookup timed out. Tap Retry to try again.";
  }

  if (lower.includes("failed to fetch") || lower.includes("network") || lower.includes("offline")) {
    return lang === "mr"
      ? "इंटरनेट कनेक्शन तपास आणि पुन्हा प्रयत्न करा."
      : lang === "hi"
        ? "इंटरनेट कनेक्शन जांचें और फिर कोशिश करें।"
        : "Network connection interrupted. Check your internet and tap Retry.";
  }

  return lang === "mr"
    ? "तात्पुरती तांत्रिक अडचण आली. कृपया पुन्हा प्रयत्न करा."
    : lang === "hi"
      ? "अस्थायी तकनीकी दिक्कत आई। कृपया फिर कोशिश करें।"
      : "Temporary service hiccup while generating your answer. Tap Retry.";
}

function readSessionChatId(userId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = window.sessionStorage.getItem(`${SESSION_CHAT_STORAGE_PREFIX}${userId}`);
    return id && id.trim().length > 0 ? id : null;
  } catch {
    return null;
  }
}

function writeSessionChatId(userId: string, conversationId: string | null) {
  if (typeof window === "undefined") return;
  try {
    const key = `${SESSION_CHAT_STORAGE_PREFIX}${userId}`;
    if (conversationId) {
      window.sessionStorage.setItem(key, conversationId);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore sessionStorage restrictions in private browsing.
  }
}

const PANEL_DEFAULT_WIDTH = 520;
const PANEL_DEFAULT_HEIGHT = 700;
const PANEL_MIN_WIDTH = 380;
const PANEL_MIN_HEIGHT = 460;
const ORB_SIZE_DESKTOP = 56;
const ORB_SIZE_MOBILE = 48;

type Position = {
  x: number;
  y: number;
};

type Size = {
  width: number;
  height: number;
};

const copy = {
  contextLabel: {
    en: "Recent crop check",
    mr: "नुकतीच केलेली पीक तपासणी",
    hi: "हाल की फसल जाँच",
  },

  title: {
    en: "Mitra AI",
    mr: "Mitra AI",
    hi: "Mitra AI",
  },

  subtitle: {
    en: "Your farming companion",
    mr: "तुमचा शेती सोबती",
    hi: "आपका खेती साथी",
  },

  greetings: {
    morning: {
      en: "Good morning",
      mr: "सुप्रभात",
      hi: "सुप्रभात",
    },
    afternoon: {
      en: "Good afternoon",
      mr: "नमस्कार",
      hi: "नमस्ते",
    },
    evening: {
      en: "Good evening",
      mr: "नमस्कार",
      hi: "नमस्ते",
    },
  },

  greeting: {
    en: "Welcome back. Tell me what’s happening in your field today, and we’ll work it out together.",
    mr: "नमस्कार! आज शेतात काय चाललंय सांगा — आपण मिळून पाहूया.",
    hi: "नमस्ते! आज खेत में क्या चल रहा है, बताइए — हम मिलकर देखते हैं।",
  },

  greetingSmall: {
    en: "Market rates, weather, crop care, schemes — ask me anything.",
    mr: "बाजारभाव, हवामान, पीक काळजी किंवा योजना — काहीही विचारा.",
    hi: "बाजारभाव, मौसम, फसल देखभाल या योजनाएँ — कुछ भी पूछें।",
  },

  mobileGreetingSubtitle: {
    en: "Market rates, weather, crop care & schemes.",
    mr: "बाजारभाव, हवामान, पीक काळजी आणि योजना.",
    hi: "बाजारभाव, मौसम, फसल देखभाल और योजनाएँ।",
  },

  greetingPrompts: {
    en: [
      "What's on your mind?",
      "Ask anything about your market",
      "Hey, what's up?",
      "What are we checking today?",
    ],
    mr: [
      "आज काय बघायचंय?",
      "बाजारभाव किंवा शेतीबद्दल काहीही विचारा",
      "बोल, काय चाललंय?",
      "आज कशाबद्दल जाणून घ्यायचंय?",
    ],
    hi: [
      "आज क्या जानना है?",
      "मार्केट भाव या खेती पर कुछ भी पूछो",
      "बोलो, क्या चल रहा है?",
      "आज किस बारे में बात करें?",
    ],
  },

  placeholder: {
    en: "Ask Mitra AI...",
    mr: "Mitra AI ला विचारा...",
    hi: "Mitra AI से पूछें...",
  },

  newChat: {
    en: "New chat",
    mr: "नवीन चॅट",
    hi: "नई चैट",
  },

  thinking: {
    en: "Thinking...",
    mr: "तपासत आहे...",
    hi: "देख रहा हूँ...",
  },

  crafting: {
    en: "Writing reply...",
    mr: "उत्तर तयार होत आहे...",
    hi: "जवाब लिख रहा हूँ...",
  },

  online: {
    en: "Online",
    mr: "ऑनलाइन",
    hi: "ऑनलाइन",
  },

  open: {
    en: "Open Mitra AI",
    mr: "Mitra AI उघडा",
    hi: "Mitra AI खोलें",
  },

  close: {
    en: "Close Mitra AI",
    mr: "Mitra AI बंद करा",
    hi: "Mitra AI बंद करें",
  },

  error: {
    en: "Couldn’t answer right now. Please try again.",
    mr: "आत्ता उत्तर देता आले नाही. कृपया पुन्हा प्रयत्न करा.",
    hi: "अभी जवाब नहीं दे पाया। कृपया फिर कोशिश करें।",
  },

  micIdle: {
    en: "Tap the mic to speak",
    mr: "बोलण्यासाठी माइक दाबा",
    hi: "बोलने के लिए माइक दबाएँ",
  },

  listening: {
    en: "Listening…",
    mr: "ऐकत आहे…",
    hi: "सुन रहा हूँ…",
  },

  speaking: {
    en: "Speaking…",
    mr: "बोलत आहे…",
    hi: "बोल रहा हूँ…",
  },

  mic: {
    en: "Speak",
    mr: "बोला",
    hi: "बोलें",
  },

  stopMic: {
    en: "Stop recording",
    mr: "रेकॉर्डिंग थांबवा",
    hi: "रिकॉर्डिंग रोकें",
  },

  cancelMic: {
    en: "Cancel",
    mr: "रद्द करा",
    hi: "रद्द करें",
  },

  stopSpeak: {
    en: "Stop speaking",
    mr: "बोलणे थांबवा",
    hi: "बोलना रोकें",
  },

  retry: {
    en: "Retry",
    mr: "पुन्हा प्रयत्न",
    hi: "फिर कोशिश करें",
  },

  copy: {
    en: "Copy",
    mr: "कॉपी",
    hi: "कॉपी",
  },

  copied: {
    en: "Copied",
    mr: "कॉपी झाले",
    hi: "कॉपी हो गया",
  },

  edit: {
    en: "Edit",
    mr: "बदला",
    hi: "बदलें",
  },

  delete: {
    en: "Delete",
    mr: "काढा",
    hi: "हटाएँ",
  },

  saveAndRegenerate: {
    en: "Save & Ask Again",
    mr: "सेव्ह करा आणि पुन्हा विचारा",
    hi: "सेव करें और फिर पूछें",
  },

  deleteChatTitle: {
    en: "Delete chat?",
    mr: "चॅट काढायची का?",
    hi: "चैट हटाएँ?",
  },

  deleteChatDesc: {
    en: "This conversation will be permanently removed.",
    mr: "ही चॅट कायमची निघून जाईल.",
    hi: "यह चैट हमेशा के लिए हट जाएगी।",
  },

  replay: {
    en: "Listen again",
    mr: "पुन्हा ऐका",
    hi: "दोबारा सुनें",
  },

  micUnsupported: {
    en: "Voice input isn't available here. You can type instead.",
    mr: "इथे बोलून टाइप करण्याची सोय नाही. तुम्ही टाइप करून विचारू शकता.",
    hi: "यहाँ बोलकर लिखने की सुविधा नहीं है। आप टाइप करके पूछ सकते हैं।",
  },

  micFailed: {
    en: "Couldn't hear that clearly. Try again or type your question.",
    mr: "नीट ऐकू आले नाही. पुन्हा प्रयत्न करा किंवा टाइप करा.",
    hi: "साफ़ सुनाई नहीं दिया। फिर बोलें या सवाल टाइप करें।",
  },

  dragHint: {
    en: "Drag to move",
    mr: "हलवण्यासाठी ड्रॅग करा",
    hi: "हिलाने के लिए ड्रैग करें",
  },
} as const;

function getTimeGreetingPeriod(): keyof typeof copy.greetings {
  const hour = new Date().getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

function getGreetingName(
  user: { user_metadata?: Record<string, unknown> } | null,
  profile?: { full_name?: string | null } | null,
) {
  if (profile?.full_name?.trim()) {
    return profile.full_name.trim().split(/\s+/)[0];
  }
  if (!user?.user_metadata) return "Om";

  const metadata = user.user_metadata;
  const candidates = [metadata["full_name"], metadata["name"], metadata["first_name"]];
  const name = candidates.find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  return name?.trim().split(/\s+/)[0] ?? "Om";
}

/**
 * Flat, solid deep forest green (#14532D) "Leaf & Insight Dot" brand mark for Mitra AI.
 */
function LeafInsightMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`text-[#14532D] dark:text-[#34D399] ${className}`}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M25.9 2C23.2 4.6 19.8 5.1 15.8 5.6C8 6.6 3.6 12.2 4.5 21.2C7.3 17 11.7 14.1 17.8 12.9C12.6 15.3 8.5 18.7 6.1 23C4.8 25.1 4.3 26.8 4.3 28.4C4.3 30.1 6.6 30.2 6.7 28.2C6.8 26.1 7.6 24.5 10.2 24.3C18.6 24.6 26.6 19.6 27.1 11C27.4 7.4 26.9 4.5 25.9 2ZM21.3 8.4A1.95 1.95 0 1 0 21.3 12.3A1.95 1.95 0 1 0 21.3 8.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

type DynamicSuggestion = {
  label: string;
  prompt: string;
};

function cleanStreamingMarkdown(text: string, isStreaming: boolean): string {
  let out = text;
  if (isStreaming) {
    out = out.replace(/^(?:[ \t]*(?:[-*+•◦▪]|\d+[.)])[ \t]*\r?\n)+/gm, "");
    let prev: string;
    do {
      prev = out;
      out = out
        .replace(/(?:\r?\n|^)[ \t]*(?:[-*+•◦▪]|\d+[.)])[ \t]*$/, "")
        .replace(/(?:\r?\n|^)[ \t]*#{1,6}[ \t]*$/, "")
        .replace(/(?:\r?\n)[ \t]*\|[\s|:-]*$/, "")
        .replace(/[ \t]+\*{1,2}$/, "");
    } while (out !== prev);
  } else {
    out = out.replace(/(?:\r?\n)+[ \t]*(?:[-*+•◦▪])[ \t]*$/, "");
  }
  return out;
}

function sanitizeSuggestionText(value: string): string {
  return value
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDynamicSuggestions({
  lang,
  pathname,
  cropName,
  place,
  stateName,
  recentSessionTitle,
  diagnosisCrop,
  diagnosisCondition,
}: {
  lang: Lang;
  pathname: string;
  cropName: string;
  place: string | null;
  stateName: string | null;
  recentSessionTitle: string | null;
  diagnosisCrop: string | null;
  diagnosisCondition: string | null;
}): DynamicSuggestion[] {
  const items: DynamicSuggestion[] = [];
  const seen = new Set<string>();

  const push = (label: string, prompt: string) => {
    const cleanLabel = sanitizeSuggestionText(label);
    const cleanPrompt = sanitizeSuggestionText(prompt);
    if (!cleanLabel || !cleanPrompt) return;
    const key = cleanLabel.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ label: cleanLabel, prompt: cleanPrompt });
  };

  const area = place ? sanitizeSuggestionText(place) : "";
  const state = stateName ? sanitizeSuggestionText(stateName) : "";

  // 1. Contextual follow-up from recent crop diagnosis ONLY when it matches the active farm crop
  // (avoids showing stale Onion diagnosis prompts when My Farm is set to Grape, etc.).
  const diagMatchesActiveCrop =
    !diagnosisCrop ||
    !cropName ||
    diagnosisCrop.trim().toLowerCase() === cropName.trim().toLowerCase() ||
    (() => {
      const diagFound = findCrop(diagnosisCrop.trim().toLowerCase());
      const activeFound = findCrop(cropName.trim().toLowerCase());
      return Boolean(diagFound && activeFound && diagFound.id === activeFound.id);
    })();

  if (diagnosisCrop && diagnosisCondition && diagMatchesActiveCrop) {
    if (lang === "mr") {
      push(
        `${diagnosisCondition} फवारणी वेळ`,
        `${diagnosisCrop} पिकावरील ${diagnosisCondition} साठी पुढील उपचार, फवारणीची योग्य वेळ आणि प्रतिबंधात्मक उपाय सांगा`,
      );
    } else if (lang === "hi") {
      push(
        `${diagnosisCondition} छिड़काव समय`,
        `${diagnosisCrop} फसल में ${diagnosisCondition} के लिए अगला उपचार, सही छिड़काव समय और रोकथाम के उपाय बताएं`,
      );
    } else {
      push(
        `${diagnosisCondition} spray timing`,
        `What are the recommended next steps, spray window, and prevention measures for ${diagnosisCondition} on my ${diagnosisCrop} crop?`,
      );
    }
  }

  // 2. Route-aware priority prompt (never robotic "Continue with next steps on...")
  if (pathname.startsWith("/weather")) {
    if (lang === "mr") {
      push(
        area ? `${area} मध्ये आज फवारणी योग्य का?` : "आज फवारणी योग्य का?",
        area
          ? `${area} मधील आजच्या हवामानानुसार फवारणी, सिंचन आणि शेती कामांसाठी योग्य वेळ सांगा`
          : "आजच्या हवामानानुसार फवारणी आणि सिंचनासाठी योग्य वेळ सांगा",
      );
    } else if (lang === "hi") {
      push(
        area ? `${area} में आज छिड़काव सुरक्षित है?` : "आज छिड़काव सुरक्षित है?",
        area
          ? `${area} के आज के मौसम के अनुसार छिड़काव, सिंचाई और खेती के कामों का सही समय बताएं`
          : "आज के मौसम के अनुसार छिड़काव और सिंचाई का सही समय बताएं",
      );
    } else {
      push(
        area ? `Spray window in ${area}?` : "Spray window today?",
        area
          ? `Based on today's weather in ${area}, when is the safest window for spraying and irrigation?`
          : "Based on today's weather forecast, when is the safest window for spraying and irrigation?",
      );
    }
  } else if (pathname.startsWith("/schemes")) {
    if (lang === "mr") {
      push(
        state ? `${state} साठी सुरू अनुदान योजना` : "माझ्यासाठी सरकारी अनुदान योजना",
        state
          ? `${state} मधील शेतकऱ्यांसाठी सध्या उपलब्ध असलेल्या मुख्य शासकीय अनुदान आणि पीक विमा योजनांची माहिती द्या`
          : "माझ्या शेतीसाठी उपलब्ध असलेल्या मुख्य शासकीय योजना आणि अर्ज प्रक्रिया सांगा",
      );
    } else if (lang === "hi") {
      push(
        state ? `${state} की सरकारी सब्सिडी योजनाएँ` : "मेरे खेत के लिए सरकारी योजनाएँ",
        state
          ? `${state} के किसानों के लिए उपलब्ध प्रमुख सरकारी सब्सिडी और फसल बीमा योजनाओं की जानकारी दें`
          : "मेरे खेत के लिए उपलब्ध प्रमुख सरकारी योजनाओं और आवेदन प्रक्रिया के बारे में बताएं",
      );
    } else {
      push(
        state ? `Farmer schemes active in ${state}` : "Schemes I can apply for",
        state
          ? `Which government agricultural subsidies and crop insurance schemes are currently active for farmers in ${state}?`
          : "Which government agricultural subsidies and schemes can I apply for this season?",
      );
    }
  } else if (pathname.startsWith("/diagnose")) {
    if (lang === "mr") {
      push(
        `${cropName} पानांवरील डाग कसे ओळखावे?`,
        `${cropName} पिकातील सामान्य रोग, पानांवरील डाग आणि कीड नियंत्रणाचे सुरक्षित उपाय सांगा`,
      );
    } else if (lang === "hi") {
      push(
        `${cropName} की पत्तियों के धब्बे कैसे पहचानें?`,
        `${cropName} फसल के आम रोग, पत्तियों के धब्बे और सुरक्षित कीट नियंत्रण के उपाय बताएं`,
      );
    } else {
      push(
        `Spot early leaf stress in ${cropName}`,
        `What early leaf disease or pest symptoms should I watch for in ${cropName}, and how do I treat them safely?`,
      );
    }
  }

  // 3. Crisp human farmer prompts grounded in saved crop & location
  if (lang === "mr") {
    push(
      area ? `${area} आजचे ${cropName} बाजारभाव` : `आजचे ${cropName} बाजारभाव`,
      area
        ? `${area} आणि जवळच्या APMC बाजारातील आजचे ${cropName} भाव सांगा आणि विक्रीसाठी योग्य बाजार सुचवा`
        : `जवळच्या APMC बाजारातील आजचे ${cropName} भाव सांगा`,
    );
    push(
      `${cropName} आज विकू की थोडं थांबू?`,
      area
        ? `${area} मधील आजचे ${cropName} बाजारभाव आणि कल पाहून आज विक्री करावी की थांबावे ते सांगा`
        : `आजचे ${cropName} बाजारभाव पाहून आज विक्री करावी की थांबावे ते सांगा`,
    );
    push(
      area ? `${area} मध्ये आज फवारणी योग्य का?` : "आज फवारणी योग्य का?",
      area
        ? `${area} मधील आजचे हवामान, पावसाची शक्यता आणि फवारणीसाठी योग्य वेळ सांगा`
        : "आजचे हवामान आणि फवारणीची योग्य वेळ काय आहे?",
    );
  } else if (lang === "hi") {
    push(
      area ? `${area} ${cropName} के आज के भाव` : `आज के ${cropName} बाजारभाव`,
      area
        ? `${area} और आसपास के APMC मार्केट में आज ${cropName} के भाव बताएँ और बेचने के लिए सही मार्केट सुझाएँ`
        : `पास के APMC मार्केट में आज ${cropName} के भाव बताएँ`,
    );
    push(
      `${cropName} आज बेचें या रुकें?`,
      area
        ? `${area} में आज ${cropName} के बाजारभाव देखकर बताएँ कि आज बेचना ठीक है या रुकना चाहिए`
        : `आज के ${cropName} बाजारभाव देखकर बताएँ कि आज बेचें या थोड़ा रुकें`,
    );
    push(
      area ? `${area} में आज छिड़काव सही रहेगा?` : "आज छिड़काव सही रहेगा?",
      area
        ? `${area} में आज का मौसम, बारिश के आसार और छिड़काव का सही समय बताएँ`
        : "आज का मौसम और छिड़काव के लिए सही समय क्या है?",
    );
  } else {
    push(
      area ? `${area} ${cropName} rates today` : `${cropName} market rates today`,
      area
        ? `Check today's ${cropName} APMC market rates in and around ${area}, and tell me where I can net more.`
        : `Check today's ${cropName} prices in nearby APMC markets.`,
    );
    push(
      `Sell ${cropName} today or hold?`,
      area
        ? `Based on today's ${cropName} market rates around ${area} and weather risk, should I sell today or hold?`
        : `Based on today's ${cropName} market rates, should I sell today or hold?`,
    );
    push(
      area ? `Spray window in ${area}?` : "Spray window today?",
      area
        ? `What is today's weather forecast, rain chance, and safest spraying window in ${area}?`
        : "What is today's weather and spraying forecast for my farm?",
    );
  }

  void recentSessionTitle;
  return items.slice(0, 3);
}

function ChatHistorySidebar({
  sessions,
  currentId,
  loading,
  pinnedIds,
  onSelect,
  onNewChat,
  onDelete,
  onTogglePin,
  onClearEmpty,
  clearingEmpty,
  onClose,
  isMobile,
}: {
  sessions: ChatSessionMeta[];
  currentId: string | null;
  loading: boolean;
  pinnedIds: string[];
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onClearEmpty: (ids: string[]) => void;
  clearingEmpty: boolean;
  onClose?: () => void;
  isMobile?: boolean;
}) {
  const { lang } = useLang();
  const [searchQuery, setSearchQuery] = useState("");
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const emptyChatIds = useMemo(
    () =>
      sessions
        .filter(
          (s) => s.id !== currentId && !pinnedSet.has(s.id) && isEmptyOrGreetingTitle(s.title),
        )
        .map((s) => s.id),
    [sessions, currentId, pinnedSet],
  );

  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? sessions.filter((s) => (s.title ?? "new chat").toLowerCase().includes(q))
      : sessions;

    return [...filtered].sort((a, b) => {
      const aPin = pinnedSet.has(a.id) ? 1 : 0;
      const bPin = pinnedSet.has(b.id) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return 0;
    });
  }, [sessions, searchQuery, pinnedSet]);

  const sidebarCopy = {
    newChat: lang === "mr" ? "नवीन संवाद" : lang === "hi" ? "नई बातचीत" : "New chat",
    closeSidebar:
      lang === "mr" ? "बाजूची पट्टी बंद करा" : lang === "hi" ? "साइडबार बंद करें" : "Close sidebar",
    searchPlaceholder:
      lang === "mr" ? "जुने संवाद शोधा..." : lang === "hi" ? "चैट खोजें..." : "Search chats...",
    history: lang === "mr" ? "जुने संवाद" : lang === "hi" ? "पिछली बातचीत" : "History",
    clearEmpty:
      lang === "mr" ? "रिकामे चॅट्स काढा" : lang === "hi" ? "खाली चैट हटाएँ" : "Clear empty chats",
    emptyTitle:
      lang === "mr"
        ? "मागील संवाद नाहीत"
        : lang === "hi"
          ? "कोई पिछली बातचीत नहीं"
          : "No past conversations",
    noMatch:
      lang === "mr"
        ? "जुळणारे संवाद सापडले नाहीत"
        : lang === "hi"
          ? "कोई मिलती चैट नहीं मिली"
          : "No matching chats",
    emptySub:
      lang === "mr"
        ? "तुमचे संवाद येथे दिसतील"
        : lang === "hi"
          ? "आपकी बातचीत यहाँ दिखेगी"
          : "Your chats will appear here",
    untitled: lang === "mr" ? "नवीन संवाद" : lang === "hi" ? "नई बातचीत" : "Quick chat",
    pinChat: lang === "mr" ? "पिन करा" : lang === "hi" ? "पिन करें" : "Pin chat",
    unpinChat: lang === "mr" ? "अनपिन करा" : lang === "hi" ? "अनपिन करें" : "Unpin chat",
    deleteChat: lang === "mr" ? "संवाद हटवा" : lang === "hi" ? "चैट हटाएँ" : "Delete chat",
  };

  return (
    <aside
      data-no-tab-swipe="true"
      className={
        isMobile
          ? "absolute inset-y-0 left-0 z-30 flex w-[280px] max-w-[86vw] flex-col border-r border-[#EAECEB] bg-white shadow-xl animate-in slide-in-from-left duration-200 dark:border-white/[0.08] dark:bg-[#0B0F0D] dark:shadow-none"
          : "relative flex w-60 shrink-0 flex-col border-r border-[#EAECEB] bg-white transition-all duration-200 dark:border-white/[0.08] dark:bg-[#0B0F0D]"
      }
    >
      {/* Top New Chat + Search */}
      <div className="space-y-2 border-b border-[#EAECEB] p-3 dark:border-white/[0.08]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewChat}
            className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#114425] dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
          >
            <Plus className="size-3.5 stroke-[2.25]" />
            <span>{sidebarCopy.newChat}</span>
          </button>
          {isMobile && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={sidebarCopy.closeSidebar}
              className="press grid size-8 place-items-center rounded-full text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#F2F5F3]"
            >
              <ChevronLeft className="size-4" />
            </button>
          )}
        </div>

        {/* Search input */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[#9CA3AF] dark:text-[#7D8C84]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
            placeholder={sidebarCopy.searchPlaceholder}
            className="h-8 w-full rounded-full border border-black/[0.08] bg-black/[0.025] pr-7 pl-8 text-[12px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-emerald-600/40 focus:bg-white focus:outline-none dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-[#F3F4F6] dark:placeholder:text-[#7D8C84] dark:focus:bg-[#141A17]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 grid size-4 place-items-center rounded-full text-[#9CA3AF] hover:text-[#374151] dark:hover:text-white"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </div>

      {/* Session List */}
      <div className="flex-1 space-y-0.5 overflow-y-auto bg-white p-2 dark:bg-[#0B0F0D]">
        <div className="flex items-center justify-between gap-2 px-2.5 pt-2 pb-1.5">
          <div className="flex items-center gap-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] dark:text-[#9AA8A0]">
              {sidebarCopy.history}
            </p>
            <span className="text-[10px] font-medium tabular-nums text-[#9CA3AF] dark:text-[#9AA8A0]/80">
              {visibleSessions.length}
            </span>
          </div>

          {emptyChatIds.length > 0 && (
            <button
              type="button"
              disabled={clearingEmpty}
              onClick={() => onClearEmpty(emptyChatIds)}
              className="text-[10.5px] font-medium text-emerald-700 transition-colors hover:underline disabled:opacity-50 dark:text-emerald-400"
            >
              {sidebarCopy.clearEmpty} ({emptyChatIds.length})
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-2 p-2">
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="mx-auto size-6 stroke-[1.5] text-[#D1D5DB] dark:text-[#9AA8A0]/45" />
            <p className="mt-2 text-xs font-medium text-[#6B7280] dark:text-[#F2F5F3]">
              {searchQuery.trim() ? sidebarCopy.noMatch : sidebarCopy.emptyTitle}
            </p>
            {!searchQuery.trim() && (
              <p className="mt-0.5 text-[11px] text-[#9CA3AF] dark:text-[#9AA8A0]">
                {sidebarCopy.emptySub}
              </p>
            )}
          </div>
        ) : (
          visibleSessions.map((session) => {
            const isActive = session.id === currentId;
            const isPinned = pinnedSet.has(session.id);
            return (
              <div
                key={session.id}
                onClick={() => onSelect(session.id)}
                className={[
                  "group relative flex cursor-pointer items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors",
                  isActive
                    ? "bg-[#E8F3EC] font-semibold text-[#14532D] dark:border dark:border-white/10 dark:bg-[#1C2420] dark:text-[#34D399]"
                    : "text-[#374151] hover:bg-[#F5F7F6] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#F2F5F3]",
                ].join(" ")}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {isPinned ? (
                    <Pin className="size-3 shrink-0 fill-emerald-600/20 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <MessageSquare
                      className={`size-3.5 shrink-0 transition-colors ${
                        isActive
                          ? "text-[#14532D] dark:text-[#34D399]"
                          : "text-[#9CA3AF] group-hover:text-[#14532D] dark:text-[#9AA8A0]/70 dark:group-hover:text-[#34D399]"
                      }`}
                    />
                  )}
                  <span className="truncate">{session.title || sidebarCopy.untitled}</span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(session.id);
                    }}
                    title={isPinned ? sidebarCopy.unpinChat : sidebarCopy.pinChat}
                    aria-label={isPinned ? sidebarCopy.unpinChat : sidebarCopy.pinChat}
                    className={`rounded-md p-1 transition-all ${
                      isPinned
                        ? "text-emerald-700 opacity-100 dark:text-emerald-400"
                        : "text-[#9CA3AF] opacity-75 hover:bg-emerald-50 hover:text-emerald-700 dark:text-[#9AA8A0] dark:hover:bg-white/[0.08] dark:hover:text-emerald-400 md:opacity-0 md:group-hover:opacity-100"
                    }`}
                  >
                    <Pin className="size-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(session.id);
                    }}
                    title={sidebarCopy.deleteChat}
                    aria-label={sidebarCopy.deleteChat}
                    className="rounded-md p-1 text-[#9CA3AF] opacity-75 transition-all hover:bg-red-50 hover:text-destructive dark:text-[#9AA8A0] dark:hover:bg-red-950/50 dark:hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

function useKeyboardInset() {
  const [state, setState] = useState({
    inset: 0,
    height: 0,
  });

  useEffect(() => {
    const vv = window.visualViewport;

    if (!vv) return;

    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);

      setState({
        inset: inset > 80 ? Math.round(inset) : 0,
        height: Math.round(vv.height),
      });
    };

    update();

    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);

    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  return state;
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");

    const update = () => setDesktop(media.matches);

    update();
    media.addEventListener("change", update);

    return () => media.removeEventListener("change", update);
  }, []);

  return desktop;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function readPosition(key: string): Position | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(key);

    if (!raw) return null;

    const parsed = JSON.parse(raw);

    if (typeof parsed?.x !== "number" || typeof parsed?.y !== "number") {
      return null;
    }

    return {
      x: parsed.x,
      y: parsed.y,
    };
  } catch {
    return null;
  }
}

function savePosition(key: string, position: Position) {
  try {
    window.localStorage.setItem(key, JSON.stringify(position));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function readSize(key: string): Size | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.width !== "number" || typeof parsed?.height !== "number") {
      return null;
    }
    return {
      width: parsed.width,
      height: parsed.height,
    };
  } catch {
    return null;
  }
}

function saveSize(key: string, size: Size) {
  try {
    window.localStorage.setItem(key, JSON.stringify(size));
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function getDefaultOrbPosition(hasBottomNav: boolean): Position {
  const isDesktop = window.innerWidth >= 1024;
  const width = isDesktop ? ORB_SIZE_DESKTOP : ORB_SIZE_MOBILE;
  const sideMargin = isDesktop ? 24 : 16;
  const bottomSpace = hasBottomNav && !isDesktop ? 96 : 24;

  return {
    x: Math.max(12, window.innerWidth - width - sideMargin),
    y: Math.max(12, window.innerHeight - width - bottomSpace),
  };
}

function getMaxPanelWidth(): number {
  return Math.min(840, Math.max(PANEL_MIN_WIDTH, window.innerWidth - 32));
}

function getMaxPanelHeight(): number {
  return Math.min(Math.round(window.innerHeight * 0.82), 820);
}

function getDefaultPanelSize(): Size {
  return {
    width: Math.min(PANEL_DEFAULT_WIDTH, getMaxPanelWidth()),
    height: Math.min(PANEL_DEFAULT_HEIGHT, getMaxPanelHeight()),
  };
}

function clampPanelSize(size: Size): Size {
  const maxW = getMaxPanelWidth();
  const maxH = getMaxPanelHeight();
  return {
    width: clamp(size.width, PANEL_MIN_WIDTH, maxW),
    height: clamp(size.height, PANEL_MIN_HEIGHT, maxH),
  };
}

function getDefaultPanelPosition(
  panelWidth = PANEL_DEFAULT_WIDTH,
  panelHeight = PANEL_DEFAULT_HEIGHT,
): Position {
  const actualHeight = Math.min(panelHeight, getMaxPanelHeight());
  const actualWidth = Math.min(panelWidth, getMaxPanelWidth());

  return {
    x: Math.max(16, window.innerWidth - actualWidth - 24),
    y: Math.max(16, window.innerHeight - actualHeight - 24),
  };
}

function clampPanelPosition(
  position: Position,
  panelWidth = PANEL_DEFAULT_WIDTH,
  panelHeight = PANEL_DEFAULT_HEIGHT,
): Position {
  const actualWidth = Math.min(panelWidth, getMaxPanelWidth());
  const actualHeight = Math.min(panelHeight, getMaxPanelHeight());

  return {
    x: clamp(position.x, 12, Math.max(12, window.innerWidth - actualWidth - 12)),
    y: clamp(position.y, 12, Math.max(12, window.innerHeight - actualHeight - 12)),
  };
}

function clampOrbPosition(position: Position, hasBottomNav = true): Position {
  const isDesktop = window.innerWidth >= 1024;
  const size = isDesktop ? ORB_SIZE_DESKTOP : ORB_SIZE_MOBILE;
  const sideMargin = isDesktop ? 24 : 12;
  const topClearance = isDesktop ? 20 : 76;
  const bottomClearance = hasBottomNav && !isDesktop ? 96 : 24;

  return {
    x: clamp(position.x, sideMargin, Math.max(sideMargin, window.innerWidth - size - sideMargin)),
    y: clamp(
      position.y,
      topClearance,
      Math.max(topClearance, window.innerHeight - size - bottomClearance),
    ),
  };
}

function MitraMark({
  size = "md",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizes = {
    sm: "size-4",
    md: "size-5",
    lg: "size-7",
  };

  return (
    <span
      className={`relative grid ${sizes[size]} shrink-0 place-items-center ${className}`}
      aria-hidden="true"
    >
      {/* Farmer */}
      <span className="absolute top-[10%] left-1/2 size-[28%] -translate-x-1/2 rounded-full bg-current" />

      <span className="absolute top-[34%] left-1/2 h-[28%] w-[52%] -translate-x-1/2 rounded-[55%_55%_30%_30%] bg-current" />

      {/* Field lines */}
      <span className="absolute bottom-[13%] left-[12%] h-[10%] w-[76%] rotate-[-5deg] rounded-full border-t-[1.5px] border-current/80" />

      <span className="absolute bottom-[5%] left-[20%] h-[8%] w-[60%] rotate-[4deg] rounded-full border-t-[1.5px] border-current/45" />

      {/* Live effect */}
      <span className="absolute inset-0 rounded-full bg-current/10 animate-pulse" />
    </span>
  );
}

export function MitraAI({ initialOpen = false }: { initialOpen?: boolean }) {
  /*
   * ---------------------------------------------------------
   * All React Hooks (unconditional, fixed order on every render)
   * ---------------------------------------------------------
   */

  const { lang } = useLang();
  const { location } = useLocationContext();
  const reducedMotion = useReducedMotion();
  const pathname = useRouterState({
    select: (s) => s.location.pathname,
  });
  const flag = useFeature("mitra_ai");
  const { user, session } = useAuth();
  const { profile, updateProfile } = useSession();
  const { settings } = useSettings();
  const isDesktop = useIsDesktop();
  const { inset: keyboardInset, height: viewportHeight } = useKeyboardInset();
  const diagnosisFn = useServerFn(latestDiagnosisContext);
  const mic = useSpeechRecognition(lang);
  const { setTranscript: setMicTranscript } = mic;

  const [open, setOpen] = useState(initialOpen);
  const [liveVoiceMode, setLiveVoiceMode] = useState<MitraLiveDisplayMode | null>(null);
  const [liveInterimTurns, setLiveInterimTurns] = useState<MitraLiveCaption[]>([]);
  const [text, setText] = useState("");
  const [orbPosition, setOrbPosition] = useState<Position | null>(null);
  const [panelPosition, setPanelPosition] = useState<Position | null>(null);
  const [panelSize, setPanelSize] = useState<Size>(getDefaultPanelSize);
  const [isResizing, setIsResizing] = useState(false);
  const [panelReady, setPanelReady] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [revealedUserActionsId, setRevealedUserActionsId] = useState<string | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [pinnedSessionIds, setPinnedSessionIds] = useState<string[]>(() => readPinnedThreadIds());
  const [clearingEmptyChats, setClearingEmptyChats] = useState(false);
  const [attachedImage, setAttachedImage] = useState<AttachedChatImage | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [storedFarmMemory, setStoredFarmMemory] = useState<Partial<MitraFarmMemory>>(() =>
    readStoredFarmMemory(),
  );

  // Keep My Farm load/crop/district synced in real time when changed in Compare Markets / Detail / Mitra slider
  useEffect(() => {
    const sync = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<MitraFarmMemory>>).detail;
      setStoredFarmMemory(detail && typeof detail === "object" ? detail : readStoredFarmMemory());
    };
    window.addEventListener("mm:farm-memory-updated", sync);
    return () => window.removeEventListener("mm:farm-memory-updated", sync);
  }, []);
  const [greetingIndex, setGreetingIndex] = useState<number>(0);

  const copyResetTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const responseRendererPreloadRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const savedIdsRef = useRef<Set<string>>(new Set());
  const titledConversationsRef = useRef<Set<string>>(new Set());
  const appliedMemoryMsgIdsRef = useRef<Set<string>>(new Set());
  const committedVoiceTurnIdsRef = useRef<Set<string>>(new Set());
  const savingIdsRef = useRef<Set<string>>(new Set());
  const pendingImageRef = useRef<AttachedChatImage | null>(null);
  const restoredForUserIdRef = useRef<string | null>(null);
  const isSendingRef = useRef(false);
  const activeRequestIdRef = useRef(0);
  const pendingVoice = useRef(false);
  const spokenRef = useRef("");
  const transportStateRef = useRef({
    accessToken: session?.access_token ?? null,
    lang,
    location,
    savedCrops: profile?.saved_crops ?? ([] as string[]),
    farmMemory: storedFarmMemory,
    pathname,
  });

  const voicePrefs = useMemo(
    () => ({
      voiceId: settings.voice.voiceId,
      speed: settings.voice.speed,
      volume: settings.voice.volume,
      expressive: settings.voice.emotional,
    }),
    [settings.voice],
  );

  const speech = useMitraSpeech(voicePrefs, resolveLang(settings.voice.lang, lang));

  useEffect(() => {
    if (!speech.speaking) {
      setSpeakingMessageId(null);
    }
  }, [speech.speaking]);

  const diagnosis = useQuery({
    queryKey: ["mitra-diagnosis-context"],
    queryFn: () => diagnosisFn(),
    enabled: open,
    retry: false,
    staleTime: 120_000,
  });

  const diagnosisCtx = diagnosis.data ?? null;

  const primaryCropName = useMemo(() => {
    if (storedFarmMemory.crop?.trim()) return storedFarmMemory.crop.trim();
    const savedId = profile?.saved_crops?.[0] ?? "onion";
    const found = findCrop(savedId);
    return found?.name[lang] ?? (lang === "mr" ? "कांदा" : lang === "hi" ? "प्याज" : "Onion");
  }, [storedFarmMemory.crop, profile?.saved_crops, lang]);

  const normalizedPlaceLabel = useMemo(
    () =>
      normalizeIndianPlaceName(
        storedFarmMemory.district || location?.place || location?.district || "",
      ),
    [storedFarmMemory.district, location?.place, location?.district],
  );

  const farmMemory: MitraFarmMemory = useMemo(
    () => ({
      crop: storedFarmMemory.crop?.trim() || primaryCropName,
      district: storedFarmMemory.district?.trim() || normalizedPlaceLabel || "Nashik",
      quintals: storedFarmMemory.quintals ?? 20,
      acres: storedFarmMemory.acres ?? null,
    }),
    [storedFarmMemory, primaryCropName, normalizedPlaceLabel],
  );

  transportStateRef.current = {
    accessToken: session?.access_token ?? null,
    lang,
    location,
    savedCrops: profile?.saved_crops ?? [],
    farmMemory,
    pathname,
  };

  const handleSaveFarmMemory = useCallback(
    (next: MitraFarmMemory) => {
      setStoredFarmMemory(next);
      writeStoredFarmMemory(next);
      if (user) {
        const cropMatch = findCrop(next.crop.toLowerCase());
        const patch: Partial<typeof profile> = {};
        if (next.district) {
          const normalizedPlace = normalizeIndianPlaceName(next.district);
          // Only overwrite profile.district when empty; otherwise store town/taluka in village
          // so saving a taluka like "Yeola" in My Farm never breaks Nashik district APMC queries.
          if (!profile?.district) {
            patch.district = normalizedPlace;
          } else if (profile.district.toLowerCase() !== normalizedPlace.toLowerCase()) {
            patch.village = normalizedPlace;
          }
        }
        if (cropMatch) {
          const prev = profile?.saved_crops ?? [];
          patch.saved_crops = [cropMatch.id, ...prev.filter((c) => c !== cropMatch.id)].slice(0, 6);
        }
        if (Object.keys(patch).length > 0) {
          void updateProfile(patch).catch(() => {
            // Keep local memory saved even if offline
          });
        }
      }
    },
    [user, profile?.district, profile?.saved_crops, updateProfile],
  );

  const profileSummary = useMemo(() => {
    const parts = [farmMemory.crop, farmMemory.district].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [farmMemory.crop, farmMemory.district]);

  const dynamicSuggestions = useMemo(() => {
    const latestSession =
      sessions.find((s) => s.id !== currentConversationId) ?? sessions[0] ?? null;
    return buildDynamicSuggestions({
      lang,
      pathname,
      cropName: farmMemory.crop,
      place: farmMemory.district || null,
      stateName: location?.state || null,
      recentSessionTitle: latestSession?.title ?? null,
      diagnosisCrop: diagnosisCtx?.crop ?? null,
      diagnosisCondition: diagnosisCtx?.condition ?? null,
    });
  }, [
    lang,
    pathname,
    farmMemory.crop,
    farmMemory.district,
    location?.state,
    sessions,
    currentConversationId,
    diagnosisCtx?.crop,
    diagnosisCtx?.condition,
  ]);

  const chatTransport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: () => {
          const token = transportStateRef.current.accessToken;
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        prepareSendMessagesRequest: ({ messages: msgs }) => {
          const loc = transportStateRef.current.location;
          const img = pendingImageRef.current;
          pendingImageRef.current = null;
          return {
            body: {
              messages: msgs.slice(-14),
              lang: transportStateRef.current.lang,
              savedCrops: transportStateRef.current.savedCrops,
              farmMemory: transportStateRef.current.farmMemory,
              activeScreen: transportStateRef.current.pathname,
              ...(img ? { attachedImage: { dataUrl: img.dataUrl, kind: img.kind } } : {}),
              location: loc
                ? {
                    state: loc.state,
                    district: loc.district,
                    place: loc.place,
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                  }
                : null,
            },
          };
        },
      }),
    [],
  );

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    stop: stopChat,
    clearError,
    status,
    error,
  } = useChat({
    transport: chatTransport,
  });

  const busy = status === "submitted" || status === "streaming";
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!busy) {
      isSendingRef.current = false;
    }
  }, [busy]);

  // Auto-persist when the farmer tells Mitra "Remember I grow 3 acres tomato in Sinnar"
  useEffect(() => {
    for (const msg of messages) {
      if (msg.role !== "assistant" || appliedMemoryMsgIdsRef.current.has(msg.id)) continue;
      const update = extractToolArtifacts(msg.parts).farmMemoryUpdate;
      if (!update) continue;
      appliedMemoryMsgIdsRef.current.add(msg.id);
      handleSaveFarmMemory({
        crop: update.crop || farmMemory.crop,
        district: update.district || farmMemory.district,
        quintals: update.quintals ?? farmMemory.quintals,
        acres: update.acres ?? farmMemory.acres,
      });
    }
  }, [messages, farmMemory, handleSaveFarmMemory]);

  const handleCopyMessage = useCallback((messageId: string, content: string) => {
    const cleanText = content.trim();
    if (!cleanText || typeof window === "undefined") return;

    const markCopied = () => {
      setCopiedMessageId(messageId);
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedMessageId((cur) => (cur === messageId ? null : cur));
        copyResetTimerRef.current = null;
      }, 1800);
    };

    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(cleanText)
        .then(markCopied)
        .catch(() => {
          // Ignore clipboard errors on restricted contexts
        });
    }
  }, []);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const handleLatestUserPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, messageId: string) => {
      if (event.pointerType === "mouse" || busy) return;
      cancelLongPress();
      longPressOriginRef.current = { x: event.clientX, y: event.clientY };
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        longPressOriginRef.current = null;
        setRevealedUserActionsId(messageId);
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(12);
          } catch {
            // Ignore haptics unsupported
          }
        }
      }, 450);
    },
    [busy, cancelLongPress],
  );

  const handleLatestUserPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const origin = longPressOriginRef.current;
      if (!origin) return;
      if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) {
        cancelLongPress();
      }
    },
    [cancelLongPress],
  );

  const dismissRevealedActions = useCallback(() => {
    setRevealedUserActionsId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(copyResetTimerRef.current);
      }
      if (longPressTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const preloadResponseRenderer = useCallback(() => {
    if (responseRendererPreloadRef.current) return;
    responseRendererPreloadRef.current = true;
    void preloadMessageResponse().catch((cause: unknown) => {
      responseRendererPreloadRef.current = false;
      console.error("Unable to preload the Mitra response renderer", cause);
    });
  }, []);

  useEffect(() => {
    if (open) {
      preloadResponseRenderer();
    }
  }, [open, preloadResponseRenderer]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      if (next && isDesktop && panelSize.width < 680) {
        setPanelSize((s) => ({ ...s, width: Math.min(840, Math.max(s.width, 680)) }));
      }
      return next;
    });
  }, [isDesktop, panelSize.width]);

  /*
   * ---------------------------------------------------------
   * Position persistence
   * ---------------------------------------------------------
   */

  useEffect(() => {
    const savedPanel = readPosition(PANEL_STORAGE_KEY);
    const savedOrb = readPosition(ORB_STORAGE_KEY);
    const savedSize = readSize(PANEL_SIZE_STORAGE_KEY);

    const initialSize = clampPanelSize(savedSize ?? getDefaultPanelSize());
    setPanelSize(initialSize);

    setPanelPosition(
      clampPanelPosition(
        savedPanel ?? getDefaultPanelPosition(initialSize.width, initialSize.height),
        initialSize.width,
        initialSize.height,
      ),
    );

    setOrbPosition(
      clampOrbPosition(
        savedOrb ?? getDefaultOrbPosition(pathname !== "/" && !pathname.startsWith("/admin")),
      ),
    );
  }, [isDesktop, pathname]);

  useEffect(() => {
    const hasBottomNav = pathname !== "/" && !pathname.startsWith("/admin");

    const handleResize = () => {
      if (isDesktop) {
        setPanelSize((curSize) => {
          const nextSize = clampPanelSize(curSize);
          saveSize(PANEL_SIZE_STORAGE_KEY, nextSize);
          return nextSize;
        });

        setPanelPosition((current) => {
          if (!current) return current;

          const next = clampPanelPosition(current, panelSize.width, panelSize.height);

          savePosition(PANEL_STORAGE_KEY, next);

          return next;
        });
      }

      setOrbPosition((current) => {
        if (!current) return current;

        const next = clampOrbPosition(current, hasBottomNav);

        savePosition(ORB_STORAGE_KEY, next);

        return next;
      });
    };

    window.addEventListener("resize", handleResize);

    return () => window.removeEventListener("resize", handleResize);
  }, [isDesktop, pathname, panelSize.width, panelSize.height]);

  /*
   * ---------------------------------------------------------
   * Desktop panel drag
   * ---------------------------------------------------------
   */

  const panelDragRef = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const handlePanelPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!isDesktop || !panelPosition) return;

      if (event.pointerType !== "mouse" && event.pointerType !== "touch") {
        return;
      }

      const target = event.target as HTMLElement;

      if (target.closest("button")) return;

      panelDragRef.current = {
        active: true,
        moved: false,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: panelPosition.x,
        originY: panelPosition.y,
      };

      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [isDesktop, panelPosition],
  );

  const handlePanelPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = panelDragRef.current;

      if (!drag.active || drag.pointerId !== event.pointerId) {
        return;
      }

      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;

      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        drag.moved = true;
      }

      const next = clampPanelPosition(
        {
          x: drag.originX + dx,
          y: drag.originY + dy,
        },
        panelSize.width,
        panelSize.height,
      );

      setPanelPosition(next);
    },
    [panelSize.width, panelSize.height],
  );

  const handlePanelPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = panelDragRef.current;

      if (!drag.active || drag.pointerId !== event.pointerId) {
        return;
      }

      drag.active = false;

      if (panelPosition) {
        savePosition(PANEL_STORAGE_KEY, panelPosition);
      }

      try {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      } catch {
        // Pointer capture may already be released.
      }
    },
    [panelPosition],
  );

  /*
   * ---------------------------------------------------------
   * Desktop panel resize
   * ---------------------------------------------------------
   */

  const panelResizeRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originWidth: 0,
    originHeight: 0,
  });

  const handleResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isDesktop) return;

      event.preventDefault();
      event.stopPropagation();

      panelResizeRef.current = {
        active: true,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originWidth: panelSize.width,
        originHeight: panelSize.height,
      };

      setIsResizing(true);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [isDesktop, panelSize.width, panelSize.height],
  );

  const handleResizePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const resize = panelResizeRef.current;
    if (!resize.active || resize.pointerId !== event.pointerId) return;

    const dx = event.clientX - resize.startX;
    const dy = event.clientY - resize.startY;

    const nextSize = clampPanelSize({
      width: resize.originWidth + dx,
      height: resize.originHeight + dy,
    });

    setPanelSize(nextSize);
  }, []);

  const handleResizePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const resize = panelResizeRef.current;
      if (!resize.active || resize.pointerId !== event.pointerId) return;

      resize.active = false;
      setIsResizing(false);
      saveSize(PANEL_SIZE_STORAGE_KEY, panelSize);

      try {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      } catch {
        // Pointer capture may already be released.
      }
    },
    [panelSize],
  );

  /*
   * ---------------------------------------------------------
   * Closed orb drag
   * ---------------------------------------------------------
   */

  const orbDragRef = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const handleOrbPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!orbPosition) return;

      orbDragRef.current = {
        active: true,
        moved: false,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: orbPosition.x,
        originY: orbPosition.y,
      };

      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [orbPosition],
  );

  const handleOrbPointerMove = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = orbDragRef.current;

    if (!drag.active || drag.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      drag.moved = true;
    }

    setOrbPosition(
      clampOrbPosition({
        x: drag.originX + dx,
        y: drag.originY + dy,
      }),
    );
  }, []);

  const handleOrbPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = orbDragRef.current;

    if (!drag.active || drag.pointerId !== event.pointerId) {
      return;
    }

    drag.active = false;

    setOrbPosition((current) => {
      if (!current) return current;

      const next = clampOrbPosition(current);

      savePosition(ORB_STORAGE_KEY, next);

      return next;
    });

    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  }, []);

  /*
   * ---------------------------------------------------------
   * Open / close animation
   * ---------------------------------------------------------
   */

  const closeTimerRef = useRef<number | null>(null);
  const queuedPromptRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPanelReady(false);
      return;
    }

    setPanelReady(false);

    const frame = window.requestAnimationFrame(() => {
      setPanelReady(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const openMitra = useCallback(
    (incomingPrompt?: string) => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (incomingPrompt && incomingPrompt.trim()) {
        // Start a crisp fresh view immediately so stale threads never flash behind a quick-ask chip.
        queuedPromptRef.current = incomingPrompt.trim();
        activeRequestIdRef.current += 1;
        isSendingRef.current = false;
        clearError();
        void stopChat();
        speech.stop();
        setLiveVoiceMode(null);
        setLiveInterimTurns([]);
        setSidebarOpen(false);
        conversationIdRef.current = null;
        setCurrentConversationId(null);
        savedIdsRef.current = new Set();
        savingIdsRef.current = new Set();
        restoredForUserIdRef.current = user?.id ?? "__fresh__";
        if (user) {
          writeSessionChatId(user.id, null);
        }
        setMessages([]);
        setText("");
      }
      if (!isDesktop) {
        setOpen(true);
        track("mitra_ai_opened");
        return;
      }

      if (!panelPosition) {
        setPanelPosition(getDefaultPanelPosition());
      }

      track("mitra_ai_opened");
      setGreetingIndex((prev) => (prev + 1) % copy.greetingPrompts.en.length);
      setOpen(true);
    },
    [isDesktop, panelPosition, clearError, stopChat, speech, user, setMessages],
  );

  // Pick up any quick-ask prompt queued while Mitra AI was lazy-mounting.
  useEffect(() => {
    if (!open || !panelReady) return;
    const queued = queuedPromptRef.current ?? consumePendingMitraPrompt();
    if (!queued) return;
    queuedPromptRef.current = null;
    // Guarantee clean thread even when mounted directly via Suspense fallback.
    activeRequestIdRef.current += 1;
    conversationIdRef.current = null;
    setCurrentConversationId(null);
    savedIdsRef.current = new Set();
    savingIdsRef.current = new Set();
    restoredForUserIdRef.current = user?.id ?? "__fresh__";
    setMessages([]);
    setText(queued);
    const timer = window.setTimeout(() => {
      if (!isSendingRef.current) {
        isSendingRef.current = true;
        setText("");
        track("mitra_ai_message");
        void Promise.resolve(sendMessage({ text: queued }))
          .catch((cause) => {
            console.error("Unable to send Mitra message", cause);
          })
          .finally(() => {
            isSendingRef.current = false;
          });
      }
    }, 90);
    return () => window.clearTimeout(timer);
  }, [open, panelReady, sendMessage, user?.id, setMessages]);

  useEffect(() => {
    const handleExternalOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string; openHistory?: boolean }>).detail;
      openMitra(typeof detail?.prompt === "string" ? detail.prompt : undefined);
      if (detail?.openHistory) {
        setSidebarOpen(true);
      }
    };
    window.addEventListener("marketmitra:open-mitra-ai", handleExternalOpen);
    return () => window.removeEventListener("marketmitra:open-mitra-ai", handleExternalOpen);
  }, [openMitra]);

  const closeMitra = useCallback(() => {
    setPanelReady(false);
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);

    if (panelPosition) {
      savePosition(PANEL_STORAGE_KEY, panelPosition);
    }

    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, 220);
  }, [panelPosition]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const enterLiveVoice = useCallback(
    (mode: MitraLiveDisplayMode) => {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(8);
        } catch {
          // Ignore vibration block
        }
      }
      if (mic.listening) mic.stop();
      speech.stop();
      setSidebarOpen(false);
      committedVoiceTurnIdsRef.current.clear();
      setLiveInterimTurns([]);
      setLiveVoiceMode(mode);
    },
    [mic, speech],
  );

  const exitLiveVoice = useCallback(() => {
    setLiveInterimTurns([]);
    setLiveVoiceMode(null);
  }, []);

  const commitVoiceTurns = useCallback(
    (turns: MitraLiveCaption[], forceAll: boolean) => {
      const toAppend: Array<{
        id: string;
        role: "user" | "assistant";
        parts: Array<{ type: "text"; text: string }>;
      }> = [];
      const nextInterim: MitraLiveCaption[] = [];

      for (const turn of turns) {
        const cleaned = turn.text.trim();
        if (!cleaned) continue;
        const msgId = `voice-${turn.id}`;
        if (committedVoiceTurnIdsRef.current.has(msgId)) continue;

        if (turn.isFinal || forceAll) {
          committedVoiceTurnIdsRef.current.add(msgId);
          toAppend.push({
            id: msgId,
            role: turn.speaker === "user" ? "user" : "assistant",
            parts: [{ type: "text", text: cleaned }],
          });
        } else {
          nextInterim.push(turn);
        }
      }

      if (toAppend.length > 0) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const unique = toAppend.filter((m) => !existingIds.has(m.id));
          if (unique.length === 0) return prev;
          return [...prev, ...unique];
        });
      }

      setLiveInterimTurns(forceAll ? [] : nextInterim);
    },
    [setMessages],
  );

  const handleSyncPopupTurns = useCallback(
    (turns: MitraLiveCaption[]) => {
      commitVoiceTurns(turns, false);
    },
    [commitVoiceTurns],
  );

  const handleFlushPopupTurns = useCallback(
    (turns: MitraLiveCaption[]) => {
      commitVoiceTurns(turns, true);
    },
    [commitVoiceTurns],
  );

  const isDirectCall = liveVoiceMode === "call";
  const isPopupVoice = liveVoiceMode === "popup";

  /*
   * ---------------------------------------------------------
   * Chat Sessions & History Management
   * ---------------------------------------------------------
   */

  const refreshSessions = useCallback(async () => {
    if (!user) {
      setSessions([]);
      return;
    }
    setLoadingSessions(true);
    try {
      const list = await listUserConversations(user.id);
      setSessions(list);
    } catch (err) {
      console.error("Unable to load chat sessions", err);
    } finally {
      setLoadingSessions(false);
    }
  }, [user]);

  useEffect(() => {
    if (open && user) {
      void refreshSessions();
    }
  }, [open, user, refreshSessions]);

  /*
   * ---------------------------------------------------------
   * Session-scoped conversation initialization (sessionStorage)
   * - New app / browser session -> always starts a brand-new empty chat
   * - Same active session -> seamlessly stays in the ongoing session chat
   * - Past conversations remain accessible in the chat history sidebar
   * ---------------------------------------------------------
   */

  useEffect(() => {
    if (!userId) {
      restoredForUserIdRef.current = null;
      conversationIdRef.current = null;
      setCurrentConversationId(null);
      savedIdsRef.current = new Set();
      savingIdsRef.current = new Set();
      setMessages([]);
      return;
    }

    // Only restore once per authenticated user id so auth token refreshes never
    // wipe or overwrite newly sent messages or active streams.
    if (restoredForUserIdRef.current === userId) {
      return;
    }
    restoredForUserIdRef.current = userId;

    const activeSessionChatId = readSessionChatId(userId);
    if (!activeSessionChatId) {
      conversationIdRef.current = null;
      setCurrentConversationId(null);
      savedIdsRef.current = new Set();
      savingIdsRef.current = new Set();
      setMessages([]);
      return;
    }

    let cancelled = false;
    const restoreRequestEpoch = activeRequestIdRef.current;

    void (async () => {
      try {
        const thread = await loadThread(activeSessionChatId, userId);

        if (
          cancelled ||
          activeRequestIdRef.current !== restoreRequestEpoch ||
          isSendingRef.current
        ) {
          return;
        }

        if (!thread) {
          writeSessionChatId(userId, null);
          conversationIdRef.current = null;
          setCurrentConversationId(null);
          savedIdsRef.current = new Set();
          savingIdsRef.current = new Set();
          setMessages([]);
          return;
        }

        conversationIdRef.current = thread.id;
        setCurrentConversationId(thread.id);
        savedIdsRef.current = new Set(thread.messages.map((message) => message.id));
        savingIdsRef.current = new Set();
        setMessages(thread.messages);
      } catch (cause) {
        console.error("Unable to restore active session chat", cause);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, setMessages]);

  /*
   * ---------------------------------------------------------
   * Save conversation
   * ---------------------------------------------------------
   */

  useEffect(() => {
    if (!userId || busy || messages.length === 0) {
      return;
    }

    let cancelled = false;

    void (async () => {
      for (const message of messages) {
        if (cancelled) return;

        if (message.role !== "user" && message.role !== "assistant") {
          continue;
        }

        if (savedIdsRef.current.has(message.id) || savingIdsRef.current.has(message.id)) {
          continue;
        }

        savingIdsRef.current.add(message.id);

        try {
          if (!conversationIdRef.current) {
            conversationIdRef.current = await createThread(userId, lang);
            setCurrentConversationId(conversationIdRef.current);
            writeSessionChatId(userId, conversationIdRef.current);
          }

          await saveMessage({
            conversationId: conversationIdRef.current,
            userId,
            role: message.role,
            message,
          });

          savedIdsRef.current.add(message.id);
          savingIdsRef.current.delete(message.id);

          if (
            message.role === "user" &&
            !titledConversationsRef.current.has(conversationIdRef.current)
          ) {
            const msgText = message.parts
              .map((p) => (p.type === "text" ? p.text : ""))
              .join("")
              .trim();
            if (msgText && !isGreetingOnlyText(msgText)) {
              const title = await titleThread(conversationIdRef.current, message);
              if (title) {
                titledConversationsRef.current.add(conversationIdRef.current);
                void refreshSessions();
              }
            }
          }
        } catch (cause) {
          savingIdsRef.current.delete(message.id);
          console.error("Unable to save this message", cause);
          return;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [messages, busy, userId, lang, refreshSessions]);

  useEffect(() => {
    if (error) {
      track("mitra_ai_error");
    }
  }, [error]);

  /*
   * ---------------------------------------------------------
   * Composer focus
   * ---------------------------------------------------------
   */

  useEffect(() => {
    if (!open) return;

    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 240);

    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (open && status === "ready") {
      inputRef.current?.focus();
    }
  }, [open, status]);

  /*
   * ---------------------------------------------------------
   * Chat session actions & voice integration
   * ---------------------------------------------------------
   */

  const handleNewChat = useCallback(() => {
    activeRequestIdRef.current += 1;
    isSendingRef.current = false;
    clearError();
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);
    setGreetingIndex((prev) => (prev + 1) % copy.greetingPrompts.en.length);
    void stopChat();
    speech.stop();
    cancelLongPress();
    setRevealedUserActionsId(null);
    setEditingMessageId(null);
    setEditingText("");
    if (user) {
      writeSessionChatId(user.id, null);
    }
    conversationIdRef.current = null;
    setCurrentConversationId(null);
    savedIdsRef.current = new Set();
    savingIdsRef.current = new Set();
    setMessages([]);
    setText("");
    if (!isDesktop) {
      setSidebarOpen(false);
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [user, clearError, stopChat, speech, cancelLongPress, setMessages, isDesktop]);

  const handleSelectSession = useCallback(
    async (sessionId: string) => {
      if (!user || sessionId === currentConversationId || busy || isSendingRef.current) return;
      const requestEpoch = ++activeRequestIdRef.current;
      clearError();
      void stopChat();
      speech.stop();
      cancelLongPress();
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");
      try {
        const thread = await loadThread(sessionId, user.id);
        if (!thread || activeRequestIdRef.current !== requestEpoch) return;
        conversationIdRef.current = thread.id;
        setCurrentConversationId(thread.id);
        writeSessionChatId(user.id, thread.id);
        savedIdsRef.current = new Set(thread.messages.map((m) => m.id));
        savingIdsRef.current = new Set();
        setMessages(thread.messages);
        if (!isDesktop) {
          setSidebarOpen(false);
        }
      } catch (err) {
        console.error("Unable to load chat session", err);
      }
    },
    [
      user,
      currentConversationId,
      busy,
      clearError,
      stopChat,
      speech,
      cancelLongPress,
      setMessages,
      isDesktop,
    ],
  );

  const handleDeleteSession = useCallback((sessionId: string) => {
    setPendingDeleteSessionId(sessionId);
  }, []);

  const cancelDeleteSession = useCallback(() => {
    if (deletingSession) return;
    setPendingDeleteSessionId(null);
  }, [deletingSession]);

  const confirmDeleteSession = useCallback(async () => {
    if (!user || !pendingDeleteSessionId || deletingSession) return;
    const sessionId = pendingDeleteSessionId;
    setDeletingSession(true);
    try {
      await deleteThread(sessionId, user.id);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (conversationIdRef.current === sessionId) {
        handleNewChat();
      }
      setPendingDeleteSessionId(null);
    } catch (err) {
      console.error("Unable to delete chat session", err);
    } finally {
      setDeletingSession(false);
    }
  }, [user, pendingDeleteSessionId, deletingSession, handleNewChat]);

  useEffect(() => {
    if (!pendingDeleteSessionId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelDeleteSession();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingDeleteSessionId, cancelDeleteSession]);

  const handleTogglePin = useCallback((sessionId: string) => {
    setPinnedSessionIds((prev) => {
      const exists = prev.includes(sessionId);
      const next = exists ? prev.filter((id) => id !== sessionId) : [sessionId, ...prev];
      writePinnedThreadIds(next);
      return next;
    });
  }, []);

  const handleClearEmptyChats = useCallback(
    async (ids: string[]) => {
      if (!user || ids.length === 0 || clearingEmptyChats) return;
      setClearingEmptyChats(true);
      try {
        await deleteThreads(ids, user.id);
        const removedSet = new Set(ids);
        setSessions((prev) => prev.filter((s) => !removedSet.has(s.id)));
      } catch (err) {
        console.error("Unable to clear empty chats", err);
      } finally {
        setClearingEmptyChats(false);
      }
    },
    [user, clearingEmptyChats],
  );

  const handleToggleSpeak = useCallback(
    (messageId: string, body: string) => {
      if (speakingMessageId === messageId && speech.speaking) {
        speech.stop();
        setSpeakingMessageId(null);
        return;
      }
      speech.stop();
      setSpeakingMessageId(messageId);
      speech.speak(body);
    },
    [speakingMessageId, speech],
  );

  const handleStopStreaming = useCallback(() => {
    vibrateLight(6);
    activeRequestIdRef.current += 1;
    isSendingRef.current = false;
    speech.stop();
    setSpeakingMessageId(null);
    stopChat();
  }, [speech, stopChat]);

  const send = useCallback(
    (value: string) => {
      const currentAttachment = attachedImage;
      const fallbackText = currentAttachment
        ? currentAttachment.kind === "receipt"
          ? lang === "mr"
            ? "या बाजार पावतीमधील दर, वजन आणि निव्वळ रक्कम तपासून सांगा."
            : lang === "hi"
              ? "इस बाज़ार रसीद के भाव, वजन और शुद्ध राशि की जाँच करके बताएं।"
              : "Read this market bill/receipt and summarize the commodity, rate per quintal, deductions, and net amount."
          : lang === "mr"
            ? "या पीक/पानाच्या फोटोची तपासणी करून संभाव्य समस्या व सुरक्षित उपाय सांगा."
            : lang === "hi"
              ? "इस फसल/पत्ती की फ़ोटो देखकर संभावित समस्या और सुरक्षित उपाय बताएं।"
              : "Inspect this crop leaf photo, describe visible signs, likely causes, and safe field checks."
        : "";
      const trimmed = (value.trim() || fallbackText).trim();

      if (!trimmed || busy || isSendingRef.current) return;

      vibrateLight(6);
      isSendingRef.current = true;
      const requestId = ++activeRequestIdRef.current;

      pendingImageRef.current = currentAttachment;
      setAttachedImage(null);
      clearError();
      cancelLongPress();
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");
      setText("");
      speech.stop();
      setSpeakingMessageId(null);

      track("mitra_ai_message");
      preloadResponseRenderer();

      void Promise.resolve(
        sendMessage({
          text: trimmed,
        }),
      )
        .catch((cause) => {
          console.error("Unable to send Mitra message", cause);
        })
        .finally(() => {
          if (activeRequestIdRef.current === requestId) {
            isSendingRef.current = false;
          }
        });

      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    },
    [
      attachedImage,
      lang,
      busy,
      clearError,
      cancelLongPress,
      preloadResponseRenderer,
      sendMessage,
      speech,
    ],
  );

  useEffect(() => {
    if (mic.listening && mic.transcript) {
      setText(mic.transcript);
    }
  }, [mic.listening, mic.transcript]);

  useEffect(() => {
    if (mic.listening) {
      pendingVoice.current = true;
      return;
    }

    if (pendingVoice.current) {
      pendingVoice.current = false;

      const spoken = mic.transcript.trim();

      if (spoken) {
        setMicTranscript("");
        send(spoken);
      }
    }
  }, [mic.listening, mic.transcript, setMicTranscript, send]);

  /*
   * ---------------------------------------------------------
   * Latest assistant answer & normalized unique messages
   * ---------------------------------------------------------
   */

  const renderedMessages = useMemo(() => {
    const seenIds = new Set<string>();
    const list: Array<{
      message: (typeof messages)[number];
      id: string;
      body: string;
      hasTrace: boolean;
      precedingUserPrompt: string;
    }> = [];
    const lastIdx = messages.length - 1;
    let latestSeenUserText = "";

    for (let i = 0; i < messages.length; i += 1) {
      const message = messages[i];
      if (!message) continue;
      if (message.role !== "user" && message.role !== "assistant") continue;
      const rawBody = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
      if (message.role === "user") {
        latestSeenUserText = rawBody.trim();
      }
      const isStreamingThisMessage =
        status === "streaming" && message.role === "assistant" && i === lastIdx;
      const body =
        message.role === "assistant"
          ? cleanStreamingMarkdown(rawBody, isStreamingThisMessage)
          : rawBody;
      const trimmedBody = body.trim();
      const hasTrace =
        message.role === "assistant" && extractRealThinkingTrace(message.parts, lang).hasContent;
      // Never show a misleading completed thinking trace chip above a failed empty turn
      if (!trimmedBody && !(hasTrace && i === lastIdx && busy)) continue;
      const stableId = message.id || `${message.role}-${i}`;
      if (seenIds.has(stableId)) continue;

      // Guard against consecutive duplicate assistant bubbles for the same turn
      const prev = list[list.length - 1];
      if (
        trimmedBody &&
        message.role === "assistant" &&
        prev?.message.role === "assistant" &&
        prev.body.trim() === trimmedBody
      ) {
        continue;
      }

      seenIds.add(stableId);
      list.push({
        message,
        id: stableId,
        body,
        hasTrace,
        precedingUserPrompt: latestSeenUserText,
      });
    }

    return list;
  }, [messages, status, lang, busy]);

  const lastAssistantText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const message = messages[i];

      if (message?.role !== "assistant") {
        continue;
      }

      const body = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");

      if (body.trim()) {
        return body;
      }
    }

    return "";
  }, [messages]);

  useEffect(() => {
    if (!settings.voice.autoPlay || busy || !lastAssistantText) {
      return;
    }

    if (spokenRef.current === lastAssistantText) {
      return;
    }

    spokenRef.current = lastAssistantText;

    speech.speak(lastAssistantText);
  }, [settings.voice.autoPlay, busy, lastAssistantText, speech]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "assistant") {
        return messages[i]!.id;
      }
    }

    return null;
  }, [messages]);

  useEffect(() => {
    if (busy) {
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");
    }
  }, [busy]);

  const startEditingMessage = useCallback(
    (messageId: string, body: string) => {
      if (busy) return;
      cancelLongPress();
      setRevealedUserActionsId(null);
      setEditingMessageId(messageId);
      setEditingText(body);
    },
    [busy, cancelLongPress],
  );

  const cancelEditingMessage = useCallback(() => {
    setEditingMessageId(null);
    setEditingText("");
  }, []);

  const removeTailFromPersistence = useCallback(
    (removedIds: string[]) => {
      for (const id of removedIds) {
        savedIdsRef.current.delete(id);
      }
      const activeConversationId = conversationIdRef.current;
      if (user && activeConversationId && removedIds.length > 0) {
        void deleteThreadMessages(activeConversationId, user.id, removedIds).catch((cause) => {
          console.error("Unable to remove messages from chat history", cause);
        });
      }
    },
    [user],
  );

  const deleteUserMessageFromHere = useCallback(
    (messageId: string) => {
      if (busy || isSendingRef.current) return;
      const targetIndex = messages.findIndex((m) => m.id === messageId && m.role === "user");
      if (targetIndex < 0) return;

      activeRequestIdRef.current += 1;
      clearError();
      setLiveVoiceMode(null);
      setLiveInterimTurns([]);
      void stopChat();
      cancelLongPress();
      speech.stop();
      setSpeakingMessageId(null);
      spokenRef.current = "";
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");

      const removed = messages.slice(targetIndex);
      const remaining = messages.slice(0, targetIndex);

      removeTailFromPersistence(removed.map((m) => m.id));
      setMessages(remaining);
    },
    [
      busy,
      clearError,
      stopChat,
      cancelLongPress,
      messages,
      removeTailFromPersistence,
      setMessages,
      speech,
    ],
  );

  const saveAndRegenerateEditedMessage = useCallback(() => {
    const trimmed = editingText.trim();
    if (!trimmed || busy || isSendingRef.current || !editingMessageId) return;
    const targetIndex = messages.findIndex((m) => m.id === editingMessageId && m.role === "user");
    if (targetIndex < 0) return;

    vibrateLight(6);
    isSendingRef.current = true;
    const requestId = ++activeRequestIdRef.current;

    clearError();
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);
    void stopChat();
    cancelLongPress();
    speech.stop();
    setSpeakingMessageId(null);
    spokenRef.current = "";
    setRevealedUserActionsId(null);
    setEditingMessageId(null);
    setEditingText("");

    const removed = messages.slice(targetIndex);
    const remaining = messages.slice(0, targetIndex);

    removeTailFromPersistence(removed.map((m) => m.id));
    setMessages(remaining);

    track("mitra_ai_message");
    preloadResponseRenderer();

    void Promise.resolve(
      sendMessage({
        text: trimmed,
      }),
    )
      .catch((cause) => {
        console.error("Unable to resend edited Mitra message", cause);
      })
      .finally(() => {
        if (activeRequestIdRef.current === requestId) {
          isSendingRef.current = false;
        }
      });
  }, [
    editingText,
    editingMessageId,
    busy,
    clearError,
    stopChat,
    cancelLongPress,
    messages,
    removeTailFromPersistence,
    setMessages,
    speech,
    preloadResponseRenderer,
    sendMessage,
  ]);

  const retry = useCallback(
    (messageId?: string) => {
      if (busy || isSendingRef.current) return;

      vibrateLight(6);
      isSendingRef.current = true;
      const requestId = ++activeRequestIdRef.current;

      clearError();
      cancelLongPress();
      setRevealedUserActionsId(null);
      speech.stop();
      setSpeakingMessageId(null);
      spokenRef.current = "";

      track("mitra_ai_retry");

      // If the latest message is an empty/failed assistant bubble or user turn without reply,
      // re-run cleanly via regenerate() or re-sending the failed user turn
      const tail = messages[messages.length - 1];
      const tailHasText =
        tail?.role === "assistant" &&
        tail.parts.some((p) => p.type === "text" && p.text.trim().length > 0);
      const targetMsgId = messageId && tailHasText ? messageId : undefined;

      void Promise.resolve(targetMsgId ? regenerate({ messageId: targetMsgId }) : regenerate())
        .catch((cause) => {
          console.error("Unable to regenerate Mitra reply", cause);
        })
        .finally(() => {
          if (activeRequestIdRef.current === requestId) {
            isSendingRef.current = false;
          }
        });
    },
    [busy, messages, clearError, cancelLongPress, regenerate, speech],
  );

  /*
   * ---------------------------------------------------------
   * Derived values (strictly after all hooks)
   * ---------------------------------------------------------
   */

  const coarsePointer =
    typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const simplifyMotion = reducedMotion || coarsePointer;

  const activeGreetingPrompt =
    copy.greetingPrompts[lang][greetingIndex % copy.greetingPrompts[lang].length] ??
    copy.greetingPrompts[lang][0];

  const latestMessage = messages[messages.length - 1];
  const latestAssistantStreamingBody =
    latestMessage?.role === "assistant"
      ? cleanStreamingMarkdown(
          latestMessage.parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
          true,
        ).trim()
      : "";
  const latestAssistantHasTrace =
    latestMessage?.role === "assistant" &&
    extractRealThinkingTrace(latestMessage.parts, lang).hasContent;
  const showWaitingLoader =
    busy && latestAssistantStreamingBody.length === 0 && !latestAssistantHasTrace;

  const isAbortError =
    error instanceof Error && (error.name === "AbortError" || /abort/i.test(error.message));
  const latestRendered = renderedMessages[renderedMessages.length - 1];
  const hasValidLatestAssistantReply =
    latestRendered?.message.role === "assistant" && latestRendered.body.trim().length > 0;
  const showErrorCard = Boolean(error) && !busy && !isAbortError && !hasValidLatestAssistantReply;

  /*
   * ---------------------------------------------------------
   * Status
   * ---------------------------------------------------------
   */

  const voiceStatus = speech.error
    ? speech.error
    : mic.listening
      ? copy.listening[lang]
      : speech.speaking
        ? copy.speaking[lang]
        : mic.failed
          ? copy.micFailed[lang]
          : mic.supported
            ? copy.micIdle[lang]
            : copy.micUnsupported[lang];

  const hasBottomNav = pathname !== "/" && !pathname.startsWith("/admin");

  const keyboardOpen = keyboardInset > 0;

  const hideOrb = keyboardOpen || (open && !isDesktop);

  const mobilePanelStyle = viewportHeight
    ? {
        height: `${viewportHeight}px`,
      }
    : undefined;

  if (pathname.startsWith("/admin") || flag?.enabled === false) {
    return null;
  }

  return (
    <>
      {/*
       * =====================================================
       * CLOSED DESKTOP ORB
       * =====================================================
       */}

      {!open && (
        <button
          type="button"
          onClick={(event) => {
            if (orbDragRef.current.moved) {
              orbDragRef.current.moved = false;
              event.preventDefault();
              return;
            }

            openMitra();
          }}
          onPointerDown={simplifyMotion ? undefined : handleOrbPointerDown}
          onPointerMove={simplifyMotion ? undefined : handleOrbPointerMove}
          onPointerUp={simplifyMotion ? undefined : handleOrbPointerUp}
          aria-label={copy.open[lang]}
          aria-expanded={false}
          aria-hidden={hideOrb}
          tabIndex={hideOrb ? -1 : 0}
          style={
            orbPosition
              ? {
                  left: `${orbPosition.x}px`,
                  top: `${orbPosition.y}px`,
                  right: "auto",
                  bottom: "auto",
                }
              : undefined
          }
          className={[
            "fixed bottom-24 right-4 z-[38] hidden place-items-center md:grid lg:bottom-6 lg:right-6",
            "size-12 lg:size-14",
            "touch-none select-none",
            "cursor-grab active:cursor-grabbing",
            "rounded-full border border-[#EAECEB] bg-white dark:border-white/10 dark:bg-[#1C2420]",
            "shadow-[0_10px_28px_-10px_rgba(17,24,39,0.2)] dark:shadow-none",
            "transition-[transform,opacity] duration-200",
            simplifyMotion ? "" : "hover:scale-105 active:scale-95",
            hideOrb ? "pointer-events-none scale-90 opacity-0" : "opacity-100",
          ].join(" ")}
        >
          <MitraBrandMark size={26} />
        </button>
      )}

      {/*
       * =====================================================
       * DESKTOP PANEL
       * =====================================================
       */}

      {open && isDesktop && panelPosition && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.title[lang]}
          data-no-tab-swipe="true"
          style={{
            left: `${panelPosition.x}px`,
            top: `${panelPosition.y}px`,
            width: `${panelSize.width}px`,
            height: `${panelSize.height}px`,
          }}
          className={[
            "fixed z-50",
            "min-w-[380px] max-w-[840px] min-h-[460px] max-h-[82vh]",
            isResizing ? "" : "transition-[opacity,transform] duration-300 ease-out",
            panelReady
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-3 scale-[0.985] opacity-0",
          ].join(" ")}
        >
          <div className="mm-mitra-pure-white mm-mitra-ui relative flex h-full min-h-0 flex-col overflow-hidden rounded-[20px] border border-[#E5E7EB] bg-[#FFFFFF] shadow-[0_24px_60px_-20px_rgba(17,24,39,0.14)] dark:border-white/[0.08] dark:bg-[#000000] dark:shadow-none">
            {/* Floating Liquid-Glass Pill Header (Desktop) — messages glide cleanly beneath */}
            <header
              onPointerDown={handlePanelPointerDown}
              onPointerMove={handlePanelPointerMove}
              onPointerUp={handlePanelPointerUp}
              className="pointer-events-none absolute inset-x-0 top-0 z-30 flex cursor-grab touch-none select-none items-center justify-between gap-2 px-3.5 pt-3 pb-5 active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 -z-10 ${
                  isDirectCall
                    ? "bg-gradient-to-b from-[#FFFFFF]/95 via-[#FFFFFF]/65 to-transparent dark:from-[#000000]/95 dark:via-[#000000]/65 dark:to-transparent"
                    : "bg-gradient-to-b from-white/95 via-white/75 to-transparent dark:from-[#0B0F0D]/95 dark:via-[#0B0F0D]/75 dark:to-transparent"
                }`}
              />

              {/* Left floating Back / Close circular pill */}
              <button
                type="button"
                onClick={isDirectCall ? exitLiveVoice : closeMitra}
                aria-label={copy.close[lang]}
                className="pointer-events-auto press grid size-9 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/88 text-[#14532D] shadow-[0_6px_18px_-8px_rgba(15,23,42,0.2)] backdrop-blur-xl transition-colors hover:bg-white dark:border-white/[0.12] dark:bg-[#141A17]/88 dark:text-[#34D399] dark:shadow-none dark:hover:bg-[#1C2420]"
              >
                {isDirectCall ? <ChevronLeft className="size-4.5" /> : <X className="size-4" />}
              </button>

              {/* Center sleek floating pill: History toggle + Leaf + Mitra AI */}
              <div className="pointer-events-auto flex h-9 min-w-0 items-center gap-1.5 rounded-full border border-emerald-950/10 bg-white/88 px-2.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141A17]/88 dark:shadow-none">
                {!isDirectCall && (
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    title={sidebarOpen ? "Hide chat history" : "Show chat history"}
                    aria-label={sidebarOpen ? "Hide chat history" : "Show chat history"}
                    aria-expanded={sidebarOpen}
                    className="press grid size-7 shrink-0 place-items-center rounded-full text-[#4B5563] transition-colors hover:bg-emerald-950/[0.06] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-white/[0.08] dark:hover:text-[#34D399]"
                  >
                    {sidebarOpen ? (
                      <PanelLeftClose className="size-3.5" />
                    ) : (
                      <PanelLeft className="size-3.5" />
                    )}
                  </button>
                )}
                <MitraBrandMark size={22} className="shrink-0" />
                <p className="mm-mitra-wordmark truncate pr-1 text-[14.5px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F2F5F3]">
                  {copy.title[lang]}
                </p>
                <span
                  className="hidden items-center text-[#9CA3AF] dark:text-[#9AA8A0]/60 xl:inline-flex"
                  title={copy.dragHint[lang]}
                >
                  <GripHorizontal className="size-3.5" />
                </span>
              </div>

              {/* Right floating New Chat circular pill */}
              {!isDirectCall ? (
                <button
                  type="button"
                  onClick={handleNewChat}
                  title={copy.newChat[lang]}
                  aria-label={copy.newChat[lang]}
                  className="pointer-events-auto press grid size-9 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/88 text-[#14532D] shadow-[0_6px_18px_-8px_rgba(15,23,42,0.2)] backdrop-blur-xl transition-colors hover:bg-white dark:border-white/[0.12] dark:bg-[#141A17]/88 dark:text-[#34D399] dark:shadow-none dark:hover:bg-[#1C2420]"
                >
                  <Plus className="size-4" />
                </button>
              ) : (
                <span className="size-9 shrink-0" aria-hidden="true" />
              )}
            </header>

            <div
              className={`relative flex min-h-0 flex-1 overflow-hidden transition-colors duration-200 ${
                isDirectCall ? "bg-[#FFFFFF] dark:bg-[#000000]" : "bg-white dark:bg-[#0B0F0D]"
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                {isDirectCall ? (
                  <motion.div
                    key="desktop-live-call"
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full min-h-0 flex-1 overflow-hidden will-change-[transform,opacity]"
                  >
                    <MitraLiveVoicePanel
                      mode="call"
                      onExit={exitLiveVoice}
                      onNavigateClose={closeMitra}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="desktop-chat"
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full min-w-0 flex-1 overflow-hidden"
                  >
                    {sidebarOpen && (
                      <ChatHistorySidebar
                        sessions={sessions}
                        currentId={currentConversationId}
                        loading={loadingSessions}
                        pinnedIds={pinnedSessionIds}
                        onSelect={handleSelectSession}
                        onNewChat={handleNewChat}
                        onDelete={handleDeleteSession}
                        onTogglePin={handleTogglePin}
                        onClearEmpty={(ids) => void handleClearEmptyChats(ids)}
                        clearingEmpty={clearingEmptyChats}
                      />
                    )}

                    <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0B0F0D]">
                      {messages.length === 0 ? (
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-6 dark:bg-[#0B0F0D]">
                          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-1 flex-col items-center justify-center pt-16 pb-8">
                            <div className="flex w-full flex-col items-center">
                              <div className="flex flex-col items-center text-center">
                                <MitraBrandMark size={52} className="mb-4" />
                                <h2 className="mm-mitra-hero max-w-[20rem] text-[25px] font-semibold leading-[1.22] tracking-[-0.02em] text-[#111827] dark:text-[#F2F5F3] sm:max-w-md sm:text-[28px]">
                                  {activeGreetingPrompt}
                                </h2>
                                <div className="mt-3 flex items-center gap-2">
                                  <CropStudioIcon
                                    id={farmMemory.crop}
                                    className="size-6 shrink-0"
                                  />
                                  <MitraFarmMemoryPill
                                    memory={farmMemory}
                                    lang={lang}
                                    onSave={handleSaveFarmMemory}
                                  />
                                </div>
                              </div>

                              <div className="mt-7 flex w-full max-w-[31rem] flex-col items-start">
                                {attachedImage && (
                                  <AttachedImagePreviewPill
                                    image={attachedImage}
                                    lang={lang}
                                    onRemove={() => setAttachedImage(null)}
                                  />
                                )}
                                <div
                                  data-active={
                                    text.trim().length > 0 || attachedImage ? "true" : undefined
                                  }
                                  className="mm-mitra-glow-shell w-full transition-all duration-300"
                                >
                                  <span aria-hidden="true" className="mm-mitra-glow-ring" />
                                  <form
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      if (!text.trim() && !attachedImage) {
                                        inputRef.current?.focus();
                                        return;
                                      }
                                      if (!busy) {
                                        send(text);
                                      }
                                    }}
                                    className="relative z-10 flex w-full items-center gap-2 rounded-full bg-white py-1.5 pl-2.5 pr-1.5 dark:bg-[#1C2420]"
                                  >
                                    <MitraAttachMenu
                                      lang={lang}
                                      disabled={busy}
                                      cropName={primaryCropName}
                                      place={normalizedPlaceLabel || null}
                                      onAttachImage={setAttachedImage}
                                      onQuickPrompt={(p) => send(p)}
                                    />

                                    <textarea
                                      ref={inputRef}
                                      value={text}
                                      rows={1}
                                      onChange={(event) => {
                                        const val = event.currentTarget.value;
                                        if (val.trim()) preloadResponseRenderer();
                                        setText(val);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          if ((text.trim() || attachedImage) && !busy) {
                                            send(text);
                                          }
                                        }
                                      }}
                                      placeholder={copy.placeholder[lang]}
                                      className="max-h-24 min-h-[38px] flex-1 resize-none border-0 bg-transparent px-0 py-2 text-[15px] leading-snug text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                    />

                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!mic.supported}
                                        onClick={() => (mic.listening ? mic.stop() : mic.start())}
                                        aria-label={
                                          mic.listening ? copy.stopMic[lang] : copy.mic[lang]
                                        }
                                        title={mic.listening ? copy.stopMic[lang] : copy.mic[lang]}
                                        className={[
                                          "press relative grid size-9 place-items-center rounded-full transition-colors disabled:opacity-35",
                                          mic.listening
                                            ? "bg-[#14532D] text-white dark:bg-[#0D7A43] dark:text-[#F2F5F3]"
                                            : "text-[#14532D] hover:bg-[#F3F7F4] dark:text-[#34D399] dark:hover:bg-[#25302B]",
                                        ].join(" ")}
                                      >
                                        {mic.listening ? (
                                          <Square className="size-3 fill-current" />
                                        ) : (
                                          <Mic className="size-[18px]" strokeWidth={1.9} />
                                        )}
                                      </button>

                                      {text.trim().length > 0 || attachedImage ? (
                                        <button
                                          type="submit"
                                          disabled={busy}
                                          aria-label="Send message"
                                          className="press grid size-10 place-items-center rounded-full bg-[#14532D] text-white transition-[background-color,transform] duration-150 hover:bg-[#114425] active:scale-95 disabled:pointer-events-none disabled:opacity-60 dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                        >
                                          <ArrowUp className="size-[18px] stroke-[2.2]" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => enterLiveVoice("call")}
                                          aria-label={
                                            lang === "mr"
                                              ? "व्हॉइस मोड"
                                              : lang === "hi"
                                                ? "वॉइस मोड"
                                                : "Voice mode"
                                          }
                                          className="press grid size-10 place-items-center rounded-full bg-[#059669] text-white shadow-[0_4px_12px_-3px_rgba(5,150,105,0.45)] transition-[background-color,transform] duration-150 hover:bg-[#047857] active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-[#10B981] dark:text-[#042316] dark:shadow-none dark:hover:bg-[#34D399]"
                                        >
                                          <AudioLines className="size-[18px]" strokeWidth={2.1} />
                                        </button>
                                      )}
                                    </div>
                                  </form>
                                </div>
                              </div>

                              <ul className="mt-6 mb-4 w-full max-w-[29.5rem] space-y-2.5">
                                {dynamicSuggestions.slice(0, 3).map((item, idx) => {
                                  const Icon =
                                    idx === 0 ? Store : idx === 1 ? TrendingUp : Droplets;
                                  const badgeCls =
                                    idx === 0
                                      ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                                      : idx === 1
                                        ? "bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                                        : "bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300";
                                  return (
                                    <motion.li
                                      key={item.label}
                                      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{
                                        duration: 0.24,
                                        delay: idx * 0.04,
                                        ease: [0.22, 1, 0.36, 1],
                                      }}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => send(item.prompt)}
                                        className="group flex w-full items-center gap-3 rounded-2xl border border-black/[0.06] bg-[#F7FAF8] p-3.5 text-left transition-[background-color,border-color,transform] duration-150 ease-out hover:border-emerald-600/25 hover:bg-emerald-50/45 active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#141A17] dark:hover:border-emerald-400/25 dark:hover:bg-[#19211D]"
                                      >
                                        <span
                                          className={`grid size-9 shrink-0 place-items-center rounded-xl ${badgeCls}`}
                                        >
                                          <Icon className="size-4" strokeWidth={2.1} />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate text-[13.5px] font-bold leading-snug text-[#0B120E] dark:text-[#F4F7F5]">
                                            {item.label}
                                          </span>
                                          <span className="mt-0.5 block truncate text-[11.5px] font-medium text-[#506258] dark:text-[#93A69B]">
                                            {item.prompt}
                                          </span>
                                        </span>
                                        <ArrowRight
                                          className="size-3.5 shrink-0 text-[#9CA3AF] transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-[#059669] dark:text-[#93A69B]/70 dark:group-hover:text-[#34D399]"
                                          strokeWidth={2}
                                        />
                                      </button>
                                    </motion.li>
                                  );
                                })}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Conversation className="min-h-0 flex-1 bg-white dark:bg-black">
                            <ConversationContent className="mx-auto w-full max-w-3xl gap-5 bg-white px-4 pt-16 pb-24 dark:bg-black sm:px-6">
                              {renderedMessages.map(
                                ({ message, id, body, precedingUserPrompt }) => {
                                  const isAssistant = message.role === "assistant";
                                  const isStreamingMessage =
                                    status === "streaming" && isAssistant && id === lastAssistantId;
                                  const isLatestAssistant = isAssistant && id === lastAssistantId;

                                  return (
                                    <Message
                                      from={message.role}
                                      key={id}
                                      className={isAssistant ? "w-full max-w-full" : "max-w-[85%]"}
                                    >
                                      {isAssistant ? (
                                        <div className="w-full min-w-0">
                                          <MitraThinkingTrace
                                            parts={message.parts}
                                            isStreaming={busy && isLatestAssistant}
                                            hasBody={body.length > 0}
                                            lang={lang}
                                            profileSummary={profileSummary}
                                          />
                                          {body.length > 0 && (
                                            <MessageContent
                                              data-selectable="true"
                                              data-streaming={
                                                isStreamingMessage ? "true" : undefined
                                              }
                                              className="mm-mitra-prose w-full min-w-0 max-w-full overflow-visible bg-transparent p-0"
                                            >
                                              <MessageResponse isAnimating={isStreamingMessage}>
                                                {body}
                                              </MessageResponse>
                                            </MessageContent>
                                          )}

                                          {!isStreamingMessage && body.length > 0 && (
                                            <MitraInlineCards
                                              parts={message.parts}
                                              userPrompt={precedingUserPrompt}
                                              assistantText={body}
                                              lang={lang}
                                              defaultQuintals={farmMemory.quintals}
                                              userId={userId}
                                            />
                                          )}

                                          {!busy && body.length > 0 && (
                                            <>
                                              <MitraReplyActionBar
                                                messageId={id}
                                                body={body}
                                                parts={message.parts}
                                                isLatestAssistant={isLatestAssistant}
                                                lang={lang}
                                                copied={copiedMessageId === id}
                                                isSpeakingThis={
                                                  speakingMessageId === id && speech.speaking
                                                }
                                                onCopy={() => handleCopyMessage(id, body)}
                                                onToggleSpeak={(spokenText) =>
                                                  handleToggleSpeak(id, spokenText)
                                                }
                                                onRetry={() => retry(id)}
                                                onRefine={(instruction) => send(instruction)}
                                              />
                                              {isLatestAssistant && (
                                                <MitraFollowUpChips
                                                  parts={message.parts}
                                                  assistantText={body}
                                                  lang={lang}
                                                  disabled={busy}
                                                  onSelect={(prompt) => send(prompt)}
                                                />
                                              )}
                                            </>
                                          )}
                                        </div>
                                      ) : editingMessageId === id ? (
                                        <div className="ml-auto w-full max-w-[92%] rounded-2xl border border-[#14532D]/35 bg-white p-3 shadow-sm dark:border-[#22C55E]/40 dark:bg-[#141A17] dark:shadow-none">
                                          <textarea
                                            value={editingText}
                                            rows={3}
                                            autoFocus
                                            onChange={(e) => setEditingText(e.currentTarget.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Escape") {
                                                e.preventDefault();
                                                cancelEditingMessage();
                                              } else if (e.key === "Enter" && !e.shiftKey) {
                                                e.preventDefault();
                                                saveAndRegenerateEditedMessage();
                                              }
                                            }}
                                            className="mm-mitra-user-msg w-full resize-none border-0 bg-transparent text-[15px] leading-relaxed text-[#111827] focus:outline-none focus:ring-0 dark:text-[#F2F5F3]"
                                          />
                                          <div className="mt-2 flex items-center justify-end gap-2">
                                            <button
                                              type="button"
                                              onClick={cancelEditingMessage}
                                              className="press rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F8FAFC] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#25302B]"
                                            >
                                              {copy.cancelMic[lang]}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={!editingText.trim() || busy}
                                              onClick={saveAndRegenerateEditedMessage}
                                              className="press rounded-full bg-[#14532D] px-3.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-[#114425] disabled:opacity-50 dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                            >
                                              {copy.saveAndRegenerate[lang]}
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="group/user-msg ml-auto flex max-w-full flex-col items-end">
                                          <MessageContent
                                            data-selectable="true"
                                            className="mm-mitra-user-msg group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3]"
                                          >
                                            <MessageResponse>{body}</MessageResponse>
                                          </MessageContent>

                                          {!busy && (
                                            <div className="mm-mitra-control pointer-events-none flex items-center justify-end gap-3 pt-1.5 pr-1 text-[12px] font-medium text-[#6B7280] opacity-0 transition-opacity duration-150 group-hover/user-msg:pointer-events-auto group-hover/user-msg:opacity-100 group-focus-within/user-msg:pointer-events-auto group-focus-within/user-msg:opacity-100 dark:text-[#9AA8A0]">
                                              <button
                                                type="button"
                                                onClick={() => startEditingMessage(id, body)}
                                                aria-label={copy.edit[lang]}
                                                className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                              >
                                                <Pencil className="size-3" />
                                                <span>{copy.edit[lang]}</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => deleteUserMessageFromHere(id)}
                                                aria-label={copy.delete[lang]}
                                                className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-red-600 dark:text-[#9AA8A0] dark:hover:text-red-400"
                                              >
                                                <Trash2 className="size-3" />
                                                <span>{copy.delete[lang]}</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </Message>
                                  );
                                },
                              )}

                              <AnimatePresence initial={false}>
                                {showWaitingLoader && (
                                  <motion.div
                                    key="mitra-flip-card-loader"
                                    initial={
                                      reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }
                                    }
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={
                                      reducedMotion
                                        ? { opacity: 0 }
                                        : { opacity: 0, scale: 0.84, height: 0 }
                                    }
                                    transition={{
                                      duration: 0.12,
                                      ease: [0.22, 1, 0.36, 1],
                                    }}
                                    className="w-full overflow-hidden"
                                  >
                                    <div className="flex items-center py-1.5">
                                      <MitraFlipCardLoader
                                        label={copy.thinking[lang]}
                                        prolongedLabel={copy.thinking[lang]}
                                      />
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>

                              {isPopupVoice &&
                                liveInterimTurns.map((turn) => (
                                  <Message
                                    key={`live-interim-${turn.id}`}
                                    from={turn.speaker === "user" ? "user" : "assistant"}
                                  >
                                    {turn.speaker === "user" ? (
                                      <div className="ml-auto flex max-w-full flex-col items-end">
                                        <MessageContent className="mm-mitra-user-msg opacity-80 group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3]">
                                          <p className="text-[14.5px] leading-relaxed">
                                            {turn.text}
                                          </p>
                                        </MessageContent>
                                      </div>
                                    ) : (
                                      <div className="w-full max-w-full">
                                        <MessageContent className="mm-mitra-prose opacity-90 group-[.is-assistant]:w-full group-[.is-assistant]:rounded-none group-[.is-assistant]:bg-transparent group-[.is-assistant]:p-0 group-[.is-assistant]:text-[#111827] dark:group-[.is-assistant]:text-[#F2F5F3]">
                                          <p className="text-[14.5px] leading-relaxed">
                                            {turn.text}
                                          </p>
                                        </MessageContent>
                                      </div>
                                    )}
                                  </Message>
                                ))}

                              {showErrorCard && (
                                <div className="rounded-2xl border border-red-200/80 bg-red-50/60 px-4 py-3 dark:border-red-500/30 dark:bg-red-950/35">
                                  <p className="text-[13.5px] leading-relaxed text-red-700 dark:text-red-200">
                                    {formatMitraError(error, lang)}
                                  </p>

                                  {renderedMessages.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => retry()}
                                      className="press mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-white px-3 py-1 text-xs font-semibold text-[#14532D] transition-colors hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-white/[0.06] dark:text-[#34D399] dark:hover:bg-white/[0.1]"
                                    >
                                      <RefreshCw className="size-3" />
                                      {copy.retry[lang]}
                                    </button>
                                  )}
                                </div>
                              )}
                              {isPopupVoice && <div aria-hidden="true" className="h-44 shrink-0" />}
                            </ConversationContent>

                            {!isPopupVoice && <ConversationScrollButton />}
                          </Conversation>

                          <AnimatePresence initial={false}>
                            {isPopupVoice ? (
                              <motion.div
                                key="desktop-live-popup"
                                initial={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 18, scale: 0.92 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 16, scale: 0.92 }
                                }
                                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                                className="pointer-events-none absolute inset-x-0 bottom-0 z-30 will-change-[transform,opacity]"
                              >
                                <MitraLiveVoicePanel
                                  mode="popup"
                                  onExit={exitLiveVoice}
                                  onNavigateClose={closeMitra}
                                  onSyncTurns={handleSyncPopupTurns}
                                  onFlushTurns={handleFlushPopupTurns}
                                />
                              </motion.div>
                            ) : (
                              <motion.div
                                key="desktop-text-composer"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.16, ease: "easeOut" }}
                                className="shrink-0 border-t border-[#EEF0F2] bg-white px-6 py-3.5 dark:border-white/[0.08] dark:bg-[#0B0F0D]"
                              >
                                <div className="mx-auto w-full max-w-3xl">
                                  {attachedImage && (
                                    <AttachedImagePreviewPill
                                      image={attachedImage}
                                      lang={lang}
                                      onRemove={() => setAttachedImage(null)}
                                    />
                                  )}
                                  <form
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      send(text);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-full border border-[#E5E7EB] bg-white py-1.5 pl-2.5 pr-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,box-shadow] focus-within:border-[#14532D]/60 focus-within:ring-2 focus-within:ring-[#14532D]/12 dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none dark:focus-within:border-[#22C55E]/60 dark:focus-within:ring-[#22C55E]/15"
                                  >
                                    <MitraAttachMenu
                                      lang={lang}
                                      disabled={busy}
                                      cropName={primaryCropName}
                                      place={normalizedPlaceLabel || null}
                                      onAttachImage={setAttachedImage}
                                      onQuickPrompt={(p) => send(p)}
                                    />

                                    <textarea
                                      ref={inputRef}
                                      value={text}
                                      rows={1}
                                      onChange={(event) => {
                                        const val = event.currentTarget.value;
                                        if (val.trim()) preloadResponseRenderer();
                                        setText(val);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          if ((text.trim() || attachedImage) && !busy) {
                                            send(text);
                                          }
                                        }
                                      }}
                                      placeholder={copy.placeholder[lang]}
                                      className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-[14.5px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                    />

                                    <div className="flex shrink-0 items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={!mic.supported || busy}
                                        onClick={() => (mic.listening ? mic.stop() : mic.start())}
                                        aria-label={
                                          mic.listening ? copy.stopMic[lang] : copy.mic[lang]
                                        }
                                        title={mic.listening ? copy.stopMic[lang] : copy.mic[lang]}
                                        className={[
                                          "press relative grid size-8 place-items-center rounded-full transition-colors disabled:opacity-35",
                                          mic.listening
                                            ? "bg-[#14532D] text-white dark:bg-[#0D7A43] dark:text-[#F2F5F3]"
                                            : "text-[#4B5563] hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#25302B] dark:hover:text-[#34D399]",
                                        ].join(" ")}
                                      >
                                        {mic.listening ? (
                                          <Square className="size-3 fill-current" />
                                        ) : (
                                          <Mic className="size-4" />
                                        )}
                                      </button>

                                      {busy ? (
                                        <button
                                          type="button"
                                          onClick={handleStopStreaming}
                                          aria-label="Stop response"
                                          title="Stop response"
                                          className="press grid size-9 place-items-center rounded-full border border-emerald-700/25 bg-emerald-700/12 text-[#14532D] transition-[background-color,transform] duration-150 hover:bg-emerald-700/20 active:scale-[0.94] dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-[#34D399] dark:hover:bg-emerald-400/25"
                                        >
                                          <Square className="size-3.5 fill-current" />
                                        </button>
                                      ) : text.trim().length > 0 || attachedImage ? (
                                        <button
                                          type="submit"
                                          aria-label="Send message"
                                          className="press grid size-9 place-items-center rounded-full bg-[#14532D] text-white transition-colors hover:bg-[#114425] active:scale-[0.94] dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                        >
                                          <ArrowUp className="size-4 stroke-[2.25]" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => enterLiveVoice("popup")}
                                          aria-label={
                                            lang === "mr"
                                              ? "व्हॉइस मोड"
                                              : lang === "hi"
                                                ? "वॉइस मोड"
                                                : "Voice mode"
                                          }
                                          className="press grid size-9 place-items-center rounded-full bg-[#059669] text-white shadow-[0_4px_12px_-3px_rgba(5,150,105,0.45)] transition-[background-color,transform] duration-150 hover:bg-[#047857] active:scale-[0.94] dark:bg-[#10B981] dark:text-[#042316] dark:shadow-none dark:hover:bg-[#34D399]"
                                        >
                                          <AudioLines className="size-4" strokeWidth={2.15} />
                                        </button>
                                      )}
                                    </div>
                                  </form>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Custom 3D Resize Handle (Bottom-Right Corner) */}
            <div
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              title="Resize window"
              className="group/resizer absolute bottom-1 right-1 z-30 flex size-5 cursor-nwse-resize touch-none select-none items-end justify-end p-0.5"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="text-slate-300 transition-colors group-hover/resizer:text-emerald-600 dark:text-[#4B5B53] dark:group-hover/resizer:text-[#34D399]"
              >
                <circle cx="8" cy="2" r="1" fill="currentColor" />
                <circle cx="8" cy="5.5" r="1" fill="currentColor" />
                <circle cx="8" cy="9" r="1" fill="currentColor" />
                <circle cx="4.5" cy="5.5" r="1" fill="currentColor" />
                <circle cx="4.5" cy="9" r="1" fill="currentColor" />
                <circle cx="1" cy="9" r="1" fill="currentColor" />
              </svg>
            </div>
          </div>
        </div>
      )}

      {/*
       * =====================================================
       * MOBILE FULL-SCREEN PANEL
       * =====================================================
       */}

      {open && !isDesktop && (
        <>
          <div
            aria-hidden="true"
            data-no-tab-swipe="true"
            className={[
              "fixed inset-0 z-[69] bg-slate-950/28 transition-opacity duration-[180ms] ease-out dark:bg-black/70",
              panelReady ? "opacity-100" : "opacity-0",
            ].join(" ")}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={copy.title[lang]}
            data-no-tab-swipe="true"
            style={mobilePanelStyle}
            className={[
              "fixed inset-0 z-[70]",
              "h-[100dvh]",
              "bg-white dark:bg-[#0B0F0D]",
              "origin-top transform-gpu will-change-[transform,opacity]",
              simplifyMotion
                ? "transition-opacity duration-150"
                : panelReady
                  ? "transition-[opacity,transform] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                  : "transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.4,0,1,1)]",
              panelReady
                ? "translate-y-0 scale-100 opacity-100"
                : "translate-y-7 scale-[0.94] opacity-0",
            ].join(" ")}
          >
            <div className="mm-mitra-pure-white mm-mitra-ui relative flex h-full min-h-0 flex-col overflow-hidden bg-[#FFFFFF] dark:bg-[#000000]">
              {/* Floating Liquid-Glass Pill Header (Mobile — matches Select crop / Home TopBar pills) */}
              <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex select-none items-center justify-between gap-2 px-3 pb-5 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.625rem)]">
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 -z-10 ${
                    isDirectCall
                      ? "bg-gradient-to-b from-[#FFFFFF]/95 via-[#FFFFFF]/65 to-transparent dark:from-[#000000]/95 dark:via-[#000000]/65 dark:to-transparent"
                      : "bg-gradient-to-b from-white/95 via-white/75 to-transparent dark:from-[#0B0F0D]/95 dark:via-[#0B0F0D]/75 dark:to-transparent"
                  }`}
                />

                {/* Left: crisp circular `<` Back button */}
                <button
                  type="button"
                  onClick={isDirectCall ? exitLiveVoice : closeMitra}
                  aria-label={copy.close[lang]}
                  className="pointer-events-auto press group grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.08] bg-[#F2F5F3] text-[#0B120E] transition-colors hover:bg-[#E7ECE9] dark:border-white/[0.12] dark:bg-[#19201D] dark:text-[#F4F7F5] dark:hover:bg-[#222B27]"
                >
                  <ChevronLeft className="size-5 transition-transform duration-200 group-hover:-translate-x-0.5" />
                </button>

                {/* Center: sleek floating glass pill (History toggle + Leaf mark + Mitra AI) */}
                <div className="pointer-events-auto flex h-10 min-w-0 items-center gap-1.5 rounded-full border border-emerald-950/10 bg-white/88 px-3 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#141A17]/88 dark:shadow-none">
                  {!isDirectCall && (
                    <button
                      type="button"
                      onClick={() => setSidebarOpen((prev) => !prev)}
                      title={sidebarOpen ? "Hide chat history" : "Show chat history"}
                      aria-label={sidebarOpen ? "Hide chat history" : "Show chat history"}
                      className="press -ml-1 grid size-7.5 shrink-0 place-items-center rounded-full text-[#4B5563] transition-colors hover:bg-emerald-950/[0.06] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-white/[0.08] dark:hover:text-[#34D399]"
                    >
                      {sidebarOpen ? (
                        <PanelLeftClose className="size-4" />
                      ) : (
                        <PanelLeft className="size-4" />
                      )}
                    </button>
                  )}
                  <MitraBrandMark size={26} className="shrink-0" />
                  <p className="mm-mitra-wordmark truncate pr-0.5 text-[15px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F2F5F3]">
                    {copy.title[lang]}
                  </p>
                </div>

                {/* Right: floating circular glass `+` New Chat pill */}
                {!isDirectCall ? (
                  <button
                    type="button"
                    onClick={handleNewChat}
                    title={copy.newChat[lang]}
                    aria-label={copy.newChat[lang]}
                    className="pointer-events-auto press grid size-10 shrink-0 place-items-center rounded-full border border-emerald-950/10 bg-white/88 text-[#14532D] shadow-[0_6px_18px_-8px_rgba(15,23,42,0.2)] backdrop-blur-xl transition-colors hover:bg-white dark:border-white/[0.12] dark:bg-[#141A17]/88 dark:text-[#34D399] dark:shadow-none dark:hover:bg-[#1C2420]"
                  >
                    <Plus className="size-[18px]" />
                  </button>
                ) : (
                  <span className="size-10 shrink-0" aria-hidden="true" />
                )}
              </header>

              <div
                className={`relative flex min-h-0 flex-1 flex-col overflow-hidden transition-colors duration-200 ${
                  isDirectCall ? "bg-[#FFFFFF] dark:bg-[#000000]" : "bg-white dark:bg-[#0B0F0D]"
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isDirectCall ? (
                    <motion.div
                      key="mobile-live-call"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden will-change-[transform,opacity]"
                    >
                      <MitraLiveVoicePanel
                        mode="call"
                        onExit={exitLiveVoice}
                        onNavigateClose={closeMitra}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="mobile-chat"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                      {sidebarOpen && (
                        <>
                          <div
                            onClick={() => setSidebarOpen(false)}
                            className="absolute inset-0 z-20 bg-black/20 backdrop-blur-[2px] transition-opacity dark:bg-[#050807]/72"
                          />
                          <ChatHistorySidebar
                            sessions={sessions}
                            currentId={currentConversationId}
                            loading={loadingSessions}
                            pinnedIds={pinnedSessionIds}
                            onSelect={handleSelectSession}
                            onNewChat={handleNewChat}
                            onDelete={handleDeleteSession}
                            onTogglePin={handleTogglePin}
                            onClearEmpty={(ids) => void handleClearEmptyChats(ids)}
                            clearingEmpty={clearingEmptyChats}
                            onClose={() => setSidebarOpen(false)}
                            isMobile={true}
                          />
                        </>
                      )}

                      {messages.length === 0 ? (
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-5 dark:bg-[#0B0F0D] md:px-8">
                          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-1 select-none flex-col items-center justify-center pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+4.5rem)] pb-[calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+2.5rem)] md:py-16">
                            <div className="flex w-full flex-col items-center">
                              <motion.div
                                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.22, ease: "easeOut" }}
                                className="flex flex-col items-center text-center"
                              >
                                <MitraBrandMark size={52} className="mb-4" />
                                <h2 className="mm-mitra-hero max-w-[20rem] text-[25px] font-semibold leading-[1.22] tracking-[-0.02em] text-[#111827] dark:text-[#F2F5F3] md:max-w-md md:text-[28px]">
                                  {activeGreetingPrompt}
                                </h2>
                                <div className="mt-3 flex items-center gap-2">
                                  <CropStudioIcon
                                    id={farmMemory.crop}
                                    className="size-6 shrink-0"
                                  />
                                  <MitraFarmMemoryPill
                                    memory={farmMemory}
                                    lang={lang}
                                    onSave={handleSaveFarmMemory}
                                  />
                                </div>
                              </motion.div>

                              <div className="mt-7 flex w-full max-w-[29rem] flex-col items-start md:max-w-[31rem]">
                                {attachedImage && (
                                  <AttachedImagePreviewPill
                                    image={attachedImage}
                                    lang={lang}
                                    onRemove={() => setAttachedImage(null)}
                                  />
                                )}
                                <div
                                  data-active={
                                    text.trim().length > 0 || attachedImage ? "true" : undefined
                                  }
                                  className="mm-mitra-glow-shell w-full transition-all duration-300"
                                >
                                  <span aria-hidden="true" className="mm-mitra-glow-ring" />
                                  <form
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      if (!text.trim() && !attachedImage) {
                                        inputRef.current?.focus();
                                        return;
                                      }
                                      if (!busy) {
                                        send(text);
                                      }
                                    }}
                                    className="relative z-10 flex w-full items-center gap-2 rounded-full bg-white py-1.5 pl-2.5 pr-1.5 dark:bg-[#1C2420]"
                                  >
                                    <MitraAttachMenu
                                      lang={lang}
                                      disabled={busy}
                                      cropName={primaryCropName}
                                      place={normalizedPlaceLabel || null}
                                      onAttachImage={setAttachedImage}
                                      onQuickPrompt={(p) => send(p)}
                                    />

                                    <textarea
                                      ref={inputRef}
                                      value={text}
                                      rows={1}
                                      onChange={(event) => {
                                        const val = event.currentTarget.value;
                                        if (val.trim()) preloadResponseRenderer();
                                        setText(val);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          if ((text.trim() || attachedImage) && !busy) {
                                            send(text);
                                          }
                                        }
                                      }}
                                      placeholder={copy.placeholder[lang]}
                                      className="max-h-24 min-h-[38px] flex-1 resize-none border-0 bg-transparent px-0 py-2 text-[15px] leading-snug text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                    />

                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!mic.supported}
                                        onClick={() => (mic.listening ? mic.stop() : mic.start())}
                                        aria-label={
                                          mic.listening ? copy.stopMic[lang] : copy.mic[lang]
                                        }
                                        title={mic.listening ? copy.stopMic[lang] : copy.mic[lang]}
                                        className={[
                                          "press relative grid size-9 place-items-center rounded-full transition-colors disabled:opacity-35",
                                          mic.listening
                                            ? "bg-[#14532D] text-white dark:bg-[#0D7A43] dark:text-[#F2F5F3]"
                                            : "text-[#14532D] hover:bg-[#F3F7F4] dark:text-[#34D399] dark:hover:bg-[#25302B]",
                                        ].join(" ")}
                                      >
                                        {mic.listening ? (
                                          <Square className="size-3 fill-current" />
                                        ) : (
                                          <Mic className="size-[18px]" strokeWidth={1.9} />
                                        )}
                                      </button>

                                      {text.trim().length > 0 || attachedImage ? (
                                        <button
                                          type="submit"
                                          disabled={busy}
                                          aria-label="Send message"
                                          className="press grid size-10 place-items-center rounded-full bg-[#14532D] text-white transition-[background-color,transform] duration-150 hover:bg-[#114425] active:scale-95 disabled:pointer-events-none disabled:opacity-60 dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                        >
                                          <ArrowUp className="size-[18px] stroke-[2.2]" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => enterLiveVoice("call")}
                                          aria-label={
                                            lang === "mr"
                                              ? "व्हॉइस मोड"
                                              : lang === "hi"
                                                ? "वॉइस मोड"
                                                : "Voice mode"
                                          }
                                          className="press grid size-10 place-items-center rounded-full bg-[#059669] text-white shadow-[0_4px_12px_-3px_rgba(5,150,105,0.45)] transition-[background-color,transform] duration-150 hover:bg-[#047857] active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-[#10B981] dark:text-[#042316] dark:shadow-none dark:hover:bg-[#34D399]"
                                        >
                                          <AudioLines className="size-[18px]" strokeWidth={2.1} />
                                        </button>
                                      )}
                                    </div>
                                  </form>
                                </div>
                              </div>

                              <ul className="mt-6 mb-4 w-full max-w-[27.5rem] space-y-2.5 md:max-w-[29.5rem]">
                                {dynamicSuggestions.slice(0, 3).map((item, idx) => {
                                  const Icon =
                                    idx === 0 ? Store : idx === 1 ? TrendingUp : Droplets;
                                  const badgeCls =
                                    idx === 0
                                      ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                                      : idx === 1
                                        ? "bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                                        : "bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300";
                                  return (
                                    <motion.li
                                      key={item.label}
                                      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{
                                        duration: 0.24,
                                        delay: idx * 0.04,
                                        ease: [0.22, 1, 0.36, 1],
                                      }}
                                    >
                                      <button
                                        type="button"
                                        data-app-control="true"
                                        onClick={() => send(item.prompt)}
                                        className="group flex w-full items-center gap-3 rounded-2xl border border-black/[0.06] bg-[#F7FAF8] p-3.5 text-left transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#141A17] md:hover:border-emerald-600/25 md:hover:bg-emerald-50/45 dark:md:hover:border-emerald-400/25 dark:md:hover:bg-[#19211D]"
                                      >
                                        <span
                                          className={`grid size-9 shrink-0 place-items-center rounded-xl ${badgeCls}`}
                                        >
                                          <Icon className="size-4" strokeWidth={2.1} />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate text-[13.5px] font-bold leading-snug text-[#0B120E] dark:text-[#F4F7F5]">
                                            {item.label}
                                          </span>
                                          <span className="mt-0.5 block truncate text-[11.5px] font-medium text-[#506258] dark:text-[#93A69B]">
                                            {item.prompt}
                                          </span>
                                        </span>
                                        <ArrowRight
                                          className="size-3.5 shrink-0 text-[#9CA3AF] transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-[#059669] dark:text-[#93A69B]/70 dark:group-hover:text-[#34D399]"
                                          strokeWidth={2}
                                        />
                                      </button>
                                    </motion.li>
                                  );
                                })}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Conversation
                            onClick={() => {
                              if (revealedUserActionsId) {
                                dismissRevealedActions();
                              }
                            }}
                            className="min-h-0 flex-1 bg-white dark:bg-black"
                          >
                            <ConversationContent className="mx-auto w-full max-w-3xl gap-4 bg-white px-4 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+4.75rem)] pb-24 dark:bg-black sm:px-6 md:gap-5 md:pt-20">
                              {renderedMessages.map(
                                ({ message, id, body, precedingUserPrompt }) => {
                                  const isAssistant = message.role === "assistant";
                                  const isStreamingMessage =
                                    status === "streaming" && isAssistant && id === lastAssistantId;
                                  const isLatestAssistant = isAssistant && id === lastAssistantId;
                                  const isMobileActionsVisible =
                                    !isAssistant && revealedUserActionsId === id;

                                  return (
                                    <Message
                                      from={message.role}
                                      key={id}
                                      className={isAssistant ? "w-full max-w-full" : "max-w-[85%]"}
                                    >
                                      {isAssistant ? (
                                        <div className="w-full min-w-0">
                                          <MitraThinkingTrace
                                            parts={message.parts}
                                            isStreaming={busy && isLatestAssistant}
                                            hasBody={body.length > 0}
                                            lang={lang}
                                            profileSummary={profileSummary}
                                          />
                                          {body.length > 0 && (
                                            <MessageContent
                                              data-selectable="true"
                                              data-streaming={
                                                isStreamingMessage ? "true" : undefined
                                              }
                                              className="mm-mitra-prose w-full min-w-0 max-w-full overflow-visible bg-transparent p-0"
                                            >
                                              <MessageResponse isAnimating={isStreamingMessage}>
                                                {body}
                                              </MessageResponse>
                                            </MessageContent>
                                          )}

                                          {!isStreamingMessage && body.length > 0 && (
                                            <MitraInlineCards
                                              parts={message.parts}
                                              userPrompt={precedingUserPrompt}
                                              assistantText={body}
                                              lang={lang}
                                              defaultQuintals={farmMemory.quintals}
                                              userId={userId}
                                            />
                                          )}

                                          {!busy && body.length > 0 && (
                                            <>
                                              <MitraReplyActionBar
                                                messageId={id}
                                                body={body}
                                                parts={message.parts}
                                                isLatestAssistant={isLatestAssistant}
                                                lang={lang}
                                                copied={copiedMessageId === id}
                                                isSpeakingThis={
                                                  speakingMessageId === id && speech.speaking
                                                }
                                                onCopy={() => handleCopyMessage(id, body)}
                                                onToggleSpeak={(spokenText) =>
                                                  handleToggleSpeak(id, spokenText)
                                                }
                                                onRetry={() => retry(id)}
                                                onRefine={(instruction) => send(instruction)}
                                              />
                                              {isLatestAssistant && (
                                                <MitraFollowUpChips
                                                  parts={message.parts}
                                                  assistantText={body}
                                                  lang={lang}
                                                  disabled={busy}
                                                  onSelect={(prompt) => send(prompt)}
                                                />
                                              )}
                                            </>
                                          )}
                                        </div>
                                      ) : editingMessageId === id ? (
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className="ml-auto w-full max-w-[94%] rounded-2xl border border-[#14532D]/35 bg-white p-3 shadow-sm dark:border-[#22C55E]/40 dark:bg-[#141A17] dark:shadow-none"
                                        >
                                          <textarea
                                            value={editingText}
                                            rows={3}
                                            autoFocus
                                            onChange={(e) => setEditingText(e.currentTarget.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Escape") {
                                                e.preventDefault();
                                                cancelEditingMessage();
                                              } else if (e.key === "Enter" && !e.shiftKey) {
                                                e.preventDefault();
                                                saveAndRegenerateEditedMessage();
                                              }
                                            }}
                                            className="mm-mitra-user-msg w-full resize-none border-0 bg-transparent text-[15px] leading-relaxed text-[#111827] focus:outline-none focus:ring-0 dark:text-[#F2F5F3]"
                                          />
                                          <div className="mt-2 flex items-center justify-end gap-2">
                                            <button
                                              type="button"
                                              onClick={cancelEditingMessage}
                                              className="press rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-[12px] font-medium text-[#374151] transition-colors active:bg-[#F8FAFC] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:active:bg-[#25302B]"
                                            >
                                              {copy.cancelMic[lang]}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={!editingText.trim() || busy}
                                              onClick={saveAndRegenerateEditedMessage}
                                              className="press rounded-full bg-[#14532D] px-3.5 py-1 text-[12px] font-semibold text-white transition-colors hover:bg-[#114425] disabled:opacity-50 dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                            >
                                              {copy.saveAndRegenerate[lang]}
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
                                        <div
                                          onClick={(e) => {
                                            if (revealedUserActionsId === id) {
                                              e.stopPropagation();
                                            }
                                          }}
                                          className="group/user-msg ml-auto flex max-w-full flex-col items-end"
                                        >
                                          <MessageContent
                                            onPointerDown={(e) =>
                                              handleLatestUserPointerDown(e, id)
                                            }
                                            onPointerMove={handleLatestUserPointerMove}
                                            onPointerUp={cancelLongPress}
                                            onPointerCancel={cancelLongPress}
                                            onPointerLeave={cancelLongPress}
                                            onContextMenu={(e) => {
                                              e.preventDefault();
                                            }}
                                            className="mm-mitra-user-msg select-none [-webkit-touch-callout:none] group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3] md:select-text"
                                          >
                                            <MessageResponse>{body}</MessageResponse>
                                          </MessageContent>

                                          {!busy && (
                                            <div
                                              className={[
                                                "mm-mitra-control flex items-center justify-end gap-3 pt-1.5 pr-1 text-[12px] font-medium text-[#6B7280] transition-opacity duration-150 dark:text-[#9AA8A0]",
                                                isMobileActionsVisible
                                                  ? "pointer-events-auto opacity-100"
                                                  : "pointer-events-none max-h-0 overflow-hidden pt-0 opacity-0 md:max-h-10 md:overflow-visible md:pt-1.5 md:group-hover/user-msg:pointer-events-auto md:group-hover/user-msg:opacity-100 md:group-focus-within/user-msg:pointer-events-auto md:group-focus-within/user-msg:opacity-100",
                                              ].join(" ")}
                                            >
                                              <button
                                                type="button"
                                                onClick={() => startEditingMessage(id, body)}
                                                aria-label={copy.edit[lang]}
                                                className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                              >
                                                <Pencil className="size-3" />
                                                <span>{copy.edit[lang]}</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => deleteUserMessageFromHere(id)}
                                                aria-label={copy.delete[lang]}
                                                className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-red-600 dark:text-[#9AA8A0] dark:hover:text-red-400"
                                              >
                                                <Trash2 className="size-3" />
                                                <span>{copy.delete[lang]}</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </Message>
                                  );
                                },
                              )}

                              <AnimatePresence initial={false}>
                                {showWaitingLoader && (
                                  <motion.div
                                    key="mitra-flip-card-loader"
                                    initial={
                                      reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }
                                    }
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={
                                      reducedMotion
                                        ? { opacity: 0 }
                                        : { opacity: 0, scale: 0.84, height: 0 }
                                    }
                                    transition={{
                                      duration: 0.12,
                                      ease: [0.22, 1, 0.36, 1],
                                    }}
                                    className="w-full overflow-hidden"
                                  >
                                    <div className="flex items-center py-1.5">
                                      <MitraFlipCardLoader
                                        label={copy.thinking[lang]}
                                        prolongedLabel={copy.thinking[lang]}
                                      />
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>

                              {isPopupVoice &&
                                liveInterimTurns.map((turn) => (
                                  <Message
                                    key={`mobile-live-interim-${turn.id}`}
                                    from={turn.speaker === "user" ? "user" : "assistant"}
                                  >
                                    {turn.speaker === "user" ? (
                                      <div className="ml-auto flex max-w-full flex-col items-end">
                                        <MessageContent className="mm-mitra-user-msg opacity-80 group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3]">
                                          <p className="text-[15px] leading-relaxed">{turn.text}</p>
                                        </MessageContent>
                                      </div>
                                    ) : (
                                      <div className="w-full max-w-full">
                                        <MessageContent className="mm-mitra-prose opacity-90 group-[.is-assistant]:w-full group-[.is-assistant]:rounded-none group-[.is-assistant]:bg-transparent group-[.is-assistant]:p-0 group-[.is-assistant]:text-[#111827] dark:group-[.is-assistant]:text-[#F2F5F3]">
                                          <p className="text-[15px] leading-relaxed">{turn.text}</p>
                                        </MessageContent>
                                      </div>
                                    )}
                                  </Message>
                                ))}

                              {showErrorCard && (
                                <div className="rounded-2xl border border-red-200/80 bg-red-50/60 px-4 py-3 dark:border-red-500/30 dark:bg-red-950/35">
                                  <p className="text-[13.5px] leading-relaxed text-red-700 dark:text-red-200">
                                    {formatMitraError(error, lang)}
                                  </p>

                                  {renderedMessages.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => retry()}
                                      className="press mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-white px-3 py-1 text-xs font-semibold text-[#14532D] transition-colors hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-white/[0.06] dark:text-[#34D399] dark:hover:bg-white/[0.1]"
                                    >
                                      <RefreshCw className="size-3" />
                                      {copy.retry[lang]}
                                    </button>
                                  )}
                                </div>
                              )}
                              {isPopupVoice && <div aria-hidden="true" className="h-44 shrink-0" />}
                            </ConversationContent>

                            {!isPopupVoice && <ConversationScrollButton />}
                          </Conversation>

                          <AnimatePresence initial={false}>
                            {isPopupVoice ? (
                              <motion.div
                                key="mobile-live-popup"
                                initial={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 18, scale: 0.92 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 16, scale: 0.92 }
                                }
                                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                                className="pointer-events-none absolute inset-x-0 bottom-0 z-30 will-change-[transform,opacity]"
                              >
                                <MitraLiveVoicePanel
                                  mode="popup"
                                  onExit={exitLiveVoice}
                                  onNavigateClose={closeMitra}
                                  onSyncTurns={handleSyncPopupTurns}
                                  onFlushTurns={handleFlushPopupTurns}
                                />
                              </motion.div>
                            ) : (
                              <motion.div
                                key="mobile-text-composer"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.16, ease: "easeOut" }}
                                className="shrink-0 border-t border-[#EEF0F2] bg-white px-4 pt-2.5 pb-[max(0.75rem,var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] dark:border-white/[0.08] dark:bg-[#0B0F0D] md:px-8 md:py-3.5"
                              >
                                <div className="mx-auto w-full max-w-3xl">
                                  {attachedImage && (
                                    <AttachedImagePreviewPill
                                      image={attachedImage}
                                      lang={lang}
                                      onRemove={() => setAttachedImage(null)}
                                    />
                                  )}
                                  <form
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      send(text);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-full border border-[#E5E7EB] bg-white py-1.5 pl-2.5 pr-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,box-shadow] focus-within:border-[#14532D]/60 focus-within:ring-2 focus-within:ring-[#14532D]/12 dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none dark:focus-within:border-[#22C55E]/60 dark:focus-within:ring-[#22C55E]/15"
                                  >
                                    <MitraAttachMenu
                                      lang={lang}
                                      disabled={busy}
                                      cropName={primaryCropName}
                                      place={normalizedPlaceLabel || null}
                                      onAttachImage={setAttachedImage}
                                      onQuickPrompt={(p) => send(p)}
                                    />

                                    <textarea
                                      ref={inputRef}
                                      value={text}
                                      rows={1}
                                      onChange={(event) => {
                                        const val = event.currentTarget.value;
                                        if (val.trim()) preloadResponseRenderer();
                                        setText(val);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          if ((text.trim() || attachedImage) && !busy) {
                                            send(text);
                                          }
                                        }
                                      }}
                                      placeholder={copy.placeholder[lang]}
                                      className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-[15px] leading-snug text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                    />

                                    <div className="flex shrink-0 items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={!mic.supported || busy}
                                        onClick={() => (mic.listening ? mic.stop() : mic.start())}
                                        aria-label={
                                          mic.listening ? copy.stopMic[lang] : copy.mic[lang]
                                        }
                                        title={mic.listening ? copy.stopMic[lang] : copy.mic[lang]}
                                        className={[
                                          "press relative grid size-8 place-items-center rounded-full transition-colors disabled:opacity-35",
                                          mic.listening
                                            ? "bg-[#14532D] text-white dark:bg-[#0D7A43] dark:text-[#F2F5F3]"
                                            : "text-[#4B5563] hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#25302B] dark:hover:text-[#34D399]",
                                        ].join(" ")}
                                      >
                                        {mic.listening ? (
                                          <Square className="size-3 fill-current" />
                                        ) : (
                                          <Mic className="size-4" />
                                        )}
                                      </button>

                                      {busy ? (
                                        <button
                                          type="button"
                                          onClick={handleStopStreaming}
                                          aria-label="Stop response"
                                          title="Stop response"
                                          className="press grid size-9 place-items-center rounded-full border border-emerald-700/25 bg-emerald-700/12 text-[#14532D] transition-[background-color,transform] duration-150 hover:bg-emerald-700/20 active:scale-[0.94] dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-[#34D399] dark:hover:bg-emerald-400/25"
                                        >
                                          <Square className="size-3.5 fill-current" />
                                        </button>
                                      ) : text.trim().length > 0 || attachedImage ? (
                                        <button
                                          type="submit"
                                          aria-label="Send message"
                                          className="press grid size-9 place-items-center rounded-full bg-[#14532D] text-white transition-colors hover:bg-[#114425] active:scale-[0.94] dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A]"
                                        >
                                          <ArrowUp className="size-4 stroke-[2.25]" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => enterLiveVoice("popup")}
                                          aria-label={
                                            lang === "mr"
                                              ? "व्हॉइस मोड"
                                              : lang === "hi"
                                                ? "वॉइस मोड"
                                                : "Voice mode"
                                          }
                                          className="press grid size-9 place-items-center rounded-full bg-[#059669] text-white shadow-[0_4px_12px_-3px_rgba(5,150,105,0.45)] transition-[background-color,transform] duration-150 hover:bg-[#047857] active:scale-[0.94] dark:bg-[#10B981] dark:text-[#042316] dark:shadow-none dark:hover:bg-[#34D399]"
                                        >
                                          <AudioLines className="size-4" strokeWidth={2.15} />
                                        </button>
                                      )}
                                    </div>
                                  </form>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </>
      )}

      {pendingDeleteSessionId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mm-delete-chat-title"
          aria-describedby="mm-delete-chat-desc"
          data-no-tab-swipe="true"
          onClick={cancelDeleteSession}
          className="mm-mitra-ui fixed inset-0 z-[90] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px] dark:bg-[#050807]/80"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[340px] rounded-2xl border border-[#EAECEB] bg-white p-5 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.22)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none"
          >
            <h3
              id="mm-delete-chat-title"
              className="text-[16px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F2F5F3]"
            >
              {copy.deleteChatTitle[lang]}
            </h3>
            <p
              id="mm-delete-chat-desc"
              className="mt-1.5 text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9AA8A0]"
            >
              {copy.deleteChatDesc[lang]}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingSession}
                onClick={cancelDeleteSession}
                className="press rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50 dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:bg-[#25302B]"
              >
                {copy.cancelMic[lang]}
              </button>
              <button
                type="button"
                disabled={deletingSession}
                onClick={() => void confirmDeleteSession()}
                className="press rounded-full bg-[#DC2626] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {copy.delete[lang]}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
