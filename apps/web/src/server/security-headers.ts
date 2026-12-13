/**
 * Pure HTTP security, caching, and crawl-directive headers middleware helpers.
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
    res.headers.has("set-cookie") ||
    res.status === 307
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

/**
 * Single-hop HTTP 302 redirect for `/pricing` and `/pricing/` to `/#pricing`.
 * Strips query params so `/` stays parameter-free and avoids permanent 308 lock-in
 * while still allowing bounded CDN caching (`s-maxage=3600`).
 */
export function buildPricingRedirectResponse(_method?: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/#pricing",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    },
  });
}
