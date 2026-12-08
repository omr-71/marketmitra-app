import { timingSafeEqual } from "node:crypto";

export type CronAuthMatchMode = "bearer" | "raw_authorization" | "x_cron_secret" | "none";

export type CronAuthFailureReason =
  | "ok"
  | "missing_env_secret"
  | "empty_env_secret"
  | "missing_header"
  | "empty_token"
  | "length_mismatch"
  | "secret_mismatch";

export type CronAuthDiagnostics = {
  hasCronSecret: boolean;
  envLength: number;
  envRawLength: number;
  envHadWhitespace: boolean;
  envHadQuotes: boolean;
  envHadBearerPrefix: boolean;
  hasAuthHeader: boolean;
  hasXCronSecretHeader: boolean;
  authScheme: "bearer" | "other" | "raw" | "none";
  tokenLength: number;
  tokenRawLength: number;
  tokenHadQuotes: boolean;
};

export type CronAuthResult = {
  authorized: boolean;
  matchMode: CronAuthMatchMode;
  reason: CronAuthFailureReason;
  diagnostics: CronAuthDiagnostics;
};

function stripOuterQuotes(value: string): { value: string; stripped: boolean } {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return { value: value.slice(1, -1).trim(), stripped: true };
  }
  return { value, stripped: false };
}

function normalizeSecretValue(raw: string | null | undefined) {
  const rawStr = raw ?? "";
  const trimmed = rawStr.trim();
  const hadWhitespace = trimmed !== rawStr;
  const unquoted = stripOuterQuotes(trimmed);
  return {
    rawLength: rawStr.length,
    normalized: unquoted.value,
    hadWhitespace,
    hadQuotes: unquoted.stripped,
  };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

function parseAuthorizationHeader(rawHeader: string | null | undefined): {
  scheme: "bearer" | "other" | "raw" | "none";
  token: string;
  rawLength: number;
  hadQuotes: boolean;
} {
  if (!rawHeader) {
    return { scheme: "none", token: "", rawLength: 0, hadQuotes: false };
  }
  const rawLength = rawHeader.length;
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return { scheme: "none", token: "", rawLength, hadQuotes: false };
  }

  const bearerMatch = /^bearer\s+(.+)$/i.exec(trimmed);
  if (bearerMatch) {
    const cleaned = normalizeSecretValue(bearerMatch[1]);
    return {
      scheme: "bearer",
      token: cleaned.normalized,
      rawLength,
      hadQuotes: cleaned.hadQuotes,
    };
  }

  // Detect non-Bearer auth schemes like "Basic ..." or "Token ..." without treating them as raw secrets.
  if (/^[a-z0-9_-]+\s+\S+/i.test(trimmed)) {
    return { scheme: "other", token: "", rawLength, hadQuotes: false };
  }

  const cleaned = normalizeSecretValue(trimmed);
  return {
    scheme: "raw",
    token: cleaned.normalized,
    rawLength,
    hadQuotes: cleaned.hadQuotes,
  };
}

export function verifyCronRequest(input: {
  authorization: string | null;
  xCronSecret?: string | null;
  cronSecret: string | undefined;
}): CronAuthResult {
  const envInfo = normalizeSecretValue(input.cronSecret);
  const envBearerMatch = /^bearer\s+(.+)$/i.exec(envInfo.normalized);
  const envHadBearerPrefix = Boolean(envBearerMatch);
  const expectedSecret = envBearerMatch
    ? normalizeSecretValue(envBearerMatch[1]).normalized
    : envInfo.normalized;

  const authInfo = parseAuthorizationHeader(input.authorization);
  const xCronInfo = normalizeSecretValue(input.xCronSecret);

  const hasAuthHeader = Boolean(input.authorization && input.authorization.trim().length > 0);
  const hasXCronSecretHeader = Boolean(input.xCronSecret && input.xCronSecret.trim().length > 0);

  // Pick candidate token: prefer Authorization header if present, otherwise x-cron-secret.
  const usingXCronOnly = !hasAuthHeader && hasXCronSecretHeader;
  const primaryToken = usingXCronOnly ? xCronInfo.normalized : authInfo.token;
  const primaryRawLength = usingXCronOnly ? xCronInfo.rawLength : authInfo.rawLength;
  const primaryHadQuotes = usingXCronOnly ? xCronInfo.hadQuotes : authInfo.hadQuotes;

  const diagnostics: CronAuthDiagnostics = {
    hasCronSecret: Boolean(input.cronSecret),
    envLength: expectedSecret.length,
    envRawLength: envInfo.rawLength,
    envHadWhitespace: envInfo.hadWhitespace,
    envHadQuotes: envInfo.hadQuotes,
    envHadBearerPrefix,
    hasAuthHeader,
    hasXCronSecretHeader,
    authScheme: authInfo.scheme,
    tokenLength: primaryToken.length,
    tokenRawLength: primaryRawLength,
    tokenHadQuotes: primaryHadQuotes,
  };

  if (input.cronSecret === undefined) {
    return { authorized: false, matchMode: "none", reason: "missing_env_secret", diagnostics };
  }
  if (!expectedSecret) {
    return { authorized: false, matchMode: "none", reason: "empty_env_secret", diagnostics };
  }
  if (!hasAuthHeader && !hasXCronSecretHeader) {
    return { authorized: false, matchMode: "none", reason: "missing_header", diagnostics };
  }

  // Check Authorization header first (Bearer or raw token).
  if (authInfo.token) {
    if (safeEqual(authInfo.token, expectedSecret)) {
      return {
        authorized: true,
        matchMode: authInfo.scheme === "bearer" ? "bearer" : "raw_authorization",
        reason: "ok",
        diagnostics,
      };
    }
  }

  // Also check x-cron-secret header if supplied.
  if (xCronInfo.normalized) {
    if (safeEqual(xCronInfo.normalized, expectedSecret)) {
      return {
        authorized: true,
        matchMode: "x_cron_secret",
        reason: "ok",
        diagnostics: {
          ...diagnostics,
          tokenLength: xCronInfo.normalized.length,
          tokenRawLength: xCronInfo.rawLength,
          tokenHadQuotes: xCronInfo.hadQuotes,
        },
      };
    }
  }

  if (!primaryToken && !xCronInfo.normalized) {
    return { authorized: false, matchMode: "none", reason: "empty_token", diagnostics };
  }

  const candidateLen = primaryToken ? primaryToken.length : xCronInfo.normalized.length;
  const reason: CronAuthFailureReason =
    candidateLen !== expectedSecret.length ? "length_mismatch" : "secret_mismatch";

  return { authorized: false, matchMode: "none", reason, diagnostics };
}

export function isAuthorizedCronRequest(
  authorization: string | null,
  cronSecret: string | undefined,
  xCronSecret?: string | null,
): boolean {
  return verifyCronRequest({
    authorization,
    cronSecret,
    ...(xCronSecret !== undefined ? { xCronSecret } : {}),
  }).authorized;
}
