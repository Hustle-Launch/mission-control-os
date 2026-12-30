import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Layers,
  Lock,
  ShieldCheck,
  Terminal,
  UsersRound,
} from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { PricingTierCards } from "@/components/marketing/pricing-tier-cards";
import { PlanEstimator } from "@/components/marketing/plan-estimator";
import { OnboardingTimelineCard } from "@/components/marketing/onboarding-timeline-card";
import { StackConsolidationWidget } from "@/components/marketing/stack-consolidation-widget";
import { MigrationReadinessChecklist } from "@/components/marketing/migration-readiness-checklist";
import { CompareCategoryQuickLinks } from "@/components/marketing/compare-category-quick-links";
import { UseCaseGoalQuickLinks } from "@/components/marketing/use-case-goal-quick-links";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import {
  COMPARE_LIST,
  CRAWLER_CHECK_GROUPS,
  FOR_AGENCIES_FAQS,
  FOR_AGENCIES_PAGE_META,
  STACK_REPLACEMENTS,
  USE_CASE_LIST,
} from "@/lib/marketing-content";
import { parseChecklistStepsParam } from "@/lib/migration-checklist";
import { initialStaffSeatsForPlan, recommendAgencyPlan } from "@/lib/plan-estimator";
import { buildMarketingSearch } from "@/lib/plan-intent";
import {
  normalizeStackToolsQuery,
  validateForAgenciesSearch,
} from "@/lib/stack-consolidation";
import {
  buildForAgenciesJsonLd,
  GITHUB_REPO_URL,
  publicPageHead,
} from "@/lib/seo";
import type { PlanId } from "../../convex/lib/plans";

const FOR_AGENCIES_JSON_LD = buildForAgenciesJsonLd();

export const Route = createFileRoute("/for-agencies")({
  validateSearch: validateForAgenciesSearch,
  head: () =>
    publicPageHead({
      title: FOR_AGENCIES_PAGE_META.title,
      description: FOR_AGENCIES_PAGE_META.description,
      path: "/for-agencies",
      ogImage: FOR_AGENCIES_PAGE_META.ogImage,
      ogImageAlt: FOR_AGENCIES_PAGE_META.ogImageAlt,
      jsonLd: FOR_AGENCIES_JSON_LD,
    }),
  component: ForAgenciesPage,
});

