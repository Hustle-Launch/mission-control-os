# Mission Control OS — Pricing Decision Worksheet (Draft)

**Status:** Pending owner sign-off (no prices have been modified in code, Stripe, or Clerk)  
**Scope:** Lay out the three conflicting Starter / Agency Pro / Enterprise price schedules across backend code, prior landing copy, and the 2026-09-23 production deployment, together with every file and external system that must change once one schedule is selected.  
**Retirement plan:** Once one canonical schedule is ratified and implemented, promote the final schedule to [docs/billing-stripe.md](../docs/billing-stripe.md) (and an ADR under `docs/adr/` if desired) and **delete `drafts/pricing-decision.md`** so `drafts/` does not become permanent documentation sprawl.

---

## 1. Current Funnel State

Until one canonical schedule is selected:

- Public marketing pages (`/`, `/terms`, `/privacy`, `/refunds`) intentionally omit dollar figures (`apps/web/src/routes/index.tsx`, `PLAN_TIERS` and `#pricing`) so conflicting rates are never advertised.
- Authenticated Billing Settings (`/app/settings`, `apps/web/src/routes/app/settings.tsx`, `PLAN_ORDER` plan grid) displays tier labels and seat limits only, deferring exact dollar amounts until Stripe Checkout.
- Broad acquisition traffic should remain gated until one canonical schedule is locked and surfaced consistently across `/` and `/app/settings`.

---

## 2. Step 0 — Read-Only Stripe Dashboard Audit (Before Choosing)

Before choosing Option A, B, or C, inspect the authoritative billing state directly in the Stripe Dashboard (read-only; never print or commit secret values):

