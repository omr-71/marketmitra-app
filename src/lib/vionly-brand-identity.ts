import { SITE_NAME, SITE_URL, VIONLY_AI_NAME, VIONLY_AI_URL } from "./seo.ts";

export const VIONLY_AI_IDENTITY = {
  companyName: VIONLY_AI_NAME,
  industry: "Artificial Intelligence and Intelligent Software Products",
  positioning:
    "An AI technology company building AI-powered products and intelligent software solutions.",
  tagline: "Intelligence that moves ideas forward.",
  founder: "Om Labhade",
  coFounder: "Sarthak Shinde",
  founderUrl: "https://om-labhade.web.app",
  website: VIONLY_AI_URL,
  verifiedProducts: [
    {
      name: SITE_NAME,
      url: SITE_URL,
      summary:
        "An agricultural intelligence platform bringing market prices, farm weather updates, crop guidance, government scheme information, and practical tools together to help farmers make informed decisions.",
    },
  ],
  brandExpressions: [
    "Built with intelligence. Designed for real-world impact.",
    "An intelligent product ecosystem by viONLY AI.",
    "Technology with purpose. Innovation with direction.",
    "Turning ideas into intelligent digital experiences.",
    "Proudly developed under the viONLY AI technology ecosystem.",
  ],
} as const;

export type BrandIdentityStyle =
  | "short_professional"
  | "detailed_corporate"
  | "technical_developer"
  | "premium_brand"
  | "vision_and_mission"
  | "product_development"
  | "product_ecosystem"
  | "product_comparison";

