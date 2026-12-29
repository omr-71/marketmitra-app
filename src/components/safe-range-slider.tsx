import { useCallback, useRef } from "react";

type SafeRangeSliderProps = {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (next: number) => void;
  /** Fired once when a drag or keyboard adjustment completes (for deferred persistence/URL sync). */
  onCommit?: (finalValue: number) => void;
  ariaLabel: string;
  className?: string;
};

/**
 * Scroll-safe 60fps horizontal range slider.
 *
 * Uses GPU `scaleX` for the active track fill and `touch-action: pan-y` so dragging
 * never fights vertical scroll. Defers external persistence via `onCommit` on
 * pointerup / pointercancel / keyup.
 */
export function SafeRangeSlider({
  min,
  max,
  step = 1,
  value,
  onChange,
  onCommit,
  ariaLabel,
  className = "",
}: SafeRangeSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    engaged: boolean;
    cancelled: boolean;
    rect: DOMRect | null;
    lastValue: number;
  } | null>(null);

  const clamped = Math.max(min, Math.min(max, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const pct = ratio * 100;

  const valueFromClientX = useCallback(
    (clientX: number, rect: DOMRect): number => {
      if (rect.width <= 0) return clamped;
      const r = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + r * (max - min);
      const stepped = Math.round((raw - min) / step) * step + min;
      const decimals = step < 1 ? 2 : 0;
      const rounded = decimals > 0 ? Number(stepped.toFixed(decimals)) : Math.round(stepped);
      return Math.max(min, Math.min(max, rounded));
    },
    [min, max, step, clamped],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = trackRef.current?.getBoundingClientRect() ?? null;
    if (!rect) return;

    const isMouse = e.pointerType === "mouse";
    const initialNext = isMouse ? valueFromClientX(e.clientX, rect) : clamped;
    dragRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      engaged: isMouse,
      cancelled: false,
      rect,
      lastValue: initialNext,
    };

    if (isMouse) {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (initialNext !== value) onChange(initialNext);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId || state.cancelled || !state.rect) return;

    if (!state.engaged) {
      const dx = Math.abs(e.clientX - state.startX);
      const dy = Math.abs(e.clientY - state.startY);
      if (dy > 8 && dy >= dx) {
        state.cancelled = true;
        return;
      }
      if (dx > 8 && dx > dy * 1.25) {
        state.engaged = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unavailable
        }
      } else {
        return;
      }
    }

    const next = valueFromClientX(e.clientX, state.rect);
    if (next !== state.lastValue) {
      state.lastValue = next;
      onChange(next);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const finalValue = state.lastValue;
    const wasEngaged = state.engaged;
    if (wasEngaged) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      onCommit?.(finalValue);
    }
    dragRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      next = Math.min(max, Number((clamped + step).toFixed(2)));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      next = Math.max(min, Number((clamped - step).toFixed(2)));
    } else if (e.key === "Home") {
      e.preventDefault();
      next = min;
    } else if (e.key === "End") {
      e.preventDefault();
      next = max;
    }
    if (next !== null) onChange(next);
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === "ArrowRight" ||
      e.key === "ArrowUp" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowDown" ||
      e.key === "Home" ||
      e.key === "End"
    ) {
      onCommit?.(clamped);
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      data-no-tab-swipe
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      style={{ touchAction: "pan-y" }}
      className={`relative flex h-8 w-full cursor-pointer select-none items-center outline-none focus-visible:rounded-full focus-visible:ring-2 focus-visible:ring-primary/40 ${className}`}
    >
      <div className="relative h-1.5 w-full rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
        <div
          className="absolute inset-0 origin-left rounded-full bg-[#0B6E46] will-change-transform dark:bg-[#30D158]"
          style={{ transform: `scaleX(${ratio})` }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white shadow-[0_2px_6px_rgba(0,0,0,0.2)] will-change-transform dark:border-white/20 dark:bg-white"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
}
