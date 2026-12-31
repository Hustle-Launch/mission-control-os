import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { USE_CASE_LIST } from "../src/lib/marketing-content";
import {
  buildUseCaseDetailBridgeSearches,
  buildUseCaseDetailSearch,
  buildWorkflowBriefShareUrl,
  DEFAULT_USE_CASE_DETAIL_SLUG,
  DEFAULT_WORKFLOW_PREVIEW_EXPORT_ID,
  formatWorkflowPreviewMarkdown,
  isUseCaseDetailSlug,
  isWorkflowPreviewExportId,
  normalizeUseCaseDetailSeatsQuery,
  normalizeUseCaseDetailSlug,
  normalizeWorkflowPreviewExportId,
  resolveUseCaseSlugForExportKind,
  resolveWorkflowExportKindForSlug,
  sanitizeWorkflowPreviewMarkdownText,
  USE_CASE_DETAIL_SLUGS,
  validateUseCaseDetailSearch,
  WORKFLOW_EXPORT_KIND_BY_SLUG,
  WORKFLOW_PREVIEW_EXPORT_IDS,
  WORKFLOW_PREVIEW_ORIGIN,
  WORKFLOW_SLUG_BY_EXPORT_KIND,
} from "../src/lib/workflow-preview-export";

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const HTML_TAG_RE = /<[a-z!/]|<\/?[a-z][^>]*>/i;
const INLINE_ANGLE_RE = /<|(?:^|[^^])(?<=.)>/m;
const MD_LINK_RE = /\[[^\]]*\]\([^)]*\)/;
const DOLLAR_RE = /\$\s*\d[\d,]*(?:\.\d+)?/g;
const PROSE_DOLLAR_RE = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
const INTERNAL_METRICS_RE = /\b(wrr|mrr|arr)\b/i;
const EXCLUDED_CLIENTS_RE =
  /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
const UNSHIPPED_CERTS_RE =
  /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
const UNSHIPPED_AEO_RE = /\b(gptbot|claudebot|perplexitybot|missing_sitemap|missing_robots_txt)\b/i;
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

