import { describe, expect, test } from "bun:test";
import { handleApi } from "../src/server/api";
import {
  applySecurityHeaders,
  buildPricingRedirectResponse,
  isPrivatePath,
  resolveRequestHost,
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

  test("/pricing 302 redirect emits Location /#pricing, bounded cache, and host-aware X-Robots-Tag", () => {
    const getCanonical = applySecurityHeaders(
      buildPricingRedirectResponse("GET"),
      new Request("https://mc.hustlelaunch.com/pricing?plan=pro&evil=1"),
    );
    expect(getCanonical.status).toBe(302);
    expect(getCanonical.headers.get("Location")).toBe("/#pricing");
    expect(getCanonical.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=3600");
    expect(getCanonical.headers.get("X-Robots-Tag")).toBe("index, follow");
    expect(getCanonical.headers.get("Strict-Transport-Security")).toContain("max-age=31536000");

    const headTrailingSlash = applySecurityHeaders(
      buildPricingRedirectResponse("HEAD"),
      new Request("https://mc.hustlelaunch.com/pricing/", { method: "HEAD" }),
    );
    expect(headTrailingSlash.status).toBe(302);
    expect(headTrailingSlash.headers.get("Location")).toBe("/#pricing");

    const previewHost = applySecurityHeaders(
      buildPricingRedirectResponse("GET"),
      new Request("https://mission-control-os-preview.vercel.app/pricing"),
    );
    expect(previewHost.status).toBe(302);
    expect(previewHost.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    // Route-supplied explicit noindex on canonical host is preserved, while Set-Cookie overrides Cache-Control
    const explicitNoindex = applySecurityHeaders(
      new Response(null, {
        status: 302,
        headers: {
          Location: "/#pricing",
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
});
