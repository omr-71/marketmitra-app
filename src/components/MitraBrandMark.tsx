import { useId } from "react";

/**
 * Redesigned Emerald Orbital Mitra AI Brand Mark (Echo-inspired tilted ring + crisp spark).
 * Reusable at 22px, 24px, 36px, 56px, and 58px (with optional `glow` aura for the hero start screen).
 * Pure lightweight vector SVG — zero external image flicker, zero black boxes, razor-sharp in Dark & Light.
 */
export function MitraBrandMark({
  size = 40,
  glow = false,
  className = "",
}: {
  size?: number;
  glow?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const coreId = `mm-core-${uid}`;
  const ringId = `mm-ring-${uid}`;
  const sparkId = `mm-spark-${uid}`;
  const clipBackId = `mm-back-${uid}`;
  const clipFrontId = `mm-front-${uid}`;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-grid shrink-0 place-items-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {glow && (
        <span
          aria-hidden="true"
          className="mm-mitra-logo-halo pointer-events-none absolute rounded-full"
          style={{
            inset: "-42%",
            background:
              "radial-gradient(circle, rgba(16, 185, 129, 0.36) 0%, rgba(52, 211, 153, 0.14) 38%, transparent 72%)",
          }}
        />
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 block size-full overflow-visible"
      >
        <defs>
          {/* Deep emerald glass core */}
          <linearGradient id={coreId} x1="10" y1="8" x2="38" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#14533C" />
            <stop offset="48%" stopColor="#059669" />
            <stop offset="100%" stopColor="#043225" />
          </linearGradient>

          {/* Luminous tilted orbital ring */}
          <linearGradient id={ringId} x1="6" y1="36" x2="43" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="45%" stopColor="#34D399" />
            <stop offset="78%" stopColor="#A7F3D0" />
            <stop offset="100%" stopColor="#6EE7B7" />
          </linearGradient>

          {/* Crisp emerald-white 4-point spark */}
          <linearGradient
            id={sparkId}
            x1="19"
            y1="16"
            x2="31"
            y2="28"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#D1FAE5" />
          </linearGradient>

          {/* Upper half clip for back orbital pass (behind sphere) */}
          <clipPath id={clipBackId}>
            <rect x="0" y="0" width="48" height="24" transform="rotate(-24 24 24)" />
          </clipPath>

          {/* Lower half clip for front orbital pass (in front of sphere) */}
          <clipPath id={clipFrontId}>
            <rect x="0" y="24" width="48" height="24" transform="rotate(-24 24 24)" />
          </clipPath>
        </defs>

        {/* Back arc of sweeping tilted orbital ring */}
        <g clipPath={`url(#${clipBackId})`}>
          <ellipse
            cx="24"
            cy="24"
            rx="21.5"
            ry="7.4"
            transform="rotate(-24 24 24)"
            stroke={`url(#${ringId})`}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeOpacity="0.62"
          />
        </g>

        {/* Circular dark-emerald glass core sphere */}
        <circle cx="24" cy="24" r="14.5" fill={`url(#${coreId})`} />

        {/* Subtle inner glass rim highlight */}
        <circle cx="24" cy="24" r="14" stroke="rgba(167, 243, 208, 0.34)" strokeWidth="0.9" />

        {/* Soft specular top-left sheen */}
        <ellipse
          cx="19.5"
          cy="17"
          rx="6.5"
          ry="3.4"
          transform="rotate(-28 19.5 17)"
          fill="rgba(255, 255, 255, 0.16)"
        />

        {/* Crisp offset 4-point star/spark glyph inside core */}
        <path
          d="M25.5 15.2C25.85 18.65 27.35 20.15 30.8 20.5C27.35 20.85 25.85 22.35 25.5 25.8C25.15 22.35 23.65 20.85 20.2 20.5C23.65 20.15 25.15 18.65 25.5 15.2Z"
          fill={`url(#${sparkId})`}
        />

        {/* Tiny companion accent dot (organic leaf-bud nod) */}
        <circle cx="19.2" cy="27.2" r="1.45" fill="#A7F3D0" fillOpacity="0.9" />

        {/* Front arc of sweeping tilted orbital ring */}
        <g clipPath={`url(#${clipFrontId})`}>
          <ellipse
            cx="24"
            cy="24"
            rx="21.5"
            ry="7.4"
            transform="rotate(-24 24 24)"
            stroke={`url(#${ringId})`}
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Thin specular light crest along front rim */}
          <path
            d="M11 30.6C16.5 32.8 26.8 31.4 34.8 27.2"
            stroke="#ECFDF5"
            strokeWidth="0.95"
            strokeLinecap="round"
            strokeOpacity="0.68"
          />
        </g>
      </svg>
    </span>
  );
}

/** Backwards-compatible alias */
export const MitraAILogo = MitraBrandMark;
