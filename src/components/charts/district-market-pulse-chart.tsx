import { memo, useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lang } from "@/lib/crops";

export interface DistrictPulseBarPoint {
  market: string;
  shortLabel: string;
  fullLabel: string;
  variety?: string;
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  isHighest: boolean;
}

export interface DistrictMarketPulseChartProps {
  data: DistrictPulseBarPoint[];
  avgModal: number;
  lang: Lang;
  modalLabel: string;
  rangeLabel: string;
  formatPrice: (v: number) => string;
}

/** Splits a mandi name into at most 2 crisp lines so X-axis labels never overlap or clip. */
function splitLabelLines(label: string, maxChars = 11): [string, string?] {
  const clean = label.trim();
  if (clean.length <= maxChars) return [clean];

  // Prefer breaking at parentheses, hyphen, or space
  const parenIdx = clean.indexOf("(");
  if (parenIdx > 1 && parenIdx <= maxChars + 2) {
    const first = clean.slice(0, parenIdx).trim();
    const second = clean.slice(parenIdx).replace(/[()]/g, "").trim();
    return [
      first.length > maxChars ? `${first.slice(0, maxChars - 1)}…` : first,
      second.length > maxChars ? `${second.slice(0, maxChars - 1)}…` : second,
    ];
  }

  const sepIdx = clean.search(/[\s-]/);
  if (sepIdx > 1 && sepIdx <= maxChars) {
    const first = clean.slice(0, sepIdx).trim();
    const rest = clean.slice(sepIdx + 1).trim();
    if (rest) {
      return [
        first,
        rest.length > maxChars ? `${rest.slice(0, maxChars - 1)}…` : rest,
      ];
    }
  }

  return [
    clean.slice(0, maxChars),
    clean.length > maxChars * 2
      ? `${clean.slice(maxChars, maxChars * 2 - 1)}…`
      : clean.slice(maxChars),
  ];
}

function CustomXAxisTick(props: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string };
}) {
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const raw = String(props.payload?.value ?? "");
  const [line1, line2] = splitLabelLines(raw, 11);

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={10}
        textAnchor="middle"
        fill="var(--color-muted-foreground)"
        fontSize={10.5}
        fontWeight={600}
        style={{ fontFamily: "var(--font-sans, sans-serif)" }}
      >
        <tspan x={0} dy={0}>
          {line1}
        </tspan>
        {line2 && (
          <tspan x={0} dy={12}>
            {line2}
          </tspan>
        )}
      </text>
    </g>
  );
}

const DistrictMarketPulseChart = memo(function DistrictMarketPulseChart({
  data,
  avgModal,
  lang,
  modalLabel,
  rangeLabel,
  formatPrice,
}: DistrictMarketPulseChartProps) {
  const { yMin, yMax } = useMemo(() => {
    if (data.length === 0) return { yMin: 0, yMax: 1000 };
    const values = data.map((d) => d.modalPrice);
    const minVal = Math.min(...values, avgModal);
    const maxVal = Math.max(...values, avgModal);
    const span = Math.max(maxVal - minVal, 100);
    const lower = Math.max(0, Math.floor((minVal - Math.max(100, span * 0.45)) / 100) * 100);
    const upper = Math.ceil((maxVal + Math.max(140, span * 0.35)) / 100) * 100;
    return {
      yMin: lower,
      yMax: upper > lower ? upper : lower + 300,
    };
  }, [data, avgModal]);

  const avgBadgeText =
    lang === "mr"
      ? `सरासरी ${formatPrice(avgModal)}`
      : lang === "hi"
        ? `औसत ${formatPrice(avgModal)}`
        : `Avg ${formatPrice(avgModal)}`;

  const scaleNote =
    yMin > 0
      ? lang === "mr"
        ? `प्रमाण ${formatPrice(yMin)} पासून`
        : lang === "hi"
          ? `पैमाना ${formatPrice(yMin)} से`
          : `Scale starts at ${formatPrice(yMin)}`
      : null;

  if (data.length < 2) return null;

  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between gap-2 px-0.5 text-[10.5px] font-medium text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-muted-foreground/80" />
          <span className="tabular-nums">{avgBadgeText}</span>
        </span>
        {scaleNote && <span className="tabular-nums opacity-80">{scaleNote}</span>}
      </div>

      <div className="h-[196px] w-full sm:h-[212px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 22, right: 8, left: -12, bottom: 20 }}
            barCategoryGap="24%"
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--color-border)"
              strokeOpacity={0.55}
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="shortLabel"
              interval={0}
              tickLine={false}
              axisLine={false}
              tick={<CustomXAxisTick />}
            />
            <YAxis
              domain={[yMin, yMax]}
              tickLine={false}
              axisLine={false}
              width={56}
              tickCount={4}
              tickFormatter={(v: number) => formatPrice(v)}
              tick={{
                fontSize: 10.5,
                fill: "var(--color-muted-foreground)",
                fontFamily: "var(--font-sans, sans-serif)",
              }}
            />
            <Tooltip
              cursor={{ fill: "var(--color-muted)", opacity: 0.35 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const item = payload[0]?.payload as DistrictPulseBarPoint | undefined;
                if (!item) return null;
                return (
                  <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-md dark:border-white/10 dark:bg-[#141A17] dark:shadow-none">
                    <p className="font-display font-bold text-foreground">{item.fullLabel}</p>
                    {item.variety && (
                      <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
                        {item.variety}
                      </p>
                    )}
                    <p className="mt-1.5 font-sans font-bold text-primary tabular-nums dark:text-[#34D399]">
                      {modalLabel}: {formatPrice(item.modalPrice)}
                    </p>
                    {item.minPrice > 0 && item.maxPrice > 0 && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                        {rangeLabel}: {formatPrice(item.minPrice)} – {formatPrice(item.maxPrice)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={avgModal}
              stroke="var(--color-muted-foreground)"
              strokeOpacity={0.7}
              strokeDasharray="4 4"
              strokeWidth={1.25}
            />
            <Bar
              dataKey="modalPrice"
              isAnimationActive={false}
              radius={[8, 8, 0, 0]}
              maxBarSize={42}
            >
              {data.map((entry, idx) => (
                <Cell
                  key={`${entry.market}-${idx}`}
                  fill={entry.isHighest ? "var(--color-primary)" : "var(--color-primary)"}
                  fillOpacity={entry.isHighest ? 1 : 0.38}
                />
              ))}
              <LabelList
                dataKey="modalPrice"
                position="top"
                offset={6}
                formatter={(v: unknown) => (typeof v === "number" ? formatPrice(v) : "")}
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  fill: "var(--color-foreground)",
                  fontFamily: "var(--font-sans, sans-serif)",
                  fontVariantNumeric: "tabular-nums",
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

export default DistrictMarketPulseChart;
