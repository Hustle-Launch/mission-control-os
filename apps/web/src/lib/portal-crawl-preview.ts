/**
 * Pure client-side interactive fixture & logic for the Client Portal & Local Crawl Preview widget.
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Zero network calls, zero PII — strictly fictional RFC-2606 `.example` sample data.
 * - Modeled faithfully after shipped `/portal`, `/app/portal`, and `/app/audit` data structures.
 */

import { isPlanId, PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";
import { buildCsv } from "./export-csv";
import {
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
  recommendAgencyPlan,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  isPlanAttributionSource,
  normalizePlanAttributionSource,
  validateStrictPlanSearch,
  type PlanAttributionSource,
} from "./plan-intent";

export type UseCaseDetailSearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  seats?: number;
};

export type PortalUseCaseSearch = UseCaseDetailSearch;

const CONTROL_OR_BIDI_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const WHITESPACE_RE = /\s/;

export const PORTAL_PREVIEW_TABS = [
  "shared_findings",
  "crawl_diff_aeo",
  "portal_access_csv",
] as const;

export type PortalPreviewTabId = (typeof PORTAL_PREVIEW_TABS)[number];

const PORTAL_PREVIEW_TAB_SET: ReadonlySet<string> = new Set(PORTAL_PREVIEW_TABS);

export const PREVIEW_SEVERITY_FILTERS = ["all", "high", "medium", "aeo"] as const;

export type PreviewSeverityFilterId = (typeof PREVIEW_SEVERITY_FILTERS)[number];

const PREVIEW_SEVERITY_FILTER_SET: ReadonlySet<string> = new Set(PREVIEW_SEVERITY_FILTERS);

export type PortalPreviewTabSpec = {
  readonly id: PortalPreviewTabId;
  readonly tabLabel: string;
  readonly panelHeading: string;
  readonly panelSummary: string;
};

export const PORTAL_PREVIEW_TAB_SPECS: ReadonlyArray<PortalPreviewTabSpec> = [
  {
    id: "shared_findings",
    tabLabel: "Shared Findings",
    panelHeading: "Shared Audit Findings (/portal)",
    panelSummary:
      "Only findings explicitly toggled shared in /app/audit appear in /portal. Internal agency triage notes, CRM deals, and tasks remain private.",
  },
  {
    id: "crawl_diff_aeo",
    tabLabel: "Crawl Diff & AEO",
    panelHeading: "Crawl Health Diff & AEO Checks (/app/audit)",
    panelSummary:
      "Compare consecutive local Rust mc-agent runs with Playwright Core Web Vitals sampling, automatic HTTP fallback, and technical AEO checks.",
  },
  {
    id: "portal_access_csv",
    tabLabel: "Portal Access & CSV",
    panelHeading: "Client Portal Access & CSV Export Preview",
    panelSummary:
      "Admin-managed Convex email grants authenticate stakeholders outside your Clerk staff org ($0 extra) with on-demand CSV export.",
  },
];

export const PREVIEW_SAMPLE_CLIENT = {
  clientName: "Northridge Dental Group",
  locationName: "Downtown Clinic",
  origin: "https://northridge-dental.example",
  crawlMode: "cwv (Playwright + HTTP fallback)",
  maxPagesFlag: "--max-pages 50",
  runComparisonLabel: "Run #14 vs Run #13 · improving",
} as const;

export type PreviewSharedFinding = {
  readonly id: string;
  readonly type:
    | "broken_link"
    | "missing_structured_data"
    | "missing_alt"
    | "cwv_lcp_poor";
  readonly severity: "high" | "medium" | "low";
  readonly status: "open" | "triaged" | "in_progress" | "done";
  readonly url: string;
  readonly category: "seo" | "aeo" | "cwv";
  readonly note: string;
};

/**
 * 4 fixed fictional RFC-2606 findings matching real `crawl.rs` types and `portal.tsx` columns.
 */
