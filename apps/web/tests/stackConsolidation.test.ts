import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import { USE_CASE_LIST } from "../src/lib/marketing-content";
import {
  ALL_STACK_CATEGORIES,
  DEFAULT_STACK_CATEGORIES,
  evaluateStackConsolidation,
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
    const excludedClientNamesRe = /\b(jennings|mack['’]?s\s+shack|king['’]?s\s+roofing|monarch)\b/i;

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
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(src).not.toContain("dangerouslySetInnerHTML");
    }
  });
});
