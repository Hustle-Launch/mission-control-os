# Mission Control OS — Launch Readiness Checklist

**Updated:** 2026-12-12  
**Repository:** `Hustle-Launch/mission-control-os`  
**Production host:** `https://mc.hustlelaunch.com`  
**Convex production deployment:** `precise-anteater-354` (`https://precise-anteater-354.convex.cloud`)

> Tracks pre-launch readiness and verified production status across deploy automation, multi-tenant isolation, Stripe billing & seat sync, Clerk auth/onboarding, and first-customer E2E verification. Supersedes [PRE-GTM.md](./PRE-GTM.md).

---

## Remaining Blockers Before Broad Paid Acquisition

1. **Stripe test-mode staging environment for card-`4242` Checkout E2E** (`apps/web/convex/billing.ts`, Convex `precise-anteater-354`):
   - Production Convex (`precise-anteater-354`) runs live Stripe (`sk_live_*`) with canonical `$99 / $299 / $699` prices (`price_1UjrK2DQtisrXovAx52LkIyr`, `price_1UjrK3DQtisrXovA2eXQOFxx`, `price_1UjrK4DQtisrXovAOALCewNJ`) and 0 live subscribers.
   - No `sk_test_*` Stripe test key or separate staging Convex deployment was available locally to submit Stripe test card `4242…` through hosted Checkout without taking prod off live mode.
   - **Action needed:** Provision a dedicated Stripe test-mode key + staging Convex deployment (or run one real-card $99 Checkout + immediate refund on prod) to exercise hosted Checkout completion → Stripe live webhook delivery → Billing Portal switch/cancel end-to-end.
2. **Dedicated sending subdomain follow-up for Client Portal invite emails (non-blocking — live invites operational)** (`apps/web/convex/notify.ts`, `apps/web/convex/email.ts`):
   - Production Convex (`precise-anteater-354`) now uses a dedicated sending-only Resend API key restricted strictly to verified `hustlelaunch.com` (`RESEND_API_KEY`, least-privilege `sending_access`) with `RESEND_FROM="Mission Control <noreply@hustlelaunch.com>"`, per-agency hourly cap (`20/hr`), and per-recipient cooldown (`1 per 5 min`).
   - Tenant custom sending-domain provisioning (`apps/web/convex/email.ts`) fails closed in live production unless a separate `RESEND_DOMAINS_API_KEY` is explicitly configured, isolating the platform invite sender from tenant ESP calls.
   - **Recommended follow-up (when DNS edits are scheduled):** Verify a dedicated subdomain (e.g., `mail.mc.hustlelaunch.com`) in Resend and rotate `RESEND_FROM` to `Mission Control <noreply@mail.mc.hustlelaunch.com>` to isolate corporate apex domain deliverability.

---

## Live First-Customer E2E Verification (`2026-12-12`, `https://mc.hustlelaunch.com`)

