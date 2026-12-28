import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import {
  clampClientPortalUsers,
  clampStaffSeats,
  DEFAULT_STAFF_SEATS,
  ESTIMATOR_SALES_EMAIL,
  ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
  formatPlanEstimatorMarkdown,
  initialStaffSeatsForPlan,
  MAX_CLIENT_PORTAL_USERS_INPUT,
  MAX_STAFF_SEATS_INPUT,
  recommendAgencyPlan,
  sliderPositionToStaffSeats,
  STAFF_SLIDER_MAX,
  staffSeatsToSliderPosition,
} from "../src/lib/plan-estimator";

describe("Agency Seat & Plan Estimator (strict plans.ts parity)", () => {
  test("recommends exact tier across all staff seat boundaries (1, 3, 4, 15, 16, 100, 101, 250)", () => {
    const s1 = recommendAgencyPlan(1, 10);
    expect(s1.planId).toBe("starter");
    expect(s1.monthlyPrice).toBe(PLANS.starter.priceMonthly);
    expect(s1.includedStaffSeats).toBe(3);
    expect(s1.headroomSeats).toBe(2);
    expect(s1.exceedsEnterpriseSeats).toBe(false);
    expect(s1.effectivePerSeatMonthly).toBe(99);

    const s3 = recommendAgencyPlan(3, 10);
    expect(s3.planId).toBe("starter");
    expect(s3.monthlyPrice).toBe(99);
    expect(s3.headroomSeats).toBe(0);
    expect(s3.exceedsEnterpriseSeats).toBe(false);

    const s4 = recommendAgencyPlan(4, 20);
    expect(s4.planId).toBe("pro");
    expect(s4.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    expect(s4.includedStaffSeats).toBe(15);
    expect(s4.headroomSeats).toBe(11);
    expect(s4.exceedsEnterpriseSeats).toBe(false);

    const s15 = recommendAgencyPlan(15, 50);
    expect(s15.planId).toBe("pro");
    expect(s15.monthlyPrice).toBe(299);
    expect(s15.headroomSeats).toBe(0);
    expect(s15.exceedsEnterpriseSeats).toBe(false);

    const s16 = recommendAgencyPlan(16, 40);
    expect(s16.planId).toBe("enterprise");
    expect(s16.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(s16.includedStaffSeats).toBe(100);
    expect(s16.headroomSeats).toBe(84);
    expect(s16.exceedsEnterpriseSeats).toBe(false);

    const s100 = recommendAgencyPlan(100, 200);
    expect(s100.planId).toBe("enterprise");
    expect(s100.monthlyPrice).toBe(699);
    expect(s100.headroomSeats).toBe(0);
    expect(s100.exceedsEnterpriseSeats).toBe(false);

    const s101 = recommendAgencyPlan(101, 200);
    expect(s101.planId).toBe("enterprise");
    expect(s101.monthlyPrice).toBe(699);
    expect(s101.includedStaffSeats).toBe(100);
    expect(s101.headroomSeats).toBe(0);
    expect(s101.exceedsEnterpriseSeats).toBe(true);
    expect(s101.extraSeatsNeeded).toBe(1);
    expect(s101.effectivePerSeatMonthly).toBeNull();
    expect(s101.salesEmail).toBe(ESTIMATOR_SALES_EMAIL);

    const s250 = recommendAgencyPlan(250, 300);
    expect(s250.planId).toBe("enterprise");
    expect(s250.exceedsEnterpriseSeats).toBe(true);
    expect(s250.extraSeatsNeeded).toBe(150);
    expect(s250.effectivePerSeatMonthly).toBeNull();
    expect(s250.totalPeopleCovered).toBe(550);
  });

  test("external Client Portal users NEVER bump recommended tier or monthly price", () => {
    for (const portalUsers of [0, 1, 10, 50, 200, 500, 1000]) {
      const starterRec = recommendAgencyPlan(2, portalUsers);
      expect(starterRec.planId).toBe("starter");
      expect(starterRec.monthlyPrice).toBe(PLANS.starter.priceMonthly);
      expect(starterRec.clientPortalUsers).toBe(portalUsers);
      expect(starterRec.totalPeopleCovered).toBe(2 + portalUsers);

      const proRec = recommendAgencyPlan(10, portalUsers);
      expect(proRec.planId).toBe("pro");
      expect(proRec.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    }
  });

  test("clamps invalid, negative, non-finite, float, and out-of-range inputs safely", () => {
    expect(clampStaffSeats(0)).toBe(1);
    expect(clampStaffSeats(-5)).toBe(1);
    expect(clampStaffSeats(Number.NaN)).toBe(1);
    expect(clampStaffSeats(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampStaffSeats(Number.NEGATIVE_INFINITY)).toBe(1);
    expect(clampStaffSeats("bad")).toBe(1);
    expect(clampStaffSeats(3.2)).toBe(3);
    expect(clampStaffSeats(3.5)).toBe(4);
    expect(clampStaffSeats(9999)).toBe(MAX_STAFF_SEATS_INPUT);

    expect(recommendAgencyPlan(3.5, 10).planId).toBe("pro");
    expect(recommendAgencyPlan(3.2, 10).planId).toBe("starter");
    expect(recommendAgencyPlan(-10, -5)).toMatchObject({
      staffSeats: 1,
      clientPortalUsers: 0,
      planId: "starter",
    });

    expect(clampClientPortalUsers(-1)).toBe(0);
    expect(clampClientPortalUsers(-0)).toBe(0);
    expect(clampClientPortalUsers(0)).toBe(0);
    expect(clampClientPortalUsers("0")).toBe(0);
    expect(clampClientPortalUsers(Number.NaN)).toBe(1);
    expect(clampClientPortalUsers(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampClientPortalUsers(5000)).toBe(MAX_CLIENT_PORTAL_USERS_INPUT);

    // Non-throwing handling of Symbols, null-prototype objects, booleans, empty strings, and null/undefined
    const nullProto = Object.create(null);
    for (const hostile of [Symbol("x"), nullProto, true, false, "", "   ", null, undefined, {}, []]) {
      expect(() => clampStaffSeats(hostile)).not.toThrow();
      expect(clampStaffSeats(hostile)).toBe(1);
      expect(() => clampClientPortalUsers(hostile)).not.toThrow();
      expect(clampClientPortalUsers(hostile)).toBe(1);
    }
  });

  test("initialStaffSeatsForPlan is deterministic and SSR-safe", () => {
    expect(initialStaffSeatsForPlan("starter")).toBe(3);
    expect(initialStaffSeatsForPlan("pro")).toBe(DEFAULT_STAFF_SEATS);
    expect(initialStaffSeatsForPlan("enterprise")).toBe(25);
    expect(initialStaffSeatsForPlan(null)).toBe(DEFAULT_STAFF_SEATS);
    expect(initialStaffSeatsForPlan(undefined)).toBe(DEFAULT_STAFF_SEATS);
  });

  test("piecewise slider mapping is monotonic and covers all 4 plan zones", () => {
    let prev = 0;
    const seenZones = new Set<string>();
    for (let pos = 0; pos <= STAFF_SLIDER_MAX; pos++) {
      const seats = sliderPositionToStaffSeats(pos);
      expect(seats).toBeGreaterThanOrEqual(prev);
      prev = seats;
      const rec = recommendAgencyPlan(seats, 20);
      seenZones.add(rec.exceedsEnterpriseSeats ? "enterprise_custom" : rec.planId);
    }
    expect(seenZones).toEqual(new Set(["starter", "pro", "enterprise", "enterprise_custom"]));

    // Boundary positions map back into expected zones
    expect(sliderPositionToStaffSeats(staffSeatsToSliderPosition(1))).toBe(1);
    expect(sliderPositionToStaffSeats(staffSeatsToSliderPosition(3))).toBe(3);
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(4)), 10).planId).toBe(
      "pro",
    );
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(15)), 10).planId).toBe(
      "pro",
    );
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(16)), 10).planId).toBe(
      "enterprise",
    );
    expect(
      recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(101)), 10)
        .exceedsEnterpriseSeats,
    ).toBe(true);
  });

  test("formatPlanEstimatorMarkdown covers all tiers, 100+ custom volume, determinism, PLANS parity & hostile inputs fail-closed", () => {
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

    function assertSafeSeatMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(proseDollarRe.test(md)).toBe(false);
      expect(excludedClientsRe.test(md)).toBe(false);
      expect(internalMetricsRe.test(md)).toBe(false);
      expect(unshippedCertsRe.test(md)).toBe(false);
      expect(/signed https webhooks/i.test(md)).toBe(false);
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
      expect(md).toContain("/portal");
      expect(md).toContain("$0/mo extra");
      expect(md).toContain("$0 per-page crawl fees");
      expect(md).toContain("https://mc.hustlelaunch.com/pricing");
      expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
    }

    // Default call & determinism
    const defA = formatPlanEstimatorMarkdown();
    const defB = formatPlanEstimatorMarkdown({ staffSeats: 5, clientPortalUsers: 20 });
    expect(defA).toBe(defB);
    assertSafeSeatMarkdown(defA);
    expect(defA).toContain("Internal agency staff seats (Clerk Organization): 5 seats");
    expect(defA).toContain("External Client Portal users (/portal): 20 users ($0/mo extra");
    expect(defA).toContain("Recommended tier: Agency Pro — $299/mo");

    // Starter (1 seat, 0 portal users preserved cleanly)
    const starterMd = formatPlanEstimatorMarkdown(1, 0);
    assertSafeSeatMarkdown(starterMd);
    expect(starterMd).toContain("Internal agency staff seats (Clerk Organization): 1 seat");
    expect(starterMd).toContain("External Client Portal users (/portal): 0 users ($0/mo extra");
    expect(starterMd).toContain("Recommended tier: Starter — $99/mo");
    expect(starterMd).toContain("2 seats of staff headroom included");

    // Starter cap (3 seats, 1000 portal users never bump tier)
    const starterCapMd = formatPlanEstimatorMarkdown(recommendAgencyPlan(3, 1000));
    assertSafeSeatMarkdown(starterCapMd);
    expect(starterCapMd).toContain("Recommended tier: Starter — $99/mo");
    expect(starterCapMd).toContain("External Client Portal users (/portal): 1000 users");
    expect(starterCapMd).toContain("at full tier staff seat capacity");

    // Enterprise (50 seats)
    const entMd = formatPlanEstimatorMarkdown({ staffSeats: 50, clientPortalUsers: 120 });
    assertSafeSeatMarkdown(entMd);
    expect(entMd).toContain("Recommended tier: Enterprise — $699/mo");
    expect(entMd).toContain("50 seats of staff headroom included");

    // >100 seats custom volume (101 & 250)
    const custom101 = formatPlanEstimatorMarkdown(101, 200);
    assertSafeSeatMarkdown(custom101);
    expect(custom101).toContain("+1 extra seat via sales@hustlelaunch.com");
    expect(custom101).toContain("Custom volume note: Above 100 internal staff seats");

    const custom250 = formatPlanEstimatorMarkdown({ staffSeats: 250, clientPortalUsers: 500 });
    assertSafeSeatMarkdown(custom250);
    expect(custom250).toContain("+150 extra seats via sales@hustlelaunch.com");

    // Forged derived fields & prototype pollution are ignored fail-closed
    const forged = {
      ...recommendAgencyPlan(10, 40),
      monthlyPrice: 1,
      planId: "starter",
      includedStaffSeats: 999,
      salesEmail: "attacker@evil.example",
    };
    const recomputedMd = formatPlanEstimatorMarkdown(forged);
    assertSafeSeatMarkdown(recomputedMd);
    expect(recomputedMd).toContain("Recommended tier: Agency Pro — $299/mo");
    expect(recomputedMd).not.toContain("attacker@evil.example");

    const adversarial = JSON.parse(
      '{"__proto__":{"staffSeats":500,"clientPortalUsers":999},"staffSeats":"<script>alert(1)</script>","clientPortalUsers":"[evil](https://evil.example)\\r\\n# H1"}',
    ) as Record<string, unknown>;
    const adversarialMd = formatPlanEstimatorMarkdown(adversarial);
    assertSafeSeatMarkdown(adversarialMd);
    expect(adversarialMd).not.toContain("evil.example");
    expect(adversarialMd).not.toContain("script");

    // Hostile runtime primitives never throw
    const nullProto = Object.create(null);
    for (const hostile of [null, undefined, Symbol("s"), nullProto, [], ["10"]]) {
      expect(() => formatPlanEstimatorMarkdown(hostile as never)).not.toThrow();
      assertSafeSeatMarkdown(formatPlanEstimatorMarkdown(hostile as never));
    }
  });

  test("PlanEstimator source enforces zero network/XSS/runtime sinks, static mailto, ROI bridge & Markdown export wiring", () => {
    const libSrc = readFileSync(new URL("../src/lib/plan-estimator.ts", import.meta.url), "utf8");
    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/plan-estimator.tsx", import.meta.url),
      "utf8",
    );
    const pricingSrc = readFileSync(new URL("../src/routes/pricing.tsx", import.meta.url), "utf8");
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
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

    for (const src of [libSrc, widgetSrc]) {
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(excludedClientsRe.test(src)).toBe(false);
      expect(internalMetricsRe.test(src)).toBe(false);
      expect(unshippedCertsRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
    }

    expect(ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT).toBe(
      "Mission Control OS Enterprise (100+ agency staff seats)",
    );
    expect(widgetSrc).toContain("ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT");
    expect(widgetSrc).toContain("normalizePlanAttributionSource");
    expect(widgetSrc).toContain("formatPlanEstimatorMarkdown");
    expect(widgetSrc).toContain('to="/compare"');
    expect(widgetSrc).toContain('hash="roi-worksheet"');
    expect(widgetSrc).toContain("Model your full stack ROI");
    expect(widgetSrc).toContain("Copy seat plan summary");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("<textarea");
    expect(widgetSrc).toContain("readOnly");
    expect(widgetSrc).toContain('aria-live="polite"');
    expect(widgetSrc).not.toContain("sm:min-h-[36px]");
    expect(widgetSrc).not.toContain('inert=""');
    expect(pricingSrc).toContain("showRoiWorksheetLink");
    expect(pricingSrc).toContain("hasAdjacentRoiWorksheet");
    expect(forAgenciesSrc).toContain("showRoiWorksheetLink");
  });
});
