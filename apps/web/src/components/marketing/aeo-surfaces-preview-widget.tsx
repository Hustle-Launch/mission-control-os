import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Search,
  ShieldCheck,
  Terminal,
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
  AEO_CRAWL_MODES,
  AEO_PREVIEW_TAB_SPECS,
  AEO_PREVIEW_TABS,
  AEO_SAMPLE_SITE,
  AEO_SIGNAL_CATEGORIES,
  COCKPIT_MODULES_LIST,
  COCKPIT_ROLE_PERMISSIONS,
  COMMAND_PALETTE_HINTS,
  doesAeoSignalMatchCategory,
  isPermissionAllowedForRole,
  MC_AGENT_SURFACE_SUBCOMMANDS,
  PORTAL_BOUNDARY_ROWS,
  PREVIEW_AEO_SIGNAL_ROWS,
  resolveAeoFixNextQueue,
  resolveAeoSurfacesPreviewPlan,
  SAMPLE_WEBHOOK_ENVELOPE_JSON,
  SAMPLE_WEBHOOK_TARGET,
  SURFACE_ROLE_LENSES,
  SURFACES_PLAN_OPTIONS,
  SURFACES_PREVIEW_TAB_SPECS,
  SURFACES_PREVIEW_TABS,
  WEBHOOK_GUARDRAILS,
  type AeoCrawlModeId,
  type AeoPreviewTabId,
  type AeoSignalCategoryId,
  type SurfaceRoleLensId,
  type SurfacesPreviewTabId,
} from "@/lib/aeo-surfaces-previews";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

const AEO_MODE_LABELS: Record<AeoCrawlModeId, string> = {
  http_only: "Raw HTTP (non-JS bots)",
  cwv: "Playwright Rendered + CWV",
};

const AEO_CATEGORY_LABELS: Record<AeoSignalCategoryId, string> = {
  all: "All (5)",
  entity: "Entity & Schema",
  semantics: "Headings & Copy",
  crawl_cwv: "Indexation & CWV",
};

const ROLE_LENS_LABELS: Record<SurfaceRoleLensId, string> = {
  admin: "Clerk Admin (org:admin)",
  member: "Clerk Member (org:member)",
};