- **Verified end-to-end on production (`precise-anteater-354` + live Clerk `clerk.mc.hustlelaunch.com` + live Vercel `mc.hustlelaunch.com`):**
  1. `/` `#pricing` renders `$99 / $299 / $699` + `"Most popular"` + matching `SoftwareApplication.offers` JSON-LD; clicking `"Choose Agency Pro"` routes to `/sign-up?plan=pro` with selected-plan pill & `sessionStorage` persistence.
  2. Live Clerk sign-in → `/select-agency?plan=pro` → created `[QA] First Customer Agency` org (`max_allowed_memberships: 3`) → bootstrapped Convex agency + Self Client + dual CRM via patched `convex` JWT org claims → `/onboarding?plan=pro` shortcut → `/app/settings?plan=pro` (`$99/$299/$699`, `Selected` + `Most popular` badges, `Up to 3 seats`).
  3. Clicking `"Checkout Agency Pro"` redirected to live `checkout.stripe.com` showing `$299.00 per month` (`price_1UjrK3DQtisrXovA2eXQOFxx`); clicking Back returned to `/app/settings?billing=cancel&plan=pro` preserving plan intent.
  4. Applying synthetic `sub_qa_*` Pro subscription via `billing:applyStripeEvent` triggered `syncClerkOrgSeatLimitInternal` and updated live Clerk org `max_allowed_memberships` (`3 → 15`), reactively updating `/app/settings` to `Agency Pro` (`Up to 15 seats`); Admin `"Resync team seats"` verified `organization.reload()`.
  5. Created and revoked a Clerk teammate invitation (`org:member`) on the 15-seat org.
  6. Ran first core workflow: `/app/clients` (added location `Main` + site `https://example.com`) → `/app/audit` (sample audit → saved report snapshot → promoted finding to delivery task → queued crawl run).
  7. Closed preview tab first, ran `agencies:purgeQaAgencyInternal` (`deletedCount: 20`), deleted the `[QA]` Clerk org and QA user, and asserted 0 residual QA rows across Convex prod and 0 remaining QA orgs in Clerk prod.

---

## Verified & Completed Launch Readiness Areas

### 1. Canonical Pricing Parity ($99 / $299 / $699) & Stripe Billing + Clerk Seat Sync
- **Loci:** `apps/web/convex/lib/plans.ts`, `apps/web/convex/lib/stripeWebhook.ts`, `apps/web/convex/billing.ts`, `apps/web/convex/schema.ts`, `apps/web/src/lib/billing-ui.ts`, `apps/web/src/lib/plan-intent.ts`, `apps/web/src/routes/index.tsx`, `apps/web/src/routes/app/settings.tsx`, `apps/web/src/server/api.ts`, `apps/web/tests/plansParity.test.ts`.
- **Shipped:**
  - Single pure TypeScript pricing SSOT (`convex/lib/plans.ts`) consumed by `convex/billing.ts`, `/` (`#pricing` + `SoftwareApplication.offers` JSON-LD), `/app/settings`, and `/api/billing/mine` dev stub, pinned by `plansParity.test.ts`.
  - Wired `buildStripePortalSessionBody` into `billing.createPortalSession` (pinning `STRIPE_PORTAL_CONFIGURATION_ID=bpc_1UIo5RDQtisrXovAZAw50WBS`, failing closed in live mode if unset) and retired immediate-delete `cancelViaStripe` fail-closed to align with `/refunds`.
  - Preserved `&plan=${args.plan}` in `createCheckoutSession` default `cancelUrl` and end-to-end across `/` → `/sign-up` → `/select-agency` → `/onboarding` → `/app/settings` via `plan-intent.ts` (cleared on checkout success, org-to-org switch, and global sign-out; never auto-launches Checkout).
  - Implemented DB-authoritative Clerk org `max_allowed_memberships` seat sync (`3 / 15 / 100`) on `applyStripeEvent` (`syncClerkOrgSeatLimitInternal` with bounded retries on `429/5xx`, non-retryable `422` drift logging, post-PATCH transaction convergence guard, and Admin-only `billing.resyncSeats`), plus additive optional `subscriptions.clerkSyncedSeats` and `agentTokens.by_agency` index.
  - Updated live Stripe Billing Portal `bpc_1UIo5RDQtisrXovAZAw50WBS` `features.subscription_update.products` from superseded `$49/$149/$499` prices to canonical `$99/$299/$699` prices (`price_1UjrK2…`, `price_1UjrK3…`, `price_1UjrK4…`) without creating or modifying any Stripe prices.

