# Mission Control OS — Launch Blockers Assessment

**Assessed:** 2026-12-06  
**Repository:** `Hustle-Launch/mission-control-os` (baseline `origin/main` `8aa5495`)  
**Live production checked:** `https://mission-control-os-zeta.vercel.app` and `https://mc.hustlelaunch.com`  
**Live deployment inspected:** `dpl_CeTqCBf25LpnyiwDoZME4EBTGK9r` (`mission-control-kf4pssz1z-hustle-launch.vercel.app`, created 2026-09-23 by `michaelmonetized`)

> This document is the current source of truth for launch readiness before taking the first paying agency customer. It supersedes the older checkbox tracking in [PRE-GTM.md](./PRE-GTM.md).

---

## Live-Site vs `origin/main` Reality Check

Before changing code, we verified the live site directly rather than assuming it matched `origin/main`:

| Check | Live Production (2026-09-23 deploy) | `origin/main` (`8aa5495`, 2026-09-17) |
|---|---|---|
| Landing page copy | Rewritten marketing page (`mc.hustlelaunch.com` canonical) | Raycast-style landing with R3F `WorldStage` + fake testimonials |
| Pricing displayed | Starter **$49/mo**, Agency Pro **$149/mo**, Enterprise **$499/mo** | Landing: **$49 / $149 / Talk**; Billing code & docs: **$99 / $299 / $699** |
| Legal routes (`/terms`, `/privacy`, `/refunds`) | HTTP 200 | Missing (404) |
| `GET /api/health` | HTTP 200 `{"ok":true,"service":"mission-control","version":1}` | Missing — returns HTTP 501 `use_convex` in Vercel prod |
| `robots.txt` / `sitemap.xml` | HTTP 404 (HTML) | Missing (404) |
| Security & indexing headers | `X-Frame-Options: DENY`, `nosniff`, `noindex` on private routes | `vercel.json` emitted blanket `X-Robots-Tag: index, follow` on `/(.*)` |
| GitHub Actions prod deploy | Last 2 pushes to `main` (`#64`, `#65`) **failed** (`VERCEL_TOKEN` invalid) | Broken until secret rotated |

---

## Top 5 Launch Blockers (Ranked by Customer / Revenue Risk)

