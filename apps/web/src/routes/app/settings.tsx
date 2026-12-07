import { createFileRoute, Link } from "@tanstack/react-router";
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
  getPlanDisplayMeta,
  hasLiveStripeSub,
  hasStripeCustomer,
  isCurrentPlanStatus,
  isPaymentRecoveryStatus,
  normalizeBillingStatus,
  resolveCancellationPath,
  resolvePlanCardMode,
  type BillingLike,
  type PlanId,
} from "@/lib/billing-ui";
import { onboardingDoneStorageKey } from "@/routes/onboarding";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/mc/card";
import { Badge } from "@/components/mc/badge";
import { Button } from "@/components/mc/button";
import { Input } from "@/components/mc/input";
import { KEYMAP } from "@/lib/keymap";
import { Separator } from "@/components/mc/separator";

export const Route = createFileRoute("/app/settings")({
  component: SettingsPage,
});

const PLAN_ORDER: readonly PlanId[] = ["starter", "pro", "enterprise"] as const;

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
  | `checkout:${PlanId}`
  | `mock:${PlanId}`;

function SettingsPage() {
  const { orgId, orgRole } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();
  const isAdmin = useIsAgencyAdmin();
  const { organization } = useOrganization();
  const { user } = useUser();

  const agency = useQuery(api.agencies.getMine, isAuthenticated ? {} : "skip");
  const billingRaw = useQuery(api.billing.getMine, isAuthenticated ? {} : "skip");
  const billing = billingRaw as BillingLike | null | undefined;
  const billingLoaded = billing !== undefined;

  const [localOnboardingDone, setLocalOnboardingDone] = useState(false);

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

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const b = q.get("billing");
    if (b === "success") {
      setBillNote(
        "Checkout complete — activating your plan now. This page updates automatically.",
      );
      setBillError(null);
    } else if (b === "cancel") {
      setBillNote("Checkout was canceled. No charges were made.");
      setBillError(null);
    }
  }, []);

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
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account</CardTitle>
            <CardDescription>Signed-in operator and role</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div>
              Email:{" "}
              <span className="text-[var(--color-brand-sky)]">
                {user?.primaryEmailAddress?.emailAddress ?? "—"}
              </span>
            </div>
            <div>
              Workspace: {organization?.name ?? "—"}{" "}
              <Badge variant="secondary">
                {isAdmin ? "Admin" : orgRole === "org:member" ? "Member" : "Staff"}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Agency Workspace</CardTitle>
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
              <CardTitle className="text-base">Subscription &amp; Billing</CardTitle>
              <CardDescription>
                Flat seat-based agency plans via Stripe. Authoritative rates and taxes are
                confirmed in Stripe Checkout before you pay.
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
                  className="whitespace-normal h-auto py-1.5 text-center"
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
                  className="text-xs text-[var(--color-brand-sky)] underline underline-offset-2"
                >
                  Contact billing@hustlelaunch.com
                </a>
              )}
            </div>
          ) : null}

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

          {!isAdmin ? (
            <p
              id="billing-admin-note"
              className="text-xs text-[var(--color-mocha-subtext0)]"
            >
              Only Agency Admins can start checkout, open the Stripe Billing Portal, or cancel a
              subscription.
            </p>
          ) : null}

          <div className="grid sm:grid-cols-3 gap-3">
            {PLAN_ORDER.map((plan) => {
              const { label, seats } = getPlanDisplayMeta(billing, plan);
              const isCurrent = billing?.plan === plan && isCurrentPlanStatus(status);
              const portalCardAction: PortalBusyTrigger = `portal:card:${plan}`;
              const checkoutAction: BillingBusyAction = `checkout:${plan}`;
              const mockAction: BillingBusyAction = `mock:${plan}`;

              return (
                <div key={plan} className="mc-glass rounded-md p-4 space-y-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="font-medium">{label}</div>
                      {isCurrent ? <Badge variant="secondary">Current plan</Badge> : null}
                    </div>
                    <div className="text-xs text-[var(--color-mocha-subtext0)]">
                      Up to {seats} team seats · flat agency plan
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {planCardMode === "portal" ? (
                      <Button
                        type="button"
                        variant={isCurrent ? "default" : "secondary"}
                        className="whitespace-normal h-auto py-2 text-center"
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
                        className="text-xs text-[var(--color-brand-sky)] underline underline-offset-2"
                      >
                        Contact billing@hustlelaunch.com to manage {label}
                      </a>
                    ) : (
                      <Button
                        type="button"
                        variant={isCurrent ? "default" : "secondary"}
                        className="whitespace-normal h-auto py-2 text-center"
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
                        className="whitespace-normal h-auto py-2 text-center"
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
                </div>
              );
            })}
          </div>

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
                className="whitespace-normal h-auto py-2 text-center"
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
                className="whitespace-normal h-auto py-2 text-center"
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
                className="whitespace-normal h-auto py-2 text-center"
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
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] px-3 py-1.5"
              >
                <span className="text-xs text-[var(--color-mocha-peach)]">
                  Cancel this local mock subscription now?
                </span>
                <Button
                  ref={confirmCancelBtnRef}
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="text-[var(--color-mocha-crust)]"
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

          <p
            role="status"
            aria-live="polite"
            className={billNote ? "text-xs text-[var(--color-brand-sky)]" : "sr-only"}
          >
            {billNote ?? ""}
          </p>
          {billError ? (
            <p role="alert" className="text-xs text-[var(--color-mocha-red)]">
              {billError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Outbound Webhook Test</CardTitle>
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
              onChange={(e) => setHookUrl(e.target.value)}
              placeholder="https://hooks.youragency.com/mission-control"
            />
          </div>
          <Button
            type="button"
            onClick={() => void testWebhook()}
            disabled={!isAdmin || hookBusy || !hookUrl.trim()}
            aria-busy={hookBusy}
          >
            {hookBusy ? "Sending…" : "Send test webhook"}
          </Button>
          {!isAdmin ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Admin role required to send outbound webhooks.
            </p>
          ) : null}
          {hookNote ? (
            <p role="status" aria-live="polite" className="text-xs text-[var(--color-mocha-green)]">
              {hookNote}
            </p>
          ) : null}
          {hookError ? (
            <p role="alert" className="text-xs text-[var(--color-mocha-red)]">
              {hookError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Keyboard shortcuts</CardTitle>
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
