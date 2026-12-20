import type { Lang } from "./crops";

export type StateOrUtMeta = {
  code: string;
  name: Record<Lang, string>;
  aliases?: readonly string[];
  isUt?: boolean;
};

/** Complete directory of India's 28 States + 8 Union Territories with Marathi & Hindi names. */
export const INDIA_STATES_UTS: readonly StateOrUtMeta[] = [
  { code: "AP", name: { en: "Andhra Pradesh", mr: "आंध्र प्रदेश", hi: "आंध्र प्रदेश" } },
  { code: "AR", name: { en: "Arunachal Pradesh", mr: "अरुणाचल प्रदेश", hi: "अरुणाचल प्रदेश" } },
  { code: "AS", name: { en: "Assam", mr: "आसाम", hi: "असम" } },
  { code: "BR", name: { en: "Bihar", mr: "बिहार", hi: "बिहार" } },
  { code: "CG", name: { en: "Chhattisgarh", mr: "छत्तीसगड", hi: "छत्तीसगढ़" }, aliases: ["Chattisgarh"] },
  { code: "GA", name: { en: "Goa", mr: "गोवा", hi: "गोवा" } },
  { code: "GJ", name: { en: "Gujarat", mr: "गुजरात", hi: "गुजरात" } },
  { code: "HR", name: { en: "Haryana", mr: "हरियाणा", hi: "हरियाणा" } },
  { code: "HP", name: { en: "Himachal Pradesh", mr: "हिमाचल प्रदेश", hi: "हिमाचल प्रदेश" } },
  { code: "JH", name: { en: "Jharkhand", mr: "झारखंड", hi: "झारखंड" } },
  { code: "KA", name: { en: "Karnataka", mr: "कर्नाटक", hi: "कर्नाटक" } },
  { code: "KL", name: { en: "Kerala", mr: "केरळ", hi: "केरल" } },
  { code: "MP", name: { en: "Madhya Pradesh", mr: "मध्य प्रदेश", hi: "मध्य प्रदेश" } },
  { code: "MH", name: { en: "Maharashtra", mr: "महाराष्ट्र", hi: "महाराष्ट्र" } },
  { code: "MN", name: { en: "Manipur", mr: "मणिपूर", hi: "मणिपुर" } },
  { code: "ML", name: { en: "Meghalaya", mr: "मेघालय", hi: "मेघालय" } },
  { code: "MZ", name: { en: "Mizoram", mr: "मिझोरम", hi: "मिज़ोरम" } },
  { code: "NL", name: { en: "Nagaland", mr: "नागालँड", hi: "नागालैंड" } },
  { code: "OD", name: { en: "Odisha", mr: "ओडिशा", hi: "ओडिशा" }, aliases: ["Orissa"] },
  { code: "PB", name: { en: "Punjab", mr: "पंजाब", hi: "पंजाब" } },
  { code: "RJ", name: { en: "Rajasthan", mr: "राजस्थान", hi: "राजस्थान" } },
  { code: "SK", name: { en: "Sikkim", mr: "सिक्कीम", hi: "सिक्किम" } },
  { code: "TN", name: { en: "Tamil Nadu", mr: "तामिळनाडू", hi: "तमिलनाडु" } },
  { code: "TS", name: { en: "Telangana", mr: "तेलंगणा", hi: "तेलंगाना" }, aliases: ["TG"] },
  { code: "TR", name: { en: "Tripura", mr: "त्रिपुरा", hi: "त्रिपुरा" } },
  { code: "UP", name: { en: "Uttar Pradesh", mr: "उत्तर प्रदेश", hi: "उत्तर प्रदेश" } },
  { code: "UK", name: { en: "Uttarakhand", mr: "उत्तराखंड", hi: "उत्तराखंड" }, aliases: ["Uttrakhand"] },
  { code: "WB", name: { en: "West Bengal", mr: "पश्चिम बंगाल", hi: "पश्चिम बंगाल" } },
  // 8 Union Territories
  { code: "AN", name: { en: "Andaman & Nicobar", mr: "अंदमान व निकोबार", hi: "अंडमान और निकोबार" }, isUt: true },
  { code: "CH", name: { en: "Chandigarh", mr: "चंदीगड", hi: "चंडीगढ़" }, isUt: true },
  { code: "DN", name: { en: "Dadra & Nagar Haveli and Daman & Diu", mr: "दादरा व नगर हवेली आणि दमण व दीव", hi: "दादरा और नगर हवेली एवं दमन व दीव" }, isUt: true },
  { code: "DL", name: { en: "Delhi", mr: "दिल्ली", hi: "दिल्ली" }, aliases: ["NCT of Delhi", "New Delhi"], isUt: true },
  { code: "JK", name: { en: "Jammu & Kashmir", mr: "जम्मू व काश्मीर", hi: "जम्मू और कश्मीर" }, isUt: true },
  { code: "LA", name: { en: "Ladakh", mr: "लडाख", hi: "लद्दाख" }, isUt: true },
  { code: "LD", name: { en: "Lakshadweep", mr: "लक्षद्वीप", hi: "लक्षद्वीप" }, isUt: true },
  { code: "PY", name: { en: "Puducherry", mr: "पुदुच्चेरी", hi: "पुडुचेरी" }, aliases: ["Pondicherry"], isUt: true },
] as const;

export function resolveStateCode(input: string | null | undefined): string {
  const raw = (input ?? "").trim().toLowerCase();
  if (!raw || raw === "in" || raw === "all" || raw === "india" || raw === "all india") return "IN";
  for (const st of INDIA_STATES_UTS) {
    if (
      st.code.toLowerCase() === raw ||
      st.name.en.toLowerCase() === raw ||
      st.name.mr.toLowerCase() === raw ||
      st.name.hi.toLowerCase() === raw ||
      st.aliases?.some((a) => a.toLowerCase() === raw)
    ) {
      return st.code;
    }
  }
  return "IN";
}

export function getStateNameByCode(code: string | null | undefined, lang: Lang): string {
  if (!code || code === "IN") {
    return lang === "mr" ? "संपूर्ण भारत" : lang === "hi" ? "अखिल भारत" : "All India";
  }
  const hit = INDIA_STATES_UTS.find((s) => s.code === code.toUpperCase());
  return hit ? hit.name[lang] : code;
}

export function getStateEnglishNameByCode(code: string | null | undefined): string | undefined {
  if (!code || code === "IN") return undefined;
  return INDIA_STATES_UTS.find((s) => s.code === code.toUpperCase())?.name.en;
}
