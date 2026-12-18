/**
 * Pure Agency Stack-Consolidation & Plan Recommendation logic.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Strictly driven by `apps/web/convex/lib/plans.ts` and `apps/web/src/lib/plan-estimator.ts`
 * with zero fabricated competitor dollar figures and strictly prototype-safe category allowlists.
 */

import {
  clampStaffSeats,
  DEFAULT_STAFF_SEATS,
  recommendAgencyPlan,
  type AgencyPlanRecommendation,
} from "./plan-estimator";

export const STACK_CATEGORY_IDS = [
  "seo_crawler",
  "dual_crm",
  "client_portal",
  "social_calendar",
  "delivery_pm",
  "automations_ops",
] as const;

export type StackCategoryId = (typeof STACK_CATEGORY_IDS)[number];

const STACK_CATEGORY_SET: ReadonlySet<string> = new Set(STACK_CATEGORY_IDS);

export type StackCategorySpec = {
  readonly id: StackCategoryId;
  readonly title: string;
  readonly replacesLabel: string;
  readonly moduleName: string;
  readonly routeHint: string;
  readonly moduleSummary: string;
  readonly useCasePath:
    | "/use-cases/local-seo-audits"
    | "/use-cases/aeo-and-ai-search-audits"
    | "/use-cases/agency-client-portal"
    | "/use-cases/dual-agency-and-client-crm"
    | "/use-cases/social-approvals-and-reporting"
    | "/use-cases/multi-surface-agency-operations";
};

export const STACK_CATEGORIES: ReadonlyArray<StackCategorySpec> = [
  {
    id: "seo_crawler",
    title: "Technical SEO & AEO Crawler",
    replacesLabel: "Replaces metered crawlers & standalone spiders",
    moduleName: "Local Rust mc-agent + Audit Cockpit",
    routeHint: "/app/audit",
    moduleSummary:
      "Local hardware crawls with zero per-page fees, Playwright CWV + HTTP fallback, JSON-LD/AEO checks, Fix Next, run diffs, and link-graph depth.",
    useCasePath: "/use-cases/aeo-and-ai-search-audits",
  },
  {
    id: "dual_crm",
    title: "Agency & Client CRM + Pipeline",
    replacesLabel: "Replaces single-tenant CRMs & prospect sheets",
    moduleName: "Partitioned Dual CRM & 5-Stage Pipeline",
    routeHint: "/app/crm",
    moduleSummary:
      "Separate Agency sales pipeline and per-client CRM workspaces across 5 conversation channels, with 1-step won-deal to Client conversion.",
    useCasePath: "/use-cases/dual-agency-and-client-crm",
  },
  {
    id: "client_portal",
    title: "Isolated Client Portal & Reports",
    replacesLabel: "Replaces static PDF decks & per-client seats",
    moduleName: "Unlimited /portal + Saved Audit Reports",
    routeHint: "/portal",
    moduleSummary:
      "Unlimited external client stakeholders outside Clerk staff seats ($0 extra) with shared findings, health trends, contacts, and CSV exports.",
    useCasePath: "/use-cases/agency-client-portal",
  },
  {
    id: "social_calendar",
    title: "Social Approval Calendar",
    replacesLabel: "Replaces separate content approval queues",
    moduleName: "1–12 Week Look-Ahead Social Calendar",
    routeHint: "/app/social",
    moduleSummary:
      "Default-approved client content calendar across IG, FB, GBP, and LinkedIn with edit notes, +14d evergreen recycling, and Connected Accounts.",
    useCasePath: "/use-cases/social-approvals-and-reporting",
  },
  {
    id: "delivery_pm",
    title: "Delivery Projects & Tasks",
    replacesLabel: "Replaces disconnected client PM boards",
    moduleName: "Tasks & Projects (Nurture + Client PM)",
    routeHint: "/app/tasks",
    moduleSummary:
      "All, CRM nurture, and Client PM lenses across board and list views with 1-click audit finding-to-task and nurture-to-project promotion.",
    useCasePath: "/use-cases/social-approvals-and-reporting",
  },
  {
    id: "automations_ops",
    title: "Automations & Multi-Surface Ops",
    replacesLabel: "Replaces brittle webhook glue & tool sprawl",
    moduleName: "Automations, ⌘K Cockpit & Desktop Companion",
    routeHint: "/app/automations",
    moduleSummary:
      "Email/SMS templates, Trigger.dev recovery handoffs, Admin HTTPS webhooks, ⌘K search across 15 modules, Clerk RBAC, and Electron companion.",
    useCasePath: "/use-cases/multi-surface-agency-operations",
  },
] as const;

export const DEFAULT_STACK_CATEGORIES: ReadonlyArray<StackCategoryId> = [
  "seo_crawler",
  "dual_crm",
  "client_portal",
  "social_calendar",
];

export const ALL_STACK_CATEGORIES: ReadonlyArray<StackCategoryId> = [...STACK_CATEGORY_IDS];

/** Prototype-safe membership check against the closed stack category allowlist. */
export function isStackCategoryId(value: unknown): value is StackCategoryId {
  return typeof value === "string" && STACK_CATEGORY_SET.has(value);
}

/**
 * Filter arbitrary input into deduplicated, canonical-order allowlisted stack category IDs.
 * Silently drops unknown keys, prototype property names (`__proto__`, `constructor`, `toString`),
 * and non-string entries fail-closed.
 */
export function normalizeStackCategories(raw: Iterable<unknown>): StackCategoryId[] {
  const seen = new Set<StackCategoryId>();
  for (const item of raw) {
    if (isStackCategoryId(item)) {
      seen.add(item);
    }
  }
  return STACK_CATEGORY_IDS.filter((id) => seen.has(id));
}

export type StackConsolidationEvaluation = {
  readonly selectedCategoryIds: ReadonlyArray<StackCategoryId>;
  readonly selectedCategories: ReadonlyArray<StackCategorySpec>;
  readonly toolsConsolidatedCount: number;
  readonly totalAvailableCategories: number;
  readonly staffSeats: number;
  readonly recommendation: AgencyPlanRecommendation;
};

/**
 * Pure consolidation evaluation strictly backed by `recommendAgencyPlan` (`convex/lib/plans.ts`).
 * Computes the count of separate workflow tool categories consolidated into 1 workspace and the
 * matching flat Mission Control OS tier — NEVER fabricates competitor dollar amounts.
 */
export function evaluateStackConsolidation(
  rawSelectedIds: Iterable<unknown>,
  rawStaffSeats: unknown = DEFAULT_STAFF_SEATS,
): StackConsolidationEvaluation {
  const selectedCategoryIds = normalizeStackCategories(rawSelectedIds);
  const selectedSet = new Set<StackCategoryId>(selectedCategoryIds);
  const selectedCategories = STACK_CATEGORIES.filter((cat) => selectedSet.has(cat.id));
  const staffSeats = clampStaffSeats(rawStaffSeats);
  const recommendation = recommendAgencyPlan(staffSeats, 0);

  return {
    selectedCategoryIds,
    selectedCategories,
    toolsConsolidatedCount: selectedCategories.length,
    totalAvailableCategories: STACK_CATEGORIES.length,
    staffSeats,
    recommendation,
  };
}