export const PREVIEW_SHARED_FINDINGS: ReadonlyArray<PreviewSharedFinding> = [
  {
    id: "fnd-01",
    type: "broken_link",
    severity: "high",
    status: "in_progress",
    url: "https://northridge-dental.example/services/implants",
    category: "seo",
    note: "Internal booking link returned HTTP 404; promoted to client delivery task.",
  },
  {
    id: "fnd-02",
    type: "missing_structured_data",
    severity: "low",
    status: "triaged",
    url: "https://northridge-dental.example/locations/downtown",
    category: "aeo",
    note: "No application/ld+json or microdata detected on location landing page.",
  },
  {
    id: "fnd-03",
    type: "cwv_lcp_poor",
    severity: "high",
    status: "open",
    url: "https://northridge-dental.example/",
    category: "cwv",
    note: "Playwright sampled hero LCP >4000ms; unsized hero image flagged.",
  },
  {
    id: "fnd-04",
    type: "missing_alt",
    severity: "medium",
    status: "done",
    url: "https://northridge-dental.example/team",
    category: "aeo",
    note: "Staff portrait images updated with descriptive alt text; verified in latest run.",
  },
];

export type PreviewCrawlMetricDiff = {
  readonly id: string;
  readonly label: string;
  readonly current: string;
  readonly delta: string;
  readonly improving: boolean;
  readonly sparkline: ReadonlyArray<number>;
};

/**
 * Matches `/app/audit` `compareSnapshots` (`brokenLinks`, `missingAlt`, `duplicatePercent`, `pagesRetrieved`).
 */
export const PREVIEW_CRAWL_DIFF_METRICS: ReadonlyArray<PreviewCrawlMetricDiff> = [
  {
    id: "broken_links",
    label: "Broken links",
    current: "2",
    delta: "-5 vs prev",
    improving: true,
    sparkline: [11, 9, 7, 2],
  },
  {
    id: "missing_alt",
    label: "Missing alt",
    current: "4",
    delta: "-9 vs prev",
    improving: true,
    sparkline: [18, 15, 13, 4],
  },
  {
    id: "duplicate_pct",
    label: "Duplicate %",
    current: "1%",
    delta: "-3 vs prev",
    improving: true,
    sparkline: [8, 6, 4, 1],
  },
  {
    id: "pages_retrieved",
    label: "Pages crawled",
    current: "48",
    delta: "+6 vs prev",
    improving: true,
    sparkline: [36, 40, 42, 48],
  },
];

export type PreviewAeoCheck = {
  readonly id: string;
  readonly signal: string;
  readonly detail: string;
  readonly state: "Passed" | "Action needed";
};

/**
 * Grounded strictly in verified `apps/agent/src/crawl.rs` checks.
 */
export const PREVIEW_AEO_CHECKS: ReadonlyArray<PreviewAeoCheck> = [
  {
    id: "json_ld",
    signal: "JSON-LD / microdata presence",
    detail: "47 of 48 pages carry valid structured data; 1 location page queued.",
    state: "Action needed",
  },
  {
    id: "http_vs_rendered",
    signal: "Raw HTTP vs. Playwright extractability",
    detail: "Titles, H1s, and body text >200 chars verified in non-JS HTML.",
    state: "Passed",
  },
  {
    id: "canonical_noindex",
    signal: "Off-origin canonicals & accidental noindex",
    detail: "Zero off-origin canonical redirects and zero unintended noindex tags.",
    state: "Passed",
  },
  {
    id: "cwv_sampling",
    signal: "Playwright CWV + automatic HTTP fallback",
    detail: "LCP, CLS, FCP, and TTFB sampled on origin + 4 shallow pages locally.",
    state: "Passed",
  },
];

export type PreviewPortalGrant = {
  readonly id: string;
  readonly email: string;
  readonly role: "admin" | "member";
  readonly claimStatus: "claimed" | "pending";
  readonly scopeLabel: string;
};

/**
 * Strictly fictional RFC-2606 `.example` stakeholders matching `convex/portal.ts` grant rows.
 */
