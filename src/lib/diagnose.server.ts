import { z } from "zod";
import {
  CANONICAL_ISSUE_IDS,
  applyCatalogToPlan,
  resolveCatalogEntry,
  type PlantPartVisible,
} from "./diagnose-catalog.ts";
import {
  SYMPTOM_CLUES,
  computeImageScanHash,
  derivePlanFromLegacyDiagnosis,
  sanitizeStructuredDiagnosisPlan,
  type DiagnosisIssueType,
  type DiagnosisSeverity,
  type DiagnosisUrgency,
  type StructuredDiagnosisPlan,
  type StructuredSprayProduct,
  type SymptomClueId,
} from "./diagnose-plan.ts";

// Bounded server-side LRU cache keyed by SHA-256(image, cropHint, lang) so identical
// re-uploads return the exact same diagnosis with zero LLM drift or extra tokens.
const SERVER_SCAN_CACHE_MAX = 60;
const SERVER_SCAN_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const serverScanCache = new Map<string, { at: number; result: DiagnosisOk | DiagnosisUnusable }>();

function readServerScanCache(key: string): DiagnosisOk | DiagnosisUnusable | null {
  const hit = serverScanCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > SERVER_SCAN_CACHE_TTL_MS) {
    serverScanCache.delete(key);
    return null;
  }
  // Refresh LRU order
  serverScanCache.delete(key);
  serverScanCache.set(key, hit);
  return hit.result;
}

export function clearServerScanCacheForTests() {
  serverScanCache.clear();
}

function writeServerScanCache(key: string, result: DiagnosisOk | DiagnosisUnusable) {
  serverScanCache.delete(key);
  serverScanCache.set(key, { at: Date.now(), result });
  if (serverScanCache.size > SERVER_SCAN_CACHE_MAX) {
    const oldest = serverScanCache.keys().next().value;
    if (oldest) serverScanCache.delete(oldest);
  }
}

const spraySuggestionBaseSchema = z.object({
  productOrFormulation: z.string().trim().min(1).max(120).nullable(),
  activeIngredient: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !/\b(?:or|and)\b|[,/]/i.test(value)),
  targetCrop: z.string().trim().min(1).max(80),
  targetProblem: z.string().trim().min(1).max(120),
  whyRelevant: z.string().trim().min(1).max(300),
  precautions: z.array(z.string().trim().min(1).max(120)).max(2),
});

function isSpecificSpraySuggestion(recommendation: z.infer<typeof spraySuggestionBaseSchema>) {
  return (
    !recommendation.productOrFormulation ||
    !/\b(?:general|broad[- ]spectrum)\s+(?:protective\s+)?(?:fungicide|insecticide|pesticide)\b/i.test(
      recommendation.productOrFormulation,
    )
  );
}

export const sprayRecommendationSchema = spraySuggestionBaseSchema
  .extend({
    dosage: z.null(),
    preHarvestInterval: z.null(),
    sourceName: z.null(),
    sourceUrl: z.null(),
    verificationStatus: z.literal("verification_required"),
  })
  .refine(isSpecificSpraySuggestion);

export type SprayRecommendation = z.infer<typeof sprayRecommendationSchema>;

export type DiagnosisOk = {
  ok: true;
  usable: true;
  savedId?: string;
  crop: string;
  condition: string;
  confidence: number | null;
  severity: string | null;
  symptoms: string[];
  causes: string[];
  conditionsFavouring: string[];
  whatItIs: string;
  whyItHappens: string;
  whatToDoNow: string[];
  prevention: string[];
  monitoring: string[];
  sprayRecommendations: SprayRecommendation[];
  uncertaintyNote: string | null;
  analysedAt: string;
  model: string;
  plan?: StructuredDiagnosisPlan;
};

export type DiagnosisUnusable = {
  ok: true;
  usable: false;
  issueType: "image_quality" | "not_crop" | "inconclusive";
  imageIssues: string[];
  advice: string;
  analysedAt: string;
};

export type DiagnosisFailure = {
  ok: false;
  reason:
    | "not_configured"
    | "busy"
    | "no_credits"
    | "unavailable"
    | "invalid_image"
    | "invalid_response"
    | "timeout";
  message: string;
  fallbackTried?: boolean;
};

export type DiagnosisResult = DiagnosisOk | DiagnosisUnusable | DiagnosisFailure;

export type DiagnoseInput = {
  image: string;
  lang: "en" | "mr" | "hi";
  cropHint?: string | undefined;
  clues?: SymptomClueId[] | undefined;
};

export const cropImageDataUrlSchema = z
  .string()
  .min(100)
  .max(6_000_000)
  .regex(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/);

