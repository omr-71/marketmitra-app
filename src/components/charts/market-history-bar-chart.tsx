import { memo, useEffect, useMemo, useState } from "react";

export interface MarketHistoryBarChartProps {
  data: Array<{ label: string; price: number }>;
  tooltipLabel: string;
  formatPrice: (v: number) => string;
  avgLabel?: string;
  highLabel?: string;
}

const MarketHistoryBarChart = memo(function MarketHistoryBarChart({
  data,
  formatPrice,
  avgLabel = "Avg",
  highLabel = "High",
}: MarketHistoryBarChartProps) {
  const bars = useMemo(() => {
    const clean = data.filter(
      (d) => typeof d.price === "number" && Number.isFinite(d.price) && d.price > 0,
    );
    return clean.slice(-7);
  }, [data]);

  const [activeIdx, setActiveIdx] = useState<number>(() => Math.max(0, bars.length - 1));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setActiveIdx(Math.max(0, bars.length - 1));
  }, [bars.length]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const stats = useMemo(() => {
    if (bars.length === 0) {
      return { min: 0, max: 1, avg: 0, floor: 0, ceiling: 1, avgPct: 50 };
    }
    const values = bars.map((b) => b.price);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
    const spread = Math.max(max - min, max * 0.14, 20);
    const floor = Math.max(0, min - spread * 0.35);
    const ceiling = max + spread * 0.16;
    const avgPct = Math.max(14, Math.min(84, ((avg - floor) / Math.max(ceiling - floor, 1)) * 100));
    return { min, max, avg, floor, ceiling, avgPct };
  }, [bars]);

  if (bars.length === 0) return null;

  const safeIdx = Math.min(activeIdx, bars.length - 1);
  const activeBar = bars[safeIdx]!;
  const span = Math.max(stats.ceiling - stats.floor, 1);

  return (
    <div className="mt-3 select-none">
      {/* Header: Active bar pill on left, High · Avg cleanly on right */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 font-sans text-xs font-semibold text-background shadow-xs tabular-nums dark:bg-white dark:text-[#000000]"
          aria-live="polite"
        >
          <span className="whitespace-nowrap">{activeBar.label}</span>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <span className="whitespace-nowrap font-bold">{formatPrice(activeBar.price)}</span>
        </div>

        <span className="shrink-0 whitespace-nowrap font-sans text-[11px] font-medium text-muted-foreground tabular-nums">
          {highLabel} {formatPrice(stats.max)} · {avgLabel} {formatPrice(stats.avg)}
        </span>
      </div>

      {/* Apple Health / Stocks vertical bars with subtle horizontal gridlines */}
      <div className="relative h-36 pt-2">
        {/* Subtle horizontal gridlines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-2 bottom-0 flex flex-col justify-between"
        >
          <span className="h-[0.5px] w-full bg-black/[0.06] dark:bg-white/[0.08]" />
          <span className="h-[0.5px] w-full bg-black/[0.06] dark:bg-white/[0.08]" />
          <span className="h-[0.5px] w-full bg-black/[0.06] dark:bg-white/[0.08]" />
        </div>

        {/* Purely visual dashed Avg reference line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#0B6E46]/35 dark:border-[#30D158]/35"
          style={{ bottom: `${stats.avgPct}%` }}
        />

        {/* Tappable GPU scaleY bars */}
        <div
          className="relative z-20 grid h-full items-end gap-1.5"
          style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
        >
          {bars.map((bar, idx) => {
            const isActive = idx === safeIdx;
            const ratio = Math.max(0.18, Math.min(0.95, (bar.price - stats.floor) / span));
            return (
              <button
                key={`${bar.label}-${idx}`}
                type="button"
                aria-pressed={isActive}
                aria-label={`${bar.label}: ${formatPrice(bar.price)}`}
                onClick={() => setActiveIdx(idx)}
                className="group relative flex h-full flex-col items-center justify-end focus-visible:outline-none"
              >
                <div className="relative h-full w-full max-w-[22px] overflow-hidden rounded-t-[7px] rounded-b-[2px]">
                  <div
                    className={`mm-markets-bar-fill absolute inset-0 rounded-t-[7px] rounded-b-[2px] ${
                      isActive
                        ? "bg-[#0B6E46] opacity-100 dark:bg-[#30D158]"
                        : "bg-black/[0.11] opacity-90 group-hover:opacity-100 dark:bg-white/[0.16]"
                    }`}
                    style={{
                      transform: `scaleY(${mounted ? ratio : 0.05})`,
                      transitionDelay: `${idx * 25}ms`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Crisp X-Axis date labels */}
      <div
        className="mt-2 grid gap-1 text-center"
        style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
      >
        {bars.map((bar, idx) => {
          const isActive = idx === safeIdx;
          return (
            <button
              key={`lbl-${bar.label}-${idx}`}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`min-w-0 truncate whitespace-nowrap font-sans text-[10px] leading-tight tabular-nums transition-colors sm:text-[10.5px] ${
                isActive
                  ? "font-bold text-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground"
              }`}
            >
              {bar.label}
            </button>
          );
        })}
      </div>
    </div>
  );
});

export default MarketHistoryBarChart;
