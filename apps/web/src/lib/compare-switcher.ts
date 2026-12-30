/**
 * Pure interactive replaced-tool category filter taxonomy for `/compare`.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import type { PlanId } from "../../convex/lib/plans";
import { COMPARE_LIST, type CompareSlug, type CompareSpec } from "./marketing-content";
import {
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  validateStrictPlanSearch,
  type PlanAttributionSource,
} from "./plan-intent";
import {
  normalizeStackToolsQuery,
  serializeStackToolsQuery,
} from "./stack-consolidation";

export const MIN_CLIENT_LOCATIONS = 1;
export const MAX_CLIENT_LOCATIONS = 500;

export const COMPARE_FILTER_IDS = [
  "all",
  "seo_crawlers",
  "local_seo",
  "crm_portals",
  "social_delivery",
] as const;

export type CompareFilterId = (typeof COMPARE_FILTER_IDS)[number];

/** Strictly allowlisted non-"all" `?category=` URL-query values for `/compare`. */
export const COMPARE_CATEGORY_QUERY_IDS = [
  "seo_crawlers",
  "local_seo",
  "crm_portals",
  "social_delivery",
] as const satisfies ReadonlyArray<Exclude<CompareFilterId, "all">>;

export type CompareCategoryQueryId = (typeof COMPARE_CATEGORY_QUERY_IDS)[number];

const COMPARE_FILTER_SET: ReadonlySet<string> = new Set(COMPARE_FILTER_IDS);
const COMPARE_CATEGORY_QUERY_SET: ReadonlySet<string> = new Set(COMPARE_CATEGORY_QUERY_IDS);

/** Verified destination anchor hash on every `/compare/*` guide for per-card migration quick jumps. */
export const COMPARE_CARD_QUICK_JUMP_HASH = "migration" as const;

/** Verified destination anchor hash on `/compare` for category-filtered deep links. */
export const COMPARE_HUB_GRID_HASH = "comparisons" as const;

export type CompareFilterGroup = {
  readonly id: CompareFilterId;
  readonly label: string;
  readonly summary: string;
  readonly slugs: ReadonlyArray<CompareSlug>;
};

export type CompareCategoryQueryGroup = Omit<CompareFilterGroup, "id"> & {
  readonly id: CompareCategoryQueryId;
};

export type CompareHubSearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  category?: CompareCategoryQueryId;
  seats?: number;
  locations?: number;
  tools?: string;
};

export const COMPARE_FILTER_GROUPS: ReadonlyArray<CompareFilterGroup> = [
  {
    id: "all",
    label: "All comparisons",
    summary:
      "Showing all 8 agency stack comparison guides across SEO crawlers, local SEO, Dual CRM, isolated Client Portal, and delivery operations.",
    slugs: [
      "mission-control-os-vs-screaming-frog-and-semrush",
      "mission-control-os-vs-ahrefs-and-sitebulb",
      "mission-control-os-vs-brightlocal-and-whitespark",
      "mission-control-os-vs-gohighlevel-and-agencyanalytics",
      "mission-control-os-vs-hubspot-and-monday",
      "mission-control-os-vs-buffer-and-clickup",
      "mission-control-os-vs-asana-and-sprout-social",
      "mission-control-os-vs-basecamp-and-looker-studio",
    ],
  },
  {
    id: "seo_crawlers",
    label: "SEO & AEO Crawlers",
    summary:
      "Unmetered local Rust mc-agent technical SEO & AEO crawls, Playwright Core Web Vitals sampling, and live Convex triage with zero per-page crawl fees.",
    slugs: [
      "mission-control-os-vs-screaming-frog-and-semrush",
      "mission-control-os-vs-ahrefs-and-sitebulb",
    ],
  },
  {
    id: "local_seo",
    label: "Local SEO",
    summary:
      "Unlimited multi-location Client → Location → Site technical audits, partitioned Dual CRM, and isolated $0 Client Portal seats on flat agency tiers.",
    slugs: ["mission-control-os-vs-brightlocal-and-whitespark"],
  },
  {
    id: "crm_portals",
    label: "Dual CRM & Portals",
    summary:
      "Partitioned Agency and Client CRMs, won-deal client conversion, and unlimited external /portal stakeholders at $0 extra outside staff seat caps.",
    slugs: [
      "mission-control-os-vs-gohighlevel-and-agencyanalytics",
      "mission-control-os-vs-hubspot-and-monday",
      "mission-control-os-vs-basecamp-and-looker-studio",
    ],
  },
  {
    id: "social_delivery",
    label: "Social & Delivery PM",
    summary:
      "Client-native delivery projects, 1-click audit finding-to-task promotion, 1–12 week look-ahead social approvals, and saved audit snapshots.",
    slugs: [
      "mission-control-os-vs-buffer-and-clickup",
      "mission-control-os-vs-asana-and-sprout-social",
    ],
  },
] as const;

