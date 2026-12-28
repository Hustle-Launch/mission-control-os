/**
 * Pure, deterministic, zero-PII partner-ready Markdown brief formatter shared across
 * all 6 interactive workflow preview widgets:
 *   - `#crawl-preview` (`/use-cases/local-seo-audits`)
 *   - `#portal-preview` (`/use-cases/agency-client-portal`)
 *   - `#crm-preview` (`/use-cases/dual-agency-and-client-crm`)
 *   - `#social-preview` (`/use-cases/social-approvals-and-reporting`)
 *   - `#aeo-preview` (`/use-cases/aeo-and-ai-search-audits`)
 *   - `#surfaces-preview` (`/use-cases/multi-surface-agency-operations`)
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable.
 * - Zero network calls, zero PII, zero invented competitor dollars, zero free-text interpolation.
 * - Re-validates every input fail-closed against closed allowlists and canonical `PLANS`.
 */

import {
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  type PlanId,
} from "../../convex/lib/plans";
import { ESTIMATOR_SALES_EMAIL } from "./plan-estimator";
import {
  doesFindingMatchFilter,
  normalizePortalPreviewTab,
  normalizePreviewSeverityFilter,
  PORTAL_PREVIEW_TAB_SPECS,
  PREVIEW_AEO_CHECKS,
  PREVIEW_CRAWL_DIFF_METRICS,
  PREVIEW_PORTAL_GRANTS,
  PREVIEW_SAMPLE_CLIENT,
  PREVIEW_SHARED_FINDINGS,
  type PortalPreviewTabId,
  type PreviewSeverityFilterId,
} from "./portal-crawl-preview";
import {
  CRM_INBOX_CHANNELS,
  CRM_PIPELINE_STAGES,
  CRM_PREVIEW_TAB_SPECS,
  doesSocialPostMatchHorizon,
  doesTaskMatchLens,
  getAgencyPipelineStageCounts,
  isSocialLookaheadWeeks,
  normalizeCrmPreviewTab,
  normalizeCrmTaskLens,
  normalizeSocialLookaheadWeeks,
  normalizeSocialPreviewTab,
  PREVIEW_AUDIT_REPORTS,
  PREVIEW_CLIENT_THREADS,
  resolveAgencyDeals,
  resolveClientPreviewTasks,
  resolveSocialPreviewPosts,
  SOCIAL_PREVIEW_TAB_SPECS,
  WORKFLOW_SAMPLE_CLIENT,
  type CrmPreviewTabId,
  type CrmTaskLensId,
  type SocialLookaheadWeeks,
  type SocialPreviewTabId,
} from "./workflow-previews";
import {
  AEO_PREVIEW_TAB_SPECS,
  AEO_SAMPLE_SITE,
  COCKPIT_MODULES_LIST,
  COCKPIT_ROLE_PERMISSIONS,
  doesAeoSignalMatchCategory,
  isPermissionAllowedForRole,
  MC_AGENT_SURFACE_SUBCOMMANDS,
  normalizeAeoCrawlMode,
  normalizeAeoPreviewTab,
  normalizeAeoSignalCategory,
  normalizeSurfaceRoleLens,
  normalizeSurfacesPreviewTab,
  PORTAL_BOUNDARY_ROWS,
  PREVIEW_AEO_SIGNAL_ROWS,
  resolveAeoFixNextQueue,
  SAMPLE_WEBHOOK_TARGET,
  SURFACES_PREVIEW_TAB_SPECS,
  WEBHOOK_GUARDRAILS,
  type AeoCrawlModeId,
  type AeoPreviewTabId,
  type AeoSignalCategoryId,
  type SurfaceRoleLensId,
  type SurfacesPreviewTabId,
} from "./aeo-surfaces-previews";

export const WORKFLOW_PREVIEW_EXPORT_IDS = [
  "crawl-preview",
  "portal-preview",
  "crm-preview",
  "social-preview",
  "aeo-preview",
  "surfaces-preview",
] as const;

export type WorkflowPreviewExportId = (typeof WORKFLOW_PREVIEW_EXPORT_IDS)[number];

