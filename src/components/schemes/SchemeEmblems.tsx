import { memo, useId } from "react";
import type { SchemeCategoryId } from "@/lib/schemes";

export const EMBLEMS = {
  "namo-shetkari": {
    c1: "#f97316",
    c2: "#0b6e46",
    art: `<path d="M22 8l12 4.5v8.5c0 8-5.2 13.4-12 15.5C15.2 34.4 10 29 10 21v-8.5L22 8z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="1.6"/><path d="M15 26c1.5-5 4-8 7-9 3 1 5.5 4 7 9" fill="none" stroke="#fde047" stroke-width="2" stroke-linecap="round"/><path d="M16 27a6 6 0 0 1 12 0" fill="#fde047" fill-opacity="0.9"/>`,
  },
  kcc: {
    c1: "#3b82f6",
    c2: "#1e3a8a",
    art: `<rect x="8" y="12" width="28" height="20" rx="4" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.7"/><rect x="12.5" y="17" width="7" height="6" rx="1.4" fill="#fbbf24"/><path d="M26 18.5a4 4 0 0 1 0 5M29 16a7 7 0 0 1 0 10" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>`,
  },
  "pm-kisan": {
    c1: "#12a165",
    c2: "#064a2f",
    art: `<circle cx="22" cy="22" r="11" fill="rgba(255,255,255,0.15)" stroke="#fde047" stroke-width="1.7"/><circle cx="22" cy="22" r="3.2" fill="#fde047"/><path d="M14 27c-1-5 1-10 5-13M30 27c1-5-1-10-5-13" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
  },
  "crop-insurance": {
    c1: "#0ea5e9",
    c2: "#0f766e",
    art: `<path d="M22 8l12 4.6v8.4c0 7.7-5 13-12 15-7-2-12-7.3-12-15v-8.4L22 8z" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.7"/><path d="M22 14c-3.5 4.2-5 6.8-5 9a5 5 0 0 0 10 0c0-2.2-1.5-4.8-5-9z" fill="#e0f2fe"/><path d="M22 25v-4M22 22c1.8-1 2.6-2 3-3" stroke="#0f766e" stroke-width="1.5" stroke-linecap="round"/>`,
  },
  "agristack-id": {
    c1: "#334155",
    c2: "#0b6e46",
    art: `<rect x="9" y="11" width="26" height="22" rx="4" fill="rgba(255,255,255,0.14)" stroke="#fff" stroke-width="1.6"/><path d="M14 19v-3h3M30 19v-3h-3M14 25v3h3M30 25v3h-3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="22" cy="22" r="3.2" fill="#34d399"/>`,
  },
  "pm-dhan-dhaanya": {
    c1: "#f59e0b",
    c2: "#b45309",
    art: `<path d="M13 28V22M18 28V17M23 28V13M28 28V19" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M10 31c4 3 20 3 24 0" fill="none" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  "mahadbt-tractors": {
    c1: "#ea580c",
    c2: "#9a3412",
    art: `<circle cx="15" cy="27" r="5.5" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="29" cy="29" r="3.5" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M14 21v-7h8l3 7h6v4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 14v-3h3" stroke="#fed7aa" stroke-width="2" stroke-linecap="round"/>`,
  },
  "farmer-accident": {
    c1: "#f43f5e",
    c2: "#9f1239",
    art: `<path d="M22 8l12 4.5v8.5c0 7.7-5 13-12 15-7-2-12-7.3-12-15v-8.5L22 8z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="1.6"/><path d="M22 16v11M16.5 21.5h11" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>`,
  },
  "mahadbt-drip": {
    c1: "#06b6d4",
    c2: "#0369a1",
    art: `<path d="M16 12c-3 4.4-4.5 7-4.5 9.2a4.5 4.5 0 0 0 9 0C20.5 19 19 16.4 16 12z" fill="#e0f2fe"/><path d="M27.5 18c-2.2 3.2-3.3 5-3.3 6.7a3.3 3.3 0 0 0 6.6 0c0-1.7-1.1-3.5-3.3-6.7z" fill="#7dd3fc"/><path d="M11 31h22" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3 3"/>`,
  },
  "agri-infra": {
    c1: "#8b5cf6",
    c2: "#4c1d95",
    art: `<path d="M12 31V18a10 10 0 0 1 20 0v13" fill="rgba(255,255,255,0.16)" stroke="#fff" stroke-width="1.9"/><path d="M17 31v-9h10v9M9 31h26" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>`,
  },
  "rural-godown": {
    c1: "#0f766e",
    c2: "#134e4a",
    art: `<path d="M9 19L22 10l13 9v13H9V19z" fill="rgba(255,255,255,0.15)" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/><path d="M15 28h14M15 24h14M15 20h14" stroke="#99f6e4" stroke-width="2" stroke-linecap="round"/>`,
  },
  "organic-pkvy": {
    c1: "#22c55e",
    c2: "#15803d",
    art: `<ellipse cx="22" cy="17" rx="4.5" ry="7.5" fill="#fff" fill-opacity="0.9"/><ellipse cx="16" cy="24" rx="4.5" ry="7.5" transform="rotate(-48 16 24)" fill="#bbf7d0"/><ellipse cx="28" cy="24" rx="4.5" ry="7.5" transform="rotate(48 28 24)" fill="#86efac"/>`,
  },
  "pm-aasha": {
    c1: "#d97706",
    c2: "#78350f",
    art: `<path d="M22 11v21M12 16h20M15 32h14" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M12 16l-3.5 7h7L12 16zM32 16l-3.5 7h7L32 16z" fill="#fde68a" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>`,
  },
  ksk: {
    c1: "#14b8a6",
    c2: "#0f766e",
    art: `<path d="M10 17l3-6h18l3 6" fill="rgba(255,255,255,0.22)" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 20v12h20V20M19 32v-6h6v6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  "farmer-pension": {
    c1: "#6366f1",
    c2: "#312e81",
    art: `<path d="M13 24a9 9 0 0 1 18 0" fill="#fbbf24"/><path d="M10 27c3.5 4 20.5 4 24 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
  },
  "solar-lease": {
    c1: "#0284c7",
    c2: "#075985",
    art: `<circle cx="31" cy="12" r="3.5" fill="#fde047"/><path d="M10 29l5-10h14l-5 10H10z" fill="rgba(255,255,255,0.2)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M17.5 19l-5 10M23 19l-5 10M12.5 24h14" stroke="#bae6fd" stroke-width="1.2"/>`,
  },
  "fish-farmer-id": {
    c1: "#0ea5e9",
    c2: "#1d4ed8",
    art: `<path d="M10 20c4.5-6 12-6 17 0-5 6-12.5 6-17 0z" fill="#fff" fill-opacity="0.9"/><path d="M27 20l6-4.5v9L27 20z" fill="#bae6fd"/><path d="M10 29c3 1.8 6 1.8 9 0s6-1.8 9 0 4 1 6 0" fill="none" stroke="#e0f2fe" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  "pm-vishwakarma": {
    c1: "#78716c",
    c2: "#292524",
    art: `<circle cx="22" cy="19" r="5" fill="none" stroke="#fde68a" stroke-width="2.4"/><path d="M22 10v3M22 25v3M13 19h3M28 19h3" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round"/><path d="M12 31h20l-2-4H14l-2 4z" fill="#fff"/>`,
  },
} as const;

