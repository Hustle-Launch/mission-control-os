/**
 * Stripe webhook signature verify, event normalize, & subscription state machine
 * (ADR-0001 / ADR-0031).
 * Pure Web Crypto + TypeScript — runs in Convex httpAction, mutations, and unit tests.
 */

import { timingSafeEqual } from "./security";
import { isPlanId, type PlanId } from "./plans";

export type BillingPlanId = PlanId;
export type BillingStatus = "active" | "past_due" | "canceled" | "trialing";
export type StripeKeyMode = "unconfigured" | "test" | "live" | "invalid";

export type StripePriceMap = Partial<Record<BillingPlanId, string>>;

export type NormalizedStripeBilling = {
  type: string;
  eventCreated?: number;
  agencyId?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  plan?: BillingPlanId;
  status?: BillingStatus;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd?: boolean;
  provisional?: boolean;
  ignored?: boolean;
};

export type ExistingSubscriptionLike = {
  agencyId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  plan: BillingPlanId;
  status: BillingStatus;
  currentPeriodEnd: number;
  lastStripeEventCreated?: number;
  cancelAtPeriodEnd?: boolean;
};

export type SubscriptionTransitionResult =
  | {
      action: "patch";
      patch: {
        stripeCustomerId?: string;
        stripeSubscriptionId?: string;
        plan?: BillingPlanId;
        status?: BillingStatus;
        currentPeriodEnd?: number;
        lastStripeEventCreated?: number;
        cancelAtPeriodEnd?: boolean;
      };
      effectivePlan: BillingPlanId;
      effectiveStatus: BillingStatus;
    }
  | {
      action: "insert";
      doc: {
        stripeCustomerId: string;
        stripeSubscriptionId: string;
        plan: BillingPlanId;
        status: BillingStatus;
        currentPeriodEnd: number;
        lastStripeEventCreated?: number;
        cancelAtPeriodEnd?: boolean;
      };
      effectivePlan: BillingPlanId;
      effectiveStatus: BillingStatus;
    }
  | {
      action: "noop";
      reason:
        | "already_synced"
        | "terminal_canceled"
        | "stale"
        | "stale_subscription"
        | "incomplete_payload"
        | "ignored";
      recordIdempotency: boolean;
    };

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Verify `Stripe-Signature` header (t=…,v1=…).
 * Supports multiple `v1` signatures (key rotation), rejects skew > 5 minutes,
 * rejects empty secret and non-integer timestamps, and caps parsed signatures.
 */
export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSec = 300,
  nowSec?: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = webhookSecret.trim();
  if (!secret) return { ok: false, error: "empty webhook secret" };
  if (!signatureHeader) return { ok: false, error: "missing Stripe-Signature" };

  let t: string | undefined;
  const v1List: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (k === "t") t = val;
    if (k === "v1" && val && v1List.length < 10) v1List.push(val);
  }
  if (!t || v1List.length === 0) return { ok: false, error: "malformed Stripe-Signature" };
  if (!/^\d+$/.test(t)) return { ok: false, error: "bad timestamp" };

  const ts = Number(t);
  if (!Number.isSafeInteger(ts)) return { ok: false, error: "bad timestamp" };
  const refSec = nowSec ?? Math.floor(Date.now() / 1000);
  const skew = Math.abs(refSec - ts);
  if (skew > toleranceSec) return { ok: false, error: "timestamp outside tolerance" };

  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  if (!v1List.some((v1) => timingSafeEqual(expected, v1))) {
    return { ok: false, error: "signature mismatch" };
  }
  return { ok: true };
}

export function readStripePriceMapFromEnv(
  env: Record<string, string | undefined> = process.env,
): StripePriceMap {
  const starter = env.STRIPE_PRICE_STARTER?.trim() || undefined;
  const pro = env.STRIPE_PRICE_PRO?.trim() || undefined;
  const enterprise = env.STRIPE_PRICE_ENTERPRISE?.trim() || undefined;
  return { starter, pro, enterprise };
}

