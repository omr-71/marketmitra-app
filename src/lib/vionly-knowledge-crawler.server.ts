import { createHash } from "node:crypto";
import { VIONLY_AI_NAME, VIONLY_AI_URL } from "./seo.ts";

export const VIONLY_OFFICIAL_ORIGIN = new URL(VIONLY_AI_URL).origin;
export const VIONLY_VERIFIED_FOUNDER = "Om Labhade";

export type ViOnlyPageType =
  | "home"
  | "about"
  | "products"
  | "product_detail"
  | "technology"
  | "contact"
  | "legal"
  | "other";

export type ViOnlyDiscoveredPage = {
  sourceUrl: string;
  routePath: string;
  pageType: ViOnlyPageType;
  title: string;
  description: string;
  extractedText: string;
  structuredData: Record<string, unknown>;
  imageUrls: string[];
  links: string[];
  contentHash: string;
  httpStatus: number;
  lastFetchedAt: string;
};

export type ViOnlyProductPoint = {
  title: string;
  detail: string;
};

export type ViOnlyDiscoveredProduct = {
  slug: string;
  name: string;
  category: string;
  roleLabel?: string | undefined;
  purpose: string;
  shortDescription: string;
  problemSolved?: string | undefined;
  howItWorks?: string | undefined;
  audience?: string | undefined;
  features: string[];
  problemPoints: ViOnlyProductPoint[];
  clarityPoints: ViOnlyProductPoint[];
  aiCapabilities: string[];
  technologies: string[];
  officialWebsite?: string | undefined;
  displayUrl?: string | undefined;
  internalUrl: string;
  status?: string | undefined;
  logoUrl?: string | undefined;
  imageUrls: string[];
  sourceUrls: string[];
};

export type ViOnlyTechnologyLayer = {
  index?: string | undefined;
  name: string;
  headline?: string | undefined;
  summary: string;
  points: string[];
};

export type ViOnlyKnowledgeSnapshot = {
  sourceOrigin: string;
  syncedAt: string;
  contentHash: string;
  discoveryMethods: string[];
  company: {
    name: string;
    officialWebsite: string;
    tagline: string;
    positioning: string;
    heroSupportingText?: string | undefined;
    mission?: string | undefined;
    vision?: string | undefined;
    founder: string;
    contactEmail?: string | undefined;
    logoUrl?: string | undefined;
    focusAreas: string[];
    engineeringPrinciples: ViOnlyProductPoint[];
    technologySummary?: string | undefined;
    technologyLayers: ViOnlyTechnologyLayer[];
    announcements: string[];
  };
  products: ViOnlyDiscoveredProduct[];
  routes: {
    path: string;
    url: string;
    title: string;
    description: string;
    pageType: ViOnlyPageType;
  }[];
  sourceUrls: string[];
};

export type CrawlViOnlyWebsiteResult =
  | {
      ok: true;
      snapshot: ViOnlyKnowledgeSnapshot;
      pages: ViOnlyDiscoveredPage[];
      fetchedAt: string;
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
      fetchedAt: string;
      warnings: string[];
    };

export type CrawlOptions = {
  origin?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  maxHtmlPages?: number;
  maxJsBundles?: number;
};

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function normalizeRoutePath(rawPath: string): string {
  const withoutQuery = (rawPath.split("?")[0]?.split("#")[0] ?? "/").trim();
  if (!withoutQuery || withoutQuery === "/") return "/";
  const withSlash = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  return withSlash.replace(/\/+$/, "") || "/";
}

function resolveSameOriginUrl(rawUrl: string, origin: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:") || trimmed.startsWith("javascript:")) {
    return null;
  }
  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.origin !== origin) return null;
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveAnyHttpUrl(rawUrl: string, origin: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:") || trimmed.startsWith("javascript:")) {
    return null;
  }
  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function classifyPageType(routePath: string): ViOnlyPageType {
  const path = normalizeRoutePath(routePath).toLowerCase();
  if (path === "/") return "home";
  if (path === "/about" || path.startsWith("/about/")) return "about";
  if (path === "/products") return "products";
  if (path.startsWith("/products/") || path === "/marketmitra" || path === "/ceeplay") {
    return "product_detail";
  }
  if (path === "/technology" || path.startsWith("/technology/")) return "technology";
  if (path === "/contact" || path.startsWith("/contact/")) return "contact";
  if (
    path.includes("privacy") ||
    path.includes("terms") ||
    path.includes("legal") ||
    path.includes("policy")
  ) {
    return "legal";
  }
  return "other";
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeHtmlDocument(text: string, contentType: string | null): boolean {
  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("text/html")) return true;
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith("<!doctype html") || trimmed.startsWith("<html");
}

