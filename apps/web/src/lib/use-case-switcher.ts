/**
 * Pure interactive goal-based workflow filter taxonomy for `/use-cases`.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import type { PlanId } from "../../convex/lib/plans";
import { USE_CASE_LIST, type UseCaseSlug, type UseCaseSpec } from "./marketing-content";
import {
  buildMarketingSearch,
  validateStrictPlanSearch,
  type PlanAttributionSource,
} from "./plan-intent";

export const USE_CASE_FILTER_IDS = [
  "all",
  "seo_aeo",
  "portal_reporting",
  "crm_ops",
] as const;

export type UseCaseFilterId = (typeof USE_CASE_FILTER_IDS)[number];

/** Strictly allowlisted non-"all" `?goal=` URL-query values for `/use-cases`. */
export const USE_CASE_GOAL_QUERY_IDS = [
  "seo_aeo",
  "portal_reporting",
  "crm_ops",
] as const satisfies ReadonlyArray<Exclude<UseCaseFilterId, "all">>;

export type UseCaseGoalQueryId = (typeof USE_CASE_GOAL_QUERY_IDS)[number];

const USE_CASE_FILTER_SET: ReadonlySet<string> = new Set(USE_CASE_FILTER_IDS);
const USE_CASE_GOAL_QUERY_SET: ReadonlySet<string> = new Set(USE_CASE_GOAL_QUERY_IDS);

/** Verified destination anchor hash on `/use-cases` for goal-filtered deep links. */
export const USE_CASE_HUB_GRID_HASH = "workflows" as const;

export type UseCasePreviewHash =
  | "crawl-preview"
  | "aeo-preview"
  | "portal-preview"
  | "crm-preview"
  | "social-preview"
  | "surfaces-preview";

export type UseCasePreviewLinkSpec = {
  readonly hash: UseCasePreviewHash;
  readonly label: string;
};

/** 1:1 mapping from every shipped `/use-cases/*` slug to its interactive preview section hash. */
export const USE_CASE_PREVIEW_LINKS: Record<UseCaseSlug, UseCasePreviewLinkSpec> = {
  "local-seo-audits": {
    hash: "crawl-preview",
    label: "Local Crawl Preview",
  },
  "aeo-and-ai-search-audits": {
    hash: "aeo-preview",
    label: "AEO Audit Preview",
  },
  "agency-client-portal": {
    hash: "portal-preview",
    label: "Client Portal Preview",
  },
  "dual-agency-and-client-crm": {
    hash: "crm-preview",
    label: "Dual CRM Preview",
  },
  "social-approvals-and-reporting": {
    hash: "social-preview",
    label: "Social & Reports Preview",
  },
  "multi-surface-agency-operations": {
    hash: "surfaces-preview",
    label: "Multi-Surface Preview",
  },
} as const;

export type UseCaseFilterGroup = {
  readonly id: UseCaseFilterId;
  readonly label: string;
  readonly summary: string;
  readonly slugs: ReadonlyArray<UseCaseSlug>;
};

export type UseCaseGoalQueryGroup = Omit<UseCaseFilterGroup, "id"> & {
  readonly id: UseCaseGoalQueryId;
};

export type UseCasesHubSearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  goal?: UseCaseGoalQueryId;
};

export const USE_CASE_FILTER_GROUPS: ReadonlyArray<UseCaseFilterGroup> = [
  {
    id: "all",
    label: "All workflows",
    summary: "Showing all 6 agency workflows included on every flat monthly plan.",
    slugs: [
      "local-seo-audits",
      "aeo-and-ai-search-audits",
      "agency-client-portal",
      "dual-agency-and-client-crm",
      "social-approvals-and-reporting",
      "multi-surface-agency-operations",
    ],
  },
  {
    id: "seo_aeo",
    label: "SEO & AEO Audits",
    summary:
      "Unmetered local Rust mc-agent technical SEO crawls, Core Web Vitals, and AI-search AEO readiness.",
    slugs: ["local-seo-audits", "aeo-and-ai-search-audits"],
  },
  {
    id: "portal_reporting",
    label: "Client Portal & Reporting",
    summary:
      "Isolated $0 Client Portal sharing, look-ahead social approvals, saved audit snapshots, and CSV exports.",
    slugs: ["agency-client-portal", "social-approvals-and-reporting"],
  },
  {
    id: "crm_ops",
    label: "CRM & Multi-Surface Ops",
    summary:
      "Partitioned Agency and Client CRMs, won-deal onboarding, ⌘K cockpit search, and companion surfaces.",
    slugs: ["dual-agency-and-client-crm", "multi-surface-agency-operations"],
  },
] as const;

