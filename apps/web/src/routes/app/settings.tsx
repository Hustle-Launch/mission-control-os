import { createFileRoute } from "@tanstack/react-router";
import { useOrganization, useUser } from "@clerk/tanstack-react-start";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { useMcAuth } from "@/lib/clerk-auth";
import { useIsAgencyAdmin } from "@/lib/auth-guards";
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

const PLAN_ORDER = ["starter", "pro", "enterprise"] as const;

type ExtendedBilling = {
  plan: "starter" | "pro" | "enterprise" | null;
  status: string;
  catalog?: Record<
    "starter" | "pro" | "enterprise",
    { label: string; priceMonthly: number; seats: number }
  >;
  currentPeriodEnd: number | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  hasCustomer: boolean;
  hasLiveSubscription?: boolean;
  cancelAtPeriodEnd?: boolean;
  stripeConfigured?: boolean;
  stripeMode?: string;
};

function formatPeriodLabel(opts: {
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: number | null;
}): string {
  if (!opts.currentPeriodEnd) return "";
  const dateStr = new Date(opts.currentPeriodEnd).toLocaleDateString();
  if (opts.status === "canceled") return ` · ended ${dateStr}`;
  if (opts.cancelAtPeriodEnd) return ` · cancels ${dateStr}`;
  if (opts.status === "trialing") return ` · trial ends ${dateStr}`;
  return ` · renews ${dateStr}`;
}

