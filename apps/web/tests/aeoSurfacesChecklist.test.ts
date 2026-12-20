import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  AEO_CRAWL_MODES,
  AEO_FIX_NEXT_WEIGHTS,
  AEO_PREVIEW_TAB_SPECS,
  AEO_PREVIEW_TABS,
  AEO_SAMPLE_SITE,
  AEO_SIGNAL_CATEGORIES,
  COCKPIT_MODULES_LIST,
  COCKPIT_ROLE_PERMISSIONS,
  COMMAND_PALETTE_HINTS,
  computeFixNextScore,
  doesAeoSignalMatchCategory,
  isAeoCrawlMode,
  isAeoPreviewTab,
  isAeoSignalCategory,
  isPermissionAllowedForRole,
  isSurfaceRoleLens,
  isSurfacesPreviewTab,
  MC_AGENT_SURFACE_SUBCOMMANDS,
  normalizeAeoCrawlMode,
  normalizeAeoPreviewTab,
  normalizeAeoSignalCategory,
  normalizeSurfaceRoleLens,
  normalizeSurfacesPreviewTab,
  PORTAL_BOUNDARY_ROWS,
  PREVIEW_AEO_FIX_NEXT_CLUSTERS,
  PREVIEW_AEO_SIGNAL_ROWS,
  resolveAeoFixNextQueue,
  resolveAeoSurfacesPreviewPlan,
  SAMPLE_WEBHOOK_ENVELOPE_JSON,
  SAMPLE_WEBHOOK_TARGET,
  SURFACE_ROLE_LENSES,
  SURFACES_PLAN_OPTIONS,
  SURFACES_PREVIEW_TAB_SPECS,
  SURFACES_PREVIEW_TABS,
  WEBHOOK_GUARDRAILS,
} from "../src/lib/aeo-surfaces-previews";
import {
  CHECKLIST_ITEM_IDS,
  evaluateMigrationReadiness,
  isMigrationChecklistItemId,
  MIGRATION_CHECKLIST_ITEMS,
  MIGRATION_SEAT_BANDS,
  normalizeChecklistItemIds,
  normalizeMigrationSeatBand,
} from "../src/lib/migration-checklist";

