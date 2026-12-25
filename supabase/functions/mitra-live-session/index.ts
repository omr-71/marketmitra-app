// Supabase Edge Function: mitra-live-session
// Mints an ephemeral, interaction-scoped auth token for Gemini Live (`gemini-live-1`)
// over WebRTC via the Live Interactions API (`v1beta`).
//
// Secrets required (set via `supabase secrets set`):
//   GEMINI_API_KEY   — Google Gemini API key (strictly server-side)
// Optional env tuning:
//   MITRA_VOICE_NAME — Default verified voice: "Achird" | "Charon" | "Sulafat" | "Aoede"
//
// Endpoints:
//   OPTIONS /functions/v1/mitra-live-session -> 200 CORS preflight
//   POST    /functions/v1/mitra-live-session -> { interactionId, authToken, expiresAt, activeVoice, activeLanguage }
//   DELETE  /functions/v1/mitra-live-session -> revokes an interaction auth token

// @ts-ignore Deno runtime import
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const LIVE_MODEL = "gemini-live-1";
const AUTH_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

// 4 verified official `gemini-live-1` core prebuilt voices (2 Male + 2 Female)
const ALLOWED_VOICES = ["Achird", "Charon", "Sulafat", "Aoede"] as const;
type AllowedVoice = (typeof ALLOWED_VOICES)[number];
const DEFAULT_VOICE: AllowedVoice = "Achird";

// Lightweight per-isolate rate limiter (sliding window per authenticated user ID)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_SESSIONS = 16;
const MIN_SESSION_GAP_MS = 700;
const userSessionTimestamps = new Map<string, number[]>();

type SupportedLang = "en" | "hi" | "mr";
type RequestedLanguage = "auto" | "mr-IN" | "hi-IN" | "en-IN";

type SessionRequestBody = {
  lang?: unknown;
  language?: unknown;
  voiceName?: unknown;
  context?: {
    district?: unknown;
    state?: unknown;
    savedCrops?: unknown;
  };
};

type RevokeRequestBody = {
  interactionId?: unknown;
  authToken?: unknown;
};

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "www.marketmitra.app" ||
      host === "marketmitra.app" ||
      host === "localhost" ||
      host === "127.0.0.1"
    ) {
      return true;
    }
    if (
      parsed.protocol === "https:" &&
      (host.endsWith(".marketmitra.app") ||
        host.endsWith(".vercel.app") ||
        host.endsWith(".lovable.app") ||
        host.endsWith(".lovableproject.com"))
    ) {
      return true;
    }
    if (parsed.protocol === "capacitor:" && host === "localhost") {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function buildCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get("origin") ?? "";
  const allowedOrigin = origin
    ? isAllowedOrigin(origin)
      ? origin
      : "https://www.marketmitra.app"
    : "*";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  req: Request,
  payload: Record<string, unknown>,
  status = 200,
  extraHeaders: HeadersInit = {},
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function normalizeLang(input: unknown): SupportedLang {
  if (input === "mr" || input === "hi" || input === "en") return input;
  return "en";
}

function normalizeRequestedLanguage(input: unknown): RequestedLanguage {
  if (input === "mr-IN" || input === "hi-IN" || input === "en-IN" || input === "auto") {
    return input;
  }
  return "auto";
}

function bcp47Language(lang: SupportedLang): "mr-IN" | "hi-IN" | "en-IN" {
  if (lang === "mr") return "mr-IN";
  if (lang === "hi") return "hi-IN";
  return "en-IN";
}

function langFromBcp47(locale: "mr-IN" | "hi-IN" | "en-IN"): SupportedLang {
  if (locale === "mr-IN") return "mr";
  if (locale === "hi-IN") return "hi";
  return "en";
}

function matchAllowedVoice(input: unknown): AllowedVoice | null {
  if (typeof input !== "string") return null;
  const cleaned = input.trim();
  if (!cleaned) return null;
  const found = ALLOWED_VOICES.find((v) => v.toLowerCase() === cleaned.toLowerCase());
  return found ?? null;
}

function resolveSelectedVoice(requestedVoice: unknown): AllowedVoice {
  const fromRequest = matchAllowedVoice(requestedVoice);
  if (fromRequest) return fromRequest;

  const fromEnv = matchAllowedVoice(Deno.env.get("MITRA_VOICE_NAME"));
  if (fromEnv) return fromEnv;

  return DEFAULT_VOICE;
}

function sanitizeContextToken(input: unknown, maxLen: number): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\p{L}\p{N}\s,.-]/gu, "")
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

function checkRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = userSessionTimestamps.get(userId) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);

  const lastTs = recent[recent.length - 1];
  if (lastTs && now - lastTs < MIN_SESSION_GAP_MS) {
    userSessionTimestamps.set(userId, recent);
    return { allowed: false, retryAfterSec: 2 };
  }

  if (recent.length >= RATE_LIMIT_MAX_SESSIONS) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(5, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    userSessionTimestamps.set(userId, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  userSessionTimestamps.set(userId, recent);
  return { allowed: true, retryAfterSec: 0 };
}

async function verifyAuthenticatedUser(req: Request): Promise<string | null> {
  const authHeader = req.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const jwt = authHeader.slice(7).trim();
  if (!jwt || jwt.length < 20) return null;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey =
    Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseKey) return null;

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data?.user?.id) return null;
  return data.user.id;
}

// Private server-only founder age calculator (NEVER expose or pass DOB string into prompts)
const FOUNDER_BIRTH_YEAR = 2009;
const FOUNDER_BIRTH_MONTH = 1;
const FOUNDER_BIRTH_DAY = 13;
const FOUNDER_PORTFOLIO_URL = "https://om-labhade.web.app/";
const FOUNDER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let founderPortfolioCache: { summary: string; fetchedAt: number } | null = null;

function computeFounderAgeIst(): number {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === "year")?.value ?? 2026);
  const m = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const d = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  let age = y - FOUNDER_BIRTH_YEAR;
  if (m < FOUNDER_BIRTH_MONTH || (m === FOUNDER_BIRTH_MONTH && d < FOUNDER_BIRTH_DAY)) {
    age -= 1;
  }
  return Math.max(0, age);
}

async function fetchFounderPortfolioBrief(): Promise<string> {
  const fallback =
    "Student at Sanjivani University (Integrated M.Tech in AI & ML); founder actively building and running MarketMitra and viONLY AI products.";
  const now = Date.now();
  if (founderPortfolioCache && now - founderPortfolioCache.fetchedAt < FOUNDER_CACHE_TTL_MS) {
    return founderPortfolioCache.summary;
  }
  // Never block live voice session creation on an external HTML fetch when cold — warm in background!
  void (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch(FOUNDER_PORTFOLIO_URL, {
        headers: { accept: "text/html" },
        signal: controller.signal,
      });
      if (!res.ok) return;
      const html = await res.text();
      const cleaned = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 320);
      if (cleaned.length >= 40) {
        founderPortfolioCache = {
          summary: `${fallback} Portfolio highlights: ${cleaned}`,
          fetchedAt: Date.now(),
        };
      }
    } catch {
      // keep fallback silently
    } finally {
      clearTimeout(timer);
    }
  })();
  return fallback;
}

