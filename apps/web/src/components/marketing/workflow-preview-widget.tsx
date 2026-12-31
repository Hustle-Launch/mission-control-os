import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Building2,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { MarkdownExportPanel } from "@/components/marketing/markdown-export-panel";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import { recommendAgencyPlan } from "@/lib/plan-estimator";
import {
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildUseCaseDetailBridgeSearches,
  buildWorkflowBriefShareUrl,
  formatWorkflowPreviewMarkdown,
  normalizeUseCaseDetailSeatsQuery,
  type WorkflowPreviewExportId,
} from "@/lib/workflow-preview-export";
import {
  buildAuditReportsCsv,
  CRM_INBOX_CHANNELS,
  CRM_PIPELINE_STAGES,
  CRM_PREVIEW_TAB_SPECS,
  CRM_PREVIEW_TABS,
  CRM_TASK_LENSES,
  doesSocialPostMatchHorizon,
  doesTaskMatchLens,
  getAgencyPipelineStageCounts,
  PREVIEW_AUDIT_REPORTS,
  PREVIEW_CLIENT_THREADS,
  resolveAgencyDeals,
  resolveClientPreviewTasks,
  resolveSocialPreviewPosts,
  resolveWorkflowPreviewPlan,
  SOCIAL_LOOKAHEAD_WEEKS,
  SOCIAL_PREVIEW_TAB_SPECS,
  SOCIAL_PREVIEW_TABS,
  WORKFLOW_PREVIEW_PLAN_OPTIONS,
  WORKFLOW_SAMPLE_CLIENT,
  type CrmPreviewTabId,
  type CrmTaskLensId,
  type SocialLookaheadWeeks,
  type SocialPreviewTabId,
} from "@/lib/workflow-previews";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

const LENS_LABELS: Record<CrmTaskLensId, string> = {
  all: "All (4)",
  crm_nurture: "CRM nurture",
  delivery: "Client PM",
};

const HORIZON_LABELS: Record<SocialLookaheadWeeks, string> = {
  1: "1 week",
  4: "4 weeks",
  12: "12 weeks",
};

