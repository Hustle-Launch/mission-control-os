import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertSafeTestModeConfig,
  buildCheckoutSessionFormBody,
  buildExpectedTestPriceSpecs,
  deliverSignedWebhookToConvex,
  E2E_CATALOG_TAG_KEY,
  E2E_CATALOG_TAG_VALUE,
  formatMissingTestKeyMessage,
  formatNonProdConvexEnvCommands,
  isBlockedProdHost,
  parseBillingE2eArgs,
  PROD_CONVEX_DEPLOYMENT_SLUG,
  PROD_LIVE_PORTAL_CONFIG_ID,
  PROD_LIVE_PRICE_IDS,
  redactSecrets,
  runDryRunBillingE2e,
  runStripeTestModeE2e,
  signStripeWebhookPayload,
  STRIPE_DASHBOARD_TEST_APIKEYS_URL,
} from "../../../scripts/billing-e2e-test-mode-lib";
import { PLANS, PLAN_ORDER } from "../convex/lib/plans";
import { verifyStripeSignature } from "../convex/lib/stripeWebhook";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const cliScriptPath = resolve(repoRoot, "scripts/billing-e2e-test-mode.ts");

// Dynamically assembled synthetic fixtures so secret scanners never flag static tokens.
const FAKE_LIVE_SK = ["sk", "live", "fixture000000000000000000"].join("_");
const FAKE_LIVE_RK = ["rk", "live", "fixture000000000000000000"].join("_");
const FAKE_TEST_SK = ["sk", "test", "fixture000000000000000000"].join("_");
const FAKE_TEST_RK = ["rk", "test", "fixture000000000000000000"].join("_");
const FAKE_SHORT_SK = ["sk", "test", "short"].join("_");
const FAKE_PUB_PK = ["pk", "test", "0000000000000000"].join("_");
const FAKE_TEST_WHSEC = ["whsec", "fixture000000000000000000"].join("_");
const FAKE_CLIENT_SECRET = ["pi", "test", "000000", "secret", "000000000000"].join("_");
const FAKE_AGENT_TOKEN = ["mc", "agent", "00000000000000000000000000000000"].join("_");

async function withTempCwd<T>(fn: (cwd: string) => Promise<T> | T): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "mcos-billing-e2e-test-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
  });
}

