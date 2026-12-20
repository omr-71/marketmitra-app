import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen, TopBar } from "@/components/app-shell";
import { LocationCard } from "@/components/location-card";
import { CropPricePreviewSkeleton } from "@/components/skeletons";
import { isPagerTabActive } from "@/hooks/useTabSwipeNavigation";
import { useLang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { crops } from "@/lib/crops";
import { useLocationContext } from "@/lib/location";
import {
  latestPerMarket,
  marketPricesQuery,
  prefetchCommonCrops,
} from "@/lib/market-queries";
import { inr } from "@/lib/format";
import { localizeMarketName, localizeUnit } from "@/lib/market-locale";
import { buildPageHead } from "@/lib/seo";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/crops")({
  head: () =>
    buildPageHead({
      title: "Select Crop & Market Rates | MarketMitra",
      description:
        "Choose a crop and quantity to compare official APMC market prices and estimate your net return.",
      path: "/crops",
    }),
  component: CropsPage,
});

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
    marketPricesQuery({
      commodity: crop.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
    }),
  );

  const best = useMemo(() => {
    const records = priceQuery.data?.records ?? [];
    const official = records.filter(
      (r) => r.providerId !== "market_benchmark" && r.providerId !== "market_fallback",
    );
    if (official.length === 0) return undefined;
    return latestPerMarket(official)[0];
  }, [priceQuery.data]);

  return (
    <Screen>
      <TopBar title={t("selectCrop")} subtitle={t("step1Of2")} back="/home" />

      <div className="px-5 pt-2.5 md:pt-5">
        <LocationCard />

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {crops.map((c) => {
            const active = c.id === selected;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setSelected(c.id);
                  track("crop_selected", { label: c.commodity });
                }}
                className={`press relative flex flex-col items-center gap-2 rounded-3xl border px-2 py-4 transition-colors ${
                  active
                    ? "border-primary bg-primary/8 shadow-[var(--shadow-card)] dark:border-[1.5px] dark:border-[#22C55E] dark:bg-[#10261B] dark:text-[#F2F5F3] dark:shadow-none"
                    : "border-border bg-card dark:border-white/[0.08] dark:bg-[#141A17] dark:text-[#F2F5F3]"
                }`}
              >
                {active && (
                  <span className="absolute right-2 top-2 grid size-4.5 place-items-center rounded-full bg-primary dark:bg-[#22C55E]">
                    <Check className="size-3 text-primary-foreground dark:text-[#051A11]" strokeWidth={3} />
                  </span>
                )}
                <span className="text-2xl">{c.emoji}</span>
                <span className="line-clamp-2 text-center text-xs font-bold leading-tight">
                  {c.name[lang]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="card-surface hover-lift mt-4 p-3.5 md:mt-6 md:p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold">{t("quantity")}</p>
              <p className="truncate text-xs text-muted-foreground">
                {crop.name[lang]} · {localizeUnit(crop.unit, lang)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5 md:gap-3">
              <button
                onClick={() => setQty((q) => Math.max(1, q - 5))}
                className="press grid size-9 place-items-center rounded-full bg-muted md:size-10"
                aria-label="Decrease"
              >
                <Minus className="size-4" />
              </button>
              <span className="w-11 text-center text-lg font-extrabold md:w-12 md:text-xl">{qty}</span>
              <button
                onClick={() => setQty((q) => Math.min(500, q + 5))}
                className="press grid size-9 place-items-center rounded-full bg-primary text-primary-foreground md:size-10"
                aria-label="Increase"
              >
                <Plus className="size-4" />
              </button>
            </div>
          </div>

          <input
            type="range"
            min={1}
            max={200}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            className="mt-3.5 h-1.5 w-full appearance-none rounded-full bg-muted accent-primary md:mt-5"
            aria-label={t("quantity")}
          />

          <div className="mt-3.5 border-t border-border pt-3 md:mt-5 md:pt-4">
            {!location?.district ? (
              <p className="text-xs text-muted-foreground">
                {t("selectDistrictForPrices")}
              </p>
            ) : priceQuery.isPending && !best ? (
              <CropPricePreviewSkeleton />
            ) : best ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[11px] text-muted-foreground">
                    {t("modalPrice")} · {localizeMarketName(best.market, lang)}
                  </p>
                  <p className="text-base font-extrabold">{inr(best.modalPrice)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">{t("grossValue")}</p>
                  <p className="text-base font-extrabold text-primary dark:text-[#34D399]">
                    {inr(best.modalPrice * qty)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("noPrices")}</p>
            )}
          </div>
        </div>

        <button
          onClick={() => navigate({ to: "/markets", search: { crop: selected, qty } })}
          disabled={!location?.district}
          className="press grad-primary mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-primary-foreground shadow-[var(--shadow-float)] disabled:opacity-60"
        >
          {t("compareMarkets")}
          <ArrowRight className="size-5" />
        </button>
      </div>
    </Screen>
  );
}
