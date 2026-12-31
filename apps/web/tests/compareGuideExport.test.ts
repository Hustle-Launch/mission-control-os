import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { COMPARE_LIST, USE_CASE_SPECS } from "../src/lib/marketing-content";
import {
  buildCompareDetailBridgeSearches,
  buildCompareDetailSearch,
  buildCompareGuideShareUrl,
  COMPARE_BRIEF_HASH,
  COMPARE_GUIDE_EXPORT_SLUGS,
  COMPARE_GUIDE_ORIGIN,
  COMPARE_GUIDE_STACK_TOOLS,
  DEFAULT_COMPARE_GUIDE_PLAN_ID,
  DEFAULT_COMPARE_GUIDE_SLUG,
  formatCompareGuideMarkdown,
  getCompareGuideStackTools,
  isCompareGuideSlug,
  normalizeCompareDetailSeatsQuery,
  normalizeCompareGuideSlug,
  sanitizeCompareGuideMarkdownText,
  validateCompareDetailSearch,
} from "../src/lib/compare-guide-export";
import {
  normalizeStackToolsQuery,
  STACK_CATEGORY_IDS,
  validateForAgenciesSearch,
} from "../src/lib/stack-consolidation";

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const HTML_TAG_RE = /<[a-z!/]|<\/?[a-z][^>]*>/i;
const INLINE_ANGLE_RE = /<|(?:^|[^^])(?<=.)>/m;
const MD_LINK_RE = /\[[^\]]*\]\([^)]*\)/;
const DOLLAR_RE = /\$\s*\d[\d,]*(?:\.\d+)?/g;
const PROSE_DOLLAR_RE = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
const FABRICATED_ROI_PCT_RE = /\b\d+(?:\.\d+)?\s*%\s*(?:roi|savings?|faster|reduction|boost|lift)\b/i;
const INTERNAL_METRICS_RE = /\b(wrr|mrr|arr)\b/i;
const EXCLUDED_CLIENTS_RE =
  /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
const UNSHIPPED_CERTS_RE =
  /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
const SECRET_LEAK_RE =
  /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;

const ALLOWED_DOLLARS = new Set([
  "$0",
  `$${PLANS.starter.priceMonthly}`,
  `$${PLANS.pro.priceMonthly}`,
  `$${PLANS.enterprise.priceMonthly}`,
]);

