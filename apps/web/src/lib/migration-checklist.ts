/**
 * Pure client-side Agency Switch & Launch Readiness Checklist logic (`#migration-checklist`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Strictly driven by `apps/web/convex/lib/plans.ts` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats)
 *   with zero hardcoded prices, zero fabricated competitor dollars, and prototype-safe allowlists.
 */

import { normalizePlanIntent, PLAN_ORDER, PLANS, type PlanCatalogEntry, type PlanId } from "../../convex/lib/plans";
import type { CompareHubSearch } from "./compare-switcher";
import {
  buildPricingHubSearch,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
  recommendAgencyPlan,
  type PricingSearch,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  normalizePlanAttributionSource,
  type PlanAttributionSource,
} from "./plan-intent";

export const MIGRATION_CHECKLIST_ORIGIN = "https://mc.hustlelaunch.com" as const;
export const MIGRATION_CHECKLIST_HASH = "migration-checklist" as const;
export const MIGRATION_CHECKLIST_ROUTES = ["/docs", "/for-agencies"] as const;
export type MigrationChecklistRoute = (typeof MIGRATION_CHECKLIST_ROUTES)[number];
export const DEFAULT_MIGRATION_CHECKLIST_ROUTE: MigrationChecklistRoute = "/docs";

const MIGRATION_CHECKLIST_ROUTE_SET: ReadonlySet<string> = new Set(MIGRATION_CHECKLIST_ROUTES);
const MAX_CHECKLIST_STEPS_QUERY_LENGTH = 128;
const CHECKLIST_STEPS_QUERY_RE = /^[a-z_]+(?:,[a-z_]+)*$/;
const MAX_CHECKLIST_ITEM_SCAN = 64;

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

/** Prototype-safe membership check against the closed shareable checklist routes. */
export function isMigrationChecklistRoute(value: unknown): value is MigrationChecklistRoute {
  return typeof value === "string" && MIGRATION_CHECKLIST_ROUTE_SET.has(value);
}

