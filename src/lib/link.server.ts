/**
 * Mitra Link — server-only helpers. No fabricated data: every field here is
 * either read from the database or computed from real values.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  haversineKm,
  MACHINE_TYPES,
  RESOURCE_TYPES,
  unpackSmartText,
  type LinkCategory,
  type LinkListing,
  type LinkMatchCandidate,
  type LinkRequest,
  type MatchStatus,
} from "./link-types";
import { validateIndianMobileNumber } from "./phone-validation";

type Client = SupabaseClient<Database>;

const PHOTO_BUCKET = "link-photos";
const LINK_GROQ_MODELS = ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"] as const;

/** Normalizes a taluka / village / district name for case-insensitive exact comparison. */
export function normalizeAreaName(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .replace(/\b(taluka|tal\.?|tahsil|tehsil|block|district|dist\.?)\b/g, " ")
    .replace(/[^a-z0-9\u0900-\u097f]+/g, " ")
    .trim();
}

export type ProfileAreaRow = {
  id: string;
  full_name?: string | null;
  phone?: string | null;
  phone_verified?: boolean;
  taluka?: string | null;
  village?: string | null;
  district?: string | null;
  state?: string | null;
};

/** Extracts the farmer's primary taluka key (preferring `taluka`, then `village`). */
export function resolveProfileTaluka(profile: ProfileAreaRow | null | undefined): string {
  if (!profile) return "";
  return normalizeAreaName(profile.taluka) || normalizeAreaName(profile.village);
}

/**
 * Checks whether a listing belongs strictly to the viewer's same taluka.
 * Never returns listings from other talukas or across all of India.
 */
export function isSameTalukaListing(input: {
  viewerProfile: ProfileAreaRow | null | undefined;
  ownerProfile: ProfileAreaRow | null | undefined;
  listingServiceArea?: string | null;
  listingDistrict?: string | null;
}): boolean {
  const viewerTaluka = resolveProfileTaluka(input.viewerProfile);
  const viewerDistrict = normalizeAreaName(input.viewerProfile?.district);

  const ownerTaluka = resolveProfileTaluka(input.ownerProfile);
  const ownerDistrict =
    normalizeAreaName(input.ownerProfile?.district) || normalizeAreaName(input.listingDistrict);

  // If districts are both known and different, never match across districts
  if (viewerDistrict && ownerDistrict && viewerDistrict !== ownerDistrict) {
    return false;
  }

  // Primary rule: exact normalized taluka match
  if (viewerTaluka) {
    if (ownerTaluka && ownerTaluka === viewerTaluka) return true;

    // Also allow exact segment match in comma-separated service_area (e.g. "Rahata, Shirdi")
    if (input.listingServiceArea) {
      const segments = input.listingServiceArea
        .split(/[,/|]+/)
        .map((seg) => normalizeAreaName(seg))
        .filter(Boolean);
      if (segments.includes(viewerTaluka)) return true;
    }

    return false;
  }

  // Fallback only when viewer has no taluka/village saved yet: require exact same district
  if (viewerDistrict && ownerDistrict) {
    return viewerDistrict === ownerDistrict;
  }

  return false;
}

function readServerGroqKey(): string | null {
  const sanitize = (v: unknown) =>
    typeof v === "string" && v.trim().length > 8 ? v.trim() : null;
  const fromProcess =
    sanitize(process.env["GROQ_API_KEY"]) ?? sanitize(process.env["GROQ_SPRAY_API_KEY"]);
  if (fromProcess) return fromProcess;
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  if (metaEnv) {
    return sanitize(metaEnv["GROQ_API_KEY"]) ?? sanitize(metaEnv["GROQ_SPRAY_API_KEY"]);
  }
  return null;
}

export type SmartLinkIntent = {
  title: string;
  category: LinkCategory;
  resourceType: string;
  keywords: string[];
};

const VALID_MACHINE_SET = new Set<string>(MACHINE_TYPES);
const VALID_RESOURCE_SET = new Set<string>(RESOURCE_TYPES);