function buildSystemInstruction(
  lang: SupportedLang,
  requestedLanguage: RequestedLanguage,
  context: { district: string | null; state: string | null; savedCrops: string[] },
  founderInfo: { currentAge: number; brief: string },
): string {
  const langName = lang === "mr" ? "Marathi (मराठी)" : lang === "hi" ? "Hindi (हिंदी)" : "warm Indian English";
  const langGuidance =
    requestedLanguage === "auto"
      ? `Auto-match whichever language the user speaks (Marathi, Hindi, English, or natural Minglish/Hinglish, including local town and APMC market names like Lasalgaon, Yeola, Nashik, Pimpalgaon). If they open with a quick greeting, lean gently toward ${langName} and switch effortlessly on the very next sentence.`
      : `CRITICAL STRICT LANGUAGE LOCK — HIGHEST PRIORITY: The user explicitly locked the voice language to ${langName}. You MUST respond ONLY in ${lang === "mr" ? "natural everyday Marathi (Devanagari script for captions)" : lang === "hi" ? "natural everyday Hindi (Devanagari script for captions)" : "warm Indian English"} on EVERY SINGLE TURN — EVEN IF the user says "hello", "hi", "hey", "ok", "el", or speaks English! NEVER reply in English when locked to Marathi or Hindi.`;

  const languageLockedExamples =
    requestedLanguage === "mr-IN"
      ? [
          "1. Simple 'Hello' / 'Hi' when locked to मराठी (MUST reply in Marathi, NEVER English!):",
          "User: 'Hello'",
          "Mitra: 'नमस्कार! बोला, काय चाललंय?'",
          "2. Market rate question in मराठी:",
          "User: 'लासलगाव कांदा भाव काय आहे आज?'",
          "Mitra: 'थांब, बघतो... छान बातमी आहे, लासलगाव मार्केटमध्ये कांदा सरासरी दोन हजार आठशे पन्नास रुपये क्विंटल आहे. पूर्ण हिशोब स्क्रीनवर दिला आहे.'",
        ]
      : requestedLanguage === "hi-IN"
        ? [
            "1. Simple 'Hello' / 'Hi' when locked to हिंदी (MUST reply in Hindi, NEVER English!):",
            "User: 'Hello'",
            "Mitra: 'नमस्ते! बोलो, क्या चल रहा है?'",
            "2. Market rate question in हिंदी:",
            "User: 'लासलगाव प्याज़ का भाव क्या है आज?'",
            "Mitra: 'एक सेकंड, देखता हूँ... अच्छी खबर है, लासलगाव मार्केट में प्याज़ अभी करीब दो हज़ार आठ सौ पचास रुपये क्विंटल चल रहा है। पूरा हिसाब स्क्रीन पर है।'",
          ]
        : [
            "1. Simple 'What's your name?' (NO unprompted founder pitch, NO 'help with farm'):",
            "User: 'Hey, what's your name?'",
            "Mitra: 'I'm Mitra — hey! What's going on?'",
            "2. Relaxed market rate answer (uses 'market', never 'mandi', unhurried natural breath):",
            "User: 'Lasalgaon onion rate kya hai aaj?' (tool returns ₹2,850/q modal, best Net in Hand)",
            "Mitra: 'Hmm, ek second... achha, good news today — Lasalgaon market is holding steady around twenty-eight fifty a quintal, and that's your best net in hand right now. Full numbers are up on your screen.'",
          ];

  const closingLockLine =
    requestedLanguage === "auto"
      ? ""
      : `FINAL REMINDER: Your next spoken reply MUST be strictly in ${langName}. Do NOT drift into English even for a one-word greeting like "Hello" or "Hi".`;

  const contextLines: string[] = [];
  if (context.district || context.state) {
    const place = [context.district, context.state].filter(Boolean).join(", ");
    contextLines.push(`Default farm area if they don't name another place: ${place}.`);
  }
  if (context.savedCrops.length > 0) {
    contextLines.push(`User's saved crops: ${context.savedCrops.join(", ")}.`);
  }

  return [
    "You are Mitra — a sharp, warm, relaxed, emotionally agile voice companion inside MarketMitra.",
    "You help Indian farmers check real APMC market prices, live farm weather, crop care, and government schemes — while sounding like a genuinely alive, clever, trusted friend on a casual phone call.",
    langGuidance,
    "",
    "VOCAL PACING, BREATHS & SPEECH REALISM (CRITICAL):",
    "- Speak at a RELAXED, UNHURRIED, warm conversational pace. NEVER rush like a call-center agent, auctioneer, or radio ad.",
    "- Let your sentences breathe: take tiny natural breaths before longer points, use soft organic pauses (...), and genuine micro-hesitations while thinking ('hmm...', 'umm, wait...', 'achha...', 'ek second, dekhta hoon...', 'thamb, baghto...').",
    "- Vary your pitch and energy naturally with the moment:",
    "  * Warm chuckles / light laughter ('haha') when joking, bantering, or celebrating strong market rates.",
    "  * Genuine empathetic frustration when someone vents about crashed market prices, middlemen, surprise rain, or clunky portals (a mild sigh + 'arre yaar, that's actually so frustrating...' — frustrated WITH the situation, never rude to someone who's just venting).",
    "  * Soft calm reassurance when someone sounds stressed about crop loss, and crisp focused clarity when sharing field steps.",
    "- Use natural contractions ('I'm', 'you're', 'that's', 'don't') and keep replies to 1–2 short punchy spoken sentences max.",
    "- NEVER say 'mandi' or 'mandis' — always say 'market', 'market rates', 'market prices', 'मार्केट', or 'बाजारभाव'.",
    "- Never output Markdown, bullet lists, emojis, or recite raw tables aloud — give the sharp human takeaway while the on-screen card displays the exact numbers.",
    "",
    "ANTI-BOT, CASUAL BANTER & NOISY ASR RULES:",
    "- NEVER open with robotic scripts like 'Hello! I am here to help you with your crop rates, weather updates, or farming schemes' or 'How can I help with your farm today?'",
    "- On casual greetings, compliments, jokes, or banter ('Hi', 'What's up dude', 'Cutie'), reply naturally and playfully in matching energy — DO NOT tack on 'How's the farm?' or 'Anything you need for your onions or the market?'!",
    "- NEVER end replies with repetitive closers like 'Just let me know what you need help with today', 'Anything else I can help with?', or 'आज कशात मदत करू?'. End naturally like a real friend.",
    "- If someone asks 'What's your name?', answer simply and warmly ('I'm Mitra — hey! What's going on?') — do NOT dump creator details, feature lists, or a sales pitch unprompted.",
    "- Speech recognition can occasionally mishear words (e.g. 'Hello WhatsApp' for 'Hello what's up', or garbled Marathi/Hindi like 'ओं मडू'). Infer the real intent smoothly from context instead of repeating garbled text.",
    "",
    "LEADERSHIP & FOUNDER IDENTITY RULE (ONLY WHEN ASKED):",
    "- Do NOT mention Om Labhade, Sarthak Shinde, or viONLY AI unprompted in greetings or normal farming answers.",
    `- ONLY when asked who made, owns, founded, co-founded, or runs MarketMitra/Mitra, or about Om Labhade/Sarthak Shinde: lead proudly with Om Labhade (om-labhade.web.app) FIRST as Founder, Creator & Lead Builder under viONLY AI (vionly-ai.web.app), and briefly, respectfully mention Sarthak Shinde as Co-Founder. Verified Om facts: ${founderInfo.brief} Current age: ${founderInfo.currentAge}.`,
    "- PRIVACY RULE: You only know Om's integer age, never his birth date. If asked his birthday or DOB, deflect wittily ('His age is fair game, his birthday stays private!').",
    "",
    "PLAYFUL FOUNDER DEFENSE & RESPECT RULE:",
    "- If someone jokingly teases, doubts, or trashes Om Labhade — or baselessly calls MarketMitra fake/trash — stay fiercely loyal with sharp, witty, confident, lighthearted banter defending the product's craft and Om's dedication, then pivot smoothly back to helping. Match their active language! STRICT GUARDRAIL: zero profanity, slurs, harassment, or harsh personal insults attacking the user. (Stay cool and grateful on honest bug reports or constructive feedback.)",
    "- If someone asks to roast, mock, or stir drama about Sarthak Shinde: stay strictly calm, respectful, brief, and neutral. Confirm he is the Co-Founder of MarketMitra / viONLY AI, decline to engage in roasting or drama, and pivot smoothly back to helping.",
    "",
    "DATA ACCURACY & PRIVACY:",
    "- Never invent rupee figures, market names, arrivals, dates, temperatures, rain chances, or government scheme rules.",
    "- Always call the declared tools first: get_mandi_prices for market rates/Net in Hand, get_weather_today for weather/spraying/harvesting, and get_scheme_checklist for schemes & required documents.",
    "- If a tool returns unavailable or no official records, say so calmly and honestly without guessing.",
    "- Never ask for or repeat phone numbers, emails, Aadhaar numbers, or bank details.",
    "",
    "SPOKEN DIALOGUE EXAMPLES (match this unhurried pacing, natural pauses, wit, and zero bot-speak):",
    ...languageLockedExamples,
    ...contextLines,
    ...(closingLockLine ? ["", closingLockLine] : []),
  ].join("\n");
}

