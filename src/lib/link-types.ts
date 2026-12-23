/**
 * Mitra Link — shared, client-safe types and catalogues.
 * No data is invented here: only category/type vocabularies and pure helpers.
 */

export type LinkCategory = "machine" | "resource";

export type PricingModel =
  "free" | "per_hour" | "per_day" | "per_acre" | "per_unit" | "fixed" | "negotiable";

export type ListingStatus =
  | "available"
  | "reserved"
  | "unavailable"
  | "needs_confirmation"
  | "expired"
  | "under_review"
  | "removed";

export type RequestStatus =
  | "searching"
  | "match_found"
  | "provider_contacted"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "expired";

export type MatchStatus =
  "requested" | "accepted" | "rejected" | "scheduled" | "in_progress" | "completed" | "cancelled";

export type BudgetMode = "none" | "max" | "range" | "negotiable";

/** V1 machine vocabulary (no transport pooling, no produce handling). */
export const MACHINE_TYPES = [
  "tractor",
  "harvester",
  "rotavator",
  "sprayer",
  "seed_drill",
  "thresher",
  "plough",
  "water_pump",
  "other_machine",
] as const;

/** V1 safe farm-resource vocabulary. */
export const RESOURCE_TYPES = [
  "transport",
  "mandi_ride",
  "labour",
  "crates",
  "tarpaulin",
  "hand_tools",
  "implements",
  "weighing_equipment",
  "irrigation_pipes",
  "storage_bags",
  "other_resource",
] as const;

export type MachineType = (typeof MACHINE_TYPES)[number];
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const PRICING_MODELS: PricingModel[] = [
  "free",
  "per_hour",
  "per_day",
  "per_acre",
  "per_unit",
  "fixed",
  "negotiable",
];

/** Resource kinds Mitra Link refuses to coordinate. */
const BLOCKED_TERMS = [
  "pesticide",
  "insecticide",
  "herbicide",
  "fungicide",
  "chemical",
  "diesel",
  "petrol",
  "fuel",
  "kerosene",
  "medicine",
  "drug",
  "injection",
  "acid",
  "cylinder",
  "explosive",
  "urea", // opened fertiliser/chemical containers are out of scope in V1
  "किटकनाशक",
  "कीटनाशक",
  "रसायन",
  "डिझेल",
  "डीजल",
  "औषध",
  "दवा",
];

export function isUnsafeResourceText(...parts: (string | null | undefined)[]) {
  const haystack = parts.filter(Boolean).join(" ").toLowerCase();
  return BLOCKED_TERMS.some((term) => haystack.includes(term));
}

export type LinkListing = {
  id: string;
  owner_id: string;
  category: LinkCategory;
  resource_type: string;
  name: string;
  description: string | null;
  condition: string | null;
  pricing_model: PricingModel;
  price: number | null;
  negotiable: boolean;
  quantity: number | null;
  unit: string | null;
  service_area: string | null;
  state: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  available_from: string;
  available_to: string;
  photos: string[];
  terms: string | null;
  status: ListingStatus;
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
};

export type LinkRequest = {
  id: string;
  requester_id: string;
  category: LinkCategory;
  resource_type: string;
  needed_date: string;
  time_from: string | null;
  time_to: string | null;
  quantity: number | null;
  note: string | null;
  state: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  budget_mode: BudgetMode;
  budget_min: number | null;
  budget_max: number | null;
  budget_unit: string | null;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
};

/** A listing enriched with real, computed match facts (never fabricated). */
export type LinkMatchCandidate = {
  listing: Omit<
    LinkListing,
    | "owner_id"
    | "latitude"
    | "longitude"
    | "terms"
    | "photos"
    | "last_confirmed_at"
    | "created_at"
    | "updated_at"
  > & { photoUrls: string[] };
  providerVerified: boolean;
  providerName: string | null;
  distanceKm: number | null;
  priceFit: "within_budget" | "above_budget" | "no_budget" | "unpriced";
  availability: "available" | "needs_confirmation";
  score: number;
  reasons: string[];
  existingMatch: { id: string; status: MatchStatus } | null;
};

export type ClusterOpportunity = {
  resourceType: string;
  district: string | null;
  windowDate: string;
  compatibleRequests: number;
  providerCount: number;
  providerPrice: number | null;
  pricingModel: PricingModel | null;
};

