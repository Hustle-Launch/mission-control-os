import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { handleApi } from "../src/server/api";
import {
  applySecurityHeaders,
  buildTrailingSlashRedirectResponse,
  hasClerkQueryParam,
  hasClerkSessionCookie,
  isPrivatePath,
  PUBLIC_MARKETING_PATHS,
  resolveRequestHost,
  shouldSkipClerkMiddleware,
} from "../src/server/security-headers";
import { ALL_OG_IMAGE_PATHS } from "../src/lib/seo";
import {
  normalizeBoaConfig,
  type BoaConfig,
} from "../../../scripts/vercel-promote-boa-lib.mjs";

describe("/api/health & fail-closed /api stubs", () => {
  test("GET and HEAD /api/health return 200 and POST returns 405", async () => {
    const getRes = await handleApi(new Request("https://mc.hustlelaunch.com/api/health"), "/api/health");
    expect(getRes).not.toBeNull();
    expect(getRes!.status).toBe(200);
    expect(getRes!.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(getRes!.headers.get("Cache-Control")).toBe("no-store");
    expect(await getRes!.json()).toEqual({ ok: true, service: "mission-control", version: 1 });

    const headRes = await handleApi(
      new Request("https://mc.hustlelaunch.com/api/health", { method: "HEAD" }),
      "/api/health",
    );
    expect(headRes!.status).toBe(200);
    expect(await headRes!.text()).toBe("");

    const postRes = await handleApi(
      new Request("https://mc.hustlelaunch.com/api/health", { method: "POST" }),
      "/api/health",
    );
    expect(postRes!.status).toBe(405);
  });

  test("in-memory stubs fail CLOSED by default and in production", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercelEnv = process.env.VERCEL_ENV;
    const prevAllow = process.env.MC_ALLOW_MEMORY_API;
    try {
      process.env.NODE_ENV = "production";
      delete process.env.VERCEL_ENV;
      delete process.env.MC_ALLOW_MEMORY_API;

      const blocked = await handleApi(
        new Request("https://preview.vercel.app/api/clients/list", { method: "POST" }),
        "/api/clients/list",
      );
      expect(blocked!.status).toBe(501);

      // Even with MC_ALLOW_MEMORY_API=1, Vercel production stays closed
      process.env.VERCEL_ENV = "production";
      process.env.MC_ALLOW_MEMORY_API = "1";
      const prodBlocked = await handleApi(
        new Request("https://mc.hustlelaunch.com/api/clients/list", { method: "POST" }),
        "/api/clients/list",
      );
      expect(prodBlocked!.status).toBe(501);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercelEnv;
      if (prevAllow === undefined) delete process.env.MC_ALLOW_MEMORY_API;
      else process.env.MC_ALLOW_MEMORY_API = prevAllow;
    }
  });
});

