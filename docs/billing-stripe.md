# Stripe billing (ADR-0001 / ADR-0031)

Direct subscription Checkout, Customer Billing Portal, and automatic Clerk Organization seat-limit sync for Agency orgs.

## Canonical Plan Schedule (`apps/web/convex/lib/plans.ts`)

All surfaces (`/`, `/app/settings`, `convex/billing.ts`, and `/api/billing/mine` dev stub) read from the single pure TypeScript SSOT in `apps/web/convex/lib/plans.ts`:

| Plan | Monthly Price | Team Seats | Env Price ID | Live Stripe Price ID (`precise-anteater-354`) |
|------|---------------|------------|--------------|-----------------------------------------------|
| Starter | $99/mo | 3 | `STRIPE_PRICE_STARTER` | `price_1UjrK2DQtisrXovAx52LkIyr` |
| Agency Pro | $299/mo | 15 | `STRIPE_PRICE_PRO` | `price_1UjrK3DQtisrXovA2eXQOFxx` |
| Enterprise | $699/mo | 100 | `STRIPE_PRICE_ENTERPRISE` | `price_1UjrK4DQtisrXovAOALCewNJ` |

Unsubscribed, `past_due`, and `canceled` agencies default to `DEFAULT_FREE_SEATS = 3`. Paid seat caps (`3 / 15 / 100`) apply strictly to `"active"` or `"trialing"` subscriptions and are synced to the Clerk Organization's `max_allowed_memberships` via `billing.syncClerkOrgSeatLimitInternal` (with bounded retry backoff on transient Clerk errors, explicit `422` drift logging when active members + pending invites exceed a downgraded cap, and Admin-only `billing.resyncSeats` reconciliation).

## Convex env (production `--prod`)

```bash
cd apps/web
bunx convex env set --prod STRIPE_SECRET_KEY sk_...
bunx convex env set --prod STRIPE_WEBHOOK_SECRET whsec_...
bunx convex env set --prod STRIPE_PRICE_STARTER price_1UjrK2DQtisrXovAx52LkIyr
bunx convex env set --prod STRIPE_PRICE_PRO price_1UjrK3DQtisrXovA2eXQOFxx
bunx convex env set --prod STRIPE_PRICE_ENTERPRISE price_1UjrK4DQtisrXovAOALCewNJ
bunx convex env set --prod STRIPE_PORTAL_CONFIGURATION_ID bpc_1UIo5RDQtisrXovAZAw50WBS
bunx convex env set --prod CLERK_SECRET_KEY sk_...
bunx convex env set --prod CLERK_JWT_ISSUER_DOMAIN https://clerk.mc.hustlelaunch.com
bunx convex env set --prod MC_APP_URL https://mc.hustlelaunch.com
```

> For local development deployments, omit `--prod` and use test-mode keys (`sk_test_*`, `price_*` test IDs, and your `.clerk.accounts.dev` issuer).

- When `STRIPE_SECRET_KEY` is a live key (`sk_live_` / `rk_live_`), `MC_APP_URL` **must** be set to a non-localhost `https://` origin (enforced fail-closed on both Checkout and Billing Portal), and `STRIPE_PORTAL_CONFIGURATION_ID` **must** be pinned (`bpc_*`, enforced fail-closed on Billing Portal).
- Optional `MC_ALLOWED_ORIGINS` (comma-separated origins) allows additional origins alongside `MC_APP_URL`.
- `STRIPE_PORTAL_CONFIGURATION_ID` (`bpc_1UIo5RDQtisrXovAZAw50WBS`) is forwarded in `billing.createPortalSession` via `buildStripePortalSessionBody`, with `features.subscription_update.products` aligned to the canonical `$99 / $299 / $699` price IDs (`adjustable_quantity.enabled = false`), `features.payment_method_update.enabled = true`, and `features.subscription_cancel.mode = "at_period_end"`.
- `CLERK_SECRET_KEY` must match `CLERK_JWT_ISSUER_DOMAIN` mode (`sk_live_*` with production issuer; `sk_test_*` with `.clerk.accounts.dev`), enforced by `validateClerkSecretForIssuer`.

