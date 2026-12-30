import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Info,
  Link2,
  Mail,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  buildMarketingSearch,
  getPlanAttributionLabel,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildRoiWorksheetShareUrl,
  clampCategoryMonthlyUsd,
  clampClientLocations,
  clampHourlyRateUsd,
  clampHoursSavedPerLocation,
  clampStaffSeats,
  CLIENT_LOCATION_PRESETS,
  DEFAULT_CLIENT_LOCATIONS,
  ESTIMATOR_SALES_EMAIL,
  evaluateRoiWorksheet,
  findMatchingRoiPresetId,
  formatHours,
  formatRoiWorksheetMarkdown,
  formatUsdExact,
  formatUsdWhole,
  initialStaffSeatsForPlan,
  MAX_CATEGORY_MONTHLY_USD,
  MAX_CLIENT_LOCATIONS,
  MAX_HOURLY_RATE_USD,
  MAX_HOURS_SAVED_PER_LOCATION,
  MAX_STAFF_SEATS_INPUT,
  MIN_CLIENT_LOCATIONS,
  MIN_STAFF_SEATS,
  normalizeCompareLocationsQuery,
  ROI_ILLUSTRATIVE_PRESETS,
  ROI_SPEND_CATEGORIES,
  ROI_STATIC_ENTERPRISE_MAILTO_SUBJECT,
  STAFF_SEAT_PRESETS,
  ZERO_MONTHLY_SPEND,
  type CompareCategoryQueryId,
  type PlanId,
  type RoiIllustrativePreset,
  type RoiMonthlySpendMap,
  type RoiSpendCategoryId,
} from "@/lib/roi-worksheet";

type SpendDraftMap = Record<RoiSpendCategoryId, string>;
type ExportCopyState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

function resolveInitialClientLocations(raw?: number | null): number {
  return normalizeCompareLocationsQuery(raw) ?? DEFAULT_CLIENT_LOCATIONS;
}

const ZERO_SPEND_DRAFTS: Readonly<SpendDraftMap> = {
  seo_crawler: "0",
  client_portal_reporting: "0",
  crm_pipeline: "0",
  task_delivery_pm: "0",
  social_calendar: "0",
};

function spendToDrafts(spend: Readonly<RoiMonthlySpendMap>): SpendDraftMap {
  return {
    seo_crawler: String(spend.seo_crawler),
    client_portal_reporting: String(spend.client_portal_reporting),
    crm_pipeline: String(spend.crm_pipeline),
    task_delivery_pm: String(spend.task_delivery_pm),
    social_calendar: String(spend.social_calendar),
  };
}

/**
 * Pure-client Interactive Local-Agency ROI & Per-Location Stack Cost Worksheet (`#roi-worksheet`).
 * Pricing is 100% derived from `PLANS` (`$99 / $299 / $699`); user-entered current-stack monthly
 * invoices strictly default to `$0` with zero invented competitor vendor pricing.
 */
