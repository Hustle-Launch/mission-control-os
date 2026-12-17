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
  USE_CASE_LIST,
  USE_CASE_SPECS,
  USE_CASES_HUB_FAQS,
} from "../src/lib/marketing-content";
import {
  buildForAgenciesJsonLd,
  buildLandingJsonLd,
  buildPricingJsonLd,
  buildUseCaseDetailJsonLd,
  buildUseCasesIndexJsonLd,
  normalizeCanonicalPath,
  normalizeOgImagePath,
  OG_IMAGES,
  publicPageHead,
  serializeJsonLd,
} from "../src/lib/seo";
import { PUBLIC_MARKETING_PATHS } from "../src/server/security-headers";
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

    // Landing, Pricing, For-Agencies, and Use-Cases JSON-LD SoftwareApplication.offers + FAQPage parity + XSS-safe escaping
    type JsonLdGraphNode = {
      "@type": string;
      "@id"?: string;
      url?: string;
      image?: string;
      logo?: { "@type": string; url: string; width: number; height: number };
      primaryImageOfPage?: { "@type": string; url: string; width: number; height: number };
      hasPart?: { "@id": string };
      isPartOf?: { "@id": string };
      breadcrumb?: { "@id": string };
      itemListElement?: Array<{ position: number; name: string; item: string }>;
      mainEntity?:
        | Array<{ "@type": string; name: string; acceptedAnswer: { "@type": string; text: string } }>
        | {
            "@type": string;
            itemListElement: Array<{ position: number; name: string; url: string }>;
          };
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
        pageType: "WebPage" as const,
        breadcrumbDepth: 0,
        ogImage: OG_IMAGES.home,
      },
      {
        path: "/pricing",
        canonicalUrl: "https://mc.hustlelaunch.com/pricing",
        jsonLd: buildPricingJsonLd(),
        faqs: PRICING_FAQS,
        pageType: "WebPage" as const,
        breadcrumbDepth: 2,
        ogImage: OG_IMAGES.pricing,
      },
      {
        path: "/for-agencies",
        canonicalUrl: "https://mc.hustlelaunch.com/for-agencies",
        jsonLd: buildForAgenciesJsonLd(),
        faqs: FOR_AGENCIES_FAQS,
        pageType: "WebPage" as const,
        breadcrumbDepth: 2,
        ogImage: OG_IMAGES.forAgencies,
      },
      {
        path: "/use-cases",
        canonicalUrl: "https://mc.hustlelaunch.com/use-cases",
        jsonLd: buildUseCasesIndexJsonLd(),
        faqs: USE_CASES_HUB_FAQS,
        pageType: "CollectionPage" as const,
        breadcrumbDepth: 2,
        ogImage: OG_IMAGES.useCases,
      },
      ...USE_CASE_LIST.map((uc) => ({
        path: uc.path,
        canonicalUrl: `https://mc.hustlelaunch.com${uc.path}`,
        jsonLd: buildUseCaseDetailJsonLd(uc.slug),
        faqs: uc.faqs,
        pageType: "WebPage" as const,
        breadcrumbDepth: 3,
        ogImage: uc.ogImage,
      })),
    ];

    const seenQuestions = new Set<string>();
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;

    for (const cfg of pageConfigs) {
      const graph = (cfg.jsonLd as { "@graph": JsonLdGraphNode[] })["@graph"];
      const org = graph.find((n) => n["@type"] === "Organization");
      expect(org?.logo?.url).toBe("https://mc.hustlelaunch.com/og/home.png");
      expect(org?.logo?.width).toBe(1200);
      expect(org?.logo?.height).toBe(630);

      const software = graph.find((n) => n["@type"] === "SoftwareApplication");
      expect(software?.["@id"]).toBe("https://mc.hustlelaunch.com/#software");
      expect(software?.url).toBe("https://mc.hustlelaunch.com/");
      expect(software?.image).toBe("https://mc.hustlelaunch.com/og/home.png");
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

      const webPage = graph.find((n) => n["@id"] === `${cfg.canonicalUrl}#webpage`);
      const faqPage = graph.find((n) => n["@type"] === "FAQPage");
      expect(webPage?.["@type"]).toBe(cfg.pageType);
      expect(webPage?.primaryImageOfPage?.url).toBe(`https://mc.hustlelaunch.com${cfg.ogImage}`);
      expect(webPage?.primaryImageOfPage?.width).toBe(1200);
      expect(webPage?.primaryImageOfPage?.height).toBe(630);
      expect(webPage?.hasPart?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
      expect(faqPage?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
      expect(faqPage?.isPartOf?.["@id"]).toBe(`${cfg.canonicalUrl}#webpage`);

      if (cfg.pageType === "CollectionPage") {
        const itemList = webPage?.mainEntity as {
          "@type": string;
          itemListElement: Array<{ position: number; name: string; url: string }>;
        };
        expect(itemList?.["@type"]).toBe("ItemList");
        expect(itemList?.itemListElement).toHaveLength(3);
        expect(itemList.itemListElement.map((el) => el.url)).toEqual(
          USE_CASE_LIST.map((uc) => `https://mc.hustlelaunch.com${uc.path}`),
        );
      }

      const faqEntities = faqPage?.mainEntity as Array<{
        "@type": string;
        name: string;
        acceptedAnswer: { "@type": string; text: string };
      }>;
      expect(faqEntities).toHaveLength(cfg.faqs.length);

      for (let i = 0; i < cfg.faqs.length; i++) {
        const expectedFaq = cfg.faqs[i]!;
        const actualFaq = faqEntities[i]!;
        expect(actualFaq.name).toBe(expectedFaq.question);
        expect(actualFaq.acceptedAnswer.text).toBe(expectedFaq.answer);
        expect(seenQuestions.has(expectedFaq.question)).toBe(false);
        seenQuestions.add(expectedFaq.question);
      }

      const breadcrumb = graph.find((n) => n["@type"] === "BreadcrumbList");
      if (cfg.breadcrumbDepth > 0) {
        expect(breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(webPage?.breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(breadcrumb?.itemListElement).toHaveLength(cfg.breadcrumbDepth);
        expect(breadcrumb?.itemListElement?.[0]?.item).toBe("https://mc.hustlelaunch.com/");
        if (cfg.breadcrumbDepth === 3) {
          expect(breadcrumb?.itemListElement?.[1]?.item).toBe("https://mc.hustlelaunch.com/use-cases");
        }
        expect(breadcrumb?.itemListElement?.[cfg.breadcrumbDepth - 1]?.item).toBe(cfg.canonicalUrl);
      } else {
        expect(breadcrumb).toBeUndefined();
      }

      const serializedHead = publicPageHead({
        title: "Test",
        description: "Desc",
        path: `${cfg.path}?plan=pro#ignored`,
        ogImage: cfg.ogImage,
        ogImageAlt: "Alt text",
        jsonLd: cfg.jsonLd,
      });
      expect(serializedHead.links[0]).toEqual({ rel: "canonical", href: cfg.canonicalUrl });
      expect(serializedHead.meta).toContainEqual({
        property: "og:image",
        content: `https://mc.hustlelaunch.com${cfg.ogImage}`,
      });
      expect(serializedHead.meta).toContainEqual({
        property: "og:image:secure_url",
        content: `https://mc.hustlelaunch.com${cfg.ogImage}`,
      });
      expect(serializedHead.meta).toContainEqual({ property: "og:image:width", content: "1200" });
      expect(serializedHead.meta).toContainEqual({ property: "og:image:height", content: "630" });
      expect(serializedHead.meta).toContainEqual({
        property: "og:image:type",
        content: "image/png",
      });
      expect(serializedHead.meta).toContainEqual({
        property: "og:image:alt",
        content: "Alt text",
      });
      expect(serializedHead.meta).toContainEqual({
        name: "twitter:card",
        content: "summary_large_image",
      });
      expect(serializedHead.meta).toContainEqual({
        name: "twitter:image",
        content: `https://mc.hustlelaunch.com${cfg.ogImage}`,
      });
      expect(serializedHead.meta).toContainEqual({
        name: "twitter:image:alt",
        content: "Alt text",
      });

      const scriptText = serializedHead.scripts[0]?.children ?? "";
      expect(scriptText).not.toContain("<");
      expect(scriptText).not.toContain(">");
      expect(scriptText).not.toContain("&");
      expect(internalRevenueLeakRe.test(scriptText)).toBe(false);
      expect(() => JSON.parse(scriptText)).not.toThrow();
    }

    // Strict title & meta description length hygiene on all /use-cases/* specs
    for (const uc of USE_CASE_LIST) {
      expect(uc.metaTitle.length).toBeLessThanOrEqual(65);
      expect(uc.metaDescription.length).toBeGreaterThanOrEqual(120);
      expect(uc.metaDescription.length).toBeLessThanOrEqual(160);
      expect(uc.breadcrumbLabel.length).toBeLessThanOrEqual(22);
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
      USE_CASES_HUB_FAQS,
      USE_CASE_SPECS,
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
      "../src/routes/use-cases.tsx",
      "../src/routes/use-cases_.local-seo-audits.tsx",
      "../src/routes/use-cases_.agency-client-portal.tsx",
      "../src/routes/use-cases_.social-approvals-and-reporting.tsx",
      "../src/components/marketing/use-case-detail-view.tsx",
      "../src/components/marketing/plan-estimator.tsx",
    ]) {
      const src = readFileSync(new URL(relSource, import.meta.url), "utf8");
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
    }

    // Canonical path sanitizer & strict OG image allowlist
    expect(normalizeCanonicalPath("/")).toBe("/");
    expect(normalizeCanonicalPath("/pricing/")).toBe("/pricing");
    expect(normalizeCanonicalPath("/pricing/?plan=pro#compare")).toBe("/pricing");
    expect(normalizeCanonicalPath("///for-agencies///")).toBe("/for-agencies");

    expect(normalizeOgImagePath("/og/pricing.png")).toBe("/og/pricing.png");
    expect(normalizeOgImagePath(undefined)).toBe("/og/home.png");
    expect(normalizeOgImagePath("https://evil.example/card.png")).toBe("/og/home.png");
    expect(normalizeOgImagePath("//evil.example/card.png")).toBe("/og/home.png");
    expect(normalizeOgImagePath("/og/../secret.png")).toBe("/og/home.png");
    expect(normalizeOgImagePath("/og/card.svg")).toBe("/og/home.png");
    expect(normalizeOgImagePath("/og/home.png?x=1")).toBe("/og/home.png");
    expect(normalizeOgImagePath("/og/home.png#frag")).toBe("/og/home.png");

    // Full JSON-LD XSS escaping (<, >, &, U+2028, U+2029) with valid JSON round-trip
    const xssPayload = {
      note: "</script><!-- -->&line\u2028para\u2029<script>alert(1)</script>",
    };
    const serialized = serializeJsonLd(xssPayload);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(serialized).not.toContain("\u2028");
    expect(serialized).not.toContain("\u2029");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");
    expect(JSON.parse(serialized)).toEqual(xssPayload);

    const head = publicPageHead({
      title: "Test",
      description: "Desc",
      path: "/",
      jsonLd: xssPayload,
    });
    expect(head.scripts[0]?.children).toBe(serialized);
    // Default OG image fallback when omitted (e.g., /terms, /privacy, /refunds)
    expect(head.meta).toContainEqual({
      property: "og:image",
      content: "https://mc.hustlelaunch.com/og/home.png",
    });

    // Static sitemap.xml (10 canonical URLs) & 1:1 bijection with PUBLIC_MARKETING_PATHS + robots.txt
    const sitemapXml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
    expect(sitemapXml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    const locMatches = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
    expect(locMatches).toEqual([
      "https://mc.hustlelaunch.com/",
      "https://mc.hustlelaunch.com/pricing",
      "https://mc.hustlelaunch.com/for-agencies",
      "https://mc.hustlelaunch.com/use-cases",
      "https://mc.hustlelaunch.com/use-cases/local-seo-audits",
      "https://mc.hustlelaunch.com/use-cases/agency-client-portal",
      "https://mc.hustlelaunch.com/use-cases/social-approvals-and-reporting",
      "https://mc.hustlelaunch.com/terms",
      "https://mc.hustlelaunch.com/privacy",
      "https://mc.hustlelaunch.com/refunds",
    ]);
    expect(new Set(locMatches).size).toBe(locMatches.length);
    const sitemapPaths = new Set(locMatches.map((u) => new URL(u).pathname));
    expect(sitemapPaths).toEqual(new Set(PUBLIC_MARKETING_PATHS));

    const lastmodMatches = [...sitemapXml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]!);
    expect(lastmodMatches).toHaveLength(locMatches.length);
    for (const d of lastmodMatches) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const robotsTxt = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    expect(robotsTxt).toContain("Sitemap: https://mc.hustlelaunch.com/sitemap.xml");
    expect(robotsTxt).not.toContain("Disallow: /pricing");
    expect(robotsTxt).not.toContain("Disallow: /for-agencies");
    expect(robotsTxt).not.toContain("Disallow: /use-cases");
    expect(robotsTxt).not.toContain("Disallow: /og");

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