export function resolvePlanFromPriceId(
  priceId: string | undefined,
  priceMap: StripePriceMap,
): BillingPlanId | undefined {
  const id = priceId?.trim();
  if (!id) return undefined;
  if (priceMap.starter && priceMap.starter.trim() === id) return "starter";
  if (priceMap.pro && priceMap.pro.trim() === id) return "pro";
  if (priceMap.enterprise && priceMap.enterprise.trim() === id) return "enterprise";
  return undefined;
}

export function classifyStripeMode(secret: string | null | undefined): StripeKeyMode {
  const s = secret?.trim();
  if (!s) return "unconfigured";
  if (s.startsWith("sk_test_") || s.startsWith("rk_test_")) return "test";
  if (s.startsWith("sk_live_") || s.startsWith("rk_live_")) return "live";
  return "invalid";
}

/**
 * In Stripe live mode, refuse non-HTTPS or localhost/127.0.0.1 redirect bases.
 */
export function isLiveAppUrlSafe(
  stripeMode: StripeKeyMode,
  appUrl: string | undefined,
): { ok: true } | { ok: false; error: string } {
  if (stripeMode !== "live") return { ok: true };
  const raw = appUrl?.trim();
  if (!raw) {
    return { ok: false, error: "MC_APP_URL must be configured for live Stripe billing" };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "MC_APP_URL is invalid for live Stripe billing" };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    parsed.protocol !== "https:" ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1"
  ) {
    return {
      ok: false,
      error: "MC_APP_URL must be a public https:// origin when using live Stripe keys",
    };
  }
  return { ok: true };
}

/**
 * True when an agency already has a real (non-mock) Stripe subscription that should be
 * managed via Stripe Billing Portal rather than starting a second Checkout session.
 */
export function hasActiveRealStripeSubscription(
  sub: { stripeSubscriptionId?: string | null; status?: string | null } | null | undefined,
): boolean {
  if (!sub?.stripeSubscriptionId) return false;
  if (sub.stripeSubscriptionId.startsWith("sub_mock_")) return false;
  return sub.status === "active" || sub.status === "trialing" || sub.status === "past_due";
}

function mapStripeStatus(s: string | undefined): BillingStatus | undefined {
  if (s === "active" || s === "past_due" || s === "canceled" || s === "trialing") {
    return s;
  }
  if (s === "unpaid" || s === "incomplete" || s === "paused") return "past_due";
  if (s === "incomplete_expired") return "canceled";
  return undefined;
}

export function readStripePortalConfigurationId(
  env: Record<string, string | undefined> = process.env,
): { ok: true; configurationId?: string } | { ok: false; error: string } {
  const raw = env.STRIPE_PORTAL_CONFIGURATION_ID?.trim();
  if (!raw) return { ok: true, configurationId: undefined };
  if (!/^bpc_[A-Za-z0-9_]+$/.test(raw)) {
    return { ok: false, error: "STRIPE_PORTAL_CONFIGURATION_ID format is invalid." };
  }
  return { ok: true, configurationId: raw };
}

/**
 * Build form body for Stripe Billing Portal session creation.
 * In live mode, fails closed if STRIPE_PORTAL_CONFIGURATION_ID is unset so
 * live customers never fall back to a misconfigured default portal.
 */
export function buildStripePortalSessionBody(opts: {
  customerId: string;
  returnUrl: string;
  mode: StripeKeyMode;
  env?: Record<string, string | undefined>;
}): { ok: true; body: URLSearchParams; configurationId?: string } | { ok: false; error: string } {
  const cfg = readStripePortalConfigurationId(opts.env);
  if (!cfg.ok) {
    return { ok: false, error: cfg.error };
  }
  if (opts.mode === "live" && !cfg.configurationId) {
    return {
      ok: false,
      error: "Stripe Billing Portal configuration is not pinned on this live environment.",
    };
  }
  const body = new URLSearchParams();
  body.set("customer", opts.customerId);
  body.set("return_url", opts.returnUrl);
  if (cfg.configurationId) {
    body.set("configuration", cfg.configurationId);
  }
  return { ok: true, body, configurationId: cfg.configurationId };
}

