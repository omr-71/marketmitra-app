import { z } from "zod";
import type { Lang } from "./crops";

export const diagnosisIssueTypeSchema = z.enum([
  "fungal",
  "bacterial",
  "viral",
  "pest",
  "nutrient",
  "healthy",
  "unclear",
]);

export type DiagnosisIssueType = z.infer<typeof diagnosisIssueTypeSchema>;

export const diagnosisSeveritySchema = z.enum(["mild", "moderate", "severe", "none"]);
export type DiagnosisSeverity = z.infer<typeof diagnosisSeveritySchema>;

export const diagnosisUrgencySchema = z.enum(["monitor", "treat_soon", "act_today"]);
export type DiagnosisUrgency = z.infer<typeof diagnosisUrgencySchema>;

export const sprayDoseUnitSchema = z.enum(["g", "ml"]);
export type SprayDoseUnit = z.infer<typeof sprayDoseUnitSchema>;

export const structuredSprayProductSchema = z.object({
  rank: z.enum(["primary", "backup"]),
  name: z.string().trim().min(1).max(100),
  activeIngredient: z.string().trim().min(1).max(120),
  formulation: z.string().trim().max(60).nullable().default(null),
  brandExamples: z.array(z.string().trim().min(1).max(60)).max(2).default([]),
  doseValuePerLiter: z.number().finite().positive().max(250).nullable().default(null),
  doseUnit: sprayDoseUnitSchema.default("g"),
  doseNote: z.string().trim().max(120).nullable().default(null),
  sprayIntervalDays: z.number().int().min(1).max(60).nullable().default(null),
  maxSprays: z.number().int().min(1).max(10).nullable().default(null),
  phiDays: z.number().int().min(0).max(120).nullable().default(null),
  rainfastHours: z.number().int().min(1).max(48).nullable().default(null),
  targetNote: z.string().trim().max(160).default(""),
  modeTag: z.string().trim().max(40).nullable().optional(),
});

export type StructuredSprayProduct = z.infer<typeof structuredSprayProductSchema>;

export const plantPartVisibleSchema = z.enum([
  "leaf_blade",
  "leaf_tip",
  "bulb_neck",
  "fruit",
  "stem",
  "roots",
  "whole_plant",
  "unclear",
]);

export const applicationTypeSchema = z.enum(["foliar_spray", "soil_drench", "cultural_only"]);

export const possibleMatchSchema = z.object({
  issueId: z.string().trim().max(80).optional(),
  label: z.string().trim().min(1).max(80),
});

export const structuredDiagnosisPlanSchema = z.object({
  isValidPlantPhoto: z.boolean(),
  canonicalIssueId: z.string().trim().max(80).nullable().optional(),
  applicationType: applicationTypeSchema.optional(),
  plantPartVisible: plantPartVisibleSchema.optional(),
  visualEvidence: z.array(z.string().trim().min(1).max(140)).max(3).optional(),
  possibleMatches: z.array(possibleMatchSchema).max(2).optional(),
  cropDetected: z.string().trim().max(80),
  issueName: z.string().trim().max(120),
  issueType: diagnosisIssueTypeSchema,
  confidencePct: z.number().int().min(0).max(100),
  severity: diagnosisSeveritySchema,
  urgency: diagnosisUrgencySchema,
  summarySimple: z.string().trim().max(280),
  whyThisHappened: z.string().trim().max(180),
  nonSprayFix: z.array(z.string().trim().min(1).max(160)).max(3).default([]),
  chemicalProducts: z.array(structuredSprayProductSchema).max(2).default([]),
  organicProducts: z.array(structuredSprayProductSchema).max(2).default([]),
  companionNote: z.string().trim().max(220).nullable().optional(),
  pestCheckNote: z.string().trim().max(200).nullable().optional(),
  mixAndSpraySteps: z.array(z.string().trim().min(1).max(180)).max(3).default([]),
  safetyTips: z.array(z.string().trim().min(1).max(160)).max(2).default([]),
});