function fallbackClassifyIntent(
  rawText: string,
  fallbackCategory: LinkCategory,
  fallbackResourceType: string,
): SmartLinkIntent {
  const clean = rawText.replace(/\s+/g, " ").trim().slice(0, 85);
  const lower = clean.toLowerCase();
  const kw = new Set<string>();

  for (const token of lower.split(/[\s,./()\-]+/)) {
    if (token.length >= 2) kw.add(token);
  }

  // Bilingual crop keywords
  if (/(onion|kanda|कांदा|प्याज|pyaz)/.test(lower)) {
    ["onion", "kanda", "कांदा", "प्याज"].forEach((k) => kw.add(k));
  }
  if (/(tomato|टोमॅटो|टमाटर)/.test(lower)) {
    ["tomato", "टोमॅटो", "टमाटर"].forEach((k) => kw.add(k));
  }
  if (/(soybean|सोयाबीन)/.test(lower)) {
    ["soybean", "सोयाबीन"].forEach((k) => kw.add(k));
  }
  if (/(cotton|कापूस|कपास)/.test(lower)) {
    ["cotton", "कापूस", "कपास"].forEach((k) => kw.add(k));
  }
  if (/(sugarcane|ऊस|गन्ना)/.test(lower)) {
    ["sugarcane", "ऊस", "गन्ना"].forEach((k) => kw.add(k));
  }

  let category: LinkCategory = fallbackCategory;
  let resourceType = fallbackResourceType;

  if (/(mandi|apmc|मंडी|बाजार|market).*(ride|share|tempo|pickup|truck|वाहतूक|गाडी|गाड़ी)|(share|pool).*(mandi|transport|tempo|pickup)/.test(lower)) {
    category = "resource";
    resourceType = "mandi_ride";
    ["mandi", "ride", "transport", "tempo", "pickup", "मंडी", "वाहतूक"].forEach((k) => kw.add(k));
  } else if (/(labour|labor|majur|majdoor|worker|helper|मजूर|मजुरी|मजदूर|मज़दूरी|कामगार)/.test(lower)) {
    category = "resource";
    resourceType = "labour";
    ["labour", "worker", "मजूर", "मजुरी", "मजदूर"].forEach((k) => kw.add(k));
  } else if (/(tempo|pickup|trolley|truck|transport|टेम्पो|पिकअप|ट्रॉली|वाहतूक|ट्रांसपोर्ट|गाडी|गाड़ी)/.test(lower)) {
    category = "resource";
    resourceType = "transport";
    ["transport", "tempo", "pickup", "वाहतूक", "ट्रांसपोर्ट"].forEach((k) => kw.add(k));
  } else if (/(drip|pipe|irrigation|ड्रिप|ठिबक|पाईप|पाइप|सिंचन|सिंचाई)/.test(lower)) {
    category = "resource";
    resourceType = "irrigation_pipes";
    ["drip", "pipes", "irrigation", "ठिबक", "पाईप", "सिंचाई"].forEach((k) => kw.add(k));
  } else if (/(tractor|ट्रॅक्टर|ट्रैक्टर)/.test(lower)) {
    category = "machine";
    resourceType = "tractor";
    ["tractor", "ट्रॅक्टर", "ट्रैक्टर"].forEach((k) => kw.add(k));
  } else if (/(rotavator|रोटाव्हेटर|रोटावेटर)/.test(lower)) {
    category = "machine";
    resourceType = "rotavator";
    ["rotavator", "रोटाव्हेटर", "रोटावेटर"].forEach((k) => kw.add(k));
  } else if (/(spray|फवारणी|स्प्रे)/.test(lower)) {
    category = "machine";
    resourceType = "sprayer";
    ["sprayer", "फवारणी", "स्प्रेयर"].forEach((k) => kw.add(k));
  } else if (/(harvest|हार्वेस्टर|कापणी|कटाई)/.test(lower)) {
    category = "machine";
    resourceType = "harvester";
    ["harvester", "हार्वेस्टर", "कापणी"].forEach((k) => kw.add(k));
  } else if (/(thresh|मळणी|थ्रेशर)/.test(lower)) {
    category = "machine";
    resourceType = "thresher";
    ["thresher", "मळणी", "थ्रेशर"].forEach((k) => kw.add(k));
  } else if (/(pump|motor|पंप|मोटर)/.test(lower)) {
    category = "machine";
    resourceType = "water_pump";
    ["water pump", "पंप", "मोटर"].forEach((k) => kw.add(k));
  } else if (/(crate|क्रेट|tarpaulin|ताडपत्री|तिरपाल)/.test(lower)) {
    category = "resource";
    resourceType = lower.includes("crate") || lower.includes("क्रेट") ? "crates" : "tarpaulin";
  }

  return {
    title: clean || "Farm resource",
    category,
    resourceType,
    keywords: [...kw].slice(0, 8),
  };
}

