/**
 * Pure plan-intent & closed-allowlist zero-PII attribution persistence + TanStack Router
 * `validateSearch` helpers.
 * Zero React/Convex imports — safe in SSR, browser routes, and bun unit tests.
 */

import { normalizePlanIntent, type PlanId } from "../../convex/lib/plans";

export const PLAN_INTENT_STORAGE_KEY = "mc.plan.intent";
export const PLAN_ATTRIBUTION_STORAGE_KEY = "mc.plan.src";
export const PLAN_INTENT_USER_KEY = "mc.plan.intent.user";
export const PLAN_INTENT_ORG_KEY = "mc.plan.intent.org";

export type BillingCallbackStatus = "success" | "cancel";
export type AuthNextTarget = "/portal";

/**
 * Strictly closed allowlist of zero-PII acquisition surfaces.
 * Any unrecognized, arbitrary, or user-supplied string is discarded fail-closed.
 */
export const PLAN_ATTRIBUTION_SOURCES = [
  "home",
  "pricing",
  "pricing_estimator",
  "pricing_roi_worksheet",
  "pricing_rollout_bridge",
  "for_agencies",
  "for_agencies_estimator",
  "for_agencies_stack",
  "for_agencies_onboarding",
  "use_cases",
  "use_cases_rollout_bridge",
  "use_case_seo_audits",
  "use_case_aeo_audits",
  "use_case_client_portal",
  "use_case_dual_crm",
  "use_case_social_reporting",
  "use_case_multi_surface",
  "use_case_portal_preview",
  "use_case_crawl_preview",
  "use_case_aeo_preview",
  "use_case_crm_preview",
  "use_case_social_preview",
  "use_case_surfaces_preview",
  "docs",
  "docs_cli_builder",
  "docs_checklist",
  "docs_rollout_bridge",
  "for_agencies_checklist",
  "security",
  "security_inspector",
  "security_rollout_bridge",
  "compare",
  "compare_estimator",
  "compare_stack",
  "compare_roi_worksheet",
  "compare_seo_crawlers",
  "compare_ahrefs_sitebulb",
  "compare_brightlocal_whitespark",
  "compare_agency_crm_portals",
  "compare_hubspot_monday",
  "compare_social_delivery",
  "compare_asana_sprout",
  "compare_basecamp_looker",
] as const;

export type PlanAttributionSource = (typeof PLAN_ATTRIBUTION_SOURCES)[number];

/**
 * Closed allowlist of the six interactive workflow preview widget attribution tokens
 * (`#crawl-preview`, `#aeo-preview`, `#portal-preview`, `#crm-preview`, `#social-preview`,
 * `#surfaces-preview`) that bridge directly into `/compare#roi-worksheet`.
 */
export const WORKFLOW_PREVIEW_ATTRIBUTION_SOURCES = [
  "use_case_crawl_preview",
  "use_case_aeo_preview",
  "use_case_portal_preview",
  "use_case_crm_preview",
  "use_case_social_preview",
  "use_case_surfaces_preview",
] as const satisfies ReadonlyArray<PlanAttributionSource>;

export type WorkflowPreviewAttributionSource =
  (typeof WORKFLOW_PREVIEW_ATTRIBUTION_SOURCES)[number];

/**
 * Closed allowlist of zero-PII attribution tokens bridging `#plan-estimator`
 * (`/pricing`, `/for-agencies`) and the `/` Client Portal Seat-Isolation & ROI
 * Explainer Card (`#portal-seat-roi`) into `/compare#roi-worksheet` and
 * `/use-cases/agency-client-portal#portal-preview` (preserving `PLAN_ATTRIBUTION_SOURCES`).
 */
export const HOME_PORTAL_ROI_ATTRIBUTION_SOURCE = "home" as const satisfies PlanAttributionSource;

export const ESTIMATOR_AND_HOME_ROI_BRIDGE_SOURCES = [
  HOME_PORTAL_ROI_ATTRIBUTION_SOURCE,
  "pricing_estimator",
  "for_agencies_estimator",
] as const satisfies ReadonlyArray<PlanAttributionSource>;

