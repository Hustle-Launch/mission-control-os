import { useId } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Terminal,
  UsersRound,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  normalizePlanAttributionSource,
  ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES,
  type RolloutRoiBridgeAttributionSource,
} from "@/lib/plan-intent";
import {
  buildRolloutBridgeSearches,
  normalizeOnboardingTimelineTier,
  ONBOARDING_TIMELINE_EVALUATIONS,
} from "@/lib/onboarding-timeline";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

type RolloutRoiBridgeSurface = "pricing" | "use_cases" | "security" | "docs";

const ROLLOUT_BRIDGE_SOURCE_SET: ReadonlySet<string> = new Set(
  ROLLOUT_ROI_BRIDGE_ATTRIBUTION_SOURCES,
);

const SURFACE_FALLBACK_ATTRIBUTION: Record<
  RolloutRoiBridgeSurface,
  RolloutRoiBridgeAttributionSource
> = {
  pricing: "pricing_rollout_bridge",
  use_cases: "use_cases_rollout_bridge",
  security: "security_rollout_bridge",
  docs: "docs_rollout_bridge",
};

function resolveRolloutBridgeSource(
  attributionSource: RolloutRoiBridgeAttributionSource,
  surface: RolloutRoiBridgeSurface,
): RolloutRoiBridgeAttributionSource {
  const normalized = normalizePlanAttributionSource(attributionSource);
  if (normalized && ROLLOUT_BRIDGE_SOURCE_SET.has(normalized)) {
    return normalized as RolloutRoiBridgeAttributionSource;
  }
  return SURFACE_FALLBACK_ATTRIBUTION[surface];
}

/**
 * Crisp zero-login First-Week Agency Rollout & ROI Bridge section (`#rollout-bridge`)
 * mounted on `/pricing`, `/use-cases`, `/security`, and `/docs`.
 *
 * - Reuses verified `PLANS` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats) and
 *   `onboarding-timeline` Day 1 → Day 7 milestones without duplicating `#plan-estimator`
 *   or `#onboarding-timeline` in full.
 * - Mathematical 0.0px CLS via CSS Grid overlap on non-interactive tier/milestone layers;
 *   all interactive `<Link>` controls remain strictly outside the `inert` overlap stack.
 * - Fail-closed closed-allowlist zero-PII `?plan=` / `?src=` attribution into
 *   `/for-agencies#onboarding-timeline`, `/docs#cli-builder`, `/docs#migration-checklist`,
 *   `/compare#roi-worksheet`, `/pricing#plan-estimator`, and `/sign-up`.
 * - Explicit pixel typography & spacing throughout (safe under 21px–28px `:root` font scaling),
 *   `>= 44px` tap targets, WCAG AA dark/light contrast, zero outbound network calls, zero PII.
 */