/**
 * Silently parses free-text "Other" input (Marathi / Hindi / Hinglish / English) via Groq
 * with strict timeout and instant deterministic fallback. Never blocks or throws on LLM failure.
 */
export async function understandCustomLinkIntent(input: {
  rawText: string;
  fallbackCategory: LinkCategory;
  fallbackResourceType: string;
}): Promise<SmartLinkIntent> {
  const clean = input.rawText.replace(/\s+/g, " ").trim();
  const fallback = fallbackClassifyIntent(
    clean,
    input.fallbackCategory,
    input.fallbackResourceType,
  );
  if (!clean) return fallback;

  const apiKey = readServerGroqKey();
  if (!apiKey) return fallback;

  const systemPrompt = [
    "You normalize Indian farmer resource-sharing posts (Marathi, Hindi, Hinglish, or English) into structured JSON.",
    "Return ONLY valid JSON with keys: title, category, resource_type, keywords.",
    "- title: clean, short, natural English display title (3-65 chars) preserving exact quantity/crop/meaning (e.g. '5 Onion Harvesting Labour', 'Drip Irrigation Pipes', 'Mandi Tempo Share').",
    `- category: either 'machine' or 'resource'.`,
    `- resource_type: if category='machine', pick ONE of [${MACHINE_TYPES.join(", ")}]. If category='resource', pick ONE of [${RESOURCE_TYPES.join(", ")}]. Use 'labour' for farm workers/majur, 'mandi_ride' for shared mandi/APMC trips, 'transport' for pickup/tempo/trolley/truck, 'irrigation_pipes' for drip/pipes.`,
    "- keywords: array of 4 to 8 short lowercase search terms spanning English, Marathi (Devanagari), and Hindi (Devanagari) so cross-language matching works.",
  ].join("\n");

  for (const model of LINK_GROQ_MODELS) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(4_000),
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 220,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: clean.slice(0, 260) },
          ],
        }),
      });
      if (!response.ok) continue;
      const body = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = body.choices?.[0]?.message?.content;
      if (!content) continue;
      const parsed = JSON.parse(content) as Record<string, unknown>;

      const rawTitle =
        typeof parsed["title"] === "string"
          ? parsed["title"].replace(/\s+/g, " ").trim().slice(0, 80)
          : "";
      const parsedType =
        typeof parsed["resource_type"] === "string"
          ? parsed["resource_type"].trim().toLowerCase()
          : "";

      let category: LinkCategory = fallback.category;
      let resourceType = fallback.resourceType;

      if (VALID_MACHINE_SET.has(parsedType)) {
        category = "machine";
        resourceType = parsedType;
      } else if (VALID_RESOURCE_SET.has(parsedType)) {
        category = "resource";
        resourceType = parsedType;
      }

      const parsedKeywords = Array.isArray(parsed["keywords"])
        ? parsed["keywords"]
            .filter((k): k is string => typeof k === "string" && k.trim().length > 1)
            .map((k) => k.trim().toLowerCase())
        : [];

      const mergedKeywords = [...new Set([...parsedKeywords, ...fallback.keywords])].slice(0, 8);

      return {
        title: rawTitle.length >= 2 ? rawTitle : fallback.title,
        category,
        resourceType,
        keywords: mergedKeywords,
      };
    } catch {
      // Silent fallback to next model or local classifier
    }
  }

  return fallback;
}