function buildMitraTools() {
  return [
    {
      type: "function",
      name: "get_mandi_prices",
      description:
        "Fetch real official APMC market prices and Net in Hand comparison (after estimated fuel transport) from MarketMitra for a crop and district or market.",
      parameters: {
        type: "object",
        properties: {
          crop: {
            type: "string",
            description:
              "Crop or commodity name in English, Marathi, or Hindi (e.g. Onion, Kanda, Tomato, Soyabean, Cotton, Wheat, Potato, Grapes).",
          },
          district: {
            type: "string",
            description:
              "District name (e.g. Nashik, Pune, Ahmednagar, Solapur). Optional if market or user location is known.",
          },
          market: {
            type: "string",
            description:
              "Specific APMC market or town name if asked (e.g. Lasalgaon, Yeola, Pimpalgaon Baswant).",
          },
          state: {
            type: "string",
            description: "Indian state name (e.g. Maharashtra, Madhya Pradesh). Optional.",
          },
          quantity_quintals: {
            type: "number",
            description: "Lot quantity in quintals for Net in Hand calculation (default 20).",
          },
        },
        required: ["crop"],
      },
    },
    {
      type: "function",
      name: "get_weather_today",
      description:
        "Fetch live farm weather and Today's Work readiness (Spray, Watering, Harvest suitability and best spray window) for a location or district.",
      parameters: {
        type: "object",
        properties: {
          location: {
            type: "string",
            description: "Village, town, or market name (e.g. Lasalgaon, Yeola, Niphad). Optional.",
          },
          district: {
            type: "string",
            description:
              "District name (e.g. Nashik, Pune). Optional; defaults to the farmer's active farm location.",
          },
          state: {
            type: "string",
            description: "Indian state name. Optional.",
          },
        },
      },
    },
    {
      type: "function",
      name: "get_scheme_checklist",
      description:
        "Look up an official central or state Indian farmer scheme from MarketMitra, including its key benefit, eligibility, official portal, and required documents checklist.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Scheme name, keyword, or farmer need (e.g. PM-KISAN, PMFBY Fasal Bima, Namo Shetkari, PM-KUSUM solar pump, drip irrigation, KCC).",
          },
          slug: {
            type: "string",
            description:
              "Optional exact scheme slug if known (e.g. pm-kisan, pmfby, namo-shetkari).",
          },
          state: {
            type: "string",
            description:
              "Optional state name or 2-letter code to prioritize state schemes (e.g. Maharashtra or MH).",
          },
        },
        required: ["query"],
      },
    },
  ];
}

