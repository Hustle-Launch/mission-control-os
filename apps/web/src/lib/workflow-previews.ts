/**
 * Pure client-side interactive fixtures & state helpers for the Dual CRM (`#crm-preview`)
 * and Social Approvals & Reporting (`#social-preview`) preview widgets.
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Zero network calls, zero PII, zero fabricated dollar values — strictly RFC-2606 `.example` data.
 * - Modeled faithfully after shipped `convex/crm.ts`, `convex/pipeline.ts`, `convex/tasks.ts`,
 *   `convex/social.ts`, `convex/reports.ts`, and `apps/web/src/routes/app/reports.tsx`.
 */

import { PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";
import { buildCsv } from "./export-csv";

export const CRM_PREVIEW_TABS = ["agency_crm", "client_crm"] as const;
export type CrmPreviewTabId = (typeof CRM_PREVIEW_TABS)[number];
const CRM_PREVIEW_TAB_SET: ReadonlySet<string> = new Set(CRM_PREVIEW_TABS);

export const CRM_TASK_LENSES = ["all", "crm_nurture", "delivery"] as const;
export type CrmTaskLensId = (typeof CRM_TASK_LENSES)[number];
const CRM_TASK_LENS_SET: ReadonlySet<string> = new Set(CRM_TASK_LENSES);

export const CRM_PIPELINE_STAGES = [
  "qualified",
  "proposal",
  "negotiation",
  "won",
  "lost",
] as const;
export type CrmPipelineStage = (typeof CRM_PIPELINE_STAGES)[number];

export const CRM_INBOX_CHANNELS = [
  "email",
  "sms",
  "social_dm",
  "web_form",
  "live_chat",
] as const;
export type CrmInboxChannel = (typeof CRM_INBOX_CHANNELS)[number];

export const SOCIAL_PREVIEW_TABS = ["social_calendar", "audit_reports_csv"] as const;
export type SocialPreviewTabId = (typeof SOCIAL_PREVIEW_TABS)[number];
const SOCIAL_PREVIEW_TAB_SET: ReadonlySet<string> = new Set(SOCIAL_PREVIEW_TABS);

export const SOCIAL_LOOKAHEAD_WEEKS = [1, 4, 12] as const;
export type SocialLookaheadWeeks = (typeof SOCIAL_LOOKAHEAD_WEEKS)[number];
const SOCIAL_LOOKAHEAD_SET: ReadonlySet<number> = new Set(SOCIAL_LOOKAHEAD_WEEKS);

export type CrmPreviewTabSpec = {
  readonly id: CrmPreviewTabId;
  readonly tabLabel: string;
  readonly panelHeading: string;
  readonly panelSummary: string;
};

export const CRM_PREVIEW_TAB_SPECS: ReadonlyArray<CrmPreviewTabSpec> = [
  {
    id: "agency_crm",
    tabLabel: "Agency CRM",
    panelHeading: "Agency Sales CRM & 5-Stage Pipeline (kind: \"agency\")",
    panelSummary:
      "Track prospective agency deals separately from client accounts. Moving an agency deal to won automatically creates a delivery Client record and isolated Client CRM workspace.",
  },
  {
    id: "client_crm",
    tabLabel: "Client CRM",
    panelHeading: "Isolated Client CRM & Delivery Tasks (kind: \"client\")",
    panelSummary:
      "Each client operates inside its own workspace-scoped contacts, 5-channel conversations, and tasks — switch between All, CRM nurture, and Client PM lenses or promote nurture items into a project.",
  },
];

export type SocialPreviewTabSpec = {
  readonly id: SocialPreviewTabId;
  readonly tabLabel: string;
  readonly panelHeading: string;
  readonly panelSummary: string;
};

export const SOCIAL_PREVIEW_TAB_SPECS: ReadonlyArray<SocialPreviewTabSpec> = [
  {
    id: "social_calendar",
    tabLabel: "Social Approvals",
    panelHeading: "Look-Ahead Social Approval Calendar (/app/social)",
    panelSummary:
      "Internal agency 1–12 week calendar where scheduled posts default to approved, support disapprove/re-approve with edit notes, and recycle +14 days cleanly.",
  },
  {
    id: "audit_reports_csv",
    tabLabel: "Snapshots & CSV",
    panelHeading: "Saved Audit Snapshots & CSV Export (/app/reports)",
    panelSummary:
      "Archive immutable point-in-time crawl summaries per client and export formula-safe RFC-4180 audit-reports.csv spreadsheets anytime.",
  },
];

export const WORKFLOW_SAMPLE_CLIENT = {
  clientName: "Northridge Dental Group",
  origin: "https://northridge-dental.example",
  projectName: "Q1 Local SEO Overhaul",
  agencyName: "Harborline Digital (Agency CRM)",
} as const;

export type PreviewAgencyDeal = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly contactEmail: string;
  readonly scopeLabel: string;
  readonly channel: CrmInboxChannel;
  readonly stage: CrmPipelineStage;
  readonly convertible: boolean;
};