export function validateClerkSecretForIssuer(opts: {
  clerkSecretKey: string | null | undefined;
  issuerDomain: string | null | undefined;
}): { ok: true; mode: "live" | "test" } | { ok: false; error: string } {
  const key = opts.clerkSecretKey?.trim();
  if (!key) {
    return { ok: false, error: "CLERK_SECRET_KEY is empty" };
  }
  let mode: "live" | "test";
  if (/^sk_live_[A-Za-z0-9_-]{8,}$/.test(key)) {
    mode = "live";
  } else if (/^sk_test_[A-Za-z0-9_-]{8,}$/.test(key)) {
    mode = "test";
  } else {
    return { ok: false, error: "CLERK_SECRET_KEY format is invalid" };
  }

  const issuerRaw = opts.issuerDomain?.trim() || "";
  if (!issuerRaw) {
    if (mode === "live") {
      return { ok: false, error: "Live CLERK_SECRET_KEY requires production CLERK_JWT_ISSUER_DOMAIN" };
    }
    return { ok: true, mode };
  }

  let parsedIssuer: URL;
  try {
    parsedIssuer = new URL(issuerRaw);
  } catch {
    return { ok: false, error: "CLERK_JWT_ISSUER_DOMAIN is invalid" };
  }
  const host = parsedIssuer.hostname.toLowerCase();
  const isDevIssuer =
    host.endsWith(".clerk.accounts.dev") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1";
  if (mode === "live" && parsedIssuer.protocol !== "https:") {
    return { ok: false, error: "Live CLERK_SECRET_KEY requires an https:// CLERK_JWT_ISSUER_DOMAIN" };
  }
  if (isDevIssuer && mode === "live") {
    return { ok: false, error: "Live CLERK_SECRET_KEY cannot target a dev Clerk issuer" };
  }
  if (!isDevIssuer && mode === "test") {
    return { ok: false, error: "Test CLERK_SECRET_KEY cannot target a production Clerk issuer" };
  }
  return { ok: true, mode };
}

export const CLERK_SEAT_SYNC_RETRY_DELAYS_MS = [5_000, 20_000, 60_000, 180_000] as const;
const MAX_CLERK_RETRY_DELAY_MS = 300_000;

export type ClerkSeatSyncClassification =
  | { outcome: "ok" }
  | { outcome: "blocked_422"; clearSyncedSeats: false }
  | {
      outcome: "retry";
      clearSyncedSeats: boolean;
      retryDelayMs: number;
      nextAttempt: number;
      forwardForce: boolean;
    }
  | { outcome: "failed"; clearSyncedSeats: boolean };

/**
 * Pure response classifier for Clerk `PATCH /v1/organizations/{id}` seat-limit sync.
 * Preserves `force: true` across retries, clears cached `clerkSyncedSeats` on ambiguous
 * outcomes (timeout/5xx) or forced 429s, and respects numeric `Retry-After` up to 5 min.
 */
export function classifyClerkSeatSyncResponse(opts: {
  status: number | null;
  attempt: number;
  force?: boolean;
  retryAfterHeader?: string | null;
  retryDelaysMs?: readonly number[];
}): ClerkSeatSyncClassification {
  const { status, attempt } = opts;
  const force = Boolean(opts.force);
  const delays = opts.retryDelaysMs ?? CLERK_SEAT_SYNC_RETRY_DELAYS_MS;

  if (status !== null && status >= 200 && status < 300) {
    return { outcome: "ok" };
  }
  if (status === 422) {
    return { outcome: "blocked_422", clearSyncedSeats: false };
  }

  const isAmbiguous = status === null || status >= 500;
  const isTransient = status === null || status === 429 || status >= 500;
  const clearSyncedSeats = isAmbiguous || (status === 429 && force);

  if (isTransient && attempt >= 0 && attempt < delays.length) {
    const baseDelay = delays[attempt]!;
    let retryDelayMs = baseDelay;
    const rawRetryAfter = opts.retryAfterHeader?.trim();
    if (rawRetryAfter && /^\d+$/.test(rawRetryAfter)) {
      const secs = Number(rawRetryAfter);
      if (Number.isFinite(secs) && secs > 0) {
        retryDelayMs = Math.min(Math.max(baseDelay, secs * 1000), MAX_CLERK_RETRY_DELAY_MS);
      }
    }
    return {
      outcome: "retry",
      clearSyncedSeats,
      retryDelayMs,
      nextAttempt: attempt + 1,
      forwardForce: force,
    };
  }

  return { outcome: "failed", clearSyncedSeats };
}