describe("Interactive pure-client AEO Audit (#aeo-preview) & Multi-Surface (#surfaces-preview) logic", () => {
  test("strictly allowlists tabs, modes, categories, and role lenses and rejects prototype keys fail-closed", () => {
    expect(AEO_PREVIEW_TABS).toEqual(["aeo_signals", "fix_next_summary"]);
    expect(AEO_PREVIEW_TAB_SPECS).toHaveLength(2);
    expect(AEO_CRAWL_MODES).toEqual(["http_only", "cwv"]);
    expect(AEO_SIGNAL_CATEGORIES).toEqual(["all", "entity", "semantics", "crawl_cwv"]);

    expect(SURFACES_PREVIEW_TABS).toEqual([
      "web_cockpit",
      "client_portal",
      "mc_agent",
      "webhooks_csv",
    ]);
    expect(SURFACES_PREVIEW_TAB_SPECS).toHaveLength(4);
    expect(SURFACE_ROLE_LENSES).toEqual(["admin", "member"]);

    for (const tab of AEO_PREVIEW_TABS) {
      expect(isAeoPreviewTab(tab)).toBe(true);
      expect(normalizeAeoPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const mode of AEO_CRAWL_MODES) {
      expect(isAeoCrawlMode(mode)).toBe(true);
      expect(normalizeAeoCrawlMode(` ${mode.toUpperCase()} `)).toBe(mode);
    }
    for (const cat of AEO_SIGNAL_CATEGORIES) {
      expect(isAeoSignalCategory(cat)).toBe(true);
      expect(normalizeAeoSignalCategory(` ${cat.toUpperCase()} `)).toBe(cat);
    }
    for (const tab of SURFACES_PREVIEW_TABS) {
      expect(isSurfacesPreviewTab(tab)).toBe(true);
      expect(normalizeSurfacesPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const role of SURFACE_ROLE_LENSES) {
      expect(isSurfaceRoleLens(role)).toBe(true);
      expect(normalizeSurfaceRoleLens(` ${role.toUpperCase()} `)).toBe(role);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown_key",
      "",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(isAeoPreviewTab(bad)).toBe(false);
      expect(normalizeAeoPreviewTab(bad, "fix_next_summary")).toBe("fix_next_summary");
      expect(isAeoCrawlMode(bad)).toBe(false);
      expect(normalizeAeoCrawlMode(bad, "http_only")).toBe("http_only");
      expect(isAeoSignalCategory(bad)).toBe(false);
      expect(normalizeAeoSignalCategory(bad)).toBe("all");
      expect(isSurfacesPreviewTab(bad)).toBe(false);
      expect(normalizeSurfacesPreviewTab(bad, "mc_agent")).toBe("mc_agent");
      expect(isSurfaceRoleLens(bad)).toBe(false);
      expect(normalizeSurfaceRoleLens(bad)).toBe("admin");
    }
  });

  test("grounds every AEO finding type strictly in apps/agent/src/crawl.rs and matches convex/findings.ts Fix Next math", () => {
    const crawlRs = readFileSync(new URL("../../../apps/agent/src/crawl.rs", import.meta.url), "utf8");
    const findingsTs = readFileSync(new URL("../convex/findings.ts", import.meta.url), "utf8");

    expect(PREVIEW_AEO_SIGNAL_ROWS).toHaveLength(5);
    for (const row of PREVIEW_AEO_SIGNAL_ROWS) {
      expect(crawlRs).toContain(`"${row.primaryType}"`);
      for (const rel of row.relatedTypes) {
        expect(crawlRs).toContain(`"${rel}"`);
      }
    }
    for (const cluster of PREVIEW_AEO_FIX_NEXT_CLUSTERS) {
      expect(crawlRs).toContain(`"${cluster.type}"`);
      expect(findingsTs).toContain(`${cluster.type}:`);
    }

    // Exact Fix Next formula: (TYPE_WEIGHT[type] ?? 5) * Math.log2(count + 1)
    expect(Math.abs(computeFixNextScore("cwv_lcp_poor", 2) - 45 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("duplicate_title", 2) - 22 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("canonical_off_origin", 1) - 28 * Math.log2(2))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("missing_structured_data", 3) - 8 * Math.log2(4))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("__proto__", 2) - 5 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("constructor", 3) - 5 * Math.log2(4))).toBeLessThan(1e-9);
    expect(Object.keys(AEO_FIX_NEXT_WEIGHTS).length).toBeGreaterThanOrEqual(20);

    // Deterministic descending order + interactive task & /portal toggles
    const baseQueue = resolveAeoFixNextQueue({ taskPromoted: false, schemaShared: false });
    expect(baseQueue.map((c) => c.type)).toEqual([
      "cwv_lcp_poor",
      "duplicate_title",
      "canonical_off_origin",
      "missing_structured_data",
    ]);
    expect(baseQueue.filter((c) => c.sharedToPortal)).toHaveLength(2);
    expect(baseQueue.find((c) => c.interactiveTask)?.promotedToTask).toBe(false);

    const toggledQueue = resolveAeoFixNextQueue({ taskPromoted: true, schemaShared: true });
    expect(toggledQueue.filter((c) => c.sharedToPortal)).toHaveLength(3);
    expect(toggledQueue.find((c) => c.interactiveTask)?.promotedToTask).toBe(true);
    expect(toggledQueue.find((c) => c.interactiveShare)?.sharedToPortal).toBe(true);

    // Category filter matches accurately
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "all")),
    ).toHaveLength(5);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "entity")),
    ).toHaveLength(1);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "semantics")),
    ).toHaveLength(2);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "crawl_cwv")),
    ).toHaveLength(2);
  });

  test("matches exact 15 CockpitShell modules, CommandPalette hints, 5 mc-agent CLI subcommands, and Clerk RBAC lens", () => {
    const shellSrc = readFileSync(
      new URL("../src/components/layout/cockpit-shell.tsx", import.meta.url),
      "utf8",
    );
    const navEntries = [...shellSrc.matchAll(/\{\s*to:\s*"([^"]+)",\s*label:\s*"([^"]+)"\s*\}/g)].map(
      (m) => ({ to: m[1]!, label: m[2]! }),
    );
    expect(navEntries).toHaveLength(15);
    expect(COCKPIT_MODULES_LIST).toEqual(navEntries);

    const paletteSrc = readFileSync(
      new URL("../src/components/layout/command-palette.tsx", import.meta.url),
      "utf8",
    );
    for (const hint of COMMAND_PALETTE_HINTS) {
      expect(paletteSrc).toContain(`to: "${hint.to}"`);
      expect(paletteSrc).toContain(`keys: "${hint.keys}"`);
    }

    const agentMainRs = readFileSync(
      new URL("../../../apps/agent/src/main.rs", import.meta.url),
      "utf8",
    );
    expect(MC_AGENT_SURFACE_SUBCOMMANDS.map((c) => c.subcommand)).toEqual([
      "paths",
      "crawl",
      "heartbeat",
      "poll",
      "daemon",
    ]);
    for (const enumVariant of ["Paths", "Crawl", "Heartbeat", "Poll", "Daemon"]) {
      expect(agentMainRs).toContain(enumVariant);
    }

    expect(
      COCKPIT_ROLE_PERMISSIONS.filter((p) => isPermissionAllowedForRole(p, "admin")),
    ).toHaveLength(4);
    expect(
      COCKPIT_ROLE_PERMISSIONS.filter((p) => isPermissionAllowedForRole(p, "member")),
    ).toHaveLength(1);
    expect(PORTAL_BOUNDARY_ROWS.filter((r) => r.visibility === "Client-visible")).toHaveLength(2);
    expect(PORTAL_BOUNDARY_ROWS.filter((r) => r.visibility === "Agency-private")).toHaveLength(2);

    // Valid RFC-2606 webhook payload JSON matching convex/webhooks.ts shape
    const parsedEnvelope = JSON.parse(SAMPLE_WEBHOOK_ENVELOPE_JSON) as {
      source: string;
      at: number;
      payload: { origin: string };
    };
    expect(parsedEnvelope.source).toBe("mission-control");
    expect(typeof parsedEnvelope.at).toBe("number");
    expect(parsedEnvelope.payload.origin).toBe(AEO_SAMPLE_SITE.origin);

    // Plan parity & prototype-safe plan resolution
    expect(SURFACES_PLAN_OPTIONS.map((p) => p.priceMonthly)).toEqual([
      PLANS.starter.priceMonthly,
      PLANS.pro.priceMonthly,
      PLANS.enterprise.priceMonthly,
    ]);
    expect(resolveAeoSurfacesPreviewPlan("starter")).toBe("starter");
    expect(resolveAeoSurfacesPreviewPlan("enterprise")).toBe("enterprise");
    expect(resolveAeoSurfacesPreviewPlan(null)).toBe("pro");
    expect(resolveAeoSurfacesPreviewPlan("__proto__" as never)).toBe("pro");
  });
});

