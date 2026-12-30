import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import { buildRolloutBridgeSearches } from "../src/lib/onboarding-timeline";

const DOLLAR_RE = /\$\s*\d[\d,]*(?:\.\d+)?/g;
const PROSE_DOLLAR_RE = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
const FABRICATED_ROI_PCT_RE = /\b\d+(?:\.\d+)?\s*%\s*(?:roi|savings?|faster|reduction|boost|lift)\b/i;
const FREE_TRIAL_RE = /\b7[-\s]*day\s+free\s+trial\b/i;
const INTERNAL_METRICS_RE = /\b(wrr|mrr|arr)\b/i;
const EXCLUDED_CLIENTS_RE =
  /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
const UNSHIPPED_CERTS_RE =
  /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
const SECRET_LEAK_RE =
  /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;
const COMPETITOR_BRANDS = [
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
] as const;

const ALLOWED_DOLLARS = new Set([
  "$0",
  `$${PLANS.starter.priceMonthly}`,
  `$${PLANS.pro.priceMonthly}`,
  `$${PLANS.enterprise.priceMonthly}`,
]);

describe("First-Week Agency Rollout & ROI Bridge Strip (#rollout-bridge on /pricing, /use-cases, /security, and /docs)", () => {
  test("buildRolloutBridgeSearches preserves plan-free defaults, derives effectivePlan from seats, aligns mismatches, and fails closed on hostile inputs", () => {
    // Default unconfigured mount stays plan-free and seats-free
    const clean = buildRolloutBridgeSearches({
      planId: null,
      src: "pricing_rollout_bridge",
      seats: null,
    });
    expect(clean.effectivePlan).toBeNull();
    expect(clean.forwardedSeats).toBeNull();
    expect(clean.ctaSearch).toEqual({ src: "pricing_rollout_bridge" });
    expect(clean.forAgenciesSearch).toEqual({ src: "pricing_rollout_bridge" });
    expect(clean.compareRoiSearch).toEqual({ src: "pricing_rollout_bridge" });
    expect(clean.pricingEstimatorSearch).toEqual({ src: "pricing_rollout_bridge" });

    // Valid seats without explicit plan derives matching plan and forwards exact seats
    const seatsOnly = buildRolloutBridgeSearches({
      planId: null,
      src: "pricing_rollout_bridge",
      seats: 12,
    });
    expect(seatsOnly.effectivePlan).toBe("pro");
    expect(seatsOnly.forwardedSeats).toBe(12);
    expect(seatsOnly.ctaSearch).toEqual({ plan: "pro", src: "pricing_rollout_bridge" });
    expect(seatsOnly.forAgenciesSearch).toEqual({
      plan: "pro",
      src: "pricing_rollout_bridge",
      seats: 12,
    });
    expect(seatsOnly.compareRoiSearch).toEqual({
      plan: "pro",
      src: "pricing_rollout_bridge",
      seats: 12,
    });
    expect(seatsOnly.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "pricing_rollout_bridge",
      seats: 12,
    });

    // Starter & Enterprise >100 seats pass through cleanly
    expect(
      buildRolloutBridgeSearches({ planId: null, src: "docs_rollout_bridge", seats: 3 })
        .effectivePlan,
    ).toBe("starter");
    const ent120 = buildRolloutBridgeSearches({
      planId: "enterprise",
      src: "pricing_rollout_bridge",
      seats: 120,
    });
    expect(ent120.effectivePlan).toBe("enterprise");
    expect(ent120.forwardedSeats).toBe(120);
    expect(ent120.forAgenciesSearch).toEqual({
      plan: "enterprise",
      src: "pricing_rollout_bridge",
      seats: 120,
    });

    // Mismatched plan + seats aligns forwardedSeats to effectivePlan so destination doesn't contradict plan
    const mismatched = buildRolloutBridgeSearches({
      planId: "starter",
      src: "pricing_rollout_bridge",
      seats: 25,
    });
    expect(mismatched.effectivePlan).toBe("starter");
    expect(mismatched.forwardedSeats).toBe(PLANS.starter.seats);
    expect(mismatched.forAgenciesSearch).toEqual({
      plan: "starter",
      src: "pricing_rollout_bridge",
      seats: PLANS.starter.seats,
    });

    // Invalid/hostile inputs fail closed without leaking seats or src
    const protoPayload = JSON.parse(
      '{"__proto__":{"seats":12,"planId":"enterprise"},"planId":"__proto__","src":"__proto__","seats":"-99"}',
    );
    const throwingGetter = Object.defineProperty({}, "seats", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    for (const hostile of [
      null,
      undefined,
      [],
      protoPayload,
      throwingGetter,
      { planId: "pro", src: "pricing_rollout_bridge", seats: 0 },
      { planId: "pro", src: "pricing_rollout_bridge", seats: 501 },
      { planId: "pro", src: "pricing_rollout_bridge", seats: "012" },
      { planId: "pro", src: "pricing_rollout_bridge", seats: 12.5 },
    ]) {
      const res = buildRolloutBridgeSearches(hostile);
      expect(res.forwardedSeats).toBeNull();
      expect("seats" in res.ctaSearch).toBe(false);
      expect("seats" in res.forAgenciesSearch).toBe(false);
      expect("seats" in res.compareRoiSearch).toBe(false);
      expect("seats" in res.pricingEstimatorSearch).toBe(false);
    }
  });

  test("enforces static hygiene, explicit px typography, zero interactive controls in inert overlaps, and attributed CTAs", () => {
    const stripSrc = readFileSync(
      new URL("../src/components/marketing/rollout-roi-bridge-strip.tsx", import.meta.url),
      "utf8",
    );
    const pricingSrc = readFileSync(new URL("../src/routes/pricing.tsx", import.meta.url), "utf8");
    const useCasesSrc = readFileSync(
      new URL("../src/routes/use-cases.tsx", import.meta.url),
      "utf8",
    );
    const securitySrc = readFileSync(new URL("../src/routes/security.tsx", import.meta.url), "utf8");
    const docsSrc = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    const planEstimatorSrc = readFileSync(
      new URL("../src/components/marketing/plan-estimator.tsx", import.meta.url),
      "utf8",
    );
    const timelineCardSrc = readFileSync(
      new URL("../src/components/marketing/onboarding-timeline-card.tsx", import.meta.url),
      "utf8",
    );
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );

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

    for (const sink of forbiddenSinks) {
      expect(stripSrc).not.toMatch(sink);
    }
    expect(stripSrc).not.toContain('inert=""');
    expect(stripSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(PROSE_DOLLAR_RE.test(stripSrc)).toBe(false);
    expect(FABRICATED_ROI_PCT_RE.test(stripSrc)).toBe(false);
    expect(FREE_TRIAL_RE.test(stripSrc)).toBe(false);
    expect(INTERNAL_METRICS_RE.test(stripSrc)).toBe(false);
    expect(EXCLUDED_CLIENTS_RE.test(stripSrc)).toBe(false);
    expect(UNSHIPPED_CERTS_RE.test(stripSrc)).toBe(false);
    expect(SECRET_LEAK_RE.test(stripSrc)).toBe(false);
    expect(/signed https webhooks/i.test(stripSrc)).toBe(false);
    for (const brand of COMPETITOR_BRANDS) {
      expect(stripSrc.toLowerCase()).not.toContain(brand);
    }
    for (const amt of stripSrc.match(DOLLAR_RE) ?? []) {
      expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
    }

    // Anchor, scroll offset, attributed bridges, security/docs 4-link grids, alternating docs surface bg, and 3-branch auth CTA (including search-free /app)
    expect(stripSrc).toContain('id="rollout-bridge"');
    expect(stripSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(stripSrc).toContain('surface === "security" || surface === "docs" ? "border-t" : "border-b"');
    expect(stripSrc).toContain('"bg-[#FCFCF9] dark:bg-[#09090b]"');
    expect(stripSrc).toContain("whitespace-normal");
    expect(stripSrc).toContain("ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES");
    expect(stripSrc).toContain('security: "security_rollout_bridge"');
    expect(stripSrc).toContain('docs: "docs_rollout_bridge"');
    expect(stripSrc).toContain('to="/for-agencies"');
    expect(stripSrc).toContain('hash="onboarding-timeline"');
    expect(stripSrc).toContain('to="/docs"');
    expect(stripSrc).toContain('hash="cli-builder"');
    expect(stripSrc).toContain('hash="migration-checklist"');
    expect(stripSrc).toContain('to="/compare"');
    expect(stripSrc).toContain('hash="roi-worksheet"');
    expect(stripSrc).toContain('to="/pricing"');
    expect(stripSrc).toContain('hash="plan-estimator"');
    expect(stripSrc).toContain('to="/select-agency"');
    expect(stripSrc).toContain('to="/app"');
    expect(stripSrc).not.toMatch(/to="\/app"\s+search=/);
    expect(stripSrc).toContain('to="/sign-up"');
    expect(stripSrc).toContain("normalizePlanAttributionSource");
    expect(stripSrc).toContain("buildRolloutBridgeSearches");
    expect(stripSrc).toContain("border-zinc-500");
    expect(stripSrc).toContain("dark:border-zinc-400");
    expect(stripSrc).toContain("search={forAgenciesSearch}");
    expect(stripSrc).toContain("search={compareRoiSearch}");
    expect(stripSrc).toContain("search={pricingEstimatorSearch}");
    expect(stripSrc).toContain("normalizeOnboardingTimelineTier(effectivePlan)");

    // Structural a11y invariant: zero interactive controls inside either inert overlap block
    const inertBlocks = stripSrc.split("inert={!isSelected}").slice(1);
    expect(inertBlocks).toHaveLength(2);
    const badgeBlock = inertBlocks[0]!.split(
      "/* Non-interactive 4-milestone Day 1 -> Day 7 summary overlap",
    )[0]!;
    const milestoneBlock = inertBlocks[1]!.split(
      "/* Interactive attributed CTAs strictly OUTSIDE the inert overlap stack */",
    )[0]!;
    for (const block of [badgeBlock, milestoneBlock]) {
      expect(block).not.toContain("<Link");
      expect(block).not.toContain("<a ");
      expect(block).not.toContain("<button");
      expect(block).not.toContain("<input");
    }

    // Mounted on /pricing between #compare and #pricing-faq with gated ?seats= pass-through
    expect(pricingSrc).toContain("<RolloutRoiBridgeStrip");
    expect(pricingSrc).toContain('attributionSource="pricing_rollout_bridge"');
    expect(pricingSrc).toContain("selectedPlan={effectivePlan}");
    expect(pricingSrc).toContain("seats={hasConfiguredSeats ? sharedStaffSeats : null}");
    const pricingComparePos = pricingSrc.indexOf('id="compare"');
    const pricingBridgePos = pricingSrc.indexOf("<RolloutRoiBridgeStrip");
    const pricingFaqPos = pricingSrc.indexOf('id="pricing-faq"');
    expect(pricingComparePos).toBeGreaterThan(-1);
    expect(pricingBridgePos).toBeGreaterThan(pricingComparePos);
    expect(pricingFaqPos).toBeGreaterThan(pricingBridgePos);

    // Mounted on /use-cases between #workflows and #use-cases-faq
    expect(useCasesSrc).toContain("<RolloutRoiBridgeStrip");
    expect(useCasesSrc).toContain('attributionSource="use_cases_rollout_bridge"');
    expect(useCasesSrc).toContain("selectedPlan={search.plan ?? null}");
    const workflowsPos = useCasesSrc.indexOf('id="workflows"');
    const useCasesBridgePos = useCasesSrc.indexOf("<RolloutRoiBridgeStrip");
    const useCasesFaqPos = useCasesSrc.indexOf('id="use-cases-faq"');
    expect(workflowsPos).toBeGreaterThan(-1);
    expect(useCasesBridgePos).toBeGreaterThan(workflowsPos);
    expect(useCasesFaqPos).toBeGreaterThan(useCasesBridgePos);

    // Mounted on /security between #http-headers and #security-faq, with matching hero nav document order & ?seats= continuity
    expect(securitySrc).toContain("<RolloutRoiBridgeStrip");
    expect(securitySrc).toContain('attributionSource="security_rollout_bridge"');
    expect(securitySrc).toContain('surface="security"');
    expect(securitySrc).toContain("selectedPlan={effectivePlan}");
    expect(securitySrc).toContain("seats={search.seats ?? null}");
    const securityHeadersPos = securitySrc.indexOf('id="http-headers"');
    const securityBridgePos = securitySrc.indexOf("<RolloutRoiBridgeStrip");
    const securityFaqPos = securitySrc.indexOf('id="security-faq"');
    expect(securityHeadersPos).toBeGreaterThan(-1);
    expect(securityBridgePos).toBeGreaterThan(securityHeadersPos);
    expect(securityFaqPos).toBeGreaterThan(securityBridgePos);

    const navHeadersPos = securitySrc.indexOf('href="#http-headers"');
    const navBridgePos = securitySrc.indexOf('href="#rollout-bridge"');
    const navFaqPos = securitySrc.indexOf('href="#security-faq"');
    expect(navHeadersPos).toBeGreaterThan(-1);
    expect(navBridgePos).toBeGreaterThan(navHeadersPos);
    expect(navFaqPos).toBeGreaterThan(navBridgePos);

    // Mounted on /docs between <MigrationReadinessChecklist and #docs-faq, with matching hero nav document order & ?seats= continuity
    expect(docsSrc).toContain("<RolloutRoiBridgeStrip");
    expect(docsSrc).toContain('attributionSource="docs_rollout_bridge"');
    expect(docsSrc).toContain('surface="docs"');
    expect(docsSrc).toContain("selectedPlan={effectivePlan}");
    expect(docsSrc).toContain("seats={search.seats ?? null}");
    const docsChecklistPos = docsSrc.indexOf("<MigrationReadinessChecklist");
    const docsBridgePos = docsSrc.indexOf("<RolloutRoiBridgeStrip");
    const docsFaqPos = docsSrc.indexOf('id="docs-faq"');
    expect(docsChecklistPos).toBeGreaterThan(-1);
    expect(docsBridgePos).toBeGreaterThan(docsChecklistPos);
    expect(docsFaqPos).toBeGreaterThan(docsBridgePos);

    const docsNavChecklistPos = docsSrc.indexOf('href="#migration-checklist"');
    const docsNavBridgePos = docsSrc.indexOf('href="#rollout-bridge"');
    const docsNavFaqPos = docsSrc.indexOf('href="#docs-faq"');
    expect(docsNavChecklistPos).toBeGreaterThan(-1);
    expect(docsNavBridgePos).toBeGreaterThan(docsNavChecklistPos);
    expect(docsNavFaqPos).toBeGreaterThan(docsNavBridgePos);

    // PlanEstimator on /pricing preserves incoming docs_rollout_bridge attribution fail-closed
    expect(planEstimatorSrc).toContain("resolveWidgetAttributionSource");
    expect(planEstimatorSrc).toContain("incomingAttributionSource");
    expect(pricingSrc).toContain('genericHubSource="pricing"');

    // OnboardingTimelineCard on /for-agencies preserves incoming bridge attribution fail-closed
    expect(timelineCardSrc).toContain("resolveWidgetAttributionSource");
    expect(timelineCardSrc).toContain("incomingAttributionSource");
    expect(forAgenciesSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(forAgenciesSrc).toContain('genericHubSource="for_agencies"');
  });
});
