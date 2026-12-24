export const SITE_URL = "https://www.marketmitra.app";
export const SITE_NAME = "MarketMitra";
export const SITE_LOGO_URL = `${SITE_URL}/icon-512.png`;
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
export const DEFAULT_OG_IMAGE_WIDTH = "1200";
export const DEFAULT_OG_IMAGE_HEIGHT = "630";
export const DEFAULT_OG_IMAGE_ALT =
  "MarketMitra — Agriculture Intelligence for Indian Farmers. Sell Smarter. Earn Better.";
export const DEFAULT_TITLE = "MarketMitra — Agriculture Intelligence for Indian Farmers";
export const DEFAULT_OG_TITLE =
  "MarketMitra — Agriculture Intelligence Platform for Indian Farmers | Best Market, Weather & Crop Decisions";
export const DEFAULT_DESCRIPTION =
  "Agriculture intelligence platform for Indian farmers: transport-adjusted Net in Hand APMC market profit, 24-hour weather spray windows, crop photo diagnosis, government schemes, and equipment sharing in English, Marathi, and Hindi.";

export const CONTACT_EMAIL = "hello.marketmitra@gmail.com";
export const LEGAL_PUBLISHED_DATE = "2026-04-01";
export const LEGAL_LAST_UPDATED = "2026-12-22";

export const FOUNDER_NAME = "Om Labhade";
export const FOUNDER_URL = "https://om-labhade.web.app";
export const CO_FOUNDER_NAME = "Sarthak Shinde";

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

export const VIONLY_AI_NAME = "viONLY AI";
export const VIONLY_AI_URL = "https://vionly-ai.web.app";
export const VIONLY_AI_CANONICAL_URL = "https://vionly-ai.web.app/";
export const VIONLY_AI_LOGO_PATH = "/vionly-ai-logo.jpg";
export const VIONLY_AI_LOGO_URL = `${SITE_URL}${VIONLY_AI_LOGO_PATH}`;
export const APK_DOWNLOAD_PATH = "/downloads/MarketMitra.apk";
export const APK_DOWNLOAD_URL = `${SITE_URL}${APK_DOWNLOAD_PATH}`;

/**
 * Google Search Console HTML meta tag verification token.
 * Preserves the existing site verification token configured for MarketMitra.
 * Update this value if you re-verify the https://www.marketmitra.app property
 * using the HTML tag method in Google Search Console.
 */
export const GOOGLE_SITE_VERIFICATION = "1WmbQBM_xvrAO1A1KXxibywQY6_0oWBaRFtLk0XpIFY";

export function canonicalUrl(path: string): string {
  if (!path || path === "/") {
    return `${SITE_URL}/`;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized.replace(/\/+$/, "")}`;
}

type PageHeadOptions = {
  title: string;
  description: string;
  path?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogImageAlt?: string;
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
  ogImageAlt = DEFAULT_OG_IMAGE_ALT,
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
    { property: "og:locale", content: "en_IN" },
    { property: "og:type", content: "website" },
    { property: "og:title", content: resolvedOgTitle },
    { property: "og:description", content: resolvedOgDescription },
    { property: "og:image", content: ogImage },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: DEFAULT_OG_IMAGE_WIDTH },
    { property: "og:image:height", content: DEFAULT_OG_IMAGE_HEIGHT },
    { property: "og:image:alt", content: ogImageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: resolvedOgTitle },
    { name: "twitter:description", content: resolvedOgDescription },
    { name: "twitter:image", content: ogImage },
    { name: "twitter:image:alt", content: ogImageAlt },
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
        "@type": "Person",
        "@id": `${SITE_URL}/#founder`,
        name: FOUNDER_NAME,
        url: FOUNDER_URL,
        sameAs: [FOUNDER_URL],
        jobTitle: "Founder & Lead Builder",
        worksFor: {
          "@id": `${SITE_URL}/#organization`,
        },
      },
      {
        "@type": "Person",
        "@id": `${SITE_URL}/#co-founder`,
        name: CO_FOUNDER_NAME,
        jobTitle: "Co-Founder",
        worksFor: {
          "@id": `${SITE_URL}/#organization`,
        },
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#vionly-ai`,
        name: VIONLY_AI_NAME,
        url: VIONLY_AI_URL,
        logo: {
          "@type": "ImageObject",
          url: VIONLY_AI_LOGO_URL,
        },
        founder: [{ "@id": `${SITE_URL}/#founder` }, { "@id": `${SITE_URL}/#co-founder` }],
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        alternateName: ["MarketMitra Agriculture Intelligence", "MarketMitra App"],
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: SITE_LOGO_URL,
        },
        founder: [{ "@id": `${SITE_URL}/#founder` }, { "@id": `${SITE_URL}/#co-founder` }],
        parentOrganization: {
          "@id": `${SITE_URL}/#vionly-ai`,
        },
        email: CONTACT_EMAIL,
        areaServed: "IN",
        knowsAbout: [
          "Indian Agriculture",
          "APMC Market Prices",
          "Agmarknet Data",
          "Crop Disease Diagnosis",
          "Agricultural Weather Advisories",
        ],
        sameAs: [VIONLY_AI_URL, FOUNDER_URL],
        description: DEFAULT_DESCRIPTION,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        alternateName: "MarketMitra Agriculture Intelligence",
        url: `${SITE_URL}/`,
        description: DEFAULT_DESCRIPTION,
        inLanguage: ["en-IN", "mr-IN", "hi-IN"],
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
  inLanguage = ["en-IN", "mr-IN", "hi-IN"],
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
    alternateName: "MarketMitra Agriculture Intelligence",
    url: `${SITE_URL}/`,
    image: DEFAULT_OG_IMAGE,
    description: DEFAULT_DESCRIPTION,
    operatingSystem: "Android, Web",
    applicationCategory: "BusinessApplication",
    isAccessibleForFree: true,
    inLanguage: ["en-IN", "mr-IN", "hi-IN"],
    downloadUrl: APK_DOWNLOAD_URL,
    featureList: [
      "Transport-deducted Net in Hand APMC market profit comparison using official Agmarknet data",
      "Price Outlier Sanity Guard flagging suspicious 2x rate anomalies before travel",
      "Interactive unit switcher for Rs/quintal, Rs/kg, 20kg crate, and 50kg bag with 7-day trend sparklines",
      "24-hour farm weather spraying window and rain/wind risk timeline via Open-Meteo",
      "Crop photo disease diagnosis with structured organic and 15L pump safety guidance",
      "Mitra Live Voice real-time agricultural assistant in English, Marathi, and Hindi",
      "Central and state government agriculture schemes directory and Mitra Link equipment sharing",
    ],
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
    },
    author: { "@id": `${SITE_URL}/#founder` },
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
