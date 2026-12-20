import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingAuth } from "@/lib/marketing-auth";
import {
  USE_CASE_LIST,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
} from "@/lib/marketing-content";
import { buildMarketingSearch, validateStrictPlanSearch } from "@/lib/plan-intent";
import { buildUseCasesIndexJsonLd, publicPageHead } from "@/lib/seo";
import { PLANS } from "../../convex/lib/plans";

const USE_CASES_JSON_LD = buildUseCasesIndexJsonLd();

export const Route = createFileRoute("/use-cases")({
  validateSearch: validateStrictPlanSearch,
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
  const auth = useMarketingAuth();
  const ctaSearch = buildMarketingSearch(search.plan ?? null, "use_cases");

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
                    search={ctaSearch}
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
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}

                <Link
                  to="/pricing"
                  search={ctaSearch}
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

            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {USE_CASE_LIST.map((uc, idx) => (
                <article
                  key={uc.slug}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-6 dark:border-white/10 dark:bg-zinc-800/60"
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

                  <div className="mt-6">
                    <Link
                      to={uc.path}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                    >
                      Explore {uc.breadcrumbLabel}{" "}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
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
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Local Crawl Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/aeo-and-ai-search-audits"
                  hash="aeo-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  AEO Audit Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/agency-client-portal"
                  hash="portal-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Client Portal Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/dual-agency-and-client-crm"
                  hash="crm-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Dual CRM Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/social-approvals-and-reporting"
                  hash="social-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Social &amp; Reports Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/multi-surface-agency-operations"
                  hash="surfaces-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Multi-Surface Preview <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <div className="flex w-full flex-col gap-[8px] sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  to="/compare"
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
                >
                  Compare Stacks <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/docs"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
                >
                  Docs &amp; Quickstart <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/security"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
                >
                  Security Architecture <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/pricing"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Pricing &amp; Estimator{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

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