export type EmblemKey = keyof typeof EMBLEMS;

const SLUG_TO_EMBLEM: Record<string, EmblemKey> = {
  "namo-shetkari": "namo-shetkari",
  "namo-shetkari-mahasanman": "namo-shetkari",
  nsmny: "namo-shetkari",
  kcc: "kcc",
  "pm-kisan": "pm-kisan",
  pmfby: "crop-insurance",
  "crop-insurance": "crop-insurance",
  "agristack-farmer-id": "agristack-id",
  "agristack-id": "agristack-id",
  agristack: "agristack-id",
  "pm-ddky": "pm-dhan-dhaanya",
  "pm-dhan-dhaanya": "pm-dhan-dhaanya",
  "pm-dhan-dhaanya-krishi-yojana": "pm-dhan-dhaanya",
  "mh-farm-mechanization": "mahadbt-tractors",
  "mahadbt-farm-machinery": "mahadbt-tractors",
  "mahadbt-tractors": "mahadbt-tractors",
  smam: "mahadbt-tractors",
  "mh-gopinath-munde-apghat": "farmer-accident",
  "farmer-accident": "farmer-accident",
  "mh-micro-irrigation": "mahadbt-drip",
  "mahadbt-micro-irrigation": "mahadbt-drip",
  "mahadbt-drip": "mahadbt-drip",
  pmksy: "mahadbt-drip",
  "pmksy-pdmc": "mahadbt-drip",
  aif: "agri-infra",
  rkvy: "agri-infra",
  "agri-infra": "agri-infra",
  "ami-storage": "rural-godown",
  pmfme: "rural-godown",
  "rural-godown": "rural-godown",
  pkvy: "organic-pkvy",
  "organic-pkvy": "organic-pkvy",
  "natural-farming": "organic-pkvy",
  "soil-health": "organic-pkvy",
  "soil-health-card": "organic-pkvy",
  "nmeo-oilseeds": "organic-pkvy",
  "pulses-mission": "organic-pkvy",
  midh: "organic-pkvy",
  "pm-aasha": "pm-aasha",
  enam: "pm-aasha",
  "pm-kisan-samriddhi-kendra": "ksk",
  "fpo-10000": "ksk",
  ksk: "ksk",
  "pm-kmy": "farmer-pension",
  "farmer-pension": "farmer-pension",
  kusum: "solar-lease",
  "pm-kusum": "solar-lease",
  pmkusum: "solar-lease",
  "pm-kusum-feeder": "solar-lease",
  "magel-tyala-solar-pump": "solar-lease",
  "magel-tyala-saur-krishi-pump": "solar-lease",
  "solar-lease": "solar-lease",
  "pm-matsya-kisan-samridhi": "fish-farmer-id",
  pmmsy: "fish-farmer-id",
  "fish-farmer-id": "fish-farmer-id",
  "pm-vishwakarma-agri": "pm-vishwakarma",
  "pm-vishwakarma": "pm-vishwakarma",
  "namo-drone-didi": "pm-vishwakarma",
  "mh-drought-relief": "crop-insurance",
  nbhm: "pm-dhan-dhaanya",
  nlm: "pm-dhan-dhaanya",
  "rashtriya-gokul": "pm-dhan-dhaanya",
};