describe("security-headers middleware helpers", () => {
  test("isPrivatePath checks segment boundaries accurately", () => {
    expect(isPrivatePath("/app")).toBe(true);
    expect(isPrivatePath("/app/settings")).toBe(true);
    expect(isPrivatePath("/sign-in")).toBe(true);
    expect(isPrivatePath("/sign-in/sso-callback")).toBe(true);
    expect(isPrivatePath("/portal")).toBe(true);
    expect(isPrivatePath("/api/health")).toBe(true);

    expect(isPrivatePath("/")).toBe(false);
    expect(isPrivatePath("/pricing")).toBe(false);
    expect(isPrivatePath("/pricing/")).toBe(false);
    expect(isPrivatePath("/for-agencies")).toBe(false);
    expect(isPrivatePath("/for-agencies/")).toBe(false);
    expect(isPrivatePath("/use-cases")).toBe(false);
    expect(isPrivatePath("/use-cases/local-seo-audits")).toBe(false);
    expect(isPrivatePath("/use-cases/aeo-and-ai-search-audits")).toBe(false);
    expect(isPrivatePath("/use-cases/agency-client-portal")).toBe(false);
    expect(isPrivatePath("/use-cases/dual-agency-and-client-crm")).toBe(false);
    expect(isPrivatePath("/use-cases/social-approvals-and-reporting")).toBe(false);
    expect(isPrivatePath("/use-cases/multi-surface-agency-operations")).toBe(false);
    expect(isPrivatePath("/llms.txt")).toBe(false);
    expect(isPrivatePath("/compare")).toBe(false);
    expect(isPrivatePath("/compare/mission-control-os-vs-screaming-frog-and-semrush")).toBe(false);
    expect(isPrivatePath("/compare/mission-control-os-vs-ahrefs-and-sitebulb")).toBe(false);
    expect(isPrivatePath("/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics")).toBe(
      false,
    );
    expect(isPrivatePath("/compare/mission-control-os-vs-hubspot-and-monday")).toBe(false);
    expect(isPrivatePath("/compare/mission-control-os-vs-buffer-and-clickup")).toBe(false);
    expect(isPrivatePath("/compare/mission-control-os-vs-basecamp-and-looker-studio")).toBe(false);
    expect(isPrivatePath("/docs")).toBe(false);
    expect(isPrivatePath("/security")).toBe(false);
    expect(isPrivatePath("/terms")).toBe(false);
    expect(isPrivatePath("/apple")).toBe(false);
    expect(isPrivatePath("/application-guide")).toBe(false);
  });

  test("resolveRequestHost prefers x-forwarded-host and strips port", () => {
    const h = new Headers({
      "x-forwarded-host": "MC.HustleLaunch.com:443, internal.proxy",
      host: "mission-control-os-zeta.vercel.app",
    });
    expect(resolveRequestHost(h, new URL("https://fallback.example/"))).toBe("mc.hustlelaunch.com");
  });

  test("tags canonical public routes index/follow and non-canonical, private, & 404 routes noindex", () => {
    const canonicalPub = applySecurityHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://mc.hustlelaunch.com/terms"),
    );
    expect(canonicalPub.headers.get("X-Robots-Tag")).toBe("index, follow");
    expect(canonicalPub.headers.get("X-Frame-Options")).toBe("DENY");
    expect(canonicalPub.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(canonicalPub.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
    expect(canonicalPub.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");

    const aliasPub = applySecurityHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://mission-control-os-zeta.vercel.app/"),
    );
    expect(aliasPub.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const priv = applySecurityHeaders(
      new Response("ok", { status: 200 }),
      new Request("https://mc.hustlelaunch.com/app/settings"),
    );
    expect(priv.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(priv.headers.get("Cache-Control")).toBe("private, no-store");

    const notFound = applySecurityHeaders(
      new Response("missing", { status: 404 }),
      new Request("https://mc.hustlelaunch.com/missing-page"),
    );
    expect(notFound.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(notFound.headers.get("Cache-Control")).toBe("private, no-store");

    // 404 under /og/** must never inherit static public cache rules
    const missingOg = applySecurityHeaders(
      new Response("missing", {
        status: 404,
        headers: { "Cache-Control": "public, max-age=86400" },
      }),
      new Request("https://mc.hustlelaunch.com/og/missing.png"),
    );
    expect(missingOg.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(missingOg.headers.get("Cache-Control")).toBe("private, no-store");
  });

  test("safely handles immutable redirect Responses and preserves multiple Set-Cookie headers", () => {
    const immutable = Response.redirect("https://mc.hustlelaunch.com/select-agency", 307);
    const wrapped = applySecurityHeaders(
      immutable,
      new Request("https://mc.hustlelaunch.com/app"),
    );
    expect(wrapped.status).toBe(307);
    expect(wrapped.headers.get("Cache-Control")).toBe("private, no-store");
    expect(wrapped.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const cookieHeaders = new Headers();
    cookieHeaders.append("Set-Cookie", "a=1; Path=/; HttpOnly");
    cookieHeaders.append("Set-Cookie", "b=2; Path=/; HttpOnly");
    const withCookies = applySecurityHeaders(
      new Response("ok", { status: 200, headers: cookieHeaders }),
      new Request("https://mc.hustlelaunch.com/"),
    );
    expect(withCookies.headers.get("Cache-Control")).toBe("private, no-store");
    const rawCookies = withCookies.headers.getSetCookie?.() ?? [];
    expect(rawCookies).toHaveLength(2);
  });

  test("/pricing, /for-agencies, /use-cases*, /compare*, /docs, and /security SSR 200 emit index/follow on canonical, noindex on preview & 404, and private/no-store on Clerk cookies, Authorization, or __clerk* params", () => {
    for (const path of [
      "/",
      "/?seats=18&clients=45",
      "/?seats=18&clients=45&src=compare",
      "/pricing",
      "/pricing?plan=pro",
      "/pricing?seats=12&clients=40",
      "/pricing?seats=12&clients=40&plan=pro&src=pricing_estimator",
      "/for-agencies",
      "/for-agencies?plan=enterprise&seats=35",
      "/for-agencies?plan=enterprise&seats=35&src=for_agencies_onboarding",
      "/for-agencies?seats=12&tools=seo_crawler,dual_crm",
      "/for-agencies?seats=12&tools=seo_crawler%2Cdual_crm&src=for_agencies_stack",
      "/use-cases",
      "/use-cases?goal=seo_aeo",
      "/use-cases?goal=seo_aeo&plan=pro&src=home",
      "/use-cases/local-seo-audits",
      "/use-cases/local-seo-audits?plan=enterprise&seats=25",
      "/use-cases/aeo-and-ai-search-audits",
      "/use-cases/aeo-and-ai-search-audits?plan=pro&seats=10",
      "/use-cases/agency-client-portal",
      "/use-cases/agency-client-portal?seats=30&plan=enterprise&src=home",
      "/use-cases/dual-agency-and-client-crm",
      "/use-cases/social-approvals-and-reporting",
      "/use-cases/multi-surface-agency-operations",
      "/compare",
      "/compare?plan=pro&src=compare",
      "/compare?category=seo_crawlers",
      "/compare?category=seo_crawlers&plan=pro&src=pricing",
      "/compare?seats=12&locations=25",
      "/compare?seats=12&locations=25&category=seo_crawlers&src=compare_roi_worksheet",
      "/compare?seats=12&tools=seo_crawler,dual_crm",
      "/compare?seats=12&tools=seo_crawler%2Cdual_crm&src=compare_stack",
      "/compare/mission-control-os-vs-screaming-frog-and-semrush",
      "/compare/mission-control-os-vs-ahrefs-and-sitebulb",
      "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
      "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12",
      "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12&src=compare_agency_crm_portals",
      "/compare/mission-control-os-vs-hubspot-and-monday",
      "/compare/mission-control-os-vs-buffer-and-clickup",
      "/compare/mission-control-os-vs-asana-and-sprout-social",
      "/compare/mission-control-os-vs-brightlocal-and-whitespark",
      "/compare/mission-control-os-vs-basecamp-and-looker-studio",
      "/docs",
      "/docs?plan=pro&src=docs",
      "/security",
      "/security?plan=pro&src=security",
    ]) {
      const canonical = applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
        new Request(`https://mc.hustlelaunch.com${path}`),
      );
      expect(canonical.status).toBe(200);
      expect(canonical.headers.get("X-Robots-Tag")).toBe("index, follow");
      expect(canonical.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
      expect(canonical.headers.get("Cache-Control") ?? "").not.toContain("s-maxage");

      const preview = applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
        new Request(`https://mission-control-os-preview.vercel.app${path}`),
      );
      expect(preview.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

      // Authenticated visitor carrying Clerk session cookies must NEVER be publicly cached
      const authed = applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=0, s-maxage=60",
          },
        }),
        new Request(`https://mc.hustlelaunch.com${path}`, {
          headers: { cookie: "theme=dark; __session=jwt_token_value" },
        }),
      );
      expect(authed.headers.get("Cache-Control")).toBe("private, no-store");
      expect(authed.headers.get("Cache-Control")).not.toContain("public");
      expect(authed.headers.get("Cache-Control")).not.toContain("s-maxage");

      // Bearer Authorization header must force private, no-store
      const bearer = applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Cache-Control": "public, max-age=60" },
        }),
        new Request(`https://mc.hustlelaunch.com${path}`, {
          headers: { Authorization: "Bearer secret_jwt" },
        }),
      );
      expect(bearer.headers.get("Cache-Control")).toBe("private, no-store");
    }

    // 404 on unknown /use-cases/*, /compare/*, /docs/*, /security/*, and /llms.txt/* paths must emit noindex + private, no-store
    for (const missingPath of [
      "/use-cases/unknown-slug",
      "/compare/unknown-slug",
      "/docs/unknown-slug",
      "/security/unknown-slug",
      "/llms.txt/foo",
    ]) {
      const missingRes = applySecurityHeaders(
        new Response("not found", { status: 404 }),
        new Request(`https://mc.hustlelaunch.com${missingPath}`),
      );
      expect(missingRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(missingRes.headers.get("Cache-Control")).toBe("private, no-store");
    }

    // __clerk* callback query param must force private, no-store even without cookies
    const clerkParam = applySecurityHeaders(
      new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "Cache-Control": "public, max-age=60" },
      }),
      new Request("https://mc.hustlelaunch.com/use-cases?__clerk_ticket=tok_123"),
    );
    expect(clerkParam.headers.get("Cache-Control")).toBe("private, no-store");

    // /docs CLI scenario deep links keep index, follow on canonical, noindex on preview, and private, no-store when authed/cookie/clerk
    const docsScenarioPath = "/docs?mode=cwv&interval=168&maxPages=100&src=docs_cli_builder";
    const docsScenarioCanonical = applySecurityHeaders(
      new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
      new Request(`https://mc.hustlelaunch.com${docsScenarioPath}`),
    );
    expect(docsScenarioCanonical.headers.get("X-Robots-Tag")).toBe("index, follow");
    expect(
      applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
        new Request(`https://mission-control-os-preview.vercel.app${docsScenarioPath}`),
      ).headers.get("X-Robots-Tag"),
    ).toBe("noindex, nofollow");
    expect(
      applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Cache-Control": "public, max-age=60" },
        }),
        new Request(`https://mc.hustlelaunch.com${docsScenarioPath}`, {
          headers: { cookie: "__session=jwt_token_value" },
        }),
      ).headers.get("Cache-Control"),
    ).toBe("private, no-store");
    expect(
      applySecurityHeaders(
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Cache-Control": "public, max-age=60" },
        }),
        new Request(`https://mc.hustlelaunch.com${docsScenarioPath}`, {
          headers: { Authorization: "Bearer secret_jwt" },
        }),
      ).headers.get("Cache-Control"),
    ).toBe("private, no-store");

    // Route-supplied explicit noindex on canonical host is preserved, while Set-Cookie overrides Cache-Control
    const explicitNoindex = applySecurityHeaders(
      new Response("ok", {
        status: 200,
        headers: {
          "X-Robots-Tag": "noindex, follow",
          "Cache-Control": "public, max-age=300",
          "Set-Cookie": "sid=1; Path=/; HttpOnly",
        },
      }),
      new Request("https://mc.hustlelaunch.com/pricing"),
    );
    expect(explicitNoindex.headers.get("X-Robots-Tag")).toBe("noindex, follow");
    expect(explicitNoindex.headers.get("Cache-Control")).toBe("private, no-store");
  });

  test("hasClerkSessionCookie and shouldSkipClerkMiddleware guard public marketing routes fail-closed", () => {
    expect(hasClerkSessionCookie(new Headers())).toBe(false);
    expect(hasClerkSessionCookie(new Headers({ cookie: "prefs=1; foo__session=bar" }))).toBe(false);
    expect(hasClerkSessionCookie(new Headers({ cookie: "__session=abc" }))).toBe(true);
    expect(hasClerkSessionCookie(new Headers({ cookie: "a=1; __client_uat_prod=17000" }))).toBe(true);
    expect(hasClerkSessionCookie(new Headers({ cookie: "__clerk_db_jwt=dev_tok" }))).toBe(true);
    expect(hasClerkSessionCookie(new Headers({ cookie: "__refresh_prod=tok" }))).toBe(true);
    expect(hasClerkSessionCookie(new Headers({ cookie: "__clerk_handshake=hs" }))).toBe(true);
    expect(hasClerkSessionCookie(new Headers({ cookie: "__clerk_handshake_nonce=n" }))).toBe(true);
    expect(hasClerkQueryParam(new URL("https://mc.hustlelaunch.com/use-cases?__clerk_ticket=t"))).toBe(
      true,
    );
    expect(hasClerkQueryParam(new URL("https://mc.hustlelaunch.com/use-cases?plan=pro"))).toBe(
      false,
    );

    // Every allowlisted public marketing path must remain strictly disjoint from PRIVATE_PREFIXES
    expect(PUBLIC_MARKETING_PATHS.size).toBe(24);
    for (const pubPath of PUBLIC_MARKETING_PATHS) {
      expect(isPrivatePath(pubPath)).toBe(false);
    }

    // Public marketing GET/HEAD bypass Clerk handshake (including all /use-cases* routes)
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/"))).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing"))).toBe(true);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing?plan=pro&utm_source=blog")),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/pricing?seats=12&clients=40"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/pricing?seats=12&clients=40&plan=pro&src=pricing_estimator",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/pricing?seats=12&clients=40&__clerk_ticket=tok_123"),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/pricing?seats=12&clients=40", { method: "POST" }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/pricing?seats=12&clients=40", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing", { method: "HEAD" })),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?seats=12&locations=25"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?seats=12&locations=25", { method: "HEAD" }),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare?seats=12&locations=25&category=seo_crawlers&src=compare_roi_worksheet",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare?seats=12&locations=25&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?seats=12&locations=25", {
          method: "POST",
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?seats=12&locations=25", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/for-agencies"))).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler,dual_crm"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler%2Cdual_crm&src=for_agencies_stack",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler,dual_crm&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler,dual_crm", {
          method: "POST",
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler,dual_crm", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?seats=12&tools=seo_crawler%2Cdual_crm"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/agency-client-portal?seats=30&plan=enterprise&src=home",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/agency-client-portal?seats=30&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/use-cases"))).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases?goal=seo_aeo"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases?goal=seo_aeo&plan=pro&src=for_agencies"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases?goal=seo_aeo&__clerk_ticket=tok_123"),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases?goal=seo_aeo", { method: "POST" }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases?goal=seo_aeo", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/use-cases/local-seo-audits")),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/use-cases/agency-client-portal")),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/dual-agency-and-client-crm"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/social-approvals-and-reporting", {
          method: "HEAD",
        }),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/multi-surface-agency-operations", {
          method: "HEAD",
        }),
      ),
    ).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/compare"))).toBe(
      true,
    );
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?plan=pro&src=compare"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?category=seo_crawlers"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-screaming-frog-and-semrush",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-ahrefs-and-sitebulb"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-brightlocal-and-whitespark",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-hubspot-and-monday"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-buffer-and-clickup", {
          method: "HEAD",
        }),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-asana-and-sprout-social",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-basecamp-and-looker-studio",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/docs"))).toBe(true);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/docs", { method: "HEAD" })),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100&src=docs_cli_builder",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100", {
          method: "POST",
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100", {
          headers: { Authorization: "Bearer token" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100&__clerk_ticket=tok",
        ),
      ),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/security"))).toBe(
      true,
    );
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/security", { method: "HEAD" }),
      ),
    ).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/terms"))).toBe(true);

    // Unknown /use-cases/*, /compare/*, /docs/*, /security/* slugs and /og/* stay fail-closed
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/use-cases/unknown-slug")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/compare/unknown-slug")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/docs/unknown-slug")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/security/unknown-slug")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/docs", { method: "POST" }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/security", {
          headers: { Authorization: "Bearer token" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/docs?__clerk_ticket=tok"),
      ),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/og/docs.png"))).toBe(
      false,
    );
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/og/security.png")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare", { method: "POST" }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare", {
          headers: { Authorization: "Bearer token" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/compare?__clerk_ticket=tok"),
      ),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/og/home.png"))).toBe(
      false,
    );
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/llms.txt"))).toBe(
      false,
    );
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/llms.txt/"))).toBe(
      false,
    );

    // Fail-closed: never skip on non-GET/HEAD, Authorization header, Clerk callback params, or private paths
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/security?tab=tenant_scope&actor=client_portal_verified&seats=12",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/security?tab=tenant_scope&actor=client_portal_verified&seats=12",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/docs?mode=cwv&steps=clerk_seats,mc_agent_host&seats=12",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler&steps=clerk_seats,portal_roster",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=35&src=for_agencies_onboarding",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=35&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12",
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12&src=compare_agency_crm_portals",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12",
          { method: "POST" },
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12",
          { headers: { Authorization: "Bearer secret" } },
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing", { method: "POST" })),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/pricing", {
          headers: { Authorization: "Bearer token" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45", { method: "HEAD" }),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45&__clerk_ticket=tok_123"),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45", { method: "POST" }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/local-seo-audits?plan=enterprise&seats=25"),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits?plan=pro&seats=10&src=use_case_aeo_preview",
          { method: "HEAD" },
        ),
      ),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/local-seo-audits?plan=enterprise&seats=25&__clerk_ticket=tok_123",
        ),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/local-seo-audits?plan=enterprise&seats=25", {
          method: "POST",
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(
        new Request("https://mc.hustlelaunch.com/use-cases/local-seo-audits?plan=enterprise&seats=25", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/?__clerk_handshake=abc")),
    ).toBe(false);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing?__clerk_ticket=tok")),
    ).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/app"))).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/sign-up?plan=pro"))).toBe(
      false,
    );
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/portal"))).toBe(false);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/api/health"))).toBe(false);
  });

  test("buildTrailingSlashRedirectResponse emits safe 301 canonical redirects and blocks open redirects", () => {
    const pricingSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/pricing/?plan=pro"),
    );
    expect(pricingSlash).not.toBeNull();
    expect(pricingSlash!.status).toBe(301);
    expect(pricingSlash!.headers.get("Location")).toBe("/pricing?plan=pro");
    expect(pricingSlash!.headers.get("Cache-Control")).toBe("private, no-store");

    const pricingScenarioSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/pricing/?seats=12&clients=40"),
    );
    expect(pricingScenarioSlash).not.toBeNull();
    expect(pricingScenarioSlash!.status).toBe(301);
    expect(pricingScenarioSlash!.headers.get("Location")).toBe("/pricing?seats=12&clients=40");
    expect(pricingScenarioSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/pricing/?seats=12&clients=40&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/pricing/?seats=12&clients=40"),
      ),
    ).toBeNull();

    const compareCategorySlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/?category=seo_crawlers"),
    );
    expect(compareCategorySlash).not.toBeNull();
    expect(compareCategorySlash!.status).toBe(301);
    expect(compareCategorySlash!.headers.get("Location")).toBe("/compare?category=seo_crawlers");
    expect(compareCategorySlash!.headers.get("Cache-Control")).toBe("private, no-store");

    const compareScenarioSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/?seats=12&locations=25"),
    );
    expect(compareScenarioSlash).not.toBeNull();
    expect(compareScenarioSlash!.status).toBe(301);
    expect(compareScenarioSlash!.headers.get("Location")).toBe("/compare?seats=12&locations=25");
    expect(compareScenarioSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/compare/?seats=12&locations=25&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/compare/?seats=12&locations=25", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/compare/?seats=12&locations=25", {
          method: "POST",
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/compare/?seats=12&locations=25"),
      ),
    ).toBeNull();

    const useCasesGoalSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/?goal=seo_aeo"),
    );
    expect(useCasesGoalSlash).not.toBeNull();
    expect(useCasesGoalSlash!.status).toBe(301);
    expect(useCasesGoalSlash!.headers.get("Location")).toBe("/use-cases?goal=seo_aeo");
    expect(useCasesGoalSlash!.headers.get("Cache-Control")).toBe("private, no-store");

    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/use-cases/?goal=seo_aeo&__clerk_ticket=secret_tok"),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/use-cases/?goal=seo_aeo"),
      ),
    ).toBeNull();

    const agenciesSlashHead = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/for-agencies/", { method: "HEAD" }),
    );
    expect(agenciesSlashHead).not.toBeNull();
    expect(agenciesSlashHead!.status).toBe(301);
    expect(agenciesSlashHead!.headers.get("Location")).toBe("/for-agencies");
    expect(agenciesSlashHead!.headers.get("Cache-Control")).toBe("public, max-age=300");

    const agenciesTimelineSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/for-agencies/?plan=enterprise&seats=35"),
    );
    expect(agenciesTimelineSlash).not.toBeNull();
    expect(agenciesTimelineSlash!.status).toBe(301);
    expect(agenciesTimelineSlash!.headers.get("Location")).toBe(
      "/for-agencies?plan=enterprise&seats=35",
    );
    expect(agenciesTimelineSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies/?plan=enterprise&seats=35&__clerk_ticket=tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?plan=enterprise&seats=35", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?plan=enterprise&seats=35", {
          method: "POST",
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/for-agencies/?plan=enterprise&seats=35"),
      ),
    ).toBeNull();

    const compareDetailSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/?plan=pro&seats=12",
      ),
    );
    expect(compareDetailSlash).not.toBeNull();
    expect(compareDetailSlash!.status).toBe(301);
    expect(compareDetailSlash!.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=pro&seats=12",
    );
    expect(compareDetailSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/?plan=pro&seats=12&__clerk_ticket=tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/?plan=pro&seats=12",
          { headers: { Authorization: "Bearer secret" } },
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/?plan=pro&seats=12",
          { method: "POST" },
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com//evil.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/?plan=pro&seats=12",
        ),
      ),
    ).toBeNull();

    const useCaseDetailSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/use-cases/local-seo-audits/?plan=enterprise&seats=25",
      ),
    );
    expect(useCaseDetailSlash).not.toBeNull();
    expect(useCaseDetailSlash!.status).toBe(301);
    expect(useCaseDetailSlash!.headers.get("Location")).toBe(
      "/use-cases/local-seo-audits?plan=enterprise&seats=25",
    );
    expect(useCaseDetailSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/local-seo-audits/?plan=enterprise&seats=25&__clerk_ticket=tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/?seats=18&clients=45"),
      ),
    ).toBeNull();

    const agenciesStackSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/for-agencies/?seats=12&tools=seo_crawler,dual_crm"),
    );
    expect(agenciesStackSlash).not.toBeNull();
    expect(agenciesStackSlash!.status).toBe(301);
    expect(agenciesStackSlash!.headers.get("Location")).toBe(
      "/for-agencies?seats=12&tools=seo_crawler,dual_crm",
    );
    expect(agenciesStackSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies/?seats=12&tools=seo_crawler%2Cdual_crm&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?seats=12&tools=seo_crawler,dual_crm", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?seats=12&tools=seo_crawler,dual_crm", {
          method: "POST",
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/for-agencies/?seats=12&tools=seo_crawler"),
      ),
    ).toBeNull();

    const compareToolsSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/?seats=12&tools=seo_crawler%2Cdual_crm"),
    );
    expect(compareToolsSlash).not.toBeNull();
    expect(compareToolsSlash!.status).toBe(301);
    expect(compareToolsSlash!.headers.get("Location")).toBe(
      "/compare?seats=12&tools=seo_crawler%2Cdual_crm",
    );
    expect(compareToolsSlash!.headers.get("Cache-Control")).toBe("private, no-store");

    const portalUseCaseSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/agency-client-portal/?seats=30"),
    );
    expect(portalUseCaseSlash).not.toBeNull();
    expect(portalUseCaseSlash!.status).toBe(301);
    expect(portalUseCaseSlash!.headers.get("Location")).toBe(
      "/use-cases/agency-client-portal?seats=30",
    );
    expect(portalUseCaseSlash!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/use-cases/agency-client-portal/?seats=30&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();

    const compareCleanSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/"),
    );
    expect(compareCleanSlash?.status).toBe(301);
    expect(compareCleanSlash?.headers.get("Location")).toBe("/compare");
    expect(compareCleanSlash?.headers.get("Cache-Control")).toBe("public, max-age=300");

    const compareQueryReq = new Request("https://mc.hustlelaunch.com/compare/?plan=pro&src=compare");
    const compareQuerySlash = buildTrailingSlashRedirectResponse(compareQueryReq);
    expect(compareQuerySlash?.status).toBe(301);
    expect(compareQuerySlash?.headers.get("Location")).toBe("/compare?plan=pro&src=compare");
    expect(compareQuerySlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      applySecurityHeaders(compareQuerySlash!, compareQueryReq).headers.get("Cache-Control"),
    ).toBe("private, no-store");

    const compareCookieReq = new Request("https://mc.hustlelaunch.com/compare/", {
      headers: { cookie: "__session=jwt_tok" },
    });
    const compareCookieSlash = buildTrailingSlashRedirectResponse(compareCookieReq);
    expect(compareCookieSlash?.status).toBe(301);
    expect(compareCookieSlash?.headers.get("Location")).toBe("/compare");
    expect(compareCookieSlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      applySecurityHeaders(compareCookieSlash!, compareCookieReq).headers.get("Cache-Control"),
    ).toBe("private, no-store");

    const compareMultiSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare///"),
    );
    expect(compareMultiSlash?.status).toBe(301);
    expect(compareMultiSlash?.headers.get("Location")).toBe("/compare");

    const compareSeoMixed = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/COMPARE/Mission-Control-OS-vs-Screaming-Frog-and-Semrush/",
      ),
    );
    expect(compareSeoMixed?.status).toBe(301);
    expect(compareSeoMixed?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-screaming-frog-and-semrush",
    );

    const compareCrmSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics/",
      ),
    );
    expect(compareCrmSlash?.status).toBe(301);
    expect(compareCrmSlash?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
    );

    const compareSocialSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-buffer-and-clickup/"),
    );
    expect(compareSocialSlash?.status).toBe(301);
    expect(compareSocialSlash?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-buffer-and-clickup",
    );

    const compareAhrefsSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-ahrefs-and-sitebulb/"),
    );
    expect(compareAhrefsSlash?.status).toBe(301);
    expect(compareAhrefsSlash?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-ahrefs-and-sitebulb",
    );

    const compareHubspotSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/compare/mission-control-os-vs-hubspot-and-monday/"),
    );
    expect(compareHubspotSlash?.status).toBe(301);
    expect(compareHubspotSlash?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-hubspot-and-monday",
    );

    const compareBasecampMixed = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/COMPARE/Mission-Control-OS-vs-Basecamp-and-Looker-Studio/",
      ),
    );
    expect(compareBasecampMixed?.status).toBe(301);
    expect(compareBasecampMixed?.headers.get("Location")).toBe(
      "/compare/mission-control-os-vs-basecamp-and-looker-studio",
    );

    for (const legalPath of ["/docs", "/security", "/terms", "/privacy", "/refunds"] as const) {
      const legalSlash = buildTrailingSlashRedirectResponse(
        new Request(`https://mc.hustlelaunch.com${legalPath}/`),
      );
      expect(legalSlash?.status).toBe(301);
      expect(legalSlash?.headers.get("Location")).toBe(legalPath);
      expect(legalSlash?.headers.get("Cache-Control")).toBe("public, max-age=300");
    }

    const docsUpperSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/DOCS/?plan=pro"),
    );
    expect(docsUpperSlash?.status).toBe(301);
    expect(docsUpperSlash?.headers.get("Location")).toBe("/docs?plan=pro");
    expect(docsUpperSlash?.headers.get("Cache-Control")).toBe("private, no-store");

    const docsCliScenarioSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/docs/?mode=cwv&interval=168&maxPages=100"),
    );
    expect(docsCliScenarioSlash?.status).toBe(301);
    expect(docsCliScenarioSlash?.headers.get("Location")).toBe(
      "/docs?mode=cwv&interval=168&maxPages=100",
    );
    expect(docsCliScenarioSlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/docs/?mode=cwv&interval=168&maxPages=100&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/docs/?mode=cwv&interval=168&maxPages=100", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/docs/?mode=cwv&interval=168&maxPages=100", {
          method: "POST",
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/docs/?mode=cwv&interval=168&maxPages=100"),
      ),
    ).toBeNull();

    const securityCookieSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/security///", {
        headers: { cookie: "__session=jwt_tok" },
      }),
    );
    expect(securityCookieSlash?.status).toBe(301);
    expect(securityCookieSlash?.headers.get("Location")).toBe("/security");
    expect(securityCookieSlash?.headers.get("Cache-Control")).toBe("private, no-store");

    const securityScenarioSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/security/?tab=tenant_scope&actor=client_portal_verified&seats=12",
      ),
    );
    expect(securityScenarioSlash?.status).toBe(301);
    expect(securityScenarioSlash?.headers.get("Location")).toBe(
      "/security?tab=tenant_scope&actor=client_portal_verified&seats=12",
    );
    expect(securityScenarioSlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/security/?tab=tenant_scope&actor=client_portal_verified&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/security/?tab=tenant_scope&actor=client_portal_verified",
          { headers: { Authorization: "Bearer secret" } },
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/security/?tab=tenant_scope&actor=client_portal_verified",
          { method: "POST" },
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com//evil.com/security/?tab=tenant_scope&actor=client_portal_verified",
        ),
      ),
    ).toBeNull();

    const docsChecklistSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/docs/?steps=clerk_seats,mc_agent_host&seats=12&mode=cwv",
      ),
    );
    expect(docsChecklistSlash?.status).toBe(301);
    expect(docsChecklistSlash?.headers.get("Location")).toBe(
      "/docs?steps=clerk_seats,mc_agent_host&seats=12&mode=cwv",
    );
    expect(docsChecklistSlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/docs/?steps=clerk_seats,mc_agent_host&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();

    const forAgenciesChecklistSlash = buildTrailingSlashRedirectResponse(
      new Request(
        "https://mc.hustlelaunch.com/for-agencies/?seats=12&tools=seo_crawler&steps=clerk_seats,portal_roster",
      ),
    );
    expect(forAgenciesChecklistSlash?.status).toBe(301);
    expect(forAgenciesChecklistSlash?.headers.get("Location")).toBe(
      "/for-agencies?seats=12&tools=seo_crawler&steps=clerk_seats,portal_roster",
    );
    expect(forAgenciesChecklistSlash?.headers.get("Cache-Control")).toBe("private, no-store");
    expect(
      buildTrailingSlashRedirectResponse(
        new Request(
          "https://mc.hustlelaunch.com/for-agencies/?seats=12&steps=clerk_seats&__clerk_ticket=secret_tok",
        ),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?seats=12&steps=clerk_seats", {
          headers: { Authorization: "Bearer secret" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/for-agencies/?seats=12&steps=clerk_seats", {
          method: "POST",
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com//evil.com/for-agencies/?seats=12&steps=clerk_seats"),
      ),
    ).toBeNull();

    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/docs/unknown-slug/"),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/security/unknown-slug/"),
      ),
    ).toBeNull();

    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/compare/unknown-slug/"),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/compare/?__clerk_ticket=secret_tok"),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/compare/", {
          headers: { Authorization: "Bearer tok" },
        }),
      ),
    ).toBeNull();

    const useCasesMultiSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases///"),
    );
    expect(useCasesMultiSlash?.status).toBe(301);
    expect(useCasesMultiSlash?.headers.get("Location")).toBe("/use-cases");

    const useCaseDetailMixedCase = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/USE-CASES/Local-SEO-Audits/"),
    );
    expect(useCaseDetailMixedCase?.status).toBe(301);
    expect(useCaseDetailMixedCase?.headers.get("Location")).toBe("/use-cases/local-seo-audits");

    const useCasePortalSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/agency-client-portal/"),
    );
    expect(useCasePortalSlash?.status).toBe(301);
    expect(useCasePortalSlash?.headers.get("Location")).toBe("/use-cases/agency-client-portal");

    const useCaseSocialSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/social-approvals-and-reporting/"),
    );
    expect(useCaseSocialSlash?.status).toBe(301);
    expect(useCaseSocialSlash?.headers.get("Location")).toBe(
      "/use-cases/social-approvals-and-reporting",
    );

    const useCaseAeoSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits/"),
    );
    expect(useCaseAeoSlash?.status).toBe(301);
    expect(useCaseAeoSlash?.headers.get("Location")).toBe("/use-cases/aeo-and-ai-search-audits");

    const useCaseDualCrmSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/USE-CASES/Dual-Agency-and-Client-CRM/"),
    );
    expect(useCaseDualCrmSlash?.status).toBe(301);
    expect(useCaseDualCrmSlash?.headers.get("Location")).toBe(
      "/use-cases/dual-agency-and-client-crm",
    );

    const useCaseMultiSurfaceSlash = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/use-cases/multi-surface-agency-operations/"),
    );
    expect(useCaseMultiSurfaceSlash?.status).toBe(301);
    expect(useCaseMultiSurfaceSlash?.headers.get("Location")).toBe(
      "/use-cases/multi-surface-agency-operations",
    );

    expect(
      buildTrailingSlashRedirectResponse(new Request("https://mc.hustlelaunch.com/llms.txt/")),
    ).toBeNull();

    // Fail-closed: never emit publicly cached 301 echoing Clerk callback tokens or Authorization headers
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/use-cases/?__clerk_ticket=secret_tok"),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/use-cases/", {
          headers: { Authorization: "Bearer tok" },
        }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/use-cases/does-not-exist/"),
      ),
    ).toBeNull();

    expect(buildTrailingSlashRedirectResponse(new Request("https://mc.hustlelaunch.com/"))).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(new Request("https://mc.hustlelaunch.com/pricing")),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(new Request("https://mc.hustlelaunch.com/app/")),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(
        new Request("https://mc.hustlelaunch.com/pricing/", { method: "POST" }),
      ),
    ).toBeNull();
    expect(
      buildTrailingSlashRedirectResponse(new Request("https://mc.hustlelaunch.com//evil.com/")),
    ).toBeNull();
  });

  test("start.ts preserves /api/health short-circuit and drops legacy /pricing 302 redirect", () => {
    const startSrc = readFileSync(new URL("../src/start.ts", import.meta.url), "utf8");
    expect(startSrc).toContain('pathname === "/api/health"');
    expect(startSrc).toContain("buildTrailingSlashRedirectResponse");
    expect(startSrc).toContain("shouldSkipClerkMiddleware");
    expect(startSrc).not.toContain("buildPricingRedirectResponse");
  });

  test("normalizeBoaConfig injects nosniff rule, enforces continue: true on Nitro header rules, and exact-anchors /og/*.png & /llms.txt idempotently", () => {
    const ogFilenames = ALL_OG_IMAGE_PATHS.map((p) => p.replace(/^\/og\//, ""));
    const sample: BoaConfig = {
      version: 3,
      routes: [
        {
          src: "/og/(.*)",
          headers: {
            "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
            "x-content-type-options": "nosniff",
          },
        },
        {
          src: "/llms.txt",
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
            "x-content-type-options": "nosniff",
          },
        },
        { handle: "filesystem" },
        { src: "/(.*)", dest: "/__server" },
      ],
    };

    const first = normalizeBoaConfig(sample, { ogFiles: ogFilenames });
    expect(first.changed).toBe(true);
    expect(first.injectedSecurityRule).toBe(true);
    expect(first.normalizedHeaderRules).toBe(2);
    expect(first.config.routes[0]).toMatchObject({
      src: "/(.*)",
      continue: true,
      headers: { "X-Content-Type-Options": "nosniff" },
    });
    expect(first.config.routes[1]).toMatchObject({
      caseSensitive: true,
      methods: ["GET", "HEAD"],
      continue: true,
    });
    const ogRe = new RegExp(first.config.routes[1]!.src!);
    expect(ALL_OG_IMAGE_PATHS).toHaveLength(24);
    for (const ogPath of ALL_OG_IMAGE_PATHS) {
      expect(ogRe.test(ogPath)).toBe(true);
    }
    expect(ogRe.test("/og/compare-brightlocal-whitespark.png")).toBe(true);
    expect(ogRe.test("/og/compare-asana-sprout.png")).toBe(true);
    expect(ogRe.test("/og/docs.png")).toBe(true);
    expect(ogRe.test("/og/security.png")).toBe(true);
    expect(ogRe.test("/og/missing.png")).toBe(false);
    expect(ogRe.test("/OG/home.png")).toBe(false);
    expect(ogRe.test("/og/HOME.PNG")).toBe(false);
    expect(ogRe.test("/og/home.png/")).toBe(false);
    expect(ogRe.test("/foo/og/home.png")).toBe(false);
    expect(ogRe.test("/og/home.svg")).toBe(false);

    // Fallback pattern when ogFiles is omitted or contains only invalid entries
    const fallbackRes = normalizeBoaConfig(sample);
    const fallbackOgRe = new RegExp(fallbackRes.config.routes[1]!.src!);
    expect(fallbackRes.config.routes[1]).toMatchObject({
      src: "^/og/[a-z0-9][a-z0-9-]*\\.png$",
      caseSensitive: true,
      methods: ["GET", "HEAD"],
      continue: true,
    });
    expect(fallbackOgRe.test("/og/home.png")).toBe(true);
    expect(fallbackOgRe.test("/OG/home.png")).toBe(false);
    expect(fallbackOgRe.test("/og/home.svg")).toBe(false);
    expect(fallbackOgRe.test("/foo/og/home.png")).toBe(false);

    const emptyFilteredRes = normalizeBoaConfig(sample, { ogFiles: ["../evil.png", "bad.svg"] });
    expect(emptyFilteredRes.config.routes[1]!.src).toBe("^/og/[a-z0-9][a-z0-9-]*\\.png$");

    expect(first.config.routes[2]).toMatchObject({
      src: "^/llms\\.txt$",
      caseSensitive: true,
      methods: ["GET", "HEAD"],
      continue: true,
    });
    expect(first.config.routes[3]).toEqual({ handle: "filesystem" });

    // Case-sensitive exact PCRE regex matches /llms.txt ONLY
    const llmsRe = new RegExp(first.config.routes[2]!.src!);
    expect(llmsRe.test("/llms.txt")).toBe(true);
    expect(llmsRe.test("/llms-txt")).toBe(false);
    expect(llmsRe.test("/llms_txt")).toBe(false);
    expect(llmsRe.test("/llms.txt/")).toBe(false);
    expect(llmsRe.test("/llms.txt/foo")).toBe(false);
    expect(llmsRe.test("/foo/llms.txt")).toBe(false);
    expect(llmsRe.test("/LLMS.TXT")).toBe(false);

    // Idempotent second run
    const second = normalizeBoaConfig(first.config, { ogFiles: ogFilenames });
    expect(second.changed).toBe(false);
    expect(second.injectedSecurityRule).toBe(false);
    expect(second.normalizedHeaderRules).toBe(0);

    // Even if security rule and continue:true were already set, a newly appended literal static rule still gets exact-anchored
    const withNewRules = {
      ...first.config,
      routes: [
        ...first.config.routes,
        { src: "/brand/(.*)", headers: { "cache-control": "public, max-age=604800" } },
        {
          src: "/robots.txt",
          continue: true,
          headers: { "cache-control": "public, max-age=3600" },
        },
      ],
    };
    const third = normalizeBoaConfig(withNewRules);
    expect(third.changed).toBe(true);
    expect(third.injectedSecurityRule).toBe(false);
    expect(third.normalizedHeaderRules).toBe(2);
    expect(third.config.routes[third.config.routes.length - 2]).toMatchObject({
      src: "/brand/(.*)",
      continue: true,
    });
    expect(third.config.routes[third.config.routes.length - 1]).toMatchObject({
      src: "^/robots\\.txt$",
      caseSensitive: true,
      methods: ["GET", "HEAD"],
      continue: true,
    });
  });
});
