import { clerkMiddleware } from "@clerk/tanstack-react-start/server";
import { createMiddleware, createStart } from "@tanstack/react-start";
import {
  applySecurityHeaders,
  buildHealthResponse,
  buildPricingRedirectResponse,
} from "./server/security-headers";

/**
 * Outer security + robots + cache-control headers middleware.
 * Tags normal responses AND thrown special responses (e.g. Clerk 307 handshakes).
 */
const securityHeadersMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    try {
      const result = await next();
      if (result?.response instanceof Response) {
        return {
          ...result,
          response: applySecurityHeaders(result.response, request),
        };
      }
      return result;
    } catch (err) {
      if (err instanceof Response) {
        throw applySecurityHeaders(err, request);
      }
      throw err;
    }
  },
);

/**
 * Short-circuit GET/HEAD `/api/health` and `/pricing` (and `/pricing/`) before Clerk
 * middleware so uptime checks and marketing pricing aliases never incur Clerk handshake
 * overhead, 307 double-redirects, or `Set-Cookie` cache busting.
 */
const publicShortCircuitMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    const pathname = new URL(request.url).pathname.replace(/\/$/, "") || "/";
    const isReadMethod = request.method === "GET" || request.method === "HEAD";
    if (isReadMethod && pathname === "/api/health") {
      throw buildHealthResponse(request.method);
    }
    if (isReadMethod && pathname === "/pricing") {
      throw buildPricingRedirectResponse(request.method);
    }
    return next();
  },
);

function hasClerkSecretKey(): boolean {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return Boolean(env?.["CLERK_SECRET_KEY"]?.trim());
}

/**
 * TanStack Start request middleware.
 * Order: security headers -> public short-circuits (/api/health, /pricing) -> Clerk session middleware.
 * Guard clerkMiddleware() on CLERK_SECRET_KEY so deployments where only
 * VITE_CLERK_PUBLISHABLE_KEY is configured in Vercel env still SSR 200 OK
 * instead of throwing "Clerk: no secret key provided" on every route.
 */
export const startInstance = createStart(() => ({
  requestMiddleware: hasClerkSecretKey()
    ? [securityHeadersMiddleware, publicShortCircuitMiddleware, clerkMiddleware()]
    : [securityHeadersMiddleware, publicShortCircuitMiddleware],
}));