export type ClerkOrgSeatLimitRequestResult =
  | {
      ok: true;
      url: string;
      headers: Record<string, string>;
      body: string;
    }
  | { ok: false; skipped: true; error: string }
  | { ok: false; skipped: false; error: string };

/**
 * Pure request validator & builder for Clerk `PATCH /v1/organizations/{id}`.
 * Rejects `0` (Clerk unlimited sentinel) and enforces bounds `1..500`.
 */
export function buildClerkOrgSeatLimitRequest(opts: {
  clerkOrgId: string;
  maxAllowedMemberships: number;
  secretKey: string | null | undefined;
  issuerDomain?: string | null | undefined;
}): ClerkOrgSeatLimitRequestResult {
  const secret = opts.secretKey?.trim();
  if (!secret) {
    return { ok: false, skipped: true, error: "CLERK_SECRET_KEY is not configured" };
  }
  const keyCheck = validateClerkSecretForIssuer({
    clerkSecretKey: secret,
    issuerDomain: opts.issuerDomain,
  });
  if (!keyCheck.ok) {
    return { ok: false, skipped: false, error: keyCheck.error };
  }
  const orgId = opts.clerkOrgId.trim();
  if (!/^org_[A-Za-z0-9]{4,128}$/.test(orgId)) {
    return { ok: false, skipped: false, error: "Invalid Clerk organization ID" };
  }
  if (
    !Number.isSafeInteger(opts.maxAllowedMemberships) ||
    opts.maxAllowedMemberships < 1 ||
    opts.maxAllowedMemberships > 500
  ) {
    return {
      ok: false,
      skipped: false,
      error: "maxAllowedMemberships must be an integer between 1 and 500",
    };
  }
  return {
    ok: true,
    url: `https://api.clerk.com/v1/organizations/${encodeURIComponent(orgId)}`,
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      max_allowed_memberships: opts.maxAllowedMemberships,
    }),
  };
}

function planFromMeta(meta: Record<string, string> | undefined): BillingPlanId | undefined {
  const p = meta?.plan;
  return isPlanId(p) ? p : undefined;
}

function stringOrId(val: unknown): string | undefined {
  if (typeof val === "string" && val.trim()) return val.trim();
  if (val && typeof val === "object" && "id" in val && typeof (val as { id?: unknown }).id === "string") {
    const id = (val as { id: string }).id.trim();
    return id || undefined;
  }
  return undefined;
}

/**
 * Extract billing fields from Stripe webhook events (both legacy and 2025-03-31.basil+ shapes).
 */
