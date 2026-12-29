import { memo, useEffect, useMemo, useState } from "react";
import type { Lang } from "@/lib/crops";
import type { MarketAdvicePayload, MarketAdviceVerdict } from "@/routes/api/market-advice";
import { AlertCircle, CheckCircle2, Clock, Scale } from "lucide-react";

const CLIENT_TTL_MS = 30 * 60 * 1000;
const memoryCache = new Map<string, { expiresAt: number; data: MarketAdvicePayload }>();

function readCachedAdvice(key: string): MarketAdvicePayload | null {
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`mm_advice:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { expiresAt: number; data: MarketAdvicePayload };
    if (parsed && parsed.expiresAt > Date.now() && parsed.data?.headline) {
      memoryCache.set(key, parsed);
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedAdvice(key: string, data: MarketAdvicePayload) {
  const entry = { expiresAt: Date.now() + CLIENT_TTL_MS, data };
  memoryCache.set(key, entry);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`mm_advice:${key}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

function buildLocalFallback(props: MarketAdviceCardProps): MarketAdvicePayload {
  const hist = props.history7d ?? [];
  const avg =
    hist.length > 0
      ? Math.round(hist.reduce((acc, p) => acc + p.price, 0) / hist.length)
      : props.modalPrice;
  const pct = avg > 0 ? Number((((props.modalPrice - avg) / avg) * 100).toFixed(1)) : 0;
  const verdict: MarketAdviceVerdict = pct >= 4 ? "SELL" : pct <= -3 ? "HOLD" : "SPLIT";
  const modalFmt = `₹${Math.round(props.modalPrice).toLocaleString("en-IN")}/q`;
  const avgFmt = `₹${avg.toLocaleString("en-IN")}/q`;

  if (props.lang === "mr") {
    return {
      verdict,
      headline:
        verdict === "SELL"
          ? "आत्ताचा भाव मजबूत आहे — बहुतांश माल विका"
          : verdict === "HOLD"
            ? "3–5 दिवस थांबा — भाव सुधारण्याची शक्यता"
            : "60% माल आत्ता विका, 40% पुढील 5–7 दिवसांसाठी ठेवा",
      confidence: 76,
      reasons: [
        `आजचा भाव ${modalFmt} आहे (सरासरी ${avgFmt}, ${pct >= 0 ? `+${pct}%` : `${pct}%`}).`,
        `किमान ₹${Math.round(props.minPrice).toLocaleString("en-IN")} ते कमाल ₹${Math.round(props.maxPrice).toLocaleString("en-IN")} दरम्यान लिलाव सुरू आहेत.`,
      ],
      riskNote: "अचानक आवक वाढल्यास सकाळचे ताजे भाव तपासून निर्णय घ्या.",
      source: "deterministic",
    };
  }
  if (props.lang === "hi") {
    return {
      verdict,
      headline:
        verdict === "SELL"
          ? "अभी भाव मजबूत है — ज़्यादातर माल बेच दें"
          : verdict === "HOLD"
            ? "3–5 दिन रुकें — भाव ऊपर जाने की संभावना"
            : "60% माल अभी बेचें, 40% अगले 5–7 दिन रोकें",
      confidence: 76,
      reasons: [
        `आज का मॉडल भाव ${modalFmt} है (औसत ${avgFmt}, ${pct >= 0 ? `+${pct}%` : `${pct}%`}).`,
        `मंडी में ₹${Math.round(props.minPrice).toLocaleString("en-IN")} से ₹${Math.round(props.maxPrice).toLocaleString("en-IN")} के बीच नीलामी हो रही है।`,
      ],
      riskNote: "आवक अचानक बढ़ने पर सुबह के ताज़ा नीलामी भाव ज़रूर जांचें।",
      source: "deterministic",
    };
  }
  return {
    verdict,
    headline:
      verdict === "SELL"
        ? "Rates are firm today — sell majority of your lot"
        : verdict === "HOLD"
          ? "Hold 3–5 days for firmer auction rates"
          : "Sell 60% now, hold 40% for 5–7 days",
    confidence: 76,
    reasons: [
      `Modal rate ${modalFmt} is ${pct >= 0 ? `${pct}% above` : `${Math.abs(pct)}% below`} the recent average (${avgFmt}).`,
      `Auction spread sits between ₹${Math.round(props.minPrice).toLocaleString("en-IN")} and ₹${Math.round(props.maxPrice).toLocaleString("en-IN")}.`,
    ],
    riskNote: "Watch for sudden arrival spikes before dispatching your load.",
    source: "deterministic",
  };
}

const BADGE_COPY: Record<MarketAdviceVerdict, Record<Lang, string>> = {
  SELL: { en: "SELL NOW", mr: "आताच विका", hi: "अभी बेचें" },
  HOLD: { en: "HOLD", mr: "थांबा", hi: "रुकें" },
  SPLIT: { en: "SPLIT SELL", mr: "अर्धा माल विका", hi: "आधा माल बेचें" },
};

const CONF_LABEL: Record<Lang, string> = {
  en: "Confidence",
  mr: "विश्वासार्हता",
  hi: "विश्वसनीयता",
};

export interface MarketAdviceCardProps {
  crop: string;
  mandiName: string;
  district?: string;
  state?: string;
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  arrivals?: number | null;
  history7d?: Array<{ label: string; price: number }>;
  forecastPoints?: Array<{ dayOffset: number; expected: number; low: number; high: number }>;
  currentDate: string;
  lang: Lang;
}

export const MarketAdviceCard = memo(function MarketAdviceCard(props: MarketAdviceCardProps) {
  const cacheKey = useMemo(
    () =>
      `${props.crop.toLowerCase()}|${props.mandiName.toLowerCase()}|${props.currentDate}|${props.lang}|${Math.round(props.modalPrice)}`,
    [props.crop, props.mandiName, props.currentDate, props.lang, props.modalPrice],
  );

  const [advice, setAdvice] = useState<MarketAdvicePayload | null>(() =>
    readCachedAdvice(cacheKey),
  );
  const [loading, setLoading] = useState<boolean>(() => !readCachedAdvice(cacheKey));

  useEffect(() => {
    const cached = readCachedAdvice(cacheKey);
    if (cached) {
      setAdvice(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);

    void fetch("/api/market-advice", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        crop: props.crop,
        mandiName: props.mandiName,
        district: props.district,
        state: props.state,
        modalPrice: props.modalPrice,
        minPrice: props.minPrice,
        maxPrice: props.maxPrice,
        arrivals: props.arrivals ?? null,
        history7d: props.history7d?.slice(-7) ?? [],
        forecastPoints: props.forecastPoints ?? [],
        currentDate: props.currentDate,
        lang: props.lang,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("advice_http_error");
        const json = (await res.json()) as { ok?: boolean; advice?: MarketAdvicePayload };
        if (json.ok && json.advice) return json.advice;
        throw new Error("advice_invalid_payload");
      })
      .then((data) => {
        if (cancelled) return;
        writeCachedAdvice(cacheKey, data);
        setAdvice(data);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = buildLocalFallback(props);
        writeCachedAdvice(cacheKey, fallback);
        setAdvice(fallback);
        setLoading(false);
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    cacheKey,
    props.crop,
    props.mandiName,
    props.district,
    props.state,
    props.modalPrice,
    props.minPrice,
    props.maxPrice,
    props.arrivals,
    props.currentDate,
    props.lang,
  ]);

  if (loading && !advice) {
    return (
      <section className="mm-markets-card p-5" role="status" aria-busy="true">
        <div className="flex items-center justify-between gap-2">
          <div className="h-5 w-24 animate-pulse rounded-full bg-muted/75" />
          <div className="h-4 w-28 animate-pulse rounded-md bg-muted/60" />
        </div>
        <div className="mt-3 h-4 w-4/5 animate-pulse rounded-md bg-muted/70" />
      </section>
    );
  }

  const resolved = advice ?? buildLocalFallback(props);

  const badgeSpec =
    resolved.verdict === "SELL"
      ? {
          icon: CheckCircle2,
          cls: "bg-[#0B6E46]/12 text-[#0B6E46] dark:bg-[#30D158]/18 dark:text-[#30D158]",
        }
      : resolved.verdict === "HOLD"
        ? {
            icon: Clock,
            cls: "bg-sky-500/14 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300",
          }
        : {
            icon: Scale,
            cls: "bg-amber-500/14 text-amber-700 dark:bg-amber-400/18 dark:text-amber-300",
          };

  const VerdictIcon = badgeSpec.icon;

  return (
    <section className="mm-markets-card space-y-3 p-5">
      {/* Top row: Verdict Badge + Single-Line Confidence */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-sans text-[11px] font-bold tracking-wide ${badgeSpec.cls}`}
        >
          <VerdictIcon className="size-3.5" strokeWidth={1.85} />
          <span>{BADGE_COPY[resolved.verdict][props.lang]}</span>
        </span>

        <span className="shrink-0 whitespace-nowrap font-sans text-xs font-semibold text-muted-foreground tabular-nums">
          {CONF_LABEL[props.lang]}:{" "}
          <strong className="text-foreground">{resolved.confidence}%</strong>
        </span>
      </div>

      {/* Bold 1-line recommendation */}
      <h3 className="font-display text-[15px] font-bold leading-snug text-foreground">
        {resolved.headline}
      </h3>

      {/* 2 crisp grounded bullet reasons */}
      <ul className="space-y-1.5 font-sans text-[12.5px] leading-relaxed text-muted-foreground">
        {resolved.reasons.map((reason, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#0B6E46] dark:bg-[#30D158]"
            />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      {/* Subtle 1-line risk note */}
      <p className="flex items-center gap-1.5 border-t border-border/50 pt-2.5 font-sans text-[11.5px] font-medium text-muted-foreground">
        <AlertCircle className="size-3.5 shrink-0 opacity-75" strokeWidth={1.85} />
        <span>{resolved.riskNote}</span>
      </p>
    </section>
  );
});
