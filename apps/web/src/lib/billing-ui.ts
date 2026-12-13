/**
 * Pure, skew-safe billing UI helpers for `/app/settings`.
 *
 * Designed to stay total and fail-closed across both pre- and post-deploy
 * Convex `billing.getMine` / `createCheckoutSession` / `createPortalSession`
 * payload shapes without assuming optional capability flags are populated.
 */

import {
  DEFAULT_FREE_SEATS,
  PLAN_ORDER,
  PLANS,
  resolvePlanSeats,
  type PlanId,
} from "../../convex/lib/plans";

export { DEFAULT_FREE_SEATS, PLAN_ORDER, PLANS, type PlanId };

export type PlanMeta = {
  label: string;
  priceMonthly: number;
  seats: number;
  summary?: string;
  featured?: boolean;
};

export type BillingLike = {
  plan?: PlanId | null;
  status?: string | null;
  catalog?: Record<PlanId, PlanMeta>;
  seatLimit?: number | null;
  clerkSyncedSeats?: number | null;
  currentPeriodEnd?: number | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  hasCustomer?: boolean | null;
  hasLiveSubscription?: boolean | null;
  cancelAtPeriodEnd?: boolean | null;
  stripeConfigured?: boolean | null;
  stripeMode?: string | null;
};

export type CancellationPath =
  | "none"
  | "mock"
  | "portal"
  | "portal_scheduled"
  | "support";

export type PlanCardMode = "portal" | "support" | "checkout";

export type RedirectUrlResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Fallback plan labels, monthly rates, and seat counts imported from canonical SSOT (`convex/lib/plans.ts`).
 */
export const FALLBACK_PLAN_META = PLANS;

export const DEFAULT_STRIPE_REDIRECT_HOSTS: readonly string[] = [
  "checkout.stripe.com",
  "billing.stripe.com",
];

/**
 * Non-terminal Stripe subscription statuses that block starting a duplicate
 * Stripe Checkout session (includes `"incomplete"` to match webhook mapping
 * to `past_due` during the 23-hour payment confirmation window).
 */
export const NON_TERMINAL_SUB_STATUSES: ReadonlySet<string> = new Set([
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
]);

export const PAYMENT_RECOVERY_STATUSES: ReadonlySet<string> = new Set([
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
]);

export const TERMINAL_OR_EMPTY_STATUSES: ReadonlySet<string> = new Set([
  "none",
  "canceled",
  "incomplete_expired",
]);

const NON_RENEWING_STATUSES: ReadonlySet<string> = new Set([
  "paused",
  "incomplete",
  "unpaid",
]);

export function getPlanDisplayMeta(
  billing: BillingLike | null | undefined,
  plan: PlanId,
): { label: string; priceMonthly: number; seats: number; summary: string; featured: boolean } {
  const fromCatalog = billing?.catalog?.[plan];
  const fallback = FALLBACK_PLAN_META[plan];
  return {
    label: fromCatalog?.label ?? fallback.label,
    priceMonthly:
      typeof fromCatalog?.priceMonthly === "number" && Number.isFinite(fromCatalog.priceMonthly)
        ? fromCatalog.priceMonthly
        : fallback.priceMonthly,
    seats: fromCatalog?.seats ?? fallback.seats,
    summary: fromCatalog?.summary ?? fallback.summary,
    featured: fromCatalog?.featured ?? fallback.featured,
  };
}

/**
 * Skew-safe effective team seat allowance: prefers server `seatLimit`, otherwise derives
 * from `resolvePlanSeats(billing.plan, billing.status)` (defaulting to `DEFAULT_FREE_SEATS`).
 */
export function getEffectiveSeatLimit(billing: BillingLike | null | undefined): number {
  if (
    typeof billing?.seatLimit === "number" &&
    Number.isSafeInteger(billing.seatLimit) &&
    billing.seatLimit >= 1
  ) {
    return billing.seatLimit;
  }
  return resolvePlanSeats(billing?.plan, billing?.status);
}

/**
 * Pure detector for Clerk Organization seat-cap drift (including Clerk's `0` unlimited sentinel).
 * Suppressed for loading state, dev-mock mode, and `sub_mock_*` subscriptions (trimmed).
 */
