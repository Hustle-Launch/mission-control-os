import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { validateCompareHubSearch } from "../src/lib/compare-switcher";
import {
  buildRoiWorksheetShareUrl,
  clampCategoryMonthlyUsd,
  clampClientLocations,
  clampHourlyRateUsd,
  clampHoursSavedPerLocation,
  CLIENT_LOCATION_PRESETS,
  DEFAULT_CLIENT_LOCATIONS,
  DEFAULT_STAFF_SEATS,
  ESTIMATOR_SALES_EMAIL,
  evaluateRoiWorksheet,
  findMatchingRoiPresetId,
  formatHours,
  formatRoiWorksheetMarkdown,
  formatUsdExact,
  formatUsdWhole,
  getRoiIllustrativePreset,
  isRoiIllustrativePresetId,
  isRoiSpendCategoryId,
  MAX_CATEGORY_MONTHLY_USD,
  MAX_CLIENT_LOCATIONS,
  MAX_HOURLY_RATE_USD,
  MAX_HOURS_SAVED_PER_LOCATION,
  MIN_CLIENT_LOCATIONS,
  normalizeMonthlySpend,
  parseSafeFiniteNumber,
  ROI_ILLUSTRATIVE_PRESET_IDS,
  ROI_ILLUSTRATIVE_PRESETS,
  ROI_SPEND_CATEGORIES,
  ROI_SPEND_CATEGORY_IDS,
  ROI_STATIC_ENTERPRISE_MAILTO_SUBJECT,
  ROI_WORKSHEET_HASH,
  ROI_WORKSHEET_SHARE_BASE_URL,
  ZERO_MONTHLY_SPEND,
} from "../src/lib/roi-worksheet";

