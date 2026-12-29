import { useNavigate, useRouter } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen, TopBar } from "@/components/app-shell";
import { navBridge } from "@/components/navigation/NavContext";
import { CropStudioIcon } from "@/components/CropStudioIcon";
import { SafeRangeSlider } from "@/components/safe-range-slider";
import { CropPricePreviewSkeleton } from "@/components/skeletons";
import { isPagerTabActive } from "@/hooks/useTabSwipeNavigation";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops, type Lang } from "@/lib/crops";
import { useSyncedFarmMemory } from "@/lib/farm-memory";
import { recordMitraActivity } from "@/lib/mitraActivity";
import { useLocationContext } from "@/lib/location";
import { marketDistrictMatches } from "@/lib/market-district";
import { istToday } from "@/lib/market-freshness";
import {
  latestRollingPerMarket,
  prefetchCommonCrops,
  scopedMarketPricesQuery,
} from "@/lib/market-queries";
import { inr } from "@/lib/format";
import {
  formatCompactMandiName,
  localizeDistrict,
  localizeUnit,
  localizeUnitShort,
} from "@/lib/market-locale";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";

type CropCategory = "all" | "veg" | "grains" | "pulses" | "cash";

const CROP_CATEGORIES: readonly { id: CropCategory; label: Record<Lang, string> }[] = [
  { id: "all", label: { en: "All", mr: "सर्व", hi: "सभी" } },
  { id: "veg", label: { en: "Veg", mr: "भाजीपाला", hi: "सब्ज़ियाँ" } },
  { id: "grains", label: { en: "Grains", mr: "धान्य", hi: "अनाज" } },
  { id: "pulses", label: { en: "Pulses", mr: "कडधान्ये", hi: "दालें" } },
  { id: "cash", label: { en: "Fruit & Cash", mr: "फळे व नगदी", hi: "फल व नकदी" } },
];

const CROP_CATEGORY_MAP: Readonly<Record<string, Exclude<CropCategory, "all">>> = {
  onion: "veg",
  tomato: "veg",
  potato: "veg",
  chilli: "veg",
  wheat: "grains",
  paddy: "grains",
  maize: "grains",
  bajra: "grains",
  jowar: "grains",
  soyabean: "pulses",
  tur: "pulses",
  gram: "pulses",
  groundnut: "pulses",
  cotton: "cash",
  sugarcane: "cash",
  grapes: "cash",
  banana: "cash",
  turmeric: "cash",
};

const QTY_PRESETS = [10, 20, 50, 100] as const;

function vibrateTick() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(6);
    } catch {
      // unsupported
    }
  }
}

const cachedCropState = { selected: "onion" };

const MemoCropTile = memo(function MemoCropTile({
  id,
  emoji,
  name,
  active,
  eager,
  onSelect,
}: {
  id: string;
  emoji: string;
  name: string;
  active: boolean;
  eager: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(id)}
      className={`group relative flex flex-col items-center rounded-[18px] border px-2 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-transform duration-150 active:scale-[0.95] motion-reduce:transition-none ${
        active
          ? "border-transparent bg-[#ECFDF5] ring-[1.5px] ring-[#059669] dark:bg-[#082419] dark:ring-[#10B981]"
          : "border-black/[0.06] bg-white hover:border-[#059669]/25 dark:border-white/[0.08] dark:bg-[#141916] dark:hover:border-[#10B981]/30"
      }`}
    >
      {active && (
        <span className="absolute right-1.5 top-1.5 z-10 grid size-5 place-items-center rounded-full bg-[#059669] dark:bg-[#10B981]">
          <Check className="size-3 text-white dark:text-[#04130C]" strokeWidth={2.2} />
        </span>
      )}
      <span className="grid size-[52px] place-items-center rounded-full bg-[#F1F5F2] dark:bg-[#1C2520]">
        <CropStudioIcon
          id={id}
          emoji={emoji}
          eager={eager}
          className={`size-11 transition-transform duration-150 motion-reduce:transition-none ${
            active ? "scale-[1.14]" : "scale-[1.08]"
          }`}
        />
      </span>
      <span className="mt-1.5 w-full truncate text-center text-[12.5px] font-semibold leading-snug text-foreground dark:text-[#F2F5F3]">
        {name}
      </span>
    </button>
  );
});

