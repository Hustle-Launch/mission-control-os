import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PLAN_CATALOG_LIST } from "@/lib/marketing-content";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import { buildMarketingSearch, type PlanAttributionSource } from "@/lib/plan-intent";
import type { PlanId } from "../../../convex/lib/plans";

export function PricingTierCards({
  auth,
  highlightedPlan = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = null,
  headingAs = "h3",
}: {
  auth: MarketingAuthState;
  highlightedPlan?: PlanId | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource | null;
  headingAs?: "h2" | "h3";
}) {
  const { isReadySignedIn, needsAgencySetup } = auth;
  const TierHeading = headingAs;

  return (
    <ul
      role="list"
      className="mx-auto grid max-w-[960px] grid-cols-1 gap-4 md:grid-cols-3"
    >
      {PLAN_CATALOG_LIST.map((p) => {
        const isCurrent = isReadySignedIn && activePlan === p.id;
        const isSelected = highlightedPlan === p.id && !isCurrent;

        const ctaLabel = isCurrent
          ? "Manage in Billing Portal"
          : isReadySignedIn && hasActiveSubscription
            ? `Switch to ${p.label} in Billing`
            : isReadySignedIn
              ? `Activate ${p.label} in Billing`
              : `Choose ${p.label}`;

        const ctaClass = p.featured
          ? "mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-center text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-100 whitespace-normal focus-visible:outline-[#0284c7] dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-[#0284c7]"
          : "mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2.5 text-center text-[14px] font-semibold text-white transition hover:bg-black whitespace-normal dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-[#0284c7]";

        const highlightRing =
          isCurrent || isSelected
            ? "ring-2 ring-sky-600 ring-offset-2 ring-offset-[#FCFCF9] dark:ring-sky-400 dark:ring-offset-zinc-900"
            : "";

        return (
          <li
            key={p.id}
            className={`flex min-w-0 flex-col justify-between rounded-2xl border p-6 text-left ${highlightRing} ${
              p.featured
                ? "border-zinc-900 bg-zinc-900 text-white shadow-lg dark:border-white dark:bg-white dark:text-zinc-900"
                : "border-black/10 bg-[#FCFCF9] text-zinc-900 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-100"
            }`}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TierHeading
                  className={`text-[13px] font-semibold uppercase tracking-[0.14em] ${
                    p.featured
                      ? "text-zinc-200 dark:text-zinc-700"
                      : "text-zinc-700 dark:text-zinc-200"
                  }`}
                >
                  {p.label}
                </TierHeading>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isCurrent ? (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                        p.featured
                          ? "bg-emerald-500/20 text-emerald-200 ring-emerald-400/40 dark:bg-emerald-600/15 dark:text-emerald-800 dark:ring-emerald-700/30"
                          : "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                      }`}
                    >
                      Current plan
                    </span>
                  ) : null}
                  {isSelected ? (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                        p.featured
                          ? "bg-sky-400/20 text-sky-100 ring-sky-300/40 dark:bg-sky-600/15 dark:text-sky-900 dark:ring-sky-700/30"
                          : "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                      }`}
                    >
                      Selected
                    </span>
                  ) : null}
                  {p.featured ? (
                    <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/25 dark:bg-zinc-900/10 dark:text-zinc-900 dark:ring-zinc-900/20">
                      Most popular
                    </span>
                  ) : null}
                </div>
              </div>

              <p className="text-[32px] font-bold leading-none tracking-tight tabular-nums">
                ${p.priceMonthly}
                <span
                  aria-hidden="true"
                  className={`text-[14px] font-medium ${
                    p.featured
                      ? "text-zinc-200 dark:text-zinc-700"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  /mo
                </span>
                <span className="sr-only"> per month</span>
              </p>

              <div className="space-y-1">
                <p
                  className={`text-[14px] font-semibold ${
                    p.featured
                      ? "text-white dark:text-zinc-900"
                      : "text-zinc-900 dark:text-zinc-100"
                  }`}
                >
                  Up to {p.seats} agency staff seats
                </p>
                <p
                  className={`text-[12px] leading-snug ${
                    p.featured
                      ? "text-zinc-200 dark:text-zinc-700"
                      : "text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  + unlimited external Client Portal users (outside staff seats)
                </p>
              </div>

              <p
                className={`text-[13px] leading-relaxed ${
                  p.featured
                    ? "text-zinc-200 dark:text-zinc-700"
                    : "text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {p.summary}. Every core module included with zero per-page crawl fees.
              </p>
            </div>

            {needsAgencySetup ? (
              <Link
                to="/select-agency"
                search={buildMarketingSearch(p.id, attributionSource)}
                className={ctaClass}
              >
                {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : isReadySignedIn ? (
              <Link
                to="/app/settings"
                search={buildMarketingSearch(p.id, attributionSource)}
                className={ctaClass}
              >
                {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <Link
                to="/sign-up"
                search={buildMarketingSearch(p.id, attributionSource)}
                className={ctaClass}
              >
                {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
