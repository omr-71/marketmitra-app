import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Globe,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  INDIAN_STATES_HIERARCHY,
  fetchStateHierarchy,
  getDistricts,
  getSubDistricts,
  getVillages,
  normalizeStateName,
  type StateGeoData,
} from "@/lib/geo-hierarchy";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { searchIndiaPlaces, type IndiaPlaceHit } from "@/lib/transport.functions";

interface LocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentLocation: {
    state?: string;
    district?: string;
    city?: string;
  } | null;
  onSave: (location: {
    state: string;
    district: string;
    city: string;
    taluka: string;
    village: string;
    latitude?: number | null;
    longitude?: number | null;
  }) => Promise<void>;
}

type SearchMatch =
  | {
      kind: "state";
      key: string;
      primary: string;
      secondary: string;
      state: string;
      score: number;
    }
  | {
      kind: "district" | "taluka" | "village";
      key: string;
      primary: string;
      secondary: string;
      state: string;
      district: string;
      taluka: string;
      village: string;
      latitude?: number | null;
      longitude?: number | null;
      score: number;
    };

const DEFAULT_SEARCH_STATE = "Maharashtra";
const MAX_SEARCH_RESULTS = 20;

/** Phonetic normalization for common Indian place spelling variations & typos. */
function normalizePlaceToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/gaon|ganv|gaw|gav/g, "gav")
    .replace(/nagar|ngr/g, "ngr")
    .replace(/poor|pur/g, "pur")
    .replace(/w/g, "v")
    .replace(/ph/g, "f")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/aa/g, "a")
    .replace(/(.)\1+/g, "$1");
}

/** Fast bounded Levenshtein distance (returns maxDist + 1 early if exceeded). */
function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j += 1) prev[j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j += 1) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lenB] ?? maxDist + 1;
}

function scoreNameMatch(candidate: string, qRaw: string, qNorm: string): number {
  const cLower = candidate.toLowerCase();
  if (cLower === qRaw) return 120;
  if (cLower.startsWith(qRaw)) return 102;
  if (cLower.includes(qRaw)) return 70;

  const cNorm = normalizePlaceToken(candidate);
  if (!cNorm || !qNorm) return 0;
  if (cNorm === qNorm) return 112;
  if (cNorm.startsWith(qNorm)) return 94;
  if (qNorm.length >= 4 && cNorm.includes(qNorm)) return 64;

  // Typo-tolerant fuzzy match for queries >= 4 chars
  if (qNorm.length >= 4 && Math.abs(cNorm.length - qNorm.length) <= 2) {
    const maxDist = qNorm.length >= 6 ? 2 : 1;
    const dist = boundedEditDistance(qNorm, cNorm.slice(0, qNorm.length + 1), maxDist);
    if (dist <= maxDist) {
      return dist === 1 ? 82 : 58;
    }
  }
  return 0;
}

