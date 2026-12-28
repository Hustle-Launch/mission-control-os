import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  buildAuditReportsCsv,
  CRM_INBOX_CHANNELS,
  CRM_PIPELINE_STAGES,
  CRM_PREVIEW_TAB_SPECS,
  CRM_PREVIEW_TABS,
  CRM_TASK_LENSES,
  doesSocialPostMatchHorizon,
  doesTaskMatchLens,
  getAgencyPipelineStageCounts,
  isCrmPreviewTab,
  isCrmTaskLens,
  isSocialLookaheadWeeks,
  isSocialPreviewTab,
  normalizeCrmPreviewTab,
  normalizeCrmTaskLens,
  normalizeSocialLookaheadWeeks,
  normalizeSocialPreviewTab,
  PREVIEW_AGENCY_DEALS,
  PREVIEW_AUDIT_REPORTS,
  PREVIEW_CLIENT_TASKS,
  PREVIEW_CLIENT_THREADS,
  PREVIEW_SOCIAL_POSTS,
  resolveAgencyDeals,
  resolveClientPreviewTasks,
  resolveSocialPreviewPosts,
  resolveWorkflowPreviewPlan,
  SOCIAL_LOOKAHEAD_WEEKS,
  SOCIAL_PREVIEW_TAB_SPECS,
  SOCIAL_PREVIEW_TABS,
  WORKFLOW_PREVIEW_PLAN_OPTIONS,
  WORKFLOW_SAMPLE_CLIENT,
} from "../src/lib/workflow-previews";

