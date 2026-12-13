import { describe, expect, test } from "bun:test";
import {
  canCancelSubscription,
  canUseDevMock,
  extractBillingRedirectUrl,
  formatPeriodLabel,
  getEffectiveSeatLimit,
  getPlanDisplayMeta,
  hasLiveStripeSub,
  hasSeatSyncDrift,
  hasStripeCustomer,
  isCurrentPlanStatus,
  isPaymentRecoveryStatus,
  normalizeBillingStatus,
  resolveCancellationPath,
  resolvePlanCardMode,
  type BillingLike,
} from "../src/lib/billing-ui";

describe("hasStripeCustomer, hasLiveStripeSub, canUseDevMock & getPlanDisplayMeta", () => {
  test("enforces authoritative ID precedence over stale booleans and trims whitespace", () => {
    expect(hasStripeCustomer(null)).toBe(false);
    expect(hasStripeCustomer(undefined)).toBe(false);
    expect(hasStripeCustomer({ stripeCustomerId: "cus_mock_123", hasCustomer: true })).toBe(false);
    expect(hasStripeCustomer({ stripeCustomerId: " cus_mock_123 ", hasCustomer: true })).toBe(false);
    expect(hasStripeCustomer({ stripeCustomerId: "   ", hasCustomer: true })).toBe(false);
    expect(hasStripeCustomer({ stripeCustomerId: null, hasCustomer: true })).toBe(false);
    expect(hasStripeCustomer({ stripeCustomerId: "cus_real_123", hasCustomer: false })).toBe(true);
    expect(hasStripeCustomer({ stripeCustomerId: "cus_real_123" })).toBe(true);
    expect(hasStripeCustomer({ hasCustomer: true })).toBe(true);
    expect(hasStripeCustomer({ hasCustomer: false })).toBe(false);

    expect(hasLiveStripeSub(null)).toBe(false);
    expect(hasLiveStripeSub(undefined)).toBe(false);
    expect(
      hasLiveStripeSub({ stripeSubscriptionId: "sub_mock_123", hasLiveSubscription: true }),
    ).toBe(false);
    expect(
      hasLiveStripeSub({ stripeSubscriptionId: " sub_mock_123 ", hasLiveSubscription: true }),
    ).toBe(false);
    expect(hasLiveStripeSub({ stripeSubscriptionId: "  ", hasLiveSubscription: true })).toBe(false);
    expect(hasLiveStripeSub({ stripeSubscriptionId: null, hasLiveSubscription: true })).toBe(false);
    expect(
      hasLiveStripeSub({ stripeSubscriptionId: "sub_live_123", hasLiveSubscription: false }),
    ).toBe(true);
    expect(hasLiveStripeSub({ stripeSubscriptionId: "sub_live_123" })).toBe(true);
    expect(hasLiveStripeSub({ hasLiveSubscription: true })).toBe(true);
    expect(hasLiveStripeSub({ hasLiveSubscription: false })).toBe(false);
  });

  test("canUseDevMock blocks mock activation whenever Stripe is configured or live IDs exist", () => {
    expect(canUseDevMock(null)).toBe(false);
    expect(canUseDevMock({})).toBe(false);
    expect(canUseDevMock({ stripeConfigured: true })).toBe(false);
    expect(canUseDevMock({ stripeConfigured: false })).toBe(true);
    expect(
      canUseDevMock({
        stripeConfigured: false,
        stripeCustomerId: "cus_mock_1",
        stripeSubscriptionId: "sub_mock_1",
      }),
    ).toBe(true);
    // Must NEVER overwrite real Stripe customer or subscription IDs
    expect(
      canUseDevMock({
        stripeConfigured: false,
        stripeCustomerId: "cus_live_1",
        stripeSubscriptionId: "sub_live_1",
      }),
    ).toBe(false);
    expect(
      canUseDevMock({
        stripeConfigured: false,
        stripeCustomerId: "cus_live_1",
        stripeSubscriptionId: null,
      }),
    ).toBe(false);
    expect(
      canUseDevMock({
        stripeConfigured: false,
        stripeCustomerId: null,
        stripeSubscriptionId: "sub_live_1",
      }),
    ).toBe(false);
  });

  test("getPlanDisplayMeta falls back cleanly to canonical $99/$299/$699 when catalog is omitted", () => {
    expect(getPlanDisplayMeta(null, "starter")).toMatchObject({
      label: "Starter",
      priceMonthly: 99,
      seats: 3,
      featured: false,
    });
    expect(getPlanDisplayMeta(null, "pro")).toMatchObject({
      label: "Agency Pro",
      priceMonthly: 299,
      seats: 15,
      featured: true,
    });
    expect(getPlanDisplayMeta(null, "enterprise")).toMatchObject({
      label: "Enterprise",
      priceMonthly: 699,
      seats: 100,
      featured: false,
    });
    expect(
      getPlanDisplayMeta(
        {
          catalog: {
            starter: { label: "Solo", priceMonthly: 49, seats: 2 },
            pro: { label: "Agency Pro", priceMonthly: 149, seats: 15 },
            enterprise: { label: "Enterprise", priceMonthly: 499, seats: 100 },
          },
        },
        "starter",
      ),
    ).toMatchObject({ label: "Solo", priceMonthly: 49, seats: 2 });
  });

  test("getEffectiveSeatLimit & hasSeatSyncDrift handle invalid seatLimits, Clerk 0 unlimited sentinel, and mock subs", () => {
    for (const badLimit of [0, -1, 3.5, Number.NaN, Number.POSITIVE_INFINITY, null]) {
      expect(
        getEffectiveSeatLimit({ seatLimit: badLimit, plan: "pro", status: "active" }),
      ).toBe(15);
    }
    expect(getEffectiveSeatLimit({ seatLimit: 3, plan: "enterprise", status: "active" })).toBe(3);

    // Loading, dev-mock, and padded sub_mock_ never report drift
    expect(
      hasSeatSyncDrift({
        billingLoaded: false,
        showDevMock: false,
        billing: { plan: "pro", status: "active", stripeSubscriptionId: "sub_live_1", clerkSyncedSeats: null },
        clerkMaxSeats: 3,
      }),
    ).toBe(false);
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: true,
        billing: { plan: "pro", status: "active", stripeSubscriptionId: "sub_live_1", clerkSyncedSeats: null },
        clerkMaxSeats: 3,
      }),
    ).toBe(false);
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: "pro", status: "active", stripeSubscriptionId: " sub_mock_1 ", clerkSyncedSeats: null },
        clerkMaxSeats: 3,
      }),
    ).toBe(false);

    // Clerk unlimited sentinel (0) MUST flag drift against 3-seat unsubscribed or 15-seat Pro
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: null, status: "none", seatLimit: 3, clerkSyncedSeats: null },
        clerkMaxSeats: 0,
      }),
    ).toBe(true);
    // Unsubscribed org properly capped at 3 has zero drift
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: null, status: "none", seatLimit: 3, clerkSyncedSeats: null },
        clerkMaxSeats: 3,
      }),
    ).toBe(false);
    // Live sub with clerkSyncedSeats null flags drift even if clerkMaxSeats is null
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: "pro", status: "active", stripeSubscriptionId: "sub_live_1", seatLimit: 15, clerkSyncedSeats: null },
        clerkMaxSeats: null,
      }),
    ).toBe(true);
    // Live sub converged at 15 in both Convex and Clerk has zero drift
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: "pro", status: "active", stripeSubscriptionId: "sub_live_1", seatLimit: 15, clerkSyncedSeats: 15 },
        clerkMaxSeats: 15,
      }),
    ).toBe(false);
    // Downgrade blocked by 422 (clerkSyncedSeats=15 vs effectiveSeatLimit=3) flags drift
    expect(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { plan: "starter", status: "active", stripeSubscriptionId: "sub_live_1", seatLimit: 3, clerkSyncedSeats: 15 },
        clerkMaxSeats: 15,
      }),
    ).toBe(true);
  });
});

