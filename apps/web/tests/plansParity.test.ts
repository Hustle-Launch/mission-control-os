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
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_LIST,
  COMPARE_SPECS,
  COMPARISON_ROWS,
  CRAWLER_CHECK_GROUPS,
  DOCS_CLI_COMMANDS,
  DOCS_FAQS,
  DOCS_LAUNCH_STEPS,
  DOCS_PAGE_META,
  FOR_AGENCIES_FAQS,
  FOR_AGENCIES_PAGE_META,
  LANDING_FAQS,
  LEGAL_PAGE_LIST,
  LEGAL_PAGE_META,
  PRICING_FAQS,
  PRICING_PAGE_META,
  SECURITY_FAQS,
  SECURITY_HEADERS_LIST,
  SECURITY_PAGE_META,
  SECURITY_PILLARS,
  STACK_REPLACEMENTS,
  USE_CASE_LIST,
  USE_CASE_SPECS,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
} from "../src/lib/marketing-content";
import {
  buildCompareDetailJsonLd,
  buildCompareIndexJsonLd,
  buildDocsJsonLd,
  buildForAgenciesJsonLd,
  buildLandingJsonLd,
  buildLegalPageJsonLd,
  buildPricingJsonLd,
  buildSecurityJsonLd,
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
  buildMarketingSearch,
  buildPathWithPlan,
  clearPlanAttribution,
  COMPARE_MIGRATION_BRIDGE_SOURCES,
  ESTIMATOR_AND_HOME_ROI_BRIDGE_SOURCES,
  getPlanAttributionLabel,
  HOME_PORTAL_ROI_ATTRIBUTION_SOURCE,
  isPlanAttributionSource,
  loadPlanAttribution,
  loadPlanIntent,
  normalizeAuthNext,
  normalizePlanAttributionSource,
  ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE,
  PLAN_ATTRIBUTION_SOURCES,
  reconcilePlanIntentSession,
  resolveWidgetAttributionSource,
  ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES,
  savePlanAttribution,
  savePlanIntent,
  validatePlanSearch,
  validateSettingsSearch,
  validateStrictPlanSearch,
  WORKFLOW_PREVIEW_ATTRIBUTION_SOURCES,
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
      headline?: string;
      datePublished?: string;
      dateModified?: string;
      proficiencyLevel?: string;
      author?: { "@id": string };
      publisher?: { "@id": string };
      about?: { "@id": string };
      mainEntityOfPage?: { "@id": string };
      image?: string | { "@type": string; url: string; width: number; height: number; encodingFormat?: string };
      logo?: { "@type": string; url: string; width: number; height: number };
      primaryImageOfPage?: { "@type": string; url: string; width: number; height: number };
      hasPart?: { "@id": string };
      isPartOf?: { "@id": string };
      breadcrumb?: { "@id": string };
      itemListElement?: Array<{ position: number; name: string; item: string }>;
      mainEntity?:
        | { "@id": string }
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

    const pageConfigs: ReadonlyArray<{
      path: string;
      canonicalUrl: string;
      jsonLd: Record<string, unknown>;
      faqs: ReadonlyArray<{ readonly question: string; readonly answer: string }>;
      pageType: "WebPage" | "CollectionPage";
      expectedBreadcrumbs: ReadonlyArray<string>;
      expectedItemListId?: string;
      expectedItemListUrls?: ReadonlyArray<string>;
      ogImage: string;
      hasFaq?: boolean;
      expectedDateModified?: string;
    }> = [
      {
        path: "/",
        canonicalUrl: "https://mc.hustlelaunch.com/",
        jsonLd: buildLandingJsonLd(),
        faqs: LANDING_FAQS,
        pageType: "WebPage",
        expectedBreadcrumbs: [],
        ogImage: OG_IMAGES.home,
      },
      {
        path: "/pricing",
        canonicalUrl: "https://mc.hustlelaunch.com/pricing",
        jsonLd: buildPricingJsonLd(),
        faqs: PRICING_FAQS,
        pageType: "WebPage",
        expectedBreadcrumbs: ["https://mc.hustlelaunch.com/", "https://mc.hustlelaunch.com/pricing"],
        ogImage: OG_IMAGES.pricing,
      },
      {
        path: "/for-agencies",
        canonicalUrl: "https://mc.hustlelaunch.com/for-agencies",
        jsonLd: buildForAgenciesJsonLd(),
        faqs: FOR_AGENCIES_FAQS,
        pageType: "WebPage",
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          "https://mc.hustlelaunch.com/for-agencies",
        ],
        ogImage: OG_IMAGES.forAgencies,
      },
      {
        path: "/use-cases",
        canonicalUrl: "https://mc.hustlelaunch.com/use-cases",
        jsonLd: buildUseCasesIndexJsonLd(),
        faqs: USE_CASES_HUB_FAQS,
        pageType: "CollectionPage",
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          "https://mc.hustlelaunch.com/use-cases",
        ],
        expectedItemListId: "https://mc.hustlelaunch.com/use-cases#use-cases-list",
        expectedItemListUrls: USE_CASE_LIST.map((uc) => `https://mc.hustlelaunch.com${uc.path}`),
        ogImage: OG_IMAGES.useCases,
      },
      ...USE_CASE_LIST.map((uc) => ({
        path: uc.path,
        canonicalUrl: `https://mc.hustlelaunch.com${uc.path}`,
        jsonLd: buildUseCaseDetailJsonLd(uc.slug),
        faqs: uc.faqs,
        pageType: "WebPage" as const,
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          "https://mc.hustlelaunch.com/use-cases",
          `https://mc.hustlelaunch.com${uc.path}`,
        ],
        ogImage: uc.ogImage,
      })),
      {
        path: "/compare",
        canonicalUrl: "https://mc.hustlelaunch.com/compare",
        jsonLd: buildCompareIndexJsonLd(),
        faqs: COMPARE_HUB_FAQS,
        pageType: "CollectionPage",
        expectedBreadcrumbs: ["https://mc.hustlelaunch.com/", "https://mc.hustlelaunch.com/compare"],
        expectedItemListId: "https://mc.hustlelaunch.com/compare#compare-list",
        expectedItemListUrls: COMPARE_LIST.map((cmp) => `https://mc.hustlelaunch.com${cmp.path}`),
        ogImage: OG_IMAGES.compare,
      },
      ...COMPARE_LIST.map((cmp) => ({
        path: cmp.path,
        canonicalUrl: `https://mc.hustlelaunch.com${cmp.path}`,
        jsonLd: buildCompareDetailJsonLd(cmp.slug),
        faqs: cmp.faqs,
        pageType: "WebPage" as const,
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          "https://mc.hustlelaunch.com/compare",
          `https://mc.hustlelaunch.com${cmp.path}`,
        ],
        ogImage: cmp.ogImage,
      })),
      {
        path: DOCS_PAGE_META.path,
        canonicalUrl: `https://mc.hustlelaunch.com${DOCS_PAGE_META.path}`,
        jsonLd: buildDocsJsonLd(),
        faqs: DOCS_FAQS,
        pageType: "WebPage" as const,
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          `https://mc.hustlelaunch.com${DOCS_PAGE_META.path}`,
        ],
        ogImage: DOCS_PAGE_META.ogImage,
        expectedDateModified: DOCS_PAGE_META.dateModified,
      },
      {
        path: SECURITY_PAGE_META.path,
        canonicalUrl: `https://mc.hustlelaunch.com${SECURITY_PAGE_META.path}`,
        jsonLd: buildSecurityJsonLd(),
        faqs: SECURITY_FAQS,
        pageType: "WebPage" as const,
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          `https://mc.hustlelaunch.com${SECURITY_PAGE_META.path}`,
        ],
        ogImage: SECURITY_PAGE_META.ogImage,
        expectedDateModified: SECURITY_PAGE_META.dateModified,
      },
      ...LEGAL_PAGE_LIST.map((legal) => ({
        path: legal.path,
        canonicalUrl: `https://mc.hustlelaunch.com${legal.path}`,
        jsonLd: buildLegalPageJsonLd(legal.slug),
        faqs: [] as const,
        pageType: "WebPage" as const,
        expectedBreadcrumbs: [
          "https://mc.hustlelaunch.com/",
          `https://mc.hustlelaunch.com${legal.path}`,
        ],
        ogImage: legal.ogImage,
        hasFaq: false,
        expectedDateModified: legal.dateModified,
      })),
    ];

    expect(pageConfigs).toHaveLength(24);
    expect(new Set(pageConfigs.map((c) => c.path))).toEqual(new Set(PUBLIC_MARKETING_PATHS));

    function collectReferencedIds(node: unknown, out: Set<string>) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) collectReferencedIds(item, out);
        return;
      }
      const entries = Object.entries(node as Record<string, unknown>);
      if (entries.length === 1 && entries[0]![0] === "@id" && typeof entries[0]![1] === "string") {
        out.add(entries[0]![1]);
        return;
      }
      for (const [k, v] of entries) {
        if (k === "@id") continue;
        collectReferencedIds(v, out);
      }
    }

    const seenQuestions = new Set<string>();
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const secretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;

    for (const cfg of pageConfigs) {
      const graph = (cfg.jsonLd as { "@graph": JsonLdGraphNode[] })["@graph"];
      // Graph-wide @id uniqueness & referential integrity: every referenced { "@id": ... } must exist in @graph
      const rawDefinedIds = graph
        .map((n) => n["@id"])
        .filter((id): id is string => typeof id === "string" && id.length > 0);
      const definedIds = new Set(rawDefinedIds);
      expect(definedIds.size).toBe(rawDefinedIds.length);
      const referencedIds = new Set<string>();
      collectReferencedIds(graph, referencedIds);
      for (const refId of referencedIds) {
        expect(definedIds.has(refId)).toBe(true);
      }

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
      if (cfg.hasFaq === false) {
        expect(webPage?.hasPart).toBeUndefined();
        expect(faqPage).toBeUndefined();
      } else {
        expect(webPage?.hasPart?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
        expect(faqPage?.["@id"]).toBe(`${cfg.canonicalUrl}#faq`);
        expect(faqPage?.isPartOf?.["@id"]).toBe(`${cfg.canonicalUrl}#webpage`);
      }
      if (cfg.expectedDateModified) {
        expect(webPage?.dateModified).toBe(cfg.expectedDateModified);
      }

      if (cfg.path === "/docs") {
        const techArticle = graph.find((n) => n["@type"] === "TechArticle");
        expect(techArticle).toBeDefined();
        expect(techArticle?.["@id"]).toBe("https://mc.hustlelaunch.com/docs#article");
        expect(webPage?.mainEntity).toEqual({ "@id": "https://mc.hustlelaunch.com/docs#article" });
        expect(techArticle?.mainEntityOfPage).toEqual({
          "@id": "https://mc.hustlelaunch.com/docs#webpage",
        });
        expect(techArticle?.author).toEqual({ "@id": "https://mc.hustlelaunch.com/#organization" });
        expect(techArticle?.publisher).toEqual({
          "@id": "https://mc.hustlelaunch.com/#organization",
        });
        expect(techArticle?.about).toEqual({ "@id": "https://mc.hustlelaunch.com/#software" });
        expect(techArticle?.datePublished).toBe(DOCS_PAGE_META.datePublished);
        expect(techArticle?.dateModified).toBe(DOCS_PAGE_META.dateModified);
        expect(techArticle?.proficiencyLevel).toBe("Beginner");
        expect(techArticle?.headline).toBe(DOCS_PAGE_META.articleHeadline);
        expect((techArticle?.headline ?? "").length).toBeLessThanOrEqual(110);
        expect(techArticle?.image).toMatchObject({
          "@type": "ImageObject",
          url: "https://mc.hustlelaunch.com/og/docs.png",
          width: 1200,
          height: 630,
          encodingFormat: "image/png",
        });
      }

      if (cfg.pageType === "CollectionPage") {
        const itemList = webPage?.mainEntity as {
          "@type": string;
          "@id": string;
          itemListElement: Array<{ position: number; name: string; url: string }>;
        };
        expect(itemList?.["@type"]).toBe("ItemList");
        expect(itemList?.["@id"]).toBe(cfg.expectedItemListId ?? "");
        expect(itemList?.itemListElement).toHaveLength(cfg.expectedItemListUrls!.length);
        expect(itemList.itemListElement.map((el) => el.position)).toEqual(
          cfg.expectedItemListUrls!.map((_, idx) => idx + 1),
        );
        expect(itemList.itemListElement.map((el) => el.url)).toEqual(cfg.expectedItemListUrls);
        if (cfg.path === "/use-cases") {
          expect(itemList.itemListElement).toHaveLength(6);
        } else if (cfg.path === "/compare") {
          expect(itemList.itemListElement).toHaveLength(8);
        }
      }

      if (cfg.hasFaq !== false) {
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
          const normalizedQuestion = expectedFaq.question.trim().toLowerCase();
          expect(seenQuestions.has(normalizedQuestion)).toBe(false);
          seenQuestions.add(normalizedQuestion);
        }
      }

      const breadcrumb = graph.find((n) => n["@type"] === "BreadcrumbList");
      if (cfg.expectedBreadcrumbs.length > 0) {
        expect(breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(webPage?.breadcrumb?.["@id"]).toBe(`${cfg.canonicalUrl}#breadcrumb`);
        expect(breadcrumb?.itemListElement?.map((el) => el.item)).toEqual(cfg.expectedBreadcrumbs);
        expect(breadcrumb?.itemListElement?.map((el) => el.position)).toEqual(
          cfg.expectedBreadcrumbs.map((_, idx) => idx + 1),
        );
      } else {
        expect(breadcrumb).toBeUndefined();
      }

      const serializedHead = publicPageHead({
        title: "Test",
        description: "Desc",
        path: `${cfg.path}?plan=pro&src=compare_seo_crawlers#ignored`,
        ogImage: cfg.ogImage,
        ogImageAlt: "Alt text",
        jsonLd: cfg.jsonLd,
      });
      expect(serializedHead.links[0]).toEqual({ rel: "canonical", href: cfg.canonicalUrl });
      expect(serializedHead.links[1]).toEqual({
        rel: "alternate",
        type: "text/plain",
        href: "https://mc.hustlelaunch.com/llms.txt",
        title: "Mission Control OS llms.txt",
      });
      expect(serializedHead.meta).toContainEqual({
        property: "og:url",
        content: cfg.canonicalUrl,
      });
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
      expect(unshippedCertRe.test(scriptText)).toBe(false);
      expect(secretLeakRe.test(scriptText)).toBe(false);
      expect(() => JSON.parse(scriptText)).not.toThrow();
    }

    // Strict title & meta description length hygiene on all /use-cases* and /compare* specs
    expect(USE_CASE_LIST).toHaveLength(6);
    expect(USE_CASES_HUB_META.title.length).toBeLessThanOrEqual(65);
    expect(USE_CASES_HUB_META.description.length).toBeGreaterThanOrEqual(120);
    expect(USE_CASES_HUB_META.description.length).toBeLessThanOrEqual(160);

    for (const uc of USE_CASE_LIST) {
      expect(uc.metaTitle.length).toBeLessThanOrEqual(65);
      expect(uc.metaDescription.length).toBeGreaterThanOrEqual(120);
      expect(uc.metaDescription.length).toBeLessThanOrEqual(160);
      expect(uc.breadcrumbLabel.length).toBeLessThanOrEqual(22);
    }

    expect(COMPARE_HUB_META.title.length).toBeLessThanOrEqual(65);
    expect(COMPARE_HUB_META.description.length).toBeGreaterThanOrEqual(120);
    expect(COMPARE_HUB_META.description.length).toBeLessThanOrEqual(160);

    const dollarAmountRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const competitorPriceRe = /\$\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const excludedClientNamesRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const allowedMarketingDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);

    // Strict Use-Case <-> Compare cross-link coverage (all 8 compare guides linked from use-cases; all 6 use-cases covered by compare)
    expect(COMPARE_LIST).toHaveLength(8);
    const useCaseLinkedCompares = new Set<string>();
    for (const u of USE_CASE_LIST) {
      useCaseLinkedCompares.add(u.relatedCompareSlug);
      if (u.secondaryCompareSlug) {
        useCaseLinkedCompares.add(u.secondaryCompareSlug);
      }
    }
    expect(useCaseLinkedCompares).toEqual(new Set(COMPARE_LIST.map((c) => c.slug)));
    expect(new Set(COMPARE_LIST.map((c) => c.relatedUseCaseSlug))).toEqual(
      new Set(USE_CASE_LIST.map((u) => u.slug)),
    );
    for (const legal of LEGAL_PAGE_LIST) {
      expect(legal.metaTitle.length).toBeLessThanOrEqual(65);
      expect(legal.metaDescription.length).toBeGreaterThanOrEqual(120);
      expect(legal.metaDescription.length).toBeLessThanOrEqual(160);
      expect(legal.breadcrumbLabel.length).toBeLessThanOrEqual(22);
    }
    for (const hubMeta of [PRICING_PAGE_META, FOR_AGENCIES_PAGE_META]) {
      expect(hubMeta.title.length).toBeLessThanOrEqual(65);
      expect(hubMeta.description.length).toBeGreaterThanOrEqual(120);
      expect(hubMeta.description.length).toBeLessThanOrEqual(160);
    }
    for (const trustPage of [DOCS_PAGE_META, SECURITY_PAGE_META]) {
      expect(trustPage.metaTitle.length).toBeLessThanOrEqual(65);
      expect(trustPage.metaDescription.length).toBeGreaterThanOrEqual(120);
      expect(trustPage.metaDescription.length).toBeLessThanOrEqual(160);
      expect(trustPage.breadcrumbLabel.length).toBeLessThanOrEqual(22);
    }

    for (const cmp of COMPARE_LIST) {
      expect(cmp.metaTitle.length).toBeLessThanOrEqual(65);
      expect(cmp.metaDescription.length).toBeGreaterThanOrEqual(120);
      expect(cmp.metaDescription.length).toBeLessThanOrEqual(160);
      expect(cmp.breadcrumbLabel.length).toBeLessThanOrEqual(22);

      // Zero fabricated competitor dollar figures in competitor-only fields
      for (const item of cmp.whenAlternativeFits) {
        expect(competitorPriceRe.test(item)).toBe(false);
      }
      for (const row of cmp.matrixRows) {
        expect(competitorPriceRe.test(row.alternativeStack)).toBe(false);
      }
    }

    // Comparison matrix seat parity & zero internal WRR/MRR/ARR, fabricated dollar, or client-name leaks
    const seatsRow = COMPARISON_ROWS.find((r) => r.id === "team-seats");
    expect(seatsRow?.values).toEqual({
      starter: `Up to ${PLANS.starter.seats} seats`,
      pro: `Up to ${PLANS.pro.seats} seats`,
      enterprise: `Up to ${PLANS.enterprise.seats} seats`,
    });
    const allMarketingText = JSON.stringify({
      COMPARISON_ROWS,
      LANDING_FAQS,
      PRICING_PAGE_META,
      PRICING_FAQS,
      FOR_AGENCIES_PAGE_META,
      FOR_AGENCIES_FAQS,
      USE_CASES_HUB_META,
      USE_CASES_HUB_FAQS,
      USE_CASE_SPECS,
      COMPARE_HUB_META,
      COMPARE_HUB_FAQS,
      COMPARE_SPECS,
      DOCS_PAGE_META,
      DOCS_LAUNCH_STEPS,
      DOCS_CLI_COMMANDS,
      DOCS_FAQS,
      SECURITY_PAGE_META,
      SECURITY_PILLARS,
      SECURITY_HEADERS_LIST,
      SECURITY_FAQS,
      LEGAL_PAGE_META,
      STACK_REPLACEMENTS,
      CRAWLER_CHECK_GROUPS,
    });
    expect(internalRevenueLeakRe.test(allMarketingText)).toBe(false);
    expect(excludedClientNamesRe.test(allMarketingText)).toBe(false);
    expect(proseDollarRe.test(allMarketingText)).toBe(false);
    expect(unshippedCertRe.test(allMarketingText)).toBe(false);
    expect(secretLeakRe.test(allMarketingText)).toBe(false);
    for (const amt of allMarketingText.match(dollarAmountRe) ?? []) {
      expect(allowedMarketingDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    // Outbound webhooks in convex/webhooks.ts are SSRF-hardened HTTPS-only, not HMAC-signed
    expect(/signed https webhooks/i.test(allMarketingText)).toBe(false);
    const compareRouteSources = [
      "../src/routes/compare.tsx",
      "../src/routes/compare_.mission-control-os-vs-screaming-frog-and-semrush.tsx",
      "../src/routes/compare_.mission-control-os-vs-ahrefs-and-sitebulb.tsx",
      "../src/routes/compare_.mission-control-os-vs-brightlocal-and-whitespark.tsx",
      "../src/routes/compare_.mission-control-os-vs-gohighlevel-and-agencyanalytics.tsx",
      "../src/routes/compare_.mission-control-os-vs-hubspot-and-monday.tsx",
      "../src/routes/compare_.mission-control-os-vs-buffer-and-clickup.tsx",
      "../src/routes/compare_.mission-control-os-vs-asana-and-sprout-social.tsx",
      "../src/routes/compare_.mission-control-os-vs-basecamp-and-looker-studio.tsx",
    ] as const;
    const useCaseRouteSources = [
      "../src/routes/use-cases.tsx",
      "../src/routes/use-cases_.local-seo-audits.tsx",
      "../src/routes/use-cases_.aeo-and-ai-search-audits.tsx",
      "../src/routes/use-cases_.agency-client-portal.tsx",
      "../src/routes/use-cases_.dual-agency-and-client-crm.tsx",
      "../src/routes/use-cases_.social-approvals-and-reporting.tsx",
      "../src/routes/use-cases_.multi-surface-agency-operations.tsx",
    ] as const;
    for (const relSource of [
      "../src/lib/seo.ts",
      "../src/lib/plan-estimator.ts",
      "../src/lib/stack-consolidation.ts",
      "../src/lib/portal-seat-roi.ts",
      "../src/lib/portal-crawl-preview.ts",
      "../src/lib/workflow-previews.ts",
      "../src/lib/aeo-surfaces-previews.ts",
      "../src/lib/workflow-preview-export.ts",
      "../src/lib/compare-guide-export.ts",
      "../src/lib/onboarding-timeline.ts",
      "../src/lib/migration-checklist.ts",
      "../src/lib/use-case-switcher.ts",
      "../src/lib/compare-switcher.ts",
      "../scripts/generate-og-cards.ts",
      "../src/routes/index.tsx",
      "../src/routes/pricing.tsx",
      "../src/routes/for-agencies.tsx",
      "../src/routes/docs.tsx",
      "../src/routes/security.tsx",
      "../src/routes/terms.tsx",
      "../src/routes/privacy.tsx",
      "../src/routes/refunds.tsx",
      "../src/components/legal-page.tsx",
      ...useCaseRouteSources,
      ...compareRouteSources,
      "../src/components/marketing/use-case-detail-view.tsx",
      "../src/components/marketing/compare-detail-view.tsx",
      "../src/components/marketing/plan-estimator.tsx",
      "../src/components/marketing/stack-consolidation-widget.tsx",
      "../src/components/marketing/portal-seat-roi-card.tsx",
      "../src/components/marketing/portal-crawl-preview-widget.tsx",
      "../src/components/marketing/workflow-preview-widget.tsx",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
      "../src/components/marketing/markdown-export-panel.tsx",
      "../src/components/marketing/onboarding-timeline-card.tsx",
      "../src/components/marketing/rollout-roi-bridge-strip.tsx",
      "../src/components/marketing/compare-category-quick-links.tsx",
      "../src/components/marketing/use-case-goal-quick-links.tsx",
      "../src/components/marketing/migration-readiness-checklist.tsx",
    ]) {
      const src = readFileSync(new URL(relSource, import.meta.url), "utf8");
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertRe.test(src)).toBe(false);
      expect(secretLeakRe.test(src)).toBe(false);
    }
    for (const relRoute of [
      ...useCaseRouteSources,
      ...compareRouteSources,
      "../src/routes/docs.tsx",
      "../src/routes/security.tsx",
    ]) {
      const src = readFileSync(new URL(relRoute, import.meta.url), "utf8");
      expect(src).toContain("useMarketingAuth");
    }

    // Verify /compare, /for-agencies, and /pricing all cross-link COMPARE_LIST
    for (const hubRoute of [
      "../src/routes/compare.tsx",
      "../src/routes/for-agencies.tsx",
      "../src/routes/pricing.tsx",
    ]) {
      const src = readFileSync(new URL(hubRoute, import.meta.url), "utf8");
      expect(src).toContain("COMPARE_LIST");
    }

    // Canonical path sanitizer & strict OG image allowlist
    expect(normalizeCanonicalPath("/")).toBe("/");
    expect(normalizeCanonicalPath("/pricing/")).toBe("/pricing");
    expect(normalizeCanonicalPath("/pricing/?plan=pro#compare")).toBe("/pricing");
    expect(normalizeCanonicalPath("///for-agencies///")).toBe("/for-agencies");

    expect(normalizeOgImagePath("/og/pricing.png")).toBe("/og/pricing.png");
    expect(normalizeOgImagePath("/og/docs.png")).toBe("/og/docs.png");
    expect(normalizeOgImagePath("/og/security.png")).toBe("/og/security.png");
    expect(normalizeOgImagePath("/og/terms.png")).toBe("/og/terms.png");
    expect(normalizeOgImagePath("/og/compare-ahrefs-sitebulb.png")).toBe(
      "/og/compare-ahrefs-sitebulb.png",
    );
    expect(normalizeOgImagePath("/og/compare-brightlocal-whitespark.png")).toBe(
      "/og/compare-brightlocal-whitespark.png",
    );
    expect(normalizeOgImagePath("/og/compare-asana-sprout.png")).toBe(
      "/og/compare-asana-sprout.png",
    );
    expect(normalizeOgImagePath("/og/missing.png")).toBe("/og/home.png");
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
    // Default OG image fallback when omitted
    expect(head.meta).toContainEqual({
      property: "og:image",
      content: "https://mc.hustlelaunch.com/og/home.png",
    });

    // Static sitemap.xml (24 canonical URLs) & 1:1 bijection with PUBLIC_MARKETING_PATHS + robots.txt + llms.txt
    const sitemapXml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
    expect(sitemapXml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    const locMatches = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
    expect(locMatches).toEqual([
      "https://mc.hustlelaunch.com/",
      "https://mc.hustlelaunch.com/pricing",
      "https://mc.hustlelaunch.com/for-agencies",
      "https://mc.hustlelaunch.com/use-cases",
      "https://mc.hustlelaunch.com/use-cases/local-seo-audits",
      "https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits",
      "https://mc.hustlelaunch.com/use-cases/agency-client-portal",
      "https://mc.hustlelaunch.com/use-cases/dual-agency-and-client-crm",
      "https://mc.hustlelaunch.com/use-cases/social-approvals-and-reporting",
      "https://mc.hustlelaunch.com/use-cases/multi-surface-agency-operations",
      "https://mc.hustlelaunch.com/compare",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-screaming-frog-and-semrush",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-ahrefs-and-sitebulb",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-brightlocal-and-whitespark",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-hubspot-and-monday",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-buffer-and-clickup",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-asana-and-sprout-social",
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-basecamp-and-looker-studio",
      "https://mc.hustlelaunch.com/docs",
      "https://mc.hustlelaunch.com/security",
      "https://mc.hustlelaunch.com/terms",
      "https://mc.hustlelaunch.com/privacy",
      "https://mc.hustlelaunch.com/refunds",
    ]);
    expect(locMatches).toHaveLength(24);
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
    expect(robotsTxt).not.toContain("Disallow: /compare");
    expect(robotsTxt).not.toContain("Disallow: /docs");
    expect(robotsTxt).not.toContain("Disallow: /security");
    expect(robotsTxt).not.toContain("Disallow: /og");
    expect(robotsTxt).not.toContain("Disallow: /llms.txt");

    // Public llms.txt AI/AEO discovery contract
    const llmsTxt = readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8");
    expect(llmsTxt.length).toBeGreaterThanOrEqual(2_000);
    expect(llmsTxt.length).toBeLessThanOrEqual(32_000);
    expect(llmsTxt.startsWith("# Mission Control OS\n")).toBe(true);
    expect(llmsTxt).toContain("\n> ");
    expect(llmsTxt).toContain("## Honest Scope Boundaries");
    expect(llmsTxt).toContain("https://mc.hustlelaunch.com/sitemap.xml");
    expect(llmsTxt).toContain("https://github.com/Hustle-Launch/mission-control-os");
    expect(llmsTxt).toContain("sales@hustlelaunch.com");
    expect(llmsTxt).toContain("billing@hustlelaunch.com");
    expect(llmsTxt).toContain("`#aeo-preview`");
    expect(llmsTxt).toContain("`#surfaces-preview`");
    expect(llmsTxt).toContain("`#roi-worksheet`");
    expect(llmsTxt).toContain("`#security-inspector`");
    expect(llmsTxt).toContain("`#cli-builder`");
    expect(llmsTxt).toContain("`#migration-checklist`");
    expect(llmsTxt).toContain("`#plan-estimator`");
    expect(llmsTxt).toContain("`#stack-consolidation`");
    expect(llmsTxt).toContain("`#portal-seat-roi`");
    expect(llmsTxt).toContain("`#compare-brief`");
    expect(llmsTxt).toContain("`#migration`");
    expect(llmsTxt).toContain("`#rollout-bridge`");
    expect(llmsTxt).toContain("`#onboarding-timeline`");
    expect(llmsTxt).toContain("`?category=`");
    expect(llmsTxt).toContain("`?goal=`");
    expect(llmsTxt).toContain("`?seats=`");
    expect(llmsTxt).toContain("`?clients=`");
    expect(llmsTxt).toContain("`?locations=`");
    expect(llmsTxt).toContain("`?tools=`");
    expect(llmsTxt).toContain("`?mode=`");
    expect(llmsTxt).toContain("`?interval=`");
    expect(llmsTxt).toContain("`?maxPages=`");
    expect(llmsTxt).toContain("`?tab=`");
    expect(llmsTxt).toContain("`?preset=`");
    expect(llmsTxt).toContain("`?actor=`");
    expect(llmsTxt).toContain("`?aux=`");
    expect(llmsTxt).toContain("`?steps=`");
    expect(llmsTxt).toContain("`/docs?mode=...&interval=...&maxPages=...#cli-builder`");
    expect(llmsTxt).toContain(
      "`/security?tab=ssrf_guard&preset=...&aux=...&seats=...#security-inspector`",
    );
    expect(llmsTxt).toContain(
      "`/security?tab=tenant_scope&actor=...&seats=...#security-inspector`",
    );
    expect(llmsTxt).toContain("`/docs?steps=...&plan=...&seats=...#migration-checklist`");
    expect(llmsTxt).toContain("`/for-agencies?steps=...&plan=...&seats=...#migration-checklist`");
    expect(llmsTxt).toContain("`/for-agencies?plan=...&seats=...#onboarding-timeline`");
    expect(llmsTxt).toContain("`/compare/<slug>?plan=...&seats=...#compare-brief`");
    expect(llmsTxt).toContain("`/use-cases/<slug>?plan=...&seats=...#<anchor>`");
    expect(llmsTxt).toContain("`/?seats=...&clients=...#portal-seat-roi`");
    expect(llmsTxt).toContain("`#next-workflow`");
    expect(llmsTxt).toContain("`#next-comparison`");
    expect(llmsTxt).toContain("Copy scenario link");
    expect(llmsTxt).toContain("Copy ROI scenario link");
    expect(llmsTxt).toContain("Copy stack scenario link");
    expect(llmsTxt).toContain("Copy CLI plan link");
    expect(llmsTxt).toContain("Copy inspector scenario link");
    expect(llmsTxt).toContain("Copy checklist link");
    expect(llmsTxt).toContain("Copy timeline link");
    expect(llmsTxt).toContain("Copy comparison brief link");
    expect(llmsTxt).toContain("Copy workflow brief link");
    expect(llmsTxt).toContain("Copy seat-isolation link");
    expect(llmsTxt).toContain("`All comparisons`");
    expect(llmsTxt).toContain("`SEO & AEO Crawlers`");
    expect(llmsTxt).toContain("`Local SEO`");
    expect(llmsTxt).toContain("`Dual CRM & Portals`");
    expect(llmsTxt).toContain("`Social & Delivery PM`");
    expect(llmsTxt).toContain("partner-ready Markdown proposal summary");
    expect(llmsTxt).toContain("partner-ready Markdown verification summary");
    expect(llmsTxt).toContain("partner-ready Markdown readiness summary");
    expect(llmsTxt).toContain("partner-ready Markdown rollout plan");
    expect(llmsTxt).toContain("partner-ready Markdown seat plan summary");
    expect(llmsTxt).toContain("partner-ready Markdown consolidation summary");
    expect(llmsTxt).toContain("partner-ready Markdown rollout timeline");
    expect(llmsTxt).toContain("partner-ready Markdown workflow brief");
    expect(llmsTxt).toContain("partner-ready Markdown seat-isolation brief");
    expect(llmsTxt).toContain("partner-ready Markdown comparison brief");
    for (const id of PLAN_ORDER) {
      const p = PLANS[id];
      expect(llmsTxt).toContain(p.label);
      expect(llmsTxt).toContain(`$${p.priceMonthly}/month`);
      expect(llmsTxt).toContain(`${p.seats} agency staff seats`);
    }
    // Bidirectional exact URL-set check: every sitemap URL must appear verbatim in llms.txt,
    // and every mc.hustlelaunch.com URL in llms.txt must be hash-free and belong to sitemap.xml (or sitemap.xml / bare origin)
    const allowedLlmsUrls = new Set([
      ...locMatches,
      "https://mc.hustlelaunch.com",
      "https://mc.hustlelaunch.com/sitemap.xml",
    ]);
    const llmsUrls = (llmsTxt.match(/https:\/\/mc\.hustlelaunch\.com[^\s)`"']*/g) ?? []).map((u) =>
      u.replace(/[.,;:]$/, ""),
    );
    const llmsUrlSet = new Set(llmsUrls);
    for (const canonicalUrl of locMatches) {
      expect(llmsUrlSet.has(canonicalUrl)).toBe(true);
    }
    for (const cleaned of llmsUrls) {
      expect(cleaned).not.toContain("#");
      expect(cleaned).not.toContain("?");
      expect(allowedLlmsUrls.has(cleaned)).toBe(true);
    }
    for (const amt of llmsTxt.match(dollarAmountRe) ?? []) {
      expect(allowedMarketingDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(llmsTxt)).toBe(false);
    expect(internalRevenueLeakRe.test(llmsTxt)).toBe(false);
    expect(excludedClientNamesRe.test(llmsTxt)).toBe(false);
    expect(unshippedCertRe.test(llmsTxt)).toBe(false);
    expect(/signed https webhooks/i.test(llmsTxt)).toBe(false);
    expect(
      /https:\/\/mc\.hustlelaunch\.com\/(?:app|sign-in|sign-up|select-agency|onboarding|portal|api)\b/i.test(
        llmsTxt,
      ),
    ).toBe(false);
    expect(secretLeakRe.test(llmsTxt)).toBe(false);
    expect(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(llmsTxt)).toBe(false);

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

describe("plan-intent validateSearch, closed-allowlist attribution, buildPathWithPlan, buildAuthPath & session reconciliation", () => {
  test("closed-allowlist PlanAttributionSource accepts allowlisted IDs only and drops PII/XSS/prototype keys fail-closed", () => {
    expect(PLAN_ATTRIBUTION_SOURCES).toHaveLength(43);
    expect(ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE).toBe("for_agencies_onboarding");
    expect(ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES).toEqual([
      "pricing_rollout_bridge",
      "use_cases_rollout_bridge",
      "security_rollout_bridge",
      "docs_rollout_bridge",
    ]);
    expect(COMPARE_MIGRATION_BRIDGE_SOURCES).toHaveLength(8);
    expect(COMPARE_MIGRATION_BRIDGE_SOURCES).toEqual(
      COMPARE_LIST.map((cmp) => cmp.attributionSource),
    );
    for (const src of PLAN_ATTRIBUTION_SOURCES) {
      expect(isPlanAttributionSource(src)).toBe(true);
      expect(normalizePlanAttributionSource(` ${src.toUpperCase()} `)).toBe(src);
      const label = getPlanAttributionLabel(src);
      expect(label).not.toBeNull();
      expect(label!.length).toBeGreaterThan(0);
      expect(label!.length).toBeLessThanOrEqual(24);
    }

    for (const invalid of [
      "user@example.com",
      "<script>alert(1)</script>",
      "https://evil.example",
      "//evil.example",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "utm_campaign=launch",
      "compare_unknown",
      "",
      "   ",
      123,
      null,
      undefined,
      {},
    ]) {
      expect(isPlanAttributionSource(invalid)).toBe(false);
      expect(normalizePlanAttributionSource(invalid)).toBeNull();
      expect(getPlanAttributionLabel(invalid as never)).toBeNull();
    }

    expect(buildMarketingSearch("pro", "compare_seo_crawlers")).toEqual({
      plan: "pro",
      src: "compare_seo_crawlers",
    });
    expect(buildMarketingSearch(null, "compare")).toEqual({ src: "compare" });
    expect(buildMarketingSearch("bad" as never, "user@example.com" as never)).toEqual({});

    // resolveWidgetAttributionSource: preserves allowlisted incoming sources, upgrades generic hubs, fails closed on bad inputs
    expect(resolveWidgetAttributionSource(null, "compare_roi_worksheet", "compare")).toBe(
      "compare_roi_worksheet",
    );
    expect(resolveWidgetAttributionSource("compare", "compare_roi_worksheet", "compare")).toBe(
      "compare_roi_worksheet",
    );
    expect(resolveWidgetAttributionSource("pricing", "pricing_roi_worksheet", "pricing")).toBe(
      "pricing_roi_worksheet",
    );
    expect(resolveWidgetAttributionSource("use_cases", "compare_roi_worksheet", "compare")).toBe(
      "use_cases",
    );
    for (const cmp of COMPARE_LIST) {
      expect(
        resolveWidgetAttributionSource(cmp.attributionSource, "compare_roi_worksheet", "compare"),
      ).toBe(cmp.attributionSource);
      expect(
        resolveWidgetAttributionSource(
          ` ${cmp.attributionSource.toUpperCase()} `,
          "compare_roi_worksheet",
          "compare",
        ),
      ).toBe(cmp.attributionSource);
      // #migration bridges on all 8 /compare/* guides preserve per-guide attribution fail-closed
      // across /for-agencies#onboarding-timeline, /docs#cli-builder, and /docs#migration-checklist
      expect(
        resolveWidgetAttributionSource(
          cmp.attributionSource,
          "for_agencies_onboarding",
          "for_agencies",
        ),
      ).toBe(cmp.attributionSource);
      expect(
        resolveWidgetAttributionSource(cmp.attributionSource, "docs_cli_builder", "docs"),
      ).toBe(cmp.attributionSource);
      expect(
        resolveWidgetAttributionSource(cmp.attributionSource, "docs_checklist", "docs"),
      ).toBe(cmp.attributionSource);
      expect(
        validateStrictPlanSearch({ plan: "pro", src: cmp.attributionSource, rogue: "dropped" }),
      ).toEqual({ plan: "pro", src: cmp.attributionSource });
    }
    for (const extraSrc of [
      "for_agencies",
      "for_agencies_stack",
      "compare_stack",
      ...USE_CASE_LIST.map((uc) => uc.attributionSource),
      ...WORKFLOW_PREVIEW_ATTRIBUTION_SOURCES,
    ] as const) {
      expect(
        resolveWidgetAttributionSource(extraSrc, "compare_roi_worksheet", "compare"),
      ).toBe(extraSrc);
      expect(
        resolveWidgetAttributionSource(
          ` ${extraSrc.toUpperCase()} `,
          "compare_roi_worksheet",
          "compare",
        ),
      ).toBe(extraSrc);
      const label = getPlanAttributionLabel(extraSrc);
      expect(label).not.toBeNull();
      expect(label!.length).toBeLessThanOrEqual(24);
    }
    expect(WORKFLOW_PREVIEW_ATTRIBUTION_SOURCES).toHaveLength(6);
    expect(HOME_PORTAL_ROI_ATTRIBUTION_SOURCE).toBe("home");
    expect(ESTIMATOR_AND_HOME_ROI_BRIDGE_SOURCES).toEqual([
      "home",
      "pricing_estimator",
      "for_agencies_estimator",
    ]);
    for (const bridgeSrc of ESTIMATOR_AND_HOME_ROI_BRIDGE_SOURCES) {
      expect(resolveWidgetAttributionSource(bridgeSrc, "compare_roi_worksheet", "compare")).toBe(
        bridgeSrc,
      );
      expect(
        resolveWidgetAttributionSource(
          ` ${bridgeSrc.toUpperCase()} `,
          "compare_roi_worksheet",
          "compare",
        ),
      ).toBe(bridgeSrc);
      expect(
        validateStrictPlanSearch({ plan: "pro", src: bridgeSrc, evil: "dropped" }),
      ).toEqual({ plan: "pro", src: bridgeSrc });
      const label = getPlanAttributionLabel(bridgeSrc);
      expect(label).not.toBeNull();
      expect(label!.length).toBeLessThanOrEqual(24);
    }
    expect(
      resolveWidgetAttributionSource("home", "use_case_portal_preview", "use_case_client_portal"),
    ).toBe("home");
    expect(
      resolveWidgetAttributionSource(
        "use_case_client_portal",
        "use_case_portal_preview",
        "use_case_client_portal",
      ),
    ).toBe("use_case_portal_preview");
    expect(
      resolveWidgetAttributionSource(
        "injected@pii.example",
        "use_case_portal_preview",
        "use_case_client_portal",
      ),
    ).toBe("use_case_portal_preview");

    for (const cliUpstreamSrc of ["use_case_seo_audits", "use_case_aeo_audits"] as const) {
      expect(resolveWidgetAttributionSource(cliUpstreamSrc, "docs_cli_builder", "docs")).toBe(
        cliUpstreamSrc,
      );
    }
    expect(
      resolveWidgetAttributionSource(
        ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE,
        "docs_checklist",
        "docs",
      ),
    ).toBe("for_agencies_onboarding");
    expect(
      resolveWidgetAttributionSource(
        ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE,
        "compare_roi_worksheet",
        "compare",
      ),
    ).toBe("for_agencies_onboarding");
    for (const rolloutBridgeSrc of ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES) {
      expect(
        resolveWidgetAttributionSource(
          rolloutBridgeSrc,
          "for_agencies_onboarding",
          "for_agencies",
        ),
      ).toBe(rolloutBridgeSrc);
      expect(
        resolveWidgetAttributionSource(rolloutBridgeSrc, "compare_roi_worksheet", "compare"),
      ).toBe(rolloutBridgeSrc);
      expect(resolveWidgetAttributionSource(rolloutBridgeSrc, "docs_cli_builder", "docs")).toBe(
        rolloutBridgeSrc,
      );
      expect(resolveWidgetAttributionSource(rolloutBridgeSrc, "docs_checklist", "docs")).toBe(
        rolloutBridgeSrc,
      );
      expect(
        resolveWidgetAttributionSource(rolloutBridgeSrc, "pricing_estimator", "pricing"),
      ).toBe(rolloutBridgeSrc);
      expect(
        validateStrictPlanSearch({ plan: "pro", src: rolloutBridgeSrc, extra: "dropped" }),
      ).toEqual({ plan: "pro", src: rolloutBridgeSrc });
    }
    expect(
      resolveWidgetAttributionSource("for_agencies", "for_agencies_onboarding", "for_agencies"),
    ).toBe("for_agencies_onboarding");
    expect(
      resolveWidgetAttributionSource("bad@evil.com", "for_agencies_onboarding", "for_agencies"),
    ).toBe("for_agencies_onboarding");
    expect(resolveWidgetAttributionSource("docs", "docs_checklist", "docs")).toBe("docs_checklist");
    expect(resolveWidgetAttributionSource("bad@evil.com", "docs_checklist", "docs")).toBe(
      "docs_checklist",
    );
    expect(resolveWidgetAttributionSource("docs", "docs_cli_builder", "docs")).toBe(
      "docs_cli_builder",
    );
    expect(resolveWidgetAttributionSource("bad@evil.com", "docs_cli_builder", "docs")).toBe(
      "docs_cli_builder",
    );
    for (const badSrc of [
      "user@example.com",
      "https://evil.example",
      "<script>alert(1)</script>",
      "__proto__",
      "constructor",
      "unknown_source",
      "",
      123,
      {},
    ]) {
      expect(resolveWidgetAttributionSource(badSrc, "compare_roi_worksheet", "compare")).toBe(
        "compare_roi_worksheet",
      );
      expect(resolveWidgetAttributionSource(badSrc, "pricing_roi_worksheet", "pricing")).toBe(
        "pricing_roi_worksheet",
      );
    }

    // All 8 /compare/* detail pages share CompareDetailView with attributed /compare#roi-worksheet
    // and #migration rollout/CLI/checklist jump bridges
    const compareDetailSrc = readFileSync(
      new URL("../src/components/marketing/compare-detail-view.tsx", import.meta.url),
      "utf8",
    );
    expect(compareDetailSrc).toContain('to="/compare"');
    expect(compareDetailSrc).toContain('hash="roi-worksheet"');
    expect(compareDetailSrc).toContain("Calculate your stack ROI");
    expect(compareDetailSrc).toContain("buildCompareDetailBridgeSearches");
    expect(compareDetailSrc).toContain('to="/for-agencies"');
    expect(compareDetailSrc).toContain('hash="onboarding-timeline"');
    expect(compareDetailSrc).toContain('to="/docs"');
    expect(compareDetailSrc).toContain('hash="cli-builder"');
    expect(compareDetailSrc).toContain('hash="migration-checklist"');
    expect(compareDetailSrc).toContain('to="/security"');
    expect(compareDetailSrc).toContain('hash="security-inspector"');
    expect(compareDetailSrc).toContain("search={migrationBridgeSearch}");

    // /for-agencies (#stack-consolidation) & all 6 /use-cases/* detail pages bridge cleanly to /compare#roi-worksheet
    const stackWidgetSrc = readFileSync(
      new URL("../src/components/marketing/stack-consolidation-widget.tsx", import.meta.url),
      "utf8",
    );
    expect(stackWidgetSrc).toContain("showRoiWorksheetLink");
    expect(stackWidgetSrc).toContain('to="/compare"');
    expect(stackWidgetSrc).toContain('hash="roi-worksheet"');
    expect(stackWidgetSrc).toContain("Build partner-ready ROI summary");
    expect(stackWidgetSrc).toContain("formatStackConsolidationMarkdown");
    expect(stackWidgetSrc).toContain("search={ctaSearch}");

    const planEstimatorSrc = readFileSync(
      new URL("../src/components/marketing/plan-estimator.tsx", import.meta.url),
      "utf8",
    );
    expect(planEstimatorSrc).toContain("showRoiWorksheetLink");
    expect(planEstimatorSrc).toContain('to="/compare"');
    expect(planEstimatorSrc).toContain('hash="roi-worksheet"');
    expect(planEstimatorSrc).toContain("Model your full stack ROI");
    expect(planEstimatorSrc).toContain("formatPlanEstimatorMarkdown");
    expect(planEstimatorSrc).toContain("search={ctaSearch}");

    const pricingRouteSrc = readFileSync(
      new URL("../src/routes/pricing.tsx", import.meta.url),
      "utf8",
    );
    expect(pricingRouteSrc).toContain('attributionSource="pricing_estimator"');
    expect(pricingRouteSrc).toContain("showRoiWorksheetLink");

    const portalCardSrc = readFileSync(
      new URL("../src/components/marketing/portal-seat-roi-card.tsx", import.meta.url),
      "utf8",
    );
    expect(portalCardSrc).toContain('to="/use-cases/agency-client-portal"');
    expect(portalCardSrc).toContain('hash="portal-preview"');
    expect(portalCardSrc).toContain('to="/compare"');
    expect(portalCardSrc).toContain('hash="roi-worksheet"');
    expect(portalCardSrc).toContain("search={ctaSearch}");

    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies_stack"');
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies_estimator"');
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies_onboarding"');
    expect(forAgenciesSrc).toContain("showRoiWorksheetLink");

    const docsRouteSrc = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    expect(docsRouteSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(docsRouteSrc).toContain('genericHubSource="docs"');

    const checklistWidgetSrc = readFileSync(
      new URL("../src/components/marketing/migration-readiness-checklist.tsx", import.meta.url),
      "utf8",
    );
    expect(checklistWidgetSrc).toContain("resolveWidgetAttributionSource");
    expect(checklistWidgetSrc).toContain("incomingAttributionSource");

    // /compare already mounts #roi-worksheet directly below #stack-consolidation, so showRoiWorksheetLink stays omitted
    const compareHubSrc = readFileSync(
      new URL("../src/routes/compare.tsx", import.meta.url),
      "utf8",
    );
    expect(compareHubSrc).toContain('attributionSource="compare_stack"');
    expect(compareHubSrc).not.toContain("showRoiWorksheetLink");

    const useCaseDetailSrc = readFileSync(
      new URL("../src/components/marketing/use-case-detail-view.tsx", import.meta.url),
      "utf8",
    );
    expect(useCaseDetailSrc).toContain('to="/compare"');
    expect(useCaseDetailSrc).toContain('hash="roi-worksheet"');
    expect(useCaseDetailSrc).toContain("Calculate your stack ROI");
    expect(useCaseDetailSrc).toContain("Build partner-ready ROI summary");
    expect(useCaseDetailSrc).toContain("buildUseCaseDetailBridgeSearches");
    expect(useCaseDetailSrc).toContain('to="/docs"');
    expect(useCaseDetailSrc).toContain('hash="migration-checklist"');
    expect(useCaseDetailSrc).toContain('to="/security"');
    expect(useCaseDetailSrc).toContain('hash="security-inspector"');

    // All 6 interactive workflow preview widgets bridge cleanly to /compare#roi-worksheet with ctaSearch
    for (const widgetPath of [
      "../src/components/marketing/portal-crawl-preview-widget.tsx",
      "../src/components/marketing/workflow-preview-widget.tsx",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
    ]) {
      const previewSrc = readFileSync(new URL(widgetPath, import.meta.url), "utf8");
      expect(previewSrc).toContain('to="/compare"');
      expect(previewSrc).toContain('hash="roi-worksheet"');
      expect(previewSrc).toContain("Benchmark your stack ROI");
      expect(previewSrc).toContain("search={ctaSearch}");
    }
  });

  test("validatePlanSearch preserves Clerk/OAuth params, allowlists plan/src/next, and blocks case-variant & prototype mutation", () => {
    expect(
      validatePlanSearch({
        plan: "PRO",
        src: " COMPARE_SEO_CRAWLERS ",
        next: "/portal",
        __clerk_ticket: "tok_123",
        code: "oauth_code",
      }),
    ).toEqual({
      plan: "pro",
      src: "compare_seo_crawlers",
      next: "/portal",
      __clerk_ticket: "tok_123",
      code: "oauth_code",
    });

    // Drop arbitrary/PII/case-variant src, from, plan, next fail-closed while preserving Clerk callback state
    expect(
      validatePlanSearch({
        plan: "__proto__",
        src: "owner@agency.com",
        SRC: "pii@agency.com",
        from: "pii@agency.com",
        FROM: "compare_ahrefs_sitebulb",
        PLAN: "enterprise",
        NEXT: "//evil.example",
        next: "https://evil.example/portal",
        state: "abc",
      }),
    ).toEqual({
      state: "abc",
    });

    // Safe read-only `from` fallback into canonical `src` when `src` is absent; `src` takes strict precedence
    expect(
      validatePlanSearch({
        plan: "pro",
        from: "use_case_portal_preview",
        state: "ok",
      }),
    ).toEqual({
      plan: "pro",
      src: "use_case_portal_preview",
      state: "ok",
    });
    expect(
      validatePlanSearch({
        src: "invalid_pii@example.com",
        from: "compare_ahrefs_sitebulb",
      }),
    ).toEqual({});
    expect(
      validatePlanSearch({
        src: "compare_hubspot_monday",
        from: "compare_basecamp_looker",
      }),
    ).toEqual({
      src: "compare_hubspot_monday",
    });
    expect(validatePlanSearch({ from: "__proto__" })).toEqual({});
    expect(
      validateStrictPlanSearch({
        plan: "pro",
        from: "use_case_crawl_preview",
        extra: "dropped",
      }),
    ).toEqual({
      plan: "pro",
      src: "use_case_crawl_preview",
    });
    expect(
      validateSettingsSearch({
        plan: "starter",
        from: "compare_basecamp_looker",
      }),
    ).toEqual({
      plan: "starter",
      src: "compare_basecamp_looker",
    });
    for (const newSrc of [
      "docs",
      "docs_cli_builder",
      "docs_checklist",
      "for_agencies_checklist",
      "for_agencies_onboarding",
      "pricing_rollout_bridge",
      "use_cases_rollout_bridge",
      "security_rollout_bridge",
      "docs_rollout_bridge",
      "pricing_roi_worksheet",
      "compare_roi_worksheet",
      "security",
      "security_inspector",
      "compare_brightlocal_whitespark",
      "compare_asana_sprout",
      "use_case_aeo_preview",
      "use_case_crm_preview",
      "use_case_social_preview",
      "use_case_surfaces_preview",
    ] as const) {
      expect(
        validateStrictPlanSearch({
          plan: "pro",
          from: newSrc,
          unknown: "dropped",
        }),
      ).toEqual({
        plan: "pro",
        src: newSrc,
      });
      expect(
        validatePlanSearch({
          plan: "starter",
          from: newSrc,
          state: "ok",
        }),
      ).toEqual({
        plan: "starter",
        src: newSrc,
        state: "ok",
      });
      expect(
        validateSettingsSearch({
          plan: "enterprise",
          from: newSrc,
        }),
      ).toEqual({
        plan: "enterprise",
        src: newSrc,
      });
      expect(buildMarketingSearch("pro", newSrc)).toEqual({
        plan: "pro",
        src: newSrc,
      });
    }

    const protoPayload = JSON.parse(
      '{"__proto__":{"plan":"evil","src":"evil","polluted":true}}',
    ) as Record<string, unknown>;
    const sanitized = validatePlanSearch(protoPayload);
    expect(sanitized.plan).toBeUndefined();
    expect(sanitized.src).toBeUndefined();
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    expect(
      validateStrictPlanSearch({
        plan: "PRO",
        src: "COMPARE",
        evil: "1",
        email: "lead@agency.com",
        next: "/portal",
      }),
    ).toEqual({
      plan: "pro",
      src: "compare",
    });
    expect(
      validateStrictPlanSearch({ plan: "bad", src: "lead@agency.com", evil: "1" }),
    ).toEqual({});
    // Control/bidi/BOM chars are rejected fail-closed across plan-intent validators
    for (const smuggled of ["pro\n", "pro\r\n", "\tpro", "pro\x00", "pro\ufeff", "pro\u202e"]) {
      expect(validateStrictPlanSearch({ plan: smuggled })).toEqual({});
      expect(buildMarketingSearch(smuggled as never, "compare\n" as never)).toEqual({});
    }
    for (const smuggledSrc of ["compare\n", "\rcompare", "compare\t", "compare\x00", "compare\ufeff"]) {
      expect(normalizePlanAttributionSource(smuggledSrc)).toBeNull();
      expect(validateStrictPlanSearch({ src: smuggledSrc })).toEqual({});
    }

    expect(normalizeAuthNext("/portal")).toBe("/portal");
    expect(normalizeAuthNext(" /portal ")).toBe("/portal");
    expect(normalizeAuthNext("//evil.com/portal")).toBeNull();
    expect(normalizeAuthNext("/app")).toBeNull();
  });

  test("validateSettingsSearch sanitizes plan, src, billing, and bounded session_id", () => {
    expect(
      validateSettingsSearch({
        plan: "enterprise",
        src: "compare_agency_crm_portals",
        billing: "cancel",
        session_id: "cs_test_123",
        evil: "1",
      }),
    ).toEqual({
      plan: "enterprise",
      src: "compare_agency_crm_portals",
      billing: "cancel",
      session_id: "cs_test_123",
    });

    expect(
      validateSettingsSearch({
        plan: "bad",
        src: "user@example.com",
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

  test("buildPathWithPlan & buildAuthPath deduplicate params, preserve hash fragments, support src-only, and block open redirects", () => {
    expect(buildPathWithPlan("/onboarding", "pro")).toBe("/onboarding?plan=pro");
    expect(buildPathWithPlan("/onboarding", "pro", "compare_seo_crawlers")).toBe(
      "/onboarding?plan=pro&src=compare_seo_crawlers",
    );
    expect(buildPathWithPlan("/onboarding", null, "compare")).toBe("/onboarding?src=compare");
    expect(
      buildPathWithPlan("/app/settings?plan=starter&from=old_val&billing=cancel", "pro", "pricing"),
    ).toBe("/app/settings?plan=pro&billing=cancel&src=pricing");
    expect(buildPathWithPlan("/#pricing", "pro", "home")).toBe("/?plan=pro&src=home#pricing");
    expect(buildPathWithPlan("/app", null)).toBe("/app");
    expect(buildPathWithPlan("/app", null, "user@example.com" as never)).toBe("/app");
    expect(buildPathWithPlan("/app", "javascript:alert(1)" as never)).toBe("/app");
    expect(buildPathWithPlan("https://evil.example", "pro", "home")).toBe("/");
    expect(buildPathWithPlan("//evil.example", "pro", "home")).toBe("/");
    expect(buildPathWithPlan("/\\evil.example", "pro", "home")).toBe("/");
    expect(buildPathWithPlan("/onboarding\r\nLocation: https://evil.example", "pro")).toBe("/");

    expect(buildAuthPath("/sign-in", { plan: "pro", src: "compare", next: "/portal" })).toBe(
      "/sign-in?next=%2Fportal",
    );
    expect(buildAuthPath("/sign-up", { plan: "pro", src: "compare", next: null })).toBe(
      "/sign-up?plan=pro&src=compare",
    );
    expect(buildAuthPath("/sign-up", { plan: null, src: "compare", next: null })).toBe(
      "/sign-up?src=compare",
    );
    expect(buildAuthPath("/sign-in", { plan: null, src: null, next: null })).toBe("/sign-in");
  });

  test("reconcilePlanIntentSession handles plan + attribution across pendingOrgTask, user switches, org switches, and storage errors", () => {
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
      // 0. isLoaded: false is a complete no-op; invalid attribution never writes to storage
      savePlanIntent("pro");
      savePlanAttribution("compare_seo_crawlers");
      savePlanAttribution("pii@agency.com" as never);
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");
      reconcilePlanIntentSession({
        isLoaded: false,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      // 1. Anonymous user picking a plan on `/compare*` -> `/sign-up?plan=pro&src=...` keeps both
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      // 2. Pending org task before userId resolves (`"signed_in"` -> `"user_1"` -> `"org_A"`) MUST keep both
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: true,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: true,
        userId: "user_1",
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      // Transient null userId while still signed in / pending must NOT wipe user_1's intent or attribution
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: true,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      // 3. Initial org activation (null -> org_A) keeps both
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_A",
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("compare_seo_crawlers");

      // 4. Real org-to-org switch (org_A -> org_B) clears BOTH plan intent and attribution
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_B",
      });
      expect(loadPlanIntent()).toBeNull();
      expect(loadPlanAttribution()).toBeNull();

      // 5. Concrete user_1 -> user_2 switch clears both intent, attribution, and stale org marker
      savePlanIntent("enterprise");
      savePlanAttribution("compare_agency_crm_portals");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_2",
        orgId: "org_C",
      });
      expect(loadPlanIntent()).toBeNull();
      expect(loadPlanAttribution()).toBeNull();

      // Subsequent anonymous sign-out clears both markers cleanly, then new anonymous session saves cleanly
      savePlanIntent("starter");
      savePlanAttribution("compare_social_delivery");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBeNull();
      expect(loadPlanAttribution()).toBeNull();

      savePlanIntent("pro");
      savePlanAttribution("pricing_estimator");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");
      expect(loadPlanAttribution()).toBe("pricing_estimator");
      clearPlanAttribution();
      expect(loadPlanAttribution()).toBeNull();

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
      expect(loadPlanAttribution()).toBeNull();
      savePlanIntent("pro");
      savePlanAttribution("compare");
      clearPlanAttribution();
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
