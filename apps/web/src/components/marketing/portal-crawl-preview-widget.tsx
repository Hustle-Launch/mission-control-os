import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Calculator, Check, CheckCircle2, Copy, ShieldCheck } from "lucide-react";
import { MarkdownExportPanel } from "@/components/marketing/markdown-export-panel";
import { buildCompareHubSearch } from "@/lib/compare-switcher";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  buildPricingHubSearch,
  normalizePricingSeatsQuery,
  recommendAgencyPlan,
} from "@/lib/plan-estimator";
import {
  buildMarketingSearch,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildWorkflowBriefShareUrl,
  formatWorkflowPreviewMarkdown,
} from "@/lib/workflow-preview-export";
import {
  buildPortalSharedFindingsCsv,
  doesFindingMatchFilter,
  PORTAL_PREVIEW_TAB_SPECS,
  PORTAL_PREVIEW_TABS,
  PREVIEW_AEO_CHECKS,
  PREVIEW_CRAWL_DIFF_METRICS,
  PREVIEW_PLAN_OPTIONS,
  PREVIEW_PORTAL_GRANTS,
  PREVIEW_SAMPLE_CLIENT,
  PREVIEW_SEVERITY_FILTERS,
  PREVIEW_SHARED_FINDINGS,
  resolvePortalPreviewForwardedSeats,
  resolvePreviewInitialPlan,
  type PortalPreviewTabId,
  type PreviewSeverityFilterId,
} from "@/lib/portal-crawl-preview";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

