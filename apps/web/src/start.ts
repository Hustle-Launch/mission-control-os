import { clerkMiddleware } from "@clerk/tanstack-react-start/server";
import { createMiddleware, createStart } from "@tanstack/react-start";
import {
  applySecurityHeaders,
  buildHealthResponse,
  buildTrailingSlashRedirectResponse,
  shouldSkipClerkMiddleware,
} from "./server/security-headers";

/**
 * Outer security + robots + cache-control headers middleware.
 * Tags normal responses AND thrown special responses (e.g. Clerk 307 handshakes or 301 canonical redirects).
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
 * Short-circuit GET/HEAD `/api/health` and trailing-slash canonical redirects on public
 * marketing paths (`/pricing/`, `/for-agencies/`, `/use-cases/`, `/use-cases/<slug>/`,
 * `/compare/`, `/compare/<slug>/`, `/docs/`, `/security/`, `/terms/`, `/privacy/`,
 * `/refunds/`) before Clerk middleware runs.
 */
const publicShortCircuitMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    let pathname = "/";
    try {
      pathname = new URL(request.url).pathname.replace(/\/$/, "") || "/";
    } catch {
      return next();
    }
    const isReadMethod = request.method === "GET" || request.method === "HEAD";
    if (isReadMethod && pathname === "/api/health") {
      throw buildHealthResponse(request.method);
    }
    const trailingRedirect = buildTrailingSlashRedirectResponse(request);
    if (trailingRedirect) {
      throw trailingRedirect;
    }
    return next();
  },
);

function hasClerkSecretKey(): boolean {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return Boolean(env?.["CLERK_SECRET_KEY"]?.trim());
}

/**
 * Wrap `clerkMiddleware()` so GET/HEAD requests to public marketing pages (`/`, `/pricing`,
 * `/for-agencies`, `/use-cases`, `/use-cases/<slug>`, `/compare`, `/compare/<slug>`, `/docs`,
 * `/security`, `/terms`, `/privacy`, `/refunds`) without `__clerk*` callback params or
 * `Authorization` headers never incur Clerk 307 handshakes or embed session IDs into public SSR
 * HTML. Fails closed to full `clerkMiddleware()` if the SDK middleware shape changes.
 */
function createConditionalClerkMiddleware() {
  const baseClerk = clerkMiddleware();
  const baseServer = (
    baseClerk as { options?: { server?: (ctx: unknown) => Promise<unknown> } }
  )?.options?.server;

  if (typeof baseServer !== "function") {
    return baseClerk;
  }

  return createMiddleware({ type: "request" }).server(async (ctx) => {
    if (shouldSkipClerkMiddleware(ctx.request)) {
      return ctx.next();
    }
    return baseServer(ctx) as ReturnType<typeof ctx.next>;
  });
}

/**
 * TanStack Start request middleware.
 * Order: security headers -> public short-circuits (/api/health, trailing-slash 301s) -> conditional Clerk session middleware.
 * Guard clerkMiddleware() on CLERK_SECRET_KEY so deployments where only
 * VITE_CLERK_PUBLISHABLE_KEY is configured in Vercel env still SSR 200 OK
 * instead of throwing "Clerk: no secret key provided" on every route.
 */
export const startInstance = createStart(() => ({
  requestMiddleware: hasClerkSecretKey()
    ? [
        securityHeadersMiddleware,
        publicShortCircuitMiddleware,
        createConditionalClerkMiddleware(),
      ]
    : [securityHeadersMiddleware, publicShortCircuitMiddleware],
}));
