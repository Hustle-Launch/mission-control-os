import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import {
  buildCompareHubSearch,
  COMPARE_CATEGORY_QUERY_GROUPS,
  COMPARE_HUB_GRID_HASH,
  getCompareFilterCount,
} from "@/lib/compare-switcher";
import type { PlanId } from "../../../convex/lib/plans";

export type CompareCategoryQuickLinkSource = "for_agencies" | "pricing" | "use_cases";

/**
 * Compact zero-PII category quick-links bridging `/for-agencies`, `/pricing`, and `/use-cases`
 * directly into pre-filtered `/compare?category=...#comparisons` views.
 *
 * - Carries strictly allowlisted `?plan=`, `?src=`, and `?category=` query params via
 *   `buildCompareHubSearch` (never echoing raw input, zero PII, zero outbound network calls).
 * - Explicit pixel typography & spacing, `>= 44px` tap targets, `whitespace-normal`,
 *   WCAG AA light/dark contrast, and `0px` horizontal overflow at `375x667` and `1280x800`.
 */
export function CompareCategoryQuickLinks({
  selectedPlan = null,
  attributionSource,
  label = "Jump to comparisons by replaced tool category",
  className = "",
}: {
  selectedPlan?: PlanId | null;
  attributionSource: CompareCategoryQuickLinkSource;
  label?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-[12px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400">
        {label}
      </p>
      <div className="mt-[10px] grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-4">
        {COMPARE_CATEGORY_QUERY_GROUPS.map((group) => {
          const count = getCompareFilterCount(group.id);
          return (
            <Link
              key={group.id}
              to="/compare"
              hash={COMPARE_HUB_GRID_HASH}
              search={buildCompareHubSearch(selectedPlan, attributionSource, group.id)}
              className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-sky-300 bg-sky-50 px-[12px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-sky-900 whitespace-normal transition hover:bg-sky-100 focus-visible:outline-[#0284c7] dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-sky-900/70 dark:focus-visible:outline-sky-400"
            >
              <span className="min-w-0">{group.label}</span>
              <span className="inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full bg-white/80 px-[6px] py-[2px] text-[11px] font-bold tabular-nums leading-[14px] text-sky-900 dark:bg-sky-900/80 dark:text-sky-100">
                {count}
              </span>
              <span className="sr-only">
                {" "}
                {count === 1 ? "comparison" : "comparisons"} on Compare page
              </span>
              <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
