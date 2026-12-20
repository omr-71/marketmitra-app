import { CENTRAL_SEED_SCHEMES } from "./schemes-seed-central";
import { STATE_SEED_SCHEMES } from "./schemes-seed-states";
import { getStateEnglishNameByCode } from "./schemes-states";
import type { FarmerScheme, SchemeCategoryId } from "./schemes-types";

export {
  INDIA_STATES_UTS,
  getStateEnglishNameByCode,
  getStateNameByCode,
  resolveStateCode,
  type StateOrUtMeta,
} from "./schemes-states";

export {
  QUICK_NEEDS,
  SCHEME_CATEGORIES,
  buildMissingDocsWhatsAppUrl,
  buildSchemeWhatsAppUrl,
  extractCleanDomain,
  extractSchemeShortMetric,
  formatCompactCardTitle,
  formatCompactSyncLabel,
  formatSchemeCount,
  formatSchemeHumanDate,
  formatSchemeLevelBadge,
  formatSyncUpdatedLabel,
  getDocumentMicroTip,
  getRelatedSchemesWithReason,
  isHelplineEntry,
  isMacroPackageScheme,
  isRecentlyAddedScheme,
  isStubStateScheme,
  mapDbRowToFarmerScheme,
  type DocumentMicroTip,
  type FarmerScheme,
  type FarmerSchemeDbRow,
  type RelatedSchemeItem,
  type SchemeCategoryId,
  type SchemeDocItem,
  type SchemeFaqItem,
  type SchemeLevel,
  type SchemeStatus,
} from "./schemes-types";

/**
 * Full verified All-India offline/seed catalog (24 Central + 24 State flagship schemes = 48 schemes).
 * Used as instant offline fallback and as the initial Supabase seed source.
 */
export const ALL_SEED_SCHEMES: readonly FarmerScheme[] = [
  ...CENTRAL_SEED_SCHEMES,
  ...STATE_SEED_SCHEMES,
];

export function findSeedSchemeBySlug(slug: string): FarmerScheme | undefined {
  const clean = slug.trim().toLowerCase();
  return ALL_SEED_SCHEMES.find(
    (item) => item.slug.toLowerCase() === clean || item.id.toLowerCase() === clean,
  );
}

/**
 * Backward-compatible legacy `Scheme` shape used by `src/routes/api/chat.ts`
 * and `src/lib/admin.functions.ts` so existing Mitra AI tool-calling and
 * Admin diagnostics continue working without any breakage.
 */
export type Scheme = {
  id: string;
  name: string;
  benefit: string;
  summary: string;
  dept: string;
  criteria: string[];
  url?: string;
  sourceUrl?: string;
  sourceName?: string;
  lastVerified?: string;
  category: string;
  level: "Central" | "State";
  state?: string;
  verified?: boolean;
  overview?: string;
  documents?: string[];
  applicationSteps?: string[];
  verificationNote?: string;
};

const LEGACY_CATEGORY_NAME: Record<SchemeCategoryId, string> = {
  cash: "Income Support",
  insurance: "Crop Insurance",
  loans: "Agricultural Loans",
  irrigation: "Irrigation & Water Management",
  machinery: "Equipment & Machinery Subsidies",
  solar: "Solar Energy & Renewable Agriculture",
  organic: "Organic & Natural Farming",
  livestock: "Livestock & Dairy",
  storage: "Agricultural Infrastructure",
  market: "Market Access & Farmer Support",
};

export const schemes: Scheme[] = ALL_SEED_SCHEMES.map((item) => {
  const stateName = item.level === "state" ? getStateEnglishNameByCode(item.stateCode) : undefined;
  return {
    id: item.slug,
    name: item.title.en,
    benefit: item.benefitHeadline.en,
    summary: item.summary.en,
    dept: item.dept.en,
    criteria: [...item.whoEligible.en],
    url: item.portalUrl,
    sourceUrl: item.sourceUrl,
    sourceName: item.sourceName,
    lastVerified: item.verifiedAt.slice(0, 10),
    category: LEGACY_CATEGORY_NAME[item.category],
    level: item.level === "state" ? "State" : "Central",
    ...(stateName ? { state: stateName } : {}),
    verified: true,
    overview: item.summary.en,
    documents: item.documents.map((doc) => doc.label.en),
    applicationSteps: [...item.applySteps.en],
  };
});
