/**
 * Pure client-side Agency Switch & Launch Readiness Checklist logic (`#migration-checklist`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Strictly driven by `apps/web/convex/lib/plans.ts` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats)
 *   with zero hardcoded prices, zero fabricated competitor dollars, and prototype-safe allowlists.
 */

import { PLAN_ORDER, PLANS, type PlanCatalogEntry, type PlanId } from "../../convex/lib/plans";
import { ESTIMATOR_SALES_EMAIL } from "./plan-estimator";

export const CHECKLIST_ITEM_IDS = [
  "clerk_seats",
  "portal_roster",
  "mc_agent_host",
  "dual_crm_split",
  "webhooks_reporting",
] as const;

export type MigrationChecklistItemId = (typeof CHECKLIST_ITEM_IDS)[number];

const CHECKLIST_ITEM_SET: ReadonlySet<string> = new Set(CHECKLIST_ITEM_IDS);

export type MigrationChecklistItem = {
  readonly id: MigrationChecklistItemId;
  readonly title: string;
  readonly detail: string;
  readonly routeHint: string;
};

export const MIGRATION_CHECKLIST_ITEMS: ReadonlyArray<MigrationChecklistItem> = [
  {
    id: "clerk_seats",
    title: "Map internal staff seats & Clerk Admin/Member roles",
    detail: `Count active org members plus pending staff invites against Starter (${PLANS.starter.seats}), Agency Pro (${PLANS.pro.seats}), or Enterprise (${PLANS.enterprise.seats}); assign Admins for billing, webhooks, domains, and /portal grants.`,
    routeHint: "/onboarding · /app/settings",
  },
  {
    id: "portal_roster",
    title: "List external Client Portal stakeholders ($0 extra)",
    detail:
      "Gather verified client emails for Admin-managed per-client Convex grants at /portal — external stakeholders stay outside your Clerk staff org and never consume paid seats.",
    routeHint: "/app/portal -> /portal",
  },
  {
    id: "mc_agent_host",
    title: "Pick your local Rust mc-agent host (or start with sample demo)",
    detail:
      "Choose macOS (launchd), Linux (systemd --user), or Windows (PowerShell user task) for zero-metering local crawls with optional Playwright CWV, or run the browser sample audit demo first.",
    routeHint: "/app/audit · /app/jobs",
  },
  {
    id: "dual_crm_split",
    title: "Separate Agency sales prospects from Client workspaces",
    detail:
      "Keep agency business development in private Agency CRM (kind: \"agency\") and active delivery accounts in per-client CRMs (kind: \"client\") using the 5-stage pipeline won-deal conversion.",
    routeHint: "/app/crm · /app/pipeline",
  },
  {
    id: "webhooks_reporting",
    title: "Prepare HTTPS webhook endpoints, sending domain & CSV cadence",
    detail:
      "Identify Admin-only HTTPS webhook URLs (port 443, public DNS, no redirects), optional Resend sending-domain DNS records, and recurring snapshot cadence for /app/reports.",
    routeHint: "/app/automations · /app/reports",
  },
];

export type SeatBandSpec = {
  readonly planId: PlanId;
  readonly label: string;
  readonly seatRangeLabel: string;
  readonly plan: PlanCatalogEntry;
};

export const MIGRATION_SEAT_BANDS: ReadonlyArray<SeatBandSpec> = PLAN_ORDER.map((planId, idx) => {
  const plan = PLANS[planId];
  const prevSeats = idx === 0 ? 0 : PLANS[PLAN_ORDER[idx - 1]!].seats;
  return {
    planId,
    label: plan.label,
    seatRangeLabel: `${prevSeats + 1}–${plan.seats} staff seats`,
    plan,
  };
});

export type ReadinessStageId = "starting" | "in_progress" | "nearly_ready" | "ready";

