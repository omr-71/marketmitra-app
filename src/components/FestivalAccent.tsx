import { memo } from "react";

import type { FestivalBadgeType, FestivalConfig } from "@/lib/festivals";

/**
 * Hand-crafted minimal Apple-grade inline SVG micro-badges (20–22px) perched cleanly
 * on the corner of `/home`'s floating greeting pill. Strictly decorative.
 */
export const FestivalAccent = memo(function FestivalAccent({
  badgeType,
}: {
  badgeType: FestivalBadgeType;
}) {
  if (badgeType === "none") return null;

  if (badgeType === "santa-cap") {
    return (
      <span className="mm-festival-pill-badge mm-festival-santa-cap" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path
            d="M4.5 16.5C5.2 10.6 9.5 6.4 15.6 5.6c1.4-.2 2.9.2 3.8 1.3.4.5.1 1.3-.5 1.3-1.8 0-3.1.9-3.9 2.3l2.1 5.7c.2.6-.2 1.3-.9 1.3H5.5c-.6 0-1.1-.4-1-1z"
            fill="#DC2626"
          />
          <rect
            x="3.5"
            y="15.8"
            width="15"
            height="3.2"
            rx="1.6"
            fill="#FFFFFF"
            stroke="#E5E7EB"
            strokeWidth="0.6"
          />
          <circle cx="19.3" cy="7.5" r="2.2" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="0.6" />
        </svg>
      </span>
    );
  }

  if (badgeType === "diya") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
          <path
            d="M12 3.5c1.8 2.4 2.7 4.2 2.7 5.7a2.7 2.7 0 01-5.4 0c0-1.5.9-3.3 2.7-5.7z"
            fill="#F59E0B"
          />
          <path
            d="M12 6.2c.8 1.2 1.2 2.1 1.2 2.9a1.2 1.2 0 01-2.4 0c0-.8.4-1.7 1.2-2.9z"
            fill="#FEF3C7"
          />
          <path d="M4.5 13.5h15c-.8 3.6-3.8 6-7.5 6s-6.7-2.4-7.5-6z" fill="#B45309" />
          <path d="M5.5 13.5h13" stroke="#FCD34D" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (badgeType === "kite") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
          <path d="M12 3l7.5 7.5L12 18l-7.5-7.5L12 3z" fill="#F97316" />
          <path d="M12 3l7.5 7.5H12V3z" fill="#FBBF24" />
          <path
            d="M12 18c-.5 1.8.8 2.5 1.5 3.5"
            stroke="#EA580C"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (badgeType === "tricolor") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
          <circle cx="12" cy="12" r="8.5" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="0.8" />
          <path d="M4.6 8.5a8.5 8.5 0 0114.8 0H4.6z" fill="#FF9933" />
          <path d="M4.6 15.5a8.5 8.5 0 0014.8 0H4.6z" fill="#138808" />
          <circle cx="12" cy="12" r="2" stroke="#1D4ED8" strokeWidth="1.2" />
        </svg>
      </span>
    );
  }

  if (badgeType === "gudi") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
          <path d="M8.5 20.5L14 6.5" stroke="#92400E" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M11 7.5c2.5-1.5 5.2-.8 7 .8l-2.5 5.5c-2.2-.8-4-1.2-5.5-.3L11 7.5z"
            fill="#EA580C"
          />
          <circle cx="14.2" cy="5.5" r="2.3" fill="#F59E0B" />
        </svg>
      </span>
    );
  }

  if (badgeType === "gulal") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none">
          <circle cx="9" cy="10" r="4.2" fill="#EC4899" fillOpacity="0.9" />
          <circle cx="15.5" cy="10.5" r="3.6" fill="#F59E0B" fillOpacity="0.9" />
          <circle cx="12" cy="15.5" r="3.6" fill="#10B981" fillOpacity="0.9" />
        </svg>
      </span>
    );
  }

  if (badgeType === "lotus") {
    return (
      <span className="mm-festival-pill-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
          <path d="M12 5c2.2 3 2.8 6.5 0 11-2.8-4.5-2.2-8 0-11z" fill="#F43F5E" />
          <path d="M6.5 9.5c3 .5 5.2 2.8 5.5 6.5-3.4-.2-5.5-2.6-5.5-6.5z" fill="#FB7185" />
          <path d="M17.5 9.5c-3 .5-5.2 2.8-5.5 6.5 3.4-.2 5.5-2.6 5.5-6.5z" fill="#FB7185" />
        </svg>
      </span>
    );
  }

  // sparkle
  return (
    <span className="mm-festival-pill-badge" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none">
        <path
          d="M12 3l2.1 6.4L20.5 11.5l-6.4 2.1L12 20l-2.1-6.4L3.5 11.5l6.4-2.1L12 3z"
          fill="#F59E0B"
        />
      </svg>
    </span>
  );
});

const PARTICLE_SLOTS = [
  { left: "8%", delay: "0s", dur: "9.5s", size: 5 },
  { left: "21%", delay: "1.8s", dur: "11s", size: 4 },
  { left: "34%", delay: "3.2s", dur: "8.8s", size: 6 },
  { left: "48%", delay: "0.7s", dur: "10.2s", size: 4 },
  { left: "61%", delay: "2.6s", dur: "9.2s", size: 5 },
  { left: "74%", delay: "4.1s", dur: "11.4s", size: 4 },
  { left: "86%", delay: "1.2s", dur: "9.8s", size: 5 },
  { left: "93%", delay: "3.5s", dur: "10.6s", size: 4 },
] as const;

/**
 * Ultra-lightweight GPU-only festival ambient tint + max 8 subtle drifting particles.
 * Zero canvas, zero rAF, strictly pointer-events: none and z-index: 1.
 */
export const FestivalAmbientLayer = memo(function FestivalAmbientLayer({
  festival,
}: {
  festival: FestivalConfig | null;
}) {
  if (!festival) return null;

  return (
    <div
      aria-hidden="true"
      className={`mm-festival-ambient mm-festival-mode-${festival.particleMode}`}
      style={
        {
          "--mm-fest-tint-light": festival.ambientTintLight,
          "--mm-fest-tint-dark": festival.ambientTintDark,
        } as React.CSSProperties
      }
    >
      <div className="mm-festival-wash" />
      {festival.particleMode !== "none" && (
        <div className="mm-festival-particles">
          {PARTICLE_SLOTS.map((p, idx) => (
            <span
              key={idx}
              className="mm-festival-dot"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                animationDelay: p.delay,
                animationDuration: p.dur,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
});