export function RoiWorksheetWidget({
  auth,
  initialPlan = null,
  initialClientLocations = null,
  activeCategory = null,
  staffSeats: controlledStaffSeats,
  onStaffSeatsChange,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource,
  incomingAttributionSource = null,
  genericHubSource = null,
  syncedSiblingLabel,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialClientLocations?: number | null;
  activeCategory?: CompareCategoryQueryId | null;
  staffSeats?: number;
  onStaffSeatsChange?: (seats: number) => void;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  syncedSiblingLabel?: string;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const isControlledSeats = typeof controlledStaffSeats === "number";

  const [uncontrolledSeats, setUncontrolledSeats] = useState<number>(() =>
    initialStaffSeatsForPlan(initialPlan),
  );
  const staffSeats = isControlledSeats
    ? clampStaffSeats(controlledStaffSeats)
    : uncontrolledSeats;
  const [staffDraft, setStaffDraft] = useState<string>(() => String(staffSeats));

  const [clientLocations, setClientLocations] = useState<number>(() =>
    resolveInitialClientLocations(initialClientLocations),
  );
  const [locationsDraft, setLocationsDraft] = useState<string>(() =>
    String(resolveInitialClientLocations(initialClientLocations)),
  );

  const [monthlySpend, setMonthlySpend] = useState<RoiMonthlySpendMap>(() => ({
    ...ZERO_MONTHLY_SPEND,
  }));
  const [spendDrafts, setSpendDrafts] = useState<SpendDraftMap>(() => ({ ...ZERO_SPEND_DRAFTS }));

  const [hoursSaved, setHoursSaved] = useState<number>(0);
  const [hoursDraft, setHoursDraft] = useState<string>("0");

  const [hourlyRate, setHourlyRate] = useState<number>(0);
  const [hourlyRateDraft, setHourlyRateDraft] = useState<string>("0");

  const [usingIllustrativeExample, setUsingIllustrativeExample] = useState<boolean>(false);
  const [announcement, setAnnouncement] = useState<string>("");
  const [markdownCopyState, setMarkdownCopyState] = useState<ExportCopyState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<ExportCopyState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");

  const localInteractedRef = useRef<boolean>(false);
  const lastLocalSeatsRef = useRef<number>(staffSeats);
  const prevInitialLocationsRef = useRef<number | null>(initialClientLocations ?? null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);
  const markdownCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const linkPendingFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkFallbackContainerRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);

  function cancelPendingRaf() {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }

  function schedulePoliteAnnouncement(message: string) {
    cancelPendingRaf();
    setExportAnnouncement("");
    if (typeof requestAnimationFrame === "function") {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (mountedRef.current) {
          setExportAnnouncement(message);
        }
      });
    } else if (mountedRef.current) {
      setExportAnnouncement(message);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingManualFocusRef.current = false;
      linkPendingFocusRef.current = false;
      if (markdownCopyTimerRef.current) {
        clearTimeout(markdownCopyTimerRef.current);
        markdownCopyTimerRef.current = null;
      }
      if (linkCopyTimerRef.current) {
        clearTimeout(linkCopyTimerRef.current);
        linkCopyTimerRef.current = null;
      }
      cancelPendingRaf();
    };
  }, []);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals textarea
  useEffect(() => {
    if (manualFocusTick > 0 && pendingManualFocusRef.current && previewOpen) {
      pendingManualFocusRef.current = false;
      markdownTextareaRef.current?.focus();
      markdownTextareaRef.current?.select();
    }
  }, [manualFocusTick, previewOpen]);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals share URL input
  useEffect(() => {
    if (linkManualFocusTick > 0 && linkPendingFocusRef.current && linkFallbackOpen) {
      linkPendingFocusRef.current = false;
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    }
  }, [linkManualFocusTick, linkFallbackOpen]);

  // Sync seat draft when controlled seat count updates from a sibling widget without dual aria-live chatter
  useEffect(() => {
    if (isControlledSeats && staffSeats !== lastLocalSeatsRef.current) {
      localInteractedRef.current = false;
      setStaffDraft(String(staffSeats));
      lastLocalSeatsRef.current = staffSeats;
    }
  }, [isControlledSeats, staffSeats]);

  // Sync client location count when URL query prop updates via SPA/Back-Forward navigation
  useEffect(() => {
    const nextProp = initialClientLocations ?? null;
    if (nextProp !== prevInitialLocationsRef.current) {
      prevInitialLocationsRef.current = nextProp;
      localInteractedRef.current = false;
      const nextLocations = resolveInitialClientLocations(nextProp);
      setClientLocations(nextLocations);
      setLocationsDraft(String(nextLocations));
    }
  }, [initialClientLocations]);

  const evaluation = useMemo(
    () =>
      evaluateRoiWorksheet({
        staffSeats,
        clientLocations,
        monthlySpend,
        hoursSavedPerLocationMonth: hoursSaved,
        hourlyRateUsd: hourlyRate,
      }),
    [staffSeats, clientLocations, monthlySpend, hoursSaved, hourlyRate],
  );

  const activePresetId = useMemo(
    () =>
      findMatchingRoiPresetId({
        staffSeats: evaluation.staffSeats,
        clientLocations: evaluation.clientLocations,
        monthlySpend: evaluation.monthlySpend,
      }),
    [evaluation.staffSeats, evaluation.clientLocations, evaluation.monthlySpend],
  );

  const showIllustrativeBadge = usingIllustrativeExample || activePresetId !== null;
  const rec = evaluation.recommendation;

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );

  const shareUrl = useMemo(
    () =>
      buildRoiWorksheetShareUrl({
        seats: evaluation.staffSeats,
        locations: evaluation.clientLocations,
        src: effectiveAttributionSource,
        category: activeCategory,
      }),
    [evaluation.staffSeats, evaluation.clientLocations, effectiveAttributionSource, activeCategory],
  );

  const proposalMarkdown = useMemo(
    () =>
      formatRoiWorksheetMarkdown(evaluation, undefined, {
        isIllustrativeExample: showIllustrativeBadge,
        activePresetId,
      }),
    [evaluation, showIllustrativeBadge, activePresetId],
  );

  // Reset stale copy feedback & close manual link fallback whenever worksheet state or share URL changes
  useEffect(() => {
    pendingManualFocusRef.current = false;
    linkPendingFocusRef.current = false;
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    setMarkdownCopyState("idle");
    setLinkCopyState("idle");
    setLinkFallbackOpen(false);
    setStatusHeader("idle");
    setExportAnnouncement("");
  }, [proposalMarkdown, shareUrl]);

  // Polite debounced status announcement strictly after local user interaction
  useEffect(() => {
    if (!localInteractedRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    let summary = "";
    if (evaluation.comparisonOutcome === "custom_volume") {
      summary = `${evaluation.staffSeats} internal staff seats exceed Enterprise's 100-seat cap. Contact ${rec.salesEmail} for custom volume pricing.`;
    } else if (evaluation.comparisonOutcome === "unentered") {
      summary = `Recommended ${rec.plan.label} at ${formatUsdWhole(evaluation.mcMonthlyUsd)} per month (${formatUsdExact(
        evaluation.mcCostPerLocationMonthlyUsd ?? 0,
      )} per location across ${evaluation.clientLocations} locations). Enter your current monthly tool invoices to compare.`;
    } else if (evaluation.comparisonOutcome === "lower_with_mc") {
      summary = `Entered stack totals ${formatUsdWhole(evaluation.currentStackMonthlyUsd)} per month vs ${rec.plan.label} at ${formatUsdWhole(
        evaluation.mcMonthlyUsd,
      )} per month, an estimated software difference of ${formatUsdWhole(
        evaluation.netMonthlyDifferenceUsd ?? 0,
      )} less per month.`;
    } else if (evaluation.comparisonOutcome === "even") {
      summary = `Entered stack totals ${formatUsdWhole(evaluation.currentStackMonthlyUsd)} per month, matching ${rec.plan.label} at ${formatUsdWhole(
        evaluation.mcMonthlyUsd,
      )} per month.`;
    } else {
      summary = `Your current entered stack (${formatUsdWhole(evaluation.currentStackMonthlyUsd)} per month) costs ${formatUsdWhole(
        Math.abs(evaluation.netMonthlyDifferenceUsd ?? 0),
      )} less per month than ${rec.plan.label} (${formatUsdWhole(evaluation.mcMonthlyUsd)} per month).`;
    }

    debounceRef.current = setTimeout(() => {
      if (localInteractedRef.current) {
        setAnnouncement(summary);
      }
    }, 300);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [evaluation, rec]);

  function commitSeats(nextRaw: number) {
    const clamped = clampStaffSeats(nextRaw);
    localInteractedRef.current = true;
    lastLocalSeatsRef.current = clamped;
    if (!isControlledSeats) {
      setUncontrolledSeats(clamped);
    }
    setStaffDraft(String(clamped));
    onStaffSeatsChange?.(clamped);
    const nextPlan = evaluateRoiWorksheet({ staffSeats: clamped }).recommendation.planId;
    onPlanChange?.(nextPlan);
  }

  function commitLocations(nextRaw: number) {
    const clamped = clampClientLocations(nextRaw);
    localInteractedRef.current = true;
    setClientLocations(clamped);
    setLocationsDraft(String(clamped));
  }

  function commitCategorySpend(id: RoiSpendCategoryId, nextRaw: number) {
    const clamped = clampCategoryMonthlyUsd(nextRaw);
    localInteractedRef.current = true;
    setUsingIllustrativeExample(false);
    setMonthlySpend((prev) => ({ ...prev, [id]: clamped }));
    setSpendDrafts((prev) => ({ ...prev, [id]: String(clamped) }));
  }

  function commitHoursSaved(nextRaw: unknown) {
    const clamped = clampHoursSavedPerLocation(nextRaw);
    localInteractedRef.current = true;
    setHoursSaved(clamped);
    setHoursDraft(String(clamped));
  }

  function commitHourlyRate(nextRaw: number) {
    const clamped = clampHourlyRateUsd(nextRaw);
    localInteractedRef.current = true;
    setHourlyRate(clamped);
    setHourlyRateDraft(String(clamped));
  }

  function applyIllustrativePreset(preset: RoiIllustrativePreset) {
    localInteractedRef.current = true;
    lastLocalSeatsRef.current = preset.staffSeats;
    if (!isControlledSeats) {
      setUncontrolledSeats(preset.staffSeats);
    }
    setStaffDraft(String(preset.staffSeats));
    onStaffSeatsChange?.(preset.staffSeats);
    const nextPlan = evaluateRoiWorksheet({ staffSeats: preset.staffSeats }).recommendation.planId;
    onPlanChange?.(nextPlan);

    setClientLocations(preset.clientLocations);
    setLocationsDraft(String(preset.clientLocations));
    setMonthlySpend({ ...preset.monthlySpend });
    setSpendDrafts(spendToDrafts(preset.monthlySpend));
    setHoursSaved(preset.hoursSavedPerLocationMonth);
    setHoursDraft(String(preset.hoursSavedPerLocationMonth));
    setHourlyRate(preset.hourlyRateUsd);
    setHourlyRateDraft(String(preset.hourlyRateUsd));
    setUsingIllustrativeExample(true);
  }

  function resetInvoicesToZero() {
    localInteractedRef.current = true;
    setMonthlySpend({ ...ZERO_MONTHLY_SPEND });
    setSpendDrafts({ ...ZERO_SPEND_DRAFTS });
    setHoursSaved(0);
    setHoursDraft("0");
    setHourlyRate(0);
    setHourlyRateDraft("0");
    setUsingIllustrativeExample(false);
  }

  function dismissLinkFallback(restoreFocus: boolean) {
    linkPendingFocusRef.current = false;
    setLinkFallbackOpen(false);
    setLinkCopyState("idle");
    setStatusHeader((curr) => (curr === "manual_link" ? "idle" : curr));
    if (restoreFocus) {
      copyLinkButtonRef.current?.focus();
    }
  }

  async function handleCopyScenarioLink() {
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setLinkCopyState("copied");
      setLinkFallbackOpen(false);
      setStatusHeader("copied_link");
      schedulePoliteAnnouncement("Copied ROI scenario link to clipboard.");
      linkCopyTimerRef.current = setTimeout(() => {
        linkCopyTimerRef.current = null;
        if (mountedRef.current) {
          setLinkCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_link" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      linkPendingFocusRef.current = true;
      setLinkCopyState("manual");
      setLinkFallbackOpen(true);
      setStatusHeader("manual_link");
      setLinkManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(
        "Clipboard unavailable. Shareable ROI scenario URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
      );
    }
  }

  async function handleCopyProposal() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(proposalMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement("Copied partner-ready Markdown proposal summary to clipboard.");
      markdownCopyTimerRef.current = setTimeout(() => {
        markdownCopyTimerRef.current = null;
        if (mountedRef.current) {
          setMarkdownCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_markdown" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      pendingManualFocusRef.current = true;
      setMarkdownCopyState("manual");
      setPreviewOpen(true);
      setStatusHeader("manual_markdown");
      setManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(
        "Clipboard unavailable. Partner-ready Markdown proposal preview opened below for manual copy.",
      );
    }
  }

  const isCurrent = auth.isReadySignedIn && activePlan === rec.planId;
  const incomingContextLabel =
    effectiveAttributionSource !== attributionSource
      ? getPlanAttributionLabel(effectiveAttributionSource)
      : null;
  const ctaSearch = buildMarketingSearch(rec.planId, effectiveAttributionSource);
  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-markdown-panel`;

  // Neutral plan-attributed CTA copy across all verdict states (never claims savings when net <= 0)
  const standardCtaLabel = isCurrent
    ? "Manage in Billing Portal"
    : auth.isReadySignedIn && hasActiveSubscription
      ? `Switch to ${rec.plan.label} in Billing`
      : auth.isReadySignedIn
        ? `Activate ${rec.plan.label} in Billing`
        : `Choose ${rec.plan.label} — $${rec.monthlyPrice}/mo`;

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[20px] py-[12px] text-center text-[14px] font-semibold leading-[20px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const stepperClass =
    "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-black/15 bg-white text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-40 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";

  const pillInactive =
    "border-black/15 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";
  const pillActive =
    "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white";

  const outcome = evaluation.comparisonOutcome;

  return (
    <section
      id="roi-worksheet"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[740px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <Calculator className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Local-agency ROI &amp; per-location cost worksheet</span>
          </p>
          <h2
            id={`${baseId}-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Compare your actual monthly invoices against flat agency pricing
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            All invoice fields default to <strong className="text-zinc-900 dark:text-white">$0</strong>{" "}
            — we never invent competitor prices. Enter what your agency pays today to calculate
            honest monthly difference and effective Mission Control OS cost per client location
            (with unlimited <strong className="text-zinc-900 dark:text-white">$0</strong> external
            Client Portal seats and <strong className="text-zinc-900 dark:text-white">$0</strong>{" "}
            per-page local crawl fees).
          </p>
          {incomingContextLabel ? (
            <p className="mt-[10px] inline-flex max-w-full flex-wrap items-center justify-center gap-[6px] rounded-full border border-sky-300 bg-sky-50 px-[12px] py-[4px] text-[12px] font-medium leading-[18px] text-sky-900 dark:border-sky-700 dark:bg-sky-950/70 dark:text-sky-200">
              <span>
                Opened from {incomingContextLabel} — enter your actual monthly invoices below.
              </span>
            </p>
          ) : null}
        </div>

        <div className="mt-[24px] grid min-w-0 grid-cols-1 gap-[16px] rounded-2xl border border-black/[0.08] bg-white p-[14px] shadow-sm sm:p-[22px] lg:grid-cols-[1.15fr_0.95fr] lg:items-stretch dark:border-white/10 dark:bg-zinc-900">
          {/* Left column: agency sizing + user-entered invoice inputs + optional capacity */}
          <div className="flex min-w-0 flex-col gap-[16px]">
            {/* Opt-in illustrative examples bar */}
            <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
              <div className="flex flex-col gap-[6px] sm:flex-row sm:items-center sm:justify-between">
                <p
                  id={`${baseId}-examples-label`}
                  className="text-[12px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
                >
                  Load illustrative agency example (replace with your actual invoices)
                </p>
                <button
                  type="button"
                  onClick={resetInvoicesToZero}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-[6px] rounded-full border border-black/15 bg-white px-[12px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                >
                  <RotateCcw className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  <span>Reset invoices to $0</span>
                </button>
              </div>
              <div
                role="group"
                aria-labelledby={`${baseId}-examples-label`}
                className="mt-[8px] grid grid-cols-1 gap-[6px] sm:grid-cols-3"
              >
                {ROI_ILLUSTRATIVE_PRESETS.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => applyIllustrativePreset(preset)}
                      className={`flex min-h-[48px] min-w-0 flex-col items-start justify-center rounded-xl border px-[10px] py-[6px] text-left transition ${
                        isActive ? pillActive : pillInactive
                      }`}
                    >
                      <span className="text-[12px] font-semibold leading-[16px]">
                        {preset.label}
                      </span>
                      <span
                        className={`mt-[2px] text-[11px] leading-[15px] ${
                          isActive
                            ? "text-zinc-200 dark:text-zinc-900"
                            : "text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        {preset.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-[8px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                Examples use hypothetical placeholder totals only — not third-party vendor list
                prices. Replace each category with your real monthly billing statements.
              </p>
            </div>

            {/* Agency team seats + active client locations */}
            <div className="grid min-w-0 grid-cols-1 gap-[12px] sm:grid-cols-2">
              <div className="space-y-[8px] rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-col gap-[6px]">
                  <label
                    htmlFor={`${baseId}-seats-input`}
                    className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
                  >
                    1. Internal agency seats
                  </label>
                  <div className="flex items-center gap-[6px]">
                    <button
                      type="button"
                      aria-label="Decrease internal agency staff seats"
                      disabled={evaluation.staffSeats <= MIN_STAFF_SEATS}
                      onClick={() => commitSeats(evaluation.staffSeats - 1)}
                      className={stepperClass}
                    >
                      <Minus className="h-[16px] w-[16px]" aria-hidden="true" />
                    </button>
                    <input
                      id={`${baseId}-seats-input`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      value={staffDraft}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, "");
                        setStaffDraft(raw);
                        if (raw.length > 0) {
                          const parsed = Number.parseInt(raw, 10);
                          if (Number.isFinite(parsed) && parsed >= MIN_STAFF_SEATS) {
                            const clamped = clampStaffSeats(parsed);
                            localInteractedRef.current = true;
                            lastLocalSeatsRef.current = clamped;
                            if (!isControlledSeats) {
                              setUncontrolledSeats(clamped);
                            }
                            onStaffSeatsChange?.(clamped);
                            onPlanChange?.(
                              evaluateRoiWorksheet({ staffSeats: clamped }).recommendation.planId,
                            );
                          }
                        }
                      }}
                      onBlur={() =>
                        commitSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS);
                        }
                      }}
                      className="h-[44px] w-[78px] rounded-xl border border-black/15 bg-white px-[8px] text-center text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      aria-label="Increase internal agency staff seats"
                      disabled={evaluation.staffSeats >= MAX_STAFF_SEATS_INPUT}
                      onClick={() => commitSeats(evaluation.staffSeats + 1)}
                      className={stepperClass}
                    >
                      <Plus className="h-[16px] w-[16px]" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div
                  className="flex flex-wrap gap-[6px]"
                  role="group"
                  aria-label="Worksheet staff seat presets"
                >
                  {STAFF_SEAT_PRESETS.map((preset) => {
                    const isActive =
                      preset === 101
                        ? evaluation.staffSeats > 100
                        : evaluation.staffSeats === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => commitSeats(preset)}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold tabular-nums transition ${
                          isActive ? pillActive : pillInactive
                        }`}
                      >
                        {preset === 101 ? "100+" : preset}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                  {syncedSiblingLabel
                    ? `Synced with ${syncedSiblingLabel} above. Maps automatically to Starter (1–3), Agency Pro (4–15), or Enterprise (16–100).`
                    : "Maps automatically to Starter (1–3), Agency Pro (4–15), or Enterprise (16–100)."}
                </p>
              </div>

              <div className="space-y-[8px] rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-col gap-[6px]">
                  <label
                    htmlFor={`${baseId}-locations-input`}
                    className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100"
                  >
                    2. Active client locations / accounts
                  </label>
                  <div className="flex items-center gap-[6px]">
                    <button
                      type="button"
                      aria-label="Decrease active client locations"
                      disabled={evaluation.clientLocations <= MIN_CLIENT_LOCATIONS}
                      onClick={() => commitLocations(evaluation.clientLocations - 1)}
                      className={stepperClass}
                    >
                      <Minus className="h-[16px] w-[16px]" aria-hidden="true" />
                    </button>
                    <input
                      id={`${baseId}-locations-input`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      value={locationsDraft}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, "");
                        setLocationsDraft(raw);
                        if (raw.length > 0) {
                          const parsed = Number.parseInt(raw, 10);
                          if (Number.isFinite(parsed) && parsed >= MIN_CLIENT_LOCATIONS) {
                            localInteractedRef.current = true;
                            setClientLocations(clampClientLocations(parsed));
                          }
                        }
                      }}
                      onBlur={() =>
                        commitLocations(
                          Number.parseInt(locationsDraft, 10) || MIN_CLIENT_LOCATIONS,
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitLocations(
                            Number.parseInt(locationsDraft, 10) || MIN_CLIENT_LOCATIONS,
                          );
                        }
                      }}
                      className="h-[44px] w-[78px] rounded-xl border border-black/15 bg-white px-[8px] text-center text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      aria-label="Increase active client locations"
                      disabled={evaluation.clientLocations >= MAX_CLIENT_LOCATIONS}
                      onClick={() => commitLocations(evaluation.clientLocations + 1)}
                      className={stepperClass}
                    >
                      <Plus className="h-[16px] w-[16px]" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div
                  className="flex flex-wrap gap-[6px]"
                  role="group"
                  aria-label="Active client location presets"
                >
                  {CLIENT_LOCATION_PRESETS.map((preset) => {
                    const isActive = evaluation.clientLocations === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => commitLocations(preset)}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold tabular-nums transition ${
                          isActive ? pillActive : pillInactive
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                  Client workspaces &amp; external /portal users never bump your tier price ($0
                  extra).
                </p>
              </div>
            </div>

            {/* 5 user-entered monthly tool invoice categories */}
            <div className="space-y-[10px] rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
              <div>
                <h3 className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100">
                  3. Your current monthly tool invoices ($/mo, default $0)
                </h3>
                <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                  Enter only monthly spend for workflows you plan to replace — keep third-party
                  rank/backlink databases, citation trackers, paid-ads BI, or native social
                  auto-publishers out.
                </p>
              </div>

              <div className="space-y-[8px]">
                {ROI_SPEND_CATEGORIES.map((category) => {
                  const inputId = `${baseId}-spend-${category.id}`;
                  return (
                    <div
                      key={category.id}
                      className="flex flex-col gap-[8px] rounded-xl border border-black/[0.06] bg-white p-[10px] sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-zinc-900"
                    >
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={inputId}
                          className="block text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
                        >
                          {category.label}
                        </label>
                        <p className="mt-[2px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                          {category.mcModule} ·{" "}
                          <code className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                            {category.routeHint}
                          </code>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-[6px]">
                        <span
                          aria-hidden="true"
                          className="text-[14px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          $
                        </span>
                        <input
                          id={inputId}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          spellCheck={false}
                          aria-label={`${category.label} current monthly spend in USD`}
                          value={spendDrafts[category.id]}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^\d]/g, "");
                            setSpendDrafts((prev) => ({ ...prev, [category.id]: raw }));
                            localInteractedRef.current = true;
                            setUsingIllustrativeExample(false);
                            if (raw.length === 0) {
                              setMonthlySpend((prev) => ({ ...prev, [category.id]: 0 }));
                            } else {
                              const parsed = Number.parseInt(raw, 10);
                              if (Number.isFinite(parsed)) {
                                setMonthlySpend((prev) => ({
                                  ...prev,
                                  [category.id]: clampCategoryMonthlyUsd(parsed),
                                }));
                              }
                            }
                          }}
                          onBlur={() =>
                            commitCategorySpend(
                              category.id,
                              Number.parseInt(spendDrafts[category.id], 10) || 0,
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              commitCategorySpend(
                                category.id,
                                Number.parseInt(spendDrafts[category.id], 10) || 0,
                              );
                            }
                          }}
                          className="h-[44px] w-[108px] rounded-xl border border-black/15 bg-[#FCFCF9] px-[10px] text-right text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-white dark:focus-visible:outline-sky-400"
                        />
                        <span className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                          /mo
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                Max {formatUsdWhole(MAX_CATEGORY_MONTHLY_USD)}/mo per category. Entered numbers
                stay strictly in your browser and are never transmitted or logged.
              </p>
            </div>

            {/* Optional reclaimed capacity inputs (strictly separated from software invoice delta) */}
            <div className="space-y-[10px] rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
              <div className="flex items-start gap-[8px]">
                <Clock
                  className="mt-[2px] h-[16px] w-[16px] shrink-0 text-sky-700 dark:text-sky-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h3 className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-zinc-100">
                    4. Optional reclaimed delivery time (default 0 · separate from invoice math)
                  </h3>
                  <p className="mt-[2px] text-[12px] leading-[17px] text-zinc-600 dark:text-zinc-400">
                    Model manual reporting/triage hours you expect to reclaim per location each
                    month. Never blended into software invoice difference.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-2">
                <div className="flex flex-col gap-[6px]">
                  <label
                    htmlFor={`${baseId}-hours-input`}
                    className="text-[12px] font-semibold leading-[16px] text-zinc-800 dark:text-zinc-200"
                  >
                    Hours saved per location/month (0–{MAX_HOURS_SAVED_PER_LOCATION})
                  </label>
                  <div className="flex items-center gap-[6px]">
                    <input
                      id={`${baseId}-hours-input`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      spellCheck={false}
                      value={hoursDraft}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d.]/g, "");
                        const parts = cleaned.split(".");
                        const normalized =
                          parts.length > 2
                            ? `${parts[0]}.${parts.slice(1).join("")}`
                            : cleaned;
                        setHoursDraft(normalized);
                        localInteractedRef.current = true;
                        if (normalized === "" || normalized === ".") {
                          setHoursSaved(0);
                        } else {
                          setHoursSaved(clampHoursSavedPerLocation(normalized));
                        }
                      }}
                      onBlur={() => commitHoursSaved(hoursDraft)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitHoursSaved(hoursDraft);
                        }
                      }}
                      className="h-[44px] w-[108px] rounded-xl border border-black/15 bg-white px-[10px] text-right text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <span className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                      hrs/loc
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-[6px]">
                  <label
                    htmlFor={`${baseId}-rate-input`}
                    className="text-[12px] font-semibold leading-[16px] text-zinc-800 dark:text-zinc-200"
                  >
                    Optional billable rate ($0–${MAX_HOURLY_RATE_USD}/hr)
                  </label>
                  <div className="flex items-center gap-[6px]">
                    <span
                      aria-hidden="true"
                      className="text-[14px] font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      $
                    </span>
                    <input
                      id={`${baseId}-rate-input`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      value={hourlyRateDraft}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d]/g, "");
                        setHourlyRateDraft(raw);
                        localInteractedRef.current = true;
                        if (raw.length === 0) {
                          setHourlyRate(0);
                        } else {
                          const parsed = Number.parseInt(raw, 10);
                          if (Number.isFinite(parsed)) {
                            setHourlyRate(clampHourlyRateUsd(parsed));
                          }
                        }
                      }}
                      onBlur={() =>
                        commitHourlyRate(Number.parseInt(hourlyRateDraft, 10) || 0)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          commitHourlyRate(Number.parseInt(hourlyRateDraft, 10) || 0);
                        }
                      }}
                      className="h-[44px] w-[108px] rounded-xl border border-black/15 bg-white px-[10px] text-right text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <span className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                      /hr
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: zero-CLS worksheet output card */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[16px] sm:p-[20px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="space-y-[14px]">
              {/* Stacked zero-CLS illustrative-placeholder status banner */}
              <div className="grid min-w-0 grid-cols-1">
                <div
                  aria-hidden={!showIllustrativeBadge ? "true" : undefined}
                  className={`col-start-1 row-start-1 flex items-start gap-[8px] rounded-xl border border-amber-300 bg-amber-50 px-[10px] py-[8px] text-[12px] font-medium leading-[17px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 ${
                    showIllustrativeBadge
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <Info className="mt-[1px] h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>
                    Illustrative placeholders active — replace with your actual monthly invoices.
                  </span>
                </div>
                <div
                  aria-hidden={showIllustrativeBadge ? "true" : undefined}
                  className={`col-start-1 row-start-1 flex items-start gap-[8px] rounded-xl border border-black/[0.08] bg-white px-[10px] py-[8px] text-[12px] font-medium leading-[17px] text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 ${
                    !showIllustrativeBadge
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <CheckCircle2
                    className="mt-[1px] h-[15px] w-[15px] shrink-0 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    User-entered worksheet mode — zero vendor estimates, 100% live PLANS rates.
                  </span>
                </div>
              </div>

              {/* Recommended Mission Control OS Plan Header */}
              <div className="rounded-xl border border-black/[0.08] bg-white p-[14px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-[6px]">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                    Recommended Mission Control OS tier
                  </p>
                  <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                    {rec.exceedsEnterpriseSeats
                      ? "100+ custom volume"
                      : `${rec.includedStaffSeats} staff seats included`}
                  </span>
                </div>

                <div className="mt-[8px] flex flex-wrap items-baseline justify-between gap-[8px]">
                  <p className="text-[20px] font-bold leading-[26px] tracking-tight text-zinc-900 dark:text-white">
                    {rec.plan.label}
                  </p>
                  <p className="text-[28px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                    {formatUsdWhole(evaluation.mcMonthlyUsd)}
                    <span className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400">
                      /mo{rec.exceedsEnterpriseSeats ? " + custom" : ""}
                    </span>
                  </p>
                </div>

                <div className="mt-[8px] grid grid-cols-2 gap-[8px] border-t border-black/[0.06] pt-[8px] text-[12px] leading-[17px] dark:border-white/10">
                  <div>
                    <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Mission Control OS annual
                    </p>
                    <p className="mt-[2px] min-h-[34px] font-semibold tabular-nums text-zinc-900 dark:text-white">
                      {evaluation.mcAnnualUsd !== null
                        ? `${formatUsdWhole(evaluation.mcAnnualUsd)}/yr`
                        : "Custom Enterprise quote"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Your entered stack total
                    </p>
                    <p className="mt-[2px] min-h-[34px] font-semibold tabular-nums text-zinc-900 dark:text-white">
                      {formatUsdWhole(evaluation.currentStackMonthlyUsd)}/mo ·{" "}
                      {formatUsdWhole(evaluation.currentStackAnnualUsd)}/yr
                    </p>
                  </div>
                </div>
              </div>

              {/* Zero-CLS stacked Software Invoice Comparison Verdict (all 5 states in 1 grid cell) */}
              <div className="grid min-w-0 grid-cols-1">
                {/* Outcome 1: unentered */}
                <div
                  aria-hidden={outcome !== "unentered" ? "true" : undefined}
                  className={`col-start-1 row-start-1 rounded-xl border border-black/[0.08] bg-white p-[14px] dark:border-white/10 dark:bg-zinc-900 ${
                    outcome === "unentered"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400">
                    Software invoice comparison
                  </p>
                  <p className="mt-[6px] text-[18px] font-bold leading-[24px] text-zinc-900 dark:text-white">
                    Enter your current monthly tool invoices
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                    Type your actual monthly spend on the left (or load an illustrative placeholder)
                    to compare your current stack against {rec.plan.label} (
                    {formatUsdWhole(evaluation.mcMonthlyUsd)}/mo).
                  </p>
                </div>

                {/* Outcome 2: lower_with_mc */}
                <div
                  aria-hidden={outcome !== "lower_with_mc" ? "true" : undefined}
                  className={`col-start-1 row-start-1 rounded-xl border border-emerald-300 bg-emerald-50/80 p-[14px] dark:border-emerald-700 dark:bg-emerald-950/60 ${
                    outcome === "lower_with_mc"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-emerald-800 dark:text-emerald-200">
                    Estimated monthly software reduction
                  </p>
                  <p className="mt-[6px] text-[24px] font-bold leading-[28px] tabular-nums text-emerald-900 dark:text-emerald-100">
                    {formatUsdWhole(Math.max(0, evaluation.netMonthlyDifferenceUsd ?? 0))}/mo less
                    <span className="ml-[8px] text-[13px] font-semibold text-emerald-800 dark:text-emerald-200">
                      ({formatUsdWhole(Math.max(0, evaluation.netAnnualDifferenceUsd ?? 0))}/yr)
                    </span>
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-emerald-900/90 dark:text-emerald-100/90">
                    Based strictly on your entered stack total (
                    {formatUsdWhole(evaluation.currentStackMonthlyUsd)}/mo) minus {rec.plan.label} (
                    {formatUsdWhole(evaluation.mcMonthlyUsd)}/mo).
                  </p>
                </div>

                {/* Outcome 3: even */}
                <div
                  aria-hidden={outcome !== "even" ? "true" : undefined}
                  className={`col-start-1 row-start-1 rounded-xl border border-sky-300 bg-sky-50/80 p-[14px] dark:border-sky-700 dark:bg-sky-950/60 ${
                    outcome === "even"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-sky-900 dark:text-sky-200">
                    Software invoice comparison
                  </p>
                  <p className="mt-[6px] text-[18px] font-bold leading-[24px] text-sky-950 dark:text-sky-100">
                    Matches your current entered stack cost ($0/mo difference)
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-sky-900/90 dark:text-sky-200/90">
                    Same monthly software outlay ({formatUsdWhole(evaluation.mcMonthlyUsd)}/mo),
                    consolidated into one multi-tenant workspace with $0 external Client Portal
                    seats.
                  </p>
                </div>

                {/* Outcome 4: current_costs_less */}
                <div
                  aria-hidden={outcome !== "current_costs_less" ? "true" : undefined}
                  className={`col-start-1 row-start-1 rounded-xl border border-amber-300 bg-amber-50/80 p-[14px] dark:border-amber-700 dark:bg-amber-950/60 ${
                    outcome === "current_costs_less"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-amber-900 dark:text-amber-200">
                    Honest software comparison
                  </p>
                  <p className="mt-[6px] text-[18px] font-bold leading-[24px] text-amber-950 dark:text-amber-100">
                    Your current entered stack costs less (+
                    {formatUsdWhole(Math.abs(evaluation.netMonthlyDifferenceUsd ?? 0))}/mo)
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-amber-900/90 dark:text-amber-200/90">
                    {rec.plan.label} ({formatUsdWhole(evaluation.mcMonthlyUsd)}/mo) is{" "}
                    {formatUsdWhole(Math.abs(evaluation.netAnnualDifferenceUsd ?? 0))}/yr above your
                    entered invoices — only switch if consolidation, local crawling, and $0 Client
                    Portal seats justify the delta.
                  </p>
                </div>

                {/* Outcome 5: custom_volume (>100 seats) */}
                <div
                  aria-hidden={outcome !== "custom_volume" ? "true" : undefined}
                  className={`col-start-1 row-start-1 rounded-xl border border-sky-300 bg-sky-50/80 p-[14px] dark:border-sky-700 dark:bg-sky-950/60 ${
                    outcome === "custom_volume"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-sky-900 dark:text-sky-200">
                    Custom Enterprise volume (100+ seats)
                  </p>
                  <p className="mt-[6px] text-[18px] font-bold leading-[24px] text-sky-950 dark:text-sky-100">
                    Custom Enterprise quote required above 100 staff seats
                  </p>
                  <p className="mt-[4px] text-[12px] leading-[18px] text-sky-900/90 dark:text-sky-200/90">
                    Enterprise includes 100 Clerk staff seats at $699/mo. Net savings and
                    per-location math are paused for {evaluation.staffSeats} seats so we never
                    overstate volume pricing.
                  </p>
                </div>
              </div>

              {/* Per-Location Effective Cost + Optional Reclaimed Capacity (strictly separated) */}
              <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-2">
                <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                    Effective cost / client location
                  </p>
                  <p className="mt-[4px] text-[20px] font-bold leading-[26px] tabular-nums text-zinc-900 dark:text-white">
                    {evaluation.mcCostPerLocationMonthlyUsd !== null
                      ? `${formatUsdExact(evaluation.mcCostPerLocationMonthlyUsd)}/loc`
                      : "Custom quote"}
                  </p>
                  <p className="mt-[4px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    {evaluation.mcCostPerLocationMonthlyUsd !== null
                      ? `${formatUsdWhole(evaluation.mcMonthlyUsd)} ÷ ${evaluation.clientLocations} ${
                          evaluation.clientLocations === 1 ? "location" : "locations"
                        } · $0 crawl fees`
                      : `For ${evaluation.clientLocations} locations at ${evaluation.staffSeats} seats`}
                  </p>
                  <p className="mt-[2px] text-[11px] font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                    {evaluation.currentCostPerLocationMonthlyUsd !== null
                      ? `Entered stack: ${formatUsdExact(evaluation.currentCostPerLocationMonthlyUsd)}/loc`
                      : "Entered stack: $0.00/loc"}
                  </p>
                </div>

                <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                    Optional reclaimed capacity
                  </p>
                  <p className="mt-[4px] text-[20px] font-bold leading-[26px] tabular-nums text-zinc-900 dark:text-white">
                    {formatHours(evaluation.monthlyHoursReclaimed)} hrs/mo
                  </p>
                  <p className="mt-[4px] text-[11px] leading-[16px] tabular-nums text-zinc-600 dark:text-zinc-400">
                    {formatHours(evaluation.annualHoursReclaimed)} hrs/yr across{" "}
                    {evaluation.clientLocations}{" "}
                    {evaluation.clientLocations === 1 ? "location" : "locations"}
                  </p>
                  <p className="mt-[2px] text-[11px] font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                    {evaluation.monthlyCapacityValueUsd !== null
                      ? `Self-entered rate: ${formatUsdWhole(evaluation.monthlyCapacityValueUsd)}/mo`
                      : "Separate from software invoices"}
                  </p>
                </div>
              </div>
            </div>

            {/* Zero-PII Plan-Attributed CTA + Fixed Helper Slot */}
            <div className="mt-[16px] space-y-[8px]">
              {rec.exceedsEnterpriseSeats ? (
                <a
                  href={`mailto:${ESTIMATOR_SALES_EMAIL}?subject=${encodeURIComponent(
                    ROI_STATIC_ENTERPRISE_MAILTO_SUBJECT,
                  )}`}
                  className={primaryCtaClass}
                >
                  <Mail className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  <span>Contact {ESTIMATOR_SALES_EMAIL}</span>
                </a>
              ) : auth.needsAgencySetup ? (
                <Link to="/select-agency" search={ctaSearch} className={primaryCtaClass}>
                  <span>{standardCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                  <span>{standardCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                  <span>{standardCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              )}

              <div className="grid min-w-0 grid-cols-1 text-center text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                <p
                  aria-hidden={!rec.exceedsEnterpriseSeats ? "true" : undefined}
                  className={`col-start-1 row-start-1 ${
                    rec.exceedsEnterpriseSeats
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Email{" "}
                  <span className="font-semibold text-zinc-900 dark:text-zinc-200">
                    {ESTIMATOR_SALES_EMAIL}
                  </span>{" "}
                  for 100+ seats, or{" "}
                  <Link
                    to={
                      auth.needsAgencySetup
                        ? "/select-agency"
                        : auth.isReadySignedIn
                          ? "/app/settings"
                          : "/sign-up"
                    }
                    search={buildMarketingSearch("enterprise", effectiveAttributionSource)}
                    tabIndex={rec.exceedsEnterpriseSeats ? undefined : -1}
                    className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    start on Enterprise (100 seats) now
                  </Link>
                  .
                </p>
                <p
                  aria-hidden={rec.exceedsEnterpriseSeats ? "true" : undefined}
                  className={`col-start-1 row-start-1 ${
                    !rec.exceedsEnterpriseSeats
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Explore free without a card — your monthly tool invoices, reclaimed hours, and
                  hourly rate are never placed in URL params or analytics.
                </p>
              </div>

              {/* Pure-client Shareable ROI Scenario Link & Partner-Ready Proposal Markdown Export */}
              <div className="min-w-0 rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-[6px]">
                  <p className="text-[12px] font-semibold leading-[16px] text-zinc-900 dark:text-zinc-100">
                    Share internally with partners
                  </p>
                  <div className="grid min-w-0 grid-cols-1 text-left sm:text-right">
                    <span
                      aria-hidden={statusHeader !== "idle" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                        statusHeader === "idle"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Link or Markdown for Slack
                    </span>
                    <span
                      aria-hidden={statusHeader !== "copied_link" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                        statusHeader === "copied_link"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Copied ROI scenario link
                    </span>
                    <span
                      aria-hidden={statusHeader !== "copied_markdown" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                        statusHeader === "copied_markdown"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Copied Markdown summary
                    </span>
                    <span
                      aria-hidden={statusHeader !== "manual_link" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                        statusHeader === "manual_link"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Select &amp; copy link below
                    </span>
                    <span
                      aria-hidden={statusHeader !== "manual_markdown" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                        statusHeader === "manual_markdown"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Select &amp; copy below
                    </span>
                  </div>
                </div>

                <div className="mt-[8px] grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-1">
                  <button
                    ref={copyLinkButtonRef}
                    type="button"
                    aria-expanded={linkFallbackOpen}
                    aria-controls={shareLinkPanelId}
                    aria-label={
                      linkCopyState === "copied"
                        ? "Copied ROI scenario link to clipboard"
                        : "Copy ROI scenario link"
                    }
                    onClick={() => void handleCopyScenarioLink()}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-[#FCFCF9] px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:col-span-2 lg:col-span-1 dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={linkCopyState === "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                          linkCopyState === "copied"
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <Link2 className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy ROI scenario link</span>
                      </span>
                      <span
                        aria-hidden={linkCopyState !== "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                          linkCopyState === "copied"
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copied ROI scenario link</span>
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={
                      markdownCopyState === "copied"
                        ? "Copied summary — partner-ready Markdown proposal"
                        : "Copy proposal summary — Markdown"
                    }
                    onClick={() => void handleCopyProposal()}
                    className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-[#FCFCF9] px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={markdownCopyState === "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                          markdownCopyState === "copied"
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy proposal summary</span>
                      </span>
                      <span
                        aria-hidden={markdownCopyState !== "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                          markdownCopyState === "copied"
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copied summary</span>
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={previewOpen}
                    aria-controls={markdownPanelId}
                    onClick={() => setPreviewOpen((prev) => !prev)}
                    className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={previewOpen ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                          previewOpen
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Preview Markdown</span>
                      </span>
                      <span
                        aria-hidden={!previewOpen ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                          previewOpen
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Hide Markdown</span>
                      </span>
                    </span>
                  </button>
                </div>

                <p className="mt-[8px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                  Scenario links share only staff seat and location counts — recipients always start
                  with all 5 monthly invoice fields, hours, and hourly rate reset to $0 / 0.
                </p>

                {/* Tier-3 clipboard-denied canonical share-URL fallback (rendered below entire button grid) */}
                <div
                  id={shareLinkPanelId}
                  ref={linkFallbackContainerRef}
                  hidden={!linkFallbackOpen}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      dismissLinkFallback(true);
                    }
                  }}
                  onBlur={(e) => {
                    if (
                      !e.relatedTarget ||
                      linkFallbackContainerRef.current?.contains(e.relatedTarget as Node)
                    ) {
                      return;
                    }
                    dismissLinkFallback(false);
                  }}
                  className={linkFallbackOpen ? "mt-[10px] min-w-0 space-y-[6px]" : "hidden"}
                >
                  <div className="flex min-w-0 flex-col gap-[6px] sm:flex-row sm:items-center">
                    <input
                      ref={linkInputRef}
                      type="text"
                      readOnly
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Shareable ROI scenario URL — press Command+C or Control+C to copy, Escape to hide"
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="scroll-mt-28 lg:scroll-mt-20 block min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-zinc-500 bg-[#FCFCF9] px-[10px] py-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => dismissLinkFallback(true)}
                      className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[4px] rounded-xl border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:w-auto dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                    >
                      <X className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      <span>Hide link</span>
                    </button>
                  </div>
                  <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical seat &amp;
                    location URL (no invoice amounts included), or press Esc to hide.
                  </p>
                </div>

                <div
                  id={markdownPanelId}
                  hidden={!previewOpen}
                  className={previewOpen ? "mt-[10px]" : "hidden"}
                >
                  <textarea
                    ref={markdownTextareaRef}
                    readOnly
                    rows={10}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Partner-ready agency stack proposal Markdown summary"
                    value={proposalMarkdown}
                    onFocus={(e) => e.currentTarget.select()}
                    className="scroll-mt-28 lg:scroll-mt-20 block w-full min-w-0 resize-y rounded-xl border border-zinc-500 bg-[#FCFCF9] p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                  />
                  <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Pure-client export grounded in live PLANS tiers — zero network requests, zero
                    PII.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated polite status regions — numeric updates & clipboard export never collide */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {exportAnnouncement}
        </p>
      </div>
    </section>
  );
}
