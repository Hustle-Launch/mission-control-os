import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Link2,
  Mail,
  Minus,
  Plus,
  UsersRound,
  X,
} from "lucide-react";
import { buildCompareHubSearch } from "@/lib/compare-switcher";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  buildPlanEstimatorShareUrl,
  buildPricingHubSearch,
  clampClientPortalUsers,
  clampStaffSeats,
  CLIENT_PORTAL_PRESETS,
  DEFAULT_CLIENT_PORTAL_USERS,
  ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
  formatPlanEstimatorMarkdown,
  initialStaffSeatsForPlan,
  MAX_CLIENT_PORTAL_SLIDER,
  MAX_CLIENT_PORTAL_USERS_INPUT,
  MAX_STAFF_SEATS_INPUT,
  MIN_CLIENT_PORTAL_USERS,
  MIN_STAFF_SEATS,
  recommendAgencyPlan,
  sliderPositionToStaffSeats,
  STAFF_SEAT_PRESETS,
  STAFF_SLIDER_MAX,
  staffSeatsToSliderPosition,
} from "@/lib/plan-estimator";
import {
  buildMarketingSearch,
  normalizePlanAttributionSource,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import type { PlanId } from "../../../convex/lib/plans";

type ExportCopyState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

function resolveInitialClientPortalUsers(raw?: number | null): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_CLIENT_PORTAL_USERS;
  }
  return Math.max(MIN_CLIENT_PORTAL_USERS, clampClientPortalUsers(raw));
}