export function decodeCropImageDataUrl(image: string) {
  const validatedImage = cropImageDataUrlSchema.parse(image);
  const [head, body] = validatedImage.split(",");
  const mime = /^data:(image\/(?:jpeg|jpg|png|webp));base64$/.exec(head ?? "")?.[1];
  if (!mime || !body) throw new Error("Invalid crop image.");

  const binary = atob(body);
  if (binary.length === 0 || binary.length > 4_500_000) {
    throw new Error("Crop image is empty or too large.");
  }

  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const isJpeg =
    (mime === "image/jpeg" || mime === "image/jpg") &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const isPng =
    mime === "image/png" &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isWebp =
    mime === "image/webp" &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!isJpeg && !isPng && !isWebp) {
    throw new Error("Crop image content does not match its file type.");
  }

  const dimensions = isJpeg
    ? jpegDimensions(bytes)
    : isPng
      ? { width: readUint32BE(bytes, 16), height: readUint32BE(bytes, 20) }
      : webpDimensions(bytes);
  if (
    !dimensions ||
    dimensions.width < 64 ||
    dimensions.height < 64 ||
    dimensions.width * dimensions.height > 40_000_000
  ) {
    throw new Error("Crop image dimensions are invalid.");
  }

  return {
    bytes,
    mime,
    ext: mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg",
  };
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xda || marker === 0xd9) break;
    if (
      marker === undefined ||
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    const segmentLength = ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    const isStartOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isStartOfFrame) {
      if (segmentLength < 8) return null;
      return {
        height: ((bytes[offset + 3] ?? 0) << 8) | (bytes[offset + 4] ?? 0),
        width: ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0),
      };
    }
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const chunkType = String.fromCharCode(...bytes.slice(12, 16));
  if (chunkType === "VP8X" && bytes.length >= 30) {
    const width = 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16);
    const height = 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16);
    return { width, height };
  }
  if (
    chunkType === "VP8 " &&
    bytes.length >= 30 &&
    bytes[23] === 0x9d &&
    bytes[24] === 0x01 &&
    bytes[25] === 0x2a
  ) {
    return {
      width: ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff,
      height: ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff,
    };
  }
  if (chunkType === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
    const bits =
      (bytes[21] ?? 0) |
      ((bytes[22] ?? 0) << 8) |
      ((bytes[23] ?? 0) << 16) |
      ((bytes[24] ?? 0) << 24);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  return null;
}

const langName = {
  en: "English",
  mr: "Marathi (मराठी)",
  hi: "Hindi (हिंदी)",
} as const;

const modelSchema = z
  .object({
    usable: z.boolean(),

    issueType: z.enum(["image_quality", "not_crop", "inconclusive"]).nullable().optional(),

    imageIssues: z.array(z.string().max(160)).max(4).nullable().optional(),

    advice: z.string().max(250).nullable().optional(),

    crop: z.string().max(80).nullable().optional(),

    condition: z.string().max(120).nullable().optional(),

    confidence: z.number().int().min(1).max(95).nullable().optional(),

    severity: z.string().max(60).nullable().optional(),

    symptoms: z.array(z.string().max(120)).max(3).nullable().optional(),

    causes: z.array(z.string().max(120)).max(3).nullable().optional(),

    conditionsFavouring: z.array(z.string().max(120)).max(3).nullable().optional(),

    whatItIs: z.string().max(250).nullable().optional(),

    whyItHappens: z.string().max(200).nullable().optional(),

    whatToDoNow: z.array(z.string().max(120)).max(3).nullable().optional(),

    prevention: z.array(z.string().max(120)).max(3).nullable().optional(),

    monitoring: z.array(z.string().max(120)).max(2).nullable().optional(),

    uncertaintyNote: z.string().max(250).nullable().optional(),
  })
  .superRefine((result, context) => {
    if (!result.usable) return;
    if (!result.crop?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["crop"],
        message: "Required for a usable diagnosis",
      });
    }
    if (!result.condition?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["condition"],
        message: "Required for a usable diagnosis",
      });
    }
    if (result.confidence == null) {
      context.addIssue({
        code: "custom",
        path: ["confidence"],
        message: "Required for a usable diagnosis",
      });
    }
  });

/*
 * Direct Groq vision model.
 *
 * qwen/qwen3.8-27b supports:
 * - image input
 * - JSON mode
 * - multilingual output
 * - reasoning
 */
const MODEL = "qwen/qwen3.8-27b";

export function validStoredSprayRecommendations(value: unknown): SprayRecommendation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = sprayRecommendationSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

