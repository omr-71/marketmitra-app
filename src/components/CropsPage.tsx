import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen, TopBar } from "@/components/app-shell";
import { CropStudioIcon } from "@/components/CropStudioIcon";
import { LocationCard } from "@/components/location-card";
import { SafeRangeSlider } from "@/components/safe-range-slider";
import { CropPricePreviewSkeleton } from "@/components/skeletons";
import { isPagerTabActive } from "@/hooks/useTabSwipeNavigation";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops } from "@/lib/crops";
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

function vibrateTick() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(6);
    } catch {
      // unsupported
    }
  }
}

const cachedCropState = { selected: "onion", qty: 20 };

export function CropsPage() {
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { location } = useLocationContext();
  const [selected, setSelectedState] = useState(() => cachedCropState.selected);
  const [qty, setQtyState] = useState(() => cachedCropState.qty);

  const setSelected = (val: string) => {
    cachedCropState.selected = val;
    setSelectedState(val);
  };

  const setQty = (val: number | ((prev: number) => number)) => {
    setQtyState((prev) => {
      const next = typeof val === "function" ? val(prev) : val;
      cachedCropState.qty = next;
      return next;
    });
  };

  const crop = crops.find((c) => c.id === selected) ?? crops[0]!;

  // Pre-warm common crops and /markets route chunk ONLY when /crops is the active tab.
  useEffect(() => {
    if (!isPagerTabActive("/crops")) return;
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

  return (
    <Screen>
      <TopBar title={t("selectCrop")} subtitle={t("step1Of2")} back="/home" />

      <div className="px-5 pt-5 md:pt-6">
        <LocationCard />

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {crops.map((c, idx) => {
            const active = c.id === selected;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  vibrateTick();
                  setSelected(c.id);
                  track("crop_selected", { label: c.commodity });
                }}
                className={`group relative flex flex-col items-center gap-2 rounded-[22px] border px-1.5 pb-3 pt-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[transform,background-color,box-shadow] duration-150 active:scale-[0.96] motion-reduce:transition-none ${
                  active
                    ? "border-transparent bg-[#ECFDF5] ring-2 ring-[#059669] dark:bg-[#082419] dark:ring-[#10B981]"
                    : "border-black/[0.06] bg-white dark:border-white/[0.08] dark:bg-[#141916]"
                }`}
              >
                {active && (
                  <span className="absolute right-2 top-2 z-10 grid size-5 place-items-center rounded-full bg-[#059669] dark:bg-[#10B981]">
                    <Check className="size-3 text-white dark:text-[#04130C]" strokeWidth={3} />
                  </span>
                )}
                <span className="grid size-16 place-items-center rounded-full bg-[#F3F6F4] dark:bg-[#1B231F]">
                  <CropStudioIcon
                    id={c.id}
                    emoji={c.emoji}
                    eager={idx < 9}
                    className={`size-[54px] transition-transform duration-150 motion-reduce:transition-none ${
                      active ? "scale-[1.12]" : "scale-[1.06]"
                    }`}
                  />
                </span>
                <span className="line-clamp-2 min-h-[2.6em] px-0.5 text-center text-[14px] font-semibold leading-[1.3] text-foreground dark:text-[#F2F5F3]">
                  {c.name[lang]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="card-surface hover-lift mt-4 mb-6 p-3.5 md:mt-6 md:mb-0 md:p-5">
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
                onClick={() => setQty((q) => Math.max(1, q - 5))}
                className="press grid size-9 place-items-center rounded-full bg-muted md:size-10 dark:bg-[#1C2420]"
                aria-label="Decrease"
              >
                <Minus className="size-4" />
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
                onClick={() => setQty((q) => Math.min(500, q + 5))}
                className="press grid size-9 place-items-center rounded-full bg-primary text-primary-foreground md:size-10"
                aria-label="Increase"
              >
                <Plus className="size-4" />
              </button>
            </div>
          </div>

          <SafeRangeSlider
            min={1}
            max={200}
            step={1}
            value={Math.min(qty, 200)}
            onChange={setQty}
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
                      /{localizeUnitShort(lang)}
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

        {/* Compact sticky bottom CTA above floating bottom nav on mobile with clean fade separating scrolled tiles */}
        <div className="sticky bottom-[calc(100px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] z-20 -mx-5 mt-6 bg-gradient-to-t from-background via-background/98 to-transparent px-5 pt-5 pb-2.5 dark:from-[#0B0F0D] dark:via-[#0B0F0D]/98 md:static md:mx-0 md:mt-6 md:bg-none md:p-0">
          <button
            onClick={() => navigate({ to: "/markets", search: { crop: selected, qty } })}
            disabled={!location?.district}
            className="press grad-primary flex h-12 w-full items-center justify-between gap-2 rounded-2xl px-3.5 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] disabled:opacity-60 md:h-14 md:justify-center md:px-4 md:text-base"
          >
            <span className="whitespace-nowrap font-sans text-xs font-semibold text-primary-foreground/95 tabular-nums md:hidden">
              {crop.name[lang]} · {qty} {localizeUnitShort(lang)}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              {t("compareMarkets")}
              <ArrowRight className="size-4.5 md:size-5" />
            </span>
          </button>
        </div>
        <div
          aria-hidden="true"
          className="h-[calc(96px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] md:hidden"
        />
      </div>
    </Screen>
  );
}