function SettingsPage() {
  const { orgId, orgRole } = useMcAuth();
  const { isAuthenticated } = useConvexAuth();
  const isAdmin = useIsAgencyAdmin();
  const { organization } = useOrganization();
  const { user } = useUser();

  const agency = useQuery(api.agencies.getMine, isAuthenticated ? {} : "skip");
  const billingRaw = useQuery(api.billing.getMine, isAuthenticated ? {} : "skip");
  const billing = billingRaw as ExtendedBilling | null | undefined;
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
  const cancelViaStripe = useAction(api.billing.cancelViaStripe);
  const createCheckout = useAction(api.billing.createCheckoutSession);
  const createPortal = useAction(api.billing.createPortalSession);
  const fireWebhook = useAction(api.webhooks.fire);

  const [hookUrl, setHookUrl] = useState("");
  const [hookNote, setHookNote] = useState<string | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);
  const [hookBusy, setHookBusy] = useState(false);

  const [billNote, setBillNote] = useState<string | null>(null);
  const [billError, setBillError] = useState<string | null>(null);
  const [billBusy, setBillBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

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

  // Skew-safe capability flags (safe both before and after Convex deploy)
  const showDevMock = billing?.stripeConfigured === false;
  const stripeMode = billing?.stripeMode;
  const hasLiveSub =
    billing?.hasLiveSubscription ??
    Boolean(
      billing?.stripeSubscriptionId &&
        !billing.stripeSubscriptionId.startsWith("sub_mock_"),
    );
  const cancelAtPeriodEnd = Boolean(billing?.cancelAtPeriodEnd);
  const status = billing?.status ?? "none";
  const hasActiveStripeSub =
    hasLiveSub && (status === "active" || status === "trialing" || status === "past_due");
  const canCancel = Boolean(billing?.plan && status !== "canceled" && status !== "none");

  async function openPortal() {
    if (!isAdmin || billBusy) return;
    setBillBusy(true);
    setBillError(null);
    setBillNote(null);
    try {
      const r = await createPortal({});
      if (r.ok) {
        window.location.assign(r.url);
        return;
      }
      setBillError(r.error ?? "Could not open Billing Portal.");
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not open Billing Portal.");
    } finally {
      setBillBusy(false);
    }
  }

  async function startCheckout(plan: (typeof PLAN_ORDER)[number]) {
    if (!isAdmin || billBusy) return;
    setBillBusy(true);
    setBillError(null);
    setBillNote(null);
    try {
      const r = await createCheckout({ plan });
      if (r.ok) {
        window.location.assign(r.url);
        return;
      }
      setBillError(r.error ?? "Could not start Stripe Checkout.");
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not start Stripe Checkout.");
    } finally {
      setBillBusy(false);
    }
  }

  async function activateMock(plan: (typeof PLAN_ORDER)[number]) {
    if (!isAdmin || billBusy || !showDevMock) return;
    setBillBusy(true);
    setBillError(null);
    setBillNote(null);
    try {
      const r = await mockActivate({ plan });
      setBillNote(`Activated ${r.plan} in local dev mode.`);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Could not activate mock plan.");
    } finally {
      setBillBusy(false);
    }
  }

  async function confirmCancellation() {
    if (!isAdmin || billBusy) return;
    setBillBusy(true);
    setBillError(null);
    setBillNote(null);
    try {
      const res = hasLiveSub ? await cancelViaStripe({}) : await cancelBilling();
      if (res && "ok" in res && res.ok === false) {
        setBillError("error" in res && res.error ? String(res.error) : "Cancellation failed.");
        return;
      }
      setBillNote(
        hasLiveSub
          ? "Your subscription has been canceled in Stripe."
          : "Subscription marked canceled.",
      );
      setConfirmCancel(false);
    } catch (e) {
      setBillError(e instanceof Error ? e.message : "Cancellation failed.");
    } finally {
      setBillBusy(false);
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
          {status === "past_due" ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--color-mocha-red)] bg-[var(--color-mocha-surface0)] p-3 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-xs text-[var(--color-mocha-red)]">
                Payment past due — update your payment method in the Stripe Billing Portal to avoid
                service interruption.
              </p>
              {billing?.hasCustomer ? (
                <Button
                  size="sm"
                  disabled={!isAdmin || billBusy}
                  onClick={() => void openPortal()}
                >
                  Update payment in Billing Portal
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 items-center">
            {!billingLoaded ? (
              <span className="text-[var(--color-mocha-subtext0)]">
                Loading billing status…
              </span>
            ) : billing?.plan && status !== "none" ? (
              <>
                <span>
                  Current plan:{" "}
                  <Badge variant="secondary">
                    {billing.catalog?.[billing.plan]?.label ?? billing.plan}
                  </Badge>
                </span>
                <span className="text-[var(--color-mocha-subtext0)]">
                  Status: {status}
                  {formatPeriodLabel({
                    status,
                    cancelAtPeriodEnd,
                    currentPeriodEnd: billing.currentPeriodEnd,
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
              const meta = billing?.catalog?.[plan];
              const label =
                meta?.label ??
                (plan === "pro" ? "Agency Pro" : plan === "starter" ? "Starter" : "Enterprise");
              const seats = meta?.seats ?? (plan === "starter" ? 3 : plan === "pro" ? 15 : 100);
              const isCurrent = billing?.plan === plan && status !== "canceled" && status !== "none";

              return (
                <div key={plan} className="mc-glass rounded-md p-4 space-y-3">
                  <div>
                    <div className="font-medium">{label}</div>
                    <div className="text-xs text-[var(--color-mocha-subtext0)]">
                      Up to {seats} team seats · flat agency plan
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {hasActiveStripeSub ? (
                      <Button
                        type="button"
                        variant={isCurrent ? "default" : "secondary"}
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-busy={billBusy}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void openPortal()}
                      >
                        {status === "past_due"
                          ? "Update payment in Billing Portal"
                          : isCurrent
                            ? `Manage ${label} in Portal`
                            : "Manage plan in Billing Portal"}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant={isCurrent ? "default" : "secondary"}
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-busy={billBusy}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void startCheckout(plan)}
                      >
                        {billBusy ? "Redirecting…" : `Checkout ${label}`}
                      </Button>
                    )}

                    {showDevMock ? (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={!isAdmin || billBusy || !billingLoaded}
                        aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                        onClick={() => void activateMock(plan)}
                      >
                        Mock (dev)
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {showDevMock ? (
            <p className="text-xs text-[var(--color-mocha-subtext0)]">
              Local development preview: Stripe is not configured on this environment, so mock
              activation is available for testing.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {billing?.hasCustomer ? (
              <Button
                type="button"
                variant="secondary"
                disabled={!isAdmin || billBusy}
                aria-busy={billBusy}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => void openPortal()}
              >
                Open Billing Portal
              </Button>
            ) : null}

            {canCancel && !confirmCancel ? (
              <Button
                type="button"
                variant="ghost"
                disabled={!isAdmin || billBusy}
                aria-describedby={!isAdmin ? "billing-admin-note" : undefined}
                onClick={() => {
                  setConfirmCancel(true);
                  setBillError(null);
                  setBillNote(null);
                }}
              >
                Cancel subscription
              </Button>
            ) : null}

            {canCancel && confirmCancel ? (
              <div
                role="group"
                aria-label="Confirm subscription cancellation"
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-mocha-peach)] px-3 py-1.5"
              >
                <span className="text-xs text-[var(--color-mocha-peach)]">
                  Cancel this subscription now?
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={!isAdmin || billBusy}
                  aria-busy={billBusy}
                  onClick={() => void confirmCancellation()}
                >
                  {billBusy ? "Canceling…" : "Confirm cancel"}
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

          {billNote ? (
            <p role="status" aria-live="polite" className="text-xs text-[var(--color-brand-sky)]">
              {billNote}
            </p>
          ) : null}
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
