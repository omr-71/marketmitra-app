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

export interface PriceHistoryAreaChartProps {
  data: Array<{ label: string; price: number }>;
  tooltipLabel: string;
  formatPrice: (v: number) => string;
}

export default function PriceHistoryAreaChart({
  data,
  tooltipLabel,
  formatPrice,
}: PriceHistoryAreaChartProps) {
  const showDirectLabels = data.length <= 7;
  const lastIndex = data.length - 1;

  return (
    <div className="mt-3 h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: showDirectLabels ? 24 : 10, right: 24, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="gp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            stroke="var(--color-border)"
            strokeOpacity={0.55}
            strokeDasharray="3 3"
          />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            padding={{ left: 6, right: 6 }}
            tick={{
              fontSize: 11,
              fill: "var(--color-muted-foreground)",
              fontFamily: "var(--font-sans, sans-serif)",
            }}
          />
          <YAxis
            domain={["dataMin - 100", "dataMax + 100"]}
            tickLine={false}
            axisLine={false}
            width={52}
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
              background: "var(--color-card)",
              fontSize: 12,
              fontFamily: "var(--font-sans, sans-serif)",
            }}
            formatter={(v: number) => [formatPrice(v), tooltipLabel]}
          />
          <Area
            type="monotone"
            dataKey="price"
            stroke="var(--color-primary)"
            strokeWidth={2.5}
            fill="url(#gp)"
            dot={{ r: 3, fill: "var(--color-primary)", strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "var(--color-primary)" }}
          >
            {showDirectLabels && (
              <LabelList
                dataKey="price"
                content={(props) => {
                  const x = Number(props.x);
                  const y = Number(props.y);
                  const value = typeof props.value === "number" ? props.value : Number(props.value);
                  const index = typeof props.index === "number" ? props.index : -1;
                  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(value)) {
                    return null;
                  }
                  const textAnchor =
                    index === 0 ? "start" : index === lastIndex ? "end" : "middle";
                  return (
                    <text
                      x={x}
                      y={y - 10}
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
            )}
          </Area>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
