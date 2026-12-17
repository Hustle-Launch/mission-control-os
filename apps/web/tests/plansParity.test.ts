import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  computeAuthoritativeSeats,
  DEFAULT_FREE_SEATS,
  isPlanId,
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  resolvePlanSeats,
} from "../convex/lib/plans";
import { PLANS as BILLING_PLANS } from "../convex/billing";
import {
  FALLBACK_PLAN_META,
  getEffectiveSeatLimit,
  getPlanDisplayMeta,
} from "../src/lib/billing-ui";
import {
  COMPARISON_ROWS,
  CRAWLER_CHECK_GROUPS,
  FOR_AGENCIES_FAQS,
  LANDING_FAQS,
  PRICING_FAQS,
  STACK_REPLACEMENTS,
} from "../src/lib/marketing-content";
import {
  buildForAgenciesJsonLd,
  buildLandingJsonLd,
  buildPricingJsonLd,
  normalizeCanonicalPath,
  publicPageHead,
} from "../src/lib/seo";
import { handleApi } from "../src/server/api";
import {
  buildAuthPath,
  buildPathWithPlan,
  loadPlanIntent,
  normalizeAuthNext,
  reconcilePlanIntentSession,
  savePlanIntent,
  validatePlanSearch,
  validateSettingsSearch,
  validateStrictPlanSearch,
} from "../src/lib/plan-intent";

