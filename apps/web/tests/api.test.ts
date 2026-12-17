import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { handleApi } from "../src/server/api";
import {
  applySecurityHeaders,
  buildTrailingSlashRedirectResponse,
  hasClerkSessionCookie,
  isPrivatePath,
  PUBLIC_MARKETING_PATHS,
  resolveRequestHost,
  shouldSkipClerkMiddleware,
} from "../src/server/security-headers";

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

  test("/pricing and /for-agencies SSR 200 emit index/follow on canonical, noindex on preview, and private/no-store on Clerk cookies", () => {
    for (const path of ["/pricing", "/pricing?plan=pro", "/for-agencies"]) {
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
    }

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

    // Every allowlisted public marketing path must remain strictly disjoint from PRIVATE_PREFIXES
    for (const pubPath of PUBLIC_MARKETING_PATHS) {
      expect(isPrivatePath(pubPath)).toBe(false);
    }

    // Public marketing GET/HEAD bypass Clerk handshake
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/"))).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing"))).toBe(true);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing?plan=pro&utm_source=blog")),
    ).toBe(true);
    expect(
      shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/pricing", { method: "HEAD" })),
    ).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/for-agencies"))).toBe(true);
    expect(shouldSkipClerkMiddleware(new Request("https://mc.hustlelaunch.com/terms"))).toBe(true);

    // Fail-closed: never skip on non-GET/HEAD, Authorization header, Clerk callback params, or private paths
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

    const agenciesSlashHead = buildTrailingSlashRedirectResponse(
      new Request("https://mc.hustlelaunch.com/for-agencies/", { method: "HEAD" }),
    );
    expect(agenciesSlashHead).not.toBeNull();
    expect(agenciesSlashHead!.status).toBe(301);
    expect(agenciesSlashHead!.headers.get("Location")).toBe("/for-agencies");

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
});