export function ownerPhotoPaths(ownerId: string, paths: string[]) {
  const prefix = `${ownerId}/`;
  return paths.filter((path) => {
    const filename = path.slice(prefix.length);
    return (
      path.startsWith(prefix) &&
      !filename.includes("/") &&
      /^[0-9a-f-]+\.(jpg|jpeg|png|webp)$/i.test(filename)
    );
  });
}

/** Signed URLs for the private photo bucket. Missing photos stay missing. */
export async function signPhotos(supabase: Client, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(paths, 60 * 60);
  if (error) throw new Error(`Could not load resource photos: ${error.message}`);
  if (!data) throw new Error("Could not load resource photos.");
  const failedPhoto = data.find((row) => row.error);
  if (failedPhoto) throw new Error(`Could not load a resource photo: ${failedPhoto.error}`);
  return data.map((row) => row.signedUrl).filter((url): url is string => Boolean(url));
}

function priceFit(
  listing: LinkListing,
  request: LinkRequest,
): LinkMatchCandidate["priceFit"] {
  if (listing.pricing_model === "free") return "within_budget";
  if (listing.price == null) return "unpriced";
  if (request.budget_mode === "none" || request.budget_mode === "negotiable") return "no_budget";
  const ceiling =
    request.budget_mode === "range" ? request.budget_max : request.budget_max ?? request.budget_min;
  if (ceiling == null) return "no_budget";
  return listing.price <= ceiling ? "within_budget" : "above_budget";
}

function overlapsWindow(listing: LinkListing, neededDate: string) {
  const from = new Date(listing.available_from).getTime();
  const to = new Date(listing.available_to).getTime();
  const day = new Date(`${neededDate}T00:00:00+05:30`).getTime();
  const dayEnd = day + 24 * 60 * 60 * 1000 - 1;
  return from <= dayEnd && to >= day;
}