describe("Local-Agency ROI & Per-Location Stack Cost Worksheet (#roi-worksheet)", () => {
  test("strictly mirrors PLANS ($99/$299/$699 & 3/15/100 seats) and never conflates locations with portal seats", () => {
    expect(PLAN_ORDER).toEqual(["starter", "pro", "enterprise"]);
    expect(ROI_SPEND_CATEGORY_IDS).toHaveLength(5);
    expect(ROI_SPEND_CATEGORIES).toHaveLength(5);
    expect(CLIENT_LOCATION_PRESETS).toEqual([5, 10, 25, 50, 100]);
    expect(DEFAULT_CLIENT_LOCATIONS).toBe(10);

    // Seat boundaries: 1, 3 -> Starter ($99); 4, 15 -> Pro ($299); 16, 100 -> Enterprise ($699); 101+ -> custom
    const cases: ReadonlyArray<{
      seats: number;
      expectedPlan: "starter" | "pro" | "enterprise";
      expectedPrice: number;
      expectedIncludedSeats: number;
      exceeds: boolean;
    }> = [
      { seats: 1, expectedPlan: "starter", expectedPrice: PLANS.starter.priceMonthly, expectedIncludedSeats: PLANS.starter.seats, exceeds: false },
      { seats: 3, expectedPlan: "starter", expectedPrice: PLANS.starter.priceMonthly, expectedIncludedSeats: PLANS.starter.seats, exceeds: false },
      { seats: 4, expectedPlan: "pro", expectedPrice: PLANS.pro.priceMonthly, expectedIncludedSeats: PLANS.pro.seats, exceeds: false },
      { seats: 15, expectedPlan: "pro", expectedPrice: PLANS.pro.priceMonthly, expectedIncludedSeats: PLANS.pro.seats, exceeds: false },
      { seats: 16, expectedPlan: "enterprise", expectedPrice: PLANS.enterprise.priceMonthly, expectedIncludedSeats: PLANS.enterprise.seats, exceeds: false },
      { seats: 100, expectedPlan: "enterprise", expectedPrice: PLANS.enterprise.priceMonthly, expectedIncludedSeats: PLANS.enterprise.seats, exceeds: false },
      { seats: 101, expectedPlan: "enterprise", expectedPrice: PLANS.enterprise.priceMonthly, expectedIncludedSeats: PLANS.enterprise.seats, exceeds: true },
      { seats: 500, expectedPlan: "enterprise", expectedPrice: PLANS.enterprise.priceMonthly, expectedIncludedSeats: PLANS.enterprise.seats, exceeds: true },
    ];

    for (const c of cases) {
      const res = evaluateRoiWorksheet({ staffSeats: c.seats, clientLocations: 25 });
      expect(res.recommendation.planId).toBe(c.expectedPlan);
      expect(res.mcMonthlyUsd).toBe(c.expectedPrice);
      expect(res.recommendation.includedStaffSeats).toBe(c.expectedIncludedSeats);
      expect(res.recommendation.exceedsEnterpriseSeats).toBe(c.exceeds);
      // Must pass 0 to recommendAgencyPlan so locations are NOT counted as external portal users
      expect(res.recommendation.clientPortalUsers).toBe(0);
      expect(res.recommendation.totalPeopleCovered).toBe(c.seats);
    }
  });

  test("defaults strictly to $0 spend (unentered) and enforces honest outcome precedence and nullability", () => {
    const def = evaluateRoiWorksheet();
    expect(def.staffSeats).toBe(DEFAULT_STAFF_SEATS);
    expect(def.clientLocations).toBe(DEFAULT_CLIENT_LOCATIONS);
    expect(def.monthlySpend).toEqual(ZERO_MONTHLY_SPEND);
    expect(def.currentStackMonthlyUsd).toBe(0);
    expect(def.currentStackAnnualUsd).toBe(0);
    expect(def.hasEnteredSpend).toBe(false);
    expect(def.comparisonOutcome).toBe("unentered");
    expect(def.netMonthlyDifferenceUsd).toBeNull();
    expect(def.netAnnualDifferenceUsd).toBeNull();
    expect(def.mcMonthlyUsd).toBe(PLANS.pro.priceMonthly);
    expect(def.mcAnnualUsd).toBe(PLANS.pro.priceMonthly * 12);
    expect(def.mcCostPerLocationMonthlyUsd).toBe(29.9);
    expect(def.currentCostPerLocationMonthlyUsd).toBeNull();
    expect(def.monthlyHoursReclaimed).toBe(0);
    expect(def.annualHoursReclaimed).toBe(0);
    expect(def.monthlyCapacityValueUsd).toBeNull();
    expect(def.annualCapacityValueUsd).toBeNull();

    // Entered spend < plan -> honest "current_costs_less" with negative net difference
    const lowerCurrent = evaluateRoiWorksheet({
      staffSeats: 5, // Pro $299
      clientLocations: 10,
      monthlySpend: { seo_crawler: 120, crm_pipeline: 80 }, // $200 total
    });
    expect(lowerCurrent.comparisonOutcome).toBe("current_costs_less");
    expect(lowerCurrent.currentStackMonthlyUsd).toBe(200);
    expect(lowerCurrent.netMonthlyDifferenceUsd).toBe(-99);
    expect(lowerCurrent.netAnnualDifferenceUsd).toBe(-1188);
    expect(lowerCurrent.currentCostPerLocationMonthlyUsd).toBe(20);
    expect(lowerCurrent.mcCostPerLocationMonthlyUsd).toBe(29.9);

    // Entered spend === plan -> "even"
    const exactMatch = evaluateRoiWorksheet({
      staffSeats: 3, // Starter $99
      clientLocations: 3,
      monthlySpend: { seo_crawler: 99 },
    });
    expect(exactMatch.comparisonOutcome).toBe("even");
    expect(exactMatch.netMonthlyDifferenceUsd).toBe(0);
    expect(exactMatch.netAnnualDifferenceUsd).toBe(0);
    expect(exactMatch.mcCostPerLocationMonthlyUsd).toBe(33);
    expect(exactMatch.currentCostPerLocationMonthlyUsd).toBe(33);

    // Entered spend > plan -> "lower_with_mc"
    const saves = evaluateRoiWorksheet({
      staffSeats: 10, // Pro $299
      clientLocations: 25,
      monthlySpend: {
        seo_crawler: 250,
        client_portal_reporting: 180,
        crm_pipeline: 200,
        task_delivery_pm: 140,
        social_calendar: 150,
      }, // $920 total
    });
    expect(saves.comparisonOutcome).toBe("lower_with_mc");
    expect(saves.currentStackMonthlyUsd).toBe(920);
    expect(saves.currentStackAnnualUsd).toBe(11040);
    expect(saves.netMonthlyDifferenceUsd).toBe(621);
    expect(saves.netAnnualDifferenceUsd).toBe(7452);
    expect(saves.mcCostPerLocationMonthlyUsd).toBe(11.96);
    expect(saves.currentCostPerLocationMonthlyUsd).toBe(36.8);

    // Precedence: >100 seats ALWAYS returns "custom_volume" even when spend is $0 or $5,000
    for (const spend of [0, 5000]) {
      const custom = evaluateRoiWorksheet({
        staffSeats: 101,
        clientLocations: 50,
        monthlySpend: { seo_crawler: spend },
      });
      expect(custom.comparisonOutcome).toBe("custom_volume");
      expect(custom.mcMonthlyUsd).toBe(PLANS.enterprise.priceMonthly);
      expect(custom.mcAnnualUsd).toBeNull();
      expect(custom.netMonthlyDifferenceUsd).toBeNull();
      expect(custom.netAnnualDifferenceUsd).toBeNull();
      expect(custom.mcCostPerLocationMonthlyUsd).toBeNull();
      expect(custom.recommendation.salesEmail).toBe(ESTIMATOR_SALES_EMAIL);
    }
  });

  test("computes reclaimed hours via exact integer tenths and separates optional capacity value from invoice math", () => {
    // Classic IEEE 754 float trap: 12 * 0.3 === 3.5999999999999996
    const noRate = evaluateRoiWorksheet({
      staffSeats: 5,
      clientLocations: 12,
      monthlySpend: { seo_crawler: 100 }, // below $299 Pro
      hoursSavedPerLocationMonth: 0.3,
      hourlyRateUsd: 0,
    });
    expect(noRate.hoursSavedPerLocationMonth).toBe(0.3);
    expect(noRate.monthlyHoursReclaimed).toBe(3.6);
    expect(noRate.annualHoursReclaimed).toBe(43.2);
    expect(noRate.monthlyCapacityValueUsd).toBeNull();
    expect(noRate.annualCapacityValueUsd).toBeNull();
    expect(noRate.comparisonOutcome).toBe("current_costs_less");
    expect(noRate.netMonthlyDifferenceUsd).toBe(-199);

    // With user-entered billable rate: capacity value stays separate from netMonthlyDifferenceUsd
    const withRate = evaluateRoiWorksheet({
      staffSeats: 5,
      clientLocations: 12,
      monthlySpend: { seo_crawler: 100 },
      hoursSavedPerLocationMonth: 0.3,
      hourlyRateUsd: 125,
    });
    expect(withRate.monthlyHoursReclaimed).toBe(3.6);
    expect(withRate.monthlyCapacityValueUsd).toBe(450);
    expect(withRate.annualCapacityValueUsd).toBe(5400);
    // Software invoice math remains strictly unaffected by optional hourly capacity
    expect(withRate.comparisonOutcome).toBe("current_costs_less");
    expect(withRate.netMonthlyDifferenceUsd).toBe(-199);
  });

  test("sanitizes NaN, Infinity, negative, huge, Symbol, Object.create(null), boolean, empty-string & prototype payloads fail-closed", () => {
    const nullProtoObj = Object.create(null) as Record<string, unknown>;
    nullProtoObj.seo_crawler = 150;
    const sym = Symbol("bad");

    for (const invalid of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      true,
      false,
      sym,
      null,
      undefined,
      "",
      "   ",
      "not-a-number",
      "1e309",
      "0x10",
      {},
      [],
      nullProtoObj,
    ]) {
      expect(parseSafeFiniteNumber(invalid)).toBeNull();
    }
    expect(Object.is(parseSafeFiniteNumber(-0), 0)).toBe(true);
    expect(Object.is(parseSafeFiniteNumber("-0"), 0)).toBe(true);

    // Clamping bounds
    expect(clampClientLocations(0)).toBe(MIN_CLIENT_LOCATIONS);
    expect(clampClientLocations(-50)).toBe(MIN_CLIENT_LOCATIONS);
    expect(clampClientLocations(99999)).toBe(MAX_CLIENT_LOCATIONS);
    expect(clampClientLocations(Number.NaN)).toBe(DEFAULT_CLIENT_LOCATIONS);
    expect(clampClientLocations(sym)).toBe(DEFAULT_CLIENT_LOCATIONS);
    expect(clampClientLocations(nullProtoObj)).toBe(DEFAULT_CLIENT_LOCATIONS);

    expect(clampCategoryMonthlyUsd(-100)).toBe(0);
    expect(clampCategoryMonthlyUsd(1e12)).toBe(MAX_CATEGORY_MONTHLY_USD);
    expect(clampCategoryMonthlyUsd(true)).toBe(0);
    expect(clampCategoryMonthlyUsd("")).toBe(0);
    expect(Object.is(clampCategoryMonthlyUsd(-0), 0)).toBe(true);

    expect(clampHoursSavedPerLocation(-2)).toBe(0);
    expect(clampHoursSavedPerLocation(999)).toBe(MAX_HOURS_SAVED_PER_LOCATION);
    expect(clampHoursSavedPerLocation(1.26)).toBe(1.3);
    expect(clampHoursSavedPerLocation(false)).toBe(0);

    expect(clampHourlyRateUsd(-50)).toBe(0);
    expect(clampHourlyRateUsd(99999)).toBe(MAX_HOURLY_RATE_USD);
    expect(clampHourlyRateUsd(sym)).toBe(0);

    // Prototype pollution payload
    const protoPayload = JSON.parse(
      '{"__proto__":{"seo_crawler":999,"polluted":true},"constructor":500,"seo_crawler":120,"unknown":777}',
    ) as Record<string, unknown>;
    const normalized = normalizeMonthlySpend(protoPayload);
    expect(normalized).toEqual({
      seo_crawler: 120,
      client_portal_reporting: 0,
      crm_pipeline: 0,
      task_delivery_pm: 0,
      social_calendar: 0,
    });
    expect(normalizeMonthlySpend(nullProtoObj).seo_crawler).toBe(150);

    for (const badKey of ["__proto__", "constructor", "prototype", "toString", "unknown", "", null]) {
      expect(isRoiSpendCategoryId(badKey)).toBe(false);
      expect(isRoiIllustrativePresetId(badKey)).toBe(false);
      expect(getRoiIllustrativePreset(badKey)).toBeNull();
    }
    for (const id of ROI_SPEND_CATEGORY_IDS) {
      expect(isRoiSpendCategoryId(id)).toBe(true);
    }
    for (const presetId of ROI_ILLUSTRATIVE_PRESET_IDS) {
      expect(isRoiIllustrativePresetId(presetId)).toBe(true);
      const preset = getRoiIllustrativePreset(presetId);
      expect(preset).not.toBeNull();
      expect(preset!.hoursSavedPerLocationMonth).toBe(0);
      expect(preset!.hourlyRateUsd).toBe(0);
      expect(
        findMatchingRoiPresetId({
          staffSeats: preset!.staffSeats,
          clientLocations: preset!.clientLocations,
          monthlySpend: preset!.monthlySpend,
        }),
      ).toBe(presetId);
    }

    // Deterministic en-US formatters
    expect(formatUsdWhole(1250)).toBe("$1,250");
    expect(formatUsdWhole(-0)).toBe("$0");
    expect(formatUsdExact(29.9)).toBe("$29.90");
    expect(formatHours(43.2)).toBe("43.2");
    expect(formatHours(12)).toBe("12");

    // Static mailto subject never interpolates user inputs
    expect(ROI_STATIC_ENTERPRISE_MAILTO_SUBJECT).toBe(
      "Mission Control OS Enterprise (100+ agency staff seats)",
    );
  });

  test("enforces zero invented competitor prices, zero excluded client names, zero network/XSS/storage sinks, and clean route wiring", () => {
    const libSrc = readFileSync(new URL("../src/lib/roi-worksheet.ts", import.meta.url), "utf8");
    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/roi-worksheet-widget.tsx", import.meta.url),
      "utf8",
    );
    const compareSrc = readFileSync(new URL("../src/routes/compare.tsx", import.meta.url), "utf8");
    const pricingSrc = readFileSync(new URL("../src/routes/pricing.tsx", import.meta.url), "utf8");

    const combinedWidget = `${libSrc}\n${widgetSrc}`;

    // Never mention competitor brand names inside the ROI worksheet module or widget
    for (const vendor of [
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
    ]) {
      expect(combinedWidget.toLowerCase()).not.toContain(vendor);
    }

    // Zero excluded client names, zero internal WRR/MRR/ARR leaks, zero unshipped compliance certs
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;

    for (const src of [libSrc, widgetSrc, compareSrc, pricingSrc]) {
      expect(src).not.toMatch(excludedClientsRe);
      expect(src).not.toMatch(internalMetricsRe);
      expect(src).not.toMatch(unshippedCertsRe);
      expect(src).not.toContain("signed HTTPS webhooks");
    }

    // Prohibited network, XSS, storage, URL-mutation, and auth/DB runtime sinks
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
      /@clerk\//,
      /convex\/_generated/,
      /convex\/react/,
      /\bstripe\b/i,
    ];
    for (const sink of forbiddenSinks) {
      expect(libSrc).not.toMatch(sink);
      expect(widgetSrc).not.toMatch(sink);
    }

    // Explicit pixel typography, zero `inert=""`, autoComplete="off", scroll-mt-28 lg:scroll-mt-20
    expect(widgetSrc).toContain('id="roi-worksheet"');
    expect(widgetSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(widgetSrc).toContain('autoComplete="off"');
    expect(widgetSrc).not.toContain('inert=""');
    expect(widgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(widgetSrc).not.toContain("Start saving");

    // Mounted cleanly on both /compare and /pricing with closed-allowlist attribution IDs
    expect(compareSrc).toContain("<RoiWorksheetWidget");
    expect(compareSrc).toContain("validateCompareHubSearch(Route.useSearch()");
    expect(compareSrc).toContain("prevUrlSeatsRef");
    expect(compareSrc).toContain('attributionSource="compare_roi_worksheet"');
    expect(compareSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(compareSrc).toContain('genericHubSource="compare"');
    expect(pricingSrc).toContain("<RoiWorksheetWidget");
    expect(pricingSrc).toContain('attributionSource="pricing_roi_worksheet"');
    expect(pricingSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(pricingSrc).toContain('genericHubSource="pricing"');

    // Pure-client share-link, WCAG 2.4.11/2.5.3 fallback, Markdown export & closed-allowlist attribution wiring
    expect(widgetSrc).toContain("formatRoiWorksheetMarkdown");
    expect(widgetSrc).toContain("buildRoiWorksheetShareUrl");
    expect(widgetSrc).toContain("Copy ROI scenario link");
    expect(widgetSrc).toContain("Copied ROI scenario link");
    expect(widgetSrc).toContain("Hide link");
    expect(widgetSrc).toContain("border-zinc-500");
    expect(widgetSrc).toContain("dark:border-zinc-400");
    expect(widgetSrc).toContain("e.relatedTarget");
    expect(widgetSrc).toContain('e.key === "Escape"');
    expect(widgetSrc).toContain("Copy proposal summary");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("resolveWidgetAttributionSource");
    expect(widgetSrc).toContain('aria-live="polite"');
  });

  test("buildRoiWorksheetShareUrl emits canonical zero-spend/zero-PII URLs, round-trips cleanly with validateCompareHubSearch, and fails closed on hostile payloads", () => {
    expect(ROI_WORKSHEET_SHARE_BASE_URL).toBe("https://mc.hustlelaunch.com/compare");
    expect(ROI_WORKSHEET_HASH).toBe("roi-worksheet");

    const basicUrl = buildRoiWorksheetShareUrl({ seats: 12, locations: 25 });
    expect(basicUrl).toBe("https://mc.hustlelaunch.com/compare?seats=12&locations=25#roi-worksheet");
    expect(
      validateCompareHubSearch(Object.fromEntries(new URL(basicUrl).searchParams)),
    ).toEqual({ seats: 12, locations: 25 });

    const withSrcAndCategory = buildRoiWorksheetShareUrl({
      seats: 12,
      locations: 25,
      src: "compare_roi_worksheet",
      category: "local_seo",
    });
    expect(withSrcAndCategory).toBe(
      "https://mc.hustlelaunch.com/compare?seats=12&locations=25&src=compare_roi_worksheet&category=local_seo#roi-worksheet",
    );
    expect(
      validateCompareHubSearch(Object.fromEntries(new URL(withSrcAndCategory).searchParams)),
    ).toEqual({
      seats: 12,
      locations: 25,
      src: "compare_roi_worksheet",
      category: "local_seo",
    });

    // From /pricing mount (category omitted, src preserved)
    expect(
      buildRoiWorksheetShareUrl({
        seats: 15,
        locations: 50,
        src: "pricing_roi_worksheet",
        category: null,
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/compare?seats=15&locations=50&src=pricing_roi_worksheet#roi-worksheet",
    );

    // Category "all" and partial params
    expect(
      buildRoiWorksheetShareUrl({ seats: 12, locations: 25, category: "all" }),
    ).toBe("https://mc.hustlelaunch.com/compare?seats=12&locations=25#roi-worksheet");
    expect(buildRoiWorksheetShareUrl({ seats: 20 })).toBe(
      "https://mc.hustlelaunch.com/compare?seats=20#roi-worksheet",
    );
    expect(buildRoiWorksheetShareUrl({ locations: 50 })).toBe(
      "https://mc.hustlelaunch.com/compare?locations=50#roi-worksheet",
    );

    // Strictly excludes monthly spend, hourly rate, hours saved, plan, and PII
    const leakAttempt = buildRoiWorksheetShareUrl({
      seats: 10,
      locations: 20,
      src: "lead@agency.example" as never,
      category: "evil" as never,
      ...({
        plan: "enterprise",
        monthlySpend: { seo_crawler: 500 },
        seo_crawler: 500,
        hourlyRateUsd: 175,
        hoursSavedPerLocationMonth: 4,
        email: "owner@agency.example",
      } as Record<string, unknown>),
    });
    expect(leakAttempt).toBe(
      "https://mc.hustlelaunch.com/compare?seats=10&locations=20#roi-worksheet",
    );
    expect(leakAttempt).not.toContain("500");
    expect(leakAttempt).not.toContain("175");
    expect(leakAttempt).not.toContain("plan=");
    expect(leakAttempt).not.toContain("agency.example");

    // Out-of-range, empty, null, array, and prototype-pollution payloads omit dangling `?`
    expect(
      buildRoiWorksheetShareUrl({
        seats: 999999,
        locations: -5,
        src: "__proto__" as never,
        category: "constructor" as never,
      }),
    ).toBe("https://mc.hustlelaunch.com/compare#roi-worksheet");
    expect(buildRoiWorksheetShareUrl()).toBe("https://mc.hustlelaunch.com/compare#roi-worksheet");
    expect(buildRoiWorksheetShareUrl(null)).toBe(
      "https://mc.hustlelaunch.com/compare#roi-worksheet",
    );
    expect(buildRoiWorksheetShareUrl(["12"] as never)).toBe(
      "https://mc.hustlelaunch.com/compare#roi-worksheet",
    );
    const protoPayload = JSON.parse(
      '{"__proto__":{"seats":20,"locations":50,"src":"compare","category":"local_seo"}}',
    ) as Record<string, unknown>;
    expect(buildRoiWorksheetShareUrl(protoPayload as never)).toBe(
      "https://mc.hustlelaunch.com/compare#roi-worksheet",
    );
  });

  test("formatRoiWorksheetMarkdown covers all 5 outcomes, PLANS grounding, illustrative disclosure, capacity separation, and adversarial input safety", () => {
    const controlCharsRe = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r]/;
    const htmlTagRe = /<[a-z!/]|<\/?[a-z][^>]*>/i;
    const inlineAngleRe = /<|(?:^|[^^])(?<=.)>/m;
    const mdLinkRe = /\[[^\]]*\]\([^)]*\)/;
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

    function assertSafeMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(/\bstripe\b/i.test(md)).toBe(false);
      expect(/\b(wrr|mrr|arr)\b/i.test(md)).toBe(false);
      for (const brand of competitorBrands) {
        expect(md.toLowerCase()).not.toContain(brand);
      }
      // Every export grounds all 3 canonical PLANS tiers + $0 Client Portal + $0 local crawls
      expect(md).toContain(`Starter: $${PLANS.starter.priceMonthly}/mo — up to ${PLANS.starter.seats} agency staff seats`);
      expect(md).toContain(`Agency Pro: $${PLANS.pro.priceMonthly}/mo — up to ${PLANS.pro.seats} agency staff seats`);
      expect(md).toContain(`Enterprise: $${PLANS.enterprise.priceMonthly}/mo — up to ${PLANS.enterprise.seats} agency staff seats`);
      expect(md).toContain("Unlimited ($0/mo extra, outside Clerk staff seats)");
      expect(md).toContain("$0 per-page crawl fees");
    }

    // 1. Default ($0 unentered)
    const unenteredEval = evaluateRoiWorksheet();
    const unenteredMd = formatRoiWorksheetMarkdown(unenteredEval);
    assertSafeMarkdown(unenteredMd);
    expect(unenteredMd).toContain("No current monthly tool invoices entered ($0/mo)");
    expect(unenteredMd).toContain("Self-Entered");
    expect(unenteredMd).not.toContain("Illustrative Estimate Notice");
    expect(unenteredMd).toContain("Agency Pro — $299/mo ($3,588/yr)");
    expect(unenteredMd).toContain("$29.90/loc/mo");
    expect(unenteredMd).toContain(
      "- Reopen this exact seat/location scenario: https://mc.hustlelaunch.com/compare?seats=5&locations=10#roi-worksheet",
    );

    // 2. Savings (lower_with_mc)
    const savingsInputs = {
      staffSeats: 10,
      clientLocations: 25,
      monthlySpend: {
        seo_crawler: 260,
        client_portal_reporting: 180,
        crm_pipeline: 210,
        task_delivery_pm: 150,
        social_calendar: 100,
      }, // $900/mo vs $299 Pro -> $601/mo ($7,212/yr)
    };
    const savingsMd = formatRoiWorksheetMarkdown(evaluateRoiWorksheet(savingsInputs), savingsInputs);
    assertSafeMarkdown(savingsMd);
    expect(savingsMd).toContain("Estimated monthly software reduction of **$601/mo** ($7,212/yr)");
    expect(savingsMd).toContain("$900/mo ($10,800/yr)");
    expect(savingsMd).toContain("$36.00/loc/mo");
    expect(savingsMd).not.toContain("Illustrative Estimate Notice");
    expect(savingsMd).toContain(
      "- Reopen this exact seat/location scenario: https://mc.hustlelaunch.com/compare?seats=10&locations=25#roi-worksheet",
    );

    // 3. Even ($0 diff)
    const evenEval = evaluateRoiWorksheet({
      staffSeats: 3,
      clientLocations: 3,
      monthlySpend: { seo_crawler: 99 },
    });
    const evenMd = formatRoiWorksheetMarkdown(evenEval);
    assertSafeMarkdown(evenMd);
    expect(evenMd).toContain("Cost-neutral match ($0/mo software difference)");
    expect(evenMd).toContain("Starter — $99/mo ($1,188/yr)");

    // 4. Negative / higher-cost (current_costs_less) + separated fractional capacity
    const higherCostEval = evaluateRoiWorksheet({
      staffSeats: 5,
      clientLocations: 1,
      monthlySpend: { seo_crawler: 120, crm_pipeline: 80 }, // $200 vs $299 Pro (-$99/mo, -$1,188/yr)
      hoursSavedPerLocationMonth: 0.3,
      hourlyRateUsd: 75, // 0.3 * 75 = $22.50/mo, $270.00/yr (exact cents!)
    });
    const higherCostMd = formatRoiWorksheetMarkdown(higherCostEval);
    assertSafeMarkdown(higherCostMd);
    expect(higherCostMd).toContain("costs **$99/mo less** ($1,188/yr less) than Agency Pro ($299/mo)");
    expect(higherCostMd).not.toContain("Estimated monthly software reduction");
    expect(higherCostMd).toContain("$22.50/mo ($270.00/yr) — tracked strictly separate from software invoice math");

    // 5. Custom volume (>100 seats): omits MC-OS annualized cost, net diff & per-location MC-OS cost
    const customEval = evaluateRoiWorksheet({
      staffSeats: 125,
      clientLocations: 50,
      monthlySpend: { seo_crawler: 2500 },
    });
    const customMd = formatRoiWorksheetMarkdown(customEval);
    assertSafeMarkdown(customMd);
    expect(customMd).toContain("Custom Enterprise volume quote required above 100 staff seats (125 seats entered)");
    expect(customMd).toContain(ESTIMATOR_SALES_EMAIL);
    expect(customMd).toContain("Custom quote required above 100 staff seats");
    expect(customMd).not.toContain("$8,388/yr");
    expect(customMd).not.toContain("Estimated monthly software reduction");

    // 6. Illustrative placeholder disclosure (explicit flag, preset auto-detect, and modified-after-preset)
    const preset = getRoiIllustrativePreset("growing_agency")!;
    const presetEval = evaluateRoiWorksheet({
      staffSeats: preset.staffSeats,
      clientLocations: preset.clientLocations,
      monthlySpend: preset.monthlySpend,
    });
    const presetAutoMd = formatRoiWorksheetMarkdown(presetEval);
    assertSafeMarkdown(presetAutoMd);
    expect(presetAutoMd).toContain("Illustrative Estimate Notice");
    expect(presetAutoMd).toContain("Growing Team Example");
    expect(presetAutoMd).toContain("(Illustrative Estimate)");

    const modifiedAfterPresetEval = evaluateRoiWorksheet({
      staffSeats: 12, // changed from preset's 10
      clientLocations: preset.clientLocations,
      monthlySpend: preset.monthlySpend,
    });
    const modifiedFlagMd = formatRoiWorksheetMarkdown(modifiedAfterPresetEval, undefined, {
      isIllustrativeExample: true,
    });
    assertSafeMarkdown(modifiedFlagMd);
    expect(modifiedFlagMd).toContain("Illustrative Estimate Notice");
    expect(modifiedFlagMd).toContain("(Illustrative Estimate)");

    // 7. Partial inputs preserve result fields & forged derived values are recomputed from PLANS
    const forgedResult = {
      ...savingsInputs,
      ...evaluateRoiWorksheet(savingsInputs),
      mcMonthlyUsd: 1,
      netMonthlyDifferenceUsd: 999999,
      netAnnualDifferenceUsd: 9999999,
    };
    const recomputedMd = formatRoiWorksheetMarkdown(forgedResult, { clientLocations: 50 });
    assertSafeMarkdown(recomputedMd);
    expect(recomputedMd).toContain("Active client locations / accounts: 50");
    expect(recomputedMd).toContain("Internal agency staff seats: 10");
    expect(recomputedMd).toContain("$601/mo");
    expect(recomputedMd).not.toContain("999,999");

    // 8. Adversarial XSS / Markdown injection / control-char / prototype payloads fail-closed
    const adversarialInputs = JSON.parse(
      '{"__proto__":{"seo_crawler":9999},"staffSeats":"<script>alert(1)</script>","clientLocations":"[evil](https://evil.example)\\r\\n# H1","monthlySpend":{"seo_crawler":"100\\u0000<img src=x>","__proto__":500}}',
    ) as Record<string, unknown>;
    const adversarialMd = formatRoiWorksheetMarkdown(
      unenteredEval,
      adversarialInputs,
      { isIllustrativeExample: "true" as unknown as boolean, activePresetId: "__proto__" as never },
    );
    assertSafeMarkdown(adversarialMd);
    expect(adversarialMd).not.toContain("Illustrative Estimate Notice");
    expect(adversarialMd).not.toContain("script");
    expect(adversarialMd).not.toContain("evil.example");
  });
});