const CATEGORY_TO_EMBLEM: Record<SchemeCategoryId, EmblemKey> = {
  cash: "pm-kisan",
  insurance: "crop-insurance",
  loans: "kcc",
  solar: "solar-lease",
  irrigation: "mahadbt-drip",
  machinery: "mahadbt-tractors",
  organic: "organic-pkvy",
  livestock: "fish-farmer-id",
  storage: "rural-godown",
  market: "ksk",
};

export const SchemeEmblem = memo(function SchemeEmblem({
  slug,
  category,
  size = 44,
  className = "",
}: {
  slug: string;
  category: SchemeCategoryId;
  size?: number;
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeSlug = typeof slug === "string" ? slug.trim().toLowerCase() : "";
  const key: EmblemKey = SLUG_TO_EMBLEM[safeSlug] ?? CATEGORY_TO_EMBLEM[category] ?? "pm-kisan";
  const e = EMBLEMS[key];
  const gId = `g_${key}_${uid}`;
  const sId = `s_${key}_${uid}`;

  return (
    <svg
      viewBox="0 0 44 44"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={e.c1} />
          <stop offset="100%" stopColor={e.c2} />
        </linearGradient>
        <linearGradient id={sId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
          <stop offset="50%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      <rect width="44" height="44" rx="12" fill={`url(#${gId})`} />
      <rect width="44" height="44" rx="12" fill={`url(#${sId})`} />
      <g dangerouslySetInnerHTML={{ __html: e.art }} />
    </svg>
  );
});