export const PREVIEW_AGENCY_DEALS: ReadonlyArray<PreviewAgencyDeal> = [
  {
    id: "deal-01",
    name: "Cedar Peak Plumbing",
    domain: "https://cedarpeak-plumbing.example",
    contactEmail: "ops@cedarpeak-plumbing.example",
    scopeLabel: "Multi-location SEO + /portal · 3 sites",
    channel: "email",
    stage: "negotiation",
    convertible: true,
  },
  {
    id: "deal-02",
    name: "Harborview Orthodontics",
    domain: "https://harborview-ortho.example",
    contactEmail: "intake@harborview-ortho.example",
    scopeLabel: "Local SEO & AEO retainer · 2 sites",
    channel: "web_form",
    stage: "proposal",
    convertible: false,
  },
  {
    id: "deal-03",
    name: "Summit Solar Co",
    domain: "https://summit-solar.example",
    contactEmail: "growth@summit-solar.example",
    scopeLabel: "Technical crawl + delivery PM · 1 site",
    channel: "live_chat",
    stage: "qualified",
    convertible: false,
  },
];

export type PreviewClientTask = {
  readonly id: string;
  readonly title: string;
  readonly status: "todo" | "in_progress" | "blocked" | "done";
  readonly flag: "crm_nurture" | "delivery";
  readonly projectLabel: string;
  readonly promotable: boolean;
};

export const PREVIEW_CLIENT_TASKS: ReadonlyArray<PreviewClientTask> = [
  {
    id: "tsk-01",
    title: "Fix broken booking link on /services/implants",
    status: "in_progress",
    flag: "delivery",
    projectLabel: "Q1 Local SEO Overhaul",
    promotable: false,
  },
  {
    id: "tsk-02",
    title: "Confirm downtown location JSON-LD brief with clinic ops",
    status: "todo",
    flag: "crm_nurture",
    projectLabel: "Client CRM nurture",
    promotable: true,
  },
  {
    id: "tsk-03",
    title: "Share February crawl diff summary with clinic marketing",
    status: "todo",
    flag: "crm_nurture",
    projectLabel: "Client CRM nurture",
    promotable: false,
  },
  {
    id: "tsk-04",
    title: "Add descriptive alt text to /team staff portraits",
    status: "done",
    flag: "delivery",
    projectLabel: "Q1 Local SEO Overhaul",
    promotable: false,
  },
];

export type PreviewClientThread = {
  readonly id: string;
  readonly subject: string;
  readonly channel: CrmInboxChannel;
  readonly contactEmail: string;
  readonly direction: "inbound" | "outbound";
  readonly snippet: string;
};

export const PREVIEW_CLIENT_THREADS: ReadonlyArray<PreviewClientThread> = [
  {
    id: "thr-01",
    subject: "New patient consultation form inquiry",
    channel: "web_form",
    contactEmail: "intake@northridge-dental.example",
    direction: "inbound",
    snippet: "Website contact form captured in Northridge Dental's isolated Client CRM.",
  },
  {
    id: "thr-02",
    subject: "February technical audit findings ready in /portal",
    channel: "email",
    contactEmail: "ops@northridge-dental.example",
    direction: "outbound",
    snippet: "Shared 4 approved findings and health trends without exposing agency prospects.",
  },
];

export type PreviewSocialPost = {
  readonly id: string;
  readonly channel: "instagram" | "facebook" | "google_business" | "linkedin";
  readonly channelLabel: string;
  readonly category: "promo" | "edu" | "ugc" | "other";
  readonly scheduleLabel: string;
  readonly weekOffset: number;
  readonly status: "approved" | "scheduled" | "disapproved" | "published";
  readonly body: string;
  readonly editNotes?: string;
  readonly interactiveApprove?: boolean;
  readonly interactiveRecycle?: boolean;
};

