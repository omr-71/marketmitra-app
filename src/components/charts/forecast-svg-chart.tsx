import { memo, useEffect, useId, useMemo, useState } from "react";

export interface ForecastNode {
  dayOffset: number;
  label: string;
  expected: number;
  low: number;
  high: number;
}

export interface ForecastSvgChartProps {
  nodes: ForecastNode[];
  formatPrice: (v: number) => string;
  dayPrefix: string;
  rangeLabel: string;
  todayLabel: string;
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function buildAreaPath(pts: Array<{ x: number; y: number }>, baselineY: number): string {
  if (pts.length < 2) return "";
  const line = buildSmoothPath(pts);
  const last = pts[pts.length - 1]!;
  const first = pts[0]!;
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

function buildBandPath(
  upper: Array<{ x: number; y: number }>,
  lower: Array<{ x: number; y: number }>,
): string {
  if (upper.length < 2 || lower.length < 2) return "";
  const topPath = buildSmoothPath(upper);
  const revLower = [...lower].reverse();
  let bottomPath = ` L ${revLower[0]!.x.toFixed(1)} ${revLower[0]!.y.toFixed(1)}`;
  for (let i = 0; i < revLower.length - 1; i++) {
    const p0 = revLower[i]!;
    const p1 = revLower[i + 1]!;
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    bottomPath += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return `${topPath}${bottomPath} Z`;
}

const ForecastSvgChart = memo(function ForecastSvgChart({
  nodes,
  formatPrice,
  dayPrefix,
  rangeLabel,
  todayLabel,
}: ForecastSvgChartProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const areaGradId = `mm-fc-area-${uid}`;
  const clipId = `mm-fc-clip-${uid}`;
  const [activeIdx, setActiveIdx] = useState<number>(() => Math.max(0, nodes.length - 1));
  const lastDayOffset = nodes[nodes.length - 1]?.dayOffset;

  useEffect(() => {
    setActiveIdx(Math.max(0, nodes.length - 1));
  }, [nodes.length, lastDayOffset]);

  const W = 360;
  const H = 204;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baselineY = padT + plotH;

  const geometry = useMemo(() => {
    if (nodes.length < 2) return null;
    // Fit Y-axis tightly around the projected expected points so the curve never looks flat!
    const expectedVals = nodes.map((n) => n.expected);
    const minPt = Math.min(...expectedVals);
    const maxPt = Math.max(...expectedVals);
    const yMin = Math.max(0, Math.floor((minPt - 80) / 50) * 50);
    const yMax = Math.max(yMin + 150, Math.ceil((maxPt + 80) / 50) * 50);
    const ySpan = Math.max(yMax - yMin, 1);

    const xOf = (i: number) => padL + (i / (nodes.length - 1)) * plotW;
    const clampY = (val: number) =>
      Math.max(padT, Math.min(baselineY, padT + plotH - ((val - yMin) / ySpan) * plotH));

    const linePts = nodes.map((n, i) => ({ x: xOf(i), y: clampY(n.expected) }));
    const upperPts = nodes.map((n, i) => ({ x: xOf(i), y: clampY(n.high) }));
    const lowerPts = nodes.map((n, i) => ({ x: xOf(i), y: clampY(n.low) }));

    const yMid = Math.round((yMin + yMax) / 2 / 50) * 50;
    const gridTicks = [yMax, yMid, yMin].map((val) => ({
      val,
      y: clampY(val),
    }));

    return {
      linePts,
      linePath: buildSmoothPath(linePts),
      areaPath: buildAreaPath(linePts, baselineY),
      bandPath: buildBandPath(upperPts, lowerPts),
      gridTicks,
    };
  }, [nodes, plotW, plotH, baselineY]);

  if (!geometry || nodes.length < 2) return null;

  const safeIdx = Math.min(activeIdx, nodes.length - 1);
  const activeNode = nodes[safeIdx]!;
  const activePt = geometry.linePts[safeIdx]!;

  return (
    <div className="select-none">
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-52 w-full"
          role="img"
          aria-label="Price forecast chart"
        >
          <defs>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0B6E46" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0B6E46" stopOpacity="0.0" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x={padL} y={padT - 6} width={plotW} height={plotH + 12} />
            </clipPath>
          </defs>

          {/* Horizontal dashed Y-axis gridlines */}
          {geometry.gridTicks.map((tick) => (
            <g key={tick.val}>
              <line
                x1={padL}
                x2={W - padR}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeDasharray="3 4"
                strokeWidth={1}
              />
              <text
                x={padL - 10}
                y={tick.y + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px] font-medium tabular-nums"
              >
                {formatPrice(tick.val)}
              </text>
            </g>
          ))}

          {/* Subtle confidence band (clamped & 0.14 opacity so it never flattens the trend) */}
          <g clipPath={`url(#${clipId})`}>
            <path d={geometry.bandPath} fill="#30D158" fillOpacity={0.14} />
            {/* Soft vertical emerald area fill beneath the curve */}
            <path d={geometry.areaPath} fill={`url(#${areaGradId})`} />
          </g>

          {/* Smooth emerald curve with draw-in animation */}
          <path
            key={lastDayOffset}
            d={geometry.linePath}
            fill="none"
            stroke="#0B6E46"
            className="mm-markets-line-draw dark:stroke-[#30D158]"
            strokeWidth={2.5}
            strokeLinecap="round"
          />

          {/* Active vertical guide */}
          <line
            x1={activePt.x}
            x2={activePt.x}
            y1={padT}
            y2={baselineY}
            stroke="#0B6E46"
            className="dark:stroke-[#30D158]"
            strokeOpacity={0.32}
            strokeDasharray="2 3"
            strokeWidth={1.25}
          />

          {/* Tappable data nodes */}
          {geometry.linePts.map((pt, idx) => {
            const node = nodes[idx]!;
            const isActive = idx === safeIdx;
            const showTickLabel = idx === 0 || idx === nodes.length - 1 || idx === 2 || idx === 4;
            return (
              <g
                key={node.dayOffset}
                role="button"
                tabIndex={0}
                aria-label={`${node.dayOffset === 0 ? todayLabel : `${dayPrefix} +${node.dayOffset}`}: ${formatPrice(node.expected)}`}
                onClick={() => setActiveIdx(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveIdx(idx);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                <circle cx={pt.x} cy={pt.y} r={16} fill="transparent" />
                {isActive && <circle cx={pt.x} cy={pt.y} r={8} fill="#30D158" fillOpacity={0.22} />}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 4.5 : 3}
                  className={
                    isActive
                      ? "fill-[#0B6E46] stroke-white dark:fill-[#30D158] dark:stroke-[#1C1C1E]"
                      : "fill-white stroke-[#0B6E46] dark:fill-[#1C1C1E] dark:stroke-[#30D158]"
                  }
                  strokeWidth={2}
                />
                {showTickLabel && (
                  <text
                    x={pt.x}
                    y={H - 8}
                    textAnchor={idx === 0 ? "start" : idx === nodes.length - 1 ? "end" : "middle"}
                    className={`text-[10px] tabular-nums ${
                      isActive ? "fill-foreground font-bold" : "fill-muted-foreground font-medium"
                    }`}
                  >
                    {node.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact active node detail strip */}
      <div
        className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-black/[0.045] px-3.5 py-2.5 font-sans text-xs tabular-nums dark:bg-white/[0.06]"
        aria-live="polite"
      >
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-foreground">
            {activeNode.dayOffset === 0 ? todayLabel : `${dayPrefix} +${activeNode.dayOffset}`}
          </span>
          <span aria-hidden="true" className="text-muted-foreground">
            ·
          </span>
          <span className="font-extrabold text-[#0B6E46] dark:text-[#30D158]">
            {formatPrice(activeNode.expected)}
          </span>
        </div>

        <span className="font-medium text-muted-foreground">
          {rangeLabel}{" "}
          <strong className="font-semibold text-foreground">
            {formatPrice(activeNode.low)} – {formatPrice(activeNode.high)}
          </strong>
        </span>
      </div>
    </div>
  );
});

export default ForecastSvgChart;