const FILTER_SLUG_MAP: ReadonlyMap<CompareFilterId, ReadonlySet<string>> = new Map(
  COMPARE_FILTER_GROUPS.map((group) => [group.id, new Set<string>(group.slugs)]),
);

const ALL_COMPARE_SLUGS: ReadonlySet<string> = new Set<string>(
  COMPARE_FILTER_GROUPS[0]!.slugs,
);

/** Prototype-safe membership check against the closed `/compare` filter allowlist. */
export function isCompareFilterId(value: unknown): value is CompareFilterId {
  return typeof value === "string" && COMPARE_FILTER_SET.has(value);
}

/**
 * Strictly allowlist exact canonical lowercase non-"all" `?category=` query values.
 * Rejects `"all"`, whitespace-padded or mixed-case strings, arrays, non-strings, and prototype keys.
 */
export function isCompareCategoryQueryId(value: unknown): value is CompareCategoryQueryId {
  return typeof value === "string" && COMPARE_CATEGORY_QUERY_SET.has(value);
}

/** Normalize a raw `?category=` query value strictly fail-closed to a non-"all" ID or `null`. */
export function normalizeCompareCategoryQuery(raw: unknown): CompareCategoryQueryId | null {
  return isCompareCategoryQueryId(raw) ? raw : null;
}

/** Strictly validate a `/compare?seats=` query value inside `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`). */
export function normalizeCompareSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

/** Strictly validate a `/compare?locations=` query value inside `[MIN_CLIENT_LOCATIONS, MAX_CLIENT_LOCATIONS]` (`1..500`). */
export function normalizeCompareLocationsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_CLIENT_LOCATIONS, MAX_CLIENT_LOCATIONS);
}

/** Ordered list of the 4 non-"all" replaced-tool category groups for cross-page quick links. */
export const COMPARE_CATEGORY_QUERY_GROUPS: ReadonlyArray<CompareCategoryQueryGroup> =
  COMPARE_FILTER_GROUPS.filter((group): group is CompareCategoryQueryGroup =>
    isCompareCategoryQueryId(group.id),
  );

/**
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator for `/compare`.
 * Preserves allowlisted `plan` and `src` (via `validateStrictPlanSearch`), strictly allowlisted
 * non-"all" `category`, bounded canonical integer `seats` (`1..500`) / `locations` (`1..500`),
 * and canonical allowlisted comma-separated `tools` IDs, discarding `"all"`, floats, negatives,
 * leading zeros, scientific notation, whitespace, duplicate/unknown tool tokens, arrays,
 * out-of-range values, unknown keys, and prototype-mutating payloads without echoing raw input.
 */
export function validateCompareHubSearch(search: Record<string, unknown>): CompareHubSearch {
  if (!search || typeof search !== "object" || Array.isArray(search)) {
    return {};
  }
  const base = validateStrictPlanSearch(search);
  const rawCategory = Object.prototype.hasOwnProperty.call(search, "category")
    ? search.category
    : undefined;
  const rawSeats = Object.prototype.hasOwnProperty.call(search, "seats")
    ? search.seats
    : undefined;
  const rawLocations = Object.prototype.hasOwnProperty.call(search, "locations")
    ? search.locations
    : undefined;
  const rawTools = Object.prototype.hasOwnProperty.call(search, "tools")
    ? search.tools
    : undefined;
  const category = normalizeCompareCategoryQuery(rawCategory);
  const seats = normalizeCompareSeatsQuery(rawSeats);
  const locations = normalizeCompareLocationsQuery(rawLocations);
  const tools = normalizeStackToolsQuery(rawTools);
  return {
    ...base,
    ...(category ? { category } : {}),
    ...(seats !== null ? { seats } : {}),
    ...(locations !== null ? { locations } : {}),
    ...(tools && tools.length > 0 ? { tools: tools.join(",") } : {}),
  };
}

/**
 * Build a cleanly typed TanStack Router search object for `/compare` containing only allowlisted
 * `plan`, `src`, optional non-"all" `category` (omitting `category` for `"all"` or invalid input),
 * optional strictly bounded integer `seats`/`locations`, and optional canonical allowlisted `tools`
 * (prototype-safe own-property lookup).
 */
