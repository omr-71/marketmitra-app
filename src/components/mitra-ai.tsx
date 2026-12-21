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
  Copy,
  GripHorizontal,
  MessageSquare,
  Mic,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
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
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { MitraLiveVoicePanel, type MitraLiveDisplayMode } from "@/components/MitraLiveVoicePanel";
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
  deleteThreadMessages,
  listUserConversations,
  loadThread,
  saveMessage,
  titleThread,
  type ChatSessionMeta,
} from "@/lib/chat-history";
import { findCrop, type Lang } from "@/lib/crops";
import { useReducedMotion } from "@/lib/motion";

const ORB_STORAGE_KEY = "market-mitra-mitra-orb-v2";
const PANEL_STORAGE_KEY = "market-mitra-mitra-panel-v2";
const PANEL_SIZE_STORAGE_KEY = "market-mitra-mitra-panel-size-v1";
const SESSION_CHAT_STORAGE_PREFIX = "mm-mitra-session-chat:";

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
    en: "Prices, weather, crop care, schemes — ask me anything.",
    mr: "बाजारभाव, हवामान, पीक काळजी किंवा योजना — काहीही विचारा.",
    hi: "मंडी भाव, मौसम, फसल देखभाल या योजनाएँ — कुछ भी पूछें।",
  },

  mobileGreetingSubtitle: {
    en: "Market rates, weather, crop care & schemes.",
    mr: "बाजारभाव, हवामान, पीक काळजी आणि योजना.",
    hi: "मंडी भाव, मौसम, फसल देखभाल और योजनाएँ।",
  },

  mobileGreetingPrompt: {
    en: "How can I help with your farm today?",
    mr: "आज शेतीबद्दल काय मदत हवी आहे?",
    hi: "आज खेती के बारे में क्या मदद चाहिए?",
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

function getLoadingStagesForPrompt(prompt: string, lang: Lang): readonly string[] {
  const q = prompt.trim();

  if (
    /\b(mandi|price|prices|rate|rates|market|markets|apmc|sell|selling|quintal|bhav|dar|auction)\b|बाजार|भाव|दर|मंडी|मंडई|विक्री|बेच/i.test(
      q,
    )
  ) {
    if (lang === "mr") {
      return [
        "आजचे ताजे बाजारभाव पाहत आहे...",
        "जवळच्या बाजारांतील भावांची तुलना करत आहे...",
        "आवक आणि भावातील बदल तपासत आहे...",
        "विक्रीचा योग्य सल्ला तयार करत आहे...",
        "सोप्या भाषेत उत्तर मांडत आहे...",
      ];
    }
    if (lang === "hi") {
      return [
        "आज के ताज़ा मंडी भाव देख रहा हूँ...",
        "आसपास की मंडियों के भाव मिला रहा हूँ...",
        "आवक और भाव का उतार-चढ़ाव देख रहा हूँ...",
        "बेचने की सही सलाह तैयार कर रहा हूँ...",
        "आसान शब्दों में जवाब लिख रहा हूँ...",
      ];
    }
    return [
      "Fetching latest mandi price trends...",
      "Comparing nearby market rates...",
      "Checking arrival & price movement...",
      "Summarizing selling & timing options...",
      "Formatting clear price comparison...",
    ];
  }

  if (
    /\b(disease|pest|insect|fungus|blight|curl|spot|spots|lesion|lesions|yellow|leaf|leaves|stem|rot|wilt|fertilizer|fertiliser|dosage|dose|nutrient|fungicide|pesticide|cure|treat|treatment|symptom|symptoms|aphid|thrips|mite|borer|mildew)\b|रोग|कीड|पाने|डाग|पिवळ|खत|मात्रा|औषध|उपचार|बीमारी|कीट|पत्ती|धब्बे|खाद/i.test(
      q,
    )
  ) {
    if (lang === "mr") {
      return [
        "पाने व खोडावरील लक्षणे पाहत आहे...",
        "रोगाचा प्रसार आणि हवामानाचा परिणाम तपासत आहे...",
        "पिकासाठी सुरक्षित उपाय शोधत आहे...",
        "शेतात करण्याचे सोपे उपाय मांडत आहे...",
        "फवारणीची काळजी तपासत आहे...",
      ];
    }
    if (lang === "hi") {
      return [
        "पत्ती और तने के लक्षण देख रहा हूँ...",
        "बीमारी के फैलाव और नमी का असर देख रहा हूँ...",
        "फसल के लिए सुरक्षित इलाज चुन रहा हूँ...",
        "खेत में करने के आसान तरीके तैयार कर रहा हूँ...",
        "छिड़काव की सावधानियाँ देख रहा हूँ...",
      ];
    }
    return [
      "Inspecting leaf & stem symptoms...",
      "Checking disease spread & humidity impact...",
      "Matching safe crop-stage treatment...",
      "Organizing practical field steps...",
      "Verifying spray & safety precautions...",
    ];
  }

  if (
    /\b(weather|rain|forecast|spray|spraying|wind|temp|temperature|humidity|dew|monsoon|cloud|heat|irrigation|water|watering)\b|हवामान|पाऊस|फवारणी|वारा|तापमान|दव|सिंचन|मौसम|बारिश|छिड़काव|हवा|ओस/i.test(
      q,
    )
  ) {
    if (lang === "mr") {
      return [
        "तापमान आणि वाऱ्याचा वेग पाहत आहे...",
        "आर्द्रता आणि दवाची स्थिती तपासत आहे...",
        "फवारणीनंतर पावसाचा धोका आहे का ते पाहत आहे...",
        "शेतकामासाठी योग्य वेळ काढत आहे...",
        "सोपा सल्ला तयार करत आहे...",
      ];
    }
    if (lang === "hi") {
      return [
        "तापमान और हवा की रफ़्तार देख रहा हूँ...",
        "नमी और ओस की स्थिति देख रहा हूँ...",
        "छिड़काव के बाद बारिश का खतरा जाँच रहा हूँ...",
        "खेत के काम का सही समय निकाल रहा हूँ...",
        "सीधी और आसान सलाह तैयार कर रहा हूँ...",
      ];
    }
    return [
      "Checking temperature & wind window...",
      "Reviewing humidity & dew conditions...",
      "Checking rain risk before & after spray...",
      "Timing best hours for field work...",
      "Putting together a clear schedule...",
    ];
  }

  if (lang === "mr") {
    return [
      "तुमचा प्रश्न नीट वाचत आहे...",
      "शेतीची संबंधित माहिती पाहत आहे...",
      "सोपा आणि स्पष्ट सल्ला तयार करत आहे...",
      "पुढचे सोपे उपाय तपासत आहे...",
      "उत्तर तयार करत आहे...",
    ];
  }
  if (lang === "hi") {
    return [
      "आपका सवाल ध्यान से पढ़ रहा हूँ...",
      "खेती से जुड़ी ज़रूरी जानकारी देख रहा हूँ...",
      "आसान और साफ़ सलाह बना रहा हूँ...",
      "आगे के सही कदम देख रहा हूँ...",
      "जवाब तैयार कर रहा हूँ...",
    ];
  }
  return [
    "Reading your question carefully...",
    "Connecting relevant farm details...",
    "Structuring clear, simple guidance...",
    "Checking practical next steps...",
    "Polishing a quick, easy answer...",
  ];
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

  const cleanTopic = recentSessionTitle ? sanitizeSuggestionText(recentSessionTitle) : "";
  const hasUsefulRecentTopic =
    cleanTopic.length >= 6 &&
    cleanTopic.length <= 68 &&
    !/^(untitled|new chat|hi|hello|hey|namaste|नमस्कार|नमस्ते)$/i.test(cleanTopic);

  const area = place ? sanitizeSuggestionText(place) : "";
  const state = stateName ? sanitizeSuggestionText(stateName) : "";

  // 1. Contextual follow-up from recent crop diagnosis
  if (diagnosisCrop && diagnosisCondition) {
    if (lang === "mr") {
      push(
        `${diagnosisCrop} वरील ${diagnosisCondition} साठी पुढील काळजी व फवारणी वेळ सांगा`,
        `${diagnosisCrop} पिकावरील ${diagnosisCondition} साठी पुढील उपचार, फवारणीची योग्य वेळ आणि प्रतिबंधात्मक उपाय सांगा`,
      );
    } else if (lang === "hi") {
      push(
        `${diagnosisCrop} में ${diagnosisCondition} के लिए अगली देखभाल और छिड़काव का समय बताएं`,
        `${diagnosisCrop} फसल में ${diagnosisCondition} के लिए अगला उपचार, सही छिड़काव समय और रोकथाम के उपाय बताएं`,
      );
    } else {
      push(
        `Next steps and spray timing for ${diagnosisCondition} on ${diagnosisCrop}`,
        `What are the recommended next steps, spray window, and prevention measures for ${diagnosisCondition} on my ${diagnosisCrop} crop?`,
      );
    }
  }

  // 2. Context-aware prompt from recent chat activity
  if (hasUsefulRecentTopic) {
    if (lang === "mr") {
      push(
        `"${cleanTopic}" बद्दल पुढचा सल्ला द्या`,
        `माझ्या आधीच्या प्रश्नानुसार "${cleanTopic}" साठी पुढे काय करायचे ते सांगा`,
      );
    } else if (lang === "hi") {
      push(
        `"${cleanTopic}" के बारे में आगे की सलाह दें`,
        `मेरी पिछली बातचीत "${cleanTopic}" के हिसाब से आगे क्या करना चाहिए, बताएँ`,
      );
    } else {
      push(
        `Continue with next steps on "${cleanTopic}"`,
        `Following up on "${cleanTopic}", what practical next steps should I take for my farm today?`,
      );
    }
  }

  // 3. Route-aware priority prompt
  if (pathname.startsWith("/weather")) {
    if (lang === "mr") {
      push(
        area
          ? `${area} मध्ये आज फवारणी व सिंचनासाठी योग्य वेळ कोणती?`
          : "आज फवारणी आणि सिंचनासाठी सर्वात योग्य वेळ कोणती?",
        area
          ? `${area} मधील आजच्या हवामानानुसार फवारणी, सिंचन आणि शेती कामांसाठी योग्य वेळ सांगा`
          : "आजच्या हवामानानुसार फवारणी आणि सिंचनासाठी योग्य वेळ सांगा",
      );
    } else if (lang === "hi") {
      push(
        area
          ? `${area} में आज छिड़काव और सिंचाई के लिए सबसे सही समय क्या है?`
          : "आज छिड़काव और सिंचाई के लिए सबसे सही समय क्या है?",
        area
          ? `${area} के आज के मौसम के अनुसार छिड़काव, सिंचाई और खेती के कामों का सही समय बताएं`
          : "आज के मौसम के अनुसार छिड़काव और सिंचाई का सही समय बताएं",
      );
    } else {
      push(
        area
          ? `Best spraying and irrigation window in ${area} today`
          : "Best spraying and irrigation window based on today's weather",
        area
          ? `Based on today's weather in ${area}, when is the safest window for spraying and irrigation?`
          : "Based on today's weather forecast, when is the safest window for spraying and irrigation?",
      );
    }
  } else if (pathname.startsWith("/schemes")) {
    if (lang === "mr") {
      push(
        state
          ? `${state} मधील शेतकऱ्यांसाठी सुरू असलेली अनुदान योजना कोणती?`
          : "माझ्या शेतीसाठी उपलब्ध शासकीय अनुदान व योजना सांगा",
        state
          ? `${state} मधील शेतकऱ्यांसाठी सध्या उपलब्ध असलेल्या मुख्य शासकीय अनुदान आणि पीक विमा योजनांची माहिती द्या`
          : "माझ्या शेतीसाठी उपलब्ध असलेल्या मुख्य शासकीय योजना आणि अर्ज प्रक्रिया सांगा",
      );
    } else if (lang === "hi") {
      push(
        state
          ? `${state} के किसानों के लिए अभी कौन सी सब्सिडी योजनाएँ उपलब्ध हैं?`
          : "मेरे खेत के लिए उपलब्ध सरकारी सब्सिडी और योजनाएँ बताएं",
        state
          ? `${state} के किसानों के लिए उपलब्ध प्रमुख सरकारी सब्सिडी और फसल बीमा योजनाओं की जानकारी दें`
          : "मेरे खेत के लिए उपलब्ध प्रमुख सरकारी योजनाओं और आवेदन प्रक्रिया के बारे में बताएं",
      );
    } else {
      push(
        state
          ? `Active farmer subsidies and crop insurance schemes in ${state}`
          : "Government subsidies and schemes I can apply for this season",
        state
          ? `Which government agricultural subsidies and crop insurance schemes are currently active for farmers in ${state}?`
          : "Which government agricultural subsidies and schemes can I apply for this season?",
      );
    }
  } else if (pathname.startsWith("/diagnose")) {
    if (lang === "mr") {
      push(
        `${cropName} पिकातील पानांवरील डाग किंवा कीड लक्षणे कशी ओळखावी?`,
        `${cropName} पिकातील सामान्य रोग, पानांवरील डाग आणि कीड नियंत्रणाचे सुरक्षित उपाय सांगा`,
      );
    } else if (lang === "hi") {
      push(
        `${cropName} की पत्तियों के धब्बे या कीट लक्षण कैसे पहचानें?`,
        `${cropName} फसल के आम रोग, पत्तियों के धब्बे और सुरक्षित कीट नियंत्रण के उपाय बताएं`,
      );
    } else {
      push(
        `How to spot early leaf disease or pest stress in ${cropName}`,
        `What early leaf disease or pest symptoms should I watch for in ${cropName}, and how do I treat them safely?`,
      );
    }
  }

  // 4. Core farm / mandi / weather / crop care / scheme prompts (localized, zero emojis)
  if (lang === "mr") {
    push(
      area
        ? `${area} मधील आजचे ${cropName} बाजारभाव आणि विक्रीचा सल्ला`
        : `जवळच्या बाजारातील आजचे ${cropName} भाव पहा`,
      area
        ? `${area} आणि जवळच्या APMC बाजारातील आजचे ${cropName} भाव सांगा आणि विक्रीसाठी योग्य बाजार सुचवा`
        : `जवळच्या APMC बाजारातील आजचे ${cropName} भाव सांगा`,
    );
    push(
      area
        ? `${area} मधील आजचे हवामान आणि फवारणीची योग्य वेळ`
        : "आजचे हवामान आणि फवारणीसाठी योग्य वेळ सांगा",
      area
        ? `${area} मधील आजचे हवामान, पावसाची शक्यता आणि फवारणीसाठी योग्य वेळ सांगा`
        : "आजचे हवामान आणि फवारणीची योग्य वेळ काय आहे?",
    );
    push(
      `${cropName} पिकाची कीड व रोगापासून काळजी कशी घ्यावी?`,
      `${cropName} पिकावर रोग आणि कीड येऊ नये म्हणून सोपे उपाय सांगा`,
    );
    push(
      "शेतकऱ्यांसाठी सध्या कोणत्या सरकारी योजना आणि अनुदान आहेत?",
      "माझ्या शेतीसाठी सध्या कोणत्या सरकारी योजना आणि अनुदान उपलब्ध आहेत?",
    );
  } else if (lang === "hi") {
    push(
      area
        ? `${area} में आज ${cropName} के मंडी भाव और बेचने की सलाह`
        : `पास की मंडी में आज ${cropName} के ताज़ा भाव देखें`,
      area
        ? `${area} और आसपास की APMC मंडियों में आज ${cropName} के भाव बताएँ और बेचने के लिए सही मंडी सुझाएँ`
        : `पास की APMC मंडी में आज ${cropName} के भाव बताएँ`,
    );
    push(
      area
        ? `${area} का आज का मौसम और छिड़काव का सही समय`
        : "आज का मौसम और छिड़काव का सही समय बताएँ",
      area
        ? `${area} में आज का मौसम, बारिश के आसार और छिड़काव का सही समय बताएँ`
        : "आज का मौसम और छिड़काव के लिए सही समय क्या है?",
    );
    push(
      `${cropName} की फसल को रोग और कीटों से कैसे बचाएँ?`,
      `${cropName} की फसल में रोग और कीटों से बचाव के आसान तरीके बताएँ`,
    );
    push(
      "किसानों के लिए अभी कौन सी सरकारी योजनाएँ और सब्सिडी हैं?",
      "मेरे खेत के लिए कौन सी सरकारी योजनाएँ और सब्सिडी मिल सकती हैं?",
    );
  } else {
    push(
      area
        ? `Compare today's ${cropName} prices across ${area} mandis`
        : `Check today's ${cropName} mandi prices near me`,
      area
        ? `Compare today's ${cropName} APMC mandi rates in and around ${area}, and tell me where I can earn more.`
        : `Check today's ${cropName} prices in nearby APMC markets.`,
    );
    push(
      area
        ? `Today's weather and safe spraying window in ${area}`
        : "Today's weather forecast and safe spraying window",
      area
        ? `What is today's weather forecast, rain chance, and safest spraying window in ${area}?`
        : "What is today's weather and spraying forecast for my farm?",
    );
    push(
      `Preventive crop care and pest checklist for ${cropName}`,
      `Give me a practical preventive care and pest checklist for my ${cropName} crop this week.`,
    );
    push(
      "Government subsidies and crop insurance schemes I qualify for",
      "What government agricultural schemes and subsidies are available for my farm?",
    );
  }

  return items.slice(0, 3);
}

function ChatHistorySidebar({
  sessions,
  currentId,
  loading,
  onSelect,
  onNewChat,
  onDelete,
  onClose,
  isMobile,
}: {
  sessions: ChatSessionMeta[];
  currentId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onClose?: () => void;
  isMobile?: boolean;
}) {
  const { lang } = useLang();
  const sidebarCopy = {
    newChat: lang === "mr" ? "नवीन संवाद" : lang === "hi" ? "नई बातचीत" : "New chat",
    closeSidebar:
      lang === "mr" ? "बाजूची पट्टी बंद करा" : lang === "hi" ? "साइडबार बंद करें" : "Close sidebar",
    history: lang === "mr" ? "जुने संवाद" : lang === "hi" ? "पिछली बातचीत" : "History",
    emptyTitle:
      lang === "mr"
        ? "मागील संवाद नाहीत"
        : lang === "hi"
          ? "कोई पिछली बातचीत नहीं"
          : "No past conversations",
    emptySub:
      lang === "mr"
        ? "तुमचे संवाद येथे दिसतील"
        : lang === "hi"
          ? "आपकी बातचीत यहाँ दिखेगी"
          : "Your chats will appear here",
    untitled:
      lang === "mr" ? "शीर्षक नसलेला संवाद" : lang === "hi" ? "बिना शीर्षक चैट" : "Untitled Chat",
    deleteChat: lang === "mr" ? "संवाद हटवा" : lang === "hi" ? "चैट हटाएँ" : "Delete chat",
  };

  return (
    <aside
      data-no-tab-swipe="true"
      className={
        isMobile
          ? "absolute inset-y-0 left-0 z-30 flex w-[272px] max-w-[85vw] flex-col border-r border-[#EAECEB] bg-white shadow-xl animate-in slide-in-from-left duration-200 dark:border-white/[0.08] dark:bg-[#0B0F0D] dark:shadow-none"
          : "relative flex w-56 sm:w-60 shrink-0 flex-col border-r border-[#EAECEB] bg-white transition-all duration-200 dark:border-white/[0.08] dark:bg-[#0B0F0D]"
      }
    >
      {/* Top New Chat Button */}
      <div className="flex items-center gap-2 border-b border-[#EAECEB] p-3 dark:border-white/[0.08]">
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

      {/* Session List */}
      <div className="flex-1 space-y-0.5 overflow-y-auto bg-white p-2 dark:bg-[#0B0F0D]">
        <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] dark:text-[#9AA8A0]">
            {sidebarCopy.history}
          </p>
          <span className="text-[10px] font-medium tabular-nums text-[#9CA3AF] dark:text-[#9AA8A0]/80">
            {sessions.length}
          </span>
        </div>

        {loading ? (
          <div className="space-y-2 p-2">
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
            <div className="h-8 animate-pulse rounded-lg bg-[#F3F5F4] dark:bg-[#1C2420]" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="mx-auto size-6 stroke-[1.5] text-[#D1D5DB] dark:text-[#9AA8A0]/45" />
            <p className="mt-2 text-xs font-medium text-[#6B7280] dark:text-[#F2F5F3]">
              {sidebarCopy.emptyTitle}
            </p>
            <p className="mt-0.5 text-[11px] text-[#9CA3AF] dark:text-[#9AA8A0]">
              {sidebarCopy.emptySub}
            </p>
          </div>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === currentId;
            return (
              <div
                key={session.id}
                onClick={() => onSelect(session.id)}
                className={[
                  "group relative flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors",
                  isActive
                    ? "bg-[#E8F3EC] font-semibold text-[#14532D] dark:border dark:border-white/10 dark:bg-[#1C2420] dark:text-[#34D399]"
                    : "text-[#374151] hover:bg-[#F5F7F6] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#F2F5F3]",
                ].join(" ")}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <MessageSquare
                    className={`size-3.5 shrink-0 transition-colors ${
                      isActive
                        ? "text-[#14532D] dark:text-[#34D399]"
                        : "text-[#9CA3AF] group-hover:text-[#14532D] dark:text-[#9AA8A0]/70 dark:group-hover:text-[#34D399]"
                    }`}
                  />
                  <span className="truncate">{session.title || sidebarCopy.untitled}</span>
                </div>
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
  const { profile } = useSession();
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
  const [waitingPhase, setWaitingPhase] = useState<number>(0);

  const copyResetTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const responseRendererPreloadRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const savedIdsRef = useRef<Set<string>>(new Set());
  const committedVoiceTurnIdsRef = useRef<Set<string>>(new Set());
  const savingIdsRef = useRef<Set<string>>(new Set());
  const restoredForUserIdRef = useRef<string | null>(null);
  const isSendingRef = useRef(false);
  const activeRequestIdRef = useRef(0);
  const pendingVoice = useRef(false);
  const spokenRef = useRef("");
  const transportStateRef = useRef({
    accessToken: session?.access_token ?? null,
    lang,
    location,
  });
  transportStateRef.current = {
    accessToken: session?.access_token ?? null,
    lang,
    location,
  };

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

  const diagnosis = useQuery({
    queryKey: ["mitra-diagnosis-context"],
    queryFn: () => diagnosisFn(),
    enabled: open,
    retry: false,
    staleTime: 120_000,
  });

  const diagnosisCtx = diagnosis.data ?? null;

  const primaryCropName = useMemo(() => {
    const savedId = profile?.saved_crops?.[0] ?? "onion";
    const found = findCrop(savedId);
    return found?.name[lang] ?? (lang === "mr" ? "कांदा" : lang === "hi" ? "प्याज" : "Onion");
  }, [profile?.saved_crops, lang]);

  const dynamicSuggestions = useMemo(() => {
    const latestSession =
      sessions.find((s) => s.id !== currentConversationId) ?? sessions[0] ?? null;
    return buildDynamicSuggestions({
      lang,
      pathname,
      cropName: primaryCropName,
      place: location?.district || location?.place || null,
      stateName: location?.state || null,
      recentSessionTitle: latestSession?.title ?? null,
      diagnosisCrop: diagnosisCtx?.crop ?? null,
      diagnosisCondition: diagnosisCtx?.condition ?? null,
    });
  }, [
    lang,
    pathname,
    primaryCropName,
    location?.district,
    location?.place,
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
          return {
            body: {
              messages: msgs.slice(-24),
              lang: transportStateRef.current.lang,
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
      setWaitingPhase(0);
      return;
    }
    setWaitingPhase(0);
    const interval = window.setInterval(() => {
      setWaitingPhase((prev) => prev + 1);
    }, 850);
    return () => window.clearInterval(interval);
  }, [busy]);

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

  const openMitra = useCallback(() => {
    if (!isDesktop) {
      setOpen(true);
      track("mitra_ai_opened");
      return;
    }

    if (!panelPosition) {
      setPanelPosition(getDefaultPanelPosition());
    }

    track("mitra_ai_opened");
    setOpen(true);
  }, [isDesktop, panelPosition]);

  useEffect(() => {
    const handleExternalOpen = () => {
      openMitra();
    };
    window.addEventListener("marketmitra:open-mitra-ai", handleExternalOpen);
    return () => window.removeEventListener("marketmitra:open-mitra-ai", handleExternalOpen);
  }, [openMitra]);

  const closeMitra = useCallback(() => {
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);
    setOpen(false);

    if (panelPosition) {
      savePosition(PANEL_STORAGE_KEY, panelPosition);
    }
  }, [panelPosition]);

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

          if (message.role === "user") {
            await titleThread(conversationIdRef.current, message);
            void refreshSessions();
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

  const send = useCallback(
    (value: string) => {
      const trimmed = value.trim();

      if (!trimmed || busy || isSendingRef.current) return;

      isSendingRef.current = true;
      const requestId = ++activeRequestIdRef.current;

      clearError();
      cancelLongPress();
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");
      setText("");
      speech.stop();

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
    [busy, clearError, cancelLongPress, preloadResponseRenderer, sendMessage, speech],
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
    const list: Array<{ message: (typeof messages)[number]; id: string; body: string }> = [];
    const lastIdx = messages.length - 1;

    for (let i = 0; i < messages.length; i += 1) {
      const message = messages[i];
      if (!message) continue;
      if (message.role !== "user" && message.role !== "assistant") continue;
      const rawBody = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
      const isStreamingThisMessage = busy && message.role === "assistant" && i === lastIdx;
      const body =
        message.role === "assistant"
          ? cleanStreamingMarkdown(rawBody, isStreamingThisMessage)
          : rawBody;
      const trimmedBody = body.trim();
      if (!trimmedBody) continue;
      const stableId = message.id || `${message.role}-${i}`;
      if (seenIds.has(stableId)) continue;

      // Guard against consecutive duplicate assistant bubbles for the same turn
      const prev = list[list.length - 1];
      if (
        message.role === "assistant" &&
        prev?.message.role === "assistant" &&
        prev.body.trim() === trimmedBody
      ) {
        continue;
      }

      seenIds.add(stableId);
      list.push({ message, id: stableId, body });
    }

    return list;
  }, [messages, busy]);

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

  const lastUserMessageIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        return i;
      }
    }

    return -1;
  }, [messages]);

  const lastUserMessageId =
    lastUserMessageIndex >= 0 ? (messages[lastUserMessageIndex]?.id ?? null) : null;

  useEffect(() => {
    if (busy) {
      setRevealedUserActionsId(null);
      setEditingMessageId(null);
      setEditingText("");
      return;
    }
    if (revealedUserActionsId && revealedUserActionsId !== lastUserMessageId) {
      setRevealedUserActionsId(null);
    }
    if (editingMessageId && editingMessageId !== lastUserMessageId) {
      setEditingMessageId(null);
      setEditingText("");
    }
  }, [busy, lastUserMessageId, revealedUserActionsId, editingMessageId]);

  const startEditingLatestMessage = useCallback(
    (messageId: string, body: string) => {
      if (busy || messageId !== lastUserMessageId) return;
      cancelLongPress();
      setRevealedUserActionsId(null);
      setEditingMessageId(messageId);
      setEditingText(body);
    },
    [busy, lastUserMessageId, cancelLongPress],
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

  const deleteLatestUserMessage = useCallback(() => {
    if (busy || isSendingRef.current || lastUserMessageIndex < 0) return;

    activeRequestIdRef.current += 1;
    clearError();
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);
    void stopChat();
    cancelLongPress();
    speech.stop();
    spokenRef.current = "";
    setRevealedUserActionsId(null);
    setEditingMessageId(null);
    setEditingText("");

    const removed = messages.slice(lastUserMessageIndex);
    const remaining = messages.slice(0, lastUserMessageIndex);

    removeTailFromPersistence(removed.map((m) => m.id));
    setMessages(remaining);
  }, [
    busy,
    lastUserMessageIndex,
    clearError,
    stopChat,
    cancelLongPress,
    messages,
    removeTailFromPersistence,
    setMessages,
    speech,
  ]);

  const saveAndRegenerateEditedMessage = useCallback(() => {
    const trimmed = editingText.trim();
    if (!trimmed || busy || isSendingRef.current || lastUserMessageIndex < 0) return;

    isSendingRef.current = true;
    const requestId = ++activeRequestIdRef.current;

    clearError();
    setLiveVoiceMode(null);
    setLiveInterimTurns([]);
    void stopChat();
    cancelLongPress();
    speech.stop();
    spokenRef.current = "";
    setRevealedUserActionsId(null);
    setEditingMessageId(null);
    setEditingText("");

    const removed = messages.slice(lastUserMessageIndex);
    const remaining = messages.slice(0, lastUserMessageIndex);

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
    busy,
    lastUserMessageIndex,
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

      isSendingRef.current = true;
      const requestId = ++activeRequestIdRef.current;

      clearError();
      cancelLongPress();
      setRevealedUserActionsId(null);
      speech.stop();
      spokenRef.current = "";

      track("mitra_ai_retry");

      void Promise.resolve(messageId ? regenerate({ messageId }) : regenerate())
        .catch((cause) => {
          console.error("Unable to regenerate Mitra reply", cause);
        })
        .finally(() => {
          if (activeRequestIdRef.current === requestId) {
            isSendingRef.current = false;
          }
        });
    },
    [busy, clearError, cancelLongPress, regenerate, speech],
  );

  /*
   * ---------------------------------------------------------
   * Derived values (strictly after all hooks)
   * ---------------------------------------------------------
   */

  const coarsePointer =
    typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const simplifyMotion = reducedMotion || coarsePointer;

  const latestMessage = messages[messages.length - 1];
  const latestUserPromptText =
    lastUserMessageIndex >= 0
      ? (messages[lastUserMessageIndex]?.parts
          .map((part) => (part.type === "text" ? part.text : ""))
          .join(" ") ?? "")
      : "";
  const loadingStages = getLoadingStagesForPrompt(latestUserPromptText, lang);
  const activeLoadingLabel =
    loadingStages[waitingPhase % loadingStages.length] ?? loadingStages[0]!;
  const latestAssistantStreamingBody =
    latestMessage?.role === "assistant"
      ? cleanStreamingMarkdown(
          latestMessage.parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
          true,
        ).trim()
      : "";
  const showWaitingLoader = busy && latestAssistantStreamingBody.length === 0;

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
          <LeafInsightMark size={26} />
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
            <header
              onPointerDown={handlePanelPointerDown}
              onPointerMove={handlePanelPointerMove}
              onPointerUp={handlePanelPointerUp}
              className={`relative z-10 flex shrink-0 cursor-grab touch-none select-none items-center gap-2.5 border-b px-4 py-3 active:cursor-grabbing ${
                isDirectCall
                  ? "border-black/[0.06] bg-[#FFFFFF] dark:border-white/[0.06] dark:bg-[#000000]"
                  : "border-[#EEF0F2] bg-[#FFFFFF] dark:border-white/[0.08] dark:bg-[#141A17]"
              }`}
            >
              {!isDirectCall && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  title={sidebarOpen ? "Hide chat history" : "Show chat history"}
                  aria-label={sidebarOpen ? "Hide chat history" : "Show chat history"}
                  aria-expanded={sidebarOpen}
                  className="press grid size-8 place-items-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#34D399]"
                >
                  {sidebarOpen ? (
                    <PanelLeftClose className="size-4" />
                  ) : (
                    <PanelLeft className="size-4" />
                  )}
                </button>
              )}

              <div className="flex min-w-0 flex-1 items-center gap-2">
                <LeafInsightMark size={18} className="shrink-0" />
                <p className="mm-mitra-wordmark truncate text-[15.5px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F2F5F3]">
                  {copy.title[lang]}
                </p>
              </div>

              <div className="relative flex items-center gap-1">
                {!isDirectCall && (
                  <button
                    type="button"
                    onClick={handleNewChat}
                    title={copy.newChat[lang]}
                    aria-label={copy.newChat[lang]}
                    className="press grid size-8 place-items-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#34D399]"
                  >
                    <Plus className="size-4" />
                  </button>
                )}

                <div
                  className="mx-0.5 hidden items-center text-[#9CA3AF] dark:text-[#9AA8A0]/60 xl:flex"
                  title={copy.dragHint[lang]}
                >
                  <GripHorizontal className="size-4" />
                </div>

                <button
                  type="button"
                  onClick={closeMitra}
                  aria-label={copy.close[lang]}
                  className="press grid size-8 place-items-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#F2F5F3]"
                >
                  <X className="size-4" />
                </button>
              </div>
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
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full min-h-0 flex-1 overflow-hidden"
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
                        onSelect={handleSelectSession}
                        onNewChat={handleNewChat}
                        onDelete={handleDeleteSession}
                      />
                    )}

                    <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0B0F0D]">
                      {messages.length === 0 ? (
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-6 dark:bg-[#0B0F0D]">
                          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-1 flex-col items-center justify-center py-8">
                            <div className="flex w-full flex-col items-center">
                              <div className="flex flex-col items-center text-center">
                                <LeafInsightMark size={38} className="mb-4" />
                                <h2 className="mm-mitra-hero max-w-[20rem] text-[25px] font-semibold leading-[1.22] tracking-[-0.02em] text-[#111827] dark:text-[#F2F5F3] sm:max-w-md sm:text-[28px]">
                                  {copy.mobileGreetingPrompt[lang]}
                                </h2>
                              </div>

                              <div
                                data-active={text.trim().length > 0 ? "true" : undefined}
                                className="mm-mitra-glow-shell mt-7 w-full max-w-[31rem] transition-all duration-300"
                              >
                                <span aria-hidden="true" className="mm-mitra-glow-ring" />
                                <form
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    if (!text.trim()) {
                                      inputRef.current?.focus();
                                      return;
                                    }
                                    if (!busy) {
                                      send(text);
                                    }
                                  }}
                                  className="relative z-10 flex w-full items-center gap-2 rounded-full bg-white py-1.5 pl-5 pr-1.5 dark:bg-[#1C2420]"
                                >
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
                                        if (text.trim() && !busy) {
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

                                    {text.trim().length > 0 ? (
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
                                        className="press grid size-10 place-items-center rounded-full bg-[#111827] text-white transition-[background-color,transform] duration-150 hover:bg-black active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                                      >
                                        <AudioLines className="size-[18px]" strokeWidth={2.1} />
                                      </button>
                                    )}
                                  </div>
                                </form>
                              </div>

                              <ul className="mt-7 mb-4 w-full max-w-[29.5rem] divide-y divide-[#F3F4F6] dark:divide-white/[0.08]">
                                {dynamicSuggestions.slice(0, 3).map((item) => (
                                  <li key={item.label}>
                                    <button
                                      type="button"
                                      onClick={() => send(item.prompt)}
                                      className="group flex w-full items-center justify-between gap-3 rounded-lg px-1.5 py-2.5 text-left transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#F8FAFC] active:scale-[0.99] active:bg-[#F8FAFC] dark:hover:bg-[#1C2420] dark:active:bg-[#1C2420]"
                                    >
                                      <span className="mm-mitra-control min-w-0 flex-1 line-clamp-2 text-[13px] font-normal leading-snug text-[#374151] transition-colors group-hover:text-[#14532D] dark:text-[#9AA8A0] dark:group-hover:text-[#F2F5F3] md:text-[13.5px]">
                                        {item.label}
                                      </span>
                                      <ArrowRight
                                        className="size-3 shrink-0 text-[#9CA3AF] transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-[#14532D] dark:text-[#9AA8A0]/70 dark:group-hover:text-[#34D399]"
                                        strokeWidth={1.75}
                                      />
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Conversation className="min-h-0 flex-1 bg-white dark:bg-[#0B0F0D]">
                            <ConversationContent className="mx-auto w-full max-w-3xl gap-5 bg-white px-4 pt-5 pb-16 dark:bg-[#0B0F0D] sm:px-6">
                              {renderedMessages.map(({ message, id, body }) => {
                                const isAssistant = message.role === "assistant";
                                const isLatestUser = !isAssistant && id === lastUserMessageId;
                                const isStreamingMessage =
                                  busy && isAssistant && id === lastAssistantId;

                                return (
                                  <Message
                                    from={message.role}
                                    key={id}
                                    className={isAssistant ? "w-full max-w-full" : "max-w-[85%]"}
                                  >
                                    {isAssistant ? (
                                      <div className="w-full min-w-0">
                                        <MessageContent
                                          data-selectable="true"
                                          data-streaming={isStreamingMessage ? "true" : undefined}
                                          className="mm-mitra-prose w-full min-w-0 max-w-full overflow-visible bg-transparent p-0"
                                        >
                                          <MessageResponse isAnimating={isStreamingMessage}>
                                            {body}
                                          </MessageResponse>
                                        </MessageContent>

                                        {!busy && (
                                          <div className="mm-mitra-control mt-2 flex items-center gap-3 text-[12.5px] font-medium text-[#6B7280] dark:text-[#9AA8A0]">
                                            <button
                                              type="button"
                                              onClick={() => handleCopyMessage(id, body)}
                                              aria-label={
                                                copiedMessageId === id
                                                  ? copy.copied[lang]
                                                  : copy.copy[lang]
                                              }
                                              className="press inline-flex items-center gap-1.5 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                            >
                                              {copiedMessageId === id ? (
                                                <Check className="size-3 text-[#14532D] dark:text-[#34D399]" />
                                              ) : (
                                                <Copy className="size-3" />
                                              )}
                                              <span
                                                className={
                                                  copiedMessageId === id
                                                    ? "text-[#14532D] dark:text-[#34D399]"
                                                    : ""
                                                }
                                              >
                                                {copiedMessageId === id
                                                  ? copy.copied[lang]
                                                  : copy.copy[lang]}
                                              </span>
                                            </button>

                                            {id === lastAssistantId && (
                                              <button
                                                type="button"
                                                onClick={() => retry(id)}
                                                aria-label={copy.retry[lang]}
                                                className="press inline-flex items-center gap-1.5 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                              >
                                                <RefreshCw className="size-3" />
                                                <span>{copy.retry[lang]}</span>
                                              </button>
                                            )}
                                          </div>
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
                                      <div
                                        className={
                                          isLatestUser
                                            ? "group/latest-user ml-auto flex max-w-full flex-col items-end"
                                            : "ml-auto flex max-w-full flex-col items-end"
                                        }
                                      >
                                        <MessageContent
                                          data-selectable="true"
                                          className="mm-mitra-user-msg group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3]"
                                        >
                                          <MessageResponse>{body}</MessageResponse>
                                        </MessageContent>

                                        {isLatestUser && !busy && (
                                          <div className="mm-mitra-control pointer-events-none flex items-center justify-end gap-3 pt-1.5 pr-1 text-[12.5px] font-medium text-[#6B7280] opacity-0 transition-opacity duration-150 group-hover/latest-user:pointer-events-auto group-hover/latest-user:opacity-100 group-focus-within/latest-user:pointer-events-auto group-focus-within/latest-user:opacity-100 dark:text-[#9AA8A0]">
                                            <button
                                              type="button"
                                              onClick={() => startEditingLatestMessage(id, body)}
                                              aria-label={copy.edit[lang]}
                                              className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                            >
                                              <Pencil className="size-3" />
                                              <span>{copy.edit[lang]}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={deleteLatestUserMessage}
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
                              })}

                              {showWaitingLoader && (
                                <div
                                  className="flex items-center gap-2.5 py-1"
                                  role="status"
                                  aria-label={activeLoadingLabel}
                                >
                                  <span className="mm-mitra-loader-orb shrink-0">
                                    <span aria-hidden="true" className="mm-mitra-pulse-ring-1" />
                                    <span aria-hidden="true" className="mm-mitra-pulse-ring-2" />
                                    <span aria-hidden="true" className="mm-mitra-aura-core" />
                                    <span className="mm-mitra-loader-leaf">
                                      <LeafInsightMark size={17} />
                                    </span>
                                  </span>
                                  <span
                                    key={activeLoadingLabel}
                                    className="mm-mitra-control mm-mitra-status-shimmer mm-mitra-stage-text text-[13.5px] font-medium tracking-[-0.01em]"
                                  >
                                    {activeLoadingLabel}
                                  </span>
                                </div>
                              )}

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
                                <div className="rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 dark:border-red-500/30 dark:bg-red-950/35">
                                  <p className="text-sm leading-relaxed text-red-700 dark:text-red-200">
                                    {copy.error[lang]}
                                  </p>

                                  {renderedMessages.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => retry(lastAssistantId ?? undefined)}
                                      className="press mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:underline dark:text-[#34D399]"
                                    >
                                      <RefreshCw className="size-3" />
                                      {copy.retry[lang]}
                                    </button>
                                  )}
                                </div>
                              )}
                              {isPopupVoice && <div aria-hidden="true" className="h-44 shrink-0" />}
                            </ConversationContent>

                            <ConversationScrollButton className="right-4 bottom-3 left-auto z-20 size-8 translate-x-0 border border-[#E5E7EB] bg-white text-[#374151] shadow-[0_6px_18px_-6px_rgba(15,23,42,0.18)] hover:bg-[#F8FAFC] hover:text-[#14532D] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:shadow-none dark:hover:bg-[#25302B] dark:hover:text-[#34D399]" />
                          </Conversation>

                          <AnimatePresence initial={false}>
                            {isPopupVoice ? (
                              <motion.div
                                key="desktop-live-popup"
                                initial={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 14, scale: 0.96 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 12, scale: 0.96 }
                                }
                                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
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
                                <form
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    send(text);
                                  }}
                                  className="mx-auto flex w-full max-w-3xl items-center gap-2 rounded-full border border-[#E5E7EB] bg-white py-1.5 pl-4 pr-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,box-shadow] focus-within:border-[#14532D]/60 focus-within:ring-2 focus-within:ring-[#14532D]/12 dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none dark:focus-within:border-[#22C55E]/60 dark:focus-within:ring-[#22C55E]/15"
                                >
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
                                        if (text.trim() && !busy) {
                                          send(text);
                                        }
                                      }
                                    }}
                                    placeholder={copy.placeholder[lang]}
                                    className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-[14.5px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                  />

                                  <div className="flex shrink-0 items-center gap-1">
                                    {lastAssistantText && !mic.listening && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          speech.speaking
                                            ? speech.stop()
                                            : speech.speak(lastAssistantText)
                                        }
                                        aria-label={
                                          speech.speaking ? copy.stopSpeak[lang] : copy.replay[lang]
                                        }
                                        title={
                                          speech.speaking ? copy.stopSpeak[lang] : copy.replay[lang]
                                        }
                                        className="press grid size-8 place-items-center rounded-full text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#25302B] dark:hover:text-[#34D399]"
                                      >
                                        {speech.speaking ? (
                                          <VolumeX className="size-4 animate-pulse text-[#14532D] dark:text-[#34D399]" />
                                        ) : spokenRef.current === lastAssistantText ? (
                                          <RotateCcw className="size-4" />
                                        ) : (
                                          <Volume2 className="size-4" />
                                        )}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      disabled={!mic.supported}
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

                                    {text.trim().length > 0 ? (
                                      <button
                                        type="submit"
                                        disabled={busy}
                                        aria-label="Send message"
                                        className="press grid size-9 place-items-center rounded-full bg-[#14532D] text-white transition-colors hover:bg-[#114425] disabled:pointer-events-none disabled:bg-[#E5EAE7] disabled:text-[#9CA3AF] dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A] dark:disabled:bg-[#141A17] dark:disabled:text-[#5F6E66]"
                                      >
                                        <ArrowUp className="size-4 stroke-[2.25]" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => enterLiveVoice("popup")}
                                        aria-label={
                                          lang === "mr"
                                            ? "व्हॉइस मोड"
                                            : lang === "hi"
                                              ? "वॉइस मोड"
                                              : "Voice mode"
                                        }
                                        className="press grid size-9 place-items-center rounded-full bg-[#111827] text-white transition-[background-color,transform] duration-150 hover:bg-black active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                                      >
                                        <AudioLines className="size-4" strokeWidth={2.15} />
                                      </button>
                                    )}
                                  </div>
                                </form>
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
              "fixed inset-0 z-[69] bg-slate-950/15 backdrop-blur-md transition-opacity duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-[#050807]/85",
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
              "origin-bottom transform-gpu will-change-[transform,opacity]",
              simplifyMotion
                ? "transition-opacity duration-150"
                : "transition-[opacity,transform,border-radius] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
              panelReady
                ? "translate-y-0 scale-100 rounded-none opacity-100"
                : "translate-y-4 scale-[0.968] rounded-t-[28px] opacity-0",
            ].join(" ")}
          >
            <div className="mm-mitra-pure-white mm-mitra-ui flex h-full min-h-0 flex-col overflow-hidden bg-[#FFFFFF] dark:bg-[#000000]">
              <header
                className={`relative z-10 flex shrink-0 select-none items-center gap-2 border-b px-3 pb-2.5 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.5rem)] ${
                  isDirectCall
                    ? "border-black/[0.06] bg-[#FFFFFF] dark:border-white/[0.06] dark:bg-[#000000]"
                    : "border-[#EEF0F2] bg-[#FFFFFF] dark:border-white/[0.08] dark:bg-[#141A17]"
                }`}
              >
                <button
                  type="button"
                  onClick={isDirectCall ? exitLiveVoice : closeMitra}
                  aria-label={copy.close[lang]}
                  className="press grid size-9 shrink-0 place-items-center rounded-full text-[#374151] transition-colors hover:bg-[#F3F5F4] hover:text-[#111827] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#F2F5F3]"
                >
                  <ChevronLeft className="size-5" />
                </button>

                {!isDirectCall && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen((prev) => !prev)}
                    title={sidebarOpen ? "Hide chat history" : "Show chat history"}
                    aria-label={sidebarOpen ? "Hide chat history" : "Show chat history"}
                    className="press grid size-9 shrink-0 place-items-center rounded-full text-[#374151] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#34D399]"
                  >
                    {sidebarOpen ? (
                      <PanelLeftClose className="size-4" />
                    ) : (
                      <PanelLeft className="size-4" />
                    )}
                  </button>
                )}

                <div className="flex min-w-0 flex-1 items-center gap-2 pl-0.5">
                  <LeafInsightMark size={18} className="shrink-0" />
                  <p className="mm-mitra-wordmark truncate text-[15.5px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F2F5F3]">
                    {copy.title[lang]}
                  </p>
                </div>

                {!isDirectCall && (
                  <button
                    type="button"
                    onClick={handleNewChat}
                    title={copy.newChat[lang]}
                    aria-label={copy.newChat[lang]}
                    className="press grid size-9 shrink-0 place-items-center rounded-full text-[#374151] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#1C2420] dark:hover:text-[#34D399]"
                  >
                    <Plus className="size-[18px]" />
                  </button>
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
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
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
                            onSelect={handleSelectSession}
                            onNewChat={handleNewChat}
                            onDelete={handleDeleteSession}
                            onClose={() => setSidebarOpen(false)}
                            isMobile={true}
                          />
                        </>
                      )}

                      {messages.length === 0 ? (
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-5 dark:bg-[#0B0F0D] md:px-8">
                          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-1 select-none flex-col items-center justify-center pt-6 pb-[calc(var(--mm-safe-bottom,env(safe-area-inset-bottom,0px))+2.5rem)] md:py-10">
                            <div className="flex w-full flex-col items-center">
                              <motion.div
                                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.22, ease: "easeOut" }}
                                className="flex flex-col items-center text-center"
                              >
                                <LeafInsightMark size={38} className="mb-4" />
                                <h2 className="mm-mitra-hero max-w-[20rem] text-[25px] font-semibold leading-[1.22] tracking-[-0.02em] text-[#111827] dark:text-[#F2F5F3] md:max-w-md md:text-[28px]">
                                  {copy.mobileGreetingPrompt[lang]}
                                </h2>
                              </motion.div>

                              <div
                                data-active={text.trim().length > 0 ? "true" : undefined}
                                className="mm-mitra-glow-shell mt-7 w-full max-w-[29rem] transition-all duration-300 md:max-w-[31rem]"
                              >
                                <span aria-hidden="true" className="mm-mitra-glow-ring" />
                                <form
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    if (!text.trim()) {
                                      inputRef.current?.focus();
                                      return;
                                    }
                                    if (!busy) {
                                      send(text);
                                    }
                                  }}
                                  className="relative z-10 flex w-full items-center gap-2 rounded-full bg-white py-1.5 pl-5 pr-1.5 dark:bg-[#1C2420]"
                                >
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
                                        if (text.trim() && !busy) {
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

                                    {text.trim().length > 0 ? (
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
                                        className="press grid size-10 place-items-center rounded-full bg-[#111827] text-white transition-[background-color,transform] duration-150 hover:bg-black active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                                      >
                                        <AudioLines className="size-[18px]" strokeWidth={2.1} />
                                      </button>
                                    )}
                                  </div>
                                </form>
                              </div>

                              <ul className="mt-7 mb-4 w-full max-w-[27.5rem] divide-y divide-[#F3F4F6] dark:divide-white/[0.08] md:max-w-[29.5rem]">
                                {dynamicSuggestions.slice(0, 3).map((item) => (
                                  <li key={item.label}>
                                    <button
                                      type="button"
                                      data-app-control="true"
                                      onClick={() => send(item.prompt)}
                                      className="group flex w-full items-center justify-between gap-3 rounded-lg px-1.5 py-2.5 text-left transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.99] active:bg-[#F8FAFC] dark:active:bg-[#1C2420] md:hover:bg-[#F8FAFC] dark:md:hover:bg-[#1C2420]"
                                    >
                                      <span className="mm-mitra-control min-w-0 flex-1 line-clamp-2 text-[13px] font-normal leading-snug text-[#374151] transition-colors group-hover:text-[#14532D] dark:text-[#9AA8A0] dark:group-hover:text-[#F2F5F3] md:text-[13.5px]">
                                        {item.label}
                                      </span>
                                      <ArrowRight
                                        className="size-3 shrink-0 text-[#9CA3AF] transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-[#14532D] dark:text-[#9AA8A0]/70 dark:group-hover:text-[#34D399]"
                                        strokeWidth={1.75}
                                      />
                                    </button>
                                  </li>
                                ))}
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
                            className="min-h-0 flex-1 bg-white dark:bg-[#0B0F0D]"
                          >
                            <ConversationContent className="mx-auto w-full max-w-3xl gap-4 bg-white px-4 pt-5 pb-16 dark:bg-[#0B0F0D] sm:px-6 md:gap-5 md:pt-6">
                              {renderedMessages.map(({ message, id, body }) => {
                                const isAssistant = message.role === "assistant";
                                const isLatestUser = !isAssistant && id === lastUserMessageId;
                                const isStreamingMessage =
                                  busy && isAssistant && id === lastAssistantId;
                                const isMobileActionsVisible =
                                  isLatestUser && revealedUserActionsId === id;

                                return (
                                  <Message
                                    from={message.role}
                                    key={id}
                                    className={isAssistant ? "w-full max-w-full" : "max-w-[85%]"}
                                  >
                                    {isAssistant ? (
                                      <div className="w-full min-w-0">
                                        <MessageContent
                                          data-selectable="true"
                                          data-streaming={isStreamingMessage ? "true" : undefined}
                                          className="mm-mitra-prose w-full min-w-0 max-w-full overflow-visible bg-transparent p-0"
                                        >
                                          <MessageResponse isAnimating={isStreamingMessage}>
                                            {body}
                                          </MessageResponse>
                                        </MessageContent>

                                        {!busy && (
                                          <div className="mm-mitra-control mt-2 flex items-center gap-3 text-[12.5px] font-medium text-[#6B7280] dark:text-[#9AA8A0]">
                                            <button
                                              type="button"
                                              onClick={() => handleCopyMessage(id, body)}
                                              aria-label={
                                                copiedMessageId === id
                                                  ? copy.copied[lang]
                                                  : copy.copy[lang]
                                              }
                                              className="press inline-flex items-center gap-1.5 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                            >
                                              {copiedMessageId === id ? (
                                                <Check className="size-3 text-[#14532D] dark:text-[#34D399]" />
                                              ) : (
                                                <Copy className="size-3" />
                                              )}
                                              <span
                                                className={
                                                  copiedMessageId === id
                                                    ? "text-[#14532D] dark:text-[#34D399]"
                                                    : ""
                                                }
                                              >
                                                {copiedMessageId === id
                                                  ? copy.copied[lang]
                                                  : copy.copy[lang]}
                                              </span>
                                            </button>

                                            {id === lastAssistantId && (
                                              <button
                                                type="button"
                                                onClick={() => retry(id)}
                                                aria-label={copy.retry[lang]}
                                                className="press inline-flex items-center gap-1.5 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                              >
                                                <RefreshCw className="size-3" />
                                                <span>{copy.retry[lang]}</span>
                                              </button>
                                            )}
                                          </div>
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
                                          if (isLatestUser && revealedUserActionsId === id) {
                                            e.stopPropagation();
                                          }
                                        }}
                                        className={
                                          isLatestUser
                                            ? "group/latest-user ml-auto flex max-w-full flex-col items-end"
                                            : "ml-auto flex max-w-full flex-col items-end"
                                        }
                                      >
                                        <MessageContent
                                          data-selectable={isLatestUser ? undefined : "true"}
                                          onPointerDown={
                                            isLatestUser
                                              ? (e) => handleLatestUserPointerDown(e, id)
                                              : undefined
                                          }
                                          onPointerMove={
                                            isLatestUser ? handleLatestUserPointerMove : undefined
                                          }
                                          onPointerUp={isLatestUser ? cancelLongPress : undefined}
                                          onPointerCancel={
                                            isLatestUser ? cancelLongPress : undefined
                                          }
                                          onPointerLeave={
                                            isLatestUser ? cancelLongPress : undefined
                                          }
                                          onContextMenu={
                                            isLatestUser
                                              ? (e) => {
                                                  e.preventDefault();
                                                }
                                              : undefined
                                          }
                                          className={[
                                            "mm-mitra-user-msg group-[.is-user]:rounded-2xl group-[.is-user]:rounded-br-md group-[.is-user]:bg-[#E8F3EC] group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-[#111827] dark:group-[.is-user]:border dark:group-[.is-user]:border-[#22C55E]/30 dark:group-[.is-user]:bg-[#0D7A43] dark:group-[.is-user]:text-[#F2F5F3]",
                                            isLatestUser
                                              ? "select-none [-webkit-touch-callout:none] md:select-text"
                                              : "",
                                          ].join(" ")}
                                        >
                                          <MessageResponse>{body}</MessageResponse>
                                        </MessageContent>

                                        {isLatestUser && !busy && (
                                          <div
                                            className={[
                                              "mm-mitra-control flex items-center justify-end gap-3 pt-1.5 pr-1 text-[12.5px] font-medium text-[#6B7280] transition-opacity duration-150 dark:text-[#9AA8A0]",
                                              isMobileActionsVisible
                                                ? "pointer-events-auto opacity-100"
                                                : "pointer-events-none max-h-0 overflow-hidden pt-0 opacity-0 md:max-h-10 md:overflow-visible md:pt-1.5 md:group-hover/latest-user:pointer-events-auto md:group-hover/latest-user:opacity-100 md:group-focus-within/latest-user:pointer-events-auto md:group-focus-within/latest-user:opacity-100",
                                            ].join(" ")}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => startEditingLatestMessage(id, body)}
                                              aria-label={copy.edit[lang]}
                                              className="press inline-flex items-center gap-1 rounded-md py-0.5 text-[#6B7280] transition-colors hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:text-[#34D399]"
                                            >
                                              <Pencil className="size-3" />
                                              <span>{copy.edit[lang]}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={deleteLatestUserMessage}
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
                              })}

                              {showWaitingLoader && (
                                <div
                                  className="flex items-center gap-2.5 py-1"
                                  role="status"
                                  aria-label={activeLoadingLabel}
                                >
                                  <span className="mm-mitra-loader-orb shrink-0">
                                    <span aria-hidden="true" className="mm-mitra-pulse-ring-1" />
                                    <span aria-hidden="true" className="mm-mitra-pulse-ring-2" />
                                    <span aria-hidden="true" className="mm-mitra-aura-core" />
                                    <span className="mm-mitra-loader-leaf">
                                      <LeafInsightMark size={17} />
                                    </span>
                                  </span>
                                  <span
                                    key={activeLoadingLabel}
                                    className="mm-mitra-control mm-mitra-status-shimmer mm-mitra-stage-text text-[13.5px] font-medium tracking-[-0.01em]"
                                  >
                                    {activeLoadingLabel}
                                  </span>
                                </div>
                              )}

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
                                <div className="rounded-xl border border-red-200 bg-red-50/50 px-4 py-3 dark:border-red-500/30 dark:bg-red-950/35">
                                  <p className="text-sm text-red-700 dark:text-red-200">
                                    {copy.error[lang]}
                                  </p>

                                  {renderedMessages.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => retry(lastAssistantId ?? undefined)}
                                      className="press mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:underline dark:text-[#34D399]"
                                    >
                                      <RefreshCw className="size-3" />
                                      {copy.retry[lang]}
                                    </button>
                                  )}
                                </div>
                              )}
                              {isPopupVoice && <div aria-hidden="true" className="h-44 shrink-0" />}
                            </ConversationContent>

                            <ConversationScrollButton className="right-4 bottom-3 left-auto z-20 size-8 translate-x-0 border border-[#E5E7EB] bg-white text-[#374151] shadow-[0_6px_18px_-6px_rgba(15,23,42,0.18)] hover:bg-[#F8FAFC] hover:text-[#14532D] dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:shadow-none dark:hover:bg-[#25302B] dark:hover:text-[#34D399]" />
                          </Conversation>

                          <AnimatePresence initial={false}>
                            {isPopupVoice ? (
                              <motion.div
                                key="mobile-live-popup"
                                initial={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 14, scale: 0.96 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                  reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, y: 12, scale: 0.96 }
                                }
                                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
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
                                <form
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    send(text);
                                  }}
                                  className="mx-auto flex w-full max-w-3xl items-center gap-2 rounded-full border border-[#E5E7EB] bg-white py-1.5 pl-4 pr-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[border-color,box-shadow] focus-within:border-[#14532D]/60 focus-within:ring-2 focus-within:ring-[#14532D]/12 dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none dark:focus-within:border-[#22C55E]/60 dark:focus-within:ring-[#22C55E]/15"
                                >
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
                                        if (text.trim() && !busy) {
                                          send(text);
                                        }
                                      }
                                    }}
                                    placeholder={copy.placeholder[lang]}
                                    className="max-h-28 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-[15px] leading-snug text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 dark:text-[#F2F5F3] dark:placeholder:text-[#9AA8A0]"
                                  />

                                  <div className="flex shrink-0 items-center gap-1">
                                    {lastAssistantText && !mic.listening && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          speech.speaking
                                            ? speech.stop()
                                            : speech.speak(lastAssistantText)
                                        }
                                        aria-label={
                                          speech.speaking ? copy.stopSpeak[lang] : copy.replay[lang]
                                        }
                                        title={
                                          speech.speaking ? copy.stopSpeak[lang] : copy.replay[lang]
                                        }
                                        className="press grid size-8 place-items-center rounded-full text-[#4B5563] transition-colors hover:bg-[#F3F5F4] hover:text-[#14532D] dark:text-[#9AA8A0] dark:hover:bg-[#25302B] dark:hover:text-[#34D399]"
                                      >
                                        {speech.speaking ? (
                                          <VolumeX className="size-4 animate-pulse text-[#14532D] dark:text-[#34D399]" />
                                        ) : spokenRef.current === lastAssistantText ? (
                                          <RotateCcw className="size-4" />
                                        ) : (
                                          <Volume2 className="size-4" />
                                        )}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      disabled={!mic.supported}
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

                                    {text.trim().length > 0 ? (
                                      <button
                                        type="submit"
                                        disabled={busy}
                                        aria-label="Send message"
                                        className="press grid size-9 place-items-center rounded-full bg-[#14532D] text-white transition-colors hover:bg-[#114425] disabled:pointer-events-none disabled:bg-[#E5EAE7] disabled:text-[#9CA3AF] dark:bg-[#0D7A43] dark:text-[#F2F5F3] dark:hover:bg-[#0B6B3A] dark:disabled:bg-[#141A17] dark:disabled:text-[#5F6E66]"
                                      >
                                        <ArrowUp className="size-4 stroke-[2.25]" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => enterLiveVoice("popup")}
                                        aria-label={
                                          lang === "mr"
                                            ? "व्हॉइस मोड"
                                            : lang === "hi"
                                              ? "वॉइस मोड"
                                              : "Voice mode"
                                        }
                                        className="press grid size-9 place-items-center rounded-full bg-[#111827] text-white transition-[background-color,transform] duration-150 hover:bg-black active:scale-[0.94] disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                                      >
                                        <AudioLines className="size-4" strokeWidth={2.15} />
                                      </button>
                                    )}
                                  </div>
                                </form>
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
