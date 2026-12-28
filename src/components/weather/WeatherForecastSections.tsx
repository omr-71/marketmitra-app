import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import type { Lang } from "@/lib/crops";
import {
  evaluateHourSprayStatus,
  summarizeDayForFarmer,
  type SpraySafety,
} from "@/lib/farm-insights";
import { formatIstHour, formatIstWeekday } from "@/lib/format";
import type { HourlyForecast, WeatherDay } from "@/lib/weather.functions";
import { WeatherGlyph, wmoToWeatherIconKind } from "./WeatherIcons";

const COL_W = 58;
const SVG_H = 54;
const PAD_Y = 10;

function buildSmoothSpline(points: ReadonlyArray<{ x: number; y: number }>): {
  line: string;
  area: string;
} {
  if (points.length === 0) return { line: "", area: "" };
  const first = points[0]!;
  if (points.length === 1) {
    return {
      line: `M ${first.x} ${first.y}`,
      area: `M ${first.x} ${SVG_H} L ${first.x} ${first.y} L ${first.x} ${SVG_H} Z`,
    };
  }

  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(SVG_H - 4, Math.max(4, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(SVG_H - 4, Math.max(4, p2.y - (p3.y - p1.y) / 6));
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const last = points[points.length - 1]!;
  const area = `${d} L ${last.x.toFixed(1)} ${SVG_H} L ${first.x.toFixed(1)} ${SVG_H} Z`;
  return { line: d, area };
}

function sprayStrokeColor(safety: SpraySafety): string {
  switch (safety) {
    case "good":
      return "#10b981";
    case "caution":
      return "#f59e0b";
    case "avoid":
      return "#f43f5e";
    case "night":
      return "#94a3b8";
  }
}

export const HourlyForecastSection = memo(function HourlyForecastSection({
  hourly,
  activeHour,
  onSelectHour,
  lang,
  labels,
}: {
  hourly: readonly HourlyForecast[];
  activeHour: number;
  onSelectHour: (index: number) => void;
  lang: Lang;
  labels: {
    heading: string;
    tabTempRain: string;
    tabWindSpray: string;
    now: string;
    gustShort: string;
    nightLabel: string;
  };
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const [mode, setMode] = useState<"temp" | "wind">("temp");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const safeActive = Math.min(Math.max(0, activeHour), Math.max(0, hourly.length - 1));

  // Keep selected column visible when scrubbed from Today's Work timeline
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || hourly.length === 0) return;
    const targetLeft = safeActive * COL_W - el.clientWidth / 2 + COL_W / 2;
    el.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
  }, [safeActive, hourly.length]);

  const { points, line, area, totalW, activeSafety } = useMemo(() => {
    const width = Math.max(COL_W, hourly.length * COL_W);
    const values = hourly.map((h) =>
      mode === "temp" ? h.temperature : (h.wind ?? h.windGust ?? 0),
    );
    const minVal = values.length ? Math.min(...values) : 0;
    const maxVal = values.length ? Math.max(...values) : 1;
    const span = Math.max(1, maxVal - minVal);

    const pts = values.map((v, i) => ({
      x: i * COL_W + COL_W / 2,
      y: SVG_H - PAD_Y - ((v - minVal) / span) * (SVG_H - PAD_Y * 2),
    }));
    const spline = buildSmoothSpline(pts);
    const curHour = hourly[safeActive];
    const safety = curHour ? evaluateHourSprayStatus(curHour) : "good";
    return {
      points: pts,
      line: spline.line,
      area: spline.area,
      totalW: width,
      activeSafety: safety,
    };
  }, [hourly, mode, safeActive]);

  if (hourly.length === 0) return null;

  const activePt = points[safeActive];
  const strokeGradId = `mm_hr_s_${uid}`;
  const fillGradId = `mm_hr_f_${uid}`;
  const windColor = sprayStrokeColor(activeSafety);

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title">{labels.heading}</h2>

        <div role="tablist" aria-label={labels.heading} className="seg">
          <div
            aria-hidden="true"
            className="seg-thumb"
            style={{
              transform: `translate3d(${mode === "wind" ? "100%" : "0%"}, 0, 0)`,
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={mode === "temp"}
            onClick={() => setMode("temp")}
            className={`seg-btn${mode === "temp" ? " active" : ""}`}
          >
            {labels.tabTempRain}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "wind"}
            onClick={() => setMode("wind")}
            className={`seg-btn${mode === "wind" ? " active" : ""}`}
          >
            {labels.tabWindSpray}
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="hourly-scroll" data-no-tab-swipe>
        <div className="hourly-inner" style={{ width: totalW }}>
          <svg
            width={totalW}
            height={SVG_H}
            viewBox={`0 0 ${totalW} ${SVG_H}`}
            aria-hidden="true"
            className="hourly-svg"
          >
            <defs>
              <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                {mode === "temp" ? (
                  <>
                    <stop offset="0%" stopColor="#f59e0b" />
                    <stop offset="50%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor={windColor} />
                    <stop offset="100%" stopColor={windColor} />
                  </>
                )}
              </linearGradient>
              <linearGradient id={fillGradId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={mode === "temp" ? "#38bdf8" : windColor}
                  stopOpacity="0.24"
                />
                <stop
                  offset="100%"
                  stopColor={mode === "temp" ? "#38bdf8" : windColor}
                  stopOpacity="0"
                />
              </linearGradient>
            </defs>

            {area && <path d={area} fill={`url(#${fillGradId})`} />}
            {line && (
              <path
                d={line}
                fill="none"
                stroke={`url(#${strokeGradId})`}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {activePt && (
              <g>
                <circle
                  cx={activePt.x}
                  cy={activePt.y}
                  r="6.5"
                  fill={mode === "temp" ? "#f59e0b" : windColor}
                  fillOpacity="0.26"
                />
                <circle
                  cx={activePt.x}
                  cy={activePt.y}
                  r="3.8"
                  fill="#ffffff"
                  stroke={mode === "temp" ? "#f59e0b" : windColor}
                  strokeWidth="2.2"
                />
              </g>
            )}
          </svg>

          <div className="hourly-cols">
            {hourly.map((h, idx) => {
              const isSelected = idx === safeActive;
              const rainPct = h.rainChance ?? 0;
              const safety = evaluateHourSprayStatus(h);
              const dotCol = sprayStrokeColor(safety);

              return (
                <button
                  key={h.time}
                  type="button"
                  onClick={() => onSelectHour(idx)}
                  className={`h-col${isSelected ? " active" : ""}`}
                >
                  <span className="h-time tabular">
                    {idx === 0 ? labels.now : formatIstHour(h.time, lang)}
                  </span>

                  {mode === "temp" ? (
                    <>
                      <WeatherGlyph kind={wmoToWeatherIconKind(h.code, h.isDay)} size={22} />
                      <span className="h-val tabular">{h.temperature}°</span>
                      <span className="h-sub tabular">{rainPct >= 10 ? `${rainPct}%` : ""}</span>
                    </>
                  ) : (
                    <>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: 999,
                          background: dotCol,
                          margin: "6px 0 7px",
                        }}
                      />
                      <span className="h-val tabular" style={{ fontSize: 12.5 }}>
                        {h.wind ?? "—"}
                        <span style={{ fontSize: 9.5, opacity: 0.7 }}> km/h</span>
                      </span>
                      <span className="h-sub tabular" style={{ color: dotCol }}>
                        {safety === "night"
                          ? labels.nightLabel
                          : h.windGust != null
                            ? `${labels.gustShort} ${h.windGust}`
                            : `${h.temperature}°`}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
});

function formatShortDate(isoDate: string, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  const dayNum = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  const months: Record<Lang, readonly string[]> = {
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    mr: [
      "जाने",
      "फेब्रु",
      "मार्च",
      "एप्रि",
      "मे",
      "जून",
      "जुलै",
      "ऑग",
      "सप्टें",
      "ऑक्टो",
      "नोव्हें",
      "डिसें",
    ],
    hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुल", "अग", "सितं", "अक्टू", "नवं", "दिसं"],
  };
  return `${dayNum} ${months[lang][monthIdx] ?? ""}`;
}

export const DailyForecastSection = memo(function DailyForecastSection({
  days,
  currentTemp,
  heroHighLow,
  lang,
  labels,
}: {
  days: readonly WeatherDay[];
  currentTemp: number;
  heroHighLow: { high: number | null; low: number | null };
  lang: Lang;
  labels: {
    heading7: string;
    heading14: string;
    today: string;
    tomorrow: string;
    show14: string;
    show7: string;
    morningAftNgt: string;
    windSpray: string;
    humidityRain: string;
  };
}) {
  const [expanded14, setExpanded14] = useState(false);
  const [openDate, setOpenDate] = useState<string | null>(null);

  const normalizedDays = useMemo(() => {
    if (days.length === 0) return [];
    const first = days[0]!;
    return [
      { ...first, max: heroHighLow.high ?? first.max, min: heroHighLow.low ?? first.min },
      ...days.slice(1),
    ];
  }, [days, heroHighLow.high, heroHighLow.low]);

  const visibleDays = useMemo(
    () => (expanded14 ? normalizedDays.slice(0, 14) : normalizedDays.slice(0, 7)),
    [expanded14, normalizedDays],
  );

  const { gMin, gSpan } = useMemo(() => {
    const lows = visibleDays.map((d) => d.min).filter((v): v is number => v !== null);
    const highs = visibleDays.map((d) => d.max).filter((v): v is number => v !== null);
    const min = lows.length ? Math.min(...lows) : 15;
    const max = highs.length ? Math.max(...highs) : 35;
    return { gMin: min, gSpan: Math.max(1, max - min) };
  }, [visibleDays]);

  if (visibleDays.length === 0) return null;

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title">{expanded14 ? labels.heading14 : labels.heading7}</h2>
      </div>

      <div className="day-list">
        {visibleDays.map((day, idx) => {
          const isOpen = openDate === day.date;
          const rainPct = day.rainChance ?? 0;
          const lo = day.min ?? gMin;
          const hi = day.max ?? gMin + gSpan;
          const leftPct = Math.max(0, ((lo - gMin) / gSpan) * 100);
          const widthPct = Math.max(10, ((hi - lo) / gSpan) * 100);
          const liveDotPct =
            idx === 0 ? Math.min(98, Math.max(2, ((currentTemp - gMin) / gSpan) * 100)) : null;

          const dayName =
            idx === 0
              ? labels.today
              : idx === 1
                ? labels.tomorrow
                : formatIstWeekday(day.date, lang);
          const summary = summarizeDayForFarmer(day, lang);
          const mornEst =
            day.min !== null && day.max !== null
              ? Math.round(day.min + (day.max - day.min) * 0.3)
              : null;
          const ngtEst =
            day.min !== null && day.max !== null
              ? Math.round(day.min + (day.max - day.min) * 0.2)
              : null;

          return (
            <div key={day.date} className="day-row-wrap">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenDate((prev) => (prev === day.date ? null : day.date))}
                className="day-row"
              >
                <div className="min-w-0">
                  <div className="d-name">{dayName}</div>
                  <div className="d-date tabular">{formatShortDate(day.date, lang)}</div>
                </div>

                <div className="d-icon-col">
                  <WeatherGlyph kind={wmoToWeatherIconKind(day.code, true)} size={21} />
                  {rainPct >= 10 && <span className="d-rain-pct tabular">{rainPct}%</span>}
                </div>

                <span className="d-lo tabular">{day.min !== null ? `${day.min}°` : "—"}</span>

                <div className="d-track">
                  <div
                    className="d-fill"
                    style={{
                      left: `${leftPct}%`,
                      width: `${Math.min(100 - leftPct, widthPct)}%`,
                    }}
                  />
                  {liveDotPct !== null && (
                    <span className="d-dot" aria-hidden="true" style={{ left: `${liveDotPct}%` }} />
                  )}
                </div>

                <span className="d-hi tabular">{day.max !== null ? `${day.max}°` : "—"}</span>

                <ChevronDown className={`d-chev size-3.5${isOpen ? " open" : ""}`} />
              </button>

              <div className={`acc${isOpen ? " open" : ""}`}>
                <div className="acc-in">
                  <div className="day-drawer">
                    <div className="day-drawer-grid">
                      <div>
                        <div className="dd-lbl">{labels.morningAftNgt}</div>
                        <div className="dd-val tabular">
                          {mornEst !== null ? `${mornEst}°` : "—"} /{" "}
                          {day.max !== null ? `${day.max}°` : "—"} /{" "}
                          {ngtEst !== null ? `${ngtEst}°` : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="dd-lbl">{labels.windSpray}</div>
                        <div className="dd-val tabular">
                          {day.windMax != null ? `${day.windMax} km/h` : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="dd-lbl">{labels.humidityRain}</div>
                        <div className="dd-val tabular">
                          {rainPct}% · {day.rainMm ?? 0} mm
                        </div>
                      </div>
                    </div>
                    <div style={{ color: "var(--ink-sec)", lineHeight: 1.38 }}>
                      <strong style={{ color: "var(--ink)" }}>{summary.sprayTag}</strong> ·{" "}
                      {summary.irrigationNote}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {normalizedDays.length > 7 && (
        <button type="button" onClick={() => setExpanded14((v) => !v)} className="expand-btn">
          <span>{expanded14 ? labels.show7 : labels.show14}</span>
          <ChevronDown className={`d-chev size-3.5${expanded14 ? " open" : ""}`} />
        </button>
      )}
    </section>
  );
});