export function LocationDialog({
  open,
  onOpenChange,
  currentLocation,
  onSave,
}: LocationDialogProps) {
  const { t } = useLang();
  const searchPlacesFn = useServerFn(searchIndiaPlaces);
  const {
    detect: detectGpsLocation,
    status: gpsStatus,
    error: gpsError,
    location: contextLocation,
  } = useLocationContext();

  // Selection states
  const [selectedState, setSelectedState] = useState<string>("");
  const [selectedDistrict, setSelectedDistrict] = useState<string>("");
  const [selectedTaluka, setSelectedTaluka] = useState<string>("");
  const [selectedVillage, setSelectedVillage] = useState<string>("");
  const [selectedCoords, setSelectedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  // Search & progressive disclosure UI states
  const [searchQuery, setSearchQuery] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [gpsTriggered, setGpsTriggered] = useState(false);

  // Data loading states
  const [stateData, setStateData] = useState<StateGeoData | null>(null);
  const [loadingStateData, setLoadingStateData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [remoteHits, setRemoteHits] = useState<IndiaPlaceHit[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [saving, setSaving] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Active state used for local search index (defaults to user's state or Maharashtra)
  const searchState = selectedState || DEFAULT_SEARCH_STATE;

  // Reset modal state cleanly whenever opened
  useEffect(() => {
    if (!open) return;

    const initialNormState = currentLocation?.state
      ? normalizeStateName(currentLocation.state) || currentLocation.state
      : "";
    setSelectedState(initialNormState);
    setSelectedDistrict(currentLocation?.district || "");
    setSelectedTaluka(currentLocation?.city || "");
    setSelectedVillage("");
    setSelectedCoords(null);
    setSearchQuery("");
    setRemoteHits([]);
    setShowManual(false);
    setGpsTriggered(false);
    setLoadError(null);
  }, [open, currentLocation]);

  // Close automatically once a user-triggered GPS detection succeeds
  useEffect(() => {
    if (!open || !gpsTriggered) return;
    if (gpsStatus === "ready" && contextLocation) {
      setGpsTriggered(false);
      const label =
        [contextLocation.city, contextLocation.district].filter(Boolean).join(", ") ||
        contextLocation.place ||
        "Current location";
      toast.success(`Location set to ${label}`);
      onOpenChange(false);
    } else if (gpsStatus === "denied" || gpsStatus === "error") {
      setGpsTriggered(false);
    }
  }, [open, gpsTriggered, gpsStatus, contextLocation, onOpenChange]);

  // Fetch geographic directory for active search/selected state
  useEffect(() => {
    if (!open || !searchState) return;

    let active = true;
    setLoadingStateData(true);
    setLoadError(null);

    fetchStateHierarchy(searchState)
      .then((data) => {
        if (!active) return;
        setStateData(data);
        setLoadingStateData(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadingStateData(false);
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not load locations for this state. Please try again.",
        );
      });

    return () => {
      active = false;
    };
  }, [open, searchState]);

  // Debounced live geocoding lookup (Nominatim + Photon) for typo-tolerant village & exact coordinates
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!open || trimmed.length < 3) {
      setRemoteHits([]);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);

    const timer = window.setTimeout(() => {
      void searchPlacesFn({
        data: {
          query: trimmed,
          state: searchState,
        },
      })
        .then((hits) => {
          if (cancelled) return;
          setRemoteHits(hits);
          setSearchingRemote(false);
        })
        .catch(() => {
          if (cancelled) return;
          setRemoteHits([]);
          setSearchingRemote(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, searchQuery, searchState, searchPlacesFn]);

  // Derived manual options
  const availableDistricts = useMemo(() => getDistricts(stateData), [stateData]);
  const availableTalukas = useMemo(
    () => getSubDistricts(stateData, selectedDistrict),
    [stateData, selectedDistrict],
  );
  const availableVillages = useMemo(
    () => getVillages(stateData, selectedDistrict, selectedTaluka),
    [stateData, selectedDistrict, selectedTaluka],
  );

  // Merge fast local fuzzy matches + live geocoded village hits with exact coordinates
  const searchResults = useMemo<SearchMatch[]>(() => {
    const qRaw = searchQuery.trim().toLowerCase();
    if (qRaw.length < 2) return [];
    const qNorm = normalizePlaceToken(qRaw);

    const matches: SearchMatch[] = [];

    // 1. State switches
    for (const stateName of INDIAN_STATES_HIERARCHY) {
      if (stateName.toLowerCase() === searchState.toLowerCase()) continue;
      const score = scoreNameMatch(stateName, qRaw, qNorm);
      if (score >= 64) {
        matches.push({
          kind: "state",
          key: `state:${stateName}`,
          primary: stateName,
          secondary: "Switch search state",
          state: stateName,
          score: score - 12,
        });
      }
    }

    // 2. Live geocoded India village/taluka hits (carry exact lat/lng + typo correction)
    for (const hit of remoteHits) {
      const baseScore = Math.max(85, scoreNameMatch(hit.primary, qRaw, qNorm));
      matches.push({
        kind: hit.kind,
        key: hit.key,
        primary: hit.primary,
        secondary: hit.secondary,
        state: hit.state,
        district: hit.district,
        taluka: hit.taluka,
        village: hit.village,
        latitude: hit.latitude,
        longitude: hit.longitude,
        score: baseScore + 6,
      });
    }

    // 3. Local state directory with fuzzy typo matching
    if (stateData?.districts) {
      for (const dObj of stateData.districts) {
        const districtName = dObj.district.trim();
        if (!districtName) continue;

        const dScore = scoreNameMatch(districtName, qRaw, qNorm);
        if (dScore > 0) {
          const matchingSub =
            dObj.subDistricts.find(
              (s) => s.subDistrict.trim().toLowerCase() === districtName.toLowerCase(),
            )?.subDistrict.trim() ??
            dObj.subDistricts[0]?.subDistrict.trim() ??
            districtName;

          matches.push({
            kind: "district",
            key: `d:${searchState}:${districtName}`,
            primary: districtName,
            secondary: `District · ${searchState}`,
            state: searchState,
            district: districtName,
            taluka: matchingSub,
            village: "",
            score: dScore + 5,
          });
        }

        for (const sObj of dObj.subDistricts ?? []) {
          const talukaName = sObj.subDistrict.trim();
          if (!talukaName) continue;

          const tScore = scoreNameMatch(talukaName, qRaw, qNorm);
          if (tScore > 0) {
            matches.push({
              kind: "taluka",
              key: `t:${searchState}:${districtName}:${talukaName}`,
              primary: talukaName,
              secondary: `${districtName}, ${searchState}`,
              state: searchState,
              district: districtName,
              taluka: talukaName,
              village: "",
              score: tScore + 3,
            });
          }

          for (const rawVillage of sObj.villages ?? []) {
            const villageName = rawVillage.trim();
            if (!villageName) continue;
            const vScore = scoreNameMatch(villageName, qRaw, qNorm);
            if (vScore > 0 && (matches.length < 180 || vScore >= 82)) {
              matches.push({
                kind: "village",
                key: `v:${searchState}:${districtName}:${talukaName}:${villageName}`,
                primary: villageName,
                secondary: `${talukaName}, ${districtName}`,
                state: searchState,
                district: districtName,
                taluka: talukaName,
                village: villageName,
                score: vScore,
              });
            }
          }
        }
      }
    }

    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.primary.localeCompare(b.primary);
    });

    // Deduplicate preferring hits that already carry exact coordinates
    const seen = new Set<string>();
    const deduped: SearchMatch[] = [];
    for (const item of matches) {
      const sig =
        item.kind === "state"
          ? `state:${item.state.toLowerCase()}`
          : `${item.primary.toLowerCase()}|${item.district.toLowerCase()}|${item.state.toLowerCase()}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      deduped.push(item);
      if (deduped.length >= MAX_SEARCH_RESULTS) break;
    }

    return deduped;
  }, [searchQuery, stateData, searchState, remoteHits]);

  const handleSelectSearchMatch = (match: SearchMatch) => {
    if (match.kind === "state") {
      setSelectedState(match.state);
      setSelectedDistrict("");
      setSelectedTaluka("");
      setSelectedVillage("");
      setSelectedCoords(null);
      setSearchQuery("");
      searchInputRef.current?.focus();
      return;
    }

    setSelectedState(match.state);
    setSelectedDistrict(match.district);
    setSelectedTaluka(match.taluka);
    setSelectedVillage(match.village);
    setSelectedCoords(
      match.latitude != null && match.longitude != null
        ? { latitude: match.latitude, longitude: match.longitude }
        : null,
    );
    setSearchQuery("");
  };

  const handleUseCurrentLocation = () => {
    setGpsTriggered(true);
    void detectGpsLocation();
  };

  const handleStateChange = (newState: string) => {
    if (newState === selectedState) return;
    setSelectedState(newState);
    setSelectedDistrict("");
    setSelectedTaluka("");
    setSelectedVillage("");
    setSelectedCoords(null);
  };

  const handleDistrictChange = (newDistrict: string) => {
    if (newDistrict === selectedDistrict) return;
    setSelectedDistrict(newDistrict);
    setSelectedTaluka("");
    setSelectedVillage("");
    setSelectedCoords(null);
  };

  const handleTalukaChange = (newTaluka: string) => {
    if (newTaluka === selectedTaluka) return;
    setSelectedTaluka(newTaluka);
    setSelectedVillage("");
    setSelectedCoords(null);
  };

  const handleVillageChange = (newVillage: string) => {
    setSelectedVillage(newVillage);
    setSelectedCoords(null);
  };

  const handleConfirm = async () => {
    if (!selectedState || !selectedDistrict || !selectedTaluka) return;

    setSaving(true);
    try {
      await onSave({
        state: selectedState,
        district: selectedDistrict,
        city: selectedVillage || selectedTaluka,
        taluka: selectedTaluka,
        village: selectedVillage,
        ...(selectedCoords
          ? {
              latitude: selectedCoords.latitude,
              longitude: selectedCoords.longitude,
            }
          : {}),
      });
      onOpenChange(false);
    } catch {
      // Error surfaced by location context
    } finally {
      setSaving(false);
    }
  };

  const isValidSelection = Boolean(selectedState && selectedDistrict && selectedTaluka);
  const isLocating = gpsTriggered && gpsStatus === "locating";

  const selectedSummary = useMemo(() => {
    const parts = [selectedVillage || selectedTaluka, selectedDistrict].filter(
      (part, index, arr) => Boolean(part) && arr.indexOf(part) === index,
    );
    if (parts.length > 0) return parts.join(", ");
    return selectedState || "";
  }, [selectedVillage, selectedTaluka, selectedDistrict, selectedState]);

  const showSearchList = searchQuery.trim().length >= 2;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-full max-w-[calc(100vw-24px)] flex-col gap-0 overflow-x-hidden rounded-[24px] border border-slate-900/[0.08] bg-white/96 p-0 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.28)] backdrop-blur-2xl sm:max-w-[460px] dark:border-white/[0.1] dark:bg-slate-900/95 dark:shadow-[0_28px_80px_-16px_rgba(0,0,0,0.8)]">
        {/* Compact Header (generous right padding so Radix Close button never overlaps) */}
        <DialogHeader className="min-w-0 shrink-0 px-4 pt-4 pb-3 pr-11 text-left sm:px-5 sm:pt-5 sm:pr-12">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8.5 shrink-0 place-items-center rounded-xl bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
              <MapPin className="size-4" strokeWidth={2.2} />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate font-display text-[15px] font-bold tracking-tight text-slate-950 sm:text-[17px] dark:text-slate-50">
                {t("selectFarmLocation")}
              </DialogTitle>
              <DialogDescription className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                Used for nearby mandis, road routes &amp; weather
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Body (strictly bounded horizontally) */}
        <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-4 pb-4 sm:px-5">
          {/* 1. Primary Unified Search Bar */}
          <div className="relative w-full min-w-0">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search village, taluka, or district…"
              autoComplete="off"
              className="box-border h-11 w-full min-w-0 rounded-2xl border border-slate-900/[0.1] bg-slate-900/[0.03] pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-600/50 focus:bg-white focus:ring-2 focus:ring-emerald-500/15 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400/50 dark:focus:bg-slate-900"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                className="absolute top-1/2 right-2.5 grid size-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-900/[0.06] hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-slate-200"
              >
                <X className="size-3.5" />
              </button>
            ) : loadingStateData ? (
              <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-emerald-600 dark:text-emerald-400" />
            ) : null}
          </div>

          {/* Live Fuzzy + Geocoded Search Results */}
          {showSearchList && (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-white shadow-sm dark:border-white/[0.1] dark:bg-slate-950/70">
              {(loadingStateData || searchingRemote) && searchResults.length === 0 ? (
                <div className="flex items-center gap-2 px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-emerald-600" />
                  <span className="truncate">Searching villages in {searchState}…</span>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-4 py-4 text-center">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    No match found for &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Try typing your taluka or district, or tap &ldquo;Select manually&rdquo;.
                  </p>
                </div>
              ) : (
                <ul className="max-h-56 divide-y divide-slate-900/[0.05] overflow-y-auto dark:divide-white/[0.06]">
                  {searchResults.map((match) => (
                    <li key={match.key} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => handleSelectSearchMatch(match)}
                        className="flex w-full min-w-0 items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-emerald-50/70 active:bg-emerald-100/60 dark:hover:bg-emerald-500/10"
                      >
                        <span
                          className={`grid size-7.5 shrink-0 place-items-center rounded-xl ${
                            match.kind === "state"
                              ? "bg-sky-500/12 text-sky-600 dark:text-sky-300"
                              : "bg-slate-900/[0.05] text-slate-600 dark:bg-white/[0.07] dark:text-slate-300"
                          }`}
                        >
                          {match.kind === "state" ? (
                            <Globe className="size-3.5" />
                          ) : (
                            <MapPin className="size-3.5" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            {match.primary}
                          </span>
                          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {match.secondary}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full border border-slate-900/[0.08] bg-slate-900/[0.03] px-2 py-0.5 text-[10px] font-medium capitalize text-slate-500 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-400">
                          {match.kind}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchingRemote && searchResults.length > 0 && (
                <div className="flex items-center gap-1.5 border-t border-slate-900/[0.06] px-3 py-1.5 text-[10px] text-slate-400 dark:border-white/[0.06] dark:text-slate-500">
                  <Loader2 className="size-3 animate-spin" />
                  <span>Refining exact village coordinates…</span>
                </div>
              )}
            </div>
          )}

          {/* 2. One-Tap GPS Current Location Button */}
          {!showSearchList && (
            <button
              type="button"
              disabled={isLocating || saving}
              onClick={handleUseCurrentLocation}
              className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-emerald-600/20 bg-emerald-500/[0.06] px-3.5 py-3 text-left transition-all hover:border-emerald-600/35 hover:bg-emerald-500/[0.11] active:scale-[0.99] disabled:opacity-65 dark:border-emerald-400/20 dark:bg-emerald-500/[0.09] dark:hover:border-emerald-400/35 dark:hover:bg-emerald-500/[0.14]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-emerald-950">
                {isLocating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <LocateFixed className="size-4" strokeWidth={2.2} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-emerald-800 dark:text-emerald-200">
                  {isLocating ? "Detecting location…" : "Use current location"}
                </span>
                <span className="block truncate text-[11px] text-emerald-700/80 dark:text-emerald-300/75">
                  Instant GPS coordinates for your farm
                </span>
              </span>
            </button>
          )}

          {/* Inline GPS Permission / Error Notice (strictly wrapped inside borders) */}
          {gpsError && (gpsStatus === "denied" || gpsStatus === "error") && (
            <div className="flex w-full min-w-0 items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <p className="min-w-0 flex-1 break-words whitespace-normal">{gpsError}</p>
            </div>
          )}

          {loadError && (
            <div className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[11px] text-destructive">
              <span className="min-w-0 flex-1 break-words">{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  setLoadingStateData(true);
                  setLoadError(null);
                  fetchStateHierarchy(searchState)
                    .then((data) => {
                      setStateData(data);
                      setLoadingStateData(false);
                    })
                    .catch((e: unknown) => {
                      setLoadingStateData(false);
                      setLoadError(
                        e instanceof Error ? e.message : "Could not load directory.",
                      );
                    });
                }}
                className="shrink-0 rounded-lg border border-destructive/30 px-2.5 py-1 text-[11px] font-semibold hover:bg-destructive/10"
              >
                {t("retry")}
              </button>
            </div>
          )}

          {/* 3. Progressive Disclosure Toggle: Select manually */}
          {!showSearchList && (
            <div className="min-w-0 pt-0.5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <button
                  type="button"
                  onClick={() => setShowManual((prev) => !prev)}
                  aria-expanded={showManual}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg py-1 text-xs font-semibold text-slate-600 transition hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>Select manually</span>
                  <ChevronDown
                    className={`size-3.5 transition-transform duration-200 ${
                      showManual ? "rotate-180" : ""
                    }`}
                  />
                </button>

                <span className="min-w-0 truncate text-[11px] text-slate-400 dark:text-slate-500">
                  In {searchState}
                </span>
              </div>

              {showManual && (
                <div className="mt-2.5 grid min-w-0 grid-cols-1 gap-2.5 rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.025] p-3 sm:grid-cols-2 sm:p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <CompactSelect
                    label="State"
                    value={selectedState}
                    placeholder="Choose state"
                    options={INDIAN_STATES_HIERARCHY as unknown as string[]}
                    onChange={handleStateChange}
                    disabled={saving}
                  />

                  <CompactSelect
                    label="District"
                    value={selectedDistrict}
                    placeholder={
                      !selectedState
                        ? "Select state first"
                        : loadingStateData
                          ? "Loading…"
                          : "Choose district"
                    }
                    options={availableDistricts}
                    onChange={handleDistrictChange}
                    disabled={!selectedState || loadingStateData || saving}
                  />

                  <CompactSelect
                    label="Taluka"
                    value={selectedTaluka}
                    placeholder={!selectedDistrict ? "Select district first" : "Choose taluka"}
                    options={availableTalukas}
                    onChange={handleTalukaChange}
                    disabled={!selectedDistrict || saving}
                  />

                  <CompactSelect
                    label="Village (optional)"
                    value={selectedVillage}
                    placeholder={
                      !selectedTaluka
                        ? "Select taluka first"
                        : availableVillages.length === 0
                          ? "Not listed"
                          : "Choose village"
                    }
                    options={availableVillages}
                    onChange={handleVillageChange}
                    disabled={!selectedTaluka || availableVillages.length === 0 || saving}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Footer: Truncating Selected Pill + Non-Shrinking Save CTA */}
        <div className="flex min-w-0 shrink-0 items-center justify-between gap-2.5 border-t border-slate-900/[0.07] bg-slate-900/[0.02] px-4 py-3 sm:px-5 sm:py-3.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
          <div className="min-w-0 flex-1 overflow-hidden">
            {selectedSummary ? (
              <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-slate-900/[0.08] bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs dark:border-white/[0.1] dark:bg-slate-800/80 dark:text-slate-200">
                <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span className="min-w-0 truncate">
                  <span className="text-slate-400">Selected: </span>
                  <strong className="font-semibold text-slate-900 dark:text-slate-50">
                    {selectedSummary}
                  </strong>
                </span>
              </span>
            ) : (
              <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                No location selected
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!isValidSelection || saving || isLocating}
            onClick={() => void handleConfirm()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:px-5 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
          >
            {saving ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>{t("savingShort")}</span>
              </>
            ) : (
              <>
                <Check className="size-3.5" strokeWidth={2.5} />
                <span>{t("save")}</span>
              </>
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CompactSelect({
  label,
  value,
  placeholder,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  placeholder: string;
  options: string[];
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
        {label}
      </span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 box-border h-9.5 w-full min-w-0 truncate rounded-xl border border-slate-900/[0.1] bg-white px-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-slate-900 dark:text-slate-100"
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}
