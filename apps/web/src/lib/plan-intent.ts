/**
 * Pure plan-intent persistence & TanStack Router `validateSearch` helpers.
 * Zero React/Convex imports — safe in SSR, browser routes, and bun unit tests.
 */

import { normalizePlanIntent, type PlanId } from "../../convex/lib/plans";

export const PLAN_INTENT_STORAGE_KEY = "mc.plan.intent";
export const PLAN_INTENT_USER_KEY = "mc.plan.intent.user";
export const PLAN_INTENT_ORG_KEY = "mc.plan.intent.org";

export type BillingCallbackStatus = "success" | "cancel";
export type AuthNextTarget = "/portal";

const BLOCKED_SEARCH_KEYS = new Set(["plan", "next", "__proto__", "constructor", "prototype"]);
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,200}$/;

/** Strictly allowlist post-auth return destinations (currently only `/portal`). */
export function normalizeAuthNext(raw: unknown): AuthNextTarget | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed === "/portal" ? "/portal" : null;
}

/**
 * Validate route search params for auth/onboarding routes without stripping
 * unrelated Clerk/OAuth callback params (`__clerk_ticket`, `code`, `state`, etc.).
 * Blocks prototype-mutating keys and drops invalid `plan` / `next` values cleanly.
 */
export function validatePlanSearch(
  search: Record<string, unknown>,
): Record<string, unknown> & { plan?: PlanId; next?: AuthNextTarget } {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(search)) {
    if (BLOCKED_SEARCH_KEYS.has(k)) continue;
    out[k] = v;
  }
  const rawPlan = Object.prototype.hasOwnProperty.call(search, "plan") ? search.plan : undefined;
  const normalized = normalizePlanIntent(rawPlan);
  if (normalized) {
    out.plan = normalized;
  }
  const rawNext = Object.prototype.hasOwnProperty.call(search, "next") ? search.next : undefined;
  const normalizedNext = normalizeAuthNext(rawNext);
  if (normalizedNext) {
    out.next = normalizedNext;
  }
  return out as Record<string, unknown> & { plan?: PlanId; next?: AuthNextTarget };
}

/**
 * Strict search validator for public marketing routes like `/pricing` and `/for-agencies`:
 * discards unknown query parameters instead of passing them through into validated search state.
 */
export function validateStrictPlanSearch(
  search: Record<string, unknown>,
): { plan?: PlanId } {
  const rawPlan = Object.prototype.hasOwnProperty.call(search, "plan") ? search.plan : undefined;
  const plan = normalizePlanIntent(rawPlan);
  return plan ? { plan } : {};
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
  const rawPlan = Object.prototype.hasOwnProperty.call(search, "plan") ? search.plan : undefined;
  const plan = normalizePlanIntent(rawPlan);
  if (plan) out.plan = plan;
  const rawBilling = Object.prototype.hasOwnProperty.call(search, "billing")
    ? search.billing
    : undefined;
  if (rawBilling === "success" || rawBilling === "cancel") {
    out.billing = rawBilling;
  }
  const rawSessionId = Object.prototype.hasOwnProperty.call(search, "session_id")
    ? search.session_id
    : undefined;
  if (typeof rawSessionId === "string") {
    const trimmed = rawSessionId.trim();
    if (SAFE_SESSION_ID_RE.test(trimmed)) {
      out.session_id = trimmed;
    }
  }
  return out;
}

/**
 * Append allowlisted `?plan=` onto a relative destination path safely,
 * preserving any `#hash` fragment after the query string and rejecting non-relative paths.
 */
export function buildPathWithPlan(basePath: string, plan: PlanId | null | undefined): string {
  if (!basePath.startsWith("/") || basePath.startsWith("//")) {
    return "/";
  }
  const normalized = normalizePlanIntent(plan);
  if (!normalized) return basePath;
  const hashIdx = basePath.indexOf("#");
  const pathAndQuery = hashIdx >= 0 ? basePath.slice(0, hashIdx) : basePath;
  const hash = hashIdx >= 0 ? basePath.slice(hashIdx) : "";
  const sep = pathAndQuery.includes("?") ? "&" : "?";
  return `${pathAndQuery}${sep}plan=${normalized}${hash}`;
}

/**
 * Build a safe relative auth route URL carrying allowlisted `next` (takes precedence for portal)
 * or `plan` intent.
 */
export function buildAuthPath(
  basePath: "/sign-in" | "/sign-up",
  opts: { plan?: PlanId | null; next?: AuthNextTarget | null },
): string {
  const safeNext = normalizeAuthNext(opts.next);
  if (safeNext) {
    return `${basePath}?next=${encodeURIComponent(safeNext)}`;
  }
  return buildPathWithPlan(basePath, opts.plan);
}

export function savePlanIntent(plan: PlanId | null | undefined): void {
  if (typeof window === "undefined") return;
  const normalized = normalizePlanIntent(plan);
  if (!normalized) return;
  try {
    if (window.sessionStorage.getItem(PLAN_INTENT_STORAGE_KEY) !== normalized) {
      window.sessionStorage.setItem(PLAN_INTENT_STORAGE_KEY, normalized);
    }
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
 * 2. Concrete user-to-user switches (`prevUser !== "signed_in" && currentUser !== prevUser`),
 *    never wiping intent when a pending session resolves its `userId` (`"signed_in" -> "user_1"`).
 * 3. Real org-to-org switches (`prevOrgId !== null && orgId !== null && prevOrgId !== orgId`),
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

    const currentUser = opts.userId?.trim() || null;
    let effectivePrevOrg = prevOrg;
    if (currentUser) {
      if (prevUser && prevUser !== "signed_in" && prevUser !== currentUser) {
        window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
        window.sessionStorage.removeItem(PLAN_INTENT_ORG_KEY);
        effectivePrevOrg = null;
      }
      if (prevUser !== currentUser) {
        window.sessionStorage.setItem(PLAN_INTENT_USER_KEY, currentUser);
      }
    } else if (!prevUser) {
      window.sessionStorage.setItem(PLAN_INTENT_USER_KEY, "signed_in");
    }

    const currentOrg = opts.orgId?.trim() || null;
    if (currentOrg) {
      if (effectivePrevOrg && effectivePrevOrg !== currentOrg) {
        window.sessionStorage.removeItem(PLAN_INTENT_STORAGE_KEY);
      }
      if (effectivePrevOrg !== currentOrg) {
        window.sessionStorage.setItem(PLAN_INTENT_ORG_KEY, currentOrg);
      }
    }
  } catch {
    /* ignore */
  }
}
