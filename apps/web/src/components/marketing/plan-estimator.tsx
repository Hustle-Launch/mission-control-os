import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Mail, Minus, Plus, UsersRound } from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  clampClientPortalUsers,
  clampStaffSeats,
  CLIENT_PORTAL_PRESETS,
  DEFAULT_CLIENT_PORTAL_USERS,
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
import { buildMarketingSearch, type PlanAttributionSource } from "@/lib/plan-intent";
import type { PlanId } from "../../../convex/lib/plans";

export function PlanEstimator({
  auth,
  initialPlan = null,
  staffSeats: controlledStaffSeats,
  onStaffSeatsChange,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = null,
  showPricingLink = false,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  staffSeats?: number;
  onStaffSeatsChange?: (seats: number) => void;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource | null;
  showPricingLink?: boolean;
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
  const [clientUsers, setClientUsers] = useState<number>(DEFAULT_CLIENT_PORTAL_USERS);
  const [clientDraft, setClientDraft] = useState<string>(String(DEFAULT_CLIENT_PORTAL_USERS));
  const [announcement, setAnnouncement] = useState<string>("");
  const interactedRef = useRef(false);
  const staffPointerDraggingRef = useRef(false);
  const lastAnnouncedPlanRef = useRef<PlanId | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalSeatsRef = useRef<number>(staffSeats);

  // Sync draft when controlled seat count changes externally without tripping local aria-live announcements
  useEffect(() => {
    if (isControlledSeats && staffSeats !== lastLocalSeatsRef.current) {
      interactedRef.current = false;
      setStaffDraft(String(staffSeats));
      lastLocalSeatsRef.current = staffSeats;
    }
  }, [isControlledSeats, staffSeats]);

  const rec = useMemo(
    () => recommendAgencyPlan(staffSeats, clientUsers),
    [staffSeats, clientUsers],
  );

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
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold tabular-nums transition sm:min-h-[36px] ${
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
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-3 text-[12px] font-semibold tabular-nums transition sm:min-h-[36px] ${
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
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                <p className="mt-2 min-h-[20px] text-[13px] font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                  {rec.exceedsEnterpriseSeats
                    ? `Up to ${rec.includedStaffSeats} staff seats included · +${rec.extraSeatsNeeded} extra ${
                        rec.extraSeatsNeeded === 1 ? "seat" : "seats"
                      } via sales`
                    : `Up to ${rec.includedStaffSeats} staff seats included · ${
                        rec.headroomSeats > 0
                          ? `${rec.headroomSeats} ${rec.headroomSeats === 1 ? "seat" : "seats"} of headroom`
                          : "at full tier capacity"
                      }`}
                </p>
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

            {/* Action & permanent helper slot: identical height across <=100 and >100 */}
            <div className="mt-5 space-y-2.5">
              {rec.exceedsEnterpriseSeats ? (
                <a
                  href={`mailto:${rec.salesEmail}?subject=${encodeURIComponent(
                    `Mission Control OS Enterprise (${rec.staffSeats} agency staff seats)`,
                  )}`}
                  className={ctaButtonClass}
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Contact {rec.salesEmail}</span>
                </a>
              ) : auth.needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  search={buildMarketingSearch(rec.planId, attributionSource)}
                  className={ctaButtonClass}
                >
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link
                  to="/app/settings"
                  search={buildMarketingSearch(rec.planId, attributionSource)}
                  className={ctaButtonClass}
                >
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/sign-up"
                  search={buildMarketingSearch(rec.planId, attributionSource)}
                  className={ctaButtonClass}
                >
                  {standardCtaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}

              <p className="min-h-[36px] text-center text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                {rec.exceedsEnterpriseSeats ? (
                  <>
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
                      search={buildMarketingSearch("enterprise", attributionSource)}
                      className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                    >
                      start on Enterprise (100 seats) now
                    </Link>
                    .
                  </>
                ) : showPricingLink ? (
                  <>
                    Explore free without a card, or{" "}
                    <Link
                      to="/pricing"
                      search={buildMarketingSearch(rec.planId, attributionSource)}
                      className="font-semibold text-zinc-900 underline underline-offset-2 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                    >
                      compare {rec.plan.label} on Pricing
                    </Link>
                    .
                  </>
                ) : (
                  <>
                    Explore free without a card. Switch tiers or cancel renewal anytime in the
                    Stripe Billing Portal.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Dedicated polite status region — announces only on tier change or 300ms debounce */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