describe("Interactive pure-client Agency Switch & Launch Readiness Checklist (#migration-checklist) logic", () => {
  test("strictly allowlists checklist IDs & seat bands, rejects prototype keys, and mirrors PLANS", () => {
    expect(CHECKLIST_ITEM_IDS).toHaveLength(5);
    expect(MIGRATION_CHECKLIST_ITEMS).toHaveLength(5);
    expect(MIGRATION_SEAT_BANDS).toHaveLength(3);
    expect(MIGRATION_SEAT_BANDS.map((b) => [b.planId, b.plan.priceMonthly, b.plan.seats])).toEqual([
      ["starter", 99, 3],
      ["pro", 299, 15],
      ["enterprise", 699, 100],
    ]);

    for (const id of CHECKLIST_ITEM_IDS) {
      expect(isMigrationChecklistItemId(id)).toBe(true);
    }
    for (const bad of ["__proto__", "constructor", "prototype", "toString", "unknown", "", null, 7]) {
      expect(isMigrationChecklistItemId(bad)).toBe(false);
      expect(normalizeMigrationSeatBand(bad)).toBe("pro");
    }

    expect(
      normalizeChecklistItemIds([
        "webhooks_reporting",
        "__proto__",
        "clerk_seats",
        "clerk_seats",
        "constructor",
        "bad_item",
      ]),
    ).toEqual(["clerk_seats", "webhooks_reporting"]);

    const zero = evaluateMigrationReadiness([], "starter");
    expect(zero.checkedCount).toBe(0);
    expect(zero.percentComplete).toBe(0);
    expect(zero.stageId).toBe("starting");
    expect(zero.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[0]!.title);
    expect(zero.planId).toBe("starter");
    expect(zero.plan.priceMonthly).toBe(PLANS.starter.priceMonthly);

    const mid = evaluateMigrationReadiness(["clerk_seats", "portal_roster"], "pro");
    expect(mid.checkedCount).toBe(2);
    expect(mid.percentComplete).toBe(40);
    expect(mid.stageId).toBe("in_progress");
    expect(mid.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[2]!.title);
    expect(mid.planId).toBe("pro");
    expect(mid.plan.priceMonthly).toBe(PLANS.pro.priceMonthly);

    const nearly = evaluateMigrationReadiness(
      ["clerk_seats", "portal_roster", "mc_agent_host", "dual_crm_split"],
      "enterprise",
    );
    expect(nearly.checkedCount).toBe(4);
    expect(nearly.percentComplete).toBe(80);
    expect(nearly.stageId).toBe("nearly_ready");
    expect(nearly.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[4]!.title);

    const done = evaluateMigrationReadiness(CHECKLIST_ITEM_IDS, "enterprise");
    expect(done.checkedCount).toBe(5);
    expect(done.percentComplete).toBe(100);
    expect(done.stageId).toBe("ready");
    expect(done.nextStepTitle).toBeNull();
    expect(done.planId).toBe("enterprise");
    expect(done.plan.priceMonthly).toBe(PLANS.enterprise.priceMonthly);
    expect(done.plan.seats).toBe(PLANS.enterprise.seats);
  });
});

