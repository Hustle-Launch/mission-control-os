/**
 * Canonical Mission Control OS subscription plan catalog (SSOT).
 *
 * Pure TypeScript with zero Convex runtime imports — safe to import from
 * Convex functions, TanStack Start / Vite routes, Node API stubs, and unit tests.
 */

export const PLAN_ORDER = ["starter", "pro", "enterprise"] as const;

export type PlanId = (typeof PLAN_ORDER)[number];

export type PlanCatalogEntry = {
  readonly id: PlanId;
  readonly label: string;
  readonly priceMonthly: number;
  readonly seats: number;
  readonly summary: string;
  readonly featured: boolean;
};

/** Default team seat allowance before subscribing or after cancellation. */
export const DEFAULT_FREE_SEATS = 3;

export const PLANS: Record<PlanId, PlanCatalogEntry> = {
  starter: {
    id: "starter",
    label: "Starter",
    priceMonthly: 99,
    seats: 3,
    summary: "Solo operators & boutique SEO teams",
    featured: false,
  },
  pro: {
    id: "pro",
    label: "Agency Pro",
    priceMonthly: 299,
    seats: 15,
    summary: "Growing multi-client delivery teams",
    featured: true,
  },
  enterprise: {
    id: "enterprise",
    label: "Enterprise",
    priceMonthly: 699,
    seats: 100,
    summary: "Multi-location agencies at scale",
    featured: false,
  },
} as const;

/**
 * Strict literal allowlist check (never `value in PLANS`, preventing prototype key hits).
 */
export function isPlanId(value: unknown): value is PlanId {
  return value === "starter" || value === "pro" || value === "enterprise";
}

/**
 * Normalize query-param / storage plan intent strings into a canonical PlanId or null.
 */
export function normalizePlanIntent(raw: unknown): PlanId | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  return isPlanId(normalized) ? normalized : null;
}

/**
 * Resolve authoritative team seat allowance for a subscription.
 *
 * Paid tier seats (3 / 15 / 100) are granted strictly for `"active"` or `"trialing"`
 * subscriptions — preventing unpaid Stripe `"incomplete"` / `"unpaid"` / `"paused"`
 * states (which map to `"past_due"`) from escalating seat caps before payment clears.
 * Active subscriptions with `cancelAtPeriodEnd: true` remain `"active"` and retain
 * full tier seats until the period ends and transitions to `"canceled"`.
 */
export function resolvePlanSeats(plan: unknown, status: unknown): number {
  if (!isPlanId(plan) || typeof status !== "string") {
    return DEFAULT_FREE_SEATS;
  }
  const normalizedStatus = status.trim();
  if (normalizedStatus === "active" || normalizedStatus === "trialing") {
    return PLANS[plan].seats;
  }
  return DEFAULT_FREE_SEATS;
}

/**
 * Resolve authoritative team seats for a subscription row given whether Stripe is configured.
 * Whenever Stripe is configured (`test`, `live`, or `invalid` — anything other than unconfigured dev),
 * leftover `sub_mock_*` rows never grant paid tier seats and always fall back to `DEFAULT_FREE_SEATS`.
 */
export function computeAuthoritativeSeats(
  sub: { plan?: string | null; status?: string | null; stripeSubscriptionId?: string | null } | null | undefined,
  stripeConfigured: boolean,
): number {
  if (!sub) return DEFAULT_FREE_SEATS;
  const trimmedSubId = sub.stripeSubscriptionId?.trim() ?? "";
  if (stripeConfigured && trimmedSubId.startsWith("sub_mock_")) {
    return DEFAULT_FREE_SEATS;
  }
  return resolvePlanSeats(sub.plan, sub.status);
}
