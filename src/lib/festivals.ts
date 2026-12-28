import { useEffect, useState } from "react";

import type { Lang } from "@/lib/crops";

export type FestivalBadgeType =
  "santa-cap" | "diya" | "kite" | "tricolor" | "gudi" | "sparkle" | "gulal" | "lotus" | "none";

export type FestivalParticleMode = "snow" | "embers" | "petals" | "confetti" | "none";

export type FestivalConfig = {
  id: string;
  name: string;
  start: string; // YYYY-MM-DD (IST inclusive)
  end: string; // YYYY-MM-DD (IST inclusive)
  greeting: {
    en: string;
    mr: string;
    hi: string;
  };
  accentColorLight: string;
  accentColorDark: string;
  ambientTintLight: string;
  ambientTintDark: string;
  badgeType: FestivalBadgeType;
  particleMode: FestivalParticleMode;
};

type FestivalPreset = Omit<FestivalConfig, "start" | "end">;

const FESTIVAL_THEMES_KEY = "mm_festival_themes";
const FESTIVAL_THEMES_EVENT = "mm:festival-themes";

const PRESETS: Record<string, FestivalPreset> = {
  christmas: {
    id: "christmas",
    name: "Christmas",
    greeting: {
      en: "Merry Christmas, {name}",
      mr: "नाताळच्या शुभेच्छा, {name}",
      hi: "मेरी क्रिसमस, {name}",
    },
    accentColorLight: "#c81e1e",
    accentColorDark: "#f87171",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(147, 197, 253, 0.22) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(56, 189, 248, 0.14) 0%, transparent 72%)",
    badgeType: "santa-cap",
    particleMode: "snow",
  },
  "new-year": {
    id: "new-year",
    name: "New Year",
    greeting: {
      en: "Happy New Year, {name}",
      mr: "नवीन वर्षाच्या शुभेच्छा, {name}",
      hi: "नव वर्ष की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#b45309",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 191, 36, 0.18) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 191, 36, 0.13) 0%, transparent 72%)",
    badgeType: "sparkle",
    particleMode: "embers",
  },
  "makar-sankranti": {
    id: "makar-sankranti",
    name: "Makar Sankranti",
    greeting: {
      en: "Happy Makar Sankranti, {name}",
      mr: "मकर संक्रांतीच्या शुभेच्छा, {name}",
      hi: "मकर संक्रांति की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#d97706",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.16) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.12) 0%, transparent 72%)",
    badgeType: "kite",
    particleMode: "petals",
  },
  "republic-day": {
    id: "republic-day",
    name: "Republic Day",
    greeting: {
      en: "Happy Republic Day, {name}",
      mr: "प्रजासत्ताक दिनाच्या शुभेच्छा, {name}",
      hi: "गणतंत्र दिवस की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#138808",
    accentColorDark: "#34d399",
    ambientTintLight:
      "radial-gradient(60% 38% at 20% 0%, rgba(255, 153, 51, 0.14) 0%, transparent 65%), radial-gradient(60% 38% at 80% 0%, rgba(19, 136, 8, 0.12) 0%, transparent 65%)",
    ambientTintDark:
      "radial-gradient(60% 38% at 20% 0%, rgba(255, 153, 51, 0.11) 0%, transparent 65%), radial-gradient(60% 38% at 80% 0%, rgba(52, 211, 153, 0.10) 0%, transparent 65%)",
    badgeType: "tricolor",
    particleMode: "confetti",
  },
  "maha-shivaratri": {
    id: "maha-shivaratri",
    name: "Maha Shivaratri",
    greeting: {
      en: "Happy Maha Shivaratri, {name}",
      mr: "महाशिवरात्रीच्या शुभेच्छा, {name}",
      hi: "महाशिवरात्रि की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#4338ca",
    accentColorDark: "#818cf8",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(129, 140, 248, 0.16) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(129, 140, 248, 0.14) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "none",
  },
  holi: {
    id: "holi",
    name: "Holi",
    greeting: {
      en: "Happy Holi, {name}",
      mr: "होळीच्या हार्दिक शुभेच्छा, {name}",
      hi: "होली की हार्दिक शुभकामनाएँ, {name}",
    },
    accentColorLight: "#db2777",
    accentColorDark: "#f472b6",
    ambientTintLight:
      "radial-gradient(56% 38% at 22% 0%, rgba(244, 114, 182, 0.15) 0%, transparent 66%), radial-gradient(56% 38% at 80% 0%, rgba(251, 191, 36, 0.14) 0%, transparent 66%)",
    ambientTintDark:
      "radial-gradient(56% 38% at 22% 0%, rgba(244, 114, 182, 0.12) 0%, transparent 66%), radial-gradient(56% 38% at 80% 0%, rgba(251, 191, 36, 0.10) 0%, transparent 66%)",
    badgeType: "gulal",
    particleMode: "confetti",
  },
  "gudi-padwa": {
    id: "gudi-padwa",
    name: "Gudi Padwa",
    greeting: {
      en: "Happy Gudi Padwa, {name}",
      mr: "गुढीपाडव्याच्या शुभेच्छा, {name}",
      hi: "गुड़ी पड़वा की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#ea580c",
    accentColorDark: "#fb923c",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.18) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.13) 0%, transparent 72%)",
    badgeType: "gudi",
    particleMode: "petals",
  },
  "ram-navami": {
    id: "ram-navami",
    name: "Ram Navami",
    greeting: {
      en: "Happy Ram Navami, {name}",
      mr: "रामनवमीच्या शुभेच्छा, {name}",
      hi: "राम नवमी की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#d97706",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.15) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.11) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "petals",
  },
  "hanuman-jayanti": {
    id: "hanuman-jayanti",
    name: "Hanuman Jayanti",
    greeting: {
      en: "Happy Hanuman Jayanti, {name}",
      mr: "हनुमान जयंतीच्या शुभेच्छा, {name}",
      hi: "हनुमान जयंती की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#ea580c",
    accentColorDark: "#fb923c",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(249, 115, 22, 0.15) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(249, 115, 22, 0.11) 0%, transparent 72%)",
    badgeType: "sparkle",
    particleMode: "none",
  },
  "akshaya-tritiya": {
    id: "akshaya-tritiya",
    name: "Akshaya Tritiya",
    greeting: {
      en: "Happy Akshaya Tritiya, {name}",
      mr: "अक्षय्य तृतीयेच्या शुभेच्छा, {name}",
      hi: "अक्षय तृतीया की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#b45309",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 191, 36, 0.17) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 191, 36, 0.12) 0%, transparent 72%)",
    badgeType: "sparkle",
    particleMode: "embers",
  },
  "maharashtra-day": {
    id: "maharashtra-day",
    name: "Maharashtra Day",
    greeting: {
      en: "Happy Maharashtra Day, {name}",
      mr: "महाराष्ट्र दिनाच्या शुभेच्छा, {name}",
      hi: "महाराष्ट्र दिवस की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#ea580c",
    accentColorDark: "#fb923c",
    ambientTintLight:
      "radial-gradient(60% 38% at 25% 0%, rgba(249, 115, 22, 0.14) 0%, transparent 66%), radial-gradient(60% 38% at 75% 0%, rgba(11, 110, 70, 0.12) 0%, transparent 66%)",
    ambientTintDark:
      "radial-gradient(60% 38% at 25% 0%, rgba(249, 115, 22, 0.11) 0%, transparent 66%), radial-gradient(60% 38% at 75% 0%, rgba(40, 209, 138, 0.10) 0%, transparent 66%)",
    badgeType: "gudi",
    particleMode: "petals",
  },
  "nag-panchami": {
    id: "nag-panchami",
    name: "Nag Panchami",
    greeting: {
      en: "Happy Nag Panchami, {name}",
      mr: "नागपंचमीच्या शुभेच्छा, {name}",
      hi: "नाग पंचमी की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#0b6e46",
    accentColorDark: "#28d18a",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(16, 185, 129, 0.15) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(40, 209, 138, 0.12) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "none",
  },
  "independence-day": {
    id: "independence-day",
    name: "Independence Day",
    greeting: {
      en: "Happy Independence Day, {name}",
      mr: "स्वातंत्र्य दिनाच्या शुभेच्छा, {name}",
      hi: "स्वतंत्रता दिवस की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#138808",
    accentColorDark: "#34d399",
    ambientTintLight:
      "radial-gradient(60% 38% at 20% 0%, rgba(255, 153, 51, 0.15) 0%, transparent 65%), radial-gradient(60% 38% at 80% 0%, rgba(19, 136, 8, 0.13) 0%, transparent 65%)",
    ambientTintDark:
      "radial-gradient(60% 38% at 20% 0%, rgba(255, 153, 51, 0.11) 0%, transparent 65%), radial-gradient(60% 38% at 80% 0%, rgba(52, 211, 153, 0.10) 0%, transparent 65%)",
    badgeType: "tricolor",
    particleMode: "confetti",
  },
  "raksha-bandhan": {
    id: "raksha-bandhan",
    name: "Raksha Bandhan",
    greeting: {
      en: "Happy Raksha Bandhan, {name}",
      mr: "रक्षाबंधनाच्या शुभेच्छा, {name}",
      hi: "रक्षाबंधन की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#e11d48",
    accentColorDark: "#fb7185",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(244, 63, 94, 0.13) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 113, 133, 0.11) 0%, transparent 72%)",
    badgeType: "sparkle",
    particleMode: "petals",
  },
  janmashtami: {
    id: "janmashtami",
    name: "Janmashtami",
    greeting: {
      en: "Happy Janmashtami, {name}",
      mr: "गोकुळाष्टमीच्या शुभेच्छा, {name}",
      hi: "जन्माष्टमी की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#0284c7",
    accentColorDark: "#38bdf8",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(56, 189, 248, 0.16) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(56, 189, 248, 0.12) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "none",
  },
  "bail-pola": {
    id: "bail-pola",
    name: "Bail Pola",
    greeting: {
      en: "Happy Bail Pola, {name}",
      mr: "बैलपोळ्याच्या शुभेच्छा, {name}",
      hi: "बैल पोला की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#0b6e46",
    accentColorDark: "#28d18a",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.16) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.12) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "petals",
  },
  "ganesh-chaturthi": {
    id: "ganesh-chaturthi",
    name: "Ganesh Chaturthi",
    greeting: {
      en: "Happy Ganesh Chaturthi, {name}",
      mr: "गणेशोत्सवाच्या शुभेच्छा, {name}",
      hi: "गणेश चतुर्थी की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#ea580c",
    accentColorDark: "#fb923c",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.18) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 146, 60, 0.13) 0%, transparent 72%)",
    badgeType: "lotus",
    particleMode: "petals",
  },
  "gandhi-jayanti": {
    id: "gandhi-jayanti",
    name: "Gandhi Jayanti",
    greeting: {
      en: "Gandhi Jayanti, {name}",
      mr: "गांधी जयंती विनम्र अभिवादन, {name}",
      hi: "गांधी जयंती की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#0b6e46",
    accentColorDark: "#28d18a",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(16, 185, 129, 0.12) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(40, 209, 138, 0.10) 0%, transparent 72%)",
    badgeType: "tricolor",
    particleMode: "none",
  },
  dussehra: {
    id: "dussehra",
    name: "Dussehra",
    greeting: {
      en: "Happy Dussehra, {name}",
      mr: "विजयादशमीच्या शुभेच्छा, {name}",
      hi: "दशहरा की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#d97706",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.18) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.13) 0%, transparent 72%)",
    badgeType: "sparkle",
    particleMode: "petals",
  },
  diwali: {
    id: "diwali",
    name: "Diwali",
    greeting: {
      en: "Happy Diwali, {name}",
      mr: "दीपावलीच्या शुभेच्छा, {name}",
      hi: "दीपावली की शुभकामनाएँ, {name}",
    },
    accentColorLight: "#d97706",
    accentColorDark: "#fbbf24",
    ambientTintLight:
      "radial-gradient(68% 42% at 50% 0%, rgba(245, 158, 11, 0.20) 0%, transparent 72%)",
    ambientTintDark:
      "radial-gradient(68% 42% at 50% 0%, rgba(251, 191, 36, 0.15) 0%, transparent 72%)",
    badgeType: "diya",
    particleMode: "embers",
  },
};