export function PlanEstimator({
  auth,
  initialPlan = null,
  initialClientPortalUsers = null,
  staffSeats: controlledStaffSeats,
  onStaffSeatsChange,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = null,
  incomingAttributionSource = null,
  genericHubSource = null,
  showPricingLink = false,
  showRoiWorksheetLink = false,
  hasAdjacentRoiWorksheet = false,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialClientPortalUsers?: number | null;
  staffSeats?: number;
  onStaffSeatsChange?: (seats: number) => void;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource | null;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  showPricingLink?: boolean;
  showRoiWorksheetLink?: boolean;
  hasAdjacentRoiWorksheet?: boolean;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const isControlledSeats = typeof controlledStaffSeats === "number";
  const [uncontrolledStaffSeats, setUncontrolledStaffSeats] = useState<number>(() =>
    initialStaffSeatsForPlan(initialPlan),
  );
  const staffSeats = isControlledSeats
    ? clampStaffSeats(controlledStaffSeats)
    : uncontrolledStaffSeats;
  const [staffDraft, setStaffDraft] = useState<string>(() => String(staffSeats));
  const [clientUsers, setClientUsers] = useState<number>(() =>
    resolveInitialClientPortalUsers(initialClientPortalUsers),
  );
  const [clientDraft, setClientDraft] = useState<string>(() =>
    String(resolveInitialClientPortalUsers(initialClientPortalUsers)),
  );
  const [announcement, setAnnouncement] = useState<string>("");
  const [markdownCopyState, setMarkdownCopyState] = useState<ExportCopyState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<ExportCopyState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");
  const interactedRef = useRef(false);
  const staffPointerDraggingRef = useRef(false);
  const lastAnnouncedPlanRef = useRef<PlanId | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalSeatsRef = useRef<number>(staffSeats);
  const prevInitialClientsRef = useRef<number | null>(initialClientPortalUsers ?? null);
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

  // Sync draft when controlled seat count changes externally without tripping local aria-live announcements
  useEffect(() => {
    if (isControlledSeats && staffSeats !== lastLocalSeatsRef.current) {
      interactedRef.current = false;
      setStaffDraft(String(staffSeats));
      lastLocalSeatsRef.current = staffSeats;
    }
  }, [isControlledSeats, staffSeats]);

  // Sync client portal user count when URL query prop updates via SPA/Back-Forward navigation
  useEffect(() => {
    const nextProp = initialClientPortalUsers ?? null;
    if (nextProp !== prevInitialClientsRef.current) {
      prevInitialClientsRef.current = nextProp;
      interactedRef.current = false;
      const nextClients = resolveInitialClientPortalUsers(nextProp);
      setClientUsers(nextClients);
      setClientDraft(String(nextClients));
    }
  }, [initialClientPortalUsers]);

  const rec = useMemo(
    () => recommendAgencyPlan(staffSeats, clientUsers),
    [staffSeats, clientUsers],
  );

  const defaultWidgetSource = normalizePlanAttributionSource(attributionSource);
  const safeAttributionSource = defaultWidgetSource
    ? resolveWidgetAttributionSource(
        incomingAttributionSource,
        defaultWidgetSource,
        genericHubSource,
      )
    : normalizePlanAttributionSource(incomingAttributionSource);

  const shareUrl = useMemo(
    () =>
      buildPlanEstimatorShareUrl({
        seats: rec.staffSeats,
        clients: rec.clientPortalUsers,
        src: safeAttributionSource,
      }),
    [rec.staffSeats, rec.clientPortalUsers, safeAttributionSource],
  );

  const seatPlanMarkdown = useMemo(() => formatPlanEstimatorMarkdown(rec), [rec]);

  // Reset stale copy feedback & close manual link fallback whenever seats, clients, or share URL changes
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
  }, [seatPlanMarkdown, shareUrl]);

  // Polite announcement only after user interaction: immediately on tier change, or debounced 300ms
  useEffect(() => {
    if (!interactedRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const summary = rec.exceedsEnterpriseSeats
      ? `Recommended: ${rec.plan.label} ($${rec.monthlyPrice}/mo for ${rec.includedStaffSeats} staff seats) plus custom seat volume via ${rec.salesEmail}. ${rec.clientPortalUsers} external Client Portal users included at $0 extra.`
      : `Recommended: ${rec.plan.label} at $${rec.monthlyPrice} per month for up to ${rec.includedStaffSeats} staff seats, plus ${rec.clientPortalUsers} external Client Portal users at $0 extra.`;

    if (lastAnnouncedPlanRef.current !== rec.planId) {
      lastAnnouncedPlanRef.current = rec.planId;
      setAnnouncement(summary);
      return;
    }

    debounceRef.current = setTimeout(() => {
      setAnnouncement(summary);
    }, 300);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [rec]);

  function commitStaffSeats(nextRaw: number) {
    const next = clampStaffSeats(nextRaw);
    interactedRef.current = true;
    lastLocalSeatsRef.current = next;
    if (!isControlledSeats) {
      setUncontrolledStaffSeats(next);
    }
    setStaffDraft(String(next));
    onStaffSeatsChange?.(next);
    const nextRec = recommendAgencyPlan(next, clientUsers);
    onPlanChange?.(nextRec.planId);
  }

  function commitClientUsers(nextRaw: number) {
    const next = Math.max(MIN_CLIENT_PORTAL_USERS, clampClientPortalUsers(nextRaw));
    interactedRef.current = true;
    setClientUsers(next);
    setClientDraft(String(next));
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
      schedulePoliteAnnouncement("Copied shareable scenario link to clipboard.");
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
        "Clipboard unavailable. Shareable scenario URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
      );
    }
  }

  async function handleCopySeatPlan() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(seatPlanMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement("Copied partner-ready Markdown seat plan summary to clipboard.");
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
        "Clipboard unavailable. Partner-ready Markdown seat plan summary preview opened below for manual copy.",
      );
    }
  }

  const ctaSearch = buildMarketingSearch(rec.planId, safeAttributionSource);
  const enterpriseSearch = buildMarketingSearch("enterprise", safeAttributionSource);
  const compareRoiSearch = buildCompareHubSearch(rec.planId, safeAttributionSource, null, {
    seats: rec.staffSeats,
  });
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: rec.planId,
    src: safeAttributionSource,
    seats: rec.staffSeats,
  });
  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-markdown-panel`;

  const staffSliderPos = staffSeatsToSliderPosition(staffSeats);
  const clientSliderVal = Math.min(MAX_CLIENT_PORTAL_SLIDER, clientUsers);

  const isCurrent = auth.isReadySignedIn && activePlan === rec.planId;
  const standardCtaLabel = isCurrent
    ? "Manage in Billing Portal"
    : auth.isReadySignedIn && hasActiveSubscription
      ? `Switch to ${rec.plan.label} in Billing`
      : auth.isReadySignedIn
        ? `Activate ${rec.plan.label} in Billing`
        : `Choose ${rec.plan.label} — $${rec.monthlyPrice}/mo`;

  const ctaButtonClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-3 text-center text-[14px] font-semibold text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const stepperClass =
    "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-black/10 bg-[#FCFCF9] text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-40 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";

  return (
    <section
      id="plan-estimator"
      aria-labelledby="plan-estimator-heading"
      className={`scroll-mt-28 lg:scroll-mt-20 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 ${className}`}
    >
      <div className="mx-auto max-w-[960px]">
        <div className="mx-auto max-w-[680px] text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            Agency seat &amp; plan estimator
          </p>
          <h2
            id="plan-estimator-heading"
            className="mt-2.5 text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Size your plan by agency staff — never by client count
          </h2>
          <p className="mt-2.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
            Adjust internal agency staff seats and external Client Portal users below. External
            client users stay outside your Clerk staff org and never bump your monthly tier.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-[1.15fr_0.95fr] lg:items-stretch dark:border-white/10 dark:bg-zinc-900">
          {/* Controls column */}
          <div className="flex min-w-0 flex-col justify-between gap-6">
            {/* Control 1: Internal agency staff seats */}
            <div className="space-y-3 rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-4 dark:border-white/10 dark:bg-zinc-950/60">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor={`${baseId}-staff-input`}
                  className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Internal agency staff seats
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease internal agency staff seats"
                    disabled={staffSeats <= MIN_STAFF_SEATS}
                    onClick={() => commitStaffSeats(staffSeats - 1)}
                    className={stepperClass}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <input
                    id={`${baseId}-staff-input`}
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
                          interactedRef.current = true;
                          lastLocalSeatsRef.current = clamped;
                          if (!isControlledSeats) {
                            setUncontrolledStaffSeats(clamped);
                          }
                          onStaffSeatsChange?.(clamped);
                          onPlanChange?.(recommendAgencyPlan(clamped, clientUsers).planId);
                        }
                      }
                    }}
                    onBlur={() => commitStaffSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        commitStaffSeats(Number.parseInt(staffDraft, 10) || MIN_STAFF_SEATS);
                      }
                    }}
                    className="h-[44px] w-[76px] rounded-xl border border-black/15 bg-white px-2 text-center text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                  />
                  <button
                    type="button"
                    aria-label="Increase internal agency staff seats"
                    disabled={staffSeats >= MAX_STAFF_SEATS_INPUT}
                    onClick={() => commitStaffSeats(staffSeats + 1)}
                    className={stepperClass}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400">
                    seats
                  </span>
                </div>
              </div>

              <input
                id={`${baseId}-staff-slider`}
                type="range"
                min={0}
                max={STAFF_SLIDER_MAX}
                step={1}
                value={staffSliderPos}
                aria-label="Internal agency staff seats slider"
                aria-valuemin={MIN_STAFF_SEATS}
                aria-valuemax={120}
                aria-valuenow={Math.min(120, staffSeats)}
                aria-valuetext={
                  staffSeats > 100
                    ? `${staffSeats} internal staff seats (over 100, Enterprise plus custom volume)`
                    : `${staffSeats} internal staff ${staffSeats === 1 ? "seat" : "seats"}`
                }
                onPointerDown={() => {
                  staffPointerDraggingRef.current = true;
                }}
                onPointerUp={() => {
                  staffPointerDraggingRef.current = false;
                }}
                onPointerCancel={() => {
                  staffPointerDraggingRef.current = false;
                }}
                onBlur={() => {
                  staffPointerDraggingRef.current = false;
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    e.preventDefault();
                    commitStaffSeats(staffSeats + 1);
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    e.preventDefault();
                    commitStaffSeats(staffSeats - 1);
                  } else if (e.key === "PageUp") {
                    e.preventDefault();
                    commitStaffSeats(staffSeats + 5);
                  } else if (e.key === "PageDown") {
                    e.preventDefault();
                    commitStaffSeats(staffSeats - 5);
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    commitStaffSeats(MIN_STAFF_SEATS);
                  } else if (e.key === "End") {
                    e.preventDefault();
                    commitStaffSeats(120);
                  }
                }}
                onChange={(e) => {
                  const pos = Number.parseInt(e.target.value, 10);
                  const mapped = sliderPositionToStaffSeats(pos);
                  if (!staffPointerDraggingRef.current && mapped === staffSeats && pos !== staffSliderPos) {
                    commitStaffSeats(staffSeats + (pos > staffSliderPos ? 1 : -1));
                  } else {
                    commitStaffSeats(mapped);
                  }
                }}
                className="h-11 w-full cursor-pointer accent-zinc-900 focus-visible:outline-[#0284c7] dark:accent-sky-400 dark:focus-visible:outline-sky-400"
              />

              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                <span>Starter (1–3)</span>
                <span>Pro (4–15)</span>
                <span>Enterprise (16–100)</span>
                <span>100+</span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Staff seat presets">
                {STAFF_SEAT_PRESETS.map((preset) => {
                  const isActive =
                    preset === 101 ? staffSeats > 100 : staffSeats === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => commitStaffSeats(preset)}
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
            </div>

            {/* Control 2: Active client accounts / portal users */}
            <div className="space-y-3 rounded-xl border border-black/[0.06] bg-[#FCFCF9] p-4 dark:border-white/10 dark:bg-zinc-950/60">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor={`${baseId}-portal-input`}
                  className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Active client accounts / portal users
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease external client portal users"
                    disabled={clientUsers <= MIN_CLIENT_PORTAL_USERS}
                    onClick={() => commitClientUsers(clientUsers - 1)}
                    className={stepperClass}
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <input
                    id={`${baseId}-portal-input`}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={clientDraft}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d]/g, "");
                      setClientDraft(raw);
                      if (raw.length > 0) {
                        const parsed = Number.parseInt(raw, 10);
                        if (Number.isFinite(parsed) && parsed >= MIN_CLIENT_PORTAL_USERS) {
                          interactedRef.current = true;
                          setClientUsers(
                            Math.max(MIN_CLIENT_PORTAL_USERS, clampClientPortalUsers(parsed)),
                          );
                        }
                      }
                    }}
                    onBlur={() =>
                      commitClientUsers(
                        Number.parseInt(clientDraft, 10) || MIN_CLIENT_PORTAL_USERS,
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        commitClientUsers(
                          Number.parseInt(clientDraft, 10) || MIN_CLIENT_PORTAL_USERS,
                        );
                      }
                    }}
                    className="h-[44px] w-[76px] rounded-xl border border-black/15 bg-white px-2 text-center text-[16px] font-semibold tabular-nums text-zinc-900 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                  />
                  <button
                    type="button"
                    aria-label="Increase external client portal users"
                    disabled={clientUsers >= MAX_CLIENT_PORTAL_USERS_INPUT}
                    onClick={() => commitClientUsers(clientUsers + 1)}
                    className={stepperClass}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400">
                    clients
                  </span>
                </div>
              </div>

              <input
                id={`${baseId}-portal-slider`}
                type="range"
                min={MIN_CLIENT_PORTAL_USERS}
                max={MAX_CLIENT_PORTAL_SLIDER}
                step={1}
                value={clientSliderVal}
                aria-label="Active client accounts / portal users slider"
                aria-valuemin={MIN_CLIENT_PORTAL_USERS}
                aria-valuemax={MAX_CLIENT_PORTAL_SLIDER}
                aria-valuenow={clientSliderVal}
                aria-valuetext={`${clientUsers} external Client Portal users ($0 extra)`}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  commitClientUsers(parsed);
                }}
                className="h-11 w-full cursor-pointer accent-zinc-900 focus-visible:outline-[#0284c7] dark:accent-sky-400 dark:focus-visible:outline-sky-400"
              />

              <div
                className="flex flex-wrap gap-1.5 pt-1"
                role="group"
                aria-label="Client portal user presets"
              >
                {CLIENT_PORTAL_PRESETS.map((preset) => {
                  const isActive =
                    preset === 200 ? clientUsers >= 200 : clientUsers === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => commitClientUsers(preset)}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold tabular-nums transition ${
                        isActive
                          ? "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white"
                          : "border-black/10 bg-white text-zinc-700 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                      }`}
                    >
                      {preset === 200 ? "200+" : preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Recommendation Output Column (zero-CLS slot geometry across all states) */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#FCFCF9] p-5 dark:border-white/10 dark:bg-zinc-950/70">
            <div className="space-y-4">
              <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  Recommended tier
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

              <div>
                <p className="text-[22px] font-bold tracking-tight text-zinc-900 dark:text-white">
                  {rec.plan.label}
                </p>
                <p className="mt-1 text-[36px] font-bold leading-none tracking-tight tabular-nums text-zinc-900 dark:text-white">
                  ${rec.monthlyPrice}
                  <span className="text-[15px] font-medium text-zinc-600 dark:text-zinc-400">
                    /mo{rec.exceedsEnterpriseSeats ? " + custom" : ""}
                  </span>
                </p>
                <div className="mt-2 grid min-w-0 grid-cols-1 text-[13px] font-medium leading-[20px] tabular-nums text-zinc-700 dark:text-zinc-300">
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

              <ul className="space-y-2.5 border-y border-black/[0.06] py-4 text-[13px] leading-5 text-zinc-700 dark:border-white/10 dark:text-zinc-300">
                <li className="flex items-start gap-2.5">
                  <UsersRound
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="tabular-nums text-zinc-900 dark:text-white">
                      {rec.clientPortalUsers} external Client Portal{" "}
                      {rec.clientPortalUsers === 1 ? "user" : "users"}: $0/mo extra
                    </strong>{" "}
                    — external clients stay outside your Clerk staff org and never consume staff
                    seats.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-zinc-900 dark:text-white">
                      All modules + unlimited local mc-agent crawls included
                    </strong>{" "}
                    — zero per-page metering across all {rec.totalPeopleCovered.toLocaleString()}{" "}
                    active staff &amp; client users.
                  </span>
                </li>
              </ul>
            </div>

            {/* Action, ROI bridge, permanent zero-CLS helper slot & pure-client Markdown export */}
            <div className="mt-5 space-y-2.5">
              {rec.exceedsEnterpriseSeats ? (
                <a
                  href={`mailto:${rec.salesEmail}?subject=${encodeURIComponent(
                    ESTIMATOR_STATIC_ENTERPRISE_MAILTO_SUBJECT,
                  )}`}
                  className={ctaButtonClass}
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Contact {rec.salesEmail}</span>
                </a>
              ) : auth.needsAgencySetup ? (
                <Link to="/select-agency" search={ctaSearch} className={ctaButtonClass}>
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link to="/app/settings" search={ctaSearch} className={ctaButtonClass}>
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/sign-up" search={ctaSearch} className={ctaButtonClass}>
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}

              {showRoiWorksheetLink ? (
                <div className="flex justify-center">
                  <Link
                    to="/compare"
                    hash="roi-worksheet"
                    search={compareRoiSearch}
                    className="inline-flex min-h-[44px] max-w-full items-center justify-center gap-[6px] px-[6px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 underline underline-offset-4 transition hover:text-zinc-700 focus-visible:outline-[#0284c7] sm:text-[14px] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                  >
                    <Calculator className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                    <span>Model your full stack ROI</span>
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
                  Email{" "}
                  <span className="font-medium text-zinc-900 dark:text-zinc-200">
                    {rec.salesEmail}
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
                    search={enterpriseSearch}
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
                  {showPricingLink ? (
                    <>
                      Explore free without a card, or{" "}
                      <Link
                        to="/pricing"
                        hash="plan-estimator"
                        search={pricingEstimatorSearch}
                        tabIndex={rec.exceedsEnterpriseSeats ? -1 : undefined}
                        className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 focus-visible:outline-[#0284c7] dark:text-white dark:hover:text-zinc-300 dark:focus-visible:outline-sky-400"
                      >
                        compare {rec.plan.label} on Pricing
                      </Link>
                      .
                    </>
                  ) : hasAdjacentRoiWorksheet ? (
                    <>
                      Explore free without a card. Your live seat count also syncs with the ROI
                      worksheet below, or compare full tool stacks on Compare.
                    </>
                  ) : (
                    <>
                      Explore free without a card. Switch tiers or cancel renewal anytime in the
                      Stripe Billing Portal.
                    </>
                  )}
                </p>
              </div>

              {/* Pure-client Shareable Scenario Link & Partner-Ready Seat Plan Markdown Export */}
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
                      Copied scenario link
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
                        ? "Copied scenario link to clipboard"
                        : "Copy scenario link"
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
                        <span>Copy scenario link</span>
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
                        <span>Copied scenario link</span>
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={
                      markdownCopyState === "copied"
                        ? "Copied summary — seat plan Markdown"
                        : "Copy seat plan summary as Markdown"
                    }
                    onClick={() => void handleCopySeatPlan()}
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
                        <span>Copy seat plan summary</span>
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
                      aria-label="Shareable scenario URL — press Command+C or Control+C to copy, Escape to hide"
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="scroll-mt-28 lg:scroll-mt-20 block min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-zinc-500 bg-[#FCFCF9] px-[10px] py-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-950 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => dismissLinkFallback(true)}
                      className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[4px] rounded-xl border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:w-auto dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                    >
                      <X className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      <span>Hide link</span>
                    </button>
                  </div>
                  <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical scenario URL,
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
                    aria-label="Partner-ready agency seat and plan sizing Markdown summary"
                    value={seatPlanMarkdown}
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

        {/* Dedicated polite status regions — seat sizing & clipboard export never collide */}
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
