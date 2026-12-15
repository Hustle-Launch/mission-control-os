# Stripe Test-Mode Billing E2E Runbook

Repeatable test-mode verification harness for Mission Control OS direct Stripe billing (`$99` Starter / `$299` Agency Pro / `$699` Enterprise from `apps/web/convex/lib/plans.ts`).

Run this harness before every billing, webhook, seat-sync, or Billing Portal change.

## Hard Safety Rules

- **NEVER** use a live Stripe secret key (`sk_live_*` / `rk_live_*`) or run a real-card charge.
- **NEVER** target production Convex (`precise-anteater-354`) or `https://mc.hustlelaunch.com`.
- `scripts/billing-e2e-test-mode.ts` reads **only** `STRIPE_TEST_SECRET_KEY` and `STRIPE_TEST_WEBHOOK_SECRET`. It never falls back to `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, or `CONVEX_DEPLOYMENT`.
- It unconditionally refuses `precise-anteater-354`, `prod:*` deployments, `hustlelaunch.com` / `*.hustlelaunch.com`, canonical production live Price IDs (`price_1UjrK2…`, `price_1UjrK3…`, `price_1UjrK4…`), the production Portal configuration (`bpc_1UIo5RDQtisrXovAZAw50WBS`), and any Stripe object or event with `livemode !== false`.

## 1. Offline Dry-Run Harness (Zero Secrets, Zero Network)

Run at any time before committing or shipping billing changes:

```bash
bun run billing:e2e:dry-run
```

This executes 13 deterministic checks directly against `apps/web/convex/lib/plans.ts`, `apps/web/convex/lib/stripeWebhook.ts`, and `apps/web/src/lib/billing-ui.ts`:

1. Live-key, prod-deployment, prod-host, live-price, live-portal, `livemode: true`, and HMAC tamper/expiry guards + canonical `$99 / $299 / $699` SSOT parity.
2. Hosted Checkout form contract (`client_reference_id`, `metadata`, `subscription_data.metadata`), redirect URL allowlist, and leftover `sub_mock_*` seat isolation (`DEFAULT_FREE_SEATS = 3`).
3. `checkout.session.completed` (Starter `$99`, 3 seats, provisional insert replacing mock).
4. Strict `2025-03-31.basil+` `customer.subscription.created` + 3-way idempotency/ordering (`duplicate`, `already_synced`, `stale`).
5. Billing Portal session body pinning (`bpc_*`), live-mode fail-closed guard, redirect allowlist, and duplicate-Checkout blocking.
6. Billing Portal upgrade Starter → Agency Pro (`15` seats, ignoring stale Checkout `metadata.plan`), unmapped `price_id` guard, and Clerk seat-sync request bounds (rejecting `0` unlimited sentinel).
7. Strict basil mid-cycle upgrade proration `invoice.paid` (`-9900` credit + `+29900` Pro charge).
8. Billing Portal upgrade Agency Pro → Enterprise (`100` seats).
9. Mid-cycle downgrade Enterprise → Agency Pro (`15` seats), `$0` / negative-total credit invoices (never flipping `past_due`/`trialing` to `active`), pure negative credit non-dispatch, and Clerk `422` + `0`-sentinel drift detection.
10. Strict basil `invoice.payment_failed` → `past_due` (`3` seats, preserving `currentPeriodEnd`, Portal payment recovery) → `invoice.paid` recovery (`15` seats), plus `agency_mismatch` and retryable `500` (`subscription_not_found`) contract.
11. Billing Portal scheduled cancellation (both 2025+ `cancel_at` and `cancel_at_period_end: true`, retaining seats until period end, UI `portal_scheduled`) → Portal resume (`cancelAtPeriodEnd: false`).
12. Terminal `customer.subscription.deleted` → `canceled` (`3` seats, Checkout re-enabled), `terminal_canceled` guard, and out-of-order `isSameSubTerminalDelete`.
13. Re-subscribe Checkout (`customer` set, `customer_email` omitted), `sub_2` activation, and delayed `sub_1` `stale_subscription` isolation.

## 2. Obtaining a Stripe Test-Mode Key (`sk_test_*`)

For the Hustlelaunch Stripe account (`acct_1MVgwYDQtisrXovA`):

1. Open the Stripe Dashboard Test-Mode API Keys page:
   `https://dashboard.stripe.com/test/apikeys`
   (Ensure the **Test mode** toggle in the top-right header is ON.)
2. Copy the **Secret key** (`sk_test_<your-test-key>`), or create a test-mode **Restricted key** (`rk_test_<your-restricted-key>`) with write access to Products, Prices, Customers, PaymentMethods, Checkout Sessions, Subscriptions, Invoices, Events, and Billing Portal Configurations.
3. Export it only in your current shell (never commit keys to the repo):

