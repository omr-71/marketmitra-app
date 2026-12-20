import { useId, useMemo } from "react";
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
  const rawGradientId = useId();
  const gradientId = `mm-area-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const cleanData = useMemo(
    () =>
      data.filter(
        (d) => typeof d.price === "number" && Number.isFinite(d.price) && d.price > 0,
      ),
    [data],
  );

  const { yMin, yMax } = useMemo(() => {
    if (cleanData.length === 0) return { yMin: 0, yMax: 1000 };
    const values = cleanData.map((d) => d.price);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = maxVal - minVal;
    const pad = Math.max(100, Math.round(span * 0.2));
    const lower = Math.max(0, Math.floor((minVal - pad) / 50) * 50);
    const upper = Math.ceil((maxVal + pad) / 50) * 50;
    return {
      yMin: lower,
      yMax: upper > lower ? upper : lower + 200,
    };
  }, [cleanData]);

  const showDirectLabels = cleanData.length <= 7;
  const lastIndex = cleanData.length - 1;

  if (cleanData.length < 2) return null;

  return (
    <div className="mt-3 h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={cleanData}
          margin={{ top: showDirectLabels ? 24 : 12, right: 20, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.34} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            stroke="var(--color-border)"
            strokeOpacity={0.65}
            strokeDasharray="3 3"
          />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            padding={{ left: 8, right: 8 }}
            tick={{
              fontSize: 11,
              fill: "var(--color-muted-foreground)",
              fontFamily: "var(--font-sans, sans-serif)",
            }}
          />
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
