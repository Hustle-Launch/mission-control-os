import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { StackConsolidationWidget } from "@/components/marketing/stack-consolidation-widget";
import { RoiWorksheetWidget } from "@/components/marketing/roi-worksheet-widget";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import {
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_LIST,
} from "@/lib/marketing-content";
import {
  buildCompareHubSearch,
  COMPARE_CARD_QUICK_JUMP_HASH,
  COMPARE_FILTER_GROUPS,
  getCompareFilterCount,
  isCompareInFilter,
  validateCompareHubSearch,
  type CompareFilterId,
} from "@/lib/compare-switcher";
import { initialStaffSeatsForPlan } from "@/lib/plan-estimator";
import {
  buildMarketingSearch,
  resolveWidgetAttributionSource,
} from "@/lib/plan-intent";
import { normalizeStackToolsQuery } from "@/lib/stack-consolidation";
import { buildCompareIndexJsonLd, publicPageHead } from "@/lib/seo";
import { PLANS } from "../../convex/lib/plans";

const COMPARE_HUB_JSON_LD = buildCompareIndexJsonLd();

export const Route = createFileRoute("/compare")({
  validateSearch: validateCompareHubSearch,
  head: () =>
    publicPageHead({
      title: COMPARE_HUB_META.title,
      description: COMPARE_HUB_META.description,
      path: "/compare",
      ogImage: COMPARE_HUB_META.ogImage,
      ogImageAlt: COMPARE_HUB_META.ogImageAlt,
      jsonLd: COMPARE_HUB_JSON_LD,
    }),
  component: CompareHubPage,
});

