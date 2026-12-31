/**
 * Pure client-side First-Week Agency Rollout & Onboarding Timeline logic
 * (`#onboarding-timeline` on `/for-agencies`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable.
 * - Strictly driven by `apps/web/convex/lib/plans.ts` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats).
 * - Frames Day 1 → Day 7 strictly as a self-paced agency rollout sequence starting with free
 *   exploration (no credit card required), with zero fabricated ROI percentages, zero invented
 *   competitor pricing, zero PII, and prototype-safe closed allowlists.
 */

import {
  isPlanId,
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  type PlanCatalogEntry,
  type PlanId,
} from "../../convex/lib/plans";
import { buildCompareHubSearch, type CompareHubSearch } from "./compare-switcher";
import type { DocsSearch } from "./mc-agent-cli-builder";
import {
  buildPricingHubSearch,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  normalizePricingSeatsQuery,
  parseStrictBoundedInt,
  recommendAgencyPlan,
  type PricingSearch,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  isPlanAttributionSource,
  normalizePlanAttributionSource,
  type PlanAttributionSource,
} from "./plan-intent";
import type { SecuritySearch } from "./security-inspector";
import { buildForAgenciesSearch, type ForAgenciesSearch } from "./stack-consolidation";

export const ONBOARDING_TIMELINE_SHARE_BASE_URL =
  "https://mc.hustlelaunch.com/for-agencies" as const;
export const ONBOARDING_TIMELINE_HASH = "onboarding-timeline" as const;

export const ONBOARDING_TIMELINE_TIERS = PLAN_ORDER;

export const DEFAULT_ONBOARDING_TIMELINE_TIER: PlanId = "pro";

export type OnboardingTimelinePhaseId =
  | "day_1_workspace"
  | "days_2_3_crawls"
  | "days_4_5_portal"
  | "days_6_7_cadence";

export type OnboardingTimelinePhase = {
  readonly id: OnboardingTimelinePhaseId;
  readonly dayWindow: string;
  readonly title: string;
  readonly routeHint: string;
  readonly deliverable: string;
  readonly detail: string;
};

export type OnboardingTimelineTierSpec = {
  readonly planId: PlanId;
  readonly seatRangeLabel: string;
  readonly teamProfile: string;
  readonly rolloutGoal: string;
  readonly phases: ReadonlyArray<OnboardingTimelinePhase>;
};

export type OnboardingTimelineEvaluation = {
  readonly planId: PlanId;
  readonly plan: PlanCatalogEntry;
  readonly seatRangeLabel: string;
  readonly teamProfile: string;
  readonly rolloutGoal: string;
  readonly phases: ReadonlyArray<OnboardingTimelinePhase>;
  readonly clientPortalExtraUsd: 0;
  readonly perPageCrawlFeeUsd: 0;
  readonly salesEmail: string;
};

