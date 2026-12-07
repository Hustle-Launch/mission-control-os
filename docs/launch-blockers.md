# Mission Control OS — Launch Readiness Checklist

**Updated:** 2026-12-06  
**Repository:** `Hustle-Launch/mission-control-os`  
**Production host:** `https://mc.hustlelaunch.com`

> This document tracks pre-launch readiness across deploy automation, tenant isolation, billing, auth/onboarding, and web quality. It supersedes the older checkbox tracking in [PRE-GTM.md](./PRE-GTM.md). For pricing reconciliation details and the file-by-file change manifest, see **[drafts/pricing-decision.md](../drafts/pricing-decision.md)**.

---

## Launch Readiness Areas

### 1. Deploy Pipeline, Convex Sync & CI/CD Hardening
- **Loci:** `.github/workflows/{ci,deploy-production}.yml`, `vercel.json`, `apps/web/src/start.ts`, `apps/web/src/server/api.ts`, `apps/web/src/routes/api/$.ts`, `.vercelignore`, `.gitignore`.
- **Implemented on `main`:**
  - `GET`/`HEAD /api/health` short-circuited before `clerkMiddleware()`, runtime Clerk env guard in `apps/web/src/start.ts`, `/terms`, `/privacy`, `/refunds`, `apps/web/src/server/security-headers.ts`, and BOA static security header injection (`scripts/vercel-promote-boa.mjs`).
  - `.vercelignore` excludes Rust `target/`, native shells, and `drafts/` while preserving `apps/desktop/package.json` for `bun.lock` workspace integrity; root `bun run test` + `tsconfig.tests.json` typecheck added.
  - `.github/workflows/ci.yml` and `.github/workflows/deploy-production.yml` enforce `permissions: contents: read`, `persist-credentials: false`, fastest-first `bun run check:auth-pending` → `bun run test` → `bun run typecheck` **before** pulling Vercel env vars, non-shell `VITE_*`-only env injection (deleting `.vercel/.env.production.local` before `bun run build`), and `if: always()` env cleanup.
