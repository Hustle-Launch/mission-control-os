import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { PricingTierCards } from "@/components/marketing/pricing-tier-cards";
import { PlanEstimator } from "@/components/marketing/plan-estimator";
import { RoiWorksheetWidget } from "@/components/marketing/roi-worksheet-widget";
import { RolloutRoiBridgeStrip } from "@/components/marketing/rollout-roi-bridge-strip";
import { CompareCategoryQuickLinks } from "@/components/marketing/compare-category-quick-links";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import {
  COMPARE_LIST,
  COMPARISON_ROWS,
  PLAN_CATALOG_LIST,
  PRICING_FAQS,
  PRICING_PAGE_META,
} from "@/lib/marketing-content";
import {
  initialStaffSeatsForPlan,
  recommendAgencyPlan,
  validatePricingSearch,
} from "@/lib/plan-estimator";
import { buildMarketingSearch } from "@/lib/plan-intent";
import { buildForAgenciesSearch } from "@/lib/stack-consolidation";
import { buildPricingJsonLd, publicPageHead } from "@/lib/seo";
import type { PlanId } from "../../convex/lib/plans";

const PRICING_JSON_LD = buildPricingJsonLd();

export const Route = createFileRoute("/pricing")({
  validateSearch: validatePricingSearch,
  head: () =>
    publicPageHead({
      title: PRICING_PAGE_META.title,
      description: PRICING_PAGE_META.description,
      path: "/pricing",
      ogImage: PRICING_PAGE_META.ogImage,
      ogImageAlt: PRICING_PAGE_META.ogImageAlt,
      jsonLd: PRICING_JSON_LD,
    }),
  component: PricingPage,
});

