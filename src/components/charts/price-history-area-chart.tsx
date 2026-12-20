import { memo, useId, useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface PriceHistoryPoint {
  label: string;
  price: number;
  ts?: number;
}

export interface PriceHistoryAreaChartProps {
  data: PriceHistoryPoint[];
  tooltipLabel: string;
  formatPrice: (v: number) => string;
}

const PriceHistoryAreaChart = memo(function PriceHistoryAreaChart({
  data,
  tooltipLabel,
  formatPrice,
}: PriceHistoryAreaChartProps) {
  const rawGradientId = useId();
  const gradientId = `mm-area-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const cleanData = useMemo(
    () =>
      data
        .filter((d) => typeof d.price === "number" && Number.isFinite(d.price) && d.price > 0)
        .map((d, idx) => ({
          ...d,
          xVal: typeof d.ts === "number" && Number.isFinite(d.ts) ? d.ts : idx,
        })),
    [data],
  );

  const hasTimeScale = useMemo(
    () =>
      cleanData.length >= 2 &&
      cleanData.every((d) => typeof d.ts === "number" && Number.isFinite(d.ts)) &&
      cleanData[cleanData.length - 1]!.xVal > cleanData[0]!.xVal,
    [cleanData],
  );

  const xLabelByVal = useMemo(() => {
    const map = new Map<number, string>();
    for (const d of cleanData) {
      map.set(d.xVal, d.label);
    }
    return map;
  }, [cleanData]);

  // Pick non-overlapping ticks along the proportional calendar timeline
  const xTicks = useMemo(() => {
    if (!hasTimeScale || cleanData.length < 2) return undefined;
    const minX = cleanData[0]!.xVal;
    const maxX = cleanData[cleanData.length - 1]!.xVal;
    const totalSpan = Math.max(maxX - minX, 1);
    const minGap = totalSpan * 0.24;

    const chosen: number[] = [minX];
    for (let i = 1; i < cleanData.length - 1; i++) {
      const candidate = cleanData[i]!.xVal;
      if (candidate - chosen[chosen.length - 1]! >= minGap && maxX - candidate >= minGap) {
        chosen.push(candidate);
      }
    }
    chosen.push(maxX);
    return chosen;
  }, [cleanData, hasTimeScale]);

  const { yMin, yMax } = useMemo(() => {
    if (cleanData.length === 0) return { yMin: 0, yMax: 1000 };
    const values = cleanData.map((d) => d.price);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = maxVal - minVal;
    const pad = Math.max(120, Math.round(span * 0.24));
    const lower = Math.max(0, Math.floor((minVal - pad) / 50) * 50);
    const upper = Math.ceil((maxVal + pad) / 50) * 50;
    return {
      yMin: lower,
      yMax: upper > lower ? upper : lower + 200,
    };
  }, [cleanData]);

  // Show direct labels ONLY on key milestones (max, min, latest) with collision guards
  // so numbers never stack on top of each other or the line.
  const labeledPoints = useMemo(() => {
    const map = new Map<number, { placement: "above" | "below" }>();
    if (cleanData.length < 2) return map;

    const minX = cleanData[0]!.xVal;
    const maxX = cleanData[cleanData.length - 1]!.xVal;
    const xSpan = Math.max(maxX - minX, 1);
    const posOf = (idx: number) => (cleanData[idx]!.xVal - minX) / xSpan;

    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < cleanData.length; i++) {
      if (cleanData[i]!.price < cleanData[minIdx]!.price) minIdx = i;
      if (cleanData[i]!.price > cleanData[maxIdx]!.price) maxIdx = i;
    }
    const lastIdx = cleanData.length - 1;

    // Always prioritize latest point and peak high
    map.set(lastIdx, { placement: lastIdx === minIdx && maxIdx !== minIdx ? "below" : "above" });

    if (maxIdx !== lastIdx && Math.abs(posOf(maxIdx) - posOf(lastIdx)) >= 0.17) {
      map.set(maxIdx, { placement: "above" });
    }

    if (
      minIdx !== lastIdx &&
      minIdx !== maxIdx &&
      Math.abs(posOf(minIdx) - posOf(lastIdx)) >= 0.18
    ) {
      const nearMax = Math.abs(posOf(minIdx) - posOf(maxIdx)) < 0.18;
      // If min is horizontally near max, placing min below its dot keeps them cleanly separated
      map.set(minIdx, { placement: nearMax ? "below" : "below" });
    }

    return map;
  }, [cleanData]);

  const lastIndex = cleanData.length - 1;

  if (cleanData.length < 2) return null;

  return (
    <div className="mt-3 h-56 w-full">
      <ResponsiveContainer width="100%" height={224} minWidth={0}>
        <AreaChart
          data={cleanData}
          margin={{ top: 26, right: 26, left: 0, bottom: 16 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            stroke="var(--color-border)"
            strokeOpacity={0.65}
            strokeDasharray="3 3"
          />
          {hasTimeScale ? (
            <XAxis
              dataKey="xVal"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              {...(xTicks ? { ticks: xTicks } : {})}
              tickFormatter={(v: number) => xLabelByVal.get(v) ?? ""}
              tickLine={false}
              axisLine={false}
              padding={{ left: 10, right: 10 }}
              tick={{
                fontSize: 11,
                fill: "var(--color-muted-foreground)",
                fontFamily: "var(--font-sans, sans-serif)",
              }}
            />
          ) : (
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              minTickGap={20}
              padding={{ left: 10, right: 10 }}
              tick={{
                fontSize: 11,
                fill: "var(--color-muted-foreground)",
                fontFamily: "var(--font-sans, sans-serif)",
              }}
            />
          )}
          <YAxis
            domain={[yMin, yMax]}
            tickLine={false}
            axisLine={false}
            width={54}
            tickCount={4}
            tickFormatter={(v: number) => formatPrice(v)}
            tick={{
              fontSize: 11,
              fill: "var(--color-muted-foreground)",
              fontFamily: "var(--font-sans, sans-serif)",
            }}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 12,
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--color-card)",
              color: "var(--color-foreground)",
              fontSize: 12,
              fontFamily: "var(--font-sans, sans-serif)",
            }}
            labelStyle={{ color: "var(--color-muted-foreground)", fontWeight: 600 }}
            itemStyle={{ color: "var(--color-foreground)", fontWeight: 700 }}
            labelFormatter={(label: unknown) => {
              const num = Number(label);
              if (hasTimeScale && Number.isFinite(num)) {
                return xLabelByVal.get(num) ?? String(label ?? "");
              }
              return String(label ?? "");
            }}
            formatter={(v: number) => [formatPrice(v), tooltipLabel]}
          />
          <Area
            type="monotone"
            dataKey="price"
            baseValue={yMin}
            connectNulls
            isAnimationActive={false}
            stroke="var(--color-primary)"
            strokeWidth={2.5}
            fill={`url(#${gradientId})`}
            dot={{ r: 3.5, fill: "var(--color-primary)", strokeWidth: 0 }}
            activeDot={{ r: 5.5, fill: "var(--color-primary)" }}
          >
            <LabelList
              dataKey="price"
              content={(props) => {
                const index = typeof props.index === "number" ? props.index : -1;
                const spec = labeledPoints.get(index);
                if (!spec) return null;
                const x = Number(props.x);
                const y = Number(props.y);
                const value = typeof props.value === "number" ? props.value : Number(props.value);
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(value)) {
                  return null;
                }
                const textAnchor =
                  index === 0 ? "start" : index === lastIndex ? "end" : "middle";
                const dx = index === lastIndex ? -2 : index === 0 ? 2 : 0;
                const dy = spec.placement === "below" ? 18 : -12;
                return (
                  <text
                    x={x + dx}
                    y={y + dy}
                    textAnchor={textAnchor}
                    fill="var(--color-foreground)"
                    fontSize={11}
                    fontWeight={600}
                    style={{
                      fontFamily: "var(--font-sans, sans-serif)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatPrice(value)}
                  </text>
                );
              }}
            />
          </Area>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

export default PriceHistoryAreaChart;