- **Pre-launch operator verification:**
  1. Ensure GitHub Actions `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` secrets are valid so `deploy-production.yml` runs cleanly on `main`.
  2. Before running `cd apps/web && bunx convex deploy`, reconcile any diverged unpushed Convex backend changes into git (avoid overwriting a newer production schema/function set with an older branch) and confirm all required production Convex env vars in the Convex Dashboard (`MC_AGENT_SECRET` / optional `MC_TRIGGER_SECRET`, `CLERK_JWT_ISSUER_DOMAIN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, `STRIPE_PORTAL_CONFIGURATION_ID`, `MC_APP_URL`, optional `MC_ALLOWED_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM`).
  3. Confirm Google Search Console has no stale indexed `/app` or `/sign-in` URLs from earlier header configurations.

### 2. Multi-Tenant Isolation, Client Portal Boundary & Backend Security
- **Loci:** `apps/web/convex/{search,dashboard,tasks,opportunities,crm,email,agencies,clients,portal,portalCrm,findings,hierarchy,crawl,handoffs,scheduler,automations,schedules,agent,jobs,http,webhooks,notify,auth.config}.ts`, `apps/web/src/server/api.ts`, `apps/agent/src/main.rs`.
- **Implemented on `main`:**
  - Shared indexed `collectAgencyTasks` (`convex/lib/tenant.ts`) and target ownership checks in `search.ts`, `dashboard.ts`, `tasks.ts`; workspace-scoped `opportunities.ts` & `crm.ts`.
  - Admin-only, ownership-checked Resend domain provisioning/verification in `email.ts`.
  - Shared `getActivePortalGrants` / `hasPortalGrantForClient` across all 5 portal read paths (`portal.ts`, `portalCrm.ts`, `findings.ts`, `hierarchy.ts`, `crawl.ts`), Admin-only `portal.revoke`, and full cascade cleanup in `clients.remove` / `schedules.tickDue`.
  - Fail-closed `/agent/*` (per-agency `mc_agent_*` SHA-256 token auth or operator `MC_AGENT_SECRET`) and `/trigger/handoffs*` (`MC_TRIGGER_SECRET || MC_AGENT_SECRET`) in `http.ts`; updated `apps/agent/src/main.rs`; fail-closed `/api/*` stubs in `src/server/api.ts`.
  - `"use node";` DNS-validated, IP-pinned `node:https` outbound webhooks (`webhooks.ts`) with private/reserved IPv4/IPv6/metadata blocklist; hardened `notify.ts` (`sendPortalInviteEmail` Admin-only + active-grant check + HTML/CRLF escaping + same-origin `/portal` URL validation; `logSystem` internal-only; `sendSms` Admin-only); 256-bit `agent.ts` tokens + Admin RBAC; per-agency `automationHandoffs` idempotency.
- **Pre-launch operator verification:**
  1. Complete coordinated Convex backend reconciliation and deploy (see §1 item 2) prior to onboarding multi-tenant customers.
  2. Confirm in Convex Dashboard that `CLERK_JWT_ISSUER_DOMAIN` points to the production Clerk Frontend API domain, `MC_AGENT_SECRET` (and optional `MC_TRIGGER_SECRET`) is configured for agent/worker traffic, and `RESEND_FROM` uses a verified custom sending domain so external Client Portal invite emails deliver reliably.

### 3. Stripe Billing State Machine, Portal Cancel Alignment & Pricing Reconciliation
- **Pricing Reconciliation:** Three conflicting Starter / Agency Pro / Enterprise schedules (`$99/$299/$699` vs `$49/$149/Talk to us` vs `$49/$149/$499`, including the superseded 2026-09-23 deployment) await owner sign-off. See **[drafts/pricing-decision.md](../drafts/pricing-decision.md)** for the full comparison, Stripe Price immutability / grandfathering rules, and file-by-file change manifest.
- **Loci:** `apps/web/convex/lib/stripeWebhook.ts`, `apps/web/convex/billing.ts`, `apps/web/convex/http.ts`, `apps/web/convex/schema.ts`, `apps/web/src/lib/billing-ui.ts`, `apps/web/src/routes/app/settings.tsx`, `apps/web/src/routes/index.tsx`, `docs/billing-stripe.md`, `drafts/pricing-decision.md`.
- **Implemented on `main`:**
  - Hardened `stripeWebhook.ts` + `billing.ts` + `http.ts` state machine: `priceId`-first plan resolution, Stripe 2025+ `items.data[0].current_period_end` & `parent.subscription_details`, `invoice.paid` with `$0` trial guard, `invoice.payment_failed`, `paused -> past_due`, `cancelAtPeriodEnd`, `checkout.session.completed` provisional/unpaid guard, terminal `canceled` & `sub_old` vs `sub_new` isolation, `lastStripeEventCreated` stale-event guard, `ctx.db.normalizeId` safety, duplicate-checkout block, `validateSameOriginUrl`, and live-mode HTTPS `MC_APP_URL` guard.
  - Hardened `/app/settings` via pure skew-safe `apps/web/src/lib/billing-ui.ts` + `apps/web/tests/billingUi.test.ts`: live subscriptions route cancellation directly to Stripe Billing Portal (`createPortalSession`, matching `/refunds` period-end semantics and collapsing to a single **Manage or resume in Billing Portal** CTA when `cancelAtPeriodEnd` is set); blocks duplicate Checkout across `active | trialing | past_due | unpaid | paused | incomplete` (with billing-support fallback when no Stripe customer ID is available); validates Stripe HTTPS redirect hosts for both Checkout and Portal; strictly restricts mock activation and mock cancellation (`canUseDevMock`) to local dev when `stripeConfigured === false` with no live Stripe subscription or customer.
  - Public pages omit conflicting dollar figures until canonical pricing is signed off.
  - Deterministic offline unit tests (`apps/web/tests/stripeWebhook.test.ts`, `apps/web/tests/billingUi.test.ts`) verify webhook and billing UI invariants.
- **Pre-launch operator verification:**
  1. Complete Step 0 and sign off on a canonical schedule in **[drafts/pricing-decision.md](../drafts/pricing-decision.md)** before opening broad acquisition traffic.
  2. Confirm in Stripe Dashboard that the active Billing Portal configuration (`STRIPE_PORTAL_CONFIGURATION_ID` and default config) enables `subscription_update` (with `products` aligned to `STRIPE_PRICE_*`), `payment_method_update`, and `subscription_cancel` (`mode: "at_period_end"`).
  3. Confirm `https://<prod-convex-deployment>.convex.site/stripe/webhook` subscribes to all 6 required events, forward `STRIPE_PORTAL_CONFIGURATION_ID` in `createPortalSession`, and run one Stripe test-mode Checkout → Portal plan switch → Cancel end-to-end check.

### 4. Auth Pending-Session Pattern, Agency Create/Select & Onboarding Spine
- **Loci:** `apps/web/src/routes/{index,sign-in,sign-in.$,sign-up,sign-up.$,select-agency,onboarding,app}.tsx`, `apps/web/src/components/{auth-screen,layout/agency-bootstrap,layout/setup-checklist,layout/agent-status,layout/command-palette}.tsx`, `apps/web/src/lib/auth-guards.tsx`, `apps/web/src/lib/onboarding-logic.ts`, `scripts/check-auth-pending-pattern.mjs`.
- **Implemented on `main`:**
  - Replaced all raw `useAuth()` and `<Show>` usages with `useMcAuth()` + `useSession()` (`mounted`-gated for SSR hydration) and enforced repo-wide via `scripts/check-auth-pending-pattern.mjs` (gated in both CI and deploy workflows).
  - Added OAuth-subpath-safe `AuthScreen`, zero-RTT `AgencyBootstrap` with `useConvexAuth` anti-hang guard, race-free `/select-agency` (new orgs → `/onboarding`, existing → `/app`), Admin-aware `/onboarding` + pure `onboarding-logic.ts`, and dismissable `SetupChecklist`.
- **Pre-launch operator verification:**
  1. Confirm production Clerk publishable and secret keys (`VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) are configured in Vercel Production env and match Convex `CLERK_JWT_ISSUER_DOMAIN`.

### 5. Product Quality, Performance/LCP, Accessibility & SEO/Test Coverage
- **Loci:** `apps/web/src/routes/app/{audit,clients,social,crm,tasks,portal,index}.tsx`, `apps/web/src/routes/{portal,portal_.onboarding,index,__root}.tsx`, `apps/web/src/components/landing/stations.ts`, `apps/web/src/components/landing/world-stage.tsx`, `apps/web/public/{robots.txt,sitemap.xml}`, `apps/web/src/styles/app.css`, `apps/web/tests/*`.
- **Implemented on `main`:**
  - Separated real `"Queue crawl run"` from `"Run sample audit (demo)"` in `app/audit.tsx`; fixed `app/social.tsx` validation/loop/DEV-gate, `app/clients.tsx` controlled `domainDraft`, `/portal` client names/sparklines, and removed blocking `alert()`/`confirm()`.
  - Deferred 986 KB `WorldStage` behind `prefers-reduced-motion` + `IntersectionObserver`, preloaded critical font weights + 7-day SWR static caching, added additive Convex indexes, and debounced/lazy-mounted `CommandPaletteHost`.
  - Added WCAG 2.1 AA landmarks/skip-links/focus-visible/reduced-motion CSS, `robots.txt`/`sitemap.xml`/canonicals/JSON-LD, and a deterministic `bun test` unit test suite (`tsconfig.tests.json` typechecked and enforced in CI & deploy workflows).