describe("normalizeBillingStatus, isCurrentPlanStatus & canCancelSubscription", () => {
  test("normalizes empty/missing statuses and handles terminal, incomplete, and plan-less rows", () => {
    expect(normalizeBillingStatus(null)).toBe("none");
    expect(normalizeBillingStatus({})).toBe("none");
    expect(normalizeBillingStatus({ status: "" })).toBe("none");
    expect(normalizeBillingStatus({ status: "   " })).toBe("none");
    expect(normalizeBillingStatus({ status: " active " })).toBe("active");

    expect(isCurrentPlanStatus("active")).toBe(true);
    expect(isCurrentPlanStatus("incomplete")).toBe(true);
    expect(isCurrentPlanStatus("")).toBe(false);
    expect(isCurrentPlanStatus("   ")).toBe(false);
    expect(isCurrentPlanStatus("none")).toBe(false);
    expect(isCurrentPlanStatus("canceled")).toBe(false);
    expect(isCurrentPlanStatus("incomplete_expired")).toBe(false);

    expect(isPaymentRecoveryStatus("past_due")).toBe(true);
    expect(isPaymentRecoveryStatus("unpaid")).toBe(true);
    expect(isPaymentRecoveryStatus("paused")).toBe(true);
    expect(isPaymentRecoveryStatus("incomplete")).toBe(true);
    expect(isPaymentRecoveryStatus("active")).toBe(false);
    expect(isPaymentRecoveryStatus("")).toBe(false);

    expect(canCancelSubscription(null)).toBe(false);
    expect(canCancelSubscription({ plan: "starter", status: "none" })).toBe(false);
    expect(canCancelSubscription({ plan: "starter", status: "canceled" })).toBe(false);
    expect(canCancelSubscription({ plan: "starter", status: "incomplete_expired" })).toBe(false);
    expect(canCancelSubscription({ plan: "starter", status: "" })).toBe(false);
    // Negative coverage for Boolean(plan || hasLiveSub) on non-terminal statuses
    expect(canCancelSubscription({ plan: null, status: "active" })).toBe(false);
    expect(
      canCancelSubscription({
        plan: null,
        status: "active",
        stripeSubscriptionId: "sub_mock_1",
        stripeCustomerId: "cus_live_1",
      }),
    ).toBe(false);

    expect(canCancelSubscription({ plan: "starter", status: "active" })).toBe(true);
    // Live subscriber on an unmapped/legacy price (plan null) must still be cancellable
    expect(
      canCancelSubscription({ plan: null, status: "active", stripeSubscriptionId: "sub_live_1" }),
    ).toBe(true);
    expect(
      canCancelSubscription({
        plan: null,
        status: "incomplete_expired",
        stripeSubscriptionId: "sub_live_1",
      }),
    ).toBe(false);
  });
});