const SYSTEM = `
You are an expert Indian plant pathologist classifying crop photos in Stage 1 of a two-stage pipeline.
Your ONLY job is accurate, honest visual classification — DO NOT invent brand names, chemical ratios, or marketing doses when a canonicalIssueId matches!

Inspect ONLY the supplied photo (plus optional crop hint and symptom clues) and return ONE crisp JSON object.

STEP 1 — OBSERVE VISIBLE EVIDENCE FIRST
- "plantPartVisible": "leaf_blade" | "leaf_tip" | "bulb_neck" | "fruit" | "stem" | "roots" | "whole_plant" | "unclear"
- "visualEvidence": 2–3 short factual observations of what is actually visible (e.g. "tubular green leaves with dry brown tips", "base/neck not visible in photo").
- ANTI-HALLUCINATION RULE: NEVER diagnose soil/root/bulb rot ("onion_bulb_rot", "onion_fusarium_basal_rot") with high confidence from a leaf-only or distant canopy photo where the bulb neck/base/roots are NOT visible! Mark confidence lower and include leaf-level look-alikes in "possibleMatches".

STEP 2 — VALIDITY & CLASSIFICATION
If the photo does NOT clearly show a plant leaf, stem, fruit, or bulb:
- set "isValidPlantPhoto": false, "issueType": "unclear", "canonicalIssueId": "unclear"
- set "shortVerdict" to a friendly retake tip in the requested language.

Otherwise pick the SINGLE sharpest match:
- "canonicalIssueId": pick from this verified catalog list when it fits:
  ${CANONICAL_ISSUE_IDS.join(", ")}
  (Otherwise null.)
- "cropDetected": crop name (e.g. "Onion", "Tomato", "Grapes", "Wheat").
- "issueName": crisp issue name WITHOUT repeating the crop name (e.g. "Purple Blotch", NOT "Onion Purple Blotch").
- "issueType": "fungal" | "bacterial" | "viral" | "pest" | "nutrient" | "healthy" | "unclear".
- "possibleMatches": 0–2 close look-alikes (each { "issueId"?: string, "label": string }) especially when confidencePct < 80.

STEP 3 — CALIBRATED CONFIDENCE & SEVERITY (NO DEFAULT NUMBERS!)
- "confidencePct": integer calibrated strictly to visible evidence:
  * 90–95: unmistakable close-up hallmark lesions clearly visible
  * 75–89: strong visual match with minor ambiguity
  * 60–74: plausible match — MUST include 1–2 "possibleMatches"
  * < 60: unclear — ask for closer daylight retake
- "severity": calibrated strictly to affected area:
  * "mild": isolated spots on < 10% visible foliage
  * "moderate": 10–35% affected or spreading patches
  * "severe": > 35% affected, heavy blighting/collapse, or stem/neck/fruit damage
  * "none": if healthy
- "urgency": "monitor" | "treat_soon" | "act_today".
- "shortVerdict": ONE complete plain sentence (<= 12 words, NEVER end mid-clause or with a trailing preposition like "from." or "with.").
- "whyThisHappened": 1 crisp line explaining the likely trigger.

STEP 4 — FALLBACK FIELDS (used ONLY if canonicalIssueId is null)
- "nonSprayFix": 2–3 short practical field actions.
- Leave "chemicalProducts": [] and "organicProducts": [] when canonicalIssueId matches a catalog ID (Stage 2 verified catalog supplies all products deterministically!).
- Only if canonicalIssueId is null AND issue is treatable (fungal/bacterial/pest) with confidencePct >= 60: provide at most 1–2 standard verified salts, NEVER invent fake brands or impossible formulations.

LANGUAGE (CRITICAL):
- Write EVERY farmer-facing prose field ("shortVerdict", "summarySimple", "whyThisHappened", "nonSprayFix", "mixAndSpraySteps", "visualEvidence", "targetNote") in warm, simple, everyday rural phrasing in the requested language:
  * Marathi ("mr"): natural Shetkari Marathi in Devanagari (never robotic textbook Marathi or English paragraphs!).
  * Hindi ("hi"): natural everyday farmer Hindi in Devanagari (never robotic textbook Hindi or English paragraphs!).
  * English ("en"): plain, friendly farmer English.
- Keep ONLY JSON keys, enum values, canonicalIssueId, chemical activeIngredient, formulation, and verified brand names in English so Krishi Kendra shopkeepers match the exact bottle cleanly.

OUTPUT:
Return ONLY one valid JSON object. No Markdown, no code fences, no extra text.
`;

