# Stripe billing (ADR-0001 / ADR-0031)

Direct subscription Checkout and Customer Billing Portal for Agency orgs.

## Plans & Pricing Reconciliation Notice

> **Action required before live billing:** Three conflicting price schedules exist across code, docs, and the 2026-09-23 live deployment. Do not assume which is canonical until confirmed in Stripe Dashboard (`STRIPE_PRICE_*`) and aligned across surfaces:
>
> | Source | Starter (3 seats) | Agency Pro (15 seats) | Enterprise (100 seats) |
> |---|---|---|---|
> | `apps/web/convex/billing.ts` (`PLANS`), `apps/web/src/server/api.ts`, `docs/billing-stripe.md` | $99/mo | $299/mo | $699/mo |
> | Prior `origin/main` landing page (`apps/web/src/routes/index.tsx`) | $49/mo | $149/mo | Talk to us |
> | Live Vercel deployment (`dpl_CeTqCBf25LpnyiwDoZME4EBTGK9r`, 2026-09-23) | $49/mo | $149/mo | $499/mo |
>
> Public pages (`/`, `/terms`, `/privacy`, `/refunds`) omit dollar figures until canonical pricing is signed off. Inside authenticated Billing Settings (`/app/settings`), plan labels and seat limits read dynamically from `billing.getMine` without showing unverified dollar figures, and Stripe Checkout always displays the authoritative billed price from `STRIPE_PRICE_*`.

### Catalog (`apps/web/convex/billing.ts`)

| Plan | Catalog Reference | Seats | Env price id |
|------|-------------------|-------|--------------|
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
bunx convex env set MC_APP_URL https://mc.hustlelaunch.com
```

- When `STRIPE_SECRET_KEY` is a live key (`sk_live_` / `rk_live_`), `MC_APP_URL` **must** be set to a non-localhost `https://` origin — Checkout and Billing Portal fail closed otherwise.
- Optional `MC_ALLOWED_ORIGINS` (comma-separated origins) allows additional origins (e.g., Vercel preview/alias hosts) alongside `MC_APP_URL`.

## Webhook

Endpoint: `https://<deployment>.convex.site/stripe/webhook`

Events:

- `checkout.session.completed` (provisional bootstrap when `mode=subscription` and `payment_status !== "unpaid"`)
- `customer.subscription.created`
- `customer.subscription.updated` (`priceId` takes precedence over `metadata.plan` so Billing Portal upgrades/downgrades sync cleanly; supports Stripe 2025+ `items.data[0].current_period_end` and `cancel_at_period_end`)
- `customer.subscription.deleted` (terminal `canceled` for that subscription ID)
- `invoice.payment_failed` (marks `past_due` while preserving `currentPeriodEnd`, supports Stripe 2025+ `parent.subscription_details`)
- `invoice.paid` (recovers `past_due` → `active` and advances period end; ignores `$0` initial trial invoices so `trialing` is preserved)

Signature verified with `STRIPE_WEBHOOK_SECRET` (HMAC SHA-256, multi-`v1` rotation support, 5-minute timestamp tolerance, length-safe constant-time comparison). Event replay (`stripeWebhookEvents`), out-of-order `event.created`, terminal `canceled`, and re-subscribe (`sub_old` vs `sub_new`) isolation are enforced in `convex/lib/stripeWebhook.ts` and `convex/billing.ts`.

## App paths & verification

- Settings → **Checkout** → `billing.createCheckoutSession` action (Admin-only; blocks duplicate Checkout when an active/trialing/past_due live Stripe subscription exists and directs to Billing Portal)
- Settings → **Billing portal** → `billing.createPortalSession` (Admin-only)
- Settings → **Cancel** → `billing.cancelViaStripe` (Admin-only, inline confirmation required)
- Settings → **Mock (dev)** → hidden in UI and rejected server-side whenever `STRIPE_SECRET_KEY` is configured
- Test-mode / offline verification: run `bun run test` (`apps/web/tests/stripeWebhook.test.ts`) — exercises signature verification, 2025+ event normalization, portal plan changes, out-of-order rejection, and live-URL guards with zero live Stripe API calls.