export function normalizeStripeEvent(
  event: {
    type: string;
    created?: number;
    data?: { object?: Record<string, unknown> };
  },
  priceMap: StripePriceMap = readStripePriceMapFromEnv(),
  nowMs: number = Date.now(),
): NormalizedStripeBilling {
  const type = event.type;
  const eventCreated = typeof event.created === "number" ? event.created : undefined;
  const obj = (event.data?.object ?? {}) as Record<string, unknown>;
  const meta = (obj.metadata ?? {}) as Record<string, string>;

  if (type === "checkout.session.completed") {
    const mode = obj.mode as string | undefined;
    const paymentStatus = obj.payment_status as string | undefined;
    if ((mode && mode !== "subscription") || paymentStatus === "unpaid") {
      return { type, eventCreated, ignored: true };
    }
    const agencyId =
      (typeof obj.client_reference_id === "string" ? obj.client_reference_id : undefined) ??
      meta.agencyId;
    const subId = stringOrId(obj.subscription);
    const customerId = stringOrId(obj.customer);
    return {
      type,
      eventCreated,
      agencyId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subId,
      plan: planFromMeta(meta),
      status: "active",
      currentPeriodEnd: nowMs + 30 * 864e5,
      provisional: true,
    };
  }

  if (
    type === "customer.subscription.created" ||
    type === "customer.subscription.updated" ||
    type === "customer.subscription.deleted"
  ) {
    const subMeta = (obj.metadata ?? {}) as Record<string, string>;
    const items = obj.items as
      | { data?: { price?: { id?: string }; current_period_end?: number }[] }
      | undefined;
    const firstItem = items?.data?.[0];
    const priceId = firstItem?.price?.id;
    // Price ID takes precedence over metadata.plan so Billing Portal plan changes always sync.
    // On subscription.updated/deleted, never fall back to stale Checkout metadata even if priceId is omitted.
    const planFromPrice = resolvePlanFromPriceId(priceId, priceMap);
    const plan =
      planFromPrice ??
      (type === "customer.subscription.created" ? planFromMeta(subMeta) : undefined);

    // Stripe 2025-03-31.basil+ moved current_period_end to subscription items.
    const rawPeriodEnd =
      typeof obj.current_period_end === "number"
        ? obj.current_period_end
        : typeof firstItem?.current_period_end === "number"
          ? firstItem.current_period_end
          : undefined;
    const status =
      type === "customer.subscription.deleted"
        ? ("canceled" as const)
        : mapStripeStatus(obj.status as string | undefined);

    const cancelAtPeriodEnd =
      type === "customer.subscription.deleted" || status === "canceled"
        ? false
        : typeof obj.cancel_at_period_end === "boolean" || typeof obj.cancel_at === "number"
          ? Boolean(obj.cancel_at_period_end || (typeof obj.cancel_at === "number" && obj.cancel_at > 0))
          : undefined;

    return {
      type,
      eventCreated,
      agencyId: subMeta.agencyId,
      stripeCustomerId: stringOrId(obj.customer),
      stripeSubscriptionId: stringOrId(obj.id),
      plan,
      status,
      currentPeriodEnd: rawPeriodEnd !== undefined ? rawPeriodEnd * 1000 : undefined,
      cancelAtPeriodEnd,
    };
  }

  if (type === "invoice.payment_failed" || type === "invoice.paid") {
    const parent = obj.parent as
      | { subscription_details?: { subscription?: unknown; metadata?: Record<string, string> } }
      | undefined;
    const subDetails = obj.subscription_details as
      | { metadata?: Record<string, string> }
      | undefined;
    type InvoiceLine = {
      amount?: number;
      proration?: boolean;
      metadata?: Record<string, string>;
      price?: { id?: string };
      plan?: { id?: string };
      pricing?: { price_details?: { price?: string } };
      parent?: {
        subscription_item_details?: { proration?: boolean };
        invoice_item_details?: { proration?: boolean };
      };
      period?: { end?: number };
    };
    const lines = obj.lines as { data?: InvoiceLine[] } | undefined;
    const allLines = lines?.data ?? [];
    const nonProrationLines = allLines.filter(
      (line) =>
        line.proration !== true &&
        line.parent?.subscription_item_details?.proration !== true &&
        line.parent?.invoice_item_details?.proration !== true &&
        (typeof line.amount !== "number" || line.amount >= 0),
    );
    const positiveAmountLines = allLines.filter(
      (line) => typeof line.amount === "number" && line.amount > 0,
    );
    const nonNegativeOrUnpricedLines = allLines.filter(
      (line) => typeof line.amount !== "number" || line.amount >= 0,
    );
    // 3-tier selection handles both renewal invoices and mid-cycle all-proration Portal switches
    // (where unused-time credit is negative and the new tier charge is positive with equal period.end).
    // Never fall back to pure negative unused-time credit lines (those must not overwrite plan/period).
    const candidateLines =
      nonProrationLines.length > 0
        ? nonProrationLines
        : positiveAmountLines.length > 0
          ? positiveAmountLines
          : nonNegativeOrUnpricedLines;
    // Prefer line with the latest period.end, breaking ties by descending amount.
    const primaryLine = candidateLines
      .slice()
      .sort((a, b) => {
        const endDiff = (b.period?.end ?? 0) - (a.period?.end ?? 0);
        if (endDiff !== 0) return endDiff;
        return (b.amount ?? 0) - (a.amount ?? 0);
      })[0];

    const mergedMeta: Record<string, string> = {
      ...meta,
      ...((primaryLine ?? allLines[0])?.metadata ?? {}),
      ...(subDetails?.metadata ?? {}),
      ...(parent?.subscription_details?.metadata ?? {}),
    };

    const subId =
      stringOrId(parent?.subscription_details?.subscription) ?? stringOrId(obj.subscription);
    const priceId =
      primaryLine?.pricing?.price_details?.price ??
      primaryLine?.price?.id ??
      primaryLine?.plan?.id;
    // Resolve invoice plan strictly from authoritative Stripe Price ID (never stale Checkout metadata)
    const plan = resolvePlanFromPriceId(priceId, priceMap);

    if (type === "invoice.payment_failed") {
      // Never fabricate currentPeriodEnd = Date.now(); preserve existing renewal period.
      return {
        type,
        eventCreated,
        agencyId: mergedMeta.agencyId,
        stripeCustomerId: stringOrId(obj.customer),
        stripeSubscriptionId: subId,
        plan,
        status: "past_due",
        currentPeriodEnd: undefined,
      };
    }

    // invoice.paid: $0 invoices (initial trial OR trial/credit subscription_update, including negative credit totals)
    // must NOT overwrite `trialing` or `past_due` with `active`.
    const amountPaid = typeof obj.amount_paid === "number" ? obj.amount_paid : undefined;
    const total = typeof obj.total === "number" ? obj.total : undefined;
    const isZeroInvoice = amountPaid === 0 && (total === undefined || total <= 0);
    const linePeriodEnd =
      typeof primaryLine?.period?.end === "number" ? primaryLine.period.end * 1000 : undefined;

    return {
      type,
      eventCreated,
      agencyId: mergedMeta.agencyId,
      stripeCustomerId: stringOrId(obj.customer),
      stripeSubscriptionId: subId,
      plan,
      status: isZeroInvoice ? undefined : "active",
      currentPeriodEnd: linePeriodEnd,
    };
  }

  return { type, eventCreated };
}