function userText(data: DiagnoseInput, focusedSecondLook = false) {
  const clueHints = (data.clues ?? [])
    .map((id) => SYMPTOM_CLUES.find((c) => c.id === id)?.promptHint)
    .filter((v): v is string => Boolean(v));

  return `
Classify this crop photo honestly based ONLY on visible evidence.

${focusedSecondLook ? "This is a focused second look because the first assessment was uncertain. Only raise confidence if clear visual evidence supports it.\n" : ""}
${data.cropHint ? `Farmer's crop hint: ${data.cropHint}. Verify from the photo.\n` : ""}
${clueHints.length > 0 ? `Observed symptom clues: ${clueHints.join(", ")}.\n` : ""}
Answer language: ${langName[data.lang]}.

Return ONLY JSON matching this shape:
{
  "isValidPlantPhoto": boolean,
  "plantPartVisible": "leaf_blade" | "leaf_tip" | "bulb_neck" | "fruit" | "stem" | "roots" | "whole_plant" | "unclear",
  "visualEvidence": string[],
  "canonicalIssueId": string | null,
  "cropDetected": string,
  "issueName": string,
  "issueType": "fungal" | "bacterial" | "viral" | "pest" | "nutrient" | "healthy" | "unclear",
  "possibleMatches": [{ "issueId": string, "label": string }],
  "confidencePct": integer,
  "severity": "mild" | "moderate" | "severe" | "none",
  "urgency": "monitor" | "treat_soon" | "act_today",
  "shortVerdict": string,
  "whyThisHappened": string,
  "nonSprayFix": string[],
  "chemicalProducts": [],
  "organicProducts": []
}
`;
}

type Attempt =
  | {
      kind: "result";
      result: DiagnosisOk | DiagnosisUnusable;
    }
  | {
      kind: "retryable";
      reason: DiagnosisFailure["reason"];
      message: string;
    };

async function callGroq(data: DiagnoseInput, focusedSecondLook = false): Promise<Attempt> {
  const apiKey = process.env["GROQ_API_KEY"];

  if (!apiKey) {
    return {
      kind: "retryable",
      reason: "not_configured",
      message: "Groq image analysis is not configured.",
    };
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },

      body: JSON.stringify({
        model: MODEL,

        messages: [
          {
            role: "system",
            content: SYSTEM,
          },

          {
            role: "user",
            content: [
              {
                type: "text",
                text: userText(data, focusedSecondLook),
              },

              {
                type: "image_url",
                image_url: {
                  url: data.image,
                },
              },
            ],
          },
        ],

        response_format: {
          type: "json_object",
        },

        temperature: 0,

        top_p: 0.1,

        max_completion_tokens: 900,

        reasoning_effort: "none",

        reasoning_format: "hidden",
      }),
      signal: AbortSignal.timeout(40_000),
    });

    if (!response.ok) {
      console.error(`Groq disease AI failed [${response.status}]`);

      if (response.status === 401 || response.status === 403) {
        return {
          kind: "retryable",
          reason: "not_configured",
          message:
            "Image analysis is unavailable because its server configuration needs attention.",
        };
      }

      if (response.status === 429) {
        return {
          kind: "retryable",
          reason: "busy",
          message: "Image analysis is temporarily busy.",
        };
      }

      if (response.status === 402) {
        return {
          kind: "retryable",
          reason: "no_credits",
          message: "Image analysis quota has been reached.",
        };
      }

      return {
        kind: "retryable",
        reason: "unavailable",
        message: "Image analysis is temporarily unavailable.",
      };
    }

    const json = z
      .object({
        choices: z
          .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
          .min(1),
      })
      .parse(await response.json());

    const NOT_CROP_FRIENDLY_ADVICE: Record<DiagnoseInput["lang"], string> = {
      en: "No clear crop leaf detected — please take a close-up photo of a leaf, stem, or fruit in daylight.",
      mr: "फोटोमध्ये पिकाचे पान स्पष्ट दिसत नाही — कृपया उजेडात पान, खोड किंवा फळाचा जवळून फोटो घ्या.",
      hi: "फ़ोटो में फ़सल का पत्ता साफ़ नहीं दिख रहा — कृपया दिन के उजाले में पत्ते, तने या फल की पास से फ़ोटो लें।",
    };

    function clipString(value: unknown, maxLen: number): string | null {
      if (typeof value !== "string") return null;
      const trimmed = value.trim();
      if (!trimmed) return null;
      return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1).trimEnd()}…` : trimmed;
    }

    function clipStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
      if (!Array.isArray(value)) return [];
      const out: string[] = [];
      for (const item of value) {
        const clipped = clipString(item, maxLen);
        if (clipped) out.push(clipped);
        if (out.length >= maxItems) break;
      }
      return out;
    }

    function normalizeIssueType(
      value: unknown,
    ): "image_quality" | "not_crop" | "inconclusive" | null {
      if (typeof value !== "string") return null;
      const v = value.trim().toLowerCase();
      if (v === "image_quality" || v === "not_crop" || v === "inconclusive") return v;
      if (/not.?crop|not.?plant|no.?plant|non.?crop|screenshot|irrelevant|unrelated/.test(v)) {
        return "not_crop";
      }
      if (/blur|dark|light|focus|quality|unclear|distant|far/.test(v)) {
        return "image_quality";
      }
      if (/inconclusive|uncertain|unknown|ambiguous/.test(v)) {
        return "inconclusive";
      }
      return null;
    }

    function isNonPlantLabel(text: string | null): boolean {
      if (!text) return false;
      return /^(?:none|null|n\/a|unknown|not applicable|not a (?:crop|plant)|no (?:crop|plant)(?: detected| visible)?|screenshot|other)$/i.test(
        text.trim(),
      );
    }

    function extractJsonFromModelReply(content: string): unknown | null {
      const withoutThink = content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const stripped = withoutThink
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      try {
        return JSON.parse(stripped);
      } catch {
        // Attempt balanced outermost `{ ... }` extraction if prose wrapped the JSON
      }

      const start = stripped.indexOf("{");
      if (start === -1) return null;

      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < stripped.length; i += 1) {
        const ch = stripped[i];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            const candidate = stripped.slice(start, i + 1);
            try {
              return JSON.parse(candidate);
            } catch {
              return null;
            }
          }
        }
      }
      return null;
    }

    function coerceNumberOrNull(
      value: unknown,
      min: number,
      max: number,
      integer = false,
    ): number | null {
      let num: number | null = null;
      if (typeof value === "number" && Number.isFinite(value)) {
        num = value;
      } else if (typeof value === "string") {
        const trimmed = value.trim();
        // Reject ranges like "2-3" so we never guess a single dose from a range
        if (/\d\s*[-–—to]+\s*\d/i.test(trimmed)) return null;
        const match = trimmed.match(/^(\d+(?:\.\d+)?)/);
        if (match?.[1]) {
          const parsed = Number.parseFloat(match[1]);
          if (Number.isFinite(parsed)) num = parsed;
        }
      }
      if (num === null) return null;
      const finalVal = integer ? Math.round(num) : Math.round(num * 100) / 100;
      if (finalVal < min || finalVal > max) return null;
      return finalVal;
    }

    function coerceProducts(raw: unknown): StructuredSprayProduct[] {
      if (!Array.isArray(raw)) return [];
      const out: StructuredSprayProduct[] = [];
      for (let i = 0; i < raw.length && out.length < 2; i += 1) {
        const item = raw[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const obj = item as Record<string, unknown>;
        const name = clipString(obj["name"], 100);
        const activeIngredient = clipString(obj["activeIngredient"], 120);
        if (!name || !activeIngredient) continue;

        const rawUnit =
          typeof obj["doseUnit"] === "string" ? obj["doseUnit"].trim().toLowerCase() : "";
        const doseUnit: "g" | "ml" = rawUnit === "ml" || rawUnit === "l" ? "ml" : "g";
        const rawRank = typeof obj["rank"] === "string" ? obj["rank"].trim().toLowerCase() : "";
        const rank: "primary" | "backup" =
          rawRank === "backup"
            ? "backup"
            : rawRank === "primary"
              ? "primary"
              : out.length === 0
                ? "primary"
                : "backup";

        out.push({
          rank,
          name,
          activeIngredient,
          formulation: clipString(obj["formulation"], 60),
          brandExamples: clipStringArray(obj["brandExamples"], 2, 60),
          doseValuePerLiter: coerceNumberOrNull(obj["doseValuePerLiter"], 0.05, 250, false),
          doseUnit,
          doseNote: clipString(obj["doseNote"], 120),
          sprayIntervalDays: coerceNumberOrNull(obj["sprayIntervalDays"], 1, 60, true),
          maxSprays: coerceNumberOrNull(obj["maxSprays"], 1, 10, true),
          phiDays: coerceNumberOrNull(obj["phiDays"], 0, 120, true),
          rainfastHours: coerceNumberOrNull(obj["rainfastHours"], 1, 48, true),
          targetNote: clipString(obj["targetNote"], 160) ?? "",
          modeTag: clipString(obj["modeTag"], 40),
        });
      }
      return out;
    }

    function coerceStructuredPlan(
      raw: unknown,
      lang: DiagnoseInput["lang"],
    ): StructuredDiagnosisPlan | null {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const obj = raw as Record<string, unknown>;
      const hasV2Shape =
        "isValidPlantPhoto" in obj ||
        "issueName" in obj ||
        "cropDetected" in obj ||
        "chemicalProducts" in obj ||
        "organicProducts" in obj;
      if (!hasV2Shape) return null;

      const isValid =
        typeof obj["isValidPlantPhoto"] === "boolean"
          ? obj["isValidPlantPhoto"]
          : typeof obj["usable"] === "boolean"
            ? obj["usable"]
            : Boolean(clipString(obj["cropDetected"] ?? obj["crop"], 80));

      const cropDetected = clipString(obj["cropDetected"] ?? obj["crop"], 80) ?? "";
      const issueName = clipString(obj["issueName"] ?? obj["condition"], 120) ?? "";
      const rawIssue =
        typeof obj["issueType"] === "string" ? obj["issueType"].trim().toLowerCase() : "";
      const issueType: DiagnosisIssueType =
        rawIssue === "fungal" ||
        rawIssue === "bacterial" ||
        rawIssue === "viral" ||
        rawIssue === "pest" ||
        rawIssue === "nutrient" ||
        rawIssue === "healthy" ||
        rawIssue === "unclear"
          ? rawIssue
          : !isValid
            ? "unclear"
            : "unclear";

      const rawConf = coerceNumberOrNull(obj["confidencePct"] ?? obj["confidence"], 0, 95, true);
      const confidencePct = rawConf ?? (isValid ? 55 : 0);

      const rawSev =
        typeof obj["severity"] === "string" ? obj["severity"].trim().toLowerCase() : "";
      const severity: DiagnosisSeverity =
        rawSev === "mild" || rawSev === "moderate" || rawSev === "severe" || rawSev === "none"
          ? rawSev
          : issueType === "healthy"
            ? "none"
            : /severe|high|heavy/.test(rawSev)
              ? "severe"
              : /mild|low|light|early/.test(rawSev)
                ? "mild"
                : "moderate";

      const rawUrg = typeof obj["urgency"] === "string" ? obj["urgency"].trim().toLowerCase() : "";
      const urgency: DiagnosisUrgency =
        rawUrg === "monitor" || rawUrg === "treat_soon" || rawUrg === "act_today"
          ? rawUrg
          : severity === "severe"
            ? "act_today"
            : severity === "none" || issueType === "healthy"
              ? "monitor"
              : "treat_soon";

      const summarySimple =
        clipString(
          obj["shortVerdict"] ?? obj["summarySimple"] ?? obj["whatItIs"] ?? obj["advice"],
          280,
        ) ?? (!isValid ? NOT_CROP_FRIENDLY_ADVICE[lang] : "");

      const rawPart =
        typeof obj["plantPartVisible"] === "string"
          ? obj["plantPartVisible"].trim().toLowerCase()
          : "";
      const plantPartVisible: PlantPartVisible | undefined =
        rawPart === "leaf_blade" ||
        rawPart === "leaf_tip" ||
        rawPart === "bulb_neck" ||
        rawPart === "fruit" ||
        rawPart === "stem" ||
        rawPart === "roots" ||
        rawPart === "whole_plant" ||
        rawPart === "unclear"
          ? rawPart
          : undefined;

      const visualEvidence = clipStringArray(obj["visualEvidence"], 3, 140);
      const rawPossible = Array.isArray(obj["possibleMatches"]) ? obj["possibleMatches"] : [];
      const possibleMatches: { issueId?: string; label: string }[] = [];
      for (const m of rawPossible.slice(0, 2)) {
        if (!m || typeof m !== "object" || Array.isArray(m)) continue;
        const mo = m as Record<string, unknown>;
        const label = clipString(mo["label"], 80);
        if (!label) continue;
        const issueId = clipString(mo["issueId"], 80);
        possibleMatches.push(issueId ? { issueId, label } : { label });
      }

      const rawCanonicalId = clipString(obj["canonicalIssueId"], 80);
      const validPlant = isValid && !isNonPlantLabel(cropDetected);

      // Stage 2: Deterministic Verified Catalog supplies ALL treatments for recognized issues!
      if (validPlant) {
        const catalogEntry = resolveCatalogEntry(
          rawCanonicalId,
          cropDetected,
          issueName,
          issueType,
        );
        if (catalogEntry) {
          return sanitizeStructuredDiagnosisPlan(
            applyCatalogToPlan({
              entry: catalogEntry,
              lang,
              cropDetected,
              confidencePct,
              severity,
              ...(plantPartVisible ? { plantPartVisible } : {}),
              visualEvidence,
              possibleMatches,
              llmShortVerdict: summarySimple,
            }),
          );
        }
      }

      return sanitizeStructuredDiagnosisPlan({
        isValidPlantPhoto: validPlant,
        canonicalIssueId: rawCanonicalId,
        ...(plantPartVisible ? { plantPartVisible } : {}),
        visualEvidence,
        possibleMatches,
        cropDetected,
        issueName,
        issueType,
        confidencePct,
        severity,
        urgency,
        summarySimple,
        whyThisHappened: clipString(obj["whyThisHappened"] ?? obj["whyItHappens"], 180) ?? "",
        nonSprayFix: clipStringArray(obj["nonSprayFix"] ?? obj["whatToDoNow"], 3, 160),
        chemicalProducts: coerceProducts(obj["chemicalProducts"]),
        organicProducts: coerceProducts(obj["organicProducts"]),
        companionNote: clipString(obj["companionNote"], 220),
        mixAndSpraySteps: clipStringArray(obj["mixAndSpraySteps"], 3, 180),
        safetyTips: clipStringArray(obj["safetyTips"], 2, 160),
      });
    }

    function coerceModelResponse(
      raw: unknown,
      lang: DiagnoseInput["lang"],
    ): z.infer<typeof modelSchema> | null {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const obj = raw as Record<string, unknown>;

      let usable: boolean;
      if (typeof obj["usable"] === "boolean") {
        usable = obj["usable"];
      } else if (typeof obj["isValidPlantPhoto"] === "boolean") {
        usable = obj["isValidPlantPhoto"];
      } else if (typeof obj["usable"] === "string") {
        usable = obj["usable"].trim().toLowerCase() === "true";
      } else {
        usable = Boolean(
          clipString(obj["crop"] ?? obj["cropDetected"], 80) &&
          clipString(obj["condition"] ?? obj["issueName"], 120),
        );
      }

      const crop = clipString(obj["crop"] ?? obj["cropDetected"], 80);
      const condition = clipString(obj["condition"] ?? obj["issueName"], 120);
      const issueType = normalizeIssueType(obj["issueType"]);

      // If the model marked usable=true or omitted usable, but crop/condition indicate no plant
      if (!usable || !crop || !condition || isNonPlantLabel(crop) || isNonPlantLabel(condition)) {
        const resolvedIssue =
          issueType ??
          (isNonPlantLabel(crop) || isNonPlantLabel(condition) || !crop
            ? "not_crop"
            : "image_quality");
        const rawAdvice = clipString(obj["advice"] ?? obj["summarySimple"], 250);
        return {
          usable: false,
          issueType: resolvedIssue,
          imageIssues: clipStringArray(obj["imageIssues"], 4, 160),
          advice:
            rawAdvice ??
            (resolvedIssue === "not_crop"
              ? NOT_CROP_FRIENDLY_ADVICE[lang]
              : "Please send a clearer, well-lit close-up of the affected leaf or plant."),
        };
      }

      let confidence: number | null = null;
      const rawConf = obj["confidence"] ?? obj["confidencePct"];
      if (typeof rawConf === "number" && Number.isFinite(rawConf)) {
        confidence = Math.max(1, Math.min(95, Math.round(rawConf)));
      } else if (typeof rawConf === "string") {
        const parsedNum = Number.parseFloat(rawConf.replace(/[^0-9.]/g, ""));
        if (Number.isFinite(parsedNum)) {
          confidence = Math.max(1, Math.min(95, Math.round(parsedNum)));
        }
      }
      if (confidence === null) {
        confidence = 55;
      }

      return {
        usable: true,
        issueType: null,
        imageIssues: [],
        advice: clipString(obj["advice"], 250),
        crop,
        condition,
        confidence,
        severity: clipString(obj["severity"], 60),
        symptoms: clipStringArray(obj["symptoms"], 3, 120),
        causes: clipStringArray(obj["causes"], 3, 120),
        conditionsFavouring: clipStringArray(obj["conditionsFavouring"], 3, 120),
        whatItIs: clipString(obj["whatItIs"] ?? obj["summarySimple"], 250),
        whyItHappens: clipString(obj["whyItHappens"] ?? obj["whyThisHappened"], 200),
        whatToDoNow: clipStringArray(obj["whatToDoNow"] ?? obj["nonSprayFix"], 3, 120),
        prevention: clipStringArray(obj["prevention"] ?? obj["mixAndSpraySteps"], 3, 120),
        monitoring: clipStringArray(obj["monitoring"] ?? obj["safetyTips"], 2, 120),
        uncertaintyNote: clipString(obj["uncertaintyNote"], 250),
      };
    }

    const content = json.choices?.[0]?.message?.content;

    if (!content || !content.trim()) {
      console.error("[Diagnose AI] Empty choice content returned by vision model.");
      throw new Error("Groq returned an empty response");
    }

    const extracted = extractJsonFromModelReply(content);
    const v2Plan = extracted ? coerceStructuredPlan(extracted, data.lang) : null;
    const coerced = extracted ? coerceModelResponse(extracted, data.lang) : null;

    if (!coerced) {
      // If the model replied in plain prose explaining there's no plant/leaf (e.g. screenshot),
      // return a friendly non-crop message instead of a confusing "unreadable result" error.
      const looksLikeNonCropProse =
        /not a (?:crop|plant|leaf)|no (?:crop|plant|leaf)|cannot (?:see|identify|detect) (?:a |any )?(?:crop|plant|leaf)|screenshot|text/i.test(
          content,
        );
      console.error(
        `[Diagnose AI] Non-JSON or unrecognized vision payload (len=${content.length}, nonCropProse=${looksLikeNonCropProse})`,
      );
      if (looksLikeNonCropProse) {
        return {
          kind: "result",
          result: {
            ok: true,
            usable: false,
            issueType: "not_crop",
            imageIssues: ["No clear crop plant or leaf detected"],
            advice: NOT_CROP_FRIENDLY_ADVICE[data.lang],
            analysedAt: new Date().toISOString(),
          },
        };
      }
      return {
        kind: "retryable",
        reason: "invalid_response",
        message: "Image analysis returned an unreadable result.",
      };
    }

    const parsed = modelSchema.parse(coerced);

    const analysedAt = new Date().toISOString();

    /*
     * The model decided that the image is not reliable enough.
     */
    if (!parsed.usable || (v2Plan && !v2Plan.isValidPlantPhoto)) {
      const resolvedIssue = parsed.issueType ?? "image_quality";
      return {
        kind: "result",

        result: {
          ok: true,
          usable: false,

          issueType: resolvedIssue,
          imageIssues: (parsed.imageIssues ?? []).filter(Boolean),

          advice:
            v2Plan?.summarySimple ||
            parsed.advice ||
            (resolvedIssue === "not_crop"
              ? NOT_CROP_FRIENDLY_ADVICE[data.lang]
              : "Please send a clearer, well-lit close-up of the affected leaf or plant."),

          analysedAt,
        },
      };
    }

    if (!parsed.crop || !parsed.condition || parsed.confidence == null) {
      return {
        kind: "retryable",
        reason: "invalid_response",
        message: "Image analysis returned an unreadable result.",
      };
    }

    const confidence = parsed.confidence ?? null;
    const finalPlan =
      v2Plan ??
      derivePlanFromLegacyDiagnosis({
        crop: parsed.crop,
        condition: parsed.condition,
        confidence,
        severity: parsed.severity ?? null,
        whatItIs: parsed.whatItIs ?? "",
        whyItHappens: parsed.whyItHappens ?? "",
        whatToDoNow: (parsed.whatToDoNow ?? []).filter(Boolean),
      });

    return {
      kind: "result",

      result: {
        ok: true,
        usable: true,

        crop: parsed.crop,
        condition: parsed.condition,

        confidence,

        severity: parsed.severity ?? finalPlan.severity,

        symptoms: (parsed.symptoms ?? []).filter(Boolean),

        causes: (parsed.causes ?? []).filter(Boolean),

        conditionsFavouring: (parsed.conditionsFavouring ?? []).filter(Boolean),

        whatItIs: parsed.whatItIs ?? finalPlan.summarySimple,

        whyItHappens: parsed.whyItHappens ?? finalPlan.whyThisHappened,

        whatToDoNow: (parsed.whatToDoNow ?? []).filter(Boolean),

        prevention: (parsed.prevention ?? []).filter(Boolean),

        monitoring: (parsed.monitoring ?? []).filter(Boolean),

        sprayRecommendations: [],

        uncertaintyNote:
          parsed.uncertaintyNote ??
          (confidence !== null && confidence < 60
            ? "The visible signs are not conclusive in this photo."
            : null),

        analysedAt,

        model: MODEL,
        plan: finalPlan,
      },
    };
  } catch (error) {
    const reason: DiagnosisFailure["reason"] =
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : error instanceof SyntaxError || error instanceof z.ZodError
          ? "invalid_response"
          : "unavailable";
    const zodDetail =
      error instanceof z.ZodError
        ? error.issues
            .map((i) => `${i.path.join(".")}:${i.code}`)
            .slice(0, 6)
            .join(",")
        : "";
    console.error(
      "Groq crop disease analysis error:",
      error instanceof Error ? error.name : "UnknownError",
      zodDetail || (error instanceof Error ? error.message.slice(0, 120) : ""),
    );

    return {
      kind: "retryable",
      reason,
      message:
        reason === "timeout"
          ? "Image analysis timed out."
          : reason === "invalid_response"
            ? "Image analysis returned an unreadable result."
            : "Image analysis could not be completed.",
    };
  }
}

