import { memo, useId } from "react";

type CrestPalette = { c1: string; c2: string };

const STATE_PALETTES: Record<string, CrestPalette> = {
  OD: { c1: "#0f766e", c2: "#115e59" },
  WB: { c1: "#2563eb", c2: "#1e3a8a" },
  CG: { c1: "#16a34a", c2: "#14532d" },
  JH: { c1: "#059669", c2: "#064e3b" },
  KA: { c1: "#d97706", c2: "#92400e" },
  TN: { c1: "#0891b2", c2: "#164e63" },
  KL: { c1: "#15803d", c2: "#064e3b" },
  UP: { c1: "#ea580c", c2: "#9a3412" },
  MP: { c1: "#ca8a04", c2: "#713f12" },
  RJ: { c1: "#e11d48", c2: "#881337" },
  GJ: { c1: "#0284c7", c2: "#0c4a6e" },
  PB: { c1: "#4f46e5", c2: "#312e81" },
  HR: { c1: "#0d9488", c2: "#134e4a" },
  BR: { c1: "#b45309", c2: "#78350f" },
  TS: { c1: "#db2777", c2: "#831843" },
  AP: { c1: "#7c3aed", c2: "#4c1d95" },
  AS: { c1: "#10b981", c2: "#065f46" },
  MH: { c1: "#f97316", c2: "#0b6e46" },
  HP: { c1: "#0284c7", c2: "#1e3a8a" },
};

const FALLBACK_PALETTES: readonly CrestPalette[] = [
  { c1: "#0f766e", c2: "#115e59" },
  { c1: "#2563eb", c2: "#1e3a8a" },
  { c1: "#16a34a", c2: "#14532d" },
  { c1: "#d97706", c2: "#92400e" },
  { c1: "#7c3aed", c2: "#4c1d95" },
];

function resolveStatePalette(code: string): CrestPalette {
  const upper = code.trim().toUpperCase();
  const hit = STATE_PALETTES[upper];
  if (hit) return hit;
  let hash = 0;
  for (let i = 0; i < upper.length; i += 1) {
    hash = (hash * 31 + upper.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length]!;
}

export const StatePortalCrest = memo(function StatePortalCrest({
  stateCode,
  size = 36,
  className = "",
}: {
  stateCode: string;
  size?: number;
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const code = (stateCode || "IN").trim().toUpperCase().slice(0, 2);
  const { c1, c2 } = resolveStatePalette(code);
  const gradId = `sc_${code}_${uid}`;

  return (
    <svg
      viewBox="0 0 36 36"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={{ borderRadius: 10, boxShadow: "0 2px 6px rgba(0,0,0,0.12)" }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill={`url(#${gradId})`} />
      <path
        d="M7 27c4-2 8-2 11 0s7 2 11 0"
        fill="none"
        stroke="rgba(255,255,255,0.38)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <text
        x="18"
        y="19.5"
        textAnchor="middle"
        fontFamily="Inter, system-ui, sans-serif"
        fontSize="11.5"
        fontWeight="800"
        fill="#fff"
        letterSpacing="-0.03em"
      >
        {code}
      </text>
    </svg>
  );
});
