/**
 * Pure, testable library for Mission Control OS Stripe TEST-MODE Billing E2E
 * (ADR-0001 / ADR-0031).
 *
 * Strictly uses `node:*` / Web standards + direct relative SSOT imports from
 * `apps/web/convex/lib/*` and `apps/web/src/lib/billing-ui.ts` (zero `Bun.*` globals,
 * zero `@/*` aliases, zero external Stripe SDK dependency).
 *
 * Safety invariants (fail-closed):
 * - Never reads `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CONVEX_DEPLOYMENT`,
 *   or `VITE_CONVEX_*` implicitly from `process.env`.
 * - Rejects live keys (`sk_live_*`, `rk_live_*`), prod Convex deployment
 *   (`precise-anteater-354`, `prod:*`), prod origins (`hustlelaunch.com`,
 *   `*.hustlelaunch.com`), canonical prod live Price IDs, and prod Portal Config ID.
 * - Asserts `livemode === false` on every Stripe API response and webhook event.
 */

import {
  computeAuthoritativeSeats,
  DEFAULT_FREE_SEATS,
  PLAN_ORDER,
  PLANS,
  resolvePlanSeats,
  type PlanId,
} from "../apps/web/convex/lib/plans";
import {
  buildClerkOrgSeatLimitRequest,
  buildStripePortalSessionBody,
  classifyClerkSeatSyncResponse,
  classifyStripeMode,
  computeSubscriptionTransition,
  hasActiveRealStripeSubscription,
  isLiveAppUrlSafe,
  normalizeStripeEvent,
  shouldDispatchStripeEvent,
  verifyStripeSignature,
  type ExistingSubscriptionLike,
  type StripePriceMap,
} from "../apps/web/convex/lib/stripeWebhook";
import {
  extractBillingRedirectUrl,
  formatPeriodLabel,
  hasSeatSyncDrift,
  resolveCancellationPath,
  resolvePlanCardMode,
} from "../apps/web/src/lib/billing-ui";

export const PROD_CONVEX_DEPLOYMENT_SLUG = "precise-anteater-354";
export const HUSTLELAUNCH_STRIPE_ACCOUNT_ID = "acct_1MVgwYDQtisrXovA";
export const STRIPE_DASHBOARD_TEST_APIKEYS_URL = "https://dashboard.stripe.com/test/apikeys";
export const STRIPE_API_BASE = "https://api.stripe.com";
export const DEFAULT_TEST_APP_URL = "http://127.0.0.1:5173";

export const PROD_LIVE_PRICE_IDS: ReadonlySet<string> = new Set([
  "price_1UjrK2DQtisrXovAx52LkIyr",
  "price_1UjrK3DQtisrXovA2eXQOFxx",
  "price_1UjrK4DQtisrXovAOALCewNJ",
]);
export const PROD_LIVE_PORTAL_CONFIG_ID = "bpc_1UIo5RDQtisrXovAZAw50WBS";

export const E2E_CATALOG_TAG_KEY = "mcos_e2e_catalog";
export const E2E_CATALOG_TAG_VALUE = "canonical_v1";
export const E2E_PLAN_TAG_KEY = "mcos_e2e_plan";
export const E2E_MANAGED_BY_KEY = "managed_by";
export const E2E_MANAGED_BY_VALUE = "mcos-billing-e2e";
export const E2E_RUN_ID_KEY = "e2e_run_id";

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
export const DEFAULT_CLEANUP_TIMEOUT_MS = 10_000;
export const MAX_PAGINATION_PAGES = 10;

export type BillingE2eCliOptions = {
  dryRun: boolean;
  interactive: boolean;
  deployment?: string;
  convexSite?: string;
  agencyId?: string;
  appUrl: string;
  keepStripeObjects: boolean;
  help: boolean;
};

export type ParsedArgsResult =
  | { ok: true; options: BillingE2eCliOptions }
  | { ok: false; error: string };

export type SafeTestModeConfigInput = {
  dryRun: boolean;
  stripeTestSecretKey?: string;
  stripeTestWebhookSecret?: string;
  deployment?: string;
  convexSite?: string;
  agencyId?: string;
  appUrl?: string;
  priceIds?: Partial<Record<PlanId, string>>;
  portalConfigurationId?: string;
};

export type SafeTestModeConfigResult =
  | {
      ok: true;
      normalizedConvexSite?: string;
      normalizedAppUrl: string;
      normalizedDeploymentSlug?: string;
    }
  | { ok: false; error: string };

export type ExpectedTestPriceSpec = {
  plan: PlanId;
  label: string;
  lookupKey: string;
  unitAmountCents: number;
  currency: "usd";
  interval: "month";
  intervalCount: 1;
  seats: number;
};

export type StepResult = {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
};

export type DryRunReport = {
  ok: boolean;
  steps: StepResult[];
  passed: number;
  failed: number;
};

export type StripeTestModeCatalog = {
  productId: string;
  priceIds: Record<PlanId, string>;
  portalConfigurationId: string;
  created: {
    product: boolean;
    prices: PlanId[];
    portalConfig: boolean;
  };
};

export type CleanupSummary = {
  attempted: boolean;
  skipped: boolean;
  expiredCheckoutSessions: string[];
  canceledSubscriptions: string[];
  deletedCustomers: string[];
  errors: string[];
};

export type StripeE2eRunReport = {
  ok: boolean;
  runId: string;
  accountId?: string;
  catalog?: StripeTestModeCatalog;
  steps: StepResult[];
  cleanup: CleanupSummary;
  error?: string;
};

export type StripeE2eRunnerDeps = {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  sleep?: (ms: number) => Promise<void>;
  randomRunId?: () => string;
  log?: (line: string) => void;
  promptInteractive?: (promptText: string) => Promise<void>;
  requestTimeoutMs?: number;
  cleanupTimeoutMs?: number;
  eventPollAttempts?: number;
  eventPollBaseDelayMs?: number;
  interactivePollAttempts?: number;
  interactivePollIntervalMs?: number;
  abortSignal?: AbortSignal;
  onCleanupController?: (cleanup: () => Promise<CleanupSummary>) => void;
};

const SECRET_FLAG_PREFIXES = [
  "--stripe-key",
  "--stripe-secret",
  "--stripe-test-secret",
  "--stripe-test-webhook",
  "--stripe-webhook",
  "--secret-key",
  "--api-key",
  "--webhook-secret",
  "--token",
];

function isSecretBearingFlag(flagKey: string): boolean {
  const lower = flagKey.toLowerCase();
  return (
    SECRET_FLAG_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    /^--?.*(?:secret|key|token|password|auth)/i.test(lower)
  );
}

function extractFlagValue(
  argv: readonly string[],
  index: number,
  flagName: string,
): { ok: true; value: string; nextIndex: number } | { ok: false; error: string } {
  const raw = argv[index]!;
  const eq = raw.indexOf("=");
  if (eq !== -1) {
    const val = raw.slice(eq + 1).trim();
    if (!val) return { ok: false, error: `${flagName} requires a non-empty value` };
    return { ok: true, value: val, nextIndex: index };
  }
  const next = argv[index + 1];
  if (!next || next.startsWith("-")) {
    return { ok: false, error: `${flagName} requires a value` };
  }
  const trimmed = next.trim();
  if (!trimmed) return { ok: false, error: `${flagName} requires a non-empty value` };
  return { ok: true, value: trimmed, nextIndex: index + 1 };
}

/**
 * Parse CLI flags fail-closed.
 * Refuses unknown flags, positional args, secret-bearing flags, and invalid flag combinations.
 */
export function parseBillingE2eArgs(argv: readonly string[]): ParsedArgsResult {
  const options: BillingE2eCliOptions = {
    dryRun: false,
    interactive: false,
    appUrl: DEFAULT_TEST_APP_URL,
    keepStripeObjects: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const flagKey = arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : arg;

    if (isSecretBearingFlag(flagKey)) {
      return {
        ok: false,
        error: `Refusing secret-bearing CLI flag "${redactSecrets(flagKey)}". Pass test secrets via STRIPE_TEST_SECRET_KEY / STRIPE_TEST_WEBHOOK_SECRET environment variables only.`,
      };
    }

    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--interactive") {
      options.interactive = true;
    } else if (arg === "--keep-stripe-objects") {
      options.keepStripeObjects = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (flagKey === "--deployment") {
      const parsed = extractFlagValue(argv, i, "--deployment");
      if (!parsed.ok) return parsed;
      options.deployment = parsed.value;
      i = parsed.nextIndex;
    } else if (flagKey === "--convex-site") {
      const parsed = extractFlagValue(argv, i, "--convex-site");
      if (!parsed.ok) return parsed;
      options.convexSite = parsed.value;
      i = parsed.nextIndex;
    } else if (flagKey === "--agency-id") {
      const parsed = extractFlagValue(argv, i, "--agency-id");
      if (!parsed.ok) return parsed;
      options.agencyId = parsed.value;
      i = parsed.nextIndex;
    } else if (flagKey === "--app-url") {
      const parsed = extractFlagValue(argv, i, "--app-url");
      if (!parsed.ok) return parsed;
      options.appUrl = parsed.value;
      i = parsed.nextIndex;
    } else {
      const safeLabel = arg.startsWith("-") ? redactSecrets(flagKey) : "[positional-arg]";
      return {
        ok: false,
        error: `Unknown argument "${safeLabel}". Allowed flags: --dry-run, --interactive, --deployment=<slug>, --convex-site=<url>, --agency-id=<id>, --app-url=<url>, --keep-stripe-objects, --help`,
      };
    }
  }

  if (options.help) {
    return { ok: true, options };
  }

  if (options.dryRun && options.interactive) {
    return {
      ok: false,
      error: "--dry-run and --interactive are mutually exclusive.",
    };
  }

  if (options.convexSite && !options.agencyId) {
    return {
      ok: false,
      error: "--convex-site requires --agency-id (a dedicated disposable dev test agency ID).",
    };
  }

  if (options.agencyId && !options.convexSite && !options.dryRun) {
    return {
      ok: false,
      error: "--agency-id requires --convex-site (explicit non-production Convex site URL).",
    };
  }

  return { ok: true, options };
}

/**
 * Redact Stripe keys, webhook secrets, client secrets, Authorization headers,
 * agent tokens, and arbitrary literal extraSecrets from logs and Error messages/stacks.
 */
export function redactSecrets(
  input: unknown,
  extraSecrets?: readonly (string | null | undefined)[],
): string {
  let out: string;
  if (input instanceof Error) {
    out = input.stack ? `${input.message}\n${input.stack}` : input.message;
  } else if (typeof input === "string") {
    out = input;
  } else {
    try {
      out = JSON.stringify(input) ?? String(input);
    } catch {
      out = String(input);
    }
  }

  if (extraSecrets && extraSecrets.length > 0) {
    const literals = Array.from(
      new Set(
        extraSecrets
          .filter((s): s is string => typeof s === "string" && s.length > 0)
          .flatMap((s) => (s.trim() && s.trim() !== s ? [s, s.trim()] : [s])),
      ),
    ).sort((a, b) => b.length - a.length);
    for (const secret of literals) {
      out = out.split(secret).join("[REDACTED]");
    }
  }

  out = out.replace(
    /(["']?Authorization["']?\s*:\s*["']?)(?:Bearer|Basic)\s+[^\s"',;}\]]+/gi,
    "$1[REDACTED]",
  );
  out = out.replace(
    /(["']?Authorization["']?\s*:\s*["'])[^"']+(["'])/gi,
    "$1[REDACTED]$2",
  );
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [REDACTED]");
  out = out.replace(
    /\b(?:pi|seti|cs)_(?:live|test)_[A-Za-z0-9_]+_secret_[A-Za-z0-9_]+\b/g,
    "[REDACTED_STRIPE_CLIENT_SECRET]",
  );
  out = out.replace(/\b(?:sk|rk|pk|ek)_(?:live|test)_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_STRIPE_KEY]");
  out = out.replace(/\bwhsec_[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_WEBHOOK_SECRET]");
  out = out.replace(/\bmc_agent_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_AGENT_TOKEN]");
  return out;
}

function normalizeHostname(rawHostname: string): string {
  let host = rawHostname.trim().toLowerCase();
  if (host.startsWith("[")) {
    const bracketed = host.match(/^\[([^\]]+)\](?::\d+)?$/);
    if (bracketed) {
      host = bracketed[1]!;
    } else {
      host = host.replace(/^\[|\]$/g, "");
    }
  } else {
    const colonCount = (host.match(/:/g) ?? []).length;
    if (colonCount === 1) {
      host = host.replace(/:\d+$/, "");
    }
  }
  return host.replace(/\.+$/, "");
}

export function isBlockedProdHost(rawHostname: string): boolean {
  const host = normalizeHostname(rawHostname);
  if (!host) return true;
  if (host === "hustlelaunch.com" || host.endsWith(".hustlelaunch.com")) {
    return true;
  }
  if (host.includes(PROD_CONVEX_DEPLOYMENT_SLUG)) {
    return true;
  }
  return false;
}

function normalizeAndValidateAppUrl(raw: string | undefined): { ok: true; url: string } | { ok: false; error: string } {
  const input = (raw ?? DEFAULT_TEST_APP_URL).trim();
  if (!input) {
    return { ok: false, error: "appUrl must be non-empty" };
  }
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: "appUrl is not a valid URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "appUrl must use http:// or https://" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "appUrl must not include credentials" };
  }
  if (isBlockedProdHost(parsed.hostname)) {
    return {
      ok: false,
      error: "Refusing production host for test-mode appUrl (hustlelaunch.com / precise-anteater-354 blocked).",
    };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: "appUrl must be an origin without query or hash" };
  }
  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    return { ok: false, error: "appUrl must be an origin without a path" };
  }
  return { ok: true, url: parsed.origin };
}

