import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { USE_CASE_LIST } from "../src/lib/marketing-content";
import {
  ALL_STACK_CATEGORIES,
  DEFAULT_STACK_CATEGORIES,
  evaluateStackConsolidation,
  formatStackConsolidationMarkdown,
  isStackCategoryId,
  normalizeStackCategories,
  STACK_CATEGORIES,
  STACK_CATEGORY_IDS,
} from "../src/lib/stack-consolidation";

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
    expect(widgetSrc).toContain("formatStackConsolidationMarkdown");
    expect(widgetSrc).toContain("ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT");
    expect(widgetSrc).toContain("normalizePlanAttributionSource");
    expect(widgetSrc).toContain("Copy consolidation summary");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("<textarea");
    expect(widgetSrc).toContain("readOnly");
    expect(widgetSrc).toContain('aria-live="polite"');
    expect(widgetSrc).not.toContain("sm:min-h-[36px]");
    expect(widgetSrc).not.toContain("sm:min-h-0");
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

    // 0 categories selected + Starter (3 seats)
    const emptyMd = formatStackConsolidationMarkdown([], 3);
    assertSafeStackMarkdown(emptyMd);
    expect(emptyMd).toContain("0 of 6 consolidated into 1 Mission Control OS workspace");
    expect(emptyMd).toContain("Recommended tier: Starter — $99/mo");
    expect(emptyMd).toContain("None selected yet");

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
      recommendation: {
        ...evaluateStackConsolidation(["seo_crawler"], 1).recommendation,
        monthlyPrice: 1,
        salesEmail: "evil@attacker.example",
      },
    };
    const forgedMd = formatStackConsolidationMarkdown(forged);
    assertSafeStackMarkdown(forgedMd);
    expect(forgedMd).toContain("1 of 6 consolidated into 1 Mission Control OS workspace");
    expect(forgedMd).toContain("Recommended tier: Agency Pro — $299/mo");
    expect(forgedMd).not.toContain("attacker.example");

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
