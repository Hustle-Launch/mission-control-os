import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Calculator, Check, Copy, FileText, Mail, Minus, Plus } from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  clampStaffSeats,
  ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  STAFF_SEAT_PRESETS,
} from "@/lib/plan-estimator";
import {
  buildMarketingSearch,
  normalizePlanAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  ALL_STACK_CATEGORIES,
  DEFAULT_STACK_CATEGORIES,
  evaluateStackConsolidation,
  formatStackConsolidationMarkdown,
  STACK_CATEGORIES,
  type StackCategoryId,
} from "@/lib/stack-consolidation";
import type { PlanId } from "../../../convex/lib/plans";

type ExportCopyState = "idle" | "copied" | "manual";

export function StackConsolidationWidget({
  auth,
  initialPlan = null,
  staffSeats: controlledStaffSeats,
  onStaffSeatsChange,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource,
  showPortalEstimatorLink = false,
  showRoiWorksheetLink = false,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  staffSeats?: number;
  onStaffSeatsChange?: (seats: number) => void;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource: PlanAttributionSource;
  showPortalEstimatorLink?: boolean;
  showRoiWorksheetLink?: boolean;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const isControlledSeats = typeof controlledStaffSeats === "number";
  const [selectedIds, setSelectedIds] = useState<ReadonlyArray<StackCategoryId>>(
    () => DEFAULT_STACK_CATEGORIES,
  );
  const [uncontrolledSeats, setUncontrolledSeats] = useState<number>(() =>
    initialStaffSeatsForPlan(initialPlan),
  );
  const effectiveSeats = isControlledSeats
    ? clampStaffSeats(controlledStaffSeats)
    : uncontrolledSeats;
  const [staffDraft, setStaffDraft] = useState<string>(() => String(effectiveSeats));
  const [announcement, setAnnouncement] = useState<string>("");
  const [copyState, setCopyState] = useState<ExportCopyState>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");
  const localInteractedRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);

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

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals textarea
  useEffect(() => {
    if (manualFocusTick > 0 && pendingManualFocusRef.current && previewOpen) {
      pendingManualFocusRef.current = false;
      markdownTextareaRef.current?.focus();
      markdownTextareaRef.current?.select();
    }
  }, [manualFocusTick, previewOpen]);

  // Sync draft when controlled seat count updates from a sibling widget without firing local live announcements
  const lastLocalSeatsRef = useRef<number>(effectiveSeats);
  useEffect(() => {
    if (isControlledSeats && effectiveSeats !== lastLocalSeatsRef.current) {
      localInteractedRef.current = false;
      setStaffDraft(String(effectiveSeats));
      lastLocalSeatsRef.current = effectiveSeats;
    }
  }, [isControlledSeats, effectiveSeats]);

  const evaluation = useMemo(
    () => evaluateStackConsolidation(selectedIds, effectiveSeats),
    [selectedIds, effectiveSeats],
  );
  const selectedSet = useMemo(
    () => new Set<StackCategoryId>(evaluation.selectedCategoryIds),
    [evaluation.selectedCategoryIds],
  );
  const rec = evaluation.recommendation;
  const consolidationMarkdown = useMemo(
    () => formatStackConsolidationMarkdown(evaluation),
    [evaluation],
  );

  // Reset stale copy feedback whenever selected categories or staff seats change
  useEffect(() => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyState("idle");
    setExportAnnouncement("");
  }, [consolidationMarkdown]);

  // Polite live announcement only after local user interaction (debounced 200ms)
  useEffect(() => {
    if (!localInteractedRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const countPhrase =
      evaluation.toolsConsolidatedCount === 0
        ? "0 workflow categories selected; all 6 Mission Control OS modules remain included."
        : `${evaluation.toolsConsolidatedCount} fragmented tool ${
            evaluation.toolsConsolidatedCount === 1 ? "category" : "categories"
          } consolidated into 1 Mission Control OS workspace.`;
    const planPhrase = rec.exceedsEnterpriseSeats
      ? `Recommended: ${rec.plan.label} ($${rec.monthlyPrice}/mo for ${rec.includedStaffSeats} staff seats) plus custom seat volume via ${rec.salesEmail}.`
      : `Recommended: ${rec.plan.label} at $${rec.monthlyPrice} per month for up to ${rec.includedStaffSeats} staff seats.`;

    debounceRef.current = setTimeout(() => {
      if (localInteractedRef.current) {
        setAnnouncement(`${countPhrase} ${planPhrase}`);
      }
    }, 200);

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
    const nextRec = evaluateStackConsolidation(selectedIds, clamped).recommendation;
    onPlanChange?.(nextRec.planId);
  }

  function toggleCategory(id: StackCategoryId) {
    localInteractedRef.current = true;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function applyPreset(preset: ReadonlyArray<StackCategoryId>) {
    localInteractedRef.current = true;
    setSelectedIds(preset);
  }

  async function handleCopyConsolidation() {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setExportAnnouncement("");
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(consolidationMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setCopyState("copied");
      setExportAnnouncement(
        "Copied partner-ready Markdown stack consolidation summary to clipboard.",
      );
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopyState("idle");
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      pendingManualFocusRef.current = true;
      setCopyState("manual");
      setPreviewOpen(true);
      setManualFocusTick((n) => n + 1);
      setExportAnnouncement(
        "Clipboard unavailable. Partner-ready Markdown stack consolidation preview opened below for manual copy.",
      );
    }
  }

  const isCore4Active =
    evaluation.toolsConsolidatedCount === DEFAULT_STACK_CATEGORIES.length &&
    DEFAULT_STACK_CATEGORIES.every((id) => selectedSet.has(id));
  const isAll6Active = evaluation.toolsConsolidatedCount === ALL_STACK_CATEGORIES.length;

  const isCurrent = auth.isReadySignedIn && activePlan === rec.planId;
  const primaryCtaLabel = isCurrent
    ? "Manage in Billing Portal"
    : auth.isReadySignedIn && hasActiveSubscription
      ? `Switch to ${rec.plan.label} in Billing`
      : auth.isReadySignedIn
        ? `Activate ${rec.plan.label} in Billing`
        : `Start with ${rec.plan.label} — $${rec.monthlyPrice}/mo`;

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-3 text-center text-[14px] font-semibold text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-2.5 text-center text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const stepperClass =
    "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-black/10 bg-[#FCFCF9] text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-40 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";

  const safeAttributionSource = normalizePlanAttributionSource(attributionSource);
  const ctaSearch = buildMarketingSearch(rec.planId, safeAttributionSource);
  const enterpriseSearch = buildMarketingSearch("enterprise", safeAttributionSource);
  const markdownPanelId = `${baseId}-markdown-panel`;

  return (
    <section
      id="stack-consolidation"
      aria-labelledby="stack-consolidation-heading"
      className={`scroll-mt-28 lg:scroll-mt-20 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[700px] text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Interactive stack consolidation builder
          </p>
          <h2
            id="stack-consolidation-heading"
            className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Map the fragmented tools you want to replace
          </h2>
          <p className="mt-2.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
            Toggle the agency workflows scattered across separate logins and size your internal
            team seats. Every flat Mission Control OS tier includes all shipped modules plus
            unlimited external Client Portal users at $0 extra.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-[1.1fr_0.95fr] lg:items-stretch dark:border-white/10 dark:bg-zinc-900">
          {/* Left column: workflow toggles + team seats */}
          <div className="flex min-w-0 flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id={`${baseId}-categories-label`}
                  className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  1. Select workflows to consolidate
                </h3>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Workflow stack quick presets"
                >
                  <button
                    type="button"
                    aria-pressed={isCore4Active}
                    onClick={() => applyPreset(DEFAULT_STACK_CATEGORIES)}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold transition ${
                      isCore4Active
                        ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                        : "border-black/10 bg-[#FCFCF9] text-zinc-700 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    }`}
                  >
                    Core 4
                  </button>
                  <button
                    type="button"
                    aria-pressed={isAll6Active}
                    onClick={() => applyPreset(ALL_STACK_CATEGORIES)}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold transition ${
                      isAll6Active
                        ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                        : "border-black/10 bg-[#FCFCF9] text-zinc-700 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    }`}
                  >
                    Select all 6
                  </button>
                </div>
              </div>

              <div
                role="group"
                aria-labelledby={`${baseId}-categories-label`}
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {STACK_CATEGORIES.map((category) => {
                  const isSelected = selectedSet.has(category.id);
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleCategory(category.id)}
                      className={`flex min-h-[56px] min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-[#0284c7] dark:focus-visible:outline-sky-400 ${
                        isSelected
                          ? "border-zinc-900 bg-[#FCFCF9] ring-1 ring-zinc-900/15 dark:border-sky-400 dark:bg-zinc-800/80 dark:ring-sky-400/25"
                          : "border-black/10 bg-white hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-950/50 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold transition ${
                          isSelected
                            ? "border-zinc-900 bg-zinc-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950"
                            : "border-zinc-400 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-900"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold leading-5 text-zinc-900 dark:text-white">
                          {category.title}
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-4 text-zinc-600 dark:text-zinc-400">
                          {category.replacesLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact team seats control */}
            <div className="space-y-3 rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-4 dark:border-white/10 dark:bg-zinc-950/60">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor={`${baseId}-stack-seats-input`}
                  className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  2. Internal agency staff seats
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease internal agency staff seats"
                    disabled={effectiveSeats <= MIN_STAFF_SEATS}
                    onClick={() => commitSeats(effectiveSeats - 1)}
                    className={stepperClass}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <input
                    id={`${baseId}-stack-seats-input`}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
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
                            evaluateStackConsolidation(selectedIds, clamped).recommendation.planId,
                          );
                        }
                      }
                    }}
                    onBlur={() => commitSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        commitSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS);
                      }
                    }}
                    className="h-[44px] w-[76px] rounded-xl border border-black/15 bg-white px-2 text-center text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                  />
                  <button
                    type="button"
                    aria-label="Increase internal agency staff seats"
                    disabled={effectiveSeats >= MAX_STAFF_SEATS_INPUT}
                    onClick={() => commitSeats(effectiveSeats + 1)}
                    className={stepperClass}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400">
                    seats
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Staff seat presets">
                {STAFF_SEAT_PRESETS.map((preset) => {
                  const isActive =
                    preset === 101 ? effectiveSeats > 100 : effectiveSeats === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => commitSeats(preset)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold tabular-nums transition ${
                        isActive
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-white text-zinc-700 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {preset === 101 ? "100+" : preset}
                    </button>
                  );
                })}
              </div>
              <p className="text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                External Client Portal users stay outside Clerk staff seats at $0 extra on every
                plan.
              </p>
            </div>
          </div>

          {/* Right column: zero-CLS fixed 6-row replacement blueprint + recommended tier */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-4 sm:p-5 dark:border-white/10 dark:bg-zinc-950/70">
            <div className="space-y-4">
              {/* Fixed-height consolidation summary header */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                    Consolidation blueprint
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                    {evaluation.toolsConsolidatedCount} of {evaluation.totalAvailableCategories}{" "}
                    selected
                  </span>
                </div>
                <p className="min-h-[72px] text-[17px] font-semibold leading-snug tracking-tight text-zinc-900 sm:min-h-[52px] dark:text-white">
                  {evaluation.toolsConsolidatedCount === 0 ? (
                    <>
                      Select workflows to map replacements — all {evaluation.totalAvailableCategories}{" "}
                      shipped modules stay included.
                    </>
                  ) : (
                    <>
                      {evaluation.toolsConsolidatedCount} fragmented tool{" "}
                      {evaluation.toolsConsolidatedCount === 1 ? "category" : "categories"}{" "}
                      consolidated into 1 Mission Control OS workspace.
                    </>
                  )}
                </p>
                <p className="text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                  Consolidates separate logins, client isolation, and seat billing — zero
                  fabricated competitor dollar estimates.
                </p>
              </div>

              {/* Fixed 6-row DOM list (0.00 CLS across 0..6 toggles) */}
              <ul
                aria-label="Shipped Mission Control OS modules"
                className="space-y-1.5 border-y border-black/[0.06] py-3 dark:border-white/10"
              >
                {STACK_CATEGORIES.map((category) => {
                  const isSelected = selectedSet.has(category.id);
                  return (
                    <li
                      key={category.id}
                      className={`flex min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-0 text-[12px] transition ${
                        isSelected
                          ? "border-emerald-300 bg-emerald-50/70 text-zinc-900 dark:border-emerald-700/70 dark:bg-emerald-950/40 dark:text-white"
                          : "border-black/[0.06] bg-white text-zinc-700 dark:border-white/10 dark:bg-zinc-900/70 dark:text-zinc-300"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-zinc-500 dark:text-zinc-400"
                          }`}
                          aria-hidden="true"
                        />
                        <Link
                          to={category.useCasePath}
                          className="inline-flex min-h-[44px] min-w-0 max-w-full items-center font-semibold text-zinc-900 underline-offset-2 hover:underline focus-visible:outline-[#0284c7] dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                        >
                          <span className="truncate">{category.moduleName}</span>
                        </Link>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <code className="hidden rounded bg-black/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-zinc-800 sm:inline dark:bg-white/10 dark:text-zinc-200">
                          {category.routeHint}
                        </code>
                        <span
                          className={`inline-flex min-w-[70px] justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isSelected
                              ? "bg-emerald-700 text-white dark:bg-emerald-400 dark:text-zinc-950"
                              : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          {isSelected ? "Replacing" : "Included"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>

              {/* Recommended tier block matching PlanEstimator geometry */}
              <div>
                <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                    Recommended flat tier
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isCurrent ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                        Current plan
                      </span>
                    ) : null}
                    {rec.exceedsEnterpriseSeats ? (
                      <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                        100+ custom volume
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                        Fits {rec.staffSeats} {rec.staffSeats === 1 ? "seat" : "seats"}
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[20px] font-bold tracking-tight text-zinc-900 dark:text-white">
                    {rec.plan.label}
                  </p>
                  <p className="text-[30px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                    ${rec.monthlyPrice}
                    <span className="text-[14px] font-medium text-zinc-600 dark:text-zinc-400">
                      /mo{rec.exceedsEnterpriseSeats ? " + custom" : ""}
                    </span>
                  </p>
                </div>
                <div className="mt-1.5 grid min-w-0 grid-cols-1 text-[12px] font-medium leading-[18px] tabular-nums text-zinc-700 dark:text-zinc-300">
                  <p
                    aria-hidden={!rec.exceedsEnterpriseSeats ? "true" : undefined}
                    className={`col-start-1 row-start-1 ${
                      rec.exceedsEnterpriseSeats
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Up to {rec.includedStaffSeats} staff seats included · +
                    {Math.max(1, rec.extraSeatsNeeded)} extra{" "}
                    {Math.max(1, rec.extraSeatsNeeded) === 1 ? "seat" : "seats"} via sales
                  </p>
                  <p
                    aria-hidden={rec.exceedsEnterpriseSeats ? "true" : undefined}
                    className={`col-start-1 row-start-1 ${
                      !rec.exceedsEnterpriseSeats
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Up to {rec.includedStaffSeats} staff seats included ·{" "}
                    {rec.headroomSeats > 0
                      ? `${rec.headroomSeats} ${rec.headroomSeats === 1 ? "seat" : "seats"} of headroom`
                      : "at full tier capacity"}
                  </p>
                </div>
              </div>
            </div>

            {/* CTAs, zero-CLS helper slot & pure-client Markdown export */}
            <div className="mt-4 space-y-2">
              {rec.exceedsEnterpriseSeats ? (
                <a
                  href={`mailto:${rec.salesEmail}?subject=${encodeURIComponent(
                    ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
                  )}`}
                  className={primaryCtaClass}
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Contact {rec.salesEmail}</span>
                </a>
              ) : auth.needsAgencySetup ? (
                <Link to="/select-agency" search={ctaSearch} className={primaryCtaClass}>
                  {primaryCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                  {primaryCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                  {primaryCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}

              <Link to="/pricing" search={ctaSearch} className={secondaryCtaClass}>
                Compare {rec.plan.label} on Pricing{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>

              {showRoiWorksheetLink ? (
                <div className="flex justify-center">
                  <Link
                    to="/compare"
                    hash="roi-worksheet"
                    search={ctaSearch}
                    className="inline-flex min-h-[44px] max-w-full items-center justify-center gap-[6px] px-[6px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    <Calculator className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    <span>Build partner-ready ROI summary</span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}

              {/* Zero-CLS CSS Grid overlap helper slot (identical height across <=100 and >100 seats) */}
              <div className="grid min-w-0 grid-cols-1 text-center text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                <p
                  aria-hidden={!rec.exceedsEnterpriseSeats ? "true" : undefined}
                  className={`col-start-1 row-start-1 ${
                    rec.exceedsEnterpriseSeats
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Need 100+ seats? Email{" "}
                  <span className="font-medium text-zinc-900 dark:text-zinc-200">
                    {rec.salesEmail}
                  </span>
                  , or{" "}
                  <Link
                    to={
                      auth.needsAgencySetup
                        ? "/select-agency"
                        : auth.isReadySignedIn
                          ? "/app/settings"
                          : "/sign-up"
                    }
                    search={enterpriseSearch}
                    tabIndex={rec.exceedsEnterpriseSeats ? undefined : -1}
                    className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    start on Enterprise (100 seats)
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
                  {showPortalEstimatorLink ? (
                    <>
                      Want to model external Client Portal users too?{" "}
                      <Link
                        to="/pricing"
                        hash="plan-estimator"
                        search={ctaSearch}
                        tabIndex={rec.exceedsEnterpriseSeats ? -1 : undefined}
                        className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                      >
                        Open the Seat &amp; Portal Estimator
                      </Link>
                      .
                    </>
                  ) : (
                    <>
                      Explore free without a card — activate or switch tiers anytime in the Stripe
                      Billing Portal.
                    </>
                  )}
                </p>
              </div>

              {/* Pure-client Partner-Ready Stack Consolidation Markdown Export */}
              <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-[6px]">
                  <p className="text-[12px] font-semibold leading-[16px] text-zinc-900 dark:text-zinc-100">
                    Share internally with partners
                  </p>
                  <div className="grid min-w-0 grid-cols-1 text-left sm:text-right">
                    <span
                      aria-hidden={copyState !== "idle" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                        copyState === "idle"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Markdown for Slack or Notion
                    </span>
                    <span
                      aria-hidden={copyState !== "copied" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                        copyState === "copied"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Copied Markdown to clipboard
                    </span>
                    <span
                      aria-hidden={copyState !== "manual" ? "true" : undefined}
                      className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                        copyState === "manual"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      Select &amp; copy below
                    </span>
                  </div>
                </div>

                <div className="mt-[8px] grid grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-1">
                  <button
                    type="button"
                    aria-label={
                      copyState === "copied"
                        ? "Copied summary — stack consolidation Markdown"
                        : "Copy consolidation summary as Markdown"
                    }
                    onClick={() => void handleCopyConsolidation()}
                    className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-black/15 bg-[#FCFCF9] px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                  >
                    <span className="grid grid-cols-1 place-items-center">
                      <span
                        aria-hidden={copyState === "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                          copyState === "copied"
                            ? "invisible pointer-events-none select-none"
                            : "visible"
                        }`}
                      >
                        <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                        <span>Copy consolidation summary</span>
                      </span>
                      <span
                        aria-hidden={copyState !== "copied" ? "true" : undefined}
                        className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                          copyState === "copied"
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
                    className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-black/15 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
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
                    aria-label="Partner-ready agency stack consolidation Markdown summary"
                    value={consolidationMarkdown}
                    onFocus={(e) => e.currentTarget.select()}
                    className="block w-full min-w-0 resize-y rounded-xl border border-black/15 bg-[#FCFCF9] p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                  />
                  <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Pure-client export grounded in live PLANS tiers — zero invented competitor
                    pricing, zero network requests, zero PII.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated polite status regions — consolidation updates & clipboard export never collide */}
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