function normalizeAndValidateConvexSite(
  raw: string,
): { ok: true; url: string; deploymentSlug?: string } | { ok: false; error: string } {
  const input = raw.trim();
  if (!input) return { ok: false, error: "convexSite must be non-empty" };
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: "convexSite is not a valid URL" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "convexSite must not include URL credentials" };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: "convexSite must not include query parameters or hash fragments" };
  }
  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    return { ok: false, error: "convexSite must be a root origin URL (no path)" };
  }

  const host = normalizeHostname(parsed.hostname);
  if (isBlockedProdHost(host)) {
    return {
      ok: false,
      error: `Refusing production host in convexSite ("${PROD_CONVEX_DEPLOYMENT_SLUG}" and hustlelaunch.com are forbidden).`,
    };
  }

  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (isLocal) {
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Local convexSite must use http:// or https://" };
    }
    return { ok: true, url: parsed.origin };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Remote convexSite must use https://" };
  }
  if (parsed.port !== "") {
    return { ok: false, error: "Remote convexSite must use standard HTTPS port 443" };
  }
  if (!/^[a-z0-9-]+\.convex\.site$/.test(host)) {
    return {
      ok: false,
      error: "convexSite must be https://<non-prod-deployment>.convex.site or localhost/127.0.0.1/[::1]",
    };
  }

  const slug = host.slice(0, -".convex.site".length);
  if (slug === PROD_CONVEX_DEPLOYMENT_SLUG) {
    return {
      ok: false,
      error: `Refusing production Convex deployment "${PROD_CONVEX_DEPLOYMENT_SLUG}".`,
    };
  }
  return { ok: true, url: `https://${host}`, deploymentSlug: slug };
}

/**
 * Hard fail-closed validation ensuring test-mode E2E can NEVER hit live Stripe
 * or production Convex (`precise-anteater-354`) or production domains (`mc.hustlelaunch.com`).
 * Never echoes any rejected secret value in error messages.
 */
export function assertSafeTestModeConfig(
  input: SafeTestModeConfigInput,
): SafeTestModeConfigResult {
  const appUrlCheck = normalizeAndValidateAppUrl(input.appUrl);
  if (!appUrlCheck.ok) return appUrlCheck;

  let normalizedDeploymentSlug: string | undefined;
  if (input.deployment !== undefined) {
    const dep = input.deployment.trim();
    if (!dep) {
      return { ok: false, error: "deployment must be non-empty when provided" };
    }
    const lower = dep.toLowerCase();
    if (lower.startsWith("prod:")) {
      return { ok: false, error: "Refusing production Convex deployment prefix (prod:*)." };
    }
    if (lower.includes(PROD_CONVEX_DEPLOYMENT_SLUG)) {
      return {
        ok: false,
        error: `Refusing production Convex deployment "${PROD_CONVEX_DEPLOYMENT_SLUG}".`,
      };
    }
    const match = lower.match(/^(?:(?:dev|preview):)?([a-z0-9-]+)$/);
    if (!match) {
      return {
        ok: false,
        error: "deployment must be a valid non-production Convex slug (e.g. gallant-mosquito-596 or dev:gallant-mosquito-596).",
      };
    }
    normalizedDeploymentSlug = match[1]!;
  }

  let normalizedConvexSite: string | undefined;
  if (input.convexSite !== undefined) {
    const siteCheck = normalizeAndValidateConvexSite(input.convexSite);
    if (!siteCheck.ok) return siteCheck;
    normalizedConvexSite = siteCheck.url;
    if (
      normalizedDeploymentSlug &&
      siteCheck.deploymentSlug &&
      normalizedDeploymentSlug !== siteCheck.deploymentSlug
    ) {
      return {
        ok: false,
        error: `deployment slug "${normalizedDeploymentSlug}" does not match convexSite host "${siteCheck.deploymentSlug}.convex.site".`,
      };
    }
    if (!normalizedDeploymentSlug && siteCheck.deploymentSlug) {
      normalizedDeploymentSlug = siteCheck.deploymentSlug;
    }
  }

  if (input.priceIds) {
    for (const plan of PLAN_ORDER) {
      const pid = input.priceIds[plan]?.trim();
      if (!pid) continue;
      if (PROD_LIVE_PRICE_IDS.has(pid)) {
        return {
          ok: false,
          error: `Refusing canonical production live Stripe Price ID for "${plan}".`,
        };
      }
      if (!/^price_[A-Za-z0-9_]+$/.test(pid)) {
        return { ok: false, error: `Invalid Stripe Price ID format for "${plan}".` };
      }
    }
  }

  if (input.portalConfigurationId !== undefined) {
    const bpc = input.portalConfigurationId.trim();
    if (bpc === PROD_LIVE_PORTAL_CONFIG_ID) {
      return {
        ok: false,
        error: "Refusing production live Stripe Billing Portal configuration ID.",
      };
    }
    if (!/^bpc_[A-Za-z0-9_]+$/.test(bpc)) {
      return { ok: false, error: "Invalid Stripe Billing Portal configuration ID format." };
    }
  }

  if (input.stripeTestSecretKey !== undefined || !input.dryRun) {
    const key = input.stripeTestSecretKey?.trim() ?? "";
    if (!key) {
      return {
        ok: false,
        error: "STRIPE_TEST_SECRET_KEY is required when running without --dry-run.",
      };
    }
    const mode = classifyStripeMode(key);
    if (mode === "live") {
      return {
        ok: false,
        error: "Refusing live-mode Stripe API key. Only Stripe TEST-MODE keys (sk_test_* or rk_test_*) are permitted.",
      };
    }
    if (mode !== "test" || !/^(?:sk|rk)_test_[A-Za-z0-9_-]{16,}$/.test(key)) {
      return {
        ok: false,
        error: "STRIPE_TEST_SECRET_KEY must be a valid Stripe test-mode secret key matching /^(sk|rk)_test_[A-Za-z0-9_-]{16,}$/.",
      };
    }
  }

  if (!input.dryRun && normalizedConvexSite) {
    if (!input.agencyId?.trim()) {
      return {
        ok: false,
        error: "--agency-id (disposable non-prod agency ID) is required when delivering webhooks to --convex-site.",
      };
    }
    if (!input.stripeTestWebhookSecret?.trim()) {
      return {
        ok: false,
        error: "STRIPE_TEST_WEBHOOK_SECRET is required when delivering signed webhooks to --convex-site.",
      };
    }
  }

  return {
    ok: true,
    normalizedConvexSite,
    normalizedAppUrl: appUrlCheck.url,
    normalizedDeploymentSlug,
  };
}

/**
 * Derive canonical Stripe TEST-MODE monthly price specs strictly from `apps/web/convex/lib/plans.ts`.
 */
export function buildExpectedTestPriceSpecs(): readonly ExpectedTestPriceSpec[] {
  return PLAN_ORDER.map((plan) => {
    const entry = PLANS[plan];
    return {
      plan,
      label: entry.label,
      lookupKey: `mcos_e2e_${plan}_monthly_v1`,
      unitAmountCents: entry.priceMonthly * 100,
      currency: "usd" as const,
      interval: "month" as const,
      intervalCount: 1 as const,
      seats: entry.seats,
    };
  });
}

/**
 * Build form-encoded Checkout Session body matching `apps/web/convex/billing.ts:253-274`
 * (including the Stripe mutex: set `customer` and omit `customer_email` when reusing a customer).
 */
