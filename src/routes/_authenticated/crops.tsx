import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Screen, TopBar } from "@/components/app-shell";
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
  cropMarketCountsQuery,
  latestRollingPerMarket,
  prefetchCommonCrops,
  scopedMarketPricesQuery,
} from "@/lib/market-queries";
import { inr } from "@/lib/format";
import {
  formatCompactMandiName,
  formatMandiDatePill,
  localizeDistrict,
  localizeUnit,
} from "@/lib/market-locale";
import { buildPageHead } from "@/lib/seo";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";

/** Lightweight, unmistakable inline SVG icons per crop (zero network images, distinct silhouettes for cotton & grains). */
const CropIcon = memo(function CropIcon({ id, fallback }: { id: string; fallback: string }) {
  switch (id) {
    case "onion":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M16 4c1 3 1.5 5 0 7-1.5-2-1-4 0-7Z" fill="#22A06B" />
          <path d="M16 9c-5.8 2.2-9 6.6-9 11.4 0 4.6 3.8 7.6 9 7.6s9-3 9-7.6c0-4.8-3.2-9.2-9-11.4Z" fill="#A8385D" />
          <path d="M16 10.2c-3.1 2.2-4.8 5.9-4.8 10.1 0 3.7 1.8 6.3 4.8 7.4 3-1.1 4.8-3.7 4.8-7.4 0-4.2-1.7-7.9-4.8-10.1Z" fill="#C95679" />
          <path d="M16 11v16.4" stroke="#EAB8C7" strokeWidth="1.2" strokeOpacity="0.65" />
        </svg>
      );
    case "tomato":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <circle cx="16" cy="18.5" r="9.5" fill="#DC2626" />
          <ellipse cx="12.5" cy="15.5" rx="2.6" ry="1.5" transform="rotate(-28 12.5 15.5)" fill="#FCA5A5" fillOpacity="0.6" />
          <path d="M16 7.5v3.5m0 0-4.5-1.5m4.5 1.5 4.5-1.5m-4.5 1.5-2.8 2.6m2.8-2.6 2.8 2.6" stroke="#15803D" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "potato":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M8.5 17.8c-.4-4.7 3.4-9.3 8.8-9.8 5-.5 8.6 2.8 8.2 7.5-.4 4.8-4.2 8.9-9.5 9-4.8.1-7.2-2.6-7.5-6.7Z" fill="#C69355" />
          <path d="M10.5 16.5c.3-3.1 3-6.1 6.7-6.5 3.1-.3 5.2 1.2 5.7 3.4" stroke="#E5C08D" strokeWidth="1.4" strokeLinecap="round" fill="none" strokeOpacity="0.7" />
          <circle cx="13.5" cy="18.5" r="1" fill="#8C5E2A" />
          <circle cx="18.8" cy="16.2" r="0.9" fill="#8C5E2A" />
          <circle cx="16.5" cy="21" r="0.85" fill="#8C5E2A" />
        </svg>
      );
    case "wheat":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M16 27V7" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="12.5" cy="11" rx="2.3" ry="3.8" transform="rotate(-32 12.5 11)" fill="#EAB308" />
          <ellipse cx="19.5" cy="11" rx="2.3" ry="3.8" transform="rotate(32 19.5 11)" fill="#D97706" />
          <ellipse cx="12.2" cy="16.2" rx="2.4" ry="3.9" transform="rotate(-32 12.2 16.2)" fill="#F59E0B" />
          <ellipse cx="19.8" cy="16.2" rx="2.4" ry="3.9" transform="rotate(32 19.8 16.2)" fill="#EAB308" />
          <ellipse cx="12.4" cy="21.2" rx="2.2" ry="3.6" transform="rotate(-32 12.4 21.2)" fill="#D97706" />
          <ellipse cx="19.6" cy="21.2" rx="2.2" ry="3.6" transform="rotate(32 19.6 21.2)" fill="#F59E0B" />
          <path d="M16 7l-1.5-3.2M16 7l1.5-3.2" stroke="#D97706" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "paddy":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          {/* Drooping rice/paddy stalk with slender arched husk grains */}
          <path d="M10 27c1-7 4-14 11-18" stroke="#15803D" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M12 24c4-2 7-1 10 1" stroke="#22A06B" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <ellipse cx="17.5" cy="10.5" rx="1.6" ry="3.2" transform="rotate(42 17.5 10.5)" fill="#EAB308" />
          <ellipse cx="21.8" cy="11.2" rx="1.6" ry="3.2" transform="rotate(64 21.8 11.2)" fill="#CA8A04" />
          <ellipse cx="24" cy="14.8" rx="1.6" ry="3.2" transform="rotate(82 24 14.8)" fill="#EAB308" />
          <ellipse cx="23.5" cy="18.8" rx="1.5" ry="3" transform="rotate(102 23.5 18.8)" fill="#FACC15" />
          <ellipse cx="19.8" cy="15.2" rx="1.5" ry="3" transform="rotate(56 19.8 15.2)" fill="#F59E0B" />
        </svg>
      );
    case "cotton":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          {/* Distinct open white cotton boll sitting in a dark-green sepal cup */}
          <path d="M16 23v5" stroke="#5C4033" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M10 20c1.5 3.8 4 5.2 6 5.2s4.5-1.4 6-5.2l-3.4 1.3L16 19l-2.6 2.3L10 20Z" fill="#166534" />
          <circle cx="11.8" cy="15.4" r="4.6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="20.2" cy="15.4" r="4.6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="16" cy="11.2" r="4.9" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="16" cy="16.4" r="4.2" fill="#FFFFFF" />
          <path d="M13 18.5c1 1.4 2 2 3 2s2-.6 3-2" stroke="#15803D" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      );
    case "bajra":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          {/* Upright cylindrical pearl-millet cob with textured bead dots */}
          <path d="M16 23.5v4.5" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M16 25.5c-3.5-.5-6-2.5-7-5.5 2.5 1 4.8 2 7 3.2Z" fill="#22A06B" />
          <rect x="12" y="5.5" width="8" height="18.5" rx="4" fill="#9A8C62" />
          <circle cx="14.2" cy="9" r="1" fill="#E7DFC6" />
          <circle cx="17.8" cy="9" r="1" fill="#E7DFC6" />
          <circle cx="16" cy="11.5" r="1" fill="#6E6343" />
          <circle cx="14.2" cy="14" r="1" fill="#E7DFC6" />
          <circle cx="17.8" cy="14" r="1" fill="#E7DFC6" />
          <circle cx="16" cy="16.5" r="1" fill="#6E6343" />
          <circle cx="14.2" cy="19" r="1" fill="#E7DFC6" />
          <circle cx="17.8" cy="19" r="1" fill="#E7DFC6" />
        </svg>
      );
    case "jowar":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          {/* Clustered sorghum panicle head with warm cream/russet grains */}
          <path d="M16 22v6" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M16 25c3.5-.5 5.8-2.2 6.8-5-2.4.8-4.5 1.8-6.8 3Z" fill="#16A34A" />
          <circle cx="16" cy="8.5" r="2.7" fill="#D97706" />
          <circle cx="12.5" cy="11.5" r="2.6" fill="#FDE68A" stroke="#D97706" strokeWidth="0.7" />
          <circle cx="19.5" cy="11.5" r="2.6" fill="#F59E0B" />
          <circle cx="16" cy="13.5" r="2.8" fill="#FEF3C7" stroke="#D97706" strokeWidth="0.7" />
          <circle cx="11.8" cy="16" r="2.6" fill="#D97706" />
          <circle cx="20.2" cy="16" r="2.6" fill="#FDE68A" stroke="#D97706" strokeWidth="0.7" />
          <circle cx="14.5" cy="19" r="2.5" fill="#F59E0B" />
          <circle cx="18" cy="19" r="2.5" fill="#D97706" />
        </svg>
      );
    case "soyabean":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M8 22c1-7 7-13 15-14 1.5 6-3 14-11 16-2 .5-4-.5-4-2Z" fill="#65A30D" />
          <circle cx="12.5" cy="19.5" r="2.6" fill="#FDE047" stroke="#A16207" strokeWidth="0.8" />
          <circle cx="17" cy="15.8" r="2.6" fill="#FEF08A" stroke="#A16207" strokeWidth="0.8" />
          <circle cx="21" cy="11.8" r="2.3" fill="#FDE047" stroke="#A16207" strokeWidth="0.8" />
        </svg>
      );
    case "maize":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <ellipse cx="16" cy="14" rx="5.2" ry="9" fill="#FACC15" />
          <path d="M13 8.5v11M16 6.5v13M19 8.5v11M11.5 11.5h9M11.2 15h9.6" stroke="#CA8A04" strokeWidth="0.9" strokeOpacity="0.65" />
          <path d="M11 15c-2.2 3.5-1.6 9 4.2 12-1.8-4-1.5-8 .8-10.5L11 15Z" fill="#16A34A" />
          <path d="M21 15c2.2 3.5 1.6 9-4.2 12 1.8-4 1.5-8-.8-10.5L21 15Z" fill="#15803D" />
        </svg>
      );
    case "tur":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <circle cx="12.5" cy="14" r="4.6" fill="#D97706" />
          <circle cx="20" cy="14.5" r="4.6" fill="#B45309" />
          <circle cx="16" cy="20.5" r="4.8" fill="#F59E0B" />
          <path d="M14.5 19.2c1-.8 2.2-.8 3.2 0" stroke="#FEF3C7" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        </svg>
      );
    case "gram":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M11.5 11.5c-2.5 1.2-3.5 4.4-2 6.8 1.4 2.2 4.6 2.5 6.8 1 1.6-1.2 2-3.2 1-5-.6-1-1.3-2.5-2.6-3-1.1-.4-2.1-.3-3.2.2Z" fill="#92400E" />
          <path d="M18.5 13c-2.2 1.4-2.8 4.6-1.3 6.9 1.4 2.2 4.6 2.6 6.7 1.1 1.7-1.2 2.2-3.3 1-5.2-.7-1.1-1.6-2.5-3-3-1.2-.4-2.3-.3-3.4.2Z" fill="#B45309" />
          <circle cx="15" cy="22.5" r="3.6" fill="#78350F" />
        </svg>
      );
    case "groundnut":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M11.2 10.2c2.4-2.4 6.2-1.8 7.4.6.8 1.5.5 2.7 1.5 3.7 1 1 2.2.7 3.7 1.5 2.4 1.2 3 5 .6 7.4-2.5 2.5-6.4 2-7.8-.4-.8-1.4-.4-2.6-1.4-3.6s-2.2-.6-3.6-1.4c-2.4-1.4-2.9-5.3-.4-7.8Z" fill="#D4A373" stroke="#9C6644" strokeWidth="1.2" />
          <path d="M13 13l6 6M16 12l-2 2M20 18l-2 2" stroke="#9C6644" strokeWidth="1.1" strokeLinecap="round" strokeOpacity="0.6" />
        </svg>
      );
    case "sugarcane":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M11 27L19 7" stroke="#65A30D" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M15.5 27L23.5 9" stroke="#84CC16" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M12.5 21.5l3.2 1.2M15.2 15l3.2 1.2M18 19.5l3.2 1.2M20.3 14l3 1.1" stroke="#3F6212" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M19 7c-2-2.5-5-3-7-1.5M23.5 9c2.5-1.5 4-1 5 1" stroke="#15803D" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </svg>
      );
    case "grapes":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M16 6v4m0 0c2-1.8 4.2-2 5.8-1" stroke="#15803D" strokeWidth="2" strokeLinecap="round" fill="none" />
          <circle cx="12.5" cy="13.5" r="3" fill="#84CC16" />
          <circle cx="19.5" cy="13.5" r="3" fill="#65A30D" />
          <circle cx="16" cy="14.5" r="3.1" fill="#A3E635" />
          <circle cx="13.8" cy="18.8" r="3" fill="#65A30D" />
          <circle cx="18.2" cy="18.8" r="3" fill="#84CC16" />
          <circle cx="16" cy="23.2" r="2.9" fill="#4D7C0F" />
        </svg>
      );
    case "banana":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M22.5 8c.6 7.5-4.5 14.2-13.5 15.5-1.8.2-2.6-1.4-1.2-2.6 5.8-1.6 10.2-6 11.4-12.4.3-1.4 3.2-1.9 3.3-.5Z" fill="#FACC15" stroke="#CA8A04" strokeWidth="1" />
          <path d="M21 7.2l1.6-1.4" stroke="#713F12" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "chilli":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          <path d="M21 8.5c1.5-1.8 3.2-2.2 4.5-1.5" stroke="#166534" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M21.5 9.5c2.2 3.2.8 11.5-5.6 15.2-3.5 2-7.4 1.8-8.9.3 3.4-1.1 6.5-3.8 8.3-7.6 1.5-3.1 2-6.2 2.4-7.8.4-1.5 2.7-1.7 3.8-.1Z" fill="#16A34A" />
          <path d="M19.2 12c-.6 3.5-2.2 6.8-4.8 9" stroke="#86EFAC" strokeWidth="1.2" strokeLinecap="round" fill="none" strokeOpacity="0.7" />
        </svg>
      );
    case "turmeric":
      return (
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
          {/* Golden turmeric rhizome root */}
          <path d="M8.5 19.5c0-2.5 2.4-4 5.5-4.5 2-.3 3.4-3.8 6.4-4 2.5-.2 4.2 1.6 3.8 3.8-.4 2.2-2.3 3.5-4 4.2 1.8.8 2.6 2.6 1.6 4.2-1.1 1.8-4 1.7-6.2.8-2.6-1-7.1-.9-7.1-4.5Z" fill="#D97706" />
          <path d="M12 18.8h4.5M18 14.5l3-1M17.5 21l2.8.8" stroke="#FDE047" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.75" />
        </svg>
      );
    default:
      return <span className="text-2xl leading-none">{fallback}</span>;
  }
});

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
    scopedMarketPricesQuery({
      commodity: crop.commodity,
      ...(location?.state ? { state: location.state } : {}),
      ...(location?.district ? { district: location.district } : {}),
      userLat: location?.latitude ?? null,
      userLon: location?.longitude ?? null,
    }),
  );

  const countsQuery = useQuery(
    cropMarketCountsQuery({
      state: location?.state,
      district: location?.district,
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
    const top = [...pool].sort((a, b) =>
      a.date === b.date ? b.modalPrice - a.modalPrice : a.date < b.date ? 1 : -1,
    )[0];
    if (!top) return undefined;
    return {
      record: top,
      inDistrict: districtMatches.length > 0,
    };
  }, [priceQuery.data, location?.district]);

  const best = bestInfo?.record;

  return (
    <Screen>
      <TopBar title={t("selectCrop")} subtitle={t("step1Of2")} back="/home" />

      <div className="px-5 pt-2.5 md:pt-5">
        <LocationCard />

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {crops.map((c) => {
            const active = c.id === selected;
            const cropCount = countsQuery.data?.[c.id];
            const districtCount = cropCount?.district ?? 0;
            const broaderAvailable = !districtCount && ((cropCount?.state ?? 0) > 0 || (cropCount?.india ?? 0) > 0);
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
                {districtCount > 0 ? (
                  <span
                    className="absolute left-2 top-2 rounded-full bg-muted/85 px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-muted-foreground tabular-nums dark:bg-[#1C2420] dark:text-[#9AA8A0]"
                    aria-hidden="true"
                  >
                    {districtCount}
                  </span>
                ) : broaderAvailable ? (
                  <span
                    className="absolute left-2.5 top-2.5 size-1.5 rounded-full bg-emerald-500/65 dark:bg-[#34D399]/70"
                    aria-hidden="true"
                  />
                ) : null}
                {active && (
                  <span className="absolute right-2 top-2 grid size-4.5 place-items-center rounded-full bg-primary dark:bg-[#22C55E]">
                    <Check className="size-3 text-primary-foreground dark:text-[#051A11]" strokeWidth={3} />
                  </span>
                )}
                <CropIcon id={c.id} fallback={c.emoji} />
                <span className="line-clamp-2 text-center text-xs font-bold leading-tight">
                  {c.name[lang]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="card-surface hover-lift mt-4 mb-10 p-3.5 md:mt-6 md:mb-0 md:p-5">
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
              <p className="text-xs text-muted-foreground">
                {t("selectDistrictForPrices")}
              </p>
            ) : priceQuery.isPending && !best ? (
              <CropPricePreviewSkeleton />
            ) : best ? (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[11px] text-muted-foreground">
                    {t("modalPrice")} · {formatCompactMandiName(best.market, lang)}
                    {!bestInfo?.inDistrict && best.district
                      ? ` (${localizeDistrict(best.district, lang)})`
                      : ""}
                    {best.date !== todayIso
                      ? ` · ${formatMandiDatePill(best.date, todayIso, lang).label}`
                      : ""}
                  </p>
                  <p className="text-base font-extrabold tabular-nums">{inr(best.modalPrice)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[11px] text-muted-foreground">{t("grossValue")}</p>
                  <p className="text-base font-extrabold tabular-nums text-primary dark:text-[#34D399]">
                    {inr(best.modalPrice * qty)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("noPrices")}</p>
            )}
          </div>
        </div>

        {/* Compact sticky bottom CTA above floating bottom nav on mobile so users never have to scroll past all crops */}
        <div className="sticky bottom-[calc(86px+var(--mm-safe-bottom,env(safe-area-inset-bottom,0px)))] z-20 -mx-5 mt-6 bg-gradient-to-t from-background via-background/95 to-transparent px-5 pt-4 pb-2 dark:from-[#0B0F0D] dark:via-[#0B0F0D]/95 md:static md:mx-0 md:mt-6 md:bg-none md:p-0">
          <button
            onClick={() => navigate({ to: "/markets", search: { crop: selected, qty } })}
            disabled={!location?.district}
            className="press grad-primary flex h-12 w-full items-center justify-between gap-2 rounded-2xl px-4 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] disabled:opacity-60 md:h-14 md:justify-center md:text-base"
          >
            <span className="truncate font-sans text-xs font-semibold text-primary-foreground/90 md:hidden">
              {crop.name[lang]} · {qty} {localizeUnit(crop.unit, lang)}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              {t("compareMarkets")}
              <ArrowRight className="size-4.5 md:size-5" />
            </span>
          </button>
        </div>
      </div>
    </Screen>
  );
}