/** Ranks real listings against a real request. Reasons are facts, not marketing. */
export async function buildMatches(
  supabase: Client,
  requestId: string,
): Promise<{ request: LinkRequest; candidates: LinkMatchCandidate[] } | null> {
  const { data: requestRow, error: requestError } = await supabase
    .from("link_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (requestError) throw new Error(`Could not load this Mitra Link request: ${requestError.message}`);
  if (!requestRow) return null;
  const request = requestRow as unknown as LinkRequest;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Read requester's profile so we silently enforce exact same-taluka filtering
  const { data: requesterProfileRow } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", request.requester_id)
    .maybeSingle();
  const requesterProfile = (requesterProfileRow as unknown as ProfileAreaRow | null) ?? null;

  const reqMeta = unpackSmartText(request.note);
  const requestTokens = new Set<string>([
    ...reqMeta.keywords,
    ...(reqMeta.title ?? "")
      .toLowerCase()
      .split(/[\s,./()\-]+/)
      .filter((t) => t.length >= 2),
  ]);

  const compatibleTypes = new Set<string>([request.resource_type]);
  if (request.resource_type === "mandi_ride") compatibleTypes.add("transport");
  if (request.resource_type === "transport") compatibleTypes.add("mandi_ride");

  const useBroadKeywordQuery =
    request.resource_type === "other_machine" ||
    request.resource_type === "other_resource" ||
    requestTokens.size > 0;

  const listingQuery = supabaseAdmin
    .from("link_listings")
    .select("*")
    .neq("owner_id", request.requester_id)
    .in("status", ["available", "needs_confirmation", "reserved"]);

  const { data: listingRows, error: listingsError } = useBroadKeywordQuery
    ? await listingQuery.limit(120)
    : await listingQuery.in("resource_type", [...compatibleTypes]);
  if (listingsError) throw new Error(`Could not load matching resources: ${listingsError.message}`);

  const { data: matchRows, error: matchesError } = await supabaseAdmin
    .from("link_matches")
    .select("id, listing_id, status")
    .eq("requester_id", request.requester_id)
    .in("status", ["requested", "accepted", "scheduled", "in_progress"]);
  if (matchesError) throw new Error(`Could not load existing matches: ${matchesError.message}`);

  const existing = new Map<string, { id: string; status: MatchStatus }>();
  for (const row of matchRows ?? []) {
    existing.set(row.listing_id, { id: row.id, status: row.status as MatchStatus });
  }

  const candidateListings = ((listingRows ?? []) as unknown as LinkListing[]).filter((listing) => {
    if (listing.owner_id === request.requester_id) return false;
    if (!overlapsWindow(listing, request.needed_date)) return false;

    if (compatibleTypes.has(listing.resource_type)) return true;

    // Cross-language keyword match (e.g. "कांदा मजूर" <-> "Onion Labour")
    if (requestTokens.size > 0) {
      const listingMeta = unpackSmartText(listing.description);
      const listingHaystack = [
        listing.name,
        listingMeta.title ?? "",
        listingMeta.visibleText ?? "",
        ...listingMeta.keywords,
      ]
        .join(" ")
        .toLowerCase();
      for (const token of requestTokens) {
        if (listingHaystack.includes(token)) return true;
      }
    }
    return false;
  });

  const ownerIds = [...new Set(candidateListings.map((listing) => listing.owner_id))];
  const ownerProfiles = new Map<string, ProfileAreaRow>();
  if (ownerIds.length) {
    const { data: profileRows, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .in("id", ownerIds);
    if (profilesError) {
      throw new Error(`Could not load provider profiles: ${profilesError.message}`);
    }
    for (const row of (profileRows ?? []) as unknown as ProfileAreaRow[]) {
      ownerProfiles.set(row.id, row);
    }
  }

  // Strictly enforce same-taluka filtering & exclude own listings
  const listings = candidateListings.filter((listing) =>
    isSameTalukaListing({
      viewerProfile: requesterProfile,
      ownerProfile: ownerProfiles.get(listing.owner_id),
      listingServiceArea: listing.service_area,
      listingDistrict: listing.district,
    }),
  );

  const candidates: LinkMatchCandidate[] = [];
  for (const listing of listings) {
    const ownerProfile = ownerProfiles.get(listing.owner_id);
    const isVerified = Boolean(
      ownerProfile?.phone_verified ||
        (ownerProfile?.phone && validateIndianMobileNumber(ownerProfile.phone).valid),
    );
    if (!isVerified) continue;

    const distanceKm = haversineKm(request, listing);
    const fit = priceFit(listing, request);
    const reasons: string[] = [];

    let score = 0;
    if (distanceKm != null) {
      if (distanceKm <= 10) score += 40;
      else if (distanceKm <= 25) score += 28;
      else if (distanceKm <= 60) score += 16;
      reasons.push(`${distanceKm} km away`);
    } else {
      score += 25;
      reasons.push("Same taluka");
    }

    if (listing.status === "available") {
      score += 25;
      reasons.push("Available for your date");
    } else if (listing.status === "needs_confirmation") {
      score += 10;
      reasons.push("Needs owner confirmation");
    }

    if (fit === "within_budget") {
      score += 15;
      reasons.push(listing.pricing_model === "free" ? "Free" : "Within your budget");
    } else if (fit === "above_budget") {
      reasons.push("Above your stated budget");
    }

    if (request.quantity && listing.quantity && listing.quantity >= request.quantity) {
      score += 5;
      reasons.push(`${listing.quantity} ${listing.unit ?? "units"} available`);
    }

    const { owner_id: _ownerId, latitude: _latitude, longitude: _longitude, terms: _terms, photos, ...safeListing } =
      listing;
    candidates.push({
      listing: {
        ...safeListing,
        photoUrls: await signPhotos(supabaseAdmin, ownerPhotoPaths(listing.owner_id, photos ?? [])),
      },
      providerVerified: true,
      providerName: ownerProfile?.full_name?.trim() || null,
      distanceKm,
      priceFit: fit,
      availability: listing.status === "available" ? "available" : "needs_confirmation",
      score,
      reasons,
      existingMatch: existing.get(listing.id) ?? null,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return { request, candidates: candidates.slice(0, 12) };
}