export function haversineKm(
  a: { latitude: number | null; longitude: number | null },
  b: { latitude: number | null; longitude: number | null },
): number | null {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) {
    return null;
  }
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

/** Approximate distance wording — exact coordinates are never exposed. */
export function approxDistance(km: number | null) {
  if (km == null) return null;
  if (km < 1) return "< 1 km";
  return `~ ${km.toFixed(km < 10 ? 1 : 0)} km`;
}

import type { Lang } from "./crops";

/** Human labels for the V1 vocabulary — no invented catalogue entries. */
export const TYPE_LABELS: Record<string, string> = {
  tractor: "Tractor",
  harvester: "Harvester",
  rotavator: "Rotavator",
  sprayer: "Sprayer",
  seed_drill: "Seed drill",
  thresher: "Thresher",
  plough: "Plough",
  water_pump: "Water Pump",
  other_machine: "Other",
  transport: "Transport",
  mandi_ride: "Mandi Ride",
  labour: "Labour",
  crates: "Crates",
  tarpaulin: "Tarpaulin",
  hand_tools: "Hand tools",
  implements: "Implements",
  weighing_equipment: "Weighing equipment",
  irrigation_pipes: "Irrigation pipes",
  storage_bags: "Storage bags",
  other_resource: "Other",
};

const TYPE_LABELS_I18N: Record<string, Record<Lang, string>> = {
  tractor: { en: "Tractor", mr: "ट्रॅक्टर", hi: "ट्रैक्टर" },
  harvester: { en: "Harvester", mr: "हार्वेस्टर", hi: "हार्वेस्टर" },
  rotavator: { en: "Rotavator", mr: "रोटाव्हेटर", hi: "रोटावेटर" },
  sprayer: { en: "Sprayer", mr: "फवारणी पंप", hi: "स्प्रेयर" },
  seed_drill: { en: "Seed drill", mr: "पेरणी यंत्र", hi: "बीज ड्रिल" },
  thresher: { en: "Thresher", mr: "मळणी यंत्र", hi: "थ्रेशर" },
  plough: { en: "Plough", mr: "नांगर", hi: "हल" },
  water_pump: { en: "Water Pump", mr: "पाण्याचा पंप", hi: "पानी का पंप" },
  other_machine: { en: "Other", mr: "इतर", hi: "अन्य" },
  transport: { en: "Transport", mr: "वाहतूक", hi: "ट्रांसपोर्ट" },
  mandi_ride: { en: "Mandi Ride", mr: "मंडी शेअर वाहतूक", hi: "मंडी शेयर वाहन" },
  labour: { en: "Labour", mr: "मजुरी", hi: "मज़दूरी" },
  crates: { en: "Crates", mr: "क्रेट्स", hi: "क्रेट्स" },
  tarpaulin: { en: "Tarpaulin", mr: "ताडपत्री", hi: "तिरपाल" },
  hand_tools: { en: "Hand tools", mr: "हाताची अवजारे", hi: "खेती के औज़ार" },
  implements: { en: "Implements", mr: "शेतीची साधने", hi: "कृषि उपकरण" },
  weighing_equipment: { en: "Weighing equipment", mr: "वजन काटा", hi: "तौल काँटा" },
  irrigation_pipes: { en: "Irrigation pipes", mr: "सिंचन पाईप", hi: "सिंचाई पाइप" },
  storage_bags: { en: "Storage bags", mr: "पोती / पिशव्या", hi: "बोरियाँ / बैग" },
  other_resource: { en: "Other", mr: "इतर", hi: "अन्य" },
};

export const PRICING_LABELS: Record<PricingModel, string> = {
  free: "Free",
  per_hour: "Per hour",
  per_day: "Per day",
  per_acre: "Per acre",
  per_unit: "Per unit",
  fixed: "Fixed total",
  negotiable: "Negotiable",
};

const PRICING_LABELS_I18N: Record<PricingModel, Record<Lang, string>> = {
  free: { en: "Free", mr: "मोफत", hi: "मुफ़्त" },
  per_hour: { en: "Per hour", mr: "प्रति तास", hi: "प्रति घंटा" },
  per_day: { en: "Per day", mr: "प्रति दिवस", hi: "प्रति दिन" },
  per_acre: { en: "Per acre", mr: "प्रति एकर", hi: "प्रति एकड़" },
  per_unit: { en: "Per unit", mr: "प्रति नग", hi: "प्रति पीस" },
  fixed: { en: "Fixed total", mr: "एकूण ठरलेला दर", hi: "कुल तय भाड़ा" },
  negotiable: { en: "Negotiable", mr: "बोलणी करून", hi: "बातचीत से" },
};

