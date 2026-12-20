import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { marketCommodityVariants } from "./market-commodity";
import { filterDistrictRecords, marketDistrictVariants } from "./market-district";
import { locateMarketSync } from "./market-geo";
import { istToday } from "./market-freshness";
import { localizeDistrict, localizeMarketName } from "./market-locale";

const schema = z.object({
  commodity: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(60),
  district: z.string().trim().min(1).max(60),
  market: z.string().trim().min(1).max(80),
  lang: z.enum(["en", "mr", "hi"]).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export type ForecastLang = "en" | "mr" | "hi";
export type ForecastVerdict = "sell_now" | "hold_3_5_days" | "sell_partially";

export type ForecastFactor = {
  category: "arrivals" | "weather" | "demand";
  label: string;
  summary: string;
};

export type PredictionResult =
  | {
      ok: true;
      verdict: ForecastVerdict;
      direction: "up" | "down" | "flat";
      currentPrice: number;
      expectedPrice: number;
      rangeLow: number;
      rangeHigh: number;
      changePercent: number;
      horizonDays: number;
      recommendation: "sell_now" | "hold" | "sell_partially";
      reason: string;
      factors: ForecastFactor[];
      action: string;
      explanation: string;
      basedOnDays: number;
      generatedAt: string;
    }
  | {
      ok: false;
      reason: "insufficient_history" | "unavailable";
      message: string;
      basedOnDays: number;
    };

type HistoryPoint = {
  date: string;
  modal: number;
  min: number;
  max: number;
  arrival?: number | null;
};

type WeatherResearch = {
  available: boolean;
  totalRainMm: number;
  maxDailyRainMm: number;
  maxRainProb: number;
  maxTempC: number;
  signal: "heavy_rain" | "light_rain" | "heat" | "clear";
};

type NewsResearch = {
  headlines: string[];
  bullishHits: number;
  bearishHits: number;
};

type PriceStats = {
  currentPrice: number;
  momentumPct: number;
  volatilityPct: number;
  recentHigh: number;
  recentLow: number;
  districtAvg: number | null;
  basedOnDays: number;
};

const FORECAST_CACHE_TTL_MS = 15 * 60_000;
const forecastCache = new Map<string, { expiresAt: number; result: PredictionResult }>();

function roundToNearestTen(value: number): number {
  return Math.max(50, Math.round(value / 10) * 10);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanCommodityForSearch(commodity: string): string {
  return commodity
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchLiveWeatherSignal(input: {
  market: string;
  district: string;
  state: string;
  latitude?: number | undefined;
  longitude?: number | undefined;
}): Promise<WeatherResearch> {
  const fallback: WeatherResearch = {
    available: false,
    totalRainMm: 0,
    maxDailyRainMm: 0,
    maxRainProb: 0,
    maxTempC: 30,
    signal: "clear",
  };

  const coords =
    input.latitude != null && input.longitude != null
      ? { latitude: input.latitude, longitude: input.longitude }
      : locateMarketSync(input.market, input.district, input.state);

  if (!coords) return fallback;

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", coords.latitude.toFixed(4));
    url.searchParams.set("longitude", coords.longitude.toFixed(4));
    url.searchParams.set(
      "daily",
      "precipitation_sum,precipitation_probability_max,temperature_2m_max",
    );
    url.searchParams.set("forecast_days", "5");
    url.searchParams.set("timezone", "Asia/Kolkata");

    const response = await fetch(url.toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(2_500),
    });
    if (!response.ok) return fallback;

    const json = (await response.json()) as {
      daily?: {
        precipitation_sum?: number[];
        precipitation_probability_max?: number[];
        temperature_2m_max?: number[];
      };
    };

    const rains = (json.daily?.precipitation_sum ?? []).filter((n) => Number.isFinite(n));
    const probs = (json.daily?.precipitation_probability_max ?? []).filter((n) => Number.isFinite(n));
    const temps = (json.daily?.temperature_2m_max ?? []).filter((n) => Number.isFinite(n));

    const totalRainMm = Number(rains.reduce((s, n) => s + n, 0).toFixed(1));
    const maxDailyRainMm = rains.length ? Math.max(...rains) : 0;
    const maxRainProb = probs.length ? Math.max(...probs) : 0;
    const maxTempC = temps.length ? Math.round(Math.max(...temps)) : 30;

    let signal: WeatherResearch["signal"] = "clear";
    if (maxDailyRainMm >= 15 || totalRainMm >= 30) {
      signal = "heavy_rain";
    } else if (maxDailyRainMm >= 4 || maxRainProb >= 60) {
      signal = "light_rain";
    } else if (maxTempC >= 39) {
      signal = "heat";
    }

    return {
      available: true,
      totalRainMm,
      maxDailyRainMm,
      maxRainProb,
      maxTempC,
      signal,
    };
  } catch {
    return fallback;
  }
}

async function fetchLiveAgriNews(input: {
  commodity: string;
  state: string;
  district: string;
}): Promise<NewsResearch> {
  const empty: NewsResearch = { headlines: [], bullishHits: 0, bearishHits: 0 };
  const cropWord = cleanCommodityForSearch(input.commodity);
  if (!cropWord) return empty;

  try {
    const query = `${cropWord} (mandi OR price OR arrivals OR export OR harvest) ${input.state} India when:14d`;
    const url = new URL("https://news.google.com/rss/search");
    url.searchParams.set("q", query);
    url.searchParams.set("hl", "en-IN");
    url.searchParams.set("gl", "IN");
    url.searchParams.set("ceid", "IN:en");

    const response = await fetch(url.toString(), {
      headers: {
        accept: "application/rss+xml, application/xml, text/xml",
        "user-agent": "MarketMitra/1.0 (+https://marketmitra.app)",
      },
      signal: AbortSignal.timeout(2_800),
    });
    if (!response.ok) return empty;

    const xml = await response.text();
    const titles: string[] = [];
    const itemRegex = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<\/item>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null && titles.length < 5) {
      const cleaned = decodeXmlEntities(match[1] ?? "").replace(/\s+-\s+[^-]+$/, "").trim();
      if (cleaned && cleaned.length >= 12) {
        titles.push(cleaned);
      }
    }

    const joined = titles.join(" ").toLowerCase();
    const bullishPatterns = [
      /\b(?:surge|rise|rises|rising|jump|rally|firm|shortage|tight supply|export duty removed|export boost|damage|crop loss|higher demand|festive demand|msp hike)\b/g,
    ];
    const bearishPatterns = [
      /\b(?:fall|falls|falling|drop|drops|slump|crash|glut|bumper|heavy arrivals|arrival surge|oversupply|export ban|export duty|import|stock limit|soften)\b/g,
    ];

    const bullishHits = bullishPatterns.reduce(
      (sum, re) => sum + (joined.match(re)?.length ?? 0),
      0,
    );
    const bearishHits = bearishPatterns.reduce(
      (sum, re) => sum + (joined.match(re)?.length ?? 0),
      0,
    );

    return { headlines: titles, bullishHits, bearishHits };
  } catch {
    return empty;
  }
}

function analyzePriceSeries(
  history: HistoryPoint[],
  districtAvg: number | null,
  fallbackModal: number,
): PriceStats {
  if (history.length === 0) {
    return {
      currentPrice: fallbackModal,
      momentumPct: 0,
      volatilityPct: 5,
      recentHigh: Math.round(fallbackModal * 1.05),
      recentLow: Math.round(fallbackModal * 0.95),
      districtAvg,
      basedOnDays: 0,
    };
  }

  const recent = history.slice(-21);
  const latest = recent[recent.length - 1]!;
  const currentPrice = latest.modal;
  const modals = recent.map((h) => h.modal);
  const recentHigh = Math.max(...modals);
  const recentLow = Math.min(...modals);

  // Linear slope across last 7 trading sessions (or all available)
  const shortWin = recent.slice(-7);
  const n = shortWin.length;
  let momentumPct = 0;
  if (n >= 2) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let i = 0; i < n; i += 1) {
      const y = shortWin[i]!.modal;
      sumX += i;
      sumY += y;
      sumXY += i * y;
      sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
    const projected4Day = slope * 4;
    momentumPct = Number(
      Math.max(-9, Math.min(9, (projected4Day / Math.max(1, currentPrice)) * 100)).toFixed(1),
    );
  }

  const mean = modals.reduce((s, v) => s + v, 0) / modals.length;
  const variance = modals.reduce((s, v) => s + (v - mean) ** 2, 0) / modals.length;
  const stdDev = Math.sqrt(variance);
  const volatilityPct = Number(
    Math.max(3, Math.min(14, (stdDev / Math.max(1, mean)) * 100 * 1.4)).toFixed(1),
  );

  return {
    currentPrice,
    momentumPct,
    volatilityPct,
    recentHigh,
    recentLow,
    districtAvg,
    basedOnDays: recent.length,
  };
}