/**
 * Accurate 2026–2030 IST Lunar / Hindu Festival Date Windows (inclusive YYYY-MM-DD).
 * Zero backend calls required; automatically flips at midnight IST.
 */
const LUNAR_WINDOWS_2026_2030: ReadonlyArray<{
  presetId: keyof typeof PRESETS;
  start: string;
  end: string;
}> = [
  // 2026
  { presetId: "maha-shivaratri", start: "2026-02-15", end: "2026-02-15" },
  { presetId: "holi", start: "2026-03-03", end: "2026-03-04" },
  { presetId: "gudi-padwa", start: "2026-03-19", end: "2026-03-19" },
  { presetId: "ram-navami", start: "2026-03-26", end: "2026-03-27" },
  { presetId: "hanuman-jayanti", start: "2026-04-02", end: "2026-04-02" },
  { presetId: "akshaya-tritiya", start: "2026-04-19", end: "2026-04-20" },
  { presetId: "nag-panchami", start: "2026-08-17", end: "2026-08-17" },
  { presetId: "raksha-bandhan", start: "2026-08-28", end: "2026-08-28" },
  { presetId: "janmashtami", start: "2026-09-04", end: "2026-09-04" },
  { presetId: "bail-pola", start: "2026-09-10", end: "2026-09-11" },
  { presetId: "ganesh-chaturthi", start: "2026-09-14", end: "2026-09-16" },
  { presetId: "dussehra", start: "2026-10-19", end: "2026-10-20" },
  { presetId: "diwali", start: "2026-11-06", end: "2026-11-11" },

  // 2027
  { presetId: "maha-shivaratri", start: "2027-03-06", end: "2027-03-06" },
  { presetId: "holi", start: "2027-03-22", end: "2027-03-23" },
  { presetId: "gudi-padwa", start: "2027-04-07", end: "2027-04-07" },
  { presetId: "ram-navami", start: "2027-04-15", end: "2027-04-15" },
  { presetId: "hanuman-jayanti", start: "2027-04-20", end: "2027-04-20" },
  { presetId: "akshaya-tritiya", start: "2027-05-09", end: "2027-05-09" },
  { presetId: "nag-panchami", start: "2027-08-06", end: "2027-08-06" },
  { presetId: "raksha-bandhan", start: "2027-08-17", end: "2027-08-17" },
  { presetId: "janmashtami", start: "2027-08-25", end: "2027-08-25" },
  { presetId: "bail-pola", start: "2027-08-31", end: "2027-08-31" },
  { presetId: "ganesh-chaturthi", start: "2027-09-04", end: "2027-09-06" },
  { presetId: "dussehra", start: "2027-10-09", end: "2027-10-10" },
  { presetId: "diwali", start: "2027-10-27", end: "2027-10-31" },

  // 2028
  { presetId: "maha-shivaratri", start: "2028-02-23", end: "2028-02-23" },
  { presetId: "holi", start: "2028-03-10", end: "2028-03-11" },
  { presetId: "gudi-padwa", start: "2028-03-27", end: "2028-03-27" },
  { presetId: "ram-navami", start: "2028-04-03", end: "2028-04-03" },
  { presetId: "hanuman-jayanti", start: "2028-04-09", end: "2028-04-09" },
  { presetId: "akshaya-tritiya", start: "2028-04-27", end: "2028-04-27" },
  { presetId: "nag-panchami", start: "2028-07-26", end: "2028-07-26" },
  { presetId: "raksha-bandhan", start: "2028-08-05", end: "2028-08-05" },
  { presetId: "janmashtami", start: "2028-08-13", end: "2028-08-13" },
  { presetId: "bail-pola", start: "2028-08-19", end: "2028-08-19" },
  { presetId: "ganesh-chaturthi", start: "2028-08-23", end: "2028-08-25" },
  { presetId: "dussehra", start: "2028-09-27", end: "2028-09-28" },
  { presetId: "diwali", start: "2028-10-15", end: "2028-10-19" },

  // 2029
  { presetId: "maha-shivaratri", start: "2029-02-11", end: "2029-02-11" },
  { presetId: "holi", start: "2029-02-28", end: "2029-03-01" },
  { presetId: "gudi-padwa", start: "2029-03-16", end: "2029-03-16" },
  { presetId: "ram-navami", start: "2029-03-24", end: "2029-03-24" },
  { presetId: "hanuman-jayanti", start: "2029-03-30", end: "2029-03-30" },
  { presetId: "akshaya-tritiya", start: "2029-04-16", end: "2029-04-16" },
  { presetId: "nag-panchami", start: "2029-08-14", end: "2029-08-14" },
  { presetId: "raksha-bandhan", start: "2029-08-24", end: "2029-08-24" },
  { presetId: "janmashtami", start: "2029-09-01", end: "2029-09-01" },
  { presetId: "bail-pola", start: "2029-09-07", end: "2029-09-07" },
  { presetId: "ganesh-chaturthi", start: "2029-09-11", end: "2029-09-13" },
  { presetId: "dussehra", start: "2029-10-16", end: "2029-10-17" },
  { presetId: "diwali", start: "2029-11-03", end: "2029-11-07" },

  // 2030
  { presetId: "maha-shivaratri", start: "2030-03-02", end: "2030-03-02" },
  { presetId: "holi", start: "2030-03-19", end: "2030-03-20" },
  { presetId: "gudi-padwa", start: "2030-04-04", end: "2030-04-04" },
  { presetId: "ram-navami", start: "2030-04-12", end: "2030-04-12" },
  { presetId: "hanuman-jayanti", start: "2030-04-18", end: "2030-04-18" },
  { presetId: "akshaya-tritiya", start: "2030-05-05", end: "2030-05-05" },
  { presetId: "nag-panchami", start: "2030-08-03", end: "2030-08-03" },
  { presetId: "raksha-bandhan", start: "2030-08-13", end: "2030-08-13" },
  { presetId: "janmashtami", start: "2030-08-21", end: "2030-08-21" },
  { presetId: "bail-pola", start: "2030-08-27", end: "2030-08-27" },
  { presetId: "ganesh-chaturthi", start: "2030-08-31", end: "2030-09-02" },
  { presetId: "dussehra", start: "2030-10-05", end: "2030-10-06" },
  { presetId: "diwali", start: "2030-10-24", end: "2030-10-28" },
];