export type EstimatorAndHomeRoiBridgeSource =
  (typeof ESTIMATOR_AND_HOME_ROI_BRIDGE_SOURCES)[number];

/**
 * Closed-allowlist zero-PII attribution token bridging `/for-agencies#onboarding-timeline`
 * into `/docs#migration-checklist`, `/compare#roi-worksheet`, and `/sign-up`.
 */
export const ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE =
  "for_agencies_onboarding" as const satisfies PlanAttributionSource;

/**
 * Closed-allowlist zero-PII attribution tokens bridging the First-Week Agency Rollout & ROI
 * strips on `/pricing`, `/use-cases`, `/security`, and `/docs` directly into
 * `/for-agencies#onboarding-timeline`, `/docs#cli-builder`, `/docs#migration-checklist`,
 * `/compare#roi-worksheet`, `/pricing#plan-estimator`, and `/sign-up`.
 */
export const ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES = [
  "pricing_rollout_bridge",
  "use_cases_rollout_bridge",
  "security_rollout_bridge",
  "docs_rollout_bridge",
] as const satisfies ReadonlyArray<PlanAttributionSource>;

export type RolloutRoiBridgeAttributionSource =
  (typeof ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES)[number];

/**
 * Closed-allowlist zero-PII per-guide attribution tokens bridging `/compare/*` `#migration`
 * rollout & local-agent next steps directly into `/for-agencies#onboarding-timeline`,
 * `/docs#cli-builder`, and `/docs#migration-checklist` (preserving `PLAN_ATTRIBUTION_SOURCES`
 * and per-guide conversion granularity across all 8 buyer guides).
 */
export const COMPARE_MIGRATION_BRIDGE_SOURCES = [
  "compare_seo_crawlers",
  "compare_ahrefs_sitebulb",
  "compare_brightlocal_whitespark",
  "compare_agency_crm_portals",
  "compare_hubspot_monday",
  "compare_social_delivery",
  "compare_asana_sprout",
  "compare_basecamp_looker",
] as const satisfies ReadonlyArray<PlanAttributionSource>;

export type CompareMigrationBridgeSource =
  (typeof COMPARE_MIGRATION_BRIDGE_SOURCES)[number];

const PLAN_ATTRIBUTION_SOURCE_SET: ReadonlySet<string> = new Set(PLAN_ATTRIBUTION_SOURCES);

/**
 * Static, concise (<= 24 chars), zero-PII display labels for subtle onboarding context.
 */
export const PLAN_ATTRIBUTION_LABELS: Record<PlanAttributionSource, string> = {
  home: "Home",
  pricing: "Pricing",
  pricing_estimator: "Seat Estimator",
  pricing_roi_worksheet: "Pricing ROI Worksheet",
  pricing_rollout_bridge: "Pricing Rollout Bridge",
  for_agencies: "For Agencies",
  for_agencies_estimator: "Agency Estimator",
  for_agencies_stack: "Agency Stack Builder",
  for_agencies_onboarding: "Agency Rollout Timeline",
  use_cases: "Use Cases",
  use_cases_rollout_bridge: "Use-Case Rollout Bridge",
  use_case_seo_audits: "Local SEO Audits",
  use_case_aeo_audits: "AEO & AI-Search Audits",
  use_case_client_portal: "Client Portal",
  use_case_dual_crm: "Dual Agency & Client CRM",
  use_case_social_reporting: "Social & Reporting",
  use_case_multi_surface: "Multi-Surface Ops",
  use_case_portal_preview: "Client Portal Preview",
  use_case_crawl_preview: "Local Crawl Preview",
  use_case_aeo_preview: "AEO Audit Preview",
  use_case_crm_preview: "Dual CRM Preview",
  use_case_social_preview: "Social & Report Preview",
  use_case_surfaces_preview: "Multi-Surface Preview",
  docs: "Docs & Quickstart",
  docs_cli_builder: "Docs CLI Builder",
  docs_checklist: "Docs Launch Checklist",
  docs_rollout_bridge: "Docs Rollout Bridge",
  for_agencies_checklist: "Agency Launch Checklist",
  security: "Security Architecture",
  security_inspector: "Security Inspector",
  security_rollout_bridge: "Security Rollout Bridge",
  compare: "Stack Comparisons",
  compare_estimator: "Compare Estimator",
  compare_stack: "Compare Stack Builder",
  compare_roi_worksheet: "Compare ROI Worksheet",
  compare_seo_crawlers: "SEO Crawler Compare",
  compare_ahrefs_sitebulb: "Ahrefs & Sitebulb",
  compare_brightlocal_whitespark: "BrightLocal & Whitespark",
  compare_agency_crm_portals: "CRM & Portal Compare",
  compare_hubspot_monday: "HubSpot & Monday",
  compare_social_delivery: "Social & PM Compare",
  compare_asana_sprout: "Asana & Sprout Social",
  compare_basecamp_looker: "Basecamp & Looker",
};

