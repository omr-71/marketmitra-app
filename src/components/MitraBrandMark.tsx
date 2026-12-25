/**
 * Unified bespoke Mitra AI logo evolved directly from MarketMitra's real two-leaf sprout icon.
 * Preserves the symmetrical two-leaf sprout curving left and right while transforming the center
 * stem into a sculpted 3-bar acoustic voice/AI pulse — zero glued corner badges, zero sparkles.
 */
export function MitraAILogo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center select-none ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: "30%",
        background: "linear-gradient(145deg, #34D399 0%, #10B981 42%, #047857 100%)",
        boxShadow:
          "inset 0 1px 1px rgba(255, 255, 255, 0.42), 0 8px 20px -6px rgba(16, 185, 129, 0.52)",
      }}
    >
      <svg
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="text-white"
      >
        {/* Symmetrical two-leaf MarketMitra sprout */}
        <path
          d="M15.4 14.9C11.4 14.6 7.4 12.6 5.9 8.2C10.3 7.5 14 9.7 15.6 13.9C15.7 14.2 15.6 14.9 15.4 14.9Z"
          fill="currentColor"
        />
        <path
          d="M16.1 14.3C16.3 9.2 20.6 5.4 26.2 5.4C25.9 10.9 22 14.6 16.6 14.9C16.3 14.9 16.1 14.6 16.1 14.3Z"
          fill="currentColor"
        />
        {/* Sculpted 3-bar voice/AI pulse rising seamlessly from the sprout base */}
        <rect x="8.6" y="17.8" width="2.7" height="7.2" rx="1.35" fill="currentColor" />
        <rect x="14.65" y="13.6" width="2.7" height="12.6" rx="1.35" fill="currentColor" />
        <rect x="20.7" y="17.8" width="2.7" height="7.2" rx="1.35" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Backwards-compatible alias */
export const MitraBrandMark = MitraAILogo;
