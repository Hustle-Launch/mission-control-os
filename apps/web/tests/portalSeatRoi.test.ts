import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import {
  clampPortalClientStakeholders,
  DEFAULT_PORTAL_ROI_PRESET_ID,
  evaluatePortalSeatRoiPreset,
  formatPortalSeatRoiMarkdown,
  isPortalRoiPresetId,
  MAX_PORTAL_STAKEHOLDERS,
  MIN_PORTAL_STAKEHOLDERS,
  normalizePortalRoiPresetId,
  PORTAL_ROI_EVALUATIONS,
  PORTAL_ROI_PRESET_IDS,
  PORTAL_ROI_PRESETS,
  PORTAL_STAKEHOLDER_QUICK_COUNTS,
  resolvePortalPresetForPlanId,
  sanitizePortalSeatRoiMarkdownText,
} from "../src/lib/portal-seat-roi";

describe("Homepage Client Portal Seat-Isolation & ROI Explainer Card (strict PLANS parity)", () => {
  test("strictly allowlists closed preset IDs and normalizes invalid/prototype inputs fail-closed", () => {
    expect(PORTAL_ROI_PRESET_IDS).toEqual(["boutique", "growing", "scale"]);
    expect(PORTAL_ROI_PRESETS).toHaveLength(3);
    expect(PORTAL_ROI_EVALUATIONS).toHaveLength(3);
    expect(DEFAULT_PORTAL_ROI_PRESET_ID).toBe("growing");

    for (const id of PORTAL_ROI_PRESET_IDS) {
      expect(isPortalRoiPresetId(id)).toBe(true);
      expect(normalizePortalRoiPresetId(` ${id.toUpperCase()} `)).toBe(id);
    }

    const nullProto = Object.create(null);
    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "custom_1000",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      Symbol("preset"),
      nullProto,
      {},
      [],
    ]) {
      expect(isPortalRoiPresetId(bad)).toBe(false);
      expect(normalizePortalRoiPresetId(bad)).toBe(DEFAULT_PORTAL_ROI_PRESET_ID);
    }
  });

  test("evaluates all 3 agency presets with exact PLANS parity ($99 / $299 / $699), $0 portal extras, and $0 crawl fees", () => {
    const boutique = evaluatePortalSeatRoiPreset("boutique");
    expect(boutique.planId).toBe("starter");
    expect(boutique.monthlyPrice).toBe(PLANS.starter.priceMonthly);
    expect(boutique.includedStaffSeats).toBe(PLANS.starter.seats);
    expect(boutique.staffSeats).toBe(3);
    expect(boutique.headroomSeats).toBe(0);
    expect(boutique.clientStakeholders).toBe(10);
    expect(boutique.clientPortalExtraUsd).toBe(0);
    expect(boutique.perPageCrawlFeeUsd).toBe(0);
    expect(boutique.totalPeopleCovered).toBe(13);
    expect(boutique.staffSharePercent + boutique.portalSharePercent).toBe(100);

    const growing = evaluatePortalSeatRoiPreset("growing");
    expect(growing.planId).toBe("pro");
    expect(growing.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    expect(growing.includedStaffSeats).toBe(PLANS.pro.seats);
    expect(growing.staffSeats).toBe(10);
    expect(growing.headroomSeats).toBe(5);
    expect(growing.clientStakeholders).toBe(35);
    expect(growing.clientPortalExtraUsd).toBe(0);
    expect(growing.perPageCrawlFeeUsd).toBe(0);
    expect(growing.totalPeopleCovered).toBe(45);
    expect(growing.staffSharePercent + growing.portalSharePercent).toBe(100);

    const scale = evaluatePortalSeatRoiPreset("scale");
    expect(scale.planId).toBe("enterprise");
    expect(scale.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(scale.includedStaffSeats).toBe(PLANS.enterprise.seats);
    expect(scale.staffSeats).toBe(30);
    expect(scale.headroomSeats).toBe(70);
    expect(scale.clientStakeholders).toBe(120);
    expect(scale.clientPortalExtraUsd).toBe(0);
    expect(scale.perPageCrawlFeeUsd).toBe(0);
    expect(scale.totalPeopleCovered).toBe(150);
    expect(scale.staffSharePercent + scale.portalSharePercent).toBe(100);

    // Invalid input falls back cleanly to default preset
    expect(evaluatePortalSeatRoiPreset("__proto__")).toEqual(growing);
    expect(evaluatePortalSeatRoiPreset(Symbol("bad"))).toEqual(growing);
  });

  test("clamps interactive client-portal stakeholder counts (1..500) and resolves PLANS tiers fail-closed", () => {
    expect(MIN_PORTAL_STAKEHOLDERS).toBe(1);
    expect(MAX_PORTAL_STAKEHOLDERS).toBe(500);
    expect(PORTAL_STAKEHOLDER_QUICK_COUNTS).toEqual([10, 35, 120, 250]);

    expect(resolvePortalPresetForPlanId("starter")).toBe("boutique");
    expect(resolvePortalPresetForPlanId("pro")).toBe("growing");
    expect(resolvePortalPresetForPlanId("enterprise")).toBe("scale");
    expect(resolvePortalPresetForPlanId("invalid")).toBe("growing");
    expect(resolvePortalPresetForPlanId("__proto__")).toBe("growing");

    expect(clampPortalClientStakeholders(1)).toBe(1);
    expect(clampPortalClientStakeholders(500)).toBe(500);
    expect(clampPortalClientStakeholders(0)).toBe(1);
    expect(clampPortalClientStakeholders(-42)).toBe(1);
    expect(clampPortalClientStakeholders(9999)).toBe(500);
    expect(clampPortalClientStakeholders(42.6)).toBe(43);
    expect(clampPortalClientStakeholders(" 120 ")).toBe(120);
    expect(clampPortalClientStakeholders("75.4")).toBe(75);
    expect(clampPortalClientStakeholders(-0)).toBe(1);

    // Non-decimal, boolean, symbol, NaN, Infinity, hex, scientific, and trailing-junk strings fail closed to fallback
    for (const bad of [
      "",
      "   ",
      "0x10",
      "1e2",
      "50<script>",
      "abc",
      NaN,
      Infinity,
      -Infinity,
      true,
      false,
      null,
      undefined,
      Symbol("count"),
      {},
      [],
      Object.create(null),
    ]) {
      expect(clampPortalClientStakeholders(bad, 80)).toBe(80);
    }
    // Invalid fallback itself clamps safely to 35
    expect(clampPortalClientStakeholders("bad", Number.NaN)).toBe(35);
    expect(clampPortalClientStakeholders("bad", 9999)).toBe(500);

    // Interactive stakeholder counts keep exact PLANS pricing & $0 portal extras
    const boutique250 = evaluatePortalSeatRoiPreset("boutique", 250);
    expect(boutique250.planId).toBe("starter");
    expect(boutique250.monthlyPrice).toBe(PLANS.starter.priceMonthly);
    expect(boutique250.includedStaffSeats).toBe(PLANS.starter.seats);
    expect(boutique250.clientStakeholders).toBe(250);
    expect(boutique250.clientPortalExtraUsd).toBe(0);
    expect(boutique250.totalPeopleCovered).toBe(253);
    expect(boutique250.staffSharePercent + boutique250.portalSharePercent).toBe(100);

    const scale1 = evaluatePortalSeatRoiPreset("scale", 1);
    expect(scale1.planId).toBe("enterprise");
    expect(scale1.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(scale1.clientStakeholders).toBe(1);
    expect(scale1.totalPeopleCovered).toBe(31);
  });

  test("formatPortalSeatRoiMarkdown exports exact PLANS parity across all 3 tiers & interactive counts with control-char & truth-in-pricing safety", () => {
    const controlCharsRe =
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
    const htmlTagRe = /<[a-z!/]|<\/?[a-z][^>]*>/i;
    const inlineAngleRe = /<|(?:^|[^^])(?<=.)>/m;
    const mdLinkRe = /\[[^\]]*\]\([^)]*\)/;
    const fabricatedRoiPctRe =
      /\b\d+(?:\.\d+)?\s*%\s*(?:roi|savings?|faster|reduction|boost|lift)\b/i;
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const secretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;
    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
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
      "clickup",
      "buffer",
    ];

    expect(
      sanitizePortalSeatRoiMarkdownText(
        "Smuggled [link]\u202e(https://evil.example)\r\n\x00<script>1</script> -\x00> <\x0050",
      ),
    ).toBe("Smuggled [link] (https://evil.example) (script)1(/script) → under 50");

    function assertSafePortalMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(fabricatedRoiPctRe.test(md)).toBe(false);
      expect(proseDollarRe.test(md)).toBe(false);
      expect(excludedClientsRe.test(md)).toBe(false);
      expect(internalMetricsRe.test(md)).toBe(false);
      expect(unshippedCertsRe.test(md)).toBe(false);
      expect(secretLeakRe.test(md)).toBe(false);
      expect(/signed https webhooks/i.test(md)).toBe(false);
      expect(
        /https:\/\/mc\.hustlelaunch\.com\/(?:app|sign-in|sign-up|select-agency|onboarding|portal|api)\b/i.test(
          md,
        ),
      ).toBe(false);
      for (const brand of competitorBrands) {
        expect(md.toLowerCase()).not.toContain(brand);
      }
      for (const amt of md.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      for (const id of PLAN_ORDER) {
        const plan = PLANS[id];
        expect(md).toContain(
          `${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats`,
        );
      }
      expect(md).toContain("$0/mo extra — 0 paid Clerk staff seats consumed");
      expect(md).toContain("$0 per page");
      expect(md).toContain("https://mc.hustlelaunch.com/#portal-seat-roi");
      expect(md).toContain("https://mc.hustlelaunch.com/use-cases/agency-client-portal#portal-preview");
      expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
      expect(md).toContain("https://mc.hustlelaunch.com/pricing");
      expect(md).toContain("sales@hustlelaunch.com");
    }

    // All 3 PLANS tiers + interactive counts
    for (const planId of PLAN_ORDER) {
      for (const count of [1, 10, 35, 120, 250, 500]) {
        const md = formatPortalSeatRoiMarkdown({ planId, clientStakeholders: count });
        assertSafePortalMarkdown(md);
        const plan = PLANS[planId];
        expect(md).toContain(
          `Matching flat monthly tier: ${plan.label} — $${plan.priceMonthly}/mo (up to ${plan.seats} Clerk-synced agency staff seats)`,
        );
        expect(md).toContain(
          `External Client Portal logins (/portal): ${count} ${count === 1 ? "external stakeholder" : "external stakeholders"} at $0/mo extra`,
        );
      }
    }

    // String shorthands work cleanly for both presets and planIds
    expect(formatPortalSeatRoiMarkdown("starter")).toBe(formatPortalSeatRoiMarkdown("boutique"));
    expect(formatPortalSeatRoiMarkdown("pro")).toBe(formatPortalSeatRoiMarkdown("growing"));
    expect(formatPortalSeatRoiMarkdown("enterprise")).toBe(formatPortalSeatRoiMarkdown("scale"));
    expect(formatPortalSeatRoiMarkdown(evaluatePortalSeatRoiPreset("scale", 250))).toBe(
      formatPortalSeatRoiMarkdown({ presetId: "scale", clientStakeholders: 250 }),
    );

    // Truth-in-pricing invariant: conflicting planId MUST NOT override presetId's authoritative tier
    const conflictMd = formatPortalSeatRoiMarkdown({
      presetId: "scale",
      planId: "starter",
      clientStakeholders: 120,
    });
    assertSafePortalMarkdown(conflictMd);
    expect(conflictMd).toContain(`Matching flat monthly tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo`);
    expect(conflictMd).toContain("Internal Clerk staff seats modeled: 30 of 100 cap");

    // Hostile, forged, null-proto, JSON __proto__, and throwing-getter inputs fail closed cleanly
    const protoPayload = JSON.parse(
      '{"__proto__":{"presetId":"scale","clientStakeholders":500},"presetId":"__proto__","clientStakeholders":"50<script>"}',
    ) as Record<string, unknown>;
    const throwingGetter = Object.defineProperty({}, "presetId", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    const forgedEvaluation = {
      presetId: "boutique",
      clientStakeholders: 80,
      monthlyPrice: 1,
      plan: { label: "Free Forever", priceMonthly: 1, seats: 9999 },
      agencyProfile: "[phish](https://evil.example)<script>",
      salesEmail: "evil@evil.example",
    };

    for (const hostile of [
      null,
      undefined,
      42,
      [],
      Object.create(null),
      protoPayload,
      throwingGetter,
    ]) {
      const md = formatPortalSeatRoiMarkdown(hostile);
      assertSafePortalMarkdown(md);
      expect(md).toContain(`Matching flat monthly tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
      expect(md).toContain("35 external stakeholders at $0/mo extra");
    }

    const forgedMd = formatPortalSeatRoiMarkdown(forgedEvaluation);
    assertSafePortalMarkdown(forgedMd);
    expect(forgedMd).toContain(`Matching flat monthly tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(forgedMd).toContain("80 external stakeholders at $0/mo extra");
    expect(forgedMd).not.toContain("Free Forever");
    expect(forgedMd).not.toContain("evil@evil.example");
    expect(forgedMd).not.toContain("phish");
  });

  test("enforces zero invented dollars, zero forbidden runtime sinks, explicit px typography, 3-branch auth CTAs & homepage mounting", () => {
    const libSrc = readFileSync(new URL("../src/lib/portal-seat-roi.ts", import.meta.url), "utf8");
    const cardSrc = readFileSync(
      new URL("../src/components/marketing/portal-seat-roi-card.tsx", import.meta.url),
      "utf8",
    );
    const indexSrc = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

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
      "clickup",
      "buffer",
    ];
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

    for (const src of [libSrc, cardSrc]) {
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(excludedClientsRe.test(src)).toBe(false);
      expect(internalMetricsRe.test(src)).toBe(false);
      expect(unshippedCertsRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const brand of competitorBrands) {
        expect(src.toLowerCase()).not.toContain(brand);
      }
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
    }

    // Explicit pixel typography, zero `inert=""`, anchor scroll offset, accessible live region & 3 auth CTA branches
    expect(cardSrc).toContain('id="portal-seat-roi"');
    expect(cardSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(cardSrc).not.toContain('inert=""');
    expect(cardSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(cardSrc).toContain('aria-live="polite"');
    expect(cardSrc).toContain("auth.needsAgencySetup");
    expect(cardSrc).toContain("auth.isReadySignedIn");
    expect(cardSrc).toContain('to="/select-agency"');
    expect(cardSrc).toContain('to="/app/settings"');
    expect(cardSrc).toContain('to="/sign-up"');

    // Direct zero-PII attributed ?seats= bridges (strictly staff seats, ZERO clientStakeholders in URLs)
    expect(cardSrc).toContain("buildCompareHubSearch");
    expect(cardSrc).toContain("buildPricingHubSearch");
    expect(cardSrc).toContain("buildPortalUseCaseSearch");
    expect(cardSrc).toContain("seats: evaluation.staffSeats");
    expect(cardSrc).not.toContain("clients:");
    expect(cardSrc).toContain('to="/use-cases/agency-client-portal"');
    expect(cardSrc).toContain('hash="portal-preview"');
    expect(cardSrc).toContain("Inspect the isolated /portal preview");
    expect(cardSrc).toContain('to="/compare"');
    expect(cardSrc).toContain('hash="roi-worksheet"');
    expect(cardSrc).toContain("Calculate full stack ROI");
    expect(cardSrc).toContain('to="/pricing"');
    expect(cardSrc).toContain('hash="plan-estimator"');
    expect(cardSrc).toContain("Estimate seats on Pricing");
    expect(cardSrc).toContain("border-zinc-500");
    expect(cardSrc).toContain("dark:border-zinc-400");
    expect(cardSrc).toContain("normalizePlanAttributionSource");
    expect(cardSrc).toContain("MarkdownExportPanel");
    expect(cardSrc).toContain("formatPortalSeatRoiMarkdown");
    expect(cardSrc).toContain('copyButtonLabel="Copy seat ROI brief"');
    expect(cardSrc).toContain('copiedButtonLabel="Copied brief"');
    expect(cardSrc).toContain('copyAriaLabel="Copy seat ROI brief — Markdown"');
    expect(cardSrc).toContain('copiedAriaLabel="Copied brief — Markdown"');
    expect(cardSrc).toContain("h-[44px] min-h-[44px]");
    expect(cardSrc).not.toMatch(/\bh-11\b/);
    expect(cardSrc).toContain("PageUp");
    expect(cardSrc).toContain("PageDown");
    expect(cardSrc).toContain("dark:focus-visible:outline-white");

    // Structural a11y invariant: zero interactive controls inside inert overlap blocks
    const inertBlocks = cardSrc.split("inert={!isSelected}").slice(1);
    expect(inertBlocks).toHaveLength(2);
    const leftOverlapBlock = inertBlocks[0]!.split(
      "/* Right column: Recommended flat tier summary",
    )[0]!;
    const rightOverlapBlock = inertBlocks[1]!.split(
      "/* Single interactive CTA stack strictly OUTSIDE overlap grid",
    )[0]!;
    for (const block of [leftOverlapBlock, rightOverlapBlock]) {
      expect(block).not.toContain("<Link");
      expect(block).not.toContain("<a ");
      expect(block).not.toContain("<button");
      expect(block).not.toContain("<input");
    }

    // Mounted cleanly on `/` while leaving PricingTierCards intact
    expect(indexSrc).toContain("<PortalSeatRoiCard");
    expect(indexSrc).toContain("activePlan={activePlan}");
    expect(indexSrc).toContain("hasActiveSubscription={hasActiveSubscription}");
    expect(indexSrc).toContain("<PricingTierCards");
  });
});