describe("RFC-2606 hygiene, zero runtime imports/leaks/XSS, explicit px typography, and 6/6 route wiring", () => {
  test("enforces RFC-2606 domains, zero unshipped AEO/compliance/secret/dollar leaks, zero XSS sinks, and explicit px typography", () => {
    const rfc2606UrlRe = /^https:\/\/(?:[a-z0-9-]+\.)+(?:example|example\.com)(?:\/[^\s]*)?$/;
    expect(AEO_SAMPLE_SITE.origin).toMatch(rfc2606UrlRe);
    expect(SAMPLE_WEBHOOK_TARGET).toMatch(rfc2606UrlRe);
    for (const row of PREVIEW_AEO_SIGNAL_ROWS) {
      expect(row.sampleUrl).toMatch(rfc2606UrlRe);
    }
    for (const c of PREVIEW_AEO_FIX_NEXT_CLUSTERS) {
      expect(c.sampleUrl).toMatch(rfc2606UrlRe);
    }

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
    const unshippedCertRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const secretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;
    const unshippedAeoClaimRe = /\b(gptbot|claudebot|perplexitybot|missing_sitemap|missing_robots_txt)\b/i;

    const fixtureText = JSON.stringify({
      AEO_PREVIEW_TAB_SPECS,
      AEO_SAMPLE_SITE,
      PREVIEW_AEO_SIGNAL_ROWS,
      PREVIEW_AEO_FIX_NEXT_CLUSTERS,
      SURFACES_PREVIEW_TAB_SPECS,
      COCKPIT_MODULES_LIST,
      COCKPIT_ROLE_PERMISSIONS,
      PORTAL_BOUNDARY_ROWS,
      MC_AGENT_SURFACE_SUBCOMMANDS,
      SAMPLE_WEBHOOK_TARGET,
      SAMPLE_WEBHOOK_ENVELOPE_JSON,
      WEBHOOK_GUARDRAILS,
      MIGRATION_CHECKLIST_ITEMS,
      MIGRATION_SEAT_BANDS,
    });
    for (const amt of fixtureText.match(dollarRe) ?? []) {
      expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(fixtureText)).toBe(false);
    expect(internalRevenueLeakRe.test(fixtureText)).toBe(false);
    expect(excludedClientNamesRe.test(fixtureText)).toBe(false);
    expect(unshippedCertRe.test(fixtureText)).toBe(false);
    expect(secretLeakRe.test(fixtureText)).toBe(false);
    expect(unshippedAeoClaimRe.test(fixtureText)).toBe(false);
    expect(/signed https webhooks/i.test(fixtureText)).toBe(false);

    for (const relPath of [
      "../src/lib/aeo-surfaces-previews.ts",
      "../src/lib/migration-checklist.ts",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
      "../src/components/marketing/migration-readiness-checklist.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertRe.test(src)).toBe(false);
      expect(secretLeakRe.test(src)).toBe(false);
      expect(unshippedAeoClaimRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(src).not.toMatch(/from\s+["']@clerk\//);
      expect(src).not.toMatch(/from\s+["']convex\//);
      expect(src).not.toMatch(/convex\/_generated/);
      expect(src).not.toMatch(/from\s+["']stripe["']/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toContain("sessionStorage");
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toContain("innerHTML");
      expect(src).not.toContain('inert=""');
    }

    const previewWidgetSrc = readFileSync(
      new URL("../src/components/marketing/aeo-surfaces-preview-widget.tsx", import.meta.url),
      "utf8",
    );
    expect(previewWidgetSrc).toContain('id="aeo-preview"');
    expect(previewWidgetSrc).toContain('id="surfaces-preview"');
    expect(previewWidgetSrc).toContain('role="tablist"');
    expect(previewWidgetSrc).toContain('role="tab"');
    expect(previewWidgetSrc).toContain('role="tabpanel"');
    expect(previewWidgetSrc).toContain("inert={activeTab !==");
    expect(previewWidgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    const checklistWidgetSrc = readFileSync(
      new URL("../src/components/marketing/migration-readiness-checklist.tsx", import.meta.url),
      "utf8",
    );
    expect(checklistWidgetSrc).toContain('id="migration-checklist"');
    expect(checklistWidgetSrc).toContain('role="progressbar"');
    expect(checklistWidgetSrc).toContain("aria-valuetext=");
    expect(checklistWidgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
  });

  test("wires all 6/6 interactive previews across routes and embeds #migration-checklist on /docs and /for-agencies", () => {
    const aeoRoute = readFileSync(
      new URL("../src/routes/use-cases_.aeo-and-ai-search-audits.tsx", import.meta.url),
      "utf8",
    );
    expect(aeoRoute).toContain("AeoAuditPreviewWidget");
    expect(aeoRoute).toContain('attributionSource="use_case_aeo_preview"');
    expect(aeoRoute).toContain("useMarketingActivePlan");

    const surfacesRoute = readFileSync(
      new URL("../src/routes/use-cases_.multi-surface-agency-operations.tsx", import.meta.url),
      "utf8",
    );
    expect(surfacesRoute).toContain("MultiSurfacePreviewWidget");
    expect(surfacesRoute).toContain('attributionSource="use_case_surfaces_preview"');
    expect(surfacesRoute).toContain("useMarketingActivePlan");

    const docsRoute = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    expect(docsRoute).toContain("MigrationReadinessChecklist");
    expect(docsRoute).toContain('attributionSource="docs_checklist"');
    expect(docsRoute).toContain("useMarketingActivePlan");

    const forAgenciesRoute = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    expect(forAgenciesRoute).toContain("MigrationReadinessChecklist");
    expect(forAgenciesRoute).toContain('attributionSource="for_agencies_checklist"');

    const expectedHashes = [
      'hash="crawl-preview"',
      'hash="aeo-preview"',
      'hash="portal-preview"',
      'hash="crm-preview"',
      'hash="social-preview"',
      'hash="surfaces-preview"',
    ];
    for (const hubPath of ["../src/routes/use-cases.tsx", "../src/routes/pricing.tsx"]) {
      const hubSrc = readFileSync(new URL(hubPath, import.meta.url), "utf8");
      for (const h of expectedHashes) {
        expect(hubSrc).toContain(h);
      }
    }
  });
});