const BLOCKED_SEARCH_KEYS = new Set([
  "plan",
  "src",
  "from",
  "next",
  "__proto__",
  "constructor",
  "prototype",
]);
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9_-]{1,200}$/;
const CONTROL_OR_BIDI_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;

function normalizeSafePlanIntent(raw: unknown): PlanId | null {
  if (typeof raw !== "string" || CONTROL_OR_BIDI_RE.test(raw)) {
    return null;
  }
  return normalizePlanIntent(raw);
}

/** Strictly check membership in the closed attribution allowlist (never `in` on objects). */
export function isPlanAttributionSource(value: unknown): value is PlanAttributionSource {
  return typeof value === "string" && PLAN_ATTRIBUTION_SOURCE_SET.has(value);
}

/** Normalize a query-param or storage attribution string into a canonical allowlisted ID or null. */
export function normalizePlanAttributionSource(raw: unknown): PlanAttributionSource | null {
  if (typeof raw !== "string" || CONTROL_OR_BIDI_RE.test(raw)) return null;
  const normalized = raw.trim().toLowerCase();
  return isPlanAttributionSource(normalized) ? normalized : null;
}

/** Look up a static, zero-PII display label for an allowlisted attribution source. */
export function getPlanAttributionLabel(
  src: PlanAttributionSource | null | undefined,
): string | null {
  return isPlanAttributionSource(src) ? PLAN_ATTRIBUTION_LABELS[src] : null;
}

/** Strictly allowlist post-auth return destinations (currently only `/portal`). */
export function normalizeAuthNext(raw: unknown): AuthNextTarget | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed === "/portal" ? "/portal" : null;
}

/**
 * Build a cleanly typed TanStack Router search object containing only allowlisted `plan` and `src`.
 */
export function buildMarketingSearch(
  plan?: PlanId | null,
  src?: PlanAttributionSource | null,
): { plan?: PlanId; src?: PlanAttributionSource } {
  const normalizedPlan = normalizeSafePlanIntent(plan);
  const normalizedSrc = normalizePlanAttributionSource(src);
  return {
    ...(normalizedPlan ? { plan: normalizedPlan } : {}),
    ...(normalizedSrc ? { src: normalizedSrc } : {}),
  };
}

/**
 * Resolve the effective zero-PII attribution source for an interactive widget when
 * an incoming route `?src=` query param is present.
 * Normalizes both `incomingSrc` and `widgetSource` fail-closed against the closed allowlist.
 * Upgrades generic hub self-referrals (e.g. `compare` -> `compare_roi_worksheet`,
 * `pricing` -> `pricing_roi_worksheet`) so widget attribution is never coarsened.
 */
export function resolveWidgetAttributionSource(
  incomingSrc: unknown,
  widgetSource: PlanAttributionSource,
  genericHubSource?: PlanAttributionSource | null,
): PlanAttributionSource {
  const safeWidget = normalizePlanAttributionSource(widgetSource) ?? "home";
  const safeIncoming = normalizePlanAttributionSource(incomingSrc);
  const safeGenericHub = normalizePlanAttributionSource(genericHubSource);
  if (!safeIncoming || (safeGenericHub && safeIncoming === safeGenericHub)) {
    return safeWidget;
  }
  return safeIncoming;
}

