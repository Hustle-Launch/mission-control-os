import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import {
  MarketingBreadcrumb,
  PublicFooter,
  PublicHeader,
} from "@/components/marketing/public-chrome";
import { SecurityInspectorWidget } from "@/components/marketing/security-inspector-widget";
import { RolloutRoiBridgeStrip } from "@/components/marketing/rollout-roi-bridge-strip";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import {
  SECURITY_FAQS,
  SECURITY_HEADERS_LIST,
  SECURITY_PAGE_META,
  SECURITY_PILLARS,
} from "@/lib/marketing-content";
import { buildRolloutBridgeSearches } from "@/lib/onboarding-timeline";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import { resolveWidgetAttributionSource } from "@/lib/plan-intent";
import { validateSecuritySearch } from "@/lib/security-inspector";
import {
  buildSecurityJsonLd,
  GITHUB_REPO_URL,
  OG_IMAGES,
  publicPageHead,
  SALES_EMAIL,
} from "@/lib/seo";
import { PLANS, type PlanId } from "../../convex/lib/plans";

const SECURITY_JSON_LD = buildSecurityJsonLd();

export const Route = createFileRoute("/security")({
  validateSearch: validateSecuritySearch,
  head: () =>
    publicPageHead({
      title: SECURITY_PAGE_META.metaTitle,
      description: SECURITY_PAGE_META.metaDescription,
      path: SECURITY_PAGE_META.path,
      ogImage: OG_IMAGES.security,
      ogImageAlt: SECURITY_PAGE_META.ogImageAlt,
      jsonLd: SECURITY_JSON_LD,
    }),
  component: SecurityPage,
});