export const PREVIEW_PORTAL_GRANTS: ReadonlyArray<PreviewPortalGrant> = [
  {
    id: "grant-01",
    email: "ops@northridge-dental.example",
    role: "admin",
    claimStatus: "claimed",
    scopeLabel: "Northridge Dental · 0 staff seats",
  },
  {
    id: "grant-02",
    email: "marketing@northridge-dental.example",
    role: "member",
    claimStatus: "claimed",
    scopeLabel: "Northridge Dental · 0 staff seats",
  },
  {
    id: "grant-03",
    email: "webdev@northridge-dental.example",
    role: "member",
    claimStatus: "pending",
    scopeLabel: "Northridge Dental · 0 staff seats",
  },
];

export const PREVIEW_PLAN_OPTIONS = PLAN_ORDER.map((id) => PLANS[id]);

/** Prototype-safe membership check against the closed preview tab allowlist. */
export function isPortalPreviewTab(value: unknown): value is PortalPreviewTabId {
  return typeof value === "string" && PORTAL_PREVIEW_TAB_SET.has(value);
}

/** Normalize an untrusted tab ID fail-closed to the provided fallback tab. */
export function normalizePortalPreviewTab(
  raw: unknown,
  fallback: PortalPreviewTabId = "shared_findings",
): PortalPreviewTabId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isPortalPreviewTab(normalized) ? normalized : fallback;
}

/** Prototype-safe membership check against the closed finding filter allowlist. */
export function isPreviewSeverityFilter(value: unknown): value is PreviewSeverityFilterId {
  return typeof value === "string" && PREVIEW_SEVERITY_FILTER_SET.has(value);
}

/** Normalize an untrusted severity filter fail-closed to `"all"`. */
export function normalizePreviewSeverityFilter(raw: unknown): PreviewSeverityFilterId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isPreviewSeverityFilter(normalized) ? normalized : "all";
}

/** Pure match predicate so Tab 1 keeps all 4 rows mounted (0.0px CLS) while highlighting matches. */
export function doesFindingMatchFilter(
  finding: PreviewSharedFinding,
  filter: PreviewSeverityFilterId,
): boolean {
  if (filter === "all") return true;
  if (filter === "high") return finding.severity === "high";
  if (filter === "medium") return finding.severity === "medium";
  return finding.category === "aeo";
}

/**
 * Deterministic RFC-4180 CSV preview matching `portal.tsx`'s exact `portal-shared-findings.csv`
 * column shape (`type,severity,status,url`) with formula-injection neutralization via `buildCsv`.
 */
export function buildPortalSharedFindingsCsv(
  rows: ReadonlyArray<Pick<PreviewSharedFinding, "type" | "severity" | "status" | "url">> = PREVIEW_SHARED_FINDINGS,
): string {
  return buildCsv(
    rows.map((f) => ({
      type: f.type,
      severity: f.severity,
      status: f.status,
      url: f.url,
    })),
  );
}

export function resolvePreviewInitialPlan(selectedPlan?: PlanId | null): PlanId {
  if (selectedPlan && Object.prototype.hasOwnProperty.call(PLANS, selectedPlan)) {
    return selectedPlan;
  }
  return "pro";
}

function readSafeOwnProp(obj: unknown, key: string): unknown {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    return undefined;
  }
  try {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return undefined;
    }
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function isCleanTokenString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !WHITESPACE_RE.test(value) &&
    !CONTROL_OR_BIDI_RE.test(value)
  );
}

/**
 * Strictly validate a `/use-cases/*?seats=` query value inside
 * `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`) fail-closed via `parseStrictBoundedInt`.
 */
export function normalizeUseCaseDetailSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