export type StructuredDiagnosisPlan = z.infer<typeof structuredDiagnosisPlanSchema>;

export const storedPlanEnvelopeSchema = z.object({
  version: z.literal(2),
  plan: structuredDiagnosisPlanSchema,
});

export type StoredPlanEnvelope = z.infer<typeof storedPlanEnvelopeSchema>;

/**
 * Extracts a saved v2 structured diagnosis plan from `crop_diagnoses.spray_recommendations`
 * without breaking legacy array entries.
 */
export function extractStoredDiagnosisPlan(value: unknown): StructuredDiagnosisPlan | null {
  const parsed = storedPlanEnvelopeSchema.safeParse(value);
  return parsed.success ? parsed.data.plan : null;
}

/**
 * Strict safety guard: never show spray prescriptions when photo is invalid,
 * confidence is below 60%, or the issue is healthy, viral, or unclear.
 */
export function shouldShowSprayProducts(
  plan: Pick<StructuredDiagnosisPlan, "isValidPlantPhoto" | "confidencePct" | "issueType">,
): boolean {
  if (!plan.isValidPlantPhoto) return false;
  if (plan.confidencePct < 60) return false;
  if (plan.issueType === "healthy" || plan.issueType === "viral" || plan.issueType === "unclear") {
    return false;
  }
  return true;
}

export function isLowConfidencePlan(
  plan: Pick<StructuredDiagnosisPlan, "isValidPlantPhoto" | "confidencePct" | "issueType">,
): boolean {
  return !plan.isValidPlantPhoto || plan.confidencePct < 60 || plan.issueType === "unclear";
}

const SYNTHETIC_CHEMICAL_IN_ORGANIC_RE =
  /\b(?:oxychloride|copper\s+(?:oxy|hydroxide|sulphate|sulfate)|mancozeb|carbendazim|chlorothalonil|tebuconazole|azoxystrobin|propiconazole|hexaconazole|difenoconazole|metalaxyl|captan|zineb|propineb|tricyclazole|thiram|imidacloprid|thiamethoxam|chlorpyrifos|cypermethrin|emamectin|fipronil|acetamiprid|profenofos|lambda[- ]cyhalothrin|glyphosate|dimethoate|monocrotophos|streptomycin)\b/i;

const SOIL_DRENCH_ISSUE_RE =
  /\b(?:bulb\s*rot|basal\s*rot|root\s*rot|collar\s*rot|crown\s*rot|stem\s*rot|damping[- ]?off|wilt|fusarium|pythium|phytophthora|rhizoctonia|सड|कूज|मर रोग|उकठा|गलन|जड़ गलन)\b/i;

export function isSoilDrenchIssue(issueName: string): boolean {
  return SOIL_DRENCH_ISSUE_RE.test(issueName);
}

const BIO_SPELLING_FIXES: readonly [RegExp, string][] = [
  [/\btricoderma\b/gi, "Trichoderma"],
  [/\btrichoderama\b/gi, "Trichoderma"],
  [/\bpsedomonas\b/gi, "Pseudomonas"],
  [/\bpseudomons\b/gi, "Pseudomonas"],
  [/\bbaccilus\b/gi, "Bacillus"],
  [/\bazadiractin\b/gi, "Azadirachtin"],
  [/\bbeauvaria\b/gi, "Beauveria"],
];

