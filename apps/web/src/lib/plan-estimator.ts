/**
 * Pure Agency Seat & Plan Estimator logic derived strictly from `apps/web/convex/lib/plans.ts`.
 * Zero React/Convex runtime imports — safe in SSR, browser components, and bun unit tests.
 */

import {
  PLAN_ORDER,
  PLANS,
  type PlanCatalogEntry,
  type PlanId,
} from "../../convex/lib/plans";

export const ESTIMATOR_SALES_EMAIL = "sales@hustlelaunch.com";
export const ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT =
  "Mission Control OS Enterprise (100+ agency staff seats)";

export const MIN_STAFF_SEATS = 1;
export const MAX_STAFF_SEATS_INPUT = 500;
export const DEFAULT_STAFF_SEATS = 5;

export const MIN_CLIENT_PORTAL_USERS = 1;
export const MAX_CLIENT_PORTAL_USERS_INPUT = 1000;
export const MAX_CLIENT_PORTAL_SLIDER = 200;
export const DEFAULT_CLIENT_PORTAL_USERS = 20;

export const STAFF_SEAT_PRESETS = [3, 10, 25, 50, 101] as const;
export const CLIENT_PORTAL_PRESETS = [10, 25, 75, 200] as const;

export type AgencyPlanRecommendation = {
  readonly staffSeats: number;
  readonly clientPortalUsers: number;
  readonly planId: PlanId;
  readonly plan: PlanCatalogEntry;
  readonly includedStaffSeats: number;
  readonly headroomSeats: number;
  readonly exceedsEnterpriseSeats: boolean;
  readonly extraSeatsNeeded: number;
  readonly monthlyPrice: number;
  readonly effectivePerSeatMonthly: number | null;
  readonly totalPeopleCovered: number;
  readonly salesEmail: string;
};

/**
 * Strict, non-throwing finite number parser (accepts finite numbers or trimmed numeric strings only;
 * rejects booleans, empty strings, symbols, null-prototype objects, NaN, and Infinity; normalizes -0 to 0).
 */
function parseSafeEstimatorNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return Object.is(raw, -0) ? 0 : raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return null;
    return Object.is(parsed, -0) ? 0 : parsed;
  }
  return null;
}

/**
 * Clamp arbitrary user input to a safe positive integer staff seat count.
 */
export function clampStaffSeats(raw: unknown): number {
  const num = parseSafeEstimatorNumber(raw);
  if (num === null) return MIN_STAFF_SEATS;
  const rounded = Math.round(num);
  if (rounded < MIN_STAFF_SEATS) return MIN_STAFF_SEATS;
  if (rounded > MAX_STAFF_SEATS_INPUT) return MAX_STAFF_SEATS_INPUT;
  return rounded;
}

/**
 * Clamp arbitrary user input to a safe non-negative integer client portal user count.
 */
export function clampClientPortalUsers(raw: unknown): number {
  const num = parseSafeEstimatorNumber(raw);
  if (num === null) return MIN_CLIENT_PORTAL_USERS;
  const rounded = Math.round(num);
  if (rounded <= 0) return 0;
  if (rounded > MAX_CLIENT_PORTAL_USERS_INPUT) return MAX_CLIENT_PORTAL_USERS_INPUT;
  return rounded;
}

/**
 * Deterministic SSR-safe initial staff seat value when landing with `?plan=starter|pro|enterprise`.
 */
export function initialStaffSeatsForPlan(plan?: PlanId | null): number {
  if (plan === "starter") return PLANS.starter.seats;
  if (plan === "pro") return DEFAULT_STAFF_SEATS;
  if (plan === "enterprise") return 25;
  return DEFAULT_STAFF_SEATS;
}

/**
 * Recommend the smallest Mission Control OS plan whose Clerk-synced staff seat allowance
 * covers `staffSeats`. External Client Portal users stay outside agency staff seats and
 * NEVER change the recommended plan or monthly price.
 */
