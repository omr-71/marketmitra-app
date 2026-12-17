import { useEffect, useMemo, useRef, useState } from "react";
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
      score: number;
    };

const DEFAULT_SEARCH_STATE = "Maharashtra";
const MAX_SEARCH_RESULTS = 20;

export function LocationDialog({
  open,
  onOpenChange,
  currentLocation,
  onSave,
}: LocationDialogProps) {
  const { t } = useLang();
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

  // Search & progressive disclosure UI states
  const [searchQuery, setSearchQuery] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [gpsTriggered, setGpsTriggered] = useState(false);

  // Data loading states
  const [stateData, setStateData] = useState<StateGeoData | null>(null);
  const [loadingStateData, setLoadingStateData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Active state used for live search index (defaults to user's state or Maharashtra)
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
    setSearchQuery("");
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

  // Fast live search across villages, talukas, districts (plus Indian state switching)
  const searchResults = useMemo<SearchMatch[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];

    const matches: SearchMatch[] = [];

    // 1. State matches so users outside the active state can switch in 1 tap
    for (const stateName of INDIAN_STATES_HIERARCHY) {
      const lower = stateName.toLowerCase();
      if (lower === searchState.toLowerCase()) continue;
      if (lower.startsWith(q) || lower.includes(q)) {
        matches.push({
          kind: "state",
          key: `state:${stateName}`,
          primary: stateName,
          secondary: "Switch search state",
          state: stateName,
          score: lower.startsWith(q) ? 95 : 40,
        });
      }
    }

    // 2. Districts, talukas, and villages inside the active state dataset
    if (stateData?.districts) {
      for (const dObj of stateData.districts) {
        const districtName = dObj.district.trim();
        if (!districtName) continue;
        const dLower = districtName.toLowerCase();

        if (dLower.includes(q)) {
          const matchingSub =
            dObj.subDistricts.find(
              (s) => s.subDistrict.trim().toLowerCase() === dLower,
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
            score: dLower === q ? 120 : dLower.startsWith(q) ? 105 : 65,
          });
        }

        for (const sObj of dObj.subDistricts ?? []) {
          const talukaName = sObj.subDistrict.trim();
          if (!talukaName) continue;
          const tLower = talukaName.toLowerCase();

          if (tLower.includes(q)) {
            matches.push({
              kind: "taluka",
              key: `t:${searchState}:${districtName}:${talukaName}`,
              primary: talukaName,
              secondary: `${districtName}, ${searchState}`,
              state: searchState,
              district: districtName,
              taluka: talukaName,
              village: "",
              score: tLower === q ? 115 : tLower.startsWith(q) ? 100 : 60,
            });
          }

          for (const rawVillage of sObj.villages ?? []) {
            const villageName = rawVillage.trim();
            if (!villageName) continue;
            const vLower = villageName.toLowerCase();

            if (vLower.includes(q)) {
              const score = vLower === q ? 110 : vLower.startsWith(q) ? 90 : 45;
              // Keep memory bounded while scanning large state datasets
              if (matches.length < 180 || score >= 90) {
                matches.push({
                  kind: "village",
                  key: `v:${searchState}:${districtName}:${talukaName}:${villageName}`,
                  primary: villageName,
                  secondary: `${talukaName}, ${districtName}`,
                  state: searchState,
                  district: districtName,
                  taluka: talukaName,
                  village: villageName,
                  score,
                });
              }
            }
          }
        }
      }
    }

    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.primary.localeCompare(b.primary);
    });

    return matches.slice(0, MAX_SEARCH_RESULTS);
  }, [searchQuery, stateData, searchState]);

  const handleSelectSearchMatch = (match: SearchMatch) => {
    if (match.kind === "state") {
      setSelectedState(match.state);
      setSelectedDistrict("");
      setSelectedTaluka("");
      setSelectedVillage("");
      setSearchQuery("");
      searchInputRef.current?.focus();
      return;
    }

    setSelectedState(match.state);
    setSelectedDistrict(match.district);
    setSelectedTaluka(match.taluka);
    setSelectedVillage(match.village);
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
  };

  const handleDistrictChange = (newDistrict: string) => {
    if (newDistrict === selectedDistrict) return;
    setSelectedDistrict(newDistrict);
    setSelectedTaluka("");
    setSelectedVillage("");
  };

  const handleTalukaChange = (newTaluka: string) => {
    if (newTaluka === selectedTaluka) return;
    setSelectedTaluka(newTaluka);
    setSelectedVillage("");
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
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-[430px] gap-0 overflow-hidden rounded-[26px] border border-slate-900/[0.08] bg-white/95 p-0 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.28)] backdrop-blur-2xl sm:max-w-[460px] dark:border-white/[0.1] dark:bg-slate-900/94 dark:shadow-[0_28px_80px_-16px_rgba(0,0,0,0.8)]">
        {/* Compact Header */}
        <DialogHeader className="px-5 pt-5 pb-3 text-left">
          <div className="flex items-center gap-2.5 pr-7">
            <span className="grid size-8.5 shrink-0 place-items-center rounded-xl bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
              <MapPin className="size-4" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <DialogTitle className="truncate font-display text-base font-bold tracking-tight text-slate-950 sm:text-[17px] dark:text-slate-50">
                {t("selectFarmLocation")}
              </DialogTitle>
              <DialogDescription className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                Used for nearby mandis &amp; local weather
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="max-h-[65dvh] space-y-3 overflow-y-auto px-5 pb-4">
          {/* 1. Primary Unified Search Bar */}
          <div className="relative">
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
              className="h-11 w-full rounded-2xl border border-slate-900/[0.1] bg-slate-900/[0.03] pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-600/50 focus:bg-white focus:ring-2 focus:ring-emerald-500/15 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-400/50 dark:focus:bg-slate-900"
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

          {/* Live Search Results Dropdown */}
          {showSearchList && (
            <div className="overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-white shadow-sm dark:border-white/[0.1] dark:bg-slate-950/70">
              {loadingStateData && searchResults.length === 0 ? (
                <div className="flex items-center gap-2 px-3.5 py-4 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="size-3.5 animate-spin text-emerald-600" />
                  <span>Loading {searchState} directory…</span>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-4 py-4 text-center">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    No match in {searchState}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Type another state name or tap &ldquo;Select manually&rdquo; below.
                  </p>
                </div>
              ) : (
                <ul className="max-h-56 divide-y divide-slate-900/[0.05] overflow-y-auto dark:divide-white/[0.06]">
                  {searchResults.map((match) => (
                    <li key={match.key}>
                      <button
                        type="button"
                        onClick={() => handleSelectSearchMatch(match)}
                        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-emerald-50/70 active:bg-emerald-100/60 dark:hover:bg-emerald-500/10"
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
            </div>
          )}

          {/* 2. One-Tap GPS Current Location Button */}
          {!showSearchList && (
            <button
              type="button"
              disabled={isLocating || saving}
              onClick={handleUseCurrentLocation}
              className="group flex w-full items-center gap-3 rounded-2xl border border-emerald-600/20 bg-emerald-500/[0.06] px-3.5 py-3 text-left transition-all hover:border-emerald-600/35 hover:bg-emerald-500/[0.11] active:scale-[0.99] disabled:opacity-65 dark:border-emerald-400/20 dark:bg-emerald-500/[0.09] dark:hover:border-emerald-400/35 dark:hover:bg-emerald-500/[0.14]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-emerald-950">
                {isLocating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <LocateFixed className="size-4" strokeWidth={2.2} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold text-emerald-800 dark:text-emerald-200">
                  {isLocating ? "Detecting location…" : "Use current location"}
                </span>
                <span className="block truncate text-[11px] text-emerald-700/80 dark:text-emerald-300/75">
                  Instant GPS detection for your farm
                </span>
              </span>
            </button>
          )}

          {/* Inline GPS or Directory Error */}
          {(gpsError && (gpsStatus === "denied" || gpsStatus === "error")) && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>{gpsError}</span>
            </p>
          )}

          {loadError && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
              <span className="min-w-0 flex-1">{loadError}</span>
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
            <div className="pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowManual((prev) => !prev)}
                  aria-expanded={showManual}
                  className="inline-flex items-center gap-1.5 rounded-lg py-1 text-xs font-semibold text-slate-600 transition hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>Select manually</span>
                  <ChevronDown
                    className={`size-3.5 transition-transform duration-200 ${
                      showManual ? "rotate-180" : ""
                    }`}
                  />
                </button>

                <span className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                  Searching in {searchState}
                </span>
              </div>

              {showManual && (
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-900/[0.08] bg-slate-900/[0.025] p-3.5 sm:grid-cols-2 dark:border-white/[0.08] dark:bg-white/[0.03]">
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
                    onChange={setSelectedVillage}
                    disabled={!selectedTaluka || availableVillages.length === 0 || saving}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Compact Footer: Selected Pill + Save Button */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-900/[0.07] bg-slate-900/[0.02] px-5 py-3.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
          <div className="min-w-0 flex-1">
            {selectedSummary ? (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-900/[0.08] bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs dark:border-white/[0.1] dark:bg-slate-800/80 dark:text-slate-200">
                <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate">
                  <span className="text-slate-400 dark:text-slate-400">Selected: </span>
                  <strong className="font-semibold text-slate-900 dark:text-slate-50">
                    {selectedSummary}
                  </strong>
                </span>
              </span>
            ) : (
              <span className="text-xs text-slate-400 dark:text-slate-500">
                No location selected
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!isValidSelection || saving || isLocating}
            onClick={() => void handleConfirm()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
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
        className="mt-1 h-9.5 w-full min-w-0 truncate rounded-xl border border-slate-900/[0.1] bg-white px-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-slate-900 dark:text-slate-100"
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