export type MigrationReadinessSummary = {
  readonly checkedIds: ReadonlyArray<MigrationChecklistItemId>;
  readonly checkedCount: number;
  readonly totalCount: number;
  readonly percentComplete: number;
  readonly stageId: ReadinessStageId;
  readonly stageLabel: string;
  readonly nextStepTitle: string | null;
  readonly planId: PlanId;
  readonly plan: PlanCatalogEntry;
  readonly seatRangeLabel: string;
  readonly salesEmail: string;
};

/** Prototype-safe membership check against the closed checklist item allowlist. */
export function isMigrationChecklistItemId(value: unknown): value is MigrationChecklistItemId {
  return typeof value === "string" && CHECKLIST_ITEM_SET.has(value);
}

function isSafeIterable(value: unknown): value is Iterable<unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as { readonly [Symbol.iterator]?: unknown })[Symbol.iterator] === "function"
  );
}

/** Deduplicate and order checked item IDs fail-closed (drops non-iterables, strings, prototype keys & unknowns). */
export function normalizeChecklistItemIds(
  raw: unknown,
): MigrationChecklistItemId[] {
  if (!isSafeIterable(raw)) return [];
  const seen = new Set<MigrationChecklistItemId>();
  for (const item of raw) {
    if (isMigrationChecklistItemId(item)) {
      seen.add(item);
    }
  }
  return CHECKLIST_ITEM_IDS.filter((id) => seen.has(id));
}

/** Prototype-safe normalization for seat-band PlanId (defaults fail-closed to `"pro"`). */
export function normalizeMigrationSeatBand(raw?: unknown): PlanId {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (normalized === "starter" || normalized === "pro" || normalized === "enterprise") {
      return normalized;
    }
  }
  return "pro";
}

/** Evaluate deterministic launch readiness + `PLANS` tier recommendation. */
export function evaluateMigrationReadiness(
  rawCheckedIds: unknown,
  rawPlanBand: unknown = "pro",
): MigrationReadinessSummary {
  const checkedIds = normalizeChecklistItemIds(rawCheckedIds);
  const checkedSet = new Set<MigrationChecklistItemId>(checkedIds);
  const totalCount = MIGRATION_CHECKLIST_ITEMS.length;
  const checkedCount = checkedIds.length;
  const percentComplete = Math.round((checkedCount / totalCount) * 100);

  const stageId: ReadinessStageId =
    checkedCount === 0
      ? "starting"
      : checkedCount <= 2
        ? "in_progress"
        : checkedCount < totalCount
          ? "nearly_ready"
          : "ready";

  const stageLabel =
    stageId === "starting"
      ? "Not started"
      : stageId === "in_progress"
        ? "Core scope mapped"
        : stageId === "nearly_ready"
          ? "Nearly launch-ready"
          : "Ready to launch today";

  const nextUnchecked =
    MIGRATION_CHECKLIST_ITEMS.find((item) => !checkedSet.has(item.id)) ?? null;

  const planId = normalizeMigrationSeatBand(rawPlanBand);
  const band = MIGRATION_SEAT_BANDS.find((b) => b.planId === planId)!;

  return {
    checkedIds,
    checkedCount,
    totalCount,
    percentComplete,
    stageId,
    stageLabel,
    nextStepTitle: nextUnchecked?.title ?? null,
    planId,
    plan: band.plan,
    seatRangeLabel: band.seatRangeLabel,
    salesEmail: ESTIMATOR_SALES_EMAIL,
  };
}

function sanitizeChecklistMarkdownText(raw: string): string {
  return raw
    .replaceAll("->", "→")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .trim();
}

export type MigrationChecklistMarkdownInput =
  | { readonly checkedIds?: unknown; readonly planId?: unknown }
  | Iterable<unknown>
  | null
  | undefined;

/**
 * Pure, deterministic, zero-PII partner-ready Markdown launch readiness summary for
 * `#migration-checklist` (`/for-agencies` and `/docs`).
 *
 * Re-validates all inputs fail-closed via `evaluateMigrationReadiness` (discarding forged
 * derived counts, prices, labels, non-iterables, strings, and prototype payloads), grounds
 * every tier price and seat cap strictly in `PLANS`, and never interpolates free-text input.
 */