export function hasSeatSyncDrift(opts: {
  billingLoaded: boolean;
  showDevMock: boolean;
  billing: BillingLike | null | undefined;
  clerkMaxSeats: number | null;
}): boolean {
  const { billingLoaded, showDevMock, billing, clerkMaxSeats } = opts;
  if (!billingLoaded || showDevMock) return false;
  const trimmedSubId =
    typeof billing?.stripeSubscriptionId === "string"
      ? billing.stripeSubscriptionId.trim()
      : "";
  if (trimmedSubId.startsWith("sub_mock_")) return false;

  const effectiveSeatLimit = getEffectiveSeatLimit(billing);
  const liveSub = hasLiveStripeSub(billing);
  const syncedSeats = billing?.clerkSyncedSeats;

  return (
    (liveSub && syncedSeats == null) ||
    (syncedSeats != null && syncedSeats !== effectiveSeatLimit) ||
    (clerkMaxSeats !== null && clerkMaxSeats !== effectiveSeatLimit)
  );
}

/**
 * Skew-safe check for a real (non-mock) Stripe customer ID.
 * When `stripeCustomerId` is present on the DTO (including `null` or `""`),
 * it is authoritative so `cus_mock_*` can never be masked by a stale boolean.
 */
export function hasStripeCustomer(billing: BillingLike | null | undefined): boolean {
  if (!billing) return false;
  if (billing.stripeCustomerId !== undefined) {
    if (typeof billing.stripeCustomerId !== "string") return false;
    const trimmed = billing.stripeCustomerId.trim();
    return trimmed.length > 0 && !trimmed.startsWith("cus_mock_");
  }
  return Boolean(billing.hasCustomer);
}

/**
 * Skew-safe check for a real (non-mock) Stripe subscription ID.
 * When `stripeSubscriptionId` is present on the DTO (including `null` or `""`),
 * it is authoritative so `sub_mock_*` can never be masked by a stale boolean.
 */
export function hasLiveStripeSub(billing: BillingLike | null | undefined): boolean {
  if (!billing) return false;
  if (billing.stripeSubscriptionId !== undefined) {
    if (typeof billing.stripeSubscriptionId !== "string") return false;
    const trimmed = billing.stripeSubscriptionId.trim();
    return trimmed.length > 0 && !trimmed.startsWith("sub_mock_");
  }
  return Boolean(billing.hasLiveSubscription);
}

/**
 * Local dev-mock activation & cancellation are strictly restricted to environments
 * where `stripeConfigured === false` AND no real Stripe subscription or customer exists,
 * preventing `mockActivate` from ever clobbering real Stripe IDs.
 */
export function canUseDevMock(billing: BillingLike | null | undefined): boolean {
  if (!billing) return false;
  return (
    billing.stripeConfigured === false &&
    !hasLiveStripeSub(billing) &&
    !hasStripeCustomer(billing)
  );
}

export function normalizeBillingStatus(billing: BillingLike | null | undefined): string {
  const raw = typeof billing?.status === "string" ? billing.status.trim() : "";
  return raw.length > 0 ? raw : "none";
}

export function isPaymentRecoveryStatus(status: string): boolean {
  const s = status.trim();
  return s.length > 0 && PAYMENT_RECOVERY_STATUSES.has(s);
}

export function isCurrentPlanStatus(status: string): boolean {
  const s = status.trim();
  return s.length > 0 && !TERMINAL_OR_EMPTY_STATUSES.has(s);
}

/**
 * Whether an agency currently has a cancellable subscription record.
 * Checks `(plan || hasLiveSub)` so a live subscriber on an unmapped/legacy
 * Stripe price is never locked out of cancellation.
 */
export function canCancelSubscription(billing: BillingLike | null | undefined): boolean {
  if (!billing) return false;
  const status = normalizeBillingStatus(billing);
  if (TERMINAL_OR_EMPTY_STATUSES.has(status)) return false;
  return Boolean(billing.plan || hasLiveStripeSub(billing));
}

/**
 * Total partition for the subscription cancellation UI path:
 * - `"none"` — no active/cancellable subscription
 * - `"mock"` — strictly local dev (`stripeConfigured === false`) with no live sub or customer
 * - `"portal_scheduled"` — live Stripe customer whose sub is already set to cancel at period end
 * - `"portal"` — live Stripe customer routed to Stripe Billing Portal (period-end cancellation)
 * - `"support"` — fallback (`billing@hustlelaunch.com`) when customer/Stripe config is unavailable
 */
