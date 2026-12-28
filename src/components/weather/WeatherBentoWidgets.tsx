import { memo, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, Compass, Eye, ShieldCheck, Sun } from "lucide-react";

import type { Lang } from "@/lib/crops";
import {
  assessFungalRisk,
  classifySeaLevelPressure,
  classifyWindSpeed,
  compassDirection,
  uvLabel,
} from "@/lib/farm-insights";
import { formatIstTime, istDate } from "@/lib/format";
import type { WeatherResult } from "@/lib/weather.functions";

type OkWeather = Extract<WeatherResult, { ok: true }>;

export const WeatherBentoAndExtra = memo(function WeatherBentoAndExtra({
  data,
  lang,
  labels,
}: {
  data: OkWeather;
  lang: Lang;
  labels: {
    diseaseTitle: string;
    riskLow: string;
    riskMedium: string;
    riskHigh: string;
    diseaseDryNight: string;
    diseaseDryDay: string;
    diseaseWatch: string;
    windTitle: string;
    gustPrefix: string;
    visibilityTitle: string;
    visClear: string;
    visHazy: string;
    visLow: string;
    sunriseTitle: string;
    sunsetTitle: string;
    leftSuffix: (h: number, m: number) => string;
    inSuffix: (h: number, m: number) => string;
    extraTitle: string;
    pressure: string;
    dewPoint: string;
    uvIndex: string;
    soilWaterLoss: string;
    soilMoisture: string;
  };
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const [gaugeVisible, setGaugeVisible] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const gaugeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = gaugeRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setGaugeVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setGaugeVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const cur = data.current;
  const today = data.days[0];
  const isNight = cur.isDay === false;

  // 1. Disease risk gauge
  const fungal = useMemo(
    () => assessFungalRisk(cur.temperature, cur.dewPoint, cur.humidity, lang),
    [cur.temperature, cur.dewPoint, cur.humidity, lang],
  );
  const riskPct = fungal.level === "high" ? 0.86 : fungal.level === "moderate" ? 0.54 : 0.22;
  const riskColor =
    fungal.level === "high" ? "#f43f5e" : fungal.level === "moderate" ? "#f59e0b" : "#10b981";
  const riskLabel =
    fungal.level === "high"
      ? labels.riskHigh
      : fungal.level === "moderate"
        ? labels.riskMedium
        : labels.riskLow;
  const riskSub =
    fungal.level === "low"
      ? isNight
        ? labels.diseaseDryNight
        : labels.diseaseDryDay
      : labels.diseaseWatch;

  const arcLen = 110;
  const dashOffset = gaugeVisible ? arcLen * (1 - riskPct) : arcLen;

  // 2. Wind & gusts compass
  const windDeg = typeof cur.windDirection === "number" ? cur.windDirection : 0;
  const windDir = compassDirection(cur.windDirection, lang);
  const gustClass = classifyWindSpeed(cur.windGust ?? cur.wind, lang);

  // 3. Visibility 5-bar scale
  const visKm = cur.visibility;
  const activeBars =
    visKm == null ? 0 : visKm >= 16 ? 5 : visKm >= 10 ? 4 : visKm >= 6 ? 3 : visKm >= 3 ? 2 : 1;
  const visSub =
    visKm == null
      ? "—"
      : visKm >= 10
        ? labels.visClear
        : visKm >= 4
          ? labels.visHazy
          : labels.visLow;

  // 4. Solar Arc (real sunrise / sunset & elapsed daylight progress along quadratic Bezier)
  const solar = useMemo(() => {
    const nowDate = data.observedAt ? istDate(data.observedAt) : new Date();
    const srDate = data.sunrise ? istDate(data.sunrise) : null;
    const ssDate = data.sunset ? istDate(data.sunset) : null;

    let t = 0.5;
    if (srDate && ssDate && ssDate.getTime() > srDate.getTime()) {
      t = (nowDate.getTime() - srDate.getTime()) / (ssDate.getTime() - srDate.getTime());
      t = Math.min(1, Math.max(0, t));
    } else if (isNight) {
      t = 0;
    }

    // Quadratic Bezier P0(14,48), P1(64,2), P2(114,48)
    const x = (1 - t) * (1 - t) * 14 + 2 * (1 - t) * t * 64 + t * t * 114;
    const y = (1 - t) * (1 - t) * 48 + 2 * (1 - t) * t * 2 + t * t * 48;

    let title = labels.sunsetTitle;
    let timeStr = ssDate ? formatIstTime(ssDate, lang) : "—";
    let subStr = srDate ? `${labels.sunriseTitle} ${formatIstTime(srDate, lang)}` : "";

    if (isNight && srDate) {
      let nextSr = data.nextSunrise ? istDate(data.nextSunrise) : srDate;
      if (nextSr.getTime() <= nowDate.getTime()) {
        nextSr = new Date(srDate.getTime() + 24 * 3600_000);
      }
      const minsTotal = Math.max(0, Math.round((nextSr.getTime() - nowDate.getTime()) / 60_000));
      title = labels.sunriseTitle;
      timeStr = formatIstTime(nextSr, lang);
      subStr = labels.inSuffix(Math.floor(minsTotal / 60), minsTotal % 60);
    } else if (ssDate && ssDate.getTime() > nowDate.getTime()) {
      const minsLeft = Math.max(0, Math.round((ssDate.getTime() - nowDate.getTime()) / 60_000));
      subStr = labels.leftSuffix(Math.floor(minsLeft / 60), minsLeft % 60);
    }

    return { t, x, y, title, timeStr, subStr };
  }, [data.nextSunrise, data.observedAt, data.sunrise, data.sunset, isNight, labels, lang]);

  const pressureInfo = classifySeaLevelPressure(cur.pressure, cur.pressureDelta6h, lang);
  const peakUv = isNight
    ? (cur.uvPeakTomorrow ?? cur.uvPeakToday ?? null)
    : (cur.uvPeakToday ?? null);
  const et0Value = cur.et0Today ?? today?.et0Mm ?? null;
  const soilMoistPct =
    typeof cur.soilMoisture === "number" ? `${Math.round(cur.soilMoisture * 100)}%` : null;

  const arcGradId = `mm_solar_${uid}`;

  return (
    <>
      <section className="bento">
        {/* 1. Disease Risk Radial Arc */}
        <div ref={gaugeRef} className="bento-card">
          <div className="b-head">
            <ShieldCheck className="size-3.5" />
            <span>{labels.diseaseTitle}</span>
          </div>

          <div className="my-1 flex items-center justify-center">
            <svg width="96" height="54" viewBox="0 0 96 54" aria-hidden="true">
              <path
                d="M 13 46 A 35 35 0 0 1 83 46"
                fill="none"
                stroke="var(--seg-track)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 13 46 A 35 35 0 0 1 83 46"
                fill="none"
                stroke={riskColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={dashOffset}
                style={{ transition: "stroke-dashoffset 700ms var(--ease-out)" }}
              />
            </svg>
          </div>

          <div>
            <div className="b-val">{riskLabel}</div>
            <div className="b-sub">{riskSub}</div>
          </div>
        </div>

        {/* 2. Wind & Gusts Compass Rose */}
        <div className="bento-card">
          <div className="b-head">
            <Compass className="size-3.5" />
            <span>{labels.windTitle}</span>
          </div>

          <div className="my-0.5 flex items-center justify-center">
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="var(--divider)"
                strokeWidth="1.5"
                strokeDasharray="2 3"
              />
              <text
                x="32"
                y="12"
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fill="var(--ink-mut)"
              >
                N
              </text>
              <text
                x="32"
                y="57"
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fill="var(--ink-mut)"
              >
                S
              </text>
              <text
                x="10"
                y="34.5"
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fill="var(--ink-mut)"
              >
                W
              </text>
              <text
                x="54"
                y="34.5"
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fill="var(--ink-mut)"
              >
                E
              </text>
              <g className="needle" style={{ "--wind-deg": `${windDeg}deg` } as CSSProperties}>
                <polygon points="32,14 35.5,32 32,29 28.5,32" fill="#0b8a57" />
                <polygon points="32,50 35,32 32,35 29,32" fill="var(--ink-mut)" opacity="0.55" />
                <circle cx="32" cy="32" r="2.8" fill="var(--ink)" />
              </g>
            </svg>
          </div>

          <div>
            <div className="b-val tabular">{cur.wind !== null ? `${cur.wind} km/h` : "—"}</div>
            <div className="b-sub tabular truncate">
              {cur.windGust !== null
                ? `${labels.gustPrefix} ${cur.windGust} km/h${windDir ? ` · ${windDir}` : ""}`
                : gustClass.label}
            </div>
          </div>
        </div>

        {/* 3. Visibility 5-Bar Rising Scale */}
        <div className="bento-card">
          <div className="b-head">
            <Eye className="size-3.5" />
            <span>{labels.visibilityTitle}</span>
          </div>

          <div className="my-2 flex h-11 items-end gap-1.5 px-1" aria-hidden="true">
            {[14, 20, 27, 34, 42].map((h, i) => {
              const filled = i < activeBars;
              return (
                <span
                  key={h}
                  style={{
                    flex: 1,
                    height: h,
                    borderRadius: 6,
                    background: filled ? "#0284c7" : "var(--seg-track)",
                    opacity: filled ? 0.45 + (i + 1) * 0.11 : 1,
                  }}
                />
              );
            })}
          </div>

          <div>
            <div className="b-val tabular">{visKm !== null ? `${visKm} km` : "—"}</div>
            <div className="b-sub">{visSub}</div>
          </div>
        </div>

        {/* 4. Sunset / Sunrise Solar Arc */}
        <div className="bento-card">
          <div className="b-head">
            <Sun className="size-3.5" />
            <span>{solar.title}</span>
          </div>

          <div className="my-0.5 flex items-center justify-center">
            <svg width="128" height="58" viewBox="0 0 128 58" aria-hidden="true">
              <defs>
                <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#f97316" />
                </linearGradient>
              </defs>
              <line x1="6" y1="48" x2="122" y2="48" stroke="var(--divider)" strokeWidth="1.2" />
              <path
                d="M 14 48 Q 64 2 114 48"
                fill="none"
                stroke="var(--ink-mut)"
                strokeOpacity="0.35"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              {!isNight && (
                <>
                  <path
                    d="M 14 48 Q 64 2 114 48"
                    fill="none"
                    stroke={`url(#${arcGradId})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${Math.round(solar.t * 100)} 100`}
                  />
                  <circle cx={solar.x} cy={solar.y} r="8" fill="#fbbf24" className="sun-halo" />
                  <circle
                    cx={solar.x}
                    cy={solar.y}
                    r="4"
                    fill="#ffffff"
                    stroke="#f59e0b"
                    strokeWidth="2"
                  />
                </>
              )}
            </svg>
          </div>

          <div>
            <div className="b-val tabular">{solar.timeStr}</div>
            <div className="b-sub tabular truncate">{solar.subStr || "—"}</div>
          </div>
        </div>
      </section>

      {/* Extra Weather Info Collapsible Drawer (Real API values only) */}
      <section className="card">
        <button
          type="button"
          aria-expanded={extraOpen}
          onClick={() => setExtraOpen((v) => !v)}
          className="extra-trigger"
        >
          <span>{labels.extraTitle}</span>
          <ChevronDown className={`d-chev size-4${extraOpen ? " open" : ""}`} />
        </button>

        <div className={`acc${extraOpen ? " open" : ""}`}>
          <div className="acc-in">
            <div className="extra-grid">
              <div>
                <div className="ex-lbl">{labels.pressure}</div>
                <div className="ex-val tabular">
                  {cur.pressure !== null ? `${cur.pressure} hPa ${pressureInfo.trendArrow}` : "—"}
                </div>
                {cur.pressure !== null && <div className="ex-sub">{pressureInfo.label}</div>}
              </div>

              <div>
                <div className="ex-lbl">{labels.dewPoint}</div>
                <div className="ex-val tabular">
                  {cur.dewPoint != null ? `${Math.round(cur.dewPoint)}°C` : "—"}
                </div>
                {cur.dewPoint != null && <div className="ex-sub">{fungal.label}</div>}
              </div>

              <div>
                <div className="ex-lbl">{labels.uvIndex}</div>
                <div className="ex-val tabular">
                  {peakUv !== null
                    ? `${peakUv} · ${uvLabel(peakUv, lang, true)}`
                    : cur.uvIndex !== null
                      ? `${cur.uvIndex} · ${uvLabel(cur.uvIndex, lang, cur.isDay)}`
                      : "—"}
                </div>
              </div>

              <div>
                <div className="ex-lbl">{labels.soilWaterLoss}</div>
                <div className="ex-val tabular">
                  {et0Value !== null ? `${et0Value} mm/day` : "—"}
                </div>
              </div>

              {soilMoistPct !== null && (
                <div>
                  <div className="ex-lbl">{labels.soilMoisture}</div>
                  <div className="ex-val tabular">{soilMoistPct}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
});
