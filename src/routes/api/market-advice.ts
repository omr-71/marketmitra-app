import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const runtime = "nodejs";

const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] as const;
const CACHE_TTL_MS = 30 * 60 * 1000;

export type MarketAdviceVerdict = "SELL" | "HOLD" | "SPLIT";

export type MarketAdvicePayload = {
  verdict: MarketAdviceVerdict;
  headline: string;
  confidence: number;
  reasons: [string, string];
  riskNote: string;
  source: "groq" | "deterministic";
};

const requestSchema = z.object({
  crop: z.string().trim().min(1).max(80),
  mandiName: z.string().trim().min(1).max(100),
  district: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  modalPrice: z.number().finite().positive(),
  minPrice: z.number().finite().nonnegative(),
  maxPrice: z.number().finite().positive(),
  arrivals: z.number().finite().nullable().optional(),
  history7d: z
    .array(
      z.object({
        label: z.string().max(32),
        price: z.number().finite().positive(),
      }),
    )
    .max(14)
    .optional(),
  forecastPoints: z
    .array(
      z.object({
        dayOffset: z.number().int().min(0).max(30),
        expected: z.number().finite().positive(),
        low: z.number().finite().positive(),
        high: z.number().finite().positive(),
      }),
    )
    .max(10)
    .optional(),
  currentDate: z.string().trim().min(4).max(32),
  lang: z.enum(["en", "mr", "hi"]).default("en"),
});

type AdviceRequest = z.infer<typeof requestSchema>;

const adviceCache = new Map<string, { expiresAt: number; data: MarketAdvicePayload }>();

function readGroqKey(): string | null {
  const clean = (v: unknown) => (typeof v === "string" && v.trim().length > 8 ? v.trim() : null);
  const fromProc = clean(process.env["GROQ_API_KEY"]) ?? clean(process.env["GROQ_SPRAY_API_KEY"]);
  if (fromProc) return fromProc;
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  if (metaEnv) {
    return clean(metaEnv["GROQ_API_KEY"]) ?? clean(metaEnv["GROQ_SPRAY_API_KEY"]);
  }
  return null;
}