function alignUseCaseSeatsWithPlan(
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
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator shared across all 6
 * `/use-cases/*` routes.
 *
 * Accepts strictly closed-allowlist `plan` (`starter | pro | enterprise`), `src` (allowlisted
 * attribution source), and bounded canonical integer `seats` (`1..500`) ONLY — explicitly
 * dropping `from`, unknown keys, client counts, locations, tools, spend, PII, whitespace-padded
 * or empty strings, control/bidi/BOM chars, floats, negatives, `-0`, leading zeros, scientific
 * notation, out-of-range ints, arrays, throwing getters, and prototype-mutating payloads fail-closed.
 */
export function validateUseCaseDetailSearch(
  search: Record<string, unknown>,
): UseCaseDetailSearch {
  if (!search || typeof search !== "object" || Array.isArray(search)) {
    return {};
  }
  const rawPlan = readSafeOwnProp(search, "plan");
  const rawSrc = readSafeOwnProp(search, "src");
  const cleanSubset: Record<string, unknown> = {};
  if (isCleanTokenString(rawPlan)) {
    const lowerPlan = rawPlan.toLowerCase();
    if (isPlanId(lowerPlan)) {
      cleanSubset.plan = lowerPlan;
    }
  }
  if (isCleanTokenString(rawSrc)) {
    const lowerSrc = rawSrc.toLowerCase();
    if (isPlanAttributionSource(lowerSrc)) {
      cleanSubset.src = lowerSrc;
    }
  }
  const base = validateStrictPlanSearch(cleanSubset);
  const seats = normalizeUseCaseDetailSeatsQuery(readSafeOwnProp(search, "seats"));
  return {
    ...base,
    ...(seats !== null ? { seats } : {}),
  };
}

/**
 * Prototype-safe builder for `/use-cases/*` TanStack Router search objects carrying ONLY
 * closed-allowlist `plan`, `src`, and tier-aligned bounded integer `seats` (`1..500`).
 */
export function buildUseCaseDetailSearch(
  opts?: {
    readonly plan?: PlanId | null;
    readonly src?: PlanAttributionSource | null;
    readonly seats?: unknown;
  } | null,
): UseCaseDetailSearch {
  if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
    return {};
  }
  const rawPlan = readSafeOwnProp(opts, "plan");
  const rawSrc = readSafeOwnProp(opts, "src");
  const plan = isPlanId(rawPlan) ? rawPlan : null;
  const src = normalizePlanAttributionSource(rawSrc);
  const validatedSeats = normalizeUseCaseDetailSeatsQuery(readSafeOwnProp(opts, "seats"));
  const alignedSeats = alignUseCaseSeatsWithPlan(validatedSeats, plan);
  const base = buildMarketingSearch(plan, src);
  return {
    ...base,
    ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
  };
}

/**
 * Backward-compatible alias for `/use-cases/agency-client-portal` delegating directly to
 * `validateUseCaseDetailSearch`.
 */
export function validatePortalUseCaseSearch(search: Record<string, unknown>): PortalUseCaseSearch {
  return validateUseCaseDetailSearch(search);
}

/**
 * Backward-compatible alias for `/use-cases/agency-client-portal` delegating directly to
 * `buildUseCaseDetailSearch`.
 */
export function buildPortalUseCaseSearch(
  opts?: {
    readonly plan?: PlanId | null;
    readonly src?: PlanAttributionSource | null;
    readonly seats?: unknown;
  } | null,
): PortalUseCaseSearch {
  return buildUseCaseDetailSearch(opts);
}

/**
 * Reconcile carried `?seats=` with the user's selected tier inside workflow preview widgets
 * so switching tiers never forwards a stale seat count that contradicts `/pricing` or `/compare`.
 * Returns `null` when no valid `initialSeats` was supplied.
 */
export function resolvePortalPreviewForwardedSeats(
  initialSeats: unknown,
  chosenPlan: PlanId,
): number | null {
  const safeSeats = normalizeUseCaseDetailSeatsQuery(initialSeats);
  if (safeSeats === null) return null;
  if (recommendAgencyPlan(safeSeats).planId === chosenPlan) {
    return safeSeats;
  }
  return initialStaffSeatsForPlan(chosenPlan);
}
