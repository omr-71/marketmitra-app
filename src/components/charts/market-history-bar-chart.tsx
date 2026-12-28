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
  // When > 5 bars exist, label only min, max, and latest bars (skipping adjacent collisions)
  // so values like ₹1,900 / ₹1,800 / ₹1,950 never overlap horizontally.
  const labeledIndices = useMemo(() => {
    if (data.length <= 5) return null;
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < data.length; i++) {
      if (data[i]!.price < data[minIdx]!.price) minIdx = i;
      if (data[i]!.price > data[maxIdx]!.price) maxIdx = i;
    }
    const lastIdx = data.length - 1;
    const chosen = new Set<number>([lastIdx]);
    if (Math.abs(maxIdx - lastIdx) >= 2 || data.length <= 6) {
      chosen.add(maxIdx);
    }
    if ((Math.abs(minIdx - lastIdx) >= 2 && Math.abs(minIdx - maxIdx) >= 2) || data.length <= 6) {
      chosen.add(minIdx);
    }
    return chosen;
  }, [data]);

  return (
    <div className="-mx-2 mt-3 h-52 lg:mx-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          barCategoryGap="24%"
          margin={{ top: 28, right: 16, left: 16, bottom: 6 }}
        >
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={22}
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
