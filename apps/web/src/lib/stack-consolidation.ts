/**
 * Pure Agency Stack-Consolidation & Plan Recommendation logic.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Strictly driven by `apps/web/convex/lib/plans.ts` and `apps/web/src/lib/plan-estimator.ts`
 * with zero fabricated competitor dollar figures and strictly prototype-safe category allowlists.
 */

import { PLAN_ORDER, PLANS } from "../../convex/lib/plans";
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

const MAX_STACK_CATEGORY_SCAN = 64;

function isSafeIterable(value: unknown): value is Iterable<unknown> {
  if (value === null || typeof value !== "object") return false;
  if (value instanceof String) return false;
  return typeof (value as { readonly [Symbol.iterator]?: unknown })[Symbol.iterator] === "function";
}

/** Prototype-safe membership check against the closed stack category allowlist. */
export function isStackCategoryId(value: unknown): value is StackCategoryId {
  return typeof value === "string" && STACK_CATEGORY_SET.has(value);
}

/**
 * Filter arbitrary input into deduplicated, canonical-order allowlisted stack category IDs.
 * Silently drops unknown keys, prototype property names (`__proto__`, `constructor`, `toString`),
 * strings, boxed Strings, non-iterables, throwing iterables, and non-string entries fail-closed.
 */
export function normalizeStackCategories(raw: unknown): StackCategoryId[] {
  if (!isSafeIterable(raw)) return [];
  const seen = new Set<StackCategoryId>();
  let steps = 0;
  try {
    for (const item of raw) {
      if (steps >= MAX_STACK_CATEGORY_SCAN) break;
      steps += 1;
      if (isStackCategoryId(item)) {
        seen.add(item);
        if (seen.size === STACK_CATEGORY_IDS.length) break;
      }
    }
  } catch {
    return [];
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
  rawSelectedIds: unknown,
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

function sanitizeStackMarkdownText(raw: string): string {
  return raw
    .replaceAll("->", "→")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .trim();
}

export type StackConsolidationMarkdownInput =
  | {
      readonly selectedCategoryIds?: unknown;
      readonly staffSeats?: unknown;
    }
  | Iterable<unknown>
  | null
  | undefined;

/**
 * Pure, deterministic, zero-PII partner-ready Markdown stack consolidation summary for
 * `#stack-consolidation` (`/for-agencies` and `/compare`).
 *
 * Re-validates all inputs fail-closed via `evaluateStackConsolidation` (discarding forged
 * derived fields, prototype properties, strings, non-iterables, and throwing iterables),
 * grounds every tier price and seat cap strictly in `PLANS` (`$0 / $99 / $299 / $699`),
 * and emits zero invented competitor vendor dollar figures or outbound network requests.
 */
export function formatStackConsolidationMarkdown(
  evaluationOrSelectedIds: StackConsolidationMarkdownInput = DEFAULT_STACK_CATEGORIES,
  rawStaffSeats?: unknown,
): string {
  let safeSelectedInput: unknown = DEFAULT_STACK_CATEGORIES;
  let safeSeatsInput: unknown = rawStaffSeats !== undefined ? rawStaffSeats : DEFAULT_STAFF_SEATS;

  if (isSafeIterable(evaluationOrSelectedIds)) {
    safeSelectedInput = evaluationOrSelectedIds;
  } else if (
    evaluationOrSelectedIds !== null &&
    typeof evaluationOrSelectedIds === "object"
  ) {
    const recObj = evaluationOrSelectedIds as Record<string, unknown>;
    if (
      Object.prototype.hasOwnProperty.call(recObj, "selectedCategoryIds") &&
      recObj.selectedCategoryIds !== undefined
    ) {
      safeSelectedInput = recObj.selectedCategoryIds;
    } else if (Object.prototype.hasOwnProperty.call(recObj, "selectedCategoryIds")) {
      safeSelectedInput = [];
    }
    if (
      rawStaffSeats === undefined &&
      Object.prototype.hasOwnProperty.call(recObj, "staffSeats") &&
      recObj.staffSeats !== undefined
    ) {
      safeSeatsInput = recObj.staffSeats;
    }
  } else if (evaluationOrSelectedIds !== undefined) {
    safeSelectedInput = evaluationOrSelectedIds;
  }

  const evaluation = evaluateStackConsolidation(safeSelectedInput, safeSeatsInput);
  const selectedSet = new Set<StackCategoryId>(evaluation.selectedCategoryIds);
  const selectedCategories = STACK_CATEGORIES.filter((cat) => selectedSet.has(cat.id));
  const remainingCategories = STACK_CATEGORIES.filter((cat) => !selectedSet.has(cat.id));
  const rec = evaluation.recommendation;
  const staffWord = evaluation.staffSeats === 1 ? "seat" : "seats";

  const lines: string[] = [
    "## Mission Control OS — Agency Stack Consolidation Summary",
    "",
    "> Generated client-side from the Mission Control OS Stack Consolidation Builder (zero invented competitor pricing, zero PII, zero outbound network requests, grounded strictly in live flat-tier pricing).",
    "",
    "### Consolidation Scope",
    `- Workflow tool categories targeted for consolidation: ${evaluation.toolsConsolidatedCount} of ${evaluation.totalAvailableCategories} consolidated into 1 Mission Control OS workspace`,
    `- Internal agency staff seats (Clerk Organization): ${evaluation.staffSeats} ${staffWord}`,
    "- External Client Portal users (/portal): Unlimited external client stakeholders at $0/mo extra (isolated outside Clerk staff seats)",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees on agency hardware",
    "",
    "### Recommended Mission Control OS Tier",
  ];

  if (rec.exceedsEnterpriseSeats) {
    const extraWord = rec.extraSeatsNeeded === 1 ? "seat" : "seats";
    lines.push(
      `- Recommended tier: ${sanitizeStackMarkdownText(rec.plan.label)} ($${rec.monthlyPrice}/mo base for up to ${rec.includedStaffSeats} Clerk-synced staff seats) + custom seat volume (+${rec.extraSeatsNeeded} extra ${extraWord} via ${rec.salesEmail})`,
    );
  } else {
    const headroomPhrase =
      rec.headroomSeats > 0
        ? `${rec.headroomSeats} ${rec.headroomSeats === 1 ? "seat" : "seats"} of headroom`
        : "at full tier capacity";
    lines.push(
      `- Recommended tier: ${sanitizeStackMarkdownText(rec.plan.label)} — $${rec.monthlyPrice}/mo (up to ${rec.includedStaffSeats} Clerk-synced staff seats; ${headroomPhrase})`,
    );
  }

  lines.push(
    `- Included on every flat tier: All ${evaluation.totalAvailableCategories} shipped Mission Control OS modules with zero per-module add-on fees`,
    "",
    `### Selected Tool Categories to Replace (${selectedCategories.length} of ${evaluation.totalAvailableCategories})`,
  );

  if (selectedCategories.length === 0) {
    lines.push(
      `- None selected yet — all ${evaluation.totalAvailableCategories} shipped Mission Control OS workflow modules remain included in every flat tier.`,
    );
  } else {
    for (const cat of selectedCategories) {
      lines.push(
        `- [x] **${sanitizeStackMarkdownText(cat.title)}** (${sanitizeStackMarkdownText(cat.replacesLabel)}) → ${sanitizeStackMarkdownText(cat.moduleName)} (\`${sanitizeStackMarkdownText(cat.routeHint)}\`)`,
      );
    }
  }

  lines.push(
    "",
    `### Additional Shipped Modules Still Included (${remainingCategories.length} of ${evaluation.totalAvailableCategories})`,
  );

  if (remainingCategories.length === 0) {
    lines.push(
      `- All ${evaluation.totalAvailableCategories} workflow categories are selected for consolidation into one multi-tenant workspace.`,
    );
  } else {
    for (const cat of remainingCategories) {
      lines.push(
        `- [ ] **${sanitizeStackMarkdownText(cat.title)}** — ${sanitizeStackMarkdownText(cat.moduleName)} (\`${sanitizeStackMarkdownText(cat.routeHint)}\`) included at $0 extra`,
      );
    }
  }

  lines.push("", "### Published Mission Control OS Flat Monthly Plans");
  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${sanitizeStackMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeStackMarkdownText(plan.summary)})`,
    );
  }
  lines.push(
    "- Compare your actual monthly tool invoices: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- Explore free without a credit card: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${rec.salesEmail}`,
  );

  return lines.join("\n");
}
