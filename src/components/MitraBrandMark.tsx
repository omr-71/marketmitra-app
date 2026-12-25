import { MARKETMITRA_LOGO_SRC } from "@/components/brand";

/**
 * Unified Mitra AI brand mark embedding the EXACT real MarketMitra logo asset
 * (`src/assets/marketmitra-logo-256.png`) inside a clean emerald rounded-square badge
 * with two delicate upper-right curved voice-signal arcs.
 * Zero hand-drawn sprout/cactus paths, zero corner sticker badges, zero sparkles.
 */
export function MitraBrandMark({
  size = 40,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const arcSize = Math.round(size * 0.44);

  return (
    <span
      aria-hidden="true"
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden select-none ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: "28%",
        background: "linear-gradient(145deg, #34D399 0%, #10B981 48%, #047857 100%)",
        boxShadow:
          "inset 0 1px 0 rgba(255, 255, 255, 0.38), 0 4px 12px -4px rgba(5, 150, 105, 0.45)",
      }}
    >
      {/* Real MarketMitra logo asset verbatim */}
      <img
        src={MARKETMITRA_LOGO_SRC}
        alt=""
        width={size}
        height={size}
        loading="eager"
        decoding="sync"
        className="size-full scale-[1.16] object-contain"
        style={{ display: "block" }}
      />

      {/* Only two delicate curved voice-signal arcs in the upper-right */}
      <svg
        width={arcSize}
        height={arcSize}
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute top-[2px] right-[2px]"
      >
        <path
          d="M8.5 5.2C10.1 5.7 11.3 6.9 11.8 8.5"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
        <path
          d="M8.8 2.4C11.7 3.2 13.8 5.3 14.6 8.2"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeOpacity="0.5"
        />
      </svg>
    </span>
  );
}

/** Backwards-compatible alias */
export const MitraAILogo = MitraBrandMark;
