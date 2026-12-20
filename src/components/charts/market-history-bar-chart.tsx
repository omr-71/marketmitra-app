import { memo, useMemo } from "react";
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis } from "recharts";

export interface MarketHistoryBarChartProps {
  data: Array<{ label: string; price: number }>;
  tooltipLabel: string;
  formatPrice: (v: number) => string;
}

const MarketHistoryBarChart = memo(function MarketHistoryBarChart({
  data,
  tooltipLabel,
  formatPrice,
}: MarketHistoryBarChartProps) {
  // When > 8 bars exist, label only min, max, and latest bars so values never collide
  const labeledIndices = useMemo(() => {
    if (data.length <= 8) return null;
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < data.length; i++) {
      if (data[i]!.price < data[minIdx]!.price) minIdx = i;
      if (data[i]!.price > data[maxIdx]!.price) maxIdx = i;
    }
    return new Set([minIdx, maxIdx, data.length - 1]);
  }, [data]);

  return (
    <div className="-mx-2 mt-3 h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 24, right: 10, left: 10, bottom: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            minTickGap={14}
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
            formatter={(v: number) => [formatPrice(v), tooltipLabel]}
          />
          <Bar
            dataKey="price"
            isAnimationActive={false}
            radius={[8, 8, 0, 0]}
            fill="var(--color-primary)"
            maxBarSize={42}
          >
            <LabelList
              dataKey="price"
              content={(props) => {
                const index = typeof props.index === "number" ? props.index : -1;
                if (labeledIndices && !labeledIndices.has(index)) return null;
                const x = Number(props.x);
                const y = Number(props.y);
                const width = Number(props.width ?? 0);
                const value = typeof props.value === "number" ? props.value : Number(props.value);
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(value)) {
                  return null;
                }
                return (
                  <text
                    x={x + width / 2}
                    y={y - 6}
                    textAnchor="middle"
                    fill="var(--color-foreground)"
                    fontSize={data.length > 6 ? 10 : 11}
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
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});

export default MarketHistoryBarChart;
