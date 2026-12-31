import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import {
  buildPortalSeatRoiBridgeSearches,
  buildPortalSeatRoiShareUrl,
  clampPortalClientStakeholders,
  DEFAULT_PORTAL_ROI_PRESET_ID,
  evaluatePortalSeatRoiPreset,
  evaluatePortalSeatRoiScenario,
  formatPortalSeatRoiMarkdown,
  isPortalRoiPresetId,
  MAX_PORTAL_STAKEHOLDERS,
  MIN_PORTAL_STAKEHOLDERS,
  normalizePortalRoiPresetId,
  normalizePortalSeatRoiClientsQuery,
  normalizePortalSeatRoiSeatsQuery,
  PORTAL_ROI_EVALUATIONS,
  PORTAL_ROI_PRESET_IDS,
  PORTAL_ROI_PRESETS,
  PORTAL_SEAT_ROI_HASH,
  PORTAL_SEAT_ROI_SHARE_BASE_URL,
  PORTAL_STAKEHOLDER_QUICK_COUNTS,
  resolvePortalPresetForPlanId,
  sanitizePortalSeatRoiMarkdownText,
  validateHomepageSearch,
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

  test("validates homepage ?seats=&clients= fail-closed, round-trips share URLs, handles >100 Enterprise volume honestly, and keeps clients off all outbound bridges", () => {
    expect(PORTAL_SEAT_ROI_SHARE_BASE_URL).toBe("https://mc.hustlelaunch.com/");
    expect(PORTAL_SEAT_ROI_HASH).toBe("portal-seat-roi");
    expect(normalizePortalSeatRoiSeatsQuery(1)).toBe(1);
    expect(normalizePortalSeatRoiSeatsQuery("18")).toBe(18);
    expect(normalizePortalSeatRoiSeatsQuery(500)).toBe(500);
    expect(normalizePortalSeatRoiClientsQuery(1)).toBe(1);
    expect(normalizePortalSeatRoiClientsQuery("45")).toBe(45);
    expect(normalizePortalSeatRoiClientsQuery(500)).toBe(500);
    // Homepage clients cap strictly matches MAX_PORTAL_STAKEHOLDERS (500), never 1000
    expect(normalizePortalSeatRoiClientsQuery(501)).toBeNull();
    expect(normalizePortalSeatRoiClientsQuery(1000)).toBeNull();

    const valid = validateHomepageSearch({
      plan: "PRO",
      src: "COMPARE",
      seats: "18",
      clients: "45",
      from: "home",
      evil: "http://169.254.169.254",
      email: "owner@agency.com",
    });
    expect(valid).toEqual({
      plan: "pro",
      src: "compare",
      seats: 18,
      clients: 45,
    });
    expect(validateHomepageSearch(valid)).toEqual(valid);

    for (const badSearch of [
      { from: "home" },
      { plan: " pro " },
      { plan: "pro\n" },
      { plan: "pro\ufeff" },
      { plan: "pro\u202e" },
      { plan: "__proto__" },
      { plan: ["pro"] },
      { src: " home " },
      { src: "home\x00" },
      { src: "owner@agency.com" },
      { src: "http://169.254.169.254" },
      { src: ["home"] },
      { seats: 0 },
      { seats: -0 },
      { seats: -5 },
      { seats: 501 },
      { seats: 9999 },
      { seats: 18.5 },
      { seats: "18.5" },
      { seats: "018" },
      { seats: "1e2" },
      { seats: "+18" },
      { seats: " 18 " },
      { seats: "18\n" },
      { seats: "" },
      { seats: ["18"] },
      { seats: "__proto__" },
      { clients: 0 },
      { clients: -0 },
      { clients: -5 },
      { clients: 501 },
      { clients: 1000 },
      { clients: 45.5 },
      { clients: "45.5" },
      { clients: "045" },
      { clients: "1e2" },
      { clients: "+45" },
      { clients: " 45 " },
      { clients: "45\u202e" },
      { clients: "" },
      { clients: ["45"] },
      { clients: "__proto__" },
    ]) {
      expect(validateHomepageSearch(badSearch)).toEqual({});
    }

    const protoPayload = JSON.parse(
      '{"__proto__":{"seats":18,"clients":45,"plan":"enterprise","src":"home","polluted":true},"constructor":"bad","prototype":"bad","toString":"bad","seats":"__proto__","clients":"-5","evil":"http://169.254.169.254"}',
    ) as Record<string, unknown>;
    const sanitized = validateHomepageSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    const throwingGetter = Object.defineProperty({}, "clients", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(validateHomepageSearch(throwingGetter)).toEqual({});
    expect(validateHomepageSearch(null as never)).toEqual({});
    expect(validateHomepageSearch([] as never)).toEqual({});

    // Exact scenario evaluations: 18/45, 1/500 (100% portal share), and 150/45 (>100 custom Enterprise volume)
    const s18 = evaluatePortalSeatRoiScenario(18, 45);
    expect(s18.planId).toBe("enterprise");
    expect(s18.preset.id).toBe("scale");
    expect(s18.staffSeats).toBe(18);
    expect(s18.headroomSeats).toBe(82);
    expect(s18.exceedsEnterpriseSeats).toBe(false);
    expect(s18.extraSeatsNeeded).toBe(0);
    expect(s18.clientStakeholders).toBe(45);
    expect(s18.totalPeopleCovered).toBe(63);

    const s1_500 = evaluatePortalSeatRoiScenario(1, 500);
    expect(s1_500.planId).toBe("starter");
    expect(s1_500.portalSharePercent).toBe(100);
    expect(s1_500.staffSharePercent).toBe(0);
    expect(s1_500.totalPeopleCovered).toBe(501);

    const s150 = evaluatePortalSeatRoiScenario(150, 45);
    expect(s150.planId).toBe("enterprise");
    expect(s150.staffSeats).toBe(150);
    expect(s150.includedStaffSeats).toBe(100);
    expect(s150.headroomSeats).toBe(0);
    expect(s150.exceedsEnterpriseSeats).toBe(true);
    expect(s150.extraSeatsNeeded).toBe(50);
    expect(s150.totalPeopleCovered).toBe(195);

    const md150 = formatPortalSeatRoiMarkdown({ staffSeats: 150, clientStakeholders: 45 });
    expect(md150).toContain("Enterprise ($699/mo base for up to 100 Clerk-synced agency staff seats) + custom seat volume (+50 extra seats via sales@hustlelaunch.com)");
    expect(md150).toContain("- Reopen this seat-isolation brief: https://mc.hustlelaunch.com/?seats=150&clients=45#portal-seat-roi");
    expect(md150).not.toContain("at full 100-seat tier cap");

    // Share URL round-trip & hostile fail-closed
    const shareUrl = buildPortalSeatRoiShareUrl({ seats: 18, clients: 45 });
    expect(shareUrl).toBe("https://mc.hustlelaunch.com/?seats=18&clients=45#portal-seat-roi");
    const parsedShare = new URL(shareUrl);
    expect(validateHomepageSearch(Object.fromEntries(parsedShare.searchParams))).toEqual({
      seats: 18,
      clients: 45,
    });
    expect(buildPortalSeatRoiShareUrl({ seats: 18, clients: 45, src: "compare" })).toBe(
      "https://mc.hustlelaunch.com/?seats=18&clients=45&src=compare#portal-seat-roi",
    );
    expect(buildPortalSeatRoiShareUrl(protoPayload)).toBe(
      "https://mc.hustlelaunch.com/#portal-seat-roi",
    );
    expect(buildPortalSeatRoiShareUrl(null)).toBe("https://mc.hustlelaunch.com/#portal-seat-roi");

    // Outbound bridges carry strictly ?seats= (NEVER clients) and keep auth CTA seats-free
    const bridges = buildPortalSeatRoiBridgeSearches({
      staffSeats: 18,
      planId: "starter", // overridden by authoritative seats=18 -> enterprise
      src: "home",
    });
    expect(bridges.planId).toBe("enterprise");
    expect(bridges.staffSeats).toBe(18);
    expect(bridges.ctaSearch).toEqual({ plan: "enterprise", src: "home" });
    expect("seats" in bridges.ctaSearch).toBe(false);
    expect("clients" in bridges.ctaSearch).toBe(false);
    for (const bridgeSearch of [
      bridges.pricingEstimatorSearch,
      bridges.forAgenciesTimelineSearch,
      bridges.compareRoiSearch,
      bridges.portalPreviewSearch,
      bridges.docsChecklistSearch,
      bridges.securityInspectorSearch,
    ]) {
      expect(bridgeSearch).toEqual({ plan: "enterprise", src: "home", seats: 18 });
      expect("clients" in bridgeSearch).toBe(false);
    }
  });

  test("formatPortalSeatRoiMarkdown exports exact PLANS parity across all 3 tiers & interactive counts with control-char & truth-in-pricing safety", () => {
    const controlCharsRe =
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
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
      expect(/[?&](?:src|from)=/i.test(md)).toBe(false);
      const reopenMatch = md.match(
        /^- Reopen this seat-isolation brief: (https:\/\/mc\.hustlelaunch\.com\/\?seats=\d+&clients=\d+#portal-seat-roi)$/m,
      );
      expect(reopenMatch).not.toBeNull();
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

    // Direct zero-PII attributed ?seats= bridges (strictly staff seats, ZERO clients on outbound bridges)
    expect(cardSrc).toContain("buildPortalSeatRoiBridgeSearches");
    expect(cardSrc).toContain("buildPortalSeatRoiShareUrl");
    expect(cardSrc).toContain('buttonLabel: "Copy seat-isolation link"');
    expect(cardSrc).toContain('copiedButtonLabel: "Copied seat-isolation link"');
    expect(cardSrc).toContain('copyAriaLabel: "Copy seat-isolation link"');
    expect(cardSrc).toContain('copiedAriaLabel: "Copied seat-isolation link to clipboard"');
    expect(cardSrc).toContain('ghost="1000"');
    expect(cardSrc).toContain('ghost="500"');
    expect(cardSrc).toContain('ghost="100"');
    expect(cardSrc).toContain("prevInitialSeatsRef");
    expect(cardSrc).toContain("prevInitialClientsRef");
    expect(cardSrc).toContain('to="/use-cases/agency-client-portal"');
    expect(cardSrc).toContain('hash="portal-preview"');
    expect(cardSrc).toContain("Inspect the isolated /portal preview");
    expect(cardSrc).toContain('to="/compare"');
    expect(cardSrc).toContain('hash="roi-worksheet"');
    expect(cardSrc).toContain("Calculate full stack ROI");
    expect(cardSrc).toContain('to="/pricing"');
    expect(cardSrc).toContain('hash="plan-estimator"');
    expect(cardSrc).toContain("Estimate seats on Pricing");
    expect(cardSrc).toContain('to="/for-agencies"');
    expect(cardSrc).toContain('hash="onboarding-timeline"');
    expect(cardSrc).toContain("Day 1–7 Rollout Timeline");
    expect(cardSrc).toContain('to="/docs"');
    expect(cardSrc).toContain('hash="migration-checklist"');
    expect(cardSrc).toContain("Launch Readiness Checklist");
    expect(cardSrc).toContain('to="/security"');
    expect(cardSrc).toContain('hash="security-inspector"');
    expect(cardSrc).toContain("SSRF &amp; Tenant Inspector");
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

    // Mounted cleanly on `/` with fail-closed validateHomepageSearch + re-validation while leaving PricingTierCards intact
    expect(indexSrc).toContain("validateSearch: validateHomepageSearch");
    expect(indexSrc).toContain("validateHomepageSearch(Route.useSearch()");
    expect(indexSrc).toContain("<PortalSeatRoiCard");
    expect(indexSrc).toContain("initialSeats={search.seats ?? null}");
    expect(indexSrc).toContain("initialClients={search.clients ?? null}");
    expect(indexSrc).toContain("activePlan={activePlan}");
    expect(indexSrc).toContain("hasActiveSubscription={hasActiveSubscription}");
    expect(indexSrc).toContain("<PricingTierCards");
  });
});