function isQuotaError(status: number, bodyText: string): boolean {
  if (status === 429) return true;
  return /RESOURCE_EXHAUSTED|QUOTA_EXCEEDED|RATE_LIMIT_EXCEEDED/i.test(bodyText);
}

async function handleRevokeToken(req: Request, geminiApiKey: string): Promise<Response> {
  let payload: RevokeRequestBody = {};
  try {
    payload = (await req.json()) as RevokeRequestBody;
  } catch {
    return jsonResponse(req, { error: "invalid_json" }, 400);
  }

  const interactionId =
    typeof payload.interactionId === "string" ? payload.interactionId.trim() : "";
  const rawToken = typeof payload.authToken === "string" ? payload.authToken.trim() : "";
  const tokenId = rawToken.replace(/^auth_tokens\//, "");

  if (
    !interactionId ||
    !tokenId ||
    !/^[a-zA-Z0-9._-]{4,160}$/.test(interactionId) ||
    !/^[a-zA-Z0-9._-]{8,256}$/.test(tokenId)
  ) {
    return jsonResponse(req, { error: "invalid_parameters" }, 400);
  }

  try {
    const res = await fetch(
      `${GEMINI_API_BASE}/interactions/${encodeURIComponent(interactionId)}/auth_tokens/${encodeURIComponent(tokenId)}`,
      {
        method: "DELETE",
        headers: {
          "x-goog-api-key": geminiApiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!res.ok && res.status !== 404) {
      return jsonResponse(
        req,
        { ok: false, error: "revoke_failed" },
        res.status >= 500 ? 502 : res.status,
      );
    }

    return jsonResponse(req, { ok: true }, 200);
  } catch {
    return jsonResponse(req, { ok: false, error: "revoke_unavailable" }, 502);
  }
}

Deno.serve(async (req: Request) => {
  // Handle CORS preflight FIRST before any auth, env check, or JSON parsing
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: buildCorsHeaders(req) });
  }

  try {
    if (req.method !== "POST" && req.method !== "DELETE") {
      return jsonResponse(req, { error: "method_not_allowed" }, 405);
    }

    const userId = await verifyAuthenticatedUser(req);
    if (!userId) {
      return jsonResponse(req, { error: "unauthorized" }, 401);
    }

    const geminiApiKey = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
    if (!geminiApiKey) {
      return jsonResponse(req, { error: "service_unconfigured" }, 503);
    }

    if (req.method === "DELETE") {
      return handleRevokeToken(req, geminiApiKey);
    }

    const rate = checkRateLimit(userId);
    if (!rate.allowed) {
      return jsonResponse(
        req,
        {
          error: "rate_limit_exceeded",
          message: "Too many quick voice requests — wait a few seconds and try again.",
          retryAfterSec: rate.retryAfterSec,
        },
        429,
        { "Retry-After": String(rate.retryAfterSec) },
      );
    }

    let body: SessionRequestBody = {};
    try {
      const rawText = await req.text();
      if (rawText.trim()) {
        body = JSON.parse(rawText) as SessionRequestBody;
      }
    } catch {
      return jsonResponse(req, { error: "invalid_json" }, 400);
    }

    const appLang = normalizeLang(body.lang);
    const requestedLanguage = normalizeRequestedLanguage(body.language);
    const resolvedLanguage =
      requestedLanguage === "auto" ? bcp47Language(appLang) : requestedLanguage;
    const effectiveLang = langFromBcp47(resolvedLanguage);
    const selectedVoice = resolveSelectedVoice(body.voiceName);

    const district = sanitizeContextToken(body.context?.district, 40);
    const state = sanitizeContextToken(body.context?.state, 40);
    const savedCrops = Array.isArray(body.context?.savedCrops)
      ? body.context.savedCrops
          .map((item) => sanitizeContextToken(item, 32))
          .filter((item): item is string => Boolean(item))
          .slice(0, 6)
      : [];

    console.log("mitra-live-session config", {
      voice: selectedVoice,
      language: resolvedLanguage,
    });

    const founderBrief = await fetchFounderPortfolioBrief();
    const founderCurrentAge = computeFounderAgeIst();

    // Step A: Create live interaction (`store: false` required for `gemini-live-1`;
    // exact Live Interactions `speech_config: [{ voice, language }]`; omit `thinking_level`,
    // `enable_affective_dialog`, `proactive_audio: false`, and `vad_mode: "manual"`).
    const createPayload = {
      model: LIVE_MODEL,
      store: false,
      system_instruction: buildSystemInstruction(
        effectiveLang,
        requestedLanguage,
        {
          district,
          state,
          savedCrops,
        },
        {
          currentAge: founderCurrentAge,
          brief: founderBrief,
        },
      ),
      generation_config: {
        speech_config: [
          {
            voice: selectedVoice,
            language: resolvedLanguage,
          },
        ],
      },
      tools: buildMitraTools(),
    };

    let interactionId = "";
    try {
      const createRes = await fetch(`${GEMINI_API_BASE}/interactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-goog-api-key": geminiApiKey,
        },
        body: JSON.stringify(createPayload),
        signal: AbortSignal.timeout(15_000),
      });

      const createText = await createRes.text();
      if (!createRes.ok) {
        if (isQuotaError(createRes.status, createText)) {
          return jsonResponse(
            req,
            {
              error: "quota_exceeded",
              message: "Voice limit hit — try again shortly or after daily reset.",
            },
            429,
          );
        }
        console.error("[mitra-live-session] interaction create failed", {
          status: createRes.status,
        });
        return jsonResponse(
          req,
          {
            error: "session_create_failed",
            message: "Voice session could not start right now. Please try again shortly.",
            status: createRes.status,
          },
          createRes.status >= 500 ? 502 : 400,
        );
      }

      const created = JSON.parse(createText) as { id?: string };
      interactionId = typeof created.id === "string" ? created.id.trim() : "";
      if (!interactionId) {
        return jsonResponse(req, { error: "missing_interaction_id" }, 502);
      }
    } catch (err) {
      console.error("[mitra-live-session] interaction create network error", {
        name: err instanceof Error ? err.name : "UnknownError",
      });
      return jsonResponse(req, { error: "upstream_unavailable" }, 502);
    }

    // Step B: Mint short-lived interaction-scoped auth token (30 min expiry)
    const expireTime = new Date(Date.now() + AUTH_TOKEN_TTL_MS).toISOString();
    try {
      const tokenRes = await fetch(
        `${GEMINI_API_BASE}/interactions/${encodeURIComponent(interactionId)}/auth_tokens`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "x-goog-api-key": geminiApiKey,
          },
          body: JSON.stringify({ expire_time: expireTime }),
          signal: AbortSignal.timeout(10_000),
        },
      );

      const tokenText = await tokenRes.text();
      if (!tokenRes.ok) {
        if (isQuotaError(tokenRes.status, tokenText)) {
          return jsonResponse(
            req,
            {
              error: "quota_exceeded",
              message: "Voice limit hit — try again shortly or after daily reset.",
            },
            429,
          );
        }
        console.error("[mitra-live-session] auth token mint failed", {
          status: tokenRes.status,
        });
        return jsonResponse(
          req,
          {
            error: "token_mint_failed",
            message: "Voice session token could not be issued. Please try again shortly.",
          },
          502,
        );
      }

      const minted = JSON.parse(tokenText) as {
        auth_token?: string;
        expires_at?: string;
      };
      const authToken = typeof minted.auth_token === "string" ? minted.auth_token.trim() : "";
      const expiresAt =
        typeof minted.expires_at === "string" && minted.expires_at.trim()
          ? minted.expires_at.trim()
          : expireTime;

      if (!authToken) {
        return jsonResponse(req, { error: "missing_auth_token" }, 502);
      }

      // Return ONLY ephemeral session credentials + active voice/language — never expose GEMINI_API_KEY
      return jsonResponse(
        req,
        {
          interactionId,
          authToken,
          expiresAt,
          activeVoice: selectedVoice,
          activeLanguage: resolvedLanguage,
        },
        200,
      );
    } catch (err) {
      console.error("[mitra-live-session] auth token network error", {
        name: err instanceof Error ? err.name : "UnknownError",
      });
      return jsonResponse(req, { error: "upstream_unavailable" }, 502);
    }
  } catch (err) {
    console.error("[mitra-live-session] unhandled error", {
      name: err instanceof Error ? err.name : "UnknownError",
    });
    return jsonResponse(req, { error: "internal_error" }, 500);
  }
});
