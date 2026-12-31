import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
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
import { FaqSection } from "@/components/marketing/faq-section";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import { COMPARE_SPECS, USE_CASE_LIST, type UseCaseSpec } from "@/lib/marketing-content";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import {
  normalizePlanAttributionSource,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildUseCasesHubSearch,
  getNextUseCaseRollout,
  USE_CASE_HUB_GRID_HASH,
} from "@/lib/use-case-switcher";
import {
  buildUseCaseDetailBridgeSearches,
  normalizeUseCaseDetailSeatsQuery,
} from "@/lib/workflow-preview-export";
import { normalizePlanIntent, PLANS, type PlanId } from "../../../convex/lib/plans";

export function UseCaseDetailView({
  spec,
  auth,
  selectedPlan = null,
  seats = null,
  incomingAttributionSource = null,
  showCliBuilderLink = false,
  previewSlot,
}: {
  spec: UseCaseSpec;
  auth: MarketingAuthState;
  selectedPlan?: PlanId | null;
  seats?: number | null;
  incomingAttributionSource?: PlanAttributionSource | null;
  showCliBuilderLink?: boolean;
  previewSlot?: ReactNode;
}) {
  const safeSelectedPlan = normalizePlanIntent(selectedPlan);
  const safeSeats = normalizeUseCaseDetailSeatsQuery(seats);
  const urlDerivedPlan: PlanId | null =
    safeSeats !== null ? recommendAgencyPlan(safeSeats).planId : safeSelectedPlan;
  const nextRollout = getNextUseCaseRollout(spec.slug);
  const currentIndex = USE_CASE_LIST.findIndex((item) => item.slug === spec.slug);
  const excludedSiblingSlugs = new Set<string>([
    spec.slug,
    ...(nextRollout ? [nextRollout.nextSlug] : []),
  ]);
  const siblingCases =
    currentIndex >= 0
      ? [1, 2, 3, 4, 5]
          .map((offset) => USE_CASE_LIST[(currentIndex + offset) % USE_CASE_LIST.length]!)
          .filter((item) => !excludedSiblingSlugs.has(item.slug))
          .slice(0, 3)
      : USE_CASE_LIST.filter((item) => !excludedSiblingSlugs.has(item.slug)).slice(0, 3);
  const relatedCompare = COMPARE_SPECS[spec.relatedCompareSlug];
  const secondaryCompare = spec.secondaryCompareSlug
    ? COMPARE_SPECS[spec.secondaryCompareSlug]
    : null;
  const safeUseCaseAttribution =
    normalizePlanAttributionSource(spec.attributionSource) ?? "use_cases";
  const effectiveAttribution = resolveWidgetAttributionSource(
    incomingAttributionSource,
    safeUseCaseAttribution,
    "use_cases",
  );
  const {
    ctaSearch,
    cliBuilderSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    compareDetailSearch,
    forAgenciesTimelineSearch,
    forAgenciesStackSearch,
    docsChecklistSearch,
    securityInspectorSearch,
    siblingUseCaseSearch,
  } = buildUseCaseDetailBridgeSearches({
    slug: spec.slug,
    planId: urlDerivedPlan,
    src: effectiveAttribution,
    seats: safeSeats,
    goalId: nextRollout?.goalId ?? null,
  });
  const goalHubSearch = nextRollout
    ? buildUseCasesHubSearch(urlDerivedPlan, effectiveAttribution, nextRollout.goalId)
    : ctaSearch;
  const hasConfiguredDetailQuery = urlDerivedPlan !== null || safeSeats !== null;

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
                { label: "Use Cases", to: "/use-cases" },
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
              <p className="mx-auto mt-3.5 max-w-[650px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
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

              <div className="mt-[10px] flex flex-wrap items-center justify-center gap-x-[16px] gap-y-[4px]">
                <Link
                  to="/compare"
                  hash="roi-worksheet"
                  search={compareRoiSearch}
                  className="inline-flex min-h-[44px] max-w-full items-center justify-center gap-[6px] px-[6px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  <Calculator className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  <span>Calculate your stack ROI</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
                {showCliBuilderLink ? (
                  <Link
                    to="/docs"
                    hash="cli-builder"
                    search={cliBuilderSearch}
                    className="inline-flex min-h-[44px] max-w-full items-center justify-center gap-[6px] px-[6px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    <Terminal className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    <span>Build CLI rollout plan</span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>

              <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">
                Included on every plan — Starter (${PLANS.starter.priceMonthly}/mo), Agency Pro ($
                {PLANS.pro.priceMonthly}/mo), and Enterprise (${PLANS.enterprise.priceMonthly}/mo).
                No credit card required to explore.
              </p>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section
          id="capabilities"
          aria-labelledby="use-case-capabilities-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Why agencies switch
              </p>
              <h2
                id="use-case-capabilities-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                {spec.problemHeading}
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                {spec.problemBody}
              </p>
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

        {previewSlot}

        {/* Step-by-step workflow */}
        <section
          id="workflow"
          aria-labelledby="use-case-workflow-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-12 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                How it runs in production
              </p>
              <h2
                id="use-case-workflow-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                From setup to repeatable client delivery
              </h2>
            </div>

            <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              {spec.workflowSteps.map((step) => (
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

            <div className="mt-8 rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-zinc-900">
              <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                Verified technical details
              </h3>
              <ul className="mt-3 space-y-2.5 text-[13px] leading-6 text-zinc-700 dark:text-zinc-300">
                {spec.proofPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-1 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-[14px] flex flex-wrap items-center gap-x-[18px] gap-y-[6px] border-t border-black/[0.06] pt-[10px] dark:border-white/10">
                {showCliBuilderLink ? (
                  <Link
                    to="/docs"
                    hash="cli-builder"
                    search={cliBuilderSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] max-w-full items-center gap-[6px] px-0 text-left text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    <Terminal className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    <span>Configure recurring mc-agent crawl</span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : null}
                <Link
                  to="/docs"
                  hash="migration-checklist"
                  search={docsChecklistSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] max-w-full items-center gap-[6px] px-0 text-left text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  <ClipboardCheck className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  <span>Launch Readiness Checklist</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/security"
                  hash="security-inspector"
                  search={securityInspectorSearch}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] max-w-full items-center gap-[6px] px-0 text-left text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  <ShieldCheck className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  <span>SSRF &amp; Tenant Inspector</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Visible SSR FAQ matching FAQPage JSON-LD 1:1 */}
        <FaqSection
          id={`${spec.slug}-faq`}
          eyebrow="Workflow FAQ"
          heading={`Common questions about ${spec.breadcrumbLabel}`}
          items={spec.faqs}
          className="border-y border-black/[0.06] bg-white dark:border-white/10 dark:bg-zinc-900"
        />

        {/* Deterministic cross-workflow "Next workflow in your rollout" bridge */}
        {nextRollout ? (
          <section
            id="next-workflow"
            aria-labelledby="next-workflow-heading"
            className="scroll-mt-28 lg:scroll-mt-20 border-b border-black/[0.06] bg-[#f6f6f3] px-[16px] py-[40px] sm:px-[24px] sm:py-[48px] lg:px-[32px] dark:border-white/10 dark:bg-[#121214]"
          >
            <div className="mx-auto max-w-[1040px]">
              <div className="min-w-0 rounded-[20px] border border-black/[0.08] bg-white p-[16px] shadow-sm sm:p-[24px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex min-w-0 flex-col gap-[16px] lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 max-w-[680px]">
                    <div className="flex flex-wrap items-center gap-[8px]">
                      <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                        Next workflow in your rollout
                      </p>
                      <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] tabular-nums text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                        Rollout step {nextRollout.stepNumber} of {nextRollout.totalSteps}
                      </span>
                    </div>
                    <h2
                      id="next-workflow-heading"
                      className="mt-[8px] text-[22px] font-semibold leading-[1.18] tracking-[-0.03em] text-zinc-900 sm:text-[26px] dark:text-white"
                    >
                      {nextRollout.nextSpec.navLabel}
                    </h2>
                    <p className="mt-[8px] text-[13px] leading-[20px] text-zinc-600 sm:text-[14px] sm:leading-[22px] dark:text-zinc-300">
                      {nextRollout.handoffReason}
                    </p>
                  </div>

                  <div className="flex w-full shrink-0 flex-col sm:w-auto">
                    <Link
                      to={nextRollout.nextSpec.path}
                      search={siblingUseCaseSearch}
                      className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[20px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-white whitespace-normal shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                    >
                      <span>Continue to {nextRollout.nextSpec.breadcrumbLabel}</span>
                      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] border-t border-black/[0.06] pt-[16px] sm:grid-cols-3 dark:border-white/10">
                  <Link
                    to="/use-cases"
                    hash={USE_CASE_HUB_GRID_HASH}
                    search={goalHubSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <Layers className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Browse {nextRollout.goalGroup.label}</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/for-agencies"
                    hash="onboarding-timeline"
                    search={forAgenciesTimelineSearch}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-[#FCFCF9] px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Day 1–7 Rollout Timeline</span>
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

        {/* Sibling use-cases & cross-links */}
        <section
          aria-labelledby="related-workflows-heading"
          className="bg-[#FCFCF9] px-4 py-12 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                  Continue exploring
                </p>
                <h2
                  id="related-workflows-heading"
                  className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-zinc-900 sm:text-[26px] dark:text-white"
                >
                  More workflows inside Mission Control OS
                </h2>
              </div>
              <Link
                to="/use-cases"
                search={hasConfiguredDetailQuery ? ctaSearch : undefined}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
              >
                View all {USE_CASE_LIST.length} agency use cases{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {siblingCases.map((sibling) => (
                <article
                  key={sibling.slug}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900"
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
                      search={hasConfiguredDetailQuery ? siblingUseCaseSearch : undefined}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                    >
                      Explore {sibling.breadcrumbLabel}{" "}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            {/* Bottom conversion strip */}
            <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-5 sm:flex-row sm:items-center sm:p-6 dark:border-white/10 dark:bg-zinc-800/70">
              <div className="min-w-0 space-y-1">
                <h3 className="text-[18px] font-semibold text-zinc-900 dark:text-white">
                  Ready to consolidate your agency stack?
                </h3>
                <p className="text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Estimate your flat monthly plan or explore how Mission Control OS replaces six
                  disconnected agency tools.
                </p>
                <div className="pt-[4px]">
                  <Link
                    to="/compare"
                    hash="roi-worksheet"
                    search={compareRoiSearch}
                    className="inline-flex min-h-[44px] max-w-full items-center gap-[6px] px-0 text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    <Calculator className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    <span>Build partner-ready ROI summary</span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  to={relatedCompare.path}
                  search={compareDetailSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/10 bg-white px-[18px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Compare vs. {relatedCompare.competitorsLabel}{" "}
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
                {secondaryCompare ? (
                  <Link
                    to={secondaryCompare.path}
                    search={compareDetailSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/10 bg-white px-[18px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Compare vs. {secondaryCompare.competitorsLabel}{" "}
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : null}
                <Link
                  to="/pricing"
                  hash="plan-estimator"
                  search={pricingEstimatorSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                >
                  Estimate seats &amp; pricing{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/for-agencies"
                  hash="stack-consolidation"
                  search={forAgenciesStackSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Stack Consolidation Builder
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
