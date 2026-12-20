/**
 * Pure HTTP security, caching, public-route middleware, and crawl-directive helpers.
 * Zero framework imports — directly unit-testable.
 */

export const CANONICAL_HOST = "mc.hustlelaunch.com";

const PRIVATE_PREFIXES = [
  "/app",
  "/sign-in",
  "/sign-up",
  "/select-agency",
  "/onboarding",
  "/portal",
  "/api",
] as const;

/**
 * Exact canonical public marketing & legal paths served as public SSR HTML.
 * GET/HEAD requests to these paths (without `__clerk*` callback params or `Authorization`
 * headers) bypass `clerkMiddleware()` so signed-out visitors never hit Clerk 307 handshakes
 * and public SSR HTML never embeds user/org session state.
 */
export const PUBLIC_MARKETING_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/pricing",
  "/for-agencies",
  "/use-cases",
  "/use-cases/local-seo-audits",
  "/use-cases/aeo-and-ai-search-audits",
  "/use-cases/agency-client-portal",
  "/use-cases/dual-agency-and-client-crm",
  "/use-cases/social-approvals-and-reporting",
  "/use-cases/multi-surface-agency-operations",
  "/compare",
  "/compare/mission-control-os-vs-screaming-frog-and-semrush",
  "/compare/mission-control-os-vs-ahrefs-and-sitebulb",
  "/compare/mission-control-os-vs-brightlocal-and-whitespark",
  "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
  "/compare/mission-control-os-vs-hubspot-and-monday",
  "/compare/mission-control-os-vs-buffer-and-clickup",
  "/compare/mission-control-os-vs-asana-and-sprout-social",
  "/compare/mission-control-os-vs-basecamp-and-looker-studio",
  "/docs",
  "/security",
  "/terms",
  "/privacy",
  "/refunds",
]);

const CLERK_COOKIE_RE =
  /(?:^|;\s*)(?:__session|__client_uat|__clerk_db_jwt|__refresh|__clerk_handshake(?:_nonce)?)(?:_[A-Za-z0-9_-]+)?=/;

/**
 * Segment-boundary check for private, auth, portal, and API routes.
 * Matches `/app` and `/app/settings`, but NOT `/apple`.
 */
export function isPrivatePath(pathname: string): boolean {
  const normalized = (pathname || "/").toLowerCase();
  return PRIVATE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/**
 * Detect Clerk session/client cookies (`__session`, `__client_uat`, and suffixed variants)
 * on an incoming request so responses carrying auth context are never publicly cached.
 */
export function hasClerkSessionCookie(reqHeaders: Headers): boolean {
  const cookie = reqHeaders.get("cookie");
  return Boolean(cookie && CLERK_COOKIE_RE.test(cookie));
}

/**
 * Detect Clerk callback/handshake query parameters (`__clerk*`) on an incoming URL.
 */
export function hasClerkQueryParam(url: URL): boolean {
  for (const key of url.searchParams.keys()) {
    if (key.toLowerCase().startsWith("__clerk")) return true;
  }
  return false;
}

/**
 * Determine whether `clerkMiddleware()` can safely be skipped for a public marketing
 * GET/HEAD request. Fails closed (returns `false`, running Clerk) for non-GET/HEAD methods,
 * any `Authorization` header, any `__clerk*` callback query parameter, or non-public routes.
 */
export function shouldSkipClerkMiddleware(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  if (request.headers.has("authorization")) return false;

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  if (hasClerkQueryParam(url)) return false;

  const rawPathname = url.pathname;
  if (rawPathname.startsWith("//")) return false;
  const normalized = rawPathname.replace(/\/+$/, "").toLowerCase() || "/";
  return PUBLIC_MARKETING_PATHS.has(normalized);
}

/**
 * Build a single-hop HTTP 301 canonicalization redirect when a GET/HEAD request hits a
 * non-root public marketing path with trailing slash(es) (e.g. `/pricing/` -> `/pricing`).
 * Preserves query string safely while rejecting protocol-relative (`//evil.com/`) paths
 * and deferring to Clerk when `Authorization` headers or `__clerk*` callback params are present.
 */
export function buildTrailingSlashRedirectResponse(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return null;
  if (request.headers.has("authorization")) return null;

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }

  if (hasClerkQueryParam(url)) return null;

  const rawPathname = url.pathname;
  if (rawPathname.length <= 1 || !rawPathname.endsWith("/") || rawPathname.startsWith("//")) {
    return null;
  }

  const stripped = rawPathname.replace(/\/+$/, "");
  if (!stripped || stripped.startsWith("//")) return null;
  const canonicalPath = stripped.toLowerCase();
  if (canonicalPath === "/" || !PUBLIC_MARKETING_PATHS.has(canonicalPath)) {
    return null;
  }

  const cacheControl =
    hasClerkSessionCookie(request.headers) || url.search.length > 0
      ? "private, no-store"
      : "public, max-age=300";

  return new Response(null, {
    status: 301,
    headers: {
      Location: `${canonicalPath}${url.search}`,
      "Cache-Control": cacheControl,
    },
  });
}