### 1. Broken Production Deploy Path, Live-Site Drift, & Unsynced Convex Backend
- **Impact:** Merging fixes to `main` (including PR #64 P0 auth and PR #65 cron call-storm ban) did **not** deploy to production because `.github/workflows/deploy-production.yml` failed with `Error: The token provided via --token argument is not valid.` Deploying `origin/main` naively would also regress live `GET /api/health` (501), live `/terms` / `/privacy` / `/refunds` (404), and live security/`noindex` headers, and would upload 514 MB of Rust `target/` artifacts without `.vercelignore`. Separately, `apps/web/convex/*` changes do not deploy automatically via CI.
- **Loci:** `.github/workflows/deploy-production.yml`, `vercel.json`, `apps/web/src/start.ts`, `apps/web/src/server/api.ts`, `apps/web/src/routes/api/$.ts`, `.vercelignore`, `.gitignore`.
- **Fixed in this ship:**
  - Restored `GET`/`HEAD /api/health` (short-circuited before `clerkMiddleware()`) and guarded `clerkMiddleware()` in `apps/web/src/start.ts` on runtime `CLERK_SECRET_KEY` so production deployments work even when Vercel env currently only has `VITE_CLERK_PUBLISHABLE_KEY` (automatically activating SSR session middleware as soon as `CLERK_SECRET_KEY` is added to Vercel Production env).
  - Added `/terms`, `/privacy`, `/refunds` legal routes so deploying `main` never regresses Stripe-required legal pages into 404s.
  - Added `apps/web/src/server/security-headers.ts` + `start.ts` middleware (preserving multi-`Set-Cookie` headers and immutable redirect `Response`s), removed conflicting blanket `X-Robots-Tag: index, follow` from `vercel.json` (keeping `git.deploymentEnabled` `main: false`, `master: false` untouched and retaining the 3 non-varying static security headers).
  - Added `.vercelignore` (preserving `apps/desktop/package.json` for `bun.lock` workspace integrity), added `.tanstack` and `.nitro` to `.gitignore`, and added root `bun run test` + `tsconfig.tests.json` typecheck scripts.
  - Verified prebuilt BOA production build locally (`scripts/vercel-promote-boa.mjs` also injects baseline static security headers into `.vercel/output/config.json`) for clean post-push production deployment via local Vercel CLI with production env vars pulled.
- **Owner actions still required:**
  1. Rotate the expired `VERCEL_TOKEN` GitHub Actions secret on `Hustle-Launch/mission-control-os` so `deploy-production.yml` succeeds on future pushes to `main`, and add `bun run check:auth-pending` + `bun run test` steps to `.github/workflows/ci.yml` and `.github/workflows/deploy-production.yml` (the local GitHub OAuth token lacks `workflow` scope to modify `.github/workflows/*` directly).
  2. Run `cd apps/web && bunx convex deploy` after confirming production Convex env vars (`MC_AGENT_SECRET`, optional `MC_TRIGGER_SECRET`, `CLERK_JWT_ISSUER_DOMAIN`, `STRIPE_*`, `MC_APP_URL`, optional `MC_ALLOWED_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM`) and Vercel `CLERK_SECRET_KEY`. **Important:** because `authenticateAgentRequest` / `authenticateTriggerRequest` (`verifySecretToken`) now fail closed, confirm `MC_AGENT_SECRET` is set on Convex and on any running `mc-agent`/`trigger-worker` instances before running `convex deploy`.
  3. Reconcile any unpushed copy from the dirty `m1pro16` checkout if desired.
  4. If Google Search Console previously indexed `/app` or `/sign-in` under the old `vercel.json` `index, follow` header, request removal in GSC (since `robots.txt` `Disallow` prevents recrawling to see `noindex`).

### 2. Multi-Tenant Isolation, Client Portal Boundary, & Backend Security Vulnerabilities
- **Impact:** A paying agency could read other agencies' task titles via `⌘K` search or KPI counts, hijack another agency's or platform's verified Resend sending domain, trigger SSRF against internal/cloud metadata hosts, abuse unauthenticated `/agent/*` or `/api/*` endpoints, send arbitrary HTML-injected Resend emails as any signed-in user, or leave orphaned portal/schedule/CRM data after client deletion.
- **Loci:** `apps/web/convex/{search,dashboard,tasks,opportunities,crm,email,agencies,clients,portal,portalCrm,findings,hierarchy,crawl,handoffs,scheduler,automations,schedules,agent,jobs,http,webhooks,notify,auth.config}.ts`, `apps/web/src/server/api.ts`, `apps/agent/src/main.rs`.
- **Fixed in this ship:**
  - Eliminated cross-tenant task leaks and full-table scans in `search.ts`, `dashboard.ts`, and `tasks.ts` via shared indexed `collectAgencyTasks` (`convex/lib/tenant.ts`); enforced target `clientId`/`projectId` ownership & non-orphan rules in `tasks.update`/`add`.
  - Fixed `opportunities.ts` & `crm.ts` via shared `findCrmWorkspace`/`ensureCrmWorkspace` (verifying `client.agencyId === agencyId`, zero inserts inside read-only queries, strict `contact.workspaceId === ws._id`).
  - Closed Resend cross-tenant and platform domain hijacking in `email.ts` (`provisionDomain` & `verifyDomain` now require Admin, verify `clientId` & `by_domain` ownership, only fall back to `GET /domains` when THIS agency already owns a Convex row for that domain, and block mock verify when `RESEND_API_KEY` is configured).
  - Hardened Client Portal ACLs (ADR-0026/0027) across all 5 portal read paths (`portal.ts`, `portalCrm.ts`, `findings.ts`, `hierarchy.ts`, `crawl.ts`) via shared `getActivePortalGrants`/`hasPortalGrantForClient` (verified non-empty email, unbound or self-bound `clerkUserId`, multi-grant union/dedupe, client-existence check), added Admin-only `portal.revoke`, and added full cascade deletion in `clients.remove` + orphan cleanup in `schedules.tickDue`.
  - Switched `/agent/*` and `/trigger/handoffs*` (`http.ts`) to strictly **fail closed** with length-safe `timingSafeEqual`; added per-agency `mc_agent_*` SHA-256 token auth (`agentTokens.by_refreshHash`) authoritatively binding `agencyId` on `/agent/*` while rejecting tenant tokens on `/trigger/handoffs*`; updated `apps/agent/src/main.rs` to send `X-MC-Agency-Id`, `body.agencyId`, token fallback, and Convex `/agent/heartbeat`; inverted `/api/*` in-memory stubs (`src/server/api.ts`) to fail closed outside `NODE_ENV=development`.
  - Replaced `webhooks.ts` with `"use node";` DNS-all-record validated, IP-pinned `node:https` requests (Node 20/22 `lookup({ all: true })` + TLS SNI, zero redirect following, full IPv4/IPv6/port/metadata blocklist, 64 KB payload cap, `idempotencyKey` validation, Admin-only).
  - Hardened `notify.ts` (`sendPortalInviteEmail` Admin-only + active-grant check + DB-derived `agencyName` + HTML/CRLF escaping + same-origin `/portal` URL validation; `logSystem` converted to `internalAction`; `sendSms` Admin-only), upgraded `agent.ts` tokens to 256-bit `crypto.getRandomValues` + SHA-256 + redacted `refreshHash` from `listMine`, enforced Admin RBAC on `agent.issueToken`, `agencies.ensureMine` rename, and `agencies.setOnboardingStep`, scoped `automationHandoffs` idempotency per agency (`by_agency_idempotency`), and removed `automations.runInline` status oracle.
- **Owner actions still required:**
  1. Deploy Convex backend (`cd apps/web && bunx convex deploy`).
  2. Confirm `CLERK_JWT_ISSUER_DOMAIN` is set on production Convex (currently `convex/auth.config.ts` falls back to dev issuer `famous-salmon-94.clerk.accounts.dev` if unset!).
  3. Confirm `MC_AGENT_SECRET` (and optionally separate `MC_TRIGGER_SECRET`) is set on production Convex before agents/workers poll.

### 3. Stripe Billing State-Machine Bugs & 3-Way Pricing Disagreement
- **Impact:** Paying agencies switching plans in Stripe Billing Portal would never have their plan updated in Mission Control (`metadata.plan` beat `priceId`); Stripe 2025+ (`2025-03-31.basil`) `current_period_end` and `invoice.payment_failed` payloads were dropped or corrupted with `Date.now()`; `past_due` customers could double-subscribe via Checkout; live Checkout silently fell back to `http://127.0.0.1:5173` if `MC_APP_URL` was unset; `Mock (dev)` buttons rendered in production Settings; and **three conflicting price tables** existed across docs, code, and live site.
- **Pricing Conflict Inventory (NOT invented — owner sign-off required):**

| Source | Starter (3 seats) | Agency Pro (15 seats) | Enterprise (100 seats) |
|---|---|---|---|
| `apps/web/convex/billing.ts` (`PLANS`), `apps/web/src/server/api.ts`, `docs/billing-stripe.md` | **$99/mo** | **$299/mo** | **$699/mo** |
| `origin/main` `apps/web/src/routes/index.tsx` (prior to this ship) | **$49/mo** | **$149/mo** | **Talk to us** |
| Live Vercel deployment `dpl_CeTqCBf25LpnyiwDoZME4EBTGK9r` (2026-09-23) | **$49/mo** | **$149/mo** | **$499/mo** |

- **Loci:** `apps/web/convex/lib/stripeWebhook.ts`, `apps/web/convex/billing.ts`, `apps/web/convex/http.ts`, `apps/web/convex/schema.ts`, `apps/web/src/routes/app/settings.tsx`, `apps/web/src/routes/index.tsx`, `docs/billing-stripe.md`.
- **Fixed in this ship:**
  - Rebuilt `stripeWebhook.ts` + `billing.ts` + `http.ts` state machine: `priceId`-first plan resolution (fixes Billing Portal upgrades/downgrades), Stripe 2025+ `items.data[0].current_period_end` & `parent.subscription_details`, `invoice.paid` handling with `$0` trial invoice guard, `invoice.payment_failed` preserving `currentPeriodEnd`, `paused -> past_due`, `cancelAtPeriodEnd`, `checkout.session.completed` provisional/unpaid guard, same-second terminal `canceled` & `sub_old` vs `sub_new` re-subscribe isolation, `lastStripeEventCreated` stale-event guard, `ctx.db.normalizeId` safety, `past_due` duplicate-checkout block, `validateSameOriginUrl` redirect validation, and live-mode `MC_APP_URL` HTTPS guard.
  - Hardened `app/settings.tsx` with deployment-skew-safe `stripeConfigured === false` gate for `Mock (dev)`, `hasLiveSub` fallback, prominent `past_due` recovery banner, Portal-managed plan button for active/trialing/past_due live subscriptions, inline confirmation before Cancel, Admin-only notices, plan labels & seat limits from `billing.getMine` (omitting unverified dollar figures until Stripe Checkout confirms authoritative rates), and zero dev env-var leaks.
  - Removed conflicting dollar amounts and fabricated `"$2k/mo"` testimonial from public `/` (displaying the 3 seat tiers cleanly with zero money figures on public pages).
  - Verified all Stripe logic via deterministic unit tests (`apps/web/tests/stripeWebhook.test.ts`); `~/Projects/.env.shared` holds a `sk_live_` key and was **not** used.
- **Owner actions still required:**
  1. Decide canonical Starter / Agency Pro / Enterprise prices and confirm Stripe Dashboard `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_ENTERPRISE` match `convex/billing.ts` `PLANS`.
  2. Confirm production Convex env vars: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, `MC_APP_URL=https://mc.hustlelaunch.com`, and ensure Stripe Webhook endpoint `https://<prod-deployment>.convex.site/stripe/webhook` subscribes to `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.payment_failed`, and `invoice.paid`.

### 4. Auth Pending-Session Regressions, Agency Create/Select Traps, & Broken Onboarding Spine
- **Impact:** Five in-app components still called raw `useAuth()` (reverting pending `choose-organization` sessions to signed-out); `/` used `<Show>` + `<SignInButton mode="modal">` (dropping "Create agency" prospects into a Sign-In modal and breaking pending sessions); `/select-agency` could clobber user input, double-submit on Enter, duplicate orgs on retry, and bypassed `/onboarding` for brand-new agencies; `/onboarding` had no agency bootstrap, created fake records when clicking **Skip**, discarded Email Domain input, had empty Steps 5–7, used `alert()`, and risked deadlocking non-Admin Members; `SetupChecklist` was undismissable forever.
- **Loci:** `apps/web/src/routes/{index,sign-in,sign-in.$,sign-up,sign-up.$,select-agency,onboarding,app}.tsx`, `apps/web/src/components/{auth-screen,layout/agency-bootstrap,layout/setup-checklist,layout/agent-status,layout/command-palette}.tsx`, `apps/web/src/lib/auth-guards.tsx`, `apps/web/src/lib/onboarding-logic.ts`, `scripts/check-auth-pending-pattern.mjs`.
- **Fixed in this ship:**
  - Replaced all raw `useAuth()` and `<Show>` usages with `useMcAuth()` + `useSession()` (`mounted`-gated for SSR hydration) and expanded `scripts/check-auth-pending-pattern.mjs` to ban raw `@clerk/*` `useAuth`/`Show`/`SignedIn`/`SignedOut` repo-wide.
  - Added shared OAuth-subpath-safe `AuthScreen` (`sign-in*`/`sign-up*`), shared zero-reload-RTT `AgencyBootstrap` with `useConvexAuth` anti-hang guard, and fixed `/select-agency` (input dirty guard, `<form onSubmit>` without Enter double-submit, `createdOrg` retry guard, routing newly created orgs to `/onboarding` while keeping existing memberships on `location.assign("/app")`).
  - Rebuilt `/onboarding` with pure `onboarding-logic.ts`: Admin-aware step persistence (Members can browse/exit cleanly), true `Skip` (zero DB writes), real Email Domain / Location+Site / First Project actions with URL validation & dupe guards, Step 7 `Enter Cockpit` + `Choose a plan` CTAs with skew-safe `step: 8 → 7` + local fallback synced with dismissable `SetupChecklist`.
  - Cleaned customer-facing auth, onboarding, portal, and core cockpit routes (`app/{index,settings,audit,clients,crm,social,portal}.tsx`) to remove internal `ADR-*`/`DSD-*`/`Clerk Organization` jargon (secondary ops pages such as `automations`, `email`, `jobs`, `reports` retain brief legacy labels for follow-up cleanup).
- **Owner actions still required:**
  1. Confirm Clerk production instance (not dev `pk_test_`) is active in Vercel production env, add `CLERK_SECRET_KEY` to Vercel production env (currently absent in `vercel env ls production`) so `clerkMiddleware()` enables server-side session handshakes, and ensure Clerk matches Convex `CLERK_JWT_ISSUER_DOMAIN`.

### 5. Customer-Facing Product Bugs, Performance/LCP, Accessibility, & SEO/Test Gaps
- **Impact:** Clicking **"Queue crawl run"** on `/app/audit` immediately completed the run with hardcoded fake 404 findings so real Local Agents could never crawl a customer's site; selecting `"seasonal"` in `/app/social` crashed Convex validation while `Date.now()` triggered an infinite query loop and a production `"Simulate fail"` button sat next to `"Publish now"`; `/app/clients` overwrote Client B's domain with Client A's on switch; `/portal` showed raw Convex IDs; `/` eagerly downloaded 986 KB of Three.js/R3F/GSAP above the fold with uncached fonts; and the repo had zero automated unit tests.
- **Loci:** `apps/web/src/routes/app/{audit,clients,social,crm,tasks,portal,index}.tsx`, `apps/web/src/routes/{portal,portal_.onboarding,index,__root}.tsx`, `apps/web/src/components/landing/stations.ts`, `apps/web/src/components/{landing/world-stage,layout/cockpit-shell,layout/command-palette,mc/logo,mc/data-table,mc/chart}.tsx`, `apps/web/public/{robots.txt,sitemap.xml}`, `apps/web/src/styles/app.css`, `apps/web/tests/*`.
- **Fixed in this ship:**
  - Separated real `"Queue crawl run"` (`queueRun` only) from `"Run sample audit (demo)"` in `app/audit.tsx`, fixed newest-first run selection (both backend `.order("desc")` and client-side sort), cleared stale `selectedFindings` on scope switch, and synced `openIssues` on triage.
  - Fixed `app/social.tsx` `"seasonal"` → `"other"`, stabilized `beforeMs`, validated finite `scheduledAt`, DEV-gated `"Simulate fail → reschedule"`; fixed `app/clients.tsx` controlled `domainDraft` + safe delete selection + inline non-blocking delete confirmation; replaced all remaining `alert()`/`confirm()` across `crm.tsx`, `tasks.tsx`, `clients.tsx`, `social.tsx`, `onboarding.tsx`.
  - Fixed `/portal` with real `clientName` fallback, `useConvexAuth` claim gate, signed-in email + retry CTA, site selector + numeric sparkline stats, and skew-safe canonical `portalUrl` in `app/portal.tsx`.
  - Deferred 986 KB `WorldStage` behind `prefers-reduced-motion` + `IntersectionObserver`, paused off-screen WebGL `frameloop`, preloaded critical font weights (`max75`/`max45`/`max65`) + Nitro 7-day SWR caching for `/max/**` & `/brand/**`, added additive Convex indexes eliminating all remaining full-table scans (`jobs.ts`, `handoffs.ts`, `dashboard.ts`, `schedules.ts`), and debounced/lazy-mounted `CommandPaletteHost`.
  - Added WCAG 2.1 AA landmarks, skip links, focus-visible & reduced-motion CSS, ARIA labels/combobox/live regions, removed `<Link><Button>` nesting, added `robots.txt`/`sitemap.xml`/canonicals/JSON-LD, and shipped a deterministic `bun test` unit test suite + `tsconfig.tests.json` typechecking.