export function fixBioSpelling(raw: string): string {
  let out = raw;
  for (const [pattern, replacement] of BIO_SPELLING_FIXES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Rejects impossible formulation strings (e.g. "80/40 WP" where 80+40 > 100%,
 * or bio-input nonsense like "25 g/L suspension" / "100 g/L suspension").
 */
export function sanitizeFormulation(
  raw: string | null | undefined,
  opts?: { isOrganic?: boolean; activeIngredient?: string },
): string | null {
  if (!raw) return null;
  const cleaned = fixBioSpelling(raw).trim();
  if (!cleaned) return null;

  // Reject impossible slash or plus percentage sums (e.g. "80/40 WP", "60% + 50% WP")
  const pairMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*%?\s*[/+]\s*(\d+(?:\.\d+)?)\s*%?/);
  if (pairMatch?.[1] && pairMatch[2]) {
    const a = Number.parseFloat(pairMatch[1]);
    const b = Number.parseFloat(pairMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a + b > 100) {
      return null;
    }
  }

  // Reject unrealistic bio-input "g/L suspension" strings
  if (/\bg\s*\/\s*l\s*(?:suspension|liquid|conc(?:entrate)?)?\b/i.test(cleaned)) {
    if (opts?.isOrganic) {
      const salt = (opts.activeIngredient ?? "").toLowerCase();
      if (salt.includes("trichoderma") || salt.includes("pseudomonas")) {
        return "1.0% WP";
      }
    }
    return null;
  }

  if (
    opts?.isOrganic &&
    /\b(?:suspension|conc\.?)\b/i.test(cleaned) &&
    /\d+\s*g\b/i.test(cleaned)
  ) {
    const salt = (opts.activeIngredient ?? "").toLowerCase();
    if (salt.includes("trichoderma") || salt.includes("pseudomonas")) {
      return "1.0% WP";
    }
    return null;
  }

  return cleaned;
}

export function isSyntheticChemicalSalt(
  product: Pick<StructuredSprayProduct, "name" | "activeIngredient" | "formulation">,
): boolean {
  const combined = `${product.name} ${product.activeIngredient} ${product.formulation ?? ""}`;
  return SYNTHETIC_CHEMICAL_IN_ORGANIC_RE.test(combined);
}

/**
 * Strips fake, truncated, misspelled, or salt-as-brand placeholder strings (e.g. "Copper Oxy",
 * "Mancozeb 75 WP", "Tricoderma") so farmers only see real market brand names or none.
 */
export function filterValidBrandExamples(
  brands: readonly string[],
  activeIngredient: string,
  formulation?: string | null,
): string[] {
  const saltLower = fixBioSpelling(activeIngredient).trim().toLowerCase();
  const saltTokens = saltLower.split(/[\s+/()-]+/).filter((t) => t.length >= 4);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of brands) {
    const cleaned = fixBioSpelling(raw).trim();
    if (cleaned.length < 3) continue;
    const low = cleaned.toLowerCase();
    // Reject exact duplicates or prefixes of active ingredient (e.g. "Trichoderma" for "Trichoderma viride")
    if (low === saltLower || low.startsWith(`${saltLower} `) || saltLower.startsWith(`${low} `)) {
      continue;
    }
    if (saltTokens.some((tok) => tok.length >= 6 && low === tok)) {
      continue;
    }
    if (formulation && low.includes(formulation.trim().toLowerCase())) continue;
    if (/\b\d+(?:\.\d+)?\s*%?\s*(?:wp|ec|sc|wg|sl|wdg|sg|sp|df|ew|cs)\b/i.test(cleaned)) {
      continue;
    }
    // Reject truncated chemical fragments like "Copper Oxy" or misspelled bio fragments
    if (
      /\b(?:copper\s+oxy|manco|carben|chloro|tebuco|azoxy|imidaclo|thiameth|tricoderma|trichoder|psedomon)\b/i.test(
        cleaned,
      )
    ) {
      continue;
    }
    // Reject strings whose first word literally starts with a chemical prefix of the salt
    if (
      saltTokens.some(
        (tok) =>
          tok.length >= 6 &&
          low.includes(tok.slice(0, 6)) &&
          low.split(/\s+/).length >= 2 &&
          /\bo?x?y?\b/i.test(low),
      )
    ) {
      continue;
    }
    if (seen.has(low)) continue;
    seen.add(low);
    out.push(cleaned);
    if (out.length >= 2) break;
  }

  return out;
}

const WAXY_CROP_RE =
  /\b(?:onion|garlic|grape|grapes|cabbage|cauliflower|banana|कांदा|लसूण|द्राक्षे|कोबी|केळी|प्याज|प्याज़|लहसुन|अंगूर|गोभी|केला)\b/i;

