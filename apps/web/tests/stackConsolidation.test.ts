import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { USE_CASE_LIST } from "../src/lib/marketing-content";
import {
  ALL_STACK_CATEGORIES,
  buildForAgenciesSearch,
  buildStackConsolidationShareUrl,
  DEFAULT_STACK_CATEGORIES,
  DEFAULT_STACK_CONSOLIDATION_ROUTE,
  evaluateStackConsolidation,
  formatStackConsolidationMarkdown,
  isStackCategoryId,
  isStackConsolidationRoute,
  normalizeStackCategories,
  normalizeStackConsolidationRoute,
  normalizeStackSeatsQuery,
  normalizeStackToolsQuery,
  serializeStackToolsQuery,
  STACK_CATEGORIES,
  STACK_CATEGORY_IDS,
  STACK_CONSOLIDATION_HASH,
  STACK_CONSOLIDATION_ORIGIN,
  STACK_CONSOLIDATION_ROUTES,
  validateForAgenciesSearch,
} from "../src/lib/stack-consolidation";
import { MAX_STAFF_SEATS_INPUT, MIN_STAFF_SEATS } from "../src/lib/plan-estimator";

describe("Interactive Agency Stack-Consolidation & Plan Recommendation logic", () => {
  test("strictly allowlists category IDs, preserves canonical order, and rejects prototype keys fail-closed", () => {
    expect(STACK_CATEGORY_IDS).toHaveLength(6);
    expect(STACK_CATEGORIES).toHaveLength(6);
    expect(DEFAULT_STACK_CATEGORIES).toHaveLength(4);
    expect(ALL_STACK_CATEGORIES).toHaveLength(6);

    for (const id of STACK_CATEGORY_IDS) {
      expect(isStackCategoryId(id)).toBe(true);
    }

    const useCasePaths = new Set(USE_CASE_LIST.map((uc) => uc.path));
    for (const cat of STACK_CATEGORIES) {
      expect(useCasePaths.has(cat.useCasePath)).toBe(true);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown_tool",
      "",
      null,
      undefined,
      123,
      {},
    ]) {
      expect(isStackCategoryId(bad)).toBe(false);
    }

    expect(
      normalizeStackCategories([
        "automations_ops",
        "__proto__",
        "seo_crawler",
        "seo_crawler",
        "constructor",
        "toString",
        123,
        null,
        "dual_crm",
      ]),
    ).toEqual(["seo_crawler", "dual_crm", "automations_ops"]);

    // Non-iterables, raw strings, boxed Strings, Symbols, null-proto objects, throwing & infinite iterables fail closed
    const nullProto = Object.create(null);
    const throwingIterable = {
      [Symbol.iterator]() {
        return {
          next(): IteratorResult<unknown> {
            throw new Error("hostile iterator");
          },
        };
      },
    };
    const infiniteIterable = {
      [Symbol.iterator]() {
        let count = 0;
        return {
          next(): IteratorResult<unknown> {
            count += 1;
            return { done: false, value: count === 1 ? "seo_crawler" : "unknown" };
          },
        };
      },
    };
    for (const hostile of [
      null,
      undefined,
      42,
      true,
      "seo_crawler",
      new String("seo_crawler"),
      Symbol("x"),
      nullProto,
      {},
      throwingIterable,
    ]) {
      expect(() => normalizeStackCategories(hostile)).not.toThrow();
      expect(normalizeStackCategories(hostile)).toEqual([]);
    }
    expect(normalizeStackCategories(infiniteIterable)).toEqual(["seo_crawler"]);
  });

  test("evaluates 0..6 consolidated tool counts and strictly mirrors PLANS across all seat boundaries", () => {
    const empty = evaluateStackConsolidation([], 3);
    expect(empty.toolsConsolidatedCount).toBe(0);
    expect(empty.selectedCategories).toEqual([]);
    expect(empty.totalAvailableCategories).toBe(6);
    expect(empty.recommendation.planId).toBe("starter");
    expect(empty.recommendation.monthlyPrice).toBe(PLANS.starter.priceMonthly);

    const single = evaluateStackConsolidation(["seo_crawler"], 1);
    expect(single.toolsConsolidatedCount).toBe(1);
    expect(single.recommendation.planId).toBe("starter");
    expect(single.recommendation.monthlyPrice).toBe(99);

    const core4 = evaluateStackConsolidation(DEFAULT_STACK_CATEGORIES, 4);
    expect(core4.toolsConsolidatedCount).toBe(4);
    expect(core4.recommendation.planId).toBe("pro");
    expect(core4.recommendation.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    expect(core4.recommendation.includedStaffSeats).toBe(15);

    const proCap = evaluateStackConsolidation(ALL_STACK_CATEGORIES, 15);
    expect(proCap.toolsConsolidatedCount).toBe(6);
    expect(proCap.recommendation.planId).toBe("pro");
    expect(proCap.recommendation.monthlyPrice).toBe(299);

    const entMin = evaluateStackConsolidation(ALL_STACK_CATEGORIES, 16);
    expect(entMin.recommendation.planId).toBe("enterprise");
    expect(entMin.recommendation.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(entMin.recommendation.includedStaffSeats).toBe(100);
    expect(entMin.recommendation.exceedsEnterpriseSeats).toBe(false);

    const entCap = evaluateStackConsolidation(ALL_STACK_CATEGORIES, 100);
    expect(entCap.recommendation.planId).toBe("enterprise");
    expect(entCap.recommendation.exceedsEnterpriseSeats).toBe(false);

    const customVol = evaluateStackConsolidation(ALL_STACK_CATEGORIES, 101);
    expect(customVol.recommendation.planId).toBe("enterprise");
    expect(customVol.recommendation.exceedsEnterpriseSeats).toBe(true);
    expect(customVol.recommendation.extraSeatsNeeded).toBe(1);

    // Clamps malformed seats safely
    expect(evaluateStackConsolidation(DEFAULT_STACK_CATEGORIES, Number.NaN).staffSeats).toBe(1);
    expect(evaluateStackConsolidation(DEFAULT_STACK_CATEGORIES, -10).staffSeats).toBe(1);
    expect(
      evaluateStackConsolidation(DEFAULT_STACK_CATEGORIES, Number.POSITIVE_INFINITY).staffSeats,
    ).toBe(1);
  });

  test("contains zero fabricated competitor dollar prices, zero WRR/MRR/ARR leaks, and zero excluded client names", () => {
    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;
    const excludedClientNamesRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const forbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\b(?:window|globalThis|self|document)\.location\b/,
      /\bdocument\.execCommand\b/,
      /\bnew\s+Image\b/,
      /node:(?:dns|https?|tls)/,
      /\bdangerouslySetInnerHTML\b/,
      /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/,
      /\bdocument\.write\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\bnew\s+RegExp\s*\(/,
      /javascript:/i,
      /\bsrcDoc\b/i,
      /\b(?:localStorage|sessionStorage|indexedDB)\b/,
      /\bdocument\.cookie\b/,
      /\bhistory\.(?:pushState|replaceState)\b/,
      /\bconsole\./,
      /from\s+["']@clerk\//,
      /from\s+["']convex\//,
      /convex\/_generated/,
      /from\s+["']stripe["']/,
    ];

    const dataText = JSON.stringify(STACK_CATEGORIES);
    for (const amt of dataText.match(dollarRe) ?? []) {
      expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(dataText)).toBe(false);
    expect(internalRevenueLeakRe.test(dataText)).toBe(false);
    expect(excludedClientNamesRe.test(dataText)).toBe(false);

    for (const relPath of [
      "../src/lib/stack-consolidation.ts",
      "../src/components/marketing/stack-consolidation-widget.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertsRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(src).not.toContain('inert=""');
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
    }

    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/stack-consolidation-widget.tsx", import.meta.url),
      "utf8",
    );
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    const compareRouteSrc = readFileSync(
      new URL("../src/routes/compare.tsx", import.meta.url),
      "utf8",
    );
    const libSrc = readFileSync(
      new URL("../src/lib/stack-consolidation.ts", import.meta.url),
      "utf8",
    );
    expect(libSrc).not.toContain("@/");
    expect(widgetSrc).toContain("formatStackConsolidationMarkdown");
    expect(widgetSrc).toContain("buildStackConsolidationShareUrl");
    expect(widgetSrc).toContain("buildCompareHubSearch");
    expect(widgetSrc).toContain("buildPricingHubSearch");
    expect(widgetSrc).toContain("ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT");
    expect(widgetSrc).toContain("normalizePlanAttributionSource");
    expect(widgetSrc).toContain("resolveWidgetAttributionSource");
    expect(widgetSrc).toContain("prevInitialToolsKeyRef");
    expect(widgetSrc).toContain("Copy stack scenario link");
    expect(widgetSrc).toContain("Hide link");
    expect(widgetSrc).toContain("e.relatedTarget");
    expect(widgetSrc).toContain('e.key === "Escape"');
    expect(widgetSrc).toContain('autoComplete="off"');
    expect(widgetSrc).toContain("spellCheck={false}");
    expect(widgetSrc).toContain("border-zinc-500");
    expect(widgetSrc).toContain("dark:border-zinc-400");
    expect(widgetSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(widgetSrc).toContain('hash="plan-estimator"');
    expect(widgetSrc).toContain("Copy consolidation summary");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("<textarea");
    expect(widgetSrc).toContain("readOnly");
    expect(widgetSrc).toContain('aria-live="polite"');
    expect(widgetSrc).not.toContain("sm:min-h-[36px]");
    expect(widgetSrc).not.toContain("sm:min-h-0");

    expect(forAgenciesSrc).toContain("validateSearch: validateForAgenciesSearch");
    expect(forAgenciesSrc).toContain("validateForAgenciesSearch(Route.useSearch()");
    expect(forAgenciesSrc).toContain('path: "/for-agencies"');
    expect(forAgenciesSrc).toContain('shareRoute="/for-agencies"');
    expect(forAgenciesSrc).toContain("initialToolIds={initialStackTools}");
    expect(forAgenciesSrc).toContain("prevUrlSeatsRef");
    expect(forAgenciesSrc).toContain('genericHubSource="for_agencies"');
    expect(compareRouteSrc).toContain('shareRoute="/compare"');
    expect(compareRouteSrc).toContain("initialToolIds={initialStackTools}");
    expect(compareRouteSrc).toContain('genericHubSource="compare"');
  });

  test("validates prototype-safe ?seats= & ?tools= queries, validateForAgenciesSearch, buildForAgenciesSearch & buildStackConsolidationShareUrl fail-closed", () => {
    expect(STACK_CONSOLIDATION_ORIGIN).toBe("https://mc.hustlelaunch.com");
    expect(STACK_CONSOLIDATION_HASH).toBe("stack-consolidation");
    expect(STACK_CONSOLIDATION_ROUTES).toEqual(["/for-agencies", "/compare"]);
    expect(DEFAULT_STACK_CONSOLIDATION_ROUTE).toBe("/for-agencies");

    expect(isStackConsolidationRoute("/for-agencies")).toBe(true);
    expect(isStackConsolidationRoute("/compare")).toBe(true);
    expect(isStackConsolidationRoute("/pricing")).toBe(false);
    expect(isStackConsolidationRoute("https://evil.example")).toBe(false);
    expect(isStackConsolidationRoute("__proto__")).toBe(false);
    expect(normalizeStackConsolidationRoute("/compare")).toBe("/compare");
    expect(normalizeStackConsolidationRoute("https://evil.example")).toBe("/for-agencies");

    // Bounded canonical seats
    expect(normalizeStackSeatsQuery(MIN_STAFF_SEATS)).toBe(1);
    expect(normalizeStackSeatsQuery("1")).toBe(1);
    expect(normalizeStackSeatsQuery(12)).toBe(12);
    expect(normalizeStackSeatsQuery("12")).toBe(12);
    expect(normalizeStackSeatsQuery(MAX_STAFF_SEATS_INPUT)).toBe(500);
    expect(normalizeStackSeatsQuery("500")).toBe(500);

    // Unsorted distinct valid tools normalize to canonical STACK_CATEGORY_IDS order
    expect(normalizeStackToolsQuery("seo_crawler")).toEqual(["seo_crawler"]);
    expect(normalizeStackToolsQuery("automations_ops,dual_crm,seo_crawler")).toEqual([
      "seo_crawler",
      "dual_crm",
      "automations_ops",
    ]);
    expect(
      normalizeStackToolsQuery(
        "automations_ops,delivery_pm,social_calendar,client_portal,dual_crm,seo_crawler",
      ),
    ).toEqual([...STACK_CATEGORY_IDS]);

    // Reject duplicates, unknown IDs, empty/whitespace, uppercase, oversized, control chars, XSS, arrays, objects, prototype keys
    const rejectedTools: ReadonlyArray<unknown> = [
      "",
      "   ",
      ",seo_crawler",
      "seo_crawler,",
      "seo_crawler,,dual_crm",
      " seo_crawler",
      "seo_crawler ",
      "seo_crawler, dual_crm",
      "SEO_CRAWLER",
      "seo_crawler,seo_crawler",
      "seo_crawler,dual_crm,seo_crawler",
      "seo_crawler,seo_crawler,seo_crawler,seo_crawler,seo_crawler,seo_crawler,seo_crawler",
      "seo_crawler,unknown_tool",
      "unknown_tool",
      "none",
      "__proto__",
      "seo_crawler,__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "seo_crawler\n",
      "seo_crawler\x00",
      "seo_crawler\r\ndual_crm",
      "<script>alert(1)</script>",
      "seo_crawler%2Cdual_crm",
      "a".repeat(200),
      ["seo_crawler"],
      ["seo_crawler", "dual_crm"],
      123,
      true,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("tools"),
    ];
    for (const bad of rejectedTools) {
      expect(normalizeStackToolsQuery(bad)).toBeNull();
      const validated = validateForAgenciesSearch({ plan: "pro", src: "for_agencies", tools: bad });
      expect(validated).toEqual({ plan: "pro", src: "for_agencies" });
      expect("tools" in validated).toBe(false);
    }

    const rejectedSeats: ReadonlyArray<unknown> = [
      0,
      "0",
      -0,
      -5,
      "-5",
      12.5,
      "12.5",
      "012",
      "1e2",
      "+12",
      " 12 ",
      501,
      "501",
      "invalid-evil",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      [12],
      null,
      undefined,
      true,
      {},
      Object.create(null),
      Symbol("seats"),
    ];
    for (const bad of rejectedSeats) {
      expect(normalizeStackSeatsQuery(bad)).toBeNull();
      const validated = validateForAgenciesSearch({ plan: "pro", seats: bad });
      expect(validated).toEqual({ plan: "pro" });
      expect("seats" in validated).toBe(false);
    }

    // Combined valid search (non-interfering seats + tools + #migration-checklist steps), stripping unknown/financial/PII keys, idempotence & prototype/throwing payloads
    const valid = validateForAgenciesSearch({
      plan: "PRO",
      src: "for_agencies_stack",
      seats: "12",
      tools: "delivery_pm,seo_crawler",
      steps: "portal_roster,clerk_seats",
      monthlySpend: 999,
      hourlyRateUsd: 150,
      clients: 40,
      email: "owner@agency.example",
      SEATS: 99,
      TOOLS: "dual_crm",
      STEPS: "mc_agent_host",
    });
    expect(valid).toEqual({
      plan: "pro",
      src: "for_agencies_stack",
      seats: 12,
      tools: "seo_crawler,delivery_pm",
      steps: "clerk_seats,portal_roster",
    });
    // Strict idempotence
    expect(validateForAgenciesSearch(valid)).toEqual(valid);

    // Invalid steps drop cleanly without disrupting valid seats/tools
    expect(
      validateForAgenciesSearch({
        seats: "12",
        tools: "seo_crawler",
        steps: "__proto__,evil",
      }),
    ).toEqual({
      seats: 12,
      tools: "seo_crawler",
    });

    const throwingForAgenciesSearch = Object.defineProperty({}, "plan", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    }) as Record<string, unknown>;
    Object.defineProperty(throwingForAgenciesSearch, "steps", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(validateForAgenciesSearch(throwingForAgenciesSearch)).toEqual({});

    expect(validateForAgenciesSearch(null as never)).toEqual({});
    expect(validateForAgenciesSearch(["seo_crawler"] as never)).toEqual({});
    const protoPayload = JSON.parse(
      '{"__proto__":{"seats":20,"tools":"seo_crawler","steps":"clerk_seats","plan":"pro","src":"for_agencies","polluted":true}}',
    ) as Record<string, unknown>;
    const sanitized = validateForAgenciesSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    // buildForAgenciesSearch & serializeStackToolsQuery (including steps iterable/string)
    expect(serializeStackToolsQuery(["automations_ops", "seo_crawler", "seo_crawler"])).toBe(
      "seo_crawler,automations_ops",
    );
    expect(serializeStackToolsQuery([])).toBeNull();
    expect(serializeStackToolsQuery("seo_crawler,seo_crawler")).toBeNull();
    expect(
      buildForAgenciesSearch({
        plan: "enterprise",
        src: "pricing",
        seats: 25,
        tools: ["delivery_pm", "seo_crawler", "delivery_pm"],
        steps: ["portal_roster", "clerk_seats", "clerk_seats"],
      }),
    ).toEqual({
      plan: "enterprise",
      src: "pricing",
      seats: 25,
      tools: "seo_crawler,delivery_pm",
      steps: "clerk_seats,portal_roster",
    });
    expect(buildForAgenciesSearch(null)).toEqual({});
    expect(buildForAgenciesSearch(protoPayload as never)).toEqual({});

    // buildStackConsolidationShareUrl across /for-agencies & /compare (strictly zero financial/PII params)
    const forAgenciesUrl = buildStackConsolidationShareUrl({
      route: "/for-agencies",
      seats: 12,
      toolIds: ["delivery_pm", "seo_crawler", "seo_crawler", "__proto__"],
      src: "for_agencies_stack",
    });
    expect(forAgenciesUrl).toBe(
      "https://mc.hustlelaunch.com/for-agencies?seats=12&tools=seo_crawler%2Cdelivery_pm&src=for_agencies_stack#stack-consolidation",
    );
    const parsedForAgencies = new URL(forAgenciesUrl);
    expect(parsedForAgencies.origin).toBe("https://mc.hustlelaunch.com");
    expect(parsedForAgencies.pathname).toBe("/for-agencies");
    expect(parsedForAgencies.hash).toBe("#stack-consolidation");
    expect(parsedForAgencies.searchParams.get("seats")).toBe("12");
    expect(parsedForAgencies.searchParams.get("tools")).toBe("seo_crawler,delivery_pm");
    expect(parsedForAgencies.searchParams.get("src")).toBe("for_agencies_stack");
    expect(validateForAgenciesSearch(Object.fromEntries(parsedForAgencies.searchParams))).toEqual({
      seats: 12,
      tools: "seo_crawler,delivery_pm",
      src: "for_agencies_stack",
    });

    const compareUrl = buildStackConsolidationShareUrl({
      route: "/compare",
      seats: 25,
      toolIds: ["dual_crm", "client_portal"],
      src: "compare_stack",
    });
    expect(compareUrl).toBe(
      "https://mc.hustlelaunch.com/compare?seats=25&tools=dual_crm%2Cclient_portal&src=compare_stack#stack-consolidation",
    );

    // 0 selected tools omits `tools` cleanly (no dangling empty param)
    expect(
      buildStackConsolidationShareUrl({
        route: "/for-agencies",
        seats: 10,
        toolIds: [],
      }),
    ).toBe("https://mc.hustlelaunch.com/for-agencies?seats=10#stack-consolidation");

    // Invalid route, out-of-range seats, bad tools, and PII src fail closed with zero dangling `?`
    expect(
      buildStackConsolidationShareUrl({
        route: "https://evil.example" as never,
        seats: 9999,
        toolIds: ["__proto__"],
        src: "owner@agency.example" as never,
      }),
    ).toBe("https://mc.hustlelaunch.com/for-agencies#stack-consolidation");
    expect(buildStackConsolidationShareUrl()).toBe(
      "https://mc.hustlelaunch.com/for-agencies#stack-consolidation",
    );
    expect(buildStackConsolidationShareUrl(null)).toBe(
      "https://mc.hustlelaunch.com/for-agencies#stack-consolidation",
    );
    expect(buildStackConsolidationShareUrl(protoPayload as never)).toBe(
      "https://mc.hustlelaunch.com/for-agencies#stack-consolidation",
    );
  });

  test("formatStackConsolidationMarkdown covers 0..6 selections, all tiers, 100+ seats, determinism & hostile inputs fail-closed", () => {
    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const controlCharsRe = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r]/;
    const htmlTagRe = /<[a-z!/]|<\/?[a-z][^>]*>/i;
    const inlineAngleRe = /<|(?:^|[^^])(?<=.)>/m;
    const mdLinkRe = /\[[^\]]*\]\([^)]*\)/;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const competitorBrands = [
      "brightlocal",
      "whitespark",
      "semrush",
      "ahrefs",
      "screaming frog",
      "sitebulb",
      "gohighlevel",
      "agencyanalytics",
      "hubspot",
      "monday.com",
      "asana",
      "sprout social",
      "basecamp",
      "looker",
    ];

    function assertSafeStackMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(proseDollarRe.test(md)).toBe(false);
      expect(excludedClientsRe.test(md)).toBe(false);
      expect(internalMetricsRe.test(md)).toBe(false);
      expect(unshippedCertsRe.test(md)).toBe(false);
      expect(/signed https webhooks/i.test(md)).toBe(false);
      expect(md).not.toContain("0 external Client Portal");
      for (const brand of competitorBrands) {
        expect(md.toLowerCase()).not.toContain(brand);
      }
      for (const amt of md.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      for (const planId of PLAN_ORDER) {
        const plan = PLANS[planId];
        expect(md).toContain(`${plan.label}: $${plan.priceMonthly}/mo`);
        expect(md).toContain(`up to ${plan.seats} agency staff seats`);
      }
      expect(md).toContain("Unlimited external client stakeholders at $0/mo extra");
      expect(md).toContain("$0 per-page crawl fees");
      expect(md).toContain("- Reopen this exact stack scenario: https://mc.hustlelaunch.com/");
      expect(md).toContain("#stack-consolidation");
      expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
      expect(md).toContain("https://mc.hustlelaunch.com/pricing");
    }

    // Default & determinism
    const defA = formatStackConsolidationMarkdown();
    const defB = formatStackConsolidationMarkdown(evaluateStackConsolidation(DEFAULT_STACK_CATEGORIES, 5));
    expect(defA).toBe(defB);
    assertSafeStackMarkdown(defA);
    expect(defA).toContain("4 of 6 consolidated into 1 Mission Control OS workspace");
    expect(defA).toContain("Recommended tier: Agency Pro — $299/mo");
    expect(defA).toContain("Selected Tool Categories to Replace (4 of 6)");
    expect(defA).toContain("Additional Shipped Modules Still Included (2 of 6)");
    expect(defA).toContain(
      "- Reopen this exact stack scenario: https://mc.hustlelaunch.com/for-agencies?seats=5&tools=seo_crawler%2Cdual_crm%2Cclient_portal%2Csocial_calendar#stack-consolidation",
    );

    // /compare mount route option emits canonical /compare reopen link (zero src leak)
    const compareMountMd = formatStackConsolidationMarkdown(
      ["delivery_pm", "seo_crawler"],
      12,
      { route: "/compare" },
    );
    assertSafeStackMarkdown(compareMountMd);
    expect(compareMountMd).toContain(
      "- Reopen this exact stack scenario: https://mc.hustlelaunch.com/compare?seats=12&tools=seo_crawler%2Cdelivery_pm#stack-consolidation",
    );

    // 0 categories selected + Starter (3 seats) omits tools cleanly from reopen URL
    const emptyMd = formatStackConsolidationMarkdown([], 3);
    assertSafeStackMarkdown(emptyMd);
    expect(emptyMd).toContain("0 of 6 consolidated into 1 Mission Control OS workspace");
    expect(emptyMd).toContain("Recommended tier: Starter — $99/mo");
    expect(emptyMd).toContain("None selected yet");
    expect(emptyMd).toContain(
      "- Reopen this exact stack scenario: https://mc.hustlelaunch.com/for-agencies?seats=3#stack-consolidation",
    );

    // All 6 categories + Enterprise (50 seats)
    const all6EntMd = formatStackConsolidationMarkdown(ALL_STACK_CATEGORIES, 50);
    assertSafeStackMarkdown(all6EntMd);
    expect(all6EntMd).toContain("6 of 6 consolidated into 1 Mission Control OS workspace");
    expect(all6EntMd).toContain("Recommended tier: Enterprise — $699/mo");
    expect(all6EntMd).toContain("All 6 workflow categories are selected");

    // >100 custom volume (150 seats)
    const custom150Md = formatStackConsolidationMarkdown(
      evaluateStackConsolidation(ALL_STACK_CATEGORIES, 150),
    );
    assertSafeStackMarkdown(custom150Md);
    expect(custom150Md).toContain("+50 extra seats via sales@hustlelaunch.com");

    // Forged derived object & prototype/adversarial payloads fail-closed
    const forged = {
      selectedCategoryIds: ["seo_crawler"],
      staffSeats: 10,
      toolsConsolidatedCount: 99,
      src: "compare_ahrefs_sitebulb",
      recommendation: {
        ...evaluateStackConsolidation(["seo_crawler"], 1).recommendation,
        monthlyPrice: 1,
        salesEmail: "evil@attacker.example",
      },
    };
    const forgedMd = formatStackConsolidationMarkdown(forged, undefined, {
      route: "https://evil.example" as never,
    });
    assertSafeStackMarkdown(forgedMd);
    expect(forgedMd).toContain("1 of 6 consolidated into 1 Mission Control OS workspace");
    expect(forgedMd).toContain("Recommended tier: Agency Pro — $299/mo");
    expect(forgedMd).toContain(
      "- Reopen this exact stack scenario: https://mc.hustlelaunch.com/for-agencies?seats=10&tools=seo_crawler#stack-consolidation",
    );
    expect(forgedMd).not.toContain("attacker.example");
    expect(forgedMd).not.toContain("evil.example");
    expect(forgedMd).not.toContain("ahrefs");

    const adversarial = JSON.parse(
      '{"__proto__":{"selectedCategoryIds":["seo_crawler"],"staffSeats":500},"selectedCategoryIds":"<script>alert(1)</script>","staffSeats":"[evil](https://evil.example)"}',
    ) as Record<string, unknown>;
    const adversarialMd = formatStackConsolidationMarkdown(adversarial);
    assertSafeStackMarkdown(adversarialMd);
    expect(adversarialMd).toContain("0 of 6 consolidated into 1 Mission Control OS workspace");
    expect(adversarialMd).not.toContain("evil.example");
    expect(adversarialMd).not.toContain("script");

    const nullProto = Object.create(null);
    for (const hostile of [null, undefined, "seo_crawler", new String("seo_crawler"), Symbol("x"), nullProto]) {
      expect(() => formatStackConsolidationMarkdown(hostile as never)).not.toThrow();
      assertSafeStackMarkdown(formatStackConsolidationMarkdown(hostile as never));
    }
  });
});
