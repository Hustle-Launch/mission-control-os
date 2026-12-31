import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { MarkdownExportPanel } from "@/components/marketing/markdown-export-panel";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  normalizePlanAttributionSource,
  ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildOnboardingTimelineBridgeSearches,
  buildOnboardingTimelineShareUrl,
  evaluateOnboardingTimeline,
  formatOnboardingTimelineMarkdown,
  normalizeOnboardingTimelineTier,
  ONBOARDING_TIMELINE_EVALUATIONS,
} from "@/lib/onboarding-timeline";
import { ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT } from "@/lib/plan-estimator";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

/**
 * Interactive zero-login First-Week Agency Rollout & Onboarding Timeline Card
 * (`#onboarding-timeline` on `/for-agencies`).
 *
 * - Strictly driven by canonical `PLANS` (`$99` Starter 3 seats / `$299` Agency Pro 15 seats /
 *   `$699` Enterprise 100 seats) with `$0` unlimited external `/portal` users and `$0` per-page
 *   local `mc-agent` crawls.
 * - Mathematical 0.0px CLS via CSS Grid overlap on non-interactive timeline & summary layers;
 *   all interactive links/buttons stay strictly outside the overlap stack.
 * - Explicit pixel typography throughout, >= 44px tap targets, WCAG AA dark/light contrast,
 *   zero outbound network requests, zero PII, zero fabricated ROI percentages.
 */