describe("parseBillingE2eArgs (fail-closed CLI parser)", () => {
  test("accepts valid dry-run, automated, and interactive flag sets", () => {
    expect(parseBillingE2eArgs(["--dry-run"])).toEqual({
      ok: true,
      options: {
        dryRun: true,
        interactive: false,
        appUrl: "http://127.0.0.1:5173",
        keepStripeObjects: false,
        help: false,
      },
    });
    expect(
      parseBillingE2eArgs([
        "--deployment=gallant-mosquito-596",
        "--convex-site",
        "https://gallant-mosquito-596.convex.site",
        "--agency-id=j57testagency123",
        "--app-url=http://localhost:5173",
        "--keep-stripe-objects",
      ]),
    ).toEqual({
      ok: true,
      options: {
        dryRun: false,
        interactive: false,
        deployment: "gallant-mosquito-596",
        convexSite: "https://gallant-mosquito-596.convex.site",
        agencyId: "j57testagency123",
        appUrl: "http://localhost:5173",
        keepStripeObjects: true,
        help: false,
      },
    });
    expect(parseBillingE2eArgs(["--interactive"]).ok).toBe(true);
    expect(parseBillingE2eArgs(["--help"]).ok).toBe(true);
  });

  test("rejects unknown flags, secret-bearing flags (without echoing secret values), missing values, and conflicting combos", () => {
    expect(parseBillingE2eArgs(["--dryrun"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["positional"]).ok).toBe(false);

    // Secret-bearing flags (including env-var-derived names) must be rejected without echoing any secret
    for (const secretFlag of [
      `--stripe-key=${FAKE_TEST_SK}`,
      `--stripe-secret-key=${FAKE_TEST_SK}`,
      `--stripe-test-secret-key=${FAKE_TEST_SK}`,
      `--stripe-test-webhook-secret=${FAKE_TEST_WHSEC}`,
      `--secret=${FAKE_TEST_SK}`,
      `--auth-token=${FAKE_TEST_SK}`,
      `--unknown-flag=${FAKE_TEST_SK}`,
      FAKE_TEST_SK,
    ]) {
      const res = parseBillingE2eArgs([secretFlag]);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).not.toContain(FAKE_TEST_SK);
        expect(res.error).not.toContain(FAKE_TEST_WHSEC);
      }
    }

    expect(parseBillingE2eArgs(["--webhook-secret", "bar"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["--dry-run", "--interactive"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["--convex-site=https://gallant-mosquito-596.convex.site"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["--agency-id=ag_1"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["--deployment"]).ok).toBe(false);
    expect(parseBillingE2eArgs(["--deployment="]).ok).toBe(false);
  });
});

describe("assertSafeTestModeConfig & host/key/ID production guards", () => {
  test("blocks live keys, malformed keys, prod Convex deployment, prod hosts (including :port), and canonical live IDs", () => {
    expect(isBlockedProdHost("mc.hustlelaunch.com")).toBe(true);
    expect(isBlockedProdHost("mc.hustlelaunch.com:8443")).toBe(true);
    expect(isBlockedProdHost("hustlelaunch.com:443")).toBe(true);
    expect(isBlockedProdHost("HUSTLELAUNCH.COM.")).toBe(true);
    expect(isBlockedProdHost("precise-anteater-354.convex.site.")).toBe(true);
    expect(isBlockedProdHost("gallant-mosquito-596.convex.site")).toBe(false);
    expect(isBlockedProdHost("[::1]")).toBe(false);
    expect(isBlockedProdHost("[::1]:3211")).toBe(false);
    expect(isBlockedProdHost("::1")).toBe(false);

    // Live / invalid keys rejected without echoing key value
    for (const badKey of [FAKE_LIVE_SK, FAKE_LIVE_RK, FAKE_SHORT_SK, FAKE_PUB_PK, ""]) {
      const res = assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: badKey });
      expect(res.ok).toBe(false);
      if (!res.ok && badKey) {
        expect(res.error).not.toContain(badKey);
      }
    }
    // Even with dryRun: true, passing a live key explicitly must fail closed
    expect(assertSafeTestModeConfig({ dryRun: true, stripeTestSecretKey: FAKE_LIVE_SK }).ok).toBe(false);

    // Prod deployments & host bypass attempts
    const badConfigs = [
      { deployment: PROD_CONVEX_DEPLOYMENT_SLUG },
      { deployment: `dev:${PROD_CONVEX_DEPLOYMENT_SLUG}` },
      { deployment: "PROD:gallant-mosquito-596" },
      { deployment: "bad slug!" },
      { convexSite: `https://${PROD_CONVEX_DEPLOYMENT_SLUG}.convex.site`, agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: `https://${PROD_CONVEX_DEPLOYMENT_SLUG}.convex.site.`, agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://mc.hustlelaunch.com", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://sub.gallant-mosquito-596.convex.site", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "http://gallant-mosquito-596.convex.site", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://gallant-mosquito-596.convex.site:8443", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://user:pass@gallant-mosquito-596.convex.site", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://gallant-mosquito-596.convex.site/extra", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://gallant-mosquito-596.convex.site?x=1", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://gallant-mosquito-596.convex.site#frag", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://evil.example.com", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { deployment: "other-slug-123", convexSite: "https://gallant-mosquito-596.convex.site", agencyId: "ag_1", stripeTestWebhookSecret: FAKE_TEST_WHSEC },
      { convexSite: "https://gallant-mosquito-596.convex.site", stripeTestWebhookSecret: FAKE_TEST_WHSEC }, // missing agencyId
      { convexSite: "https://gallant-mosquito-596.convex.site", agencyId: "ag_1" }, // missing webhook secret
      { appUrl: "https://mc.hustlelaunch.com" },
      { appUrl: "https://hustlelaunch.com." },
      { appUrl: "https://precise-anteater-354.convex.site" },
      { portalConfigurationId: PROD_LIVE_PORTAL_CONFIG_ID },
      { priceIds: { starter: [...PROD_LIVE_PRICE_IDS][0]! } },
      { priceIds: { pro: [...PROD_LIVE_PRICE_IDS][1]! } },
      { priceIds: { enterprise: [...PROD_LIVE_PRICE_IDS][2]! } },
    ];
    for (const cfg of badConfigs) {
      expect(
        assertSafeTestModeConfig({
          dryRun: false,
          stripeTestSecretKey: FAKE_TEST_SK,
          ...cfg,
        }).ok,
      ).toBe(false);
    }

    // Valid non-prod test configurations succeed (including slug inference from convexSite & IPv6 localhost)
    expect(
      assertSafeTestModeConfig({
        dryRun: false,
        stripeTestSecretKey: FAKE_TEST_RK,
        convexSite: "https://gallant-mosquito-596.convex.site",
        agencyId: "ag_dev_1",
        stripeTestWebhookSecret: FAKE_TEST_WHSEC,
      }),
    ).toEqual({
      ok: true,
      normalizedConvexSite: "https://gallant-mosquito-596.convex.site",
      normalizedAppUrl: "http://127.0.0.1:5173",
      normalizedDeploymentSlug: "gallant-mosquito-596",
    });

    expect(
      assertSafeTestModeConfig({
        dryRun: false,
        stripeTestSecretKey: FAKE_TEST_SK,
        convexSite: "http://[::1]:3211",
        agencyId: "ag_local",
        stripeTestWebhookSecret: "local-dev-secret-with-[regex]+chars$",
      }).ok,
    ).toBe(true);
  });
});

describe("redactSecrets & canonical price parity", () => {
  test("scrubs Stripe keys, webhook secrets, client secrets, raw & JSON-quoted Authorization headers, Error stacks, and arbitrary extraSecrets", () => {
    const weirdWebhookSecret = "local_secret+with(regex)*[chars]?^$.|";
    const err = new Error(
      `Authorization: Bearer ${FAKE_LIVE_SK} basic Basic dXNlcjpwYXNz key=${FAKE_TEST_SK} rk=${FAKE_TEST_RK} wh=${FAKE_TEST_WHSEC} cs=${FAKE_CLIENT_SECRET} ag=${FAKE_AGENT_TOKEN} extra=${weirdWebhookSecret}`,
    );
    const scrubbed = redactSecrets(err, [weirdWebhookSecret, "", undefined]);
    for (const secret of [
      FAKE_LIVE_SK,
      FAKE_TEST_SK,
      FAKE_TEST_RK,
      FAKE_TEST_WHSEC,
      FAKE_CLIENT_SECRET,
      FAKE_AGENT_TOKEN,
      weirdWebhookSecret,
      "dXNlcjpwYXNz",
    ]) {
      expect(scrubbed).not.toContain(secret);
    }
    expect(scrubbed).toContain("[REDACTED");

    // JSON-serialized header objects (including short / custom auth tokens)
    const jsonScrubbed = redactSecrets({
      headers: { Authorization: "Bearer tiny!", authorization: "Token abc" },
    });
    expect(jsonScrubbed).not.toContain("tiny!");
    expect(jsonScrubbed).not.toContain("Token abc");
    expect(jsonScrubbed).toContain("[REDACTED]");
  });

  test("buildExpectedTestPriceSpecs stays in lockstep with canonical SSOT plans.ts ($99 / $299 / $699)", () => {
    const specs = buildExpectedTestPriceSpecs();
    expect(specs.map((s) => s.plan)).toEqual([...PLAN_ORDER]);
    for (const spec of specs) {
      expect(spec.label).toBe(PLANS[spec.plan].label);
      expect(spec.unitAmountCents).toBe(PLANS[spec.plan].priceMonthly * 100);
      expect(spec.seats).toBe(PLANS[spec.plan].seats);
      expect(spec.currency).toBe("usd");
      expect(spec.interval).toBe("month");
      expect(spec.intervalCount).toBe(1);
    }
  });

  test("buildCheckoutSessionFormBody enforces customer vs customer_email mutex", () => {
    const initial = buildCheckoutSessionFormBody({
      plan: "pro",
      priceId: "price_test_pro",
      agencyId: "ag_1",
      clerkOrgId: "org_1",
      appUrl: "http://127.0.0.1:5173",
      customerEmail: "a@b.test",
    });
    expect(initial.get("customer")).toBeNull();
    expect(initial.get("customer_email")).toBe("a@b.test");

    const resub = buildCheckoutSessionFormBody({
      plan: "pro",
      priceId: "price_test_pro",
      agencyId: "ag_1",
      clerkOrgId: "org_1",
      appUrl: "http://127.0.0.1:5173",
      customerEmail: "a@b.test",
      existingCustomerId: "cus_test_existing",
    });
    expect(resub.get("customer")).toBe("cus_test_existing");
    expect(resub.get("customer_email")).toBeNull();
  });

  test("missing test key diagnostic names exact Stripe Dashboard page and formatNonProdConvexEnvCommands refuses prod targets", () => {
    const msg = formatMissingTestKeyMessage();
    expect(msg).toContain(STRIPE_DASHBOARD_TEST_APIKEYS_URL);
    expect(msg).toContain("STRIPE_TEST_SECRET_KEY");
    expect(msg).not.toContain("sk_live_");

    const catalog = {
      productId: "prod_test_1",
      priceIds: {
        starter: "price_test_starter",
        pro: "price_test_pro",
        enterprise: "price_test_enterprise",
      },
      portalConfigurationId: "bpc_test_1",
      created: { product: false, prices: [], portalConfig: false },
    };
    const cmds = formatNonProdConvexEnvCommands(catalog, "gallant-mosquito-596", "http://localhost:5173");
    const joined = cmds.join("\n");
    expect(joined).toContain("--deployment-name gallant-mosquito-596");
    expect(joined).toContain("MC_APP_URL http://localhost:5173");
    expect(joined).not.toContain("env set --prod");

    expect(() => formatNonProdConvexEnvCommands(catalog, PROD_CONVEX_DEPLOYMENT_SLUG)).toThrow();
    expect(() => formatNonProdConvexEnvCommands(catalog, "prod:other")).toThrow();
  });
});

describe("runDryRunBillingE2e (13-step deterministic offline verification)", () => {
  test("passes all 13 lifecycle and guard steps deterministically with zero network I/O", async () => {
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error("Network I/O is forbidden in runDryRunBillingE2e");
    }) as unknown as typeof fetch;
    try {
      const run1 = await runDryRunBillingE2e();
      const run2 = await runDryRunBillingE2e();
      expect(run1.ok).toBe(true);
      expect(run1.failed).toBe(0);
      expect(run1.steps).toHaveLength(13);
      expect(run1.passed).toBe(13);
      expect(run2).toEqual(run1);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });
});

describe("runStripeTestModeE2e & deliverSignedWebhookToConvex (stubbed fetchImpl)", () => {
  function createMockStripeFetch(opts?: {
    failOnPath?: string;
    returnLivemodeTrueOn?: string;
    nestedLivemodeTrueInEvents?: boolean;
    simulateRateLimitOnce?: boolean;
    convexRejectAppliedFalse?: boolean;
  }) {
    const calls: Array<{ method: string; url: string; headers: Headers; body: string }> = [];
    const deliveredEventIds: string[] = [];
    const seenWebhookEventIds = new Set<string>();
    let rateLimitedOnce = false;
    let subCounter = 0;

    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === "string" ? init.body : "";
      calls.push({ method, url, headers, body });

      // Convex /stripe/webhook mock
      if (url.endsWith("/stripe/webhook")) {
        expect(init?.redirect).toBe("error");
        const ev = JSON.parse(body) as { id: string; livemode: boolean; type: string };
        expect(ev.livemode).toBe(false);
        expect(headers.get("stripe-signature")).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
        deliveredEventIds.push(ev.id);
        if (opts?.convexRejectAppliedFalse) {
          return jsonResponse({ ok: true, applied: { ok: false, reason: "agency_not_found" } }, 200);
        }
        if (seenWebhookEventIds.has(ev.id)) {
          return jsonResponse({ ok: true, applied: { ok: true, reason: "duplicate" } }, 200);
        }
        seenWebhookEventIds.add(ev.id);
        return jsonResponse({ ok: true, applied: { ok: true } }, 200);
      }

      expect(init?.redirect).toBe("error");
      const parsedUrl = new URL(url);
      const path = parsedUrl.pathname;

      if (opts?.simulateRateLimitOnce && !rateLimitedOnce && path === "/v1/account") {
        rateLimitedOnce = true;
        return jsonResponse({ error: { message: "Rate limited" } }, 429, { "retry-after": "1" });
      }
      if (opts?.failOnPath && path.includes(opts.failOnPath)) {
        return jsonResponse({ error: { message: `Forced failure with ${FAKE_TEST_SK}` } }, 500);
      }

      const lm = opts?.returnLivemodeTrueOn && path.includes(opts.returnLivemodeTrueOn) ? true : false;

      if (method === "GET" && path === "/v1/account") {
        return jsonResponse({ id: "acct_test_mock_123" });
      }
      if (method === "GET" && path === "/v1/products") {
        // Test pagination across 2 pages
        if (!parsedUrl.searchParams.get("starting_after")) {
          return jsonResponse({
            has_more: true,
            data: [{ id: "prod_other_1", livemode: lm, active: true, metadata: {} }],
          });
        }
        return jsonResponse({
          has_more: false,
          data: [
            {
              id: "prod_test_mcos",
              livemode: lm,
              active: true,
              metadata: { [E2E_CATALOG_TAG_KEY]: E2E_CATALOG_TAG_VALUE },
            },
          ],
        });
      }
      if (method === "GET" && path === "/v1/prices") {
        return jsonResponse({ has_more: false, data: [] });
      }
      if (method === "POST" && path === "/v1/prices") {
        const params = new URLSearchParams(body);
        const plan = params.get("metadata[mcos_e2e_plan]") ?? "starter";
        return jsonResponse({
          id: `price_test_${plan}`,
          livemode: lm,
          active: true,
          currency: params.get("currency"),
          unit_amount: Number(params.get("unit_amount")),
          recurring: { interval: "month", interval_count: 1 },
        });
      }
      if (method === "GET" && path === "/v1/billing_portal/configurations") {
        return jsonResponse({ has_more: false, data: [] });
      }
      if (method === "POST" && path === "/v1/billing_portal/configurations") {
        return jsonResponse({ id: "bpc_test_mcos_1", livemode: lm, active: true });
      }
      if (method === "POST" && path === "/v1/checkout/sessions") {
        return jsonResponse({
          id: "cs_test_run_1",
          livemode: lm,
          url: "https://checkout.stripe.com/c/pay/cs_test_run_1",
        });
      }
      if (method === "POST" && path === "/v1/checkout/sessions/cs_test_run_1/expire") {
        return jsonResponse({ id: "cs_test_run_1", livemode: false, status: "expired" });
      }
      if (method === "POST" && path === "/v1/customers") {
        return jsonResponse({ id: "cus_test_run_1", livemode: lm, balance: 0 });
      }
      if (method === "POST" && path === "/v1/customers/cus_test_run_1") {
        return jsonResponse({ id: "cus_test_run_1", livemode: lm, balance: 0 });
      }
      if (method === "DELETE" && path === "/v1/customers/cus_test_run_1") {
        return jsonResponse({ id: "cus_test_run_1", deleted: true });
      }
      if (method === "POST" && path === "/v1/payment_methods/pm_card_chargeDeclined/attach") {
        return jsonResponse({ id: "pm_test_declined_1", livemode: lm });
      }
      if (method === "POST" && path === "/v1/subscriptions") {
        subCounter++;
        const params = new URLSearchParams(body);
        const price = params.get("items[0][price]");
        const isIncomplete = params.get("payment_behavior") === "default_incomplete";
        return jsonResponse({
          id: `sub_test_run_${subCounter}`,
          livemode: lm,
          status: isIncomplete ? "incomplete" : "active",
          latest_invoice: isIncomplete ? { id: "in_test_open_2", livemode: lm } : "in_test_paid_1",
          items: { data: [{ id: `si_test_${subCounter}`, price: { id: price, livemode: lm } }] },
        });
      }
      if (method === "POST" && path === "/v1/billing_portal/sessions") {
        return jsonResponse({
          id: "bps_test_1",
          livemode: lm,
          url: "https://billing.stripe.com/p/session/test_bps_1",
        });
      }
      if (method === "POST" && path === "/v1/subscriptions/sub_test_run_1") {
        const params = new URLSearchParams(body);
        const nextPrice = params.get("items[0][price]") ?? "price_test_pro";
        const cancelAtEnd = params.get("cancel_at_period_end");
        return jsonResponse({
          id: "sub_test_run_1",
          livemode: lm,
          status: "active",
          cancel_at_period_end: cancelAtEnd === "true",
          items: { data: [{ id: "si_test_1", price: { id: nextPrice, livemode: lm } }] },
        });
      }
      if (method === "DELETE" && path.startsWith("/v1/subscriptions/")) {
        const subId = path.split("/").pop();
        return jsonResponse({ id: subId, livemode: false, status: "canceled" });
      }
      if (method === "POST" && path === "/v1/invoices/in_test_open_2/pay") {
        const params = new URLSearchParams(body);
        if (params.get("payment_method") === "pm_test_declined_1") {
          return jsonResponse({ error: { code: "card_declined", message: "Your card was declined." } }, 402);
        }
        return jsonResponse({ id: "in_test_open_2", livemode: lm, status: "paid" });
      }
      if (method === "GET" && path === "/v1/events") {
        // Returned NEWEST-FIRST like real Stripe /v1/events, including same-second ties!
        return jsonResponse({
          has_more: false,
          data: [
            {
              id: "evt_sub2_invoice_paid",
              created: 1_760_000_050,
              livemode: lm,
              type: "invoice.paid",
              data: {
                object: {
                  livemode: opts?.nestedLivemodeTrueInEvents ? true : lm,
                  customer: "cus_test_run_1",
                  amount_paid: 9900,
                  total: 9900,
                  parent: { subscription_details: { subscription: "sub_test_run_2", metadata: { agencyId: "ag_dev_test" } } },
                  lines: { data: [{ amount: 9900, pricing: { price_details: { price: "price_test_starter" } }, period: { end: 1_762_592_050 } }] },
                },
              },
            },
            {
              id: "evt_sub2_pay_failed",
              created: 1_760_000_045,
              livemode: lm,
              type: "invoice.payment_failed",
              data: {
                object: {
                  livemode: lm,
                  customer: "cus_test_run_1",
                  parent: { subscription_details: { subscription: "sub_test_run_2", metadata: { agencyId: "ag_dev_test" } } },
                  lines: { data: [{ pricing: { price_details: { price: "price_test_starter" } } }] },
                },
              },
            },
            {
              id: "evt_sub2_created",
              created: 1_760_000_040,
              livemode: lm,
              type: "customer.subscription.created",
              data: {
                object: {
                  id: "sub_test_run_2",
                  livemode: lm,
                  customer: "cus_test_run_1",
                  status: "incomplete",
                  metadata: { agencyId: "ag_dev_test", plan: "starter" },
                  items: { data: [{ price: { id: "price_test_starter" }, current_period_end: 1_762_592_040 }] },
                },
              },
            },
            {
              id: "evt_sub1_deleted",
              created: 1_760_000_030,
              livemode: lm,
              type: "customer.subscription.deleted",
              data: {
                object: {
                  id: "sub_test_run_1",
                  livemode: lm,
                  customer: "cus_test_run_1",
                  status: "canceled",
                  items: { data: [{ price: { id: "price_test_pro" }, current_period_end: 1_762_592_010 }] },
                },
              },
            },
            {
              // Same-second tie with evt_sub1_updated_pro — newest-first in Stripe API, must deliver AFTER pro!
              id: "evt_sub1_updated_ent",
              created: 1_760_000_020,
              livemode: lm,
              type: "customer.subscription.updated",
              data: {
                object: {
                  id: "sub_test_run_1",
                  livemode: lm,
                  customer: "cus_test_run_1",
                  status: "active",
                  metadata: { agencyId: "ag_dev_test", plan: "starter" },
                  items: { data: [{ price: { id: "price_test_enterprise" }, current_period_end: 1_762_592_010 }] },
                },
              },
            },
            {
              id: "evt_sub1_updated_pro",
              created: 1_760_000_020,
              livemode: lm,
              type: "customer.subscription.updated",
              data: {
                object: {
                  id: "sub_test_run_1",
                  livemode: lm,
                  customer: "cus_test_run_1",
                  status: "active",
                  metadata: { agencyId: "ag_dev_test", plan: "starter" },
                  items: { data: [{ price: { id: "price_test_pro" }, current_period_end: 1_762_592_010 }] },
                },
              },
            },
            {
              id: "evt_sub1_created",
              created: 1_760_000_010,
              livemode: lm,
              type: "customer.subscription.created",
              data: {
                object: {
                  id: "sub_test_run_1",
                  livemode: lm,
                  customer: "cus_test_run_1",
                  status: "active",
                  metadata: { agencyId: "ag_dev_test", plan: "starter" },
                  items: { data: [{ price: { id: "price_test_starter" }, current_period_end: 1_762_592_010 }] },
                },
              },
            },
          ],
        });
      }

      return jsonResponse({ error: { message: `Unhandled mock path ${method} ${path}` } }, 404);
    }) as unknown as typeof fetch;

    return { fetchImpl, calls, deliveredEventIds };
  }

  test("executes full automated Stripe test-mode orchestration with pagination, retry, balance reset, oldest-first events, Convex delivery, replay, and cleanup", async () => {
    const { fetchImpl, calls, deliveredEventIds } = createMockStripeFetch({ simulateRateLimitOnce: true });
    const report = await runStripeTestModeE2e(
      {
        stripeTestSecretKey: FAKE_TEST_SK,
        stripeTestWebhookSecret: FAKE_TEST_WHSEC,
        deployment: "gallant-mosquito-596",
        convexSite: "https://gallant-mosquito-596.convex.site",
        agencyId: "ag_dev_test",
      },
      {
        fetchImpl,
        sleep: async () => {},
        nowMs: () => 1_760_000_000_000,
        randomRunId: () => "unitrun1",
      },
    );

    expect(report.ok).toBe(true);
    expect(report.accountId).toBe("acct_test_mock_123");
    expect(report.catalog?.priceIds).toEqual({
      starter: "price_test_starter",
      pro: "price_test_pro",
      enterprise: "price_test_enterprise",
    });
    expect(report.steps).toHaveLength(14);
    expect(report.cleanup.attempted).toBe(true);
    expect(report.cleanup.expiredCheckoutSessions).toEqual(["cs_test_run_1"]);
    expect(report.cleanup.canceledSubscriptions).toEqual(["sub_test_run_1", "sub_test_run_2"]);
    expect(report.cleanup.deletedCustomers).toEqual(["cus_test_run_1"]);
    expect(report.cleanup.errors).toEqual([]);

    // Confirm Idempotency-Key sent on POST mutations and Bearer test key used
    const postCustomer = calls.find((c) => c.method === "POST" && c.url.endsWith("/v1/customers"));
    expect(postCustomer?.headers.get("authorization")).toBe(`Bearer ${FAKE_TEST_SK}`);
    expect(postCustomer?.headers.get("idempotency-key")).toBe("mcos-e2e-unitrun1-create-customer");
    expect(postCustomer?.body).toContain("payment_method=pm_card_visa");

    // Confirm balance=0 reset occurred before creating sub2
    const resetBalance = calls.find((c) => c.method === "POST" && c.url.endsWith("/v1/customers/cus_test_run_1"));
    expect(resetBalance?.body).toBe("balance=0");

    // Confirm 429 retry hit /v1/account twice
    expect(calls.filter((c) => c.url.endsWith("/v1/account"))).toHaveLength(2);

    // Confirm all 3 canonical prices ($99/$299/$699) created with exact unit_amount
    const priceCalls = calls.filter((c) => c.method === "POST" && c.url.endsWith("/v1/prices"));
    expect(priceCalls.map((c) => new URLSearchParams(c.body).get("unit_amount"))).toEqual([
      "9900",
      "29900",
      "69900",
    ]);

    // Confirm Convex webhook delivery preserved exact oldest-first order on same-second ties + 1 duplicate replay
    expect(deliveredEventIds).toEqual([
      "evt_sub1_created",
      "evt_sub1_updated_pro",
      "evt_sub1_updated_ent",
      "evt_sub1_deleted",
      "evt_sub2_created",
      "evt_sub2_pay_failed",
      "evt_sub2_invoice_paid",
      "evt_sub2_invoice_paid", // replay
    ]);
  });

  test("aborts immediately on top-level or deeply nested livemode: true without post-abort mutations", async () => {
    const { fetchImpl, calls } = createMockStripeFetch({ returnLivemodeTrueOn: "/v1/checkout/sessions" });
    const report = await runStripeTestModeE2e(
      { stripeTestSecretKey: FAKE_TEST_SK },
      { fetchImpl, sleep: async () => {}, randomRunId: () => "livemodeabort" },
    );
    expect(report.ok).toBe(false);
    expect(report.error).toContain("livemode=true");
    // Must never create customers/subscriptions or touch the livemode:true checkout session in cleanup
    expect(calls.some((c) => c.url.includes("/v1/customers"))).toBe(false);
    expect(calls.some((c) => c.url.includes("/v1/subscriptions"))).toBe(false);
    expect(report.cleanup.expiredCheckoutSessions).toEqual([]);

    // Deeply nested data.object.livemode === true inside /v1/events must also abort
    const nested = createMockStripeFetch({ nestedLivemodeTrueInEvents: true });
    const nestedReport = await runStripeTestModeE2e(
      { stripeTestSecretKey: FAKE_TEST_SK },
      { fetchImpl: nested.fetchImpl, sleep: async () => {}, randomRunId: () => "nestedabort" },
    );
    expect(nestedReport.ok).toBe(false);
    expect(nestedReport.error).toContain("livemode=true");
  });

  test("runs finally cleanup, honors keepStripeObjects, and redacts secrets when a mid-run step throws", async () => {
    const { fetchImpl } = createMockStripeFetch({ failOnPath: "/v1/billing_portal/sessions" });
    const report = await runStripeTestModeE2e(
      { stripeTestSecretKey: FAKE_TEST_SK },
      { fetchImpl, sleep: async () => {}, randomRunId: () => "failcleanup" },
    );
    expect(report.ok).toBe(false);
    expect(report.error).not.toContain(FAKE_TEST_SK);
    expect(report.error).toContain("[REDACTED");
    expect(report.cleanup.attempted).toBe(true);
    expect(report.cleanup.expiredCheckoutSessions).toEqual(["cs_test_run_1"]);
    expect(report.cleanup.canceledSubscriptions).toEqual(["sub_test_run_1"]);
    expect(report.cleanup.deletedCustomers).toEqual(["cus_test_run_1"]);

    // keepStripeObjects skips cleanup
    const keepMock = createMockStripeFetch();
    const keepReport = await runStripeTestModeE2e(
      { stripeTestSecretKey: FAKE_TEST_SK, keepStripeObjects: true },
      { fetchImpl: keepMock.fetchImpl, sleep: async () => {}, randomRunId: () => "keeprun" },
    );
    expect(keepReport.ok).toBe(true);
    expect(keepReport.cleanup.skipped).toBe(true);
    expect(keepReport.cleanup.attempted).toBe(false);
    expect(keepMock.calls.some((c) => c.method === "DELETE" && c.url.includes("/v1/customers/"))).toBe(false);
  });

  test("deliverSignedWebhookToConvex enforces HTTP 200 applied.ok, non-dispatched applied:false, livemode:false, and replay flag consistency", async () => {
    const { fetchImpl } = createMockStripeFetch({ convexRejectAppliedFalse: true });
    await expect(
      deliverSignedWebhookToConvex({
        convexSite: "https://gallant-mosquito-596.convex.site",
        webhookSecret: FAKE_TEST_WHSEC,
        event: { id: "evt_bad_ag", livemode: false, type: "customer.subscription.created", data: { object: {} } },
        fetchImpl,
      }),
    ).rejects.toThrow("agency_not_found");

    // Non-dispatched event with applied: false succeeds when expectDispatched: false
    const nonDispatchedFetch = (async () => jsonResponse({ ok: true, applied: false }, 200)) as unknown as typeof fetch;
    const res = await deliverSignedWebhookToConvex({
      convexSite: "https://gallant-mosquito-596.convex.site",
      webhookSecret: FAKE_TEST_WHSEC,
      event: { id: "evt_ignored", livemode: false, type: "customer.created", data: { object: { livemode: false } } },
      expectDispatched: false,
      fetchImpl: nonDispatchedFetch,
    });
    expect(res.status).toBe(200);
    expect(res.duplicateVerified).toBe(false);

    // Combining expectDispatched: false + verifyDuplicateReplay: true must throw explicitly
    await expect(
      deliverSignedWebhookToConvex({
        convexSite: "https://gallant-mosquito-596.convex.site",
        webhookSecret: FAKE_TEST_WHSEC,
        event: { id: "evt_ignored", livemode: false, type: "customer.created", data: { object: {} } },
        expectDispatched: false,
        verifyDuplicateReplay: true,
        fetchImpl: nonDispatchedFetch,
      }),
    ).rejects.toThrow("Cannot verify duplicate replay");

    // Nested livemode: true inside event.data.object must be rejected before signing
    await expect(
      deliverSignedWebhookToConvex({
        convexSite: "https://gallant-mosquito-596.convex.site",
        webhookSecret: FAKE_TEST_WHSEC,
        event: { id: "evt_live", livemode: false, type: "invoice.paid", data: { object: { livemode: true } } },
        fetchImpl: nonDispatchedFetch,
      }),
    ).rejects.toThrow("livemode=true");
  });

  test("signStripeWebhookPayload produces valid HMAC verified directly by verifyStripeSignature", async () => {
    const body = '{"id":"evt_1","livemode":false}';
    const ts = 1_760_000_000;
    const sig = await signStripeWebhookPayload(`  ${FAKE_TEST_WHSEC}\n`, ts, body);
    expect(sig).toMatch(/^t=1760000000,v1=[0-9a-f]{64}$/);
    expect(await verifyStripeSignature(body, sig, FAKE_TEST_WHSEC, 300, ts)).toEqual({ ok: true });
    expect((await verifyStripeSignature(`${body}x`, sig, FAKE_TEST_WHSEC, 300, ts)).ok).toBe(false);
  });
});