const WORKFLOW_PREVIEW_EXPORT_ID_SET: ReadonlySet<string> = new Set(WORKFLOW_PREVIEW_EXPORT_IDS);

export const DEFAULT_WORKFLOW_PREVIEW_EXPORT_ID: WorkflowPreviewExportId = "crawl-preview";

export type CrawlOrPortalPreviewExportInput = {
  readonly kind: "crawl-preview" | "portal-preview";
  readonly activeTab?: PortalPreviewTabId | unknown;
  readonly severityFilter?: PreviewSeverityFilterId | unknown;
  readonly planId?: PlanId | unknown;
};

export type CrmPreviewExportInput = {
  readonly kind: "crm-preview";
  readonly activeTab?: CrmPreviewTabId | unknown;
  readonly wonConverted?: boolean | unknown;
  readonly taskLens?: CrmTaskLensId | unknown;
  readonly taskPromoted?: boolean | unknown;
  readonly planId?: PlanId | unknown;
};

export type SocialPreviewExportInput = {
  readonly kind: "social-preview";
  readonly activeTab?: SocialPreviewTabId | unknown;
  readonly horizonWeeks?: SocialLookaheadWeeks | unknown;
  readonly disapprovedToggle?: boolean | unknown;
  readonly recycledToggle?: boolean | unknown;
  readonly planId?: PlanId | unknown;
};

export type AeoPreviewExportInput = {
  readonly kind: "aeo-preview";
  readonly activeTab?: AeoPreviewTabId | unknown;
  readonly crawlMode?: AeoCrawlModeId | unknown;
  readonly category?: AeoSignalCategoryId | unknown;
  readonly taskPromoted?: boolean | unknown;
  readonly schemaShared?: boolean | unknown;
  readonly planId?: PlanId | unknown;
};

export type SurfacesPreviewExportInput = {
  readonly kind: "surfaces-preview";
  readonly activeTab?: SurfacesPreviewTabId | unknown;
  readonly roleLens?: SurfaceRoleLensId | unknown;
  readonly planId?: PlanId | unknown;
};

export type WorkflowPreviewExportInput =
  | CrawlOrPortalPreviewExportInput
  | CrmPreviewExportInput
  | SocialPreviewExportInput
  | AeoPreviewExportInput
  | SurfacesPreviewExportInput;

const SEVERITY_FILTER_LABELS: Record<PreviewSeverityFilterId, string> = {
  all: "All (4)",
  high: "High severity",
  medium: "Medium severity",
  aeo: "AEO / Schema",
};

const CRM_LENS_LABELS: Record<CrmTaskLensId, string> = {
  all: "All (4)",
  crm_nurture: "CRM nurture",
  delivery: "Client PM delivery",
};

const AEO_MODE_LABELS: Record<AeoCrawlModeId, string> = {
  http_only: "Raw HTTP (non-JS bots)",
  cwv: "Playwright Rendered + CWV",
};

const AEO_CATEGORY_LABELS: Record<AeoSignalCategoryId, string> = {
  all: "All (5)",
  entity: "Entity & Schema",
  semantics: "Headings & Copy",
  crawl_cwv: "Indexation & CWV",
};

const ROLE_LENS_LABELS: Record<SurfaceRoleLensId, string> = {
  admin: "Clerk Admin (org:admin)",
  member: "Clerk Member (org:member)",
};

const CANONICAL_WORKFLOW_META: Record<
  WorkflowPreviewExportId,
  { readonly title: string; readonly routeUrl: string }
> = {
  "crawl-preview": {
    title: "Local Technical SEO Crawl & AEO Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/local-seo-audits#crawl-preview",
  },
  "portal-preview": {
    title: "Isolated Agency Client Portal Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/agency-client-portal#portal-preview",
  },
  "crm-preview": {
    title: "Partitioned Dual Agency & Client CRM Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/dual-agency-and-client-crm#crm-preview",
  },
  "social-preview": {
    title: "Social Approvals & Audit Reporting Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/social-approvals-and-reporting#social-preview",
  },
  "aeo-preview": {
    title: "AEO & AI-Search Audit Readiness Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits#aeo-preview",
  },
  "surfaces-preview": {
    title: "Multi-Surface Agency Operations Preview",
    routeUrl: "https://mc.hustlelaunch.com/use-cases/multi-surface-agency-operations#surfaces-preview",
  },
};

