import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  buildPortalSharedFindingsCsv,
  buildPortalUseCaseSearch,
  doesFindingMatchFilter,
  isPortalPreviewTab,
  isPreviewSeverityFilter,
  normalizePortalPreviewTab,
  normalizePreviewSeverityFilter,
  PORTAL_PREVIEW_TAB_SPECS,
  PORTAL_PREVIEW_TABS,
  PREVIEW_AEO_CHECKS,
  PREVIEW_CRAWL_DIFF_METRICS,
  PREVIEW_PLAN_OPTIONS,
  PREVIEW_PORTAL_GRANTS,
  PREVIEW_SAMPLE_CLIENT,
  PREVIEW_SEVERITY_FILTERS,
  PREVIEW_SHARED_FINDINGS,
  resolvePortalPreviewForwardedSeats,
  resolvePreviewInitialPlan,
  validatePortalUseCaseSearch,
} from "../src/lib/portal-crawl-preview";

describe("Interactive pure-client Client Portal & Local Crawl Preview logic", () => {
  test("strictly allowlists preview tabs & severity filters and rejects prototype keys fail-closed", () => {
    expect(PORTAL_PREVIEW_TABS).toEqual([
      "shared_findings",
      "crawl_diff_aeo",
      "portal_access_csv",
    ]);
    expect(PORTAL_PREVIEW_TAB_SPECS).toHaveLength(3);
    expect(PREVIEW_SEVERITY_FILTERS).toEqual(["all", "high", "medium", "aeo"]);

    for (const tab of PORTAL_PREVIEW_TABS) {
      expect(isPortalPreviewTab(tab)).toBe(true);
      expect(normalizePortalPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const filter of PREVIEW_SEVERITY_FILTERS) {
      expect(isPreviewSeverityFilter(filter)).toBe(true);
      expect(normalizePreviewSeverityFilter(` ${filter.toUpperCase()} `)).toBe(filter);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown_tab",
      "",
      null,
      undefined,
      123,
      {},
    ]) {
      expect(isPortalPreviewTab(bad)).toBe(false);
      expect(normalizePortalPreviewTab(bad, "crawl_diff_aeo")).toBe("crawl_diff_aeo");
      expect(isPreviewSeverityFilter(bad)).toBe(false);
      expect(normalizePreviewSeverityFilter(bad)).toBe("all");
    }
  });

  test("filters sample findings accurately and resolves plan defaults strictly from PLANS", () => {
    expect(PREVIEW_SHARED_FINDINGS).toHaveLength(4);
    expect(
      PREVIEW_SHARED_FINDINGS.find((r) => r.type === "missing_structured_data")?.severity,
    ).toBe("low");
    expect(PREVIEW_SHARED_FINDINGS.find((r) => r.type === "cwv_lcp_poor")?.severity).toBe("high");
    expect(
      PREVIEW_SHARED_FINDINGS.filter((r) => doesFindingMatchFilter(r, "all")),
    ).toHaveLength(4);
    expect(
      PREVIEW_SHARED_FINDINGS.filter((r) => doesFindingMatchFilter(r, "high")),
    ).toHaveLength(2);
    expect(
      PREVIEW_SHARED_FINDINGS.filter((r) => doesFindingMatchFilter(r, "medium")),
    ).toHaveLength(1);
    expect(
      PREVIEW_SHARED_FINDINGS.filter((r) => doesFindingMatchFilter(r, "aeo")),
    ).toHaveLength(2);

    expect(PREVIEW_PLAN_OPTIONS.map((p) => p.priceMonthly)).toEqual([
      PLANS.starter.priceMonthly,
      PLANS.pro.priceMonthly,
      PLANS.enterprise.priceMonthly,
    ]);
    expect(resolvePreviewInitialPlan("starter")).toBe("starter");
    expect(resolvePreviewInitialPlan("enterprise")).toBe("enterprise");
    expect(resolvePreviewInitialPlan(null)).toBe("pro");
    expect(resolvePreviewInitialPlan("toString" as never)).toBe("pro");
    expect(resolvePreviewInitialPlan("__proto__" as never)).toBe("pro");
  });

  test("uses strictly RFC-2606 fictional sample domains/emails and produces formula-safe RFC-4180 CSV", () => {
    const rfc2606OriginRe = /^https:\/\/[a-z0-9-]+\.(?:example|example\.com)$/;
    const rfc2606UrlRe = /^https:\/\/[a-z0-9-]+\.(?:example|example\.com)(?:\/.*)?$/;
    const rfc2606EmailRe = /^[a-z0-9._+-]+@[a-z0-9-]+\.(?:example|example\.com)$/;

    expect(PREVIEW_SAMPLE_CLIENT.origin).toMatch(rfc2606OriginRe);
    for (const row of PREVIEW_SHARED_FINDINGS) {
      expect(row.url).toMatch(rfc2606UrlRe);
    }
    for (const grant of PREVIEW_PORTAL_GRANTS) {
      expect(grant.email).toMatch(rfc2606EmailRe);
    }

    const csv = buildPortalSharedFindingsCsv();
    const lines = csv.split("\n");
    expect(lines[0]).toBe("type,severity,status,url");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toContain("broken_link,high,in_progress,https://northridge-dental.example/");

    // Formula-injection neutralization through shared buildCsv
    const hardened = buildPortalSharedFindingsCsv([
      {
        type: "=CMD|' /C calc'!A0" as never,
        severity: "high",
        status: "open",
        url: " +https://northridge-dental.example/",
      },
    ]);
    expect(hardened).toContain("'=CMD");
    expect(hardened).toContain("' +https://northridge-dental.example/");
  });

  test("validates bounded ?seats= pass-through for /use-cases/agency-client-portal and reconciles tier switches fail-closed", () => {
    expect(
      validatePortalUseCaseSearch({
        plan: "ENTERPRISE",
        src: "home",
        seats: "30",
        clients: 120,
        stakeholders: 120,
        locations: 25,
        tools: "seo_crawler",
        email: "owner@agency.example",
      }),
    ).toEqual({
      plan: "enterprise",
      src: "home",
      seats: 30,
    });
    expect(validatePortalUseCaseSearch({ seats: 1 })).toEqual({ seats: 1 });
    expect(validatePortalUseCaseSearch({ seats: 500 })).toEqual({ seats: 500 });
    expect(validatePortalUseCaseSearch(null as never)).toEqual({});
    expect(validatePortalUseCaseSearch(["30"] as never)).toEqual({});

    const protoPayload = JSON.parse(
      '{"__proto__":{"seats":30,"plan":"enterprise","src":"home","polluted":true}}',
    ) as Record<string, unknown>;
    const sanitized = validatePortalUseCaseSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();

    for (const bad of [
      0,
      -5,
      "012",
      "12.5",
      "1e2",
      501,
      " 30 ",
      [30],
      "__proto__",
      "constructor",
      "toString",
      null,
      undefined,
      true,
    ]) {
      expect(validatePortalUseCaseSearch({ plan: "pro", seats: bad })).toEqual({ plan: "pro" });
      expect(buildPortalUseCaseSearch({ plan: "pro", seats: bad })).toEqual({ plan: "pro" });
    }

    expect(buildPortalUseCaseSearch({ plan: "enterprise", src: "home", seats: 30 })).toEqual({
      plan: "enterprise",
      src: "home",
      seats: 30,
    });
    expect(buildPortalUseCaseSearch(null)).toEqual({});
    expect(buildPortalUseCaseSearch(protoPayload as never)).toEqual({});

    // Tier-switch reconciliation prevents forwarding stale seats=30 with plan=starter
    expect(resolvePortalPreviewForwardedSeats(null, "pro")).toBeNull();
    expect(resolvePortalPreviewForwardedSeats("bad", "enterprise")).toBeNull();
    expect(resolvePortalPreviewForwardedSeats(30, "enterprise")).toBe(30);
    expect(resolvePortalPreviewForwardedSeats(30, "starter")).toBe(3);
    expect(resolvePortalPreviewForwardedSeats(30, "pro")).toBe(5);
    expect(resolvePortalPreviewForwardedSeats(10, "pro")).toBe(10);
    expect(resolvePortalPreviewForwardedSeats(10, "enterprise")).toBe(25);
  });

  test("contains zero Convex/Clerk/Stripe runtime imports, zero network calls, zero XSS sinks, and zero leaked prices/WRR/client names", () => {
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

    const fixtureText = JSON.stringify({
      PORTAL_PREVIEW_TAB_SPECS,
      PREVIEW_SAMPLE_CLIENT,
      PREVIEW_SHARED_FINDINGS,
      PREVIEW_CRAWL_DIFF_METRICS,
      PREVIEW_AEO_CHECKS,
      PREVIEW_PORTAL_GRANTS,
    });
    for (const amt of fixtureText.match(dollarRe) ?? []) {
      expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(fixtureText)).toBe(false);
    expect(internalRevenueLeakRe.test(fixtureText)).toBe(false);
    expect(excludedClientNamesRe.test(fixtureText)).toBe(false);

    for (const relPath of [
      "../src/lib/portal-crawl-preview.ts",
      "../src/components/marketing/portal-crawl-preview-widget.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(src).not.toMatch(/from\s+["']@clerk\//);
      expect(src).not.toMatch(/from\s+["']convex\//);
      expect(src).not.toMatch(/convex\/_generated/);
      expect(src).not.toMatch(/from\s+["']stripe["']/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/\b(?:window|globalThis|self|document)\.location\b/);
      expect(src).not.toMatch(/\bdocument\.execCommand\b/);
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toContain("innerHTML");
      expect(src).not.toContain('inert=""');
    }

    const libSrc = readFileSync(new URL("../src/lib/portal-crawl-preview.ts", import.meta.url), "utf8");
    expect(libSrc).not.toContain("@/");

    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/portal-crawl-preview-widget.tsx", import.meta.url),
      "utf8",
    );
    expect(widgetSrc).toContain('role="tablist"');
    expect(widgetSrc).toContain('role="tab"');
    expect(widgetSrc).toContain('role="tabpanel"');
    expect(widgetSrc).toContain("inert={activeTab !==");
    expect(widgetSrc).toContain('to="/compare"');
    expect(widgetSrc).toContain('hash="roi-worksheet"');
    expect(widgetSrc).toContain('to="/pricing"');
    expect(widgetSrc).toContain('hash="plan-estimator"');
    expect(widgetSrc).toContain("buildCompareHubSearch");
    expect(widgetSrc).toContain("buildPricingHubSearch");
    expect(widgetSrc).toContain("resolvePortalPreviewForwardedSeats");
    expect(widgetSrc).toContain("prevInitialSeatsRef");
    expect(widgetSrc).toContain("Benchmark your stack ROI");
    expect(widgetSrc).toContain("resolveWidgetAttributionSource");
    expect(widgetSrc).toContain("incomingAttributionSource");
    expect(widgetSrc).toContain("prevSelectedPlanRef");
    expect(widgetSrc).toContain("MarkdownExportPanel");
    expect(widgetSrc).toContain("formatWorkflowPreviewMarkdown");
    // Root font-size is 21px (`packages/tokens/src/theme.css`), so widget must use explicit px text sizes
    expect(widgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    const portalUseCaseRouteSrc = readFileSync(
      new URL("../src/routes/use-cases_.agency-client-portal.tsx", import.meta.url),
      "utf8",
    );
    expect(portalUseCaseRouteSrc).toContain("validateSearch: validatePortalUseCaseSearch");
    expect(portalUseCaseRouteSrc).toContain("validatePortalUseCaseSearch(Route.useSearch()");
    expect(portalUseCaseRouteSrc).toContain("initialSeats={search.seats ?? null}");
    expect(portalUseCaseRouteSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(portalUseCaseRouteSrc).toContain('genericHubSource="use_case_client_portal"');
  });
});