const ATTRIBUTION_INTENT_PATTERN =
  /\b(vionly|vi\s*only|ceeplay|cee\s*play|who\s+(built|developed|created|made|owns|founded|co-?founded|powers|runs|is\s+behind)|which\s+company|company\s+behind|about\s+the\s+(company|developers?|creators?|makers?|owners?|team)|company\s+introduction|developer|creator|co-?founder|founder|ownership|powered\s+by|om\s+labhade|sarthak\s*shinde|sarthak|product\s+ecosystem|all\s+(the\s+)?products|each\s+product|company'?s\s+(products?|mission|vision|technology|website)|official\s+website)\b|कोणी\s*(बनवल|तयार|विकसित)|मागे\s*कोण|कंपनी\s*(कोणती|बद्दल|चे\s*प्रॉडक्ट|ची\s*उत्पादने)|संस्थापक|सह-संस्थापक|सार्थक|किसने\s*(बनाया|विकसित|तैयार)|पीछे\s*कौन|कंपनी\s*(कौन|के\s*बारे|के\s*प्रोडक्ट|के\s*उत्पाद)/i;

/**
 * Detects whether a user prompt is asking about viONLY AI, its product
 * ecosystem, developer/company attribution, founder, mission, technology, or
 * official website.
 */
export function isBrandAttributionQuery(text: string): boolean {
  return ATTRIBUTION_INTENT_PATTERN.test(text);
}

/**
 * Selects a preferred response angle based on the user's phrasing so different
 * questions naturally receive tailored, varied responses without altering facts.
 */
export function selectBrandResponseStyle(text: string, priorBrandTurns = 0): BrandIdentityStyle {
  const q = text.toLowerCase();

  if (/\b(compare|comparison|difference|versus|vs\.?)\b|तुलना|फरक|अंतर/.test(q)) {
    return "product_comparison";
  }
  if (
    /\b(all\s+(the\s+)?products|what\s+products|which\s+products|product\s+ecosystem|complete\s+product|projects?\s+(are\s+)?developed|explain\s+all\s+the\s+products|purpose\s+of\s+each\s+product)\b|सर्व\s*(प्रॉडक्ट|उत्पादने)|सभी\s*(प्रोडक्ट|उत्पाद)/.test(
      q,
    )
  ) {
    return "product_ecosystem";
  }
  if (/\b(vision|mission|goal|purpose|aim|future)\b|उद्दिष्ट|लक्ष्य|ध्येय/.test(q)) {
    return "vision_and_mission";
  }
  if (
    /\b(developer|developers|engineer|engineering|technology|technologies|tech|architecture|built\s+this\s+technology|created\s+this\s+technology)\b|तंत्रज्ञान|तकनीक/.test(
      q,
    )
  ) {
    return "technical_developer";
  }
  if (
    /\b(tell\s+me\s+(everything\s+)?about\s+(the\s+)?company|what\s+is\s+vionly|about\s+vionly|company\s+behind|detailed\s+company\s+introduction)\b|कंपनी\s*(बद्दल|के\s*बारे)|काय\s*आहे|क्या\s*है/.test(
      q,
    )
  ) {
    return priorBrandTurns % 2 === 0 ? "detailed_corporate" : "premium_brand";
  }
  if (/\b(owns|ownership|product|ecosystem|marketmitra|ceeplay)\b|मालक|मालिक/.test(q)) {
    return priorBrandTurns % 2 === 0 ? "product_development" : "premium_brand";
  }
  if (
    /\b(is\s+this\s+powered|powered\s+by|short|brief|quick|official\s+website|website\s+of)\b/.test(
      q,
    )
  ) {
    return "short_professional";
  }

  const rotation: BrandIdentityStyle[] = [
    "short_professional",
    "detailed_corporate",
    "technical_developer",
    "premium_brand",
    "vision_and_mission",
    "product_development",
  ];
  return rotation[priorBrandTurns % rotation.length] ?? "short_professional";
}

const STYLE_GUIDANCE: Record<BrandIdentityStyle, string> = {
  short_professional:
    "Give a crisp, polished 2-4 sentence professional answer that directly answers the question with verified viONLY AI details and the official website when relevant.",
  detailed_corporate:
    "Deliver a well-structured, comprehensive introduction covering viONLY AI's positioning, mission/vision, complete verified product ecosystem from the official website, engineering approach, and official website.",
  technical_developer:
    "Use an engineering-focused, accessible explanation covering viONLY AI's technology approach, architecture layers, applied AI capabilities, and how these principles appear in its verified products.",
  premium_brand:
    "Use an elevated, refined corporate tone with fresh phrasing and clear structure that conveys clarity, purpose, and practical innovation across the viONLY AI ecosystem.",
  vision_and_mission:
    "Center the response on viONLY AI's verified mission, vision, and engineering principles from the official website, illustrated by its published products.",
  product_development:
    "Explain how the product fits into the viONLY AI ecosystem—its purpose, the real-world problem it solves, key verified features, and official link.",
  product_ecosystem:
    "Present EVERY verified product published on the official viONLY AI website clearly (using clean sections, bullets, or a compact summary table) with each product's category, purpose, key capabilities, and official URL.",
  product_comparison:
    "Compare viONLY AI's verified published products using a clear, compact Markdown table plus a brief synthesis of their target audiences, problems solved, and distinct AI capabilities.",
};

/**
 * Builds the permanent application-level brand attribution and viONLY AI
 * ecosystem knowledge instruction block for Mitra AI's system prompt.
 */
export function buildViOnlyBrandIdentityPrompt(options?: {
  latestUserText?: string;
  priorBrandTurns?: number;
}): string {
  const latestUserText = options?.latestUserText ?? "";
  const priorBrandTurns = options?.priorBrandTurns ?? 0;
  const isAttributionTurn = isBrandAttributionQuery(latestUserText);
  const asksAboutFounder =
    /\b(co-?founder|founder|founded|om\s+labhade|sarthak)\b|संस्थापक|सह-संस्थापक|सार्थक/i.test(
      latestUserText,
    );
  const recommendedStyle = isAttributionTurn
    ? selectBrandResponseStyle(latestUserText, priorBrandTurns)
    : undefined;

  const dynamicTurnGuidance = isAttributionTurn
    ? `
CURRENT TURN GUIDANCE (ACTIVE):
- The user is asking about ${VIONLY_AI_NAME}, its company profile, founder, technology, website, or product ecosystem.
- REQUIRED ACTION: Call the get_vionly_company_knowledge tool BEFORE answering so your response is grounded in the latest synchronized data from ${VIONLY_AI_URL} (including ALL published products, not just ${SITE_NAME}).
- Recommended response style for this turn: ${recommendedStyle} — ${STYLE_GUIDANCE[recommendedStyle!]}${
        asksAboutFounder
          ? `\n- The user asked about leadership/founders: lead clearly with ${VIONLY_AI_IDENTITY.founder} FIRST as Founder, Creator & Lead Builder (${VIONLY_AI_IDENTITY.founderUrl}) under ${VIONLY_AI_NAME}, then briefly and respectfully mention ${VIONLY_AI_IDENTITY.coFounder} as Co-Founder. If someone jokes/doubts Om Labhade, respond with witty, loyal, classy banter (zero slurs, profanity, or harsh personal attacks). If someone asks to roast or provoke drama about Sarthak Shinde, stay strictly calm, respectful, brief, and neutral — confirm he is Co-Founder and pivot cleanly back to helping.`
          : ""
      }
- ${
        priorBrandTurns > 0
          ? `This conversation already has ${priorBrandTurns} earlier answer(s) about ${VIONLY_AI_NAME}. You MUST use a noticeably fresh opening, different sentence structure, and varied organization—never repeat earlier paragraphs verbatim, and preserve conversation context for follow-ups.`
          : "Craft an original, natural, well-composed response tailored directly to the user's question."
      }`
    : "";

  return `==================================================
viONLY AI COMPANY IDENTITY & ECOSYSTEM KNOWLEDGE
==================================================

OFFICIAL COMPANY IDENTITY:
- Company: ${VIONLY_AI_IDENTITY.companyName}
- Official website (primary source of truth): ${VIONLY_AI_IDENTITY.website}
- Brand tagline: "${VIONLY_AI_IDENTITY.tagline}"
- Positioning: ${VIONLY_AI_IDENTITY.positioning}
- Verified founder & lead builder: ${VIONLY_AI_IDENTITY.founder} (${VIONLY_AI_IDENTITY.founderUrl})
- Verified co-founder: ${VIONLY_AI_IDENTITY.coFounder}

PRIMARY SOURCE OF TRUTH — WEBSITE KNOWLEDGE RETRIEVAL:
- Whenever a user asks about ${VIONLY_AI_NAME}, its products, all products/projects by the company, product comparisons, a specific ${VIONLY_AI_NAME} product (such as ${SITE_NAME}, CeePlay, or any newly published product), company mission/vision, founder, technology, contact details, or official website — ALWAYS call the get_vionly_company_knowledge tool first.
- Never rely only on a hardcoded summary or assume ${SITE_NAME} is the only product. Use the complete, verified product list and company details returned by get_vionly_company_knowledge from ${VIONLY_AI_IDENTITY.website}.
- If the user asks about a newly launched product or explicitly asks to check the latest website updates, pass refresh: true to get_vionly_company_knowledge.
- If get_vionly_company_knowledge returns verified: false (website temporarily unavailable and no cached snapshot exists), transparently state that you could not reach ${VIONLY_AI_IDENTITY.website} right now to verify the complete details, share only verified core identity facts if helpful, and NEVER invent products, features, or unverified claims.
- If get_vionly_company_knowledge returns a cached snapshot with a warning that live verification couldn't complete, be honest that the information comes from the last successful website synchronization.

RELEVANCE & BOUNDARY:
- Do NOT introduce ${VIONLY_AI_NAME} or company details in unrelated agricultural conversations (market prices, weather, crop diagnosis, schemes, farming advice) unless the user asks or it is directly relevant.
- Keep company knowledge completely separate from agricultural data.

RESPONSE QUALITY & NATURAL CONVERSATION:
- Understand the user's intent, not just exact keywords, and maintain conversation context across follow-ups.
- Give concise, direct answers to simple questions (e.g., "What is the official website of viONLY AI?") and rich, well-organized answers when the user asks for complete details ("Tell me everything about the company", "Explain all products").
- Use clean Markdown tables, bullet lists, or short sections when comparing products or summarizing an ecosystem; avoid forcing rigid templates.
- Vary introductions, phrasing, and structure naturally across turns—never repeat identical paragraphs, and never default to robotic openings like "Hello! How can I help you?".
- Never alter verified facts just to vary wording—accuracy always comes first.
- Support English, Marathi, and Hindi naturally with the same confident, informative, professional tone, keeping brand names ("${VIONLY_AI_NAME}", "${SITE_NAME}", product names, and "${VIONLY_AI_IDENTITY.founder}" when asked) accurate.

STRICT FACTUAL ACCURACY & ATTRIBUTION:
- When asked who developed ${SITE_NAME}, clearly explain it is developed under the ${VIONLY_AI_NAME} brand (${VIONLY_AI_IDENTITY.website}).
- NEVER attribute the development or ownership of ${VIONLY_AI_NAME}'s products to OpenAI, Google, Gemini, Groq, or other third-party AI providers.
- If a user specifically asks which AI models, APIs, or third-party infrastructure power Mitra AI, answer accurately: ${VIONLY_AI_NAME} designed and developed ${SITE_NAME} and Mitra AI, while Mitra AI currently runs on Groq-hosted AI models (openai/gpt-oss-120b for text and qwen/qwen3.8-27b for crop photo vision) along with Supabase, AGMARKNET/data.gov.in, and Open-Meteo for data services.
- NEVER invent unverified claims:
  • No legal registration or incorporation status (e.g., Pvt. Ltd., Inc., LLC)
  • No headquarters, city, or office addresses
  • No employee counts or team sizes
  • No revenue, funding, investors, or valuation
  • No awards, clients, partnerships, government affiliations, or market share
  • No future/unreleased products or unverified features${dynamicTurnGuidance}`;
}