export const PREVIEW_SOCIAL_POSTS: ReadonlyArray<PreviewSocialPost> = [
  {
    id: "soc-01",
    channel: "google_business",
    channelLabel: "Google Business Profile",
    category: "promo",
    scheduleLabel: "Week 1 · Tue 09:00",
    weekOffset: 1,
    status: "approved",
    body: "Same-week digital implant consultations now open at our Downtown Clinic.",
    interactiveApprove: true,
  },
  {
    id: "soc-02",
    channel: "instagram",
    channelLabel: "Instagram",
    category: "edu",
    scheduleLabel: "Week 2 · Thu 11:30",
    weekOffset: 2,
    status: "scheduled",
    body: "3 signs your family dental checkup is overdue — quick guide from Dr. Patel.",
    interactiveRecycle: true,
  },
  {
    id: "soc-03",
    channel: "facebook",
    channelLabel: "Facebook",
    category: "ugc",
    scheduleLabel: "Week 4 · Mon 14:00",
    weekOffset: 4,
    status: "disapproved",
    body: "Patient spotlight: five-star morning hygiene visit review.",
    editNotes: "Hold until photo release confirmation is uploaded.",
  },
  {
    id: "soc-04",
    channel: "linkedin",
    channelLabel: "LinkedIn",
    category: "other",
    scheduleLabel: "Week 8 · Wed 10:00",
    weekOffset: 8,
    status: "published",
    body: "Community dental health screening recap with local downtown partners.",
  },
];

export type PreviewAuditReportSnapshot = {
  readonly id: string;
  readonly title: string;
  readonly origin: string;
  readonly findings: number;
  readonly broken: number;
  readonly missingAlt: number;
  readonly pages: number;
  readonly duplicatePercent: number;
  readonly createdAt: string;
  readonly topTypes: ReadonlyArray<{ readonly type: string; readonly count: number }>;
};

/**
 * Matches `convex/reports.ts` & `apps/web/src/routes/app/reports.tsx` exact snapshot & CSV columns.
 */
export const PREVIEW_AUDIT_REPORTS: ReadonlyArray<PreviewAuditReportSnapshot> = [
  {
    id: "rep-2026-12-18",
    title: "Audit https://northridge-dental.example 2026-12-18",
    origin: "https://northridge-dental.example",
    findings: 9,
    broken: 2,
    missingAlt: 4,
    pages: 48,
    duplicatePercent: 1,
    createdAt: "2026-12-18T14:30:00.000Z",
    topTypes: [
      { type: "missing_alt", count: 4 },
      { type: "broken_link", count: 2 },
      { type: "cwv_lcp_poor", count: 2 },
      { type: "missing_structured_data", count: 1 },
    ],
  },
  {
    id: "rep-2026-12-04",
    title: "Audit https://northridge-dental.example 2026-12-04",
    origin: "https://northridge-dental.example",
    findings: 21,
    broken: 7,
    missingAlt: 13,
    pages: 42,
    duplicatePercent: 4,
    createdAt: "2026-12-04T14:15:00.000Z",
    topTypes: [
      { type: "missing_alt", count: 13 },
      { type: "broken_link", count: 7 },
      { type: "missing_structured_data", count: 1 },
    ],
  },
  {
    id: "rep-2026-11-20",
    title: "Audit https://northridge-dental.example 2026-11-20",
    origin: "https://northridge-dental.example",
    findings: 31,
    broken: 11,
    missingAlt: 18,
    pages: 36,
    duplicatePercent: 8,
    createdAt: "2026-11-20T15:00:00.000Z",
    topTypes: [
      { type: "missing_alt", count: 18 },
      { type: "broken_link", count: 11 },
      { type: "duplicate_title", count: 2 },
    ],
  },
];

export const WORKFLOW_PREVIEW_PLAN_OPTIONS = PLAN_ORDER.map((id) => PLANS[id]);

export function isCrmPreviewTab(value: unknown): value is CrmPreviewTabId {
  return typeof value === "string" && CRM_PREVIEW_TAB_SET.has(value);
}

export function normalizeCrmPreviewTab(
  raw: unknown,
  fallback: CrmPreviewTabId = "agency_crm",
): CrmPreviewTabId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isCrmPreviewTab(normalized) ? normalized : fallback;
}

export function isCrmTaskLens(value: unknown): value is CrmTaskLensId {
  return typeof value === "string" && CRM_TASK_LENS_SET.has(value);
}

