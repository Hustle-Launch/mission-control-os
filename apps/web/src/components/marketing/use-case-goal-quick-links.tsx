import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { PlanAttributionSource } from "@/lib/plan-intent";
import {
  buildUseCasesHubSearch,
  getUseCaseFilterCount,
  USE_CASE_GOAL_QUERY_GROUPS,
  USE_CASE_HUB_GRID_HASH,
} from "@/lib/use-case-switcher";
import type { PlanId } from "../../../convex/lib/plans";

export type UseCaseGoalQuickLinkSource = Extract<PlanAttributionSource, "home" | "for_agencies">;

/**
 * Compact zero-PII workflow goal quick-links bridging `/` and `/for-agencies`
 * directly into pre-filtered `/use-cases?goal=...#workflows` views.
 *
 * - Carries strictly allowlisted `?plan=`, `?src=`, and `?goal=` query params via
 *   `buildUseCasesHubSearch` (never echoing raw input, zero PII, zero outbound network calls).
 * - Explicit pixel typography & spacing, `>= 44px` tap targets, `whitespace-normal`,
 *   WCAG AA light/dark contrast, and `0px` horizontal overflow at `375x667` and `1280x800`.
 */
export function UseCaseGoalQuickLinks({
  selectedPlan = null,
  attributionSource,
  label = "Jump to workflows by starting agency goal",
  centered = false,
  className = "",
}: {
  selectedPlan?: PlanId | null;
  attributionSource: UseCaseGoalQuickLinkSource;
  label?: string;
  centered?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <p
        className={`text-[12px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400 ${
          centered ? "text-center" : ""
        }`}
      >
        {label}
      </p>
      <div className="mt-[10px] grid w-full grid-cols-1 gap-[8px] sm:grid-cols-3">
        {USE_CASE_GOAL_QUERY_GROUPS.map((group) => {
          const count = getUseCaseFilterCount(group.id);
          return (
            <Link
              key={group.id}
              to="/use-cases"
              hash={USE_CASE_HUB_GRID_HASH}
              search={buildUseCasesHubSearch(selectedPlan, attributionSource, group.id)}
              className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-sky-300 bg-sky-50 px-[12px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-sky-900 whitespace-normal transition hover:bg-sky-100 focus-visible:outline-[#0284c7] dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-sky-900/70 dark:focus-visible:outline-sky-400"
            >
              <span className="min-w-0">{group.label}</span>
              <span className="inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full bg-white/80 px-[6px] py-[2px] text-[11px] font-bold tabular-nums leading-[14px] text-sky-900 dark:bg-sky-900/80 dark:text-sky-100">
                {count}
              </span>
              <span className="sr-only">
                {" "}
                {count === 1 ? "workflow" : "workflows"} on Use Cases page
              </span>
              <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