export function OnboardingTimelineCard({
  auth,
  initialPlan = null,
  controlledPlan = null,
  seats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE,
  incomingAttributionSource = null,
  genericHubSource = null,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  controlledPlan?: PlanId | null;
  seats?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const [uncontrolledTier, setUncontrolledTier] = useState<PlanId>(() =>
    normalizeOnboardingTimelineTier(initialPlan),
  );
  const [tierAnnouncement, setTierAnnouncement] = useState<string>("");
  const prevInitialPlanRef = useRef<PlanId | null>(initialPlan);

  useEffect(() => {
    if (initialPlan !== prevInitialPlanRef.current) {
      prevInitialPlanRef.current = initialPlan;
      setUncontrolledTier(normalizeOnboardingTimelineTier(initialPlan));
    }
  }, [initialPlan]);

  const effectiveTier: PlanId = controlledPlan
    ? normalizeOnboardingTimelineTier(controlledPlan)
    : uncontrolledTier;

  const evaluation = useMemo(
    () => evaluateOnboardingTimeline(effectiveTier),
    [effectiveTier],
  );

  const defaultWidgetSource =
    normalizePlanAttributionSource(attributionSource) ?? ONBOARDING_TIMELINE_ATTRIBUTION_SOURCE;
  const safeAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    defaultWidgetSource,
    genericHubSource,
  );
  const {
    ctaSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    docsChecklistSearch,
    securityInspectorSearch,
    forwardedSeats,
  } = buildOnboardingTimelineBridgeSearches({
    planId: evaluation.planId,
    src: safeAttributionSource,
    seats,
  });

  const timelineMarkdown = useMemo(
    () => formatOnboardingTimelineMarkdown(evaluation, { seats: forwardedSeats }),
    [evaluation, forwardedSeats],
  );

  const shareUrl = useMemo(
    () =>
      buildOnboardingTimelineShareUrl({
        plan: evaluation.planId,
        seats: forwardedSeats,
        src: safeAttributionSource,
      }),
    [evaluation.planId, forwardedSeats, safeAttributionSource],
  );

  function handleSelectTier(nextTier: PlanId) {
    setUncontrolledTier(nextTier);
    onPlanChange?.(nextTier);
    const plan = PLANS[nextTier];
    setTierAnnouncement(
      `${plan.label} rollout timeline selected ($${plan.priceMonthly} per month, up to ${plan.seats} agency staff seats plus unlimited Client Portal users at $0 extra and $0 per-page local crawls).`,
    );
  }

  function resolveCtaLabelForTier(planId: PlanId): string {
    const plan = PLANS[planId];
    const isCurrentTier = auth.isReadySignedIn && activePlan === planId;
    if (isCurrentTier) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${plan.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) {
      return `Switch to ${plan.label} in Billing`;
    }
    if (auth.isReadySignedIn) return `Activate ${plan.label} in Billing`;
    return `Start with ${plan.label} — $${plan.priceMonthly}/mo`;
  }

  const primaryCtaClass =
    "scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[18px] py-[11px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const bridgeLinkClass =
    "scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
          const isSelected = item.planId === evaluation.planId;
          return (
            <span
              key={item.planId}
              aria-hidden={!isSelected ? "true" : undefined}
              className={`col-start-1 row-start-1 ${
                isSelected ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              {resolveCtaLabelForTier(item.planId)}
            </span>
          );
        })}
      </span>
      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
    </>
  );

  return (
    <section
      id="onboarding-timeline"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <CalendarRange className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Self-paced first-week agency rollout</span>
          </p>
          <h2
            id={`${baseId}-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            From free workspace to live client portal in one week
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Toggle your target staff tier below to preview a concrete, self-paced Day 1 → Day 7
            rollout sequence grounded strictly in shipped modules — starting free without a credit
            card, with{" "}
            <strong className="text-zinc-900 dark:text-white">$0 external /portal users</strong>{" "}
            and <strong className="text-zinc-900 dark:text-white">$0 per-page local crawls</strong>.
          </p>
        </div>

        <div className="mt-[24px] min-w-0 rounded-[20px] border border-black/[0.08] bg-[#FCFCF9] p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-950/70">
          {/* Closed PLANS-derived 3-tier preset selector */}
          <div className="flex min-w-0 flex-col gap-[8px]">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <h3
                id={`${baseId}-tier-label`}
                className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
              >
                1. Choose your agency staff tier preset
              </h3>
              <span className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                All modules included on every tier · zero network calls
              </span>
            </div>

            <div
              role="group"
              aria-labelledby={`${baseId}-tier-label`}
              className="grid grid-cols-1 gap-[8px] sm:grid-cols-3"
            >
              {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
                const isSelected = evaluation.planId === item.planId;
                return (
                  <button
                    key={item.planId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTier(item.planId)}
                    className={`scroll-mt-28 lg:scroll-mt-20 flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-xl border px-[12px] py-[8px] text-center transition ${
                      isSelected
                        ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                        : "border-black/15 bg-white text-zinc-900 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                    }`}
                  >
                    <span className="text-[13px] font-semibold leading-[18px] tabular-nums">
                      {item.plan.label} · ${item.plan.priceMonthly}/mo
                    </span>
                    <span
                      className={`mt-[2px] text-[11px] leading-[15px] tabular-nums ${
                        isSelected
                          ? "text-zinc-200 dark:text-zinc-900"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {item.seatRangeLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main 2-column content: Left = Zero-CLS Day 1 -> Day 7 overlap stack; Right = Tier summary + External CTAs & Markdown export */}
          <div className="mt-[18px] grid min-w-0 grid-cols-1 gap-[16px] lg:grid-cols-[1.2fr_0.85fr] lg:items-stretch">
            {/* Left column: Pure non-interactive Day 1 -> Day 7 CSS Grid overlap stack (0.0px CLS) */}
            <div className="grid min-w-0 grid-cols-1 rounded-2xl border border-black/[0.08] bg-white p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-900">
              {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
                const isSelected = item.planId === evaluation.planId;
                return (
                  <div
                    key={item.planId}
                    aria-hidden={!isSelected ? "true" : undefined}
                    inert={!isSelected}
                    className={`col-start-1 row-start-1 flex min-w-0 flex-col gap-[12px] ${
                      isSelected ? "visible" : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-[6px] border-b border-black/[0.06] pb-[10px] dark:border-white/10">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {item.teamProfile}
                        </p>
                        <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                          {item.rolloutGoal}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                        Day 1 → Day 7
                      </span>
                    </div>

                    <ol className="space-y-[10px]" aria-label="First-week agency rollout milestones">
                      {item.phases.map((phase) => (
                        <li
                          key={phase.id}
                          className="min-w-0 rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60"
                        >
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-[6px]">
                            <div className="flex min-w-0 flex-wrap items-center gap-[6px]">
                              <span className="inline-flex shrink-0 items-center rounded-full bg-zinc-900 px-[8px] py-[2px] text-[11px] font-bold leading-[15px] text-white dark:bg-sky-400 dark:text-zinc-950">
                                {phase.dayWindow}
                              </span>
                              <p className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                                {phase.title}
                              </p>
                            </div>
                            <code className="max-w-full [overflow-wrap:anywhere] rounded bg-black/[0.06] px-[6px] py-[2px] font-mono text-[11px] font-medium leading-[15px] text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
                              {phase.routeHint}
                            </code>
                          </div>
                          <p className="mt-[6px] flex items-start gap-[6px] text-[12px] font-semibold leading-[18px] text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2
                              className="mt-[2px] h-[14px] w-[14px] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="min-w-0">{phase.deliverable}</span>
                          </p>
                          <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                            {phase.detail}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </div>

            {/* Right column: Non-interactive tier readout overlap + Interactive CTAs/Bridges/Export strictly OUTSIDE overlap */}
            <div className="flex min-w-0 flex-col justify-between gap-[14px] rounded-2xl border border-black/[0.08] bg-white p-[14px] sm:p-[18px] dark:border-white/10 dark:bg-zinc-900">
              {/* Non-interactive tier summary overlap */}
              <div className="grid min-w-0 grid-cols-1">
                {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
                  const isSelected = item.planId === evaluation.planId;
                  const itemIsCurrent = auth.isReadySignedIn && activePlan === item.planId;
                  return (
                    <div
                      key={item.planId}
                      aria-hidden={!isSelected ? "true" : undefined}
                      inert={!isSelected}
                      className={`col-start-1 row-start-1 space-y-[10px] ${
                        isSelected ? "visible" : "invisible pointer-events-none select-none"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[6px]">
                        <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                          Selected rollout tier
                        </p>
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                          {itemIsCurrent
                            ? "Current plan"
                            : `Up to ${item.plan.seats} staff seats`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline justify-between gap-[8px]">
                        <p className="text-[20px] font-bold leading-[26px] tracking-tight text-zinc-900 dark:text-white">
                          {item.plan.label}
                        </p>
                        <p className="text-[30px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                          ${item.plan.priceMonthly}
                          <span className="text-[14px] font-medium text-zinc-600 dark:text-zinc-400">
                            /mo
                          </span>
                        </p>
                      </div>

                      <p className="text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                        {item.plan.summary} — flat monthly billing scaled strictly by Clerk staff
                        seats ({item.seatRangeLabel}).
                      </p>

                      <ul className="space-y-[8px] border-y border-black/[0.06] py-[12px] text-[12px] leading-[18px] text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                        <li className="flex items-start gap-[8px]">
                          <UsersRound
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="text-zinc-900 dark:text-white">
                              Unlimited /portal stakeholders ($0 extra):
                            </strong>{" "}
                            Admin-managed Convex email grants stay outside your {item.plan.seats}
                            -seat Clerk staff allowance.
                          </span>
                        </li>
                        <li className="flex items-start gap-[8px]">
                          <Cpu
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-sky-700 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="text-zinc-900 dark:text-white">
                              $0 per-page local crawls:
                            </strong>{" "}
                            Pair local Rust{" "}
                            <code className="[overflow-wrap:anywhere] font-mono text-[11px]">
                              mc-agent
                            </code>{" "}
                            for Playwright CWV &amp; AEO baselines on agency hardware.
                          </span>
                        </li>
                        <li className="flex items-start gap-[8px]">
                          <CheckCircle2
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="text-zinc-900 dark:text-white">
                              Start free without a card:
                            </strong>{" "}
                            Explore your Self Client workspace and sample audit demo before
                            activating Stripe Checkout.
                          </span>
                        </li>
                      </ul>
                    </div>
                  );
                })}
              </div>

              {/* Interactive CTAs, Attributed Bridges & Markdown Export strictly OUTSIDE overlap grid */}
              <div className="space-y-[10px]">
                {auth.needsAgencySetup ? (
                  <Link to="/select-agency" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                ) : (
                  <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                )}

                <div className="grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-1">
                  <Link
                    to="/docs"
                    hash="migration-checklist"
                    search={docsChecklistSearch}
                    className={bridgeLinkClass}
                  >
                    <ClipboardCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Open Launch Readiness Checklist</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/pricing"
                    hash="plan-estimator"
                    search={pricingEstimatorSearch}
                    className={bridgeLinkClass}
                  >
                    <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Estimate Seats &amp; Pricing</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/compare"
                    hash="roi-worksheet"
                    search={compareRoiSearch}
                    className={bridgeLinkClass}
                  >
                    <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Model your full stack ROI</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>

                  <Link
                    to="/security"
                    hash="security-inspector"
                    search={securityInspectorSearch}
                    className={bridgeLinkClass}
                  >
                    <ShieldCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    <span>Inspect SSRF &amp; Tenant Security</span>
                    <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  </Link>
                </div>

                <p className="text-center text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                  Need 100+ internal staff seats? Email{" "}
                  <a
                    href={`mailto:${evaluation.salesEmail}?subject=${encodeURIComponent(
                      ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
                    )}`}
                    className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-zinc-100 dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    {evaluation.salesEmail}
                  </a>
                  .
                </p>

                <MarkdownExportPanel
                  markdown={timelineMarkdown}
                  copyButtonLabel="Copy rollout timeline"
                  copiedButtonLabel="Copied timeline"
                  copyAriaLabel="Copy rollout timeline — Markdown"
                  copiedAriaLabel="Copied timeline — Markdown"
                  textareaAriaLabel="Partner-ready first-week agency rollout timeline Markdown summary"
                  copiedAnnouncement="Copied partner-ready Markdown first-week agency rollout timeline to clipboard."
                  manualAnnouncement="Clipboard unavailable. Partner-ready Markdown rollout timeline preview opened below for manual copy."
                  shareLink={{
                    url: shareUrl,
                    buttonLabel: "Copy timeline link",
                    copiedButtonLabel: "Copied timeline link",
                    copyAriaLabel: "Copy timeline link",
                    copiedAriaLabel: "Copied timeline link to clipboard",
                    copiedHeaderText: "Copied timeline link",
                    inputAriaLabel:
                      "Shareable first-week rollout timeline URL — press Command+C or Control+C to copy, Escape to hide",
                    copiedAnnouncement:
                      "Copied shareable first-week agency rollout timeline link to clipboard.",
                    manualAnnouncement:
                      "Clipboard unavailable. Shareable rollout timeline URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
                    helperText:
                      "Timeline links share only allowlisted tier and optional staff seat count — zero PII.",
                    manualHelpText:
                      "Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical rollout timeline URL, or press Esc to hide.",
                    layout: "compact",
                  }}
                  className="bg-[#FCFCF9] dark:bg-zinc-950/70"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated polite status region for tier toggles — never collides with MarkdownExportPanel */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {tierAnnouncement}
        </p>
      </div>
    </section>
  );
}