```bash
export STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>'
```

## 3. Running Automated Stripe Test-Mode E2E (Headless, Card 4242)

### 3a. Stripe Test-Mode API E2E (ensures test catalog + runs full lifecycle)

```bash
STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>' \
  bun run billing:e2e:test-mode -- --deployment=gallant-mosquito-596
```

What this does against Stripe TEST mode only:
- Verifies `GET /v1/account` and asserts `livemode === false` on every Stripe API response.
- Idempotently finds or creates the canonical test-mode Product (`metadata[mcos_e2e_catalog]=canonical_v1`), 3 monthly USD Prices (`$99`, `$299`, `$699` from `apps/web/convex/lib/plans.ts`), and test-mode Billing Portal Configuration (`bpc_*` with plan switching across all 3 prices, `adjustable_quantity.enabled = false`, `payment_method_update.enabled = true`, and `subscription_cancel.mode = "at_period_end"`).
- Prints ready-to-run non-production `bunx convex env set --deployment-name <dev-slug>` commands (explicitly omitting `--prod`).
- Verifies real hosted Checkout Session creation (`https://checkout.stripe.com/c/pay/cs_test_...`).
- Creates an ephemeral test Customer with Stripe's official Visa 4242 test payment method (`pm_card_visa`), activates Starter (`$99`), creates a real Billing Portal Session (`https://billing.stripe.com/...`), upgrades to Agency Pro (`$299`) and Enterprise (`$699`) with `proration_behavior=always_invoice`, downgrades to Agency Pro (`$299`), schedules `cancel_at_period_end=true`, resumes `cancel_at_period_end=false`, terminally cancels (`DELETE`), re-subscribes with `default_incomplete`, triggers a real `card_declined` (`HTTP 402` via `pm_card_chargeDeclined` → `invoice.payment_failed`), and recovers payment with `pm_card_visa` → `invoice.paid`.
- Polls `/v1/events` and verifies `livemode === false` + `normalizeStripeEvent` across all emitted events.
- Cleans up all run-created ephemeral Checkout Sessions, Subscriptions, and Customer in `finally` and on `SIGINT`/`SIGTERM` (reusable test Product, Prices, and Portal Config are preserved). Pass `--keep-stripe-objects` to inspect them in the Stripe Test Dashboard before deleting manually.

### 3b. Including Non-Production Convex `/stripe/webhook` Delivery & Replay Verification

1. Push the latest Convex code to your **non-production** dev deployment (e.g., `gallant-mosquito-596`) and configure its test-mode env vars using the non-prod `bunx convex env set` commands printed by step 3a (with a test webhook signing secret `STRIPE_TEST_WEBHOOK_SECRET='whsec_<your-test-webhook-secret>'`).
2. Use a **dedicated disposable dev `[QA]` agency ID** (applied webhooks schedule `syncClerkOrgSeatLimitInternal` against that agency's Clerk dev org).
3. Run:

```bash
STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>' \
STRIPE_TEST_WEBHOOK_SECRET='whsec_<your-test-webhook-secret>' \
  bun run billing:e2e:test-mode -- \
    --deployment=gallant-mosquito-596 \
    --convex-site=https://gallant-mosquito-596.convex.site \
    --agency-id=<disposable_dev_agency_id>
```

The harness signs each real Stripe test-mode event with a fresh timestamp, POSTs to `https://<dev-slug>.convex.site/stripe/webhook` (`redirect: "error"`), asserts `HTTP 200` with `ok: true` and `applied.ok: true` (catching HTTP 200 rejections such as `agency_not_found` / `invalid_agency_id`), and replays the final dispatchable event to assert `applied.reason === "duplicate"`.

## 4. Interactive Hosted Checkout & Billing Portal Walkthrough (`--interactive`)

To manually click through Stripe's hosted Checkout page (test card `4242 4242 4242 4242`, any future expiry, any 3-digit CVC) and hosted Billing Portal UI:

```bash
STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>' \
  bun run billing:e2e:test-mode -- --interactive --deployment=gallant-mosquito-596
```

1. Open the printed `https://checkout.stripe.com/c/pay/cs_test_...` URL, complete checkout with card `4242 4242 4242 4242`, then press Enter in the terminal to advance to the Billing Portal step.
2. Open the printed `https://billing.stripe.com/p/session/test_...` URL, switch plans (e.g., Starter → Agency Pro), and schedule cancellation at period end.
3. Press Enter again to verify the emitted Stripe test-mode events (and optional Convex webhook delivery) and clean up ephemeral objects.
