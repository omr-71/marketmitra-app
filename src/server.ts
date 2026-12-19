import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const CAPACITOR_ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
]);

const DEFAULT_ALLOWED_HEADERS = [
  "Content-Type",
  "Authorization",
  "X-Requested-With",
  "Accept",
  "x-tanstack-start-server-fn",
  "x-tsr-serverfn",
  "x-tsr-redirect",
  "x-server-fn-id",
  "x-tss-serialized",
  "x-tss-raw",
  "x-tss-context",
];

const EXPOSED_RESPONSE_HEADERS = [
  "x-tss-serialized",
  "x-tss-raw",
  "x-tss-context",
  "x-tsr-redirect",
  "Content-Type",
].join(", ");

function getCapacitorCorsOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin || !CAPACITOR_ALLOWED_ORIGINS.has(origin)) return null;
  return origin;
}

function resolveAllowedHeaders(request: Request): string {
  const requested = request.headers.get("access-control-request-headers")?.trim();
  if (!requested) return DEFAULT_ALLOWED_HEADERS.join(", ");

  const merged = new Map<string, string>();
  for (const h of DEFAULT_ALLOWED_HEADERS) {
    merged.set(h.toLowerCase(), h);
  }
  for (const raw of requested.split(",")) {
    const token = raw.trim();
    if (!token || token === "*") continue;
    if (!merged.has(token.toLowerCase())) {
      merged.set(token.toLowerCase(), token);
    }
  }
  return Array.from(merged.values()).join(", ");
}

function withCorsHeaders(response: Response, origin: string, request: Request): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  headers.set("Access-Control-Allow-Headers", resolveAllowedHeaders(request));
  headers.set("Access-Control-Expose-Headers", EXPOSED_RESPONSE_HEADERS);
  headers.set("Access-Control-Max-Age", "86400");
  headers.set("Vary", "Origin, Access-Control-Request-Headers");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const corsOrigin = getCapacitorCorsOrigin(request);

    if (corsOrigin && request.method === "OPTIONS") {
      return withCorsHeaders(new Response(null, { status: 204 }), corsOrigin, request);
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return corsOrigin ? withCorsHeaders(normalized, corsOrigin, request) : normalized;
    } catch (error) {
      console.error(error);
      const errResp = new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
      return corsOrigin ? withCorsHeaders(errResp, corsOrigin, request) : errResp;
    }
  },
};
