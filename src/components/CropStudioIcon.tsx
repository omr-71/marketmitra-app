import { memo, type ReactNode } from "react";
import { isDiagnoseAssetAvailable } from "@/lib/diagnose-assets";
import { resolveCropStudioSlug } from "@/lib/crop-assets";

/** Distinct inline SVG art — used ONLY when a crop's 3D `.webp` is absent from the build manifest. */
export const CropGlyphFallback = memo(function CropGlyphFallback({
  id,
  emoji,
}: {
  id: string;
  emoji?: string;
}) {
  switch (id) {
    case "onion":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 4c1 3 1.5 5 0 7-1.5-2-1-4 0-7Z" fill="#22A06B" />
          <path
            d="M16 9c-5.8 2.2-9 6.6-9 11.4 0 4.6 3.8 7.6 9 7.6s9-3 9-7.6c0-4.8-3.2-9.2-9-11.4Z"
            fill="#A8385D"
          />
          <path
            d="M16 10.2c-3.1 2.2-4.8 5.9-4.8 10.1 0 3.7 1.8 6.3 4.8 7.4 3-1.1 4.8-3.7 4.8-7.4 0-4.2-1.7-7.9-4.8-10.1Z"
            fill="#C95679"
          />
        </svg>
      );
    case "tomato":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <circle cx="16" cy="18.5" r="9.5" fill="#DC2626" />
          <ellipse
            cx="12.5"
            cy="15.5"
            rx="2.6"
            ry="1.5"
            transform="rotate(-28 12.5 15.5)"
            fill="#FCA5A5"
            fillOpacity="0.6"
          />
          <path
            d="M16 7.5v3.5m0 0-4.5-1.5m4.5 1.5 4.5-1.5m-4.5 1.5-2.8 2.6m2.8-2.6 2.8 2.6"
            stroke="#15803D"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "potato":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M8.5 17.8c-.4-4.7 3.4-9.3 8.8-9.8 5-.5 8.6 2.8 8.2 7.5-.4 4.8-4.2 8.9-9.5 9-4.8.1-7.2-2.6-7.5-6.7Z"
            fill="#C69355"
          />
          <circle cx="13.5" cy="18.5" r="1" fill="#8C5E2A" />
          <circle cx="18.8" cy="16.2" r="0.9" fill="#8C5E2A" />
        </svg>
      );
    case "wheat":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 27V7" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse
            cx="12.5"
            cy="11"
            rx="2.3"
            ry="3.8"
            transform="rotate(-32 12.5 11)"
            fill="#EAB308"
          />
          <ellipse
            cx="19.5"
            cy="11"
            rx="2.3"
            ry="3.8"
            transform="rotate(32 19.5 11)"
            fill="#D97706"
          />
          <ellipse
            cx="12.2"
            cy="16.2"
            rx="2.4"
            ry="3.9"
            transform="rotate(-32 12.2 16.2)"
            fill="#F59E0B"
          />
          <ellipse
            cx="19.8"
            cy="16.2"
            rx="2.4"
            ry="3.9"
            transform="rotate(32 19.8 16.2)"
            fill="#EAB308"
          />
          <ellipse
            cx="12.4"
            cy="21.2"
            rx="2.2"
            ry="3.6"
            transform="rotate(-32 12.4 21.2)"
            fill="#D97706"
          />
          <ellipse
            cx="19.6"
            cy="21.2"
            rx="2.2"
            ry="3.6"
            transform="rotate(32 19.6 21.2)"
            fill="#F59E0B"
          />
        </svg>
      );
    case "paddy":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M10 27c1-7 4-14 11-18"
            stroke="#15803D"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <ellipse
            cx="17.5"
            cy="10.5"
            rx="1.6"
            ry="3.2"
            transform="rotate(42 17.5 10.5)"
            fill="#EAB308"
          />
          <ellipse
            cx="21.8"
            cy="11.2"
            rx="1.6"
            ry="3.2"
            transform="rotate(64 21.8 11.2)"
            fill="#CA8A04"
          />
          <ellipse
            cx="24"
            cy="14.8"
            rx="1.6"
            ry="3.2"
            transform="rotate(82 24 14.8)"
            fill="#EAB308"
          />
          <ellipse
            cx="23.5"
            cy="18.8"
            rx="1.5"
            ry="3"
            transform="rotate(102 23.5 18.8)"
            fill="#FACC15"
          />
        </svg>
      );
    case "cotton":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M10 20c1.5 3.8 4 5.2 6 5.2s4.5-1.4 6-5.2l-3.4 1.3L16 19l-2.6 2.3L10 20Z"
            fill="#166534"
          />
          <circle cx="11.8" cy="15.4" r="4.6" fill="#F8FAFC" stroke="#CBD5E1" />
          <circle cx="20.2" cy="15.4" r="4.6" fill="#F8FAFC" stroke="#CBD5E1" />
          <circle cx="16" cy="11.2" r="4.9" fill="#FFFFFF" stroke="#CBD5E1" />
          <circle cx="16" cy="16.4" r="4.2" fill="#FFFFFF" />
        </svg>
      );
    case "bajra":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 23.5v4.5" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="12" y="5.5" width="8" height="18.5" rx="4" fill="#9A8C62" />
          <circle cx="14.2" cy="9" r="1" fill="#E7DFC6" />
          <circle cx="17.8" cy="14" r="1" fill="#E7DFC6" />
          <circle cx="14.2" cy="19" r="1" fill="#E7DFC6" />
        </svg>
      );
    case "jowar":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 22v6" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="16" cy="8.5" r="2.7" fill="#D97706" />
          <circle cx="12.5" cy="11.5" r="2.6" fill="#FDE68A" />
          <circle cx="19.5" cy="11.5" r="2.6" fill="#F59E0B" />
          <circle cx="16" cy="13.5" r="2.8" fill="#FEF3C7" />
          <circle cx="11.8" cy="16" r="2.6" fill="#D97706" />
          <circle cx="20.2" cy="16" r="2.6" fill="#FDE68A" />
          <circle cx="14.5" cy="19" r="2.5" fill="#F59E0B" />
          <circle cx="18" cy="19" r="2.5" fill="#D97706" />
        </svg>
      );
    case "soyabean":
    case "soybean":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M8 22c1-7 7-13 15-14 1.5 6-3 14-11 16-2 .5-4-.5-4-2Z" fill="#65A30D" />
          <circle cx="12.5" cy="19.5" r="2.6" fill="#FDE047" />
          <circle cx="17" cy="15.8" r="2.6" fill="#FEF08A" />
          <circle cx="21" cy="11.8" r="2.3" fill="#FDE047" />
        </svg>
      );
    case "maize":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <ellipse cx="16" cy="14" rx="5.2" ry="9" fill="#FACC15" />
          <path d="M11 15c-2.2 3.5-1.6 9 4.2 12-1.8-4-1.5-8 .8-10.5L11 15Z" fill="#16A34A" />
          <path d="M21 15c2.2 3.5 1.6 9-4.2 12 1.8-4 1.5-8-.8-10.5L21 15Z" fill="#15803D" />
        </svg>
      );
    case "tur":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <circle cx="12.5" cy="14" r="4.6" fill="#D97706" />
          <circle cx="20" cy="14.5" r="4.6" fill="#B45309" />
          <circle cx="16" cy="20.5" r="4.8" fill="#F59E0B" />
        </svg>
      );
    case "gram":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <circle cx="12" cy="15" r="5" fill="#B7864B" />
          <circle cx="20" cy="15.5" r="5" fill="#C99A5E" />
          <circle cx="16" cy="21" r="4.8" fill="#A97A41" />
        </svg>
      );
    case "groundnut":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M11.2 10.2c2.4-2.4 6.2-1.8 7.4.6.8 1.5.5 2.7 1.5 3.7 1 1 2.2.7 3.7 1.5 2.4 1.2 3 5 .6 7.4-2.5 2.5-6.4 2-7.8-.4-.8-1.4-.4-2.6-1.4-3.6s-2.2-.6-3.6-1.4c-2.4-1.4-2.9-5.3-.4-7.8Z"
            fill="#D4A373"
            stroke="#9C6644"
            strokeWidth="1.2"
          />
        </svg>
      );
    case "sugarcane":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M11 27L19 7" stroke="#65A30D" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M15.5 27L23.5 9" stroke="#84CC16" strokeWidth="3.6" strokeLinecap="round" />
          <path
            d="M19 7c-2-2.5-5-3-7-1.5M23.5 9c2.5-1.5 4-1 5 1"
            stroke="#15803D"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      );
    case "grapes":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M16 6v4m0 0c2-1.8 4.2-2 5.8-1"
            stroke="#15803D"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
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
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M22.5 8c.6 7.5-4.5 14.2-13.5 15.5-1.8.2-2.6-1.4-1.2-2.6 5.8-1.6 10.2-6 11.4-12.4.3-1.4 3.2-1.9 3.3-.5Z"
            fill="#FACC15"
            stroke="#CA8A04"
          />
        </svg>
      );
    case "chilli":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M21 8.5c1.5-1.8 3.2-2.2 4.5-1.5"
            stroke="#166534"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M21.5 9.5c2.2 3.2.8 11.5-5.6 15.2-3.5 2-7.4 1.8-8.9.3 3.4-1.1 6.5-3.8 8.3-7.6 1.5-3.1 2-6.2 2.4-7.8.4-1.5 2.7-1.7 3.8-.1Z"
            fill="#DC2626"
          />
        </svg>
      );
    case "turmeric":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M8.5 19.5c0-2.5 2.4-4 5.5-4.5 2-.3 3.4-3.8 6.4-4 2.5-.2 4.2 1.6 3.8 3.8-.4 2.2-2.3 3.5-4 4.2 1.8.8 2.6 2.6 1.6 4.2-1.1 1.8-4 1.7-6.2.8-2.6-1-7.1-.9-7.1-4.5Z"
            fill="#D97706"
          />
        </svg>
      );
    case "pomegranate":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M12 9l1.5-3.5L16 8l2.5-2.5L20 9Z" fill="#9F1239" />
          <circle cx="16" cy="18" r="9.5" fill="#BE123C" />
          <ellipse cx="12.5" cy="14.5" rx="2.6" ry="1.6" fill="#FDA4AF" fillOpacity="0.5" />
        </svg>
      );
    default:
      return <span className="text-2xl leading-none">{emoji ?? "🌱"}</span>;
  }
});

export type CropStudioIconProps = {
  /** Crop id or any English / Marathi / Hindi name. */
  id: string;
  className?: string;
  /** Load eagerly (first visible tiles). */
  eager?: boolean;
  /** Replacement art when the 3D `.webp` is absent from the build manifest. */
  fallback?: ReactNode;
  emoji?: string;
};

/**
 * Renders the transparent 3D studio `.webp` crop render. Only requests files that exist in the
 * build manifest (zero 404s); otherwise renders crisp inline fallback art, never a broken image.
 */
export function CropStudioIcon({
  id,
  className = "size-12",
  eager = false,
  fallback,
  emoji,
}: CropStudioIconProps) {
  const slug = resolveCropStudioSlug(id);
  if (slug && isDiagnoseAssetAvailable(slug)) {
    return (
      <img
        src={`/assets/diagnose/${slug}.webp`}
        alt=""
        width={96}
        height={96}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.10)] dark:drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]`}
      />
    );
  }
  const key = id.trim().toLowerCase();
  return (
    <span className={`${className} inline-flex items-center justify-center`}>
      {fallback ?? <CropGlyphFallback id={key} {...(emoji ? { emoji } : {})} />}
    </span>
  );
}
