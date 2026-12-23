import { useEffect, useState } from "react";

type MitraFlipCardLoaderProps = {
  /** Accessible status label for screen readers. */
  label: string;
  /** Optional whisper-quiet muted label shown only on prolonged waits (> 1500ms). */
  prolongedLabel?: string;
  className?: string;
};

/**
 * Compact 3D perspective two-axis flipping emerald card loader used in Mitra AI
 * on normal/casual chat turns before the first streamed token or tool trace arrives.
 * Pure GPU-composited CSS (`transform`, `opacity`), 60fps, and `prefers-reduced-motion` safe.
 */
export function MitraFlipCardLoader({
  label,
  prolongedLabel,
  className = "",
}: MitraFlipCardLoaderProps) {
  const [showProlongedLabel, setShowProlongedLabel] = useState(false);

  useEffect(() => {
    if (!prolongedLabel) return;
    const timer = window.setTimeout(() => {
      setShowProlongedLabel(true);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [prolongedLabel]);

  return (
    <div
      className={`mm-flip-card-loader inline-flex items-center gap-2.5 ${className}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="mm-flip-card-wrap" aria-hidden="true">
        <span className="mm-flip-card-stage">
          <span className="mm-flip-card-cube">
            <span className="mm-flip-card-face mm-flip-card-front" />
            <span className="mm-flip-card-face mm-flip-card-back" />
          </span>
        </span>
        <span className="mm-flip-card-shadow" />
      </span>

      {prolongedLabel && showProlongedLabel && (
        <span className="mm-flip-card-label mm-thinking-shimmer text-[12px] font-medium tracking-[-0.01em]">
          {prolongedLabel}
        </span>
      )}
    </div>
  );
}