/**
 * Resolve effective request host (preferring first x-forwarded-host, then host, then URL host).
 */
export function resolveRequestHost(reqHeaders: Headers, url: URL): string {
  const raw =
    reqHeaders.get("x-forwarded-host") ||
    reqHeaders.get("host") ||
    url.host ||
    "";
  const first = raw.split(",")[0]?.trim() ?? "";
  return first.split(":")[0]?.toLowerCase() ?? "";
}

/**
 * Determine if the incoming request arrived over HTTPS (checking x-forwarded-proto first).
 */
export function isHttpsRequest(reqHeaders: Headers, url: URL): boolean {
  const proto = (reqHeaders.get("x-forwarded-proto") || "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  return proto === "https" || url.protocol === "https:";
}

function writeHeaders(
  headers: Headers,
  entries: ReadonlyArray<readonly [string, string]>,
) {
  for (const [key, value] of entries) {
    headers.set(key, value);
  }
}

/**
 * Apply security, HSTS, X-Robots-Tag, and private Cache-Control headers to a Response.
 * Safely clones immutable Response objects (e.g. Response.redirect) using `new Headers(res.headers)`
 * so multiple `Set-Cookie` headers are always preserved.
 */
export function applySecurityHeaders(res: Response, request: Request): Response {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    url = new URL("https://mc.hustlelaunch.com/");
  }

  const host = resolveRequestHost(request.headers, url);
  const privateRoute = isPrivatePath(url.pathname);
  const https = isHttpsRequest(request.headers, url);
  const hasAuthCookie = hasClerkSessionCookie(request.headers);
  const hasAuthHeader = request.headers.has("authorization");
  const hasClerkParam = hasClerkQueryParam(url);

  const updates: Array<readonly [string, string]> = [
    ["X-Content-Type-Options", "nosniff"],
    ["X-Frame-Options", "DENY"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ];

  if (!res.headers.has("Content-Security-Policy")) {
    updates.push([
      "Content-Security-Policy",
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    ]);
  }

  if (https) {
    updates.push([
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    ]);
  }

  const shouldNoindex =
    privateRoute || res.status >= 400 || host !== CANONICAL_HOST;
  const existingRobots = res.headers.get("X-Robots-Tag")?.trim() ?? "";
  if (shouldNoindex) {
    updates.push(["X-Robots-Tag", "noindex, nofollow"]);
  } else if (!/\bnoindex\b/i.test(existingRobots)) {
    updates.push(["X-Robots-Tag", "index, follow"]);
  }

  if (
    privateRoute ||
    hasAuthCookie ||
    hasAuthHeader ||
    hasClerkParam ||
    res.headers.has("set-cookie") ||
    res.status === 307 ||
    res.status >= 400
  ) {
    updates.push(["Cache-Control", "private, no-store"]);
  }

  try {
    writeHeaders(res.headers, updates);
    return res;
  } catch {
    // Immutable headers (e.g. Response.redirect): clone via Headers constructor to preserve Set-Cookie
    const clonedHeaders = new Headers(res.headers);
    writeHeaders(clonedHeaders, updates);
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: clonedHeaders,
    });
  }
}

export function buildHealthResponse(method: string): Response {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
  };
  if (method.toUpperCase() === "HEAD") {
    return new Response(null, { status: 200, headers });
  }
  return new Response(
    JSON.stringify({ ok: true, service: "mission-control", version: 1 }),
    { status: 200, headers },
  );
}