function PricingPage() {
  // Re-validate through validatePricingSearch so rejected query keys from __root's parentSearch
  // merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validatePricingSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const [sharedStaffSeats, setSharedStaffSeats] = useState<number>(() =>
    search.seats !== undefined ? search.seats : initialStaffSeatsForPlan(search.plan ?? null),
  );
  const [estimatorPlan, setEstimatorPlan] = useState<PlanId | null>(() =>
    search.seats !== undefined ? recommendAgencyPlan(search.seats).planId : null,
  );
  const prevUrlPlanRef = useRef(search.plan ?? null);
  const prevUrlSeatsRef = useRef(search.seats ?? null);
  useEffect(() => {
    const nextPlan = search.plan ?? null;
    const nextSeats = search.seats ?? null;
    if (nextSeats !== prevUrlSeatsRef.current || nextPlan !== prevUrlPlanRef.current) {
      prevUrlSeatsRef.current = nextSeats;
      prevUrlPlanRef.current = nextPlan;
      if (nextSeats !== null) {
        setSharedStaffSeats(nextSeats);
        setEstimatorPlan(recommendAgencyPlan(nextSeats).planId);
      } else {
        setEstimatorPlan(null);
        setSharedStaffSeats(initialStaffSeatsForPlan(nextPlan));
      }
    }
  }, [search.plan, search.seats]);
  const effectivePlan = estimatorPlan ?? search.plan ?? null;
  const hasConfiguredSeats = search.seats !== undefined || estimatorPlan !== null;

  return (
    <div className="mc-light-surface min-h-dvh bg-[#FCFCF9] text-[#0b0b0f] selection:bg-[#89dceb]/30 dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <PublicHeader auth={auth} />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <section className="relative overflow-hidden px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12 lg:px-8 lg:pt-16">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute left-1/2 top-[-120px] h-[360px] w-[680px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[960px]">
            <MarketingBreadcrumb items={[{ label: "Home", to: "/" }, { label: "Pricing" }]} />

            <div className="text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Flat agency pricing
              </p>
              <h1 className="mx-auto mt-3 max-w-[740px] text-[30px] font-bold leading-[1.04] tracking-[-0.03em] text-[#0b0b0f] sm:text-[46px] lg:text-[56px] dark:text-white">
                Every agency module included. Scale cleanly by team seats.
              </h1>
              <p className="mx-auto mt-4 max-w-[640px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
                No per-page crawl metering and no artificial cap on client workspaces. External
                Client Portal users stay outside your staff organization and never consume team
                seats.
              </p>
            </div>

            <div className="mt-8 sm:mt-10">
              <PricingTierCards
                auth={auth}
                highlightedPlan={effectivePlan}
                activePlan={activePlan}
                hasActiveSubscription={hasActiveSubscription}
                attributionSource="pricing"
                headingAs="h2"
              />
            </div>

            <div className="mt-6 flex flex-col items-center gap-2 text-center text-[13px] text-zinc-600 dark:text-zinc-300">
              <p className="inline-flex flex-wrap items-center justify-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  Explore your workspace free — no credit card required. Self Client auto-created
                  on signup.
                </span>
              </p>
              <p>
                Upgrade, switch tiers, or cancel renewal anytime in the Stripe Billing Portal.{" "}
                <Link
                  to="/refunds"
                  className="font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-700 dark:text-zinc-100 dark:hover:text-zinc-300"
                >
                  Refund &amp; Cancellation Policy
                </Link>
                .
              </p>
            </div>
          </div>
        </section>

        <PlanEstimator
          auth={auth}
          initialPlan={search.plan ?? null}
          initialClientPortalUsers={search.clients ?? null}
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="pricing_estimator"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="pricing"
          showRoiWorksheetLink
          hasAdjacentRoiWorksheet
          onPlanChange={setEstimatorPlan}
          className="border-t border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        <RoiWorksheetWidget
          auth={auth}
          initialPlan={search.plan ?? null}
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="pricing_roi_worksheet"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="pricing"
          syncedSiblingLabel="Seat & Portal Estimator"
          onPlanChange={setEstimatorPlan}
          className="border-t border-black/[0.06] bg-[#FCFCF9] dark:border-white/10 dark:bg-[#09090b]"
        />

        <section
          id="compare"
          aria-labelledby="compare-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Plan comparison
              </p>
              <h2
                id="compare-heading"
                className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Full cockpit capabilities across every tier
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Every plan includes the complete Mission Control OS workspace. Pick the tier that
                matches your staff seat count today and adjust anytime in the Stripe Billing Portal.
              </p>
            </div>

            <div className="mt-8 overflow-hidden rounded-2xl border border-black/[0.08] bg-[#FCFCF9] dark:border-white/10 dark:bg-zinc-950/60">
              <table
                role="table"
                className="block w-full border-collapse text-left md:table"
              >
                <caption className="sr-only">
                  Mission Control OS plan comparison across Starter, Agency Pro, and Enterprise
                </caption>
                <thead
                  role="rowgroup"
                  className="sr-only md:not-sr-only md:table-header-group md:border-b md:border-black/[0.08] md:bg-zinc-100/80 md:dark:border-white/10 md:dark:bg-zinc-900"
                >
                  <tr role="row" className="md:table-row">
                    <th
                      role="columnheader"
                      scope="col"
                      className="md:table-cell md:px-5 md:py-4 md:text-[12px] md:font-semibold md:uppercase md:tracking-wider md:text-zinc-700 md:dark:text-zinc-300"
                    >
                      Capability
                    </th>
                    {PLAN_CATALOG_LIST.map((plan) => (
                      <th
                        key={plan.id}
                        role="columnheader"
                        scope="col"
                        className="md:table-cell md:w-[155px] md:px-4 md:py-4 md:text-center md:text-[13px] md:font-semibold md:text-zinc-900 md:dark:text-white"
                      >
                        <div>{plan.label}</div>
                        <div className="mt-0.5 text-[12px] font-normal text-zinc-600 tabular-nums dark:text-zinc-400">
                          ${plan.priceMonthly}/mo
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody
                  role="rowgroup"
                  className="block divide-y divide-black/[0.08] md:table-row-group dark:divide-white/10"
                >
                  {COMPARISON_ROWS.map((row) => (
                    <tr
                      key={row.id}
                      role="row"
                      className="block p-4 md:table-row md:p-0 odd:bg-white/60 dark:odd:bg-zinc-900/40"
                    >
                      <th
                        role="rowheader"
                        scope="row"
                        className="block pb-3 font-normal md:table-cell md:px-5 md:py-4 md:align-top"
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                          {row.category}
                        </div>
                        <div className="mt-1 text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                          {row.feature}
                        </div>
                        <p className="mt-1 text-[13px] leading-5 text-zinc-600 dark:text-zinc-400">
                          {row.detail}
                        </p>
                      </th>
                      {PLAN_CATALOG_LIST.map((plan) => {
                        const value = row.values[plan.id];
                        const isIncluded = value === "Included";
                        return (
                          <td
                            key={plan.id}
                            role="cell"
                            className="flex items-center justify-between gap-3 border-t border-black/[0.05] py-2 text-[13px] md:table-cell md:border-t-0 md:px-4 md:py-4 md:text-center md:align-middle dark:border-white/[0.06]"
                          >
                            <span
                              aria-hidden="true"
                              className="font-medium text-zinc-600 md:hidden dark:text-zinc-400"
                            >
                              {plan.label} (${plan.priceMonthly}/mo)
                            </span>
                            {isIncluded ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Included</span>
                              </span>
                            ) : (
                              <span className="text-right font-semibold text-zinc-900 md:text-center dark:text-zinc-100">
                                {value}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8 flex flex-col gap-[16px] rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-[16px] sm:p-[24px] dark:border-white/10 dark:bg-zinc-800/70">
              <div className="flex flex-col items-start justify-between gap-[16px] sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <h3 className="text-[16px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    Replacing a fragmented SEO &amp; agency tool stack?
                  </h3>
                  <p className="text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                    See how Mission Control OS combines the local Rust crawler, dual CRM, delivery
                    tasks, and isolated Client Portal inside one Clerk multi-tenant cockpit.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-[8px] sm:w-auto sm:flex-row sm:flex-wrap">
                  <Link
                    to="/compare"
                    search={buildMarketingSearch(effectivePlan, "pricing")}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/10 bg-white px-[18px] py-[10px] text-[14px] font-semibold leading-[20px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Compare Stacks <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/use-cases"
                    search={buildMarketingSearch(effectivePlan, "pricing")}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/10 bg-white px-[18px] py-[10px] text-[14px] font-semibold leading-[20px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Explore Use Cases <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/for-agencies"
                    hash="stack-consolidation"
                    search={buildForAgenciesSearch({
                      plan: effectivePlan,
                      src: "pricing",
                      ...(hasConfiguredSeats ? { seats: sharedStaffSeats } : {}),
                    })}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/10 bg-white px-[18px] py-[10px] text-[14px] font-semibold leading-[20px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Stack Consolidation Builder{" "}
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <CompareCategoryQuickLinks
                selectedPlan={effectivePlan}
                attributionSource="pricing"
                className="border-t border-black/[0.06] pt-[14px] dark:border-white/10"
              />

              <div className="border-t border-black/[0.06] pt-[14px] dark:border-white/10">
                <p className="text-[12px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400">
                  Direct stack comparisons ({COMPARE_LIST.length} buyer guides)
                </p>
                <div className="mt-[10px] grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-4">
                  {COMPARE_LIST.map((cmp) => (
                    <Link
                      key={cmp.slug}
                      to={cmp.path}
                      search={buildMarketingSearch(effectivePlan, "pricing")}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[12px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                    >
                      <span className="truncate">{cmp.breadcrumbLabel}</span>
                      <span className="sr-only"> comparison guide</span>
                      <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-[16px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[16px] sm:p-[24px] dark:border-white/10 dark:bg-zinc-950/60">
              <div className="min-w-0 space-y-1">
                <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                  All six interactive workflow previews (zero login required)
                </h3>
                <p className="text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                  Inspect local crawl diffs, technical AEO checks, isolated Client Portal sharing,
                  Dual CRM partitions, social approvals, and multi-surface cockpit/webhook flows on
                  fictional sample data before creating an agency account.
                </p>
              </div>
              <div className="grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-3">
                <Link
                  to="/use-cases/local-seo-audits"
                  hash="crawl-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Local Crawl Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/aeo-and-ai-search-audits"
                  hash="aeo-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  AEO Audit Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/agency-client-portal"
                  hash="portal-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Client Portal Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/dual-agency-and-client-crm"
                  hash="crm-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Dual CRM Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/social-approvals-and-reporting"
                  hash="social-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Social &amp; Reports Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/multi-surface-agency-operations"
                  hash="surfaces-preview"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Multi-Surface Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <RolloutRoiBridgeStrip
          auth={auth}
          selectedPlan={effectivePlan}
          seats={hasConfiguredSeats ? sharedStaffSeats : null}
          attributionSource="pricing_rollout_bridge"
          surface="pricing"
        />

        <FaqSection
          id="pricing-faq"
          eyebrow="Pricing FAQ"
          heading="Questions agency owners ask before subscribing"
          subheading="Clear answers on team seats, external client portal access, local crawling, upgrades, and refunds."
          items={PRICING_FAQS}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />

        <section className="border-t border-black/[0.06] bg-[#f6f6f3] px-4 py-10 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-14 lg:px-8">
          <div className="mx-auto flex max-w-[960px] flex-col items-center justify-between gap-6 text-center lg:flex-row lg:text-left">
            <div>
              <h2 className="text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[28px] dark:text-white">
                Start with your Self Client workspace today.
              </h2>
              <p className="mt-2 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Create your agency org in minutes without a card, test the sample audit demo in the
                browser, and activate your plan whenever you&apos;re ready.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
              {auth.needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Finish agency setup <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Open Cockpit <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/sign-up"
                  search={buildMarketingSearch(effectivePlan, "pricing")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Create agency — free{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/use-cases"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-700 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Explore use cases
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
