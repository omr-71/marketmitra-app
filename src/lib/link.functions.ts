import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  buildMatches,
  isSameTalukaListing,
  normalizeAreaName,
  ownerPhotoPaths,
  resolveProfileTaluka,
  signPhotos,
  understandCustomLinkIntent,
  type ProfileAreaRow,
} from "./link.server";
import {
  isUnsafeResourceText,
  MACHINE_TYPES,
  packSmartText,
  RESOURCE_TYPES,
  typeLabel,
  type LinkCategory,
  type LinkListing,
  type LinkMatchCandidate,
  type LinkRequest,
  type MatchStatus,
} from "./link-types";
import {
  isLiveTripEligibleStatus,
  parseTripStateFromReason,
  serializeTripStateToReason,
  type LinkTripMeta,
  type LinkTripPhase,
} from "./link-trip";
import { buildAuthorizedTripMeta } from "./link-trip.server";
import type { PricingModel } from "./link-types";
import { validateIndianMobileNumber } from "./phone-validation";

function formatShortDateForNotif(isoDate: string | null | undefined): string {
  if (!isoDate) return "upcoming date";
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (!Number.isFinite(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

async function insertLinkNotification(
  supabaseAdmin: SupabaseClient<Database>,
  input: {
    user_id: string;
    type: "new_request" | "request_accepted" | "request_declined";
    title: string;
    body: string;
    request_id: string | null;
  },
) {
  try {
    await supabaseAdmin
      .from("link_notifications" as never)
      .insert({
        user_id: input.user_id,
        type: input.type,
        title: input.title,
        body: input.body,
        request_id: input.request_id,
        is_read: false,
      } as never);
  } catch {
    // Gracefully skip if link_notifications migration has not been applied yet
  }

  // Reuse MarketMitra's existing FCM + Web Push notification dispatcher
  try {
    const { dispatchNotificationUnchecked } = await import("./notification.server");
    const targetUrl = input.request_id
      ? `/link?tab=activity&matchId=${encodeURIComponent(input.request_id)}`
      : "/link?tab=activity";
    await dispatchNotificationUnchecked({
      category: "general",
      title: input.title.slice(0, 120),
      body: input.body.slice(0, 500),
      url: targetUrl,
      userId: input.user_id,
      dedupeKey: `mitra-link:${input.type}:${input.request_id ?? "none"}:${Date.now()}`,
    });
  } catch {
    // Never fail Mitra Link actions if push credentials or device tokens are absent
  }
}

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
  photos: listingSchema.shape.photos.optional(),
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
  existingRequestStatus: MatchStatus | null;
};

export type LinkNotification = {
  id: string;
  user_id: string;
  type: "new_request" | "request_accepted" | "request_declined";
  title: string;
  body: string;
  request_id: string | null;
  is_read: boolean;
  created_at: string;
};

export type LinkOverview = {
  profile: {
    full_name: string | null;
    phone: string | null;
    phone_verified: boolean;
    taluka: string | null;
    village: string | null;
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
    /** Strictly non-null ONLY for accepted / scheduled / in_progress matches. */
    trip?: LinkTripMeta | null;
  }[];

  notifications: LinkNotification[];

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
      notificationsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("*")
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
        .limit(80),

      supabaseAdmin
        .from("link_matches")
        .select("id, request_id, listing_id, status, requester_id, provider_id, reason, created_at")
        .or(`requester_id.eq.${userId},provider_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(30),

      supabase.rpc("link_cluster_opportunities", {}),

      supabaseAdmin
        .from("link_notifications" as never)
        .select("id, user_id, type, title, body, request_id, is_read, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(25),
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

    const viewerProfileRow = (profileRes.data as unknown as ProfileAreaRow | null) ?? null;
    const listings = (listingsRes.data ?? []) as unknown as LinkListing[];
    const discoverListings = (discoverListingsRes.data ?? []) as unknown as LinkListing[];
    const providerIds = [...new Set(discoverListings.map((listing) => listing.owner_id))];

    const ownerProfilesMap = new Map<string, ProfileAreaRow>();
    if (providerIds.length > 0) {
      const { data: ownerRows, error: ownerErr } = await supabaseAdmin
        .from("profiles")
        .select("*")
        .in("id", providerIds);
      if (ownerErr) {
        throw new Error(`Could not load provider profiles: ${ownerErr.message}`);
      }
      for (const row of (ownerRows ?? []) as unknown as ProfileAreaRow[]) {
        ownerProfilesMap.set(row.id, row);
      }
    }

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

    // Track current user's active request status per listing (to prevent duplicate requests)
    type RawMatchRow = {
      id: string;
      request_id: string;
      listing_id: string;
      status: string;
      requester_id: string;
      provider_id: string;
      reason?: string | null;
      created_at: string;
    };

    const rawMatches = (matchesRes.data ?? []) as unknown as RawMatchRow[];
    const myRequestStatusByListing = new Map<string, MatchStatus>();
    for (const m of rawMatches) {
      if (m.requester_id !== userId) continue;
      if (["requested", "accepted", "scheduled", "in_progress"].includes(m.status)) {
        if (!myRequestStatusByListing.has(m.listing_id)) {
          myRequestStatusByListing.set(m.listing_id, m.status as MatchStatus);
        }
      }
    }

    // Silently filter Nearby listings strictly to the viewer's exact same taluka, excluding own listings
    const sameTalukaDiscover = discoverListings.filter((listing) => {
      if (listing.owner_id === userId) return false;
      const owner = ownerProfilesMap.get(listing.owner_id);
      const ownerEligible = Boolean(
        owner?.phone_verified ||
          (owner?.phone && validateIndianMobileNumber(owner.phone).valid),
      );
      if (!ownerEligible) return false;

      return isSameTalukaListing({
        viewerProfile: viewerProfileRow,
        ownerProfile: owner,
        listingServiceArea: listing.service_area,
        listingDistrict: listing.district,
      });
    });

    const sharedListings: LinkDiscoveryListing[] = await Promise.all(
      sameTalukaDiscover.map(async (listing) => {
        const owner = ownerProfilesMap.get(listing.owner_id);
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
          providerName: owner?.full_name?.trim() || null,
          providerVerified: true as const,
          photoUrls: await signPhotos(
            supabaseAdmin,
            ownerPhotoPaths(owner_id, photos ?? []),
          ),
          existingRequestStatus: myRequestStatusByListing.get(listing.id) ?? null,
        };
      }),
    );

    const hasValidSavedPhone = Boolean(
      viewerProfileRow?.phone && validateIndianMobileNumber(viewerProfileRow.phone).valid,
    );

    // Enrich matches for BOTH requester and provider with listing, request, and counterpart profile
    const ownedListingIds = listings.map((l) => l.id);

    let allMatches = rawMatches;
    if (ownedListingIds.length > 0) {
      const { data: ownerListingMatches } = await supabaseAdmin
        .from("link_matches")
        .select("id, request_id, listing_id, status, requester_id, provider_id, reason, created_at")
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
    // Strict privacy gate: only load coordinates for accepted/active matches
    const eligibleMatchListingIds = [
      ...new Set(
        allMatches
          .filter((m) => isLiveTripEligibleStatus(m.status))
          .map((m) => m.listing_id),
      ),
    ];
    const eligibleMatchRequestIds = [
      ...new Set(
        allMatches
          .filter((m) => isLiveTripEligibleStatus(m.status))
          .map((m) => m.request_id),
      ),
    ];
    const counterpartIds = [
      ...new Set(
        allMatches.map((m) => (m.requester_id === userId ? m.provider_id : m.requester_id)),
      ),
    ];

    const [
      matchListingsRes,
      matchRequestsRes,
      counterpartProfilesRes,
      eligibleListingCoordsRes,
      eligibleRequestCoordsRes,
    ] = await Promise.all([
      matchListingIds.length > 0
        ? supabaseAdmin
            .from("link_listings")
            .select("id, name, category, resource_type")
            .in("id", matchListingIds)
        : Promise.resolve({
            data: [] as { id: string; name: string; category: string; resource_type: string }[],
          }),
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
      eligibleMatchListingIds.length > 0
        ? supabaseAdmin
            .from("link_listings")
            .select("id, latitude, longitude, pricing_model, price")
            .in("id", eligibleMatchListingIds)
        : Promise.resolve({
            data: [] as {
              id: string;
              latitude: number | null;
              longitude: number | null;
              pricing_model: string;
              price: number | null;
            }[],
          }),
      eligibleMatchRequestIds.length > 0
        ? supabaseAdmin
            .from("link_requests")
            .select("id, latitude, longitude")
            .in("id", eligibleMatchRequestIds)
        : Promise.resolve({
            data: [] as { id: string; latitude: number | null; longitude: number | null }[],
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
    const eligibleListingInfoMap = new Map(
      (eligibleListingCoordsRes.data ?? []).map((item) => [
        item.id,
        {
          coords:
            item.latitude != null && item.longitude != null
              ? { lat: item.latitude, lng: item.longitude }
              : null,
          pricingModel: (item.pricing_model as PricingModel | null) ?? null,
          price: item.price ?? null,
        },
      ]),
    );
    const eligibleRequestCoordsMap = new Map(
      (eligibleRequestCoordsRes.data ?? []).map((item) => [
        item.id,
        item.latitude != null && item.longitude != null
          ? { lat: item.latitude, lng: item.longitude }
          : null,
      ]),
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

      // Privacy handshake:
      // - Provider (owner) sees the requester's phone on Incoming / Accepted requests.
      // - Requester sees the owner's phone ONLY when status is accepted / scheduled / in_progress / completed.
      const ownerPhoneUnlockedForRequester = [
        "accepted",
        "scheduled",
        "in_progress",
        "completed",
      ].includes(row.status);
      const revealPhone =
        role === "provider"
          ? row.status !== "rejected" && row.status !== "cancelled"
          : ownerPhoneUnlockedForRequester;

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
        counterpart_phone: revealPhone ? counterpart?.phone ?? null : null,
        created_at: row.created_at,
        trip: (() => {
          const listingMeta = eligibleListingInfoMap.get(row.listing_id);
          return buildAuthorizedTripMeta({
            matchId: row.id,
            createdAt: row.created_at,
            matchStatus: row.status,
            reason: row.reason ?? null,
            requestCoords: eligibleRequestCoordsMap.get(row.request_id) ?? null,
            listingCoords: listingMeta?.coords ?? null,
            pricingModel: listingMeta?.pricingModel ?? null,
            price: listingMeta?.price ?? null,
            areaHint: locationParts.slice(0, 2).join(", ") || null,
          });
        })(),
      };
    });

    // Silently filter clusters strictly to the viewer's district/taluka
    const viewerDistrictNorm = normalizeAreaName(viewerProfileRow?.district);
    const viewerTalukaNorm = resolveProfileTaluka(viewerProfileRow);
    const filteredClusters = ((clustersRes.data ?? []) as LinkOverview["clusters"]).filter(
      (cluster) => {
        if (!viewerDistrictNorm && !viewerTalukaNorm) return false;
        const cDist = normalizeAreaName(cluster.district);
        if (viewerDistrictNorm && cDist) return cDist === viewerDistrictNorm;
        return false;
      },
    );

    // Read real persisted notifications (fallback cleanly to [] if table not migrated yet)
    const persistedNotifications: LinkNotification[] = !notificationsRes.error
      ? ((notificationsRes.data ?? []) as unknown as LinkNotification[])
      : enrichedMatches
          .filter(
            (m) =>
              (m.role === "provider" && m.status === "requested") ||
              (m.role === "requester" && (m.status === "accepted" || m.status === "rejected")),
          )
          .slice(0, 12)
          .map((m) => {
            const itemTitle = m.listing_name ?? typeLabel(m.resource_type, "en");
            if (m.role === "provider" && m.status === "requested") {
              return {
                id: `synth-${m.id}`,
                user_id: userId,
                type: "new_request" as const,
                title: `New Request for your ${itemTitle}`,
                body: `${m.counterpart_name || "A nearby farmer"} requested your ${itemTitle} for ${formatShortDateForNotif(m.needed_date)}. Tap to Accept or Decline.`,
                request_id: m.id,
                is_read: false,
                created_at: m.created_at,
              };
            }
            if (m.status === "accepted") {
              return {
                id: `synth-${m.id}`,
                user_id: userId,
                type: "request_accepted" as const,
                title: "Request Accepted!",
                body: `${m.counterpart_name || "The owner"} accepted your ${itemTitle} request. Tap to Call or WhatsApp.`,
                request_id: m.id,
                is_read: false,
                created_at: m.created_at,
              };
            }
            return {
              id: `synth-${m.id}`,
              user_id: userId,
              type: "request_declined" as const,
              title: "Request Declined",
              body: `Your ${itemTitle} request wasn't accepted. Check other nearby options.`,
              request_id: m.id,
              is_read: true,
              created_at: m.created_at,
            };
          });

    return {
      profile: viewerProfileRow
        ? {
            full_name: viewerProfileRow.full_name ?? null,
            phone: viewerProfileRow.phone ?? null,
            phone_verified: Boolean(viewerProfileRow.phone_verified || hasValidSavedPhone),
            taluka: viewerProfileRow.taluka ?? null,
            village: viewerProfileRow.village ?? null,
            state: viewerProfileRow.state ?? null,
            district: viewerProfileRow.district ?? null,
          }
        : null,

      requests: (requestsRes.data ?? []) as unknown as LinkRequest[],

      listings: withPhotos,

      discoverListings: sharedListings,

      matches: enrichedMatches,

      notifications: persistedNotifications,

      clusters: filteredClusters,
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

    const createdId = (row as { id: string }).id;
    const instantMatches = await buildMatches(context.supabase, createdId).catch(() => null);

    return {
      id: createdId,
      matches: instantMatches,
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
      photos,
      ...updateData
    } = data;
    if (photos !== undefined) {
      await validateListingPhotos(supabase, userId, photos);
    }
    const window = listingWindow(data.available_from, data.available_to);

    const { error } = await supabaseAdmin
      .from("link_listings")
      .update({
        ...updateData,
        ...(photos !== undefined ? { photos } : {}),
        ...window,
      } as never)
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
 * Permanently delete a listing from Mitra Link with full cascade privacy wipe.
 *
 * Deletes all associated `link_matches` (connection requests), related
 * `link_notifications`, orphaned direct `link_requests`, and the listing itself
 * so the owner's name and phone number are immediately wiped from every
 * requester's view.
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
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: listing, error: lookupError } =
      await supabaseAdmin
        .from("link_listings")
        .select("id, owner_id, photos")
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

    const listingRow = listing as {
      id: string;
      owner_id: string;
      photos?: string[] | null;
    };

    if (listingRow.owner_id !== userId) {
      throw new Error(
        "You can only remove your own listings.",
      );
    }

    // 1. Find all connection requests (link_matches) attached to this listing
    const { data: attachedMatches } = await supabaseAdmin
      .from("link_matches")
      .select("id, request_id")
      .eq("listing_id", data.listingId);

    const matchIds = (attachedMatches ?? [])
      .map((m) => (m as { id: string }).id)
      .filter(Boolean);
    const linkedRequestIds = Array.from(
      new Set(
        (attachedMatches ?? [])
          .map((m) => (m as { request_id: string | null }).request_id)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    // 2. Delete all notifications tied to those matches
    if (matchIds.length > 0) {
      try {
        await supabaseAdmin
          .from("link_notifications" as never)
          .delete()
          .in("request_id", matchIds);
      } catch {
        // Ignore if link_notifications table is not migrated yet
      }

      // 3. Hard-delete all matches for this listing (fires Realtime DELETE for all requesters)
      await supabaseAdmin
        .from("link_matches")
        .delete()
        .eq("listing_id", data.listingId);
    }

    // 4. Clean up orphaned direct/confirmed link_requests so zero ghost cards reappear
    if (linkedRequestIds.length > 0) {
      const { data: remainingMatches } = await supabaseAdmin
        .from("link_matches")
        .select("request_id")
        .in("request_id", linkedRequestIds);

      const stillMatchedRequestIds = new Set(
        (remainingMatches ?? []).map((m) => (m as { request_id: string }).request_id),
      );
      const orphanedRequestIds = linkedRequestIds.filter(
        (reqId) => !stillMatchedRequestIds.has(reqId),
      );

      if (orphanedRequestIds.length > 0) {
        await supabaseAdmin
          .from("link_requests")
          .delete()
          .in("id", orphanedRequestIds)
          .in("status", ["provider_contacted", "confirmed", "completed"]);
      }
    }

    // 5. Hard-delete the listing itself (fires Realtime DELETE for all Nearby viewers)
    const { error } = await supabaseAdmin
      .from("link_listings")
      .delete()
      .eq("id", data.listingId)
      .eq("owner_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    // 6. Best-effort cleanup of listing photos in Storage
    const paths = ownerPhotoPaths(userId, listingRow.photos ?? []);
    if (paths.length > 0) {
      try {
        await supabaseAdmin.storage.from("link-photos").remove(paths);
      } catch {
        // Non-fatal storage cleanup
      }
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
      .select("id, requester_id, status, needed_date")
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
      .select("owner_id, status, name, resource_type")
      .eq("id", data.listingId)
      .maybeSingle();

    if (listingError) throw new Error(listingError.message);
    if (!listing) {
      throw new Error("This listing is no longer available.");
    }

    const listingData = listing as {
      owner_id: string;
      status: string;
      name: string;
      resource_type: string;
    };

    if (listingData.owner_id === userId) {
      throw new Error("You cannot request your own listing.");
    }

    if (!["available", "reserved", "needs_confirmation"].includes(listingData.status)) {
      throw new Error("This listing is not currently available.");
    }

    // Prevent duplicate pending requests to the same listing by the same user
    const { data: existingPending } = await supabaseAdmin
      .from("link_matches")
      .select("id")
      .eq("requester_id", userId)
      .eq("listing_id", data.listingId)
      .eq("status", "requested")
      .maybeSingle();

    if (existingPending) {
      return { id: (existingPending as { id: string }).id, alreadyRequested: true };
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

    const matchId = (row as { id: string }).id;

    await supabaseAdmin
      .from("link_requests")
      .update({ status: "provider_contacted" } as never)
      .eq("id", data.requestId);

    // Notify the listing owner in real time
    const { data: requesterProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();

    const itemName = listingData.name || typeLabel(listingData.resource_type, "en");
    const requesterName = requesterProfile?.full_name?.trim() || "A nearby farmer";
    const dateText = formatShortDateForNotif(request.needed_date);

    await insertLinkNotification(supabaseAdmin, {
      user_id: listingData.owner_id,
      type: "new_request",
      title: "New Mitra Link Request",
      body: `${requesterName} requested your ${itemName} for ${dateText}. Tap to Accept or Decline.`,
      request_id: matchId,
    });

    return {
      id: matchId,
      alreadyRequested: false,
    };
  });

/**
 * Atomic 1-step "Send Request" from a Nearby listing card:
 * creates the link_requests row + pending link_matches handshake + notifies the owner.
 */
export const sendDirectListingRequest = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        listingId: z.string().uuid(),
        neededDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string().trim().max(400).optional().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (isUnsafeResourceText(data.note)) {
      throw new Error("Mitra Link cannot coordinate chemicals, fuel or medicines.");
    }

    const { data: listing, error: listingErr } = await supabaseAdmin
      .from("link_listings")
      .select("id, owner_id, category, resource_type, name, status, state, district")
      .eq("id", data.listingId)
      .maybeSingle();

    if (listingErr) throw new Error(listingErr.message);
    if (!listing) throw new Error("This listing is no longer available.");

    const listingData = listing as {
      id: string;
      owner_id: string;
      category: LinkCategory;
      resource_type: string;
      name: string;
      status: string;
      state: string | null;
      district: string | null;
    };

    if (listingData.owner_id === userId) {
      throw new Error("You cannot request your own listing.");
    }

    if (!["available", "reserved", "needs_confirmation"].includes(listingData.status)) {
      throw new Error("This listing is not currently available.");
    }

    // Prevent duplicate pending requests to the same listing by the same user
    const { data: existingPending } = await supabaseAdmin
      .from("link_matches")
      .select("id, request_id")
      .eq("requester_id", userId)
      .eq("listing_id", listingData.id)
      .eq("status", "requested")
      .maybeSingle();

    if (existingPending) {
      return {
        matchId: (existingPending as { id: string }).id,
        requestId: (existingPending as { request_id: string }).request_id,
        alreadyRequested: true,
      };
    }

    const { data: requesterProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name, state, district")
      .eq("id", userId)
      .maybeSingle();

    const { data: reqRow, error: reqErr } = await supabaseAdmin
      .from("link_requests")
      .insert({
        requester_id: userId,
        category: listingData.category,
        resource_type: listingData.resource_type,
        needed_date: data.neededDate,
        note: data.note?.trim() || null,
        state: requesterProfile?.state ?? listingData.state ?? null,
        district: requesterProfile?.district ?? listingData.district ?? null,
        budget_mode: "none",
        status: "provider_contacted",
      } as never)
      .select("id")
      .single();

    if (reqErr) throw new Error(reqErr.message);
    const requestId = (reqRow as { id: string }).id;

    const { data: matchRow, error: matchErr } = await supabaseAdmin
      .from("link_matches")
      .insert({
        request_id: requestId,
        listing_id: listingData.id,
        requester_id: userId,
        provider_id: listingData.owner_id,
        status: "requested",
      } as never)
      .select("id")
      .single();

    if (matchErr) throw new Error(matchErr.message);
    const matchId = (matchRow as { id: string }).id;

    const itemName = listingData.name || typeLabel(listingData.resource_type, "en");
    const requesterName = requesterProfile?.full_name?.trim() || "A nearby farmer";
    const dateText = formatShortDateForNotif(data.neededDate);

    await insertLinkNotification(supabaseAdmin, {
      user_id: listingData.owner_id,
      type: "new_request",
      title: "New Mitra Link Request",
      body: `${requesterName} requested your ${itemName} for ${dateText}. Tap to Accept or Decline.`,
      request_id: matchId,
    });

    return {
      matchId,
      requestId,
      alreadyRequested: false,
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
      .select("id, request_id, listing_id, requester_id, provider_id, status, reason")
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
      listing_id: string;
      requester_id: string;
      provider_id: string;
      status: string;
      reason?: string | null;
    };

    if (matchData.requester_id !== userId && matchData.provider_id !== userId) {
      throw new Error("You are not allowed to update this match.");
    }

    const dbStatus = data.status === "declined" ? "rejected" : data.status;

    if (
      (dbStatus === "accepted" || dbStatus === "rejected") &&
      matchData.provider_id !== userId
    ) {
      throw new Error("Only the resource owner can accept or decline this request.");
    }

    const updatePayload: { status: string; reason?: string | null } = { status: dbStatus };
    // Automatic shutoff: wipe live GPS pings & sharingActive immediately when booking ends
    if (dbStatus === "completed" || dbStatus === "cancelled" || dbStatus === "rejected") {
      const priorTrip = parseTripStateFromReason(matchData.reason);
      if (priorTrip.phase || priorTrip.sharingActive || priorTrip.lastPing || priorTrip.farmerPing) {
        updatePayload.reason = serializeTripStateToReason({
          phase: dbStatus === "completed" ? "completed" : "cancelled",
          sharingActive: false,
          workStartedAt: null,
          dest: null,
          destLabel: null,
          lastPing: null,
          farmerPing: null,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const { error } = await supabaseAdmin
      .from("link_matches")
      .update(updatePayload as never)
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

    // Send real-time in-app notification to the requester on Accept or Decline
    if (dbStatus === "accepted" || dbStatus === "rejected") {
      const [{ data: listingRow }, { data: ownerProfile }] = await Promise.all([
        supabaseAdmin
          .from("link_listings")
          .select("name, resource_type")
          .eq("id", matchData.listing_id)
          .maybeSingle(),
        supabaseAdmin
          .from("profiles")
          .select("full_name")
          .eq("id", matchData.provider_id)
          .maybeSingle(),
      ]);

      const itemName =
        listingRow?.name ||
        (listingRow?.resource_type ? typeLabel(listingRow.resource_type, "en") : "machine");
      const ownerName = ownerProfile?.full_name?.trim() || "The owner";

      if (dbStatus === "accepted") {
        await insertLinkNotification(supabaseAdmin, {
          user_id: matchData.requester_id,
          type: "request_accepted",
          title: "Request Accepted! 🎉",
          body: `${ownerName} accepted your ${itemName} request. Tap to Call or WhatsApp.`,
          request_id: data.matchId,
        });
      } else {
        await insertLinkNotification(supabaseAdmin, {
          user_id: matchData.requester_id,
          type: "request_declined",
          title: "Request Declined",
          body: `Your ${itemName} request was declined. Check other nearby options.`,
          request_id: data.matchId,
        });
      }
    }

    return {
      ok: true,
      id: data.matchId,
      status: dbStatus,
    };
  });

export const markLinkNotificationRead = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ notificationId: z.string().min(1) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    if (data.notificationId.startsWith("synth-")) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      await supabaseAdmin
        .from("link_notifications" as never)
        .update({ is_read: true } as never)
        .eq("id", data.notificationId)
        .eq("user_id", context.userId);
    } catch {
      // Ignore if table not yet migrated
    }
    return { ok: true };
  });

export const markAllLinkNotificationsRead = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      await supabaseAdmin
        .from("link_notifications" as never)
        .update({ is_read: true } as never)
        .eq("user_id", context.userId)
        .eq("is_read", false);
    } catch {
      // Ignore if table not yet migrated
    }
    return { ok: true };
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

/**
 * Permanently deletes a Mitra Link connection request (`link_matches` row)
 * and its associated notifications from BOTH sides (`My Requests` and `Incoming Requests`),
 * immediately revoking shared phone visibility.
 */
export const deleteLinkMatch = createServerFn({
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

    const { data: match, error: lookupError } = await supabaseAdmin
      .from("link_matches")
      .select("id, request_id, requester_id, provider_id")
      .eq("id", data.matchId)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!match) {
      return { ok: true, id: data.matchId };
    }

    const matchRow = match as {
      id: string;
      request_id: string | null;
      requester_id: string;
      provider_id: string;
    };

    if (matchRow.requester_id !== userId && matchRow.provider_id !== userId) {
      throw new Error("You are not allowed to remove this request.");
    }

    // 1. Delete notifications linked to this connection request
    try {
      await supabaseAdmin
        .from("link_notifications" as never)
        .delete()
        .eq("request_id", matchRow.id);
    } catch {
      // Ignore if link_notifications table is not migrated yet
    }

    // 2. Hard-delete the match (fires Realtime DELETE for both requester and owner)
    const { error: deleteErr } = await supabaseAdmin
      .from("link_matches")
      .delete()
      .eq("id", matchRow.id);

    if (deleteErr) throw new Error(deleteErr.message);

    // 3. Remove the backing link_requests row if no other matches reference it
    if (matchRow.request_id) {
      const { data: siblingMatches } = await supabaseAdmin
        .from("link_matches")
        .select("id")
        .eq("request_id", matchRow.request_id)
        .limit(1);

      if (!siblingMatches || siblingMatches.length === 0) {
        await supabaseAdmin
          .from("link_requests")
          .delete()
          .eq("id", matchRow.request_id);
      }
    }

    return { ok: true, id: matchRow.id };
  });

/**
 * Permanently deletes an open `I Need` request along with any linked matches
 * and notifications.
 */
export const deleteLinkRequest = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: reqRow, error: lookupError } = await supabaseAdmin
      .from("link_requests")
      .select("id, requester_id")
      .eq("id", data.requestId)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!reqRow) {
      return { ok: true, id: data.requestId };
    }

    if ((reqRow as { requester_id: string }).requester_id !== userId) {
      throw new Error("You can only delete your own requests.");
    }

    const { data: matches } = await supabaseAdmin
      .from("link_matches")
      .select("id")
      .eq("request_id", data.requestId);

    const matchIds = (matches ?? []).map((m) => (m as { id: string }).id).filter(Boolean);
    if (matchIds.length > 0) {
      try {
        await supabaseAdmin
          .from("link_notifications" as never)
          .delete()
          .in("request_id", matchIds);
      } catch {
        // Ignore if link_notifications table is not migrated yet
      }

      await supabaseAdmin
        .from("link_matches")
        .delete()
        .eq("request_id", data.requestId);
    }

    const { error: deleteErr } = await supabaseAdmin
      .from("link_requests")
      .delete()
      .eq("id", data.requestId)
      .eq("requester_id", userId);

    if (deleteErr) throw new Error(deleteErr.message);

    return { ok: true, id: data.requestId };
  });

const tripCoordsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const tripPingSchema = tripCoordsSchema.extend({
  heading: z.number().min(-360).max(360).nullable().optional(),
  speedMps: z.number().min(0).max(80).nullable().optional(),
  ts: z.number().positive(),
});

/**
 * Updates live trip phase, opt-in two-way GPS state, farm gate waypoint,
 * and job timer start timestamp WITHOUT any PIN/OTP friction or destructive
 * SQL migrations. Strictly checks participant & role permissions.
 */
export const updateLinkTripState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        matchId: z.string().uuid(),
        phase: z
          .enum(["accepted", "on_the_way", "arrived", "working", "completed", "cancelled"])
          .optional(),
        sharingActive: z.boolean().optional(),
        workStartedAt: z.number().positive().nullable().optional(),
        lastPing: tripPingSchema.nullable().optional(),
        farmerPing: tripPingSchema.nullable().optional(),
        destination: tripCoordsSchema.nullable().optional(),
        destinationLabel: z.string().trim().max(48).nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error: lookupError } = await supabaseAdmin
      .from("link_matches")
      .select("id, request_id, requester_id, provider_id, status, reason, created_at")
      .eq("id", data.matchId)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!match) throw new Error("This booking no longer exists.");

    const row = match as {
      id: string;
      request_id: string;
      requester_id: string;
      provider_id: string;
      status: string;
      reason: string | null;
      created_at: string;
    };

    const isProvider = row.provider_id === userId;
    const isRequester = row.requester_id === userId;
    if (!isProvider && !isRequester) {
      throw new Error("You are not a participant of this booking.");
    }
    if (!isLiveTripEligibleStatus(row.status)) {
      throw new Error("Live tracking is only available for accepted active bookings.");
    }

    const prior = parseTripStateFromReason(row.reason);
    const nextPhase: LinkTripPhase = data.phase ?? prior.phase ?? "accepted";
    if (
      !isProvider &&
      (data.phase === "on_the_way" || data.phase === "working" || data.sharingActive === true)
    ) {
      throw new Error("Only the equipment owner can start live trip sharing or work.");
    }

    const ending = nextPhase === "completed" || nextPhase === "cancelled";
    const nextSharing =
      ending || nextPhase === "working"
        ? false
        : typeof data.sharingActive === "boolean"
          ? data.sharingActive
          : Boolean(prior.sharingActive);

    const nextWorkStartedAt = ending
      ? null
      : data.workStartedAt !== undefined
        ? data.workStartedAt
        : nextPhase === "working"
          ? (prior.workStartedAt ?? Date.now())
          : (prior.workStartedAt ?? null);

    const nextDest =
      data.destination !== undefined && isRequester ? data.destination : (prior.dest ?? null);
    const nextDestLabel =
      data.destinationLabel !== undefined && isRequester
        ? data.destinationLabel
        : (prior.destLabel ?? null);

    const nextLastPing =
      !nextSharing || ending
        ? null
        : data.lastPing !== undefined && isProvider
          ? data.lastPing
            ? {
                lat: data.lastPing.lat,
                lng: data.lastPing.lng,
                heading: data.lastPing.heading ?? null,
                speedMps: data.lastPing.speedMps ?? null,
                ts: data.lastPing.ts,
              }
            : null
          : (prior.lastPing ?? null);

    const nextFarmerPing = ending
      ? null
      : data.farmerPing !== undefined && isRequester
        ? data.farmerPing
          ? {
              lat: data.farmerPing.lat,
              lng: data.farmerPing.lng,
              heading: data.farmerPing.heading ?? null,
              speedMps: data.farmerPing.speedMps ?? null,
              ts: data.farmerPing.ts,
            }
          : null
        : (prior.farmerPing ?? null);

    const nextReason = serializeTripStateToReason({
      phase: nextPhase,
      sharingActive: nextSharing,
      workStartedAt: nextWorkStartedAt,
      dest: nextDest,
      destLabel: nextDestLabel,
      lastPing: nextLastPing,
      farmerPing: nextFarmerPing,
      updatedAt: new Date().toISOString(),
    });

    // Keep DB `status` strictly inside the existing CHECK constraint
    const nextDbStatus =
      nextPhase === "completed"
        ? "completed"
        : nextPhase === "cancelled"
          ? "cancelled"
          : nextPhase === "on_the_way" || nextPhase === "arrived" || nextPhase === "working"
            ? "in_progress"
            : "accepted";

    const { error: updateErr } = await supabaseAdmin
      .from("link_matches")
      .update({ status: nextDbStatus, reason: nextReason } as never)
      .eq("id", row.id);

    if (updateErr) throw new Error(updateErr.message);

    // Sync exact farm gate coordinates onto the backing request row when farmer sets them
    if (isRequester && data.destination) {
      await supabaseAdmin
        .from("link_requests")
        .update({
          latitude: data.destination.lat,
          longitude: data.destination.lng,
        } as never)
        .eq("id", row.request_id)
        .eq("requester_id", userId);
    }

    if (nextDbStatus === "completed") {
      await supabaseAdmin
        .from("link_requests")
        .update({ status: "completed" } as never)
        .eq("id", row.request_id);
    }

    return {
      ok: true,
      status: nextDbStatus,
      phase: nextPhase,
      sharingActive: nextSharing,
      workStartedAt: nextWorkStartedAt,
      destination: nextDest,
      destinationLabel: nextDestLabel,
      lastPing: nextLastPing,
      farmerPing: nextFarmerPing,
    };
  });

/**
 * Lightweight safety issue report for an active booking.
 */
export const reportLinkTripIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        matchId: z.string().uuid(),
        message: z.string().trim().min(4).max(300),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error: lookupError } = await supabaseAdmin
      .from("link_matches")
      .select("id, requester_id, provider_id, status")
      .eq("id", data.matchId)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!match) throw new Error("This booking no longer exists.");

    const row = match as { id: string; requester_id: string; provider_id: string };
    if (row.requester_id !== userId && row.provider_id !== userId) {
      throw new Error("You are not a participant of this booking.");
    }

    const counterpartId = row.requester_id === userId ? row.provider_id : row.requester_id;
    await insertLinkNotification(supabaseAdmin, {
      user_id: counterpartId,
      type: "new_request",
      title: "Trip Safety Note",
      body: data.message,
      request_id: row.id,
    });

    return { ok: true };
  });