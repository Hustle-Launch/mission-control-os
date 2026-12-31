import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import {
  buildOnboardingTimelineBridgeSearches,
  buildOnboardingTimelineShareUrl,
  DEFAULT_ONBOARDING_TIMELINE_TIER,
  evaluateOnboardingTimeline,
  formatOnboardingTimelineMarkdown,
  isOnboardingTimelineTier,
  normalizeOnboardingTimelinePlanQuery,
  normalizeOnboardingTimelineSeatsQuery,
  normalizeOnboardingTimelineTier,
  ONBOARDING_TIMELINE_EVALUATIONS,
  ONBOARDING_TIMELINE_HASH,
  ONBOARDING_TIMELINE_SHARE_BASE_URL,
  ONBOARDING_TIMELINE_TIERS,
} from "../src/lib/onboarding-timeline";
import { validateForAgenciesSearch } from "../src/lib/stack-consolidation";

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const HTML_TAG_RE = /<[a-z!/]|<\/?[a-z][^>]*>/i;
const INLINE_ANGLE_RE = /<|(?:^|[^^])(?<=.)>/m;
const MD_LINK_RE = /\[[^\]]*\]\([^)]*\)/;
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

function assertSafeTimelineMarkdown(md: string) {
  expect(CONTROL_CHARS_RE.test(md)).toBe(false);
  expect(HTML_TAG_RE.test(md)).toBe(false);
  expect(INLINE_ANGLE_RE.test(md)).toBe(false);
  expect(MD_LINK_RE.test(md)).toBe(false);
  expect(PROSE_DOLLAR_RE.test(md)).toBe(false);
  expect(FABRICATED_ROI_PCT_RE.test(md)).toBe(false);
  expect(FREE_TRIAL_RE.test(md)).toBe(false);
  expect(INTERNAL_METRICS_RE.test(md)).toBe(false);
  expect(EXCLUDED_CLIENTS_RE.test(md)).toBe(false);
  expect(UNSHIPPED_CERTS_RE.test(md)).toBe(false);
  expect(SECRET_LEAK_RE.test(md)).toBe(false);
  expect(/signed https webhooks/i.test(md)).toBe(false);
  expect(
    /https:\/\/mc\.hustlelaunch\.com\/(?:app|sign-in|sign-up|select-agency|onboarding|portal|api)\b/i.test(
      md,
    ),
  ).toBe(false);
  for (const brand of COMPETITOR_BRANDS) {
    expect(md.toLowerCase()).not.toContain(brand);
  }
  for (const amt of md.match(DOLLAR_RE) ?? []) {
    expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
  }
  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    expect(md).toContain(
      `${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats`,
    );
  }
  expect(md).toContain("Day 1");
  expect(md).toContain("Days 2–3");
  expect(md).toContain("Days 4–5");
  expect(md).toContain("Days 6–7");
  expect(/[?&](?:src|from)=/i.test(md)).toBe(false);
  expect(md).toContain("- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=");
  expect(md).toContain("#onboarding-timeline");
  expect(md).toContain("https://mc.hustlelaunch.com/docs#migration-checklist");
  expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
  expect(md).toContain("https://mc.hustlelaunch.com/for-agencies");
  expect(md).toContain("sales@hustlelaunch.com");
}