export function normalizeCrmTaskLens(raw: unknown): CrmTaskLensId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isCrmTaskLens(normalized) ? normalized : "all";
}

export function isSocialPreviewTab(value: unknown): value is SocialPreviewTabId {
  return typeof value === "string" && SOCIAL_PREVIEW_TAB_SET.has(value);
}

export function normalizeSocialPreviewTab(
  raw: unknown,
  fallback: SocialPreviewTabId = "social_calendar",
): SocialPreviewTabId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isSocialPreviewTab(normalized) ? normalized : fallback;
}

export function isSocialLookaheadWeeks(value: unknown): value is SocialLookaheadWeeks {
  return typeof value === "number" && SOCIAL_LOOKAHEAD_SET.has(value);
}

export function normalizeSocialLookaheadWeeks(raw: unknown): SocialLookaheadWeeks {
  if (typeof raw === "number" && SOCIAL_LOOKAHEAD_SET.has(raw)) {
    return raw as SocialLookaheadWeeks;
  }
  if (typeof raw === "string") {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (SOCIAL_LOOKAHEAD_SET.has(parsed)) {
      return parsed as SocialLookaheadWeeks;
    }
  }
  return 4;
}

export function resolveAgencyDeals(wonConverted: boolean): ReadonlyArray<PreviewAgencyDeal> {
  return PREVIEW_AGENCY_DEALS.map((deal) =>
    deal.convertible && wonConverted ? { ...deal, stage: "won" } : deal,
  );
}

export function getAgencyPipelineStageCounts(
  wonConverted: boolean,
): Record<CrmPipelineStage, number> {
  const counts: Record<CrmPipelineStage, number> = {
    qualified: 0,
    proposal: 0,
    negotiation: 0,
    won: 0,
    lost: 0,
  };
  for (const deal of resolveAgencyDeals(wonConverted)) {
    counts[deal.stage] += 1;
  }
  return counts;
}

export function resolveClientPreviewTasks(
  promoted: boolean,
): ReadonlyArray<PreviewClientTask> {
  return PREVIEW_CLIENT_TASKS.map((task) =>
    task.promotable && promoted
      ? { ...task, flag: "delivery", projectLabel: WORKFLOW_SAMPLE_CLIENT.projectName }
      : task,
  );
}

export function doesTaskMatchLens(
  task: Pick<PreviewClientTask, "flag">,
  lens: CrmTaskLensId,
): boolean {
  if (lens === "all") return true;
  return task.flag === lens;
}

export function doesSocialPostMatchHorizon(
  post: Pick<PreviewSocialPost, "weekOffset">,
  weeks: SocialLookaheadWeeks,
): boolean {
  return post.weekOffset <= weeks;
}

export function resolveSocialPreviewPosts(opts: {
  disapprovedToggle: boolean;
  recycledToggle: boolean;
}): ReadonlyArray<PreviewSocialPost> {
  return PREVIEW_SOCIAL_POSTS.map((post) => {
    if (post.interactiveApprove && opts.disapprovedToggle) {
      return {
        ...post,
        status: "disapproved",
        editNotes: "Disapproved in calendar — awaiting revised clinic hours copy.",
      };
    }
    if (post.interactiveRecycle && opts.recycledToggle) {
      return {
        ...post,
        editNotes: "Recycled +14d into Week 4 · approved slot queued.",
      };
    }
    return post;
  });
}

/**
 * Deterministic RFC-4180 CSV preview matching `apps/web/src/routes/app/reports.tsx`'s exact
 * `audit-reports.csv` 8-column header (`id,title,origin,findings,broken,missingAlt,pages,createdAt`)
 * with formula-injection neutralization via shared `buildCsv`.
 */
export function buildAuditReportsCsv(
  rows: ReadonlyArray<
    Pick<
      PreviewAuditReportSnapshot,
      "id" | "title" | "origin" | "findings" | "broken" | "missingAlt" | "pages" | "createdAt"
    >
  > = PREVIEW_AUDIT_REPORTS,
): string {
  return buildCsv(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      origin: r.origin,
      findings: r.findings,
      broken: r.broken,
      missingAlt: r.missingAlt,
      pages: r.pages,
      createdAt: r.createdAt,
    })),
  );
}

export function resolveWorkflowPreviewPlan(selectedPlan?: PlanId | null): PlanId {
  if (selectedPlan && Object.prototype.hasOwnProperty.call(PLANS, selectedPlan)) {
    return selectedPlan;
  }
  return "pro";
}
