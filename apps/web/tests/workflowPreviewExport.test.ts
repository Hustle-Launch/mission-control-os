import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import {
  DEFAULT_WORKFLOW_PREVIEW_EXPORT_ID,
  formatWorkflowPreviewMarkdown,
  isWorkflowPreviewExportId,
  normalizeWorkflowPreviewExportId,
  sanitizeWorkflowPreviewMarkdownText,
  WORKFLOW_PREVIEW_EXPORT_IDS,
} from "../src/lib/workflow-preview-export";

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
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
      expect(src).toContain('copyButtonLabel="Copy workflow brief"');
      expect(src).toContain('copyAriaLabel="Copy workflow brief — Markdown"');
      expect(src).toContain('copiedAriaLabel="Copied brief — Markdown"');
      expect(src).toContain("prevSelectedPlanRef");
    }
  });
});