function CompareHubPage() {
  // Re-validate through validateCompareHubSearch so rejected query keys from __root's parentSearch
  // merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validateCompareHubSearch(Route.useSearch() as Record<string, unknown>);
  const navigate = Route.useNavigate();
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const [sharedStaffSeats, setSharedStaffSeats] = useState<number>(() =>
    search.seats !== undefined ? search.seats : initialStaffSeatsForPlan(search.plan ?? null),
  );
  const initialStackTools = useMemo(
    () => (search.tools ? normalizeStackToolsQuery(search.tools) : null),
    [search.tools],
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
      } else {
        setSharedStaffSeats(initialStaffSeatsForPlan(nextPlan));
      }
    }
  }, [search.plan, search.seats]);

  const topLevelSrc = resolveWidgetAttributionSource(search.src ?? null, "compare", "compare");
  const hubCtaSearch = buildMarketingSearch(search.plan ?? null, topLevelSrc);
  const cardGuideSearch = buildMarketingSearch(search.plan ?? null, "compare");
  const activeFilter: CompareFilterId = search.category ?? "all";
  const [filterAnnouncement, setFilterAnnouncement] = useState<string>("");
  const prevFilterRef = useRef<CompareFilterId>(activeFilter);
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (prevFilterRef.current !== activeFilter) {
      prevFilterRef.current = activeFilter;
      const group =
        COMPARE_FILTER_GROUPS.find((g) => g.id === activeFilter) ?? COMPARE_FILTER_GROUPS[0]!;
      const count = getCompareFilterCount(activeFilter);
      setFilterAnnouncement(
        `Showing ${count} ${count === 1 ? "comparison" : "comparisons"} in ${group.label}.`,
      );
    }
  }, [activeFilter]);

  function selectFilter(
    nextFilter: CompareFilterId,
    opts?: { focusIndex?: number; replace?: boolean },
  ) {
    if (typeof opts?.focusIndex === "number") {
      chipRefs.current[opts.focusIndex]?.focus();
    }
    if (nextFilter === activeFilter) {
      return;
    }
    void navigate({
      to: "/compare",
      search: (prev) => {
        const safePrev = validateCompareHubSearch(prev as Record<string, unknown>);
        return buildCompareHubSearch(safePrev.plan ?? null, safePrev.src ?? null, nextFilter, {
          seats: safePrev.seats,
          locations: safePrev.locations,
          tools: safePrev.tools,
        });
      },
      hash: undefined,
      hashScrollIntoView: false,
      replace: opts?.replace ?? false,
      resetScroll: false,
    });
  }

  function handleChipKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = COMPARE_FILTER_GROUPS.length;
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % total;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + total) % total;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = total - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      const targetGroup = COMPARE_FILTER_GROUPS[nextIndex];
      if (targetGroup) {
        selectFilter(targetGroup.id, { focusIndex: nextIndex, replace: true });
      }
    }
  }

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
              items={[{ label: "Home", to: "/" }, { label: "Compare" }]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Agency stack comparisons
              </p>
              <h1 className="mt-2.5 text-[28px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0b0b0f] sm:text-[44px] lg:text-[52px] dark:text-white">
                How Mission Control OS compares to stitching six agency tools together.
              </h1>
              <p className="mx-auto mt-3.5 max-w-[660px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
                Consolidate local Rust technical SEO crawling (mc-agent), partitioned Agency and
                per-client CRMs, delivery projects, a look-ahead social approval calendar, saved
                audit snapshots, automations, webhooks, and an isolated unlimited Client Portal into
                one flat tier (${PLANS.starter.priceMonthly} / ${PLANS.pro.priceMonthly} / $
                {PLANS.enterprise.priceMonthly}).
              </p>

              <div className="mx-auto mt-6 flex max-w-[420px] flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {auth.needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={hubCtaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Finish agency setup <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Open Cockpit <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={hubCtaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}

                <Link
                  to="/pricing"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  View flat pricing (${PLANS.starter.priceMonthly}–${PLANS.enterprise.priceMonthly}/mo)
                </Link>
              </div>
            </div>

            {/* Flat Consolidation Pillars */}
            <ul
              role="list"
              className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
              <li className="rounded-2xl border border-black/[0.08] bg-white p-4 text-left dark:border-white/10 dark:bg-zinc-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Zero Crawl Credits
                </p>
                <p className="mt-1 text-[14px] font-semibold text-zinc-900 dark:text-white">
                  Local Rust mc-agent + Playwright CWV
                </p>
                <p className="mt-1 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Run audits on your own hardware with CLI --max-pages caps, automatic HTTP
                  fallback, and live Convex triage.
                </p>
              </li>
              <li className="rounded-2xl border border-black/[0.08] bg-white p-4 text-left dark:border-white/10 dark:bg-zinc-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Unlimited Client Portal ($0)
                </p>
                <p className="mt-1 text-[14px] font-semibold text-zinc-900 dark:text-white">
                  Isolated /portal outside staff seats
                </p>
                <p className="mt-1 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Invite external stakeholders to shared findings, health trends, contacts, and CSV
                  exports without touching Clerk staff seat caps.
                </p>
              </li>
              <li className="rounded-2xl border border-black/[0.08] bg-white p-4 text-left dark:border-white/10 dark:bg-zinc-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Flat Agency Tiers
                </p>
                <p className="mt-1 text-[14px] font-semibold text-zinc-900 dark:text-white">
                  ${PLANS.starter.priceMonthly} / ${PLANS.pro.priceMonthly} / $
                  {PLANS.enterprise.priceMonthly} per month
                </p>
                <p className="mt-1 text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  {PLANS.starter.seats}, {PLANS.pro.seats}, or {PLANS.enterprise.seats} Clerk-synced
                  staff seats with every CRM, audit, social, reporting, and webhook module included.
                </p>
              </li>
            </ul>
          </div>
        </section>

        {/* 8 Comparison Guides */}
        <section
          id="comparisons"
          aria-labelledby="compare-grid-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1120px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Side-by-side buyer guides
              </p>
              <h2
                id="compare-grid-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Pick the part of your agency stack you want to compare
              </h2>
              <p className="mt-3 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Every guide contrasts real Mission Control OS workflows against specialized stacks
                and calls out transparently when keeping an existing tool makes sense.
              </p>
            </div>

            {/* Zero-CLS accessible replaced-tool category filter toolbar (all 8 cards visible in initial SSR HTML) */}
            <div className="mt-[24px] flex flex-col items-center gap-[12px]">
              <div
                role="toolbar"
                aria-label="Filter agency stack comparisons by replaced tool category"
                className="flex flex-wrap items-center justify-center gap-[8px]"
              >
                {COMPARE_FILTER_GROUPS.map((group, idx) => {
                  const isActive = activeFilter === group.id;
                  const count = getCompareFilterCount(group.id);
                  return (
                    <button
                      key={group.id}
                      ref={(el) => {
                        chipRefs.current[idx] = el;
                      }}
                      type="button"
                      tabIndex={isActive ? 0 : -1}
                      aria-pressed={isActive}
                      onClick={() => selectFilter(group.id)}
                      onKeyDown={(e) => handleChipKeyDown(e, idx)}
                      className={`inline-flex min-h-[44px] max-w-full items-center justify-center gap-[8px] rounded-full border px-[16px] py-[8px] text-[13px] font-semibold leading-[18px] transition focus-visible:outline-[#0284c7] ${
                        isActive
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/15 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      <span>{group.label}</span>
                      <span
                        className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-[6px] py-[2px] text-[11px] font-bold tabular-nums leading-[14px] ${
                          isActive
                            ? "bg-white/20 text-white dark:bg-zinc-950/20 dark:text-zinc-950"
                            : "bg-black/[0.06] text-zinc-700 dark:bg-white/10 dark:text-zinc-300"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Stacked single-cell summary bar guarantees 0.0px vertical jitter on filter changes */}
              <div className="grid w-full max-w-[680px] grid-cols-1 text-center">
                {COMPARE_FILTER_GROUPS.map((group) => {
                  const isActive = activeFilter === group.id;
                  return (
                    <p
                      key={group.id}
                      aria-hidden={!isActive ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300 ${
                        isActive ? "visible" : "invisible pointer-events-none select-none"
                      }`}
                    >
                      {group.summary}
                    </p>
                  );
                })}
              </div>

              <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {filterAnnouncement}
              </p>
            </div>

            <div className="mt-[24px] grid grid-cols-1 gap-5 md:grid-cols-2">
              {COMPARE_LIST.map((item, idx) => {
                const isVisible = isCompareInFilter(item.slug, activeFilter);
                return (
                  <article
                    key={item.slug}
                    hidden={!isVisible}
                    className={`${
                      isVisible ? "flex" : "hidden"
                    } min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-6 dark:border-white/10 dark:bg-zinc-800/60`}
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        Comparison {String(idx + 1).padStart(2, "0")} · {item.breadcrumbLabel}
                      </p>
                      <h3 className="mt-2 text-[19px] font-semibold leading-snug text-zinc-900 dark:text-white">
                        {item.navLabel}
                      </h3>
                      <p className="mt-2.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                        {item.hubSummary}
                      </p>

                      <ul className="mt-4 space-y-2 border-t border-black/[0.06] pt-4 text-[13px] leading-5 text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                        {item.highlights.slice(0, 3).map((hl) => (
                          <li key={hl.title} className="flex items-start gap-2">
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            <span>{hl.title}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 flex flex-col gap-[8px]">
                      <Link
                        to={item.path}
                        search={cardGuideSearch}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-center text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                      >
                        Read {item.breadcrumbLabel} guide{" "}
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </Link>
                      <Link
                        to={item.path}
                        hash={COMPARE_CARD_QUICK_JUMP_HASH}
                        search={cardGuideSearch}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[8px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                      >
                        <span>
                          3-step migration &amp; rollout
                          <span className="sr-only"> for {item.competitorsLabel}</span>
                        </span>
                        <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Direct <main> child StackConsolidationWidget (owns its own <section> + <h2>) */}
        <StackConsolidationWidget
          auth={auth}
          initialPlan={search.plan ?? null}
          initialToolIds={initialStackTools}
          shareRoute="/compare"
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="compare_stack"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="compare"
          showPortalEstimatorLink
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        {/* Interactive Local-Agency ROI & Per-Location Stack Cost Worksheet (#roi-worksheet) */}
        <RoiWorksheetWidget
          auth={auth}
          initialPlan={search.plan ?? null}
          initialClientLocations={search.locations ?? null}
          activeCategory={search.category ?? null}
          staffSeats={sharedStaffSeats}
          onStaffSeatsChange={setSharedStaffSeats}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="compare_roi_worksheet"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="compare"
          syncedSiblingLabel="Stack Consolidation Builder"
          className="border-b border-black/[0.06] bg-[#FCFCF9] dark:border-white/10 dark:bg-[#09090b]"
        />

        {/* Explore Related Agency Pages */}
        <section
          aria-labelledby="compare-explore-heading"
          className="border-b border-black/[0.06] bg-white px-4 py-10 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-12 lg:px-8"
        >
          <div className="mx-auto flex max-w-[1040px] flex-col items-start justify-between gap-4 rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-5 sm:flex-row sm:items-center sm:p-6 dark:border-white/10 dark:bg-zinc-800/70">
            <div className="space-y-1">
              <h2
                id="compare-explore-heading"
                className="text-[18px] font-semibold text-zinc-900 dark:text-white"
              >
                Want workflow playbooks or the full feature matrix?
              </h2>
              <p className="text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                Dive into step-by-step agency use cases, our 6-tool replacement overview, or the
                tier-by-tier Pricing feature comparison.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                to="/use-cases"
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              >
                Use Cases <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/for-agencies"
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              >
                For Agencies <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/pricing"
                search={hubCtaSearch}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
              >
                Full Pricing <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Visible SSR FAQ matching FAQPage JSON-LD 1:1 */}
        <FaqSection
          id="compare-faq"
          eyebrow="Comparison FAQ"
          heading="Questions about consolidating your agency stack"
          items={COMPARE_HUB_FAQS}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