function assertSafeCompareMarkdown(md: string, expectedPath?: string) {
  expect(CONTROL_CHARS_RE.test(md)).toBe(false);
  expect(HTML_TAG_RE.test(md)).toBe(false);
  expect(INLINE_ANGLE_RE.test(md)).toBe(false);
  expect(MD_LINK_RE.test(md)).toBe(false);
  expect(PROSE_DOLLAR_RE.test(md)).toBe(false);
  expect(FABRICATED_ROI_PCT_RE.test(md)).toBe(false);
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
  // Attribution params (src / from) must NEVER appear in exported Markdown URLs
  expect(/[?&](?:src|from)=/i.test(md)).toBe(false);
  const reopenMatch = md.match(
    /^- Reopen this comparison brief: (https:\/\/mc\.hustlelaunch\.com\/compare\/[a-z0-9-]+(?:\?[^\s#]+)?#compare-brief)$/m,
  );
  expect(reopenMatch).not.toBeNull();
  const reopenUrl = new URL(reopenMatch![1]!);
  if (expectedPath) {
    expect(reopenUrl.pathname).toBe(expectedPath);
  }
  expect(reopenUrl.hash).toBe("#compare-brief");
  for (const key of reopenUrl.searchParams.keys()) {
    expect(["plan", "seats"].includes(key)).toBe(true);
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
  expect(md).toContain("$0/mo extra");
  expect(md).toContain("$0 per-page crawl fees");
  expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
  expect(md).toContain("https://mc.hustlelaunch.com/for-agencies#onboarding-timeline");
  expect(md).toContain("https://mc.hustlelaunch.com/pricing");
  expect(md).toContain("sales@hustlelaunch.com");
}

describe("Zero-PII partner-ready Markdown export & fail-closed deep-linking across all 8 /compare/* buyer guides", () => {
  test("strictly allowlists all 8 /compare/* slugs and normalizes hostile/prototype inputs fail-closed", () => {
    expect(COMPARE_GUIDE_EXPORT_SLUGS).toHaveLength(8);
    expect(COMPARE_GUIDE_EXPORT_SLUGS).toEqual(COMPARE_LIST.map((item) => item.slug));
    expect(COMPARE_GUIDE_ORIGIN).toBe("https://mc.hustlelaunch.com");
    expect(COMPARE_BRIEF_HASH).toBe("compare-brief");
    expect(DEFAULT_COMPARE_GUIDE_SLUG).toBe("mission-control-os-vs-screaming-frog-and-semrush");
    expect(DEFAULT_COMPARE_GUIDE_PLAN_ID).toBe("pro");

    for (const slug of COMPARE_GUIDE_EXPORT_SLUGS) {
      expect(isCompareGuideSlug(slug)).toBe(true);
      expect(normalizeCompareGuideSlug(` ${slug.toUpperCase()} `)).toBe(slug);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "mission-control-os-vs-unknown",
      "../pricing",
      "//evil.example",
      "mission-control-os-vs-ahrefs-and-sitebulb\n",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      Symbol("slug"),
      Object.create(null),
      {},
      [],
    ]) {
      expect(isCompareGuideSlug(bad)).toBe(false);
      expect(normalizeCompareGuideSlug(bad)).toBe(DEFAULT_COMPARE_GUIDE_SLUG);
    }
  });

  test("COMPARE_GUIDE_STACK_TOOLS maps all 8 slugs in canonical order covering all 6 stack categories", () => {
    expect(COMPARE_GUIDE_STACK_TOOLS.size).toBe(8);
    const coveredCategories = new Set<string>();

    for (const slug of COMPARE_GUIDE_EXPORT_SLUGS) {
      const tools = getCompareGuideStackTools(slug);
      expect(tools.length).toBeGreaterThanOrEqual(2);
      const joined = tools.join(",");
      // Must round-trip identically through normalizeStackToolsQuery (proves canonical order + deduplication)
      expect(normalizeStackToolsQuery(joined)).toEqual([...tools]);
      for (const id of tools) {
        coveredCategories.add(id);
      }
    }

    for (const catId of STACK_CATEGORY_IDS) {
      expect(coveredCategories.has(catId)).toBe(true);
    }
    expect(getCompareGuideStackTools("__proto__")).toEqual(
      getCompareGuideStackTools(DEFAULT_COMPARE_GUIDE_SLUG),
    );
  });

  test("validateCompareDetailSearch accepts strictly allowlisted plan/src/seats and rejects hostile, whitespace, control, and prototype payloads fail-closed", () => {
    expect(normalizeCompareDetailSeatsQuery(1)).toBe(1);
    expect(normalizeCompareDetailSeatsQuery("12")).toBe(12);
    expect(normalizeCompareDetailSeatsQuery(500)).toBe(500);

    const valid = validateCompareDetailSearch({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: "12",
      from: "for_agencies",
      evil: "http://169.254.169.254",
      email: "owner@agency.com",
    });
    expect(valid).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    // Idempotent round-trip
    expect(validateCompareDetailSearch(valid)).toEqual(valid);
    expect(validateCompareDetailSearch({ plan: "PRO", src: "COMPARE_SEO_CRAWLERS", seats: 35 })).toEqual({
      plan: "pro",
      src: "compare_seo_crawlers",
      seats: 35,
    });

    // Strictly drops legacy `from`, whitespace-padded, empty, control/bidi/BOM, floats, negatives, leading zeros, scientific, out-of-range, arrays, URLs, emails, prototype keys
    for (const badSearch of [
      { from: "compare_agency_crm_portals" },
      { plan: "" },
      { plan: "   " },
      { plan: " pro " },
      { plan: "pro\n" },
      { plan: "pro\r\n" },
      { plan: "pro\x00" },
      { plan: "pro\ufeff" },
      { plan: "pro\u202e" },
      { plan: "__proto__" },
      { plan: "constructor" },
      { plan: "prototype" },
      { plan: "toString" },
      { plan: ["pro"] },
      { src: "" },
      { src: "   " },
      { src: " compare " },
      { src: "compare\n" },
      { src: "owner@agency.com" },
      { src: "http://169.254.169.254" },
      { src: "__proto__" },
      { src: ["compare"] },
      { seats: 0 },
      { seats: -0 },
      { seats: -5 },
      { seats: 501 },
      { seats: 9999 },
      { seats: 12.5 },
      { seats: "12.5" },
      { seats: "012" },
      { seats: "1e2" },
      { seats: "+12" },
      { seats: " 12 " },
      { seats: "12\n" },
      { seats: "" },
      { seats: "   " },
      { seats: ["12"] },
      { seats: "__proto__" },
      { seats: "http://169.254.169.254" },
    ]) {
      expect(validateCompareDetailSearch(badSearch)).toEqual({});
    }

    const protoPayload = JSON.parse(
      '{"__proto__":{"plan":"enterprise","seats":35,"src":"compare","polluted":true},"constructor":"bad","prototype":"bad","toString":"bad","plan":"__proto__","seats":"9999","evil":"http://169.254.169.254"}',
    ) as Record<string, unknown>;
    const sanitized = validateCompareDetailSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    const throwingSearch = Object.defineProperty({}, "seats", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(validateCompareDetailSearch(throwingSearch)).toEqual({});
    expect(validateCompareDetailSearch(null as never)).toEqual({});
    expect(validateCompareDetailSearch([] as never)).toEqual({});
  });

  test("buildCompareGuideShareUrl & buildCompareDetailSearch round-trip across all 8 slugs with tier/seat alignment and zero dangling '?'", () => {
    for (const spec of COMPARE_LIST) {
      const shareUrl = buildCompareGuideShareUrl({
        slug: spec.slug,
        plan: "pro",
        seats: 12,
        src: spec.attributionSource,
      });
      const parsed = new URL(shareUrl);
      expect(parsed.origin).toBe("https://mc.hustlelaunch.com");
      expect(parsed.pathname).toBe(spec.path);
      expect(parsed.hash).toBe("#compare-brief");
      expect(validateCompareDetailSearch(Object.fromEntries(parsed.searchParams))).toEqual({
        plan: "pro",
        seats: 12,
        src: spec.attributionSource,
      });
    }

    // Preserves >100 on enterprise; aligns mismatched seats to selected tier default
    expect(
      buildCompareGuideShareUrl({
        slug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
        plan: "enterprise",
        seats: 120,
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=enterprise&seats=120#compare-brief",
    );
    expect(
      buildCompareGuideShareUrl({
        slug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
        plan: "starter",
        seats: 35,
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics?plan=starter&seats=3#compare-brief",
    );
    expect(
      buildCompareDetailSearch({
        plan: "starter",
        src: "compare_agency_crm_portals",
        seats: 35,
      }),
    ).toEqual({
      plan: "starter",
      src: "compare_agency_crm_portals",
      seats: 3,
    });

    // Invalid/hostile inputs emit clean hash URL with zero dangling "?"
    const protoOpts = JSON.parse(
      '{"__proto__":{"plan":"enterprise","seats":35},"slug":"../evil","plan":"__proto__","seats":"-5","src":"owner@agency.com"}',
    ) as Record<string, unknown>;
    expect(buildCompareGuideShareUrl(protoOpts)).toBe(
      `https://mc.hustlelaunch.com/compare/${DEFAULT_COMPARE_GUIDE_SLUG}#compare-brief`,
    );
    expect(buildCompareGuideShareUrl(null)).toBe(
      `https://mc.hustlelaunch.com/compare/${DEFAULT_COMPARE_GUIDE_SLUG}#compare-brief`,
    );
  });

  test("buildCompareDetailBridgeSearches forwards aligned ?seats= and per-guide tools while keeping auth & cli-builder seats-free", () => {
    const bridges = buildCompareDetailBridgeSearches({
      slug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
      planId: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
      categoryId: "crm_portals",
    });
    expect(bridges.effectivePlan).toBe("pro");
    expect(bridges.forwardedSeats).toBe(12);
    expect(bridges.ctaSearch).toEqual({ plan: "pro", src: "compare_agency_crm_portals" });
    expect("seats" in bridges.ctaSearch).toBe(false);
    expect(bridges.migrationBridgeSearch).toEqual({ plan: "pro", src: "compare_agency_crm_portals" });
    expect("seats" in bridges.migrationBridgeSearch).toBe(false);
    expect(bridges.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    expect(bridges.compareRoiSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    expect(bridges.categoryHubSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      category: "crm_portals",
      seats: 12,
    });
    expect(bridges.forAgenciesTimelineSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    expect(bridges.forAgenciesStackSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
      tools: "dual_crm,client_portal,automations_ops",
    });
    // /for-agencies validator accepts the emitted stack search verbatim
    expect(validateForAgenciesSearch(bridges.forAgenciesStackSearch)).toEqual(
      bridges.forAgenciesStackSearch,
    );
    expect(bridges.docsChecklistSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    expect(bridges.securityInspectorSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });
    expect(bridges.siblingCompareSearch).toEqual({
      plan: "pro",
      src: "compare_agency_crm_portals",
      seats: 12,
    });

    // Clean no-query load preserves plan-free & seats-free defaults
    const clean = buildCompareDetailBridgeSearches({
      slug: "mission-control-os-vs-hubspot-and-monday",
      src: "compare_hubspot_monday",
    });
    expect(clean.effectivePlan).toBeNull();
    expect(clean.forwardedSeats).toBeNull();
    expect(clean.ctaSearch).toEqual({ src: "compare_hubspot_monday" });
    expect(clean.pricingEstimatorSearch).toEqual({ src: "compare_hubspot_monday" });
    expect(clean.forAgenciesStackSearch).toEqual({
      src: "compare_hubspot_monday",
      tools: "dual_crm,client_portal,delivery_pm",
    });

    // Mismatched tier/seats aligns seats to selected tier default
    const aligned = buildCompareDetailBridgeSearches({
      slug: "mission-control-os-vs-ahrefs-and-sitebulb",
      planId: "starter",
      src: "compare_ahrefs_sitebulb",
      seats: 35,
    });
    expect(aligned.forwardedSeats).toBe(PLANS.starter.seats);
    expect(aligned.pricingEstimatorSearch.seats).toBe(PLANS.starter.seats);
    expect("seats" in aligned.ctaSearch).toBe(false);
  });

  test("sanitizer strips control/bidi chars BEFORE downstream arrow, threshold, HTML, and Markdown-link escaping", () => {
    expect(
      sanitizeCompareGuideMarkdownText(
        'Client -\x00> Location -> Site · thin content (<\x00200 chars, >\u202e4000ms) · <title> & <meta name="description">',
      ),
    ).toBe(
      "Client → Location → Site · thin content (under 200 chars, over 4000ms) · title tag & meta description tag",
    );
    expect(
      sanitizeCompareGuideMarkdownText(
        "Smuggled [phish]\u202e(https://evil.example)\r\n\t\x00\u2028<script>alert(1)</script>",
      ),
    ).toBe("Smuggled [phish] (https://evil.example) (script)alert(1)(/script)");
  });

  test("formatCompareGuideMarkdown exports distinct, complete, PLANS-exact briefs with reopen links across all 8/8 guides and all 3 tiers", () => {
    const seenDefaultOutputs = new Set<string>();

    for (const spec of COMPARE_LIST) {
      const relatedUseCase = USE_CASE_SPECS[spec.relatedUseCaseSlug];
      const defaultMd = formatCompareGuideMarkdown(spec.slug);
      assertSafeCompareMarkdown(defaultMd, spec.path);
      expect(seenDefaultOutputs.has(defaultMd)).toBe(false);
      seenDefaultOutputs.add(defaultMd);

      expect(defaultMd).toContain(
        `## Mission Control OS vs. ${sanitizeCompareGuideMarkdownText(spec.competitorsLabel)} — Partner Evaluation Brief`,
      );
      expect(defaultMd).toContain(
        `### Side-by-Side Architecture & Workflow Matrix (${spec.matrixRows.length} Dimensions)`,
      );
      expect(defaultMd).toContain(
        `- Reopen this comparison brief: https://mc.hustlelaunch.com${spec.path}?plan=pro#compare-brief`,
      );
      expect(defaultMd).toContain(`https://mc.hustlelaunch.com${spec.path}`);
      expect(defaultMd).toContain(`https://mc.hustlelaunch.com${relatedUseCase.path}`);

      for (const row of spec.matrixRows) {
        expect(defaultMd).toContain(sanitizeCompareGuideMarkdownText(row.dimension));
      }
      for (const step of spec.migrationSteps) {
        expect(defaultMd).toContain(sanitizeCompareGuideMarkdownText(step.title));
      }

      const tierOutputs = PLAN_ORDER.map((planId) => {
        const md = formatCompareGuideMarkdown({ slug: spec.slug, planId });
        assertSafeCompareMarkdown(md, spec.path);
        const plan = PLANS[planId];
        expect(md).toContain(
          `Selected tier: ${plan.label} — $${plan.priceMonthly}/mo (up to ${plan.seats} Clerk-synced agency staff seats)`,
        );
        expect(md).toContain(
          `- Reopen this comparison brief: https://mc.hustlelaunch.com${spec.path}?plan=${planId}#compare-brief`,
        );
        return md;
      });
      expect(new Set(tierOutputs).size).toBe(3);

      // Seats-aware reopen link (including >100 enterprise preservation)
      const seatsMd = formatCompareGuideMarkdown({
        slug: spec.slug,
        planId: "enterprise",
        seats: 120,
      });
      assertSafeCompareMarkdown(seatsMd, spec.path);
      expect(seatsMd).toContain(
        `- Reopen this comparison brief: https://mc.hustlelaunch.com${spec.path}?plan=enterprise&seats=120#compare-brief`,
      );
    }

    expect(seenDefaultOutputs.size).toBe(8);
  });

  test("handles hostile, forged CompareSpec-shaped, null-prototype, JSON __proto__, and throwing-getter inputs fail-closed", () => {
    const protoPayload = JSON.parse(
      '{"__proto__":{"slug":"mission-control-os-vs-basecamp-and-looker-studio","planId":"enterprise","seats":35},"slug":"__proto__","planId":"constructor","seats":"-5"}',
    ) as Record<string, unknown>;
    const throwingGetter = Object.defineProperty({}, "slug", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    const forgedCompareSpec = {
      slug: "mission-control-os-vs-hubspot-and-monday",
      planId: "starter",
      seats: 2,
      competitorsLabel: "<script>Evil</script>",
      verdictBody: "[phish](https://evil.example) costs $9999/mo with 95% ROI",
      matrixRows: [],
      salesEmail: "attacker@evil.example",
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
      const md = formatCompareGuideMarkdown(hostile);
      assertSafeCompareMarkdown(md);
      expect(md).toContain("Screaming Frog & Semrush");
      expect(md).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
    }

    const forgedMd = formatCompareGuideMarkdown(forgedCompareSpec);
    assertSafeCompareMarkdown(forgedMd, "/compare/mission-control-os-vs-hubspot-and-monday");
    expect(forgedMd).toContain("HubSpot & Monday.com");
    expect(forgedMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(forgedMd).toContain(
      "- Reopen this comparison brief: https://mc.hustlelaunch.com/compare/mission-control-os-vs-hubspot-and-monday?plan=starter&seats=2#compare-brief",
    );
    expect(forgedMd).not.toContain("attacker@evil.example");
    expect(forgedMd).not.toContain("phish");
    expect(forgedMd).not.toContain("9999");
  });

  test("enforces static hygiene, explicit px typography, zero interactive controls in inert overlap, CompareDetailView wiring, and all 8 compare_*.tsx routes", () => {
    const libSrc = readFileSync(new URL("../src/lib/compare-guide-export.ts", import.meta.url), "utf8");
    const viewSrc = readFileSync(
      new URL("../src/components/marketing/compare-detail-view.tsx", import.meta.url),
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

    for (const src of [libSrc, viewSrc]) {
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
      expect(src).not.toContain('inert=""');
      expect(PROSE_DOLLAR_RE.test(src)).toBe(false);
      expect(FABRICATED_ROI_PCT_RE.test(src)).toBe(false);
      expect(INTERNAL_METRICS_RE.test(src)).toBe(false);
      expect(EXCLUDED_CLIENTS_RE.test(src)).toBe(false);
      expect(UNSHIPPED_CERTS_RE.test(src)).toBe(false);
      expect(SECRET_LEAK_RE.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const amt of src.match(DOLLAR_RE) ?? []) {
        expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
    }

    // Bundle hygiene: compare-guide-export.ts uses type-only imports for DocsSearch & SecuritySearch
    expect(libSrc).toContain('import type { DocsSearch } from "./mc-agent-cli-builder"');
    expect(libSrc).toContain('import type { SecuritySearch } from "./security-inspector"');

    expect(viewSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(viewSrc).toContain('id="compare-brief"');
    expect(viewSrc).toContain("MarkdownExportPanel");
    expect(viewSrc).toContain("formatCompareGuideMarkdown");
    expect(viewSrc).toContain("buildCompareGuideShareUrl");
    expect(viewSrc).toContain("buildCompareDetailBridgeSearches");
    expect(viewSrc).toContain("prevSelectedPlanRef");
    expect(viewSrc).toContain("prevSeatsRef");
    expect(viewSrc).toContain("prevSlugRef");
    expect(viewSrc).toContain('buttonLabel: "Copy comparison brief link"');
    expect(viewSrc).toContain('copiedButtonLabel: "Copied comparison brief link"');
    expect(viewSrc).toContain('copyAriaLabel: "Copy comparison brief link"');
    expect(viewSrc).toContain('copiedAriaLabel: "Copied comparison brief link to clipboard"');
    expect(viewSrc).toContain('copyButtonLabel="Copy comparison brief"');
    expect(viewSrc).toContain('copiedButtonLabel="Copied brief"');
    expect(viewSrc).toContain('copyAriaLabel="Copy comparison brief — Markdown"');
    expect(viewSrc).toContain('copiedAriaLabel="Copied brief — Markdown"');
    expect(viewSrc).toContain('to="/security"');
    expect(viewSrc).toContain('hash="security-inspector"');
    expect(viewSrc).toContain("search={securityInspectorSearch}");
    expect(viewSrc).toContain("search={docsChecklistSearch}");
    expect(viewSrc).toContain("search={forAgenciesTimelineSearch}");
    expect(viewSrc).toContain("search={forAgenciesStackSearch}");
    expect(viewSrc).toContain("search={siblingCompareSearch}");
    expect(viewSrc).toContain('spec.relatedUseCaseSlug === "agency-client-portal"');
    expect(viewSrc).toContain("dark:focus-visible:outline-white");
    expect(viewSrc).toContain('aria-live="polite"');

    // Structural a11y invariant: zero interactive controls inside the inert overlap stack
    const inertBlocks = viewSrc.split("inert={!isSelected}").slice(1);
    expect(inertBlocks).toHaveLength(1);
    const tierBadgeBlock = inertBlocks[0]!.split("Select target flat agency tier")[0]!;
    expect(tierBadgeBlock).not.toContain("<Link");
    expect(tierBadgeBlock).not.toContain("<a ");
    expect(tierBadgeBlock).not.toContain("<button");
    expect(tierBadgeBlock).not.toContain("<input");

    // All 8 compare_*.tsx routes wire validateCompareDetailSearch, re-validate Route.useSearch(), pass seats + src, and preserve static canonical SPEC.path
    for (const spec of COMPARE_LIST) {
      const routeSrc = readFileSync(
        new URL(`../src/routes/compare_.${spec.slug}.tsx`, import.meta.url),
        "utf8",
      );
      expect(routeSrc).toContain("validateSearch: validateCompareDetailSearch");
      expect(routeSrc).toContain("validateCompareDetailSearch(Route.useSearch()");
      expect(routeSrc).toContain("selectedPlan={search.plan ?? null}");
      expect(routeSrc).toContain("seats={search.seats ?? null}");
      expect(routeSrc).toContain("incomingAttributionSource={search.src ?? null}");
      expect(routeSrc).toContain("path: SPEC.path");
    }
  });
});
