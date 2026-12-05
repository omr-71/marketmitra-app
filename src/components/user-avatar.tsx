import { User } from "lucide-react";

type AvatarPalette = {
  from: string;
  to: string;
  accent: string;
  glow: string;
};

const BOTANICAL_PALETTES: readonly AvatarPalette[] = [
  { from: "#14532d", to: "#15803d", accent: "#86efac", glow: "#22c55e" }, // Deep Emerald & Mint
  { from: "#115e59", to: "#0f766e", accent: "#99f6e4", glow: "#14b8a6" }, // Botanical Teal & Sage
  { from: "#365314", to: "#4d7c0f", accent: "#d9f99d", glow: "#84cc16" }, // Harvest Moss & Lime
  { from: "#78350f", to: "#b45309", accent: "#fde68a", glow: "#f59e0b" }, // Warm Amber Earth
  { from: "#1e3a3a", to: "#0f4c5c", accent: "#a7f3d0", glow: "#34d399" }, // Slate Forest & Mint
  { from: "#7c2d12", to: "#9a3412", accent: "#fed7aa", glow: "#fb923c" }, // Terracotta Clay
  { from: "#064e3b", to: "#047857", accent: "#6ee7b7", glow: "#10b981" }, // Pine Canopy & Jade
  { from: "#1e3a5f", to: "#0e7490", accent: "#a5f3fc", glow: "#38bdf8" }, // Deep River & Sky Mint
];

/**
 * Deterministic 32-bit FNV-1a + Murmur-style avalanche hash so distinct user IDs
 * or names always map to visually distinct, reproducible avatars across reloads.
 */
function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function getInitials(name?: string | null): string {
  const cleaned = name?.trim() ?? "";
  if (!cleaned) return "";
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

function renderBotanicalMotif(motif: number, accent: string, glow: string) {
  switch (motif) {
    case 0:
      // Sweeping botanical leaf arc + subtle vein & orbital seed dot
      return (
        <>
          <path
            d="M14 64 C20 28, 44 14, 72 16 C64 44, 48 64, 14 64 Z"
            fill={accent}
            fillOpacity="0.16"
          />
          <path
            d="M18 62 C34 44, 48 30, 68 18"
            stroke={accent}
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="22" cy="22" r="3.5" fill={accent} fillOpacity="0.55" />
        </>
      );
    case 1:
      // Split geometric orbital arcs + twin sprout leaves
      return (
        <>
          <circle
            cx="40"
            cy="40"
            r="30"
            stroke={accent}
            strokeOpacity="0.24"
            strokeWidth="1.5"
            strokeDasharray="24 14"
            fill="none"
          />
          <path
            d="M40 68 C40 50, 24 44, 16 32 C30 32, 40 42, 40 54 C40 42, 52 28, 66 26 C60 42, 48 52, 40 68 Z"
            fill={accent}
            fillOpacity="0.16"
          />
        </>
      );
    case 2:
      // Agricultural contour terraces + luminous corner arc
      return (
        <>
          <path
            d="M-4 52 Q24 38 46 52 T88 46"
            stroke={accent}
            strokeOpacity="0.34"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M-4 64 Q26 50 50 64 T88 58"
            stroke={accent}
            strokeOpacity="0.22"
            strokeWidth="2"
            fill="none"
          />
          <circle cx="62" cy="18" r="14" fill={glow} fillOpacity="0.22" />
        </>
      );
    case 3:
      // Four-petal botanical compass medallion
      return (
        <>
          <path
            d="M40 10 C47 24, 56 33, 70 40 C56 47, 47 56, 40 70 C33 56, 24 47, 10 40 C24 33, 33 24, 40 10 Z"
            fill={accent}
            fillOpacity="0.14"
            stroke={accent}
            strokeOpacity="0.32"
            strokeWidth="1.2"
          />
          <circle
            cx="40"
            cy="40"
            r="22"
            stroke={accent}
            strokeOpacity="0.22"
            strokeWidth="1.2"
            fill="none"
          />
        </>
      );
    case 4:
      // Rising harvest crescent + sun dot + geometric lines
      return (
        <>
          <circle cx="60" cy="22" r="16" fill={glow} fillOpacity="0.24" />
          <path
            d="M8 66 A38 38 0 0 1 74 52"
            stroke={accent}
            strokeOpacity="0.36"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M14 74 A44 44 0 0 1 78 62"
            stroke={accent}
            strokeOpacity="0.22"
            strokeWidth="1.5"
            fill="none"
          />
        </>
      );
    default:
      // Overlapping translucent geometric rings + organic arc
      return (
        <>
          <circle cx="24" cy="24" r="20" fill={accent} fillOpacity="0.12" />
          <circle cx="58" cy="58" r="22" fill={glow} fillOpacity="0.18" />
          <path
            d="M14 58 C28 54, 48 34, 62 14"
            stroke={accent}
            strokeOpacity="0.35"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
        </>
      );
  }
}

export function UserAvatar({
  seed,
  name,
  className = "size-14 rounded-2xl md:size-20 md:rounded-[1.75rem]",
  textClassName = "text-lg md:text-2xl",
}: {
  seed?: string | null | undefined;
  name?: string | null | undefined;
  className?: string;
  textClassName?: string;
}) {
  const normalizedSeed = (seed || name || "marketmitra-farmer").trim().toLowerCase();
  const hash = hashSeed(normalizedSeed);

  const palette = BOTANICAL_PALETTES[hash % BOTANICAL_PALETTES.length]!;
  const motif = (hash >>> 4) % 6;
  const rotation = ((hash >>> 9) % 4) * 90;
  const ringVariant = (hash >>> 12) % 3;
  const initials = getInitials(name);

  return (
    <div
      className={`relative grid shrink-0 place-items-center overflow-hidden select-none ring-1 ring-white/25 shadow-[var(--shadow-float)] ${className}`}
      style={{
        backgroundImage: `linear-gradient(145deg, ${palette.from} 0%, ${palette.to} 100%)`,
      }}
      aria-hidden="true"
    >
      {/* Deterministic geometric & botanical signature layer */}
      <svg
        viewBox="0 0 80 80"
        className="pointer-events-none absolute inset-0 size-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g transform={`rotate(${rotation} 40 40)`}>
          {renderBotanicalMotif(motif, palette.accent, palette.glow)}
        </g>

        {/* Subtle inner specular rim ring */}
        <circle
          cx="40"
          cy="40"
          r="35"
          fill="none"
          stroke={palette.accent}
          strokeOpacity={ringVariant === 0 ? "0.28" : "0.22"}
          strokeWidth="1.2"
          strokeDasharray={
            ringVariant === 1 ? "32 12" : ringVariant === 2 ? "4 6" : undefined
          }
        />
      </svg>

      {/* Soft top-glass sheen */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 100%)",
        }}
      />

      {/* Crisp centered monogram initials or icon fallback */}
      <span
        className={`relative z-10 font-display font-extrabold tracking-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.28)] ${textClassName}`}
      >
        {initials || <User className="size-6 md:size-8" />}
      </span>
    </div>
  );
}