function buildDeterministicAdvice(input: AdviceRequest): MarketAdvicePayload {
  const hist = input.history7d ?? [];
  const avg7d =
    hist.length > 0
      ? Math.round(hist.reduce((acc, p) => acc + p.price, 0) / hist.length)
      : input.modalPrice;
  const pctVsAvg = avg7d > 0 ? Number((((input.modalPrice - avg7d) / avg7d) * 100).toFixed(1)) : 0;
  const lastForecast =
    input.forecastPoints && input.forecastPoints.length > 0
      ? input.forecastPoints[input.forecastPoints.length - 1]
      : null;
  const expectedUpsidePct =
    lastForecast && input.modalPrice > 0
      ? Number((((lastForecast.expected - input.modalPrice) / input.modalPrice) * 100).toFixed(1))
      : 0;

  let verdict: MarketAdviceVerdict = "SPLIT";
  if (pctVsAvg >= 5 && expectedUpsidePct <= 2) {
    verdict = "SELL";
  } else if (expectedUpsidePct >= 3.5 && pctVsAvg <= 3) {
    verdict = "HOLD";
  }

  const confidence = Math.max(
    64,
    Math.min(88, 68 + Math.min(12, hist.length * 2) + (input.arrivals != null ? 4 : 0)),
  );

  const modalFmt = `₹${Math.round(input.modalPrice).toLocaleString("en-IN")}/q`;
  const avgFmt = `₹${avg7d.toLocaleString("en-IN")}/q`;
  const spreadFmt = `₹${Math.round(input.minPrice).toLocaleString("en-IN")}–₹${Math.round(input.maxPrice).toLocaleString("en-IN")}`;

  if (input.lang === "mr") {
    const headline =
      verdict === "SELL"
        ? "आत्ताचा भाव मजबूत आहे — बहुतांश माल विका"
        : verdict === "HOLD"
          ? "3–5 दिवस थांबा — भाव आणखी सुधारण्याची शक्यता"
          : "60% माल आत्ता विका, 40% पुढील 5–7 दिवसांसाठी ठेवा";
    const r1 = `सर्वसाधारण भाव ${modalFmt} आहे (7 दिवसांची सरासरी ${avgFmt}, ${pctVsAvg >= 0 ? `+${pctVsAvg}%` : `${pctVsAvg}%`}).`;
    const r2 =
      input.arrivals != null && input.arrivals > 0
        ? `आवक ${Math.round(input.arrivals).toLocaleString("en-IN")} क्विंटल असून दर श्रेणी ${spreadFmt} आहे.`
        : `आजची दर श्रेणी ${spreadFmt} असून बाजारातील मागणी स्थिर आहे.`;
    return {
      verdict,
      headline,
      confidence,
      reasons: [r1, r2],
      riskNote: "अचानक आवक वाढल्यास किंवा हवामान बदलल्यास सकाळचा लिलाव भाव तपासा.",
      source: "deterministic",
    };
  }

  if (input.lang === "hi") {
    const headline =
      verdict === "SELL"
        ? "अभी भाव मजबूत है — ज़्यादातर माल बेच दें"
        : verdict === "HOLD"
          ? "3–5 दिन रुकें — भाव और ऊपर जाने के संकेत हैं"
          : "60% माल अभी बेचें, 40% अगले 5–7 दिन रोकें";
    const r1 = `मॉडल भाव ${modalFmt} है (7-दिन औसत ${avgFmt}, ${pctVsAvg >= 0 ? `+${pctVsAvg}%` : `${pctVsAvg}%`}).`;
    const r2 =
      input.arrivals != null && input.arrivals > 0
        ? `आवक ${Math.round(input.arrivals).toLocaleString("en-IN")} क्विंटल है और भाव रेंज ${spreadFmt} है।`
        : `आज की भाव रेंज ${spreadFmt} है और मंडी में मांग संतुलित है।`;
    return {
      verdict,
      headline,
      confidence,
      reasons: [r1, r2],
      riskNote: "आवक में अचानक उछाल या मौसम बदलने पर सुबह के ताज़ा नीलामी भाव ज़रूर जांचें।",
      source: "deterministic",
    };
  }

  const headline =
    verdict === "SELL"
      ? "Rates are strong today — sell majority of your lot"
      : verdict === "HOLD"
        ? "Hold 3–5 days — near-term momentum favors firmer rates"
        : "Sell 60% now, hold 40% for 5–7 days";

  const r1 = `Modal rate ${modalFmt} is ${pctVsAvg >= 0 ? `${pctVsAvg}% above` : `${Math.abs(pctVsAvg)}% below`} the recent average (${avgFmt}).`;
  const r2 =
    input.arrivals != null && input.arrivals > 0
      ? `Reported arrivals are ${Math.round(input.arrivals).toLocaleString("en-IN")} q across a ${spreadFmt} trading spread.`
      : `Current auction spread is ${spreadFmt} with balanced mandi demand.`;

  return {
    verdict,
    headline,
    confidence,
    reasons: [r1, r2],
    riskNote: "Watch for sudden arrival spikes or weather shifts before dispatching.",
    source: "deterministic",
  };
}

function buildSystemPrompt(lang: "en" | "mr" | "hi"): string {
  const langInstruction =
    lang === "mr"
      ? "Write headline, reasons, and riskNote in clear, natural Marathi (Devanagari). Keep numbers in ₹/q."
      : lang === "hi"
        ? "Write headline, reasons, and riskNote in clear, natural Hindi (Devanagari). Keep numbers in ₹/q."
        : "Write headline, reasons, and riskNote in concise, practical Indian agricultural English using ₹/q.";

  return [
    "You are an Indian APMC mandi pricing advisor for farmers.",
    "Ground EVERY claim strictly in the provided verified APMC numbers (modalPrice, minPrice, maxPrice, arrivals, 7-day history, forecast points). NEVER invent prices, percentages, arrivals, or news.",
    langInstruction,
    'Return ONLY valid minified JSON matching: {"verdict":"SELL"|"HOLD"|"SPLIT","headline":string,"confidence":number,"reasons":[string,string],"riskNote":string}.',
    "Constraints: headline <= 68 chars; confidence integer 55..92; exactly 2 concise reasons (<= 110 chars each); riskNote <= 95 chars.",
  ].join(" ");
}