describe("Interactive pure-client Dual CRM & Social Approvals preview logic", () => {
  test("strictly allowlists tabs, task lenses, and look-ahead windows and rejects prototype keys fail-closed", () => {
    expect(CRM_PREVIEW_TABS).toEqual(["agency_crm", "client_crm"]);
    expect(CRM_PREVIEW_TAB_SPECS).toHaveLength(2);
    expect(CRM_TASK_LENSES).toEqual(["all", "crm_nurture", "delivery"]);
    expect(CRM_PIPELINE_STAGES).toEqual(["qualified", "proposal", "negotiation", "won", "lost"]);
    expect(CRM_INBOX_CHANNELS).toEqual(["email", "sms", "social_dm", "web_form", "live_chat"]);

    expect(SOCIAL_PREVIEW_TABS).toEqual(["social_calendar", "audit_reports_csv"]);
    expect(SOCIAL_PREVIEW_TAB_SPECS).toHaveLength(2);
    expect(SOCIAL_LOOKAHEAD_WEEKS).toEqual([1, 4, 12]);

    for (const tab of CRM_PREVIEW_TABS) {
      expect(isCrmPreviewTab(tab)).toBe(true);
      expect(normalizeCrmPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const lens of CRM_TASK_LENSES) {
      expect(isCrmTaskLens(lens)).toBe(true);
      expect(normalizeCrmTaskLens(` ${lens.toUpperCase()} `)).toBe(lens);
    }
    for (const tab of SOCIAL_PREVIEW_TABS) {
      expect(isSocialPreviewTab(tab)).toBe(true);
      expect(normalizeSocialPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const wks of SOCIAL_LOOKAHEAD_WEEKS) {
      expect(isSocialLookaheadWeeks(wks)).toBe(true);
      expect(normalizeSocialLookaheadWeeks(wks)).toBe(wks);
      expect(normalizeSocialLookaheadWeeks(` ${wks} `)).toBe(wks);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown_val",
      "",
      null,
      undefined,
      999,
      {},
    ]) {
      expect(isCrmPreviewTab(bad)).toBe(false);
      expect(normalizeCrmPreviewTab(bad, "client_crm")).toBe("client_crm");
      expect(isCrmTaskLens(bad)).toBe(false);
      expect(normalizeCrmTaskLens(bad)).toBe("all");
      expect(isSocialPreviewTab(bad)).toBe(false);
      expect(normalizeSocialPreviewTab(bad, "audit_reports_csv")).toBe("audit_reports_csv");
      expect(isSocialLookaheadWeeks(bad)).toBe(false);
      expect(normalizeSocialLookaheadWeeks(bad)).toBe(4);
    }
  });

  test("handles Agency won-deal conversion, Client task lens filtering & promotion, and Social approval/recycle transitions deterministically", () => {
    expect(getAgencyPipelineStageCounts(false)).toEqual({
      qualified: 1,
      proposal: 1,
      negotiation: 1,
      won: 0,
      lost: 0,
    });
    expect(getAgencyPipelineStageCounts(true)).toEqual({
      qualified: 1,
      proposal: 1,
      negotiation: 0,
      won: 1,
      lost: 0,
    });
    expect(resolveAgencyDeals(true).find((d) => d.convertible)?.stage).toBe("won");

    const baseTasks = resolveClientPreviewTasks(false);
    expect(baseTasks).toHaveLength(4);
    expect(baseTasks.filter((t) => doesTaskMatchLens(t, "all"))).toHaveLength(4);
    expect(baseTasks.filter((t) => doesTaskMatchLens(t, "crm_nurture"))).toHaveLength(2);
    expect(baseTasks.filter((t) => doesTaskMatchLens(t, "delivery"))).toHaveLength(2);

    const promotedTasks = resolveClientPreviewTasks(true);
    expect(promotedTasks).toHaveLength(4);
    expect(promotedTasks.filter((t) => doesTaskMatchLens(t, "crm_nurture"))).toHaveLength(1);
    expect(promotedTasks.filter((t) => doesTaskMatchLens(t, "delivery"))).toHaveLength(3);
    expect(promotedTasks.find((t) => t.promotable)?.projectLabel).toBe(
      WORKFLOW_SAMPLE_CLIENT.projectName,
    );

    const basePosts = resolveSocialPreviewPosts({ disapprovedToggle: false, recycledToggle: false });
    expect(basePosts).toHaveLength(4);
    expect(basePosts.filter((p) => doesSocialPostMatchHorizon(p, 1))).toHaveLength(1);
    expect(basePosts.filter((p) => doesSocialPostMatchHorizon(p, 4))).toHaveLength(3);
    expect(basePosts.filter((p) => doesSocialPostMatchHorizon(p, 12))).toHaveLength(4);

    const toggledPosts = resolveSocialPreviewPosts({
      disapprovedToggle: true,
      recycledToggle: true,
    });
    expect(toggledPosts.find((p) => p.interactiveApprove)?.status).toBe("disapproved");
    expect(toggledPosts.find((p) => p.interactiveApprove)?.editNotes).toContain("Disapproved");
    expect(toggledPosts.find((p) => p.interactiveRecycle)?.editNotes).toContain("Recycled +14d");

    expect(WORKFLOW_PREVIEW_PLAN_OPTIONS.map((p) => p.priceMonthly)).toEqual([
      PLANS.starter.priceMonthly,
      PLANS.pro.priceMonthly,
      PLANS.enterprise.priceMonthly,
    ]);
    expect(resolveWorkflowPreviewPlan("starter")).toBe("starter");
    expect(resolveWorkflowPreviewPlan("enterprise")).toBe("enterprise");
    expect(resolveWorkflowPreviewPlan(null)).toBe("pro");
    expect(resolveWorkflowPreviewPlan("__proto__" as never)).toBe("pro");
  });

  test("uses strictly RFC-2606 fictional sample domains/emails and produces formula-safe 8-column audit-reports.csv", () => {
    const rfc2606OriginRe = /^https:\/\/[a-z0-9-]+\.(?:example|example\.com)$/;
    const rfc2606EmailRe = /^[a-z0-9._+-]+@[a-z0-9-]+\.(?:example|example\.com)$/;

    expect(WORKFLOW_SAMPLE_CLIENT.origin).toMatch(rfc2606OriginRe);
    for (const deal of PREVIEW_AGENCY_DEALS) {
      expect(deal.domain).toMatch(rfc2606OriginRe);
      expect(deal.contactEmail).toMatch(rfc2606EmailRe);
    }
    for (const thread of PREVIEW_CLIENT_THREADS) {
      expect(thread.contactEmail).toMatch(rfc2606EmailRe);
    }
    for (const rep of PREVIEW_AUDIT_REPORTS) {
      expect(rep.origin).toMatch(rfc2606OriginRe);
    }

    const csv = buildAuditReportsCsv();
    const lines = csv.split("\n");
    expect(lines[0]).toBe("id,title,origin,findings,broken,missingAlt,pages,createdAt");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain(
      "rep-2026-12-18,Audit https://northridge-dental.example 2026-12-18,https://northridge-dental.example,9,2,4,48,2026-12-18T14:30:00.000Z",
    );

    const hardened = buildAuditReportsCsv([
      {
        id: "=1+1",
        title: ' +CMD|"calc",quote',
        origin: "-https://northridge-dental.example",
        findings: 1,
        broken: 0,
        missingAlt: 0,
        pages: 1,
        createdAt: "@2026-12-19",
      },
    ]);
    expect(hardened).toContain("'=1+1");
    expect(hardened).toContain("\"' +CMD|\"\"calc\"\",quote\"");
    expect(hardened).toContain("'-https://northridge-dental.example");
    expect(hardened).toContain("'@2026-12-19");
  });

  test("contains zero Convex/Clerk/Stripe runtime imports, zero network calls, zero XSS sinks, explicit px typography, and zero leaked prices/WRR/compliance claims/client names", () => {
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

    const fixtureText = JSON.stringify({
      CRM_PREVIEW_TAB_SPECS,
      SOCIAL_PREVIEW_TAB_SPECS,
      WORKFLOW_SAMPLE_CLIENT,
      PREVIEW_AGENCY_DEALS,
      PREVIEW_CLIENT_TASKS,
      PREVIEW_CLIENT_THREADS,
      PREVIEW_SOCIAL_POSTS,
      PREVIEW_AUDIT_REPORTS,
    });
    for (const amt of fixtureText.match(dollarRe) ?? []) {
      expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(fixtureText)).toBe(false);
    expect(internalRevenueLeakRe.test(fixtureText)).toBe(false);
    expect(excludedClientNamesRe.test(fixtureText)).toBe(false);
    expect(unshippedCertRe.test(fixtureText)).toBe(false);

    for (const relPath of [
      "../src/lib/workflow-previews.ts",
      "../src/components/marketing/workflow-preview-widget.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertRe.test(src)).toBe(false);
      expect(src).not.toMatch(/from\s+["']@clerk\//);
      expect(src).not.toMatch(/from\s+["']convex\//);
      expect(src).not.toMatch(/convex\/_generated/);
      expect(src).not.toMatch(/from\s+["']stripe["']/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toContain("innerHTML");
      expect(src).not.toContain('inert=""');
    }

    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/workflow-preview-widget.tsx", import.meta.url),
      "utf8",
    );
    expect(widgetSrc).toContain('id="crm-preview"');
    expect(widgetSrc).toContain('id="social-preview"');
    expect(widgetSrc).toContain('role="tablist"');
    expect(widgetSrc).toContain('role="tab"');
    expect(widgetSrc).toContain('role="tabpanel"');
    expect(widgetSrc).toContain("inert={activeTab !==");
    expect(widgetSrc).toContain('to="/compare"');
    expect(widgetSrc).toContain('hash="roi-worksheet"');
    expect(widgetSrc).toContain("Benchmark your stack ROI");
    expect(widgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
  });
});