/**
 * Validate route search params for auth/onboarding routes without stripping
 * unrelated Clerk/OAuth callback params (`__clerk_ticket`, `code`, `state`, etc.).
 * Blocks prototype-mutating keys and case-variant `plan`/`src`/`next` keys,
 * dropping invalid values fail-closed.
 */
export function validatePlanSearch(
  search: Record<string, unknown>,
): Record<string, unknown> & {
  plan?: PlanId;
  src?: PlanAttributionSource;
  next?: AuthNextTarget;
} {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(search)) {
    if (BLOCKED_SEARCH_KEYS.has(k.toLowerCase())) continue;
    out[k] = v;
  }
  const rawPlan = Object.prototype.hasOwnProperty.call(search, "plan") ? search.plan : undefined;
  const normalizedPlan = normalizeSafePlanIntent(rawPlan);
  if (normalizedPlan) {
    out.plan = normalizedPlan;
  }
  const hasOwnSrc = Object.prototype.hasOwnProperty.call(search, "src");
  const rawSrc = hasOwnSrc
    ? search.src
    : Object.prototype.hasOwnProperty.call(search, "from")
      ? search.from
      : undefined;
  const normalizedSrc = normalizePlanAttributionSource(rawSrc);
  if (normalizedSrc) {
    out.src = normalizedSrc;
  }
  const rawNext = Object.prototype.hasOwnProperty.call(search, "next") ? search.next : undefined;
  const normalizedNext = normalizeAuthNext(rawNext);
  if (normalizedNext) {
    out.next = normalizedNext;
  }
  return out as Record<string, unknown> & {
    plan?: PlanId;
    src?: PlanAttributionSource;
    next?: AuthNextTarget;
  };
}

function readOwnSearchField(search: Record<string, unknown>, key: string): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(search, key) ? search[key] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Strict search validator for public marketing routes (`/pricing`, `/for-agencies`, `/use-cases*`,
 * `/compare*`, `/docs`, `/security`): discards unknown query parameters and fails closed on
 * non-objects, arrays, prototype-mutating keys, and throwing getters.
 */
export function validateStrictPlanSearch(
  search: Record<string, unknown>,
): { plan?: PlanId; src?: PlanAttributionSource } {
  if (!search || typeof search !== "object" || Array.isArray(search)) {
    return {};
  }
  const out: { plan?: PlanId; src?: PlanAttributionSource } = {};
  const rawPlan = readOwnSearchField(search, "plan");
  const plan = normalizeSafePlanIntent(rawPlan);
  if (plan) out.plan = plan;
  let hasOwnSrc = false;
  try {
    hasOwnSrc = Object.prototype.hasOwnProperty.call(search, "src");
  } catch {
    hasOwnSrc = false;
  }
  const rawSrc = hasOwnSrc ? readOwnSearchField(search, "src") : readOwnSearchField(search, "from");
  const src = normalizePlanAttributionSource(rawSrc);
  if (src) out.src = src;
  return out;
}

/**
 * Validate `/app/settings` search params (`plan`, `src`, `billing`, `session_id`)
 * while discarding invalid keys cleanly instead of letting malformed values overwrite state.
 */
