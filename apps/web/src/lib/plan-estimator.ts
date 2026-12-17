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
 * Clamp arbitrary user input to a safe positive integer staff seat count.
 */
export function clampStaffSeats(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return MIN_STAFF_SEATS;
  const rounded = Math.round(num);
  if (rounded < MIN_STAFF_SEATS) return MIN_STAFF_SEATS;
  if (rounded > MAX_STAFF_SEATS_INPUT) return MAX_STAFF_SEATS_INPUT;
  return rounded;
}

/**
 * Clamp arbitrary user input to a safe non-negative/positive integer client portal user count.
 */
export function clampClientPortalUsers(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return MIN_CLIENT_PORTAL_USERS;
  const rounded = Math.round(num);
  if (rounded < 0) return 0;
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