function getIstDateString(now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function getFixedAnnualWindows(year: number): FestivalConfig[] {
  const mk = (presetId: keyof typeof PRESETS, start: string, end: string): FestivalConfig => ({
    ...PRESETS[presetId]!,
    start,
    end,
  });

  return [
    mk("new-year", `${year}-01-01`, `${year}-01-02`),
    mk("makar-sankranti", `${year}-01-13`, `${year}-01-15`),
    mk("republic-day", `${year}-01-25`, `${year}-01-26`),
    mk("maharashtra-day", `${year}-05-01`, `${year}-05-01`),
    mk("independence-day", `${year}-08-14`, `${year}-08-15`),
    mk("gandhi-jayanti", `${year}-10-02`, `${year}-10-02`),
    mk("christmas", `${year}-12-23`, `${year}-12-28`),
    mk("new-year", `${year}-12-31`, `${year}-12-31`),
  ];
}

function getDevPreviewOverride(): FestivalConfig | null | undefined {
  if (!import.meta.env.DEV || typeof window === "undefined") return undefined;
  try {
    const param = new URLSearchParams(window.location.search).get("festival")?.trim().toLowerCase();
    if (!param) return undefined;
    if (param === "none" || param === "off") return null;
    const preset = PRESETS[param];
    if (!preset) return undefined;
    const today = getIstDateString(new Date());
    return { ...preset, start: today, end: today };
  } catch {
    return undefined;
  }
}

export function getActiveFestival(now: Date = new Date()): FestivalConfig | null {
  const devOverride = getDevPreviewOverride();
  if (devOverride !== undefined) return devOverride;

  const today = getIstDateString(now);
  const year = Number(today.slice(0, 4)) || now.getFullYear();

  for (const w of LUNAR_WINDOWS_2026_2030) {
    if (today >= w.start && today <= w.end) {
      const preset = PRESETS[w.presetId];
      if (preset) return { ...preset, start: w.start, end: w.end };
    }
  }

  for (const fixed of getFixedAnnualWindows(year)) {
    if (today >= fixed.start && today <= fixed.end) {
      return fixed;
    }
  }

  return null;
}

export function formatFestivalGreeting(
  festival: FestivalConfig,
  lang: Lang,
  firstName: string,
): string {
  const template = festival.greeting[lang] || festival.greeting.en;
  return template.replace("{name}", firstName);
}

export function readFestivalThemesEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(FESTIVAL_THEMES_KEY);
    if (raw === null) return true;
    return raw !== "0" && raw !== "false";
  } catch {
    return true;
  }
}

export function setFestivalThemesEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FESTIVAL_THEMES_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new CustomEvent(FESTIVAL_THEMES_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useFestivalThemesEnabled(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => readFestivalThemesEnabled());

  useEffect(() => {
    const sync = () => setEnabledState(readFestivalThemesEnabled());
    window.addEventListener(FESTIVAL_THEMES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FESTIVAL_THEMES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = (next: boolean) => {
    setEnabledState(next);
    setFestivalThemesEnabled(next);
  };

  return [enabled, update];
}

export function useActiveFestival(): FestivalConfig | null {
  const [enabled] = useFestivalThemesEnabled();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setTick((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  void tick;
  if (!enabled) return null;
  return getActiveFestival();
}