/** Prototype-safe membership check against the closed 6-widget export allowlist. */
export function isWorkflowPreviewExportId(value: unknown): value is WorkflowPreviewExportId {
  return typeof value === "string" && WORKFLOW_PREVIEW_EXPORT_ID_SET.has(value);
}

/** Normalize an arbitrary preview widget ID fail-closed to `"crawl-preview"`. */
export function normalizeWorkflowPreviewExportId(raw: unknown): WorkflowPreviewExportId {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (isWorkflowPreviewExportId(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_WORKFLOW_PREVIEW_EXPORT_ID;
}

/**
 * Hardened Markdown text sanitizer:
 * - Normalizes arrows and known fixture HTML/comparison literals cleanly before fallback escaping.
 * - Strips ASCII control characters plus Unicode line separators and bidi override characters.
 * - Neutralizes any remaining `<`/`>` and breaks `[text](url)` Markdown link injection.
 */
export function sanitizeWorkflowPreviewMarkdownText(raw: string): string {
  return raw
    .replaceAll("->", "→")
    .replace(/<title>/gi, "title tag")
    .replace(/<meta\s+name="description">/gi, "meta description tag")
    .replace(/<(?=\s*\d)/g, "under ")
    .replace(/>(?=\s*\d)/g, "over ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .replace(/\]\s*\(/g, "] (")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function readSafeOwnProp(obj: unknown, key: string): unknown {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    return undefined;
  }
  try {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return undefined;
    }
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function parseStrictSocialHorizon(raw: unknown): SocialLookaheadWeeks {
  if (typeof raw === "number") {
    return isSocialLookaheadWeeks(raw) ? raw : 4;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^(?:1|4|12)$/.test(trimmed)) {
      return normalizeSocialLookaheadWeeks(trimmed);
    }
  }
  return 4;
}

function appendPlanAndLinksFooter(
  lines: string[],
  planId: PlanId,
  canonicalUrl: string,
): void {
  const selectedPlan = PLANS[planId];

  lines.push(
    "",
    "### Selected Flat Agency Tier & Platform Economics",
    `- Selected tier: ${sanitizeWorkflowPreviewMarkdownText(selectedPlan.label)} — $${selectedPlan.priceMonthly}/mo (up to ${selectedPlan.seats} Clerk-synced agency staff seats)`,
    "- External Client Portal logins (/portal): Unlimited external client stakeholders at $0/mo extra — isolated outside Clerk staff seats via Admin-managed Convex email grants.",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees (runs on agency hardware with Playwright CWV sampling or automatic HTTP fallback; raw HTML stays local).",
    "- Included modules on every flat tier: Local crawler, Dual Agency & Client CRM, delivery projects & tasks, 1–12 week social approval calendar, saved audit reports with CSV export, automations, and /portal.",
    "",
    "### Published Mission Control OS Flat Monthly Plans",
  );

  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    lines.push(
      `- ${sanitizeWorkflowPreviewMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeWorkflowPreviewMarkdownText(plan.summary)})`,
    );
  }

  lines.push(
    `- Interactive workflow preview: ${canonicalUrl}`,
    "- Benchmark your full stack ROI: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- Explore free without a credit card: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );
}

/**
 * Pure, deterministic, zero-PII partner-ready Markdown brief generator for all 6
 * interactive workflow preview widgets.
 *
 * Accepts untrusted/partial input safely: validates every enum fail-closed against its
 * closed allowlist, ignores forged derived values, never throws on hostile objects or
 * throwing getters, and emits strictly verified product capabilities + live `PLANS`.
 */
export function formatWorkflowPreviewMarkdown(input?: WorkflowPreviewExportInput | unknown): string {
  const kind = normalizeWorkflowPreviewExportId(readSafeOwnProp(input, "kind"));
  const planId: PlanId = normalizePlanIntent(readSafeOwnProp(input, "planId")) ?? "pro";
  const meta = CANONICAL_WORKFLOW_META[kind];

  const lines: string[] = [
    `## Mission Control OS — ${sanitizeWorkflowPreviewMarkdownText(meta.title)} Brief`,
    "",
    "> Generated client-side from the interactive Mission Control OS preview using synthetic RFC-2606 .example sample fixtures (Northridge Dental Group / *.example — zero PII, zero outbound network requests, grounded strictly in verified shipped capabilities and live flat-tier pricing).",
    "",
    "### Active Preview Scenario",
  ];

  if (kind === "crawl-preview" || kind === "portal-preview") {
    const defaultTab: PortalPreviewTabId =
      kind === "crawl-preview" ? "crawl_diff_aeo" : "shared_findings";
    const activeTab = normalizePortalPreviewTab(readSafeOwnProp(input, "activeTab"), defaultTab);
    const severityFilter = normalizePreviewSeverityFilter(readSafeOwnProp(input, "severityFilter"));
    const tabSpec = PORTAL_PREVIEW_TAB_SPECS.find((t) => t.id === activeTab)!;

    lines.push(
      `- Preview surface: ${sanitizeWorkflowPreviewMarkdownText(tabSpec.tabLabel)} (${sanitizeWorkflowPreviewMarkdownText(tabSpec.panelHeading)})`,
      `- Synthetic RFC-2606 sample site: ${sanitizeWorkflowPreviewMarkdownText(PREVIEW_SAMPLE_CLIENT.clientName)} (${sanitizeWorkflowPreviewMarkdownText(PREVIEW_SAMPLE_CLIENT.locationName)}) — ${PREVIEW_SAMPLE_CLIENT.origin}`,
      `- Local crawler mode: ${sanitizeWorkflowPreviewMarkdownText(PREVIEW_SAMPLE_CLIENT.crawlMode)} with \`${PREVIEW_SAMPLE_CLIENT.maxPagesFlag}\` ($0 per-page fees)`,
    );

    if (activeTab === "shared_findings") {
      const matching = PREVIEW_SHARED_FINDINGS.filter((row) =>
        doesFindingMatchFilter(row, severityFilter),
      );
      lines.push(
        `- Active severity/category filter: ${sanitizeWorkflowPreviewMarkdownText(SEVERITY_FILTER_LABELS[severityFilter])} (${matching.length} of ${PREVIEW_SHARED_FINDINGS.length} shared sample findings highlighted)`,
        "",
        `### Highlighted Shared /portal Findings (${matching.length} of ${PREVIEW_SHARED_FINDINGS.length})`,
      );
      for (const row of matching) {
        lines.push(
          `- \`${row.type}\` (${row.severity} · ${row.status.replace("_", " ")}) at ${row.url} — ${sanitizeWorkflowPreviewMarkdownText(row.note)}`,
        );
      }
    } else if (activeTab === "crawl_diff_aeo") {
      lines.push(
        `- Run comparison: ${sanitizeWorkflowPreviewMarkdownText(PREVIEW_SAMPLE_CLIENT.runComparisonLabel)}`,
        "",
        "### Local Crawl Health Diff Metrics (/app/audit)",
      );
      for (const metric of PREVIEW_CRAWL_DIFF_METRICS) {
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(metric.label)}: ${sanitizeWorkflowPreviewMarkdownText(metric.current)} (${sanitizeWorkflowPreviewMarkdownText(metric.delta)})`,
        );
      }
      lines.push("", "### Verified Local mc-agent AEO & CWV Checks");
      for (const check of PREVIEW_AEO_CHECKS) {
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(check.signal)} [${check.state}]: ${sanitizeWorkflowPreviewMarkdownText(check.detail)}`,
        );
      }
    } else {
      lines.push(
        "- Portal seat impact: 0 Clerk staff seats used ($0/mo extra for external stakeholders)",
        "- Export format: Formula-safe RFC-4180 `portal-shared-findings.csv` (4 columns: `type,severity,status,url`)",
        "",
        `### Synthetic Client Portal Email Grants (${PREVIEW_PORTAL_GRANTS.length} stakeholders · $0 extra)`,
      );
      for (const grant of PREVIEW_PORTAL_GRANTS) {
        lines.push(
          `- ${grant.email} (${grant.role} · ${grant.claimStatus}) — ${sanitizeWorkflowPreviewMarkdownText(grant.scopeLabel)}`,
        );
      }
    }
  } else if (kind === "crm-preview") {
    const activeTab = normalizeCrmPreviewTab(readSafeOwnProp(input, "activeTab"), "agency_crm");
    const wonConverted = readSafeOwnProp(input, "wonConverted") === true;
    const taskLens = normalizeCrmTaskLens(readSafeOwnProp(input, "taskLens"));
    const taskPromoted = readSafeOwnProp(input, "taskPromoted") === true;
    const tabSpec = CRM_PREVIEW_TAB_SPECS.find((t) => t.id === activeTab)!;

    lines.push(
      `- Active CRM workspace view: ${sanitizeWorkflowPreviewMarkdownText(tabSpec.tabLabel)} (${sanitizeWorkflowPreviewMarkdownText(tabSpec.panelHeading)})`,
      `- Partitioned sample tenants: ${sanitizeWorkflowPreviewMarkdownText(WORKFLOW_SAMPLE_CLIENT.agencyName)} ↔ ${sanitizeWorkflowPreviewMarkdownText(WORKFLOW_SAMPLE_CLIENT.clientName)} (${WORKFLOW_SAMPLE_CLIENT.origin})`,
      `- Supported workspace-scoped inbox channels: ${CRM_INBOX_CHANNELS.join(", ")}`,
    );

    if (activeTab === "agency_crm") {
      const deals = resolveAgencyDeals(wonConverted);
      const counts = getAgencyPipelineStageCounts(wonConverted);
      const stageSummary = CRM_PIPELINE_STAGES.map((stage) => `${stage}: ${counts[stage]}`).join(
        " · ",
      );
      lines.push(
        `- 5-stage pipeline counts: ${stageSummary}`,
        `- Won-deal to Client conversion state: ${
          wonConverted
            ? "Cedar Peak Plumbing marked won — auto-provisioned isolated Client record and Client CRM workspace (kind: \"client\")"
            : "Cedar Peak Plumbing in negotiation — ready for 1-step won-deal conversion into an isolated Client workspace"
        }`,
        "",
        `### Sample Agency CRM Deals (${deals.length})`,
      );
      for (const deal of deals) {
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(deal.name)} [${deal.stage} · ${deal.channel}] (${deal.domain}) — ${sanitizeWorkflowPreviewMarkdownText(deal.scopeLabel)}`,
        );
      }
    } else {
      const tasks = resolveClientPreviewTasks(taskPromoted);
      const matchingTasks = tasks.filter((t) => doesTaskMatchLens(t, taskLens));
      lines.push(
        `- Active task lens: ${sanitizeWorkflowPreviewMarkdownText(CRM_LENS_LABELS[taskLens])} (${matchingTasks.length} of ${tasks.length} tasks highlighted)`,
        `- Nurture-to-project promotion: ${
          taskPromoted
            ? `Promoted nurture item into ${sanitizeWorkflowPreviewMarkdownText(WORKFLOW_SAMPLE_CLIENT.projectName)} via tasks.promoteToProject`
            : "Sample nurture item queued in Client CRM nurture (ready to promote into delivery project)"
        }`,
        `- Isolated Client CRM inbox threads previewed: ${PREVIEW_CLIENT_THREADS.length} (${PREVIEW_CLIENT_THREADS.map((t) => `${t.direction} ${t.channel}`).join(", ")})`,
        "",
        `### Highlighted Client Tasks (${matchingTasks.length} of ${tasks.length})`,
      );
      for (const task of matchingTasks) {
        lines.push(
          `- [${task.flag} · ${task.status.replace("_", " ")}] ${sanitizeWorkflowPreviewMarkdownText(task.title)} (${sanitizeWorkflowPreviewMarkdownText(task.projectLabel)})`,
        );
      }
    }
  } else if (kind === "social-preview") {
    const activeTab = normalizeSocialPreviewTab(
      readSafeOwnProp(input, "activeTab"),
      "social_calendar",
    );
    const horizonWeeks = parseStrictSocialHorizon(readSafeOwnProp(input, "horizonWeeks"));
    const disapprovedToggle = readSafeOwnProp(input, "disapprovedToggle") === true;
    const recycledToggle = readSafeOwnProp(input, "recycledToggle") === true;
    const tabSpec = SOCIAL_PREVIEW_TAB_SPECS.find((t) => t.id === activeTab)!;

    lines.push(
      `- Active preview view: ${sanitizeWorkflowPreviewMarkdownText(tabSpec.tabLabel)} (${sanitizeWorkflowPreviewMarkdownText(tabSpec.panelHeading)})`,
      `- Synthetic RFC-2606 sample client: ${sanitizeWorkflowPreviewMarkdownText(WORKFLOW_SAMPLE_CLIENT.clientName)} (${WORKFLOW_SAMPLE_CLIENT.origin})`,
    );

    if (activeTab === "social_calendar") {
      const posts = resolveSocialPreviewPosts({ disapprovedToggle, recycledToggle });
      const matchingPosts = posts.filter((p) => doesSocialPostMatchHorizon(p, horizonWeeks));
      const weekLabel = horizonWeeks === 1 ? "1 week" : `${horizonWeeks} weeks`;
      lines.push(
        `- Look-ahead calendar window: ${weekLabel} (${matchingPosts.length} of ${posts.length} posts in horizon)`,
        `- Approval & recycle state: Google Business Profile post ${
          disapprovedToggle ? "disapproved with edit note" : "default-approved"
        }; Instagram educational post ${
          recycledToggle ? "recycled +14d into approved slot" : "scheduled without +14d recycle"
        }`,
        "- Honest scope boundary: Internal agency look-ahead social approval calendar with Connected Accounts external ID tracking (not native OAuth social network API auto-publishing).",
        "",
        `### Scheduled Posts in ${weekLabel} Horizon (${matchingPosts.length} of ${posts.length})`,
      );
      for (const post of matchingPosts) {
        const noteSuffix = post.editNotes
          ? ` — Note: ${sanitizeWorkflowPreviewMarkdownText(post.editNotes)}`
          : "";
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(post.channelLabel)} (${post.category} · ${sanitizeWorkflowPreviewMarkdownText(post.scheduleLabel)}) [${post.status}]: ${sanitizeWorkflowPreviewMarkdownText(post.body)}${noteSuffix}`,
        );
      }
    } else {
      lines.push(
        `- Immutable saved audit snapshots previewed: ${PREVIEW_AUDIT_REPORTS.length} runs archived in /app/reports`,
        "- Export format: Formula-safe RFC-4180 `audit-reports.csv` (8 columns: `id,title,origin,findings,broken,missingAlt,pages,createdAt`)",
        "",
        "### Saved Audit Report Snapshots (/app/reports)",
      );
      for (const rep of PREVIEW_AUDIT_REPORTS) {
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(rep.title)}: ${rep.findings} findings (${rep.broken} broken, ${rep.missingAlt} missing alt, ${rep.pages} pages, ${rep.duplicatePercent}% dup)`,
        );
      }
    }
  } else if (kind === "aeo-preview") {
    const activeTab = normalizeAeoPreviewTab(readSafeOwnProp(input, "activeTab"), "aeo_signals");
    const crawlMode = normalizeAeoCrawlMode(readSafeOwnProp(input, "crawlMode"), "cwv");
    const category = normalizeAeoSignalCategory(readSafeOwnProp(input, "category"));
    const taskPromoted = readSafeOwnProp(input, "taskPromoted") === true;
    const schemaShared = readSafeOwnProp(input, "schemaShared") === true;
    const tabSpec = AEO_PREVIEW_TAB_SPECS.find((t) => t.id === activeTab)!;

    lines.push(
      `- Active preview view: ${sanitizeWorkflowPreviewMarkdownText(tabSpec.tabLabel)} (${sanitizeWorkflowPreviewMarkdownText(tabSpec.panelHeading)})`,
      `- Synthetic RFC-2606 sample site: ${sanitizeWorkflowPreviewMarkdownText(AEO_SAMPLE_SITE.clientName)} (${sanitizeWorkflowPreviewMarkdownText(AEO_SAMPLE_SITE.locationName)}) — ${AEO_SAMPLE_SITE.origin} (${AEO_SAMPLE_SITE.pagesCrawled} pages, \`${AEO_SAMPLE_SITE.cliFlagHint}\`, $0 per-page fees)`,
    );

    if (activeTab === "aeo_signals") {
      const matchingSignals = PREVIEW_AEO_SIGNAL_ROWS.filter((row) =>
        doesAeoSignalMatchCategory(row, category),
      );
      lines.push(
        `- Selected local crawl mode: ${sanitizeWorkflowPreviewMarkdownText(AEO_MODE_LABELS[crawlMode])}`,
        `- Active signal category filter: ${sanitizeWorkflowPreviewMarkdownText(AEO_CATEGORY_LABELS[category])} (${matchingSignals.length} of ${PREVIEW_AEO_SIGNAL_ROWS.length} shipped checks highlighted)`,
        "",
        `### Highlighted Shipped AEO Signal Checks (${matchingSignals.length} of ${PREVIEW_AEO_SIGNAL_ROWS.length})`,
      );
      for (const row of matchingSignals) {
        const stateLabel = crawlMode === "http_only" ? row.httpOnlyState : row.cwvState;
        const detail = crawlMode === "http_only" ? row.httpOnlyDetail : row.cwvDetail;
        lines.push(
          `- ${sanitizeWorkflowPreviewMarkdownText(row.title)} (\`${row.primaryType}\` · ${stateLabel}): ${sanitizeWorkflowPreviewMarkdownText(detail)}`,
        );
      }
    } else {
      const queue = resolveAeoFixNextQueue({ taskPromoted, schemaShared });
      const sharedCount = queue.filter((item) => item.sharedToPortal).length;
      lines.push(
        `- Prioritization formula: deterministic TYPE_WEIGHT * log2(count + 1) across ${queue.length} clusters`,
        `- Delivery task promotion: canonical_off_origin ${
          taskPromoted ? "promoted to delivery task in /app/tasks" : "not yet promoted"
        }`,
        `- Client Portal sharing: ${sharedCount} of ${queue.length} clusters shared to /portal ($0 extra stakeholder seats); missing_structured_data ${
          schemaShared ? "shared to /portal" : "kept agency-private"
        }`,
        "- Honest scope boundary: Audits on-site crawlability and structured-data presence — does not track live ChatGPT or Perplexity citation share.",
        "",
        "### Prioritized Fix Next Queue (/app/audit)",
      );
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i]!;
        const flags: string[] = [item.sharedToPortal ? "Shared in /portal" : "Agency-private"];
        if (item.promotedToTask) flags.push("Promoted to /app/tasks");
        lines.push(
          `- #${i + 1} \`${item.type}\` (score ${item.roundedScore} · ${item.count}x · ${flags.join(", ")}) — ${sanitizeWorkflowPreviewMarkdownText(item.summary)}`,
        );
      }
    }
  } else {
    // kind === "surfaces-preview"
    const activeTab = normalizeSurfacesPreviewTab(
      readSafeOwnProp(input, "activeTab"),
      "web_cockpit",
    );
    const roleLens = normalizeSurfaceRoleLens(readSafeOwnProp(input, "roleLens"));
    const tabSpec = SURFACES_PREVIEW_TAB_SPECS.find((t) => t.id === activeTab)!;

    lines.push(
      `- Active operations surface: ${sanitizeWorkflowPreviewMarkdownText(tabSpec.tabLabel)} (${sanitizeWorkflowPreviewMarkdownText(tabSpec.audienceBadge)})`,
      `- Synthetic RFC-2606 tenant context: 1 Agency Tenant · ${sanitizeWorkflowPreviewMarkdownText(AEO_SAMPLE_SITE.clientName)} (${AEO_SAMPLE_SITE.origin})`,
    );

    if (activeTab === "web_cockpit") {
      const allowedCount = COCKPIT_ROLE_PERMISSIONS.filter((row) =>
        isPermissionAllowedForRole(row, roleLens),
      ).length;
      lines.push(
        `- Inspected Clerk RBAC lens: ${sanitizeWorkflowPreviewMarkdownText(ROLE_LENS_LABELS[roleLens])} (${allowedCount} of ${COCKPIT_ROLE_PERMISSIONS.length} capability groups allowed)`,
        `- Integrated cockpit modules: ${COCKPIT_MODULES_LIST.length} modules with ⌘K live search palette`,
        "",
        `### Clerk Organization RBAC Matrix (${sanitizeWorkflowPreviewMarkdownText(ROLE_LENS_LABELS[roleLens])})`,
      );
      for (const perm of COCKPIT_ROLE_PERMISSIONS) {
        const allowed = isPermissionAllowedForRole(perm, roleLens);
        lines.push(
          `- [${allowed ? "Allowed" : "Admin only"}] ${sanitizeWorkflowPreviewMarkdownText(perm.capability)} (\`${sanitizeWorkflowPreviewMarkdownText(perm.route)}\`)`,
        );
      }
    } else if (activeTab === "client_portal") {
      const clientVisible = PORTAL_BOUNDARY_ROWS.filter((r) => r.visibility === "Client-visible").length;
      const agencyPrivate = PORTAL_BOUNDARY_ROWS.length - clientVisible;
      lines.push(
        `- Isolation boundary: ${clientVisible} Client-visible surfaces vs ${agencyPrivate} Agency-private surfaces (verified email claim binding, $0 extra stakeholder seats)`,
        "",
        "### Client Portal Isolation Boundaries (/portal)",
      );
      for (const row of PORTAL_BOUNDARY_ROWS) {
        lines.push(
          `- [${row.visibility}] ${sanitizeWorkflowPreviewMarkdownText(row.record)} — ${sanitizeWorkflowPreviewMarkdownText(row.detail)}`,
        );
      }
    } else if (activeTab === "mc_agent") {
      lines.push(
        `- Shipped local Rust CLI subcommands: ${MC_AGENT_SURFACE_SUBCOMMANDS.length} (${MC_AGENT_SURFACE_SUBCOMMANDS.map((c) => c.subcommand).join(", ")})`,
        "- Companion & installers: 0600 config.json credentials, Electron companion (contextIsolation: true, nodeIntegration: false, OS safeStorage), macOS/Linux install.sh and Windows install-user-task.ps1. Web Cockpit and /portal run in mobile browsers today (native mobile shells are not store releases yet).",
        "",
        "### Local Rust mc-agent Subcommands",
      );
      for (const cmd of MC_AGENT_SURFACE_SUBCOMMANDS) {
        lines.push(
          `- \`mc-agent ${cmd.subcommand}\` — ${sanitizeWorkflowPreviewMarkdownText(cmd.role)}`,
        );
      }
    } else {
      lines.push(
        `- Synthetic RFC-2606 outbound webhook target: POST ${SAMPLE_WEBHOOK_TARGET}`,
        "- Formula-safe RFC-4180 CSV exports: 8-column `audit-reports.csv` (/app/reports) and 4-column `portal-shared-findings.csv` (/portal)",
        "",
        "### Verified Outbound Webhook Guardrails (Admin-Only SSRF Defense)",
      );
      for (const rule of WEBHOOK_GUARDRAILS) {
        lines.push(`- ${sanitizeWorkflowPreviewMarkdownText(rule)}`);
      }
    }
  }

  appendPlanAndLinksFooter(lines, planId, meta.routeUrl);
  return lines.join("\n");
}