## Webhook

Endpoint: `https://precise-anteater-354.convex.site/stripe/webhook`

Subscribed events:

- `checkout.session.completed` (provisional bootstrap when `mode=subscription` and `payment_status !== "unpaid"`)
- `customer.subscription.created`
- `customer.subscription.updated` (`priceId` strictly authoritative — never reverts to stale Checkout `metadata.plan`; supports Stripe 2025+ `items.data[0].current_period_end` and `cancel_at_period_end`)
- `customer.subscription.deleted` (terminal `canceled` for that subscription ID; resets `cancelAtPeriodEnd: false` and syncs seats back to `3`)
- `invoice.payment_failed` (marks `past_due` while preserving `currentPeriodEnd`, supports Stripe 2025+ `parent.subscription_details`)
- `invoice.paid` (recovers `past_due` → `active` and advances period end; ignores `$0`-paid trial and negative-total credit invoices; 3-tier proration line tie-breaking)

Signature verified with `STRIPE_WEBHOOK_SECRET` (HMAC SHA-256, multi-`v1` rotation support, 5-minute timestamp tolerance, length-safe constant-time comparison). Event replay (`stripeWebhookEvents`), out-of-order `event.created`, terminal `canceled`, and re-subscribe (`sub_old` vs `sub_new`) isolation are enforced in `convex/lib/stripeWebhook.ts` and `convex/billing.ts`.

## App paths & verification

- `/pricing` → dedicated crawlable SSR pricing page (HTTP `200`, canonical `https://mc.hustlelaunch.com/pricing`, comparison matrix, agency FAQ, and direct `/sign-up?plan=...` CTAs; `/pricing/` normalizes via single-hop `301` -> `/pricing`; GET/HEAD marketing routes bypass `clerkMiddleware()` when no `__clerk*` callback params are present so zero Clerk 307 handshakes occur).
- `/for-agencies` → dedicated crawlable SSR agency acquisition page (HTTP `200`, canonical `https://mc.hustlelaunch.com/for-agencies`, stack consolidation, Rust `mc-agent` check breakdown, and direct plan-intent CTAs).
- `/`, `/pricing`, `/for-agencies` → per-tier `?plan=` CTAs → `/sign-up?plan=...` → `/select-agency?plan=...` → `/onboarding?plan=...` (with Admin paid-intent billing shortcut) → `/app/settings?plan=...` (pre-highlighted without auto-launching Checkout; preserved across Checkout cancel `?billing=cancel&plan=...`).
- Settings → **Checkout** → `billing.createCheckoutSession` (Admin-only; UI blocks duplicate Checkout across `active | trialing | past_due | unpaid | paused | incomplete`).
- Settings → **Open Billing Portal** / **Cancel in Billing Portal** → `billing.createPortalSession` (Admin-only; period-end cancellation aligned with `/refunds`; legacy immediate-delete `billing.cancelViaStripe` retired fail-closed).
- Settings → **Resync team seats** → `billing.resyncSeats` (Admin-only reconciliation after resolving a Clerk `422` member-count block).
- Deterministic offline verification: `bun run test` (`plansParity.test.ts`, `stripeWebhook.test.ts`, `billingUi.test.ts`, `billingE2eTestMode.test.ts`, `authSecurity.test.ts`).
- Repeatable Stripe test-mode E2E harness (run before every billing change; never touches live Stripe or prod `precise-anteater-354`): `bun run billing:e2e:dry-run` (offline 13-step harness) and `bun run billing:e2e:test-mode` (real Stripe test-mode Checkout → webhook → Billing Portal plan switch/cancel with card 4242). See [`docs/billing-e2e-test-mode.md`](./billing-e2e-test-mode.md).
