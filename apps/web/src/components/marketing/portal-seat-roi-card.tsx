import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Eye,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { MarkdownExportPanel } from "@/components/marketing/markdown-export-panel";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import { ESTIMATOR_SALES_EMAIL, recommendAgencyPlan } from "@/lib/plan-estimator";
import {
  HOME_PORTAL_ROI_ATTRIBUTION_SOURCE,
  normalizePlanAttributionSource,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildPortalSeatRoiBridgeSearches,
  buildPortalSeatRoiShareUrl,
  clampPortalClientStakeholders,
  DEFAULT_PORTAL_ROI_PRESET_ID,
  evaluatePortalSeatRoiPreset,
  evaluatePortalSeatRoiScenario,
  formatPortalSeatRoiMarkdown,
  MAX_PORTAL_STAKEHOLDERS,
  MIN_PORTAL_STAKEHOLDERS,
  normalizePortalSeatRoiClientsQuery,
  normalizePortalSeatRoiSeatsQuery,
  PORTAL_ROI_PRESETS,
  PORTAL_STAKEHOLDER_QUICK_COUNTS,
  resolvePortalPresetForPlanId,
  type PortalRoiPresetId,
} from "@/lib/portal-seat-roi";
import { normalizePlanIntent, type PlanId } from "../../../convex/lib/plans";

function ReservedNumberSlot({
  value,
  ghost,
}: {
  value: number | string;
  ghost: string;
}) {
  return (
    <span className="inline-grid grid-cols-1 text-left tabular-nums">
      <span
        aria-hidden="true"
        className="col-start-1 row-start-1 invisible pointer-events-none select-none"
      >
        {ghost}
      </span>
      <span className="col-start-1 row-start-1">{value}</span>
    </span>
  );
}

/**
 * Zero-login pure-client Client Portal Seat-Isolation & ROI Explainer Card (`#portal-seat-roi`)
 * mounted on `/` between `#flight` and `#pricing`.
 *
 * Strictly grounded in `PLANS` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats), supports
 * closed agency-size presets plus interactive external `/portal` stakeholder counts (`1..500`),
 * exports a zero-PII partner-ready Markdown brief via `MarkdownExportPanel`, guarantees
 * mathematical 0.0px CLS via CSS Grid overlap + reserved digit slots on non-interactive readouts,
 * and bridges via fail-closed zero-PII `?plan=` / `?src=` into
 * `/use-cases/agency-client-portal#portal-preview`, `/compare#roi-worksheet`, and `/sign-up`.
 */