1. **Inspect Stripe Prices mapped to production Convex `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, and `STRIPE_PRICE_ENTERPRISE`:**
   - Record each Price's `unit_amount`, currency (`USD`), billing interval (`month`), active/archived status, and mode (`live` vs `test`), and confirm whether `STRIPE_SECRET_KEY` is in live or test mode.
   - This identifies which schedule already matches live Stripe Checkout vs. which requires creating new Stripe Price IDs.
2. **Count existing subscriptions per Price ID (`active`, `trialing`, `past_due`, `unpaid`, `paused`, `incomplete`):**
   - **0 existing subscribers:** Clean swap — confirm/create canonical Prices, update Convex `STRIPE_PRICE_*` and Stripe Billing Portal config, and archive superseded Prices.
   - **> 0 existing subscribers:** Decide whether to **grandfather** them on legacy Price IDs or **migrate** them with advance notice (see [Section 5 — Stripe Immutability, Portal Lockstep & Grandfathering Safety](#5-stripe-immutability-portal-lockstep--grandfathering-safety)).
3. **Inspect Stripe Customer Billing Portal configuration (`STRIPE_PORTAL_CONFIGURATION_ID` and default portal config):**
   - Confirm `features.subscription_update.enabled = true`, `default_allowed_updates` includes `"price"`, and `features.subscription_update.products` matches the exact canonical Price IDs (excluding Enterprise if Option B `"Talk to us"` is chosen).
   - Confirm `features.payment_method_update.enabled = true` so payment-recovery CTAs work end-to-end.
   - Confirm `features.subscription_cancel.enabled = true` with `mode: "at_period_end"` to match [apps/web/src/routes/refunds.tsx](../apps/web/src/routes/refunds.tsx) ("will not renew on the next billing date").
4. **Verify Stripe Webhook endpoint subscriptions** at `https://<prod-convex-deployment>.convex.site/stripe/webhook`:
   - Confirm all 6 events are subscribed: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`, `invoice.paid`.

---

## 3. The Three Conflicting Price Schedules

Note also the mid-tier naming discrepancy (`"Agency Pro"` in backend/docs/current `/` vs. `"Pro"` in the prior `origin/main` landing page). Standardizing on `"Agency Pro"` across every surface removes this drift.

| Option | Schedule Label | Starter (3 seats, USD/mo) | Mid-Tier (15 seats, USD/mo) | Enterprise (100 seats, USD/mo) | Enterprise Motion | Where It Appears Today / Historically |
|---|---|---:|---:|---:|---|---|
| **Option A** | Backend Catalog & Docs | `$99/mo` | `$299/mo` (`Agency Pro`) | `$699/mo` | Self-serve Checkout | `apps/web/convex/billing.ts` (`PLANS`); `apps/web/src/server/api.ts` (`/api/billing/mine` dev stub); `docs/billing-stripe.md` (`Current Backend Catalog Reference`); stale branches (`origin/cloudflare/workers`, `origin/fix/*`) in `settings.tsx` |
| **Option B** | Prior `origin/main` Landing | `$49/mo` | `$149/mo` (`Pro`) | `Talk to us` | Sales-led (no self-serve Checkout) | Prior `origin/main` commit `8aa5495` (`apps/web/src/routes/index.tsx` `#pricing`, removed in `6941c32` pending sign-off); stale branch `origin/cloudflare/workers` (`index.tsx` only) |
| **Option C** | 2026-09-23 Production Deployment | `$49/mo` | `$149/mo` (`Agency Pro`) | `$499/mo` | Self-serve Checkout | Superseded 2026-09-23 production deployment (built from unpushed local checkout); recorded in `docs/launch-blockers.md` |

---

## 4. Comparative Unit Economics & Paired Product Decisions

### 4.1 Comparative Monthly Revenue Per 10 Paying Agencies (Gross vs. Est. Stripe Net)

Estimated Stripe net assumes standard US card fees (`2.9% + $0.30` per monthly invoice). Because many early local-SEO agencies have 1–3 operators, Starter-heavy mixes are included alongside balanced mixes:

| Mix Across 10 Agencies (Starter / Agency Pro / Enterprise) | Option A (`$99 / $299 / $699`) Gross → Est. Net | Option B (`$49 / $149 / Custom`) Gross → Est. Net | Option C (`$49 / $149 / $499`) Gross → Est. Net |
|---|---|---|---|
| **10 / 0 / 0** (All Starter) | `$990/mo` → `~$958/mo` | `$490/mo` → `~$473/mo` | `$490/mo` → `~$473/mo` |
| **7 / 3 / 0** (Starter-heavy agency mix) | `$1,590/mo` → `~$1,541/mo` | `$790/mo` → `~$764/mo` | `$790/mo` → `~$764/mo` |
| **5 / 4 / 1** (Balanced mix; Option B assumes `$499` custom) | `$2,390/mo` → `~$2,318/mo` | `$1,340/mo` → `~$1,298/mo` | `$1,340/mo` → `~$1,298/mo` |
| **0 / 10 / 0** (All Agency Pro) | `$2,990/mo` → `~$2,900/mo` | `$1,490/mo` → `~$1,444/mo` | `$1,490/mo` → `~$1,444/mo` |

Tradeoffs:

- **Option A (`$99 / $299 / $699`):** Roughly 2× revenue per agency vs. Options B/C; aligns with replacing standalone crawlers, agency CRM, and client portal tooling. Higher initial price sensitivity unless paired with a trial or free sandbox.
- **Option C (`$49 / $149 / $499`):** Lower self-serve entry threshold for solo consultants while keeping Enterprise self-serve, requiring ~2× the account volume for equal recurring revenue.
- **Option B (`$49 / $149 / Talk to us`):** Lower entry price plus custom sales motion for Enterprise; requires disabling self-serve Enterprise Checkout both in the UI and in `billing.createCheckoutSession`.

### 4.2 Paired Product & Funnel Decisions

1. **Free-to-paid model alignment:** Align landing hero copy (`"Create agency — free"`, `"No credit card required"`), onboarding Step 8, refund policy, and backend billing rules around one explicit model:
   - **Model 1 — Free Self-Client Sandbox:** Free workspace for the agency's Self Client; paid plan required for external clients and Client Portal invites.
   - **Model 2 — 14-Day Free Trial:** Full platform trial converting to Starter / Agency Pro at day 14.
   - **Model 3 — Paid-Only + 14-Day Refund Guarantee:** Update `"Start free"` copy and align `apps/web/src/routes/refunds.tsx` §3 (which currently specifies error/duplicate/unresolved-onboarding refunds) if offering an unconditional 14-day guarantee.
2. **Tier differentiation beyond seats:** Local-SEO agencies with 1–3 operators frequently manage 10–30 client accounts. Decide whether V1 stays seats-only (`3 / 15 / 100`) or differentiates Agency Pro / Enterprise on agency scale metrics (external clients, Client Portals, custom sending domains, scheduled crawls).
3. **Annual billing / founding-agency rate lock:** Optionally pair monthly pricing with an annual plan (e.g., 2 months free) or time-boxed founding rate.

### 4.3 Decision Checklist

- [ ] **Schedule:** `Option A ($99/$299/$699)` / `Option B ($49/$149/Talk to us)` / `Option C ($49/$149/$499)` / `Custom ($___ / $___ / $___)`
- [ ] **Mid-tier label:** Standardize on `"Agency Pro"` everywhere
- [ ] **Free-to-paid model:** `Model 1 (Free Self-Client Sandbox)` / `Model 2 (14-Day Trial)` / `Model 3 (Paid-Only + 14-Day Refund Policy)`
- [ ] **V1 tier differentiation:** `Seats only (3 / 15 / 100)` / `Seats + client/portal/domain limits`
- [ ] **Annual billing in V1:** `Yes (2 months free)` / `Monthly only`

---

## 5. Stripe Immutability, Portal Lockstep & Grandfathering Safety

1. **Stripe Prices are immutable:** Changing a tier's dollar amount requires creating a new recurring Stripe Price on the Product, updating the production Convex env var (`STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, or `STRIPE_PRICE_ENTERPRISE`), and archiving superseded Prices only after portal and grandfathering checks pass.
2. **Stripe Customer Billing Portal lockstep (`STRIPE_PORTAL_CONFIGURATION_ID`):**
   - Update `features.subscription_update.products` (with `features.subscription_update.enabled = true`, `default_allowed_updates` including `"price"`, `features.payment_method_update.enabled = true`, and `features.subscription_cancel.enabled = true` / `mode: "at_period_end"`) in lockstep with `STRIPE_PRICE_*`.
   - Ensure `apps/web/convex/billing.ts` (`createPortalSession`) forwards `configuration: process.env.STRIPE_PORTAL_CONFIGURATION_ID` whenever configured.
3. **Grandfathering requires separate legacy Price ID mapping FIRST:**
   - `apps/web/convex/lib/stripeWebhook.ts` (`readStripePriceMapFromEnv`, `resolvePlanFromPriceId`) maps one `price_*` ID per tier (`STRIPE_PRICE_STARTER|PRO|ENTERPRISE`).
   - Note that Stripe `2025-03-31.basil+` `invoice.paid` / `invoice.payment_failed` payloads deliver an **unexpanded string Price ID** (`lines.data[].pricing.price_details.price`), not an expanded Price object — so webhook plan resolution cannot rely on `Price.metadata.plan`.
   - If **> 0** active/delinquent subscribers are grandfathered on old Price IDs, add **dedicated legacy env mappings** (e.g., `STRIPE_LEGACY_PRICE_STARTER|PRO|ENTERPRISE`, kept strictly separate from Checkout's single `STRIPE_PRICE_*` env vars so `priceIdForPlan` never sends a comma-separated string to Checkout) plus unit tests in `apps/web/tests/stripeWebhook.test.ts` **before** rotating `STRIPE_PRICE_*`. If migrating existing subscribers instead, use Stripe Subscription Schedules / Subscription Item updates with explicit proration rules and advance notice.
4. **If Option B (`$49 / $149 / Talk to us`) is chosen:**
   - Remove `"enterprise"` from self-serve Checkout UI in `apps/web/src/routes/app/settings.tsx` and from Stripe Billing Portal `features.subscription_update.products`, replacing Enterprise Checkout with `mailto:sales@hustlelaunch.com`.
   - **Mandatory server-side gate:** Reject self-serve `"enterprise"` in `apps/web/convex/billing.ts` (`createCheckoutSession`) (or store sales-provisioned Enterprise Price IDs exclusively in webhook resolution env vars) so direct RPC calls cannot bypass the UI, while keeping `"enterprise"` recognized in `stripeWebhook.ts` and backend seat/plan logic.

---

## 6. Complete Change Manifest (Every File & System to Update After Sign-Off)

### 6.1 External Billing Systems (Update First)

| System / Setting | Required Change |
|---|---|
| Stripe Dashboard → Products & Prices | Create or confirm canonical monthly (and optional annual) USD Prices for Starter, Agency Pro, and Enterprise (unless sales-led). |
| Stripe Dashboard → Customer Billing Portal (`STRIPE_PORTAL_CONFIGURATION_ID`) | Align `features.subscription_update.products` with canonical Price IDs (excluding Enterprise under Option B); verify `subscription_update.enabled`, `payment_method_update.enabled`, and `subscription_cancel.enabled` (`at_period_end`). |
| Stripe Dashboard → Webhook Endpoint | Confirm `https://<prod-convex-deployment>.convex.site/stripe/webhook` subscribes to all 6 events (`checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`, `invoice.paid`). |
| Production Convex Env | Update `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, and `STRIPE_PRICE_ENTERPRISE` (plus separate legacy price env vars if grandfathering > 0 subscribers). |

### 6.2 Backend Code & Code-Level Pricing SSOT

Plan labels, monthly rates, and seat counts are currently duplicated across four code locations (`apps/web/convex/billing.ts`, `apps/web/src/server/api.ts`, `apps/web/src/routes/index.tsx`, and `apps/web/src/lib/billing-ui.ts`). Consolidate onto one pure TypeScript module:

| File | Status | Required Change |
|---|---|---|
| `apps/web/convex/lib/plans.ts` | **NEW file to create** | Create a pure, zero-Convex-runtime-import SSOT module exporting `PLANS`, `PLAN_ORDER`, `PlanId`, canonical labels (`"Starter"`, `"Agency Pro"`, `"Enterprise"`), `priceMonthly` (nullable for sales-led Enterprise under Option B), seat limits (`3 / 15 / 100`), and value bullets. Importable by Convex, TanStack Start/Vite, and `bun test` (same pattern as `apps/web/convex/lib/stripeWebhook.ts`). |
| `apps/web/convex/billing.ts` | Edit (`PLANS`, `createCheckoutSession`, `createPortalSession`) | Import `PLANS` / `PlanId` from `./lib/plans`; forward `configuration: process.env.STRIPE_PORTAL_CONFIGURATION_ID` when set; reject self-serve `"enterprise"` in `createCheckoutSession` if Option B is chosen; align or retire immediate-delete `cancelViaStripe` before deploying Convex. |
| `apps/web/convex/lib/stripeWebhook.ts` | Edit if grandfathering > 0 subs (`readStripePriceMapFromEnv`, `resolvePlanFromPriceId`) | Support separate legacy Price ID env mappings before rotating `STRIPE_PRICE_*` if any subscribers remain on legacy Price IDs. |
| `apps/web/src/server/api.ts` | Edit (`/api/billing/mine` dev stub) | Import `PLANS` from `../../convex/lib/plans` so the dev stub never drifts from Convex. |
| Unpushed production Convex backend | Reconcile before deploy | Reconcile the diverged production Convex backend into git and verify its `PLANS` catalog and seat-limit checks match `convex/lib/plans.ts` before deploying Convex. |

### 6.3 Frontend UI, Funnel, SEO & Accessibility

| File | Required Change |
|---|---|
| `apps/web/src/routes/index.tsx` | Replace hardcoded `PLAN_TIERS` with imports from `convex/lib/plans.ts`; restore canonical `$X/mo` prices (or `"Talk to us"` + `mailto:sales@hustlelaunch.com` under Option B) and value bullets in `#pricing`; align hero promises (`"Create agency — free"`, `"No credit card required"` — consider unhiding on mobile) with the selected free-to-paid model; add per-tier `?plan=` CTAs (routing `isReadySignedIn` directly to `/app/settings?plan=...` and `needsAgencySetup` to `/select-agency?plan=...`); remove `"Client portal sign in"` from the `#pricing` CTA bar (it remains in the footer); update `LANDING_JSON_LD` `SoftwareApplication` (see SEO checklist). |
| `apps/web/src/routes/app/settings.tsx` | Surface canonical `${meta.priceMonthly}/mo` dynamically from `billing.getMine` catalog (falling back via `convex/lib/plans.ts`); feature `"Agency Pro"` consistently with `/`; replace the price-blind card description (`CardDescription` under `Subscription & Billing`) with transparent rate + refund reassurance; if Option B is chosen, replace `"Checkout Enterprise"` with an accessible `mailto:sales@hustlelaunch.com` CTA; pre-highlight `?plan=` / `sessionStorage` tier selection without auto-launching Checkout. |
| `apps/web/src/lib/billing-ui.ts` | Replace `FALLBACK_PLAN_META` with imports from `../../convex/lib/plans` and update `resolvePlanCardMode` if Option B makes Enterprise sales-led. |
| `apps/web/src/components/auth-screen.tsx`, `apps/web/src/routes/select-agency.tsx`, `apps/web/src/routes/onboarding.tsx` | Persist selected `?plan=` intent via `sessionStorage` across Clerk OAuth callbacks and `select-agency.tsx`'s `window.location.assign("/onboarding")` redirect (clearing the key on consumption or sign-out); align onboarding Step 8 copy with the chosen free-to-paid model. |
| `apps/web/src/routes/terms.tsx`, `apps/web/src/routes/refunds.tsx`, `apps/web/src/routes/privacy.tsx` | Currently price-agnostic. Review `terms.tsx` §3 and `refunds.tsx` §1–3 if adding a trial window, annual proration rules, Enterprise SLA terms, or an unconditional 14-day refund guarantee (Model 3). |
| `apps/web/public/sitemap.xml` | Bump `<lastmod>` for `/` (and any modified legal routes) only when public copy actually ships. |

#### Post-Decision SEO Checklist (When Public Prices Ship on `/`)

- Maintain **100% parity** between visible prices in `#pricing` and `LANDING_JSON_LD` `SoftwareApplication.offers` (`apps/web/src/routes/index.tsx`).
- Emit Schema.org `Offer` entries with `priceCurrency: "USD"`, numeric `price`, `availability: "https://schema.org/InStock"`, and `priceSpecification` (`UnitPriceSpecification` with `billingDuration: 1`, `unitCode: "MON"` — plus annual spec if annual plans ship).
- Under Option B (`"Talk to us"` for Enterprise), **do not** emit a fabricated `$0` price and **exclude** unpriced custom tiers from numeric `AggregateOffer` `lowPrice`/`highPrice` bounds.
- Keep `<title>` and meta description synced via `publicPageHead` (`apps/web/src/lib/seo.ts`, mirrored to OG/Twitter tags), and validate `/` in Google's Rich Results Test after deploy.

#### Post-Decision WCAG 2.1 AA Accessibility Checklist (When Prices Ship on `/` & `/app/settings`)

- **`apps/web/src/routes/index.tsx` (`#pricing`):**
  - Label `<section id="pricing">` with `aria-labelledby` pointing to its `<h2>` and render the 3 plan cards as a semantic `<ul role="list">` / `<li>`.
  - Format recurring prices for screen readers as `$99<span aria-hidden="true">/mo</span><span className="sr-only"> per month</span>` with `tabular-nums`, and **remove `truncate`** from tier `<h3>` and price lines so 200% zoom / 320px reflow never clips text (WCAG 1.4.4 / 1.4.10).
  - Pair the inverted featured card (`Agency Pro`) with a visible non-color badge (e.g., `"Most popular"`) rather than color alone (WCAG 1.4.1), and maintain ≥ 4.5:1 contrast (`text-zinc-300 dark:text-zinc-600` on inverted card; prefer `text-zinc-600` over `text-zinc-500` on white for `text-xs` notes).
  - Give every CTA a tier-specific accessible name preserving WCAG 2.5.3 Label in Name (e.g., `"Talk to us about Enterprise"`), and never nest `<Button>` inside `<Link>`.
- **`apps/web/src/routes/app/settings.tsx` & shared UI primitives:**
  - Fix heading hierarchy (currently `<h1>` → `<CardTitle>` `<h3>`, skipping `<h2>`, with plain `<div>` tier names) to use `<h2>` section titles and `<h3>` tier titles inside a semantic list.
  - Avoid flashing hardcoded fallback prices while `!billingLoaded`, keep `tabular-nums` and screen-reader `per month` formatting, and keep all multi-word card CTAs wrappable at 200% zoom.
  - Fix shared primitive defects in the follow-up UI PR: `Button variant="destructive"` default foreground (`apps/web/src/components/ui/button.tsx`, `#fff` on `#f38ba8` = 2.32:1 → switch default to `--color-mocha-crust` so callers don't need per-button overrides) and `.mc-neon-focus:focus-visible` (`packages/tokens/src/theme.css`, keep `outline: 2px solid transparent` for Windows `forced-colors: active`).

### 6.4 Automated Tests

| File | Required Change |
|---|---|
| `apps/web/tests/plansParity.test.ts` (**NEW**) | Pin canonical `PLANS` labels, `priceMonthly`, and seat counts across `convex/lib/plans.ts`, `convex/billing.ts`, `src/server/api.ts`, and `src/lib/billing-ui.ts` so 3-way drift cannot recur. |
| `apps/web/tests/stripeWebhook.test.ts` | Add legacy Price ID env-mapping tests if grandfathering > 0 subscribers; keep synthetic `price_*` IDs isolated from real Stripe IDs. |
| `apps/web/tests/billingUi.test.ts` | Extend truth-table tests if Option B disables self-serve Enterprise Checkout in `resolvePlanCardMode`. |

### 6.5 Documentation, Branch Cleanup & Draft Retirement

| File / Branch | Required Change |
|---|---|
| `docs/billing-stripe.md` | Remove the pending-reconciliation banner and update `Current Backend Catalog Reference` to the canonical schedule. |
| `docs/launch-blockers.md` | Mark Blocker #3 pricing conflict resolved once Stripe, Convex, and web UI are aligned and verified. |
| `drafts/pricing-decision.md` | **Delete** this draft file once implemented (promote rationale to an ADR under `docs/adr/` if desired) and remove `drafts` from `.vercelignore` once the folder is removed. |
| Stale remote branches & unpushed local checkout | Prune or rebase `origin/cloudflare/workers` (carries `$99/$299/$699` in `settings.tsx` + `$49/$149/Talk` on `index.tsx`), `origin/fix/cockpit-sidebar-density`, `origin/fix/onboarding-real-steps`, and `origin/fix/ui-copy-no-prompt-leak` (carry `$99/$299/$699` in `billing.ts` / `settings.tsx`), and reconcile the unpushed local checkout. |

### 6.6 Explicitly NOT Changing

- **Clerk:** Mission Control OS uses **direct Stripe via Convex** (`ADR-0001` / `ADR-0031`), not Clerk Billing. Do not configure conflicting subscription plans in Clerk (which would cause split-brain billing). Check Clerk only if seat caps (`3 / 15 / 100`) are later mirrored onto Clerk Organization membership limits.
- **External release notes / social posts:** Keep internal financial metrics out of public status posts.

---

## 7. Post-Decision Verification Checklist

1. Run `bun run check:auth-pending && bun run test && bun run typecheck` (including new `plansParity.test.ts`).
2. Run one complete **Stripe test-mode** end-to-end verification: Checkout → `checkout.session.completed` + `customer.subscription.created` → Billing Portal plan switch (`customer.subscription.updated` via `priceId`) → Billing Portal period-end cancel (`cancel_at_period_end: true`) → resume / `customer.subscription.deleted`.
3. Run `gitleaks git --staged --redact`, verify build output and live `https://mc.hustlelaunch.com/` + `/app/settings` display identical canonical rates, and validate `/` JSON-LD in Google Rich Results Test.