function ForAgenciesPage() {
  // Re-validate through validateForAgenciesSearch so rejected query keys from __root's parentSearch
  // merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validateForAgenciesSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const [sharedStaffSeats, setSharedStaffSeats] = useState<number>(() =>
    search.seats !== undefined ? search.seats : initialStaffSeatsForPlan(search.plan ?? null),
  );
  const [estimatorPlan, setEstimatorPlan] = useState<PlanId | null>(() =>
    search.seats !== undefined ? recommendAgencyPlan(search.seats).planId : null,
  );
  const initialStackTools = useMemo(
    () => (search.tools ? normalizeStackToolsQuery(search.tools) : null),
    [search.tools],
  );
  const initialChecklistSteps = useMemo(
    () => (search.steps ? parseChecklistStepsParam(search.steps) : null),
    [search.steps],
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
        <section className="relative overflow-hidden px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-12 lg:px-8 lg:pt-16">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute left-1/2 top-[-120px] h-[380px] w-[700px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1040px]">
            <MarketingBreadcrumb
              items={[{ label: "Home", to: "/" }, { label: "For Agencies" }]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Built for local SEO &amp; digital agencies
              </p>
              <h1 className="mt-3 text-[30px] font-bold leading-[1.03] tracking-[-0.03em] text-[#0b0b0f] sm:text-[46px] lg:text-[56px] dark:text-white">
                One multi-tenant cockpit instead of six disconnected agency tools.
              </h1>
              <p className="mx-auto mt-4 max-w-[640px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
                Mission Control OS brings your local Rust technical SEO/AEO crawler, partitioned
                Agency &amp; Client CRMs, delivery tasks, saved reports, social approvals, and an
                isolated Client Portal under one Clerk-authenticated roof.
              </p>

              <div className="mx-auto mt-7 flex max-w-[420px] flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {auth.needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={buildMarketingSearch(effectivePlan, "for_agencies")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Finish agency setup <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Open Cockpit <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={buildMarketingSearch(effectivePlan, "for_agencies")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  to="/pricing"
                  search={buildMarketingSearch(effectivePlan, "for_agencies")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[15px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto sm:text-[14px] dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  View flat pricing ($99–$699/mo)
                </Link>
              </div>
              <p className="mt-3 text-[13px] text-zinc-600 dark:text-zinc-400">
                Explore free with no credit card. Self Client workspace auto-created; add your site
                URL to run the sample audit demo in the browser.
              </p>
            </div>
          </div>
        </section>

        <section
          id="replace-stack"
          aria-labelledby="replace-stack-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1120px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Stack consolidation
              </p>
              <h2
                id="replace-stack-heading"
                className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[34px] dark:text-white"
              >
                What your agency replaces on day one
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Every workflow below is already implemented in Mission Control OS — built around
                one reactive Convex data model instead of fragile cross-tool syncs.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {STACK_REPLACEMENTS.map((item) => (
                <article
                  key={item.id}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 dark:border-white/10 dark:bg-zinc-800/60"
                >
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                      Replaces: {item.replaces}
                    </p>
                    <p className="mt-1.5 text-[13px] leading-5 text-zinc-600 dark:text-zinc-400">
                      {item.pain}
                    </p>
                    <div className="my-4 h-px bg-black/[0.06] dark:bg-white/10" aria-hidden="true" />
                    <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                      {item.moduleName}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-5 text-zinc-700 dark:text-zinc-300">
                      {item.capability}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-[20px] flex flex-col gap-[12px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[16px] sm:p-[20px] dark:border-white/10 dark:bg-zinc-800/60">
              <div className="flex flex-col items-start justify-between gap-[8px] sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    Workflow playbooks by starting agency goal ({USE_CASE_LIST.length} workflows)
                  </h3>
                  <p className="mt-[2px] text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                    Jump straight into pre-filtered SEO &amp; AEO audits, isolated Client Portal
                    reporting, or Dual CRM &amp; multi-surface operations.
                  </p>
                </div>
                <Link
                  to="/use-cases"
                  search={buildMarketingSearch(effectivePlan, "for_agencies")}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  All {USE_CASE_LIST.length} workflows{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <UseCaseGoalQuickLinks
                selectedPlan={effectivePlan}
                attributionSource="for_agencies"
                className="border-t border-black/[0.06] pt-[12px] dark:border-white/10"
              />
            </div>

            <div className="mt-[20px] flex flex-col gap-[12px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[16px] sm:p-[20px] dark:border-white/10 dark:bg-zinc-800/60">
              <div className="flex flex-col items-start justify-between gap-[8px] sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    Side-by-side agency stack comparisons ({COMPARE_LIST.length} buyer guides)
                  </h3>
                  <p className="mt-[2px] text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                    Compare Mission Control OS directly against local SEO platforms, crawlers, CRMs,
                    PM boards, social tools, and reporting suites.
                  </p>
                </div>
                <Link
                  to="/compare"
                  search={buildMarketingSearch(effectivePlan, "for_agencies")}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  All {COMPARE_LIST.length} guides{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <CompareCategoryQuickLinks
                selectedPlan={effectivePlan}
                attributionSource="for_agencies"
                className="border-t border-black/[0.06] pt-[12px] dark:border-white/10"
              />
              <div className="border-t border-black/[0.06] pt-[12px] dark:border-white/10">
                <p className="text-[12px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400">
                  Direct stack comparisons ({COMPARE_LIST.length} buyer guides)
                </p>
                <div className="mt-[10px] grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-4">
                  {COMPARE_LIST.map((cmp) => (
                    <Link
                      key={cmp.slug}
                      to={cmp.path}
                      search={buildMarketingSearch(effectivePlan, "for_agencies")}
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
          </div>
        </section>

        <StackConsolidationWidget
          auth={auth}
          initialPlan={search.plan ?? null}
          initialToolIds={initialStackTools}
          shareRoute="/for-agencies"
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="for_agencies_stack"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="for_agencies"
          showRoiWorksheetLink
          onPlanChange={setEstimatorPlan}
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        <section
          id="crawler-architecture"
          aria-labelledby="crawler-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-12 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1120px]">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.05fr_1.25fr] lg:items-start">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                  Local Rust mc-agent
                </p>
                <h2
                  id="crawler-heading"
                  className="mt-3 text-[26px] font-semibold leading-tight tracking-[-0.03em] text-zinc-900 sm:text-[34px] dark:text-white"
                >
                  Technical SEO &amp; AEO audits without per-page crawl bills.
                </h2>
                <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                  Queue crawls from your web cockpit on a schedule or on demand. The Rust{" "}
                  <code className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[13px] dark:bg-white/10">
                    mc-agent
                  </code>{" "}
                  companion picks up jobs with per-agency tokens, keeps raw HTML artifacts local,
                  and streams structured findings live into Convex.
                </p>
                <ul className="mt-5 space-y-2.5 text-[14px] leading-6 text-zinc-700 dark:text-zinc-300">
                  <li className="flex items-start gap-2.5">
                    <Bot className="mt-1 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    <span>
                      <strong>Rendered + Core Web Vitals when local Playwright is installed</strong>
                      , with automatic HTTP fallback when running headless without a browser.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Layers className="mt-1 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    <span>
                      <strong>Configurable per-run page caps</strong> with zero per-page metering,
                      Fix Next prioritization, run-to-run diffs, and 1-click finding-to-task
                      promotion.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Terminal className="mt-1 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    <span>
                      <strong>Instant browser preview:</strong> explore Audit clustering and Fix
                      Next with the built-in sample audit (demo) before pairing your local agent.
                    </span>
                  </li>
                </ul>
                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link
                    to="/docs"
                    hash="cli-builder"
                    search={buildMarketingSearch(effectivePlan, "for_agencies")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-center text-[13px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Open Interactive CLI &amp; Schedule Builder{" "}
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/use-cases/local-seo-audits"
                    hash="crawl-preview"
                    search={buildMarketingSearch(effectivePlan, "for_agencies")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Preview Local Crawl Diff &amp; AEO Checks{" "}
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/docs"
                    search={buildMarketingSearch(effectivePlan, "for_agencies")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    Read Local Agent Quickstart{" "}
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-1">
                {CRAWLER_CHECK_GROUPS.map((group) => (
                  <div
                    key={group.id}
                    className="rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900"
                  >
                    <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                      {group.title}
                    </h3>
                    <ul className="mt-3 space-y-2 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                      {group.checks.map((check) => (
                        <li key={check} className="flex items-start gap-2">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>{check}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          id="architecture"
          aria-labelledby="architecture-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-[#f6f6f3] px-4 py-12 dark:border-white/10 dark:bg-[#121214] sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1120px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Multi-tenant architecture
              </p>
              <h2
                id="architecture-heading"
                className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[34px] dark:text-white"
              >
                Engineered for real tenant isolation &amp; transparent billing
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              <article className="rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
                <Lock className="h-5 w-5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-semibold text-zinc-900 dark:text-white">
                  Clerk Organizations + RBAC
                </h3>
                <p className="mt-2 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Every agency runs inside its own Clerk Organization with Admin and Member roles.
                  Billing actions, webhooks, and portal grants require verified Admin permissions.
                </p>
              </article>

              <article className="rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
                <UsersRound className="h-5 w-5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-semibold text-zinc-900 dark:text-white">
                  External Client Portal isolation
                </h3>
                <p className="mt-2 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Client stakeholders receive scoped portal grants in Convex without joining your
                  staff organization — keeping internal CRM deals private and never consuming staff
                  seats.
                </p>
              </article>

              <article className="rounded-2xl border border-black/[0.08] bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
                <ShieldCheck className="h-5 w-5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-semibold text-zinc-900 dark:text-white">
                  Direct Stripe Checkout &amp; Seat Sync
                </h3>
                <p className="mt-2 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Subscriptions run through Stripe Checkout and the Stripe Customer Billing Portal
                  with verified webhooks syncing authoritative seat limits directly to Clerk.
                </p>
              </article>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/use-cases/agency-client-portal"
                hash="portal-preview"
                search={buildMarketingSearch(effectivePlan, "for_agencies")}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              >
                Preview Isolated Client Portal &amp; CSV Export{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/security"
                hash="security-inspector"
                search={buildMarketingSearch(effectivePlan, "for_agencies")}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              >
                Test SSRF &amp; Tenant Isolation Inspector{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section
          id="agency-pricing"
          aria-labelledby="agency-pricing-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-white px-4 py-12 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[960px] text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
              Pricing
            </p>
            <h2
              id="agency-pricing-heading"
              className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
            >
              Predictable monthly pricing as your team grows
            </h2>
            <p className="mx-auto mt-3 max-w-[600px] text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
              All modules included on every plan. Pick a tier now or create your workspace free and
              decide inside Billing &amp; Settings.
            </p>

            <div className="mt-8">
              <PricingTierCards
                auth={auth}
                highlightedPlan={effectivePlan}
                activePlan={activePlan}
                hasActiveSubscription={hasActiveSubscription}
                attributionSource="for_agencies"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-[14px]">
              <Link
                to="/pricing"
                search={buildMarketingSearch(effectivePlan, "for_agencies")}
                className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
              >
                Compare full feature matrix &amp; billing FAQ{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/compare"
                className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
              >
                Compare vs. agency tool stacks{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/use-cases"
                className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
              >
                Explore agency use cases{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1 text-zinc-600 underline underline-offset-4 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              >
                Inspect source on GitHub
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        </section>

        <PlanEstimator
          auth={auth}
          initialPlan={search.plan ?? null}
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="for_agencies_estimator"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="for_agencies"
          showPricingLink
          showRoiWorksheetLink
          onPlanChange={setEstimatorPlan}
          className="border-t border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        <OnboardingTimelineCard
          auth={auth}
          initialPlan={search.plan ?? null}
          controlledPlan={recommendAgencyPlan(sharedStaffSeats).planId}
          seats={hasConfiguredSeats ? sharedStaffSeats : null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="for_agencies_onboarding"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="for_agencies"
          onPlanChange={(nextPlan) => {
            setEstimatorPlan(nextPlan);
            if (recommendAgencyPlan(sharedStaffSeats).planId !== nextPlan) {
              setSharedStaffSeats(initialStaffSeatsForPlan(nextPlan));
            }
          }}
          className="border-t border-black/[0.06] bg-white dark:border-white/10 dark:bg-zinc-900"
        />

        <MigrationReadinessChecklist
          auth={auth}
          initialPlan={search.plan ?? null}
          initialCheckedIds={initialChecklistSteps}
          shareRoute="/for-agencies"
          seats={hasConfiguredSeats ? sharedStaffSeats : null}
          controlledPlan={recommendAgencyPlan(sharedStaffSeats).planId}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="for_agencies_checklist"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="for_agencies"
          secondaryTarget="docs"
          onPlanChange={(nextPlan) => {
            setEstimatorPlan(nextPlan);
            if (recommendAgencyPlan(sharedStaffSeats).planId !== nextPlan) {
              setSharedStaffSeats(initialStaffSeatsForPlan(nextPlan));
            }
          }}
          className="border-t border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        <FaqSection
          id="agency-faq"
          eyebrow="Agency FAQ"
          heading="Stack migration &amp; operations questions"
          items={FOR_AGENCIES_FAQS}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