describe("resolveCancellationPath total truth table", () => {
  test("returns 'none' for missing, canceled, incomplete_expired, or plan-less non-live rows", () => {
    expect(resolveCancellationPath(null, false)).toBe("none");
    expect(resolveCancellationPath({ plan: "pro", status: "none" }, false)).toBe("none");
    expect(resolveCancellationPath({ plan: "pro", status: "canceled" }, false)).toBe("none");
    expect(resolveCancellationPath({ plan: "pro", status: "incomplete_expired" }, false)).toBe(
      "none",
    );
    expect(resolveCancellationPath({ plan: "pro", status: "canceled" }, true)).toBe("none");
    expect(resolveCancellationPath({ plan: null, status: "active" }, false)).toBe("none");
    expect(
      resolveCancellationPath(
        { plan: null, status: "active", stripeSubscriptionId: "sub_mock_1", stripeCustomerId: "cus_live_1" },
        false,
      ),
    ).toBe("none");
  });

  test("routes live prod subscriptions with customer to Stripe Billing Portal", () => {
    const activeLive: BillingLike = {
      plan: "pro",
      status: "active",
      stripeCustomerId: "cus_live_1",
      stripeSubscriptionId: "sub_live_1",
    };
    expect(resolveCancellationPath(activeLive, false)).toBe("portal");
    expect(resolveCancellationPath({ ...activeLive, cancelAtPeriodEnd: true }, false)).toBe(
      "portal_scheduled",
    );
    // Skewed prod payload omitting stripeSubscriptionId still routes customer to Portal
    expect(
      resolveCancellationPath(
        { plan: "starter", status: "active", stripeCustomerId: "cus_live_2" },
        false,
      ),
    ).toBe("portal");
    // Plan-less live sub with customer still routes to Portal
    expect(
      resolveCancellationPath(
        {
          plan: null,
          status: "past_due",
          stripeCustomerId: "cus_live_3",
          stripeSubscriptionId: "sub_live_3",
        },
        false,
      ),
    ).toBe("portal");
  });

  test("restricts 'mock' strictly to showDevMock && !hasLiveSub && !hasCustomer", () => {
    const mockSub: BillingLike = {
      plan: "starter",
      status: "active",
      stripeCustomerId: "cus_mock_1",
      stripeSubscriptionId: "sub_mock_1",
      stripeConfigured: false,
    };
    expect(resolveCancellationPath(mockSub, true)).toBe("mock");
    // Leftover mock row when showDevMock is false must NEVER call mock cancelMine or Portal
    expect(resolveCancellationPath(mockSub, false)).toBe("support");
    // Skewed row with real Stripe customer + omitted sub ID under showDevMock must NEVER route to mock
    expect(
      resolveCancellationPath(
        { plan: "starter", status: "active", stripeCustomerId: "cus_live_2" },
        true,
      ),
    ).toBe("support");
  });

  test("falls back to 'support' when customer is missing or dev-mock sees a live sub", () => {
    expect(
      resolveCancellationPath(
        { plan: "pro", status: "active", stripeSubscriptionId: "sub_live_1", stripeCustomerId: null },
        false,
      ),
    ).toBe("support");
    expect(
      resolveCancellationPath(
        {
          plan: "pro",
          status: "active",
          cancelAtPeriodEnd: true,
          stripeSubscriptionId: "sub_live_1",
          stripeCustomerId: null,
        },
        false,
      ),
    ).toBe("support");
    expect(
      resolveCancellationPath(
        {
          plan: "pro",
          status: "active",
          stripeCustomerId: "cus_live_1",
          stripeSubscriptionId: "sub_live_1",
        },
        true,
      ),
    ).toBe("support");
  });
});