export function RolloutRoiBridgeStrip({
  auth,
  selectedPlan = null,
  seats = null,
  attributionSource,
  surface,
  className = "",
}: {
  auth: MarketingAuthState;
  selectedPlan?: PlanId | null;
  seats?: number | null;
  attributionSource: RolloutRoiBridgeAttributionSource;
  surface: RolloutRoiBridgeSurface;
  className?: string;
}) {
  const baseId = useId();
  const safeAttributionSource = resolveRolloutBridgeSource(attributionSource, surface);
  const {
    effectivePlan,
    ctaSearch,
    forAgenciesSearch,
    compareRoiSearch,
    pricingEstimatorSearch,
  } = buildRolloutBridgeSearches({
    planId: selectedPlan,
    src: safeAttributionSource,
    seats,
  });
  const displayPlan = normalizeOnboardingTimelineTier(effectivePlan);

  const subheadline =
    surface === "pricing"
      ? `See how agencies roll out all core modules in one self-paced week before activating Stripe Checkout — with $0 external /portal users and $0 per-page local crawls on Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo).`
      : surface === "security"
        ? `Pair these enforced multi-tenant boundaries with a self-paced Day 1 → Day 7 agency rollout — run local Rust mc-agent crawls on your own hardware, walk the migration checklist, and compare flat Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo) economics.`
        : surface === "docs"
          ? `Finished reviewing the local mc-agent CLI and launch readiness steps? Sequence your self-paced Day 1 → Day 7 agency rollout, size internal staff seats with $0 external /portal users, or model flat Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo) stack ROI.`
          : `Ready to sequence these six workflows without halting client delivery? Preview the self-paced Day 1 → Day 7 rollout plan or plug your actual monthly tool invoices into the stack ROI worksheet.`;

  const sectionBorderClass =
    surface === "security" || surface === "docs" ? "border-t" : "border-b";
  const sectionBgClass =
    surface === "docs"
      ? "bg-[#FCFCF9] dark:bg-[#09090b]"
      : "bg-[#f6f6f3] dark:bg-[#121214]";

  const primaryBridgeClass =
    "inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[16px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white whitespace-normal shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryBridgeClass =
    "inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const authBridgeCta = auth.needsAgencySetup ? (
    <Link to="/select-agency" search={ctaSearch} className={secondaryBridgeClass}>
      <span>Finish agency setup</span>
      <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
    </Link>
  ) : auth.isReadySignedIn ? (
    <Link to="/app" className={secondaryBridgeClass}>
      <span>Open Cockpit</span>
      <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
    </Link>
  ) : (
    <Link to="/sign-up" search={ctaSearch} className={secondaryBridgeClass}>
      <span>Create agency — free</span>
      <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
    </Link>
  );

  return (
    <section
      id="rollout-bridge"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 ${sectionBorderClass} border-black/[0.06] ${sectionBgClass} px-[12px] py-[40px] sm:px-[24px] sm:py-[48px] lg:px-[32px] dark:border-white/10 ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="min-w-0 rounded-[20px] border border-black/[0.08] bg-white p-[16px] shadow-sm sm:p-[24px] dark:border-white/10 dark:bg-zinc-900">
          <div className="flex min-w-0 flex-col gap-[10px] sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 max-w-[700px]">
              <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
                <CalendarRange className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>
                  {surface === "security" || surface === "docs"
                    ? "First-week agency rollout & migration"
                    : "First-week rollout & stack ROI bridge"}
                </span>
              </p>
              <h2
                id={`${baseId}-heading`}
                className="mt-[8px] text-[22px] font-semibold leading-[1.18] tracking-[-0.03em] text-zinc-900 sm:text-[28px] dark:text-white"
              >
                Map your Day 1 → Day 7 agency rollout &amp; compare real stack costs
              </h2>
              <p className="mt-[8px] text-[13px] leading-[20px] text-zinc-600 sm:text-[14px] sm:leading-[22px] dark:text-zinc-300">
                {subheadline}
              </p>
            </div>

            {/* Non-interactive tier context badge overlap (0.0px CLS if selectedPlan updates live on /pricing) */}
            <div className="grid shrink-0 grid-cols-1">
              {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
                const isSelected = item.planId === displayPlan;
                return (
                  <div
                    key={item.planId}
                    aria-hidden={!isSelected ? "true" : undefined}
                    inert={!isSelected}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-start sm:justify-end ${
                      isSelected ? "visible" : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <span className="inline-flex items-center rounded-full bg-sky-50 px-[12px] py-[4px] text-[12px] font-semibold leading-[16px] tabular-nums text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                      {item.plan.label} · ${item.plan.priceMonthly}/mo · {item.seatRangeLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Non-interactive 4-milestone Day 1 -> Day 7 summary overlap (0.0px CLS, zero interactive controls) */}
          <div className="mt-[16px] grid min-w-0 grid-cols-1">
            {ONBOARDING_TIMELINE_EVALUATIONS.map((item) => {
              const isSelected = item.planId === displayPlan;
              return (
                <ol
                  key={item.planId}
                  aria-label={`${item.plan.label} first-week rollout milestones`}
                  aria-hidden={!isSelected ? "true" : undefined}
                  inert={!isSelected}
                  className={`col-start-1 row-start-1 grid min-w-0 grid-cols-1 gap-[10px] sm:grid-cols-2 lg:grid-cols-4 ${
                    isSelected ? "visible" : "invisible pointer-events-none select-none"
                  }`}
                >
                  {item.phases.map((phase) => (
                    <li
                      key={phase.id}
                      className="flex min-w-0 flex-col justify-between rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-[6px]">
                          <span className="inline-flex shrink-0 items-center rounded-full bg-zinc-900 px-[8px] py-[2px] text-[11px] font-bold leading-[15px] text-white dark:bg-sky-400 dark:text-zinc-950">
                            {phase.dayWindow}
                          </span>
                          <code className="max-w-full truncate rounded bg-black/[0.06] px-[6px] py-[2px] font-mono text-[10px] font-medium leading-[14px] text-zinc-700 dark:bg-white/10 dark:text-zinc-300">
                            {phase.routeHint.split("·")[0]?.trim()}
                          </code>
                        </div>
                        <p className="mt-[8px] text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {phase.title}
                        </p>
                      </div>
                      <p className="mt-[8px] flex items-start gap-[6px] text-[11px] font-medium leading-[16px] text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2
                          className="mt-[1px] h-[13px] w-[13px] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="min-w-0">{phase.deliverable}</span>
                      </p>
                    </li>
                  ))}
                </ol>
              );
            })}
          </div>

          {/* Interactive attributed CTAs strictly OUTSIDE the inert overlap stack */}
          {surface === "security" ? (
            <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] border-t border-black/[0.06] pt-[16px] sm:grid-cols-2 lg:grid-cols-4 dark:border-white/10">
              <Link
                to="/for-agencies"
                hash="onboarding-timeline"
                search={forAgenciesSearch}
                className={primaryBridgeClass}
              >
                <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Day 1–7 Rollout Timeline</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/docs"
                hash="cli-builder"
                search={ctaSearch}
                className={secondaryBridgeClass}
              >
                <Terminal className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>mc-agent CLI Builder</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/docs"
                hash="migration-checklist"
                search={ctaSearch}
                className={secondaryBridgeClass}
              >
                <ClipboardCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Launch Checklist</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className={secondaryBridgeClass}
              >
                <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Stack ROI Worksheet</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
            </div>
          ) : surface === "docs" ? (
            <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] border-t border-black/[0.06] pt-[16px] sm:grid-cols-2 lg:grid-cols-4 dark:border-white/10">
              <Link
                to="/for-agencies"
                hash="onboarding-timeline"
                search={forAgenciesSearch}
                className={primaryBridgeClass}
              >
                <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Day 1–7 Rollout Timeline</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className={secondaryBridgeClass}
              >
                <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Stack ROI Worksheet</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/pricing"
                hash="plan-estimator"
                search={pricingEstimatorSearch}
                className={secondaryBridgeClass}
              >
                <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Seat &amp; Plan Estimator</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              {authBridgeCta}
            </div>
          ) : (
            <div className="mt-[16px] grid min-w-0 grid-cols-1 gap-[10px] border-t border-black/[0.06] pt-[16px] sm:grid-cols-3 dark:border-white/10">
              <Link
                to="/for-agencies"
                hash="onboarding-timeline"
                search={forAgenciesSearch}
                className={primaryBridgeClass}
              >
                <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Preview Day 1–7 Rollout Timeline</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className={secondaryBridgeClass}
              >
                <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Compare Stack ROI Worksheet</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              {authBridgeCta}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