export function buildCompareHubSearch(
  plan?: PlanId | null,
  src?: PlanAttributionSource | null,
  category?: CompareFilterId | null,
  scenario?: {
    readonly seats?: unknown;
    readonly locations?: unknown;
    readonly tools?: unknown;
  } | null,
): CompareHubSearch {
  const base = buildMarketingSearch(plan, src);
  const validCategory = normalizeCompareCategoryQuery(category);
  let seats: number | null = null;
  let locations: number | null = null;
  let tools: string | null = null;
  if (scenario && typeof scenario === "object" && !Array.isArray(scenario)) {
    const record = scenario as Record<string, unknown>;
    const rawSeats = Object.prototype.hasOwnProperty.call(record, "seats")
      ? record.seats
      : undefined;
    const rawLocations = Object.prototype.hasOwnProperty.call(record, "locations")
      ? record.locations
      : undefined;
    const rawTools = Object.prototype.hasOwnProperty.call(record, "tools")
      ? record.tools
      : undefined;
    seats = normalizeCompareSeatsQuery(rawSeats);
    locations = normalizeCompareLocationsQuery(rawLocations);
    tools = serializeStackToolsQuery(rawTools);
  }
  return {
    ...base,
    ...(validCategory ? { category: validCategory } : {}),
    ...(seats !== null ? { seats } : {}),
    ...(locations !== null ? { locations } : {}),
    ...(tools !== null ? { tools } : {}),
  };
}

/** Normalize any candidate filter value fail-closed to `"all"`. */
export function normalizeCompareFilterId(raw: unknown): CompareFilterId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isCompareFilterId(normalized) ? normalized : "all";
}

/**
 * Prototype-safe check for whether a comparison slug belongs to the active filter group
 * (fails closed to `"all"` for unknown filter IDs and returns `false` for non-string or unknown slugs).
 */
export function isCompareInFilter(slug: unknown, filterId: unknown): boolean {
  if (typeof slug !== "string") return false;
  const safeFilter = normalizeCompareFilterId(filterId);
  const allowed = FILTER_SLUG_MAP.get(safeFilter) ?? ALL_COMPARE_SLUGS;
  return allowed.has(slug);
}

/** Filter `COMPARE_LIST` cleanly while preserving canonical order (fail-closed to all 8). */
export function filterCompares(filterId: unknown): ReadonlyArray<CompareSpec> {
  const safeFilter = normalizeCompareFilterId(filterId);
  const allowed = FILTER_SLUG_MAP.get(safeFilter) ?? ALL_COMPARE_SLUGS;
  return COMPARE_LIST.filter((item) => allowed.has(item.slug));
}

/** Return the exact number of shipped comparison guides in a filter group (fail-closed to 8). */
export function getCompareFilterCount(filterId: unknown): number {
  const safeFilter = normalizeCompareFilterId(filterId);
  return (FILTER_SLUG_MAP.get(safeFilter) ?? ALL_COMPARE_SLUGS).size;
}

export type CompareNextGuideSpec = {
  readonly fromSlug: CompareSlug;
  readonly nextSlug: CompareSlug;
  readonly categoryId: CompareCategoryQueryId;
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly handoffReason: string;
};

export type ResolvedCompareNextGuide = CompareNextGuideSpec & {
  readonly nextSpec: CompareSpec;
  readonly categoryGroup: CompareCategoryQueryGroup;
};

/**
 * Deterministic 8-step single-cycle comparison progression across all 8 shipped `/compare/*`
 * buyer guides (strict 8/8 bijection, zero self-links, grounded strictly in `marketing-content.ts`).
 */