describe("resolvePlanCardMode total 3-way partition", () => {
  test("never falls through to duplicate Checkout for any non-terminal live or skewed active subscription", () => {
    const nonTerminal = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"];
    for (const status of nonTerminal) {
      expect(
        resolvePlanCardMode(
          { status, stripeCustomerId: "cus_live_1", stripeSubscriptionId: "sub_live_1" },
          false,
        ),
      ).toBe("portal");
      expect(
        resolvePlanCardMode(
          { status, stripeCustomerId: null, stripeSubscriptionId: "sub_live_1" },
          false,
        ),
      ).toBe("support");
      // Live sub + active status + real customer + showDevMock => support (NOT checkout)
      expect(
        resolvePlanCardMode(
          { status, stripeCustomerId: "cus_live_1", stripeSubscriptionId: "sub_live_1" },
          true,
        ),
      ).toBe("support");
      // Skewed payload omitting stripeSubscriptionId & hasLiveSubscription with real customer
      expect(
        resolvePlanCardMode(
          { plan: "starter", status, stripeCustomerId: "cus_live_2" },
          false,
        ),
      ).toBe("portal");
      expect(
        resolvePlanCardMode(
          { plan: "starter", status, stripeCustomerId: "cus_live_2" },
          true,
        ),
      ).toBe("support");
      // Skewed payload omitting both customer & sub IDs in prod (!showDevMock) with active plan
      expect(resolvePlanCardMode({ plan: "starter", status }, false)).toBe("support");
    }
  });

  test("returns 'checkout' for none, canceled, incomplete_expired, or explicit mock subscriptions", () => {
    expect(resolvePlanCardMode(null, false)).toBe("checkout");
    expect(
      resolvePlanCardMode(
        { status: "none", stripeCustomerId: "cus_live_1", stripeSubscriptionId: "sub_live_1" },
        false,
      ),
    ).toBe("checkout");
    expect(
      resolvePlanCardMode(
        { status: "canceled", stripeCustomerId: "cus_live_1", stripeSubscriptionId: "sub_live_1" },
        false,
      ),
    ).toBe("checkout");
    expect(
      resolvePlanCardMode(
        {
          status: "incomplete_expired",
          stripeCustomerId: "cus_live_1",
          stripeSubscriptionId: "sub_live_1",
        },
        false,
      ),
    ).toBe("checkout");
    expect(
      resolvePlanCardMode(
        { status: "active", stripeCustomerId: "cus_mock_1", stripeSubscriptionId: "sub_mock_1" },
        true,
      ),
    ).toBe("checkout");
    expect(
      resolvePlanCardMode(
        { status: "active", stripeCustomerId: "cus_mock_1", stripeSubscriptionId: "sub_mock_1" },
        false,
      ),
    ).toBe("checkout");
  });
});

