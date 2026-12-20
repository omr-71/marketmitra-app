import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { ALL_SEED_SCHEMES, type FarmerScheme } from "@/lib/schemes";
import {
  getUserSavedSchemes,
  listPublishedSchemes,
  toggleUserSavedScheme,
  type PublishedSchemesPayload,
} from "@/lib/schemes.functions";

const SAVED_SCHEMES_STORAGE_KEY = "mm-saved-schemes:v1";
const DOC_CHECKLIST_PREFIX = "mm-scheme-docs:v1:";
const SCHEMES_LAST_SEEN_KEY = "mm-schemes-last-seen:v1";

export function publishedSchemesQueryOptions() {
  return queryOptions<PublishedSchemesPayload>({
    queryKey: ["farmer-schemes", "published"],
    queryFn: () => listPublishedSchemes(),
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: {
      schemes: [...ALL_SEED_SCHEMES],
      source: "seed_fallback",
      lastSyncedAt: null,
    },
  });
}

function readLocalSavedSlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_SCHEMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeLocalSavedSlugs(slugs: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_SCHEMES_STORAGE_KEY, JSON.stringify(slugs));
  } catch {
    // Ignore storage quota errors
  }
}

export function useSavedSchemes() {
  const queryClient = useQueryClient();
  const [localSaved, setLocalSaved] = useState<string[]>(() => readLocalSavedSlugs());

  const remoteQuery = useQuery({
    queryKey: ["farmer-schemes", "saved"],
    queryFn: () => getUserSavedSchemes(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  useEffect(() => {
    const remoteIds = remoteQuery.data?.savedIds;
    if (!remoteIds) return;
    if (remoteIds.length > 0) {
      const merged = Array.from(new Set([...remoteIds, ...readLocalSavedSlugs()]));
      setLocalSaved(merged);
      writeLocalSavedSlugs(merged);
    }
  }, [remoteQuery.data?.savedIds]);

  const savedSet = new Set(localSaved);

  const toggleSaved = useCallback(
    (slug: string) => {
      const nextSaved = !savedSet.has(slug);
      setLocalSaved((prev) => {
        const next = nextSaved
          ? Array.from(new Set([...prev, slug]))
          : prev.filter((id) => id !== slug);
        writeLocalSavedSlugs(next);
        return next;
      });

      void toggleUserSavedScheme({ data: { schemeSlug: slug, saved: nextSaved } })
        .then(() => {
          queryClient.setQueryData<{ savedIds: string[] }>(["farmer-schemes", "saved"], (prev) => {
            const current = prev?.savedIds ?? [];
            return {
              savedIds: nextSaved
                ? Array.from(new Set([...current, slug]))
                : current.filter((id) => id !== slug),
            };
          });
        })
        .catch(() => {
          // Local storage fallback remains intact offline
        });
    },
    [queryClient, savedSet],
  );

  return {
    savedSlugs: localSaved,
    isSaved: (slug: string) => savedSet.has(slug),
    toggleSaved,
  };
}

export function useSchemeDocChecklist(slug: string) {
  const storageKey = `${DOC_CHECKLIST_PREFIX}${slug}`;
  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setCheckedIds(
        Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [],
      );
    } catch {
      setCheckedIds([]);
    }
  }, [storageKey]);

  const toggleDoc = useCallback(
    (docId: string) => {
      setCheckedIds((prev) => {
        const next = prev.includes(docId)
          ? prev.filter((id) => id !== docId)
          : [...prev, docId];
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
        }
        return next;
      });
    },
    [storageKey],
  );

  const resetDocs = useCallback(() => {
    setCheckedIds([]);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage errors
      }
    }
  }, [storageKey]);

  return { checkedIds, toggleDoc, resetDocs };
}

export function useUnreadSchemeUpdates(schemes: readonly FarmerScheme[]) {
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || schemes.length === 0) return;
    const lastSeen = window.localStorage.getItem(SCHEMES_LAST_SEEN_KEY);
    const lastSeenMs = lastSeen ? Date.parse(lastSeen) : 0;
    const fourteenDaysAgo = Date.now() - 14 * 86_400_000;
    const fresh = schemes.some((s) => {
      const pubMs = Date.parse(s.publishedAt);
      return Number.isFinite(pubMs) && pubMs >= fourteenDaysAgo && pubMs > lastSeenMs;
    });
    setHasUnread(fresh);
  }, [schemes]);

  const markSeen = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(SCHEMES_LAST_SEEN_KEY, new Date().toISOString());
    } catch {
      // Ignore storage errors
    }
    setHasUnread(false);
  }, []);

  return { hasUnread, markSeen };
}
