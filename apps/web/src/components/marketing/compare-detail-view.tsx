import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Layers,
  ShieldCheck,
  Terminal,
  UsersRound,
} from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { MarkdownExportPanel } from "@/components/marketing/markdown-export-panel";
import { PricingTierCards } from "@/components/marketing/pricing-tier-cards";
import { FaqSection } from "@/components/marketing/faq-section";
import {
  buildCompareDetailBridgeSearches,
  buildCompareGuideShareUrl,
  formatCompareGuideMarkdown,
  normalizeCompareDetailSeatsQuery,
} from "@/lib/compare-guide-export";
import {
  COMPARE_HUB_GRID_HASH,
  getNextCompareGuide,
} from "@/lib/compare-switcher";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  COMPARE_LIST,
  USE_CASE_SPECS,
  type CompareSpec,
} from "@/lib/marketing-content";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import {
  normalizePlanAttributionSource,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  type PlanId,
} from "../../../convex/lib/plans";

export function CompareDetailView({
  spec,
  auth,
  selectedPlan = null,
  seats = null,
  incomingAttributionSource = null,
  activePlan = null,
  hasActiveSubscription = false,
}: {
  spec: CompareSpec;
  auth: MarketingAuthState;
  selectedPlan?: PlanId | null;
  seats?: number | null;
  incomingAttributionSource?: PlanAttributionSource | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
}) {
  const safeSelectedPlan = normalizePlanIntent(selectedPlan);
  const safeSeats = normalizeCompareDetailSeatsQuery(seats);
  const urlDerivedPlan: PlanId | null =
    safeSeats !== null ? recommendAgencyPlan(safeSeats).planId : safeSelectedPlan;
  const nextGuide = getNextCompareGuide(spec.slug);
  const currentIndex = COMPARE_LIST.findIndex((item) => item.slug === spec.slug);
  const excludedSiblingSlugs = new Set<string>([
    spec.slug,
    ...(nextGuide ? [nextGuide.nextSlug] : []),
  ]);
  const siblingCompares =
    currentIndex >= 0
      ? [1, 2, 3, 4, 5, 6, 7]
          .map((offset) => COMPARE_LIST[(currentIndex + offset) % COMPARE_LIST.length]!)
          .filter((item) => !excludedSiblingSlugs.has(item.slug))
          .slice(0, 3)
      : COMPARE_LIST.filter((item) => !excludedSiblingSlugs.has(item.slug)).slice(0, 3);
  const relatedUseCase = USE_CASE_SPECS[spec.relatedUseCaseSlug];
  const safeGuideAttribution = normalizePlanAttributionSource(spec.attributionSource) ?? "compare";
  const effectiveGuideAttribution = resolveWidgetAttributionSource(
    incomingAttributionSource,
    safeGuideAttribution,
    "compare",
  );

  const briefBaseId = useId();
  const [briefPlan, setBriefPlan] = useState<PlanId>(() => urlDerivedPlan ?? "pro");
  const [briefTierAnnouncement, setBriefTierAnnouncement] = useState<string>("");
  const prevSlugRef = useRef<string>(spec.slug);
  const prevSelectedPlanRef = useRef<PlanId | null>(safeSelectedPlan);
  const prevSeatsRef = useRef<number | null>(safeSeats);

  useEffect(() => {
    if (
      spec.slug !== prevSlugRef.current ||
      safeSelectedPlan !== prevSelectedPlanRef.current ||
      safeSeats !== prevSeatsRef.current
    ) {
      prevSlugRef.current = spec.slug;
      prevSelectedPlanRef.current = safeSelectedPlan;
      prevSeatsRef.current = safeSeats;
      setBriefPlan(urlDerivedPlan ?? "pro");
      setBriefTierAnnouncement("");
    }
  }, [spec.slug, safeSelectedPlan, safeSeats, urlDerivedPlan]);

  const {
    ctaSearch,
    migrationBridgeSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    categoryHubSearch,
    forAgenciesTimelineSearch,
    forAgenciesStackSearch,
    docsChecklistSearch,
    securityInspectorSearch,
    portalUseCaseSearch,
    siblingCompareSearch,
  } = buildCompareDetailBridgeSearches({
    slug: spec.slug,
    planId: urlDerivedPlan,
    src: effectiveGuideAttribution,
    seats: safeSeats,
    categoryId: nextGuide?.categoryId ?? null,
  });

  const briefBridges = buildCompareDetailBridgeSearches({
    slug: spec.slug,
    planId: briefPlan,
    src: effectiveGuideAttribution,
    seats: safeSeats,
    categoryId: nextGuide?.categoryId ?? null,
  });

  const briefShareUrl = useMemo(
    () =>
      buildCompareGuideShareUrl({
        slug: spec.slug,
        plan: briefPlan,
        seats: briefBridges.forwardedSeats,
        src: effectiveGuideAttribution,
      }),
    [spec.slug, briefPlan, briefBridges.forwardedSeats, effectiveGuideAttribution],
  );

  const compareMarkdown = useMemo(
    () =>
      formatCompareGuideMarkdown({
        slug: spec.slug,
        planId: briefPlan,
        seats: briefBridges.forwardedSeats,
      }),
    [spec.slug, briefPlan, briefBridges.forwardedSeats],
  );

  const hasConfiguredDetailQuery = urlDerivedPlan !== null || safeSeats !== null;
  const relatedUseCaseSearch =
    spec.relatedUseCaseSlug === "agency-client-portal"
      ? hasConfiguredDetailQuery
        ? portalUseCaseSearch
        : undefined
      : hasConfiguredDetailQuery
        ? ctaSearch
        : undefined;

  function handleSelectBriefPlan(nextTier: PlanId) {
    setBriefPlan(nextTier);
    const plan = PLANS[nextTier];
    setBriefTierAnnouncement(
      `${plan.label} selected for comparison brief ($${plan.priceMonthly} per month, up to ${plan.seats} Clerk staff seats plus unlimited Client Portal users at $0 extra).`,
    );
  }

  const primaryLabel = auth.needsAgencySetup
    ? "Finish agency setup"
    : auth.isReadySignedIn
      ? "Open Cockpit"
      : "Create agency — free";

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
        {/* Hero */}
        <section className="relative overflow-hidden px-4 pb-10 pt-5 sm:px-6 sm:pb-14 sm:pt-12 lg:px-8 lg:pt-14">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute left-1/2 top-[-120px] h-[360px] w-[680px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1040px]">
            <MarketingBreadcrumb
              items={[
                { label: "Home", to: "/" },
                { label: "Compare", to: "/compare" },
                { label: spec.breadcrumbLabel },
              ]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                {spec.eyebrow}
              </p>
              <h1 className="mt-2.5 text-[28px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0b0b0f] sm:text-[44px] lg:text-[52px] dark:text-white">
                {spec.headline}
              </h1>
              <p className="mx-auto mt-3.5 max-w-[660px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
                {spec.subheadline}
              </p>

              <div className="mx-auto mt-6 flex max-w-[420px] flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {auth.needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    {primaryLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    {primaryLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    {primaryLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}

                <Link
                  to="/pricing"
                  search={pricingEstimatorSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  View flat pricing (${PLANS.starter.priceMonthly}–${PLANS.enterprise.priceMonthly}/mo)
                </Link>
              </div>

              <div className="mt-2.5 flex justify-center">
                <Link
                  to="/compare"
                  hash="roi-worksheet"
                  search={compareRoiSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Calculate your stack ROI</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>

              <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">
                Every core module included on Starter (${PLANS.starter.priceMonthly}/mo), Agency Pro
                (${PLANS.pro.priceMonthly}/mo), and Enterprise (${PLANS.enterprise.priceMonthly}/mo)
                + unlimited Client Portal users at $0 extra.
              </p>
            </div>
          </div>
        </section>

        {/* Honest Verdict & Fit Boundaries */}
        <section
          id="verdict"
          aria-labelledby="compare-verdict-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[720px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Transparent fit breakdown
              </p>
              <h2
                id="compare-verdict-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                {spec.verdictHeading}
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                {spec.verdictBody}
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              <article className="rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 sm:p-6 dark:border-white/10 dark:bg-zinc-800/60">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Best fit
                </p>
                <h3 className="mt-2 text-[17px] font-semibold text-zinc-900 dark:text-white">
                  When Mission Control OS fits best
                </h3>
                <ul className="mt-3 space-y-2.5 text-[13px] leading-6 text-zinc-700 dark:text-zinc-300">
                  {spec.whenMissionControlFits.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="mt-1 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 sm:p-6 dark:border-white/10 dark:bg-zinc-800/60">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Honest boundaries
                </p>
                <h3 className="mt-2 text-[17px] font-semibold text-zinc-900 dark:text-white">
                  When you might keep {spec.competitorsLabel}
                </h3>
                <ul className="mt-3 space-y-2.5 text-[13px] leading-6 text-zinc-700 dark:text-zinc-300">
                  {spec.whenAlternativeFits.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <Info
                        className="mt-1 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Side-by-Side Architecture & Workflow Matrix */}
        <section
          id="matrix"
          aria-labelledby="compare-matrix-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-12 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Side-by-side architecture
              </p>
              <h2
                id="compare-matrix-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                {spec.matrixHeading}
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Workflow comparison grounded strictly in implemented Mission Control OS
                architecture—no fabricated competitor price estimates or unverified benchmarks.
              </p>
            </div>

            <div className="mt-8 overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900">
              <table
                role="table"
                className="block w-full border-collapse text-left md:table"
              >
                <caption className="sr-only">
                  Workflow and architecture comparison between Mission Control OS and{" "}
                  {spec.competitorsLabel}
                </caption>
                <thead
                  role="rowgroup"
                  className="sr-only md:not-sr-only md:table-header-group md:border-b md:border-black/[0.08] md:bg-zinc-100/80 md:dark:border-white/10 md:dark:bg-zinc-950"
                >
                  <tr role="row" className="md:table-row">
                    <th
                      role="columnheader"
                      scope="col"
                      className="md:table-cell md:w-[26%] md:px-5 md:py-4 md:text-[12px] md:font-semibold md:uppercase md:tracking-wider md:text-zinc-700 md:dark:text-zinc-300"
                    >
                      Workflow Dimension
                    </th>
                    <th
                      role="columnheader"
                      scope="col"
                      className="md:table-cell md:w-[37%] md:px-5 md:py-4 md:text-[12px] md:font-semibold md:uppercase md:tracking-wider md:text-sky-800 md:dark:text-sky-300"
                    >
                      Mission Control OS
                    </th>
                    <th
                      role="columnheader"
                      scope="col"
                      className="md:table-cell md:w-[37%] md:px-5 md:py-4 md:text-[12px] md:font-semibold md:uppercase md:tracking-wider md:text-zinc-700 md:dark:text-zinc-300"
                    >
                      {spec.competitorsLabel}
                    </th>
                  </tr>
                </thead>
                <tbody
                  role="rowgroup"
                  className="block divide-y divide-black/[0.08] md:table-row-group dark:divide-white/10"
                >
                  {spec.matrixRows.map((row) => (
                    <tr
                      key={row.id}
                      role="row"
                      className="block p-4 md:table-row md:p-0 odd:bg-[#FCFCF9]/70 dark:odd:bg-zinc-950/40"
                    >
                      <th
                        role="rowheader"
                        scope="row"
                        className="block pb-3 text-[14px] font-semibold text-zinc-900 md:table-cell md:w-[26%] md:px-5 md:py-4 md:align-top dark:text-white"
                      >
                        {row.dimension}
                      </th>
                      <td
                        role="cell"
                        className="flex flex-col gap-1 border-t border-black/[0.05] py-3 text-left text-[13px] leading-5 text-zinc-800 md:table-cell md:w-[37%] md:border-t-0 md:px-5 md:py-4 md:align-top dark:border-white/[0.06] dark:text-zinc-200"
                      >
                        <span
                          aria-hidden="true"
                          className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 md:hidden dark:text-sky-300"
                        >
                          Mission Control OS
                        </span>
                        <span>{row.missionControl}</span>
                      </td>
                      <td
                        role="cell"
                        className="flex flex-col gap-1 border-t border-black/[0.05] py-3 text-left text-[13px] leading-5 text-zinc-600 md:table-cell md:w-[37%] md:border-t-0 md:px-5 md:py-4 md:align-top dark:border-white/[0.06] dark:text-zinc-300"
                      >
                        <span
                          aria-hidden="true"
                          className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 md:hidden dark:text-zinc-400"
                        >
                          {spec.competitorsLabel}
                        </span>
                        <span>{row.alternativeStack}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Partner-Ready Comparison Brief Export (zero-CLS tier selector + MarkdownExportPanel) */}
            <div
              id="compare-brief"
              className="scroll-mt-28 lg:scroll-mt-20 mt-[24px] min-w-0 rounded-[20px] border border-black/[0.08] bg-white p-[14px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900"
            >
              <div className="flex min-w-0 flex-col gap-[10px] sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.2em] text-zinc-600 dark:text-zinc-400">
                    Zero-PII partner brief
                  </p>
                  <h3
                    id={`${briefBaseId}-heading`}
                    className="mt-[4px] text-[18px] font-semibold leading-[24px] tracking-[-0.02em] text-zinc-900 dark:text-white"
                  >
                    Export Mission Control OS vs. {spec.competitorsLabel} comparison brief
                  </h3>
                  <p className="mt-[4px] text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                    Choose your agency&apos;s staff tier below and copy a clean Markdown brief
                    grounded strictly in the {spec.matrixRows.length} architecture rows, honest
                    fit boundaries, and 3-step migration path above — zero invented competitor
                    dollar figures.
                  </p>
                </div>

                {/* Non-interactive tier summary overlap (mathematical 0.0px CLS) */}
                <div className="grid shrink-0 grid-cols-1">
                  {PLAN_ORDER.map((id) => {
                    const plan = PLANS[id];
                    const isSelected = briefPlan === id;
                    return (
                      <div
                        key={id}
                        aria-hidden={!isSelected ? "true" : undefined}
                        inert={!isSelected}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-start sm:justify-end ${
                          isSelected ? "visible" : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-[12px] py-[4px] text-[12px] font-semibold leading-[16px] tabular-nums text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                          {plan.label} · ${plan.priceMonthly}/mo · up to {plan.seats} staff seats
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-[14px] flex min-w-0 flex-col gap-[8px]">
                <p
                  id={`${briefBaseId}-tier-label`}
                  className="text-[12px] font-semibold leading-[16px] text-zinc-800 dark:text-zinc-200"
                >
                  Select target flat agency tier for your partner brief
                </p>
                <div
                  role="group"
                  aria-labelledby={`${briefBaseId}-tier-label`}
                  className="grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-3"
                >
                  {PLAN_ORDER.map((id) => {
                    const plan = PLANS[id];
                    const isSelected = briefPlan === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSelectBriefPlan(id)}
                        className={`scroll-mt-28 lg:scroll-mt-20 flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-xl border px-[12px] py-[8px] text-center transition ${
                          isSelected
                            ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                            : "border-black/15 bg-[#FCFCF9] text-zinc-900 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                        }`}
                      >
                        <span className="text-[13px] font-semibold leading-[18px] tabular-nums">
                          {plan.label} · ${plan.priceMonthly}/mo
                        </span>
                        <span
                          className={`mt-[2px] text-[11px] leading-[15px] tabular-nums ${
                            isSelected
                              ? "text-zinc-200 dark:text-zinc-900"
                              : "text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          Up to {plan.seats} staff seats · $0 /portal
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-[12px] min-w-0">
                <MarkdownExportPanel
                  markdown={compareMarkdown}
                  copyButtonLabel="Copy comparison brief"
                  copiedButtonLabel="Copied brief"
                  copyAriaLabel="Copy comparison brief — Markdown"
                  copiedAriaLabel="Copied brief — Markdown"
                  textareaAriaLabel={`Partner-ready Mission Control OS vs. ${spec.competitorsLabel} Markdown comparison brief`}
                  copiedAnnouncement="Copied partner-ready Markdown comparison brief to clipboard."
                  manualAnnouncement="Clipboard unavailable. Partner-ready Markdown comparison brief preview opened below for manual copy."
                  shareLink={{
                    url: briefShareUrl,
                    buttonLabel: "Copy comparison brief link",
                    copiedButtonLabel: "Copied comparison brief link",
                    copyAriaLabel: "Copy comparison brief link",
                    copiedAriaLabel: "Copied comparison brief link to clipboard",
                    copiedHeaderText: "Copied brief link",
                    inputAriaLabel: `Shareable Mission Control OS vs. ${spec.competitorsLabel} comparison brief URL — press Command+C or Control+C to copy, Escape to hide`,
                    copiedAnnouncement:
                      "Copied shareable agency comparison brief link to clipboard.",
                    manualAnnouncement:
                      "Clipboard unavailable. Shareable comparison brief URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
                    helperText:
                      "Brief links share only allowlisted tier and optional staff seat count — zero PII.",
                    manualHelpText:
                      "Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical comparison brief URL, or press Esc to hide.",
                    layout: "wide",
                  }}
                  className="bg-[#FCFCF9] dark:bg-zinc-950/70"
                />
              </div>

              <div className="mt-[12px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-3">
                <Link
                  to="/pricing"
                  hash="plan-estimator"
                  search={briefBridges.pricingEstimatorSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                >
                  <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Estimate Seats &amp; Pricing</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/compare"
                  hash="roi-worksheet"
                  search={briefBridges.compareRoiSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                >
                  <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Model Stack ROI</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/for-agencies"
                  hash="stack-consolidation"
                  search={briefBridges.forAgenciesStackSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                >
                  <Layers className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Consolidate This Stack</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>

              {/* Isolated polite status region for tier selection — never collides with MarkdownExportPanel */}
              <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {briefTierAnnouncement}
              </p>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section
          id="capabilities"
          aria-labelledby="compare-highlights-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Built into one workspace
              </p>
              <h2
                id="compare-highlights-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                What your agency gets out of the box
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              {spec.highlights.map((item) => (
                <article
                  key={item.title}
                  className="rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 dark:border-white/10 dark:bg-zinc-800/60"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    {item.badge}
                  </p>
                  <h3 className="mt-2 text-[16px] font-semibold text-zinc-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-6 text-zinc-600 dark:text-zinc-300">
                    {item.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step Migration Path */}
        <section
          id="migration"
          aria-labelledby="compare-migration-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-12 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Low-friction rollout
              </p>
              <h2
                id="compare-migration-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                How agencies transition without halting client delivery
              </h2>
            </div>

            <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              {spec.migrationSteps.map((step) => (
                <li
                  key={step.step}
                  className="rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900"
                >
                  <p className="text-[12px] font-bold tracking-widest text-sky-700 tabular-nums dark:text-sky-400">
                    STEP {step.step}
                  </p>
                  <h3 className="mt-2 text-[16px] font-semibold text-zinc-900 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-6 text-zinc-600 dark:text-zinc-300">
                    {step.detail}
                  </p>
                </li>
              ))}
            </ol>

            {/* Rollout & Local-Agent Next Steps Bridge (zero-login, zero-CLS, fail-closed attribution) */}
            <div className="mt-[24px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[16px] shadow-sm sm:p-[24px] dark:border-white/10 dark:bg-zinc-900">
              <div className="min-w-0 max-w-[740px]">
                <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.2em] text-zinc-600 dark:text-zinc-400">
                  Rollout &amp; local-agent next steps
                </p>
                <h3 className="mt-[6px] text-[17px] font-semibold leading-[24px] tracking-[-0.02em] text-zinc-900 sm:text-[19px] sm:leading-[26px] dark:text-white">
                  Plan your Day 1 → Day 7 switch and local Rust crawler setup
                </h3>
                <p className="mt-[6px] text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                  Preview the self-paced first-week rollout timeline, generate zero-token local{" "}
                  <code className="rounded bg-black/[0.06] px-[5px] py-[1px] font-mono text-[12px] text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
                    mc-agent
                  </code>{" "}
                  commands and schedules, or verify launch readiness before activating flat Starter
                  (${PLANS.starter.priceMonthly}/mo), Agency Pro (${PLANS.pro.priceMonthly}/mo), or
                  Enterprise (${PLANS.enterprise.priceMonthly}/mo) billing with $0 extra Client
                  Portal seats.
                </p>
              </div>

              <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  to="/for-agencies"
                  hash="onboarding-timeline"
                  search={forAgenciesTimelineSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full bg-zinc-900 px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                >
                  <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Day 1–7 Rollout Timeline</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/docs"
                  hash="cli-builder"
                  search={migrationBridgeSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <Terminal className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Local mc-agent CLI Builder</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/docs"
                  hash="migration-checklist"
                  search={docsChecklistSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <ClipboardCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Launch Readiness Checklist</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/security"
                  hash="security-inspector"
                  search={securityInspectorSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] whitespace-normal rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <ShieldCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>SSRF &amp; Tenant Inspector</span>
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Flat Monthly Pricing Tiers */}
        <section
          id="compare-pricing"
          aria-labelledby="compare-pricing-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[960px] text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
              Flat monthly agency plans
            </p>
            <h2
              id="compare-pricing-heading"
              className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
            >
              Every module included. Zero per-page or per-client taxes.
            </h2>
            <p className="mx-auto mt-3 max-w-[620px] text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
              Scale cleanly by agency staff seats synced to your Clerk Organization. Explore free
              without a card and activate or switch tiers anytime in the Stripe Billing Portal.
            </p>

            <div className="mt-8">
              <PricingTierCards
                auth={auth}
                highlightedPlan={urlDerivedPlan}
                activePlan={activePlan}
                hasActiveSubscription={hasActiveSubscription}
                attributionSource={effectiveGuideAttribution}
                headingAs="h3"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-center text-[14px]">
              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
              >
                <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Calculate your stack ROI</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/pricing"
                hash="plan-estimator"
                search={pricingEstimatorSearch}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
              >
                Open the Agency Seat &amp; Plan Estimator{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to={relatedUseCase.path}
                search={relatedUseCaseSearch}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
              >
                Read the {relatedUseCase.breadcrumbLabel} deep dive{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Visible SSR FAQ matching FAQPage JSON-LD 1:1 */}
        <FaqSection
          id={`${spec.slug}-faq`}
          eyebrow="Comparison FAQ"
          heading={`Common questions: Mission Control OS vs. ${spec.competitorsLabel}`}
          items={spec.faqs}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />

        {/* Deterministic cross-guide "Next guide in your comparison" bridge */}
        {nextGuide ? (
          <section
            id="next-comparison"
            aria-labelledby="next-comparison-heading"
            className="scroll-mt-28 lg:scroll-mt-20 border-t border-black/[0.06] bg-[#f6f6f3] px-[16px] py-[40px] sm:px-[24px] sm:py-[48px] lg:px-[32px] dark:border-white/10 dark:bg-[#121214]"
          >
            <div className="mx-auto max-w-[1040px]">
              <div className="min-w-0 rounded-[20px] border border-black/[0.08] bg-white p-[16px] shadow-sm sm:p-[24px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex min-w-0 flex-col gap-[16px] lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 max-w-[680px]">
                    <div className="flex flex-wrap items-center gap-[8px]">
                      <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                        Next guide in your comparison
                      </p>
                      <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] tabular-nums text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                        Comparison {nextGuide.stepNumber} of {nextGuide.totalSteps}
                      </span>
                    </div>
                    <h2
                      id="next-comparison-heading"
                      className="mt-[8px] text-[22px] font-semibold leading-[1.18] tracking-[-0.03em] text-zinc-900 sm:text-[26px] dark:text-white"
                    >
                      {nextGuide.nextSpec.navLabel}
                    </h2>
                    <p className="mt-[8px] text-[13px] leading-[20px] text-zinc-600 sm:text-[14px] sm:leading-[22px] dark:text-zinc-300">
                      {nextGuide.handoffReason}
                    </p>
                  </div>

                  <div className="flex w-full shrink-0 flex-col sm:w-auto">
                    <Link
                      to={nextGuide.nextSpec.path}
                      search={siblingCompareSearch}
                      className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[20px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-white whitespace-normal shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                    >
                      <span>Continue to {nextGuide.nextSpec.breadcrumbLabel}</span>
                      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] border-t border-black/[0.06] pt-[16px] sm:grid-cols-3 dark:border-white/10">
                  <Link
                    to="/compare"
                    hash={COMPARE_HUB_GRID_HASH}
                    search={categoryHubSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <Layers className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Browse {nextGuide.categoryGroup.label}</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/compare"
                    hash="roi-worksheet"
                    search={compareRoiSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Model Stack ROI</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/pricing"
                    hash="plan-estimator"
                    search={pricingEstimatorSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Estimate Seats &amp; Pricing</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Sibling comparisons & cross-links */}
        <section
          aria-labelledby="related-comparisons-heading"
          className="border-t border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                  More stack comparisons
                </p>
                <h2
                  id="related-comparisons-heading"
                  className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-zinc-900 sm:text-[26px] dark:text-white"
                >
                  Compare the rest of your agency stack
                </h2>
              </div>
              <Link
                to="/compare"
                search={hasConfiguredDetailQuery ? compareRoiSearch : undefined}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
              >
                View all {COMPARE_LIST.length} stack comparisons{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {siblingCompares.map((sibling) => (
                <article
                  key={sibling.slug}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 dark:border-white/10 dark:bg-zinc-800/60"
                >
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      {sibling.eyebrow}
                    </p>
                    <h3 className="mt-2 text-[17px] font-semibold text-zinc-900 dark:text-white">
                      {sibling.navLabel}
                    </h3>
                    <p className="mt-2 text-[13px] leading-6 text-zinc-600 dark:text-zinc-300">
                      {sibling.hubSummary}
                    </p>
                  </div>
                  <div className="mt-4">
                    <Link
                      to={sibling.path}
                      search={hasConfiguredDetailQuery ? siblingCompareSearch : undefined}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                    >
                      Compare {sibling.breadcrumbLabel}{" "}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-5 sm:flex-row sm:items-center sm:p-6 dark:border-white/10 dark:bg-zinc-800/70">
              <div className="space-y-1">
                <h3 className="text-[18px] font-semibold text-zinc-900 dark:text-white">
                  See the complete multi-tenant agency architecture
                </h3>
                <p className="text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Review our full 6-tool replacement breakdown on For Agencies or explore the
                  interactive Agency Seat &amp; Plan Estimator.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  to="/for-agencies"
                  hash="stack-consolidation"
                  search={forAgenciesStackSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-zinc-500 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-800 transition hover:bg-zinc-50 sm:w-auto dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Stack Consolidation Builder
                </Link>
                <Link
                  to="/pricing"
                  hash="plan-estimator"
                  search={pricingEstimatorSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Pricing &amp; Estimator{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