/** Normalize a candidate share-URL route fail-closed to `"/docs"`. */
export function normalizeMigrationChecklistRoute(raw: unknown): MigrationChecklistRoute {
  return isMigrationChecklistRoute(raw) ? raw : DEFAULT_MIGRATION_CHECKLIST_ROUTE;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function pickOwnField(source: unknown, key: string): unknown {
  if (!isPlainRecord(source)) return undefined;
  try {
    return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
  } catch {
    return undefined;
  }
}

function isSafeIterable(value: unknown): value is Iterable<unknown> {
  if (value === null || typeof value !== "object") return false;
  if (value instanceof String) return false;
  try {
    return typeof (value as { readonly [Symbol.iterator]?: unknown })[Symbol.iterator] === "function";
  } catch {
    return false;
  }
}

/**
 * Deduplicate and order checked item IDs fail-closed (drops non-iterables, strings, boxed
 * Strings, throwing/infinite iterables, prototype keys & unknowns).
 */
export function normalizeChecklistItemIds(
  raw: unknown,
): MigrationChecklistItemId[] {
  if (!isSafeIterable(raw)) return [];
  const seen = new Set<MigrationChecklistItemId>();
  let steps = 0;
  try {
    for (const item of raw) {
      if (steps >= MAX_CHECKLIST_ITEM_SCAN) break;
      steps += 1;
      if (isMigrationChecklistItemId(item)) {
        seen.add(item);
        if (seen.size === CHECKLIST_ITEM_IDS.length) break;
      }
    }
  } catch {
    return [];
  }
  return CHECKLIST_ITEM_IDS.filter((id) => seen.has(id));
}

/**
 * Strictly validate a `?steps=` comma-separated query string against `CHECKLIST_ITEM_IDS`
 * fail-closed. Rejects non-strings (including arrays), empty/oversized strings, whitespace,
 * uppercase, control characters, unknown IDs, prototype-mutating keys (`__proto__`,
 * `constructor`, `prototype`, `toString`), and duplicate tokens. Returns distinct valid IDs
 * in canonical `CHECKLIST_ITEM_IDS` order, or `null` fail-closed.
 */
export function parseChecklistStepsParam(raw: unknown): MigrationChecklistItemId[] | null {
  if (typeof raw !== "string") return null;
  if (raw.length === 0 || raw.length > MAX_CHECKLIST_STEPS_QUERY_LENGTH) return null;
  if (!CHECKLIST_STEPS_QUERY_RE.test(raw)) return null;
  const parts = raw.split(",");
  if (parts.length === 0 || parts.length > CHECKLIST_ITEM_IDS.length) return null;
  const seen = new Set<MigrationChecklistItemId>();
  for (const token of parts) {
    if (!isMigrationChecklistItemId(token) || seen.has(token)) {
      return null;
    }
    seen.add(token);
  }
  return CHECKLIST_ITEM_IDS.filter((id) => seen.has(id));
}

/**
 * Serialize either a strict `?steps=` query string or an iterable of `MigrationChecklistItemId`
 * values into a canonical comma-separated string (`null` when empty or invalid).
 */
export function serializeChecklistStepsParam(raw: unknown): string | null {
  if (typeof raw === "string") {
    const parsed = parseChecklistStepsParam(raw);
    return parsed && parsed.length > 0 ? parsed.join(",") : null;
  }
  const normalized = normalizeChecklistItemIds(raw);
  return normalized.length > 0 ? normalized.join(",") : null;
}

/**
 * Strictly validate a `?seats=` query value inside `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]`
 * (`1..500`) fail-closed via `parseStrictBoundedInt`.
 */
export function normalizeChecklistSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

/**
 * Align an optional validated seat count with an explicit target `PlanId` so outbound URLs
 * never contradict themselves (preserves exact seats when matching `planId`, including `>100`
 * on Enterprise; falls back to `initialStaffSeatsForPlan(planId)` when mismatched).
 */
function alignChecklistSeatsWithPlan(
  validatedSeats: number | null,
  planId: PlanId | null,
): number | null {
  if (validatedSeats === null) return null;
  if (planId === null) return validatedSeats;
  return recommendAgencyPlan(validatedSeats).planId === planId
    ? validatedSeats
    : initialStaffSeatsForPlan(planId);
}

export type MigrationChecklistBridgeSearchInput =
  | {
      readonly planId?: unknown;
      readonly src?: unknown;
      readonly seats?: unknown;
    }
  | null
  | undefined;

export type MigrationChecklistBridgeSearches = {
  readonly planId: PlanId;
  readonly src: PlanAttributionSource | null;
  readonly forwardedSeats: number | null;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly pricingEstimatorSearch: PricingSearch;
  readonly compareRoiSearch: CompareHubSearch;
};

/**
 * Pure, prototype-safe outbound bridge search builder for `#migration-checklist` on `/docs`
 * and `/for-agencies`.
 * - Keeps `ctaSearch` strictly seats-free for auth routes (`/sign-up`, `/select-agency`,
 *   `/app/settings`) and `/docs`.
 * - Carries validated, tier-aligned `seats` onto `/pricing#plan-estimator` and
 *   `/compare#roi-worksheet` when provided, omitting `seats` cleanly when unset.
 */
export function buildMigrationChecklistBridgeSearches(
  input?: MigrationChecklistBridgeSearchInput | unknown,
): MigrationChecklistBridgeSearches {
  const planId = normalizeMigrationSeatBand(pickOwnField(input, "planId"));
  const src = normalizePlanAttributionSource(pickOwnField(input, "src"));
  const validatedSeats = normalizeChecklistSeatsQuery(pickOwnField(input, "seats"));
  const forwardedSeats = alignChecklistSeatsWithPlan(validatedSeats, planId);

  const ctaSearch = buildMarketingSearch(planId, src);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: planId,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  // Strictly DAG-acyclic: matches `buildCompareHubSearch(planId, src, null, { seats })` output
  // without runtime-importing `compare-switcher.ts`.
  const compareRoiSearch: CompareHubSearch = {
    ...ctaSearch,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  };

  return {
    planId,
    src,
    forwardedSeats,
    ctaSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
  };
}

/**
 * Pure canonical share-URL builder for `#migration-checklist` on `/docs` and `/for-agencies`.
 * Always anchors strictly to `https://mc.hustlelaunch.com` + allowlisted route (never dynamic
 * host reflection), emits ONLY strictly validated closed-allowlist `steps`, `plan`, tier-aligned
 * bounded integer `seats` (`1..500`), and optional allowlisted `src` — ZERO PII or free-form
 * strings — and omits empty/invalid parameters fail-closed with no dangling `?`.
 */
export function buildMigrationChecklistShareUrl(
  opts?: {
    readonly route?: MigrationChecklistRoute | null;
    readonly steps?: unknown;
    readonly plan?: PlanId | null;
    readonly seats?: unknown;
    readonly src?: PlanAttributionSource | null;
  } | null,
): string {
  if (!isPlainRecord(opts)) {
    return `${MIGRATION_CHECKLIST_ORIGIN}${DEFAULT_MIGRATION_CHECKLIST_ROUTE}#${MIGRATION_CHECKLIST_HASH}`;
  }
  const safeRoute = normalizeMigrationChecklistRoute(pickOwnField(opts, "route"));
  const baseUrl = `${MIGRATION_CHECKLIST_ORIGIN}${safeRoute}`;
  const steps = serializeChecklistStepsParam(pickOwnField(opts, "steps"));
  const plan = normalizePlanIntent(pickOwnField(opts, "plan"));
  const validatedSeats = normalizeChecklistSeatsQuery(pickOwnField(opts, "seats"));
  const alignedSeats = alignChecklistSeatsWithPlan(validatedSeats, plan);
  const src = normalizePlanAttributionSource(pickOwnField(opts, "src"));

  const params = new URLSearchParams();
  if (steps !== null) {
    params.set("steps", steps);
  }
  if (plan !== null) {
    params.set("plan", plan);
  }
  if (alignedSeats !== null) {
    params.set("seats", String(alignedSeats));
  }
  if (src !== null) {
    params.set("src", src);
  }
  const qs = params.toString();
  return qs
    ? `${baseUrl}?${qs}#${MIGRATION_CHECKLIST_HASH}`
    : `${baseUrl}#${MIGRATION_CHECKLIST_HASH}`;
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

export type MigrationChecklistMarkdownOptions = {
  readonly route?: MigrationChecklistRoute | null;
  readonly seats?: unknown;
};

/**
 * Pure, deterministic, zero-PII partner-ready Markdown launch readiness summary for
 * `#migration-checklist` (`/for-agencies` and `/docs`).
 *
 * Re-validates all inputs fail-closed via `evaluateMigrationReadiness` (discarding forged
 * derived counts, prices, labels, non-iterables, strings, and prototype payloads), grounds
 * every tier price and seat cap strictly in `PLANS`, appends a canonical reopen link carrying
 * strictly validated `steps`, `plan`, and optional tier-aligned `seats` (unconditionally
 * omitting `src`), and never interpolates free-text input.
 */
export function formatMigrationChecklistMarkdown(
  summaryOrCheckedIds: MigrationChecklistMarkdownInput = [],
  rawPlanBand?: unknown,
  options?: MigrationChecklistMarkdownOptions | null,
): string {
  let safeCheckedInput: unknown = [];
  let safePlanInput: unknown = rawPlanBand;

  if (isSafeIterable(summaryOrCheckedIds)) {
    safeCheckedInput = summaryOrCheckedIds;
  } else if (isPlainRecord(summaryOrCheckedIds)) {
    const ownChecked = pickOwnField(summaryOrCheckedIds, "checkedIds");
    if (ownChecked !== undefined) {
      safeCheckedInput = ownChecked;
    }
    if (safePlanInput === undefined) {
      const ownPlan = pickOwnField(summaryOrCheckedIds, "planId");
      if (ownPlan !== undefined) {
        safePlanInput = ownPlan;
      }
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

  const safeRoute = normalizeMigrationChecklistRoute(pickOwnField(options, "route"));
  const validatedSeats = normalizeChecklistSeatsQuery(pickOwnField(options, "seats"));
  const alignedSeats = alignChecklistSeatsWithPlan(validatedSeats, summary.planId);
  const shareUrl = buildMigrationChecklistShareUrl({
    route: safeRoute,
    steps: summary.checkedIds,
    plan: summary.planId,
    ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
  });

  lines.push("", "### Published Mission Control OS Flat Monthly Plans");
  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeChecklistMarkdownText(plan.summary)})`,
    );
  }
  lines.push(
    `- Reopen this readiness checklist: ${shareUrl}`,
    "- Explore free without a credit card: https://mc.hustlelaunch.com/docs",
    `- Custom 100+ seat inquiries: ${summary.salesEmail}`,
  );

  return lines.join("\n");
}