function PreviewPlanCtaBar({
  auth,
  kind,
  chosenPlan,
  initialSeats,
  activePlan,
  hasActiveSubscription,
  attributionSource,
  workflowBriefMarkdown,
  textareaAriaLabel,
  shareInputAriaLabel,
  onPlanSelect,
}: {
  auth: MarketingAuthState;
  kind: Extract<WorkflowPreviewExportId, "crm-preview" | "social-preview">;
  chosenPlan: PlanId;
  initialSeats: number | null;
  activePlan: PlanId | null;
  hasActiveSubscription: boolean;
  attributionSource: PlanAttributionSource;
  workflowBriefMarkdown: string;
  textareaAriaLabel: string;
  shareInputAriaLabel: string;
  onPlanSelect: (planId: PlanId) => void;
}) {
  const selectedPlanSpec = PLANS[chosenPlan];
  const { ctaSearch, pricingEstimatorSearch, compareRoiSearch, forwardedSeats } =
    buildUseCaseDetailBridgeSearches({
      kind,
      planId: chosenPlan,
      src: attributionSource,
      seats: initialSeats,
    });
  const briefShareUrl = useMemo(
    () =>
      buildWorkflowBriefShareUrl({
        kind,
        plan: chosenPlan,
        seats: forwardedSeats,
        src: attributionSource,
      }),
    [kind, chosenPlan, forwardedSeats, attributionSource],
  );

  function resolveCtaLabel(planId: PlanId): string {
    const plan = PLANS[planId];
    const isPlanCurrent = auth.isReadySignedIn && activePlan === planId;
    if (isPlanCurrent) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${plan.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) {
      return `Switch to ${plan.label} in Billing`;
    }
    if (auth.isReadySignedIn) return `Activate ${plan.label} in Billing`;
    return `Start with ${plan.label} — $${plan.priceMonthly}/mo`;
  }

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:gap-[8px] sm:px-[20px] sm:text-[14px] md:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:gap-[8px] sm:px-[20px] sm:text-[14px] md:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {WORKFLOW_PREVIEW_PLAN_OPTIONS.map((plan) => {
          const isSelected = chosenPlan === plan.id;
          return (
            <span
              key={plan.id}
              aria-hidden={!isSelected ? "true" : undefined}
              className={`col-start-1 row-start-1 ${
                isSelected ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              {resolveCtaLabel(plan.id)}
            </span>
          );
        })}
      </span>
      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
    </>
  );

  return (
    <div className="mt-[16px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
      <div className="flex flex-col gap-[12px] lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
            Flat agency tiers · every module included ($0 portal users)
          </p>
          <div className="mt-[4px] grid min-w-0 grid-cols-1">
            {WORKFLOW_PREVIEW_PLAN_OPTIONS.map((plan) => {
              const isSelected = chosenPlan === plan.id;
              return (
                <p
                  key={plan.id}
                  aria-hidden={!isSelected ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white ${
                    isSelected ? "visible" : "invisible pointer-events-none select-none"
                  }`}
                >
                  {plan.label}: ${plan.priceMonthly}/mo for up to {plan.seats} agency staff seats
                </p>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="Choose a Mission Control OS plan tier"
          className="grid grid-cols-1 gap-[8px] sm:grid-cols-3"
        >
          {WORKFLOW_PREVIEW_PLAN_OPTIONS.map((plan) => {
            const isTierSelected = chosenPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                aria-pressed={isTierSelected}
                onClick={() => onPlanSelect(plan.id)}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[12px] py-[8px] text-center text-[12px] font-semibold tabular-nums transition ${
                  isTierSelected
                    ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                    : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                }`}
              >
                {plan.label} · ${plan.priceMonthly}/mo
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-[14px] space-y-[10px]">
        <div className="flex w-full flex-col gap-[10px] md:flex-row md:flex-wrap md:items-center">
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

          <Link
            to="/pricing"
            hash="plan-estimator"
            search={pricingEstimatorSearch}
            className={secondaryCtaClass}
          >
            Compare {selectedPlanSpec.label} on Pricing{" "}
            <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex flex-col items-start gap-[6px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <Link
            to="/compare"
            hash="roi-worksheet"
            search={compareRoiSearch}
            className="inline-flex min-h-[44px] max-w-full items-center gap-[6px] px-0 text-left text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] sm:leading-[20px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
          >
            <Calculator className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
            <span>Benchmark your stack ROI</span>
            <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
          </Link>

          <p className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
            No credit card required to explore your agency workspace and Self Client setup.
          </p>
        </div>

        <MarkdownExportPanel
          markdown={workflowBriefMarkdown}
          copyButtonLabel="Copy workflow brief"
          copiedButtonLabel="Copied brief"
          copyAriaLabel="Copy workflow brief — Markdown"
          copiedAriaLabel="Copied brief — Markdown"
          textareaAriaLabel={textareaAriaLabel}
          copiedAnnouncement="Copied partner-ready Markdown workflow brief to clipboard."
          manualAnnouncement="Clipboard unavailable. Partner-ready Markdown workflow brief preview opened below for manual copy."
          shareLink={{
            url: briefShareUrl,
            buttonLabel: "Copy workflow brief link",
            copiedButtonLabel: "Copied workflow brief link",
            copyAriaLabel: "Copy workflow brief link",
            copiedAriaLabel: "Copied workflow brief link to clipboard",
            copiedHeaderText: "Copied brief link",
            inputAriaLabel: shareInputAriaLabel,
            copiedAnnouncement: "Copied shareable workflow brief link to clipboard.",
            manualAnnouncement:
              "Clipboard unavailable. Shareable workflow brief URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
            helperText:
              "Brief links share only allowlisted tier and optional staff seat count — zero PII.",
            manualHelpText:
              "Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical workflow brief URL, or press Esc to hide.",
            layout: "wide",
          }}
        />
      </div>
    </div>
  );
}

/**
 * Interactive pure-client Dual Agency & Client CRM preview widget (`#crm-preview`).
 */
export function DualCrmPreviewWidget({
  auth,
  selectedPlan = null,
  initialSeats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "use_case_crm_preview",
  incomingAttributionSource = null,
  genericHubSource = null,
  className = "",
}: {
  auth: MarketingAuthState;
  selectedPlan?: PlanId | null;
  initialSeats?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  className?: string;
}) {
  const baseId = useId();
  const safeInitialSeats = normalizeUseCaseDetailSeatsQuery(initialSeats);
  const [activeTab, setActiveTab] = useState<CrmPreviewTabId>("agency_crm");
  const [wonConverted, setWonConverted] = useState(false);
  const [taskLens, setTaskLens] = useState<CrmTaskLensId>("all");
  const [taskPromoted, setTaskPromoted] = useState(false);
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : resolveWorkflowPreviewPlan(selectedPlan),
  );
  const prevSelectedPlanRef = useRef<PlanId | null>(selectedPlan);
  const prevInitialSeatsRef = useRef<number | null>(safeInitialSeats);
  const [liveStatus, setLiveStatus] = useState("");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (
      selectedPlan !== prevSelectedPlanRef.current ||
      safeInitialSeats !== prevInitialSeatsRef.current
    ) {
      prevSelectedPlanRef.current = selectedPlan;
      prevInitialSeatsRef.current = safeInitialSeats;
      setChosenPlan(
        safeInitialSeats !== null
          ? recommendAgencyPlan(safeInitialSeats).planId
          : resolveWorkflowPreviewPlan(selectedPlan),
      );
    }
  }, [selectedPlan, safeInitialSeats]);

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );
  const { forwardedSeats } = buildUseCaseDetailBridgeSearches({
    kind: "crm-preview",
    planId: chosenPlan,
    src: effectiveAttributionSource,
    seats: safeInitialSeats,
  });

  const agencyDeals = useMemo(() => resolveAgencyDeals(wonConverted), [wonConverted]);
  const stageCounts = useMemo(() => getAgencyPipelineStageCounts(wonConverted), [wonConverted]);
  const clientTasks = useMemo(() => resolveClientPreviewTasks(taskPromoted), [taskPromoted]);
  const matchingTaskCount = useMemo(
    () => clientTasks.filter((t) => doesTaskMatchLens(t, taskLens)).length,
    [clientTasks, taskLens],
  );
  const workflowBriefMarkdown = useMemo(
    () =>
      formatWorkflowPreviewMarkdown({
        kind: "crm-preview",
        activeTab,
        wonConverted,
        taskLens,
        taskPromoted,
        planId: chosenPlan,
        seats: forwardedSeats,
      }),
    [activeTab, wonConverted, taskLens, taskPromoted, chosenPlan, forwardedSeats],
  );

  function focusTabAt(nextIndex: number) {
    const safeIndex = (nextIndex + CRM_PREVIEW_TABS.length) % CRM_PREVIEW_TABS.length;
    const nextTab = CRM_PREVIEW_TABS[safeIndex]!;
    setActiveTab(nextTab);
    tabRefs.current[safeIndex]?.focus();
  }

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusTabAt(currentIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusTabAt(currentIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusTabAt(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusTabAt(CRM_PREVIEW_TABS.length - 1);
    }
  }

  function handleToggleWon() {
    const next = !wonConverted;
    setWonConverted(next);
    setLiveStatus(
      next
        ? "Cedar Peak Plumbing marked won: created isolated Client workspace and Client CRM partition."
        : "Reset Cedar Peak Plumbing back to negotiation stage in Agency CRM.",
    );
  }

  function handleLensSelect(nextLens: CrmTaskLensId) {
    setTaskLens(nextLens);
    const count = clientTasks.filter((t) => doesTaskMatchLens(t, nextLens)).length;
    setLiveStatus(
      `Task lens ${LENS_LABELS[nextLens]} selected: highlighting ${count} of ${clientTasks.length} tasks.`,
    );
  }

  function handleTogglePromote() {
    const next = !taskPromoted;
    setTaskPromoted(next);
    const updatedTasks = resolveClientPreviewTasks(next);
    const count = updatedTasks.filter((t) => doesTaskMatchLens(t, taskLens)).length;
    setLiveStatus(
      next
        ? `Promoted nurture task into ${WORKFLOW_SAMPLE_CLIENT.projectName} (Client PM delivery). ${count} of ${updatedTasks.length} tasks match ${LENS_LABELS[taskLens]}.`
        : `Restored sample task to CRM nurture. ${count} of ${updatedTasks.length} tasks match ${LENS_LABELS[taskLens]}.`,
    );
  }

  function handlePlanSelect(planId: PlanId) {
    setChosenPlan(planId);
    const plan = PLANS[planId];
    setLiveStatus(
      `Selected ${plan.label} ($${plan.priceMonthly} per month, up to ${plan.seats} staff seats plus unlimited Client Portal users).`,
    );
  }

  return (
    <section
      id="crm-preview"
      aria-labelledby={`${baseId}-crm-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[40px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive product preview · fictional RFC-2606 sample data
          </p>
          <h2
            id={`${baseId}-crm-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Switch between partitioned Agency CRM &amp; Client CRM workspaces
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Toggle workspaces below to inspect how agency prospects stay separated from per-client
            inboxes, convert a won agency deal into a Client workspace, and filter delivery tasks —
            zero login or card required.
          </p>
        </div>

        <div className="mt-[24px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* Context bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px] border-b border-black/[0.06] pb-[12px] dark:border-white/10">
            <div className="min-w-0">
              <p className="flex items-center gap-[6px] text-[13px] font-semibold text-zinc-900 dark:text-white">
                <Building2 className="h-[16px] w-[16px] shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <span>
                  {WORKFLOW_SAMPLE_CLIENT.agencyName} ↔ {WORKFLOW_SAMPLE_CLIENT.clientName}
                </span>
              </p>
              <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                Strict Convex workspaceId isolation · 5-stage pipeline · 5-channel inbox
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-emerald-50 px-[12px] py-[4px] text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
              <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Interactive sample · zero network calls</span>
            </span>
          </div>

          {/* 2-tab WAI-ARIA tablist */}
          <div
            role="tablist"
            aria-label="Dual CRM workspace views"
            className="mt-[14px] grid grid-cols-2 gap-[6px]"
          >
            {CRM_PREVIEW_TAB_SPECS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-crm-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-crm-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border px-[10px] py-[8px] text-center text-[13px] font-semibold leading-tight transition ${
                    isSelected
                      ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                      : "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  }`}
                >
                  <span>{tab.tabLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Zero-CLS CSS Grid overlap stack */}
          <div className="mt-[14px] grid min-w-0 grid-cols-1">
            {/* TAB 1: Agency CRM */}
            <div
              id={`${baseId}-crm-panel-agency_crm`}
              role="tabpanel"
              aria-labelledby={`${baseId}-crm-tab-agency_crm`}
              tabIndex={activeTab === "agency_crm" ? 0 : undefined}
              inert={activeTab !== "agency_crm"}
              aria-hidden={activeTab !== "agency_crm" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "agency_crm"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                  {CRM_PREVIEW_TAB_SPECS[0]!.panelHeading}
                </h3>
                <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                  {CRM_PREVIEW_TAB_SPECS[0]!.panelSummary}
                </p>
              </div>

              {/* 5-stage pipeline indicator (flex-wrap safe at 375px) */}
              <ul
                aria-label="5-stage agency pipeline counts"
                className="mt-[12px] flex flex-wrap gap-[6px]"
              >
                {CRM_PIPELINE_STAGES.map((stage) => {
                  const count = stageCounts[stage];
                  const isWonHighlight = stage === "won" && wonConverted;
                  return (
                    <li
                      key={stage}
                      className={`inline-flex items-center gap-[6px] rounded-full border px-[10px] py-[4px] text-[11px] font-semibold capitalize tabular-nums ${
                        isWonHighlight
                          ? "border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200"
                          : "border-black/10 bg-white text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300"
                      }`}
                    >
                      <span>{stage}</span>
                      <span className="rounded-full bg-black/[0.06] px-[6px] py-[1px] text-[11px] text-zinc-900 dark:bg-white/10 dark:text-white">
                        {count}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {/* 2-state CSS Grid overlap banner for 1-step Won-Deal -> Client conversion (0.0px CLS) */}
              <div className="mt-[12px] grid min-w-0 grid-cols-1">
                <div
                  aria-hidden={wonConverted ? "true" : undefined}
                  className={`col-start-1 row-start-1 flex min-w-0 flex-col gap-[8px] rounded-xl border border-black/[0.08] bg-white p-[10px] sm:flex-row sm:items-center sm:justify-between sm:p-[12px] dark:border-white/10 dark:bg-zinc-900 ${
                    !wonConverted
                      ? "visible opacity-100"
                      : "invisible pointer-events-none select-none opacity-0"
                  }`}
                >
                  <p className="text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                    Try the 1-step handoff: move{" "}
                    <strong className="text-zinc-900 dark:text-white">Cedar Peak Plumbing</strong>{" "}
                    from <code className="text-[11px]">negotiation</code> to{" "}
                    <code className="text-[11px]">won</code> to auto-provision its isolated Client
                    CRM.
                  </p>
                </div>
                <div
                  aria-hidden={!wonConverted ? "true" : undefined}
                  className={`col-start-1 row-start-1 flex min-w-0 flex-col gap-[8px] rounded-xl border border-emerald-400 bg-emerald-50/80 p-[10px] sm:flex-row sm:items-center sm:justify-between sm:p-[12px] dark:border-emerald-600 dark:bg-emerald-950/60 ${
                    wonConverted
                      ? "visible opacity-100"
                      : "invisible pointer-events-none select-none opacity-0"
                  }`}
                >
                  <p className="flex items-start gap-[6px] text-[12px] leading-[18px] text-emerald-900 dark:text-emerald-100">
                    <CheckCircle2
                      className="mt-[2px] h-[16px] w-[16px] shrink-0 text-emerald-700 dark:text-emerald-300"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>Client workspace created:</strong> Cedar Peak Plumbing now has an
                      isolated <code className="text-[11px]">clients</code> record +{" "}
                      <code className="text-[11px]">crmWorkspaces (kind: &quot;client&quot;)</code>{" "}
                      ready for crawls and projects.
                    </span>
                  </p>
                </div>
              </div>

              {/* 3 fixed Agency CRM deal cards */}
              <ul className="mt-[12px] space-y-[8px]" aria-label="Sample Agency CRM deals">
                {agencyDeals.map((deal) => {
                  const isWon = deal.stage === "won";
                  return (
                    <li
                      key={deal.id}
                      className={`min-w-0 rounded-xl border p-[10px] transition sm:p-[12px] ${
                        isWon
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-zinc-900 dark:text-white">
                            {deal.name}
                          </p>
                          <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                            {deal.scopeLabel}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-[6px]">
                          <span className="inline-flex min-w-[76px] justify-center whitespace-nowrap rounded-full bg-zinc-100 px-[8px] py-[2px] text-[11px] font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                            {deal.channel}
                          </span>
                          <span
                            className={`inline-flex min-w-[96px] justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold ring-1 ${
                              isWon
                                ? "bg-emerald-700 text-white ring-emerald-700 dark:bg-emerald-400 dark:text-zinc-950 dark:ring-emerald-400"
                                : "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                            }`}
                          >
                            {deal.stage}
                          </span>
                        </div>
                      </div>
                      <div className="mt-[8px] flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                        <p className="min-w-0 break-all font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                          {deal.contactEmail} · {deal.domain}
                        </p>
                        {deal.convertible ? (
                          <button
                            type="button"
                            onClick={handleToggleWon}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-zinc-900 bg-zinc-900 px-[14px] text-[12px] font-semibold text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:hover:bg-sky-300 dark:focus-visible:outline-white"
                          >
                            <span className="grid">
                              <span
                                aria-hidden={wonConverted ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  !wonConverted ? "visible" : "invisible"
                                }`}
                              >
                                Mark Won → Create Client
                              </span>
                              <span
                                aria-hidden={!wonConverted ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  wonConverted ? "visible" : "invisible"
                                }`}
                              >
                                Reset sample deal
                              </span>
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* 5-channel inbox tag strip */}
              <div className="mt-[12px] flex flex-wrap items-center gap-[6px]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  Supported inbox channels:
                </span>
                {CRM_INBOX_CHANNELS.map((ch) => (
                  <code
                    key={ch}
                    className="rounded-md border border-black/[0.08] bg-white px-[8px] py-[2px] text-[11px] font-medium text-zinc-800 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    {ch}
                  </code>
                ))}
              </div>
            </div>

            {/* TAB 2: Client CRM */}
            <div
              id={`${baseId}-crm-panel-client_crm`}
              role="tabpanel"
              aria-labelledby={`${baseId}-crm-tab-client_crm`}
              tabIndex={activeTab === "client_crm" ? 0 : undefined}
              inert={activeTab !== "client_crm"}
              aria-hidden={activeTab !== "client_crm" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "client_crm"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    {CRM_PREVIEW_TAB_SPECS[1]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {CRM_PREVIEW_TAB_SPECS[1]!.panelSummary}
                  </p>
                </div>
                <p className="shrink-0 text-[12px] font-semibold tabular-nums text-sky-800 dark:text-sky-300">
                  {matchingTaskCount} of {clientTasks.length} matching
                </p>
              </div>

              {/* Task lens filter buttons matching /app/tasks */}
              <div
                role="group"
                aria-label="Filter client tasks by lens"
                className="mt-[12px] flex flex-wrap gap-[6px]"
              >
                {CRM_TASK_LENSES.map((lensId) => {
                  const isActiveLens = taskLens === lensId;
                  return (
                    <button
                      key={lensId}
                      type="button"
                      aria-pressed={isActiveLens}
                      onClick={() => handleLensSelect(lensId)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold transition ${
                        isActiveLens
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {LENS_LABELS[lensId]}
                    </button>
                  );
                })}
              </div>

              {/* 4 fixed mounted client tasks (full contrast always, emerald match highlight) */}
              <ul className="mt-[12px] space-y-[8px]" aria-label="Sample Client CRM and delivery tasks">
                {clientTasks.map((task) => {
                  const isMatch = doesTaskMatchLens(task, taskLens);
                  const isHighlighted = taskLens !== "all" && isMatch;
                  return (
                    <li
                      key={task.id}
                      className={`min-w-0 rounded-xl border p-[10px] transition sm:p-[12px] ${
                        isHighlighted
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-zinc-900 dark:text-white">
                            {task.title}
                          </p>
                          <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                            {task.projectLabel}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-[6px]">
                          <span
                            className={`inline-flex min-w-[96px] justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold ring-1 ${
                              task.flag === "delivery"
                                ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                                : "bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700"
                            }`}
                          >
                            {task.flag}
                          </span>
                          <span
                            className={`inline-flex min-w-[96px] justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold ${
                              isHighlighted
                                ? "bg-emerald-700 text-white dark:bg-emerald-400 dark:text-zinc-950"
                                : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {task.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>

                      {task.promotable ? (
                        <div className="mt-[8px] flex flex-wrap items-center justify-between gap-[8px]">
                          <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            Runs <code className="text-[11px]">tasks.promoteToProject</code> into{" "}
                            {WORKFLOW_SAMPLE_CLIENT.projectName}
                          </span>
                          <button
                            type="button"
                            onClick={handleTogglePromote}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-black/15 bg-[#FCFCF9] px-[14px] text-[12px] font-semibold text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                          >
                            <span className="grid">
                              <span
                                aria-hidden={taskPromoted ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  !taskPromoted ? "visible" : "invisible"
                                }`}
                              >
                                Promote nurture → Project
                              </span>
                              <span
                                aria-hidden={!taskPromoted ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  taskPromoted ? "visible" : "invisible"
                                }`}
                              >
                                Restore to nurture
                              </span>
                            </span>
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {/* Isolated client inbox threads */}
              <div className="mt-[12px] grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                {PREVIEW_CLIENT_THREADS.map((thread) => (
                  <div
                    key={thread.id}
                    className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-[6px]">
                      <span className="text-[12px] font-semibold text-zinc-900 dark:text-white">
                        {thread.subject}
                      </span>
                      <code className="rounded bg-zinc-100 px-[6px] py-[2px] text-[11px] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {thread.direction} · {thread.channel}
                      </code>
                    </div>
                    <p className="mt-[4px] break-all font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                      {thread.contactEmail}
                    </p>
                    <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                      {thread.snippet}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <PreviewPlanCtaBar
            auth={auth}
            kind="crm-preview"
            chosenPlan={chosenPlan}
            initialSeats={safeInitialSeats}
            activePlan={activePlan}
            hasActiveSubscription={hasActiveSubscription}
            attributionSource={effectiveAttributionSource}
            workflowBriefMarkdown={workflowBriefMarkdown}
            textareaAriaLabel="Partner-ready Dual Agency and Client CRM workflow Markdown brief"
            shareInputAriaLabel="Shareable Dual Agency and Client CRM workflow brief URL — press Command+C or Control+C to copy, Escape to hide"
            onPlanSelect={handlePlanSelect}
          />
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
      </div>
    </section>
  );
}

/**
 * Interactive pure-client Social Approvals & Audit Reporting preview widget (`#social-preview`).
 */
export function SocialReportingPreviewWidget({
  auth,
  selectedPlan = null,
  initialSeats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "use_case_social_preview",
  incomingAttributionSource = null,
  genericHubSource = null,
  className = "",
}: {
  auth: MarketingAuthState;
  selectedPlan?: PlanId | null;
  initialSeats?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  className?: string;
}) {
  const baseId = useId();
  const safeInitialSeats = normalizeUseCaseDetailSeatsQuery(initialSeats);
  const [activeTab, setActiveTab] = useState<SocialPreviewTabId>("social_calendar");
  const [horizonWeeks, setHorizonWeeks] = useState<SocialLookaheadWeeks>(4);
  const [disapprovedToggle, setDisapprovedToggle] = useState(false);
  const [recycledToggle, setRecycledToggle] = useState(false);
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : resolveWorkflowPreviewPlan(selectedPlan),
  );
  const prevSelectedPlanRef = useRef<PlanId | null>(selectedPlan);
  const prevInitialSeatsRef = useRef<number | null>(safeInitialSeats);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (
      selectedPlan !== prevSelectedPlanRef.current ||
      safeInitialSeats !== prevInitialSeatsRef.current
    ) {
      prevSelectedPlanRef.current = selectedPlan;
      prevInitialSeatsRef.current = safeInitialSeats;
      setChosenPlan(
        safeInitialSeats !== null
          ? recommendAgencyPlan(safeInitialSeats).planId
          : resolveWorkflowPreviewPlan(selectedPlan),
      );
    }
  }, [selectedPlan, safeInitialSeats]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );
  const { forwardedSeats } = buildUseCaseDetailBridgeSearches({
    kind: "social-preview",
    planId: chosenPlan,
    src: effectiveAttributionSource,
    seats: safeInitialSeats,
  });

  const posts = useMemo(
    () => resolveSocialPreviewPosts({ disapprovedToggle, recycledToggle }),
    [disapprovedToggle, recycledToggle],
  );
  const visibleHorizonCount = useMemo(
    () => posts.filter((p) => doesSocialPostMatchHorizon(p, horizonWeeks)).length,
    [posts, horizonWeeks],
  );
  const csvText = useMemo(() => buildAuditReportsCsv(), []);
  const workflowBriefMarkdown = useMemo(
    () =>
      formatWorkflowPreviewMarkdown({
        kind: "social-preview",
        activeTab,
        horizonWeeks,
        disapprovedToggle,
        recycledToggle,
        planId: chosenPlan,
        seats: forwardedSeats,
      }),
    [activeTab, horizonWeeks, disapprovedToggle, recycledToggle, chosenPlan, forwardedSeats],
  );

  function focusTabAt(nextIndex: number) {
    const safeIndex = (nextIndex + SOCIAL_PREVIEW_TABS.length) % SOCIAL_PREVIEW_TABS.length;
    const nextTab = SOCIAL_PREVIEW_TABS[safeIndex]!;
    setActiveTab(nextTab);
    tabRefs.current[safeIndex]?.focus();
  }

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusTabAt(currentIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusTabAt(currentIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusTabAt(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusTabAt(SOCIAL_PREVIEW_TABS.length - 1);
    }
  }

  function handleHorizonSelect(weeks: SocialLookaheadWeeks) {
    setHorizonWeeks(weeks);
    const count = posts.filter((p) => doesSocialPostMatchHorizon(p, weeks)).length;
    setLiveStatus(
      `Look-ahead window set to ${HORIZON_LABELS[weeks]}: highlighting ${count} of ${posts.length} scheduled posts.`,
    );
  }

  function handleToggleDisapprove() {
    const next = !disapprovedToggle;
    setDisapprovedToggle(next);
    setLiveStatus(
      next
        ? "Google Business Profile post marked disapproved with edit note."
        : "Google Business Profile post re-approved in the look-ahead calendar.",
    );
  }

  function handleToggleRecycle() {
    const next = !recycledToggle;
    setRecycledToggle(next);
    setLiveStatus(
      next
        ? "Instagram educational post queued for +14 day recycle as approved."
        : "Cleared sample +14 day recycle indicator.",
    );
  }

  function handlePlanSelect(planId: PlanId) {
    setChosenPlan(planId);
    const plan = PLANS[planId];
    setLiveStatus(
      `Selected ${plan.label} ($${plan.priceMonthly} per month, up to ${plan.seats} staff seats plus unlimited Client Portal users).`,
    );
  }

  async function handleCopyCsv() {
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(csvText);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!mountedRef.current) return;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    if (copied) {
      setCopiedCsv(true);
      setLiveStatus("Copied fictional RFC-2606 audit-reports.csv preview to clipboard.");
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopiedCsv(false);
          setLiveStatus("");
        }
      }, 2200);
    } else {
      setCopiedCsv(false);
      setLiveStatus("Sample CSV preview is ready below to select and copy manually.");
    }
  }

  return (
    <section
      id="social-preview"
      aria-labelledby={`${baseId}-social-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[40px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive product preview · fictional RFC-2606 sample data
          </p>
          <h2
            id={`${baseId}-social-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Preview the Social Approval Calendar &amp; Saved Audit Snapshots
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Inspect how{" "}
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {WORKFLOW_SAMPLE_CLIENT.clientName}
            </span>{" "}
            manages 1–12 week internal social approvals and immutable CSV-exportable{" "}
            <code className="text-[12px]">/app/reports</code> snapshots — zero login or card
            required.
          </p>
        </div>

        <div className="mt-[24px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* Context bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px] border-b border-black/[0.06] pb-[12px] dark:border-white/10">
            <div className="min-w-0">
              <p className="flex items-center gap-[6px] text-[13px] font-semibold text-zinc-900 dark:text-white">
                <CalendarClock
                  className="h-[16px] w-[16px] shrink-0 text-sky-700 dark:text-sky-400"
                  aria-hidden="true"
                />
                <span>{WORKFLOW_SAMPLE_CLIENT.clientName} · Social &amp; Audit History</span>
              </p>
              <p className="mt-[2px] break-all text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                {WORKFLOW_SAMPLE_CLIENT.origin} · Internal approval calendar + RFC-4180 CSV export
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-emerald-50 px-[12px] py-[4px] text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
              <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Interactive sample · zero network calls</span>
            </span>
          </div>

          {/* 2-tab WAI-ARIA tablist */}
          <div
            role="tablist"
            aria-label="Social approvals and audit reporting preview views"
            className="mt-[14px] grid grid-cols-2 gap-[6px]"
          >
            {SOCIAL_PREVIEW_TAB_SPECS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-social-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-social-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border px-[10px] py-[8px] text-center text-[13px] font-semibold leading-tight transition ${
                    isSelected
                      ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                      : "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  }`}
                >
                  <span>{tab.tabLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Zero-CLS CSS Grid overlap stack */}
          <div className="mt-[14px] grid min-w-0 grid-cols-1">
            {/* TAB 1: Social Approvals Calendar */}
            <div
              id={`${baseId}-social-panel-social_calendar`}
              role="tabpanel"
              aria-labelledby={`${baseId}-social-tab-social_calendar`}
              tabIndex={activeTab === "social_calendar" ? 0 : undefined}
              inert={activeTab !== "social_calendar"}
              aria-hidden={activeTab !== "social_calendar" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "social_calendar"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    {SOCIAL_PREVIEW_TAB_SPECS[0]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {SOCIAL_PREVIEW_TAB_SPECS[0]!.panelSummary}
                  </p>
                </div>
                <p className="shrink-0 text-[12px] font-semibold tabular-nums text-sky-800 dark:text-sky-300">
                  {visibleHorizonCount} of {posts.length} in {HORIZON_LABELS[horizonWeeks]}
                </p>
              </div>

              {/* Look-ahead window toggle (1–12 weeks) */}
              <div
                role="group"
                aria-label="Select look-ahead window in weeks"
                className="mt-[12px] flex flex-wrap gap-[6px]"
              >
                {SOCIAL_LOOKAHEAD_WEEKS.map((wks) => {
                  const isActiveWindow = horizonWeeks === wks;
                  return (
                    <button
                      key={wks}
                      type="button"
                      aria-pressed={isActiveWindow}
                      onClick={() => handleHorizonSelect(wks)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold tabular-nums transition ${
                        isActiveWindow
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {HORIZON_LABELS[wks]}
                    </button>
                  );
                })}
              </div>

              {/* 4 fixed mounted social calendar cards (0.0px CLS) */}
              <ul className="mt-[12px] space-y-[8px]" aria-label="Sample look-ahead social posts">
                {posts.map((post) => {
                  const inHorizon = doesSocialPostMatchHorizon(post, horizonWeeks);
                  return (
                    <li
                      key={post.id}
                      className={`min-w-0 rounded-xl border p-[10px] transition sm:p-[12px] ${
                        inHorizon
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                        <div className="flex min-w-0 flex-wrap items-center gap-[6px]">
                          <span className="text-[13px] font-semibold text-zinc-900 dark:text-white">
                            {post.channelLabel}
                          </span>
                          <code className="rounded bg-zinc-100 px-[6px] py-[2px] text-[11px] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                            {post.category}
                          </code>
                          <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            {post.scheduleLabel}
                          </span>
                        </div>
                        <span
                          className={`inline-flex min-w-[96px] justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold ring-1 ${
                            post.status === "disapproved"
                              ? "bg-rose-50 text-rose-800 ring-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-700"
                              : post.status === "published"
                                ? "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                                : "bg-emerald-700 text-white ring-emerald-700 dark:bg-emerald-400 dark:text-zinc-950 dark:ring-emerald-400"
                          }`}
                        >
                          {post.status}
                        </span>
                      </div>

                      <p className="mt-[6px] text-[12px] leading-[18px] text-zinc-800 dark:text-zinc-200">
                        {post.body}
                      </p>

                      {/* Fixed 2-state note/action footer on interactive cards -> 0.0px CLS */}
                      {post.interactiveApprove ? (
                        <div className="mt-[8px] flex flex-wrap items-center justify-between gap-[8px]">
                          <div className="grid min-w-0 flex-1">
                            <p
                              aria-hidden={disapprovedToggle ? "true" : undefined}
                              className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                                !disapprovedToggle ? "visible" : "invisible"
                              }`}
                            >
                              Default-approved on creation — stays approved unless disapproved.
                            </p>
                            <p
                              aria-hidden={!disapprovedToggle ? "true" : undefined}
                              className={`col-start-1 row-start-1 text-[11px] leading-[16px] font-medium text-rose-800 dark:text-rose-200 ${
                                disapprovedToggle ? "visible" : "invisible"
                              }`}
                            >
                              Notes: Disapproved in calendar — awaiting revised clinic hours copy.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleToggleDisapprove}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-black/15 bg-white px-[14px] text-[12px] font-semibold text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                          >
                            <span className="grid">
                              <span
                                aria-hidden={disapprovedToggle ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  !disapprovedToggle ? "visible" : "invisible"
                                }`}
                              >
                                Disapprove
                              </span>
                              <span
                                aria-hidden={!disapprovedToggle ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  disapprovedToggle ? "visible" : "invisible"
                                }`}
                              >
                                Re-approve
                              </span>
                            </span>
                          </button>
                        </div>
                      ) : post.interactiveRecycle ? (
                        <div className="mt-[8px] flex flex-wrap items-center justify-between gap-[8px]">
                          <div className="grid min-w-0 flex-1">
                            <p
                              aria-hidden={recycledToggle ? "true" : undefined}
                              className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                                !recycledToggle ? "visible" : "invisible"
                              }`}
                            >
                              Clone evergreen educational copy into a +14 day approved slot.
                            </p>
                            <p
                              aria-hidden={!recycledToggle ? "true" : undefined}
                              className={`col-start-1 row-start-1 text-[11px] leading-[16px] font-medium text-emerald-800 dark:text-emerald-200 ${
                                recycledToggle ? "visible" : "invisible"
                              }`}
                            >
                              Recycled +14d into Week 4 · approved slot queued.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleToggleRecycle}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[14px] text-[12px] font-semibold text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                          >
                            <RefreshCw className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                            <span className="grid">
                              <span
                                aria-hidden={recycledToggle ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  !recycledToggle ? "visible" : "invisible"
                                }`}
                              >
                                Recycle +14d
                              </span>
                              <span
                                aria-hidden={!recycledToggle ? "true" : undefined}
                                className={`col-start-1 row-start-1 ${
                                  recycledToggle ? "visible" : "invisible"
                                }`}
                              >
                                Clear +14d
                              </span>
                            </span>
                          </button>
                        </div>
                      ) : post.editNotes ? (
                        <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                          Notes: {post.editNotes}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* TAB 2: Saved Audit Snapshots & CSV Export */}
            <div
              id={`${baseId}-social-panel-audit_reports_csv`}
              role="tabpanel"
              aria-labelledby={`${baseId}-social-tab-audit_reports_csv`}
              tabIndex={activeTab === "audit_reports_csv" ? 0 : undefined}
              inert={activeTab !== "audit_reports_csv"}
              aria-hidden={activeTab !== "audit_reports_csv" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "audit_reports_csv"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                  {SOCIAL_PREVIEW_TAB_SPECS[1]!.panelHeading}
                </h3>
                <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                  {SOCIAL_PREVIEW_TAB_SPECS[1]!.panelSummary}
                </p>
              </div>

              {/* 3 Saved Snapshot Cards matching /app/reports */}
              <ul className="mt-[12px] space-y-[8px]" aria-label="Sample saved audit report snapshots">
                {PREVIEW_AUDIT_REPORTS.map((rep) => (
                  <li
                    key={rep.id}
                    className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] sm:p-[12px] dark:border-white/10 dark:bg-zinc-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-[6px]">
                      <p className="min-w-0 break-all text-[13px] font-semibold text-zinc-900 dark:text-white">
                        {rep.title}
                      </p>
                      <span className="inline-flex min-w-[96px] justify-center whitespace-nowrap rounded-full bg-zinc-100 px-[10px] py-[2px] text-[11px] font-semibold tabular-nums text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {rep.findings} findings
                      </span>
                    </div>
                    <div className="mt-[6px] flex flex-wrap gap-x-[12px] gap-y-[4px] text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                      <span>Broken: {rep.broken}</span>
                      <span>Missing alt: {rep.missingAlt}</span>
                      <span>Pages: {rep.pages}</span>
                      <span>Dup %: {rep.duplicatePercent}%</span>
                    </div>
                    <div className="mt-[6px] flex flex-wrap gap-[4px]">
                      {rep.topTypes.map((entry) => (
                        <code
                          key={entry.type}
                          className="rounded bg-zinc-100 px-[6px] py-[2px] text-[11px] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                        >
                          {entry.type}: {entry.count}
                        </code>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>

              {/* RFC-4180 CSV Export Preview */}
              <div className="mt-[12px] min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] sm:p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <p className="text-[12px] font-semibold text-zinc-900 dark:text-white">
                    audit-reports.csv (RFC-4180 preview)
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyCsv()}
                    className="inline-flex min-h-[44px] min-w-[168px] items-center justify-center gap-[6px] rounded-full border border-black/15 bg-[#FCFCF9] px-[14px] text-[12px] font-semibold text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    {copiedCsv ? (
                      <>
                        <Check
                          className="h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>Copied CSV</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy sample CSV</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-[8px] whitespace-pre-wrap break-all rounded-lg bg-zinc-950 p-[12px] font-mono text-[11px] leading-[18px] text-zinc-100">
                  <code>{csvText}</code>
                </pre>
              </div>
            </div>
          </div>

          <PreviewPlanCtaBar
            auth={auth}
            kind="social-preview"
            chosenPlan={chosenPlan}
            initialSeats={safeInitialSeats}
            activePlan={activePlan}
            hasActiveSubscription={hasActiveSubscription}
            attributionSource={effectiveAttributionSource}
            workflowBriefMarkdown={workflowBriefMarkdown}
            textareaAriaLabel="Partner-ready Social Approvals and Audit Reporting workflow Markdown brief"
            shareInputAriaLabel="Shareable Social Approvals and Audit Reporting workflow brief URL — press Command+C or Control+C to copy, Escape to hide"
            onPlanSelect={handlePlanSelect}
          />
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
      </div>
    </section>
  );
}