/**
 * Main crop-photo analysis function.
 *
 * Uses the direct Groq API instead of the Lovable AI gateway.
 */
export async function analyseCropPhoto(data: DiagnoseInput): Promise<DiagnosisResult> {
  const apiKey = process.env["GROQ_API_KEY"];

  if (!apiKey) {
    return {
      ok: false,
      reason: "not_configured",
      message: "Image analysis is not configured for this app yet.",
    };
  }

  const cacheKey = await computeImageScanHash(data.image, data.cropHint ?? null, data.lang);
  const cached = readServerScanCache(cacheKey);
  if (cached) {
    return cached;
  }

  const attempt = await callGroq(data);

  if (attempt.kind === "result") {
    const shouldTakeFocusedSecondLook =
      (attempt.result.usable && (attempt.result.confidence ?? 100) < 45) ||
      (!attempt.result.usable && attempt.result.issueType === "inconclusive");
    if (shouldTakeFocusedSecondLook) {
      const secondLook = await callGroq(data, true);
      if (
        secondLook.kind === "result" &&
        secondLook.result.usable &&
        (!attempt.result.usable ||
          (secondLook.result.confidence ?? 0) > (attempt.result.confidence ?? 0))
      ) {
        const merged = {
          ...secondLook.result,
          uncertaintyNote:
            secondLook.result.uncertaintyNote ??
            "A second look still cannot confirm the cause; compare the suggested alternatives with the plant in the field.",
        };
        writeServerScanCache(cacheKey, merged);
        return merged;
      }
    }
    writeServerScanCache(cacheKey, attempt.result);
    return attempt.result;
  }

  return {
    ok: false,
    reason: attempt.reason,
    message: attempt.message,
  };
}
