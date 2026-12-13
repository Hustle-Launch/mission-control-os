import { describe, expect, test } from "bun:test";
import {
  buildClerkOrgSeatLimitRequest,
  buildStripePortalSessionBody,
  classifyClerkSeatSyncResponse,
  classifyStripeMode,
  computeSubscriptionTransition,
  hasActiveRealStripeSubscription,
  isLiveAppUrlSafe,
  normalizeStripeEvent,
  readStripePortalConfigurationId,
  readStripePriceMapFromEnv,
  resolvePlanFromPriceId,
  shouldDispatchStripeEvent,
  validateClerkSecretForIssuer,
  verifyStripeSignature,
  type ExistingSubscriptionLike,
  type StripePriceMap,
} from "../convex/lib/stripeWebhook";

async function signStripePayload(secret: string, timestamp: number, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${body}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${hex}`;
}

const PRICE_MAP: StripePriceMap = {
  starter: "price_starter_123",
  pro: "price_pro_456",
  enterprise: "price_ent_789",
};

describe("verifyStripeSignature", () => {
  test("accepts valid signature and multiple v1 key rotation headers", async () => {
    const secret = "whsec_test_secret_abc";
    const body = JSON.stringify({ id: "evt_1", type: "customer.subscription.updated" });
    const nowSec = 1_750_000_000;
    const valid = await signStripePayload(secret, nowSec, body);
    const sigOnly = valid.split(",v1=")[1]!;

    expect(await verifyStripeSignature(body, valid, secret, 300, nowSec)).toEqual({ ok: true });
    expect(
      await verifyStripeSignature(
        body,
        `t=${nowSec},v1=0000deadbeef,v1=${sigOnly}`,
        secret,
        300,
        nowSec + 60,
      ),
    ).toEqual({ ok: true });
  });

  test("rejects empty secret, bad timestamp, replay skew, and bad signature", async () => {
    const body = "{}";
    const nowSec = 1_750_000_000;
    const valid = await signStripePayload("whsec_abc", nowSec, body);

    expect((await verifyStripeSignature(body, valid, "   ", 300, nowSec)).ok).toBe(false);
    expect((await verifyStripeSignature(body, "t=123abc,v1=dead", "whsec_abc", 300, nowSec)).ok).toBe(false);
    expect((await verifyStripeSignature(body, valid, "whsec_abc", 300, nowSec + 301)).ok).toBe(false);
    expect((await verifyStripeSignature(body + "!", valid, "whsec_abc", 300, nowSec)).ok).toBe(false);
  });
});

describe("Stripe price mapping & mode classification", () => {
  test("reads trimmed env map and resolves plan by priceId", () => {
    const map = readStripePriceMapFromEnv({
      STRIPE_PRICE_STARTER: " price_s ",
      STRIPE_PRICE_PRO: "price_p",
      STRIPE_PRICE_ENTERPRISE: "",
    });
    expect(map).toEqual({ starter: "price_s", pro: "price_p", enterprise: undefined });
    expect(resolvePlanFromPriceId("price_s", map)).toBe("starter");
    expect(resolvePlanFromPriceId("price_p", map)).toBe("pro");
    expect(resolvePlanFromPriceId("price_unknown", map)).toBeUndefined();
  });

  test("classifies Stripe key mode and guards live appUrl safety", () => {
    expect(classifyStripeMode(undefined)).toBe("unconfigured");
    expect(classifyStripeMode("sk_test_123")).toBe("test");
    expect(classifyStripeMode("rk_test_123")).toBe("test");
    expect(classifyStripeMode("sk_live_123")).toBe("live");
    expect(classifyStripeMode("rk_live_123")).toBe("live");
    expect(classifyStripeMode("bad_key")).toBe("invalid");

    expect(isLiveAppUrlSafe("test", "http://127.0.0.1:5173").ok).toBe(true);
    expect(isLiveAppUrlSafe("live", "http://127.0.0.1:5173").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "http://mc.hustlelaunch.com").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "https://localhost").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "https://sub.localhost").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "https://[::1]").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "https://0.0.0.0").ok).toBe(false);
    expect(isLiveAppUrlSafe("live", "https://mc.hustlelaunch.com").ok).toBe(true);
  });

  test("hasActiveRealStripeSubscription includes past_due and excludes mock/canceled", () => {
    expect(hasActiveRealStripeSubscription({ stripeSubscriptionId: "sub_1", status: "active" })).toBe(true);
    expect(hasActiveRealStripeSubscription({ stripeSubscriptionId: "sub_1", status: "trialing" })).toBe(true);
    expect(hasActiveRealStripeSubscription({ stripeSubscriptionId: "sub_1", status: "past_due" })).toBe(true);
    expect(hasActiveRealStripeSubscription({ stripeSubscriptionId: "sub_1", status: "canceled" })).toBe(false);
    expect(hasActiveRealStripeSubscription({ stripeSubscriptionId: "sub_mock_1", status: "active" })).toBe(false);
    expect(hasActiveRealStripeSubscription(null)).toBe(false);
  });

  test("buildStripePortalSessionBody pins configuration and fails closed in live mode when unset", () => {
    expect(readStripePortalConfigurationId({ STRIPE_PORTAL_CONFIGURATION_ID: "bad_id" }).ok).toBe(
      false,
    );
    expect(readStripePortalConfigurationId({ STRIPE_PORTAL_CONFIGURATION_ID: "bpc_" }).ok).toBe(
      false,
    );
    expect(
      readStripePortalConfigurationId({ STRIPE_PORTAL_CONFIGURATION_ID: "  bpc_abc_1  " }),
    ).toEqual({ ok: true, configurationId: "bpc_abc_1" });

    const liveUnpinned = buildStripePortalSessionBody({
      customerId: "cus_123",
      returnUrl: "https://mc.hustlelaunch.com/app/settings",
      mode: "live",
      env: {},
    });
    expect(liveUnpinned.ok).toBe(false);

    const testUnpinned = buildStripePortalSessionBody({
      customerId: "cus_123",
      returnUrl: "http://127.0.0.1:5173/app/settings",
      mode: "test",
      env: {},
    });
    expect(testUnpinned.ok).toBe(true);
    if (testUnpinned.ok) {
      expect(testUnpinned.body.get("configuration")).toBeNull();
      expect(testUnpinned.body.get("return_url")).toBe("http://127.0.0.1:5173/app/settings");
    }

    const testPinned = buildStripePortalSessionBody({
      customerId: "cus_123",
      returnUrl: "http://127.0.0.1:5173/app/settings",
      mode: "test",
      env: { STRIPE_PORTAL_CONFIGURATION_ID: "bpc_test_999" },
    });
    expect(testPinned.ok).toBe(true);
    if (testPinned.ok) {
      expect(testPinned.body.get("configuration")).toBe("bpc_test_999");
    }

    expect(
      buildStripePortalSessionBody({
        customerId: "cus_123",
        returnUrl: "http://127.0.0.1:5173/app/settings",
        mode: "test",
        env: { STRIPE_PORTAL_CONFIGURATION_ID: "invalid_cfg" },
      }).ok,
    ).toBe(false);

    const livePinned = buildStripePortalSessionBody({
      customerId: "cus_123",
      returnUrl: "https://mc.hustlelaunch.com/app/settings",
      mode: "live",
      env: { STRIPE_PORTAL_CONFIGURATION_ID: "bpc_test_123456" },
    });
    expect(livePinned.ok).toBe(true);
    if (livePinned.ok) {
      expect(livePinned.body.get("configuration")).toBe("bpc_test_123456");
      expect(livePinned.body.get("customer")).toBe("cus_123");
      expect(livePinned.body.get("return_url")).toBe("https://mc.hustlelaunch.com/app/settings");
    }
  });

  test("validateClerkSecretForIssuer & buildClerkOrgSeatLimitRequest enforce bounds and env alignment", () => {
    const fakeLiveKey = ["sk", "live", "abcdefgh1234"].join("_");
    const fakeTestKey = ["sk", "test", "abcdefgh1234"].join("_");

    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeLiveKey,
        issuerDomain: "https://clerk.mc.hustlelaunch.com",
      }),
    ).toEqual({ ok: true, mode: "live" });
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeLiveKey,
        issuerDomain: "http://clerk.mc.hustlelaunch.com",
      }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeTestKey,
        issuerDomain: "https://famous-salmon-94.clerk.accounts.dev",
      }),
    ).toEqual({ ok: true, mode: "test" });
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeTestKey,
        issuerDomain: undefined,
      }),
    ).toEqual({ ok: true, mode: "test" });
    expect(validateClerkSecretForIssuer({ clerkSecretKey: "", issuerDomain: undefined }).ok).toBe(false);
    const fakePubKey = ["pk", "live", "abcdefgh1234"].join("_");
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: fakePubKey, issuerDomain: undefined }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: "sk_live_short", issuerDomain: "https://clerk.mc.hustlelaunch.com" }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: fakeLiveKey, issuerDomain: "clerk.mc.hustlelaunch.com" }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: fakeLiveKey, issuerDomain: "https://localhost" }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: fakeLiveKey, issuerDomain: "https://127.0.0.1" }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({ clerkSecretKey: fakeLiveKey, issuerDomain: "https://app.localhost" }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeLiveKey,
        issuerDomain: undefined,
      }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeLiveKey,
        issuerDomain: "https://famous-salmon-94.clerk.accounts.dev",
      }).ok,
    ).toBe(false);
    expect(
      validateClerkSecretForIssuer({
        clerkSecretKey: fakeTestKey,
        issuerDomain: "https://clerk.mc.hustlelaunch.com",
      }).ok,
    ).toBe(false);

    expect(
      buildClerkOrgSeatLimitRequest({
        clerkOrgId: "org_abc12345",
        maxAllowedMemberships: 15,
        secretKey: undefined,
      }),
    ).toMatchObject({ ok: false, skipped: true });
    expect(
      buildClerkOrgSeatLimitRequest({
        clerkOrgId: "org_abc12345",
        maxAllowedMemberships: 15,
        secretKey: "   ",
      }),
    ).toMatchObject({ ok: false, skipped: true });
    expect(
      buildClerkOrgSeatLimitRequest({
        clerkOrgId: "org_abc12345",
        maxAllowedMemberships: 15,
        secretKey: fakeTestKey,
        issuerDomain: "https://clerk.mc.hustlelaunch.com",
      }),
    ).toMatchObject({ ok: false, skipped: false });

    // Reject 0 (unlimited sentinel), negative, non-integer, >500, and bad/traversal org IDs
    for (const badSeats of [0, -1, 15.5, Number.NaN, 501]) {
      expect(
        buildClerkOrgSeatLimitRequest({
          clerkOrgId: "org_abc12345",
          maxAllowedMemberships: badSeats,
          secretKey: fakeLiveKey,
          issuerDomain: "https://clerk.mc.hustlelaunch.com",
        }),
      ).toMatchObject({ ok: false, skipped: false });
    }
    for (const badOrg of ["bad_org", "org_123", "org_abc/../x"]) {
      expect(
        buildClerkOrgSeatLimitRequest({
          clerkOrgId: badOrg,
          maxAllowedMemberships: 15,
          secretKey: fakeLiveKey,
          issuerDomain: "https://clerk.mc.hustlelaunch.com",
        }),
      ).toMatchObject({ ok: false, skipped: false });
    }
    expect(
      buildClerkOrgSeatLimitRequest({
        clerkOrgId: "org_abc12345",
        maxAllowedMemberships: 1,
        secretKey: fakeLiveKey,
        issuerDomain: "https://clerk.mc.hustlelaunch.com",
      }).ok,
    ).toBe(true);
    expect(
      buildClerkOrgSeatLimitRequest({
        clerkOrgId: "org_abc12345",
        maxAllowedMemberships: 500,
        secretKey: fakeLiveKey,
        issuerDomain: "https://clerk.mc.hustlelaunch.com",
      }).ok,
    ).toBe(true);

    const req = buildClerkOrgSeatLimitRequest({
      clerkOrgId: "org_abc12345",
      maxAllowedMemberships: 15,
      secretKey: fakeLiveKey,
      issuerDomain: "https://clerk.mc.hustlelaunch.com",
    });
    expect(req.ok).toBe(true);
    if (req.ok) {
      expect(req.url).toBe("https://api.clerk.com/v1/organizations/org_abc12345");
      expect(req.headers).toEqual({
        Authorization: `Bearer ${fakeLiveKey}`,
        "Content-Type": "application/json",
      });
      expect(JSON.parse(req.body)).toEqual({ max_allowed_memberships: 15 });
    }
  });

  test("classifyClerkSeatSyncResponse handles 200, 422, 429 (preserving force & Retry-After), 5xx, and exhausted retries", () => {
    expect(classifyClerkSeatSyncResponse({ status: 200, attempt: 0 })).toEqual({ outcome: "ok" });
    expect(classifyClerkSeatSyncResponse({ status: 422, attempt: 0, force: true })).toEqual({
      outcome: "blocked_422",
      clearSyncedSeats: false,
    });
    expect(
      classifyClerkSeatSyncResponse({ status: 429, attempt: 0, force: true, retryAfterHeader: "12" }),
    ).toEqual({
      outcome: "retry",
      clearSyncedSeats: true,
      retryDelayMs: 12_000,
      nextAttempt: 1,
      forwardForce: true,
    });
    // Non-forced 429 does not clear synced seats and caps huge Retry-After at 5 minutes
    expect(
      classifyClerkSeatSyncResponse({ status: 429, attempt: 0, force: false, retryAfterHeader: "9999" }),
    ).toEqual({
      outcome: "retry",
      clearSyncedSeats: false,
      retryDelayMs: 300_000,
      nextAttempt: 1,
      forwardForce: false,
    });
    // Network timeout / 500 clears synced seats and schedules retry
    expect(classifyClerkSeatSyncResponse({ status: null, attempt: 1, force: false })).toEqual({
      outcome: "retry",
      clearSyncedSeats: true,
      retryDelayMs: 20_000,
      nextAttempt: 2,
      forwardForce: false,
    });
    // Exhausted retries fail cleanly while preserving ambiguous clear flag
    expect(classifyClerkSeatSyncResponse({ status: 503, attempt: 4, force: true })).toEqual({
      outcome: "failed",
      clearSyncedSeats: true,
    });
    expect(classifyClerkSeatSyncResponse({ status: 403, attempt: 0, force: false })).toEqual({
      outcome: "failed",
      clearSyncedSeats: false,
    });
  });
});

describe("normalizeStripeEvent (legacy + 2025+ basil API)", () => {
  test("ignores non-subscription or unpaid checkout.session.completed", () => {
    expect(
      normalizeStripeEvent(
        { type: "checkout.session.completed", data: { object: { mode: "payment" } } },
        PRICE_MAP,
      ).ignored,
    ).toBe(true);
    expect(
      normalizeStripeEvent(
        {
          type: "checkout.session.completed",
          data: { object: { mode: "subscription", payment_status: "unpaid" } },
        },
        PRICE_MAP,
      ).ignored,
    ).toBe(true);
  });

  test("prioritizes Stripe Price ID over stale metadata.plan on Portal plan upgrade/downgrade", () => {
    const n = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: 1750000100,
        data: {
          object: {
            id: "sub_123",
            customer: "cus_123",
            status: "active",
            cancel_at_period_end: true,
            metadata: { agencyId: "ag_1", plan: "starter" },
            items: {
              data: [
                {
                  price: { id: "price_ent_789" },
                  current_period_end: 1752592100,
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.plan).toBe("enterprise");
    expect(n.currentPeriodEnd).toBe(1752592100 * 1000);
    expect(n.cancelAtPeriodEnd).toBe(true);
    expect(n.status).toBe("active");
  });

  test("handles 2025+ invoice.payment_failed without fabricating currentPeriodEnd", () => {
    const n = normalizeStripeEvent(
      {
        type: "invoice.payment_failed",
        created: 1750000200,
        data: {
          object: {
            customer: "cus_123",
            parent: {
              subscription_details: {
                subscription: "sub_123",
                metadata: { agencyId: "ag_1" },
              },
            },
            lines: {
              data: [
                {
                  pricing: { price_details: { price: "price_pro_456" } },
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.stripeSubscriptionId).toBe("sub_123");
    expect(n.plan).toBe("pro");
    expect(n.status).toBe("past_due");
    expect(n.currentPeriodEnd).toBeUndefined();
    expect(shouldDispatchStripeEvent(n)).toBe(true);
  });

  test("invoice.paid $0 initial trial invoice preserves trialing status", () => {
    const n = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000300,
        data: {
          object: {
            customer: "cus_123",
            billing_reason: "subscription_create",
            amount_paid: 0,
            total: 0,
            parent: { subscription_details: { subscription: "sub_trial" } },
            lines: { data: [{ period: { end: 1751200000 } }] },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.status).toBeUndefined();
    expect(n.currentPeriodEnd).toBe(1751200000 * 1000);
    expect(shouldDispatchStripeEvent(n)).toBe(true);
  });

  test("invoice.paid real renewal marks active and extends period", () => {
    const n = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000400,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            billing_reason: "subscription_cycle",
            amount_paid: 29900,
            total: 29900,
            lines: {
              data: [{ price: { id: "price_pro_456" }, period: { end: 1752600000 } }],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.status).toBe("active");
    expect(n.plan).toBe("pro");
    expect(n.currentPeriodEnd).toBe(1752600000 * 1000);
  });

  test("invoice.paid multi-line proration selects positive latest-period line over negative credit", () => {
    const n = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000450,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            billing_reason: "subscription_update",
            amount_paid: 20000,
            total: 20000,
            subscription_details: { metadata: { plan: "starter" } },
            lines: {
              data: [
                {
                  proration: true,
                  amount: -9900,
                  price: { id: "price_starter_123" },
                  period: { end: 1751000000 },
                },
                {
                  proration: false,
                  amount: 29900,
                  price: { id: "price_pro_456" },
                  period: { end: 1753600000 },
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.status).toBe("active");
    expect(n.plan).toBe("pro");
    expect(n.currentPeriodEnd).toBe(1753600000 * 1000);
  });

  test("invoice.paid $0 subscription_update preserves trialing status", () => {
    const n = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000460,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_trial",
            billing_reason: "subscription_update",
            amount_paid: 0,
            total: 0,
            lines: { data: [{ period: { end: 1752000000 } }] },
          },
        },
      },
      PRICE_MAP,
    );
    expect(n.status).toBeUndefined();
    expect(n.currentPeriodEnd).toBe(1752000000 * 1000);
  });

  test("supports 2025+ cancel_at and clears cancelAtPeriodEnd on subscription.deleted", () => {
    const scheduledCancel = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: 1750000500,
        data: {
          object: {
            id: "sub_123",
            customer: "cus_123",
            status: "active",
            cancel_at_period_end: false,
            cancel_at: 1752600000,
            items: { data: [{ price: { id: "price_pro_456" }, current_period_end: 1752600000 }] },
          },
        },
      },
      PRICE_MAP,
    );
    expect(scheduledCancel.cancelAtPeriodEnd).toBe(true);

    const deleted = normalizeStripeEvent(
      {
        type: "customer.subscription.deleted",
        created: 1750000600,
        data: {
          object: {
            id: "sub_123",
            customer: "cus_123",
            status: "canceled",
            cancel_at_period_end: true,
          },
        },
      },
      PRICE_MAP,
    );
    expect(deleted.status).toBe("canceled");
    expect(deleted.cancelAtPeriodEnd).toBe(false);
  });

  test("subscription.updated with unmapped or missing priceId never reverts to stale Checkout metadata", () => {
    const unmapped = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: 1750000700,
        data: {
          object: {
            id: "sub_123",
            customer: "cus_123",
            status: "active",
            metadata: { agencyId: "ag_1", plan: "starter" },
            items: { data: [{ price: { id: "price_unknown_999" }, current_period_end: 1752600000 }] },
          },
        },
      },
      PRICE_MAP,
    );
    expect(unmapped.plan).toBeUndefined();

    const sparse = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: 1750000701,
        data: {
          object: {
            id: "sub_123",
            customer: "cus_123",
            status: "active",
            metadata: { agencyId: "ag_1", plan: "starter" },
          },
        },
      },
      PRICE_MAP,
    );
    expect(sparse.plan).toBeUndefined();
  });

  test("invoice.paid handles mid-cycle all-proration tie-breaks and negative-total credit invoices", () => {
    const allProration = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000800,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            amount_paid: 12000,
            total: 12000,
            lines: {
              data: [
                {
                  proration: true,
                  amount: -5000,
                  price: { id: "price_starter_123" },
                  period: { end: 1753600000 },
                },
                {
                  proration: true,
                  amount: 17000,
                  price: { id: "price_pro_456" },
                  period: { end: 1753600000 },
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(allProration.plan).toBe("pro");
    expect(allProration.status).toBe("active");

    const creditInvoice = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000801,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            amount_paid: 0,
            total: -4500,
            lines: {
              data: [
                {
                  proration: true,
                  amount: -4500,
                  price: { id: "price_starter_123" },
                  period: { end: 1753600000 },
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(creditInvoice.status).toBeUndefined();
    expect(creditInvoice.plan).toBeUndefined();
    expect(creditInvoice.currentPeriodEnd).toBeUndefined();
    expect(shouldDispatchStripeEvent(creditInvoice)).toBe(false);

    // 2025-03-31.basil parent.invoice_item_details.proration & subscription_item_details.proration exclusion
    const basilProration = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000802,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            amount_paid: 29900,
            total: 29900,
            lines: {
              data: [
                {
                  amount: 5000,
                  parent: { invoice_item_details: { proration: true } },
                  pricing: { price_details: { price: "price_starter_123" } },
                  period: { end: 1759999999 },
                },
                {
                  amount: 10000,
                  parent: { subscription_item_details: { proration: true } },
                  pricing: { price_details: { price: "price_starter_123" } },
                  period: { end: 1759999999 },
                },
                {
                  amount: 29900,
                  pricing: { price_details: { price: "price_pro_456" } },
                  period: { end: 1753600000 },
                },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(basilProration.plan).toBe("pro");
    expect(basilProration.currentPeriodEnd).toBe(1753600000 * 1000);

    // Tier-3 $0 proration + negative credit selects $0 line, never negative credit line
    const zeroAndNegative = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000803,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            amount_paid: 0,
            total: undefined,
            lines: {
              data: [
                { proration: true, amount: -4500, price: { id: "price_starter_123" }, period: { end: 1753600000 } },
                { proration: true, amount: 0, price: { id: "price_pro_456" }, period: { end: 1753600000 } },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(zeroAndNegative.plan).toBe("pro");
    expect(zeroAndNegative.status).toBeUndefined();

    // Invoice with amount_paid=0 but positive total (paid via customer credit balance) still activates
    const paidByBalance = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: 1750000804,
        data: {
          object: {
            customer: "cus_123",
            subscription: "sub_live",
            amount_paid: 0,
            total: 29900,
            lines: {
              data: [
                { amount: 29900, price: { id: "price_pro_456" }, period: { end: 1753600000 } },
              ],
            },
          },
        },
      },
      PRICE_MAP,
    );
    expect(paidByBalance.status).toBe("active");

    // subscription.created falls back to metadata.plan when priceId omitted; canceled forces cancelAtPeriodEnd=false
    const createdMetaFallback = normalizeStripeEvent(
      {
        type: "customer.subscription.created",
        created: 1750000805,
        data: {
          object: {
            id: "sub_new",
            customer: "cus_123",
            status: "active",
            metadata: { agencyId: "ag_1", plan: "pro" },
          },
        },
      },
      PRICE_MAP,
    );
    expect(createdMetaFallback.plan).toBe("pro");

    const updatedCanceled = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: 1750000806,
        data: {
          object: {
            id: "sub_new",
            customer: "cus_123",
            status: "incomplete_expired",
            cancel_at_period_end: true,
          },
        },
      },
      PRICE_MAP,
    );
    expect(updatedCanceled.status).toBe("canceled");
    expect(updatedCanceled.cancelAtPeriodEnd).toBe(false);
  });
});

describe("computeSubscriptionTransition state machine", () => {
  const baseSub: ExistingSubscriptionLike = {
    agencyId: "ag_1",
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_1",
    plan: "pro",
    status: "trialing",
    currentPeriodEnd: 1_800_000_000_000,
    lastStripeEventCreated: 1000,
    cancelAtPeriodEnd: false,
  };

  test("provisional checkout.session.completed does not clobber already synced subscription", () => {
    const res = computeSubscriptionTransition(baseSub, {
      type: "checkout.session.completed",
      eventCreated: 1005,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      plan: "pro",
      status: "active",
      currentPeriodEnd: 1_700_000_000_000,
      provisional: true,
    });
    expect(res).toEqual({ action: "noop", reason: "already_synced", recordIdempotency: true });
  });

  test("initial checkout.session.completed insert leaves lastStripeEventCreated undefined so subscription.created wins", () => {
    const res = computeSubscriptionTransition(null, {
      type: "checkout.session.completed",
      eventCreated: 1010,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      plan: "starter",
      status: "active",
      currentPeriodEnd: 1_800_000_000_000,
      provisional: true,
    });
    expect(res.action).toBe("insert");
    if (res.action === "insert") {
      expect(res.doc.lastStripeEventCreated).toBeUndefined();
    }
  });

  test("rejects out-of-order stale events by eventCreated", () => {
    const res = computeSubscriptionTransition(baseSub, {
      type: "customer.subscription.updated",
      eventCreated: 999,
      stripeSubscriptionId: "sub_1",
      status: "active",
    });
    expect(res).toEqual({ action: "noop", reason: "stale", recordIdempotency: true });
  });

  test("canceled is terminal for the same subscription ID (even same-second race)", () => {
    const canceledSub: ExistingSubscriptionLike = { ...baseSub, status: "canceled" };
    const res = computeSubscriptionTransition(canceledSub, {
      type: "customer.subscription.updated",
      eventCreated: 1000,
      stripeSubscriptionId: "sub_1",
      status: "active",
    });
    expect(res).toEqual({ action: "noop", reason: "terminal_canceled", recordIdempotency: true });
  });

  test("delayed sub_old deleted/invoice event NEVER overwrites a different real sub_new", () => {
    const newerSub: ExistingSubscriptionLike = {
      ...baseSub,
      stripeSubscriptionId: "sub_new",
      status: "canceled",
      lastStripeEventCreated: 1000,
    };
    const delayedOldDelete = computeSubscriptionTransition(newerSub, {
      type: "customer.subscription.deleted",
      eventCreated: 1050,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_old",
      plan: "starter",
      status: "canceled",
    });
    expect(delayedOldDelete).toEqual({
      action: "noop",
      reason: "stale_subscription",
      recordIdempotency: true,
    });
  });

  test("re-subscribe via customer.subscription.created replaces canceled sub_old with sub_new", () => {
    const oldSub: ExistingSubscriptionLike = {
      ...baseSub,
      stripeSubscriptionId: "sub_old",
      status: "canceled",
      lastStripeEventCreated: 1000,
    };
    const resub = computeSubscriptionTransition(oldSub, {
      type: "customer.subscription.created",
      eventCreated: 2000,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_new",
      plan: "enterprise",
      status: "active",
      currentPeriodEnd: 1_900_000_000_000,
    });
    expect(resub.action).toBe("patch");
    if (resub.action === "patch") {
      expect(resub.patch.stripeSubscriptionId).toBe("sub_new");
      expect(resub.patch.plan).toBe("enterprise");
      expect(resub.patch.status).toBe("active");
    }
  });

  test("partial invoice.payment_failed preserves existing plan & currentPeriodEnd", () => {
    const activeSub: ExistingSubscriptionLike = { ...baseSub, status: "active" };
    const res = computeSubscriptionTransition(activeSub, {
      type: "invoice.payment_failed",
      eventCreated: 1050,
      stripeSubscriptionId: "sub_1",
      status: "past_due",
    });
    expect(res.action).toBe("patch");
    if (res.action === "patch") {
      expect(res.patch.status).toBe("past_due");
      expect(res.patch.currentPeriodEnd).toBeUndefined();
      expect(res.effectivePlan).toBe("pro");
    }
  });

  test("same-subscription deleted wins even when eventCreated is older than an earlier update", () => {
    const activeSub: ExistingSubscriptionLike = {
      ...baseSub,
      status: "active",
      lastStripeEventCreated: 1200,
    };
    const res = computeSubscriptionTransition(activeSub, {
      type: "customer.subscription.deleted",
      eventCreated: 1199,
      stripeSubscriptionId: "sub_1",
      status: "canceled",
      cancelAtPeriodEnd: false,
    });
    expect(res.action).toBe("patch");
    if (res.action === "patch") {
      expect(res.patch.status).toBe("canceled");
      expect(res.patch.cancelAtPeriodEnd).toBe(false);
    }
  });

  test("delayed sub_old creation event cannot replace an active sub_new", () => {
    const activeNew: ExistingSubscriptionLike = {
      ...baseSub,
      stripeSubscriptionId: "sub_new",
      status: "active",
      lastStripeEventCreated: 2000,
    };
    const res = computeSubscriptionTransition(activeNew, {
      type: "customer.subscription.created",
      eventCreated: 2050,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_old",
      plan: "starter",
      status: "active",
    });
    expect(res).toEqual({
      action: "noop",
      reason: "stale_subscription",
      recordIdempotency: true,
    });
  });

  test("provisional replacement checkout preserves existing lastStripeEventCreated", () => {
    const canceledOld: ExistingSubscriptionLike = {
      ...baseSub,
      stripeSubscriptionId: "sub_old",
      status: "canceled",
      lastStripeEventCreated: 1500,
    };
    const res = computeSubscriptionTransition(canceledOld, {
      type: "checkout.session.completed",
      eventCreated: 1600,
      agencyId: "ag_1",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_new",
      plan: "pro",
      status: "active",
      provisional: true,
    });
    expect(res.action).toBe("patch");
    if (res.action === "patch") {
      expect(res.patch.stripeSubscriptionId).toBe("sub_new");
      expect(res.patch.lastStripeEventCreated).toBe(1500);
    }
  });
});