### 2. Live Clerk Production Auth, Organizations & Onboarding Spine
- **Loci:** `apps/web/convex/lib/auth.ts`, `apps/web/src/routes/{__root,sign-in,sign-in.$,sign-up,sign-up.$,select-agency,onboarding,app}.tsx`, `apps/web/src/components/{auth-screen,layout/agency-bootstrap,layout/setup-checklist}.tsx`, `apps/web/src/lib/auth-guards.tsx`, `scripts/check-auth-pending-pattern.mjs`.
- **Shipped & Verified on Prod Clerk (`ins_3JhUEzZsOrGLvVL1TFrTKqDWpW6`):**
  - Enabled Clerk Organizations on production (`max_allowed_memberships: 3`, `force_organization_selection: false`, `domains_enabled: false` so Client Portal users remain outside Agency orgs per ADR-0026).
  - Patched prod Clerk `convex` JWT template (`jtmp_3JhUNk8qPnriHjEeDh2cgw1O0wn`) to include `org_id`, `org_role`, `org_name`, `org_slug` while preserving `email` and `email_verified`.
  - Configured prod `CLERK_SECRET_KEY` on Convex prod (`precise-anteater-354`) aligned with `CLERK_JWT_ISSUER_DOMAIN=https://clerk.mc.hustlelaunch.com`.
  - Fixed `/select-agency` first-commit plan-intent race, added paid-intent billing shortcut & Step 8 primary CTA on `/onboarding`, and enforced `useMcAuth()` / `treatPendingAsSignedOut: false` via `scripts/check-auth-pending-pattern.mjs`.

### 3. Multi-Tenant Security, Client Portal Boundary & QA Cleanup Hygiene
- **Loci:** `apps/web/convex/{lib/auth,lib/security,notify,agencies,portal,http,webhooks}.ts`.
- **Shipped:**
  - Hardened `extractVerifiedIdentityEmail` to fail closed (`email_verified === true | "true"`), trimmed `orgClaims`, reserved `hustlelaunch.com` / `*.hustlelaunch.com` from tenant sending domains, validated `RESEND_FROM` fail-closed, and derived `clientName` strictly from DB in `sendPortalInviteEmail`.
  - Added strictly-guarded `agencies.purgeQaAgencyInternal` (`internalMutation` requiring exact `agencyId`, `expectedClerkOrgId`, `[QA] ` name prefix, and synthetic `sub_mock_`/`sub_qa_` + `cus_mock_`/`cus_qa_` IDs only) cascading all agency-owned tables.

### 4. WCAG 2.1 AA Accessibility, Deploy Pipeline & Automated Test Suite
- **Loci:** `packages/tokens/src/theme.css`, `apps/web/src/components/{ui,mc}/{button,card}.tsx`, `apps/web/src/routes/{index,select-agency,onboarding,app/settings}.tsx`, `apps/web/public/sitemap.xml`, `apps/web/tests/*`.
- **Shipped:**
  - Added `--color-destructive-foreground` (`#11111b` on `#f38ba8`), preserved `outline: 2px solid transparent` on `.mc-neon-focus:focus-visible` for Windows `forced-colors: active`, restored light-surface link contrast via `.mc-light-surface a { color: inherit; }` (including `LegalPage`), fixed heading hierarchy (`CardTitle as="h2"` + `<h3>` inside `<ul role="list">`, single `<h1>` on `AuthScreen`, `/app/portal` & `/app/email` a11y), widened `#pricing` to `max-w-[960px]` + `md:grid-cols-3` + `scroll-mt-16`, added `/pricing` → `/#pricing` (`302`) alias, added non-color `"Most popular"` / `"Selected"` badges, and stably mounted live regions (`role="status"` / `role="alert"`).
  - Existing `.github/workflows/{ci,deploy-production}.yml` both run on Blacksmith (`blacksmith-4vcpu-ubuntu-2404`); added local `bun run deploy:prod` (`scripts/deploy-production.mjs`) with fail-closed flag parsing, isolated `VITE_*`-only env pull/cleanup, Nitro BOA promotion, optional `--with-convex`, and `--dry-run`.
  - Local verification suite (`bun run check:auth-pending && bun run test && bun run typecheck && bun run build` + `gitleaks git --staged --redact`) passes cleanly.
