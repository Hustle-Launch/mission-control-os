import { createFileRoute } from "@tanstack/react-router";
import { handleApi } from "@/server/api";

const FALLBACK_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * Catch-all HTTP surface (health + dev dual-write stubs under TanStack Start + Nitro).
 */
async function apiHandler({ request }: { request: Request }) {
  const url = new URL(request.url);
  const response = await handleApi(request, url.pathname);
  if (response) return response;
  return Response.json(
    {
      ok: false,
      error: { code: "not_found", message: `No handler for ${url.pathname}` },
    },
    { status: 404, headers: FALLBACK_HEADERS },
  );
}

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      GET: apiHandler,
      HEAD: apiHandler,
      POST: apiHandler,
      PUT: apiHandler,
      PATCH: apiHandler,
      DELETE: apiHandler,
      OPTIONS: apiHandler,
    },
  },
});
