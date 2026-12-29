/**
 * Pure interactive replaced-tool category filter taxonomy for `/compare`.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, and root `bun test`.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import { COMPARE_LIST, type CompareSlug, type CompareSpec } from "./marketing-content";

export const COMPARE_FILTER_IDS = [
  "all",
  "seo_crawlers",
  "local_seo",
  "crm_portals",
  "social_delivery",
] as const;

export type CompareFilterId = (typeof COMPARE_FILTER_IDS)[number];

const COMPARE_FILTER_SET: ReadonlySet<string> = new Set(COMPARE_FILTER_IDS);

/** Verified destination anchor hash on every `/compare/*` guide for per-card migration quick jumps. */
export const COMPARE_CARD_QUICK_JUMP_HASH = "migration" as const;

export type CompareFilterGroup = {
  readonly id: CompareFilterId;
  readonly label: string;
  readonly summary: string;
  readonly slugs: ReadonlyArray<CompareSlug>;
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
