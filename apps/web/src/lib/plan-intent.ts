/**
 * Pure plan-intent persistence & TanStack Router `validateSearch` helpers.
 * Zero React/Convex imports — safe in SSR, browser routes, and bun unit tests.
 */

import { normalizePlanIntent, type PlanId } from "../../convex/lib/plans";

export const PLAN_INTENT_STORAGE_KEY = "mc.plan.intent";
export const PLAN_INTENT_USER_KEY = "mc.plan.intent.user";
export const PLAN_INTENT_ORG_KEY = "mc.plan.intent.org";

export type BillingCallbackStatus = "success" | "cancel";

/**
 * Validate route search params for auth/onboarding routes without stripping
 * unrelated Clerk/OAuth callback params (`__clerk_ticket`, `code`, `state`, etc.).
 * Invalid `plan` values are dropped rather than persisted or throwing.
 */
export function validatePlanSearch(
  search: Record<string, unknown>,
): Record<string, unknown> & { plan?: PlanId } {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(search)) {
    if (k === "plan") continue;
    out[k] = v;
  }
  const normalized = normalizePlanIntent(search.plan);
  if (normalized) {
    out.plan = normalized;
  }
  return out as Record<string, unknown> & { plan?: PlanId };
}

/**
 * Validate `/app/settings` search params (`plan`, `billing`, `session_id`)
 * while discarding invalid keys cleanly instead of letting malformed values overwrite state.
 */
export function validateSettingsSearch(search: Record<string, unknown>): {
  plan?: PlanId;
  billing?: BillingCallbackStatus;
  session_id?: string;
} {
  const out: {
    plan?: PlanId;
    billing?: BillingCallbackStatus;
    session_id?: string;
  } = {};
  const plan = normalizePlanIntent(search.plan);
  if (plan) out.plan = plan;
  if (search.billing === "success" || search.billing === "cancel") {
    out.billing = search.billing;
  }
  if (typeof search.session_id === "string" && search.session_id.trim().length > 0) {
    out.session_id = search.session_id.trim();
  }
  return out;
}

/**
 * Append allowlisted `?plan=` onto a relative destination path safely.
 */
export function buildPathWithPlan(basePath: string, plan: PlanId | null | undefined): string {
  const normalized = normalizePlanIntent(plan);
  if (!normalized) return basePath;
  const sep = basePath.includes("?") ? "&" : "?";
  return `${basePath}${sep}plan=${normalized}`;
}

export function savePlanIntent(plan: PlanId | null | undefined): void {
  if (typeof window === "undefined") return;
  const normalized = normalizePlanIntent(plan);
  if (!normalized) return;
  try {
    window.sessionStorage.setItem(PLAN_INTENT_STORAGE_KEY, normalized);
  } catch {
    /* ignore storage quota or private-mode restrictions */
  }
}

export function loadPlanIntent(): PlanId | null {
  if (typeof window === "undefined") return null;
  try {
    return normalizePlanIntent(window.sessionStorage.getItem(PLAN_INTENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPlanIntent(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Sync stored session markers to clear stale plan intent ONLY on:
 * 1. Signed-in -> signed-out transitions (including hard-reload `<UserButton />` sign-out),
 *    never wiping anonymous `/sign-up?plan=...` sessions.
 * 2. Real org-to-org switches (`prevOrgId !== null && orgId !== null && prevOrgId !== orgId`),
 *    never wiping initial `null -> orgId` org activation after `/select-agency`.
 */
export function reconcilePlanIntentSession(opts: {
  isLoaded: boolean;
  isSignedIn: boolean;
  pendingOrgTask: boolean;
  userId?: string | null;
  orgId?: string | null;
}): void {
  if (typeof window === "undefined" || !opts.isLoaded) return;
  try {
    const prevUser = window.sessionStorage.getItem(PLAN_INTENT_USER_KEY);
    const prevOrg = window.sessionStorage.getItem(PLAN_INTENT_ORG_KEY);

    if (!opts.isSignedIn && !opts.pendingOrgTask) {
      if (prevUser) {
        window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
        window.sessionStorage.removeItem(PLAN_INTENT_USER_KEY);
        window.sessionStorage.removeItem(PLAN_INTENT_ORG_KEY);
      }
      return;
    }

    const currentUser = opts.userId?.trim() || "signed_in";
    if (prevUser && prevUser !== currentUser) {
      window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
      window.sessionStorage.removeItem(PLAN_INTENT_ORG_KEY);
    }
    window.sessionStorage.setItem(PLAN_INTENT_USER_KEY, currentUser);

    const currentOrg = opts.orgId?.trim() || null;
    if (currentOrg) {
      if (prevOrg && prevOrg !== currentOrg) {
        window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
      }
      window.sessionStorage.setItem(PLAN_INTENT_ORG_KEY, currentOrg);
    }
  } catch {
    /* ignore */
  }
}