function buildGroundedFallbackForecast(input: {
  commodity: string;
  market: string;
  district: string;
  lang: ForecastLang;
  stats: PriceStats;
  weather: WeatherResearch;
  news: NewsResearch;
}): PredictionResult {
  const { stats, weather, news, lang, market, district } = input;
  const cropName = cleanCommodityForSearch(input.commodity);
  const displayMarket = localizeMarketName(market, lang, { includeApmcSuffix: true });
  const displayDistrict = localizeDistrict(district, lang);

  // Combine momentum + weather + news into a single bounded 3–7 day drift estimate
  let driftPct = stats.momentumPct * 0.7;
  if (weather.signal === "heavy_rain") driftPct += 1.8;
  if (weather.signal === "heat") driftPct -= 0.8;
  if (news.bullishHits > news.bearishHits) driftPct += 1.5;
  if (news.bearishHits > news.bullishHits) driftPct -= 1.8;
  driftPct = Number(Math.max(-8.5, Math.min(8.5, driftPct)).toFixed(1));

  const expectedPrice = roundToNearestTen(stats.currentPrice * (1 + driftPct / 100));
  const halfBand = Math.max(
    roundToNearestTen(stats.currentPrice * (Math.max(3.5, stats.volatilityPct) / 100)),
    50,
  );
  const rangeLow = roundToNearestTen(Math.min(expectedPrice, stats.currentPrice) - halfBand * 0.65);
  const rangeHigh = roundToNearestTen(
    Math.max(expectedPrice, stats.currentPrice) + halfBand * 0.85,
  );
  const changePercent = Number(
    (((expectedPrice - stats.currentPrice) / Math.max(1, stats.currentPrice)) * 100).toFixed(1),
  );

  const direction: "up" | "down" | "flat" =
    changePercent >= 1.5 ? "up" : changePercent <= -1.5 ? "down" : "flat";

  let verdict: ForecastVerdict = "sell_partially";
  if (direction === "up" && stats.volatilityPct < 10) {
    verdict = "hold_3_5_days";
  } else if (direction === "down") {
    verdict = "sell_now";
  } else if (stats.districtAvg && stats.currentPrice >= stats.districtAvg * 1.04) {
    verdict = "sell_now";
  } else {
    verdict = "sell_partially";
  }

  const recommendation: "sell_now" | "hold" | "sell_partially" =
    verdict === "hold_3_5_days" ? "hold" : verdict;

  // Build crisp 1-line bullets in the requested language
  const factors: ForecastFactor[] = [];

  if (lang === "mr") {
    factors.push({
      category: "arrivals",
      label: "आवक व भाव कल",
      summary:
        stats.momentumPct >= 1.5
          ? `${displayMarket} मध्ये मागील काही दिवसांत भाव मजबूत राहिले आहेत.`
          : stats.momentumPct <= -1.5
            ? `${displayMarket} मध्ये ताजी आवक वाढल्याने भावावर थोडा दबाव आहे.`
            : `${displayMarket} मध्ये आवक व लिलाव भाव सध्या स्थिर आहेत.`,
    });
    factors.push({
      category: "weather",
      label: "हवामान",
      summary:
        weather.signal === "heavy_rain"
          ? `पुढील 5 दिवसांत ${displayDistrict} मध्ये पावसाची शक्यता (${weather.totalRainMm} mm) — काढणी व वाहतूक मंदावू शकते.`
          : weather.signal === "light_rain"
            ? `${displayDistrict} मध्ये हलक्या सरींची शक्यता; माल कोरडा व झाकून ठेवा.`
            : weather.signal === "heat"
              ? `${displayDistrict} मध्ये तापमान ${weather.maxTempC}°C पर्यंत वाढेल — काढणी वेगवान होईल.`
              : `पुढील 5 दिवस हवामान कोरडे राहील, त्यामुळे बाजारात वाहतूक सुरळीत राहील.`,
    });
    factors.push({
      category: "demand",
      label: "मागणी व बाजार",
      summary:
        news.bullishHits > news.bearishHits
          ? `व्यापारी मागणी व बाहेरील उठाव चांगला असल्याने भावांना आधार मिळत आहे.`
          : news.bearishHits > news.bullishHits
            ? `बाजारात मुबलक पुरवठा असल्याने दरांत मोठी तेजी मर्यादित आहे.`
            : stats.districtAvg
              ? `जिल्ह्यातील सरासरी भाव ₹${stats.districtAvg.toLocaleString("en-IN")}/क्विंटल आसपास आहे.`
              : `स्थानिक व किरकोळ बाजारातील मागणी सध्या नियमित आहे.`,
    });
  } else if (lang === "hi") {
    factors.push({
      category: "arrivals",
      label: "आवक और भाव रुझान",
      summary:
        stats.momentumPct >= 1.5
          ? `${displayMarket} में पिछले कुछ दिनों से भाव मजबूती के साथ ऊपर रहे हैं।`
          : stats.momentumPct <= -1.5
            ? `${displayMarket} में ताज़ा आवक बढ़ने से भाव पर हल्का दबाव है।`
            : `${displayMarket} में आवक और नीलामी भाव फिलहाल स्थिर बने हुए हैं।`,
    });
    factors.push({
      category: "weather",
      label: "मौसम",
      summary:
        weather.signal === "heavy_rain"
          ? `अगले 5 दिनों में ${displayDistrict} में बारिश (${weather.totalRainMm} mm) से कटाई और ढुलाई धीमी हो सकती है।`
          : weather.signal === "light_rain"
            ? `${displayDistrict} में हल्की बारिश के आसार हैं; उपज सूखी और ढककर रखें।`
            : weather.signal === "heat"
              ? `${displayDistrict} में तापमान ${weather.maxTempC}°C तक रहेगा, जिससे कटाई तेज़ होगी।`
              : `अगले 5 दिन मौसम साफ रहेगा, मंडी तक माल पहुँचना आसान रहेगा।`,
    });
    factors.push({
      category: "demand",
      label: "मांग और बाज़ार",
      summary:
        news.bullishHits > news.bearishHits
          ? `बाहरी मांग और खरीद मजबूत रहने से भाव को सहारा मिल रहा है।`
          : news.bearishHits > news.bullishHits
            ? `भरपूर सप्लाई के चलते कीमतों में बड़ी तेजी सीमित रह सकती है।`
            : stats.districtAvg
              ? `ज़िले का औसत भाव करीब ₹${stats.districtAvg.toLocaleString("en-IN")}/क्विंटल चल रहा है।`
              : `स्थानीय और खुदरा बाज़ार की मांग सामान्य बनी हुई है।`,
    });
  } else {
    factors.push({
      category: "arrivals",
      label: "Arrivals",
      summary:
        stats.momentumPct >= 1.5
          ? `Recent auctions at ${displayMarket} show steady buyer strength and firm rates.`
          : stats.momentumPct <= -1.5
            ? `Higher fresh arrivals at ${displayMarket} are putting mild pressure on rates.`
            : `Arrivals and auction rates at ${displayMarket} have been steady over recent days.`,
    });
    factors.push({
      category: "weather",
      label: "Weather",
      summary:
        weather.signal === "heavy_rain"
          ? `Rain expected in ${displayDistrict} (${weather.totalRainMm} mm over 5 days) may slow harvest and tighten supply.`
          : weather.signal === "light_rain"
            ? `Light showers possible in ${displayDistrict}; keep harvested lots dry and covered.`
            : weather.signal === "heat"
              ? `Hot dry spell up to ${weather.maxTempC}°C in ${displayDistrict} favors quick harvest and higher supply.`
              : `Clear weather across ${displayDistrict} over the next 5 days keeps transport smooth.`,
    });
    factors.push({
      category: "demand",
      label: "Demand & Trade",
      summary:
        news.bullishHits > news.bearishHits
          ? `Regional trade updates point to firm demand supporting ${cropName.toLowerCase()} rates.`
          : news.bearishHits > news.bullishHits
            ? `Ample regional supply is keeping sharp price spikes in check.`
            : stats.districtAvg
              ? `District average is near ₹${stats.districtAvg.toLocaleString("en-IN")}/quintal with regular buyer demand.`
              : `Retail and mandi trade demand remains steady across the region.`,
    });
  }

  let reason = "";
  let action = "";
  if (lang === "mr") {
    if (verdict === "hold_3_5_days") {
      reason = `चांगली मागणी व मर्यादित आवकेमुळे पुढील 3–5 दिवसांत भाव किंचित वाढण्याची शक्यता आहे.`;
      action = `माल सुरक्षित साठवता येत असल्यास 3–5 दिवस थांबून विक्री करा.`;
    } else if (verdict === "sell_now") {
      reason = `ताजी आवक वाढत असल्याने सध्याचा भाव चांगला आहे; पुढे भाव थोडे नरम होऊ शकतात.`;
      action = `तयार माल आज किंवा उद्याच विकून चांगला दर पक्का करा.`;
    } else {
      reason = `भाव स्थिर ते किंचित चढ-उताराच्या पातळीत राहतील; दोन्ही बाजूंचा समतोल आहे.`;
      action = `अर्धा माल आता विकून खर्च भागवा आणि उरलेला माल 3–5 दिवस थांबवून पहा.`;
    }
  } else if (lang === "hi") {
    if (verdict === "hold_3_5_days") {
      reason = `मजबूत मांग और सीमित आवक के चलते अगले 3–5 दिनों में भाव थोड़ा बढ़ सकते हैं।`;
      action = `अगर उपज सुरक्षित रख सकते हैं, तो 3–5 दिन रुककर बेचना बेहतर रहेगा।`;
    } else if (verdict === "sell_now") {
      reason = `ताज़ा आवक बढ़ने से आगे भाव हल्के नरम हो सकते हैं, अभी का रेट अच्छा है।`;
      action = `तैयार माल आज-कल में बेचकर अच्छा भाव पक्का कर लें।`;
    } else {
      reason = `भाव सीमित दायरे में रहने के आसार हैं, इसलिए एक साथ सारा माल बेचना ज़रूरी नहीं।`;
      action = `आधा माल अभी बेचें और बाकी हिस्सा 3–5 दिन बाद भाव देखकर बेचें।`;
    }
  } else {
    if (verdict === "hold_3_5_days") {
      reason = `Firm demand and tighter near-term supply point to slightly better rates over the next 3–5 days.`;
      action = `Hold dry, good-quality stock for 3–5 days and watch daily auction rates before selling.`;
    } else if (verdict === "sell_now") {
      reason = `Rising fresh arrivals could soften rates over the next few days, making today's rate attractive.`;
      action = `Sell your ready lots now while current prices remain supportive.`;
    } else {
      reason = `Prices are likely to stay within a steady range with balanced arrivals and buyer demand.`;
      action = `Sell half your lot now to lock in cash, and hold the rest for 3–5 days if rates firm up.`;
    }
  }

  return {
    ok: true,
    verdict,
    direction,
    currentPrice: stats.currentPrice,
    expectedPrice,
    rangeLow,
    rangeHigh,
    changePercent,
    horizonDays: 5,
    recommendation,
    reason,
    factors,
    action,
    explanation: reason,
    basedOnDays: Math.max(stats.basedOnDays, 1),
    generatedAt: new Date().toISOString(),
  };
}

