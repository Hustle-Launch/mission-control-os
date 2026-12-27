/**
 * Pure interactive goal-based workflow filter taxonomy for `/use-cases`.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import { USE_CASE_LIST, type UseCaseSlug, type UseCaseSpec } from "./marketing-content";

export const USE_CASE_FILTER_IDS = [
  "all",
  "seo_aeo",
  "portal_reporting",
  "crm_ops",
] as const;

export type UseCaseFilterId = (typeof USE_CASE_FILTER_IDS)[number];

const USE_CASE_FILTER_SET: ReadonlySet<string> = new Set(USE_CASE_FILTER_IDS);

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

const FILTER_SLUG_SETS: Record<UseCaseFilterId, ReadonlySet<UseCaseSlug>> = {
  all: new Set(USE_CASE_FILTER_GROUPS[0]!.slugs),
  seo_aeo: new Set(USE_CASE_FILTER_GROUPS[1]!.slugs),
  portal_reporting: new Set(USE_CASE_FILTER_GROUPS[2]!.slugs),
  crm_ops: new Set(USE_CASE_FILTER_GROUPS[3]!.slugs),
};

/** Prototype-safe membership check against the closed `/use-cases` filter allowlist. */
export function isUseCaseFilterId(value: unknown): value is UseCaseFilterId {
  return typeof value === "string" && USE_CASE_FILTER_SET.has(value);
}

/** Normalize any candidate filter value fail-closed to `"all"`. */
export function normalizeUseCaseFilterId(raw: unknown): UseCaseFilterId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isUseCaseFilterId(normalized) ? normalized : "all";
}

/** Check whether a use-case slug belongs to the active filter group (fail-closed to `"all"`). */
export function isUseCaseInFilter(slug: UseCaseSlug, filterId: unknown): boolean {
  const safeFilter = normalizeUseCaseFilterId(filterId);
  return FILTER_SLUG_SETS[safeFilter].has(slug);
}

/** Filter `USE_CASE_LIST` cleanly while preserving canonical order (fail-closed to all 6). */
export function filterUseCases(filterId: unknown): ReadonlyArray<UseCaseSpec> {
  const safeFilter = normalizeUseCaseFilterId(filterId);
  const allowed = FILTER_SLUG_SETS[safeFilter];
  return USE_CASE_LIST.filter((uc) => allowed.has(uc.slug));
}

/** Return the exact number of shipped use cases in a filter group. */
export function getUseCaseFilterCount(filterId: unknown): number {
  const safeFilter = normalizeUseCaseFilterId(filterId);
  return FILTER_SLUG_SETS[safeFilter].size;
}
