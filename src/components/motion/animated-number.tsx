import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/motion";

interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  duration?: number;
  className?: string;
  formatIndian?: boolean;
}

/**
 * Market Mitra numeric display.
 *
 * - Always renders the exact target value immediately on mount and tab switch
 *   (no count-up from 0 that can display contradictory intermediate figures).
 * - Smoothly updates if the live value changes after mount.
 * - Respects reduced-motion preferences.
 */
export function AnimatedNumber({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
  duration = 0,
  className = "",
  formatIndian = true,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);

  const frameRef = useRef<number | null>(null);
  const currentValueRef = useRef(value);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    if (reducedMotion || duration <= 0 || Math.abs(currentValueRef.current - value) < 0.0001) {
      currentValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    const start = currentValueRef.current;
    const difference = value - start;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      const nextValue = start + difference * eased;

      currentValueRef.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        currentValueRef.current = value;
        setDisplayValue(value);
        frameRef.current = null;
      }
    };

    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [value, duration, reducedMotion]);

  const formattedNumber = () => {
    if (decimals > 0) {
      return displayValue.toLocaleString("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    }

    return Math.round(displayValue).toLocaleString(
      formatIndian ? "en-IN" : undefined,
    );
  };

  return (
    <span
      className={`inline-block tabular-nums ${className}`}
      aria-label={`${prefix}${value}${suffix}`}
    >
      {prefix}
      {formattedNumber()}
      {suffix}
    </span>
  );
}
