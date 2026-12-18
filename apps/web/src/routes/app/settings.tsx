import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useOrganization, useUser } from "@clerk/tanstack-react-start";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { useMcAuth } from "@/lib/clerk-auth";
import { useIsAgencyAdmin } from "@/lib/auth-guards";
import {
  canUseDevMock,
  extractBillingRedirectUrl,
  formatPeriodLabel,
  getEffectiveSeatLimit,
  getPlanDisplayMeta,
  hasLiveStripeSub,
  hasSeatSyncDrift as computeHasSeatSyncDrift,
  hasStripeCustomer,
  isCurrentPlanStatus,
  isPaymentRecoveryStatus,
  normalizeBillingStatus,
  PLAN_ORDER,
  PLANS,
  resolveCancellationPath,
  resolvePlanCardMode,
  type BillingLike,
  type PlanId,
} from "@/lib/billing-ui";
import { validateSettingsSearch } from "@/lib/plan-intent";
import { usePlanIntent } from "@/lib/use-plan-intent";
import { onboardingDoneStorageKey } from "@/routes/onboarding";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { Badge } from "@/components/mc/badge";
import { Button } from "@/components/mc/button";
import { Input } from "@/components/mc/input";
import { KEYMAP } from "@/lib/keymap";
import { Separator } from "@/components/mc/separator";

export const Route = createFileRoute("/app/settings")({
  validateSearch: validateSettingsSearch,
  component: SettingsPage,
});

type PortalBusyTrigger =
  | "portal:recovery"
  | `portal:card:${PlanId}`
  | "portal:open"
  | "portal:cancel"
  | "portal:scheduled";

type BillingBusyAction =
  | null
  | PortalBusyTrigger
  | "cancel"
  | "resync"
  | `checkout:${PlanId}`
  | `mock:${PlanId}`;

function SettingsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { isLoaded, isSignedIn, userId, orgId, orgRole } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();
  const isAdmin = useIsAgencyAdmin();
  const { organization } = useOrganization();
  const { user } = useUser();

  const agency = useQuery(api.agencies.getMine, isAuthenticated ? {} : "skip");
  const billingRaw = useQuery(api.billing.getMine, isAuthenticated ? {} : "skip");
  const billing = billingRaw as BillingLike | null | undefined;
  const billingLoaded = billing !== undefined;

  const [localOnboardingDone, setLocalOnboardingDone] = useState(false);
  const prevOrgIdRef = useRef<string | null | undefined>(orgId);
  const strippedOrgRef = useRef<string | null>(null);
  const hasOrgSearchParams = Boolean(
    search.plan || search.src || search.billing || search.session_id,
  );
  const isOrgSwitching = Boolean(
    prevOrgIdRef.current && orgId && prevOrgIdRef.current !== orgId,
  );
  const { planIntent: highlightedPlan, clear: clearHighlightedPlan } = usePlanIntent({
    urlPlan: search.plan,
    urlSrc: search.src,
    suppressed: search.billing === "success" || isOrgSwitching,
    rehydrateDeps: [isLoaded, isSignedIn, userId, orgId],
  });

  useEffect(() => {
    if (!orgId) {
      setLocalOnboardingDone(false);
      return;
    }
    try {
      setLocalOnboardingDone(window.localStorage.getItem(onboardingDoneStorageKey(orgId)) === "1");
    } catch {
      setLocalOnboardingDone(false);
    }
  }, [orgId]);

  const mockActivate = useMutation(api.billing.mockActivate);
  const cancelBilling = useMutation(api.billing.cancelMine);
  const createCheckout = useAction(api.billing.createCheckoutSession);
  const createPortal = useAction(api.billing.createPortalSession);
  const resyncSeatsAction = useAction(api.billing.resyncSeats);
  const fireWebhook = useAction(api.webhooks.fire);

  const [hookUrl, setHookUrl] = useState("");
  const [hookNote, setHookNote] = useState<string | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);
  const [hookBusy, setHookBusy] = useState(false);

  const [billNote, setBillNote] = useState<string | null>(null);
  const [billError, setBillError] = useState<string | null>(null);
  const [billBusyAction, setBillBusyAction] = useState<BillingBusyAction>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasConfirmOpenRef = useRef(false);
  const billBusy = billBusyAction !== null;

  const lastReloadedSyncRef = useRef<string | null>(null);

  // Clear org-scoped banners and stale URL params when switching orgs while on /app/settings
  useEffect(() => {
    if (isOrgSwitching) {
      clearHighlightedPlan();
      setBillNote(null);
      setBillError(null);
      if (hasOrgSearchParams) {
        if (strippedOrgRef.current !== orgId) {
          strippedOrgRef.current = orgId ?? null;
          void navigate({ to: "/app/settings", search: {}, replace: true });
        }
        return;
      }
    }
    strippedOrgRef.current = null;
    prevOrgIdRef.current = orgId;
  }, [orgId, isOrgSwitching, hasOrgSearchParams, clearHighlightedPlan, navigate]);

  // Checkout callback banners: scoped strictly to search callback params so auth ticks never wipe errors
  useEffect(() => {
    if (search.billing === "success") {
      clearHighlightedPlan();
      setBillNote(
        "Checkout complete — activating your plan and syncing your team seat limit now. This page updates automatically.",
      );
      setBillError(null);
      return;
    }
    if (search.billing === "cancel") {
      const canceledLabel = search.plan ? getPlanDisplayMeta(null, search.plan).label : null;
      setBillNote(
        canceledLabel
          ? `Checkout for ${canceledLabel} was canceled. No charges were made — your selected tier is ready below.`
          : "Checkout was canceled. No charges were made.",
      );
      setBillError(null);
    }
  }, [search.billing, search.plan, clearHighlightedPlan]);

  // Reset pending redirect busy state when returning via browser back/forward cache
  useEffect(() => {
    const onPageShow = () => setBillBusyAction(null);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // Skew-safe capability flags (safe across pre- and post-deploy Convex shapes)
  const showDevMock = billing?.stripeConfigured === false;
  const allowDevMock = canUseDevMock(billing);
  const stripeMode = billing?.stripeMode;
  const hasCustomer = hasStripeCustomer(billing);
  const hasLiveSub = hasLiveStripeSub(billing);
  const cancelAtPeriodEnd = Boolean(billing?.cancelAtPeriodEnd);
  const status = normalizeBillingStatus(billing);
  const planCardMode = resolvePlanCardMode(billing, showDevMock);
  const cancelPath = resolveCancellationPath(billing, showDevMock);
  const showPaymentRecovery = isPaymentRecoveryStatus(status);
  const canOpenPortal = hasCustomer && !showDevMock;
  const effectiveSeatLimit = billingLoaded ? getEffectiveSeatLimit(billing) : null;
  const clerkMembersCount =
    typeof organization?.membersCount === "number" ? organization.membersCount : null;
  const clerkPendingInvites =
    typeof organization?.pendingInvitationsCount === "number"
      ? organization.pendingInvitationsCount
      : 0;
  const occupiedSeats =
    clerkMembersCount !== null ? clerkMembersCount + clerkPendingInvites : null;
  // Preserve 0 (Clerk's unlimited-memberships sentinel) so uncapped orgs are flagged as drift.
  const clerkMaxSeats =
    typeof organization?.maxAllowedMemberships === "number"
      ? organization.maxAllowedMemberships
      : null;
  const isOverSeatLimit =
    effectiveSeatLimit !== null &&
    occupiedSeats !== null &&
    occupiedSeats > effectiveSeatLimit;
  const hasSeatSyncDrift = computeHasSeatSyncDrift({
    billingLoaded,
    showDevMock,
    billing,
    clerkMaxSeats,
  });

  // Update post-checkout note once reactive subscription status settles to active/trialing
  useEffect(() => {
    if (
      search.billing === "success" &&
      billingLoaded &&
      (status === "active" || status === "trialing")
    ) {
      const planLabel = billing?.plan ? getPlanDisplayMeta(billing, billing.plan).label : "Your plan";
      setBillNote(`${planLabel} is active (${effectiveSeatLimit ?? 3} team seats).`);
    }
  }, [search.billing, billingLoaded, status, billing, effectiveSeatLimit]);

  // Auto-refresh Clerk organization metadata once after Convex seat sync converges
  useEffect(() => {
    if (
      !billingLoaded ||
      !orgId ||
      effectiveSeatLimit === null ||
      billing?.clerkSyncedSeats !== effectiveSeatLimit ||
      clerkMaxSeats === null ||
      clerkMaxSeats === effectiveSeatLimit
    ) {
      return;
    }
    const syncKey = `${orgId}:${billing.clerkSyncedSeats}`;
    if (lastReloadedSyncRef.current === syncKey) return;
    lastReloadedSyncRef.current = syncKey;
    void organization?.reload?.().catch(() => {
      /* non-fatal */
    });
  }, [billingLoaded, orgId, effectiveSeatLimit, billing?.clerkSyncedSeats, clerkMaxSeats, organization]);

  useEffect(() => {
    if (cancelPath !== "mock" && confirmCancel) {
      setConfirmCancel(false);
    }
  }, [cancelPath, confirmCancel]);

  useEffect(() => {
    if (confirmCancel) {
      confirmCancelBtnRef.current?.focus();
    } else if (wasConfirmOpenRef.current) {
      cancelTriggerRef.current?.focus();
    }
    wasConfirmOpenRef.current = confirmCancel;
  }, [confirmCancel]);

  async function openPortal(trigger: PortalBusyTrigger) {
    if (!isAdmin || billBusy || !billingLoaded || !canOpenPortal) return;
    setBillBusyAction(trigger);
    setBillError(null);
    setBillNote(null);
    let redirecting = false;
    try {
      const r = await createPortal({});
      const parsed = extractBillingRedirectUrl(r, "Could not open Billing Portal.");
      if (parsed.ok) {
        redirecting = true;
        window.location.assign(parsed.url);
        return;
      }
      setBillError(parsed.error);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not open Billing Portal.");
    } finally {
      if (!redirecting) setBillBusyAction(null);
    }
  }

  async function startCheckout(plan: PlanId) {
    if (!isAdmin || billBusy || !billingLoaded || planCardMode !== "checkout") return;
    setBillBusyAction(`checkout:${plan}`);
    setBillError(null);
    setBillNote(null);
    let redirecting = false;
    try {
      const r = await createCheckout({ plan });
      const parsed = extractBillingRedirectUrl(r, "Could not start Stripe Checkout.");
      if (parsed.ok) {
        redirecting = true;
        window.location.assign(parsed.url);
        return;
      }
      setBillError(parsed.error);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not start Stripe Checkout.");
    } finally {
      if (!redirecting) setBillBusyAction(null);
    }
  }

  async function activateMock(plan: PlanId) {
    if (!isAdmin || billBusy || !billingLoaded || !allowDevMock) return;
    setBillBusyAction(`mock:${plan}`);
    setBillError(null);
    setBillNote(null);
    try {
      const r = await mockActivate({ plan });
      setBillNote(`Activated ${r.plan} in local dev mode.`);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not activate mock plan.");
    } finally {
      setBillBusyAction(null);
    }
  }

  async function resyncSeats() {
    if (!isAdmin || billBusy || !billingLoaded) return;
    setBillBusyAction("resync");
    setBillError(null);
    setBillNote(null);
    try {
      const res = await resyncSeatsAction({});
      if (res.ok) {
        try {
          await organization?.reload?.();
        } catch {
          /* non-fatal: next Clerk poll refreshes organization metadata */
        }
        setBillNote(`Team seat cap synced to ${res.targetSeats} seats.`);
      } else {
        setBillError(res.error);
      }
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not resync team seats.");
    } finally {
      setBillBusyAction(null);
    }
  }

  async function confirmCancellation() {
    if (!isAdmin || billBusy || !billingLoaded || cancelPath !== "mock") return;
    setBillBusyAction("cancel");
    setBillError(null);
    setBillNote(null);
    try {
      const res = await cancelBilling();
      if (res && "ok" in res && res.ok === false) {
        setBillError("error" in res && res.error ? String(res.error) : "Cancellation failed.");
        return;
      }
      setBillNote("Local mock subscription marked canceled.");
      setConfirmCancel(false);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Cancellation failed.");
    } finally {
      setBillBusyAction(null);
    }
  }

  async function testWebhook() {
    if (!isAdmin || hookBusy || !hookUrl.trim()) return;
    setHookBusy(true);
    setHookNote(null);
    setHookError(null);
    try {
      const res = await fireWebhook({
        url: hookUrl.trim(),
        payload: { ping: true, agencyId: agency?._id },
        idempotencyKey: `settings-test-${Date.now()}`,
      });
      if (res.ok) {
        setHookNote(`Webhook delivered (HTTP ${res.status ?? 200}).`);
      } else {
        setHookError(res.error ?? `Webhook returned HTTP ${res.status ?? "error"}`);
      }
    } catch (e) {
      setHookError(e instanceof Error ? e.message : "Webhook delivery failed.");
    } finally {
      setHookBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Billing &amp; Settings</h1>
        <p className="text-sm text-[var(--color-mocha-subtext0)]">
          Manage your agency workspace, subscription billing, and webhook delivery.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle as="h2" className="text-base">Account</CardTitle>
            <CardDescription>Signed-in operator and role</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-[14px]">
            <div className="break-all">
              Email:{" "}
              <span className="text-[var(--color-brand-sky)]">
                {user?.primaryEmailAddress?.emailAddress ?? "—"}
              </span>
            </div>
            <div className="break-words">
              Workspace: {organization?.name ?? "—"}{" "}
              <Badge variant="secondary">
                {isAdmin ? "Admin" : orgRole === "org:member" ? "Member" : "Staff"}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle as="h2" className="text-base">Agency Workspace</CardTitle>
            <CardDescription>Active agency record</CardDescription>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            {agency ? (
              <>
                <div className="font-medium">{agency.name}</div>
                <div className="text-xs text-[var(--color-mocha-subtext0)]">
                  Onboarding status:{" "}
                  {(agency.onboardingStep ?? 0) >= 8 ||
                  ((agency.onboardingStep ?? 0) >= 7 && localOnboardingDone)
                    ? "Complete"
                    : `Step ${(agency.onboardingStep ?? 0) + 1} of 8`}
                </div>
              </>
            ) : (
              <p className="text-[var(--color-mocha-subtext0)]">Initializing agency workspace…</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Separator />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle as="h2" className="text-base">Subscription &amp; Billing</CardTitle>
              <CardDescription>
                Flat monthly agency plans (
                {PLAN_ORDER.map((id) => `$${PLANS[id].priceMonthly}`).join(" / ")}) via Stripe.
                Switch tiers or cancel renewal anytime in the Stripe Billing Portal.
              </CardDescription>
            </div>
            {stripeMode === "test" ? (
              <Badge variant="secondary">Stripe test mode</Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 text-sm">
          {showPaymentRecovery ? (
            <div className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-red)] bg-[var(--color-mocha-surface0)] p-3 flex flex-wrap items-center justify-between gap-3">
              <p role="alert" className="text-xs text-[var(--color-mocha-red)]">
                {canOpenPortal
                  ? status === "paused"
                    ? "Subscription paused — manage your billing status in the Stripe Billing Portal to restore service."
                    : "Payment attention required — update your payment method in the Stripe Billing Portal to avoid service interruption."
                  : status === "paused"
                    ? "Subscription paused — contact billing support to restore service."
                    : "Payment attention required — contact billing support to update your payment method and avoid service interruption."}
              </p>
              {canOpenPortal ? (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-[44px] whitespace-normal h-auto py-2 text-center"
                  disabled={!isAdmin || billBusy || !billingLoaded}
                  aria-busy={billBusyAction === "portal:recovery"}
                  aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                  onClick={() => void openPortal("portal:recovery")}
                >
                  {billBusyAction === "portal:recovery"
                    ? "Opening Billing Portal…"
                    : status === "paused"
                      ? "Manage billing in Billing Portal"
                      : "Update payment in Billing Portal"}
                </Button>
              ) : (
                <a
                  href="mailto:billing@hustlelaunch.com"
                  className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--color-brand-sky)] underline underline-offset-2"
                >
                  Contact billing@hustlelaunch.com
                </a>
              )}
            </div>
          ) : null}

          <p
            role="status"
            aria-live="polite"
            className={
              billNote
                ? "rounded-[var(--radius-sm)] border border-[var(--color-brand-sky)]/40 bg-[var(--color-mocha-surface0)] px-3 py-2 text-xs text-[var(--color-brand-sky)]"
                : "sr-only"
            }
          >
            {billNote ?? ""}
          </p>
          <p
            role="alert"
            aria-live="assertive"
            className={
              billError
                ? "rounded-[var(--radius-sm)] border border-[var(--color-mocha-red)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-xs text-[var(--color-mocha-red)]"
                : "sr-only"
            }
          >
            {billError ?? ""}
          </p>

          <div className="flex flex-wrap gap-2 items-center">
            {!billingLoaded ? (
              <span role="status" className="text-[var(--color-mocha-subtext0)]">
                Loading billing status…
              </span>
            ) : (billing?.plan || hasLiveSub) && status !== "none" ? (
              <>
                <div className="inline-flex items-center gap-1.5">
                  <span>Current plan:</span>
                  <Badge variant="secondary">
                    {billing?.plan
                      ? getPlanDisplayMeta(billing, billing.plan).label
                      : isCurrentPlanStatus(status)
                        ? "Active subscription"
                        : "Subscription"}
                  </Badge>
                </div>
                <span className="text-[var(--color-mocha-subtext0)]">
                  Status: {status}
                  {formatPeriodLabel({
                    status,
                    cancelAtPeriodEnd,
                    currentPeriodEnd: billing?.currentPeriodEnd ?? null,
                  })}
                </span>
              </>
            ) : (
              <span className="text-[var(--color-mocha-subtext0)]">No active plan yet</span>
            )}
          </div>

          <div className="flex flex-wrap gap-3 items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)]/60 px-3.5 py-2.5 text-xs">
            <div className="space-y-1 min-h-[2.25rem]">
              {!billingLoaded ? (
                <span className="text-[var(--color-mocha-subtext0)]">Loading team seat allowance…</span>
              ) : (
                <>
                  <div className="font-medium text-[var(--color-mocha-text)]">
                    Team seats:{" "}
                    <span className="text-[var(--color-brand-sky)] tabular-nums">
                      Up to {effectiveSeatLimit} seats
                    </span>
                    {clerkMembersCount !== null ? (
                      <span className="text-[var(--color-mocha-subtext0)]">
                        {" "}
                        · {clerkMembersCount} active{" "}
                        {clerkMembersCount === 1 ? "member" : "members"}
                        {clerkPendingInvites > 0
                          ? ` + ${clerkPendingInvites} pending ${
                              clerkPendingInvites === 1 ? "invite" : "invites"
                            }`
                          : ""}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[var(--color-mocha-subtext0)]">
                    {isAdmin
                      ? "Invite teammates from the organization switcher in the top bar → "
                      : "Agency Admins can invite teammates from the organization switcher in the top bar → "}
                    <strong>Manage</strong> → <strong>Members</strong>.
                  </p>
                </>
              )}
            </div>
            {hasSeatSyncDrift && isAdmin ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-[44px] whitespace-normal h-auto py-2 text-center"
                disabled={billBusy || !billingLoaded}
                aria-busy={billBusyAction === "resync"}
                onClick={() => void resyncSeats()}
              >
                {billBusyAction === "resync" ? "Syncing seats…" : "Resync team seats"}
              </Button>
            ) : null}
          </div>

          <p
            role="alert"
            aria-live="assertive"
            className={
              isOverSeatLimit
                ? "rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] bg-[var(--color-mocha-surface0)] px-3 py-2 text-xs text-[var(--color-mocha-peach)]"
                : "sr-only"
            }
          >
            {isOverSeatLimit
              ? isAdmin
                ? `Your organization currently uses ${occupiedSeats} seats (${clerkMembersCount} members${
                    clerkPendingInvites > 0 ? ` + ${clerkPendingInvites} pending invites` : ""
                  }), which exceeds your ${effectiveSeatLimit}-seat plan allowance. Upgrade your tier or remove excess members/invites in Manage → Members${
                    hasSeatSyncDrift ? ", then click Resync team seats" : ""
                  }.`
                : `Your organization currently uses ${occupiedSeats} seats, which exceeds your ${effectiveSeatLimit}-seat plan allowance. Ask an Agency Admin to upgrade your tier or remove excess members/invites in Manage → Members.`
              : ""}
          </p>

          {!isAdmin ? (
            <p
              id="billing-admin-note"
              className="text-xs text-[var(--color-mocha-subtext0)]"
            >
              Only Agency Admins can start checkout, open the Stripe Billing Portal, or cancel a
              subscription.
            </p>
          ) : null}

          <ul role="list" className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PLAN_ORDER.map((plan) => {
              const { label, priceMonthly, seats, summary, featured } = getPlanDisplayMeta(
                billing,
                plan,
              );
              const isCurrent = billing?.plan === plan && isCurrentPlanStatus(status);
              const isSelected = highlightedPlan === plan && !isCurrent;
              const portalCardAction: PortalBusyTrigger = `portal:card:${plan}`;
              const checkoutAction: BillingBusyAction = `checkout:${plan}`;
              const mockAction: BillingBusyAction = `mock:${plan}`;

              return (
                <li
                  key={plan}
                  className={`mc-glass rounded-md p-4 flex flex-col justify-between gap-4 ${
                    isSelected || isCurrent
                      ? "mc-neon-border"
                      : featured
                        ? "border border-[var(--color-brand-sky)]/40"
                        : ""
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h3 className="font-semibold text-[var(--color-mocha-text)]">{label}</h3>
                      <div className="flex flex-wrap items-center gap-1">
                        {isCurrent ? <Badge variant="secondary">Current plan</Badge> : null}
                        {isSelected ? <Badge variant="secondary">Selected</Badge> : null}
                        {featured ? <Badge variant="secondary">Most popular</Badge> : null}
                      </div>
                    </div>

                    <div className="min-h-[2rem] flex items-baseline">
                      {!billingLoaded ? (
                        <span className="text-xs text-[var(--color-mocha-subtext0)]">
                          Loading price…
                        </span>
                      ) : (
                        <p className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--color-mocha-text)]">
                          ${priceMonthly}
                          <span
                            aria-hidden="true"
                            className="text-xs font-normal text-[var(--color-mocha-subtext0)]"
                          >
                            /mo
                          </span>
                          <span className="sr-only"> per month</span>
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-[var(--color-mocha-subtext1)]">
                      Up to {seats} team seats · flat agency plan
                    </div>
                    <p className="text-xs text-[var(--color-mocha-subtext0)] leading-relaxed">
                      {summary}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {planCardMode === "portal" ? (
                      <Button
                        type="button"
                        variant={isCurrent || isSelected ? "default" : "secondary"}
                        className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-busy={billBusyAction === portalCardAction}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void openPortal(portalCardAction)}
                      >
                        {billBusyAction === portalCardAction
                          ? "Opening Billing Portal…"
                          : showPaymentRecovery
                            ? status === "paused"
                              ? `Manage ${label} in Billing Portal`
                              : `Update payment for ${label}`
                            : isCurrent
                              ? `Manage ${label} in Portal`
                              : `Switch to ${label} in Portal`}
                      </Button>
                    ) : planCardMode === "support" ? (
                      <a
                        href="mailto:billing@hustlelaunch.com"
                        className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--color-brand-sky)] underline underline-offset-2"
                      >
                        Contact billing@hustlelaunch.com to manage {label}
                      </a>
                    ) : (
                      <Button
                        type="button"
                        variant={isSelected || (!highlightedPlan && featured) ? "default" : "secondary"}
                        className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-busy={billBusyAction === checkoutAction}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void startCheckout(plan)}
                      >
                        {billBusyAction === checkoutAction ? "Redirecting…" : `Checkout ${label}`}
                      </Button>
                    )}

                    {allowDevMock ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-busy={billBusyAction === mockAction}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void activateMock(plan)}
                      >
                        {billBusyAction === mockAction
                          ? `Activating ${label}…`
                          : `Mock ${label} (dev)`}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          {allowDevMock ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Local development preview: Stripe is not configured on this environment, so mock
              activation is available for testing.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {canOpenPortal && cancelPath !== "portal_scheduled" ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                disabled={!isAdmin || billBusy || !billingLoaded}
                aria-busy={billBusyAction === "portal:open"}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => void openPortal("portal:open")}
              >
                {billBusyAction === "portal:open"
                  ? "Opening Billing Portal…"
                  : "Open Billing Portal"}
              </Button>
            ) : null}

            {cancelPath === "portal" ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                disabled={!isAdmin || billBusy || !billingLoaded}
                aria-busy={billBusyAction === "portal:cancel"}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => void openPortal("portal:cancel")}
              >
                {billBusyAction === "portal:cancel"
                  ? "Opening Billing Portal…"
                  : "Cancel in Billing Portal"}
              </Button>
            ) : null}

            {cancelPath === "portal_scheduled" ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                disabled={!isAdmin || billBusy || !billingLoaded}
                aria-busy={billBusyAction === "portal:scheduled"}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => void openPortal("portal:scheduled")}
              >
                {billBusyAction === "portal:scheduled"
                  ? "Opening Billing Portal…"
                  : "Manage or resume in Billing Portal"}
              </Button>
            ) : null}

            {cancelPath === "mock" && !confirmCancel ? (
              <Button
                ref={cancelTriggerRef}
                type="button"
                variant="ghost"
                className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
                disabled={!isAdmin || billBusy || !billingLoaded}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => {
                  setConfirmCancel(true);
                  setBillError(null);
                  setBillNote(null);
                }}
              >
                Cancel mock subscription
              </Button>
            ) : null}

            {cancelPath === "mock" && confirmCancel ? (
              <div
                role="group"
                aria-label="Confirm mock subscription cancellation"
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] px-3 py-2"
              >
                <span className="text-[13px] text-[var(--color-mocha-peach)]">
                  Cancel this local mock subscription now?
                </span>
                <Button
                  ref={confirmCancelBtnRef}
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="min-h-[44px] whitespace-normal h-auto py-2 text-center"
                  disabled={!isAdmin || billBusy || !billingLoaded}
                  aria-busy={billBusyAction === "cancel"}
                  aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                  onClick={() => void confirmCancellation()}
                >
                  {billBusyAction === "cancel" ? "Canceling…" : "Confirm cancel"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-[44px] whitespace-normal h-auto py-2 text-center"
                  disabled={billBusy}
                  onClick={() => setConfirmCancel(false)}
                >
                  Keep plan
                </Button>
              </div>
            ) : null}
          </div>

          {cancelPath === "none" ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Cancel or change plans anytime after subscribing. Review our{" "}
              <Link
                to="/refunds"
                className="text-[var(--color-brand-sky)] underline underline-offset-2"
              >
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          ) : null}

          {cancelPath === "portal" ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Manage plan changes or cancel renewal in the Stripe Billing Portal. See our{" "}
              <Link
                to="/refunds"
                className="text-[var(--color-brand-sky)] underline underline-offset-2"
              >
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          ) : null}

          {cancelPath === "portal_scheduled" ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Cancellation is scheduled for the end of your current billing period. Open the Stripe
              Billing Portal to resume your plan, or review our{" "}
              <Link
                to="/refunds"
                className="text-[var(--color-brand-sky)] underline underline-offset-2"
              >
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          ) : null}

          {cancelPath === "support" ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              To manage or cancel this subscription, email{" "}
              <a
                href="mailto:billing@hustlelaunch.com"
                className="text-[var(--color-brand-sky)] underline underline-offset-2"
              >
                billing@hustlelaunch.com
              </a>{" "}
              or review our{" "}
              <Link
                to="/refunds"
                className="text-[var(--color-brand-sky)] underline underline-offset-2"
              >
                Refund &amp; Cancellation Policy
              </Link>
              .
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-base">Outbound Webhook Test</CardTitle>
          <CardDescription>
            Send a signed test payload to an HTTPS endpoint (Admin only).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5 text-sm">
            <label htmlFor="webhook-test-url" className="block text-[var(--color-mocha-subtext1)]">
              Webhook URL (HTTPS)
            </label>
            <Input
              id="webhook-test-url"
              type="url"
              value={hookUrl}
              disabled={!isAdmin || hookBusy}
              aria-describedby={!isAdmin ? "webhook-admin-note" : undefined}
              onChange={(e) => setHookUrl(e.target.value)}
              placeholder="https://hooks.youragency.com/mission-control"
            />
          </div>
          <Button
            type="button"
            className="min-h-[44px] whitespace-normal h-auto py-2.5 text-center"
            onClick={() => void testWebhook()}
            disabled={!isAdmin || hookBusy || !hookUrl.trim()}
            aria-busy={hookBusy}
            aria-describedby={!isAdmin ? "webhook-admin-note" : undefined}
          >
            {hookBusy ? "Sending…" : "Send test webhook"}
          </Button>
          {!isAdmin ? (
            <p id="webhook-admin-note" className="text-xs text-[var(--color-mocha-subtext0)]">
              Admin role required to send outbound webhooks.
            </p>
          ) : null}
          <p
            role="status"
            aria-live="polite"
            className={hookNote ? "text-xs text-[var(--color-mocha-green)]" : "sr-only"}
          >
            {hookNote ?? ""}
          </p>
          <p
            role="alert"
            aria-live="assertive"
            className={hookError ? "text-xs text-[var(--color-mocha-red)]" : "sr-only"}
          >
            {hookError ?? ""}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-base">Keyboard shortcuts</CardTitle>
          <CardDescription>⌘K command palette</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid sm:grid-cols-2 gap-1 text-xs font-mono text-[var(--color-mocha-subtext0)]">
            {KEYMAP.map((k) => (
              <li key={k.keys}>
                <span className="text-[var(--color-brand-sky)]">{k.keys}</span> — {k.action}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
