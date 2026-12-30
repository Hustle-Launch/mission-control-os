import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { FaqSection } from "@/components/marketing/faq-section";
import { McAgentCliBuilder } from "@/components/marketing/mc-agent-cli-builder";
import { MigrationReadinessChecklist } from "@/components/marketing/migration-readiness-checklist";
import { RolloutRoiBridgeStrip } from "@/components/marketing/rollout-roi-bridge-strip";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import {
  DOCS_CLI_COMMANDS,
  DOCS_FAQS,
  DOCS_LAUNCH_STEPS,
  DOCS_PAGE_META,
} from "@/lib/marketing-content";
import { validateDocsSearch } from "@/lib/mc-agent-cli-builder";
import { parseChecklistStepsParam } from "@/lib/migration-checklist";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import {
  buildMarketingSearch,
  resolveWidgetAttributionSource,
} from "@/lib/plan-intent";
import {
  buildDocsJsonLd,
  GITHUB_REPO_URL,
  OG_IMAGES,
  publicPageHead,
} from "@/lib/seo";
import { PLANS, type PlanId } from "../../convex/lib/plans";

const DOCS_JSON_LD = buildDocsJsonLd();

export const Route = createFileRoute("/docs")({
  validateSearch: validateDocsSearch,
  head: () =>
    publicPageHead({
      title: DOCS_PAGE_META.metaTitle,
      description: DOCS_PAGE_META.metaDescription,
      path: DOCS_PAGE_META.path,
      ogImage: OG_IMAGES.docs,
      ogImageAlt: DOCS_PAGE_META.ogImageAlt,
      jsonLd: DOCS_JSON_LD,
    }),
  component: DocsPage,
});

