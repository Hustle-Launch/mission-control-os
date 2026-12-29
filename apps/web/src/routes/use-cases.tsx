import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Calculator, CheckCircle2 } from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { FaqSection } from "@/components/marketing/faq-section";
import { RolloutRoiBridgeStrip } from "@/components/marketing/rollout-roi-bridge-strip";
import { CompareCategoryQuickLinks } from "@/components/marketing/compare-category-quick-links";
import { useMarketingAuth } from "@/lib/marketing-auth";
import {
  USE_CASE_LIST,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
} from "@/lib/marketing-content";
import {
  buildMarketingSearch,
  resolveWidgetAttributionSource,
} from "@/lib/plan-intent";
import { buildUseCasesIndexJsonLd, publicPageHead } from "@/lib/seo";
import {
  buildUseCasesHubSearch,
  getUseCaseFilterCount,
  isUseCaseInFilter,
  USE_CASE_FILTER_GROUPS,
  USE_CASE_PREVIEW_LINKS,
  validateUseCasesHubSearch,
  type UseCaseFilterId,
} from "@/lib/use-case-switcher";
import { PLANS } from "../../convex/lib/plans";

const USE_CASES_JSON_LD = buildUseCasesIndexJsonLd();

export const Route = createFileRoute("/use-cases")({
  validateSearch: validateUseCasesHubSearch,
  head: () =>
    publicPageHead({
      title: USE_CASES_HUB_META.title,
      description: USE_CASES_HUB_META.description,
      path: "/use-cases",
      ogImage: USE_CASES_HUB_META.ogImage,
      ogImageAlt: USE_CASES_HUB_META.ogImageAlt,
      jsonLd: USE_CASES_JSON_LD,
    }),
  component: UseCasesHubPage,
});

function UseCasesHubPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const auth = useMarketingAuth();
  const topLevelSrc = resolveWidgetAttributionSource(search.src ?? null, "use_cases", "use_cases");
  const hubCtaSearch = buildMarketingSearch(search.plan ?? null, topLevelSrc);
  const cardSearch = buildMarketingSearch(search.plan ?? null, "use_cases");
  const activeFilter: UseCaseFilterId = search.goal ?? "all";
  const [filterAnnouncement, setFilterAnnouncement] = useState<string>("");
  const prevFilterRef = useRef<UseCaseFilterId>(activeFilter);
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (prevFilterRef.current !== activeFilter) {
      prevFilterRef.current = activeFilter;
      const group =
        USE_CASE_FILTER_GROUPS.find((g) => g.id === activeFilter) ?? USE_CASE_FILTER_GROUPS[0]!;
      const count = getUseCaseFilterCount(activeFilter);
      setFilterAnnouncement(
        `Showing ${count} ${count === 1 ? "workflow" : "workflows"} in ${group.label}.`,
      );
    }
  }, [activeFilter]);

  function selectFilter(
    nextFilter: UseCaseFilterId,
    opts?: { focusIndex?: number; replace?: boolean },
  ) {
    if (typeof opts?.focusIndex === "number") {
      chipRefs.current[opts.focusIndex]?.focus();
    }
    if (nextFilter === activeFilter) {
      return;
    }
    void navigate({
      to: "/use-cases",
      search: (prev) => buildUseCasesHubSearch(prev.plan ?? null, prev.src ?? null, nextFilter),
      hash: undefined,
      hashScrollIntoView: false,
      replace: opts?.replace ?? false,
      resetScroll: false,
    });
  }

  function handleChipKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = USE_CASE_FILTER_GROUPS.length;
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
      const targetGroup = USE_CASE_FILTER_GROUPS[nextIndex];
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
        <section className="relative overflow-hidden px-4 pb-10 pt-5 sm:px-6 sm:pb-14 sm:pt-12 lg:px-8 lg:pt-14">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute left-1/2 top-[-120px] h-[360px] w-[680px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1040px]">
            <MarketingBreadcrumb
              items={[{ label: "Home", to: "/" }, { label: "Use Cases" }]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Agency workflows
              </p>
              <h1 className="mt-2.5 text-[28px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0b0b0f] sm:text-[44px] lg:text-[52px] dark:text-white">
                Six high-leverage agency workflows, unified in one cockpit.
              </h1>
              <p className="mx-auto mt-3.5 max-w-[650px] text-[15px] leading-6 text-zinc-600 sm:text-[17px] sm:leading-7 dark:text-zinc-300">
                Every Mission Control OS subscription includes local Rust SEO crawls, AEO
                readiness audits, an isolated Client Portal, Dual Agency &amp; Client CRM,
                look-ahead social approvals with reporting, and multi-surface cockpit operations —
                priced flat by agency staff seats.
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
          </div>
        </section>

        {/* 6 Workflow Cards */}
        <section
          id="workflows"
          aria-labelledby="use-cases-grid-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-4 py-12 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1120px]">
            <div className="mx-auto max-w-[680px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Deep-dive playbooks
              </p>
              <h2
                id="use-cases-grid-heading"
                className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Choose the workflow you want to replace first
              </h2>
            </div>

            {/* Zero-CLS accessible workflow goal switcher (all 6 cards visible in initial SSR HTML) */}
            <div className="mt-[24px] flex flex-col items-center gap-[12px]">
              <div
                role="toolbar"
                aria-label="Filter agency workflows by goal"
                className="flex flex-wrap items-center justify-center gap-[8px]"
              >
                {USE_CASE_FILTER_GROUPS.map((group, idx) => {
                  const isActive = activeFilter === group.id;
                  const count = getUseCaseFilterCount(group.id);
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
                      className={`inline-flex min-h-[44px] max-w-full items-center justify-center gap-[8px] rounded-full border px-[16px] py-[8px] text-center text-[13px] font-semibold leading-[18px] whitespace-normal transition focus-visible:outline-[#0284c7] ${
                        isActive
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/15 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      <span>{group.label}</span>
                      <span
                        className={`inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full px-[6px] py-[2px] text-[11px] font-bold tabular-nums leading-[14px] ${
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
                {USE_CASE_FILTER_GROUPS.map((group) => {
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

            <div className="mt-[24px] grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {USE_CASE_LIST.map((uc, idx) => {
                const isVisible = isUseCaseInFilter(uc.slug, activeFilter);
                const preview = USE_CASE_PREVIEW_LINKS[uc.slug];
                return (
                  <article
                    key={uc.slug}
                    hidden={!isVisible}
                    className={`${
                      isVisible ? "flex" : "hidden"
                    } min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-6 dark:border-white/10 dark:bg-zinc-800/60`}
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        Workflow 0{idx + 1} · {uc.eyebrow}
                      </p>
                      <h3 className="mt-2 text-[19px] font-semibold leading-snug text-zinc-900 dark:text-white">
                        {uc.navLabel}
                      </h3>
                      <p className="mt-2.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                        {uc.hubSummary}
                      </p>

                      <ul className="mt-4 space-y-2 border-t border-black/[0.06] pt-4 text-[13px] leading-5 text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                        {uc.highlights.slice(0, 3).map((hl) => (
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

                    <div className="mt-6 flex flex-col gap-2">
                      <Link
                        to={uc.path}
                        search={cardSearch}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                      >
                        Explore {uc.breadcrumbLabel}{" "}
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </Link>
                      <Link
                        to={uc.path}
                        hash={preview.hash}
                        search={cardSearch}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-4 py-2 text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                      >
                        Try {preview.label}{" "}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="mt-8 flex flex-col gap-[16px] rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-[16px] sm:p-[24px] dark:border-white/10 dark:bg-zinc-800/70">
              <div className="space-y-1">
                <h3 className="text-[16px] font-semibold text-zinc-900 dark:text-white">
                  Evaluating Mission Control OS for your whole agency stack?
                </h3>
                <p className="text-[13px] leading-5 text-zinc-600 dark:text-zinc-300">
                  Jump directly into interactive workflow previews, inspect the local Rust
                  quickstart and multi-tenant security docs, or calculate your flat monthly plan.
                </p>
              </div>
              <div className="grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-3">
                <Link
                  to="/use-cases/local-seo-audits"
                  hash="crawl-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Local Crawl Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/aeo-and-ai-search-audits"
                  hash="aeo-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  AEO Audit Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/agency-client-portal"
                  hash="portal-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Client Portal Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/dual-agency-and-client-crm"
                  hash="crm-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Dual CRM Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/social-approvals-and-reporting"
                  hash="social-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Social &amp; Reports Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/multi-surface-agency-operations"
                  hash="surfaces-preview"
                  search={cardSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Multi-Surface Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <CompareCategoryQuickLinks
                selectedPlan={search.plan ?? null}
                attributionSource="use_cases"
                className="border-t border-black/[0.06] pt-[14px] dark:border-white/10"
              />
              <div className="flex w-full flex-col gap-[8px] sm:flex-row sm:flex-wrap sm:items-center">
                {auth.needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={hubCtaSearch}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Finish agency setup <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Open Cockpit <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={hubCtaSearch}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  to="/compare"
                  hash="roi-worksheet"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Calculate your stack ROI</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/compare"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Compare Stacks <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/docs"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Docs &amp; Quickstart <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/security"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Security Architecture <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/pricing"
                  search={hubCtaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Pricing &amp; Estimator{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <RolloutRoiBridgeStrip
          auth={auth}
          selectedPlan={search.plan ?? null}
          attributionSource="use_cases_rollout_bridge"
          surface="use_cases"
        />

        <FaqSection
          id="use-cases-faq"
          eyebrow="Use Cases FAQ"
          heading="Questions about adopting Mission Control OS workflows"
          items={USE_CASES_HUB_FAQS}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