export function CropsPage() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { location } = useLocationContext();
  const { quintals: syncedQty, updateMemory: updateFarmMemory } = useSyncedFarmMemory();
  const [qty, setDraftQty] = useState(syncedQty);
  const [selected, setSelectedState] = useState(() => cachedCropState.selected);
  const [category, setCategory] = useState<CropCategory>("all");

  useEffect(() => {
    setDraftQty(syncedQty);
  }, [syncedQty]);

  const setQty = (val: number | ((prev: number) => number)) => {
    const next = typeof val === "function" ? val(qty) : val;
    setDraftQty(next);
    updateFarmMemory({ quintals: next });
  };

  const crop = crops.find((c) => c.id === selected) ?? crops[0]!;
  const visibleCrops = useMemo(
    () => (category === "all" ? crops : crops.filter((c) => CROP_CATEGORY_MAP[c.id] === category)),
    [category],
  );
  const unitShort = localizeUnitShort(lang);

  // Pre-warm common crops and /markets route chunk ONLY when /crops is the active tab.
  useEffect(() => {
    if (!isPagerTabActive("/crops")) return;
    recordMitraActivity({
      kind: "crop",
      key: `crop:${crop.name.en}:${location?.district ?? ""}`,
      crop: crop.name.en,
      place: location?.district ?? location?.place ?? undefined,
    });
    void router.preloadRoute({ to: "/markets", search: { crop: crop.id, qty } }).catch(() => {});
    if (!location?.state || !location?.district) return;
    return prefetchCommonCrops(queryClient, {
      state: location.state,
      district: location.district,
      extraCommodities: [crop.commodity],
    });
  }, [router, queryClient, location?.state, location?.district, crop.id, crop.commodity, qty]);

  const priceQuery = useQuery(
    scopedMarketPricesQuery({
      commodity: crop.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
      userLat: location?.latitude ?? null,
      userLon: location?.longitude ?? null,
    }),
  );

  const todayIso = istToday();

  const bestInfo = useMemo(() => {
    const records = priceQuery.data?.records ?? [];
    if (records.length === 0) return undefined;
    const deduped = latestRollingPerMarket(records);
    if (deduped.length === 0) return undefined;

    const districtMatches = location?.district
      ? deduped.filter((r) => marketDistrictMatches(r.district, location.district!))
      : [];
    const pool = districtMatches.length > 0 ? districtMatches : deduped;
    // Prefer fresh reports (<= 3 days) when available so 12-day-old prices never outrank today's auctions
    const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
    const freshPool = pool.filter((r) => {
      const ms = Date.parse(`${r.date}T00:00:00Z`);
      return Number.isFinite(ms) && Math.round((todayMs - ms) / 86_400_000) <= 3;
    });
    const activePool = freshPool.length > 0 ? freshPool : pool;
    const top = [...activePool].sort((a, b) =>
      a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
    )[0];
    if (!top) return undefined;
    return {
      record: top,
      inDistrict: districtMatches.length > 0,
    };
  }, [priceQuery.data, location?.district, todayIso]);

  const best = bestInfo?.record;

  // Wire Markets refresh handler + live Floating Markets Bottom Accessory Pill
  useEffect(() => {
    navBridge.setHandler("marketsRefresh", async () => {
      await priceQuery.refetch();
    });
    return () => {
      navBridge.setHandler("marketsRefresh", undefined);
    };
  }, [priceQuery]);

  useEffect(() => {
    navBridge.setMarketsAccessory({
      cropId: crop.id,
      cropLabel: crop.name[lang],
      qty,
      unitShort,
      canCompare: Boolean(location?.district),
      onCompare: () => {
        if (!location?.district) return;
        void navigate({ to: "/markets", search: { crop: selected, qty } });
      },
    });
  }, [crop.id, crop.name, lang, location?.district, navigate, qty, selected, unitShort]);

  const handleSelectCrop = useCallback((id: string) => {
    vibrateTick();
    cachedCropState.selected = id;
    setSelectedState(id);
    const matched = crops.find((item) => item.id === id);
    if (matched) {
      track("crop_selected", { label: matched.commodity });
    }
  }, []);

  return (
    <Screen>
      <TopBar title={t("selectCrop")} subtitle={t("step1Of2")} back="/home" />

      <div className="px-4 pt-0 md:px-5">
        {/* Ultra-slim category filter row directly beneath Markets top bar */}
        <div
          className="flex gap-1.5 overflow-x-auto pb-0.5 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:gap-2 lg:overflow-visible lg:pr-0 lg:[mask-image:none] lg:[-webkit-mask-image:none]"
          style={{
            WebkitMaskImage: "linear-gradient(to right, black 94%, transparent 100%)",
            maskImage: "linear-gradient(to right, black 94%, transparent 100%)",
          }}
        >
          {CROP_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  vibrateTick();
                  setCategory(cat.id);
                }}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold leading-none transition-transform duration-150 active:scale-[0.95] motion-reduce:transition-none ${
                  active
                    ? "bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#04130C]"
                    : "border border-black/[0.06] bg-white text-foreground/80 dark:border-white/[0.08] dark:bg-[#141916] dark:text-[#D5DFD9]"
                }`}
              >
                {cat.label[lang]}
              </button>
            );
          })}
        </div>

        {/* Normal, compact, well-proportioned 3D crop tiles (6×3 grid on mobile, 5–6 cols on desktop) */}
        <div className="mt-2.5 grid grid-cols-3 gap-2.5 lg:mt-3.5 lg:grid-cols-5 lg:gap-3.5 xl:grid-cols-6">
          {visibleCrops.map((c, idx) => (
            <MemoCropTile
              key={c.id}
              id={c.id}
              emoji={c.emoji}
              name={c.name[lang]}
              active={c.id === selected}
              eager={idx < 9}
              onSelect={handleSelectCrop}
            />
          ))}
        </div>

        <div className="card-surface hover-lift mt-4 mb-5 p-3.5 md:mt-6 md:mb-0 md:p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold">{t("quantity")}</p>
              <p className="truncate text-xs text-muted-foreground">
                {crop.name[lang]} · {localizeUnit(crop.unit, lang)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
              <button
                type="button"
                onClick={() => {
                  vibrateTick();
                  setQty((q) => Math.max(1, q - 5));
                }}
                className="press grid size-9 place-items-center rounded-full bg-muted md:size-10 dark:bg-[#1C2420]"
                aria-label="Decrease"
              >
                <Minus className="size-4" strokeWidth={1.9} />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={500}
                value={qty}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!raw) return;
                  const parsed = Number(raw);
                  if (Number.isFinite(parsed)) {
                    setQty(Math.max(1, Math.min(500, Math.round(parsed))));
                  }
                }}
                aria-label={`${t("quantity")} (${localizeUnit(crop.unit, lang)})`}
                className="h-9 w-14 rounded-xl border border-border/70 bg-background text-center text-base font-extrabold tabular-nums outline-none focus:border-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] md:h-10 md:w-16 md:text-lg"
              />
              <button
                type="button"
                onClick={() => {
                  vibrateTick();
                  setQty((q) => Math.min(500, q + 5));
                }}
                className="press grid size-9 place-items-center rounded-full bg-primary text-primary-foreground md:size-10"
                aria-label="Increase"
              >
                <Plus className="size-4" strokeWidth={1.9} />
              </button>
            </div>
          </div>

          {/* 1-tap quick quantity presets */}
          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
            {QTY_PRESETS.map((preset) => {
              const active = qty === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    vibrateTick();
                    setQty(preset);
                  }}
                  className={`h-8 rounded-full text-[12px] font-semibold tabular-nums transition-colors active:scale-[0.96] motion-reduce:transition-none ${
                    active
                      ? "bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#04130C]"
                      : "bg-muted/80 text-foreground/80 hover:bg-muted dark:bg-[#1C2420] dark:text-[#D5DFD9]"
                  }`}
                >
                  {preset} {unitShort}
                </button>
              );
            })}
          </div>

          <SafeRangeSlider
            min={1}
            max={200}
            step={1}
            value={Math.min(qty, 200)}
            onChange={setDraftQty}
            onCommit={setQty}
            ariaLabel={t("quantity")}
            className="mt-2.5 md:mt-4"
          />

          <div className="mt-3 border-t border-border pt-3 md:mt-4 md:pt-4">
            {!location?.district ? (
              <p className="text-xs text-muted-foreground">{t("selectDistrictForPrices")}</p>
            ) : priceQuery.isPending && !best ? (
              <CropPricePreviewSkeleton />
            ) : best ? (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-medium text-muted-foreground">
                    {formatCompactMandiName(best.market, lang)}
                    {!bestInfo?.inDistrict && best.district
                      ? ` · ${localizeDistrict(best.district, lang)}`
                      : ""}
                  </p>
                  <p className="mt-0.5 text-base font-extrabold tabular-nums">
                    {inr(best.modalPrice)}
                    <span className="ml-1 text-[11px] font-medium text-muted-foreground">
                      /{unitShort}
                    </span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[11px] font-medium text-muted-foreground">{t("grossValue")}</p>
                  <p className="mt-0.5 text-base font-extrabold tabular-nums text-primary dark:text-[#34D399]">
                    {inr(best.modalPrice * qty)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("noPrices")}</p>
            )}
          </div>
        </div>

        {/* Desktop CTA (mobile uses floating MarketsAccessoryPill docked above 5-tab capsule) */}
        <div className="hidden md:mt-6 md:block lg:mt-5 lg:flex lg:justify-end">
          <button
            onClick={() => navigate({ to: "/markets", search: { crop: selected, qty } })}
            disabled={!location?.district}
            className="press grad-primary flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-bold text-primary-foreground shadow-[var(--shadow-float)] disabled:opacity-60 lg:h-11 lg:w-auto lg:min-w-[210px] lg:max-w-[260px] lg:rounded-[14px] lg:px-6 lg:text-sm"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              {t("compareMarkets")}
              <ArrowRight className="size-5 lg:size-4" strokeWidth={1.9} />
            </span>
          </button>
        </div>
        <div
          aria-hidden="true"
          className="h-[calc(146px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] md:h-[calc(120px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] lg:hidden"
        />
      </div>
    </Screen>
  );
}