function DocsPage() {
  // Re-validate through validateDocsSearch so rejected query keys from __root's parentSearch
  // merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validateDocsSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const [selectedPlan, setSelectedPlan] = useState<PlanId | null>(() =>
    search.seats !== undefined ? recommendAgencyPlan(search.seats).planId : (search.plan ?? null),
  );
  const initialChecklistSteps = useMemo(
    () => (search.steps ? parseChecklistStepsParam(search.steps) : null),
    [search.steps],
  );
  const prevUrlPlanRef = useRef<PlanId | null>(search.plan ?? null);
  const prevUrlSeatsRef = useRef<number | null>(search.seats ?? null);
  useEffect(() => {
    const rawUrlPlan = search.plan ?? null;
    const rawUrlSeats = search.seats ?? null;
    if (rawUrlPlan !== prevUrlPlanRef.current || rawUrlSeats !== prevUrlSeatsRef.current) {
      prevUrlPlanRef.current = rawUrlPlan;
      prevUrlSeatsRef.current = rawUrlSeats;
      const nextPlan: PlanId | null =
        rawUrlSeats !== null ? recommendAgencyPlan(rawUrlSeats).planId : rawUrlPlan;
      setSelectedPlan(nextPlan);
    }
  }, [search.plan, search.seats]);
  const effectivePlan = selectedPlan;
  const widgetControlledPlan: PlanId = effectivePlan ?? "pro";
  const topLevelSrc = resolveWidgetAttributionSource(search.src ?? null, "docs", "docs");
  const ctaSearch = buildMarketingSearch(effectivePlan, topLevelSrc);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  async function copyCommand(id: string, subcommand: string, command: string) {
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(command);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (ok) {
      setCopiedId(id);
      setLiveStatus(`Copied mc-agent ${subcommand} command to clipboard.`);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (mountedRef.current) {
          setCopiedId(null);
          setLiveStatus("");
        }
      }, 2200);
    } else {
      setCopiedId(null);
      setLiveStatus(`Command for mc-agent ${subcommand} is ready to select and copy manually.`);
    }
  }

  return (
    <div className="mc-light-surface min-h-dvh bg-[#FCFCF9] text-[#0b0b0f] selection:bg-[#89dceb]/30 dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-[16px] focus:py-[8px] text-[14px] font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <PublicHeader auth={auth} />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* Hero */}
        <section className="relative overflow-hidden px-[12px] pb-[40px] pt-[24px] sm:px-[24px] sm:pb-[56px] sm:pt-[48px] lg:px-[32px] lg:pt-[56px]">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute left-1/2 top-[-120px] h-[360px] w-[680px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1040px]">
            <MarketingBreadcrumb
              items={[{ label: "Home", to: "/" }, { label: DOCS_PAGE_META.breadcrumbLabel }]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Documentation · Agency Launch &amp; Local Rust Crawler
              </p>
              <h1 className="mt-[10px] text-[28px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0b0b0f] sm:text-[44px] lg:text-[52px] dark:text-white">
                Launch your agency cockpit &amp; local Rust mc-agent in minutes.
              </h1>
              <p className="mx-auto mt-[14px] max-w-[660px] text-[15px] leading-[24px] text-zinc-600 sm:text-[17px] sm:leading-[27px] dark:text-zinc-300">
                Step-by-step guide grounded in the shipped codebase: set up your Clerk Organization,
                run unmetered local SEO &amp; AEO crawls with <code className="text-[14px]">mc-agent</code>,
                invite clients to <code className="text-[14px]">/portal</code> at $0 extra, and
                connect Dual CRM, delivery projects, social approvals, and HTTPS webhooks.
              </p>

              <div className="mx-auto mt-[24px] flex max-w-[420px] flex-col items-stretch gap-[10px] sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {auth.needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-[#0b0b0f] px-[24px] py-[10px] text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Finish agency setup <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-[#0b0b0f] px-[24px] py-[10px] text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Open Cockpit <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-[#0b0b0f] px-[24px] py-[10px] text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.14)] transition hover:bg-zinc-800 focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                  >
                    Create agency — free <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                )}

                <Link
                  to="/security"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full border border-black/10 bg-white px-[20px] py-[10px] text-[14px] font-semibold text-zinc-900 shadow-sm transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <ShieldCheck className="h-[16px] w-[16px] shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  Read Security Architecture
                </Link>

                <Link
                  to="/pricing"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full border border-black/10 bg-white px-[20px] py-[10px] text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Flat pricing (${PLANS.starter.priceMonthly}–${PLANS.enterprise.priceMonthly}/mo)
                </Link>
              </div>

              <nav
                aria-label="On this page"
                className="mx-auto mt-[16px] flex flex-wrap items-center justify-center gap-[8px]"
              >
                <a
                  href="#cli-builder"
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-sky-300 bg-sky-50 px-[14px] text-[12px] font-semibold leading-[16px] text-sky-900 transition hover:bg-sky-100 focus-visible:outline-[#0284c7] dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-sky-900/70 dark:focus-visible:outline-sky-400"
                >
                  <Terminal className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  <span>CLI &amp; Schedule Builder</span>
                </a>
                <a
                  href="#quickstart"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  5-Step Quickstart
                </a>
                <a
                  href="#mc-agent-cli"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  CLI Reference
                </a>
                <a
                  href="#migration-checklist"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Launch Checklist
                </a>
                <a
                  href="#rollout-bridge"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Rollout &amp; ROI
                </a>
                <a
                  href="#docs-faq"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  FAQ
                </a>
              </nav>
            </div>
          </div>
        </section>

        {/* 5-Step Agency Launch Walkthrough */}
        <section
          id="quickstart"
          aria-labelledby="docs-quickstart-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:border-white/10 dark:bg-zinc-900"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Agency launch walkthrough
              </p>
              <h2
                id="docs-quickstart-heading"
                className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Five verified steps from signup to live client delivery
              </h2>
            </div>

            <ol className="mt-[28px] space-y-[16px]">
              {DOCS_LAUNCH_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="min-w-0 rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] sm:p-[22px] dark:border-white/10 dark:bg-zinc-800/60"
                >
                  <div className="flex flex-wrap items-center gap-[8px]">
                    <span className="inline-flex items-center rounded-full bg-zinc-900 px-[10px] py-[2px] text-[11px] font-bold tracking-widest text-white tabular-nums dark:bg-sky-400 dark:text-zinc-950">
                      STEP {item.step}
                    </span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="mt-[10px] text-[18px] font-semibold leading-snug text-zinc-900 sm:text-[20px] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-[8px] text-[14px] leading-[22px] text-zinc-700 dark:text-zinc-300">
                    {item.summary}
                  </p>
                  <ul className="mt-[12px] space-y-[8px] border-t border-black/[0.06] pt-[12px] text-[13px] leading-[20px] text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                    {item.details.map((detail) => (
                      <li key={detail} className="flex items-start gap-[8px]">
                        <CheckCircle2
                          className="mt-[2px] h-[16px] w-[16px] shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{detail}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Interactive mc-agent Local Crawler CLI & Recurring Schedule Builder */}
        <McAgentCliBuilder
          auth={auth}
          initialPlan={search.plan ?? null}
          initialMode={search.mode ?? null}
          initialIntervalHours={search.interval ?? null}
          initialMaxPages={search.maxPages ?? null}
          controlledPlan={widgetControlledPlan}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="docs_cli_builder"
          incomingAttributionSource={search.src ?? null}
          onPlanChange={setSelectedPlan}
          className="border-b border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        {/* Local Rust mc-agent CLI Quick-Reference */}
        <section
          id="mc-agent-cli"
          aria-labelledby="docs-cli-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:bg-[#09090b]"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[720px] text-center">
              <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                <Terminal className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>CLI &amp; pairing reference</span>
              </p>
              <h2
                id="docs-cli-heading"
                className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Verified local Rust mc-agent subcommands
              </h2>
              <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
                Commands below match <code className="text-[12px]">apps/agent/src/main.rs</code>{" "}
                directly. Store your Admin-issued per-agency <code className="text-[12px]">mc_agent_*</code>{" "}
                token and <code className="text-[12px]">convex_site</code> inside{" "}
                <code className="text-[12px]">0600 config.json</code> (located via{" "}
                <code className="text-[12px]">mc-agent paths</code>) rather than passing tokens in
                shell arguments.
              </p>
            </div>

            <div className="mt-[24px] space-y-[12px]">
              {DOCS_CLI_COMMANDS.map((entry) => {
                const isCopied = copiedId === entry.id;
                return (
                  <article
                    key={entry.id}
                    className="min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] sm:p-[20px] dark:border-white/10 dark:bg-zinc-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-[8px]">
                      <div className="min-w-0">
                        <h3 className="flex items-center gap-[8px] text-[15px] font-semibold text-zinc-900 dark:text-white">
                          <code className="rounded-md bg-sky-50 px-[8px] py-[2px] text-[13px] font-bold text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-800">
                            mc-agent {entry.subcommand}
                          </code>
                        </h3>
                        <p className="mt-[6px] text-[13px] leading-[20px] text-zinc-700 dark:text-zinc-300">
                          {entry.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={
                          isCopied
                            ? `Copied mc-agent ${entry.subcommand} command`
                            : `Copy mc-agent ${entry.subcommand} command`
                        }
                        onClick={() => void copyCommand(entry.id, entry.subcommand, entry.command)}
                        className="inline-flex min-h-[44px] min-w-[116px] shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/15 bg-[#FCFCF9] px-[14px] text-[12px] font-semibold text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      >
                        {isCopied ? (
                          <>
                            <Check
                              className="h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <pre className="mt-[10px] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl bg-zinc-950 p-[12px] font-mono text-[12px] leading-[19px] text-zinc-100">
                      <code>{entry.command}</code>
                    </pre>
                    <p className="mt-[8px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                      {entry.flags}
                    </p>
                  </article>
                );
              })}
            </div>

            {/* Paired 0600 config.json example */}
            <div className="mt-[16px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
              <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                Local pairing config (<code className="text-[13px]">0600 config.json</code>)
              </h3>
              <p className="mt-[4px] text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                Place this file inside the OS-native data directory returned by{" "}
                <code className="text-[12px]">mc-agent paths</code> using owner-only file
                permissions (<code className="text-[12px]">chmod 600</code>):
              </p>
              <pre className="mt-[10px] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl bg-zinc-950 p-[12px] font-mono text-[12px] leading-[19px] text-zinc-100">
                <code>{`{
  "refresh_token": "<per-agency-token-from-agent.issueToken>",
  "agency_id": "<your-agency-record-id>",
  "convex_site": "https://<your-convex-site>"
}`}</code>
              </pre>
            </div>
          </div>
        </section>

        {/* Interactive Agency Switch & Launch Readiness Checklist */}
        <MigrationReadinessChecklist
          auth={auth}
          initialPlan={search.plan ?? null}
          initialCheckedIds={initialChecklistSteps}
          shareRoute="/docs"
          seats={search.seats ?? null}
          controlledPlan={widgetControlledPlan}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="docs_checklist"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="docs"
          secondaryTarget="pricing"
          onPlanChange={setSelectedPlan}
          className="border-t border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        {/* Compact First-Week Agency Rollout & Migration Bridge (#rollout-bridge) */}
        <RolloutRoiBridgeStrip
          auth={auth}
          selectedPlan={effectivePlan}
          seats={search.seats ?? null}
          attributionSource="docs_rollout_bridge"
          surface="docs"
        />

        {/* Visible SSR FAQ matching FAQPage JSON-LD 1:1 */}
        <FaqSection
          id="docs-faq"
          eyebrow="Documentation FAQ"
          heading="Common onboarding & local crawler questions"
          items={DOCS_FAQS}
          className="border-y border-black/[0.06] bg-white dark:border-white/10 dark:bg-zinc-900"
        />

        {/* Bottom Cross-Links */}
        <section
          aria-labelledby="docs-next-heading"
          className="bg-[#FCFCF9] px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:bg-[#09090b]"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="flex flex-col gap-[16px] rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-[16px] sm:p-[24px] dark:border-white/10 dark:bg-zinc-800/70">
              <div className="space-y-[4px]">
                <h2
                  id="docs-next-heading"
                  className="text-[18px] font-semibold text-zinc-900 sm:text-[22px] dark:text-white"
                >
                  Continue evaluating Mission Control OS
                </h2>
                <p className="text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                  Review our multi-tenant security architecture, inspect interactive workflow
                  previews, or compare agency stacks side by side.
                </p>
              </div>
              <div className="grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  to="/security"
                  hash="security-inspector"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Security &amp; SSRF Inspector{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Agency Use Cases{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/compare"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Compare Stacks{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[16px] py-[10px] text-center text-[13px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                >
                  Source on GitHub
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