describe("Canonical plan pricing parity ($99 / $299 / $699)", () => {
  test("SSOT catalog matches locked schedule and labels", () => {
    expect(PLAN_ORDER).toEqual(["starter", "pro", "enterprise"]);
    expect(DEFAULT_FREE_SEATS).toBe(3);
    expect(PLANS.starter).toMatchObject({
      id: "starter",
      label: "Starter",
      priceMonthly: 99,
      seats: 3,
      featured: false,
    });
    expect(PLANS.pro).toMatchObject({
      id: "pro",
      label: "Agency Pro",
      priceMonthly: 299,
      seats: 15,
      featured: true,
    });
    expect(PLANS.enterprise).toMatchObject({
      id: "enterprise",
      label: "Enterprise",
      priceMonthly: 699,
      seats: 100,
      featured: false,
    });
  });

  test("billing.ts, billing-ui.ts, landing JSON-LD, and /api/billing/mine dev stub stay in lockstep with plans.ts", async () => {
    expect(BILLING_PLANS).toEqual(PLANS);
    expect(FALLBACK_PLAN_META).toEqual(PLANS);
    for (const id of PLAN_ORDER) {
      expect(getPlanDisplayMeta(null, id)).toMatchObject({
        label: PLANS[id].label,
        priceMonthly: PLANS[id].priceMonthly,
        seats: PLANS[id].seats,
        summary: PLANS[id].summary,
        featured: PLANS[id].featured,
      });
    }

    // Landing, Pricing, and For-Agencies JSON-LD SoftwareApplication.offers + FAQPage parity + XSS-safe `<` escaping
    type JsonLdGraphNode = {
      "@type": string;
      "@id"?: string;
      url?: string;
      hasPart?: { "@id": string };
      isPartOf?: { "@id": string };
      breadcrumb?: { "@id": string };
      itemListElement?: Array<{ position: number; name: string; item: string }>;
      mainEntity?: Array<{ "@type": string; name: string; acceptedAnswer: { "@type": string; text: string } }>;
      offers?: Array<{
        name: string;
        price: number;
        priceCurrency: string;
        availability: string;
        url: string;
        priceSpecification: {
          price: number;
          priceCurrency: string;
          billingDuration: number;
          unitCode: string;
          referenceQuantity: {
            "@type": string;
            value: number;
            unitCode: string;
          };
        };
      }>;
    };

    const pageConfigs = [
      {
        path: "/",
        canonicalUrl: "https://mc.hustlelaunch.com/",
        jsonLd: buildLandingJsonLd(),
        faqs: LANDING_FAQS,
        hasBreadcrumb: false,
      },
      {
        path: "/pricing",
        canonicalUrl: "https://mc.hustlelaunch.com/pricing",
        jsonLd: buildPricingJsonLd(),
        faqs: PRICING_FAQS,
        hasBreadcrumb: true,
      },
      {
        path: "/for-agencies",
        canonicalUrl: "https://mc.hustlelaunch.com/for-agencies",
        jsonLd: buildForAgenciesJsonLd(),
        faqs: FOR_AGENCIES_FAQS,
        hasBreadcrumb: true,
      },
    ] as const;

    const seenQuestions = new Set<string>();
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;

    for (const cfg of pageConfigs) {
      const graph = (cfg.jsonLd as { "@graph": JsonLdGraphNode[] })["@graph"];
      const software = graph.find((n) => n["@type"] === "SoftwareApplication");
      expect(software?.["@id"]).toBe("https://mc.hustlelaunch.com/#software");
      expect(software?.url).toBe("https://mc.hustlelaunch.com/");
      expect(software?.offers).toHaveLength(3);
      expect(software?.offers?.map((o) => o.price)).toEqual([99, 299, 699]);
      for (let i = 0; i < PLAN_ORDER.length; i++) {
        const plan = PLANS[PLAN_ORDER[i]!];
        const offer = software!.offers![i]!;
        expect(offer.name).toBe(`${plan.label} (${plan.seats} seats)`);
        expect(offer.price).toBe(plan.priceMonthly);
        expect(offer.priceCurrency).toBe("USD");
        expect(offer.availability).toBe("https://schema.org/InStock");
        expect(offer.url).toBe("https://mc.hustlelaunch.com/pricing");
        expect(offer.priceSpecification).toEqual({
          "@type": "UnitPriceSpecification",
          price: plan.priceMonthly,
          priceCurrency: "USD",
          billingDuration: 1,
          unitCode: "MON",
          referenceQuantity: {
            "@type": "QuantitativeValue",
            value: 1,
            unitCode: "MON",
          },
        });
      }

      const webPage = graph.find((n) => n["@type"] === "WebPage");
      const faqPage = graph.find((n) => n["@type"] === "FAQPage");
      expect(webPage?.["@id"]).toBe(`${cfg.canonicalUrl}#webpage`);
      expect(webPage?.hasPart?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
      expect(faqPage?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
      expect(faqPage?.isPartOf?.["@id"]).toBe(`${cfg.canonicalUrl}#webpage`);
      expect(faqPage?.mainEntity).toHaveLength(cfg.faqs.length);

      for (let i = 0; i < cfg.faqs.length; i++) {
        const expectedFaq = cfg.faqs[i]!;
        const actualFaq = faqPage!.mainEntity![i]!;
        expect(actualFaq.name).toBe(expectedFaq.question);
        expect(actualFaq.acceptedAnswer.text).toBe(expectedFaq.answer);
        expect(seenQuestions.has(expectedFaq.question)).toBe(false);
        seenQuestions.add(expectedFaq.question);
      }

      const breadcrumb = graph.find((n) => n["@type"] === "BreadcrumbList");
      if (cfg.hasBreadcrumb) {
        expect(breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(webPage?.breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(breadcrumb?.itemListElement).toHaveLength(2);
        expect(breadcrumb?.itemListElement?.[0]?.item).toBe("https://mc.hustlelaunch.com/");
        expect(breadcrumb?.itemListElement?.[1]?.item).toBe(cfg.canonicalUrl);
      } else {
        expect(breadcrumb).toBeUndefined();
      }

      const serializedHead = publicPageHead({
        title: "Test",
        description: "Desc",
        path: `${cfg.path}?plan=pro#ignored`,
        jsonLd: cfg.jsonLd,
      });
      expect(serializedHead.links[0]).toEqual({ rel: "canonical", href: cfg.canonicalUrl });
      const scriptText = serializedHead.scripts[0]?.children ?? "";
      expect(scriptText).not.toContain("<");
      expect(internalRevenueLeakRe.test(scriptText)).toBe(false);
      expect(() => JSON.parse(scriptText)).not.toThrow();
    }

    // Comparison matrix seat parity & zero internal WRR/MRR/ARR leaks across marketing copy
    const seatsRow = COMPARISON_ROWS.find((r) => r.id === "team-seats");
    expect(seatsRow?.values).toEqual({
      starter: `Up to ${PLANS.starter.seats} seats`,
      pro: `Up to ${PLANS.pro.seats} seats`,
      enterprise: `Up to ${PLANS.enterprise.seats} seats`,
    });
    const allMarketingText = JSON.stringify({
      COMPARISON_ROWS,
      LANDING_FAQS,
      PRICING_FAQS,
      FOR_AGENCIES_FAQS,
      STACK_REPLACEMENTS,
      CRAWLER_CHECK_GROUPS,
    });
    expect(internalRevenueLeakRe.test(allMarketingText)).toBe(false);
    // Outbound webhooks in convex/webhooks.ts are SSRF-hardened HTTPS-only, not HMAC-signed
    expect(/signed https webhooks/i.test(allMarketingText)).toBe(false);
    for (const relSource of [
      "../src/lib/seo.ts",
      "../src/routes/index.tsx",
      "../src/routes/pricing.tsx",
      "../src/routes/for-agencies.tsx",
    ]) {
      const src = readFileSync(new URL(relSource, import.meta.url), "utf8");
      expect(/signed https webhooks/i.test(src)).toBe(false);
    }

    // Canonical path sanitizer strips query/hash/trailing slashes safely
    expect(normalizeCanonicalPath("/")).toBe("/");
    expect(normalizeCanonicalPath("/pricing/")).toBe("/pricing");
    expect(normalizeCanonicalPath("/pricing/?plan=pro#compare")).toBe("/pricing");
    expect(normalizeCanonicalPath("///for-agencies///")).toBe("/for-agencies");

    const head = publicPageHead({
      title: "Test",
      description: "Desc",
      path: "/",
      jsonLd: { note: "</script><script>alert(1)</script>" },
    });
    expect(head.scripts[0]?.children).not.toContain("</script>");
    expect(head.scripts[0]?.children).toContain("\\u003c/script>");

    // Static sitemap.xml & robots.txt hygiene
    const sitemapXml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
    expect(sitemapXml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    const locMatches = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
    expect(locMatches).toEqual([
      "https://mc.hustlelaunch.com/",
      "https://mc.hustlelaunch.com/pricing",
      "https://mc.hustlelaunch.com/for-agencies",
      "https://mc.hustlelaunch.com/terms",
      "https://mc.hustlelaunch.com/privacy",
      "https://mc.hustlelaunch.com/refunds",
    ]);
    expect(new Set(locMatches).size).toBe(locMatches.length);
    const lastmodMatches = [...sitemapXml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]!);
    expect(lastmodMatches).toHaveLength(locMatches.length);
    for (const d of lastmodMatches) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const robotsTxt = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    expect(robotsTxt).toContain("Sitemap: https://mc.hustlelaunch.com/sitemap.xml");
    expect(robotsTxt).not.toContain("Disallow: /pricing");
    expect(robotsTxt).not.toContain("Disallow: /for-agencies");

    const prevAllow = process.env.MC_ALLOW_MEMORY_API;
    const prevVercel = process.env.VERCEL_ENV;
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.MC_ALLOW_MEMORY_API = "1";
    process.env.NODE_ENV = "development";
    delete process.env.VERCEL_ENV;
    try {
      const res = await handleApi(
        new Request("http://127.0.0.1:5173/api/billing/mine", { method: "POST" }),
        "/api/billing/mine",
      );
      expect(res?.status).toBe(200);
      const body = (await res!.json()) as {
        ok: boolean;
        data: { catalog: typeof PLANS };
      };
      expect(body.ok).toBe(true);
      expect(body.data.catalog).toEqual(PLANS);
    } finally {
      if (prevAllow === undefined) delete process.env.MC_ALLOW_MEMORY_API;
      else process.env.MC_ALLOW_MEMORY_API = prevAllow;
      if (prevVercel === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercel;
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  });
});

describe("isPlanId, normalizePlanIntent, resolvePlanSeats & computeAuthoritativeSeats", () => {
  test("strictly allowlists plan IDs and rejects prototype keys", () => {
    expect(isPlanId("starter")).toBe(true);
    expect(isPlanId("pro")).toBe(true);
    expect(isPlanId("enterprise")).toBe(true);
    expect(isPlanId("toString")).toBe(false);
    expect(isPlanId("__proto__")).toBe(false);
    expect(isPlanId("constructor")).toBe(false);
    expect(isPlanId("free")).toBe(false);
    expect(isPlanId(null)).toBe(false);

    expect(normalizePlanIntent(" PRO ")).toBe("pro");
    expect(normalizePlanIntent("Enterprise")).toBe("enterprise");
    expect(normalizePlanIntent("invalid")).toBeNull();
    expect(normalizePlanIntent(123)).toBeNull();
  });

  test("grants paid tier seats strictly for active/trialing subscriptions and enforces mock isolation", () => {
    expect(resolvePlanSeats("starter", "active")).toBe(3);
    expect(resolvePlanSeats("starter", "trialing")).toBe(3);
    expect(resolvePlanSeats("pro", " active ")).toBe(15);
    expect(resolvePlanSeats("pro", " trialing ")).toBe(15);
    expect(resolvePlanSeats("enterprise", "active")).toBe(100);
    expect(resolvePlanSeats("enterprise", "trialing")).toBe(100);

    // Unpaid / delinquent / canceled / empty / invalid states stay capped at DEFAULT_FREE_SEATS (3)
    expect(resolvePlanSeats("enterprise", "past_due")).toBe(3);
    expect(resolvePlanSeats("enterprise", "canceled")).toBe(3);
    expect(resolvePlanSeats("enterprise", "unpaid")).toBe(3);
    expect(resolvePlanSeats("enterprise", "incomplete_expired")).toBe(3);
    expect(resolvePlanSeats("pro", "incomplete")).toBe(3);
    expect(resolvePlanSeats("pro", "paused")).toBe(3);
    expect(resolvePlanSeats("pro", "none")).toBe(3);
    expect(resolvePlanSeats("PRO", "active")).toBe(3);
    expect(resolvePlanSeats("pro", undefined)).toBe(3);
    expect(resolvePlanSeats("pro", 123)).toBe(3);
    expect(resolvePlanSeats(null, "active")).toBe(3);
    expect(resolvePlanSeats("toString", "active")).toBe(3);

    // computeAuthoritativeSeats: sub_mock_* capped to 3 whenever Stripe is configured (test or live)
    expect(computeAuthoritativeSeats(null, true)).toBe(3);
    expect(
      computeAuthoritativeSeats(
        { plan: "enterprise", status: "active", stripeSubscriptionId: "sub_mock_1" },
        true,
      ),
    ).toBe(3);
    expect(
      computeAuthoritativeSeats(
        { plan: "enterprise", status: "active", stripeSubscriptionId: " sub_mock_1 " },
        true,
      ),
    ).toBe(3);
    expect(
      computeAuthoritativeSeats(
        { plan: "enterprise", status: "active", stripeSubscriptionId: "sub_mock_1" },
        false,
      ),
    ).toBe(100);
    // sub_qa_* and real sub_* remain eligible when Stripe is configured
    expect(
      computeAuthoritativeSeats(
        { plan: "pro", status: "active", stripeSubscriptionId: "sub_qa_123" },
        true,
      ),
    ).toBe(15);
    expect(
      computeAuthoritativeSeats(
        { plan: "enterprise", status: "active", stripeSubscriptionId: "sub_1Live" },
        true,
      ),
    ).toBe(100);

    expect(getEffectiveSeatLimit(null)).toBe(3);
    expect(getEffectiveSeatLimit({ seatLimit: 15, plan: "pro", status: "active" })).toBe(15);
    expect(getEffectiveSeatLimit({ seatLimit: 3, plan: "enterprise", status: "active" })).toBe(3);
    expect(getEffectiveSeatLimit({ plan: "enterprise", status: "active" })).toBe(100);
    expect(getEffectiveSeatLimit({ plan: "enterprise", status: "canceled" })).toBe(3);
  });
});

describe("plan-intent validateSearch, buildPathWithPlan, buildAuthPath & session reconciliation", () => {
  test("validatePlanSearch preserves Clerk/OAuth params, allowlists next=/portal, and blocks prototype mutation", () => {
    expect(
      validatePlanSearch({
        plan: "PRO",
        next: "/portal",
        __clerk_ticket: "tok_123",
        code: "oauth_code",
      }),
    ).toEqual({
      plan: "pro",
      next: "/portal",
      __clerk_ticket: "tok_123",
      code: "oauth_code",
    });

    expect(
      validatePlanSearch({
        plan: "__proto__",
        next: "https://evil.example/portal",
        state: "abc",
      }),
    ).toEqual({
      state: "abc",
    });

    const protoPayload = JSON.parse('{"__proto__":{"plan":"evil","polluted":true}}') as Record<
      string,
      unknown
    >;
    const sanitized = validatePlanSearch(protoPayload);
    expect(sanitized.plan).toBeUndefined();
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    expect(validateStrictPlanSearch({ plan: "PRO", evil: "1", next: "/portal" })).toEqual({
      plan: "pro",
    });
    expect(validateStrictPlanSearch({ plan: "bad", evil: "1" })).toEqual({});

    expect(normalizeAuthNext("/portal")).toBe("/portal");
    expect(normalizeAuthNext(" /portal ")).toBe("/portal");
    expect(normalizeAuthNext("//evil.com/portal")).toBeNull();
    expect(normalizeAuthNext("/app")).toBeNull();
  });

  test("validateSettingsSearch sanitizes plan, billing, and bounded session_id", () => {
    expect(
      validateSettingsSearch({
        plan: "enterprise",
        billing: "cancel",
        session_id: "cs_test_123",
        evil: "1",
      }),
    ).toEqual({
      plan: "enterprise",
      billing: "cancel",
      session_id: "cs_test_123",
    });

    expect(
      validateSettingsSearch({
        plan: "bad",
        billing: "refunded",
        session_id: "   ",
      }),
    ).toEqual({});

    expect(
      validateSettingsSearch({
        session_id: "cs_bad/../../x",
      }),
    ).toEqual({});
  });

  test("buildPathWithPlan & buildAuthPath preserve hash fragments and block open redirects", () => {
    expect(buildPathWithPlan("/onboarding", "pro")).toBe("/onboarding?plan=pro");
    expect(buildPathWithPlan("/app/settings?billing=cancel", "starter")).toBe(
      "/app/settings?billing=cancel&plan=starter",
    );
    expect(buildPathWithPlan("/#pricing", "pro")).toBe("/?plan=pro#pricing");
    expect(buildPathWithPlan("/app", null)).toBe("/app");
    expect(buildPathWithPlan("/app", "javascript:alert(1)" as never)).toBe("/app");
    expect(buildPathWithPlan("https://evil.example", "pro")).toBe("/");
    expect(buildPathWithPlan("//evil.example", "pro")).toBe("/");

    expect(buildAuthPath("/sign-in", { plan: "pro", next: "/portal" })).toBe(
      "/sign-in?next=%2Fportal",
    );
    expect(buildAuthPath("/sign-up", { plan: "pro", next: null })).toBe("/sign-up?plan=pro");
    expect(buildAuthPath("/sign-in", { plan: null, next: null })).toBe("/sign-in");
  });

  test("reconcilePlanIntentSession handles pendingOrgTask userId resolution, user switches, org switches, and storage errors", () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    try {
      // 0. isLoaded: false is a complete no-op
      savePlanIntent("pro");
      reconcilePlanIntentSession({
        isLoaded: false,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 1. Anonymous user picking a plan on `/` -> `/sign-up?plan=pro` keeps intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 2. Pending org task before userId resolves (`"signed_in"` -> `"user_1"` -> `"org_A"`) MUST keep intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: true,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: true,
        userId: "user_1",
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // Transient null userId while still signed in / pending must NOT wipe user_1's intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: true,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 3. Initial org activation (null -> org_A) keeps intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_A",
      });
      expect(loadPlanIntent()).toBe("pro");

      // 4. Real org-to-org switch (org_A -> org_B) clears intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_B",
      });
      expect(loadPlanIntent()).toBeNull();

      // 5. Concrete user_1 -> user_2 switch clears both intent and stale org marker
      savePlanIntent("enterprise");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_2",
        orgId: "org_C",
      });
      expect(loadPlanIntent()).toBeNull();
      // Subsequent anonymous sign-out clears markers cleanly, then new anonymous plan saves cleanly
      savePlanIntent("starter");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBeNull();

      savePlanIntent("pro");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 6. Resilient to throwing sessionStorage (private mode / quota errors)
      (globalThis as { window?: unknown }).window = {
        sessionStorage: {
          getItem: () => {
            throw new Error("SecurityError");
          },
          setItem: () => {
            throw new Error("QuotaExceededError");
          },
          removeItem: () => {
            throw new Error("SecurityError");
          },
        },
      };
      expect(loadPlanIntent()).toBeNull();
      savePlanIntent("pro");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_3",
        orgId: "org_D",
      });
    } finally {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