export function recommendAgencyPlan(
  rawStaffSeats: unknown,
  rawClientPortalUsers: unknown = DEFAULT_CLIENT_PORTAL_USERS,
): AgencyPlanRecommendation {
  const staffSeats = clampStaffSeats(rawStaffSeats);
  const clientPortalUsers = clampClientPortalUsers(rawClientPortalUsers);

  let matchedPlanId: PlanId | null = null;
  for (const id of PLAN_ORDER) {
    if (staffSeats <= PLANS[id].seats) {
      matchedPlanId = id;
      break;
    }
  }

  const exceedsEnterpriseSeats = matchedPlanId === null;
  const planId: PlanId = matchedPlanId ?? PLAN_ORDER[PLAN_ORDER.length - 1]!;
  const plan = PLANS[planId];
  const headroomSeats = exceedsEnterpriseSeats ? 0 : Math.max(0, plan.seats - staffSeats);
  const extraSeatsNeeded = exceedsEnterpriseSeats ? staffSeats - plan.seats : 0;

  return {
    staffSeats,
    clientPortalUsers,
    planId,
    plan,
    includedStaffSeats: plan.seats,
    headroomSeats,
    exceedsEnterpriseSeats,
    extraSeatsNeeded,
    monthlyPrice: plan.priceMonthly,
    // Do not divide $699 across >100 seats when Enterprise caps at 100 Clerk staff seats
    effectivePerSeatMonthly: exceedsEnterpriseSeats
      ? null
      : Math.round((plan.priceMonthly / staffSeats) * 100) / 100,
    totalPeopleCovered: staffSeats + clientPortalUsers,
    salesEmail: ESTIMATOR_SALES_EMAIL,
  };
}

/**
 * Piecewise non-linear slider mapping (0..100 slider track -> 1..101+ staff seats) so
 * Starter (1-3), Agency Pro (4-15), Enterprise (16-100), and 100+ each receive balanced
 * thumb track width on 375px mobile screens.
 */
export const STAFF_SLIDER_MAX = 100;

export function sliderPositionToStaffSeats(pos: number): number {
  const clamped = Number.isFinite(pos) ? Math.max(0, Math.min(STAFF_SLIDER_MAX, Math.round(pos))) : 0;
  // 0..20 -> 1..3 (Starter zone)
  if (clamped <= 20) {
    return Math.min(3, Math.max(1, 1 + Math.round((clamped / 20) * 2)));
  }
  // 21..50 -> 4..15 (Agency Pro zone)
  if (clamped <= 50) {
    const ratio = (clamped - 21) / 29;
    return Math.min(15, Math.max(4, 4 + Math.round(ratio * 11)));
  }
  // 51..90 -> 16..100 (Enterprise zone)
  if (clamped <= 90) {
    const ratio = (clamped - 51) / 39;
    return Math.min(100, Math.max(16, 16 + Math.round(ratio * 84)));
  }
  // 91..100 -> 101..120 (Enterprise + custom volume zone)
  const ratio = (clamped - 91) / 9;
  return Math.min(120, Math.max(101, 101 + Math.round(ratio * 19)));
}

export function staffSeatsToSliderPosition(seats: number): number {
  const s = clampStaffSeats(seats);
  if (s <= 3) {
    return Math.round(((s - 1) / 2) * 20);
  }
  if (s <= 15) {
    return 21 + Math.round(((s - 4) / 11) * 29);
  }
  if (s <= 100) {
    return 51 + Math.round(((s - 16) / 84) * 39);
  }
  const capped = Math.min(120, s);
  return 91 + Math.round(((capped - 101) / 19) * 9);
}

function sanitizePlanEstimatorMarkdownText(raw: string): string {
  return raw
    .replaceAll("->", "→")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .trim();
}

export type PlanEstimatorMarkdownInput =
  | {
      readonly staffSeats?: unknown;
      readonly clientPortalUsers?: unknown;
    }
  | null
  | undefined;

/**
 * Pure, deterministic, zero-PII partner-ready Markdown seat & plan sizing summary for
 * `#plan-estimator` (`/pricing` and `/for-agencies`).
 *
 * Re-validates all inputs fail-closed via `recommendAgencyPlan` (discarding forged derived
 * fields, arrays, prototype properties, symbols, and non-finite inputs), grounds every tier
 * price and seat cap strictly in `PLANS` (`$0 / $99 / $299 / $699`), highlights how external
 * `/portal` client accounts stay outside paid staff seats, and emits zero outbound requests
 * or invented competitor pricing.
 */