export function buildCompanionNote(
  cropDetected: string,
  issueName: string,
  existingNote?: string | null,
): string | null {
  const isSoilDrench = isSoilDrenchIssue(issueName);
  if (isSoilDrench) {
    // NEVER suggest foliar sticker/spreader for root/bulb rot soil drenches!
    if (existingNote && existingNote.trim() && !/\bsticker|spreader\b/i.test(existingNote)) {
      return existingNote.trim();
    }
    return "Drench near the root zone — sticker is not needed for soil drench.";
  }

  if (existingNote && existingNote.trim().length > 0) return existingNote.trim();
  const isWaxy = WAXY_CROP_RE.test(cropDetected);
  const isOnionPurpleBlotch =
    /\b(?:onion|कांदा|प्याज|प्याज़)\b/i.test(cropDetected) &&
    /\b(?:blotch|stemphylium|blight|करपा|धब्बा)\b/i.test(issueName);

  if (isOnionPurpleBlotch) {
    return "Add silicon sticker/spreader (0.5 ml/L) — onion leaves are waxy so spray rolls off. Also check for thrips (silvery streaks) since thrips wounds let blight enter.";
  }
  if (isWaxy) {
    return `Add a mild sticker/spreader (0.5 ml/L) — ${cropDetected || "this crop"} has waxy leaves so spray stays evenly coated.`;
  }
  return null;
}

const INDIAN_PACK_SIZES = [50, 100, 250, 500, 1000] as const;

export type SuggestedPackResult = {
  size: number;
  unit: SprayDoseUnit;
  label: string;
};

/**
 * Pure deterministic helper rounding total needed quantity UP to the nearest
 * practical Indian Krishi Kendra pack/bottle size (`[50, 100, 250, 500, 1000]`).
 */
export function suggestPackSize(
  totalValue: number | null | undefined,
  unit: SprayDoseUnit,
): SuggestedPackResult | null {
  if (totalValue == null || !Number.isFinite(totalValue) || totalValue <= 0) return null;
  const container = unit === "g" ? "pack" : "bottle";
  for (const size of INDIAN_PACK_SIZES) {
    if (totalValue <= size) {
      if (size === 1000) {
        return {
          size: 1000,
          unit,
          label: unit === "g" ? "1 kg pack" : "1 L bottle",
        };
      }
      return { size, unit, label: `${size} ${unit} ${container}` };
    }
  }
  // Larger than 1000 g/ml: express cleanly in kg or L (rounded up to 0.5)
  const bigVal = Math.ceil((totalValue / 1000) * 2) / 2;
  const bigUnit = unit === "g" ? "kg" : "L";
  return {
    size: Math.round(bigVal * 1000),
    unit,
    label: `${formatNumber(bigVal)} ${bigUnit} ${container}`,
  };
}

/**
 * Strips duplicate leading crop words from an issue name (Devanagari-safe, e.g.,
 * `cleanIssueTitle("Onion Onion Purple Blotch", "Onion")` -> `"Purple Blotch"`,
 * `cleanIssueTitle("कांदा कांदा जांभळा करपा", "कांदा")` -> `"जांभळा करपा"`).
 */
export function cleanIssueTitle(issueName: string, cropDetected: string): string {
  const issue = issueName.trim();
  const crop = cropDetected.trim();
  if (!issue) return "";
  if (!crop) return issue;

  const escapedCrop = crop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leadingCropRe = new RegExp(`^(?:${escapedCrop}[\\s·:—–-]+)+`, "iu");
  const stripped = issue.replace(leadingCropRe, "").trim();
  return stripped || issue;
}

const TRAILING_STOPWORD_RE =
  /\b(?:from|with|to|in|of|for|and|or|on|at|by|the|a|an|that|which|is|are|was|were|into|onto|as|near|during|after|before|when|while)$/i;

/**
 * Punctuation-aware short verdict trimmer that NEVER slices mid-clause or leaves
 * broken dangling prepositions (e.g. `"drying out from."`).
 */
