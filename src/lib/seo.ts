export const SITE_URL = "https://www.marketmitra.app";
export const SITE_NAME = "MarketMitra";
export const SITE_LOGO_URL = `${SITE_URL}/icon-512.png`;
export const DEFAULT_OG_IMAGE = `${SITE_URL}/icon-512.png`;
export const DEFAULT_TITLE = "MarketMitra | Agriculture Intelligence Platform";
export const DEFAULT_DESCRIPTION =
  "MarketMitra brings official APMC market prices, net payout transport estimates, local farm weather, AI crop help, and farmer resource sharing together for Indian farmers.";

export const CONTACT_EMAIL = "hello.marketmitra@gmail.com";
export const LEGAL_PUBLISHED_DATE = "2026-04-01";
export const LEGAL_LAST_UPDATED = "2026-12-20";

/**
 * Configurable Grievance Officer name (IT Rules, 2021 Rule 3(2)).
 * Set `VITE_GRIEVANCE_OFFICER_NAME` in deployment env when a named individual is appointed;
 * defaults cleanly to the institutional designation without inventing a personal name.
 */
export const GRIEVANCE_OFFICER_NAME =
  (typeof import.meta !== "undefined" &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.[
      "VITE_GRIEVANCE_OFFICER_NAME"
    ]?.trim()) ||
  "Grievance Officer, MarketMitra";

export const VIONLY_AI_NAME = "ViONLY AI";
export const VIONLY_AI_URL = "https://vionly-ai.web.app";
export const VIONLY_AI_LOGO_PATH = "/vionly-ai-logo.jpg";
export const VIONLY_AI_LOGO_URL = `${SITE_URL}${VIONLY_AI_LOGO_PATH}`;

/**
 * Google Search Console HTML meta tag verification token.
 * Preserves the existing site verification token configured for MarketMitra.
 * Update this value if you re-verify the https://www.marketmitra.app property
 * using the HTML tag method in Google Search Console.
 */
export const GOOGLE_SITE_VERIFICATION =
  "1WmbQBM_xvrAO1A1KXxibywQY6_0oWBaRFtLk0XpIFY";

export function canonicalUrl(path: string): string {
  if (!path || path === "/") {
    return `${SITE_URL}/`;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

type PageHeadOptions = {
  title: string;
  description: string;
  path?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  robots?: string;
  scripts?: Array<{ type: string; children: string }>;
};

export function buildPageHead({
  title,
  description,
  path,
  ogTitle,
  ogDescription,
  ogImage = DEFAULT_OG_IMAGE,
  robots,
  scripts,
}: PageHeadOptions) {
  const url = path ? canonicalUrl(path) : undefined;
  const resolvedOgTitle = ogTitle ?? title;
  const resolvedOgDescription = ogDescription ?? description;

  const meta: Array<Record<string, string>> = [
    { title },
    { name: "description", content: description },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:type", content: "website" },
    { property: "og:title", content: resolvedOgTitle },
    { property: "og:description", content: resolvedOgDescription },
    { property: "og:image", content: ogImage },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: resolvedOgTitle },
    { name: "twitter:description", content: resolvedOgDescription },
    { name: "twitter:image", content: ogImage },
  ];

  if (url) {
    meta.push({ property: "og:url", content: url });
  }

  if (robots) {
    meta.push({ name: "robots", content: robots });
  }

  return {
    meta,
    ...(url ? { links: [{ rel: "canonical", href: url }] } : {}),
    ...(scripts && scripts.length > 0 ? { scripts } : {}),
  };
}

export function buildSiteStructuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#vionly-ai`,
        name: VIONLY_AI_NAME,
        url: VIONLY_AI_URL,
        logo: {
          "@type": "ImageObject",
          url: VIONLY_AI_LOGO_URL,
        },
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: SITE_LOGO_URL,
        },
        email: CONTACT_EMAIL,
        areaServed: "IN",
        description: DEFAULT_DESCRIPTION,
        parentOrganization: {
          "@id": `${SITE_URL}/#vionly-ai`,
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        description: DEFAULT_DESCRIPTION,
        inLanguage: ["en", "mr", "hi"],
        publisher: {
          "@id": `${SITE_URL}/#organization`,
        },
        creator: {
          "@id": `${SITE_URL}/#vionly-ai`,
        },
      },
    ],
  };
}

export function jsonLdScript(data: unknown): { type: string; children: string } {
  return {
    type: "application/ld+json",
    children: JSON.stringify(data),
  };
}

export type BreadcrumbEntry = {
  name: string;
  path: string;
};

export function buildWebPageJsonLd({
  name,
  path,
  description,
  datePublished = LEGAL_PUBLISHED_DATE,
  dateModified = LEGAL_LAST_UPDATED,
  inLanguage = ["en", "mr", "hi"],
  breadcrumbs,
  includeSoftwareApp = false,
}: {
  name: string;
  path: string;
  description: string;
  datePublished?: string;
  dateModified?: string;
  inLanguage?: string[];
  breadcrumbs?: BreadcrumbEntry[];
  includeSoftwareApp?: boolean;
}) {
  const url = canonicalUrl(path);
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      name,
      url,
      description,
      datePublished,
      dateModified,
      inLanguage,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#organization` },
    },
  ];

  if (breadcrumbs && breadcrumbs.length > 0) {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: breadcrumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: canonicalUrl(crumb.path),
      })),
    });
  }

  if (includeSoftwareApp) {
    graph.push(buildSoftwareApplicationNode());
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildSoftwareApplicationNode(): Record<string, unknown> {
  return {
    "@type": "SoftwareApplication",
    "@id": `${SITE_URL}/#app`,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: DEFAULT_DESCRIPTION,
    operatingSystem: "Android, Web",
    applicationCategory: "BusinessApplication",
    inLanguage: ["en", "mr", "hi"],
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
    },
    publisher: { "@id": `${SITE_URL}/#organization` },
    creator: { "@id": `${SITE_URL}/#vionly-ai` },
  };
}

export function buildSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    ...buildSoftwareApplicationNode(),
  };
}
