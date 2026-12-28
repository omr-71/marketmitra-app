import { memo, useEffect, useState } from "react";
import { EquipmentHeroArt, EquipmentObjectArt } from "@/components/EquipmentObjectArt";
import {
  EQUIPMENT_HERO_BANNER_SRC,
  getEquipmentAsset,
  isEquipmentAssetAvailable,
} from "@/lib/equipment-assets";
import type { Lang } from "@/lib/crops";

/**
 * Module-level cache of asset URLs that failed to load during this session
 * so React never re-fires redundant failing image requests on re-mount.
 */
const failedAssetUrls = new Set<string>();

type EquipmentStudioImageProps = {
  resourceType: string;
  lang?: Lang;
  /** Optional custom label (e.g. "Drone Sprayer") so custom object art picks the right silhouette. */
  customLabel?: string | null;
  /** Optional real uploaded photo fallback if the studio WebP hasn't been dropped in yet. */
  fallbackPhotoUrl?: string | null;
  /** Size variant for circular wells vs detail sheets vs snap cards. */
  variant?: "circle" | "card" | "hero";
  className?: string;
};

/**
 * Renders a real transparent studio WebP cutout (`public/assets/equipment/<slug>.webp`)
 * ONLY when that file is actually present in `AVAILABLE_EQUIPMENT_ASSETS` — producing
 * strictly zero console 404s before assets are dropped in.
 * Falls back cleanly to a real listing photo or cohesive multi-tone vector object art
 * (`EquipmentObjectArt`) — NEVER bare text monograms (`TR`/`RT`/`PC`).
 */
export const EquipmentStudioImage = memo(function EquipmentStudioImage({
  resourceType,
  lang = "en",
  customLabel = null,
  fallbackPhotoUrl = null,
  variant = "circle",
  className = "",
}: EquipmentStudioImageProps) {
  const asset = getEquipmentAsset(resourceType);
  const canTryWebp = isEquipmentAssetAvailable(asset.slug) && !failedAssetUrls.has(asset.src);

  const [webpFailed, setWebpFailed] = useState(!canTryWebp);
  const [webpLoaded, setWebpLoaded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setWebpFailed(!isEquipmentAssetAvailable(asset.slug) || failedAssetUrls.has(asset.src));
    setWebpLoaded(false);
    setPhotoFailed(false);
  }, [asset.slug, asset.src, fallbackPhotoUrl]);

  const showStudioWebp = !webpFailed;
  const showRealPhoto = webpFailed && Boolean(fallbackPhotoUrl) && !photoFailed;

  if (showStudioWebp) {
    return (
      <img
        ref={(el) => {
          if (el?.complete && el.naturalWidth > 0 && !webpLoaded) {
            setWebpLoaded(true);
          }
        }}
        src={asset.src}
        alt={customLabel || asset.label[lang]}
        loading="lazy"
        decoding="async"
        onLoad={() => setWebpLoaded(true)}
        onError={() => {
          failedAssetUrls.add(asset.src);
          setWebpFailed(true);
        }}
        className={`pointer-events-none select-none object-contain transition-[opacity,transform] duration-200 ease-out ${
          webpLoaded ? "opacity-100" : "opacity-0"
        } ${
          variant === "circle"
            ? "size-[84%] drop-shadow-[0_9px_12px_rgba(15,23,42,0.16)] group-hover:scale-[1.12] group-active:scale-[1.08] dark:drop-shadow-[0_10px_14px_rgba(0,0,0,0.68)]"
            : variant === "hero"
              ? "size-[88%] drop-shadow-[0_14px_20px_rgba(15,23,42,0.18)] dark:drop-shadow-[0_16px_24px_rgba(0,0,0,0.72)]"
              : "size-[82%] drop-shadow-[0_8px_12px_rgba(15,23,42,0.14)] dark:drop-shadow-[0_10px_16px_rgba(0,0,0,0.62)]"
        } ${className}`}
      />
    );
  }

  if (showRealPhoto && fallbackPhotoUrl) {
    return (
      <img
        src={fallbackPhotoUrl}
        alt={customLabel || asset.label[lang]}
        loading="lazy"
        decoding="async"
        onError={() => setPhotoFailed(true)}
        className={`size-full object-cover ${
          variant === "circle" ? "rounded-full" : "rounded-2xl"
        } ${className}`}
      />
    );
  }

  const artSize =
    variant === "hero"
      ? "size-[78%] max-w-[132px]"
      : variant === "card"
        ? "size-[68%] max-w-[82px]"
        : "size-[74%]";

  return (
    <EquipmentObjectArt
      resourceType={resourceType}
      customLabel={customLabel}
      className={`${artSize} ${className}`}
    />
  );
});

/**
 * Right-side image slot for the Verified Trust Hero Banner (`hero-banner.webp`).
 * Never triggers a 404 when `hero-banner.webp` is not yet in `public/assets/equipment/`,
 * rendering our cohesive botanical-emerald `EquipmentHeroArt` instead.
 */
export const EquipmentHeroBannerVisual = memo(function EquipmentHeroBannerVisual({
  className = "",
}: {
  className?: string;
}) {
  const canTryHero =
    isEquipmentAssetAvailable("hero-banner") && !failedAssetUrls.has(EQUIPMENT_HERO_BANNER_SRC);
  const [failed, setFailed] = useState(!canTryHero);

  if (!failed) {
    return (
      <div className={`relative flex size-full items-center justify-center ${className}`}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-1 h-4 rounded-full bg-emerald-950/15 blur-md dark:bg-black/55"
        />
        <img
          src={EQUIPMENT_HERO_BANNER_SRC}
          alt="Verified farm machinery"
          loading="eager"
          decoding="async"
          onError={() => {
            failedAssetUrls.add(EQUIPMENT_HERO_BANNER_SRC);
            setFailed(true);
          }}
          className="relative z-10 size-full scale-[1.14] object-contain drop-shadow-[0_14px_20px_rgba(6,78,59,0.22)] dark:drop-shadow-[0_16px_24px_rgba(0,0,0,0.75)]"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex size-full items-center justify-center rounded-2xl bg-emerald-950/[0.04] p-1.5 dark:bg-emerald-400/[0.06] ${className}`}
    >
      <EquipmentHeroArt className="size-full" />
    </div>
  );
});