const TIER_SPEC_MAP: Readonly<Record<PlanId, OnboardingTimelineTierSpec>> = {
  starter: {
    planId: "starter",
    seatRangeLabel: `1–${PLANS.starter.seats} staff seats`,
    teamProfile: "Solo SEO operator or boutique local agency",
    rolloutGoal: `Consolidate local SEO/AEO audits, client portal sharing, and delivery tasks inside up to ${PLANS.starter.seats} Clerk staff seats.`,
    phases: [
      {
        id: "day_1_workspace",
        dayWindow: "Day 1",
        title: "Workspace, Clerk RBAC & Self Client Baseline",
        routeHint: "/onboarding · /app/settings · /app/audit",
        deliverable: `Clerk Org ready for up to ${PLANS.starter.seats} staff seats + Self Client demo verified`,
        detail:
          "Create your agency organization free (no credit card required), confirm Admin and Member roles, inspect your auto-provisioned Self Client workspace, and run the built-in browser sample audit demo in /app/audit.",
      },
      {
        id: "days_2_3_crawls",
        dayWindow: "Days 2–3",
        title: "Local Rust mc-agent Pairing & Unmetered SEO/AEO Baseline",
        routeHint: "/app/audit · /app/jobs",
        deliverable: "First client origins crawled locally with $0 per-page crawl fees",
        detail:
          "Pair mc-agent on your macOS, Linux, or Windows workstation with 0600 config.json credentials, run initial Playwright CWV or fast HTTP fallback crawls across your starter client origins, and prioritize fixes with Fix Next.",
      },
      {
        id: "days_4_5_portal",
        dayWindow: "Days 4–5",
        title: "Isolated /portal Client Rollout ($0 Extra Seats)",
        routeHint: "/app/portal → /portal",
        deliverable: "Curated audit findings & CSV exports live for external stakeholders",
        detail:
          "Toggle client-ready findings shared in /app/audit, issue Admin-managed per-client Convex email grants for external stakeholders outside your 3 staff seats at $0 extra, and verify /portal trend sparklines and RFC-4180 CSV export.",
      },
      {
        id: "days_6_7_cadence",
        dayWindow: "Days 6–7",
        title: "Recurring Social Approvals, Dual CRM & Saved Snapshots",
        routeHint: "/app/social · /app/crm · /app/reports",
        deliverable: "Weekly delivery cadence running from one reactive workspace",
        detail:
          "Set up your 1–12 week internal default-approved social calendar (with edit notes and +14d recycling), keep agency prospects isolated in Agency CRM, promote audit findings into /app/tasks, and archive immutable /app/reports snapshots.",
      },
    ],
  },
  pro: {
    planId: "pro",
    seatRangeLabel: `${PLANS.starter.seats + 1}–${PLANS.pro.seats} staff seats`,
    teamProfile: "Growing multi-client SEO, CRM & delivery team",
    rolloutGoal: `Move multi-client audit workflows, Dual CRM partitioning, and recurring delivery onto flat Agency Pro (up to ${PLANS.pro.seats} Clerk staff seats).`,
    phases: [
      {
        id: "day_1_workspace",
        dayWindow: "Day 1",
        title: "Clerk Org Seat Sync, RBAC & Dual CRM Partitioning",
        routeHint: "/onboarding · /app/settings · /app/crm",
        deliverable: `Up to ${PLANS.pro.seats} internal staff seats organized across Admin & Member roles`,
        detail:
          "Provision your Clerk Organization free to explore, assign Admins for billing, /portal grants, domains, and webhooks while account/SEO specialists join as Members, validate the Self Client browser audit demo, and separate Agency CRM from active Client workspaces.",
      },
      {
        id: "days_2_3_crawls",
        dayWindow: "Days 2–3",
        title: "Always-On Local mc-agent Daemon & Recurring AEO Baselines",
        routeHint: "/app/audit · /app/jobs",
        deliverable: "Scheduled local Playwright CWV + AEO baselines at $0 per page",
        detail:
          "Install mc-agent as a local OS user service (launchd, systemd --user, or Windows task) with 0600 config.json, schedule recurring 1–720 hour crawls across your active client locations, and promote top Fix Next clusters directly into /app/tasks.",
      },
      {
        id: "days_4_5_portal",
        dayWindow: "Days 4–5",
        title: "Multi-Client /portal Rollout Outside Paid Staff Seats",
        routeHint: "/app/portal → /portal",
        deliverable: "Unlimited external client stakeholders granted at $0/mo extra",
        detail:
          "Grant verified client emails per account via Convex /portal grants so dozens of external client contacts inspect shared audit findings, broken-link/missing-alt trends, and CSV exports without touching your 15-seat Clerk allowance or seeing Agency CRM deals.",
      },
      {
        id: "days_6_7_cadence",
        dayWindow: "Days 6–7",
        title: "Social Approval Calendar, Won-Deal Pipeline & Reporting Cadence",
        routeHint: "/app/social · /app/pipeline · /app/reports",
        deliverable: "Repeatable multi-client approval, reporting & automation loop",
        detail:
          "Run 1–12 week internal social approvals with +14d evergreen recycling, convert won 5-stage Agency CRM deals directly into isolated Client workspaces, archive /app/reports snapshots with audit-reports.csv, and enable optional Admin-only SSRF-hardened HTTPS webhooks in /app/automations.",
      },
    ],
  },
  enterprise: {
    planId: "enterprise",
    seatRangeLabel: `${PLANS.pro.seats + 1}–${PLANS.enterprise.seats} staff seats`,
    teamProfile: "Multi-location agency or high-volume delivery org",
    rolloutGoal: `Standardize multi-location audits, RBAC governance, and unlimited external /portal stakeholders across up to ${PLANS.enterprise.seats} Clerk staff seats.`,
    phases: [
      {
        id: "day_1_workspace",
        dayWindow: "Day 1",
        title: "Org Governance, Clerk RBAC & Multi-Location Hierarchy",
        routeHint: "/onboarding · /app/settings · /app/clients",
        deliverable: `Up to ${PLANS.enterprise.seats} staff seats mapped with strict Admin boundaries`,
        detail:
          "Launch your Clerk Organization free to validate workflows, restrict Stripe billing, Resend sending domains, outbound webhooks, and /portal grants to verified Admins, structure multi-location Client → Location → Site hierarchies, and verify the browser sample audit demo.",
      },
      {
        id: "days_2_3_crawls",
        dayWindow: "Days 2–3",
        title: "Dedicated Agency Host mc-agent Daemon & Fleet AEO Schedules",
        routeHint: "/app/audit · /app/jobs",
        deliverable: "Unmetered local Playwright CWV + HTTP fallback fleet schedules ($0/page)",
        detail:
          "Run the Rust mc-agent daemon on dedicated agency hardware with 0600 config.json and automatic local HTML artifact cleanup, configure staggered 1–720 hour crawl intervals per location, and verify run-to-run diffs and internal link-graph depth.",
      },
      {
        id: "days_4_5_portal",
        dayWindow: "Days 4–5",
        title: "High-Volume /portal Stakeholder Rollout ($0 Extra Seats)",
        routeHint: "/app/portal → /portal",
        deliverable: "Per-client verified email isolation at scale without seat inflation",
        detail:
          "Onboard multi-location client teams via per-client Convex /portal email grants and verified email claim binding — every external stakeholder views strictly their granted client's shared findings, trends, contacts, and CSV exports at $0/mo extra.",
      },
      {
        id: "days_6_7_cadence",
        dayWindow: "Days 6–7",
        title: "Cross-Team Social Approvals, Dual CRM & Hardened Webhooks",
        routeHint: "/app/social · /app/automations · /app/reports",
        deliverable: "Full 15-module cockpit cadence with durable recovery handoffs",
        detail:
          "Standardize 1–12 week internal social approval queues across client teams, track Agency vs. Client CRM pipelines with ⌘K live search, archive recurring /app/reports CSV snapshots, and connect Admin-only DNS-pinned HTTPS port 443 webhooks with Trigger.dev recovery handoffs.",
      },
    ],
  },
};