function AeoSurfacesPlanCtaBar({
  auth,
  kind,
  chosenPlan,
  initialSeats,
  activePlan,
  hasActiveSubscription,
  attributionSource,
  secondaryTarget,
  workflowBriefMarkdown,
  textareaAriaLabel,
  shareInputAriaLabel,
  onPlanSelect,
}: {
  auth: MarketingAuthState;
  kind: Extract<WorkflowPreviewExportId, "aeo-preview" | "surfaces-preview">;
  chosenPlan: PlanId;
  initialSeats: number | null;
  activePlan: PlanId | null;
  hasActiveSubscription: boolean;
  attributionSource: PlanAttributionSource;
  secondaryTarget: "docs" | "security";
  workflowBriefMarkdown: string;
  textareaAriaLabel: string;
  shareInputAriaLabel: string;
  onPlanSelect: (planId: PlanId) => void;
}) {
  const selectedPlanSpec = PLANS[chosenPlan];
  const {
    ctaSearch,
    cliBuilderSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    securityInspectorSearch,
    forwardedSeats,
  } = buildUseCaseDetailBridgeSearches({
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
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full bg-zinc-900 px-[16px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:gap-[8px] sm:px-[20px] sm:text-[14px] md:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:gap-[8px] sm:px-[20px] sm:text-[14px] md:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {SURFACES_PLAN_OPTIONS.map((plan) => {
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
          <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
            Flat agency tiers · every module included ($0 portal users)
          </p>
          <div className="mt-[4px] grid min-w-0 grid-cols-1">
            {SURFACES_PLAN_OPTIONS.map((plan) => {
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
          {SURFACES_PLAN_OPTIONS.map((plan) => {
            const isTierSelected = chosenPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                aria-pressed={isTierSelected}
                onClick={() => onPlanSelect(plan.id)}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[12px] py-[8px] text-center text-[12px] font-semibold leading-[16px] tabular-nums transition ${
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

          {secondaryTarget === "docs" ? (
            <Link to="/docs" search={cliBuilderSearch} className={secondaryCtaClass}>
              Read Local Agent Quickstart{" "}
              <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/security"
              hash="security-inspector"
              search={securityInspectorSearch}
              className={secondaryCtaClass}
            >
              Inspect Security Architecture{" "}
              <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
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
            No credit card required to explore your agency workspace, Self Client, and browser
            sample audit demo.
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
 * Interactive pure-client AEO & AI-Search Audit preview widget (`#aeo-preview`).
 */
export function AeoAuditPreviewWidget({
  auth,
  selectedPlan = null,
  initialSeats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "use_case_aeo_preview",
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
  const [activeTab, setActiveTab] = useState<AeoPreviewTabId>("aeo_signals");
  const [crawlMode, setCrawlMode] = useState<AeoCrawlModeId>("cwv");
  const [category, setCategory] = useState<AeoSignalCategoryId>("all");
  const [taskPromoted, setTaskPromoted] = useState(false);
  const [schemaShared, setSchemaShared] = useState(false);
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : resolveAeoSurfacesPreviewPlan(selectedPlan),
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
          : resolveAeoSurfacesPreviewPlan(selectedPlan),
      );
    }
  }, [selectedPlan, safeInitialSeats]);

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );
  const { forwardedSeats } = buildUseCaseDetailBridgeSearches({
    kind: "aeo-preview",
    planId: chosenPlan,
    src: effectiveAttributionSource,
    seats: safeInitialSeats,
  });

  const matchingSignalsCount = useMemo(
    () => PREVIEW_AEO_SIGNAL_ROWS.filter((row) => doesAeoSignalMatchCategory(row, category)).length,
    [category],
  );
  const fixNextQueue = useMemo(
    () => resolveAeoFixNextQueue({ taskPromoted, schemaShared }),
    [taskPromoted, schemaShared],
  );
  const sharedPortalCount = useMemo(
    () => fixNextQueue.filter((item) => item.sharedToPortal).length,
    [fixNextQueue],
  );
  const workflowBriefMarkdown = useMemo(
    () =>
      formatWorkflowPreviewMarkdown({
        kind: "aeo-preview",
        activeTab,
        crawlMode,
        category,
        taskPromoted,
        schemaShared,
        planId: chosenPlan,
        seats: forwardedSeats,
      }),
    [activeTab, crawlMode, category, taskPromoted, schemaShared, chosenPlan, forwardedSeats],
  );

  function focusTabAt(nextIndex: number) {
    const safeIndex = (nextIndex + AEO_PREVIEW_TABS.length) % AEO_PREVIEW_TABS.length;
    const nextTab = AEO_PREVIEW_TABS[safeIndex]!;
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
      focusTabAt(AEO_PREVIEW_TABS.length - 1);
    }
  }

  function handleModeSelect(nextMode: AeoCrawlModeId) {
    setCrawlMode(nextMode);
    setLiveStatus(
      nextMode === "http_only"
        ? "Raw HTTP (http_only) mode selected: inspecting non-JS HTML extraction without Playwright CWV."
        : "Playwright Rendered + CWV (cwv) mode selected: inspecting rendered DOM and Core Web Vitals on origin plus up to 4 shallow pages.",
    );
  }

  function handleCategorySelect(nextCategory: AeoSignalCategoryId) {
    setCategory(nextCategory);
    const count = PREVIEW_AEO_SIGNAL_ROWS.filter((row) =>
      doesAeoSignalMatchCategory(row, nextCategory),
    ).length;
    setLiveStatus(
      `Category ${AEO_CATEGORY_LABELS[nextCategory]} selected: highlighting ${count} of ${PREVIEW_AEO_SIGNAL_ROWS.length} shipped AEO checks.`,
    );
  }

  function handleTogglePromoteTask() {
    const next = !taskPromoted;
    setTaskPromoted(next);
    setLiveStatus(
      next
        ? "Promoted canonical_off_origin representative finding to a delivery task in /app/tasks."
        : "Removed sample delivery task promotion for canonical_off_origin.",
    );
  }

  function handleToggleShareSchema() {
    const next = !schemaShared;
    setSchemaShared(next);
    const count = resolveAeoFixNextQueue({ taskPromoted, schemaShared: next }).filter(
      (item) => item.sharedToPortal,
    ).length;
    setLiveStatus(
      next
        ? `Shared missing_structured_data finding to /portal (${count} of ${fixNextQueue.length} clusters visible to client stakeholders at $0 extra).`
        : `Kept missing_structured_data agency-private (${count} of ${fixNextQueue.length} clusters visible in /portal).`,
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
      id="aeo-preview"
      aria-labelledby={`${baseId}-aeo-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[40px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive product preview · fictional RFC-2606 sample data
          </p>
          <h2
            id={`${baseId}-aeo-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Inspect shipped AEO crawl checks, raw HTTP vs. Playwright &amp; Fix Next
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Toggle crawl modes and Fix Next actions below to preview how local Rust{" "}
            <code className="text-[12px]">mc-agent</code> evaluates{" "}
            <code className="break-all text-[12px]">{AEO_SAMPLE_SITE.origin}</code> — strictly
            grounded in shipped <code className="text-[12px]">crawl.rs</code> checks, zero login
            required.
          </p>
        </div>

        <div className="mt-[24px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* Context bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px] border-b border-black/[0.06] pb-[12px] dark:border-white/10">
            <div className="min-w-0">
              <p className="flex items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                <Search className="h-[16px] w-[16px] shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <span>
                  {AEO_SAMPLE_SITE.clientName} · {AEO_SAMPLE_SITE.locationName}
                </span>
              </p>
              <p className="mt-[2px] break-all text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                {AEO_SAMPLE_SITE.origin} · {AEO_SAMPLE_SITE.pagesCrawled} pages ·{" "}
                <code className="text-[11px]">{AEO_SAMPLE_SITE.cliFlagHint}</code> · zero per-page fees
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-emerald-50 px-[12px] py-[4px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
              <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Interactive sample · zero network calls</span>
            </span>
          </div>

          {/* 2-tab WAI-ARIA tablist */}
          <div
            role="tablist"
            aria-label="AEO audit preview views"
            className="mt-[14px] grid grid-cols-2 gap-[6px]"
          >
            {AEO_PREVIEW_TAB_SPECS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-aeo-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-aeo-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border px-[10px] py-[8px] text-center text-[13px] font-semibold leading-[18px] transition ${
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
            {/* TAB 1: AEO Signals & Crawl Mode */}
            <div
              id={`${baseId}-aeo-panel-aeo_signals`}
              role="tabpanel"
              aria-labelledby={`${baseId}-aeo-tab-aeo_signals`}
              tabIndex={activeTab === "aeo_signals" ? 0 : undefined}
              inert={activeTab !== "aeo_signals"}
              aria-hidden={activeTab !== "aeo_signals" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "aeo_signals"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {AEO_PREVIEW_TAB_SPECS[0]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {AEO_PREVIEW_TAB_SPECS[0]!.panelSummary}
                  </p>
                </div>
                <p className="shrink-0 text-[12px] font-semibold leading-[18px] tabular-nums text-sky-800 dark:text-sky-300">
                  {matchingSignalsCount} of {PREVIEW_AEO_SIGNAL_ROWS.length} matching
                </p>
              </div>

              {/* Crawl Mode Toggle + Category Filter */}
              <div className="mt-[12px] flex flex-col gap-[10px] lg:flex-row lg:items-center lg:justify-between">
                <div
                  role="group"
                  aria-label="Choose mc-agent crawl mode"
                  className="grid grid-cols-1 gap-[6px] sm:grid-cols-2"
                >
                  {AEO_CRAWL_MODES.map((modeId) => {
                    const isActiveMode = crawlMode === modeId;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        aria-pressed={isActiveMode}
                        onClick={() => handleModeSelect(modeId)}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[12px] py-[8px] text-center text-[12px] font-semibold leading-[16px] transition ${
                          isActiveMode
                            ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                            : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                        }`}
                      >
                        {AEO_MODE_LABELS[modeId]}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Filter shipped AEO checks by category"
                  className="flex flex-wrap gap-[6px]"
                >
                  {AEO_SIGNAL_CATEGORIES.map((catId) => {
                    const isActiveCat = category === catId;
                    return (
                      <button
                        key={catId}
                        type="button"
                        aria-pressed={isActiveCat}
                        onClick={() => handleCategorySelect(catId)}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold leading-[16px] transition ${
                          isActiveCat
                            ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                            : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                        }`}
                      >
                        {AEO_CATEGORY_LABELS[catId]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2-state CSS Grid overlap mode banner (0.0px CLS) */}
              <div className="mt-[10px] grid min-w-0 grid-cols-1">
                <div
                  aria-hidden={crawlMode !== "http_only" ? "true" : undefined}
                  className={`col-start-1 row-start-1 min-w-0 rounded-xl border border-amber-300 bg-amber-50/70 p-[10px] dark:border-amber-700 dark:bg-amber-950/40 ${
                    crawlMode === "http_only"
                      ? "visible opacity-100"
                      : "invisible pointer-events-none select-none opacity-0"
                  }`}
                >
                  <p className="text-[12px] leading-[18px] text-amber-950 dark:text-amber-100">
                    <strong>Mode: http_only</strong> — parses raw HTTP responses matching non-JS
                    retrieval bots. Runs every HTML/schema/meta/static heuristic without local
                    Playwright CWV.
                  </p>
                </div>
                <div
                  aria-hidden={crawlMode !== "cwv" ? "true" : undefined}
                  className={`col-start-1 row-start-1 min-w-0 rounded-xl border border-sky-300 bg-sky-50/70 p-[10px] dark:border-sky-700 dark:bg-sky-950/40 ${
                    crawlMode === "cwv"
                      ? "visible opacity-100"
                      : "invisible pointer-events-none select-none opacity-0"
                  }`}
                >
                  <p className="text-[12px] leading-[18px] text-sky-950 dark:text-sky-100">
                    <strong>Mode: cwv (Playwright + auto HTTP fallback)</strong> — renders pages in
                    local Chromium and samples LCP, CLS, FCP, and TTFB on the origin plus up to 4
                    shallow pages.
                  </p>
                </div>
              </div>

              {/* 5 permanently mounted AEO signal rows (0.0px CLS across mode & filter toggles) */}
              <ul className="mt-[10px] space-y-[8px]" aria-label="Shipped crawl.rs AEO signal checks">
                {PREVIEW_AEO_SIGNAL_ROWS.map((row) => {
                  const isMatch = doesAeoSignalMatchCategory(row, category);
                  const isHighlighted = category !== "all" && isMatch;
                  const stateLabel = crawlMode === "http_only" ? row.httpOnlyState : row.cwvState;
                  return (
                    <li
                      key={row.id}
                      className={`min-w-0 rounded-xl border p-[10px] transition sm:p-[12px] ${
                        isHighlighted
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                        <div className="flex min-w-0 flex-wrap items-center gap-[6px]">
                          <p className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                            {row.title}
                          </p>
                          <code className="rounded bg-zinc-100 px-[6px] py-[2px] text-[11px] font-medium leading-[15px] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                            {row.primaryType}
                          </code>
                        </div>
                        <span
                          className={`inline-flex min-w-[104px] shrink-0 justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold leading-[16px] ring-1 ${
                            stateLabel === "Passed"
                              ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                              : stateLabel === "Static only"
                                ? "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                                : "bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700"
                          }`}
                        >
                          {stateLabel}
                        </span>
                      </div>
                      <p className="mt-[4px] break-all font-mono text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                        {row.sampleUrl}
                      </p>
                      {/* Row-level 2-state CSS Grid overlap for zero-CLS http_only vs cwv copy */}
                      <div className="mt-[4px] grid min-w-0 grid-cols-1">
                        <p
                          aria-hidden={crawlMode !== "http_only" ? "true" : undefined}
                          className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                            crawlMode === "http_only"
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          {row.httpOnlyDetail}
                        </p>
                        <p
                          aria-hidden={crawlMode !== "cwv" ? "true" : undefined}
                          className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                            crawlMode === "cwv"
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          {row.cwvDetail}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* TAB 2: Fix Next Queue & Client-Ready Proof */}
            <div
              id={`${baseId}-aeo-panel-fix_next_summary`}
              role="tabpanel"
              aria-labelledby={`${baseId}-aeo-tab-fix_next_summary`}
              tabIndex={activeTab === "fix_next_summary" ? 0 : undefined}
              inert={activeTab !== "fix_next_summary"}
              aria-hidden={activeTab !== "fix_next_summary" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "fix_next_summary"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {AEO_PREVIEW_TAB_SPECS[1]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {AEO_PREVIEW_TAB_SPECS[1]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-emerald-50 px-[10px] py-[4px] text-[11px] font-semibold leading-[16px] tabular-nums text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                  {sharedPortalCount} of {fixNextQueue.length} shared to /portal
                </span>
              </div>

              {/* Prioritized Fix Next cluster cards */}
              <ul className="mt-[12px] space-y-[8px]" aria-label="Prioritized Fix Next AEO issue queue">
                {fixNextQueue.map((item, rank) => (
                  <li
                    key={item.id}
                    className={`min-w-0 rounded-xl border p-[10px] transition sm:p-[12px] ${
                      item.promotedToTask || (item.interactiveShare && item.sharedToPortal)
                        ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                        : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                    }`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                      <div className="flex min-w-0 flex-wrap items-center gap-[6px]">
                        <span className="inline-flex items-center rounded-full bg-zinc-900 px-[8px] py-[2px] text-[11px] font-bold leading-[15px] tabular-nums text-white dark:bg-sky-400 dark:text-zinc-950">
                          #{rank + 1} · score {item.roundedScore}
                        </span>
                        <code className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {item.type}
                        </code>
                        <span className="text-[11px] font-medium leading-[16px] tabular-nums text-zinc-600 dark:text-zinc-400">
                          {item.count}× affected
                        </span>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-[6px]">
                        <span
                          className={`inline-flex min-w-[106px] justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold leading-[16px] ring-1 ${
                            item.sharedToPortal
                              ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                              : "bg-zinc-100 text-zinc-800 ring-black/10 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-white/15"
                          }`}
                        >
                          {item.sharedToPortal ? "Shared in /portal" : "Agency-private"}
                        </span>
                      </div>
                    </div>

                    <p className="mt-[6px] break-all font-mono text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      {item.sampleUrl}
                    </p>
                    <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                      {item.summary}
                    </p>

                    {item.interactiveTask ? (
                      <div className="mt-[8px] flex flex-col gap-[8px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                        <span className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                          Representative finding →{" "}
                          <code className="text-[11px]">findings.createTaskFromFinding</code>
                        </span>
                        <button
                          type="button"
                          onClick={handleTogglePromoteTask}
                          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-full border border-zinc-900 bg-zinc-900 px-[14px] text-[12px] font-semibold leading-[16px] text-white transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:hover:bg-sky-300 dark:focus-visible:outline-white"
                        >
                          <span className="grid">
                            <span
                              aria-hidden={taskPromoted ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                !taskPromoted ? "visible" : "invisible"
                              }`}
                            >
                              Promote → Delivery Task
                            </span>
                            <span
                              aria-hidden={!taskPromoted ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                taskPromoted ? "visible" : "invisible"
                              }`}
                            >
                              Undo sample task
                            </span>
                          </span>
                          <span className="sr-only"> for {item.type}</span>
                        </button>
                      </div>
                    ) : null}

                    {item.interactiveShare ? (
                      <div className="mt-[8px] flex flex-col gap-[8px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                        <span className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                          Representative finding →{" "}
                          <code className="text-[11px]">findings.setShared</code> ($0 client users)
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleShareSchema}
                          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-full border border-black/15 bg-[#FCFCF9] px-[14px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                        >
                          <span className="grid">
                            <span
                              aria-hidden={schemaShared ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                !schemaShared ? "visible" : "invisible"
                              }`}
                            >
                              Share to /portal
                            </span>
                            <span
                              aria-hidden={!schemaShared ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                schemaShared ? "visible" : "invisible"
                              }`}
                            >
                              Keep agency-private
                            </span>
                          </span>
                          <span className="sr-only"> for {item.type}</span>
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>

              {/* Client-ready summary + honest scope boundary */}
              <div className="mt-[12px] rounded-xl border border-black/[0.08] bg-white p-[10px] sm:p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <p className="flex items-start gap-[6px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                  <CheckCircle2
                    className="mt-[2px] h-[16px] w-[16px] shrink-0 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Client-ready proof &amp; honest scope:</strong> External stakeholders at{" "}
                    <code className="text-[11px]">/portal</code> see only shared technical findings
                    and trend sparklines ($0 extra seats). Mission Control OS audits on-site
                    crawlability and structured-data presence — it does not track live ChatGPT or
                    Perplexity citation share.
                  </span>
                </p>
              </div>
            </div>
          </div>

          <AeoSurfacesPlanCtaBar
            auth={auth}
            kind="aeo-preview"
            chosenPlan={chosenPlan}
            initialSeats={safeInitialSeats}
            activePlan={activePlan}
            hasActiveSubscription={hasActiveSubscription}
            attributionSource={effectiveAttributionSource}
            secondaryTarget="docs"
            workflowBriefMarkdown={workflowBriefMarkdown}
            textareaAriaLabel="Partner-ready AEO and AI-Search Audit workflow Markdown brief"
            shareInputAriaLabel="Shareable AEO and AI-Search Audit workflow brief URL — press Command+C or Control+C to copy, Escape to hide"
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
 * Interactive pure-client Multi-Surface Agency Operations preview widget (`#surfaces-preview`).
 */
export function MultiSurfacePreviewWidget({
  auth,
  selectedPlan = null,
  initialSeats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "use_case_surfaces_preview",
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
  const [activeTab, setActiveTab] = useState<SurfacesPreviewTabId>("web_cockpit");
  const [roleLens, setRoleLens] = useState<SurfaceRoleLensId>("admin");
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : resolveAeoSurfacesPreviewPlan(selectedPlan),
  );
  const prevSelectedPlanRef = useRef<PlanId | null>(selectedPlan);
  const prevInitialSeatsRef = useRef<number | null>(safeInitialSeats);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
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
          : resolveAeoSurfacesPreviewPlan(selectedPlan),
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
    kind: "surfaces-preview",
    planId: chosenPlan,
    src: effectiveAttributionSource,
    seats: safeInitialSeats,
  });

  const allowedRoleCount = useMemo(
    () => COCKPIT_ROLE_PERMISSIONS.filter((r) => isPermissionAllowedForRole(r, roleLens)).length,
    [roleLens],
  );
  const workflowBriefMarkdown = useMemo(
    () =>
      formatWorkflowPreviewMarkdown({
        kind: "surfaces-preview",
        activeTab,
        roleLens,
        planId: chosenPlan,
        seats: forwardedSeats,
      }),
    [activeTab, roleLens, chosenPlan, forwardedSeats],
  );

  function focusTabAt(nextIndex: number) {
    const safeIndex = (nextIndex + SURFACES_PREVIEW_TABS.length) % SURFACES_PREVIEW_TABS.length;
    const nextTab = SURFACES_PREVIEW_TABS[safeIndex]!;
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
      focusTabAt(SURFACES_PREVIEW_TABS.length - 1);
    }
  }

  function handleRoleSelect(nextRole: SurfaceRoleLensId) {
    setRoleLens(nextRole);
    const allowed = COCKPIT_ROLE_PERMISSIONS.filter((r) =>
      isPermissionAllowedForRole(r, nextRole),
    ).length;
    setLiveStatus(
      `${ROLE_LENS_LABELS[nextRole]} selected: ${allowed} of ${COCKPIT_ROLE_PERMISSIONS.length} capability groups allowed.`,
    );
  }

  async function handleCopyWebhookJson() {
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SAMPLE_WEBHOOK_ENVELOPE_JSON);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (ok) {
      setCopiedWebhook(true);
      setLiveStatus("Copied fictional RFC-2606 sample outbound webhook JSON to clipboard.");
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopiedWebhook(false);
        }
      }, 2200);
    } else {
      setCopiedWebhook(false);
      setLiveStatus("Sample webhook JSON payload is ready below to select and copy manually.");
    }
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
      id="surfaces-preview"
      aria-labelledby={`${baseId}-surfaces-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[40px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive product preview · fictional RFC-2606 sample data
          </p>
          <h2
            id={`${baseId}-surfaces-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Switch across all four shipped agency &amp; client surfaces
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            See how one Clerk-authenticated agency tenant stays synchronized across the 15-module
            Web Cockpit, isolated <code className="text-[12px]">/portal</code> ($0 stakeholder
            seats), local Rust <code className="text-[12px]">mc-agent</code>, and Admin HTTPS
            webhooks — zero login required.
          </p>
        </div>

        <div className="mt-[24px] min-w-0 rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* Context bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px] border-b border-black/[0.06] pb-[12px] dark:border-white/10">
            <div className="min-w-0">
              <p className="flex items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                <Layers className="h-[16px] w-[16px] shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <span>
                  1 Agency Tenant · {AEO_SAMPLE_SITE.clientName} ({AEO_SAMPLE_SITE.origin})
                </span>
              </p>
              <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                Real-time Convex state · Clerk RBAC ({PLANS.starter.seats}/{PLANS.pro.seats}/
                {PLANS.enterprise.seats} seats) · Unlimited $0 /portal users
              </p>
            </div>
            <span className="inline-flex items-center gap-[6px] rounded-full bg-emerald-50 px-[12px] py-[4px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
              <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Interactive sample · zero network calls</span>
            </span>
          </div>

          {/* 4-tab WAI-ARIA tablist: 2x2 on 375px & 640px, 4-across on >=768px (zero truncation) */}
          <div
            role="tablist"
            aria-label="Shipped Mission Control OS surfaces"
            className="mt-[14px] grid grid-cols-2 gap-[6px] md:grid-cols-4"
          >
            {SURFACES_PREVIEW_TAB_SPECS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-surf-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-surf-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border px-[10px] py-[8px] text-center text-[13px] font-semibold leading-[18px] transition ${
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

          {/* Zero-CLS CSS Grid overlap stack across all 4 surface panels */}
          <div className="mt-[14px] grid min-w-0 grid-cols-1">
            {/* TAB 1: Agency Web Cockpit (/app) */}
            <div
              id={`${baseId}-surf-panel-web_cockpit`}
              role="tabpanel"
              aria-labelledby={`${baseId}-surf-tab-web_cockpit`}
              tabIndex={activeTab === "web_cockpit" ? 0 : undefined}
              inert={activeTab !== "web_cockpit"}
              aria-hidden={activeTab !== "web_cockpit" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "web_cockpit"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {SURFACES_PREVIEW_TAB_SPECS[0]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {SURFACES_PREVIEW_TAB_SPECS[0]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-sky-50 px-[10px] py-[4px] text-[11px] font-semibold leading-[16px] text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                  {SURFACES_PREVIEW_TAB_SPECS[0]!.audienceBadge}
                </span>
              </div>

              {/* Interactive Clerk Role Lens */}
              <div className="mt-[12px] flex flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div
                  role="group"
                  aria-label="Inspect Clerk Organization RBAC permissions"
                  className="grid grid-cols-1 gap-[6px] sm:grid-cols-2"
                >
                  {SURFACE_ROLE_LENSES.map((lensId) => {
                    const isActive = roleLens === lensId;
                    return (
                      <button
                        key={lensId}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleRoleSelect(lensId)}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[12px] py-[8px] text-center text-[12px] font-semibold leading-[16px] transition ${
                          isActive
                            ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                            : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                        }`}
                      >
                        {ROLE_LENS_LABELS[lensId]}
                      </button>
                    );
                  })}
                </div>
                <p className="shrink-0 text-[12px] font-semibold leading-[18px] tabular-nums text-sky-800 dark:text-sky-300">
                  {allowedRoleCount} of {COCKPIT_ROLE_PERMISSIONS.length} capability groups allowed
                </p>
              </div>

              <ul className="mt-[10px] space-y-[6px]" aria-label="Clerk RBAC capability boundaries">
                {COCKPIT_ROLE_PERMISSIONS.map((perm) => {
                  const allowed = isPermissionAllowedForRole(perm, roleLens);
                  return (
                    <li
                      key={perm.id}
                      className={`flex min-w-0 flex-wrap items-center justify-between gap-[8px] rounded-xl border p-[10px] ${
                        allowed
                          ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {perm.capability}
                        </p>
                        <p className="mt-[2px] font-mono text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                          {perm.route}
                        </p>
                      </div>
                      <span
                        className={`inline-flex min-w-[92px] shrink-0 justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold leading-[16px] ring-1 ${
                          allowed
                            ? "bg-emerald-700 text-white ring-emerald-700 dark:bg-emerald-400 dark:text-zinc-950 dark:ring-emerald-400"
                            : "bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700"
                        }`}
                      >
                        {allowed ? "Allowed" : "Admin only"}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {/* 15 modules + ⌘K in-palette filter hints */}
              <div className="mt-[10px] grid min-w-0 grid-cols-1 gap-[8px] lg:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-wider text-zinc-600 dark:text-zinc-400">
                    15 Shipped Cockpit Modules
                  </p>
                  <div className="mt-[6px] flex flex-wrap gap-[4px]">
                    {COCKPIT_MODULES_LIST.map((mod) => (
                      <span
                        key={mod.to}
                        className="rounded-md border border-black/[0.08] bg-[#FCFCF9] px-[6px] py-[2px] text-[11px] font-medium leading-[15px] text-zinc-800 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        {mod.label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-wider text-zinc-600 dark:text-zinc-400">
                    ⌘K Palette Filter Hints + Live Search
                  </p>
                  <div className="mt-[6px] flex flex-wrap gap-[6px]">
                    {COMMAND_PALETTE_HINTS.map((hint) => (
                      <span
                        key={hint.keys}
                        className="inline-flex items-center gap-[4px] rounded-md border border-black/[0.08] bg-[#FCFCF9] px-[6px] py-[2px] text-[11px] leading-[15px] text-zinc-800 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        <kbd className="font-mono font-semibold text-sky-800 dark:text-sky-300">
                          {hint.keys}
                        </kbd>
                        <span>{hint.label.replace("Go to ", "")}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* TAB 2: External Client Portal (/portal) */}
            <div
              id={`${baseId}-surf-panel-client_portal`}
              role="tabpanel"
              aria-labelledby={`${baseId}-surf-tab-client_portal`}
              tabIndex={activeTab === "client_portal" ? 0 : undefined}
              inert={activeTab !== "client_portal"}
              aria-hidden={activeTab !== "client_portal" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "client_portal"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {SURFACES_PREVIEW_TAB_SPECS[1]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {SURFACES_PREVIEW_TAB_SPECS[1]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-emerald-50 px-[10px] py-[4px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                  {SURFACES_PREVIEW_TAB_SPECS[1]!.audienceBadge}
                </span>
              </div>

              <ul
                className="mt-[12px] space-y-[8px]"
                aria-label="Agency-private vs client-visible portal boundaries"
              >
                {PORTAL_BOUNDARY_ROWS.map((row) => {
                  const isClientVisible = row.visibility === "Client-visible";
                  return (
                    <li
                      key={row.id}
                      className="flex min-w-0 flex-col justify-between gap-[8px] rounded-xl border border-black/[0.08] bg-white p-[10px] sm:flex-row sm:items-center sm:p-[12px] dark:border-white/10 dark:bg-zinc-900"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          {row.record}
                        </p>
                        <p className="mt-[2px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                          {row.detail}
                        </p>
                      </div>
                      <span
                        className={`inline-flex min-w-[116px] shrink-0 justify-center whitespace-nowrap rounded-full px-[10px] py-[2px] text-center text-[11px] font-semibold leading-[16px] ring-1 ${
                          isClientVisible
                            ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                            : "bg-zinc-100 text-zinc-800 ring-black/10 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-white/15"
                        }`}
                      >
                        {row.visibility}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-[10px] rounded-xl border border-emerald-300 bg-emerald-50/70 p-[10px] sm:p-[12px] dark:border-emerald-700 dark:bg-emerald-950/40">
                <p className="text-[12px] leading-[18px] text-emerald-950 dark:text-emerald-100">
                  <strong>Seat economics parity:</strong> Paid Clerk staff tiers cover{" "}
                  <strong>Starter ({PLANS.starter.seats})</strong>,{" "}
                  <strong>Agency Pro ({PLANS.pro.seats})</strong>, and{" "}
                  <strong>Enterprise ({PLANS.enterprise.seats})</strong> internal seats. External{" "}
                  <code className="text-[11px]">/portal</code> stakeholders stay outside your Clerk
                  staff org at <strong>$0 extra</strong> on every plan.
                </p>
              </div>
            </div>

            {/* TAB 3: Local Rust mc-agent & Desktop Companion */}
            <div
              id={`${baseId}-surf-panel-mc_agent`}
              role="tabpanel"
              aria-labelledby={`${baseId}-surf-tab-mc_agent`}
              tabIndex={activeTab === "mc_agent" ? 0 : undefined}
              inert={activeTab !== "mc_agent"}
              aria-hidden={activeTab !== "mc_agent" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "mc_agent"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {SURFACES_PREVIEW_TAB_SPECS[2]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {SURFACES_PREVIEW_TAB_SPECS[2]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center gap-[6px] rounded-full bg-sky-50 px-[10px] py-[4px] text-[11px] font-semibold leading-[16px] text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                  <Terminal className="h-[13px] w-[13px] shrink-0" aria-hidden="true" />
                  <span>{SURFACES_PREVIEW_TAB_SPECS[2]!.audienceBadge}</span>
                </span>
              </div>

              <ul className="mt-[12px] space-y-[6px]" aria-label="Shipped mc-agent CLI subcommands">
                {MC_AGENT_SURFACE_SUBCOMMANDS.map((cmd) => (
                  <li
                    key={cmd.subcommand}
                    className="flex min-w-0 flex-col gap-[4px] rounded-xl border border-black/[0.08] bg-white p-[10px] sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-zinc-900"
                  >
                    <code className="w-fit shrink-0 rounded-md bg-sky-50 px-[8px] py-[2px] text-[12px] font-bold leading-[16px] text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-800">
                      mc-agent {cmd.subcommand}
                    </code>
                    <p className="min-w-0 flex-1 text-[12px] leading-[18px] text-zinc-700 sm:text-right dark:text-zinc-300">
                      {cmd.role}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-[10px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                    Pairing &amp; Electron companion (<code className="text-[11px]">apps/desktop</code>)
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                    Runs with <code className="text-[11px]">contextIsolation: true</code> &amp;{" "}
                    <code className="text-[11px]">nodeIntegration: false</code>, OS safeStorage
                    encryption, and <code className="text-[11px]">0600 config.json</code> (add{" "}
                    <code className="text-[11px]">convex_site</code> for live Convex polling).
                  </p>
                </div>
                <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                    OS installers &amp; honest mobile scope
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                    Ships <code className="text-[11px]">install.sh</code> (macOS/Linux) and{" "}
                    <code className="text-[11px]">install-user-task.ps1</code> (Windows). Web
                    Cockpit &amp; <code className="text-[11px]">/portal</code> run in mobile
                    browsers today; early <code className="text-[11px]">apps/ios</code>,{" "}
                    <code className="text-[11px]">apps/android</code>, and{" "}
                    <code className="text-[11px]">apps/tui</code> shells are not store releases yet.
                  </p>
                </div>
              </div>
            </div>

            {/* TAB 4: Outbound HTTPS Webhooks & Formula-Safe CSV */}
            <div
              id={`${baseId}-surf-panel-webhooks_csv`}
              role="tabpanel"
              aria-labelledby={`${baseId}-surf-tab-webhooks_csv`}
              tabIndex={activeTab === "webhooks_csv" ? 0 : undefined}
              inert={activeTab !== "webhooks_csv"}
              aria-hidden={activeTab !== "webhooks_csv" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[10px] focus-visible:outline-[#0284c7] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "webhooks_csv"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-[22px] text-zinc-900 dark:text-white">
                    {SURFACES_PREVIEW_TAB_SPECS[3]!.panelHeading}
                  </h3>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                    {SURFACES_PREVIEW_TAB_SPECS[3]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-sky-50 px-[10px] py-[4px] text-[11px] font-semibold leading-[16px] text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                  {SURFACES_PREVIEW_TAB_SPECS[3]!.audienceBadge}
                </span>
              </div>

              <div className="mt-[12px] grid min-w-0 grid-cols-1 gap-[10px] lg:grid-cols-2">
                {/* Outbound Webhook Envelope & Copy */}
                <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-[8px]">
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                        POST {SAMPLE_WEBHOOK_TARGET}
                      </p>
                      <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                        <code className="text-[11px]">convex/webhooks.ts</code> envelope
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhookJson()}
                      className="inline-flex min-h-[44px] min-w-[168px] shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/15 bg-[#FCFCF9] px-[14px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    >
                      {copiedWebhook ? (
                        <Check
                          className="h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      )}
                      <span className="grid">
                        <span
                          aria-hidden={copiedWebhook ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            !copiedWebhook ? "visible" : "invisible"
                          }`}
                        >
                          Copy webhook JSON
                        </span>
                        <span
                          aria-hidden={!copiedWebhook ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            copiedWebhook ? "visible" : "invisible"
                          }`}
                        >
                          Copied JSON
                        </span>
                      </span>
                    </button>
                  </div>
                  <pre className="mt-[8px] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg bg-zinc-950 p-[10px] font-mono text-[11px] leading-[17px] text-zinc-100">
                    <code>{SAMPLE_WEBHOOK_ENVELOPE_JSON}</code>
                  </pre>
                </div>

                {/* Guardrails + RFC-4180 CSV Summary */}
                <div className="flex min-w-0 flex-col justify-between gap-[8px]">
                  <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                    <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                      Verified Webhook Guardrails
                    </p>
                    <ul className="mt-[6px] space-y-[6px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                      {WEBHOOK_GUARDRAILS.map((rule) => (
                        <li key={rule} className="flex items-start gap-[6px]">
                          <CheckCircle2
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">{rule}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                    <p className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                      Dual Formula-Safe RFC-4180 CSV Exports
                    </p>
                    <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                      Agency staff export 8-column{" "}
                      <code className="text-[11px]">audit-reports.csv</code> in{" "}
                      <code className="text-[11px]">/app/reports</code>; external clients export
                      4-column <code className="text-[11px]">portal-shared-findings.csv</code> in{" "}
                      <code className="text-[11px]">/portal</code> via shared{" "}
                      <code className="text-[11px]">buildCsv</code>.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <AeoSurfacesPlanCtaBar
            auth={auth}
            kind="surfaces-preview"
            chosenPlan={chosenPlan}
            initialSeats={safeInitialSeats}
            activePlan={activePlan}
            hasActiveSubscription={hasActiveSubscription}
            attributionSource={effectiveAttributionSource}
            secondaryTarget="security"
            workflowBriefMarkdown={workflowBriefMarkdown}
            textareaAriaLabel="Partner-ready Multi-Surface Agency Operations workflow Markdown brief"
            shareInputAriaLabel="Shareable Multi-Surface Agency Operations workflow brief URL — press Command+C or Control+C to copy, Escape to hide"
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