export function shortVerdictLine(summary: string, maxWords = 12): string {
  const cleaned = summary.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const sentences = cleaned.split(/(?<=[.!?।])\s+/).filter(Boolean);
  const firstSentence = sentences[0] ?? cleaned;
  const words = firstSentence.split(/\s+/).filter(Boolean);

  if (words.length <= maxWords && firstSentence.length <= 95) {
    return firstSentence;
  }

  // Prefer clause boundary (comma / em-dash / semicolon) inside maxWords
  let candidateWords = words.slice(0, maxWords);
  while (
    candidateWords.length > 3 &&
    TRAILING_STOPWORD_RE.test(
      (candidateWords[candidateWords.length - 1] ?? "").replace(/[,;:\-–—.!?।]+$/g, ""),
    )
  ) {
    candidateWords = candidateWords.slice(0, -1);
  }
  const joined = candidateWords
    .join(" ")
    .replace(/[,;:\-–—]+$/, "")
    .trim();
  if (!joined) return "";
  return /[.!?।]$/.test(joined) ? joined : `${joined}.`;
}

/**
 * Computes a deterministic SHA-256 cache key for `(imageBytes, cropHint)`
 * decoupled from display language so switching EN / HI / MR resolves
 * from the verified catalog instantly with ZERO extra API calls.
 */
