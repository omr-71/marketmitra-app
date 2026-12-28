import { memo, useId } from "react";

export type WeatherIconKind =
  "sun" | "partly" | "cloud" | "moon" | "rain" | "storm" | "fog" | "sunrise" | "sunset";

export function wmoToWeatherIconKind(
  code: number | null | undefined,
  isDay?: boolean | null,
): WeatherIconKind {
  if (code == null) return isDay === false ? "moon" : "partly";
  if (code >= 95) return "storm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 86)) return "rain";
  if (code >= 45 && code <= 48) return "fog";
  if (code === 3) return "cloud";
  if (isDay === false) return "moon";
  if (code === 0) return "sun";
  return "partly";
}

export const WeatherGlyph = memo(function WeatherGlyph({
  kind,
  size = 24,
  className = "",
}: {
  kind: WeatherIconKind;
  size?: number;
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  if (kind === "sun") {
    const gSun = `mm_sun_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <radialGradient id={gSun} cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#f59e0b" />
          </radialGradient>
        </defs>
        <circle cx="16" cy="16" r="7.5" fill={`url(#${gSun})`} />
        <g stroke="#fbbf24" strokeWidth="2.1" strokeLinecap="round">
          <line x1="16" y1="3.2" x2="16" y2="5.6" />
          <line x1="16" y1="26.4" x2="16" y2="28.8" />
          <line x1="3.2" y1="16" x2="5.6" y2="16" />
          <line x1="26.4" y1="16" x2="28.8" y2="16" />
          <line x1="6.9" y1="6.9" x2="8.7" y2="8.7" />
          <line x1="23.3" y1="23.3" x2="25.1" y2="25.1" />
          <line x1="25.1" y1="6.9" x2="23.3" y2="8.7" />
          <line x1="8.7" y1="23.3" x2="6.9" y2="25.1" />
        </g>
      </svg>
    );
  }

  if (kind === "moon") {
    const gMoon = `mm_moon_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gMoon} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="100%" stopColor="#93c5fd" />
          </linearGradient>
        </defs>
        <path
          d="M21.8 19.6A8.6 8.6 0 0 1 12.4 7a8.8 8.8 0 1 0 12.6 11.4 8.4 8.4 0 0 1-3.2 1.2z"
          fill={`url(#${gMoon})`}
        />
        <circle cx="23.5" cy="9" r="1.1" fill="#fde68a" />
        <circle cx="26" cy="13" r="0.8" fill="#e0f2fe" />
      </svg>
    );
  }

  if (kind === "partly") {
    const gSun = `mm_psun_${uid}`;
    const gCloud = `mm_pcloud_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <radialGradient id={gSun} cx="38%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#f59e0b" />
          </radialGradient>
          <linearGradient id={gCloud} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>
        <circle cx="20.5" cy="11.5" r="5.4" fill={`url(#${gSun})`} />
        <path
          d="M9.6 24.5h12.6a4.4 4.4 0 0 0 .8-8.7 5.8 5.8 0 0 0-11.2-1.4 4.3 4.3 0 0 0-2.2 10.1z"
          fill={`url(#${gCloud})`}
        />
      </svg>
    );
  }

  if (kind === "cloud") {
    const gCloud = `mm_cld_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gCloud} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
        </defs>
        <path
          d="M8.8 23.8h14.4a4.6 4.6 0 0 0 .9-9.1 6.2 6.2 0 0 0-12-1.6 4.5 4.5 0 0 0-3.3 10.7z"
          fill={`url(#${gCloud})`}
        />
      </svg>
    );
  }

  if (kind === "rain") {
    const gCloud = `mm_rcloud_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gCloud} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <path
          d="M8.5 20h14.8a4.2 4.2 0 0 0 .8-8.3 5.8 5.8 0 0 0-11.3-1.4A4.2 4.2 0 0 0 8.5 20z"
          fill={`url(#${gCloud})`}
        />
        <g stroke="#38bdf8" strokeWidth="2.1" strokeLinecap="round">
          <line x1="11.5" y1="22.8" x2="10.2" y2="27.2" />
          <line x1="16.8" y1="22.8" x2="15.5" y2="27.2" />
          <line x1="22.1" y1="22.8" x2="20.8" y2="27.2" />
        </g>
      </svg>
    );
  }

  if (kind === "storm") {
    const gCloud = `mm_scloud_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gCloud} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
        </defs>
        <path
          d="M8.5 19.5h14.8a4.2 4.2 0 0 0 .8-8.3 5.8 5.8 0 0 0-11.3-1.4A4.2 4.2 0 0 0 8.5 19.5z"
          fill={`url(#${gCloud})`}
        />
        <path d="M16.8 19.5l-3 5.2h2.7l-1.3 4.5 5-6.6h-2.9l1.5-3.1z" fill="#facc15" />
      </svg>
    );
  }

  if (kind === "fog") {
    const gCloud = `mm_fcloud_${uid}`;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gCloud} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f1f5f9" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
        </defs>
        <path
          d="M9 18.2h14a3.8 3.8 0 0 0 .7-7.5 5.3 5.3 0 0 0-10.3-1.2A3.8 3.8 0 0 0 9 18.2z"
          fill={`url(#${gCloud})`}
        />
        <g stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round">
          <line x1="7" y1="22.5" x2="25" y2="22.5" />
          <line x1="10" y1="26.5" x2="22" y2="26.5" />
        </g>
      </svg>
    );
  }

  // sunrise / sunset
  const gOrb = `mm_orb_${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gOrb} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>
      </defs>
      <path d="M8.5 21a7.5 7.5 0 0 1 15 0z" fill={`url(#${gOrb})`} />
      <line
        x1="4"
        y1="21.5"
        x2="28"
        y2="21.5"
        stroke="#fbbf24"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {kind === "sunrise" ? (
        <path
          d="M16 11V5.5m0 0l-2.5 2.5M16 5.5l2.5 2.5"
          fill="none"
          stroke="#fde047"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M16 5.5V11m0 0l-2.5-2.5M16 11l2.5-2.5"
          fill="none"
          stroke="#fb923c"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
});