export const COMPARE_NEXT_GUIDE_LIST: ReadonlyArray<CompareNextGuideSpec> = [
  {
    fromSlug: "mission-control-os-vs-screaming-frog-and-semrush",
    nextSlug: "mission-control-os-vs-ahrefs-and-sitebulb",
    categoryId: "seo_crawlers",
    stepNumber: 1,
    totalSteps: 8,
    handoffReason:
      "If your team also evaluates metered cloud site-audit seats or desktop-only audit visualizations, compare local Rust mc-agent crawling, Playwright CWV + HTTP fallback, and AEO checks against Ahrefs & Sitebulb next.",
  },
  {
    fromSlug: "mission-control-os-vs-ahrefs-and-sitebulb",
    nextSlug: "mission-control-os-vs-brightlocal-and-whitespark",
    categoryId: "seo_crawlers",
    stepNumber: 2,
    totalSteps: 8,
    handoffReason:
      "Once you see how unmetered local mc-agent technical SEO and AEO audits run on your own hardware, compare multi-location Client → Location → Site workspaces and $0 /portal access against BrightLocal & Whitespark.",
  },
  {
    fromSlug: "mission-control-os-vs-brightlocal-and-whitespark",
    nextSlug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
    categoryId: "local_seo",
    stepNumber: 3,
    totalSteps: 8,
    handoffReason:
      "After reviewing multi-location local SEO audits, compare partitioned Agency and Client CRMs, won-deal client conversion, and unlimited $0 /portal stakeholders against GoHighLevel & AgencyAnalytics.",
  },
  {
    fromSlug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
    nextSlug: "mission-control-os-vs-hubspot-and-monday",
    categoryId: "crm_portals",
    stepNumber: 4,
    totalSteps: 8,
    handoffReason:
      "If your agency runs separate sales pipelines and project boards today, compare Mission Control OS's partitioned Dual CRM, 5-stage pipeline, and client-native delivery tasks against HubSpot & Monday.com.",
  },
  {
    fromSlug: "mission-control-os-vs-hubspot-and-monday",
    nextSlug: "mission-control-os-vs-basecamp-and-looker-studio",
    categoryId: "crm_portals",
    stepNumber: 5,
    totalSteps: 8,
    handoffReason:
      "Once CRM and delivery tasks are unified, compare how isolated Convex-granted /portal access, shared technical audit findings, and saved /app/reports snapshots replace stitched Basecamp & Looker Studio client views.",
  },
  {
    fromSlug: "mission-control-os-vs-basecamp-and-looker-studio",
    nextSlug: "mission-control-os-vs-buffer-and-clickup",
    categoryId: "crm_portals",
    stepNumber: 6,
    totalSteps: 8,
    handoffReason:
      "With isolated client reporting covered, compare unified CRM nurture + Client PM task lenses, the 1–12 week look-ahead social approval calendar, and durable automations against Buffer & ClickUp.",
  },
  {
    fromSlug: "mission-control-os-vs-buffer-and-clickup",
    nextSlug: "mission-control-os-vs-asana-and-sprout-social",
    categoryId: "social_delivery",
    stepNumber: 7,
    totalSteps: 8,
    handoffReason:
      "Continue evaluating recurring delivery operations by comparing 1-click audit finding-to-task promotion, default-approved look-ahead social calendars, and immutable /app/reports snapshots against Asana & Sprout Social.",
  },
  {
    fromSlug: "mission-control-os-vs-asana-and-sprout-social",
    nextSlug: "mission-control-os-vs-screaming-frog-and-semrush",
    categoryId: "social_delivery",
    stepNumber: 8,
    totalSteps: 8,
    handoffReason:
      "With CRM, isolated /portal delivery, and social approvals evaluated, close the loop by comparing local Rust mc-agent technical SEO crawling and Playwright CWV sampling against Screaming Frog & Semrush.",
  },
] as const;

const NEXT_GUIDE_MAP: ReadonlyMap<string, CompareNextGuideSpec> = new Map(
  COMPARE_NEXT_GUIDE_LIST.map((entry) => [entry.fromSlug, entry]),
);

const COMPARE_SPEC_MAP: ReadonlyMap<string, CompareSpec> = new Map(
  COMPARE_LIST.map((spec) => [spec.slug, spec]),
);

const CATEGORY_GROUP_MAP: ReadonlyMap<string, CompareCategoryQueryGroup> = new Map(
  COMPARE_CATEGORY_QUERY_GROUPS.map((group) => [group.id, group]),
);

/**
 * Prototype-safe lookup returning the deterministic next comparison guide in the 8-step
 * agency evaluation sequence (or `null` fail-closed for unknown, non-string, or prototype keys).
 */
export function getNextCompareGuide(slug: unknown): ResolvedCompareNextGuide | null {
  if (typeof slug !== "string") return null;
  const entry = NEXT_GUIDE_MAP.get(slug);
  if (!entry) return null;
  const nextSpec = COMPARE_SPEC_MAP.get(entry.nextSlug);
  const categoryGroup = CATEGORY_GROUP_MAP.get(entry.categoryId);
  if (!nextSpec || !categoryGroup) return null;
  return {
    ...entry,
    nextSpec,
    categoryGroup,
  };
}
