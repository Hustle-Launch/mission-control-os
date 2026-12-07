# Stripe billing (ADR-0001 / ADR-0031)

Direct subscription Checkout and Customer Billing Portal for Agency orgs.

## Plans & Pricing Reconciliation Notice

> **Action required before live billing:** Three conflicting Starter / Agency Pro / Enterprise price schedules exist across backend code, prior landing copy, and the 2026-09-23 production deployment. See **[drafts/pricing-decision.md](../drafts/pricing-decision.md)** for the complete comparison, Stripe Price immutability / grandfathering rules, and file-by-file change manifest once one canonical schedule is selected.
>
> Until canonical pricing is signed off, public pages (`/`, `/terms`, `/privacy`, `/refunds`) omit dollar figures. Inside authenticated Billing Settings (`/app/settings`), plan labels and seat limits read dynamically from `billing.getMine` without displaying unverified dollar figures, and Stripe Checkout always displays the authoritative billed price from `STRIPE_PRICE_*`.

### Current Backend Catalog Reference (`apps/web/convex/billing.ts`)

| Plan | Catalog Reference (pending sign-off) | Seats | Env price id |
|------|--------------------------------------|-------|--------------|
| Starter | $99/mo | 3 | `STRIPE_PRICE_STARTER` |
| Agency Pro | $299/mo | 15 | `STRIPE_PRICE_PRO` |
| Enterprise | $699/mo | 100 | `STRIPE_PRICE_ENTERPRISE` |

## Convex env

```bash
bunx convex env set STRIPE_SECRET_KEY sk_...
bunx convex env set STRIPE_WEBHOOK_SECRET whsec_...
bunx convex env set STRIPE_PRICE_STARTER price_...
bunx convex env set STRIPE_PRICE_PRO price_...
bunx convex env set STRIPE_PRICE_ENTERPRISE price_...
bunx convex env set STRIPE_PORTAL_CONFIGURATION_ID bpc_... # optional: pin Customer Portal config
bunx convex env set MC_APP_URL https://mc.hustlelaunch.com
```

- When `STRIPE_SECRET_KEY` is a live key (`sk_live_` / `rk_live_`), `MC_APP_URL` **must** be set to a non-localhost `https://` origin — Checkout and Billing Portal fail closed otherwise.
- Optional `MC_ALLOWED_ORIGINS` (comma-separated origins) allows additional origins (e.g., Vercel preview/alias hosts) alongside `MC_APP_URL`.
- Confirm the active Stripe Customer Billing Portal configuration (`STRIPE_PORTAL_CONFIGURATION_ID` or default portal config) enables `features.subscription_update` (`default_allowed_updates` including `"price"`, `products` aligned with `STRIPE_PRICE_*`), `features.payment_method_update.enabled = true`, and `features.subscription_cancel.enabled = true` (`mode: "at_period_end"`) to match `/refunds`. Forward `configuration: process.env.STRIPE_PORTAL_CONFIGURATION_ID` in `createPortalSession` when pinned.

## Webhook

Endpoint: `https://<prod-convex-deployment>.convex.site/stripe/webhook`

Events:

- `checkout.session.completed` (provisional bootstrap when `mode=subscription` and `payment_status !== "unpaid"`)
- `customer.subscription.created`
- `customer.subscription.updated` (`priceId` takes precedence over `metadata.plan` so Billing Portal upgrades/downgrades sync cleanly; supports Stripe 2025+ `items.data[0].current_period_end` and `cancel_at_period_end`)
- `customer.subscription.deleted` (terminal `canceled` for that subscription ID)
- `invoice.payment_failed` (marks `past_due` while preserving `currentPeriodEnd`, supports Stripe 2025+ `parent.subscription_details`)
- `invoice.paid` (recovers `past_due` → `active` and advances period end; ignores `$0` initial trial invoices so `trialing` is preserved)

Signature verified with `STRIPE_WEBHOOK_SECRET` (HMAC SHA-256, multi-`v1` rotation support, 5-minute timestamp tolerance, length-safe constant-time comparison). Event replay (`stripeWebhookEvents`), out-of-order `event.created`, terminal `canceled`, and re-subscribe (`sub_old` vs `sub_new`) isolation are enforced in `convex/lib/stripeWebhook.ts` and `convex/billing.ts`.

## App paths & verification

- Settings → **Checkout** → `billing.createCheckoutSession` action (Admin-only; `/app/settings` UI blocks duplicate Checkout across `active | trialing | past_due | unpaid | paused | incomplete` via Billing Portal or billing support, and `createCheckoutSession` enforces server-side Portal redirection for `active | trialing | past_due` live Stripe subscriptions)
- Settings → **Open Billing Portal** / **Cancel in Billing Portal** → `billing.createPortalSession` (Admin-only; period-end cancellation aligned with `/refunds`, collapsing to **Manage or resume in Billing Portal** when `cancelAtPeriodEnd` is active)
- Settings → **Mock (dev)** / **Cancel mock subscription** → `billing.mockActivate` / `billing.cancelMine` (hidden in UI and gated strictly to local dev when `stripeConfigured === false` with no live Stripe subscription or Stripe customer)
- Test-mode / offline verification: run `bun run test` (`apps/web/tests/stripeWebhook.test.ts` and `apps/web/tests/billingUi.test.ts`) — exercises signature verification, 2025+ event normalization, portal plan changes, out-of-order rejection, live-URL guards, and billing UI cancellation/skew states with zero live Stripe API calls.
