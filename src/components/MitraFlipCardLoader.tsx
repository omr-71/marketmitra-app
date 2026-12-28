type MitraFlipCardLoaderProps = {
  /** Accessible status label for screen readers. */
  label: string;
  /** Optional muted phase label shown beside the subtle 3-dot wave. */
  prolongedLabel?: string;
  className?: string;
};

/**
 * Clean inline Apple-style thinking indicator: soft muted phase label paired with
 * a crisp 18px 3-dot GPU opacity/translate3d wave (ZERO stray floating green square).
 */
export function MitraFlipCardLoader({
  label,
  prolongedLabel,
  className = "",
}: MitraFlipCardLoaderProps) {
  const text = prolongedLabel || label;

  return (
    <div
      className={`inline-flex items-center gap-2 py-0.5 ${className}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="mm-thinking-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span
        className="text-[13px] font-medium tracking-[-0.01em]"
        style={{ color: "var(--mm-m-muted)" }}
      >
        {text}
      </span>
    </div>
  );
}