function MiniSparkline({
  values,
  strokeClass,
}: {
  values: ReadonlyArray<number>;
  strokeClass: string;
}) {
  const width = 96;
  const height = 24;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((val, idx) => {
      const x =
        values.length <= 1 ? width / 2 : Math.round((idx / (values.length - 1)) * (width - 6) + 3);
      const y = Math.round(height - 3 - ((val - min) / span) * (height - 6));
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className={`block h-[24px] w-full max-w-[96px] shrink-0 ${strokeClass}`}
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

const FILTER_LABELS: Record<PreviewSeverityFilterId, string> = {
  all: "All (4)",
  high: "High",
  medium: "Medium",
  aeo: "AEO / Schema",
};

export function PortalCrawlPreviewWidget({
  auth,
  sectionId,
  defaultTab,
  selectedPlan = null,
  initialSeats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource,
  incomingAttributionSource = null,
  genericHubSource = null,
  className = "",
}: {
  auth: MarketingAuthState;
  sectionId: "portal-preview" | "crawl-preview";
  defaultTab: PortalPreviewTabId;
  selectedPlan?: PlanId | null;
  initialSeats?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  className?: string;
}) {
  const baseId = useId();
  const safeInitialSeats = normalizePricingSeatsQuery(initialSeats);
  const [activeTab, setActiveTab] = useState<PortalPreviewTabId>(defaultTab);
  const [severityFilter, setSeverityFilter] = useState<PreviewSeverityFilterId>("all");
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    safeInitialSeats !== null
      ? recommendAgencyPlan(safeInitialSeats).planId
      : resolvePreviewInitialPlan(selectedPlan),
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
          : resolvePreviewInitialPlan(selectedPlan),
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

  const csvText = useMemo(() => buildPortalSharedFindingsCsv(), []);
  const matchingCount = useMemo(
    () =>
      PREVIEW_SHARED_FINDINGS.filter((row) => doesFindingMatchFilter(row, severityFilter)).length,
    [severityFilter],
  );
  const selectedPlanSpec = PLANS[chosenPlan];
  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );
  const ctaSearch = buildMarketingSearch(chosenPlan, effectiveAttributionSource);
  const forwardedSeats = resolvePortalPreviewForwardedSeats(safeInitialSeats, chosenPlan);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: chosenPlan,
    src: effectiveAttributionSource,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const compareRoiSearch = buildCompareHubSearch(
    chosenPlan,
    effectiveAttributionSource,
    null,
    forwardedSeats !== null ? { seats: forwardedSeats } : null,
  );
  const briefShareUrl = useMemo(
    () =>
      buildWorkflowBriefShareUrl({
        kind: sectionId,
        plan: chosenPlan,
        seats: forwardedSeats,
        src: effectiveAttributionSource,
      }),
    [sectionId, chosenPlan, forwardedSeats, effectiveAttributionSource],
  );
  const workflowBriefMarkdown = useMemo(
    () =>
      formatWorkflowPreviewMarkdown({
        kind: sectionId,
        activeTab,
        severityFilter,
        planId: chosenPlan,
        seats: forwardedSeats,
      }),
    [sectionId, activeTab, severityFilter, chosenPlan, forwardedSeats],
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

  function focusTabAt(nextIndex: number) {
    const safeIndex = (nextIndex + PORTAL_PREVIEW_TABS.length) % PORTAL_PREVIEW_TABS.length;
    const nextTab = PORTAL_PREVIEW_TABS[safeIndex]!;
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
      focusTabAt(PORTAL_PREVIEW_TABS.length - 1);
    }
  }

  function handleFilterSelect(nextFilter: PreviewSeverityFilterId) {
    setSeverityFilter(nextFilter);
    const count = PREVIEW_SHARED_FINDINGS.filter((row) =>
      doesFindingMatchFilter(row, nextFilter),
    ).length;
    setLiveStatus(
      `Filter ${FILTER_LABELS[nextFilter]} selected: highlighting ${count} of ${PREVIEW_SHARED_FINDINGS.length} shared sample findings.`,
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
      setLiveStatus("Copied fictional RFC-2606 sample shared findings CSV to clipboard.");
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopiedCsv(false);
        }
      }, 2200);
    } else {
      setCopiedCsv(false);
      setLiveStatus("Sample CSV preview is ready below to select and copy manually.");
    }
  }

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-3 text-center text-[14px] font-semibold text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {PREVIEW_PLAN_OPTIONS.map((plan) => {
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
      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </>
  );

  return (
    <section
      id={sectionId}
      aria-labelledby={`${baseId}-preview-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive product preview · fictional RFC-2606 sample data
          </p>
          <h2
            id={`${baseId}-preview-heading`}
            className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Inspect the Client Portal &amp; Local Crawl workspace before signing up
          </h2>
          <p className="mt-2.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
            Switch views below to preview how{" "}
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {PREVIEW_SAMPLE_CLIENT.clientName}
            </span>{" "}
            (<code className="break-all text-[12px]">{PREVIEW_SAMPLE_CLIENT.origin}</code>) moves
            from local Rust <code className="text-[12px]">mc-agent</code> crawl checks into curated{" "}
            <code className="text-[12px]">/portal</code> transparency — zero login or card required.
          </p>
        </div>

        <div className="mt-7 min-w-0 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-sm sm:p-6 dark:border-white/10 dark:bg-zinc-900">
          {/* Sample Workspace Context Bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3 dark:border-white/10">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-zinc-900 dark:text-white">
                {PREVIEW_SAMPLE_CLIENT.clientName} · {PREVIEW_SAMPLE_CLIENT.locationName}
              </p>
              <p className="mt-0.5 break-all text-[12px] text-zinc-600 dark:text-zinc-400">
                {PREVIEW_SAMPLE_CLIENT.origin} · {PREVIEW_SAMPLE_CLIENT.crawlMode} ·{" "}
                <code className="text-[11px]">{PREVIEW_SAMPLE_CLIENT.maxPagesFlag}</code>
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Interactive sample · zero network calls</span>
            </span>
          </div>

          {/* WAI-ARIA Tablist: full-width stacked at 375px, 3 equal columns at >=640px */}
          <div
            role="tablist"
            aria-label="Client Portal and Local Crawl preview views"
            className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-3"
          >
            {PORTAL_PREVIEW_TAB_SPECS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-xl border px-[10px] py-2 text-center text-[13px] font-semibold transition ${
                    isSelected
                      ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                      : "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  }`}
                >
                  <span className="truncate">{tab.tabLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Zero-CLS CSS Grid Overlap Stack: all 3 panels reserve the exact max height */}
          <div className="mt-4 grid min-w-0 grid-cols-1">
            {/* TAB 1: Shared Audit Findings */}
            <div
              id={`${baseId}-panel-shared_findings`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-shared_findings`}
              tabIndex={activeTab === "shared_findings" ? 0 : undefined}
              inert={activeTab !== "shared_findings"}
              aria-hidden={activeTab !== "shared_findings" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-3.5 focus-visible:outline-[#0284c7] sm:p-4 dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "shared_findings"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    {PORTAL_PREVIEW_TAB_SPECS[0]!.panelHeading}
                  </h3>
                  <p className="mt-1 text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                    {PORTAL_PREVIEW_TAB_SPECS[0]!.panelSummary}
                  </p>
                </div>
                <p className="min-h-[24px] shrink-0 text-[12px] font-semibold tabular-nums text-sky-800 dark:text-sky-300">
                  {matchingCount} of {PREVIEW_SHARED_FINDINGS.length} matching
                </p>
              </div>

              {/* Filter controls (all >=44px tap targets across every breakpoint) */}
              <div
                role="group"
                aria-label="Highlight sample shared findings by severity or category"
                className="mt-3 flex flex-wrap gap-1.5"
              >
                {PREVIEW_SEVERITY_FILTERS.map((filterId) => {
                  const isActiveFilter = severityFilter === filterId;
                  return (
                    <button
                      key={filterId}
                      type="button"
                      aria-pressed={isActiveFilter}
                      onClick={() => handleFilterSelect(filterId)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold transition ${
                        isActiveFilter
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-white text-zinc-700 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {FILTER_LABELS[filterId]}
                    </button>
                  );
                })}
              </div>

              {/* Fixed 4-row finding list: always mounted for 0.0px CLS, full WCAG AA contrast */}
              <ul className="mt-3 space-y-2" aria-label="Sample shared audit findings">
                {PREVIEW_SHARED_FINDINGS.map((row) => {
                  const isMatch = doesFindingMatchFilter(row, severityFilter);
                  const isHighlighted = severityFilter !== "all" && isMatch;
                  return (
                    <li
                      key={row.id}
                      className={`min-w-0 rounded-xl border p-3 transition ${
                        isHighlighted
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                      }`}
                    >
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <code className="text-[12px] font-semibold text-zinc-900 dark:text-white">
                            {row.type}
                          </code>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                              row.severity === "high"
                                ? "bg-rose-50 text-rose-800 ring-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-700"
                                : row.severity === "medium"
                                  ? "bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700"
                                  : "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                            }`}
                          >
                            {row.severity}
                          </span>
                        </div>
                        <span
                          className={`inline-flex min-w-[88px] justify-center rounded-full px-2.5 py-0.5 text-center text-[11px] font-semibold ${
                            isHighlighted
                              ? "bg-emerald-700 text-white dark:bg-emerald-400 dark:text-zinc-950"
                              : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
                          }`}
                        >
                          {row.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1.5 break-all font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                        {row.url}
                      </p>
                      <p className="mt-1 text-[12px] leading-5 text-zinc-700 dark:text-zinc-300">
                        {row.note}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* TAB 2: Crawl Health Diff & AEO Checks */}
            <div
              id={`${baseId}-panel-crawl_diff_aeo`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-crawl_diff_aeo`}
              tabIndex={activeTab === "crawl_diff_aeo" ? 0 : undefined}
              inert={activeTab !== "crawl_diff_aeo"}
              aria-hidden={activeTab !== "crawl_diff_aeo" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-3.5 focus-visible:outline-[#0284c7] sm:p-4 dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "crawl_diff_aeo"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    {PORTAL_PREVIEW_TAB_SPECS[1]!.panelHeading}
                  </h3>
                  <p className="mt-1 text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                    {PORTAL_PREVIEW_TAB_SPECS[1]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                  {PREVIEW_SAMPLE_CLIENT.runComparisonLabel}
                </span>
              </div>

              {/* 4 Run-Comparison Metric Cards (matches /app/audit compareSnapshots) */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PREVIEW_CRAWL_DIFF_METRICS.map((metric) => (
                  <div
                    key={metric.id}
                    className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-3 dark:border-white/10 dark:bg-zinc-900"
                  >
                    <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      {metric.label}
                    </p>
                    <p className="mt-1 text-[20px] font-bold leading-none tabular-nums text-zinc-900 dark:text-white">
                      {metric.current}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {metric.delta}
                    </p>
                    <div className="mt-2">
                      <MiniSparkline
                        values={metric.sparkline}
                        strokeClass="text-sky-700 dark:text-sky-400"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* 4 Verified mc-agent AEO & CWV Check Rows */}
              <ul className="mt-3 space-y-2" aria-label="Local mc-agent AEO and CWV checks">
                {PREVIEW_AEO_CHECKS.map((check) => (
                  <li
                    key={check.id}
                    className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-black/[0.08] bg-white p-3 sm:flex-row sm:items-center dark:border-white/10 dark:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-zinc-900 dark:text-white">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{check.signal}</span>
                      </p>
                      <p className="mt-0.5 text-[12px] leading-5 text-zinc-600 dark:text-zinc-300">
                        {check.detail}
                      </p>
                    </div>
                    <span
                      className={`inline-flex min-w-[96px] shrink-0 justify-center rounded-full px-2.5 py-0.5 text-center text-[11px] font-semibold ring-1 ${
                        check.state === "Passed"
                          ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                          : "bg-amber-50 text-amber-900 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700"
                      }`}
                    >
                      {check.state}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* TAB 3: Client Portal Access & CSV Export Preview */}
            <div
              id={`${baseId}-panel-portal_access_csv`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-portal_access_csv`}
              tabIndex={activeTab === "portal_access_csv" ? 0 : undefined}
              inert={activeTab !== "portal_access_csv"}
              aria-hidden={activeTab !== "portal_access_csv" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 w-full rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-3.5 focus-visible:outline-[#0284c7] sm:p-4 dark:border-white/10 dark:bg-zinc-950/60 dark:focus-visible:outline-sky-400 ${
                activeTab === "portal_access_csv"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    {PORTAL_PREVIEW_TAB_SPECS[2]!.panelHeading}
                  </h3>
                  <p className="mt-1 text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                    {PORTAL_PREVIEW_TAB_SPECS[2]!.panelSummary}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                  0 staff seats used · $0 extra
                </span>
              </div>

              {/* 3 Fictional RFC-2606 Convex Portal Grants */}
              <ul className="mt-3 space-y-2" aria-label="Sample Client Portal email grants">
                {PREVIEW_PORTAL_GRANTS.map((grant) => (
                  <li
                    key={grant.id}
                    className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-black/[0.08] bg-white p-3 sm:flex-row sm:items-center dark:border-white/10 dark:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <p className="break-all font-mono text-[12px] font-semibold text-zinc-900 dark:text-white">
                        {grant.email}
                      </p>
                      <p className="mt-0.5 text-[12px] text-zinc-600 dark:text-zinc-400">
                        {grant.scopeLabel}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {grant.role}
                      </span>
                      <span
                        className={`inline-flex min-w-[74px] justify-center rounded-full px-2.5 py-0.5 text-center text-[11px] font-semibold ring-1 ${
                          grant.claimStatus === "claimed"
                            ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                            : "bg-sky-50 text-sky-800 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700"
                        }`}
                      >
                        {grant.claimStatus}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Fixed-height RFC-4180 CSV Export Preview (zero overflow-x trap, zero CLS) */}
              <div className="mt-3 min-w-0 rounded-xl border border-black/[0.08] bg-white p-3 dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-zinc-900 dark:text-white">
                    portal-shared-findings.csv (RFC-4180 preview)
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
                <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-5 text-zinc-100">
                  <code>{csvText}</code>
                </pre>
              </div>
            </div>
          </div>

          {/* Plan Selector + 3-Branch Attributed CTA Bar (OUTSIDE overlap grid -> 0.0px tab CLS) */}
          <div className="mt-5 rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-4 dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  Flat agency tiers · unlimited /portal users included ($0)
                </p>
                <div className="mt-1 grid min-w-0 grid-cols-1">
                  {PREVIEW_PLAN_OPTIONS.map((plan) => {
                    const isSelected = chosenPlan === plan.id;
                    return (
                      <p
                        key={plan.id}
                        aria-hidden={!isSelected ? "true" : undefined}
                        className={`col-start-1 row-start-1 text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white ${
                          isSelected ? "visible" : "invisible pointer-events-none select-none"
                        }`}
                      >
                        {plan.label}: ${plan.priceMonthly}/mo for up to {plan.seats} agency staff
                        seats
                      </p>
                    );
                  })}
                </div>
              </div>

              <div
                role="group"
                aria-label="Choose a Mission Control OS plan tier"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                {PREVIEW_PLAN_OPTIONS.map((plan) => {
                  const isTierSelected = chosenPlan === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      aria-pressed={isTierSelected}
                      onClick={() => handlePlanSelect(plan.id)}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3 py-2 text-center text-[12px] font-semibold tabular-nums transition ${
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

            <div className="mt-4 space-y-2.5">
              <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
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
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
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
                  No credit card required to explore your workspace &amp; sample audit demo.
                </p>
              </div>

              <MarkdownExportPanel
                markdown={workflowBriefMarkdown}
                copyButtonLabel="Copy workflow brief"
                copiedButtonLabel="Copied brief"
                copyAriaLabel="Copy workflow brief — Markdown"
                copiedAriaLabel="Copied brief — Markdown"
                textareaAriaLabel={
                  sectionId === "crawl-preview"
                    ? "Partner-ready local SEO crawl workflow Markdown brief"
                    : "Partner-ready agency Client Portal workflow Markdown brief"
                }
                copiedAnnouncement="Copied partner-ready Markdown workflow brief to clipboard."
                manualAnnouncement="Clipboard unavailable. Partner-ready Markdown workflow brief preview opened below for manual copy."
                shareLink={{
                  url: briefShareUrl,
                  buttonLabel: "Copy workflow brief link",
                  copiedButtonLabel: "Copied workflow brief link",
                  copyAriaLabel: "Copy workflow brief link",
                  copiedAriaLabel: "Copied workflow brief link to clipboard",
                  copiedHeaderText: "Copied brief link",
                  inputAriaLabel:
                    sectionId === "crawl-preview"
                      ? "Shareable local SEO crawl workflow brief URL — press Command+C or Control+C to copy, Escape to hide"
                      : "Shareable agency Client Portal workflow brief URL — press Command+C or Control+C to copy, Escape to hide",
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
        </div>

        {/* Dedicated polite status region — empty on SSR, populated only on inner local actions */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
      </div>
    </section>
  );
}