/**
 * Determine whether a normalized event carries enough billing data to dispatch to `applyStripeEvent`.
 */
export function shouldDispatchStripeEvent(n: NormalizedStripeBilling): boolean {
  if (n.ignored) return false;
  if (!n.stripeSubscriptionId) return false;
  if (n.status) return true;
  if (n.type === "invoice.paid" && n.currentPeriodEnd != null) return true;
  return false;
}

/**
 * Pure state-transition decision for applying a normalized Stripe event against an existing
 * subscription row (matched by `by_stripeSub` or `by_agency`).
 */
export function computeSubscriptionTransition(
  existing: ExistingSubscriptionLike | null,
  incoming: NormalizedStripeBilling,
  nowMs: number = Date.now(),
): SubscriptionTransitionResult {
  if (incoming.ignored) {
    return { action: "noop", reason: "ignored", recordIdempotency: true };
  }
  if (!incoming.stripeSubscriptionId) {
    return { action: "noop", reason: "incomplete_payload", recordIdempotency: false };
  }

  if (existing) {
    const sameSub = existing.stripeSubscriptionId === incoming.stripeSubscriptionId;
    const existingIsMock = existing.stripeSubscriptionId.startsWith("sub_mock_");

    const isSameSubTerminalDelete =
      sameSub && incoming.type === "customer.subscription.deleted";

    // 1. Out-of-order guard runs BEFORE any patch or replacement (except terminal delete for sameSub).
    if (
      !isSameSubTerminalDelete &&
      existing.lastStripeEventCreated != null &&
      incoming.eventCreated != null &&
      incoming.eventCreated < existing.lastStripeEventCreated
    ) {
      return { action: "noop", reason: "stale", recordIdempotency: true };
    }

    if (sameSub) {
      // 2. checkout.session.completed arriving after customer.subscription.* is a no-op.
      if (incoming.provisional || incoming.type === "checkout.session.completed") {
        return { action: "noop", reason: "already_synced", recordIdempotency: true };
      }
      // 3. `canceled` is terminal for a given Stripe subscription ID (handles same-second races).
      if (existing.status === "canceled") {
        return { action: "noop", reason: "terminal_canceled", recordIdempotency: true };
      }

      const patch: {
        stripeCustomerId?: string;
        plan?: BillingPlanId;
        status?: BillingStatus;
        currentPeriodEnd?: number;
        lastStripeEventCreated?: number;
        cancelAtPeriodEnd?: boolean;
      } = {};
      if (incoming.stripeCustomerId) patch.stripeCustomerId = incoming.stripeCustomerId;
      if (incoming.plan) patch.plan = incoming.plan;
      if (incoming.status) patch.status = incoming.status;
      if (incoming.currentPeriodEnd != null) patch.currentPeriodEnd = incoming.currentPeriodEnd;
      if (incoming.cancelAtPeriodEnd !== undefined) {
        patch.cancelAtPeriodEnd = incoming.cancelAtPeriodEnd;
      }
      if (incoming.eventCreated != null) {
        patch.lastStripeEventCreated = Math.max(
          existing.lastStripeEventCreated ?? 0,
          incoming.eventCreated,
        );
      }

      return {
        action: "patch",
        patch,
        effectivePlan: incoming.plan ?? existing.plan,
        effectiveStatus: incoming.status ?? existing.status,
      };
    }

    // Existing row belongs to the same agency but a DIFFERENT subscription ID.
    const isNewSubscriptionEvent =
      incoming.type === "checkout.session.completed" ||
      incoming.type === "customer.subscription.created";

    // Only allow replacing a real subscription when it is already canceled AND this is a new sub event.
    if (!existingIsMock && (!isNewSubscriptionEvent || existing.status !== "canceled")) {
      return { action: "noop", reason: "stale_subscription", recordIdempotency: true };
    }

    if (!incoming.stripeCustomerId || !incoming.plan || !incoming.status) {
      return { action: "noop", reason: "incomplete_payload", recordIdempotency: false };
    }

    const isProvisional = Boolean(
      incoming.provisional || incoming.type === "checkout.session.completed",
    );
    const periodEnd = incoming.currentPeriodEnd ?? nowMs + 30 * 864e5;
    return {
      action: "patch",
      patch: {
        stripeCustomerId: incoming.stripeCustomerId,
        stripeSubscriptionId: incoming.stripeSubscriptionId,
        plan: incoming.plan,
        status: incoming.status,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: incoming.cancelAtPeriodEnd ?? false,
        // Keep existing high-water timestamp on provisional checkout so delayed sub_old events stay blocked.
        lastStripeEventCreated: isProvisional
          ? existing.lastStripeEventCreated
          : incoming.eventCreated,
      },
      effectivePlan: incoming.plan,
      effectiveStatus: incoming.status,
    };
  }

  // No existing row found: full insert requires complete metadata.
  if (
    !incoming.agencyId ||
    !incoming.stripeCustomerId ||
    !incoming.plan ||
    !incoming.status
  ) {
    return { action: "noop", reason: "incomplete_payload", recordIdempotency: false };
  }

  const isProvisional = Boolean(
    incoming.provisional || incoming.type === "checkout.session.completed",
  );
  const periodEnd = incoming.currentPeriodEnd ?? nowMs + 30 * 864e5;
  return {
    action: "insert",
    doc: {
      stripeCustomerId: incoming.stripeCustomerId,
      stripeSubscriptionId: incoming.stripeSubscriptionId,
      plan: incoming.plan,
      status: incoming.status,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: incoming.cancelAtPeriodEnd ?? false,
      lastStripeEventCreated: isProvisional ? undefined : incoming.eventCreated,
    },
    effectivePlan: incoming.plan,
    effectiveStatus: incoming.status,
  };
}
