import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis } from "recharts";

export interface MarketHistoryBarChartProps {
  data: Array<{ label: string; price: number }>;
  tooltipLabel: string;
  formatPrice: (v: number) => string;
}

export default function MarketHistoryBarChart({
  data,
  tooltipLabel,
  formatPrice,
}: MarketHistoryBarChartProps) {
  return (
    <div className="-mx-2 mt-3 h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 24, right: 10, left: 10, bottom: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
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
            maxBarSize={44}
          >
            <LabelList
              dataKey="price"
              position="top"
              offset={6}
              formatter={(v: unknown) => (typeof v === "number" ? formatPrice(v) : "")}
              style={{
                fontSize: 11,
                fontWeight: 600,
                fill: "var(--color-foreground)",
                fontFamily: "var(--font-sans, sans-serif)",
                fontVariantNumeric: "tabular-nums",
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