export function buildCheckoutSessionFormBody(opts: {
  plan: PlanId;
  priceId: string;
  agencyId: string;
  clerkOrgId: string;
  appUrl: string;
  customerEmail?: string;
  existingCustomerId?: string | null;
  runId?: string;
}): URLSearchParams {
  const base = opts.appUrl.replace(/\/$/, "");
  const body = new URLSearchParams();
  body.set("mode", "subscription");
  body.set(
    "success_url",
    `${base}/app/settings?billing=success&plan=${opts.plan}&session_id={CHECKOUT_SESSION_ID}`,
  );
  body.set("cancel_url", `${base}/app/settings?billing=cancel&plan=${opts.plan}`);
  body.set("line_items[0][price]", opts.priceId);
  body.set("line_items[0][quantity]", "1");
  body.set("client_reference_id", opts.agencyId);
  body.set("metadata[agencyId]", opts.agencyId);
  body.set("metadata[plan]", opts.plan);
  body.set("metadata[clerkOrgId]", opts.clerkOrgId);
  body.set("subscription_data[metadata][agencyId]", opts.agencyId);
  body.set("subscription_data[metadata][plan]", opts.plan);
  if (opts.runId) {
    body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
    body.set(`metadata[${E2E_RUN_ID_KEY}]`, opts.runId);
    body.set(`subscription_data[metadata][${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
    body.set(`subscription_data[metadata][${E2E_RUN_ID_KEY}]`, opts.runId);
  }
  if (opts.customerEmail?.trim()) {
    body.set("customer_email", opts.customerEmail.trim());
  }
  const existingCustomer = opts.existingCustomerId?.trim();
  if (existingCustomer && !existingCustomer.startsWith("cus_mock_")) {
    body.set("customer", existingCustomer);
    body.delete("customer_email");
  }
  return body;
}

/**
 * Produce a real HMAC-SHA256 `Stripe-Signature` header (`t=<sec>,v1=<hex>`).
 */
export async function signStripeWebhookPayload(
  secret: string,
  timestampSec: number,
  rawBody: string,
): Promise<string> {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret) {
    throw new Error("Webhook secret must be non-empty when signing Stripe payloads.");
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(trimmedSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${timestampSec}.${rawBody}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestampSec},v1=${hex}`;
}

export function formatMissingTestKeyMessage(): string {
  return [
    "STRIPE_TEST_SECRET_KEY is not set (refusing to read STRIPE_SECRET_KEY or touch live Stripe).",
    "",
    `Get a Stripe TEST-MODE secret key (sk_test_*) for Hustlelaunch (${HUSTLELAUNCH_STRIPE_ACCOUNT_ID}) at:`,
    `  ${STRIPE_DASHBOARD_TEST_APIKEYS_URL}`,
    "",
    "Then run against a NON-PRODUCTION Convex deployment (never precise-anteater-354):",
    "  STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>' \\",
    "    bun run billing:e2e:test-mode -- --deployment=gallant-mosquito-596",
    "",
    "To also deliver signed webhooks to your non-prod Convex dev site:",
    "  STRIPE_TEST_SECRET_KEY='sk_test_<your-test-key>' \\",
    "  STRIPE_TEST_WEBHOOK_SECRET='whsec_<your-test-webhook-secret>' \\",
    "    bun run billing:e2e:test-mode -- \\",
    "      --deployment=gallant-mosquito-596 \\",
    "      --convex-site=https://gallant-mosquito-596.convex.site \\",
    "      --agency-id=<disposable_dev_agency_id>",
    "",
    "Or run the offline dry-run harness right now (no Stripe key needed):",
    "  bun run billing:e2e:dry-run",
  ].join("\n");
}

export function formatNonProdConvexEnvCommands(
  catalog: StripeTestModeCatalog,
  deploymentSlug?: string,
  appUrl?: string,
): string[] {
  const validated = assertSafeTestModeConfig({
    dryRun: true,
    deployment: deploymentSlug,
    appUrl,
    priceIds: catalog.priceIds,
    portalConfigurationId: catalog.portalConfigurationId,
  });
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  const flag = validated.normalizedDeploymentSlug
    ? ` --deployment-name ${validated.normalizedDeploymentSlug}`
    : "";
  return [
    "# Run from apps/web against your NON-PRODUCTION Convex dev deployment (NEVER pass --prod):",
    `bunx convex env set${flag} STRIPE_SECRET_KEY "$STRIPE_TEST_SECRET_KEY"`,
    `bunx convex env set${flag} STRIPE_WEBHOOK_SECRET "$STRIPE_TEST_WEBHOOK_SECRET"`,
    `bunx convex env set${flag} STRIPE_PRICE_STARTER ${catalog.priceIds.starter}`,
    `bunx convex env set${flag} STRIPE_PRICE_PRO ${catalog.priceIds.pro}`,
    `bunx convex env set${flag} STRIPE_PRICE_ENTERPRISE ${catalog.priceIds.enterprise}`,
    `bunx convex env set${flag} STRIPE_PORTAL_CONFIGURATION_ID ${catalog.portalConfigurationId}`,
    `bunx convex env set${flag} MC_APP_URL ${validated.normalizedAppUrl}`,
  ];
}

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

/**
 * Run the deterministic 13-step offline dry-run harness.
 * Reads ZERO secrets from `process.env` and makes ZERO network calls.
 * Exercises real Web Crypto HMAC verification, strict 2025-03-31.basil+ event shapes,
 * `convex/lib/stripeWebhook.ts`, `convex/lib/plans.ts`, and `src/lib/billing-ui.ts`.
 */
export async function runDryRunBillingE2e(): Promise<DryRunReport> {
  const steps: StepResult[] = [];
  const runStep = async (id: string, name: string, fn: () => Promise<string> | string) => {
    try {
      const detail = await fn();
      steps.push({ id, name, ok: true, detail });
    } catch (err) {
      steps.push({
        id,
        name,
        ok: false,
        detail: redactSecrets(err instanceof Error ? err.message : String(err)),
      });
    }
  };

  // Dynamically assembled fixture strings so secret scanners never flag static literals.
  const fixtureLiveKey = ["sk", "live", "fixture0000000000000000"].join("_");
  const fixtureLiveRk = ["rk", "live", "fixture0000000000000000"].join("_");
  const fixtureTestKey = ["sk", "test", "fixture0000000000000000"].join("_");
  const fixtureWebhookSecret = ["whsec", "dryrun", "fixture", "0000000000"].join("_");
  const fixtureClerkTestKey = ["sk", "test", "clerkfixture00000000"].join("_");

  const testPriceMap: StripePriceMap = {
    starter: "price_test_mcos_starter_99",
    pro: "price_test_mcos_pro_299",
    enterprise: "price_test_mcos_enterprise_699",
  };
  const testPortalConfigId = "bpc_test_mcos_canonical_v1";
  const agencyId = "ag_qa_dryrun_001";
  const clerkOrgId = "org_qaDryRun001";
  const customerId = "cus_qa_dryrun_001";
  const subId1 = "sub_qa_dryrun_001";
  const subId2 = "sub_qa_dryrun_002";
  const baseSec = 1_760_000_000;
  const baseMs = baseSec * 1000;

  // Simulated Convex DB tables for `subscriptions` and `stripeWebhookEvents`.
  const seenEventIds = new Set<string>();
  let dbSub: ExistingSubscriptionLike | null = null;
  const requireDbSub = (): ExistingSubscriptionLike => {
    if (!dbSub) throw new Error("Expected subscription row to exist in dry-run DB");
    return dbSub;
  };

  const applySignedEvent = async (
    event: {
      id: string;
      created: number;
      livemode: boolean;
      type: string;
      data: { object: Record<string, unknown> };
    },
    opts?: { expectLivemodeRejected?: boolean; simulateAgencyMismatch?: boolean },
  ) => {
    const rawBody = JSON.stringify(event);
    const sigHeader = await signStripeWebhookPayload(fixtureWebhookSecret, baseSec, rawBody);
    const sigCheck = await verifyStripeSignature(rawBody, sigHeader, fixtureWebhookSecret, 300, baseSec);
    assertCondition(sigCheck.ok, `Valid HMAC signature failed: ${sigCheck.ok ? "" : sigCheck.error}`);

    // Mirror http.ts livemode enforcement for test keys
    const keyMode = classifyStripeMode(fixtureTestKey);
    assertCondition(keyMode === "test", "Expected test key mode");
    if (event.livemode !== false) {
      if (opts?.expectLivemodeRejected) {
        return { kind: "livemode_mismatch" as const };
      }
      throw new Error("Unexpected livemode !== false in dry-run event");
    }

    if (seenEventIds.has(event.id)) {
      return { kind: "duplicate" as const };
    }

    const normalized = normalizeStripeEvent(event, testPriceMap, baseMs);
    const dispatchable = shouldDispatchStripeEvent(normalized);
    if (!dispatchable) {
      return { kind: "not_dispatched" as const, normalized };
    }

    if (opts?.simulateAgencyMismatch && dbSub && normalized.agencyId && normalized.agencyId !== dbSub.agencyId) {
      return { kind: "agency_mismatch" as const };
    }

    if (!dbSub && !normalized.agencyId) {
      return { kind: "subscription_not_found" as const, retryableStatus: 500 as const };
    }

    const transition = computeSubscriptionTransition(dbSub, normalized, baseMs);
    if (transition.action === "insert") {
      dbSub = {
        agencyId,
        ...transition.doc,
      };
      seenEventIds.add(event.id);
    } else if (transition.action === "patch" && dbSub) {
      dbSub = {
        ...dbSub,
        ...transition.patch,
      };
      seenEventIds.add(event.id);
    } else if (transition.action === "noop" && transition.recordIdempotency) {
      seenEventIds.add(event.id);
    }
    return { kind: "transition" as const, normalized, transition };
  };

  // Step 1: Safety guards, price SSOT parity, signature & livemode negative assertions
  await runStep("01-guards", "Safety guards, SSOT $99/$299/$699 parity, and negative HMAC/livemode checks", async () => {
    const specs = buildExpectedTestPriceSpecs();
    assertCondition(
      specs.map((s) => `${s.plan}:${s.unitAmountCents}:${s.seats}`).join(",") ===
        "starter:9900:3,pro:29900:15,enterprise:69900:100",
      "Canonical SSOT plan specs mismatch",
    );
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureLiveKey }).ok, "Live sk_live key must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureLiveRk }).ok, "Live rk_live key must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, deployment: PROD_CONVEX_DEPLOYMENT_SLUG }).ok, "Prod deployment slug must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, deployment: "prod:any-deployment" }).ok, "prod:* prefix must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, convexSite: `https://${PROD_CONVEX_DEPLOYMENT_SLUG}.convex.site.`, agencyId, stripeTestWebhookSecret: fixtureWebhookSecret }).ok, "Trailing-dot prod convex.site must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, convexSite: "https://mc.hustlelaunch.com", agencyId, stripeTestWebhookSecret: fixtureWebhookSecret }).ok, "mc.hustlelaunch.com must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, priceIds: { starter: "price_1UjrK2DQtisrXovAx52LkIyr" } }).ok, "Prod live price ID must be rejected");
    assertCondition(!assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, portalConfigurationId: PROD_LIVE_PORTAL_CONFIG_ID }).ok, "Prod portal config ID must be rejected");
    assertCondition(assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: fixtureTestKey, deployment: "dev:gallant-mosquito-596", convexSite: "https://gallant-mosquito-596.convex.site", agencyId, stripeTestWebhookSecret: fixtureWebhookSecret }).ok, "Valid dev Convex test config must be accepted");

    // Tampered & expired webhook signatures must fail
    const probeBody = JSON.stringify({ id: "evt_bad", livemode: false, type: "customer.subscription.updated" });
    const sig = await signStripeWebhookPayload(fixtureWebhookSecret, baseSec, probeBody);
    assertCondition(!(await verifyStripeSignature(`${probeBody} `, sig, fixtureWebhookSecret, 300, baseSec)).ok, "Tampered body must fail HMAC");
    assertCondition(!(await verifyStripeSignature(probeBody, sig, fixtureWebhookSecret, 300, baseSec + 301)).ok, "Expired timestamp (>300s) must fail HMAC");

    // livemode: true event must be rejected in test mode
    const liveEventRes = await applySignedEvent(
      { id: "evt_live_reject", created: baseSec, livemode: true, type: "checkout.session.completed", data: { object: {} } },
      { expectLivemodeRejected: true },
    );
    assertCondition(liveEventRes.kind === "livemode_mismatch", "livemode:true event must be rejected");
    assertCondition(isLiveAppUrlSafe("test", DEFAULT_TEST_APP_URL).ok, "Test mode allows localhost app URL");
    assertCondition(!isLiveAppUrlSafe("live", DEFAULT_TEST_APP_URL).ok, "Live mode blocks localhost app URL");
    return "All prod/live guards, HMAC tamper/expiry checks, and $99/$299/$699 SSOT assertions passed";
  });

  // Step 2: Checkout Session contract + leftover mock-isolation check
  await runStep("02-checkout-contract", "Checkout form contract, redirect URL allowlist, and mock-sub isolation", () => {
    const body = buildCheckoutSessionFormBody({
      plan: "starter",
      priceId: testPriceMap.starter!,
      agencyId,
      clerkOrgId,
      appUrl: DEFAULT_TEST_APP_URL,
      customerEmail: "owner@example.test",
    });
    assertCondition(body.get("mode") === "subscription", "Checkout mode must be subscription");
    assertCondition(body.get("line_items[0][price]") === testPriceMap.starter, "Starter price ID mismatch");
    assertCondition(body.get("client_reference_id") === agencyId, "client_reference_id mismatch");
    assertCondition(body.get("subscription_data[metadata][agencyId]") === agencyId, "subscription_data agencyId mismatch");
    assertCondition(body.get("customer_email") === "owner@example.test" && body.get("customer") === null, "Initial checkout should set customer_email without customer");

    const redirect = extractBillingRedirectUrl(
      { ok: true, url: "https://checkout.stripe.com/c/pay/cs_test_dryrun_001" },
      "fallback",
    );
    assertCondition(redirect.ok, "Stripe checkout redirect URL must pass allowlist");

    // Leftover sub_mock_* must cap seats at 3 when Stripe is configured and transition cleanly
    const mockSub: ExistingSubscriptionLike = {
      agencyId,
      stripeCustomerId: `cus_mock_${agencyId}`,
      stripeSubscriptionId: "sub_mock_legacy_1",
      plan: "enterprise",
      status: "active",
      currentPeriodEnd: baseMs + 10 * 864e5,
    };
    assertCondition(computeAuthoritativeSeats(mockSub, true) === DEFAULT_FREE_SEATS, "Leftover sub_mock_* must cap to 3 seats when Stripe is configured");
    dbSub = mockSub;
    return "Checkout form body, redirect allowlist, and sub_mock_* isolation verified";
  });

  // Step 3: checkout.session.completed (Starter $99, provisional replaces mock)
  await runStep("03-checkout-completed", "checkout.session.completed (Starter $99 -> active, 3 seats, replaces mock)", async () => {
    const res = await applySignedEvent({
      id: "evt_test_01_checkout",
      created: baseSec + 10,
      livemode: false,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_dryrun_001",
          mode: "subscription",
          payment_status: "paid",
          client_reference_id: agencyId,
          customer: customerId,
          subscription: subId1,
          metadata: { agencyId, plan: "starter", clerkOrgId },
        },
      },
    });
    assertCondition(res.kind === "transition" && res.transition.action === "patch", "Expected patch replacing sub_mock_*");
    const sub = requireDbSub();
    assertCondition(sub.stripeSubscriptionId === subId1 && sub.plan === "starter" && sub.status === "active", "Expected active Starter sub");
    assertCondition(sub.lastStripeEventCreated === undefined, "Provisional checkout must leave lastStripeEventCreated undefined");
    assertCondition(computeAuthoritativeSeats(sub, true) === 3, "Starter active seats must be 3");
    return `Transitioned sub_mock_* -> ${subId1} (starter/active, 3 seats)`;
  });

  // Step 4: customer.subscription.created (strict 2025-03-31.basil) + 3-way idempotency/ordering
  const periodEnd1Sec = baseSec + 30 * 86400;
  await runStep("04-sub-created-idempotency", "customer.subscription.created (basil) + duplicate / already_synced / stale guards", async () => {
    const createdRes = await applySignedEvent({
      id: "evt_test_02_sub_created",
      created: baseSec + 12,
      livemode: false,
      type: "customer.subscription.created",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { agencyId, plan: "starter" },
          items: {
            data: [{ price: { id: testPriceMap.starter }, current_period_end: periodEnd1Sec }],
          },
        },
      },
    });
    assertCondition(createdRes.kind === "transition" && createdRes.transition.action === "patch", "Expected subscription.created patch");
    assertCondition(dbSub?.currentPeriodEnd === periodEnd1Sec * 1000, "Basil items.data[0].current_period_end must sync");
    assertCondition(dbSub?.lastStripeEventCreated === baseSec + 12, "lastStripeEventCreated must advance");

    // (a) Exact same event.id replay -> duplicate
    const dupRes = await applySignedEvent({
      id: "evt_test_01_checkout",
      created: baseSec + 10,
      livemode: false,
      type: "checkout.session.completed",
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          client_reference_id: agencyId,
          customer: customerId,
          subscription: subId1,
          metadata: { agencyId, plan: "starter" },
        },
      },
    });
    assertCondition(dupRes.kind === "duplicate", "Same event.id must short-circuit as duplicate");

    // (b) Distinct event.id with eventCreated >= lastStripeEventCreated -> already_synced
    const alreadySyncedRes = await applySignedEvent({
      id: "evt_test_02b_checkout_late",
      created: baseSec + 12,
      livemode: false,
      type: "checkout.session.completed",
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          client_reference_id: agencyId,
          customer: customerId,
          subscription: subId1,
          metadata: { agencyId, plan: "starter" },
        },
      },
    });
    assertCondition(
      alreadySyncedRes.kind === "transition" &&
        alreadySyncedRes.transition.action === "noop" &&
        alreadySyncedRes.transition.reason === "already_synced",
      "Same-second checkout after sub.created must return already_synced",
    );

    // (c) Older eventCreated < lastStripeEventCreated -> stale
    const staleRes = await applySignedEvent({
      id: "evt_test_02c_stale",
      created: baseSec + 11,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "past_due",
          items: { data: [{ price: { id: testPriceMap.starter }, current_period_end: periodEnd1Sec }] },
        },
      },
    });
    assertCondition(
      staleRes.kind === "transition" &&
        staleRes.transition.action === "noop" &&
        staleRes.transition.reason === "stale",
      "Older eventCreated must return stale",
    );
    return "Basil current_period_end synced; duplicate, already_synced, and stale guards all verified";
  });

  // Step 5: Billing Portal session contract & duplicate-Checkout prevention
  await runStep("05-portal-session", "Billing Portal session body, live fail-closed check, and duplicate-Checkout gate", () => {
    const testPortal = buildStripePortalSessionBody({
      customerId,
      returnUrl: `${DEFAULT_TEST_APP_URL}/app/settings`,
      mode: "test",
      env: { STRIPE_PORTAL_CONFIGURATION_ID: testPortalConfigId },
    });
    assertCondition(testPortal.ok && testPortal.body.get("configuration") === testPortalConfigId, "Test portal body must include pinned bpc_*");
    assertCondition(
      !buildStripePortalSessionBody({
        customerId,
        returnUrl: "https://mc.hustlelaunch.com/app/settings",
        mode: "live",
        env: {},
      }).ok,
      "Live portal without STRIPE_PORTAL_CONFIGURATION_ID must fail closed",
    );
    assertCondition(
      !buildStripePortalSessionBody({
        customerId,
        returnUrl: `${DEFAULT_TEST_APP_URL}/app/settings`,
        mode: "test",
        env: { STRIPE_PORTAL_CONFIGURATION_ID: "bad_portal_cfg" },
      }).ok,
      "Malformed STRIPE_PORTAL_CONFIGURATION_ID must fail closed",
    );
    assertCondition(
      extractBillingRedirectUrl({ ok: true, url: "https://billing.stripe.com/p/session/test_dryrun_001" }, "fallback").ok,
      "Stripe Billing Portal URL must pass allowlist",
    );
    assertCondition(hasActiveRealStripeSubscription(dbSub), "Active sub must block duplicate Checkout");
    assertCondition(resolvePlanCardMode(dbSub, false) === "portal", "Active sub plan card mode must route to portal");
    return "Portal body pinning, live fail-closed check, redirect allowlist, and duplicate-Checkout gate verified";
  });

  // Step 6: Portal upgrade Starter -> Agency Pro (stale metadata ignored) + Clerk seat sync bounds + unknown price guard
  await runStep("06-portal-upgrade-pro", "Billing Portal upgrade Starter -> Agency Pro (15 seats, ignores stale metadata)", async () => {
    const res = await applySignedEvent({
      id: "evt_test_03_upgrade_pro",
      created: baseSec + 20,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { agencyId, plan: "starter" }, // stale Checkout metadata on purpose
          items: {
            data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd1Sec }],
          },
        },
      },
    });
    assertCondition(res.kind === "transition" && res.transition.action === "patch", "Expected Pro upgrade patch");
    assertCondition(dbSub?.plan === "pro" && computeAuthoritativeSeats(dbSub, true) === 15, "Plan must upgrade to pro (15 seats)");

    // Unknown price_id on subscription.updated must never revert to stale Checkout metadata
    const unknownNormalized = normalizeStripeEvent(
      {
        type: "customer.subscription.updated",
        created: baseSec + 21,
        data: {
          object: {
            id: subId1,
            customer: customerId,
            status: "active",
            metadata: { agencyId, plan: "starter" },
            items: { data: [{ price: { id: "price_test_unmapped_999" }, current_period_end: periodEnd1Sec }] },
          },
        },
      },
      testPriceMap,
    );
    assertCondition(unknownNormalized.plan === undefined, "Unmapped price_id must yield undefined plan, never stale metadata");

    // Clerk seat sync request validation (3 / 15 / 100 valid; 0 unlimited sentinel rejected)
    for (const seats of [3, 15, 100]) {
      const req = buildClerkOrgSeatLimitRequest({
        clerkOrgId,
        maxAllowedMemberships: seats,
        secretKey: fixtureClerkTestKey,
        issuerDomain: "https://famous-salmon-94.clerk.accounts.dev",
      });
      assertCondition(req.ok && JSON.parse(req.body).max_allowed_memberships === seats, `Clerk seat sync request failed for ${seats}`);
    }
    const zeroReq = buildClerkOrgSeatLimitRequest({
      clerkOrgId,
      maxAllowedMemberships: 0,
      secretKey: fixtureClerkTestKey,
      issuerDomain: "https://famous-salmon-94.clerk.accounts.dev",
    });
    assertCondition(!zeroReq.ok && !zeroReq.skipped, "Clerk seat sync must reject 0 unlimited sentinel");
    return "Starter -> Pro (15 seats) synced despite stale metadata; unknown price and Clerk 0-sentinel guards verified";
  });

  // Step 7: Mid-cycle upgrade proration invoice.paid (strict 2025-03-31.basil shape)
  await runStep("07-proration-invoice-paid", "Mid-cycle upgrade proration invoice.paid (strict basil shape)", async () => {
    const res = await applySignedEvent({
      id: "evt_test_04_proration_paid",
      created: baseSec + 25,
      livemode: false,
      type: "invoice.paid",
      data: {
        object: {
          customer: customerId,
          billing_reason: "subscription_update",
          amount_paid: 20000,
          total: 20000,
          parent: {
            subscription_details: {
              subscription: subId1,
              metadata: { agencyId, plan: "starter" },
            },
          },
          lines: {
            data: [
              {
                amount: -9900,
                parent: { subscription_item_details: { proration: true } },
                pricing: { price_details: { price: testPriceMap.starter } },
                period: { end: periodEnd1Sec },
              },
              {
                amount: 29900,
                parent: { subscription_item_details: { proration: true } },
                pricing: { price_details: { price: testPriceMap.pro } },
                period: { end: periodEnd1Sec },
              },
            ],
          },
        },
      },
    });
    assertCondition(res.kind === "transition" && res.transition.action === "patch", "Expected proration invoice patch");
    assertCondition(dbSub?.plan === "pro" && dbSub?.status === "active", "Proration invoice must keep pro/active");
    return "Basil proration invoice selected positive Pro line (+29900) over negative Starter credit (-9900)";
  });

  // Step 8: Portal upgrade Agency Pro -> Enterprise (100 seats)
  await runStep("08-portal-upgrade-enterprise", "Billing Portal upgrade Agency Pro -> Enterprise (100 seats)", async () => {
    const res = await applySignedEvent({
      id: "evt_test_05_upgrade_ent",
      created: baseSec + 30,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { agencyId, plan: "starter" },
          items: {
            data: [{ price: { id: testPriceMap.enterprise }, current_period_end: periodEnd1Sec }],
          },
        },
      },
    });
    assertCondition(res.kind === "transition" && res.transition.action === "patch", "Expected Enterprise upgrade patch");
    assertCondition(dbSub?.plan === "enterprise" && computeAuthoritativeSeats(dbSub, true) === 100, "Enterprise active seats must be 100");
    return "Pro -> Enterprise (100 seats) synced";
  });

  // Step 9: Mid-cycle downgrade Enterprise -> Agency Pro + $0/negative-credit invoice + Clerk 422 drift
  await runStep("09-downgrade-credit-422", "Portal downgrade Enterprise -> Pro (15 seats), $0/credit invoices, & Clerk 422 drift", async () => {
    const res = await applySignedEvent({
      id: "evt_test_06_downgrade_pro",
      created: baseSec + 40,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { agencyId, plan: "starter" },
          items: {
            data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd1Sec }],
          },
        },
      },
    });
    assertCondition(res.kind === "transition" && res.transition.action === "patch", "Expected downgrade patch");
    assertCondition(dbSub?.plan === "pro" && computeAuthoritativeSeats(dbSub, true) === 15, "Downgrade must drop seats 100 -> 15");

    // $0 / negative-total downgrade credit invoice (basil) must yield status: undefined (never flips past_due/trialing)
    const zeroCreditEvent = {
      id: "evt_test_06b_downgrade_zero_invoice",
      created: baseSec + 41,
      livemode: false,
      type: "invoice.paid",
      data: {
        object: {
          customer: customerId,
          billing_reason: "subscription_update",
          amount_paid: 0,
          total: -40000,
          parent: { subscription_details: { subscription: subId1, metadata: { agencyId } } },
          lines: {
            data: [
              {
                amount: -69900,
                parent: { subscription_item_details: { proration: true } },
                pricing: { price_details: { price: testPriceMap.enterprise } },
                period: { end: periodEnd1Sec },
              },
              {
                amount: 29900,
                parent: { subscription_item_details: { proration: true } },
                pricing: { price_details: { price: testPriceMap.pro } },
                period: { end: periodEnd1Sec },
              },
            ],
          },
        },
      },
    };
    const zeroNorm = normalizeStripeEvent(zeroCreditEvent, testPriceMap);
    assertCondition(zeroNorm.status === undefined && zeroNorm.plan === "pro", "$0/negative-total downgrade invoice must set status=undefined and plan=pro");
    // Verify it does NOT flip a past_due or trialing subscription to active
    const pastDueGuard = computeSubscriptionTransition({ ...dbSub!, status: "past_due" }, zeroNorm, baseMs);
    assertCondition(pastDueGuard.action === "patch" && pastDueGuard.effectiveStatus === "past_due", "$0 credit invoice must never flip past_due to active");
    const trialingGuard = computeSubscriptionTransition({ ...dbSub!, status: "trialing" }, zeroNorm, baseMs);
    assertCondition(trialingGuard.action === "patch" && trialingGuard.effectiveStatus === "trialing", "$0 credit invoice must never flip trialing to active");
    await applySignedEvent(zeroCreditEvent);
    assertCondition(dbSub?.plan === "pro" && dbSub?.status === "active", "Active downgraded Pro sub preserved after $0 credit invoice");

    // Pure negative-credit-only invoice must not dispatch or overwrite tier
    const negOnlyRes = await applySignedEvent({
      id: "evt_test_06c_neg_only",
      created: baseSec + 42,
      livemode: false,
      type: "invoice.paid",
      data: {
        object: {
          customer: customerId,
          amount_paid: 0,
          total: -10000,
          parent: { subscription_details: { subscription: subId1, metadata: { agencyId } } },
          lines: {
            data: [
              {
                amount: -10000,
                parent: { subscription_item_details: { proration: true } },
                pricing: { price_details: { price: testPriceMap.enterprise } },
                period: { end: periodEnd1Sec },
              },
            ],
          },
        },
      },
    });
    assertCondition(
      negOnlyRes.kind === "not_dispatched" &&
        negOnlyRes.normalized.plan === undefined &&
        negOnlyRes.normalized.currentPeriodEnd === undefined,
      "Pure negative-credit invoice must be non-dispatchable",
    );

    // Clerk 422 downgrade block + seat drift (including 0 unlimited sentinel)
    assertCondition(
      classifyClerkSeatSyncResponse({ status: 422, attempt: 0 }).outcome === "blocked_422",
      "Clerk 422 must classify as blocked_422",
    );
    assertCondition(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { ...dbSub!, seatLimit: 15, clerkSyncedSeats: 100 },
        clerkMaxSeats: 100,
      }),
      "Downgrade 422 drift (100 vs 15) must be flagged",
    );
    assertCondition(
      hasSeatSyncDrift({
        billingLoaded: true,
        showDevMock: false,
        billing: { ...dbSub!, seatLimit: 15, clerkSyncedSeats: 15 },
        clerkMaxSeats: 0,
      }),
      "Clerk 0 unlimited sentinel must be flagged as drift",
    );
    return "Enterprise -> Pro downgrade (15 seats), $0/negative credit invoices, and Clerk 422/0-sentinel drift verified";
  });

  // Step 10: Payment failure & recovery + subscription_not_found (500) + agency_mismatch
  const periodEnd2Sec = baseSec + 60 * 86400;
  await runStep("10-payment-failure-recovery", "invoice.payment_failed (basil) -> past_due (3 seats) -> invoice.paid recovery + error contracts", async () => {
    const failedRes = await applySignedEvent({
      id: "evt_test_07_pay_failed",
      created: baseSec + 50,
      livemode: false,
      type: "invoice.payment_failed",
      data: {
        object: {
          customer: customerId,
          parent: { subscription_details: { subscription: subId1, metadata: { agencyId } } },
          lines: {
            data: [{ pricing: { price_details: { price: testPriceMap.pro } } }],
          },
        },
      },
    });
    assertCondition(failedRes.kind === "transition" && failedRes.transition.action === "patch", "Expected past_due patch");
    assertCondition(dbSub?.status === "past_due", "Expected status=past_due");
    assertCondition(dbSub?.currentPeriodEnd === periodEnd1Sec * 1000, "payment_failed must preserve existing currentPeriodEnd");
    assertCondition(computeAuthoritativeSeats(dbSub, true) === DEFAULT_FREE_SEATS, "past_due must drop seats to 3");
    assertCondition(hasActiveRealStripeSubscription(dbSub), "past_due must keep duplicate-Checkout blocked");
    assertCondition(resolvePlanCardMode(dbSub, false) === "portal", "past_due must route UI to Billing Portal recovery");

    // Cross-agency mismatch guard
    const mismatchRes = await applySignedEvent(
      {
        id: "evt_test_07b_mismatch",
        created: baseSec + 51,
        livemode: false,
        type: "customer.subscription.updated",
        data: {
          object: {
            id: subId1,
            customer: customerId,
            status: "active",
            metadata: { agencyId: "ag_other_tenant_999" },
            items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd1Sec }] },
          },
        },
      },
      { simulateAgencyMismatch: true },
    );
    assertCondition(mismatchRes.kind === "agency_mismatch", "Cross-agency mismatch must be rejected");

    // Recovery via renewal invoice.paid (strict basil)
    const recoverRes = await applySignedEvent({
      id: "evt_test_08_pay_recovered",
      created: baseSec + 55,
      livemode: false,
      type: "invoice.paid",
      data: {
        object: {
          customer: customerId,
          billing_reason: "subscription_cycle",
          amount_paid: 29900,
          total: 29900,
          parent: { subscription_details: { subscription: subId1, metadata: { agencyId } } },
          lines: {
            data: [{ amount: 29900, pricing: { price_details: { price: testPriceMap.pro } }, period: { end: periodEnd2Sec } }],
          },
        },
      },
    });
    assertCondition(recoverRes.kind === "transition" && recoverRes.transition.action === "patch", "Expected recovery patch");
    const recoveredSub = requireDbSub();
    assertCondition(
      recoveredSub.status === "active" && recoveredSub.currentPeriodEnd === periodEnd2Sec * 1000 && computeAuthoritativeSeats(recoveredSub, true) === 15,
      "invoice.paid must recover active status, advance periodEnd, and restore 15 seats",
    );

    // Out-of-order invoice without agencyId or existing sub -> retryable HTTP 500 contract
    const orphanNorm = normalizeStripeEvent(
      {
        type: "invoice.paid",
        created: baseSec + 56,
        data: {
          object: {
            customer: "cus_unknown",
            amount_paid: 9900,
            total: 9900,
            parent: { subscription_details: { subscription: "sub_unknown_yet" } },
            lines: { data: [{ amount: 9900, pricing: { price_details: { price: testPriceMap.starter } }, period: { end: periodEnd2Sec } }] },
          },
        },
      },
      testPriceMap,
    );
    assertCondition(shouldDispatchStripeEvent(orphanNorm) && !orphanNorm.agencyId, "Orphan invoice must dispatch and trigger retryable subscription_not_found (HTTP 500)");
    return "past_due (3 seats, Portal recovery) -> active (15 seats) + agency_mismatch & retryable 500 verified";
  });

  // Step 11: Billing Portal scheduled cancel (both 2025+ cancel_at & cancel_at_period_end) + resume
  await runStep("11-scheduled-cancel-resume", "Billing Portal scheduled cancel (2025+ cancel_at & cancel_at_period_end) -> resume", async () => {
    // 2025+ Billing Portal shape: cancel_at_period_end: false with future cancel_at timestamp
    await applySignedEvent({
      id: "evt_test_09a_cancel_at",
      created: baseSec + 60,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          cancel_at: periodEnd2Sec,
          items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    const sub = requireDbSub();
    assertCondition(sub.status === "active" && sub.cancelAtPeriodEnd === true, "2025+ cancel_at must set cancelAtPeriodEnd=true");
    assertCondition(computeAuthoritativeSeats(sub, true) === 15, "Scheduled cancel retains paid seats until period end");
    assertCondition(resolveCancellationPath(sub, false) === "portal_scheduled", "UI cancel path must be portal_scheduled");
    assertCondition(formatPeriodLabel({ status: sub.status, cancelAtPeriodEnd: true, currentPeriodEnd: sub.currentPeriodEnd }).includes("cancels"), "Period label must indicate cancels");

    // Classic cancel_at_period_end: true
    await applySignedEvent({
      id: "evt_test_09b_cancel_period_end",
      created: baseSec + 61,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: true,
          cancel_at: null,
          items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    assertCondition(dbSub?.cancelAtPeriodEnd === true, "cancel_at_period_end=true must preserve scheduled cancel");

    // Resume in Billing Portal (cancel_at_period_end: false, cancel_at: null)
    await applySignedEvent({
      id: "evt_test_10_resume",
      created: baseSec + 65,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          cancel_at: null,
          items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    const resumedSub = requireDbSub();
    assertCondition(resumedSub.cancelAtPeriodEnd === false && resumedSub.status === "active", "Portal resume must clear cancelAtPeriodEnd");
    assertCondition(resolveCancellationPath(resumedSub, false) === "portal", "UI cancel path must return to portal");
    return "2025+ cancel_at, cancel_at_period_end, seat retention, UI portal_scheduled, and Portal resume verified";
  });

  // Step 12: Terminal customer.subscription.deleted + terminal_canceled + isSameSubTerminalDelete
  await runStep("12-terminal-delete", "customer.subscription.deleted -> canceled (3 seats) + terminal_canceled & out-of-order delete", async () => {
    await applySignedEvent({
      id: "evt_test_11_deleted",
      created: baseSec + 70,
      livemode: false,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "canceled",
          cancel_at_period_end: true,
          items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    assertCondition(dbSub?.status === "canceled" && dbSub?.cancelAtPeriodEnd === false, "Deleted sub must be canceled with cancelAtPeriodEnd=false");
    assertCondition(computeAuthoritativeSeats(dbSub, true) === DEFAULT_FREE_SEATS, "Canceled sub must drop seats to 3");
    assertCondition(!hasActiveRealStripeSubscription(dbSub), "Canceled sub must re-enable Checkout");
    assertCondition(resolvePlanCardMode(dbSub, false) === "checkout", "UI plan card mode must return to checkout");

    // Late update with eventCreated >= deleted.eventCreated must hit terminal_canceled (NOT stale)
    const lateUpdate = await applySignedEvent({
      id: "evt_test_11b_late_update",
      created: baseSec + 75,
      livemode: false,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "active",
          items: { data: [{ price: { id: testPriceMap.enterprise }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    assertCondition(
      lateUpdate.kind === "transition" &&
        lateUpdate.transition.action === "noop" &&
        lateUpdate.transition.reason === "terminal_canceled",
      "Post-delete update with newer timestamp must hit terminal_canceled",
    );

    // Out-of-order same-sub delete with older eventCreated must still cancel an active sub
    const outOfOrderDelete = computeSubscriptionTransition(
      { ...dbSub!, status: "active", lastStripeEventCreated: baseSec + 80 },
      {
        type: "customer.subscription.deleted",
        eventCreated: baseSec + 79,
        stripeSubscriptionId: subId1,
        status: "canceled",
        cancelAtPeriodEnd: false,
      },
      baseMs,
    );
    assertCondition(
      outOfOrderDelete.action === "patch" && outOfOrderDelete.effectiveStatus === "canceled",
      "isSameSubTerminalDelete must allow older-timestamp delete on same active sub",
    );
    return "Terminal canceled (3 seats, Checkout re-enabled), terminal_canceled guard, and out-of-order delete verified";
  });

  // Step 13: Re-subscribe after cancel (customer vs customer_email mutex + stale_subscription guard)
  await runStep("13-resubscribe", "Re-subscribe Checkout customer mutex + new sub_2 activation + stale_subscription isolation", async () => {
    const resubBody = buildCheckoutSessionFormBody({
      plan: "starter",
      priceId: testPriceMap.starter!,
      agencyId,
      clerkOrgId,
      appUrl: DEFAULT_TEST_APP_URL,
      customerEmail: "owner@example.test",
      existingCustomerId: customerId,
    });
    assertCondition(resubBody.get("customer") === customerId, "Re-subscribe Checkout must reuse existing customer");
    assertCondition(resubBody.get("customer_email") === null, "Re-subscribe Checkout must omit customer_email when customer is set");

    const resubCheckout = await applySignedEvent({
      id: "evt_test_12_resub_checkout",
      created: baseSec + 90,
      livemode: false,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_dryrun_002",
          mode: "subscription",
          payment_status: "paid",
          client_reference_id: agencyId,
          customer: customerId,
          subscription: subId2,
          metadata: { agencyId, plan: "starter", clerkOrgId },
        },
      },
    });
    assertCondition(resubCheckout.kind === "transition" && resubCheckout.transition.action === "patch", "Re-subscribe checkout must replace canceled sub_1");
    assertCondition(dbSub?.stripeSubscriptionId === subId2 && dbSub?.lastStripeEventCreated === baseSec + 70, "Provisional re-subscribe must preserve prior high-water timestamp");

    const periodEnd3Sec = baseSec + 90 * 86400;
    await applySignedEvent({
      id: "evt_test_13_resub_created",
      created: baseSec + 92,
      livemode: false,
      type: "customer.subscription.created",
      data: {
        object: {
          id: subId2,
          customer: customerId,
          status: "active",
          cancel_at_period_end: false,
          metadata: { agencyId, plan: "starter" },
          items: { data: [{ price: { id: testPriceMap.starter }, current_period_end: periodEnd3Sec }] },
        },
      },
    });
    const resubSub = requireDbSub();
    assertCondition(resubSub.stripeSubscriptionId === subId2 && resubSub.status === "active" && resubSub.plan === "starter", "Re-subscribed Starter sub_2 must be active");
    assertCondition(resolvePlanSeats(resubSub.plan, resubSub.status) === 3, "Starter seats must be 3");

    // Delayed event for old sub_1 with eventCreated >= lastStripeEventCreated must hit stale_subscription (NOT stale)
    const delayedOldSub = await applySignedEvent({
      id: "evt_test_14_delayed_old_sub",
      created: baseSec + 95,
      livemode: false,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: subId1,
          customer: customerId,
          status: "canceled",
          metadata: { agencyId },
          items: { data: [{ price: { id: testPriceMap.pro }, current_period_end: periodEnd2Sec }] },
        },
      },
    });
    assertCondition(
      delayedOldSub.kind === "transition" &&
        delayedOldSub.transition.action === "noop" &&
        delayedOldSub.transition.reason === "stale_subscription",
      "Delayed old sub_1 event with newer timestamp must return stale_subscription",
    );
    assertCondition(dbSub?.stripeSubscriptionId === subId2 && dbSub?.status === "active", "Active sub_2 must remain untouched");
    return `Re-subscribe mutex, ${subId2} activation, and stale_subscription guard verified`;
  });

  const passed = steps.filter((s) => s.ok).length;
  const failed = steps.length - passed;
  return { ok: failed === 0, steps, passed, failed };
}

// ============================================================================
// Real Stripe TEST-MODE API Engine (injectable fetchImpl for 100% unit testing)
// ============================================================================

type StripeJsonRecord = Record<string, unknown>;

function assertTestLivemode(
  obj: unknown,
  context: string,
  opts?: { requireTopLevel?: boolean },
): void {
  if (!obj || typeof obj !== "object") {
    if (opts?.requireTopLevel) {
      throw new Error(`ABORT: Stripe ${context} response missing object with livemode=false.`);
    }
    return;
  }
  const top = obj as StripeJsonRecord;
  if (opts?.requireTopLevel && top.livemode !== false) {
    throw new Error(
      `ABORT: Stripe ${context} returned livemode=${String(top.livemode)} (expected false).`,
    );
  }

  const visited = new WeakSet<object>();
  const walk = (node: unknown, path: string): void => {
    if (!node || typeof node !== "object") return;
    if (visited.has(node as object)) return;
    visited.add(node as object);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`);
      }
      return;
    }

    const rec = node as StripeJsonRecord;
    if ("livemode" in rec && rec.livemode !== false) {
      throw new Error(
        `ABORT: Stripe ${context}${path ? ` (${path})` : ""} returned livemode=${String(rec.livemode)} (expected false).`,
      );
    }
    for (const [k, v] of Object.entries(rec)) {
      if (v && typeof v === "object") {
        walk(v, path ? `${path}.${k}` : k);
      }
    }
  };

  walk(obj, "");
}

function combineAbortSignals(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  return AbortSignal.any([timeoutSignal, externalSignal]);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultRunId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${Date.now().toString(36)}-${hex}`;
}

export type StripeTestApiClient = {
  request: <T extends StripeJsonRecord = StripeJsonRecord>(opts: {
    method: "GET" | "POST" | "DELETE";
    path: string;
    body?: URLSearchParams;
    idempotencyKey?: string;
    allowStatuses?: readonly number[];
    requireLivemodeFalse?: boolean;
    signal?: AbortSignal;
    context: string;
  }) => Promise<{ status: number; data: T }>;
  paginate: <T extends StripeJsonRecord = StripeJsonRecord>(opts: {
    path: string;
    context: string;
    maxPages?: number;
    signal?: AbortSignal;
  }) => Promise<T[]>;
};

export function createStripeTestApiClient(opts: {
  secretKey: string;
  extraSecrets?: readonly (string | null | undefined)[];
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  requestTimeoutMs?: number;
}): StripeTestApiClient {
  const key = opts.secretKey.trim();
  const modeCheck = assertSafeTestModeConfig({ dryRun: false, stripeTestSecretKey: key });
  if (!modeCheck.ok) {
    throw new Error(modeCheck.error);
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const timeoutMs = opts.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const secretsToScrub = [key, ...(opts.extraSecrets ?? [])];
  const isRestrictedKey = key.startsWith("rk_test_");

  const request: StripeTestApiClient["request"] = async ({
    method,
    path,
    body,
    idempotencyKey,
    allowStatuses,
    requireLivemodeFalse = true,
    signal,
    context,
  }) => {
    const url = `${STRIPE_API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
    const maxAttempts = 3;
    const isIdempotentMethod = method === "GET" || method === "DELETE" || Boolean(idempotencyKey);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal?.aborted) {
        throw new Error(`Stripe ${context} aborted`);
      }
      const headers: Record<string, string> = {
        Authorization: `Bearer ${key}`,
      };
      if (body) {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
      }
      if (idempotencyKey && method === "POST") {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      let res: Response;
      let text: string;
      try {
        res = await fetchImpl(url, {
          method,
          redirect: "error",
          headers,
          body: body ? body.toString() : undefined,
          signal: combineAbortSignals(timeoutMs, signal),
        });
        text = await res.text();
      } catch (err) {
        if (signal?.aborted) {
          throw new Error(`Stripe ${context} aborted`);
        }
        if (isIdempotentMethod && attempt < maxAttempts) {
          await sleep(250 * 2 ** (attempt - 1));
          continue;
        }
        throw new Error(`Stripe ${context} network/timeout error: ${redactSecrets(err, secretsToScrub)}`);
      }

      let parsed: StripeJsonRecord = {};
      if (text) {
        try {
          const json: unknown = JSON.parse(text);
          if (json && typeof json === "object" && !Array.isArray(json)) {
            parsed = json as StripeJsonRecord;
          }
        } catch {
          parsed = { raw: redactSecrets(text.slice(0, 300), secretsToScrub) };
        }
      }

      const retryable = res.status === 429 || res.status === 409 || res.status >= 500;
      if (retryable && attempt < maxAttempts && isIdempotentMethod) {
        const retryAfterRaw = res.headers?.get?.("retry-after")?.trim();
        let delayMs = 250 * 2 ** (attempt - 1);
        if (retryAfterRaw && /^\d+$/.test(retryAfterRaw)) {
          delayMs = Math.min(Math.max(delayMs, Number(retryAfterRaw) * 1000), 10_000);
        }
        await sleep(delayMs);
        continue;
      }

      if (res.ok || allowStatuses?.includes(res.status)) {
        const mustRequireTop = res.ok && requireLivemodeFalse;
        assertTestLivemode(parsed, context, { requireTopLevel: mustRequireTop });
        return { status: res.status, data: parsed as never };
      }

      const stripeErr = (parsed.error ?? {}) as { message?: string; code?: string };
      const errMsg = redactSecrets(
        stripeErr.message || text.slice(0, 300) || `HTTP ${res.status}`,
        secretsToScrub,
      );
      const rkHint =
        res.status === 403 && isRestrictedKey
          ? " (Restricted key rk_test_* needs read/write permissions for Account, Products, Prices, Customers, PaymentMethods, Checkout Sessions, Subscriptions, Invoices, Events, Billing Portal Sessions, and Billing Portal Configurations.)"
          : "";
      throw new Error(`Stripe ${context} failed (HTTP ${res.status}${stripeErr.code ? ` ${stripeErr.code}` : ""}): ${errMsg}${rkHint}`);
    }

    throw new Error(`Stripe ${context} exhausted retries`);
  };

  const paginate: StripeTestApiClient["paginate"] = async ({
    path,
    context,
    maxPages = MAX_PAGINATION_PAGES,
    signal,
  }) => {
    const out: StripeJsonRecord[] = [];
    let startingAfter: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const sep = path.includes("?") ? "&" : "?";
      const pagePath = startingAfter
        ? `${path}${sep}starting_after=${encodeURIComponent(startingAfter)}`
        : path;
      const { data } = await request({
        method: "GET",
        path: pagePath,
        requireLivemodeFalse: false,
        signal,
        context: `${context} (page ${page + 1})`,
      });
      const items = Array.isArray(data.data) ? (data.data as StripeJsonRecord[]) : [];
      for (const item of items) {
        assertTestLivemode(item, `${context} item ${String(item.id ?? "")}`, { requireTopLevel: true });
      }
      out.push(...items);
      if (data.has_more !== true || items.length === 0) break;
      const lastId = items[items.length - 1]?.id;
      if (typeof lastId !== "string" || !lastId) break;
      startingAfter = lastId;
    }
    return out as never;
  };

  return { request, paginate };
}

function portalConfigMatchesExpected(
  cfg: StripeJsonRecord,
  productId: string,
  priceIds: Record<PlanId, string>,
): boolean {
  if (cfg.active !== true || cfg.livemode !== false) return false;
  const meta = (cfg.metadata ?? {}) as Record<string, unknown>;
  if (meta[E2E_CATALOG_TAG_KEY] !== E2E_CATALOG_TAG_VALUE) return false;

  const features = (cfg.features ?? {}) as Record<string, unknown>;
  const customerUpdate = (features.customer_update ?? {}) as Record<string, unknown>;
  if (customerUpdate.enabled !== true) return false;

  const invoiceHistory = (features.invoice_history ?? {}) as Record<string, unknown>;
  if (invoiceHistory.enabled !== true) return false;

  const pmUpdate = (features.payment_method_update ?? {}) as Record<string, unknown>;
  if (pmUpdate.enabled !== true) return false;

  const cancel = (features.subscription_cancel ?? {}) as Record<string, unknown>;
  if (cancel.enabled !== true || cancel.mode !== "at_period_end") return false;

  const subUpdate = (features.subscription_update ?? {}) as Record<string, unknown>;
  if (subUpdate.enabled !== true) return false;
  if (subUpdate.proration_behavior !== "always_invoice") return false;
  const allowedUpdates = Array.isArray(subUpdate.default_allowed_updates)
    ? subUpdate.default_allowed_updates.filter((v): v is string => typeof v === "string")
    : [];
  if (!allowedUpdates.includes("price") || allowedUpdates.includes("quantity")) return false;

  const products = Array.isArray(subUpdate.products)
    ? (subUpdate.products as Array<{ product?: unknown; prices?: unknown; adjustable_quantity?: { enabled?: unknown } }>)
    : [];
  if (products.length !== 1) return false;
  const matchingProduct = products[0];
  if (!matchingProduct || matchingProduct.product !== productId) return false;
  if (matchingProduct.adjustable_quantity?.enabled === true) return false;
  const configuredPrices = new Set(
    Array.isArray(matchingProduct.prices)
      ? matchingProduct.prices.filter((p): p is string => typeof p === "string")
      : [],
  );
  if (configuredPrices.size !== PLAN_ORDER.length) return false;
  return PLAN_ORDER.every((plan) => configuredPrices.has(priceIds[plan]));
}

/**
 * Idempotently locate or create the canonical Stripe TEST-MODE Product, 3 monthly Prices
 * ($99/$299/$699), and Billing Portal Configuration (`bpc_*`).
 * Never deletes or mutates shared live objects.
 */
export async function ensureTestModeCatalog(
  client: StripeTestApiClient,
  runId: string,
): Promise<StripeTestModeCatalog> {
  const specs = buildExpectedTestPriceSpecs();
  const created: StripeTestModeCatalog["created"] = {
    product: false,
    prices: [],
    portalConfig: false,
  };

  // 1. Find or create canonical test-mode Product
  const products = await client.paginate({
    path: "/v1/products?active=true&limit=100",
    context: "list test products",
  });
  let product = products.find((p) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>;
    return p.livemode === false && meta[E2E_CATALOG_TAG_KEY] === E2E_CATALOG_TAG_VALUE;
  });

  if (!product) {
    const body = new URLSearchParams();
    body.set("name", "Mission Control OS (Test-Mode E2E)");
    body.set("description", "Canonical test-mode SaaS subscription catalog ($99 / $299 / $699)");
    body.set(`metadata[${E2E_CATALOG_TAG_KEY}]`, E2E_CATALOG_TAG_VALUE);
    body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
    const res = await client.request({
      method: "POST",
      path: "/v1/products",
      body,
      idempotencyKey: `mcos-e2e-${runId}-create-product`,
      context: "create test product",
    });
    product = res.data;
    created.product = true;
  }

  const productId = String(product.id ?? "");
  assertCondition(productId.startsWith("prod_"), `Unexpected Stripe Product ID: ${productId}`);

  // 2. Find or create exact $99/$299/$699 monthly recurring Prices
  const existingPrices = await client.paginate({
    path: `/v1/prices?product=${encodeURIComponent(productId)}&active=true&limit=100`,
    context: "list test prices",
  });

  const priceIds = {} as Record<PlanId, string>;
  for (const spec of specs) {
    const existing = existingPrices.find((p) => {
      const meta = (p.metadata ?? {}) as Record<string, unknown>;
      return (
        p.livemode === false &&
        p.active === true &&
        (p.lookup_key === spec.lookupKey || meta[E2E_PLAN_TAG_KEY] === spec.plan)
      );
    });

    if (existing) {
      const rec = (existing.recurring ?? {}) as { interval?: unknown; interval_count?: unknown };
      const pid = String(existing.id ?? "");
      assertCondition(!PROD_LIVE_PRICE_IDS.has(pid), `Refusing live Price ID ${pid}`);
      assertCondition(
        existing.currency === spec.currency &&
          existing.unit_amount === spec.unitAmountCents &&
          rec.interval === spec.interval &&
          rec.interval_count === spec.intervalCount,
        `Existing test price ${pid} for "${spec.plan}" drifted from canonical SSOT ($${spec.unitAmountCents / 100}/mo USD). Archive it in Stripe Test Mode and re-run.`,
      );
      priceIds[spec.plan] = pid;
    } else {
      const body = new URLSearchParams();
      body.set("product", productId);
      body.set("currency", spec.currency);
      body.set("unit_amount", String(spec.unitAmountCents));
      body.set("recurring[interval]", spec.interval);
      body.set("recurring[interval_count]", String(spec.intervalCount));
      body.set("nickname", `${spec.label} ($${spec.unitAmountCents / 100}/mo E2E)`);
      body.set("lookup_key", spec.lookupKey);
      body.set("transfer_lookup_key", "true");
      body.set(`metadata[${E2E_CATALOG_TAG_KEY}]`, E2E_CATALOG_TAG_VALUE);
      body.set(`metadata[${E2E_PLAN_TAG_KEY}]`, spec.plan);
      body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
      const res = await client.request({
        method: "POST",
        path: "/v1/prices",
        body,
        idempotencyKey: `mcos-e2e-${runId}-create-price-${spec.plan}`,
        context: `create test price (${spec.plan})`,
      });
      const pid = String(res.data.id ?? "");
      assertCondition(pid.startsWith("price_") && !PROD_LIVE_PRICE_IDS.has(pid), `Invalid created test Price ID for ${spec.plan}`);
      priceIds[spec.plan] = pid;
      created.prices.push(spec.plan);
    }
  }

  // 3. Find or create/update canonical test-mode Billing Portal Configuration (bpc_*)
  const portalConfigs = await client.paginate({
    path: "/v1/billing_portal/configurations?active=true&limit=100",
    context: "list test billing portal configurations",
  });

  let portalConfig = portalConfigs.find((cfg) =>
    portalConfigMatchesExpected(cfg, productId, priceIds),
  );

  if (!portalConfig) {
    const existingTagged = portalConfigs.find((cfg) => {
      const meta = (cfg.metadata ?? {}) as Record<string, unknown>;
      return cfg.livemode === false && cfg.active === true && meta[E2E_CATALOG_TAG_KEY] === E2E_CATALOG_TAG_VALUE;
    });

    const body = new URLSearchParams();
    body.set("business_profile[headline]", "Mission Control OS (Test-Mode Billing E2E)");
    body.set("features[customer_update][enabled]", "true");
    body.set("features[customer_update][allowed_updates][0]", "email");
    body.set("features[invoice_history][enabled]", "true");
    body.set("features[payment_method_update][enabled]", "true");
    body.set("features[subscription_cancel][enabled]", "true");
    body.set("features[subscription_cancel][mode]", "at_period_end");
    body.set("features[subscription_update][enabled]", "true");
    body.set("features[subscription_update][default_allowed_updates][0]", "price");
    body.set("features[subscription_update][proration_behavior]", "always_invoice");
    body.set("features[subscription_update][products][0][product]", productId);
    body.set("features[subscription_update][products][0][prices][0]", priceIds.starter);
    body.set("features[subscription_update][products][0][prices][1]", priceIds.pro);
    body.set("features[subscription_update][products][0][prices][2]", priceIds.enterprise);
    body.set("features[subscription_update][products][0][adjustable_quantity][enabled]", "false");
    body.set(`metadata[${E2E_CATALOG_TAG_KEY}]`, E2E_CATALOG_TAG_VALUE);
    body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);

    const existingId = typeof existingTagged?.id === "string" ? existingTagged.id : undefined;
    if (existingId) {
      assertCondition(
        existingId !== PROD_LIVE_PORTAL_CONFIG_ID && /^bpc_[A-Za-z0-9_]+$/.test(existingId),
        `Refusing unsafe Portal Configuration ID before update: ${existingId}`,
      );
    }
    const res = await client.request({
      method: "POST",
      path: existingId ? `/v1/billing_portal/configurations/${encodeURIComponent(existingId)}` : "/v1/billing_portal/configurations",
      body,
      idempotencyKey: `mcos-e2e-${runId}-${existingId ? "update" : "create"}-portal-config`,
      context: existingId ? "update drifted test portal configuration" : "create test portal configuration",
    });
    portalConfig = res.data;
    created.portalConfig = !existingId;
  }

  const portalConfigurationId = String(portalConfig.id ?? "");
  assertCondition(
    /^bpc_[A-Za-z0-9_]+$/.test(portalConfigurationId) && portalConfigurationId !== PROD_LIVE_PORTAL_CONFIG_ID,
    `Invalid test Portal Configuration ID: ${portalConfigurationId}`,
  );

  return { productId, priceIds, portalConfigurationId, created };
}

/**
 * Sign and POST a real Stripe TEST-MODE event (`livemode: false`) to a non-production
 * Convex `/stripe/webhook` endpoint with strict response validation (no HTTP 200 false positives)
 * and optional duplicate replay check.
 */
export async function deliverSignedWebhookToConvex(opts: {
  convexSite: string;
  webhookSecret: string;
  event: StripeJsonRecord;
  expectDispatched?: boolean;
  verifyDuplicateReplay?: boolean;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  requestTimeoutMs?: number;
  extraSecrets?: readonly (string | null | undefined)[];
}): Promise<{ status: number; body: StripeJsonRecord; duplicateVerified: boolean }> {
  const siteCheck = normalizeAndValidateConvexSite(opts.convexSite);
  if (!siteCheck.ok) {
    throw new Error(siteCheck.error);
  }
  const expectDispatched = opts.expectDispatched ?? true;
  if (!expectDispatched && opts.verifyDuplicateReplay) {
    throw new Error("Cannot verify duplicate replay on an event expected not to dispatch (expectDispatched: false).");
  }
  assertTestLivemode(opts.event, `webhook event ${String(opts.event.id ?? "")}`, {
    requireTopLevel: true,
  });

  const webhookSecret = opts.webhookSecret.trim();
  if (!webhookSecret) {
    throw new Error("Webhook secret must be non-empty when delivering signed webhooks.");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const nowSec = Math.floor((opts.nowMs ?? Date.now)() / 1000);
  const timeoutMs = opts.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const rawBody = JSON.stringify(opts.event);
  const signature = await signStripeWebhookPayload(webhookSecret, nowSec, rawBody);
  const webhookUrl = `${siteCheck.url}/stripe/webhook`;
  const secrets = [webhookSecret, opts.webhookSecret, ...(opts.extraSecrets ?? [])];

  const postOnce = async () => {
    const res = await fetchImpl(webhookUrl, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text().catch(() => "");
    let json: StripeJsonRecord = {};
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        json = parsed as StripeJsonRecord;
      }
    } catch {
      throw new Error(`Convex webhook returned non-JSON (HTTP ${res.status}): ${redactSecrets(text.slice(0, 200), secrets)}`);
    }
    return { status: res.status, json };
  };

  const first = await postOnce();
  if (first.status !== 200 || first.json.ok !== true) {
    throw new Error(
      `Convex webhook delivery failed for ${String(opts.event.type ?? "")} (HTTP ${first.status}): ${redactSecrets(first.json, secrets)}`,
    );
  }

  if (expectDispatched) {
    const applied = first.json.applied as { ok?: unknown; reason?: unknown } | undefined;
    if (!applied || typeof applied !== "object" || applied.ok !== true) {
      throw new Error(
        `Convex webhook HTTP 200 rejected event ${String(opts.event.type ?? "")}: applied=${redactSecrets(first.json.applied, secrets)}`,
      );
    }
    if (opts.verifyDuplicateReplay && applied.reason === "duplicate") {
      throw new Error(
        `Expected fresh first delivery before replay for ${String(opts.event.type ?? "")}, but Convex already marked it duplicate.`,
      );
    }
  } else if (first.json.applied !== false) {
    throw new Error(
      `Expected non-dispatched webhook response (applied: false) for ${String(opts.event.type ?? "")}, got: ${redactSecrets(first.json, secrets)}`,
    );
  }

  let duplicateVerified = false;
  if (opts.verifyDuplicateReplay && expectDispatched) {
    const second = await postOnce();
    const applied2 = second.json.applied as { ok?: unknown; reason?: unknown } | undefined;
    if (
      second.status !== 200 ||
      second.json.ok !== true ||
      applied2?.ok !== true ||
      applied2?.reason !== "duplicate"
    ) {
      throw new Error(
        `Convex webhook replay did not return duplicate idempotency noop: HTTP ${second.status} ${redactSecrets(second.json, secrets)}`,
      );
    }
    duplicateVerified = true;
  }

  return { status: first.status, body: first.json, duplicateVerified };
}

/**
 * Full real Stripe TEST-MODE E2E runner (automated `pm_card_visa` + `pm_card_chargeDeclined`
 * or `--interactive` hosted Checkout & Billing Portal).
 * Cleans up all run-created ephemeral Stripe objects in a single-flight `cleanupOnce()`
 * with hard timeout unless `keepStripeObjects` is enabled.
 */
export async function runStripeTestModeE2e(
  opts: {
    stripeTestSecretKey: string;
    stripeTestWebhookSecret?: string;
    deployment?: string;
    convexSite?: string;
    agencyId?: string;
    appUrl?: string;
    interactive?: boolean;
    keepStripeObjects?: boolean;
  },
  deps: StripeE2eRunnerDeps = {},
): Promise<StripeE2eRunReport> {
  const runId = (deps.randomRunId ?? defaultRunId)();
  const log = deps.log ?? (() => {});
  const sleep = deps.sleep ?? defaultSleep;
  const nowMs = deps.nowMs ?? Date.now;
  const cleanupTimeoutMs = deps.cleanupTimeoutMs ?? DEFAULT_CLEANUP_TIMEOUT_MS;
  const eventPollAttempts = deps.eventPollAttempts ?? 6;
  const eventPollBaseDelayMs = deps.eventPollBaseDelayMs ?? 1_000;
  const interactivePollAttempts = deps.interactivePollAttempts ?? 60;
  const interactivePollIntervalMs = deps.interactivePollIntervalMs ?? 3_000;
  const secretsToScrub = [opts.stripeTestSecretKey, opts.stripeTestWebhookSecret];

  const guard = assertSafeTestModeConfig({
    dryRun: false,
    stripeTestSecretKey: opts.stripeTestSecretKey,
    stripeTestWebhookSecret: opts.stripeTestWebhookSecret,
    deployment: opts.deployment,
    convexSite: opts.convexSite,
    agencyId: opts.agencyId,
    appUrl: opts.appUrl,
  });

  const emptyCleanup: CleanupSummary = {
    attempted: false,
    skipped: Boolean(opts.keepStripeObjects),
    expiredCheckoutSessions: [],
    canceledSubscriptions: [],
    deletedCustomers: [],
    errors: [],
  };

  if (!guard.ok) {
    return {
      ok: false,
      runId,
      steps: [],
      cleanup: emptyCleanup,
      error: redactSecrets(guard.error, secretsToScrub),
    };
  }

  const client = createStripeTestApiClient({
    secretKey: opts.stripeTestSecretKey,
    extraSecrets: [opts.stripeTestWebhookSecret],
    fetchImpl: deps.fetchImpl,
    sleep,
    requestTimeoutMs: deps.requestTimeoutMs,
  });

  const createdCheckoutSessionIds: string[] = [];
  const createdSubscriptionIds: string[] = [];
  let createdCustomerId: string | undefined;

  let cleanupPromise: Promise<CleanupSummary> | null = null;
  const cleanupOnce = (): Promise<CleanupSummary> => {
    if (cleanupPromise) return cleanupPromise;
    if (opts.keepStripeObjects) {
      cleanupPromise = Promise.resolve({ ...emptyCleanup, skipped: true });
      return cleanupPromise;
    }

    const summary: CleanupSummary = {
      attempted: true,
      skipped: false,
      expiredCheckoutSessions: [],
      canceledSubscriptions: [],
      deletedCustomers: [],
      errors: [],
    };
    const cleanupAbort = new AbortController();

    const doCleanup = async (): Promise<CleanupSummary> => {
      for (const csId of [...createdCheckoutSessionIds]) {
        if (cleanupAbort.signal.aborted) break;
        try {
          const res = await client.request({
            method: "POST",
            path: `/v1/checkout/sessions/${encodeURIComponent(csId)}/expire`,
            idempotencyKey: `mcos-e2e-${runId}-expire-${csId}`,
            allowStatuses: [400, 404],
            signal: cleanupAbort.signal,
            context: `cleanup expire checkout session ${csId}`,
          });
          if (res.status < 300) {
            summary.expiredCheckoutSessions.push(csId);
          }
        } catch (err) {
          summary.errors.push(`checkout_session ${csId}: ${redactSecrets(err, secretsToScrub)}`);
        }
      }

      for (const subId of [...createdSubscriptionIds]) {
        if (cleanupAbort.signal.aborted) break;
        try {
          const res = await client.request({
            method: "DELETE",
            path: `/v1/subscriptions/${encodeURIComponent(subId)}`,
            allowStatuses: [400, 404],
            signal: cleanupAbort.signal,
            context: `cleanup cancel subscription ${subId}`,
          });
          if (res.status < 300) {
            summary.canceledSubscriptions.push(subId);
          }
        } catch (err) {
          summary.errors.push(`subscription ${subId}: ${redactSecrets(err, secretsToScrub)}`);
        }
      }

      if (createdCustomerId && !cleanupAbort.signal.aborted) {
        try {
          const res = await client.request({
            method: "DELETE",
            path: `/v1/customers/${encodeURIComponent(createdCustomerId)}`,
            allowStatuses: [400, 404],
            requireLivemodeFalse: false,
            signal: cleanupAbort.signal,
            context: `cleanup delete customer ${createdCustomerId}`,
          });
          if (res.status < 300) {
            summary.deletedCustomers.push(createdCustomerId);
          }
        } catch (err) {
          summary.errors.push(`customer ${createdCustomerId}: ${redactSecrets(err, secretsToScrub)}`);
        }
      }

      return summary;
    };

    const runWithTimeout = async (): Promise<CleanupSummary> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      const timeoutPromise = new Promise<CleanupSummary>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          cleanupAbort.abort();
          summary.errors.push(
            `Cleanup timed out after ${cleanupTimeoutMs}ms; leftover IDs: customer=${createdCustomerId ?? "none"} subs=[${createdSubscriptionIds.join(",")}] sessions=[${createdCheckoutSessionIds.join(",")}]`,
          );
          resolve(summary);
        }, cleanupTimeoutMs);
      });
      try {
        const res = await Promise.race([doCleanup(), timeoutPromise]);
        if (timedOut) return summary;
        return res;
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    };

    cleanupPromise = runWithTimeout();
    return cleanupPromise;
  };

  deps.onCleanupController?.(cleanupOnce);

  const steps: StepResult[] = [];
  const runStep = async <T>(id: string, name: string, fn: () => Promise<{ detail: string; value: T }>): Promise<T> => {
    if (deps.abortSignal?.aborted) {
      throw new Error(`Aborted before step ${id}`);
    }
    try {
      const { detail, value } = await fn();
      steps.push({ id, name, ok: true, detail });
      log(`  [PASS] ${id}: ${detail}`);
      return value;
    } catch (err) {
      const msg = redactSecrets(err instanceof Error ? err.message : String(err), secretsToScrub);
      steps.push({ id, name, ok: false, detail: msg });
      log(`  [FAIL] ${id}: ${msg}`);
      throw new Error(msg);
    }
  };

  let accountId: string | undefined;
  let catalog: StripeTestModeCatalog | undefined;
  let fatalError: string | undefined;

  const agencyId = opts.agencyId?.trim() || `ag_e2e_${runId}`;
  const clerkOrgId = `org_e2e_${runId.replace(/[^A-Za-z0-9]/g, "")}`;
  const runStartSec = Math.floor(nowMs() / 1000) - 60;

  try {
    accountId = await runStep("01-account", "Verify Stripe TEST-MODE account", async () => {
      const { data } = await client.request({
        method: "GET",
        path: "/v1/account",
        requireLivemodeFalse: false,
        signal: deps.abortSignal,
        context: "get account",
      });
      const id = String(data.id ?? "");
      assertCondition(id.startsWith("acct_"), `Unexpected Stripe account ID: ${id || "(empty)"}`);
      return { value: id, detail: `Authenticated Stripe test account ${id}` };
    });

    catalog = await runStep("02-catalog", "Ensure canonical test-mode Product, $99/$299/$699 Prices, & Portal Config", async () => {
      const cat = await ensureTestModeCatalog(client, runId);
      const envCmds = formatNonProdConvexEnvCommands(
        cat,
        guard.normalizedDeploymentSlug,
        guard.normalizedAppUrl,
      );
      log(envCmds.join("\n"));
      return {
        value: cat,
        detail: `product=${cat.productId} starter=${cat.priceIds.starter} pro=${cat.priceIds.pro} enterprise=${cat.priceIds.enterprise} portal=${cat.portalConfigurationId}`,
      };
    });

    const priceMap: StripePriceMap = {
      starter: catalog.priceIds.starter,
      pro: catalog.priceIds.pro,
      enterprise: catalog.priceIds.enterprise,
    };

    // 03: Verify real hosted Checkout Session creation
    const checkoutSession = await runStep("03-checkout-session", "Create Stripe TEST-MODE hosted Checkout Session (Starter $99)", async () => {
      const body = buildCheckoutSessionFormBody({
        plan: "starter",
        priceId: catalog!.priceIds.starter,
        agencyId,
        clerkOrgId,
        appUrl: guard.normalizedAppUrl,
        customerEmail: `e2e+${runId}@example.test`,
        runId,
      });
      const { data } = await client.request({
        method: "POST",
        path: "/v1/checkout/sessions",
        body,
        idempotencyKey: `mcos-e2e-${runId}-checkout-starter`,
        signal: deps.abortSignal,
        context: "create checkout session",
      });
      const csId = String(data.id ?? "");
      assertCondition(csId.startsWith("cs_test_"), `Unexpected Checkout Session ID (expected cs_test_*): ${csId || "(empty)"}`);
      createdCheckoutSessionIds.push(csId);
      const redirect = extractBillingRedirectUrl({ ok: true, url: data.url }, "Invalid Stripe Checkout URL");
      assertCondition(redirect.ok, redirect.ok ? "" : redirect.error);
      return { value: { id: csId, url: redirect.url }, detail: `session=${csId} url=${redirect.url}` };
    });

    let activeSubId: string;
    let activeSubItemId: string;

    if (opts.interactive) {
      // Interactive browser Checkout -> Billing Portal mode
      const completed = await runStep("04-interactive-checkout", "Complete hosted Checkout in browser with test card 4242", async () => {
        log(`\nOpen this TEST-MODE Checkout URL and complete with card 4242 4242 4242 4242:\n  ${checkoutSession.url}\n`);
        await deps.promptInteractive?.("Press Enter once Checkout shows success...");
        for (let i = 0; i < interactivePollAttempts; i++) {
          const { data } = await client.request({
            method: "GET",
            path: `/v1/checkout/sessions/${encodeURIComponent(checkoutSession.id)}`,
            signal: deps.abortSignal,
            context: "poll interactive checkout session",
          });
          if (data.status === "expired") {
            throw new Error(`Interactive Checkout Session ${checkoutSession.id} expired before completion.`);
          }
          if (data.status === "complete" && typeof data.customer === "string" && typeof data.subscription === "string") {
            createdCustomerId = data.customer;
            createdSubscriptionIds.push(data.subscription);
            const subRes = await client.request({
              method: "GET",
              path: `/v1/subscriptions/${encodeURIComponent(data.subscription)}`,
              signal: deps.abortSignal,
              context: "fetch interactive subscription",
            });
            const items = (subRes.data.items as { data?: Array<{ id?: string }> } | undefined)?.data ?? [];
            return {
              value: { customerId: data.customer, subscriptionId: data.subscription, itemId: String(items[0]?.id ?? "") },
              detail: `Completed checkout customer=${data.customer} sub=${data.subscription}`,
            };
          }
          if (i + 1 < interactivePollAttempts) {
            await sleep(interactivePollIntervalMs);
          }
        }
        throw new Error("Timed out waiting for interactive Checkout Session completion");
      });
      activeSubId = completed.subscriptionId;
      activeSubItemId = completed.itemId;

      await runStep("05-interactive-portal", "Open Billing Portal for manual plan switch & period-end cancel", async () => {
        const portalBody = buildStripePortalSessionBody({
          customerId: completed.customerId,
          returnUrl: `${guard.normalizedAppUrl}/app/settings`,
          mode: "test",
          env: { STRIPE_PORTAL_CONFIGURATION_ID: catalog!.portalConfigurationId },
        });
        assertCondition(portalBody.ok, portalBody.ok ? "" : portalBody.error);
        const { data } = await client.request({
          method: "POST",
          path: "/v1/billing_portal/sessions",
          body: portalBody.body,
          idempotencyKey: `mcos-e2e-${runId}-interactive-portal`,
          context: "create interactive portal session",
        });
        const redirect = extractBillingRedirectUrl({ ok: true, url: data.url }, "Invalid Stripe Portal URL");
        assertCondition(redirect.ok, redirect.ok ? "" : redirect.error);
        log(`\nOpen this TEST-MODE Billing Portal URL to switch plans and cancel at period end:\n  ${redirect.url}\n`);
        await deps.promptInteractive?.("Press Enter once plan switch & cancel are completed in Billing Portal...");
        return { value: redirect.url, detail: `portal=${String(data.id ?? "ok")} url=${redirect.url}` };
      });
    } else {
      // Automated headless test-mode lifecycle using Stripe test PM `pm_card_visa` (4242)
      const customer = await runStep("04-customer-4242", "Create test Customer with Visa 4242 (pm_card_visa)", async () => {
        const body = new URLSearchParams();
        body.set("email", `e2e+${runId}@example.test`);
        body.set("name", `[QA] MCOS Billing E2E ${runId}`);
        body.set("payment_method", "pm_card_visa");
        body.set("invoice_settings[default_payment_method]", "pm_card_visa");
        body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
        body.set(`metadata[${E2E_RUN_ID_KEY}]`, runId);
        body.set("metadata[agencyId]", agencyId);
        const { data } = await client.request({
          method: "POST",
          path: "/v1/customers",
          body,
          idempotencyKey: `mcos-e2e-${runId}-create-customer`,
          context: "create test customer",
        });
        const cid = String(data.id ?? "");
        assertCondition(cid.startsWith("cus_"), `Unexpected customer ID: ${cid}`);
        createdCustomerId = cid;
        return { value: cid, detail: `customer=${cid} default_pm=pm_card_visa` };
      });

      const sub = await runStep("05-sub-starter", "Create test Subscription on Starter ($99/mo)", async () => {
        const body = new URLSearchParams();
        body.set("customer", customer);
        body.set("items[0][price]", catalog!.priceIds.starter);
        body.set("metadata[agencyId]", agencyId);
        body.set("metadata[plan]", "starter");
        body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
        body.set(`metadata[${E2E_RUN_ID_KEY}]`, runId);
        const { data } = await client.request({
          method: "POST",
          path: "/v1/subscriptions",
          body,
          idempotencyKey: `mcos-e2e-${runId}-create-sub-starter`,
          context: "create starter subscription",
        });
        const sid = String(data.id ?? "");
        const items = (data.items as { data?: Array<{ id?: string; price?: { id?: string } }> } | undefined)?.data ?? [];
        const itemId = String(items[0]?.id ?? "");
        assertCondition(sid.startsWith("sub_") && itemId.startsWith("si_"), "Unexpected subscription/item ID");
        assertCondition(data.status === "active", `Expected active starter subscription, got ${String(data.status)}`);
        assertCondition(items[0]?.price?.id === catalog!.priceIds.starter, "Created subscription price mismatch");
        createdSubscriptionIds.push(sid);
        return { value: { sid, itemId }, detail: `sub=${sid} status=active price=${catalog!.priceIds.starter}` };
      });
      activeSubId = sub.sid;
      activeSubItemId = sub.itemId;

      await runStep("06-portal-session", "Create Stripe TEST-MODE Billing Portal Session (pinned bpc_*)", async () => {
        const portalBody = buildStripePortalSessionBody({
          customerId: customer,
          returnUrl: `${guard.normalizedAppUrl}/app/settings`,
          mode: "test",
          env: { STRIPE_PORTAL_CONFIGURATION_ID: catalog!.portalConfigurationId },
        });
        assertCondition(portalBody.ok, portalBody.ok ? "" : portalBody.error);
        const { data } = await client.request({
          method: "POST",
          path: "/v1/billing_portal/sessions",
          body: portalBody.body,
          idempotencyKey: `mcos-e2e-${runId}-portal-session`,
          context: "create billing portal session",
        });
        const redirect = extractBillingRedirectUrl({ ok: true, url: data.url }, "Invalid Stripe Portal URL");
        assertCondition(redirect.ok, redirect.ok ? "" : redirect.error);
        return { value: redirect.url, detail: `portal=${String(data.id ?? "ok")} config=${catalog!.portalConfigurationId}` };
      });

      await runStep("07-switch-pro", "Switch Starter ($99) -> Agency Pro ($299) with always_invoice proration", async () => {
        const body = new URLSearchParams();
        body.set("items[0][id]", activeSubItemId);
        body.set("items[0][price]", catalog!.priceIds.pro);
        body.set("proration_behavior", "always_invoice");
        // Intentionally leave metadata[plan]=starter stale to prove Price ID precedence!
        const { data } = await client.request({
          method: "POST",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          body,
          idempotencyKey: `mcos-e2e-${runId}-switch-pro`,
          context: "upgrade subscription to pro",
        });
        const items = (data.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? [];
        assertCondition(items[0]?.price?.id === catalog!.priceIds.pro, "Pro switch price mismatch");
        return { value: data, detail: `sub=${activeSubId} switched to pro (${catalog!.priceIds.pro})` };
      });

      await runStep("08-switch-enterprise", "Switch Agency Pro ($299) -> Enterprise ($699) with always_invoice proration", async () => {
        const body = new URLSearchParams();
        body.set("items[0][id]", activeSubItemId);
        body.set("items[0][price]", catalog!.priceIds.enterprise);
        body.set("proration_behavior", "always_invoice");
        const { data } = await client.request({
          method: "POST",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          body,
          idempotencyKey: `mcos-e2e-${runId}-switch-enterprise`,
          context: "upgrade subscription to enterprise",
        });
        const items = (data.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? [];
        assertCondition(items[0]?.price?.id === catalog!.priceIds.enterprise, "Enterprise switch price mismatch");
        return { value: data, detail: `sub=${activeSubId} switched to enterprise (${catalog!.priceIds.enterprise})` };
      });

      await runStep("09-downgrade-pro", "Downgrade Enterprise ($699) -> Agency Pro ($299) with always_invoice proration", async () => {
        const body = new URLSearchParams();
        body.set("items[0][id]", activeSubItemId);
        body.set("items[0][price]", catalog!.priceIds.pro);
        body.set("proration_behavior", "always_invoice");
        const { data } = await client.request({
          method: "POST",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          body,
          idempotencyKey: `mcos-e2e-${runId}-downgrade-pro`,
          context: "downgrade subscription to pro",
        });
        const items = (data.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? [];
        assertCondition(items[0]?.price?.id === catalog!.priceIds.pro, "Pro downgrade price mismatch");
        return { value: data, detail: `sub=${activeSubId} downgraded to pro (${catalog!.priceIds.pro})` };
      });

      await runStep("10-cancel-period-end-and-resume", "Schedule cancel_at_period_end=true -> resume cancel_at_period_end=false", async () => {
        const schedBody = new URLSearchParams();
        schedBody.set("cancel_at_period_end", "true");
        const sched = await client.request({
          method: "POST",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          body: schedBody,
          idempotencyKey: `mcos-e2e-${runId}-cancel-period-end`,
          context: "schedule cancel at period end",
        });
        assertCondition(sched.data.cancel_at_period_end === true && sched.data.status === "active", "Scheduled cancel state mismatch");

        const resumeBody = new URLSearchParams();
        resumeBody.set("cancel_at_period_end", "false");
        const resumed = await client.request({
          method: "POST",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          body: resumeBody,
          idempotencyKey: `mcos-e2e-${runId}-resume-sub`,
          context: "resume subscription",
        });
        assertCondition(resumed.data.cancel_at_period_end === false && resumed.data.status === "active", "Resume state mismatch");
        return { value: resumed.data, detail: `sub=${activeSubId} scheduled cancel & resumed cleanly` };
      });

      await runStep("11-terminal-cancel", "Terminal cancel subscription (DELETE /v1/subscriptions/:id)", async () => {
        const { data } = await client.request({
          method: "DELETE",
          path: `/v1/subscriptions/${encodeURIComponent(activeSubId)}`,
          context: "terminal cancel subscription",
        });
        assertCondition(data.status === "canceled", `Expected canceled status, got ${String(data.status)}`);
        return { value: data, detail: `sub=${activeSubId} status=canceled` };
      });

      await runStep("12-resub-payment-failure-recovery", "Re-subscribe + declined card (pm_card_chargeDeclined) -> Visa 4242 recovery", async () => {
        // Clear any negative customer credit balance left by Step 09's Enterprise -> Pro downgrade
        // so sub2's $99 Starter invoice stays open (amount_due > 0) for the declined-card check.
        const resetBalanceBody = new URLSearchParams();
        resetBalanceBody.set("balance", "0");
        await client.request({
          method: "POST",
          path: `/v1/customers/${encodeURIComponent(customer)}`,
          body: resetBalanceBody,
          idempotencyKey: `mcos-e2e-${runId}-reset-customer-balance`,
          signal: deps.abortSignal,
          context: "reset customer credit balance before re-subscribe",
        });

        // Attach Stripe's official declined test card to customer for open-invoice failure check
        const attachBody = new URLSearchParams();
        attachBody.set("customer", customer);
        const declinedPmRes = await client.request({
          method: "POST",
          path: "/v1/payment_methods/pm_card_chargeDeclined/attach",
          body: attachBody,
          idempotencyKey: `mcos-e2e-${runId}-attach-declined-pm`,
          signal: deps.abortSignal,
          context: "attach declined test payment method",
        });
        const declinedPmId = String(declinedPmRes.data.id ?? "");
        assertCondition(declinedPmId.startsWith("pm_"), `Unexpected declined PaymentMethod ID: ${declinedPmId}`);

        // Create second subscription (re-subscribe after cancel) with default_incomplete
        const sub2Body = new URLSearchParams();
        sub2Body.set("customer", customer);
        sub2Body.set("items[0][price]", catalog!.priceIds.starter);
        sub2Body.set("payment_behavior", "default_incomplete");
        sub2Body.set("expand[0]", "latest_invoice");
        sub2Body.set("metadata[agencyId]", agencyId);
        sub2Body.set("metadata[plan]", "starter");
        sub2Body.set(`metadata[${E2E_MANAGED_BY_KEY}]`, E2E_MANAGED_BY_VALUE);
        sub2Body.set(`metadata[${E2E_RUN_ID_KEY}]`, runId);
        const sub2Res = await client.request({
          method: "POST",
          path: "/v1/subscriptions",
          body: sub2Body,
          idempotencyKey: `mcos-e2e-${runId}-create-sub2-incomplete`,
          signal: deps.abortSignal,
          context: "create re-subscribe incomplete subscription",
        });
        const sub2Id = String(sub2Res.data.id ?? "");
        assertCondition(sub2Id.startsWith("sub_"), `Unexpected sub2 ID: ${sub2Id}`);
        createdSubscriptionIds.push(sub2Id);

        const latestInvoice = sub2Res.data.latest_invoice;
        const invoiceId =
          typeof latestInvoice === "string"
            ? latestInvoice
            : typeof (latestInvoice as { id?: unknown } | undefined)?.id === "string"
              ? (latestInvoice as { id: string }).id
              : "";
        assertCondition(invoiceId.startsWith("in_"), `Missing latest_invoice ID on sub2: ${invoiceId}`);

        // Attempt payment with declined PM -> expect HTTP 402 (triggers invoice.payment_failed)
        const declinePayBody = new URLSearchParams();
        declinePayBody.set("payment_method", declinedPmId);
        const declinePayRes = await client.request({
          method: "POST",
          path: `/v1/invoices/${encodeURIComponent(invoiceId)}/pay`,
          body: declinePayBody,
          idempotencyKey: `mcos-e2e-${runId}-pay-declined`,
          allowStatuses: [402],
          signal: deps.abortSignal,
          context: "attempt declined invoice payment",
        });
        assertCondition(declinePayRes.status === 402, `Expected HTTP 402 on declined card, got ${declinePayRes.status}`);

        // Recover payment using customer's default Visa 4242 PM -> expect paid (triggers invoice.paid)
        const recoverPayRes = await client.request({
          method: "POST",
          path: `/v1/invoices/${encodeURIComponent(invoiceId)}/pay`,
          idempotencyKey: `mcos-e2e-${runId}-pay-recover`,
          signal: deps.abortSignal,
          context: "recover invoice payment with Visa 4242",
        });
        assertCondition(recoverPayRes.data.status === "paid", `Expected paid invoice after recovery, got ${String(recoverPayRes.data.status)}`);
        return {
          value: { sub2Id, invoiceId },
          detail: `sub2=${sub2Id} invoice=${invoiceId} declined (HTTP 402) then recovered (paid)`,
        };
      });
    }

    const extractEventSubId = (ev: StripeJsonRecord): string | undefined => {
      const obj = ((ev.data as { object?: StripeJsonRecord } | undefined)?.object ?? {}) as StripeJsonRecord;
      return (
        (typeof obj.id === "string" && obj.id.startsWith("sub_") ? obj.id : undefined) ??
        (typeof obj.subscription === "string" ? obj.subscription : undefined) ??
        (typeof ((obj.parent as { subscription_details?: { subscription?: unknown } } | undefined)?.subscription_details?.subscription) === "string"
          ? ((obj.parent as { subscription_details?: { subscription?: string } }).subscription_details!.subscription)
          : undefined)
      );
    };

    // Poll Stripe test-mode events and verify livemode === false + normalization
    const matchedEvents = await runStep("13-stripe-events", "Poll Stripe TEST-MODE /v1/events and verify normalization", async () => {
      const targetTypes = new Set([
        "checkout.session.completed",
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
        "invoice.paid",
        "invoice.payment_failed",
      ]);

      const requiredTypes = opts.interactive
        ? ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated"]
        : [
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
            "invoice.paid",
            "invoice.payment_failed",
          ];

      let collected: StripeJsonRecord[] = [];
      for (let attempt = 0; attempt < eventPollAttempts; attempt++) {
        const events = await client.paginate({
          path: `/v1/events?created[gte]=${runStartSec}&limit=100`,
          context: "poll test events",
          maxPages: 5,
          signal: deps.abortSignal,
        });
        collected = events.filter((ev) => {
          if (!targetTypes.has(String(ev.type ?? ""))) return false;
          const obj = ((ev.data as { object?: StripeJsonRecord } | undefined)?.object ?? {}) as StripeJsonRecord;
          const evCust = typeof obj.customer === "string" ? obj.customer : undefined;
          const evSub = extractEventSubId(ev);
          return (
            obj.id === checkoutSession.id ||
            evSub === activeSubId ||
            (evSub !== undefined && createdSubscriptionIds.includes(evSub)) ||
            (createdCustomerId !== undefined && evCust === createdCustomerId)
          );
        });
        const seenTypes = new Set(collected.map((e) => String(e.type)));
        const seenSubIds = new Set(collected.map(extractEventSubId).filter((id): id is string => Boolean(id)));
        const hasAllRequiredTypes = requiredTypes.every((t) => seenTypes.has(t));
        const hasAllCreatedSubs = createdSubscriptionIds.every((id) => seenSubIds.has(id));
        if (hasAllRequiredTypes && hasAllCreatedSubs) {
          break;
        }
        if (attempt + 1 < eventPollAttempts) {
          await sleep(eventPollBaseDelayMs * (attempt + 1));
        }
      }

      // Stripe /v1/events returns newest-first; reverse to oldest-first emission order BEFORE
      // grouping by subscription lifecycle order and sorting by `created` so same-second ties
      // preserve Stripe's exact causal emission order.
      collected.reverse();

      const subIndexOf = (ev: StripeJsonRecord): number => {
        const evSub = extractEventSubId(ev);
        const idx = evSub ? createdSubscriptionIds.indexOf(evSub) : -1;
        return idx === -1 ? 99 : idx;
      };

      collected.sort((a, b) => {
        const subDiff = subIndexOf(a) - subIndexOf(b);
        if (subDiff !== 0) return subDiff;
        return Number(a.created ?? 0) - Number(b.created ?? 0);
      });

      const finalTypes = new Set(collected.map((e) => String(e.type)));
      const missingTypes = requiredTypes.filter((t) => !finalTypes.has(t));
      assertCondition(
        collected.length > 0 && missingTypes.length === 0,
        `Missing expected Stripe test-mode events after polling: [${missingTypes.join(", ")}]`,
      );
      for (const ev of collected) {
        assertTestLivemode(ev, `event ${String(ev.id ?? "")}`, { requireTopLevel: true });
        normalizeStripeEvent(
          ev as { type: string; created?: number; data?: { object?: Record<string, unknown> } },
          priceMap,
        );
      }
      const typeSummary = [...finalTypes].join(", ");
      return { value: collected, detail: `Verified ${collected.length} test events (${typeSummary})` };
    });

    // Optional: Deliver signed events directly to non-prod Convex dev /stripe/webhook
    if (guard.normalizedConvexSite && opts.stripeTestWebhookSecret) {
      await runStep("14-convex-webhook-delivery", "Deliver signed test events to non-prod Convex /stripe/webhook + replay check", async () => {
        const dispatchFlags = matchedEvents.map((ev) => {
          const norm = normalizeStripeEvent(
            ev as { type: string; created?: number; data?: { object?: Record<string, unknown> } },
            priceMap,
          );
          return shouldDispatchStripeEvent(norm);
        });
        const lastDispatchableIdx = dispatchFlags.lastIndexOf(true);
        assertCondition(lastDispatchableIdx !== -1, "Expected at least one dispatchable Stripe event for Convex webhook delivery");

        let dispatchedCount = 0;
        let duplicateVerified = false;
        for (let i = 0; i < matchedEvents.length; i++) {
          const ev = matchedEvents[i]!;
          const expectDispatched = dispatchFlags[i]!;
          const isReplayTarget = i === lastDispatchableIdx;
          const res = await deliverSignedWebhookToConvex({
            convexSite: guard.normalizedConvexSite!,
            webhookSecret: opts.stripeTestWebhookSecret!,
            event: ev,
            expectDispatched,
            verifyDuplicateReplay: isReplayTarget,
            fetchImpl: deps.fetchImpl,
            nowMs,
            requestTimeoutMs: deps.requestTimeoutMs,
            extraSecrets: secretsToScrub,
          });
          if (expectDispatched) {
            dispatchedCount++;
          }
          if (res.duplicateVerified) {
            duplicateVerified = true;
          }
        }
        assertCondition(duplicateVerified, "Expected duplicate webhook replay verification to succeed");
        return {
          value: dispatchedCount,
          detail: `Delivered ${dispatchedCount} dispatchable events to ${guard.normalizedConvexSite}/stripe/webhook + verified duplicate replay`,
        };
      });
    }
  } catch (err) {
    fatalError = redactSecrets(err instanceof Error ? err.message : String(err), secretsToScrub);
  } finally {
    await cleanupOnce();
  }

  const cleanup = await cleanupOnce();
  return {
    ok: !fatalError && steps.every((s) => s.ok) && cleanup.errors.length === 0,
    runId,
    accountId,
    catalog,
    steps,
    cleanup,
    error: fatalError,
  };
}