/** Prototype-safe membership check against the closed `PLANS` tier allowlist. */
export function isOnboardingTimelineTier(value: unknown): value is PlanId {
  return isPlanId(value);
}

/** Normalize arbitrary tier input fail-closed to `"pro"`. */
export function normalizeOnboardingTimelineTier(raw: unknown): PlanId {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (isPlanId(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_ONBOARDING_TIMELINE_TIER;
}

/** Evaluate deterministic Day 1 → Day 7 rollout timeline strictly backed by `PLANS`. */
export function evaluateOnboardingTimeline(rawPlanId: unknown): OnboardingTimelineEvaluation {
  const planId = normalizeOnboardingTimelineTier(rawPlanId);
  const spec = TIER_SPEC_MAP[planId];
  const plan = PLANS[planId];

  return {
    planId,
    plan,
    seatRangeLabel: spec.seatRangeLabel,
    teamProfile: spec.teamProfile,
    rolloutGoal: spec.rolloutGoal,
    phases: spec.phases,
    clientPortalExtraUsd: 0,
    perPageCrawlFeeUsd: 0,
    salesEmail: ESTIMATOR_SALES_EMAIL,
  };
}

export const ONBOARDING_TIMELINE_EVALUATIONS: ReadonlyArray<OnboardingTimelineEvaluation> =
  ONBOARDING_TIMELINE_TIERS.map((planId) => evaluateOnboardingTimeline(planId));

function readSafeOwnField(source: unknown, key: string): unknown {
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    return undefined;
  }
  try {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      return (source as Record<string, unknown>)[key];
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export type OnboardingTimelineBridgeSearchInput =
  | {
      readonly planId?: unknown;
      readonly src?: unknown;
      readonly seats?: unknown;
    }
  | null
  | undefined;

export type OnboardingTimelineBridgeSearches = {
  readonly planId: PlanId;
  readonly src: PlanAttributionSource | null;
  readonly forwardedSeats: number | null;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly pricingEstimatorSearch: PricingSearch;
  readonly compareRoiSearch: CompareHubSearch;
  readonly docsChecklistSearch: DocsSearch;
  readonly securityInspectorSearch: SecuritySearch;
};

/**
 * Strictly validate an `/for-agencies#onboarding-timeline` `?seats=` query value inside
 * `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`) fail-closed via `parseStrictBoundedInt`.
 */
export function normalizeOnboardingTimelineSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

/**
 * Strictly validate a canonical lowercase `plan` value (`starter | pro | enterprise`) for
 * timeline share-URL construction, rejecting non-strings, whitespace, control characters,
 * uppercase variants, unknown tiers, and prototype-mutating keys fail-closed.
 */
export function normalizeOnboardingTimelinePlanQuery(raw: unknown): PlanId | null {
  return isPlanId(raw) ? raw : null;
}

function alignTimelineSeatsWithPlan(
  validatedSeats: number | null,
  planId: PlanId | null,
): number | null {
  if (validatedSeats === null) return null;
  if (planId === null) return validatedSeats;
  return recommendAgencyPlan(validatedSeats).planId === planId
    ? validatedSeats
    : initialStaffSeatsForPlan(planId);
}

/**
 * Pure canonical share-URL builder for `/for-agencies#onboarding-timeline`.
 * Always anchors strictly to `https://mc.hustlelaunch.com/for-agencies#onboarding-timeline`
 * (never dynamic host reflection), emits ONLY strictly validated closed-allowlist `plan`,
 * tier-aligned bounded integer `seats` (`1..500`, preserving `>100` on Enterprise), and
 * optional canonical allowlisted `src` — ZERO PII or free-form strings — and omits
 * empty/invalid parameters fail-closed with no dangling `?`.
 */
export function buildOnboardingTimelineShareUrl(
  opts?: {
    readonly plan?: unknown;
    readonly seats?: unknown;
    readonly src?: PlanAttributionSource | null;
  } | null,
): string {
  if (opts === null || typeof opts !== "object" || Array.isArray(opts)) {
    return `${ONBOARDING_TIMELINE_SHARE_BASE_URL}#${ONBOARDING_TIMELINE_HASH}`;
  }
  const plan = normalizeOnboardingTimelinePlanQuery(readSafeOwnField(opts, "plan"));
  const validatedSeats = normalizeOnboardingTimelineSeatsQuery(readSafeOwnField(opts, "seats"));
  const alignedSeats = alignTimelineSeatsWithPlan(validatedSeats, plan);
  const rawSrc = readSafeOwnField(opts, "src");
  const src = isPlanAttributionSource(rawSrc) ? rawSrc : null;

  const params = new URLSearchParams();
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
    ? `${ONBOARDING_TIMELINE_SHARE_BASE_URL}?${qs}#${ONBOARDING_TIMELINE_HASH}`
    : `${ONBOARDING_TIMELINE_SHARE_BASE_URL}#${ONBOARDING_TIMELINE_HASH}`;
}

/**
 * Pure, prototype-safe outbound bridge search builder for `/for-agencies#onboarding-timeline`.
 * - Validates `seats` strictly inside `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` fail-closed.
 * - Preserves exact seat counts whenever they match the active timeline tier (including `>100`
 *   seats on Enterprise); aligns mismatched seat counts to `initialStaffSeatsForPlan(planId)` so
 *   outbound `/pricing`, `/compare`, `/docs#migration-checklist`, and `/security#security-inspector`
 *   links never contradict the selected tier.
 * - Never attaches `seats` to `ctaSearch` (auth routes `/sign-up`, `/select-agency`, `/app/settings`
 *   stay strictly `plan` + `src`).
 */
export function buildOnboardingTimelineBridgeSearches(
  input?: OnboardingTimelineBridgeSearchInput | unknown,
): OnboardingTimelineBridgeSearches {
  const planId = normalizeOnboardingTimelineTier(readSafeOwnField(input, "planId"));
  const src = normalizePlanAttributionSource(readSafeOwnField(input, "src"));
  const validatedSeats = normalizeOnboardingTimelineSeatsQuery(readSafeOwnField(input, "seats"));
  const forwardedSeats = alignTimelineSeatsWithPlan(validatedSeats, planId);

  const ctaSearch = buildMarketingSearch(planId, src);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: planId,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const compareRoiSearch = buildCompareHubSearch(
    planId,
    src,
    null,
    forwardedSeats !== null ? { seats: forwardedSeats } : undefined,
  );
  // Type-only DocsSearch & SecuritySearch construction keeps bundle DAG minimal (zero runtime
  // import of mc-agent-cli-builder.ts or security-inspector.ts into /for-agencies).
  const docsChecklistSearch: DocsSearch = {
    ...ctaSearch,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  };
  const securityInspectorSearch: SecuritySearch = {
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
    docsChecklistSearch,
    securityInspectorSearch,
  };
}

export type RolloutBridgeSearchInput =
  | {
      readonly planId?: unknown;
      readonly src?: unknown;
      readonly seats?: unknown;
    }
  | null
  | undefined;

export type RolloutBridgeSearches = {
  readonly effectivePlan: PlanId | null;
  readonly src: PlanAttributionSource | null;
  readonly forwardedSeats: number | null;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly forAgenciesSearch: ForAgenciesSearch;
  readonly compareRoiSearch: CompareHubSearch;
  readonly pricingEstimatorSearch: PricingSearch;
};

/**
 * Pure, prototype-safe outbound bridge search builder for `#rollout-bridge` strips mounted on
 * `/pricing`, `/use-cases`, `/security`, and `/docs`.
 * - Preserves plan-free `{ src }` defaults when neither `planId` nor `seats` is provided.
 * - Derives `effectivePlan` from `seats` when `planId` is omitted, and aligns mismatched
 *   `seats` to `initialStaffSeatsForPlan(effectivePlan)` so downstream routes never hydrate a
 *   contradictory tier.
 * - Carries validated bounded `seats` strictly onto `/for-agencies#onboarding-timeline`,
 *   `/compare#roi-worksheet`, and `/pricing#plan-estimator` — never onto auth or `/docs` links.
 */
export function buildRolloutBridgeSearches(
  input?: RolloutBridgeSearchInput | unknown,
): RolloutBridgeSearches {
  const normalizedPlan = normalizePlanIntent(readSafeOwnField(input, "planId"));
  const src = normalizePlanAttributionSource(readSafeOwnField(input, "src"));
  const validatedSeats = normalizePricingSeatsQuery(readSafeOwnField(input, "seats"));
  const effectivePlan: PlanId | null =
    normalizedPlan ?? (validatedSeats !== null ? recommendAgencyPlan(validatedSeats).planId : null);
  const forwardedSeats =
    validatedSeats !== null
      ? effectivePlan !== null && recommendAgencyPlan(validatedSeats).planId !== effectivePlan
        ? initialStaffSeatsForPlan(effectivePlan)
        : validatedSeats
      : null;

  const ctaSearch = buildMarketingSearch(effectivePlan, src);
  const forAgenciesSearch = buildForAgenciesSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const compareRoiSearch = buildCompareHubSearch(
    effectivePlan,
    src,
    null,
    forwardedSeats !== null ? { seats: forwardedSeats } : undefined,
  );
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });

  return {
    effectivePlan,
    src,
    forwardedSeats,
    ctaSearch,
    forAgenciesSearch,
    compareRoiSearch,
    pricingEstimatorSearch,
  };
}

function sanitizeTimelineMarkdownText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replaceAll("->", "→")
    .replace(/<title>/gi, "title tag")
    .replace(/<meta\s+name="description">/gi, "meta description tag")
    .replace(/<(?=\s*\d)/g, "under ")
    .replace(/>(?=\s*\d)/g, "over ")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .replace(/\]\s*\(/g, "] (")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const TIMELINE_CONTROL_OR_BIDI_RE =
  /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;

function parseExplicitTimelinePlan(raw: unknown): PlanId | null {
  if (typeof raw !== "string" || TIMELINE_CONTROL_OR_BIDI_RE.test(raw)) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  return isPlanId(normalized) ? normalized : null;
}

function readSafePlanInput(input: unknown): unknown {
  if (typeof input === "string") {
    return input;
  }
  return readSafeOwnField(input, "planId");
}

export type OnboardingTimelineMarkdownInput =
  | PlanId
  | { readonly planId?: unknown; readonly seats?: unknown }
  | null
  | undefined;

export type OnboardingTimelineMarkdownOptions = {
  readonly seats?: unknown;
};

/**
 * Pure, deterministic, zero-PII partner-ready Markdown rollout timeline export for
 * `#onboarding-timeline` on `/for-agencies`.
 *
 * Re-validates tier and optional bounded `seats` fail-closed via `evaluateOnboardingTimeline`
 * (discarding forged derived fields, prototype objects, and throwing getters), grounds every
 * tier price and seat allowance strictly in `PLANS`, appends a canonical reopen link carrying
 * strictly closed-allowlist `plan` and optional tier-aligned `seats` (unconditionally omitting
 * `src`), and emits zero PII or invented competitor pricing.
 */
export function formatOnboardingTimelineMarkdown(
  input?: OnboardingTimelineMarkdownInput | unknown,
  options?: OnboardingTimelineMarkdownOptions | null,
): string {
  const ownOptionSeats = readSafeOwnField(options, "seats");
  const rawSeats =
    ownOptionSeats !== undefined ? ownOptionSeats : readSafeOwnField(input, "seats");
  const validatedSeats = normalizeOnboardingTimelineSeatsQuery(rawSeats);
  const explicitPlan = parseExplicitTimelinePlan(readSafePlanInput(input));
  const resolvedPlan: PlanId =
    explicitPlan ??
    (validatedSeats !== null
      ? recommendAgencyPlan(validatedSeats).planId
      : DEFAULT_ONBOARDING_TIMELINE_TIER);
  const evaluation = evaluateOnboardingTimeline(resolvedPlan);
  const alignedSeats = alignTimelineSeatsWithPlan(validatedSeats, evaluation.planId);
  const reopenUrl = buildOnboardingTimelineShareUrl({
    plan: evaluation.planId,
    ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
  });

  const lines: string[] = [
    `## Mission Control OS — First-Week Agency Rollout Timeline (${sanitizeTimelineMarkdownText(evaluation.plan.label)})`,
    "",
    "> Generated client-side from the Mission Control OS first-week self-paced rollout planner (zero PII, zero outbound network requests, zero fabricated ROI projections, grounded strictly in verified shipped modules and live flat-tier pricing).",
    "",
    "### Target Flat Monthly Tier & Rollout Profile",
    `- Selected tier: ${sanitizeTimelineMarkdownText(evaluation.plan.label)} — $${evaluation.plan.priceMonthly}/mo (up to ${evaluation.plan.seats} Clerk-synced agency staff seats · ${sanitizeTimelineMarkdownText(evaluation.seatRangeLabel)})`,
    `- Agency profile: ${sanitizeTimelineMarkdownText(evaluation.teamProfile)}`,
    `- Rollout focus: ${sanitizeTimelineMarkdownText(evaluation.rolloutGoal)}`,
    "- Free exploration: Create your Clerk Organization and Self Client workspace free (no credit card required) before activating billing in Stripe Checkout.",
    "- Isolated Client Portal (/portal): Unlimited external client stakeholders at $0/mo extra outside Clerk staff seats.",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees on agency hardware.",
    "",
    "### Self-Paced Day 1 → Day 7 Rollout Sequence",
  ];

  for (const phase of evaluation.phases) {
    lines.push(
      `- **${sanitizeTimelineMarkdownText(phase.dayWindow)} — ${sanitizeTimelineMarkdownText(phase.title)}** (\`${sanitizeTimelineMarkdownText(phase.routeHint)}\`): ${sanitizeTimelineMarkdownText(phase.deliverable)}. ${sanitizeTimelineMarkdownText(phase.detail)}`,
    );
  }

  lines.push("", "### Published Mission Control OS Flat Monthly Plans");
  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${sanitizeTimelineMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeTimelineMarkdownText(plan.summary)})`,
    );
  }

  lines.push(
    `- Reopen this rollout timeline: ${reopenUrl}`,
    "- Confirm launch prerequisites: https://mc.hustlelaunch.com/docs#migration-checklist",
    "- Benchmark your full stack ROI: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- Explore agency workflows & pricing: https://mc.hustlelaunch.com/for-agencies",
    `- Custom 100+ seat inquiries: ${evaluation.salesEmail}`,
  );

  return lines.join("\n");
}
