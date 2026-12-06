import { clerkMiddleware } from "@clerk/tanstack-react-start/server";
import { createMiddleware, createStart } from "@tanstack/react-start";
import {
  applySecurityHeaders,
  buildHealthResponse,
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
 * Short-circuit GET/HEAD /api/health before Clerk middleware so uptime monitors
 * never incur Clerk handshake overhead or redirects.
 */
const healthMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    const pathname = new URL(request.url).pathname.replace(/\/$/, "") || "/";
    if (
      pathname === "/api/health" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      throw buildHealthResponse(request.method);
    }
    return next();
  },
);

/**
 * TanStack Start request middleware.
 * Order: security headers -> /api/health short-circuit -> Clerk session middleware.
 */
export const startInstance = createStart(() => ({
  requestMiddleware: [
    securityHeadersMiddleware,
    healthMiddleware,
    clerkMiddleware(),
  ],
}));