function extractMetaContent(html: string, attrName: "name" | "property", value: string): string | undefined {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
      "i",
    ),
    new RegExp(
      `<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
      "i",
    ),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1]) : "";
}

function extractJsonLdBlocks(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") results.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === "object") {
        results.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return results;
}

function extractModuleScriptUrls(html: string, origin: string): string[] {
  const urls = new Set<string>();
  const pattern = /<script[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const resolved = resolveSameOriginUrl(match[1] ?? "", origin);
    if (resolved) urls.add(resolved);
  }
  return [...urls];
}

function extractHtmlLinks(html: string, origin: string): { internal: string[]; external: string[] } {
  const internal = new Set<string>();
  const external = new Set<string>();
  const pattern = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = match[1] ?? "";
    const same = resolveSameOriginUrl(href, origin);
    if (same) {
      internal.add(same);
    } else {
      const any = resolveAnyHttpUrl(href, origin);
      if (any) external.add(any);
    }
  }
  return { internal: [...internal], external: [...external] };
}

function extractHtmlImages(html: string, origin: string): string[] {
  const images = new Set<string>();
  const imgPattern = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgPattern.exec(html)) !== null) {
    const resolved = resolveAnyHttpUrl(match[1] ?? "", origin);
    if (resolved) images.add(resolved);
  }
  const ogImage = extractMetaContent(html, "property", "og:image");
  if (ogImage) {
    const resolved = resolveAnyHttpUrl(ogImage, origin);
    if (resolved) images.add(resolved);
  }
  return [...images];
}

function extractVisibleHtmlText(html: string): string {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch?.[1] ?? html;
  const cleaned = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(cleaned);
}

function parseSitemapXml(xml: string, origin: string): string[] {
  const urls = new Set<string>();
  const pattern = /<loc>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    const resolved = resolveSameOriginUrl(decodeHtmlEntities(match[1] ?? ""), origin);
    if (resolved) urls.add(resolved);
  }
  return [...urls];
}

function parseRobotsTxt(text: string, origin: string): { sitemaps: string[]; allowedPaths: string[] } {
  const sitemaps = new Set<string>();
  const allowedPaths = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (!line) continue;
    const sitemapMatch = line.match(/^sitemap:\s*(.+)$/i);
    if (sitemapMatch?.[1]) {
      const resolved = resolveSameOriginUrl(sitemapMatch[1].trim(), origin);
      if (resolved) sitemaps.add(resolved);
      continue;
    }
    const allowMatch = line.match(/^allow:\s*(\/[^\s*]*)$/i);
    if (allowMatch?.[1]) {
      allowedPaths.add(normalizeRoutePath(allowMatch[1]));
    }
  }
  return { sitemaps: [...sitemaps], allowedPaths: [...allowedPaths] };
}

/**
 * Finds the matching closing delimiter (`}` or `]`) for a JS object/array literal
 * starting at `openIndex`, respecting single quotes, double quotes, and backticks.
 */
function findBalancedBlock(source: string, openIndex: number): string | null {
  const openChar = source[openIndex];
  const closeChar = openChar === "{" ? "}" : openChar === "[" ? "]" : null;
  if (!closeChar) return null;

  let depth = 0;
  let quote: string | null = null;
  let escaped = false;

  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }

    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return source.slice(openIndex, i + 1);
      }
    }
  }
  return null;
}

function readJsStringProp(block: string, propName: string): string | undefined {
  const escaped = propName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?:^|[,{\\s])${escaped}\\s*:\\s*(?:\`([^\`]*)\`|"((?:\\\\.|[^"\\\\])*)"|'((?:\\\\.|[^'\\\\])*)')`,
  );
  const match = block.match(pattern);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
  if (raw === undefined) return undefined;
  return raw
    .replace(/\\n/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function readJsPropRef(block: string, propName: string): string | undefined {
  const escaped = propName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:^|[,{\\s])${escaped}\\s*:\\s*[A-Za-z_$][A-Za-z0-9_$]*\\.([A-Za-z_$][A-Za-z0-9_$]*)`);
  return block.match(pattern)?.[1];
}

function readJsStringArrayProp(block: string, propName: string): string[] {
  const escaped = propName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`(?:^|[,{\\s])${escaped}\\s*:\\s*\\[`));
  if (!match || match.index === undefined) return [];
  const arrayStart = block.indexOf("[", match.index);
  if (arrayStart < 0) return [];
  const arrayBlock = findBalancedBlock(block, arrayStart);
  if (!arrayBlock) return [];

  const items: string[] = [];
  const literalPattern = /`([^`]*)`|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
  let m: RegExpExecArray | null;
  while ((m = literalPattern.exec(arrayBlock)) !== null) {
    const val = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    if (val) items.push(val);
  }
  return items;
}

function readJsObjectProp(block: string, propName: string): string | null {
  const escaped = propName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`(?:^|[,{\\s])${escaped}\\s*:\\s*\\{`));
  if (!match || match.index === undefined) return null;
  const objStart = block.indexOf("{", match.index);
  if (objStart < 0) return null;
  return findBalancedBlock(block, objStart);
}

function readJsTitleDetailArrayProp(block: string, propName: string): ViOnlyProductPoint[] {
  const escaped = propName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`(?:^|[,{\\s])${escaped}\\s*:\\s*\\[`));
  if (!match || match.index === undefined) return [];
  const arrayStart = block.indexOf("[", match.index);
  if (arrayStart < 0) return [];
  const arrayBlock = findBalancedBlock(block, arrayStart);
  if (!arrayBlock) return [];

  const points: ViOnlyProductPoint[] = [];
  let cursor = 1;
  while (cursor < arrayBlock.length) {
    const objStart = arrayBlock.indexOf("{", cursor);
    if (objStart < 0) break;
    const objBlock = findBalancedBlock(arrayBlock, objStart);
    if (!objBlock) break;
    const title = readJsStringProp(objBlock, "title") ?? readJsStringProp(objBlock, "name");
    const detail =
      readJsStringProp(objBlock, "detail") ??
      readJsStringProp(objBlock, "description") ??
      readJsStringProp(objBlock, "summary");
    if (title && detail) {
      points.push({ title, detail });
    }
    cursor = objStart + objBlock.length;
  }
  return points;
}

type SpaBundleExtraction = {
  companyConfig: Record<string, string>;
  routes: { path: string; title: string; description: string; pageType: ViOnlyPageType }[];
  products: ViOnlyDiscoveredProduct[];
  mission?: string | undefined;
  vision?: string | undefined;
  technologySummary?: string | undefined;
  technologyLayers: ViOnlyTechnologyLayer[];
  engineeringPrinciples: ViOnlyProductPoint[];
  focusAreas: string[];
  imageUrls: string[];
  lazyChunkUrls: string[];
};

/**
 * Extracts structured company, route, product, and technology data from a
 * same-origin SPA JS bundle using semantic property shapes (never relying on
 * minified variable names).
 */
export function extractFromSpaBundle(js: string, origin: string): SpaBundleExtraction {
  const companyConfig: Record<string, string> = {};
  const imageUrls = new Set<string>();
  const lazyChunkUrls = new Set<string>();

  // Discover any lazy-loaded same-origin JS chunks referenced by the entry bundle
  const chunkMatches = js.matchAll(/["'`](?:\.?\/)?(assets\/[A-Za-z0-9_./-]+\.js)["'`]/g);
  for (const m of chunkMatches) {
    const resolved = resolveSameOriginUrl(`/${m[1]}`, origin);
    if (resolved) lazyChunkUrls.add(resolved);
  }

  // Extract same-origin image assets referenced in the bundle
  const assetMatches = js.matchAll(/["'`](\/assets\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp|svg))["'`]/gi);
  for (const m of assetMatches) {
    const resolved = resolveSameOriginUrl(m[1] ?? "", origin);
    if (resolved) imageUrls.add(resolved);
  }

  // 1. Extract company config object containing companyName + tagline
  const configAnchor = js.search(/\{[^{}]{0,200}\bcompanyName\s*:\s*[`"'`]/);
  if (configAnchor >= 0) {
    const configBlock = findBalancedBlock(js, configAnchor);
    if (configBlock) {
      const propPattern = /([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*(?:`([^`]*)`|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/g;
      let m: RegExpExecArray | null;
      while ((m = propPattern.exec(configBlock)) !== null) {
        const key = m[1];
        const value = (m[2] ?? m[3] ?? m[4] ?? "").trim();
        if (key && value) {
          companyConfig[key] = value;
        }
      }
    }
  }

  // 2. Extract route metadata objects ({ id: ..., path: "/...", title: ..., description: ... })
  const routesByPath = new Map<
    string,
    { path: string; title: string; description: string; pageType: ViOnlyPageType }
  >();
  const routePattern = /\{\s*id\s*:\s*[`"'`][^`"'`]+[`"'`]\s*,\s*path\s*:\s*[`"'`](\/[^`"'`]*)[`"'`]/g;
  let routeMatch: RegExpExecArray | null;
  while ((routeMatch = routePattern.exec(js)) !== null) {
    const block = findBalancedBlock(js, routeMatch.index);
    if (!block) continue;
    const rawPath = readJsStringProp(block, "path");
    const title = readJsStringProp(block, "title") ?? "";
    const description = readJsStringProp(block, "description") ?? "";
    if (!rawPath || rawPath === "/404") continue;
    const path = normalizeRoutePath(rawPath);
    if (!routesByPath.has(path)) {
      routesByPath.set(path, {
        path,
        title,
        description,
        pageType: classifyPageType(path),
      });
    }
  }

  // Also check simple nav items ({ label: ..., path: "/..." })
  const navPattern = /\{\s*label\s*:\s*[`"'`]([^`"'`]+)[`"'`]\s*,\s*path\s*:\s*[`"'`](\/[^`"'`]*)[`"'`]\s*\}/g;
  let navMatch: RegExpExecArray | null;
  while ((navMatch = navPattern.exec(js)) !== null) {
    const path = normalizeRoutePath(navMatch[2] ?? "/");
    if (!routesByPath.has(path)) {
      routesByPath.set(path, {
        path,
        title: `${navMatch[1]} — ${VIONLY_AI_NAME}`,
        description: "",
        pageType: classifyPageType(path),
      });
    }
  }

  // 3. Extract published product objects ({ slug: ..., name: ..., category: ... })
  const products: ViOnlyDiscoveredProduct[] = [];
  const seenSlugs = new Set<string>();
  const productAnchorPattern = /\{\s*slug\s*:\s*[`"'`]([a-z0-9-]+)[`"'`]\s*,\s*name\s*:\s*[`"'`]/gi;
  let prodMatch: RegExpExecArray | null;
  while ((prodMatch = productAnchorPattern.exec(js)) !== null) {
    const block = findBalancedBlock(js, prodMatch.index);
    if (!block) continue;
    const slug = (readJsStringProp(block, "slug") ?? "").toLowerCase();
    const name = readJsStringProp(block, "name");
    const category = readJsStringProp(block, "category");
    const shortDescription =
      readJsStringProp(block, "shortDescription") ?? readJsStringProp(block, "description");
    if (!slug || !name || !shortDescription || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const roleLabel = readJsStringProp(block, "roleLabel");
    const audience = readJsStringProp(block, "audience");
    const displayUrl = readJsStringProp(block, "displayUrl");
    const internalPath = normalizeRoutePath(
      readJsStringProp(block, "internalPath") ?? `/products/${slug}`,
    );
    const status = readJsStringProp(block, "status");

    // Resolve externalUrl either as literal or as config property reference (e.g. K.marketMitraUrl)
    let externalUrl = readJsStringProp(block, "externalUrl");
    if (!externalUrl) {
      const refProp = readJsPropRef(block, "externalUrl");
      if (refProp && companyConfig[refProp]) {
        externalUrl = companyConfig[refProp];
      }
    }
    if (!externalUrl && displayUrl) {
      externalUrl = displayUrl.startsWith("http") ? displayUrl : `https://${displayUrl}`;
    }

    let logoPath = readJsStringProp(block, "logoSrc");
    if (!logoPath) {
      const refProp = readJsPropRef(block, "logoSrc");
      if (refProp && companyConfig[refProp]) {
        logoPath = companyConfig[refProp];
      }
    }
    const logoUrl = logoPath ? resolveAnyHttpUrl(logoPath, origin) ?? undefined : undefined;

    const focusAreas = readJsStringArrayProp(block, "focusAreas");
    const explicitFeatures = readJsStringArrayProp(block, "features");
    const aiCapabilities = readJsStringArrayProp(block, "aiCapabilities");
    const technologies = readJsStringArrayProp(block, "technologies");
    const problemToClarityBlock = readJsObjectProp(block, "problemToClarity");

    const problemSummary = problemToClarityBlock
      ? readJsStringProp(problemToClarityBlock, "problemSummary")
      : readJsStringProp(block, "problemSummary");
    const claritySummary = problemToClarityBlock
      ? readJsStringProp(problemToClarityBlock, "claritySummary")
      : readJsStringProp(block, "claritySummary");
    const problemPoints = problemToClarityBlock
      ? readJsTitleDetailArrayProp(problemToClarityBlock, "problemPoints")
      : [];
    const clarityPoints = problemToClarityBlock
      ? readJsTitleDetailArrayProp(problemToClarityBlock, "clarityPoints")
      : [];

    const combinedFeatures = Array.from(
      new Set([
        ...focusAreas,
        ...explicitFeatures,
        ...clarityPoints.map((p) => `${p.title}: ${p.detail}`),
      ]),
    );

    // Derive AI capabilities explicitly mentioned in the product's published text
    const derivedAiCapabilities = [...aiCapabilities];
    if (derivedAiCapabilities.length === 0) {
      for (const f of [...focusAreas, ...clarityPoints.map((p) => `${p.title} — ${p.detail}`)]) {
        if (/\b(ai|intelligent|tutor|visual|identification|debugger|guidance|intelligence)\b/i.test(f)) {
          derivedAiCapabilities.push(f);
        }
      }
    }

    const internalUrl = `${origin}${internalPath}`;
    const productImageUrls = logoUrl ? [logoUrl] : [];

    products.push({
      slug,
      name,
      category: category ?? "Intelligent Software Product",
      roleLabel,
      purpose: claritySummary ?? shortDescription,
      shortDescription,
      problemSolved: problemSummary,
      howItWorks: claritySummary,
      audience,
      features: combinedFeatures,
      problemPoints,
      clarityPoints,
      aiCapabilities: Array.from(new Set(derivedAiCapabilities)),
      technologies: Array.from(new Set(technologies)),
      officialWebsite: externalUrl,
      displayUrl,
      internalUrl,
      status,
      logoUrl,
      imageUrls: productImageUrls,
      sourceUrls: [internalUrl, `${origin}/products`],
    });
  }

  // 4. Extract Mission & Vision statements from About page JSX
  const missionMatch = js.match(/Our mission is to[^`"'\\]{20,400}/);
  const visionMatch = js.match(/We envision technology[^`"'\\]{20,400}/);
  const techSummaryMatch = js.match(
    /We build software by choosing the right tools[^`"'\\]{20,400}/,
  );

  // 5. Extract engineering architecture layers ({ id: ..., index: "01", name: ... })
  const technologyLayers: ViOnlyTechnologyLayer[] = [];
  const layerPattern = /\{\s*id\s*:\s*[`"'`]([^`"'`]+)[`"'`]\s*,\s*index\s*:\s*[`"'`](\d{2}\.?)[`"'`]\s*,\s*name\s*:\s*[`"'`]/g;
  let layerMatch: RegExpExecArray | null;
  while ((layerMatch = layerPattern.exec(js)) !== null) {
    const block = findBalancedBlock(js, layerMatch.index);
    if (!block) continue;
    const index = readJsStringProp(block, "index");
    const name = readJsStringProp(block, "name");
    const headline = readJsStringProp(block, "headline") ?? readJsStringProp(block, "title");
    const summary =
      readJsStringProp(block, "summary") ??
      readJsStringProp(block, "description") ??
      readJsStringProp(block, "body") ??
      readJsStringProp(block, "detail") ??
      "";
    const points =
      readJsStringArrayProp(block, "principles").length > 0
        ? readJsStringArrayProp(block, "principles")
        : readJsStringArrayProp(block, "points").length > 0
          ? readJsStringArrayProp(block, "points")
          : readJsStringArrayProp(block, "highlights");
    if (name && (summary || points.length > 0)) {
      technologyLayers.push({ index, name, headline, summary, points });
    }
  }

  // 6. Extract engineering principles ({ number/index: "01" or "01.", title: ..., body/description/detail: ... })
  const engineeringPrinciples: ViOnlyProductPoint[] = [];
  const principlePattern =
    /\{\s*(?:number|index)\s*:\s*[`"'`](\d{2}\.?)[`"'`]\s*,\s*title\s*:\s*[`"'`]([^`"'`]+)[`"'`]/g;
  let principleMatch: RegExpExecArray | null;
  while ((principleMatch = principlePattern.exec(js)) !== null) {
    const block = findBalancedBlock(js, principleMatch.index);
    if (!block) continue;
    const title = readJsStringProp(block, "title");
    const detail =
      readJsStringProp(block, "body") ??
      readJsStringProp(block, "description") ??
      readJsStringProp(block, "detail") ??
      readJsStringProp(block, "summary");
    if (title && detail && !engineeringPrinciples.some((p) => p.title === title)) {
      engineeringPrinciples.push({ title, detail });
    }
  }

  // 7. Extract high-level company focus areas if present
  const focusAreas: string[] = [];
  for (const label of [
    "Applied Artificial Intelligence",
    "Intelligent Software Products",
    "Thoughtful Product Engineering",
    "Responsible & Useful Technology",
  ]) {
    if (js.includes(label)) {
      focusAreas.push(label);
    }
  }

  return {
    companyConfig,
    routes: [...routesByPath.values()],
    products,
    mission: missionMatch?.[0]?.trim(),
    vision: visionMatch?.[0]?.trim(),
    technologySummary: techSummaryMatch?.[0]?.trim(),
    technologyLayers,
    engineeringPrinciples,
    focusAreas,
    imageUrls: [...imageUrls],
    lazyChunkUrls: [...lazyChunkUrls],
  };
}

function mergeJsonLdProducts(
  jsonLdBlocks: Record<string, unknown>[],
  products: ViOnlyDiscoveredProduct[],
  origin: string,
): {
  orgDescription?: string | undefined;
  orgSlogan?: string | undefined;
  products: ViOnlyDiscoveredProduct[];
} {
  let orgDescription: string | undefined;
  let orgSlogan: string | undefined;
  const bySlug = new Map<string, ViOnlyDiscoveredProduct>(
    products.map((p) => [p.slug.toLowerCase(), p]),
  );

  for (const block of jsonLdBlocks) {
    if (block["@type"] === "Organization") {
      if (typeof block["description"] === "string") orgDescription = block["description"].trim();
      if (typeof block["slogan"] === "string") orgSlogan = block["slogan"].trim();
      const offers = Array.isArray(block["makesOffer"]) ? block["makesOffer"] : [];
      for (const offer of offers) {
        if (!offer || typeof offer !== "object") continue;
        const item = (offer as Record<string, unknown>)["itemOffered"];
        if (!item || typeof item !== "object") continue;
        const app = item as Record<string, unknown>;
        const name = typeof app["name"] === "string" ? app["name"].trim() : "";
        if (!name) continue;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const existing = bySlug.get(slug);
        const url = typeof app["url"] === "string" ? app["url"].trim() : undefined;
        const category =
          typeof app["applicationCategory"] === "string"
            ? app["applicationCategory"].trim()
            : undefined;
        const description =
          typeof app["description"] === "string" ? app["description"].trim() : undefined;

        if (existing) {
          if (!existing.officialWebsite && url) existing.officialWebsite = url;
          if (!existing.category && category) existing.category = category;
          if (!existing.shortDescription && description) existing.shortDescription = description;
          if (!existing.sourceUrls.includes(`${origin}/`)) {
            existing.sourceUrls.push(`${origin}/`);
          }
        } else if (description) {
          bySlug.set(slug, {
            slug,
            name,
            category: category ?? "Intelligent Software Product",
            purpose: description,
            shortDescription: description,
            features: [],
            problemPoints: [],
            clarityPoints: [],
            aiCapabilities: [],
            technologies: [],
            officialWebsite: url,
            internalUrl: `${origin}/products/${slug}`,
            imageUrls: [],
            sourceUrls: [`${origin}/`],
          });
        }
      }
    }
  }

  return {
    orgDescription,
    orgSlogan,
    products: [...bySlug.values()],
  };
}

async function safeFetchText(
  url: string,
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; contentType: string | null; text: string; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(url, {
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml,text/plain,application/javascript;q=0.9,*/*;q=0.8",
        "User-Agent": "MarketMitra-MitraAI-CompanyKnowledgeSync/1.0",
      },
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get("content-type"),
      text,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      contentType: null,
      text: "",
      error: error instanceof Error ? error.message : "Network request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Crawls the official viONLY AI public website (`https://vionly-ai.web.app`),
 * discovering routes via homepage HTML, robots.txt, sitemap.xml, internal links,
 * metadata/JSON-LD, and same-origin SPA module bundles when client-rendered.
 */
export async function crawlViOnlyWebsite(
  options: CrawlOptions = {},
): Promise<CrawlViOnlyWebsiteResult> {
  const origin = new URL(options.origin ?? VIONLY_OFFICIAL_ORIGIN).origin;
  const fetcher = options.fetcher ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxHtmlPages = options.maxHtmlPages ?? 20;
  const maxJsBundles = options.maxJsBundles ?? 8;
  const fetchedAt = new Date().toISOString();
  const warnings: string[] = [];
  const discoveryMethods = new Set<string>();

  // 1. Fetch homepage
  const homeRes = await safeFetchText(`${origin}/`, fetcher, timeoutMs);
  if (!homeRes.ok || !homeRes.text.trim()) {
    return {
      ok: false,
      error:
        homeRes.error ??
        `Official company website returned HTTP ${homeRes.status || "unreachable"}.`,
      fetchedAt,
      warnings,
    };
  }

  discoveryMethods.add("homepage_html");
  const homeHtml = homeRes.text;
  const homeHtmlHash = sha256(homeHtml);
  const homeTitle = extractTitle(homeHtml) || `${VIONLY_AI_NAME} — Official Website`;
  const homeDescription =
    extractMetaContent(homeHtml, "name", "description") ??
    extractMetaContent(homeHtml, "property", "og:description") ??
    "";
  const jsonLdBlocks = extractJsonLdBlocks(homeHtml);
  if (jsonLdBlocks.length > 0) discoveryMethods.add("json_ld_metadata");

  const homeLinks = extractHtmlLinks(homeHtml, origin);
  const homeImages = extractHtmlImages(homeHtml, origin);
  const homeVisibleText = extractVisibleHtmlText(homeHtml);

  const discoveredRouteUrls = new Set<string>([`${origin}/`, ...homeLinks.internal]);
  const pagesByUrl = new Map<string, ViOnlyDiscoveredPage>();
  const seenContentHashes = new Set<string>();

  // 2. Check robots.txt & sitemap.xml (respecting SPA fallback detection)
  const robotsRes = await safeFetchText(`${origin}/robots.txt`, fetcher, timeoutMs);
  const sitemapCandidates = new Set<string>([`${origin}/sitemap.xml`]);
  if (robotsRes.ok && robotsRes.text.trim() && !looksLikeHtmlDocument(robotsRes.text, robotsRes.contentType)) {
    discoveryMethods.add("robots.txt");
    const parsedRobots = parseRobotsTxt(robotsRes.text, origin);
    for (const sm of parsedRobots.sitemaps) sitemapCandidates.add(sm);
    for (const path of parsedRobots.allowedPaths) discoveredRouteUrls.add(`${origin}${path}`);
  }

  for (const sitemapUrl of sitemapCandidates) {
    const smRes = await safeFetchText(sitemapUrl, fetcher, timeoutMs);
    if (smRes.ok && smRes.text.trim() && !looksLikeHtmlDocument(smRes.text, smRes.contentType)) {
      const urls = parseSitemapXml(smRes.text, origin);
      if (urls.length > 0) {
        discoveryMethods.add("sitemap.xml");
        for (const u of urls) discoveredRouteUrls.add(u);
      }
    }
  }

  // 3. Inspect same-origin SPA JS bundles if present
  const scriptUrls = extractModuleScriptUrls(homeHtml, origin);
  let spaData: SpaBundleExtraction | null = null;
  const visitedBundles = new Set<string>();
  const bundleQueue = [...scriptUrls];
  let combinedBundleHash = "";

  while (bundleQueue.length > 0 && visitedBundles.size < maxJsBundles) {
    const bundleUrl = bundleQueue.shift();
    if (!bundleUrl || visitedBundles.has(bundleUrl)) continue;
    visitedBundles.add(bundleUrl);

    const bundleRes = await safeFetchText(bundleUrl, fetcher, timeoutMs);
    if (!bundleRes.ok || !bundleRes.text.trim()) {
      warnings.push(`Could not fetch bundle ${bundleUrl}`);
      continue;
    }
    discoveryMethods.add("spa_bundle_extraction");
    combinedBundleHash = sha256(`${combinedBundleHash}:${sha256(bundleRes.text)}`);

    const extracted = extractFromSpaBundle(bundleRes.text, origin);
    for (const chunkUrl of extracted.lazyChunkUrls) {
      if (!visitedBundles.has(chunkUrl)) bundleQueue.push(chunkUrl);
    }

    if (!spaData) {
      spaData = extracted;
    } else {
      spaData.companyConfig = { ...spaData.companyConfig, ...extracted.companyConfig };
      for (const r of extracted.routes) {
        if (!spaData.routes.some((existing) => existing.path === r.path)) {
          spaData.routes.push(r);
        }
      }
      for (const p of extracted.products) {
        if (!spaData.products.some((existing) => existing.slug === p.slug)) {
          spaData.products.push(p);
        }
      }
      spaData.mission ??= extracted.mission;
      spaData.vision ??= extracted.vision;
      spaData.technologySummary ??= extracted.technologySummary;
      for (const l of extracted.technologyLayers) {
        if (!spaData.technologyLayers.some((existing) => existing.name === l.name)) {
          spaData.technologyLayers.push(l);
        }
      }
      for (const ep of extracted.engineeringPrinciples) {
        if (!spaData.engineeringPrinciples.some((existing) => existing.title === ep.title)) {
          spaData.engineeringPrinciples.push(ep);
        }
      }
      spaData.focusAreas = Array.from(new Set([...spaData.focusAreas, ...extracted.focusAreas]));
      spaData.imageUrls = Array.from(new Set([...spaData.imageUrls, ...extracted.imageUrls]));
    }
  }

  // Register SPA routes as discovered routes
  if (spaData) {
    for (const route of spaData.routes) {
      discoveredRouteUrls.add(`${origin}${route.path}`);
    }
  }

  // Record homepage page entry
  const homePageTextParts = [
    homeTitle,
    homeDescription,
    spaData?.companyConfig["tagline"],
    spaData?.companyConfig["heroSupportingText"],
    homeVisibleText,
  ].filter(Boolean);
  const homePageText = homePageTextParts.join("\n").trim();
  const homePageHash = sha256(`${homeHtmlHash}:${combinedBundleHash}`);
  seenContentHashes.add(homeHtmlHash);

  pagesByUrl.set(`${origin}/`, {
    sourceUrl: `${origin}/`,
    routePath: "/",
    pageType: "home",
    title: homeTitle,
    description: homeDescription,
    extractedText: homePageText.slice(0, 8000),
    structuredData: {
      jsonLd: jsonLdBlocks,
      companyConfig: spaData?.companyConfig ?? {},
    },
    imageUrls: Array.from(new Set([...homeImages, ...(spaData?.imageUrls ?? [])])),
    links: Array.from(discoveredRouteUrls),
    contentHash: homePageHash,
    httpStatus: homeRes.status,
    lastFetchedAt: fetchedAt,
  });

  // 4. Crawl additional discovered internal routes (for SSR/static HTML pages or route verification)
  const routeQueue = [...discoveredRouteUrls].filter((u) => u !== `${origin}/`);
  const crawledHtmlUrls = new Set<string>([`${origin}/`]);
  let spaFallbackDetected = false;

  for (const routeUrl of routeQueue) {
    if (crawledHtmlUrls.size >= maxHtmlPages) break;
    if (crawledHtmlUrls.has(routeUrl)) continue;
    crawledHtmlUrls.add(routeUrl);

    const routePath = normalizeRoutePath(new URL(routeUrl).pathname);
    const spaRouteMeta = spaData?.routes.find((r) => r.path === routePath);

    // If we already proved this site uses a single SPA shell, avoid redundant identical fetches
    // for SPA-discovered routes unless the route wasn't in the SPA route table.
    let status = 200;
    let html = "";
    let isDistinctHtml = false;

    if (!spaFallbackDetected || !spaRouteMeta) {
      const pageRes = await safeFetchText(routeUrl, fetcher, timeoutMs);
      status = pageRes.status;
      if (pageRes.ok && pageRes.text.trim()) {
        const pageHtmlHash = sha256(pageRes.text);
        if (pageHtmlHash === homeHtmlHash) {
          spaFallbackDetected = true;
        } else if (!seenContentHashes.has(pageHtmlHash)) {
          seenContentHashes.add(pageHtmlHash);
          html = pageRes.text;
          isDistinctHtml = true;
          discoveryMethods.add("internal_html_crawl");

          const nestedLinks = extractHtmlLinks(html, origin);
          for (const nested of nestedLinks.internal) {
            if (!crawledHtmlUrls.has(nested) && !routeQueue.includes(nested)) {
              routeQueue.push(nested);
            }
          }
        }
      } else if (!spaRouteMeta) {
        warnings.push(`Route ${routePath} returned HTTP ${pageRes.status || "error"}`);
        continue;
      }
    }

    const pageType = spaRouteMeta?.pageType ?? classifyPageType(routePath);
    const title = isDistinctHtml
      ? extractTitle(html) || spaRouteMeta?.title || `${routePath} — ${VIONLY_AI_NAME}`
      : spaRouteMeta?.title || `${routePath} — ${VIONLY_AI_NAME}`;
    const description = isDistinctHtml
      ? extractMetaContent(html, "name", "description") ?? spaRouteMeta?.description ?? ""
      : spaRouteMeta?.description ?? "";

    let extractedText = isDistinctHtml ? extractVisibleHtmlText(html) : "";
    let pageStructuredData: Record<string, unknown> = isDistinctHtml
      ? { jsonLd: extractJsonLdBlocks(html) }
      : {};
    let pageImages = isDistinctHtml ? extractHtmlImages(html, origin) : [];

    // Enrich SPA routes with extracted structured content for that route
    if (!isDistinctHtml && spaData) {
      if (pageType === "about") {
        extractedText = [
          title,
          description,
          spaData.mission ? `Mission: ${spaData.mission}` : "",
          spaData.vision ? `Vision: ${spaData.vision}` : "",
          ...spaData.engineeringPrinciples.map((p) => `${p.title}: ${p.detail}`),
          ...spaData.focusAreas,
        ]
          .filter(Boolean)
          .join("\n");
        pageStructuredData = {
          mission: spaData.mission,
          vision: spaData.vision,
          engineeringPrinciples: spaData.engineeringPrinciples,
          focusAreas: spaData.focusAreas,
        };
      } else if (pageType === "technology") {
        extractedText = [
          title,
          description,
          spaData.technologySummary ?? "",
          ...spaData.technologyLayers.map(
            (l) => `${l.name}: ${l.summary} ${l.points.join("; ")}`,
          ),
        ]
          .filter(Boolean)
          .join("\n");
        pageStructuredData = {
          technologySummary: spaData.technologySummary,
          technologyLayers: spaData.technologyLayers,
        };
      } else if (pageType === "product_detail") {
        const matchedProduct = spaData.products.find(
          (p) =>
            normalizeRoutePath(new URL(p.internalUrl).pathname) === routePath ||
            routePath === `/${p.slug}`,
        );
        if (matchedProduct) {
          extractedText = [
            matchedProduct.name,
            matchedProduct.category,
            matchedProduct.shortDescription,
            matchedProduct.problemSolved ? `Problem solved: ${matchedProduct.problemSolved}` : "",
            matchedProduct.howItWorks ? `How it works: ${matchedProduct.howItWorks}` : "",
            matchedProduct.features.length > 0
              ? `Features: ${matchedProduct.features.join("; ")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");
          pageStructuredData = { product: matchedProduct };
          pageImages = matchedProduct.imageUrls;
        }
      } else if (pageType === "products") {
        extractedText = [
          title,
          description,
          ...spaData.products.map((p) => `${p.name} (${p.category}): ${p.shortDescription}`),
        ]
          .filter(Boolean)
          .join("\n");
        pageStructuredData = {
          productSlugs: spaData.products.map((p) => p.slug),
        };
      } else {
        extractedText = [title, description].filter(Boolean).join("\n");
      }
    }

    const contentHash = sha256(`${routePath}:${title}:${description}:${extractedText}`);
    pagesByUrl.set(routeUrl, {
      sourceUrl: routeUrl,
      routePath,
      pageType,
      title,
      description,
      extractedText: extractedText.slice(0, 8000),
      structuredData: pageStructuredData,
      imageUrls: pageImages,
      links: [],
      contentHash,
      httpStatus: status,
      lastFetchedAt: fetchedAt,
    });
  }

  // 5. Merge products from SPA bundle + JSON-LD
  const merged = mergeJsonLdProducts(jsonLdBlocks, spaData?.products ?? [], origin);
  const logoSrc = spaData?.companyConfig["logoSrc"];
  const logoUrl = logoSrc ? resolveAnyHttpUrl(logoSrc, origin) ?? undefined : homeImages[0];
  const contactEmail = spaData?.companyConfig["contactEmail"]?.includes("@")
    ? spaData.companyConfig["contactEmail"]
    : undefined;

  const pages = [...pagesByUrl.values()];
  const routes = pages.map((p) => ({
    path: p.routePath,
    url: p.sourceUrl,
    title: p.title,
    description: p.description,
    pageType: p.pageType,
  }));

  const snapshotCore = {
    sourceOrigin: origin,
    discoveryMethods: [...discoveryMethods],
    company: {
      name: spaData?.companyConfig["companyName"] || VIONLY_AI_NAME,
      officialWebsite: origin,
      tagline:
        spaData?.companyConfig["tagline"] ||
        merged.orgSlogan ||
        "Intelligence that moves ideas forward.",
      positioning:
        merged.orgDescription ||
        "An AI technology company building AI-powered products and intelligent software solutions.",
      heroSupportingText: spaData?.companyConfig["heroSupportingText"],
      mission: spaData?.mission,
      vision: spaData?.vision,
      founder: VIONLY_VERIFIED_FOUNDER,
      contactEmail,
      logoUrl,
      focusAreas: spaData?.focusAreas ?? [],
      engineeringPrinciples: spaData?.engineeringPrinciples ?? [],
      technologySummary: spaData?.technologySummary,
      technologyLayers: spaData?.technologyLayers ?? [],
      announcements: [],
    },
    products: merged.products,
    routes,
    sourceUrls: pages.map((p) => p.sourceUrl),
  };

  const snapshot: ViOnlyKnowledgeSnapshot = {
    ...snapshotCore,
    syncedAt: fetchedAt,
    contentHash: sha256(JSON.stringify(snapshotCore)),
  };

  return {
    ok: true,
    snapshot,
    pages,
    fetchedAt,
    warnings,
  };
}