describe("extractBillingRedirectUrl", () => {
  test("accepts valid https Stripe host URLs for both ok:true and skew { url } responses", () => {
    expect(
      extractBillingRedirectUrl(
        { ok: true, url: "https://billing.stripe.com/p/session/test_123" },
        "fallback",
      ),
    ).toEqual({ ok: true, url: "https://billing.stripe.com/p/session/test_123" });

    expect(
      extractBillingRedirectUrl(
        { url: "  https://checkout.stripe.com/c/pay/cs_test_123  " },
        "fallback",
      ),
    ).toEqual({ ok: true, url: "https://checkout.stripe.com/c/pay/cs_test_123" });
  });

  test("rejects non-true ok, missing/non-string url/error, arbitrary hosts, ports, and credentials", () => {
    expect(
      extractBillingRedirectUrl(
        { ok: false, url: "https://checkout.stripe.com/c/pay/cs_1", error: "  Portal disabled  " },
        "fallback",
      ),
    ).toEqual({ ok: false, error: "Portal disabled" });

    // Truthy non-boolean ok values must be rejected
    expect(
      extractBillingRedirectUrl(
        { ok: 1, url: "https://checkout.stripe.com/c/pay/cs_1" },
        "fallback",
      ),
    ).toEqual({ ok: false, error: "fallback" });
    expect(
      extractBillingRedirectUrl(
        { ok: "true", url: "https://checkout.stripe.com/c/pay/cs_1" },
        "fallback",
      ),
    ).toEqual({ ok: false, error: "fallback" });

    // Missing / non-string url & errText propagation
    expect(extractBillingRedirectUrl({ ok: true }, "fallback")).toEqual({
      ok: false,
      error: "fallback",
    });
    expect(extractBillingRedirectUrl({ ok: true, url: 123 }, "fallback")).toEqual({
      ok: false,
      error: "fallback",
    });
    expect(extractBillingRedirectUrl({ ok: true, url: "", error: "No URL" }, "fallback")).toEqual({
      ok: false,
      error: "No URL",
    });
    expect(extractBillingRedirectUrl({ error: "Portal unavailable" }, "fallback")).toEqual({
      ok: false,
      error: "Portal unavailable",
    });
    expect(extractBillingRedirectUrl({ ok: false, error: 500 }, "fallback")).toEqual({
      ok: false,
      error: "fallback",
    });
    expect(extractBillingRedirectUrl({ ok: false, error: { message: "err" } }, "fallback")).toEqual(
      { ok: false, error: "fallback" },
    );
    expect(extractBillingRedirectUrl({ ok: false, error: "   " }, "fallback")).toEqual({
      ok: false,
      error: "fallback",
    });
    expect(
      extractBillingRedirectUrl({ ok: undefined, url: "https://checkout.stripe.com" }, "fallback"),
    ).toEqual({ ok: false, error: "fallback" });
    expect(extractBillingRedirectUrl(null, "fallback")).toEqual({ ok: false, error: "fallback" });
    expect(extractBillingRedirectUrl("https://checkout.stripe.com", "fallback")).toEqual({
      ok: false,
      error: "fallback",
    });

    const badUrls = [
      "",
      "   ",
      "http://checkout.stripe.com/c/pay/123",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "//checkout.stripe.com/c/pay/123",
      "/app/settings",
      "https://attacker.example/phish",
      "https://checkout.stripe.com.evil.example/c/pay/123",
      "https://checkout.stripe.com:8443/c/pay/123",
      "https://user:pass@checkout.stripe.com/c/pay/123",
      "https://user@checkout.stripe.com/c/pay/123",
      "https://:pass@checkout.stripe.com/c/pay/123",
    ];
    for (const url of badUrls) {
      expect(extractBillingRedirectUrl({ ok: true, url }, "fallback")).toEqual({
        ok: false,
        error: "fallback",
      });
    }
  });
});