export function formatPlanEstimatorMarkdown(
  inputOrStaffSeats?: PlanEstimatorMarkdownInput | number,
  rawClientPortalUsers?: unknown,
): string {
  let staffInput: unknown = DEFAULT_STAFF_SEATS;
  let clientInput: unknown = DEFAULT_CLIENT_PORTAL_USERS;

  if (typeof inputOrStaffSeats === "number") {
    staffInput = inputOrStaffSeats;
    if (rawClientPortalUsers !== undefined) {
      clientInput = rawClientPortalUsers;
    }
  } else if (
    inputOrStaffSeats !== null &&
    typeof inputOrStaffSeats === "object" &&
    !Array.isArray(inputOrStaffSeats)
  ) {
    const recObj = inputOrStaffSeats as Record<string, unknown>;
    if (
      Object.prototype.hasOwnProperty.call(recObj, "staffSeats") &&
      recObj.staffSeats !== undefined
    ) {
      staffInput = recObj.staffSeats;
    }
    if (rawClientPortalUsers !== undefined) {
      clientInput = rawClientPortalUsers;
    } else if (
      Object.prototype.hasOwnProperty.call(recObj, "clientPortalUsers") &&
      recObj.clientPortalUsers !== undefined
    ) {
      clientInput = recObj.clientPortalUsers;
    }
  } else if (inputOrStaffSeats !== undefined && inputOrStaffSeats !== null) {
    staffInput = inputOrStaffSeats;
    if (rawClientPortalUsers !== undefined) {
      clientInput = rawClientPortalUsers;
    }
  } else if (rawClientPortalUsers !== undefined) {
    clientInput = rawClientPortalUsers;
  }

  const rec = recommendAgencyPlan(staffInput, clientInput);
  const staffWord = rec.staffSeats === 1 ? "seat" : "seats";
  const clientWord = rec.clientPortalUsers === 1 ? "user" : "users";

  const lines: string[] = [
    "## Mission Control OS — Agency Seat & Plan Sizing Summary",
    "",
    "> Generated client-side from the Mission Control OS Agency Seat & Plan Estimator (zero PII, zero outbound network requests, grounded strictly in live flat-tier pricing).",
    "",
    "### Team & Client Portal Sizing",
    `- Internal agency staff seats (Clerk Organization): ${rec.staffSeats} ${staffWord}`,
    `- External Client Portal users (/portal): ${rec.clientPortalUsers} ${clientWord} ($0/mo extra — isolated outside Clerk staff seats)`,
    `- Total active staff & client people covered: ${rec.totalPeopleCovered}`,
    "",
    "### Recommended Mission Control OS Tier",
  ];

  if (rec.exceedsEnterpriseSeats) {
    const extraWord = rec.extraSeatsNeeded === 1 ? "seat" : "seats";
    lines.push(
      `- Recommended tier: ${sanitizePlanEstimatorMarkdownText(rec.plan.label)} ($${rec.monthlyPrice}/mo base for up to ${rec.includedStaffSeats} Clerk-synced staff seats) + custom seat volume (+${rec.extraSeatsNeeded} extra ${extraWord} via ${rec.salesEmail})`,
      `- Custom volume note: Above ${rec.includedStaffSeats} internal staff seats, contact ${rec.salesEmail} for custom Enterprise volume pricing instead of extrapolating base-tier math.`,
    );
  } else {
    const headroomPhrase =
      rec.headroomSeats > 0
        ? `${rec.headroomSeats} ${rec.headroomSeats === 1 ? "seat" : "seats"} of staff headroom included`
        : "at full tier staff seat capacity (upgrade anytime in the Stripe Billing Portal)";
    lines.push(
      `- Recommended tier: ${sanitizePlanEstimatorMarkdownText(rec.plan.label)} — $${rec.monthlyPrice}/mo (up to ${rec.includedStaffSeats} Clerk-synced staff seats; ${headroomPhrase})`,
    );
  }

  lines.push(
    "- External Client Portal isolation (/portal): Unlimited external client stakeholders at $0/mo extra — Admin-managed Convex email grants keep clients outside your Clerk staff org so client growth never bumps your monthly tier.",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees (runs on agency hardware with Playwright CWV sampling or fast HTTP fallback).",
    "- Included modules on every flat tier: Local crawler, Dual Agency & Client CRM, delivery projects & tasks, 1–12 week social approval calendar, saved audit reports with CSV export, automations, and /portal.",
    "",
    "### Published Mission Control OS Flat Monthly Plans",
  );

  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${sanitizePlanEstimatorMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizePlanEstimatorMarkdownText(plan.summary)})`,
    );
  }

  lines.push(
    "- Explore free without a credit card: https://mc.hustlelaunch.com/pricing",
    "- Model your full stack ROI: https://mc.hustlelaunch.com/compare#roi-worksheet",
    `- Custom 100+ seat inquiries: ${rec.salesEmail}`,
  );

  return lines.join("\n");
}
