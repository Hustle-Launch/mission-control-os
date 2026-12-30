import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Link2,
  UsersRound,
  X,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  buildMigrationChecklistBridgeSearches,
  buildMigrationChecklistShareUrl,
  CHECKLIST_ITEM_IDS,
  evaluateMigrationReadiness,
  formatMigrationChecklistMarkdown,
  MIGRATION_CHECKLIST_ITEMS,
  MIGRATION_SEAT_BANDS,
  normalizeChecklistItemIds,
  normalizeChecklistSeatsQuery,
  normalizeMigrationChecklistRoute,
  normalizeMigrationSeatBand,
  serializeChecklistStepsParam,
  type MigrationChecklistItemId,
  type MigrationChecklistRoute,
  type ReadinessStageId,
} from "@/lib/migration-checklist";
import { PLAN_ORDER, PLANS, type PlanId } from "../../../convex/lib/plans";

type ExportCopyState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

const STAGE_COPY: Record<ReadinessStageId, { readonly badge: string; readonly note: string }> = {
  starting: {
    badge: "Not started · 0 of 5",
    note: "Tick off what your agency already has ready to map your switch in under 60 seconds.",
  },
  in_progress: {
    badge: "Core scope mapped",
    note: "Great start — confirm the remaining operational checks below or launch free anytime.",
  },
  nearly_ready: {
    badge: "Nearly launch-ready",
    note: "Your agency workspace, staff seats, and client boundaries are nearly lined up.",
  },
  ready: {
    badge: "Ready to launch today",
    note: "All five migration checks confirmed — spin up your Clerk Org and Self Client now.",
  },
};

const STAGE_ORDER: ReadonlyArray<ReadinessStageId> = [
  "starting",
  "in_progress",
  "nearly_ready",
  "ready",
];

/**
 * Interactive pure-client Agency Switch & Launch Readiness Checklist (`#migration-checklist`).
 * Embedded on `/docs` (`docs_checklist`) and `/for-agencies` (`for_agencies_checklist`).
 */