describe("formatPeriodLabel", () => {
  test("handles precedence, non-renewing statuses, and invalid/non-finite timestamps", () => {
    const ts = Date.UTC(2026, 11, 31);
    const dateStr = new Date(ts).toLocaleDateString();

    // Ended takes precedence over cancelAtPeriodEnd
    expect(
      formatPeriodLabel({ status: "canceled", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe(` · ended ${dateStr}`);
    expect(
      formatPeriodLabel({ status: "canceled", cancelAtPeriodEnd: true, currentPeriodEnd: ts }),
    ).toBe(` · ended ${dateStr}`);
    expect(
      formatPeriodLabel({
        status: "incomplete_expired",
        cancelAtPeriodEnd: true,
        currentPeriodEnd: ts,
      }),
    ).toBe(` · ended ${dateStr}`);

    // cancelAtPeriodEnd takes precedence over trialing
    expect(
      formatPeriodLabel({ status: "trialing", cancelAtPeriodEnd: true, currentPeriodEnd: ts }),
    ).toBe(` · cancels ${dateStr}`);
    expect(
      formatPeriodLabel({ status: "active", cancelAtPeriodEnd: true, currentPeriodEnd: ts }),
    ).toBe(` · cancels ${dateStr}`);
    expect(
      formatPeriodLabel({ status: "trialing", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe(` · trial ends ${dateStr}`);
    expect(
      formatPeriodLabel({ status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe(` · renews ${dateStr}`);

    // Non-renewing statuses never falsely display "renews"
    expect(
      formatPeriodLabel({ status: "paused", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe("");
    expect(
      formatPeriodLabel({ status: "unpaid", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe("");
    expect(
      formatPeriodLabel({ status: "incomplete", cancelAtPeriodEnd: false, currentPeriodEnd: ts }),
    ).toBe("");

    // Missing, zero, non-finite, and out-of-range timestamps never render "Invalid Date"
    expect(
      formatPeriodLabel({ status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: null }),
    ).toBe("");
    expect(
      formatPeriodLabel({
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: undefined,
      }),
    ).toBe("");
    expect(
      formatPeriodLabel({ status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: 0 }),
    ).toBe("");
    expect(
      formatPeriodLabel({
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: Infinity,
      }),
    ).toBe("");
    expect(
      formatPeriodLabel({
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: -Infinity,
      }),
    ).toBe("");
    expect(
      formatPeriodLabel({ status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: 1e20 }),
    ).toBe("");
  });
});