export const Route = createFileRoute("/api/market-advice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json().catch(() => null);
          const parsed = requestSchema.safeParse(body);
          if (!parsed.success) {
            return Response.json({ ok: false, error: "Invalid payload" }, { status: 400 });
          }

          const input = parsed.data;
          const cacheKey = `${input.crop.toLowerCase()}|${input.mandiName.toLowerCase()}|${input.currentDate}|${input.lang}|${Math.round(input.modalPrice)}`;
          const cached = adviceCache.get(cacheKey);
          if (cached && cached.expiresAt > Date.now()) {
            return Response.json({ ok: true, advice: cached.data });
          }

          const apiKey = readGroqKey();
          if (!apiKey) {
            const fallback = buildDeterministicAdvice(input);
            adviceCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: fallback });
            return Response.json({ ok: true, advice: fallback });
          }

          const userPrompt = JSON.stringify({
            crop: input.crop,
            mandi: input.mandiName,
            district: input.district ?? null,
            state: input.state ?? null,
            date: input.currentDate,
            modalPriceInrPerQ: input.modalPrice,
            minPriceInrPerQ: input.minPrice,
            maxPriceInrPerQ: input.maxPrice,
            arrivalsQuintals: input.arrivals ?? null,
            history7d: input.history7d ?? [],
            forecastPoints: input.forecastPoints ?? [],
          });

          for (const model of GROQ_MODELS) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4500);
            try {
              const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                signal: controller.signal,
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model,
                  temperature: 0.2,
                  max_tokens: 220,
                  response_format: { type: "json_object" },
                  messages: [
                    { role: "system", content: buildSystemPrompt(input.lang) },
                    { role: "user", content: userPrompt },
                  ],
                }),
              });
              clearTimeout(timer);
              if (!res.ok) continue;

              const payload = (await res.json()) as {
                choices?: Array<{ message?: { content?: string } }>;
              };
              const content = payload.choices?.[0]?.message?.content?.trim();
              if (!content) continue;

              const raw = JSON.parse(content) as Record<string, unknown>;
              const rawVerdict =
                typeof raw["verdict"] === "string" ? raw["verdict"].toUpperCase() : "";
              const verdict: MarketAdviceVerdict =
                rawVerdict === "SELL" || rawVerdict === "HOLD" || rawVerdict === "SPLIT"
                  ? rawVerdict
                  : "SPLIT";

              const headline =
                typeof raw["headline"] === "string" && raw["headline"].trim().length >= 8
                  ? raw["headline"].trim().slice(0, 90)
                  : null;
              const reasonsRaw = Array.isArray(raw["reasons"])
                ? raw["reasons"]
                    .filter((x): x is string => typeof x === "string" && x.trim().length >= 6)
                    .map((x) => x.trim().slice(0, 140))
                : [];
              const riskNote =
                typeof raw["riskNote"] === "string" && raw["riskNote"].trim().length >= 6
                  ? raw["riskNote"].trim().slice(0, 120)
                  : null;
              const confNum =
                typeof raw["confidence"] === "number" && Number.isFinite(raw["confidence"])
                  ? Math.max(55, Math.min(92, Math.round(raw["confidence"])))
                  : 78;

              if (!headline || reasonsRaw.length < 2 || !riskNote) continue;

              const advice: MarketAdvicePayload = {
                verdict,
                headline,
                confidence: confNum,
                reasons: [reasonsRaw[0]!, reasonsRaw[1]!],
                riskNote,
                source: "groq",
              };

              adviceCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: advice });
              return Response.json({ ok: true, advice });
            } catch {
              clearTimeout(timer);
            }
          }

          const fallback = buildDeterministicAdvice(input);
          adviceCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: fallback });
          return Response.json({ ok: true, advice: fallback });
        } catch {
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
