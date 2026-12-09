import type { Lang } from "./crops";
import { DEFAULT_EDGE_VOICES, MALE_EDGE_VOICES } from "./tts-speech-text";

/** Emotional colour Mitra can speak with. Kept subtle — never theatrical. */
export type VoiceMood = "friendly" | "informative" | "concerned" | "reassuring" | "happy";

export type MitraVoice = {
  id: string;
  name: string;
  style: Record<Lang, string>;
  gender: "female" | "male";
  /** Microsoft Edge Indian neural voice per language. */
  edgeVoice: Record<Lang, string>;
  /** Gentle persona cadence offsets around the warm conversational baseline (-4%, +2Hz). */
  rateOffset: number;
  pitchOffsetHz: number;
};

/** Mitra voice identities backed by Microsoft Edge Indian neural voices. */
export const MITRA_VOICES: MitraVoice[] = [
  {
    id: "aarohi",
    name: "Aarohi",
    gender: "female",
    edgeVoice: { ...DEFAULT_EDGE_VOICES },
    rateOffset: 0,
    pitchOffsetHz: 0,
    style: {
      en: "Warm and natural",
      mr: "आपुलकीचा आणि सहज",
      hi: "अपनापन भरा और सहज",
    },
  },
  {
    id: "meera",
    name: "Meera",
    gender: "female",
    edgeVoice: { ...DEFAULT_EDGE_VOICES },
    rateOffset: 2,
    pitchOffsetHz: 1,
    style: {
      en: "Clear and crisp",
      mr: "स्पष्ट आणि सुटसुटीत",
      hi: "साफ़ और सीधा",
    },
  },
  {
    id: "kavita",
    name: "Kavita",
    gender: "female",
    edgeVoice: { ...DEFAULT_EDGE_VOICES },
    rateOffset: -3,
    pitchOffsetHz: -1,
    style: {
      en: "Soft and calm",
      mr: "शांत आणि नम्र",
      hi: "सौम्य और शांत",
    },
  },
  {
    id: "arjun",
    name: "Arjun",
    gender: "male",
    edgeVoice: { ...MALE_EDGE_VOICES },
    rateOffset: 0,
    pitchOffsetHz: 0,
    style: {
      en: "Calm and steady",
      mr: "शांत आणि संथ",
      hi: "शांत और सधा हुआ",
    },
  },
  {
    id: "rohan",
    name: "Rohan",
    gender: "male",
    edgeVoice: { ...MALE_EDGE_VOICES },
    rateOffset: 3,
    pitchOffsetHz: 1,
    style: {
      en: "Bright and lively",
      mr: "उत्साही आणि स्पष्ट",
      hi: "जोशीला और साफ़",
    },
  },
  {
    id: "vikram",
    name: "Vikram",
    gender: "male",
    edgeVoice: { ...MALE_EDGE_VOICES },
    rateOffset: -3,
    pitchOffsetHz: -2,
    style: {
      en: "Deep and steady",
      mr: "गंभीर आणि विश्वासार्ह",
      hi: "गहरा और भरोसेमंद",
    },
  },
];

export function findVoice(id?: string): MitraVoice {
  if (!id) return MITRA_VOICES[0]!;
  return MITRA_VOICES.find((v) => v.id === id) ?? MITRA_VOICES[0]!;
}

export function resolveEdgeVoice(lang: Lang, voiceId?: string): string {
  const voice = findVoice(voiceId);
  return voice.edgeVoice[lang] ?? DEFAULT_EDGE_VOICES[lang];
}

const CONCERN_WORDS = [
  "warning",
  "alert",
  "avoid",
  "risk",
  "damage",
  "heavy rain",
  "loss",
  "do not",
  "unsafe",
  "danger",
  "इशारा",
  "धोका",
  "नुकसान",
  "टाळा",
  "चेतावनी",
  "खतरा",
  "बचें",
];
const REASSURE_WORDS = [
  "don't worry",
  "no need to worry",
  "understandable",
  "i understand",
  "we can",
  "काळजी करू नका",
  "समजतं",
  "चिंता न करें",
  "समझ सकता",
];
const HAPPY_WORDS = [
  "good news",
  "increased",
  "higher price",
  "best price",
  "congratulations",
  "excellent",
  "चांगली बातमी",
  "वाढ",
  "सर्वोत्तम",
  "अभिनंदन",
  "अच्छी खबर",
  "बढ़",
];
const DATA_WORDS = ["₹", "quintal", "agmarknet", "क्विंटल", "mandi", "forecast", "अंदाज"];

/** Infers a natural mood from the answer text — no model call needed. */
export function detectMood(text: string): VoiceMood {
  const t = text.toLowerCase();
  const has = (list: string[]) => list.some((w) => t.includes(w.toLowerCase()));
  if (has(CONCERN_WORDS)) return "concerned";
  if (has(REASSURE_WORDS)) return "reassuring";
  if (has(HAPPY_WORDS)) return "happy";
  if (has(DATA_WORDS)) return "informative";
  return "friendly";
}

export const VOICE_PREVIEW: Record<Lang, string> = {
  en: "Namaste, I am Mitra. Today's onion rate in your nearest mandi looks steady, so you have time to plan.",
  mr: "नमस्कार, मी मित्र. तुमच्या जवळच्या बाजारात आज कांद्याचा दर स्थिर दिसतो, त्यामुळे नियोजनासाठी वेळ आहे.",
  hi: "नमस्ते, मैं मित्र हूँ. आपकी नज़दीकी मंडी में आज प्याज़ का भाव स्थिर दिख रहा है, इसलिए योजना बनाने का समय है.",
};