export async function computeImageScanHash(
  dataUrl: string,
  cropHint: string | null | undefined,
  _lang?: Lang,
): Promise<string> {
  const scope = `${(cropHint ?? "auto").trim().toLowerCase()}`;
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    try {
      const encoder = new TextEncoder();
      const buf = encoder.encode(`${scope}|${dataUrl}`);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // fall through to deterministic FNV-1a fallback
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  const combined = `${scope}|${dataUrl.length}|${dataUrl.slice(0, 256)}|${dataUrl.slice(-256)}`;
  for (let i = 0; i < combined.length; i += 1) {
    const ch = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

function normalizeProductList(
  products: StructuredSprayProduct[],
  opts?: { strictOrganic?: boolean; isSoilDrench?: boolean },
): StructuredSprayProduct[] {
  const filtered = opts?.strictOrganic
    ? products.filter((item) => !isSyntheticChemicalSalt(item))
    : products;

  const sorted = [...filtered]
    .sort((a, b) => (a.rank === b.rank ? 0 : a.rank === "primary" ? -1 : 1))
    .slice(0, 2);

  return sorted.map((item, idx) => {
    const fixedName = fixBioSpelling(item.name);
    const fixedSalt = fixBioSpelling(item.activeIngredient);
    const fixedFormulation = sanitizeFormulation(item.formulation, {
      isOrganic: Boolean(opts?.strictOrganic),
      activeIngredient: fixedSalt,
    });
    const isDrenchProduct =
      Boolean(opts?.isSoilDrench) ||
      /\bdrench\b/i.test(`${item.modeTag ?? ""} ${item.targetNote ?? ""}`);
    // Clamp unrealistic foliar intervals (> 14 days for fast-spreading foliar diseases)
    const cleanInterval =
      item.sprayIntervalDays != null && !isDrenchProduct && item.sprayIntervalDays > 14
        ? null
        : item.sprayIntervalDays;

    return {
      ...item,
      rank: idx === 0 ? "primary" : "backup",
      name: fixedName,
      activeIngredient: fixedSalt,
      formulation: fixedFormulation,
      sprayIntervalDays: cleanInterval,
      rainfastHours: isDrenchProduct ? null : item.rainfastHours,
      brandExamples: filterValidBrandExamples(item.brandExamples, fixedSalt, fixedFormulation),
    };
  });
}

/**
 * Sanitizes and enforces all safety/cardinality rules on a model-returned or restored plan.
 */
export function sanitizeStructuredDiagnosisPlan(
  plan: StructuredDiagnosisPlan,
): StructuredDiagnosisPlan {
  const confidencePct = Math.max(0, Math.min(95, Math.round(plan.confidencePct)));
  const normalizedBase: StructuredDiagnosisPlan = {
    ...plan,
    confidencePct,
    severity: plan.issueType === "healthy" ? "none" : plan.severity,
    urgency: plan.issueType === "healthy" ? "monitor" : plan.urgency,
    nonSprayFix: plan.nonSprayFix.slice(0, 3),
    mixAndSpraySteps: plan.mixAndSpraySteps.slice(0, 3),
    safetyTips: plan.safetyTips.slice(0, 2),
    chemicalProducts: [],
    organicProducts: [],
    companionNote: null,
  };

  if (!shouldShowSprayProducts(normalizedBase)) {
    return normalizedBase;
  }

  const soilDrench =
    normalizedBase.applicationType === "soil_drench" || isSoilDrenchIssue(normalizedBase.issueName);
  const companionNote = soilDrench
    ? null
    : buildCompanionNote(
        normalizedBase.cropDetected,
        normalizedBase.issueName,
        plan.companionNote ?? null,
      );
  // Strip duplicate sticker/spreader step if companionNote already explains it or if soil drench
  const cleanedSteps =
    soilDrench || Boolean(companionNote && /\bsticker|spreader\b/i.test(companionNote))
      ? normalizedBase.mixAndSpraySteps.filter((step) => !/\bsticker|spreader\b/i.test(step))
      : normalizedBase.mixAndSpraySteps;

  return {
    ...normalizedBase,
    applicationType:
      normalizedBase.applicationType ?? (soilDrench ? "soil_drench" : "foliar_spray"),
    summarySimple:
      shortVerdictLine(normalizedBase.summarySimple, 12) || normalizedBase.summarySimple,
    mixAndSpraySteps: cleanedSteps.slice(0, 3),
    chemicalProducts: normalizeProductList(plan.chemicalProducts, { isSoilDrench: soilDrench }),
    organicProducts: normalizeProductList(plan.organicProducts, {
      strictOrganic: true,
      isSoilDrench: soilDrench,
    }),
    companionNote,
  };
}

/**
 * Builds a clean v2 plan from legacy saved diagnoses (no fabricated spray products).
 */
export function derivePlanFromLegacyDiagnosis(input: {
  crop: string;
  condition: string;
  confidence: number | null;
  severity: string | null;
  whatItIs: string;
  whyItHappens: string;
  whatToDoNow: string[];
}): StructuredDiagnosisPlan {
  const condLower = input.condition.toLowerCase();
  const severityLower = (input.severity ?? "").toLowerCase();

  let issueType: DiagnosisIssueType = "unclear";
  if (/healthy|no disease|normal|no issue|निरोगी|स्वस्थ/.test(condLower)) {
    issueType = "healthy";
  } else if (/virus|viral|mosaic|curl|विषाणू|वायरस/.test(condLower)) {
    issueType = "viral";
  } else if (/bacteri|canker|ooze|जिवाणू|बैक्टीरिया/.test(condLower)) {
    issueType = "bacterial";
  } else if (
    /fung|blight|mildew|rust|rot|spot|scab|करपा|भुरी|तांबेरा|बुरशी|फफूंद|झुलसा/.test(condLower)
  ) {
    issueType = "fungal";
  } else if (/pest|insect|mite|thrip|aphid|borer|larva|whitefly|कीड|कीट/.test(condLower)) {
    issueType = "pest";
  } else if (
    /deficien|nitrogen|iron|zinc|magnesium|potassium|nutrient|कमतरता|कमी/.test(condLower)
  ) {
    issueType = "nutrient";
  }

  let severity: DiagnosisSeverity = "moderate";
  if (issueType === "healthy") severity = "none";
  else if (/severe|high|heavy|गंभीर|तीव्र/.test(severityLower)) severity = "severe";
  else if (/mild|low|light|early|सौम्य|हलकी|हल्की/.test(severityLower)) severity = "mild";

  const confidencePct = Math.max(0, Math.min(95, Math.round(input.confidence ?? 60)));

  return {
    isValidPlantPhoto: true,
    cropDetected: input.crop,
    issueName: input.condition,
    issueType,
    confidencePct,
    severity,
    urgency: severity === "severe" ? "act_today" : severity === "none" ? "monitor" : "treat_soon",
    summarySimple: input.whatItIs.trim(),
    whyThisHappened: input.whyItHappens.trim(),
    nonSprayFix: input.whatToDoNow.slice(0, 2),
    chemicalProducts: [],
    organicProducts: [],
    mixAndSpraySteps: [],
    safetyTips: [],
  };
}

export const TANK_SIZE_OPTIONS = [15, 16, 20, 200] as const;
export const PUMP_COUNT_PRESETS = [1, 2, 4, 6, 10] as const;

export type TankDoseResult = {
  perPumpValue: number;
  totalValue: number;
  unit: SprayDoseUnit;
  perPumpFormatted: string;
  totalFormatted: string;
  altTotalFormatted: string | null;
};

function roundClean(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatNumber(value: number): string {
  const rounded = roundClean(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Deterministic Tank Dose Calculator — pure TypeScript arithmetic, zero LLM guessing.
 * Formula: perPump = doseValuePerLiter * tankLiters; total = perPump * pumpCount.
 */
export function calculateTankDose(params: {
  doseValuePerLiter: number | null | undefined;
  doseUnit: SprayDoseUnit;
  tankLiters: number;
  pumpCount: number;
}): TankDoseResult | null {
  const { doseValuePerLiter, doseUnit, tankLiters, pumpCount } = params;
  if (
    doseValuePerLiter == null ||
    !Number.isFinite(doseValuePerLiter) ||
    doseValuePerLiter <= 0 ||
    !Number.isFinite(tankLiters) ||
    tankLiters <= 0 ||
    !Number.isFinite(pumpCount) ||
    pumpCount < 1
  ) {
    return null;
  }

  const perPumpValue = roundClean(doseValuePerLiter * tankLiters);
  const totalValue = roundClean(perPumpValue * pumpCount);

  let altTotalFormatted: string | null = null;
  if (totalValue >= 1000) {
    const bigUnit = doseUnit === "g" ? "kg" : "L";
    altTotalFormatted = `${formatNumber(totalValue / 1000)} ${bigUnit}`;
  }

  return {
    perPumpValue,
    totalValue,
    unit: doseUnit,
    perPumpFormatted: `${formatNumber(perPumpValue)} ${doseUnit}`,
    totalFormatted: `${formatNumber(totalValue)} ${doseUnit}`,
    altTotalFormatted,
  };
}

export function formatDosePerLiter(
  doseValuePerLiter: number | null | undefined,
  doseUnit: SprayDoseUnit,
): string | null {
  if (doseValuePerLiter == null || !Number.isFinite(doseValuePerLiter) || doseValuePerLiter <= 0) {
    return null;
  }
  return `${formatNumber(doseValuePerLiter)} ${doseUnit}/L`;
}

/**
 * 1-Tap Quick Clue Chips passed as structured symptom hints to the diagnose API.
 */
export type SymptomClueId =
  "yellow_spots" | "curling" | "white_powder" | "holes_insects" | "wilting" | "fruit_rot";

export const SYMPTOM_CLUES: readonly {
  id: SymptomClueId;
  promptHint: string;
  label: Record<Lang, string>;
}[] = [
  {
    id: "yellow_spots",
    promptHint: "yellow spots or patches on leaves",
    label: { en: "Yellow spots", mr: "पिवळे डाग", hi: "पीले धब्बे" },
  },
  {
    id: "curling",
    promptHint: "leaf curling or crinkling",
    label: { en: "Curling", mr: "पाने गुंडाळणे", hi: "पत्ते मुड़ना" },
  },
  {
    id: "white_powder",
    promptHint: "white powdery coating on leaves",
    label: { en: "White powder", mr: "पांढरी बुरशी", hi: "सफ़ेद पाउडर" },
  },
  {
    id: "holes_insects",
    promptHint: "chewed holes or visible insects",
    label: { en: "Holes / insects", mr: "छिद्रे / कीड", hi: "छेद / कीट" },
  },
  {
    id: "wilting",
    promptHint: "wilting or drooping leaves",
    label: { en: "Wilting", mr: "कोमेजणे", hi: "मुरझाना" },
  },
  {
    id: "fruit_rot",
    promptHint: "rot or dark lesions on fruit or stem",
    label: { en: "Fruit rot", mr: "फळ सडणे", hi: "फल सड़न" },
  },
] as const;

export function formatShopSlipText(params: {
  lang: Lang;
  crop: string;
  issueName: string;
  category: "chemical" | "organic";
  product: StructuredSprayProduct;
  tankLiters: number;
  pumpCount: number;
  dose: TankDoseResult | null;
}): string {
  const { lang, crop, issueName, category, product, tankLiters, pumpCount, dose } = params;
  const formulation = product.formulation ? ` ${product.formulation}` : "";
  const categoryLabel =
    category === "organic"
      ? lang === "mr"
        ? "सेंद्रिय / जैविक"
        : lang === "hi"
          ? "जैविक"
          : "Organic"
      : lang === "mr"
        ? "रासायनिक"
        : lang === "hi"
          ? "रासायनिक"
          : "Chemical";

  const quantityLine = dose
    ? lang === "mr"
      ? `एकूण गरज: ${dose.totalFormatted}${dose.altTotalFormatted ? ` (${dose.altTotalFormatted})` : ""} — ${tankLiters}L × ${pumpCount} पंप (${dose.perPumpFormatted}/पंप)`
      : lang === "hi"
        ? `कुल मात्रा: ${dose.totalFormatted}${dose.altTotalFormatted ? ` (${dose.altTotalFormatted})` : ""} — ${tankLiters}L × ${pumpCount} पंप (${dose.perPumpFormatted}/पंप)`
        : `Total needed: ${dose.totalFormatted}${dose.altTotalFormatted ? ` (${dose.altTotalFormatted})` : ""} (${tankLiters}L × ${pumpCount} ${pumpCount === 1 ? "pump" : "pumps"}, ${dose.perPumpFormatted}/pump)`
    : lang === "mr"
      ? "मात्रा: पॅकवरील लेबल तपासा"
      : lang === "hi"
        ? "मात्रा: पैक का लेबल जाँचें"
        : "Dose: Check pack label";

  if (lang === "mr") {
    return [
      "MarketMitra — कृषी केंद्र चिठ्ठी",
      `पीक: ${crop}`,
      `समस्या: ${issueName}`,
      `प्रकार: ${categoryLabel}`,
      `औषध: ${product.name}`,
      `मूळ घटक (Salt): ${product.activeIngredient}${formulation}`,
      quantityLine,
      "टीप: हा ब्रँड नसल्यास तोच मूळ घटक (salt) आणि फॉर्म्युलेशन द्या.",
    ].join("\n");
  }

  if (lang === "hi") {
    return [
      "MarketMitra — कृषि केंद्र पर्ची",
      `फसल: ${crop}`,
      `समस्या: ${issueName}`,
      `प्रकार: ${categoryLabel}`,
      `दवा: ${product.name}`,
      `असली तत्व (Salt): ${product.activeIngredient}${formulation}`,
      quantityLine,
      "नोट: यह ब्रांड न हो तो वही साल्ट और फ़ॉर्मुलेशन दें।",
    ].join("\n");
  }

  return [
    "MarketMitra — Krishi Kendra Slip",
    `Crop: ${crop}`,
    `Issue: ${issueName}`,
    `Type: ${categoryLabel}`,
    `Product: ${product.name}`,
    `Active Ingredient (Salt): ${product.activeIngredient}${formulation}`,
    quantityLine,
    "Note: If this brand isn't available, give the same salt & formulation.",
  ].join("\n");
}