function runCliAsync(
  args: string[],
  opts: { cwd: string; env: Record<string, string> },
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd: opts.cwd,
      env: opts.env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", rejectPromise);
    child.on("close", (status) => resolvePromise({ status, stdout, stderr }));
  });
}

describe("CLI subprocess hermeticity (isolated mkdtempSync cwd)", () => {
  test("--help and consecutive --dry-run exit 0 with zero filesystem side effects, and --dry-run rejects prod flags", async () => {
    await withTempCwd(async (cwd) => {
      const minimalEnv = { PATH: process.env.PATH ?? "" };

      const [help, dryRun1, dryRun2, prodDry] = await Promise.all([
        runCliAsync([cliScriptPath, "--help"], { cwd, env: minimalEnv }),
        runCliAsync([cliScriptPath, "--dry-run"], { cwd, env: minimalEnv }),
        runCliAsync([cliScriptPath, "--dry-run"], { cwd, env: minimalEnv }),
        runCliAsync([cliScriptPath, "--dry-run", `--deployment=prod:${PROD_CONVEX_DEPLOYMENT_SLUG}`], {
          cwd,
          env: minimalEnv,
        }),
      ]);

      expect(help.status).toBe(0);
      expect(help.stdout).toContain("--dry-run");
      expect(help.stdout).toContain("STRIPE_TEST_SECRET_KEY");

      expect(dryRun1.status).toBe(0);
      expect(dryRun1.stdout).toContain("Dry-run summary: 13/13 passed (0 failed).");
      expect(dryRun2.stdout).toBe(dryRun1.stdout);
      expect(readdirSync(cwd)).toEqual([]);

      // Passing prod deployment or prod appUrl even with --dry-run must fail closed (exit 2)
      expect(prodDry.status).toBe(2);
      expect(prodDry.stderr).toContain("Refusing production");
    });
  });

  test("unknown/secret flags exit 2 without echoing secrets, and missing STRIPE_TEST_SECRET_KEY ignores STRIPE_SECRET_KEY", async () => {
    await withTempCwd(async (cwd) => {
      const [badFlag, missingKey, liveTestKey] = await Promise.all([
        runCliAsync([cliScriptPath, `--stripe-secret-key=${FAKE_TEST_SK}`], {
          cwd,
          env: { PATH: process.env.PATH ?? "" },
        }),
        runCliAsync([cliScriptPath], {
          cwd,
          env: {
            PATH: process.env.PATH ?? "",
            STRIPE_SECRET_KEY: FAKE_LIVE_SK,
          },
        }),
        runCliAsync([cliScriptPath], {
          cwd,
          env: {
            PATH: process.env.PATH ?? "",
            STRIPE_TEST_SECRET_KEY: FAKE_LIVE_SK,
          },
        }),
      ]);

      expect(badFlag.status).toBe(2);
      expect(badFlag.stderr).toContain("Refusing secret-bearing CLI flag");
      expect(badFlag.stderr).not.toContain(FAKE_TEST_SK);

      // Even if a live STRIPE_SECRET_KEY is in the environment, the script MUST ignore it and exit 2 with Dashboard link
      expect(missingKey.status).toBe(2);
      expect(missingKey.stderr).toContain(STRIPE_DASHBOARD_TEST_APIKEYS_URL);
      expect(missingKey.stderr).not.toContain(FAKE_LIVE_SK);
      expect(missingKey.stdout).not.toContain(FAKE_LIVE_SK);

      // Explicitly passing a live key in STRIPE_TEST_SECRET_KEY must fail closed without echoing the key
      expect(liveTestKey.status).toBe(1);
      expect(liveTestKey.stderr).toContain("Refusing live-mode Stripe API key");
      expect(liveTestKey.stderr).not.toContain(FAKE_LIVE_SK);
      expect(liveTestKey.stdout).not.toContain(FAKE_LIVE_SK);
    });
  });
});