export function formatMigrationChecklistMarkdown(
  summaryOrCheckedIds: MigrationChecklistMarkdownInput = [],
  rawPlanBand?: unknown,
): string {
  let safeCheckedInput: unknown = [];
  let safePlanInput: unknown = rawPlanBand;

  if (isSafeIterable(summaryOrCheckedIds)) {
    safeCheckedInput = summaryOrCheckedIds;
  } else if (summaryOrCheckedIds !== null && typeof summaryOrCheckedIds === "object") {
    const record = summaryOrCheckedIds as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(record, "checkedIds")) {
      safeCheckedInput = record.checkedIds;
    }
    if (safePlanInput === undefined && Object.prototype.hasOwnProperty.call(record, "planId")) {
      safePlanInput = record.planId;
    }
  }

  const summary = evaluateMigrationReadiness(safeCheckedInput, safePlanInput);
  const checkedSet = new Set<MigrationChecklistItemId>(summary.checkedIds);
  const completedItems = MIGRATION_CHECKLIST_ITEMS.filter((item) => checkedSet.has(item.id));
  const remainingItems = MIGRATION_CHECKLIST_ITEMS.filter((item) => !checkedSet.has(item.id));

  const lines: string[] = [
    "## Mission Control OS — Agency Switch & Launch Readiness Summary",
    "",
    "> Generated client-side from the Mission Control OS launch readiness checklist (zero PII, zero data transmitted, grounded in live flat-tier pricing).",
    "",
    "### Launch Readiness Status",
    `- Completion: ${summary.checkedCount} of ${summary.totalCount} prerequisites confirmed (${summary.percentComplete}%)`,
    `- Readiness stage: ${sanitizeChecklistMarkdownText(summary.stageLabel)}`,
    `- Next recommended prerequisite: ${
      summary.nextStepTitle
        ? sanitizeChecklistMarkdownText(summary.nextStepTitle)
        : "None — all 5 launch prerequisites confirmed"
    }`,
    "",
    "### Target Flat Monthly Tier",
    `- Selected tier: ${summary.plan.label} — $${summary.plan.priceMonthly}/mo (up to ${summary.plan.seats} Clerk-synced staff seats · ${sanitizeChecklistMarkdownText(summary.seatRangeLabel)})`,
    "- External Client Portal users (/portal): Unlimited ($0/mo extra, outside Clerk staff seats)",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees",
    "- Included modules: Local crawler, Dual Agency & Client CRM, delivery projects & tasks, look-ahead social calendar, saved reports, automations, and /portal",
    "",
    `### Completed Prerequisites (${completedItems.length} of ${summary.totalCount})`,
  ];

  if (completedItems.length === 0) {
    lines.push("- None confirmed yet.");
  } else {
    for (const item of completedItems) {
      lines.push(
        `- [x] ${sanitizeChecklistMarkdownText(item.title)} (\`${sanitizeChecklistMarkdownText(item.routeHint)}\`)`,
      );
    }
  }

  lines.push("", `### Remaining Prerequisites (${remainingItems.length} of ${summary.totalCount})`);

  if (remainingItems.length === 0) {
    lines.push("- None remaining — launch your workspace free and walk through /onboarding.");
  } else {
    for (const item of remainingItems) {
      lines.push(
        `- [ ] ${sanitizeChecklistMarkdownText(item.title)} (\`${sanitizeChecklistMarkdownText(item.routeHint)}\`)`,
      );
    }
  }

  lines.push("", "### Published Mission Control OS Flat Monthly Plans");
  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeChecklistMarkdownText(plan.summary)})`,
    );
  }
  lines.push(
    "- Explore free without a credit card: https://mc.hustlelaunch.com/docs",
    `- Custom 100+ seat inquiries: ${summary.salesEmail}`,
  );

  return lines.join("\n");
}
