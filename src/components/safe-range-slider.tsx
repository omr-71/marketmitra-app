import { useCallback, useRef } from "react";

type SafeRangeSliderProps = {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (next: number) => void;
  ariaLabel: string;
  className?: string;
};

/**
 * Scroll-safe horizontal range slider.
 *
 * On mouse pointers, clicking or dragging anywhere on the track updates immediately.
 * On touch/pen pointers, `pointerdown` NEVER jumps the value — it waits for clear
 * horizontal drag intent (`|dx| > 10px` and `|dx| > |dy| * 1.4`) before capturing
 * the pointer. If the user scrolls vertically over the slider, the gesture passes
 * through to the page scroll container with zero accidental value jumps.
 */
export function SafeRangeSlider({
  min,
  max,
  step = 1,
  value,
  onChange,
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
  } | null>(null);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const valueFromClientX = useCallback(
    (clientX: number, rect: DOMRect): number => {
      if (rect.width <= 0) return clamped;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + ratio * (max - min);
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
    dragRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      engaged: isMouse,
      cancelled: false,
      rect,
    };

    if (isMouse) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const next = valueFromClientX(e.clientX, rect);
      if (next !== value) onChange(next);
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
      if (dx > 10 && dx > dy * 1.4) {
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
    if (next !== value) onChange(next);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (state.engaged) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    dragRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Math.min(max, Number((clamped + step).toFixed(2))));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(min, Number((clamped - step).toFixed(2))));
    } else if (e.key === "Home") {
      e.preventDefault();
      onChange(min);
    } else if (e.key === "End") {
      e.preventDefault();
      onChange(max);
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
      style={{ touchAction: "pan-y" }}
      className={`relative flex h-7 w-full cursor-pointer select-none items-center outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:rounded-full ${className}`}
    >
      <div className="relative h-1.5 w-full rounded-full bg-muted dark:bg-[#1C2420]">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary dark:bg-[#10B981]"
          style={{ width: `${pct}%` }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background shadow-xs dark:border-[#10B981] dark:bg-[#141A17]"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
}