export function PortalSeatRoiCard({
  auth,
  initialPlan = null,
  initialSeats = null,
  initialClients = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = HOME_PORTAL_ROI_ATTRIBUTION_SOURCE,
  incomingAttributionSource = null,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialSeats?: number | null;
  initialClients?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  className?: string;
}) {
  const baseId = useId();
  const sliderId = `${baseId}-stakeholders-slider`;
  const safeInitialSeats = normalizePortalSeatRoiSeatsQuery(initialSeats);
  const safeInitialClients = normalizePortalSeatRoiClientsQuery(initialClients);
  const safeInitialPlan =
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : normalizePlanIntent(initialPlan);
  const resolvedInitialPreset: PortalRoiPresetId = safeInitialPlan
    ? resolvePortalPresetForPlanId(safeInitialPlan)
    : DEFAULT_PORTAL_ROI_PRESET_ID;

  const [selectedPresetId, setSelectedPresetId] = useState<PortalRoiPresetId>(
    () => resolvedInitialPreset,
  );
  const [staffSeatsOverride, setStaffSeatsOverride] = useState<number | null>(
    () => safeInitialSeats,
  );
  const [clientStakeholders, setClientStakeholders] = useState<number>(
    () =>
      safeInitialClients ??
      evaluatePortalSeatRoiPreset(resolvedInitialPreset).clientStakeholders,
  );
  const [announcement, setAnnouncement] = useState<string>("");

  const prevInitialPlanRef = useRef<PlanId | null>(normalizePlanIntent(initialPlan));
  const prevInitialSeatsRef = useRef<number | null>(safeInitialSeats);
  const prevInitialClientsRef = useRef<number | null>(safeInitialClients);
  const mountedRef = useRef<boolean>(true);
  const sliderAnnounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (sliderAnnounceTimerRef.current) {
        clearTimeout(sliderAnnounceTimerRef.current);
        sliderAnnounceTimerRef.current = null;
      }
    };
  }, []);

  // Deterministic SPA Back/Forward URL sync without clobbering local slider/preset interactions
  useEffect(() => {
    const normalizedPlanProp = normalizePlanIntent(initialPlan);
    if (
      normalizedPlanProp !== prevInitialPlanRef.current ||
      safeInitialSeats !== prevInitialSeatsRef.current ||
      safeInitialClients !== prevInitialClientsRef.current
    ) {
      prevInitialPlanRef.current = normalizedPlanProp;
      prevInitialSeatsRef.current = safeInitialSeats;
      prevInitialClientsRef.current = safeInitialClients;
      if (sliderAnnounceTimerRef.current) {
        clearTimeout(sliderAnnounceTimerRef.current);
        sliderAnnounceTimerRef.current = null;
      }
      setAnnouncement("");
      setSelectedPresetId(resolvedInitialPreset);
      setStaffSeatsOverride(safeInitialSeats);
      setClientStakeholders(
        safeInitialClients ??
          evaluatePortalSeatRoiPreset(resolvedInitialPreset).clientStakeholders,
      );
    }
  }, [initialPlan, safeInitialSeats, safeInitialClients, resolvedInitialPreset]);

  const liveEvaluations = useMemo(
    () =>
      PORTAL_ROI_PRESETS.map((preset) =>
        preset.id === selectedPresetId && staffSeatsOverride !== null
          ? evaluatePortalSeatRoiScenario(staffSeatsOverride, clientStakeholders)
          : evaluatePortalSeatRoiPreset(preset.id, clientStakeholders),
      ),
    [selectedPresetId, staffSeatsOverride, clientStakeholders],
  );

  const evaluation = useMemo(
    () => liveEvaluations.find((item) => item.preset.id === selectedPresetId) ?? liveEvaluations[1]!,
    [liveEvaluations, selectedPresetId],
  );

  const portalRoiMarkdown = useMemo(
    () =>
      formatPortalSeatRoiMarkdown({
        presetId: evaluation.preset.id,
        staffSeats: evaluation.staffSeats,
        clientStakeholders: evaluation.clientStakeholders,
      }),
    [evaluation.preset.id, evaluation.staffSeats, evaluation.clientStakeholders],
  );

  const defaultWidgetSource =
    normalizePlanAttributionSource(attributionSource) ?? HOME_PORTAL_ROI_ATTRIBUTION_SOURCE;
  const safeIncomingSource = normalizePlanAttributionSource(incomingAttributionSource);
  const safeIncomingNonHomeSrc =
    safeIncomingSource && safeIncomingSource !== HOME_PORTAL_ROI_ATTRIBUTION_SOURCE
      ? safeIncomingSource
      : null;
  const safeAttributionSource = resolveWidgetAttributionSource(
    safeIncomingSource,
    defaultWidgetSource,
    HOME_PORTAL_ROI_ATTRIBUTION_SOURCE,
  );
  const {
    ctaSearch,
    pricingEstimatorSearch,
    forAgenciesTimelineSearch,
    compareRoiSearch,
    portalPreviewSearch,
    docsChecklistSearch,
    securityInspectorSearch,
  } = buildPortalSeatRoiBridgeSearches({
    staffSeats: evaluation.staffSeats,
    planId: evaluation.planId,
    src: safeAttributionSource,
  });
  const seatIsolationShareUrl = useMemo(
    () =>
      buildPortalSeatRoiShareUrl({
        seats: evaluation.staffSeats,
        clients: evaluation.clientStakeholders,
        src: safeIncomingNonHomeSrc,
      }),
    [evaluation.staffSeats, evaluation.clientStakeholders, safeIncomingNonHomeSrc],
  );

  function buildEvaluationAnnouncement(
    nextEval: ReturnType<typeof evaluatePortalSeatRoiPreset>,
    prefix: string,
  ): string {
    const extraWord = nextEval.extraSeatsNeeded === 1 ? "extra seat" : "extra seats";
    const tierPhrase = nextEval.exceedsEnterpriseSeats
      ? `${nextEval.plan.label} at $${nextEval.monthlyPrice} per month base for up to ${nextEval.includedStaffSeats} Clerk staff seats plus ${nextEval.extraSeatsNeeded} ${extraWord} via ${ESTIMATOR_SALES_EMAIL}`
      : `${nextEval.plan.label} at $${nextEval.monthlyPrice} per month (up to ${nextEval.includedStaffSeats} Clerk staff seats, ${
          nextEval.headroomSeats > 0
            ? `${nextEval.headroomSeats} staff seats of headroom`
            : "at full tier staff seat cap"
        })`;
    const stakeholderNoun =
      nextEval.clientStakeholders === 1
        ? "external Client Portal stakeholder"
        : "external Client Portal stakeholders";
    return `${prefix}: ${nextEval.staffSeats} modeled staff seats align with ${tierPhrase}, plus ${nextEval.clientStakeholders} ${stakeholderNoun} at $0 extra (${nextEval.portalSharePercent}% outside paid staff seats) and $0 per-page local crawls.`;
  }

  function clearPendingSliderAnnouncement() {
    if (sliderAnnounceTimerRef.current) {
      clearTimeout(sliderAnnounceTimerRef.current);
      sliderAnnounceTimerRef.current = null;
    }
  }

  function handleSelectPreset(nextId: PortalRoiPresetId) {
    clearPendingSliderAnnouncement();
    const defaultEval = evaluatePortalSeatRoiPreset(nextId);
    setStaffSeatsOverride(null);
    setSelectedPresetId(nextId);
    setClientStakeholders(defaultEval.clientStakeholders);
    setAnnouncement(
      buildEvaluationAnnouncement(defaultEval, `${defaultEval.preset.label} preset selected`),
    );
  }

  function handleSelectStakeholderChip(nextCount: number) {
    clearPendingSliderAnnouncement();
    const clamped = clampPortalClientStakeholders(nextCount, clientStakeholders);
    setClientStakeholders(clamped);
    const nextEval = evaluatePortalSeatRoiPreset(selectedPresetId, clamped, staffSeatsOverride);
    setAnnouncement(
      buildEvaluationAnnouncement(
        nextEval,
        `${clamped} ${clamped === 1 ? "client stakeholder" : "client stakeholders"} selected`,
      ),
    );
  }

  function handleSliderChange(nextRaw: number | string) {
    const clamped = clampPortalClientStakeholders(nextRaw, clientStakeholders);
    setClientStakeholders(clamped);
    clearPendingSliderAnnouncement();
    sliderAnnounceTimerRef.current = setTimeout(() => {
      sliderAnnounceTimerRef.current = null;
      if (!mountedRef.current) return;
      const nextEval = evaluatePortalSeatRoiPreset(selectedPresetId, clamped, staffSeatsOverride);
      setAnnouncement(
        buildEvaluationAnnouncement(
          nextEval,
          `Client Portal stakeholders updated to ${clamped}`,
        ),
      );
    }, 300);
  }

  function handleSliderKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "PageUp") {
      e.preventDefault();
      handleSliderChange(clientStakeholders + 25);
    } else if (e.key === "PageDown") {
      e.preventDefault();
      handleSliderChange(clientStakeholders - 25);
    }
  }

  function resolvePrimaryCtaLabel(planId: PlanId): string {
    const plan = liveEvaluations.find((item) => item.planId === planId)?.plan ?? evaluation.plan;
    const itemIsCurrent = auth.isReadySignedIn && activePlan === planId;
    if (itemIsCurrent) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${plan.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) {
      return `Switch to ${plan.label} in Billing`;
    }
    if (auth.isReadySignedIn) return `Activate ${plan.label} in Billing`;
    return `Start with ${plan.label} — $${plan.priceMonthly}/mo`;
  }

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {liveEvaluations.map((item) => {
          const isSelected = item.preset.id === evaluation.preset.id;
          return (
            <span
              key={item.preset.id}
              aria-hidden={!isSelected ? "true" : undefined}
              className={`col-start-1 row-start-1 ${
                isSelected ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              {resolvePrimaryCtaLabel(item.planId)}
            </span>
          );
        })}
      </span>
      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
    </>
  );

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[18px] py-[11px] text-center text-[14px] font-semibold leading-[20px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const bridgeLinkClass =
    "scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 max-w-full items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] whitespace-normal text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const sliderValueText =
    clientStakeholders === 1
      ? "1 external Client Portal stakeholder at $0 extra"
      : `${clientStakeholders} external Client Portal stakeholders at $0 extra`;

  return (
    <section
      id="portal-seat-roi"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 border-y border-black/[0.06] bg-[#f6f6f3] px-[16px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] dark:border-white/10 dark:bg-[#121214] ${className}`}
    >
      <div className="mx-auto max-w-[960px]">
        <div className="mx-auto max-w-[700px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Isolated Client Portal economics</span>
          </p>
          <h2
            id={`${baseId}-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Scale client accounts without paying per-client seats
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Mission Control OS bills flat agency tiers strictly by internal Clerk staff seats.
            External stakeholders receive isolated{" "}
            <code className="rounded bg-black/[0.06] px-[5px] py-[1px] font-mono text-[12px] text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
              /portal
            </code>{" "}
            Convex email grants at{" "}
            <strong className="text-zinc-900 dark:text-white">$0 extra</strong> — and local Rust{" "}
            <code className="rounded bg-black/[0.06] px-[5px] py-[1px] font-mono text-[12px] text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
              mc-agent
            </code>{" "}
            crawls run at <strong className="text-zinc-900 dark:text-white">$0 per page</strong>.
          </p>
        </div>

        <div className="mt-[24px] rounded-[20px] border border-black/[0.08] bg-white p-[16px] shadow-sm sm:p-[24px] dark:border-white/10 dark:bg-zinc-900">
          {/* Row 1: Closed allowlist of 3 illustrative agency-size presets */}
          <div className="flex flex-col gap-[8px]">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <p
                id={`${baseId}-presets-label`}
                className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
              >
                1. Select an illustrative agency size
              </p>
              <span className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                Illustrative sizing · flat tier caps shown below
              </span>
            </div>

            <div
              role="group"
              aria-labelledby={`${baseId}-presets-label`}
              className="grid grid-cols-1 gap-[8px] sm:grid-cols-3"
            >
              {PORTAL_ROI_PRESETS.map((preset) => {
                const isSelected = evaluation.preset.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`flex min-h-[52px] min-w-0 flex-col items-start justify-center rounded-xl border px-[14px] py-[8px] text-left transition ${
                      isSelected
                        ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                        : "border-black/15 bg-[#FCFCF9] text-zinc-900 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    }`}
                  >
                    <span className="text-[13px] font-semibold leading-[18px]">
                      {preset.label}
                    </span>
                    <span
                      className={`mt-[2px] text-[12px] leading-[16px] tabular-nums ${
                        isSelected
                          ? "text-zinc-200 dark:text-zinc-900"
                          : "text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 1b: Interactive External Client Portal Stakeholder Count (1..500 at $0 extra) */}
          <div className="mt-[14px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[14px] dark:border-white/10 dark:bg-zinc-950/60">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <label
                htmlFor={sliderId}
                className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
              >
                2. Adjust external{" "}
                <code className="rounded bg-black/[0.06] px-[5px] py-[1px] font-mono text-[12px] text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
                  /portal
                </code>{" "}
                client stakeholders ($0 extra)
              </label>
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-[10px] py-[2px] text-[12px] font-semibold leading-[18px] tabular-nums text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                <ReservedNumberSlot value={clientStakeholders} ghost="500" />
                <span>&nbsp;· $0/mo extra</span>
              </span>
            </div>

            <div className="mt-[10px] flex flex-col gap-[10px] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <input
                  id={sliderId}
                  type="range"
                  min={MIN_PORTAL_STAKEHOLDERS}
                  max={MAX_PORTAL_STAKEHOLDERS}
                  step={1}
                  value={clientStakeholders}
                  aria-valuemin={MIN_PORTAL_STAKEHOLDERS}
                  aria-valuemax={MAX_PORTAL_STAKEHOLDERS}
                  aria-valuenow={clientStakeholders}
                  aria-valuetext={sliderValueText}
                  onChange={(e) => handleSliderChange(e.target.value)}
                  onKeyDown={handleSliderKeyDown}
                  className="h-[44px] min-h-[44px] w-full cursor-pointer accent-zinc-900 focus-visible:outline-[#0284c7] dark:accent-sky-400 dark:focus-visible:outline-sky-400"
                />
                <div className="flex items-center justify-between text-[11px] leading-[15px] tabular-nums text-zinc-600 dark:text-zinc-400">
                  <span>{MIN_PORTAL_STAKEHOLDERS} stakeholder</span>
                  <span>PageUp / PageDown ±25</span>
                  <span>{MAX_PORTAL_STAKEHOLDERS} stakeholders</span>
                </div>
              </div>

              <div
                role="group"
                aria-label="Quick external Client Portal stakeholder counts"
                className="grid shrink-0 grid-cols-4 gap-[6px]"
              >
                {PORTAL_STAKEHOLDER_QUICK_COUNTS.map((count) => {
                  const isActiveCount = clientStakeholders === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={isActiveCount}
                      aria-label={`Set ${count} external Client Portal stakeholders`}
                      onClick={() => handleSelectStakeholderChip(count)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[10px] py-[8px] text-[12px] font-semibold leading-[16px] tabular-nums transition ${
                        isActiveCount
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/15 bg-white text-zinc-900 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 2: Zero-CLS Stacked Breakdown (Left) + Tier Card & External CTAs (Right) */}
          <div className="mt-[18px] grid min-w-0 grid-cols-1 gap-[16px] lg:grid-cols-[1.15fr_0.85fr] lg:items-stretch">
            {/* Left column: CSS Grid overlap over all 3 presets (mathematical 0.0px CLS, non-interactive only) */}
            <div className="grid min-w-0 grid-cols-1 rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] sm:p-[18px] dark:border-white/10 dark:bg-zinc-950/60">
              {liveEvaluations.map((item) => {
                const isSelected = item.preset.id === evaluation.preset.id;
                return (
                  <div
                    key={item.preset.id}
                    aria-hidden={!isSelected ? "true" : undefined}
                    inert={!isSelected}
                    className={`col-start-1 row-start-1 flex min-w-0 flex-col justify-between gap-[14px] ${
                      isSelected
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <div className="space-y-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-[6px]">
                        <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {item.preset.agencyProfile}
                        </p>
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] tabular-nums text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                          <ReservedNumberSlot value={item.totalPeopleCovered} ghost="1000" />
                          <span>&nbsp;total people covered</span>
                        </span>
                      </div>

                      {/* 3 crisp metric readouts (strictly $0 / $99 / $299 / $699) */}
                      <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-3">
                        <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                          <p className="text-[11px] font-semibold uppercase leading-[15px] tracking-[0.12em] text-zinc-600 dark:text-zinc-400">
                            Paid staff seats
                          </p>
                          <p className="mt-[4px] text-[20px] font-bold leading-[24px] tabular-nums text-zinc-900 dark:text-white">
                            <ReservedNumberSlot value={item.staffSeats} ghost="500" />{" "}
                            <span className="text-[13px] font-semibold text-zinc-600 dark:text-zinc-400">
                              / {item.includedStaffSeats} cap
                            </span>
                          </p>
                          <div className="mt-[4px] grid min-w-0 grid-cols-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                            <p
                              aria-hidden={item.exceedsEnterpriseSeats ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                !item.exceedsEnterpriseSeats
                                  ? "visible"
                                  : "invisible pointer-events-none select-none"
                              }`}
                            >
                              {item.headroomSeats > 0
                                ? `${item.headroomSeats} seats of headroom on ${item.plan.label}`
                                : `Fits ${item.plan.label} (${item.includedStaffSeats}-seat cap)`}
                            </p>
                            <p
                              aria-hidden={!item.exceedsEnterpriseSeats ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                item.exceedsEnterpriseSeats
                                  ? "visible"
                                  : "invisible pointer-events-none select-none"
                              }`}
                            >
                              <ReservedNumberSlot
                                value={`+${item.extraSeatsNeeded}`}
                                ghost="+400"
                              />{" "}
                              above {item.includedStaffSeats}-seat cap · {ESTIMATOR_SALES_EMAIL}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-emerald-300/80 bg-emerald-50/70 p-[12px] dark:border-emerald-700/70 dark:bg-emerald-950/50">
                          <p className="text-[11px] font-semibold uppercase leading-[15px] tracking-[0.12em] text-emerald-800 dark:text-emerald-200">
                            Isolated /portal
                          </p>
                          <p className="mt-[4px] text-[20px] font-bold leading-[24px] tabular-nums text-emerald-900 dark:text-emerald-100">
                            <ReservedNumberSlot value={item.clientStakeholders} ghost="500" />{" "}
                            <span className="text-[13px] font-semibold text-emerald-800 dark:text-emerald-200">
                              · $0/mo
                            </span>
                          </p>
                          <p className="mt-[4px] text-[11px] leading-[16px] text-emerald-900/90 dark:text-emerald-200/90">
                            0 staff seats consumed (Convex email grants)
                          </p>
                        </div>

                        <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                          <p className="text-[11px] font-semibold uppercase leading-[15px] tracking-[0.12em] text-zinc-600 dark:text-zinc-400">
                            Local crawls
                          </p>
                          <p className="mt-[4px] text-[20px] font-bold leading-[24px] tabular-nums text-zinc-900 dark:text-white">
                            $0{" "}
                            <span className="text-[13px] font-semibold text-zinc-600 dark:text-zinc-400">
                              / page
                            </span>
                          </p>
                          <p className="mt-[4px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                            Rust mc-agent on your hardware · zero crawl credits
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Visual proportion bar (decorative aria-hidden + accessible numeric legend) */}
                    <div className="space-y-[8px] rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                      <div className="flex flex-wrap items-center justify-between gap-[6px] text-[12px] leading-[17px]">
                        <span className="font-semibold text-zinc-900 dark:text-white">
                          Seat isolation split (
                          <ReservedNumberSlot value={item.totalPeopleCovered} ghost="1000" /> users)
                        </span>
                        <span className="font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
                          <ReservedNumberSlot value={item.portalSharePercent} ghost="100" />%
                          outside paid staff seats
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        className="relative h-[10px] w-full overflow-hidden rounded-full bg-emerald-600 dark:bg-emerald-400"
                      >
                        <div
                          className="absolute inset-0 origin-left bg-zinc-900 transition-transform motion-reduce:transition-none dark:bg-sky-400"
                          style={{ transform: `scaleX(${item.staffSharePercent / 100})` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-[8px] text-[11px] leading-[16px] text-zinc-700 dark:text-zinc-300">
                        <span className="inline-flex items-center gap-[6px]">
                          <span
                            aria-hidden="true"
                            className="inline-block h-[8px] w-[8px] rounded-full bg-zinc-900 dark:bg-sky-400"
                          />
                          <span>
                            <ReservedNumberSlot value={item.staffSeats} ghost="500" /> internal
                            Clerk staff seats (
                            <ReservedNumberSlot value={item.staffSharePercent} ghost="100" />
                            %)
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-[6px]">
                          <span
                            aria-hidden="true"
                            className="inline-block h-[8px] w-[8px] rounded-full bg-emerald-600 dark:bg-emerald-400"
                          />
                          <span>
                            <ReservedNumberSlot value={item.clientStakeholders} ghost="500" />{" "}
                            external /portal stakeholders at $0 (
                            <ReservedNumberSlot value={item.portalSharePercent} ghost="100" />
                            %)
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right column: Recommended flat tier summary (zero-CLS overlap) + Interactive CTAs OUTSIDE overlap */}
            <div className="flex min-w-0 flex-col justify-between gap-[14px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] sm:p-[18px] dark:border-white/10 dark:bg-zinc-950/60">
              {/* Non-interactive tier readout overlap */}
              <div className="grid min-w-0 grid-cols-1">
                {liveEvaluations.map((item) => {
                  const isSelected = item.preset.id === evaluation.preset.id;
                  const itemIsCurrent = auth.isReadySignedIn && activePlan === item.planId;
                  return (
                    <div
                      key={item.preset.id}
                      aria-hidden={!isSelected ? "true" : undefined}
                      inert={!isSelected}
                      className={`col-start-1 row-start-1 space-y-[10px] ${
                        isSelected
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[6px]">
                        <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                          Matching flat tier
                        </p>
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                          {itemIsCurrent
                            ? "Current plan"
                            : `Up to ${item.includedStaffSeats} staff seats`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline justify-between gap-[8px]">
                        <p className="text-[20px] font-bold leading-[26px] tracking-tight text-zinc-900 dark:text-white">
                          {item.plan.label}
                        </p>
                        <p className="text-[30px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                          ${item.monthlyPrice}
                          <span className="text-[14px] font-medium text-zinc-600 dark:text-zinc-400">
                            /mo
                          </span>
                        </p>
                      </div>

                      <div className="grid min-w-0 grid-cols-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                        <p
                          aria-hidden={item.exceedsEnterpriseSeats ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            !item.exceedsEnterpriseSeats
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          <strong className="text-zinc-900 dark:text-white">
                            <ReservedNumberSlot value={item.staffSeats} ghost="500" /> modeled staff
                            seats
                          </strong>{" "}
                          · fits {item.plan.label}&apos;s{" "}
                          <strong className="text-zinc-900 dark:text-white">
                            {item.includedStaffSeats}-seat cap
                          </strong>
                          {item.headroomSeats > 0 ? ` (${item.headroomSeats} headroom)` : ""}.
                        </p>
                        <p
                          aria-hidden={!item.exceedsEnterpriseSeats ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            item.exceedsEnterpriseSeats
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          <strong className="text-zinc-900 dark:text-white">
                            <ReservedNumberSlot value={item.staffSeats} ghost="500" /> modeled staff
                            seats
                          </strong>{" "}
                          · {item.plan.label} {item.includedStaffSeats}-seat base +{" "}
                          <strong className="text-zinc-900 dark:text-white">
                            <ReservedNumberSlot value={item.extraSeatsNeeded} ghost="400" /> custom
                          </strong>{" "}
                          via {ESTIMATOR_SALES_EMAIL}.
                        </p>
                      </div>

                      <ul className="space-y-[6px] border-t border-black/[0.06] pt-[10px] text-[12px] leading-[18px] text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                        <li className="flex items-start gap-[8px]">
                          <UsersRound
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>
                            <ReservedNumberSlot value={item.clientStakeholders} ghost="500" />{" "}
                            external{" "}
                            <code className="font-mono text-[11px]">/portal</code> stakeholders stay
                            strictly outside Clerk staff seats at $0 extra.
                          </span>
                        </li>
                        <li className="flex items-start gap-[8px]">
                          <Cpu
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-sky-700 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          <span>
                            Local Rust <code className="font-mono text-[11px]">mc-agent</code>{" "}
                            crawls &amp; every agency module included ($0 per-page metering).
                          </span>
                        </li>
                        <li className="flex items-start gap-[8px]">
                          <CheckCircle2
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>
                            Clients see only shared audit findings, trends &amp; CSV exports — never
                            internal agency CRM deals.
                          </span>
                        </li>
                      </ul>
                    </div>
                  );
                })}
              </div>

              {/* Single interactive CTA stack strictly OUTSIDE overlap grid (clean Tab order) */}
              <div className="space-y-[8px]">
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

                <p className="text-center text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                  Explore free without a card. All three flat tiers shown in full below.
                </p>
              </div>
            </div>
          </div>

          {/* Row 3: Full-width Partner-Ready Markdown Export + Shareable Scenario Link strictly OUTSIDE overlap stacks */}
          <div className="mt-[16px] min-w-0">
            <MarkdownExportPanel
              markdown={portalRoiMarkdown}
              copyButtonLabel="Copy seat ROI brief"
              copiedButtonLabel="Copied brief"
              copyAriaLabel="Copy seat ROI brief — Markdown"
              copiedAriaLabel="Copied brief — Markdown"
              textareaAriaLabel="Partner-ready Client Portal seat-isolation and ROI Markdown summary"
              copiedAnnouncement="Copied partner-ready Markdown Client Portal seat-isolation summary to clipboard."
              manualAnnouncement="Clipboard unavailable. Partner-ready Markdown Client Portal seat-isolation preview opened below for manual copy."
              shareLink={{
                url: seatIsolationShareUrl,
                buttonLabel: "Copy seat-isolation link",
                copiedButtonLabel: "Copied seat-isolation link",
                copyAriaLabel: "Copy seat-isolation link",
                copiedAriaLabel: "Copied seat-isolation link to clipboard",
                copiedHeaderText: "Copied seat-isolation link",
                inputAriaLabel:
                  "Shareable Client Portal seat-isolation scenario URL — press Command+C or Control+C to copy, Escape to hide",
                copiedAnnouncement:
                  "Copied shareable Client Portal seat-isolation link to clipboard.",
                manualAnnouncement:
                  "Clipboard unavailable. Shareable seat-isolation URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
                helperText:
                  "Scenario links share only bounded staff seat and Client Portal counts — zero PII.",
                manualHelpText:
                  "Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical seat-isolation URL, or press Esc to hide.",
                layout: "wide",
              }}
              className="bg-[#FCFCF9] dark:bg-zinc-950/70"
            />
          </div>

          {/* Row 4: Attributed Zero-PII ?seats= Bridges (zero client counts in outbound links) */}
          <div className="mt-[16px] flex flex-col gap-[10px] border-t border-black/[0.06] pt-[14px] dark:border-white/10">
            <p className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
              Carry your modeled staff seat count straight into the isolated client view, full stack
              ROI worksheet, seat estimator, rollout timeline, or readiness inspector:
            </p>
            <div className="grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-3">
              <Link
                to="/use-cases/agency-client-portal"
                hash="portal-preview"
                search={portalPreviewSearch}
                className={bridgeLinkClass}
              >
                <Eye className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Inspect the isolated /portal preview</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className={bridgeLinkClass}
              >
                <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Calculate full stack ROI</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/pricing"
                hash="plan-estimator"
                search={pricingEstimatorSearch}
                className={bridgeLinkClass}
              >
                <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Estimate seats on Pricing</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/for-agencies"
                hash="onboarding-timeline"
                search={forAgenciesTimelineSearch}
                className={bridgeLinkClass}
              >
                <CalendarRange className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Day 1–7 Rollout Timeline</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/docs"
                hash="migration-checklist"
                search={docsChecklistSearch}
                className={bridgeLinkClass}
              >
                <ClipboardCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>Launch Readiness Checklist</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/security"
                hash="security-inspector"
                search={securityInspectorSearch}
                className={bridgeLinkClass}
              >
                <ShieldCheck className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>SSRF &amp; Tenant Inspector</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        {/* Dedicated polite status region — empty on SSR, populated strictly on preset/stakeholder interactions */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