describe("First-Week Agency Rollout & Onboarding Timeline Card (#onboarding-timeline on /for-agencies)", () => {
  test("strictly allowlists closed PLANS tiers and normalizes invalid/prototype inputs fail-closed", () => {
    expect(ONBOARDING_TIMELINE_TIERS).toEqual(["starter", "pro", "enterprise"]);
    expect(DEFAULT_ONBOARDING_TIMELINE_TIER).toBe("pro");
    expect(ONBOARDING_TIMELINE_EVALUATIONS).toHaveLength(3);

    for (const id of PLAN_ORDER) {
      expect(isOnboardingTimelineTier(id)).toBe(true);
      expect(normalizeOnboardingTimelineTier(` ${id.toUpperCase()} `)).toBe(id);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "free",
      "custom",
      "",
      null,
      undefined,
      123,
      true,
      Symbol("tier"),
      Object.create(null),
      {},
      [],
    ]) {
      expect(isOnboardingTimelineTier(bad)).toBe(false);
      expect(normalizeOnboardingTimelineTier(bad)).toBe("pro");
    }
  });

  test("evaluates all 3 PLANS tiers with exact seat/price parity and 4 truthful Day 1 -> Day 7 rollout phases", () => {
    for (const id of PLAN_ORDER) {
      const ev = evaluateOnboardingTimeline(id);
      expect(ev.planId).toBe(id);
      expect(ev.plan).toEqual(PLANS[id]);
      expect(ev.clientPortalExtraUsd).toBe(0);
      expect(ev.perPageCrawlFeeUsd).toBe(0);
      expect(ev.salesEmail).toBe("sales@hustlelaunch.com");
      expect(ev.phases).toHaveLength(4);
      expect(ev.phases.map((p) => p.dayWindow)).toEqual([
        "Day 1",
        "Days 2–3",
        "Days 4–5",
        "Days 6–7",
      ]);
    }

    expect(evaluateOnboardingTimeline("starter").seatRangeLabel).toBe("1–3 staff seats");
    expect(evaluateOnboardingTimeline("pro").seatRangeLabel).toBe("4–15 staff seats");
    expect(evaluateOnboardingTimeline("enterprise").seatRangeLabel).toBe("16–100 staff seats");
    expect(evaluateOnboardingTimeline("__proto__")).toEqual(evaluateOnboardingTimeline("pro"));
  });

  test("buildOnboardingTimelineBridgeSearches forwards validated bounded seats across pricing, compare, docs, and security while keeping auth seats-free", () => {
    // Matching tier preserves exact seat count (including >100 on enterprise)
    const pro12 = buildOnboardingTimelineBridgeSearches({
      planId: "pro",
      src: "for_agencies_onboarding",
      seats: 12,
    });
    expect(pro12.planId).toBe("pro");
    expect(pro12.forwardedSeats).toBe(12);
    expect(pro12.ctaSearch).toEqual({ plan: "pro", src: "for_agencies_onboarding" });
    expect("seats" in pro12.ctaSearch).toBe(false);
    expect(pro12.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "for_agencies_onboarding",
      seats: 12,
    });
    expect(pro12.compareRoiSearch).toEqual({
      plan: "pro",
      src: "for_agencies_onboarding",
      seats: 12,
    });
    expect(pro12.docsChecklistSearch).toEqual({
      plan: "pro",
      src: "for_agencies_onboarding",
      seats: 12,
    });
    expect(pro12.securityInspectorSearch).toEqual({
      plan: "pro",
      src: "for_agencies_onboarding",
      seats: 12,
    });

    const ent120 = buildOnboardingTimelineBridgeSearches({
      planId: "enterprise",
      src: "for_agencies_onboarding",
      seats: 120,
    });
    expect(ent120.forwardedSeats).toBe(120);
    expect(ent120.pricingEstimatorSearch).toEqual({
      plan: "enterprise",
      src: "for_agencies_onboarding",
      seats: 120,
    });
    expect(ent120.compareRoiSearch).toEqual({
      plan: "enterprise",
      src: "for_agencies_onboarding",
      seats: 120,
    });
    expect(ent120.docsChecklistSearch).toEqual({
      plan: "enterprise",
      src: "for_agencies_onboarding",
      seats: 120,
    });
    expect(ent120.securityInspectorSearch).toEqual({
      plan: "enterprise",
      src: "for_agencies_onboarding",
      seats: 120,
    });

    // Mismatched tier aligns seats to the selected tier's initial default so destination never contradicts tier
    const mismatched = buildOnboardingTimelineBridgeSearches({
      planId: "starter",
      src: "for_agencies_onboarding",
      seats: 25,
    });
    expect(mismatched.forwardedSeats).toBe(PLANS.starter.seats);
    expect(mismatched.pricingEstimatorSearch).toEqual({
      plan: "starter",
      src: "for_agencies_onboarding",
      seats: PLANS.starter.seats,
    });
    expect(mismatched.compareRoiSearch).toEqual({
      plan: "starter",
      src: "for_agencies_onboarding",
      seats: PLANS.starter.seats,
    });
    expect(mismatched.docsChecklistSearch).toEqual({
      plan: "starter",
      src: "for_agencies_onboarding",
      seats: PLANS.starter.seats,
    });
    expect(mismatched.securityInspectorSearch).toEqual({
      plan: "starter",
      src: "for_agencies_onboarding",
      seats: PLANS.starter.seats,
    });

    // Omitted or invalid/hostile seats fail closed without attaching seats
    for (const badSeats of [
      null,
      undefined,
      0,
      -0,
      -5,
      501,
      12.5,
      "012",
      "1e2",
      " 12 ",
      "12\n",
      "evil",
      "__proto__",
      [],
    ]) {
      const res = buildOnboardingTimelineBridgeSearches({
        planId: "pro",
        src: "for_agencies_onboarding",
        seats: badSeats,
      });
      expect(res.forwardedSeats).toBeNull();
      expect(res.pricingEstimatorSearch).toEqual({ plan: "pro", src: "for_agencies_onboarding" });
      expect(res.compareRoiSearch).toEqual({ plan: "pro", src: "for_agencies_onboarding" });
      expect(res.docsChecklistSearch).toEqual({ plan: "pro", src: "for_agencies_onboarding" });
      expect(res.securityInspectorSearch).toEqual({ plan: "pro", src: "for_agencies_onboarding" });
      expect("seats" in res.ctaSearch).toBe(false);
    }

    // Prototype & throwing getter payloads fail closed cleanly
    const protoInput = JSON.parse('{"__proto__":{"seats":12,"planId":"enterprise"},"src":"__proto__"}');
    const throwingInput = Object.defineProperty({}, "seats", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    for (const hostile of [null, undefined, [], protoInput, throwingInput]) {
      const res = buildOnboardingTimelineBridgeSearches(hostile);
      expect(res.planId).toBe("pro");
      expect(res.src).toBeNull();
      expect(res.forwardedSeats).toBeNull();
      expect(res.pricingEstimatorSearch).toEqual({ plan: "pro" });
      expect(res.compareRoiSearch).toEqual({ plan: "pro" });
      expect(res.docsChecklistSearch).toEqual({ plan: "pro" });
      expect(res.securityInspectorSearch).toEqual({ plan: "pro" });
    }
  });

  test("buildOnboardingTimelineShareUrl & query normalizers fail closed and round-trip cleanly with validateForAgenciesSearch", () => {
    expect(ONBOARDING_TIMELINE_SHARE_BASE_URL).toBe("https://mc.hustlelaunch.com/for-agencies");
    expect(ONBOARDING_TIMELINE_HASH).toBe("onboarding-timeline");

    expect(normalizeOnboardingTimelineSeatsQuery(1)).toBe(1);
    expect(normalizeOnboardingTimelineSeatsQuery("35")).toBe(35);
    expect(normalizeOnboardingTimelineSeatsQuery(500)).toBe(500);
    for (const badSeats of [
      0,
      -0,
      -5,
      501,
      12.5,
      "012",
      "1e2",
      " 35 ",
      "35\n",
      "",
      "   ",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      ["35"],
      null,
      undefined,
      {},
    ]) {
      expect(normalizeOnboardingTimelineSeatsQuery(badSeats)).toBeNull();
    }

    for (const id of PLAN_ORDER) {
      expect(normalizeOnboardingTimelinePlanQuery(id)).toBe(id);
    }
    for (const badPlan of [
      "PRO",
      " pro ",
      "pro\n",
      "pro\r\n",
      "pro\x00",
      "pro\ufeff",
      "",
      "   ",
      "free",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      ["pro"],
      null,
      undefined,
      123,
    ]) {
      expect(normalizeOnboardingTimelinePlanQuery(badPlan)).toBeNull();
    }

    const entUrl = buildOnboardingTimelineShareUrl({
      plan: "enterprise",
      seats: 35,
      src: "for_agencies_onboarding",
    });
    expect(entUrl).toBe(
      "https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=35&src=for_agencies_onboarding#onboarding-timeline",
    );
    const parsedEnt = new URL(entUrl);
    expect(validateForAgenciesSearch(Object.fromEntries(parsedEnt.searchParams))).toEqual({
      plan: "enterprise",
      seats: 35,
      src: "for_agencies_onboarding",
    });

    // Preserves >100 seats on enterprise, aligns mismatched seats to plan default
    expect(buildOnboardingTimelineShareUrl({ plan: "enterprise", seats: 120 })).toBe(
      "https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=120#onboarding-timeline",
    );
    expect(buildOnboardingTimelineShareUrl({ plan: "starter", seats: 35 })).toBe(
      "https://mc.hustlelaunch.com/for-agencies?plan=starter&seats=3#onboarding-timeline",
    );
    expect(buildOnboardingTimelineShareUrl({ plan: "pro" })).toBe(
      "https://mc.hustlelaunch.com/for-agencies?plan=pro#onboarding-timeline",
    );
    expect(buildOnboardingTimelineShareUrl({ seats: 35 })).toBe(
      "https://mc.hustlelaunch.com/for-agencies?seats=35#onboarding-timeline",
    );

    // Non-interference on /for-agencies when combined with ?tools= and ?steps=
    expect(
      validateForAgenciesSearch({
        plan: "enterprise",
        seats: "35",
        tools: "seo_crawler,dual_crm",
        steps: "clerk_seats,portal_roster",
        src: "for_agencies_onboarding",
        evil: "http://169.254.169.254",
      }),
    ).toEqual({
      plan: "enterprise",
      seats: 35,
      tools: "seo_crawler,dual_crm",
      steps: "clerk_seats,portal_roster",
      src: "for_agencies_onboarding",
    });

    // Hostile/prototype/control-char inputs emit bare canonical URL with zero dangling "?"
    const protoOpts = JSON.parse(
      '{"__proto__":{"plan":"enterprise","seats":35,"src":"for_agencies"},"plan":"__proto__","seats":"-5","src":"owner@agency.com"}',
    ) as Record<string, unknown>;
    const throwingOpts = Object.defineProperty({}, "plan", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    for (const hostile of [null, undefined, [], {}, protoOpts, throwingOpts]) {
      expect(buildOnboardingTimelineShareUrl(hostile as never)).toBe(
        "https://mc.hustlelaunch.com/for-agencies#onboarding-timeline",
      );
    }
  });

  test("formatOnboardingTimelineMarkdown exports distinct tier-specific Markdown with reopen links and discards forged/hostile inputs fail-closed", () => {
    const starterMd = formatOnboardingTimelineMarkdown("starter");
    const proMd = formatOnboardingTimelineMarkdown(evaluateOnboardingTimeline("pro"));
    const enterpriseMd = formatOnboardingTimelineMarkdown({ planId: "enterprise" }, { seats: 35 });

    assertSafeTimelineMarkdown(starterMd);
    assertSafeTimelineMarkdown(proMd);
    assertSafeTimelineMarkdown(enterpriseMd);

    expect(starterMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo (up to ${PLANS.starter.seats} Clerk-synced agency staff seats`);
    expect(starterMd).toContain(
      "- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=starter#onboarding-timeline",
    );
    expect(proMd).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo (up to ${PLANS.pro.seats} Clerk-synced agency staff seats`);
    expect(proMd).toContain(
      "- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=pro#onboarding-timeline",
    );
    expect(enterpriseMd).toContain(`Selected tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo (up to ${PLANS.enterprise.seats} Clerk-synced agency staff seats`);
    expect(enterpriseMd).toContain(
      "- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=35#onboarding-timeline",
    );
    expect(starterMd).not.toBe(proMd);
    expect(proMd).not.toBe(enterpriseMd);

    // Seats-only derivation & options.seats precedence over input.seats & >100 enterprise preservation
    const seatsOnlyMd = formatOnboardingTimelineMarkdown({ seats: 35 });
    assertSafeTimelineMarkdown(seatsOnlyMd);
    expect(seatsOnlyMd).toContain(
      "- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=35#onboarding-timeline",
    );
    const optionsPrecedenceMd = formatOnboardingTimelineMarkdown(
      { planId: "enterprise", seats: 25 },
      { seats: 120 },
    );
    assertSafeTimelineMarkdown(optionsPrecedenceMd);
    expect(optionsPrecedenceMd).toContain(
      `Selected tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo (up to ${PLANS.enterprise.seats} Clerk-synced agency staff seats`,
    );
    expect(optionsPrecedenceMd).toContain(
      "- Reopen this rollout timeline: https://mc.hustlelaunch.com/for-agencies?plan=enterprise&seats=120#onboarding-timeline",
    );

    // Forged derived summary fields are ignored and recomputed strictly from PLANS
    const forgedSummary = {
      planId: "starter",
      plan: { label: "Free Forever", priceMonthly: 1, seats: 9999, summary: "<script>" },
      teamProfile: "[evil](https://evil.example)",
      phases: [],
      salesEmail: "evil@evil.example",
    };
    const recomputed = formatOnboardingTimelineMarkdown(forgedSummary);
    assertSafeTimelineMarkdown(recomputed);
    expect(recomputed).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(recomputed).not.toContain("Free Forever");
    expect(recomputed).not.toContain("evil@evil.example");
    expect(recomputed).not.toContain("script");

    const protoPayload = JSON.parse(
      '{"__proto__":{"planId":"enterprise"},"planId":"__proto__"}',
    ) as Record<string, unknown>;
    const throwingGetter = Object.defineProperty({}, "planId", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    for (const hostile of [null, undefined, 42, [], Object.create(null), protoPayload, throwingGetter]) {
      const md = formatOnboardingTimelineMarkdown(hostile);
      assertSafeTimelineMarkdown(md);
      expect(md).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
    }
  });

  test("enforces static hygiene, explicit px typography, zero interactive controls inside overlap grids, and clean /for-agencies wiring", () => {
    const libSrc = readFileSync(new URL("../src/lib/onboarding-timeline.ts", import.meta.url), "utf8");
    const cardSrc = readFileSync(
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

    for (const src of [libSrc, cardSrc]) {
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
      expect(src).not.toContain('inert=""');
      expect(PROSE_DOLLAR_RE.test(src)).toBe(false);
      expect(FABRICATED_ROI_PCT_RE.test(src)).toBe(false);
      expect(FREE_TRIAL_RE.test(src)).toBe(false);
      expect(INTERNAL_METRICS_RE.test(src)).toBe(false);
      expect(EXCLUDED_CLIENTS_RE.test(src)).toBe(false);
      expect(UNSHIPPED_CERTS_RE.test(src)).toBe(false);
      expect(SECRET_LEAK_RE.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const brand of COMPETITOR_BRANDS) {
        expect(src.toLowerCase()).not.toContain(brand);
      }
      for (const amt of src.match(DOLLAR_RE) ?? []) {
        expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
    }

    // Explicit px typography, scroll offset, accessible live region, dark-mode selected outline, and 3-branch auth CTA
    expect(cardSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(cardSrc).toContain('id="onboarding-timeline"');
    expect(cardSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(cardSrc).toContain("inert={!isSelected}");
    expect(cardSrc).toContain("dark:focus-visible:outline-white");
    expect(cardSrc).toContain('aria-live="polite"');
    expect(cardSrc).toContain("auth.needsAgencySetup");
    expect(cardSrc).toContain("auth.isReadySignedIn");
    expect(cardSrc).toContain('to="/select-agency"');
    expect(cardSrc).toContain('to="/app/settings"');
    expect(cardSrc).toContain('to="/sign-up"');

    // Attributed TanStack <Link> bridges (query-before-hash) + WCAG 1.4.11 borders + MarkdownExportPanel + Copy timeline link
    expect(cardSrc).toContain("buildOnboardingTimelineBridgeSearches");
    expect(cardSrc).toContain("buildOnboardingTimelineShareUrl");
    expect(cardSrc).toContain("prevInitialPlanRef");
    expect(cardSrc).toContain("border-zinc-500");
    expect(cardSrc).toContain("dark:border-zinc-400");
    expect(cardSrc).toContain('to="/docs"');
    expect(cardSrc).toContain('hash="migration-checklist"');
    expect(cardSrc).toContain("search={docsChecklistSearch}");
    expect(cardSrc).toContain('to="/pricing"');
    expect(cardSrc).toContain('hash="plan-estimator"');
    expect(cardSrc).toContain("search={pricingEstimatorSearch}");
    expect(cardSrc).toContain('to="/compare"');
    expect(cardSrc).toContain('hash="roi-worksheet"');
    expect(cardSrc).toContain("search={compareRoiSearch}");
    expect(cardSrc).toContain('to="/security"');
    expect(cardSrc).toContain('hash="security-inspector"');
    expect(cardSrc).toContain("search={securityInspectorSearch}");
    expect(cardSrc).toContain("MarkdownExportPanel");
    expect(cardSrc).toContain('buttonLabel: "Copy timeline link"');
    expect(cardSrc).toContain('copiedButtonLabel: "Copied timeline link"');
    expect(cardSrc).toContain('copyAriaLabel: "Copy timeline link"');
    expect(cardSrc).toContain('copiedAriaLabel: "Copied timeline link to clipboard"');
    expect(cardSrc).toContain('copyButtonLabel="Copy rollout timeline"');
    expect(cardSrc).toContain('copyAriaLabel="Copy rollout timeline — Markdown"');
    expect(cardSrc).toContain('copiedAriaLabel="Copied timeline — Markdown"');
    // Bundle hygiene: onboarding-timeline.ts uses type-only imports for DocsSearch & SecuritySearch
    expect(libSrc).toContain('import type { DocsSearch } from "./mc-agent-cli-builder"');
    expect(libSrc).toContain('import type { SecuritySearch } from "./security-inspector"');

    // Structural a11y invariant: zero interactive elements (<Link, <a , <button) inside inert overlap blocks
    const inertBlocks = cardSrc.split("inert={!isSelected}").slice(1);
    expect(inertBlocks.length).toBe(2);
    const leftOverlapBlock = inertBlocks[0]!.split(
      "/* Right column: Non-interactive tier readout overlap",
    )[0]!;
    const rightOverlapBlock = inertBlocks[1]!.split(
      "/* Interactive CTAs, Attributed Bridges & Markdown Export strictly OUTSIDE overlap grid */",
    )[0]!;
    for (const block of [leftOverlapBlock, rightOverlapBlock]) {
      expect(block).not.toContain("<Link");
      expect(block).not.toContain("<a ");
      expect(block).not.toContain("<button");
    }

    // Mounted cleanly on /for-agencies between PlanEstimator and MigrationReadinessChecklist with gated ?seats=
    expect(forAgenciesSrc).toContain("<OnboardingTimelineCard");
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies_onboarding"');
    expect(forAgenciesSrc).toContain("hasConfiguredSeats");
    expect(forAgenciesSrc).toContain("seats={hasConfiguredSeats ? sharedStaffSeats : null}");
    const estimatorPos = forAgenciesSrc.indexOf("<PlanEstimator");
    const timelinePos = forAgenciesSrc.indexOf("<OnboardingTimelineCard");
    const checklistPos = forAgenciesSrc.indexOf("<MigrationReadinessChecklist");
    expect(estimatorPos).toBeGreaterThan(-1);
    expect(timelinePos).toBeGreaterThan(estimatorPos);
    expect(checklistPos).toBeGreaterThan(timelinePos);
    expect(forAgenciesSrc).toContain("<PricingTierCards");
  });
});