const FILTER_SLUG_MAP: ReadonlyMap<UseCaseFilterId, ReadonlySet<string>> = new Map(
  USE_CASE_FILTER_GROUPS.map((group) => [group.id, new Set<string>(group.slugs)]),
);

const ALL_USE_CASE_SLUGS: ReadonlySet<string> = new Set<string>(
  USE_CASE_FILTER_GROUPS[0]!.slugs,
);

/** Prototype-safe membership check against the closed `/use-cases` filter allowlist. */
export function isUseCaseFilterId(value: unknown): value is UseCaseFilterId {
  return typeof value === "string" && USE_CASE_FILTER_SET.has(value);
}

/**
 * Strictly allowlist exact canonical lowercase non-"all" `?goal=` query values.
 * Rejects `"all"`, whitespace-padded or mixed-case strings, arrays, non-strings, and prototype keys.
 */
export function isUseCaseGoalQueryId(value: unknown): value is UseCaseGoalQueryId {
  return typeof value === "string" && USE_CASE_GOAL_QUERY_SET.has(value);
}

/** Normalize a raw `?goal=` query value strictly fail-closed to a non-"all" ID or `null`. */
export function normalizeUseCaseGoalQuery(raw: unknown): UseCaseGoalQueryId | null {
  return isUseCaseGoalQueryId(raw) ? raw : null;
}

/** Ordered list of the 3 non-"all" workflow goal groups for cross-page quick links. */
export const USE_CASE_GOAL_QUERY_GROUPS: ReadonlyArray<UseCaseGoalQueryGroup> =
  USE_CASE_FILTER_GROUPS.filter((group): group is UseCaseGoalQueryGroup =>
    isUseCaseGoalQueryId(group.id),
  );

/**
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator for `/use-cases`.
 * Preserves allowlisted `plan` and `src` (via `validateStrictPlanSearch`) and strictly allowlisted
 * non-"all" `goal`, discarding `"all"`, whitespace/mixed-case strings, arrays, unknown keys,
 * and prototype-mutating payloads cleanly without echoing arbitrary input.
 */
export function validateUseCasesHubSearch(search: Record<string, unknown>): UseCasesHubSearch {
  if (!search || typeof search !== "object" || Array.isArray(search)) {
    return {};
  }
  const base = validateStrictPlanSearch(search);
  const rawGoal = Object.prototype.hasOwnProperty.call(search, "goal") ? search.goal : undefined;
  const goal = normalizeUseCaseGoalQuery(rawGoal);
  return {
    ...base,
    ...(goal ? { goal } : {}),
  };
}

/**
 * Build a cleanly typed TanStack Router search object for `/use-cases` containing only allowlisted
 * `plan`, `src`, and optional non-"all" `goal` (omitting `goal` for `"all"` or invalid input).
 */
export function buildUseCasesHubSearch(
  plan?: PlanId | null,
  src?: PlanAttributionSource | null,
  goal?: UseCaseFilterId | null,
): UseCasesHubSearch {
  const base = buildMarketingSearch(plan, src);
  const validGoal = normalizeUseCaseGoalQuery(goal);
  return {
    ...base,
    ...(validGoal ? { goal: validGoal } : {}),
  };
}

/** Normalize any candidate filter value fail-closed to `"all"`. */
export function normalizeUseCaseFilterId(raw: unknown): UseCaseFilterId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isUseCaseFilterId(normalized) ? normalized : "all";
}

/**
 * Prototype-safe check for whether a use-case slug belongs to the active filter group
 * (fails closed to `"all"` for unknown filter IDs and returns `false` for non-string or unknown slugs).
 */
export function isUseCaseInFilter(slug: unknown, filterId: unknown): boolean {
  if (typeof slug !== "string") return false;
  const safeFilter = normalizeUseCaseFilterId(filterId);
  const allowed = FILTER_SLUG_MAP.get(safeFilter) ?? ALL_USE_CASE_SLUGS;
  return allowed.has(slug);
}

/** Filter `USE_CASE_LIST` cleanly while preserving canonical order (fail-closed to all 6). */
export function filterUseCases(filterId: unknown): ReadonlyArray<UseCaseSpec> {
  const safeFilter = normalizeUseCaseFilterId(filterId);
  const allowed = FILTER_SLUG_MAP.get(safeFilter) ?? ALL_USE_CASE_SLUGS;
  return USE_CASE_LIST.filter((uc) => allowed.has(uc.slug));
}

/** Return the exact number of shipped use cases in a filter group (fail-closed to 6). */
export function getUseCaseFilterCount(filterId: unknown): number {
  const safeFilter = normalizeUseCaseFilterId(filterId);
  return (FILTER_SLUG_MAP.get(safeFilter) ?? ALL_USE_CASE_SLUGS).size;
}