export function validateSettingsSearch(search: Record<string, unknown>): {
  plan?: PlanId;
  src?: PlanAttributionSource;
  billing?: BillingCallbackStatus;
  session_id?: string;
} {
  const out: {
    plan?: PlanId;
    src?: PlanAttributionSource;
    billing?: BillingCallbackStatus;
    session_id?: string;
  } = {};
  const rawPlan = Object.prototype.hasOwnProperty.call(search, "plan") ? search.plan : undefined;
  const plan = normalizeSafePlanIntent(rawPlan);
  if (plan) out.plan = plan;
  const hasOwnSrc = Object.prototype.hasOwnProperty.call(search, "src");
  const rawSrc = hasOwnSrc
    ? search.src
    : Object.prototype.hasOwnProperty.call(search, "from")
      ? search.from
      : undefined;
  const src = normalizePlanAttributionSource(rawSrc);
  if (src) out.src = src;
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
 * Append allowlisted `plan` and/or `src` onto a relative destination path safely via `URLSearchParams`
 * (deduplicating existing keys), preserving any `#hash` fragment and unrelated query params while
 * rejecting non-relative, protocol-relative (`//`), backslash-prefixed (`/\`), or control-char paths.
 */
export function buildPathWithPlan(
  basePath: string,
  plan: PlanId | null | undefined,
  src?: PlanAttributionSource | null | undefined,
): string {
  if (
    !basePath.startsWith("/") ||
    basePath.startsWith("//") ||
    basePath.startsWith("/\\") ||
    /[\r\n\0]/.test(basePath)
  ) {
    return "/";
  }
  const normalizedPlan = normalizeSafePlanIntent(plan);
  const normalizedSrc = normalizePlanAttributionSource(src);
  if (!normalizedPlan && !normalizedSrc) return basePath;

  const hashIdx = basePath.indexOf("#");
  const pathAndQuery = hashIdx >= 0 ? basePath.slice(0, hashIdx) : basePath;
  const hash = hashIdx >= 0 ? basePath.slice(hashIdx) : "";
  const queryIdx = pathAndQuery.indexOf("?");
  const pathname = queryIdx >= 0 ? pathAndQuery.slice(0, queryIdx) : pathAndQuery;
  const existingQuery = queryIdx >= 0 ? pathAndQuery.slice(queryIdx + 1) : "";

  const params = new URLSearchParams(existingQuery);
  if (normalizedPlan) {
    params.set("plan", normalizedPlan);
  }
  if (normalizedSrc) {
    params.delete("from");
    params.set("src", normalizedSrc);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}${hash}` : `${pathname}${hash}`;
}

/**
 * Build a safe relative auth route URL carrying allowlisted `next` (takes strict precedence for portal,
 * omitting both `plan` and `src`) or `plan` + `src` intent.
 */
export function buildAuthPath(
  basePath: "/sign-in" | "/sign-up",
  opts: {
    plan?: PlanId | null;
    src?: PlanAttributionSource | null;
    next?: AuthNextTarget | null;
  },
): string {
  const safeNext = normalizeAuthNext(opts.next);
  if (safeNext) {
    return `${basePath}?next=${encodeURIComponent(safeNext)}`;
  }
  return buildPathWithPlan(basePath, opts.plan, opts.src);
}

export function savePlanIntent(plan: PlanId | null | undefined): void {
  if (typeof window === "undefined") return;
  const normalized = normalizeSafePlanIntent(plan);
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
    return normalizeSafePlanIntent(window.sessionStorage.getItem(PLAN_INTENT_STORAGE_KEY));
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

export function savePlanAttribution(src: PlanAttributionSource | null | undefined): void {
  if (typeof window === "undefined") return;
  const normalized = normalizePlanAttributionSource(src);
  if (!normalized) return;
  try {
    if (window.sessionStorage.getItem(PLAN_ATTRIBUTION_STORAGE_KEY) !== normalized) {
      window.sessionStorage.setItem(PLAN_ATTRIBUTION_STORAGE_KEY, normalized);
    }
  } catch {
    /* ignore storage quota or private-mode restrictions */
  }
}

export function loadPlanAttribution(): PlanAttributionSource | null {
  if (typeof window === "undefined") return null;
  try {
    return normalizePlanAttributionSource(
      window.sessionStorage.getItem(PLAN_ATTRIBUTION_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

export function clearPlanAttribution(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PLAN_ATTRIBUTION_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Sync stored session markers to clear stale plan intent AND attribution ONLY on:
 * 1. Signed-in -> signed-out transitions (including hard-reload `<UserButton />` sign-out),
 *    never wiping anonymous `/sign-up?plan=...&src=...` sessions.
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
        window.sessionStorage.removeItem(PLAN_ATTRIBUTION_STORAGE_KEY);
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
        window.sessionStorage.removeItem(PLAN_ATTRIBUTION_STORAGE_KEY);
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
        window.sessionStorage.removeItem(PLAN_ATTRIBUTION_STORAGE_KEY);
      }
      if (effectivePrevOrg !== currentOrg) {
        window.sessionStorage.setItem(PLAN_INTENT_ORG_KEY, currentOrg);
      }
    }
  } catch {
    /* ignore */
  }
}
