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

/** Deduplicate and order checked item IDs fail-closed (drops prototype keys & unknowns). */
export function normalizeChecklistItemIds(
  raw: Iterable<unknown>,
): MigrationChecklistItemId[] {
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
  rawCheckedIds: Iterable<unknown>,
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