export function typeLabel(type: string, lang: Lang = "en") {
  const entry = TYPE_LABELS_I18N[type];
  if (entry) return entry[lang];
  return TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

export function pricingLabel(model: PricingModel, lang: Lang = "en") {
  return PRICING_LABELS_I18N[model]?.[lang] ?? PRICING_LABELS[model];
}

/** Transparent equal split of a provider-stated price among cluster members. */
export function shareCost(price: number | null, farmers: number) {
  if (price == null || farmers < 2) return null;
  return Math.round((price / farmers) * 100) / 100;
}

const SMART_TITLE_PREFIX = "[title:";
const SMART_SPECS_PREFIX = "[specs:";
const SMART_KW_PREFIX = "[kw:";

/**
 * Packs a standardized display title, structured spec tags, and hidden bilingual keywords
 * into an existing text column (note/description) without altering the database schema.
 */
export function packSmartText(input: {
  visibleText?: string | null | undefined;
  title?: string | null | undefined;
  specs?: string[] | undefined;
  keywords?: string[] | undefined;
  maxLength?: number | undefined;
}): string | null {
  const maxLen = input.maxLength ?? 400;
  const visible = (input.visibleText ?? "").trim();
  const cleanTitle = (input.title ?? "").replace(/[[\]\r\n]+/g, " ").trim();
  const uniqueSpecs = [
    ...new Set(
      (input.specs ?? [])
        .map((s) => s.replace(/[[\]|\r\n]+/g, " ").trim())
        .filter((s) => s.length >= 2 && s.length <= 28),
    ),
  ].slice(0, 6);
  const uniqueKw = [
    ...new Set((input.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean)),
  ].slice(0, 8);

  const parts: string[] = [];
  if (cleanTitle) parts.push(`${SMART_TITLE_PREFIX}${cleanTitle}]`);
  if (uniqueSpecs.length) parts.push(`${SMART_SPECS_PREFIX}${uniqueSpecs.join("|")}]`);
  if (visible) parts.push(visible);

  const base = parts.join("\n");
  if (!base && !uniqueKw.length) return null;

  if (uniqueKw.length) {
    const kwTag = `${SMART_KW_PREFIX}${uniqueKw.join(",")}]`;
    const candidate = base ? `${base}\n${kwTag}` : kwTag;
    if (candidate.length <= maxLen) {
      return candidate;
    }
    const availableForKw = maxLen - base.length - 1;
    if (availableForKw > 12) {
      const trimmed = uniqueKw
        .join(",")
        .slice(0, availableForKw - SMART_KW_PREFIX.length - 1)
        .replace(/,[^,]*$/, "");
      if (trimmed) {
        return base ? `${base}\n${SMART_KW_PREFIX}${trimmed}]` : `${SMART_KW_PREFIX}${trimmed}]`;
      }
    }
  }

  return base.slice(0, maxLen) || null;
}

/**
 * Extracts standardized display title, clean visible note/description, spec pills,
 * and hidden bilingual matching keywords from text stored via `packSmartText`.
 */
export function unpackSmartText(raw: string | null | undefined): {
  title: string | null;
  visibleText: string | null;
  keywords: string[];
  specs: string[];
} {
  if (!raw) return { title: null, visibleText: null, keywords: [], specs: [] };

  let title: string | null = null;
  let keywords: string[] = [];
  let specs: string[] = [];

  let cleaned = raw.replace(/\[title:([^\]]+)\]\s*/gi, (_match, group: string) => {
    const candidate = group.trim();
    if (candidate && !title) title = candidate;
    return "";
  });

  cleaned = cleaned.replace(/\[specs:([^\]]+)\]\s*/gi, (_match, group: string) => {
    specs = group
      .split("|")
      .map((item) => item.trim())
      .filter(Boolean);
    return "";
  });

  cleaned = cleaned.replace(/\[kw:([^\]]+)\]\s*/gi, (_match, group: string) => {
    keywords = group
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return "";
  });

  const visibleText = cleaned.trim() || null;
  return { title, visibleText, keywords, specs };
}