function assertSafeWorkflowMarkdown(md: string) {
  expect(CONTROL_CHARS_RE.test(md)).toBe(false);
  expect(HTML_TAG_RE.test(md)).toBe(false);
  expect(INLINE_ANGLE_RE.test(md)).toBe(false);
  expect(MD_LINK_RE.test(md)).toBe(false);
  expect(PROSE_DOLLAR_RE.test(md)).toBe(false);
  expect(INTERNAL_METRICS_RE.test(md)).toBe(false);
  expect(EXCLUDED_CLIENTS_RE.test(md)).toBe(false);
  expect(UNSHIPPED_CERTS_RE.test(md)).toBe(false);
  expect(UNSHIPPED_AEO_RE.test(md)).toBe(false);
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
    /^- Reopen this workflow brief: (https:\/\/mc\.hustlelaunch\.com\/use-cases\/[a-z0-9-]+(?:\?[^\s#]+)?#[a-z0-9-]+)$/m,
  );
  expect(reopenMatch).not.toBeNull();
  const reopenUrl = new URL(reopenMatch![1]!);
  for (const key of reopenUrl.searchParams.keys()) {
    expect(["plan", "seats"].includes(key)).toBe(true);
  }
  for (const brand of COMPETITOR_BRANDS) {
    expect(md.toLowerCase()).not.toContain(brand);
  }
  for (const amt of md.match(DOLLAR_RE) ?? []) {
    expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
  }
  // Exact PLANS parity in every exported brief
  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    expect(md).toContain(
      `${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats`,
    );
  }
  expect(md).toContain("synthetic RFC-2606 .example sample fixtures");
  expect(md).toContain("$0/mo extra");
  expect(md).toContain("$0 per-page crawl fees");
  expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
  expect(md).toContain("https://mc.hustlelaunch.com/pricing");
  expect(md).toContain("sales@hustlelaunch.com");
}

describe("Shared zero-PII partner-ready Markdown export across all 6 workflow preview widgets", () => {
  test("strictly allowlists all 6 workflow preview IDs and rejects prototype/hostile values fail-closed", () => {
    expect(WORKFLOW_PREVIEW_EXPORT_IDS).toEqual([
      "crawl-preview",
      "portal-preview",
      "crm-preview",
      "social-preview",
      "aeo-preview",
      "surfaces-preview",
    ]);
    expect(DEFAULT_WORKFLOW_PREVIEW_EXPORT_ID).toBe("crawl-preview");

    for (const id of WORKFLOW_PREVIEW_EXPORT_IDS) {
      expect(isWorkflowPreviewExportId(id)).toBe(true);
      expect(normalizeWorkflowPreviewExportId(` ${id.toUpperCase()} `)).toBe(id);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown-preview",
      "",
      null,
      undefined,
      123,
      {},
      [],
      Object.create(null),
    ]) {
      expect(isWorkflowPreviewExportId(bad)).toBe(false);
      expect(normalizeWorkflowPreviewExportId(bad)).toBe("crawl-preview");
    }
  });

  test("sanitizer normalizes fixture HTML/comparisons cleanly and blocks control chars, bidi overrides, HTML tags, and Markdown links", () => {
    expect(
      sanitizeWorkflowPreviewMarkdownText(
        '2 pages share <title> and lack <meta name="description"> (<200 chars, >4000ms) -> ok',
      ),
    ).toBe(
      "2 pages share title tag and lack meta description tag (under 200 chars, over 4000ms) → ok",
    );
    expect(
      sanitizeWorkflowPreviewMarkdownText(
        "Click [evil](https://evil.example)\r\n\t\x00\u2028\u202e<script>alert(1)</script>",
      ),
    ).toBe("Click [evil] (https://evil.example) (script)alert(1)(/script)");
    expect(
      sanitizeWorkflowPreviewMarkdownText(
        "Smuggled -\x00> <\u202e200 [link]\ufeff(https://evil.example)",
      ),
    ).toBe("Smuggled → under 200 [link] (https://evil.example)");
  });

  test("validates /use-cases/* search fail-closed, round-trips share URLs across all 6 slugs, and builds attributed ?seats= bridges while keeping auth & cli-builder seats-free", () => {
    expect(WORKFLOW_PREVIEW_ORIGIN).toBe("https://mc.hustlelaunch.com");
    expect(USE_CASE_DETAIL_SLUGS).toEqual(USE_CASE_LIST.map((item) => item.slug));
    expect(DEFAULT_USE_CASE_DETAIL_SLUG).toBe("local-seo-audits");
    expect(WORKFLOW_EXPORT_KIND_BY_SLUG.size).toBe(6);
    expect(WORKFLOW_SLUG_BY_EXPORT_KIND.size).toBe(6);

    for (const spec of USE_CASE_LIST) {
      expect(isUseCaseDetailSlug(spec.slug)).toBe(true);
      expect(normalizeUseCaseDetailSlug(` ${spec.slug.toUpperCase()} `)).toBe(spec.slug);
      const kind = resolveWorkflowExportKindForSlug(spec.slug);
      expect(resolveUseCaseSlugForExportKind(kind)).toBe(spec.slug);

      const shareUrl = buildWorkflowBriefShareUrl({
        slug: spec.slug,
        plan: "pro",
        seats: 12,
        src: spec.attributionSource,
      });
      const parsed = new URL(shareUrl);
      expect(parsed.origin).toBe("https://mc.hustlelaunch.com");
      expect(parsed.pathname).toBe(spec.path);
      expect(parsed.hash).toBe(`#${kind}`);
      expect(validateUseCaseDetailSearch(Object.fromEntries(parsed.searchParams))).toEqual({
        plan: "pro",
        seats: 12,
        src: spec.attributionSource,
      });

      const mdWithSeats = formatWorkflowPreviewMarkdown({
        kind,
        planId: "pro",
        seats: 12,
      });
      assertSafeWorkflowMarkdown(mdWithSeats);
      expect(mdWithSeats).toContain(
        `- Reopen this workflow brief: https://mc.hustlelaunch.com${spec.path}?plan=pro&seats=12#${kind}`,
      );
    }

    // Preserves >100 seats on Enterprise; aligns mismatched seats to selected tier default
    expect(
      buildWorkflowBriefShareUrl({
        kind: "aeo-preview",
        plan: "enterprise",
        seats: 120,
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits?plan=enterprise&seats=120#aeo-preview",
    );
    expect(
      buildWorkflowBriefShareUrl({
        kind: "portal-preview",
        plan: "starter",
        seats: 35,
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/use-cases/agency-client-portal?plan=starter&seats=3#portal-preview",
    );
    expect(
      buildUseCaseDetailSearch({
        plan: "starter",
        src: "use_case_seo_audits",
        seats: 35,
      }),
    ).toEqual({
      plan: "starter",
      src: "use_case_seo_audits",
      seats: 3,
    });

    // Strict fail-closed rejection of invalid, whitespace, control/bidi/BOM, array, URL, email, throwing getter, and prototype payloads
    expect(normalizeUseCaseDetailSeatsQuery(1)).toBe(1);
    expect(normalizeUseCaseDetailSeatsQuery("25")).toBe(25);
    expect(normalizeUseCaseDetailSeatsQuery(500)).toBe(500);
    expect(
      validateUseCaseDetailSearch({
        plan: "PRO",
        src: "USE_CASE_AEO_AUDITS",
        seats: "10",
        from: "home",
        evil: "javascript:alert(1)",
        email: "owner@agency.com",
      }),
    ).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });

    for (const badSearch of [
      { from: "use_case_seo_audits" },
      { plan: "" },
      { plan: "   " },
      { plan: " pro " },
      { plan: "pro\n" },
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
      { src: " home " },
      { src: "home\n" },
      { src: "owner@agency.com" },
      { src: "http://169.254.169.254" },
      { src: "__proto__" },
      { src: ["home"] },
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
      expect(validateUseCaseDetailSearch(badSearch)).toEqual({});
    }

    const protoSearch = JSON.parse(
      '{"__proto__":{"plan":"enterprise","seats":35,"src":"home","polluted":true},"constructor":"bad","prototype":"bad","toString":"bad","plan":"__proto__","seats":"9999","evil":"javascript:alert(1)"}',
    ) as Record<string, unknown>;
    const sanitized = validateUseCaseDetailSearch(protoSearch);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    const throwingSearch = Object.defineProperty({}, "seats", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(validateUseCaseDetailSearch(throwingSearch)).toEqual({});
    expect(validateUseCaseDetailSearch(null as never)).toEqual({});
    expect(validateUseCaseDetailSearch([] as never)).toEqual({});

    // Hostile share-URL inputs emit clean hash URL with zero dangling "?"
    expect(buildWorkflowBriefShareUrl(protoSearch)).toBe(
      "https://mc.hustlelaunch.com/use-cases/local-seo-audits#crawl-preview",
    );
    expect(buildWorkflowBriefShareUrl(null)).toBe(
      "https://mc.hustlelaunch.com/use-cases/local-seo-audits#crawl-preview",
    );
    expect(normalizeWorkflowPreviewExportId("portal-preview\ufeff")).toBe("crawl-preview");
    expect(normalizeUseCaseDetailSlug("agency-client-portal\u202e")).toBe("local-seo-audits");

    // Outbound bridge searches carry ?seats= everywhere intended while keeping auth, cli-builder & /use-cases hub seats-free
    const bridges = buildUseCaseDetailBridgeSearches({
      slug: "aeo-and-ai-search-audits",
      planId: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
      goalId: "seo_aeo",
    });
    expect(bridges.effectivePlan).toBe("pro");
    expect(bridges.forwardedSeats).toBe(10);
    expect(bridges.ctaSearch).toEqual({ plan: "pro", src: "use_case_aeo_audits" });
    expect("seats" in bridges.ctaSearch).toBe(false);
    expect(bridges.cliBuilderSearch).toEqual({ plan: "pro", src: "use_case_aeo_audits" });
    expect("seats" in bridges.cliBuilderSearch).toBe(false);
    expect(bridges.useCasesHubSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      goal: "seo_aeo",
    });
    expect("seats" in bridges.useCasesHubSearch).toBe(false);
    expect(bridges.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.compareRoiSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.compareDetailSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.forAgenciesTimelineSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.forAgenciesStackSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.docsChecklistSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.securityInspectorSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });
    expect(bridges.siblingUseCaseSearch).toEqual({
      plan: "pro",
      src: "use_case_aeo_audits",
      seats: 10,
    });

    // Clean no-query load preserves plan-free and seats-free defaults
    const clean = buildUseCaseDetailBridgeSearches({
      slug: "local-seo-audits",
      src: "use_case_seo_audits",
    });
    expect(clean.effectivePlan).toBeNull();
    expect(clean.forwardedSeats).toBeNull();
    expect(clean.ctaSearch).toEqual({ src: "use_case_seo_audits" });
    expect(clean.pricingEstimatorSearch).toEqual({ src: "use_case_seo_audits" });
    expect(clean.docsChecklistSearch).toEqual({ src: "use_case_seo_audits" });
    expect(clean.securityInspectorSearch).toEqual({ src: "use_case_seo_audits" });
  });

  test("#crawl-preview and #portal-preview export distinct route-accurate briefs reflecting tabs, filters, and PLANS tiers", () => {
    const crawlDefault = formatWorkflowPreviewMarkdown({ kind: "crawl-preview" });
    assertSafeWorkflowMarkdown(crawlDefault);
    expect(crawlDefault).toContain("Local Technical SEO Crawl & AEO Preview Brief");
    expect(crawlDefault).toContain("Crawl Diff & AEO");
    expect(crawlDefault).toContain("Run #14 vs Run #13");
    expect(crawlDefault).toContain("Broken links: 2 (-5 vs prev)");
    expect(crawlDefault).toContain("https://mc.hustlelaunch.com/use-cases/local-seo-audits#crawl-preview");

    const portalDefault = formatWorkflowPreviewMarkdown({ kind: "portal-preview" });
    assertSafeWorkflowMarkdown(portalDefault);
    expect(portalDefault).toContain("Isolated Agency Client Portal Preview Brief");
    expect(portalDefault).toContain("Shared Findings");
    expect(portalDefault).toContain("All (4) (4 of 4 shared sample findings highlighted)");
    expect(portalDefault).toContain(
      "https://mc.hustlelaunch.com/use-cases/agency-client-portal#portal-preview",
    );
    expect(crawlDefault).not.toBe(portalDefault);

    // Filter state mutates output deterministically
    const portalHigh = formatWorkflowPreviewMarkdown({
      kind: "portal-preview",
      activeTab: "shared_findings",
      severityFilter: "high",
      planId: "starter",
    });
    assertSafeWorkflowMarkdown(portalHigh);
    expect(portalHigh).toContain("High severity (2 of 4 shared sample findings highlighted)");
    expect(portalHigh).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo (up to ${PLANS.starter.seats} Clerk-synced agency staff seats)`);
    expect(portalHigh).toContain("over 4000ms");

    const portalAccess = formatWorkflowPreviewMarkdown({
      kind: "portal-preview",
      activeTab: "portal_access_csv",
      planId: "enterprise",
    });
    assertSafeWorkflowMarkdown(portalAccess);
    expect(portalAccess).toContain("Portal Access & CSV");
    expect(portalAccess).toContain("ops@northridge-dental.example");
    expect(portalAccess).toContain("portal-shared-findings.csv");
    expect(portalAccess).toContain(`Selected tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo (up to ${PLANS.enterprise.seats} Clerk-synced agency staff seats)`);
  });

  test("#crm-preview reflects Agency CRM vs Client CRM tabs, wonConverted toggle, taskLens filter, and taskPromoted toggle", () => {
    const agencyBase = formatWorkflowPreviewMarkdown({
      kind: "crm-preview",
      activeTab: "agency_crm",
      wonConverted: false,
      planId: "pro",
    });
    assertSafeWorkflowMarkdown(agencyBase);
    expect(agencyBase).toContain("Partitioned Dual Agency & Client CRM Preview Brief");
    expect(agencyBase).toContain("negotiation: 1 · won: 0");
    expect(agencyBase).toContain("Cedar Peak Plumbing in negotiation");

    const agencyWon = formatWorkflowPreviewMarkdown({
      kind: "crm-preview",
      activeTab: "agency_crm",
      wonConverted: true,
      planId: "enterprise",
    });
    assertSafeWorkflowMarkdown(agencyWon);
    expect(agencyWon).toContain("negotiation: 0 · won: 1");
    expect(agencyWon).toContain("Cedar Peak Plumbing marked won");
    expect(agencyWon).not.toBe(agencyBase);

    const clientBase = formatWorkflowPreviewMarkdown({
      kind: "crm-preview",
      activeTab: "client_crm",
      taskLens: "crm_nurture",
      taskPromoted: false,
    });
    assertSafeWorkflowMarkdown(clientBase);
    expect(clientBase).toContain("CRM nurture (2 of 4 tasks highlighted)");

    const clientPromoted = formatWorkflowPreviewMarkdown({
      kind: "crm-preview",
      activeTab: "client_crm",
      taskLens: "delivery",
      taskPromoted: true,
    });
    assertSafeWorkflowMarkdown(clientPromoted);
    expect(clientPromoted).toContain("Client PM delivery (3 of 4 tasks highlighted)");
    expect(clientPromoted).toContain("Promoted nurture item into Q1 Local SEO Overhaul");
  });

  test("#social-preview reflects 1/4/12-week horizons, disapprove/recycle toggles, and Saved Snapshots CSV tab", () => {
    const social1w = formatWorkflowPreviewMarkdown({
      kind: "social-preview",
      activeTab: "social_calendar",
      horizonWeeks: 1,
      disapprovedToggle: false,
      recycledToggle: false,
    });
    assertSafeWorkflowMarkdown(social1w);
    expect(social1w).toContain("1 week (1 of 4 posts in horizon)");
    expect(social1w).toContain("default-approved");

    const social12wToggled = formatWorkflowPreviewMarkdown({
      kind: "social-preview",
      activeTab: "social_calendar",
      horizonWeeks: 12,
      disapprovedToggle: true,
      recycledToggle: true,
      planId: "starter",
    });
    assertSafeWorkflowMarkdown(social12wToggled);
    expect(social12wToggled).toContain("12 weeks (4 of 4 posts in horizon)");
    expect(social12wToggled).toContain("disapproved with edit note");
    expect(social12wToggled).toContain("recycled +14d into approved slot");

    // Trailing junk in horizon string fails closed to default 4 weeks
    const socialJunkHorizon = formatWorkflowPreviewMarkdown({
      kind: "social-preview",
      activeTab: "social_calendar",
      horizonWeeks: "12<script>",
    });
    assertSafeWorkflowMarkdown(socialJunkHorizon);
    expect(socialJunkHorizon).toContain("4 weeks (3 of 4 posts in horizon)");

    const reportsTab = formatWorkflowPreviewMarkdown({
      kind: "social-preview",
      activeTab: "audit_reports_csv",
    });
    assertSafeWorkflowMarkdown(reportsTab);
    expect(reportsTab).toContain("audit-reports.csv");
    expect(reportsTab).toContain("Audit https://northridge-dental.example 2026-12-18");
  });

  test("#aeo-preview reflects http_only vs cwv modes, signal categories, and Fix Next task/portal toggles", () => {
    const aeoHttp = formatWorkflowPreviewMarkdown({
      kind: "aeo-preview",
      activeTab: "aeo_signals",
      crawlMode: "http_only",
      category: "semantics",
    });
    assertSafeWorkflowMarkdown(aeoHttp);
    expect(aeoHttp).toContain("Raw HTTP (non-JS bots)");
    expect(aeoHttp).toContain("Headings & Copy (2 of 5 shipped checks highlighted)");
    expect(aeoHttp).toContain("under 200");
    expect(aeoHttp).toContain("title tag");

    const aeoCwvAll = formatWorkflowPreviewMarkdown({
      kind: "aeo-preview",
      activeTab: "aeo_signals",
      crawlMode: "cwv",
      category: "all",
    });
    assertSafeWorkflowMarkdown(aeoCwvAll);
    expect(aeoCwvAll).toContain("Playwright Rendered + CWV");
    expect(aeoCwvAll).toContain("All (5) (5 of 5 shipped checks highlighted)");
    expect(aeoCwvAll).toContain("over 4000ms");

    const fixBase = formatWorkflowPreviewMarkdown({
      kind: "aeo-preview",
      activeTab: "fix_next_summary",
      taskPromoted: false,
      schemaShared: false,
    });
    assertSafeWorkflowMarkdown(fixBase);
    expect(fixBase).toContain("2 of 4 clusters shared to /portal");
    expect(fixBase).toContain("canonical_off_origin not yet promoted");

    const fixToggled = formatWorkflowPreviewMarkdown({
      kind: "aeo-preview",
      activeTab: "fix_next_summary",
      taskPromoted: true,
      schemaShared: true,
    });
    assertSafeWorkflowMarkdown(fixToggled);
    expect(fixToggled).toContain("3 of 4 clusters shared to /portal");
    expect(fixToggled).toContain("canonical_off_origin promoted to delivery task in /app/tasks");
    expect(fixToggled).toContain("missing_structured_data shared to /portal");
  });

  test("#surfaces-preview reflects all 4 surface tabs and Admin vs Member RBAC role lens", () => {
    const adminCockpit = formatWorkflowPreviewMarkdown({
      kind: "surfaces-preview",
      activeTab: "web_cockpit",
      roleLens: "admin",
    });
    assertSafeWorkflowMarkdown(adminCockpit);
    expect(adminCockpit).toContain("Clerk Admin (org:admin) (4 of 4 capability groups allowed)");
    expect(adminCockpit).toContain("15 modules with ⌘K live search palette");

    const memberCockpit = formatWorkflowPreviewMarkdown({
      kind: "surfaces-preview",
      activeTab: "web_cockpit",
      roleLens: "member",
    });
    assertSafeWorkflowMarkdown(memberCockpit);
    expect(memberCockpit).toContain("Clerk Member (org:member) (1 of 4 capability groups allowed)");

    const portalTab = formatWorkflowPreviewMarkdown({
      kind: "surfaces-preview",
      activeTab: "client_portal",
    });
    assertSafeWorkflowMarkdown(portalTab);
    expect(portalTab).toContain("2 Client-visible surfaces vs 2 Agency-private surfaces");

    const agentTab = formatWorkflowPreviewMarkdown({
      kind: "surfaces-preview",
      activeTab: "mc_agent",
    });
    assertSafeWorkflowMarkdown(agentTab);
    expect(agentTab).toContain("mc-agent daemon");
    expect(agentTab).toContain("0600 config.json");

    const webhookTab = formatWorkflowPreviewMarkdown({
      kind: "surfaces-preview",
      activeTab: "webhooks_csv",
    });
    assertSafeWorkflowMarkdown(webhookTab);
    expect(webhookTab).toContain("https://hooks.harborline-digital.example/mcos");
    expect(webhookTab).toContain("Admin-only execution");
  });

  test("handles hostile, null-prototype, JSON __proto__, forged, and throwing-getter inputs fail-closed without throwing", () => {
    const protoPayload = JSON.parse(
      '{"__proto__":{"kind":"surfaces-preview","planId":"enterprise"},"kind":"<script>","planId":"__proto__","activeTab":"constructor"}',
    ) as Record<string, unknown>;
    const throwingGetter = Object.defineProperty({}, "kind", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    const forgedPayload = {
      kind: "portal-preview",
      planId: "starter",
      monthlyPrice: 1,
      salesEmail: "evil@evil.example",
      extra: "[phish](https://evil.example)",
    };

    for (const hostile of [
      null,
      undefined,
      42,
      "surfaces-preview",
      [],
      Object.create(null),
      protoPayload,
      throwingGetter,
    ]) {
      const md = formatWorkflowPreviewMarkdown(hostile);
      assertSafeWorkflowMarkdown(md);
      expect(md).toContain("Local Technical SEO Crawl & AEO Preview Brief");
      expect(md).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
    }

    const forgedMd = formatWorkflowPreviewMarkdown(forgedPayload);
    assertSafeWorkflowMarkdown(forgedMd);
    expect(forgedMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(forgedMd).not.toContain("evil@evil.example");
    expect(forgedMd).not.toContain("phish");
  });

  test("enforces zero forbidden sinks, explicit px typography, zero inert='', and 6/6 widget export wiring", () => {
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

    const files = [
      "../src/lib/workflow-preview-export.ts",
      "../src/components/marketing/markdown-export-panel.tsx",
      "../src/components/marketing/portal-crawl-preview-widget.tsx",
      "../src/components/marketing/workflow-preview-widget.tsx",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
    ] as const;

    for (const relPath of files) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
      expect(src).not.toContain('inert=""');
      expect(PROSE_DOLLAR_RE.test(src)).toBe(false);
      expect(INTERNAL_METRICS_RE.test(src)).toBe(false);
      expect(EXCLUDED_CLIENTS_RE.test(src)).toBe(false);
      expect(UNSHIPPED_CERTS_RE.test(src)).toBe(false);
      expect(UNSHIPPED_AEO_RE.test(src)).toBe(false);
      expect(SECRET_LEAK_RE.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const amt of src.match(DOLLAR_RE) ?? []) {
        expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      if (relPath.endsWith(".tsx")) {
        expect(src).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
      }
    }

    const panelSrc = readFileSync(
      new URL("../src/components/marketing/markdown-export-panel.tsx", import.meta.url),
      "utf8",
    );
    expect(panelSrc).toContain("<textarea");
    expect(panelSrc).toContain("readOnly");
    expect(panelSrc).toContain('aria-live="polite"');
    expect(panelSrc).toContain("Preview Markdown");
    expect(panelSrc).toContain("Hide Markdown");
    expect(panelSrc).toContain("cancelAnimationFrame");
    expect(panelSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(panelSrc).toContain("dark:focus-visible:outline-sky-400");
    // Tier-3 share-link & defense-in-depth invariants on shared MarkdownExportPanel
    expect(panelSrc).toContain("linkCopyTimerRef");
    expect(panelSrc).toContain("markdownCopyTimerRef");
    expect(panelSrc).toContain("mountedRef");
    expect(panelSrc).toContain('e.key === "Escape"');
    expect(panelSrc).toContain("Hide link");
    expect(panelSrc).toContain("!e.relatedTarget");
    expect(panelSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(panelSrc).toContain("border-zinc-500");
    expect(panelSrc).toContain("dark:border-zinc-400");
    expect(panelSrc).toContain('parsed.origin !== SHARE_URL_ORIGIN');
    expect(panelSrc).toContain("parsed.username");
    expect(panelSrc).toContain("parsed.password");

    for (const widgetPath of [
      "../src/components/marketing/portal-crawl-preview-widget.tsx",
      "../src/components/marketing/workflow-preview-widget.tsx",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
    ]) {
      const src = readFileSync(new URL(widgetPath, import.meta.url), "utf8");
      expect(src).toContain("MarkdownExportPanel");
      expect(src).toContain("formatWorkflowPreviewMarkdown");
      expect(src).toContain("buildWorkflowBriefShareUrl");
      expect(src).toContain('copyButtonLabel="Copy workflow brief"');
      expect(src).toContain('copyAriaLabel="Copy workflow brief — Markdown"');
      expect(src).toContain('copiedAriaLabel="Copied brief — Markdown"');
      expect(src).toContain('buttonLabel: "Copy workflow brief link"');
      expect(src).toContain('copiedButtonLabel: "Copied workflow brief link"');
      expect(src).toContain('copyAriaLabel: "Copy workflow brief link"');
      expect(src).toContain('copiedAriaLabel: "Copied workflow brief link to clipboard"');
      expect(src).toContain("prevSelectedPlanRef");
      expect(src).toContain("prevInitialSeatsRef");
    }

    const useCaseDetailSrc = readFileSync(
      new URL("../src/components/marketing/use-case-detail-view.tsx", import.meta.url),
      "utf8",
    );
    expect(useCaseDetailSrc).toContain("buildUseCaseDetailBridgeSearches");
    expect(useCaseDetailSrc).toContain('hash="migration-checklist"');
    expect(useCaseDetailSrc).toContain('hash="security-inspector"');
    expect(useCaseDetailSrc).toContain("Launch Readiness Checklist");
    expect(useCaseDetailSrc).toContain("SSRF &amp; Tenant Inspector");
    expect(useCaseDetailSrc).toContain("hasConfiguredDetailQuery");

    for (const routeFile of [
      "../src/routes/use-cases_.local-seo-audits.tsx",
      "../src/routes/use-cases_.aeo-and-ai-search-audits.tsx",
      "../src/routes/use-cases_.agency-client-portal.tsx",
      "../src/routes/use-cases_.dual-agency-and-client-crm.tsx",
      "../src/routes/use-cases_.social-approvals-and-reporting.tsx",
      "../src/routes/use-cases_.multi-surface-agency-operations.tsx",
    ]) {
      const routeSrc = readFileSync(new URL(routeFile, import.meta.url), "utf8");
      expect(routeSrc).toContain("validateSearch: validateUseCaseDetailSearch");
      expect(routeSrc).toContain("validateUseCaseDetailSearch(Route.useSearch()");
      expect(routeSrc).toContain("seats={search.seats ?? null}");
      expect(routeSrc).toContain("initialSeats={search.seats ?? null}");
      expect(routeSrc).toContain("incomingAttributionSource={search.src ?? null}");
      expect(routeSrc).toContain("genericHubSource=");
      expect(routeSrc).toContain("path: SPEC.path");
    }
  });
});