function sanitizeLlmText(raw: unknown, fallback: string, maxLen: number): string {
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str) return fallback;
  // Strip any accidental "AI" / backend names so output always reads like clear human market advice
  const cleaned = str
    .replace(/\b(?:AI-powered|Mitra AI|AI|AGMARKNET|MSAMB|CEDA|e-NAM)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

async function synthesizeWithGateway(input: {
  commodity: string;
  market: string;
  district: string;
  state: string;
  lang: ForecastLang;
  history: HistoryPoint[];
  stats: PriceStats;
  weather: WeatherResearch;
  news: NewsResearch;
  baseline: Extract<PredictionResult, { ok: true }>;
}): Promise<Extract<PredictionResult, { ok: true }> | null> {
  const groqKey = process.env["GROQ_API_KEY"];
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!groqKey && !lovableKey) return null;

  const langLabel =
    input.lang === "mr" ? "Marathi" : input.lang === "hi" ? "Hindi" : "simple English";

  const localizedMarket = localizeMarketName(input.market, input.lang, {
    includeApmcSuffix: true,
  });
  const localizedDistrict = localizeDistrict(input.district, input.lang);

  const systemPrompt = [
    "You are an experienced Indian mandi market advisor helping a farmer decide when to sell.",
    `Respond strictly in ${langLabel} (including mandi and district names — write "${localizedMarket}" and "${localizedDistrict}", never raw English "APMC ..."). Keep every sentence short, concrete, and easy for a farmer to scan in 3 seconds.`,
    "Use Western digits (0-9) for numbers and prices.",
    "NEVER mention 'AI', 'algorithm', 'model', 'AGMARKNET', 'MSAMB', or technical finance jargon.",
    "Return strictly valid JSON with keys:",
    "- verdict: 'sell_now' | 'hold_3_5_days' | 'sell_partially'",
    "- direction: 'up' | 'down' | 'flat'",
    "- rangeLow: integer INR/quintal (within -12% to +12% of currentPrice)",
    "- rangeHigh: integer INR/quintal (> rangeLow, within -12% to +12% of currentPrice)",
    "- reason: 1 plain sentence explaining the verdict (max 150 chars)",
    "- factors: array of 3 objects { category: 'arrivals'|'weather'|'demand', label: short 1-2 word label, summary: crisp 1-line plain reason max 110 chars }",
    "- action: 1 short practical sentence telling the farmer what to do (max 130 chars)",
  ].join("\n");

  const weatherSummary = input.weather.available
    ? `5-day forecast for ${localizedDistrict}: total rain ${input.weather.totalRainMm}mm, max daily rain ${input.weather.maxDailyRainMm}mm, max rain chance ${input.weather.maxRainProb}%, max temp ${input.weather.maxTempC}°C (${input.weather.signal}).`
    : "Live regional weather unavailable.";

  const newsSummary =
    input.news.headlines.length > 0
      ? `Recent India agri news headlines:\n- ${input.news.headlines.join("\n- ")}`
      : "No major breaking headlines found in the past 14 days.";

  const recentPointsText = input.history
    .slice(-14)
    .map((h) => `${h.date}: ₹${h.modal}`)
    .join(", ");

  const userPrompt = [
    `Crop: ${cleanCommodityForSearch(input.commodity)}`,
    `Market: ${localizedMarket}, ${localizedDistrict}, ${input.state}`,
    `Current Modal Rate: ₹${input.stats.currentPrice}/quintal`,
    input.stats.districtAvg ? `District Average Today: ₹${input.stats.districtAvg}/quintal` : "",
    `Recent Price Momentum: ${input.stats.momentumPct}% | Volatility: ${input.stats.volatilityPct}%`,
    recentPointsText ? `Recent Prices: ${recentPointsText}` : "",
    weatherSummary,
    newsSummary,
  ]
    .filter(Boolean)
    .join("\n");

  const callEndpoint = async (
    url: string,
    headers: Record<string, string>,
    model: string,
  ): Promise<string | null> => {
    const response = await fetch(url, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(4_500),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.25,
      }),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return json.choices?.[0]?.message?.content ?? null;
  };

  let rawContent: string | null = null;
  if (groqKey) {
    try {
      rawContent = await callEndpoint(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        "llama-3.3-70b-versatile",
      );
    } catch {
      rawContent = null;
    }
  }

  if (!rawContent && lovableKey) {
    try {
      rawContent = await callEndpoint(
        "https://ai.gateway.lovable.dev/v1/chat/completions",
        {
          "Content-Type": "application/json",
          "Lovable-API-Key": lovableKey,
        },
        "google/gemini-3.6-flash",
      );
    } catch {
      rawContent = null;
    }
  }

  if (!rawContent) return null;

  try {
    const parsed = JSON.parse(rawContent) as Record<string, unknown>;
    const current = input.stats.currentPrice;
    const minAllowed = roundToNearestTen(current * 0.88);
    const maxAllowed = roundToNearestTen(current * 1.12);

    const parsedLow = Number(parsed["rangeLow"]);
    const parsedHigh = Number(parsed["rangeHigh"]);
    const rawLow = Number.isFinite(parsedLow)
      ? Math.max(minAllowed, Math.min(maxAllowed, roundToNearestTen(parsedLow)))
      : input.baseline.rangeLow;
    const rawHigh = Number.isFinite(parsedHigh)
      ? Math.max(minAllowed, Math.min(maxAllowed, roundToNearestTen(parsedHigh)))
      : input.baseline.rangeHigh;

    const rangeLow = Math.min(rawLow, rawHigh);
    const rangeHigh =
      Math.max(rawLow, rawHigh) > rangeLow ? Math.max(rawLow, rawHigh) : rangeLow + 100;
    const expectedPrice = roundToNearestTen((rangeLow + rangeHigh) / 2);
    const changePercent = Number(
      (((expectedPrice - current) / Math.max(1, current)) * 100).toFixed(1),
    );

    const verdictRaw = parsed["verdict"];
    const verdict: ForecastVerdict =
      verdictRaw === "sell_now" ||
      verdictRaw === "hold_3_5_days" ||
      verdictRaw === "sell_partially"
        ? verdictRaw
        : input.baseline.verdict;

    const directionRaw = parsed["direction"];
    const direction: "up" | "down" | "flat" =
      directionRaw === "up" || directionRaw === "down" || directionRaw === "flat"
        ? directionRaw
        : input.baseline.direction;

    const rawFactors = Array.isArray(parsed["factors"]) ? parsed["factors"] : [];
    const factors: ForecastFactor[] = rawFactors
      .slice(0, 3)
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        const cat = obj["category"];
        const category: ForecastFactor["category"] =
          cat === "arrivals" || cat === "weather" || cat === "demand"
            ? cat
            : (["arrivals", "weather", "demand"][idx] as ForecastFactor["category"]);
        const fallbackFactor =
          input.baseline.factors.find((f) => f.category === category) ?? input.baseline.factors[0]!;
        return {
          category,
          label: sanitizeLlmText(obj["label"], fallbackFactor.label, 32),
          summary: sanitizeLlmText(obj["summary"], fallbackFactor.summary, 140),
        };
      })
      .filter((f): f is ForecastFactor => f !== null);

    const reason = sanitizeLlmText(parsed["reason"], input.baseline.reason, 200);
    const action = sanitizeLlmText(parsed["action"], input.baseline.action, 180);

    return {
      ok: true,
      verdict,
      direction,
      currentPrice: current,
      expectedPrice,
      rangeLow,
      rangeHigh,
      changePercent,
      horizonDays: 5,
      recommendation: verdict === "hold_3_5_days" ? "hold" : verdict,
      reason,
      factors: factors.length >= 2 ? factors : input.baseline.factors,
      action,
      explanation: reason,
      basedOnDays: input.baseline.basedOnDays,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export const predictPrice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<PredictionResult> => {
    const lang: ForecastLang = data.lang ?? "en";
    const cacheKey = [
      istToday(),
      lang,
      data.commodity.toLowerCase(),
      data.state.toLowerCase(),
      data.district.toLowerCase(),
      data.market.toLowerCase(),
    ].join("|");

    const cached = forecastCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
    if (cached) forecastCache.delete(cacheKey);

    // Run all live research signals in parallel with safe timeouts so the page never hangs
    const [dbHistorySettled, liveHistorySettled, liveDistrictSettled, weatherSettled, newsSettled] =
      await Promise.allSettled([
        (async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { normalizeMarketName } = await import("./market-adapters/normalize.server");
          const targetKey = normalizeMarketName(data.market).toLowerCase();
          const { data: dbRows, error } = await supabaseAdmin
            .from("market_prices")
            .select("market, district, arrival_date, min_price, max_price, modal_price")
            .in("commodity", marketCommodityVariants(data.commodity))
            .eq("state", data.state)
            .in("district", marketDistrictVariants(data.district))
            .order("arrival_date", { ascending: false })
            .limit(400);
          if (error || !dbRows) return [] as HistoryPoint[];
          return filterDistrictRecords(dbRows, data.district)
            .filter((r) => normalizeMarketName(r.market).toLowerCase() === targetKey)
            .map((r) => ({
              date: r.arrival_date,
              modal: Number(r.modal_price),
              min: Number(r.min_price),
              max: Number(r.max_price),
            }));
        })(),
        (async () => {
          const { fetchAgmarknetHistory } = await import("./market-providers.server");
          const result = await Promise.race([
            fetchAgmarknetHistory({
              commodity: data.commodity,
              state: data.state,
              district: data.district,
              market: data.market,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("history timeout")), 3_500),
            ),
          ]);
          return filterDistrictRecords(result, data.district).map((r) => ({
            date: r.date,
            modal: r.modalPrice,
            min: r.minPrice,
            max: r.maxPrice,
            arrival: r.arrival,
          }));
        })(),
        (async () => {
          const { aggregateMarketPrices } = await import("./market-providers.server");
          return Promise.race([
            aggregateMarketPrices({
              commodity: data.commodity,
              state: data.state,
              district: data.district,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("district live timeout")), 3_500),
            ),
          ]);
        })(),
        fetchLiveWeatherSignal({
          market: data.market,
          district: data.district,
          state: data.state,
          latitude: data.latitude,
          longitude: data.longitude,
        }),
        fetchLiveAgriNews({
          commodity: data.commodity,
          state: data.state,
          district: data.district,
        }),
      ]);

    // Merge real historical points by date (live AGMARKNET history takes precedence over stored)
    const byDate = new Map<string, HistoryPoint>();
    if (dbHistorySettled.status === "fulfilled") {
      for (const pt of dbHistorySettled.value) {
        if (pt.date && Number.isFinite(pt.modal) && pt.modal > 0) {
          byDate.set(pt.date, pt);
        }
      }
    }
    if (liveHistorySettled.status === "fulfilled") {
      for (const pt of liveHistorySettled.value) {
        if (pt.date && Number.isFinite(pt.modal) && pt.modal > 0) {
          byDate.set(pt.date, pt);
        }
      }
    }

    let districtAvg: number | null = null;
    if (liveDistrictSettled.status === "fulfilled") {
      const districtRecords = liveDistrictSettled.value.records.filter(
        (r) => r.providerId !== "market_fallback" && r.providerId !== "market_benchmark",
      );
      if (districtRecords.length > 0) {
        districtAvg = Math.round(
          districtRecords.reduce((s, r) => s + r.modalPrice, 0) / districtRecords.length,
        );
        const marketNorm = data.market.toLowerCase().replace(/[^a-z0-9]/g, "");
        const exactMarket = districtRecords.find(
          (r) =>
            r.market.toLowerCase().replace(/[^a-z0-9]/g, "") === marketNorm ||
            r.market.toLowerCase().includes(data.market.toLowerCase()),
        );
        if (exactMarket) {
          byDate.set(exactMarket.date, {
            date: exactMarket.date,
            modal: exactMarket.modalPrice,
            min: exactMarket.minPrice,
            max: exactMarket.maxPrice,
            arrival: exactMarket.arrival,
          });
        }
      }
    }

    const history = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    const { getDefaultCropPrice } = await import("./crops");
    const defaultPricing = getDefaultCropPrice(data.commodity);

    const stats = analyzePriceSeries(history, districtAvg, defaultPricing.modalPrice);
    const weather: WeatherResearch =
      weatherSettled.status === "fulfilled"
        ? weatherSettled.value
        : {
            available: false,
            totalRainMm: 0,
            maxDailyRainMm: 0,
            maxRainProb: 0,
            maxTempC: 30,
            signal: "clear",
          };
    const news: NewsResearch =
      newsSettled.status === "fulfilled"
        ? newsSettled.value
        : { headlines: [], bullishHits: 0, bearishHits: 0 };

    const baseline = buildGroundedFallbackForecast({
      commodity: data.commodity,
      market: data.market,
      district: data.district,
      lang,
      stats,
      weather,
      news,
    }) as Extract<PredictionResult, { ok: true }>;

    const synthesized = await synthesizeWithGateway({
      commodity: data.commodity,
      market: data.market,
      district: data.district,
      state: data.state,
      lang,
      history,
      stats,
      weather,
      news,
      baseline,
    });

    const finalResult = synthesized ?? baseline;

    if (forecastCache.size >= 100) {
      const oldestKey = forecastCache.keys().next().value;
      if (oldestKey) forecastCache.delete(oldestKey);
    }
    forecastCache.set(cacheKey, {
      result: finalResult,
      expiresAt: Date.now() + FORECAST_CACHE_TTL_MS,
    });

    return finalResult;
  });