function SecurityPage() {
  // Re-validate through validateSecuritySearch so rejected query keys from __root's parentSearch
  // merge (`{ ...parentSearch, ...strictSearch }`) can never leak into route state.
  const search = validateSecuritySearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(auth.isReadySignedIn);
  const [selectedPlan, setSelectedPlan] = useState<PlanId | null>(() =>
    search.seats !== undefined ? recommendAgencyPlan(search.seats).planId : (search.plan ?? null),
  );
  const prevUrlPlanRef = useRef<PlanId | null>(search.plan ?? null);
  const prevUrlSeatsRef = useRef<number | null>(search.seats ?? null);
  useEffect(() => {
    const nextUrlPlan = search.plan ?? null;
    const nextUrlSeats = search.seats ?? null;
    if (nextUrlPlan !== prevUrlPlanRef.current || nextUrlSeats !== prevUrlSeatsRef.current) {
      prevUrlPlanRef.current = nextUrlPlan;
      prevUrlSeatsRef.current = nextUrlSeats;
      setSelectedPlan(
        nextUrlSeats !== null ? recommendAgencyPlan(nextUrlSeats).planId : nextUrlPlan,
      );
    }
  }, [search.plan, search.seats]);

  const effectivePlan = selectedPlan;
  const widgetControlledPlan: PlanId = effectivePlan ?? "pro";
  const topLevelSrc = resolveWidgetAttributionSource(search.src ?? null, "security", "security");
  const {
    ctaSearch,
    forAgenciesSearch: forAgenciesBottomSearch,
    pricingEstimatorSearch: pricingBottomSearch,
  } = buildRolloutBridgeSearches({
    planId: effectivePlan,
    src: topLevelSrc,
    seats: search.seats ?? null,
  });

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
              items={[{ label: "Home", to: "/" }, { label: SECURITY_PAGE_META.breadcrumbLabel }]}
            />

            <div className="mx-auto max-w-[780px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Security &amp; Multi-Tenant Architecture
              </p>
              <h1 className="mt-[10px] text-[28px] font-bold leading-[1.06] tracking-[-0.03em] text-[#0b0b0f] sm:text-[44px] lg:text-[52px] dark:text-white">
                Verifiable tenant isolation, Clerk RBAC &amp; local crawler privacy.
              </h1>
              <p className="mx-auto mt-[14px] max-w-[660px] text-[15px] leading-[24px] text-zinc-600 sm:text-[17px] sm:leading-[27px] dark:text-zinc-300">
                Every control on this page maps directly to shipped server-side checks in our
                open-source repository — from Clerk Organization isolation and Dual CRM boundaries
                to verified-email <code className="text-[14px]">/portal</code> grants, DNS-pinned
                SSRF webhook defense, and local Rust <code className="text-[14px]">mc-agent</code>{" "}
                execution.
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
                  to="/docs"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full border border-black/10 bg-white px-[20px] py-[10px] text-[14px] font-semibold text-zinc-900 shadow-sm transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Read Docs &amp; Quickstart{" "}
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>

                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full border border-black/10 bg-white px-[20px] py-[10px] text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Audit source on GitHub
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>

              <nav
                aria-label="On this page"
                className="mx-auto mt-[16px] flex flex-wrap items-center justify-center gap-[8px]"
              >
                <a
                  href="#security-inspector"
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-sky-300 bg-sky-50 px-[14px] text-[12px] font-semibold leading-[16px] text-sky-900 transition hover:bg-sky-100 focus-visible:outline-[#0284c7] dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-sky-900/70 dark:focus-visible:outline-sky-400"
                >
                  <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  <span>SSRF &amp; Tenant Inspector</span>
                </a>
                <a
                  href="#architecture-pillars"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  5 Security Boundaries
                </a>
                <a
                  href="#http-headers"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  HTTP Headers
                </a>
                <a
                  href="#rollout-bridge"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Rollout &amp; Migration
                </a>
                <a
                  href="#security-faq"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[14px] text-[12px] font-medium leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Security FAQ
                </a>
              </nav>
            </div>
          </div>
        </section>

        {/* Zero-Login Interactive Tenant-Isolation & Outbound Webhook SSRF Inspector */}
        <SecurityInspectorWidget
          auth={auth}
          initialPlan={search.plan ?? null}
          initialTab={search.tab ?? null}
          initialPreset={search.preset ?? null}
          initialActor={search.actor ?? null}
          initialAux={search.aux ?? null}
          controlledPlan={widgetControlledPlan}
          seats={search.seats ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="security_inspector"
          incomingAttributionSource={search.src ?? null}
          genericHubSource="security"
          onPlanChange={setSelectedPlan}
          className="border-t border-black/[0.06] bg-[#f6f6f3] dark:border-white/10 dark:bg-[#121214]"
        />

        {/* 5 Architecture Security Pillars */}
        <section
          id="architecture-pillars"
          aria-labelledby="security-pillars-heading"
          className="scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-white px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:border-white/10 dark:bg-zinc-900"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Defense in depth
              </p>
              <h2
                id="security-pillars-heading"
                className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Five architectural boundaries protecting agency &amp; client workspaces
              </h2>
            </div>

            <div className="mt-[28px] space-y-[16px]">
              {SECURITY_PILLARS.map((pillar) => (
                <article
                  key={pillar.id}
                  id={pillar.id}
                  className="scroll-mt-28 lg:scroll-mt-20 min-w-0 rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] sm:p-[22px] dark:border-white/10 dark:bg-zinc-800/60"
                >
                  <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    <Lock className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>{pillar.badge}</span>
                  </p>
                  <h3 className="mt-[8px] text-[18px] font-semibold leading-snug text-zinc-900 sm:text-[20px] dark:text-white">
                    {pillar.title}
                  </h3>
                  <p className="mt-[8px] text-[14px] leading-[22px] text-zinc-700 dark:text-zinc-300">
                    {pillar.summary}
                  </p>
                  <ul className="mt-[12px] space-y-[8px] border-t border-black/[0.06] pt-[12px] text-[13px] leading-[20px] text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                    {pillar.controls.map((control) => (
                      <li key={control} className="flex items-start gap-[8px]">
                        <CheckCircle2
                          className="mt-[2px] h-[16px] w-[16px] shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{control}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Exact Enforced HTTP Response Security Headers */}
        <section
          id="http-headers"
          aria-labelledby="security-headers-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:bg-[#09090b]"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="mx-auto max-w-[700px] text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                Transport &amp; response hardening
              </p>
              <h2
                id="security-headers-heading"
                className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Exact HTTP security headers enforced in middleware
              </h2>
              <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
                Enforced across SSR responses in{" "}
                <code className="text-[12px]">apps/web/src/server/security-headers.ts</code>, with
                baseline <code className="text-[12px]">nosniff</code>,{" "}
                <code className="text-[12px]">DENY</code>, and{" "}
                <code className="text-[12px]">Referrer-Policy</code> headers also applied on static
                edge assets.
              </p>
            </div>

            <div className="mt-[24px] grid grid-cols-1 gap-[12px] md:grid-cols-2">
              {SECURITY_HEADERS_LIST.map((item) => (
                <article
                  key={item.header}
                  className="min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[14px] sm:p-[18px] dark:border-white/10 dark:bg-zinc-900"
                >
                  <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-white">
                    {item.header}
                  </h3>
                  <pre className="mt-[8px] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg bg-zinc-950 px-[10px] py-[8px] font-mono text-[11px] leading-[17px] text-zinc-100">
                    <code>{item.value}</code>
                  </pre>
                  <p className="mt-[8px] text-[12px] leading-[19px] text-zinc-600 dark:text-zinc-300">
                    {item.purpose}
                  </p>
                </article>
              ))}
            </div>

            {/* Honest Trust & Transparency Boundary */}
            <div className="mt-[20px] min-w-0 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-[14px] sm:p-[20px] dark:border-emerald-800 dark:bg-emerald-950/40">
              <h3 className="flex items-center gap-[8px] text-[15px] font-semibold text-emerald-900 dark:text-emerald-100">
                <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                <span>Transparent architectural posture</span>
              </h3>
              <p className="mt-[8px] text-[13px] leading-[20px] text-emerald-900/90 dark:text-emerald-100/90">
                Mission Control OS documents the exact controls enforced in its open-source
                codebase and cloud infrastructure rather than claiming third-party compliance
                certifications or formal audit attestations. For procurement questionnaires,
                responsible disclosure, or workspace deletion requests, contact{" "}
                <a
                  href={`mailto:${SALES_EMAIL}`}
                  className="font-semibold underline underline-offset-2 focus-visible:outline-[#0284c7] dark:focus-visible:outline-sky-400"
                >
                  {SALES_EMAIL}
                </a>{" "}
                or review our{" "}
                <Link
                  to="/privacy"
                  className="font-semibold underline underline-offset-2 focus-visible:outline-[#0284c7] dark:focus-visible:outline-sky-400"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </div>
        </section>

        {/* Compact First-Week Agency Rollout & Migration Bridge (#rollout-bridge) */}
        <RolloutRoiBridgeStrip
          auth={auth}
          selectedPlan={effectivePlan}
          seats={search.seats ?? null}
          attributionSource="security_rollout_bridge"
          surface="security"
        />

        {/* Visible SSR FAQ matching FAQPage JSON-LD 1:1 */}
        <FaqSection
          id="security-faq"
          eyebrow="Security FAQ"
          heading="Questions agency buyers ask during security review"
          items={SECURITY_FAQS}
          className="border-y border-black/[0.06] bg-white dark:border-white/10 dark:bg-zinc-900"
        />

        {/* Bottom Cross-Links */}
        <section
          aria-labelledby="security-next-heading"
          className="bg-[#FCFCF9] px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:bg-[#09090b]"
        >
          <div className="mx-auto max-w-[1040px]">
            <div className="flex flex-col gap-[16px] rounded-2xl border border-black/[0.08] bg-[#f6f6f3] p-[16px] sm:p-[24px] dark:border-white/10 dark:bg-zinc-800/70">
              <div className="space-y-[4px]">
                <h2
                  id="security-next-heading"
                  className="text-[18px] font-semibold text-zinc-900 sm:text-[22px] dark:text-white"
                >
                  Ready to evaluate Mission Control OS with your team?
                </h2>
                <p className="text-[13px] leading-[20px] text-zinc-600 dark:text-zinc-300">
                  Start free with no credit card on Starter (${PLANS.starter.priceMonthly}/mo),
                  Agency Pro (${PLANS.pro.priceMonthly}/mo), or Enterprise ($
                  {PLANS.enterprise.priceMonthly}/mo) with unlimited $0 Client Portal users.
                </p>
              </div>
              <div className="grid w-full grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  to="/docs"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Docs &amp; Quickstart{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/for-agencies"
                  search={forAgenciesBottomSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  For Agencies{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/pricing"
                  search={pricingBottomSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  Pricing &amp; Estimator{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/use-cases/agency-client-portal"
                  hash="portal-preview"
                  search={ctaSearch}
                  className="inline-flex min-h-[44px] items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[16px] py-[10px] text-center text-[13px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                >
                  Client Portal Preview{" "}
                  <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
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
