import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  buildMatches,
  ownerPhotoPaths,
  signPhotos,
  understandCustomLinkIntent,
} from "./link.server";
import {
  isUnsafeResourceText,
  MACHINE_TYPES,
  packSmartText,
  RESOURCE_TYPES,
  type LinkCategory,
  type LinkListing,
  type LinkMatchCandidate,
  type LinkRequest,
  type MatchStatus,
} from "./link-types";
import { validateIndianMobileNumber } from "./phone-validation";

const resourceTypes = [...MACHINE_TYPES, ...RESOURCE_TYPES] as [
  string,
  ...string[],
];

const requestSchema = z.object({
  category: z.enum(["machine", "resource"]),
  resource_type: z.enum(resourceTypes),
  needed_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time_from: z.string().max(10).optional().nullable(),
  time_to: z.string().max(10).optional().nullable(),
  quantity: z.number().int().positive().max(10_000).optional().nullable(),
  note: z.string().trim().max(400).optional().nullable(),
  custom_text: z.string().trim().max(260).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  budget_mode: z.enum(["none", "max", "range", "negotiable"]),
  budget_min: z.number().nonnegative().max(10_000_000).optional().nullable(),
  budget_max: z.number().nonnegative().max(10_000_000).optional().nullable(),
  budget_unit: z.string().trim().max(30).optional().nullable(),
}).superRefine((data, ctx) => {
  const date = new Date(`${data.needed_date}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== data.needed_date
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["needed_date"],
      message: "Enter a valid required date.",
    });
  }
  const validTypes = data.category === "machine" ? MACHINE_TYPES : RESOURCE_TYPES;
  if (!validTypes.includes(data.resource_type as never)) {
    ctx.addIssue({
      code: "custom",
      path: ["resource_type"],
      message: "Choose a resource type that matches the selected category.",
    });
  }
});

const listingSchema = z.object({
  category: z.enum(["machine", "resource"]),
  resource_type: z.enum(resourceTypes),
  name: z.string().trim().min(2).max(90),
  description: z.string().trim().max(600).optional().nullable(),
  custom_text: z.string().trim().max(260).optional().nullable(),
  condition: z.string().trim().max(40).optional().nullable(),
  pricing_model: z.enum([
    "free",
    "per_hour",
    "per_day",
    "per_acre",
    "per_unit",
    "fixed",
    "negotiable",
  ]),
  price: z.number().nonnegative().max(10_000_000).optional().nullable(),
  negotiable: z.boolean(),
  quantity: z.number().int().positive().max(10_000).optional().nullable(),
  unit: z.string().trim().max(30).optional().nullable(),
  service_area: z.string().trim().max(120).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  available_from: z.string().min(8),
  available_to: z.string().min(8),
  photos: z.array(z.string().trim().max(300)).max(5),
  terms: z.string().trim().max(400).optional().nullable(),
});

const listingUpdateSchema = listingSchema.extend({
  listingId: z.string().uuid(),
});

function validateCategoryType(category: LinkCategory, resourceType: string) {
  const validTypes = category === "machine" ? MACHINE_TYPES : RESOURCE_TYPES;
  if (!validTypes.includes(resourceType as never)) {
    throw new Error("Choose a resource type that matches the selected category.");
  }
}

function normalizeListingDate(value: string, endOfDay: boolean) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (dateOnly) {
    const calendarDate = new Date(`${value}T00:00:00.000Z`);
    if (
      !Number.isFinite(calendarDate.getTime()) ||
      calendarDate.toISOString().slice(0, 10) !== value
    ) {
      throw new Error("Enter a valid availability date.");
    }
  }
  const timestamp = dateOnly
    ? new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+05:30`)
    : new Date(value);
  if (!Number.isFinite(timestamp.getTime())) {
    throw new Error("Enter a valid availability date.");
  }
  return timestamp.toISOString();
}

function listingWindow(availableFrom: string, availableTo: string) {
  const from = normalizeListingDate(availableFrom, false);
  const to = normalizeListingDate(availableTo, true);
  if (new Date(to).getTime() <= new Date(from).getTime()) {
    throw new Error("Availability end date must be on or after the start date.");
  }
  return { available_from: from, available_to: to };
}

async function validateListingPhotos(
  supabase: SupabaseClient<Database>,
  userId: string,
  paths: string[],
) {
  if (new Set(paths).size !== paths.length) {
    throw new Error("A resource photo was selected more than once.");
  }

  const ownerPrefix = `${userId}/`;
  if (
    paths.some(
      (path) =>
        !path.startsWith(ownerPrefix) ||
        path.slice(ownerPrefix.length).includes("/") ||
        !/^[0-9a-f-]+\.(jpg|jpeg|png|webp)$/i.test(path.slice(ownerPrefix.length)),
    )
  ) {
    throw new Error("Each photo must be uploaded by you before it can be shared.");
  }

  if (!paths.length) return;
  const { data, error } = await supabase.storage
    .from("link-photos")
    .list(userId, { limit: 1000 });
  if (error) throw new Error(`Could not verify uploaded resource photos: ${error.message}`);

  const uploadedPaths = new Set((data ?? []).map((file) => `${ownerPrefix}${file.name}`));
  if (paths.some((path) => !uploadedPaths.has(path))) {
    throw new Error("One or more selected photos are missing. Upload them again before sharing.");
  }
}

type OwnerListing = Omit<LinkListing, "photos"> & {
  photoUrls: string[];
};

type LinkDiscoveryListing = Omit<
  LinkListing,
  | "owner_id"
  | "latitude"
  | "longitude"
  | "terms"
  | "photos"
  | "last_confirmed_at"
  | "created_at"
  | "updated_at"
> & {
  providerName: string | null;
  providerVerified: true;
  photoUrls: string[];
};

export type LinkOverview = {
  profile: {
    full_name: string | null;
    phone: string | null;
    phone_verified: boolean;
    state: string | null;
    district: string | null;
  } | null;

  requests: LinkRequest[];

  listings: OwnerListing[];

  discoverListings: LinkDiscoveryListing[];

  matches: {
    id: string;
    request_id: string;
    listing_id: string;
    status: MatchStatus;
    role: "requester" | "provider";
    listing_name: string | null;
    category: LinkCategory;
    resource_type: string;
    needed_date: string | null;
    request_note: string | null;
    counterpart_name: string | null;
    counterpart_location: string | null;
    counterpart_phone: string | null;
    created_at: string;
  }[];

  clusters: {
    resource_type: string;
    district: string | null;
    state: string | null;
    window_date: string;
    farmer_count: number;
  }[];
};

export const getLinkOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<LinkOverview> => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [
      profileRes,
      requestsRes,
      listingsRes,
      discoverListingsRes,
      matchesRes,
      clustersRes,
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, phone, phone_verified, state, district")
        .eq("id", userId)
        .maybeSingle(),

      supabase
        .from("link_requests")
        .select("*")
        .eq("requester_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),

      supabaseAdmin
        .from("link_listings")
        .select("*")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),

      supabaseAdmin
        .from("link_listings")
        .select(
          "id, owner_id, category, resource_type, name, description, condition, pricing_model, price, negotiable, quantity, unit, service_area, state, district, available_from, available_to, photos, status, last_confirmed_at, created_at, updated_at",
        )
        .neq("owner_id", userId)
        .in("status", ["available", "reserved", "needs_confirmation"])
        .order("created_at", { ascending: false })
        .limit(50),

      supabaseAdmin
        .from("link_matches")
        .select("id, request_id, listing_id, status, requester_id, provider_id, created_at")
        .or(`requester_id.eq.${userId},provider_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(30),

      supabase.rpc("link_cluster_opportunities", {}),
    ]);

    if (profileRes.error) {
      throw new Error(`Could not load your Mitra Link profile: ${profileRes.error.message}`);
    }

    if (requestsRes.error) {
      throw new Error(`Could not load your Mitra Link requests: ${requestsRes.error.message}`);
    }

    if (listingsRes.error) {
      throw new Error(`Could not load your Mitra Link listings: ${listingsRes.error.message}`);
    }

    if (discoverListingsRes.error) {
      throw new Error(`Could not load shared resources: ${discoverListingsRes.error.message}`);
    }

    if (matchesRes.error) {
      throw new Error(`Could not load your Mitra Link matches: ${matchesRes.error.message}`);
    }

    if (clustersRes.error) {
      throw new Error(`Could not load Mitra Link opportunities: ${clustersRes.error.message}`);
    }

    const listings = (listingsRes.data ?? []) as unknown as LinkListing[];
    const discoverListings = (discoverListingsRes.data ?? []) as unknown as LinkListing[];
    const providerIds = [...new Set(discoverListings.map((listing) => listing.owner_id))];
    const { data: providerRows, error: providerError } =
      providerIds.length > 0
        ? await supabase.rpc("link_verified_provider_profiles", { _user_ids: providerIds })
        : { data: [], error: null };
    if (providerError) {
      throw new Error(`Could not load verified provider details: ${providerError.message}`);
    }

    const providers = new Map(
      (providerRows ?? []).map((provider) => [provider.id, provider.full_name]),
    );

    const withPhotos: OwnerListing[] = await Promise.all(
      listings.map(async (listing) => {
        const { photos, ...ownerListing } = listing;
        return {
          ...ownerListing,
          photoUrls: await signPhotos(
            supabaseAdmin,
            ownerPhotoPaths(listing.owner_id, photos ?? []),
          ),
        };
      }),
    );
    const sharedListings = await Promise.all(
      discoverListings
        .filter((listing) => providers.has(listing.owner_id))
        .map(async (listing) => {
          const {
            owner_id,
            latitude: _latitude,
            longitude: _longitude,
            terms: _terms,
            photos,
            last_confirmed_at: _lastConfirmedAt,
            created_at: _createdAt,
            updated_at: _updatedAt,
            ...safeListing
          } = listing;
          return {
            ...safeListing,
            providerName: providers.get(owner_id) ?? null,
            providerVerified: true as const,
            photoUrls: await signPhotos(
              supabaseAdmin,
              ownerPhotoPaths(owner_id, photos ?? []),
            ),
          };
        }),
    );

    const rawProfile = (profileRes.data as LinkOverview["profile"]) ?? null;
    const hasValidSavedPhone = Boolean(
      rawProfile?.phone && validateIndianMobileNumber(rawProfile.phone).valid,
    );

    // Enrich matches for BOTH requester and provider with listing, request, and counterpart profile
    type RawMatchRow = {
      id: string;
      request_id: string;
      listing_id: string;
      status: string;
      requester_id: string;
      provider_id: string;
      created_at: string;
    };

    const rawMatches = (matchesRes.data ?? []) as unknown as RawMatchRow[];
    const ownedListingIds = listings.map((l) => l.id);

    // Also pick up any match referencing a listing owned by this user (safety net)
    let allMatches = rawMatches;
    if (ownedListingIds.length > 0) {
      const { data: ownerListingMatches } = await supabaseAdmin
        .from("link_matches")
        .select("id, request_id, listing_id, status, requester_id, provider_id, created_at")
        .in("listing_id", ownedListingIds)
        .order("created_at", { ascending: false })
        .limit(30);

      if (ownerListingMatches?.length) {
        const seen = new Set(rawMatches.map((m) => m.id));
        const extra = (ownerListingMatches as unknown as RawMatchRow[]).filter(
          (m) => !seen.has(m.id),
        );
        if (extra.length) {
          allMatches = [...rawMatches, ...extra].sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
          );
        }
      }
    }

    const matchListingIds = [...new Set(allMatches.map((m) => m.listing_id))];
    const matchRequestIds = [...new Set(allMatches.map((m) => m.request_id))];
    const counterpartIds = [
      ...new Set(
        allMatches.map((m) => (m.requester_id === userId ? m.provider_id : m.requester_id)),
      ),
    ];

    const [matchListingsRes, matchRequestsRes, counterpartProfilesRes] = await Promise.all([
      matchListingIds.length > 0
        ? supabaseAdmin
            .from("link_listings")
            .select("id, name, category, resource_type")
            .in("id", matchListingIds)
        : Promise.resolve({ data: [] as { id: string; name: string; category: string; resource_type: string }[] }),
      matchRequestIds.length > 0
        ? supabaseAdmin
            .from("link_requests")
            .select("id, needed_date, district, state, note, category, resource_type")
            .in("id", matchRequestIds)
        : Promise.resolve({
            data: [] as {
              id: string;
              needed_date: string;
              district: string | null;
              state: string | null;
              note: string | null;
              category: string;
              resource_type: string;
            }[],
          }),
      counterpartIds.length > 0
        ? supabaseAdmin
            .from("profiles")
            .select("id, full_name, village, district, state, phone")
            .in("id", counterpartIds)
        : Promise.resolve({
            data: [] as {
              id: string;
              full_name: string | null;
              village: string | null;
              district: string | null;
              state: string | null;
              phone: string | null;
            }[],
          }),
    ]);

    const matchListingMap = new Map(
      (matchListingsRes.data ?? []).map((item) => [item.id, item]),
    );
    const matchRequestMap = new Map(
      (matchRequestsRes.data ?? []).map((item) => [item.id, item]),
    );
    const counterpartMap = new Map(
      (counterpartProfilesRes.data ?? []).map((item) => [item.id, item]),
    );

    const enrichedMatches: LinkOverview["matches"] = allMatches.map((row) => {
      const role = row.requester_id === userId ? ("requester" as const) : ("provider" as const);
      const counterpartId = role === "requester" ? row.provider_id : row.requester_id;
      const listingInfo = matchListingMap.get(row.listing_id);
      const requestInfo = matchRequestMap.get(row.request_id);
      const counterpart = counterpartMap.get(counterpartId);

      const locationParts = [
        counterpart?.village,
        counterpart?.district || requestInfo?.district,
        counterpart?.state || requestInfo?.state,
      ].filter((p, idx, arr): p is string => Boolean(p && p.trim()) && arr.indexOf(p) === idx);

      const contactUnlocked = ["accepted", "scheduled", "in_progress", "completed"].includes(
        row.status,
      );

      return {
        id: row.id,
        request_id: row.request_id,
        listing_id: row.listing_id,
        status: row.status as MatchStatus,
        role,
        listing_name: listingInfo?.name ?? null,
        category: ((listingInfo?.category ?? requestInfo?.category ?? "machine") as LinkCategory),
        resource_type: listingInfo?.resource_type ?? requestInfo?.resource_type ?? "",
        needed_date: requestInfo?.needed_date ?? null,
        request_note: requestInfo?.note ?? null,
        counterpart_name: counterpart?.full_name?.trim() || null,
        counterpart_location: locationParts.slice(0, 2).join(", ") || null,
        counterpart_phone: contactUnlocked ? counterpart?.phone ?? null : null,
        created_at: row.created_at,
      };
    });

    return {
      profile: rawProfile
        ? {
            ...rawProfile,
            phone_verified: Boolean(rawProfile.phone_verified || hasValidSavedPhone),
          }
        : null,

      requests:
        (requestsRes.data ?? []) as unknown as LinkRequest[],

      listings: withPhotos,

      discoverListings: sharedListings,

      matches: enrichedMatches,

      clusters:
        (clustersRes.data ?? []) as LinkOverview["clusters"],
    };
  });

export const createLinkRequest = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    requestSchema.parse(data),
  )
  .handler(async ({ data, context }) => {
    validateCategoryType(data.category, data.resource_type);
    if (
      isUnsafeResourceText(
        data.resource_type,
        data.note,
        data.custom_text,
      )
    ) {
      throw new Error(
        "Mitra Link cannot coordinate chemicals, fuel or medicines.",
      );
    }

    const { custom_text, ...requestPayload } = data;
    let finalCategory: LinkCategory = requestPayload.category;
    let finalResourceType = requestPayload.resource_type;
    let finalNote = requestPayload.note ?? null;

    if (custom_text && custom_text.trim().length > 0) {
      const understood = await understandCustomLinkIntent({
        rawText: custom_text,
        fallbackCategory: finalCategory,
        fallbackResourceType: finalResourceType,
      });
      finalCategory = understood.category;
      finalResourceType = understood.resourceType;
      finalNote = packSmartText({
        title: understood.title,
        visibleText: requestPayload.note,
        keywords: understood.keywords,
        maxLength: 400,
      });
    }

    const { data: row, error } = await context.supabase
      .from("link_requests")
      .insert({
        ...requestPayload,
        category: finalCategory,
        resource_type: finalResourceType,
        note: finalNote,
        requester_id: context.userId,
      } as never)
      .select("id")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return {
      id: (row as { id: string }).id,
    };
  });

export const createLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    listingSchema.parse(data),
  )
  .handler(async ({ data, context }) => {
    validateCategoryType(data.category, data.resource_type);
    if (
      isUnsafeResourceText(
        data.resource_type,
        data.name,
        data.description,
        data.terms,
        data.custom_text,
      )
    ) {
      throw new Error(
        "Mitra Link cannot coordinate chemicals, fuel or medicines.",
      );
    }

    const { data: profile, error: profileError } = await context.supabase
      .from("profiles")
      .select("phone, phone_verified")
      .eq("id", context.userId)
      .maybeSingle();

    if (profileError) throw new Error(`Could not verify your profile: ${profileError.message}`);
    const validPhoneCheck = profile?.phone
      ? validateIndianMobileNumber(profile.phone)
      : { valid: false as const };
    const hasVerifiedOrValidPhone = Boolean(profile?.phone_verified || validPhoneCheck.valid);

    if (!hasVerifiedOrValidPhone) {
      throw new Error(
        "Add your mobile number in Profile before listing a machine or resource.",
      );
    }

    // Keep phone_verified synced for farmers who saved a valid mobile number earlier
    if (!profile?.phone_verified && validPhoneCheck.valid) {
      await context.supabase
        .from("profiles")
        .update({
          phone: validPhoneCheck.normalized,
          phone_verified: true,
          phone_verified_at: new Date().toISOString(),
        } as never)
        .eq("id", context.userId);
    }

    if (
      data.pricing_model !== "free" &&
      data.pricing_model !== "negotiable" &&
      data.price == null
    ) {
      throw new Error(
        "State the price you charge, or choose Free / Negotiable.",
      );
    }

    await validateListingPhotos(context.supabase, context.userId, data.photos);
    const window = listingWindow(data.available_from, data.available_to);

    const { custom_text, ...listingPayload } = data;
    let finalCategory: LinkCategory = listingPayload.category;
    let finalResourceType = listingPayload.resource_type;
    let finalName = listingPayload.name;
    let finalDescription = listingPayload.description ?? null;

    if (custom_text && custom_text.trim().length > 0) {
      const understood = await understandCustomLinkIntent({
        rawText: custom_text,
        fallbackCategory: finalCategory,
        fallbackResourceType: finalResourceType,
      });
      finalCategory = understood.category;
      finalResourceType = understood.resourceType;
      if (
        finalName.trim().toLowerCase() === custom_text.trim().toLowerCase() ||
        finalName.trim().length < 2
      ) {
        finalName = understood.title.slice(0, 90);
      }
      finalDescription = packSmartText({
        visibleText: listingPayload.description,
        keywords: understood.keywords,
        maxLength: 600,
      });
    }

    const { data: row, error } = await context.supabase
      .from("link_listings")
      .insert({
        ...listingPayload,
        category: finalCategory,
        resource_type: finalResourceType,
        name: finalName,
        description: finalDescription,
        ...window,
        owner_id: context.userId,
      } as never)
      .select("id")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return {
      id: (row as { id: string }).id,
    };
  });

/**
 * Update an existing I HAVE listing.
 *
 * Only the owner of the listing can update it.
 */
export const updateLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    listingUpdateSchema.parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (
      isUnsafeResourceText(
        data.resource_type,
        data.name,
        data.description,
        data.terms,
      )
    ) {
      throw new Error(
        "Mitra Link cannot coordinate chemicals, fuel or medicines.",
      );
    }

    if (
      data.pricing_model !== "free" &&
      data.pricing_model !== "negotiable" &&
      data.price == null
    ) {
      throw new Error(
        "State the price you charge, or choose Free / Negotiable.",
      );
    }

    const { data: existing, error: existingError } =
      await supabaseAdmin
        .from("link_listings")
        .select("id, owner_id")
        .eq("id", data.listingId)
        .maybeSingle();

    if (existingError) {
      throw new Error(existingError.message);
    }

    if (!existing) {
      throw new Error(
        "This listing no longer exists.",
      );
    }

    if (
      (existing as { owner_id: string }).owner_id !==
      userId
    ) {
      throw new Error(
        "You can only edit your own Mitra Link listings.",
      );
    }

    const {
      listingId,
      custom_text: _customText,
      ...updateData
    } = data;
    await validateListingPhotos(supabase, userId, data.photos);
    const window = listingWindow(data.available_from, data.available_to);

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({ ...updateData, ...window } as never)
      .eq("id", listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true,
      id: listingId,
    };
  });

/**
 * Pause a listing.
 *
 * Pausing keeps the listing and its history but removes it
 * from active matching until the owner resumes it.
 */
export const pauseLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      listingId: z.string().uuid(),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: listing, error: lookupError } =
      await supabaseAdmin
        .from("link_listings")
        .select("id, owner_id, status")
        .eq("id", data.listingId)
        .maybeSingle();

    if (lookupError) {
      throw new Error(lookupError.message);
    }

    if (!listing) {
      throw new Error(
        "This listing no longer exists.",
      );
    }

    if (
      (listing as { owner_id: string }).owner_id !==
      userId
    ) {
      throw new Error(
        "You can only manage your own listings.",
      );
    }

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({
        status: "unavailable",
      } as never)
      .eq("id", data.listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true,
      id: data.listingId,
      status: "unavailable" as const,
    };
  });

/**
 * Resume a paused listing.
 */
export const resumeLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      listingId: z.string().uuid(),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: listing, error: lookupError } =
      await supabaseAdmin
        .from("link_listings")
        .select(
          "id, owner_id, status, available_from, available_to",
        )
        .eq("id", data.listingId)
        .maybeSingle();

    if (lookupError) {
      throw new Error(lookupError.message);
    }

    if (!listing) {
      throw new Error(
        "This listing no longer exists.",
      );
    }

    if (
      (listing as { owner_id: string }).owner_id !==
      userId
    ) {
      throw new Error(
        "You can only manage your own listings.",
      );
    }

    const listingData = listing as {
      status: string;
      available_to: string;
    };

    if (
      listingData.available_to &&
      new Date(listingData.available_to).getTime() <
        Date.now()
    ) {
      throw new Error(
        "This listing has expired. Extend its availability before resuming it.",
      );
    }

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({
        status: "available",
      } as never)
      .eq("id", data.listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true,
      id: data.listingId,
      status: "available" as const,
    };
  });

/**
 * Extend the availability period of a listing.
 *
 * This is intentionally separate from the full edit function
 * so the UI can offer a quick "Extend" action.
 */
export const extendLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      listingId: z.string().uuid(),
      availableTo: z.string().min(8),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: listing, error: lookupError } =
      await supabaseAdmin
        .from("link_listings")
        .select(
          "id, owner_id, available_from, available_to",
        )
        .eq("id", data.listingId)
        .maybeSingle();

    if (lookupError) {
      throw new Error(lookupError.message);
    }

    if (!listing) {
      throw new Error(
        "This listing no longer exists.",
      );
    }

    if (
      (listing as { owner_id: string }).owner_id !==
      userId
    ) {
      throw new Error(
        "You can only manage your own listings.",
      );
    }

    const current = listing as {
      available_from: string;
      available_to: string;
    };

    const newEnd = new Date(
      normalizeListingDate(data.availableTo, true),
    ).getTime();

    const start = new Date(
      current.available_from,
    ).getTime();

    if (!Number.isFinite(newEnd)) {
      throw new Error(
        "Enter a valid availability end date.",
      );
    }

    if (newEnd < start) {
      throw new Error(
        "Availability end date cannot be before the start date.",
      );
    }

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({
        available_to: normalizeListingDate(data.availableTo, true),
        status: "available",
      } as never)
      .eq("id", data.listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true,
      id: data.listingId,
      available_to: normalizeListingDate(data.availableTo, true),
      status: "available" as const,
    };
  });

/**
 * Remove a listing from Mitra Link.
 *
 * This is intentionally implemented as a soft removal instead
 * of physically deleting the row. That protects match/request
 * history and avoids breaking foreign-key relationships.
 */
export const removeLinkListing = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      listingId: z.string().uuid(),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: listing, error: lookupError } =
      await supabaseAdmin
        .from("link_listings")
        .select("id, owner_id")
        .eq("id", data.listingId)
        .maybeSingle();

    if (lookupError) {
      throw new Error(lookupError.message);
    }

    if (!listing) {
      throw new Error(
        "This listing has already been removed.",
      );
    }

    if (
      (listing as { owner_id: string }).owner_id !==
      userId
    ) {
      throw new Error(
        "You can only remove your own listings.",
      );
    }

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({
        status: "removed",
      } as never)
      .eq("id", data.listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return {
      ok: true,
      id: data.listingId,
      status: "removed" as const,
    };
  });

export const getRequestMatches = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      requestId: z.string().uuid(),
    }).parse(data),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      request: LinkRequest;
      candidates: LinkMatchCandidate[];
    } | null> =>
      buildMatches(
        context.supabase,
        data.requestId,
      ),
  );

export const createMatchRequest = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        listingId: z.string().uuid(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: request, error: requestError } = await supabase
      .from("link_requests")
      .select("id, requester_id, status")
      .eq("id", data.requestId)
      .maybeSingle();
    if (requestError) throw new Error(requestError.message);
    if (!request || request.requester_id !== userId) {
      throw new Error("You can only request a match for your own request.");
    }
    if (!["searching", "match_found", "provider_contacted"].includes(request.status)) {
      throw new Error("This request is no longer accepting match requests.");
    }

    const { data: listing, error: listingError } = await supabaseAdmin
      .from("link_listings")
      .select("owner_id, status")
      .eq("id", data.listingId)
      .maybeSingle();

    if (listingError) throw new Error(listingError.message);
    if (!listing) {
      throw new Error(
        "This listing is no longer available.",
      );
    }

    const listingData = listing as {
      owner_id: string;
      status: string;
    };

    if (listingData.owner_id === userId) {
      throw new Error("You cannot request a match for your own resource.");
    }

    if (!["available", "reserved", "needs_confirmation"].includes(listingData.status)) {
      throw new Error(
        "This listing is not currently available.",
      );
    }

    // Idempotent check: return existing match if already requested for this listing
    const { data: existingMatch } = await supabaseAdmin
      .from("link_matches")
      .select("id")
      .eq("request_id", data.requestId)
      .eq("listing_id", data.listingId)
      .maybeSingle();

    if (existingMatch) {
      return { id: (existingMatch as { id: string }).id };
    }

    const { data: row, error } = await supabaseAdmin
      .from("link_matches")
      .insert({
        request_id: data.requestId,
        listing_id: data.listingId,
        requester_id: userId,
        provider_id: listingData.owner_id,
        status: "requested",
      } as never)
      .select("id")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const { error: requestUpdateError } = await supabaseAdmin
      .from("link_requests")
      .update({
        status: "provider_contacted",
      } as never)
      .eq("id", data.requestId);
    if (requestUpdateError) throw new Error(requestUpdateError.message);

    return {
      id: (row as { id: string }).id,
    };
  });

export const updateMatchStatus = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        matchId: z.string().uuid(),
        status: z.enum([
          "accepted",
          "rejected",
          "declined",
          "scheduled",
          "in_progress",
          "completed",
          "cancelled",
        ]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error: lookupError } = await supabaseAdmin
      .from("link_matches")
      .select("id, request_id, requester_id, provider_id, status")
      .eq("id", data.matchId)
      .maybeSingle();

    if (lookupError) {
      throw new Error(lookupError.message);
    }

    if (!match) {
      throw new Error("This match no longer exists.");
    }

    const matchData = match as {
      request_id: string;
      requester_id: string;
      provider_id: string;
      status: string;
    };

    if (matchData.requester_id !== userId && matchData.provider_id !== userId) {
      throw new Error("You are not allowed to update this match.");
    }

    // DB CHECK constraint uses 'rejected' for declined matches
    const dbStatus = data.status === "declined" ? "rejected" : data.status;

    if (
      (dbStatus === "accepted" || dbStatus === "rejected") &&
      matchData.provider_id !== userId
    ) {
      throw new Error("Only the resource owner can accept or decline this request.");
    }

    const { error } = await supabaseAdmin
      .from("link_matches")
      .update({ status: dbStatus } as never)
      .eq("id", data.matchId);

    if (error) {
      throw new Error(error.message);
    }

    // Keep linked request status cleanly synchronized
    if (dbStatus === "accepted") {
      await supabaseAdmin
        .from("link_requests")
        .update({ status: "confirmed" } as never)
        .eq("id", matchData.request_id);
    } else if (dbStatus === "rejected") {
      await supabaseAdmin
        .from("link_requests")
        .update({ status: "searching" } as never)
        .eq("id", matchData.request_id);
    } else if (dbStatus === "completed") {
      await supabaseAdmin
        .from("link_requests")
        .update({ status: "completed" } as never)
        .eq("id", matchData.request_id);
    }

    return {
      ok: true,
      id: data.matchId,
      status: dbStatus,
    };
  });

/**
 * Reveals the other party's mobile number inside an accepted match
 * (requester gets provider's phone; provider gets requester's phone).
 */
export const getMatchContact = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        matchId: z.string().uuid(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error: matchError } = await supabaseAdmin
      .from("link_matches")
      .select("id, requester_id, provider_id, status")
      .eq("id", data.matchId)
      .maybeSingle();

    if (matchError) throw new Error(matchError.message);
    if (!match) return null;

    const matchRow = match as {
      requester_id: string;
      provider_id: string;
      status: string;
    };

    if (matchRow.requester_id !== userId && matchRow.provider_id !== userId) {
      throw new Error("You are not allowed to view this contact.");
    }

    if (!["accepted", "scheduled", "in_progress", "completed"].includes(matchRow.status)) {
      return null;
    }

    const counterpartId =
      matchRow.requester_id === userId ? matchRow.provider_id : matchRow.requester_id;

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("full_name, phone, phone_verified")
      .eq("id", counterpartId)
      .maybeSingle();

    if (profileError) throw new Error(profileError.message);
    if (!profile) return null;

    return {
      full_name: profile.full_name ?? null,
      phone: profile.phone ?? null,
      phone_verified: Boolean(profile.phone_verified || profile.phone),
    };
  });