export function MigrationReadinessChecklist({
  auth,
  initialPlan = null,
  initialCheckedIds = null,
  shareRoute = "/docs",
  seats = null,
  controlledPlan = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource,
  incomingAttributionSource = null,
  genericHubSource = null,
  secondaryTarget = "pricing",
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialCheckedIds?: ReadonlyArray<MigrationChecklistItemId> | null;
  shareRoute?: MigrationChecklistRoute;
  seats?: number | null;
  controlledPlan?: PlanId | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  secondaryTarget?: "pricing" | "docs";
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const initialStepsKey = serializeChecklistStepsParam(initialCheckedIds);
  const safeShareRoute = normalizeMigrationChecklistRoute(shareRoute);
  const safeSeats = normalizeChecklistSeatsQuery(seats);

  const [checkedIds, setCheckedIds] = useState<ReadonlyArray<MigrationChecklistItemId>>(() =>
    normalizeChecklistItemIds(initialCheckedIds ?? []),
  );
  const [uncontrolledBand, setUncontrolledBand] = useState<PlanId>(() =>
    normalizeMigrationSeatBand(initialPlan),
  );
  const [liveStatus, setLiveStatus] = useState("");
  const [markdownCopyState, setMarkdownCopyState] = useState<ExportCopyState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<ExportCopyState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");

  const prevInitialStepsKeyRef = useRef<string | null>(initialStepsKey);
  const prevInitialPlanRef = useRef<PlanId | null>(initialPlan);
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

  // Sync checked steps silently when URL `?steps=` changes via SPA/Back-Forward navigation
  useEffect(() => {
    if (initialStepsKey !== prevInitialStepsKeyRef.current) {
      prevInitialStepsKeyRef.current = initialStepsKey;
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
      setCheckedIds(normalizeChecklistItemIds(initialCheckedIds ?? []));
    }
  }, [initialStepsKey, initialCheckedIds]);

  // Sync uncontrolled seat band when initialPlan changes on standalone mounts
  useEffect(() => {
    if (initialPlan !== prevInitialPlanRef.current) {
      prevInitialPlanRef.current = initialPlan;
      setUncontrolledBand(normalizeMigrationSeatBand(initialPlan));
    }
  }, [initialPlan]);

  const effectiveBand: PlanId = controlledPlan
    ? normalizeMigrationSeatBand(controlledPlan)
    : uncontrolledBand;

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );

  const summary = useMemo(
    () => evaluateMigrationReadiness(checkedIds, effectiveBand),
    [checkedIds, effectiveBand],
  );
  const checkedSet = useMemo(
    () => new Set<MigrationChecklistItemId>(summary.checkedIds),
    [summary.checkedIds],
  );

  const { ctaSearch, pricingEstimatorSearch, compareRoiSearch, forwardedSeats } =
    buildMigrationChecklistBridgeSearches({
      planId: summary.planId,
      src: effectiveAttributionSource,
      seats: safeSeats,
    });

  const shareUrl = useMemo(
    () =>
      buildMigrationChecklistShareUrl({
        route: safeShareRoute,
        steps: summary.checkedIds,
        plan: summary.planId,
        seats: forwardedSeats,
        src: effectiveAttributionSource,
      }),
    [safeShareRoute, summary.checkedIds, summary.planId, forwardedSeats, effectiveAttributionSource],
  );

  const readinessMarkdown = useMemo(
    () =>
      formatMigrationChecklistMarkdown(summary, undefined, {
        route: safeShareRoute,
        seats: forwardedSeats,
      }),
    [summary, safeShareRoute, forwardedSeats],
  );

  // Reset stale copy feedback & close manual link fallback whenever checklist state, tier, or share URL changes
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
  }, [readinessMarkdown, shareUrl]);

  function handleSelectBand(planId: PlanId) {
    setUncontrolledBand(planId);
    onPlanChange?.(planId);
    const plan = PLANS[planId];
    setLiveStatus(
      `Selected ${plan.label} seat band ($${plan.priceMonthly} per month, up to ${plan.seats} staff seats plus unlimited Client Portal users at $0 extra).`,
    );
  }

  function handleToggleItem(id: MigrationChecklistItemId, title: string) {
    const isNowChecked = !checkedSet.has(id);
    const nextIds = isNowChecked
      ? [...summary.checkedIds, id]
      : summary.checkedIds.filter((item) => item !== id);
    setCheckedIds(nextIds);
    const nextSummary = evaluateMigrationReadiness(nextIds, effectiveBand);
    setLiveStatus(
      `${isNowChecked ? "Checked" : "Unchecked"} "${title}". ${nextSummary.checkedCount} of ${nextSummary.totalCount} launch checks ready (${nextSummary.percentComplete}%).`,
    );
  }

  function handleCheckAll() {
    setCheckedIds([...CHECKLIST_ITEM_IDS]);
    setLiveStatus(
      `All ${CHECKLIST_ITEM_IDS.length} of ${CHECKLIST_ITEM_IDS.length} launch readiness checks marked complete (100%).`,
    );
  }

  function handleReset() {
    if (summary.checkedCount === 0) {
      setLiveStatus(`Checklist is already at 0 of ${summary.totalCount} checks.`);
      return;
    }
    setCheckedIds([]);
    setLiveStatus(`Checklist reset to 0 of ${summary.totalCount} checks (0%).`);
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

  async function handleCopyChecklistLink() {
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
      schedulePoliteAnnouncement("Copied shareable launch readiness checklist link to clipboard.");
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
        "Clipboard unavailable. Shareable checklist URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
      );
    }
  }

  async function handleCopyReadiness() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(readinessMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement("Copied partner-ready Markdown launch readiness summary to clipboard.");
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
        "Clipboard unavailable. Partner-ready Markdown launch readiness preview opened below for manual copy.",
      );
    }
  }

  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-markdown-panel`;
  const isCurrent = auth.isReadySignedIn && activePlan === summary.planId;

  function resolvePrimaryCtaLabel(planId: PlanId): string {
    const plan = PLANS[planId];
    if (auth.isReadySignedIn && activePlan === planId) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${plan.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) return `Switch to ${plan.label} in Billing`;
    if (auth.isReadySignedIn) return `Activate ${plan.label} in Billing`;
    return `Start with ${plan.label} — $${plan.priceMonthly}/mo`;
  }

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[18px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[8px] rounded-full border border-zinc-500 bg-white px-[16px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:text-[14px] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {PLAN_ORDER.map((planId) => {
          const isSelected = summary.planId === planId;
          return (
            <span
              key={planId}
              aria-hidden={!isSelected ? "true" : undefined}
              className={`col-start-1 row-start-1 ${
                isSelected ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              {resolvePrimaryCtaLabel(planId)}
            </span>
          );
        })}
      </span>
      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
    </>
  );

  const allChecked = summary.checkedCount === summary.totalCount;

  return (
    <section
      id="migration-checklist"
      aria-labelledby={`${baseId}-migration-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[720px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <ClipboardCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Interactive switch &amp; launch readiness checklist</span>
          </p>
          <h2
            id={`${baseId}-migration-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Evaluate your agency switch to Mission Control OS in 60 seconds
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Select your internal staff seat band and tick the five shipped onboarding prerequisites
            below. External <code className="text-[12px]">/portal</code> stakeholders stay outside
            paid Clerk staff seats at $0 extra on every tier.
          </p>
        </div>

        <div className="mt-[24px] grid min-w-0 grid-cols-1 gap-[16px] rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] lg:grid-cols-[1.15fr_0.9fr] lg:items-stretch dark:border-white/10 dark:bg-zinc-900">
          {/* Left column: Seat band selector + 5 interactive checklist toggles */}
          <div className="flex min-w-0 flex-col gap-[16px]">
            <div>
              <h3
                id={`${baseId}-seat-band-label`}
                className="text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white"
              >
                1. Size your internal agency staff seats
              </h3>
              <div
                role="group"
                aria-labelledby={`${baseId}-seat-band-label`}
                className="mt-[8px] grid grid-cols-1 gap-[8px] sm:grid-cols-3"
              >
                {MIGRATION_SEAT_BANDS.map((band) => {
                  const isSelected = summary.planId === band.planId;
                  return (
                    <button
                      key={band.planId}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectBand(band.planId)}
                      className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-[10px] py-[8px] text-center transition ${
                        isSelected
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      <span className="text-[13px] font-semibold leading-[18px]">
                        {band.label} · ${band.plan.priceMonthly}/mo
                      </span>
                      <span
                        className={`mt-[2px] text-[11px] leading-[15px] tabular-nums ${
                          isSelected
                            ? "text-zinc-200 dark:text-zinc-900"
                            : "text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        {band.seatRangeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-[6px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                Need 100+ internal staff seats? Email{" "}
                <a
                  href={`mailto:${summary.salesEmail}?subject=${encodeURIComponent(
                    "Mission Control OS Enterprise (100+ agency staff seats)",
                  )}`}
                  className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-zinc-100 dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                >
                  {summary.salesEmail}
                </a>
                .
              </p>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-[8px]">
                <h3
                  id={`${baseId}-checklist-label`}
                  className="text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white"
                >
                  2. Confirm your five launch prerequisites
                </h3>
                <div
                  role="group"
                  aria-label="Checklist quick actions"
                  className="flex flex-wrap gap-[6px]"
                >
                  <button
                    type="button"
                    aria-pressed={allChecked}
                    onClick={handleCheckAll}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold leading-[16px] transition ${
                      allChecked
                        ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                        : "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    }`}
                  >
                    Check all 5
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-black/10 bg-white px-[12px] text-[12px] font-semibold leading-[16px] text-zinc-800 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div
                role="group"
                aria-labelledby={`${baseId}-checklist-label`}
                className="mt-[10px] space-y-[8px]"
              >
                {MIGRATION_CHECKLIST_ITEMS.map((item) => {
                  const isChecked = checkedSet.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => handleToggleItem(item.id, item.title)}
                      className={`flex min-h-[56px] w-full min-w-0 items-start gap-[10px] rounded-xl border p-[10px] text-left transition focus-visible:outline-[#0284c7] sm:p-[12px] dark:focus-visible:outline-sky-400 ${
                        isChecked
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/40"
                          : "border-black/[0.08] bg-[#FCFCF9] hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-950/50 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-[2px] inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-md border transition ${
                          isChecked
                            ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-zinc-950"
                            : "border-zinc-500 bg-white text-transparent dark:border-zinc-400 dark:bg-zinc-900"
                        }`}
                      >
                        <Check className="h-[14px] w-[14px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-[6px]">
                          <span className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                            {item.title}
                          </span>
                          <code className="rounded bg-black/[0.06] px-[6px] py-[1px] text-[11px] font-medium leading-[15px] text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
                            {item.routeHint}
                          </code>
                        </span>
                        <span className="mt-[4px] block text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                          {item.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column: Zero-CLS readiness summary + recommended PLANS tier + attributed CTA */}
          <div className="flex min-w-0 flex-col justify-between gap-[16px] rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] sm:p-[18px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="space-y-[14px]">
              {/* Readiness progress bar */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <h3
                    id={`${baseId}-progress-label`}
                    className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400"
                  >
                    Launch readiness
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] tabular-nums text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                    {summary.checkedCount} of {summary.totalCount} ({summary.percentComplete}%)
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-labelledby={`${baseId}-progress-label`}
                  aria-valuenow={summary.checkedCount}
                  aria-valuemin={0}
                  aria-valuemax={summary.totalCount}
                  aria-valuetext={`${summary.checkedCount} of ${summary.totalCount} checks completed (${summary.percentComplete}%)`}
                  className="mt-[8px] h-[8px] w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
                >
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all dark:bg-sky-400"
                    style={{ width: `${summary.percentComplete}%` }}
                  />
                </div>

                {/* 4-state CSS Grid overlap readiness banner (mathematical 0.0px CLS) */}
                <div className="mt-[10px] grid min-w-0 grid-cols-1">
                  {STAGE_ORDER.map((stage) => {
                    const isActiveStage = summary.stageId === stage;
                    return (
                      <div
                        key={stage}
                        aria-hidden={!isActiveStage ? "true" : undefined}
                        className={`col-start-1 row-start-1 min-w-0 rounded-xl border p-[10px] ${
                          stage === "ready"
                            ? "border-emerald-400 bg-emerald-50/80 dark:border-emerald-600 dark:bg-emerald-950/50"
                            : "border-black/[0.08] bg-white dark:border-white/10 dark:bg-zinc-900"
                        } ${
                          isActiveStage
                            ? "visible opacity-100"
                            : "invisible pointer-events-none select-none opacity-0"
                        }`}
                      >
                        <p className="flex items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                          <CheckCircle2
                            className={`h-[15px] w-[15px] shrink-0 ${
                              stage === "ready"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-sky-700 dark:text-sky-400"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{STAGE_COPY[stage].badge}</span>
                        </p>
                        <p className="mt-[4px] text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                          {STAGE_COPY[stage].note}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* 6-state CSS Grid overlap next-step cue (0.0px CLS across all 5 items + done) */}
                <div className="mt-[8px] grid min-w-0 grid-cols-1 rounded-xl border border-black/[0.06] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900">
                  {MIGRATION_CHECKLIST_ITEMS.map((item) => {
                    const isNext = summary.nextStepTitle === item.title;
                    return (
                      <p
                        key={item.id}
                        aria-hidden={!isNext ? "true" : undefined}
                        className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                          isNext ? "visible" : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <strong className="text-zinc-900 dark:text-white">Next up:</strong>{" "}
                        {item.title}
                      </p>
                    );
                  })}
                  <p
                    aria-hidden={summary.nextStepTitle !== null ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-emerald-800 dark:text-emerald-200 ${
                      summary.nextStepTitle === null
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <strong>All prerequisites mapped:</strong> Launch your workspace free and walk
                    through the 8-step <code className="text-[11px]">/onboarding</code> flow.
                  </p>
                </div>
              </div>

              {/* Recommended PLANS tier card (strictly driven by convex/lib/plans.ts) */}
              <div className="border-t border-black/[0.06] pt-[14px] dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                    Recommended flat tier
                  </p>
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                    {isCurrent ? "Current plan" : "Every module included"}
                  </span>
                </div>

                <div className="mt-[8px] grid min-w-0 grid-cols-1">
                  {MIGRATION_SEAT_BANDS.map((band) => {
                    const isSelected = summary.planId === band.planId;
                    return (
                      <div
                        key={band.planId}
                        aria-hidden={!isSelected ? "true" : undefined}
                        className={`col-start-1 row-start-1 min-w-0 ${
                          isSelected ? "visible" : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-[8px]">
                          <p className="text-[20px] font-bold leading-[26px] tracking-tight text-zinc-900 dark:text-white">
                            {band.plan.label}
                          </p>
                          <p className="text-[28px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                            ${band.plan.priceMonthly}
                            <span className="text-[14px] font-medium text-zinc-600 dark:text-zinc-400">
                              /mo
                            </span>
                          </p>
                        </div>
                        <p className="mt-[6px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                          {band.plan.summary} · up to{" "}
                          <strong className="text-zinc-900 dark:text-white">
                            {band.plan.seats} Clerk-synced staff seats
                          </strong>{" "}
                          + unlimited external <code className="text-[11px]">/portal</code> users at
                          $0 extra.
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3-Branch Auth-Aware Attributed CTA + ?seats= Continuity Bridges */}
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

              {secondaryTarget === "docs" ? (
                <Link to="/docs" search={ctaSearch} className={secondaryCtaClass}>
                  <span>Read Local Agent Quickstart</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              ) : null}

              <div className="grid min-w-0 grid-cols-1 gap-[8px]">
                <Link
                  to="/pricing"
                  hash="plan-estimator"
                  search={pricingEstimatorSearch}
                  className={secondaryCtaClass}
                >
                  <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Estimate Seats &amp; Pricing</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  to="/compare"
                  hash="roi-worksheet"
                  search={compareRoiSearch}
                  className={secondaryCtaClass}
                >
                  <Calculator className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span>Model your full stack ROI</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              </div>

              <p className="text-center text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                Explore free without a credit card — activate or change tiers anytime in the Stripe
                Billing Portal.
              </p>

              {/* Pure-client Partner-Ready Launch Readiness Link & Markdown Export */}
              <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-[6px]">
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
                      Copied checklist link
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
                        ? "Copied checklist link to clipboard"
                        : "Copy checklist link"
                    }
                    onClick={() => void handleCopyChecklistLink()}
                    className="scroll-mt-28 lg:scroll-mt-20 sm:col-span-2 lg:col-span-1 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-[#FCFCF9] px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={linkCopyState === "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                          linkCopyState === "copied"
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <Link2 className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy checklist link</span>
                      </span>
                      <span
                        aria-hidden={linkCopyState !== "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                          linkCopyState === "copied"
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copied checklist link</span>
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={
                      markdownCopyState === "copied"
                        ? "Copied summary — launch readiness Markdown"
                        : "Copy readiness summary as Markdown"
                    }
                    onClick={() => void handleCopyReadiness()}
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-[#FCFCF9] px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={markdownCopyState === "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                          markdownCopyState === "copied"
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy readiness summary</span>
                      </span>
                      <span
                        aria-hidden={markdownCopyState !== "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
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
                    className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[12px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-800 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={previewOpen ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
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
                        className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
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
                  Checklist links share only allowlisted step IDs, seat band, and optional staff
                  seat count — zero PII.
                </p>

                {/* Tier-3 clipboard-denied canonical share-URL fallback */}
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
                  <div className="flex min-w-0 flex-col gap-[6px] sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
                    <input
                      ref={linkInputRef}
                      type="text"
                      readOnly
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Shareable launch readiness checklist URL — press Command+C or Control+C to copy, Escape to hide"
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="scroll-mt-28 lg:scroll-mt-20 block min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-zinc-500 bg-[#FCFCF9] px-[10px] py-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => dismissLinkFallback(true)}
                      className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[4px] rounded-xl border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:w-auto lg:w-full dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                    >
                      <X className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      <span>Hide link</span>
                    </button>
                  </div>
                  <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical checklist URL,
                    or press Esc to hide.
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
                    aria-label="Partner-ready agency launch readiness Markdown summary"
                    value={readinessMarkdown}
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

        {/* Dedicated polite status regions — checklist toggles & clipboard export never collide */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {exportAnnouncement}
        </p>
      </div>
    </section>
  );
}