export function resolveCancellationPath(
  billing: BillingLike | null | undefined,
  showDevMock: boolean,
): CancellationPath {
  if (!canCancelSubscription(billing)) return "none";
  const liveSub = hasLiveStripeSub(billing);
  const customer = hasStripeCustomer(billing);
  if (showDevMock && !liveSub && !customer) return "mock";
  if (customer && !showDevMock) {
    return billing?.cancelAtPeriodEnd ? "portal_scheduled" : "portal";
  }
  return "support";
}

/**
 * Total 3-way partition for plan card primary buttons so active/delinquent
 * subscriptions (including skewed payloads omitting `stripeSubscriptionId`)
 * never fall through to duplicate Stripe Checkout:
 * - `"portal"` — active/non-terminal live sub with usable Stripe customer (not dev-mock)
 * - `"support"` — active/non-terminal sub without usable Portal access (blocks duplicate Checkout)
 * - `"checkout"` — eligible to start a new Stripe Checkout session
 */
export function resolvePlanCardMode(
  billing: BillingLike | null | undefined,
  showDevMock: boolean,
): PlanCardMode {
  if (!billing) return "checkout";
  const status = normalizeBillingStatus(billing);
  if (!NON_TERMINAL_SUB_STATUSES.has(status)) return "checkout";

  const liveSub = hasLiveStripeSub(billing);
  const customer = hasStripeCustomer(billing);
  const subFieldsOmitted =
    billing.stripeSubscriptionId === undefined && billing.hasLiveSubscription === undefined;

  if (liveSub || customer || (!showDevMock && subFieldsOmitted && Boolean(billing.plan))) {
    return customer && !showDevMock ? "portal" : "support";
  }
  return "checkout";
}

/**
 * Format renewal / cancellation / end-date suffix for the billing status line.
 * Guards against non-finite or out-of-range timestamps and suppresses misleading
 * "renews" text for paused / unpaid / incomplete subscriptions.
 */
export function formatPeriodLabel(opts: {
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: number | null | undefined;
}): string {
  if (typeof opts.currentPeriodEnd !== "number" || !Number.isFinite(opts.currentPeriodEnd)) {
    return "";
  }
  if (opts.currentPeriodEnd === 0) return "";
  const date = new Date(opts.currentPeriodEnd);
  if (Number.isNaN(date.getTime())) return "";

  const dateStr = date.toLocaleDateString();
  const status = opts.status.trim();
  if (status === "canceled" || status === "incomplete_expired") {
    return ` · ended ${dateStr}`;
  }
  if (opts.cancelAtPeriodEnd) return ` · cancels ${dateStr}`;
  if (status === "trialing") return ` · trial ends ${dateStr}`;
  if (NON_RENEWING_STATUSES.has(status)) return "";
  return ` · renews ${dateStr}`;
}

/**
 * Validate redirect URLs returned by `createCheckoutSession` / `createPortalSession`.
 * - If `ok` is present on the response object, strictly requires `ok === true`.
 * - If `ok` is omitted (deployment skew), accepts `{ url }` only when `url` parses
 *   with no base URL to an `https:` URL on an allowlisted Stripe host with default
 *   port and no embedded credentials.
 */
export function extractBillingRedirectUrl(
  res: unknown,
  fallbackError: string,
  allowedHosts: readonly string[] = DEFAULT_STRIPE_REDIRECT_HOSTS,
): RedirectUrlResult {
  if (!res || typeof res !== "object") {
    return { ok: false, error: fallbackError };
  }
  const obj = res as { ok?: unknown; url?: unknown; error?: unknown };
  const errText =
    typeof obj.error === "string" && obj.error.trim().length > 0
      ? obj.error.trim()
      : fallbackError;

  if ("ok" in obj && obj.ok !== true) {
    return { ok: false, error: errText };
  }

  if (typeof obj.url !== "string" || obj.url.trim().length === 0) {
    return { ok: false, error: errText };
  }

  let parsed: URL;
  try {
    parsed = new URL(obj.url.trim());
  } catch {
    return { ok: false, error: fallbackError };
  }

  const host = parsed.hostname.toLowerCase();
  const hostAllowed = allowedHosts.some((h) => h.toLowerCase() === host);
  if (
    parsed.protocol !== "https:" ||
    parsed.port !== "" ||
    parsed.username ||
    parsed.password ||
    !hostAllowed
  ) {
    return { ok: false, error: fallbackError };
  }

  return { ok: true, url: parsed.href };
}
