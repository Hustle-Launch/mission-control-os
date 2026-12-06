import { v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import {
  getAgencyByClerkOrg,
  requireActionAgencyAdmin,
  requireAgencyAdmin,
  requireAgencyOrg,
} from "./lib/auth";
import {
  getAllowedOrigins,
  getAppUrl,
  validateSameOriginUrl,
} from "./lib/security";
import {
  classifyStripeMode,
  computeSubscriptionTransition,
  hasActiveRealStripeSubscription,
  isLiveAppUrlSafe,
  readStripePriceMapFromEnv,
  resolvePlanFromPriceId,
  type ExistingSubscriptionLike,
} from "./lib/stripeWebhook";
import type { Id } from "./_generated/dataModel";

/**
 * Direct Stripe subscription billing (ADR-0001 / ADR-0031).
 * Checkout + Customer Portal via Stripe REST; webhook -> applyStripeEvent.
 * Authoritative billed prices come from Stripe Price IDs (STRIPE_PRICE_*).
 * See docs/billing-stripe.md and docs/launch-blockers.md for price-table notes.
 */

export const PLANS = {
  starter: { label: "Starter", priceMonthly: 99, seats: 3 },
  pro: { label: "Agency Pro", priceMonthly: 299, seats: 15 },
  enterprise: { label: "Enterprise", priceMonthly: 699, seats: 100 },
} as const;

export type PlanId = keyof typeof PLANS;

const STRIPE_TIMEOUT_MS = 15_000;

/** Map plan -> Stripe Price id from Convex env (STRIPE_PRICE_STARTER, ...). */
export function priceIdForPlan(plan: PlanId): string | null {
  const map = readStripePriceMapFromEnv();
  return map[plan] ?? null;
}

export function planFromPriceId(priceId: string): PlanId | null {
  return resolvePlanFromPriceId(priceId, readStripePriceMapFromEnv()) ?? null;
}

function stripeSecret(): string | null {
  return process.env.STRIPE_SECRET_KEY?.trim() || null;
}

async function fetchStripe(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STRIPE_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export const getMine = query({
  args: {},
  handler: async (ctx) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return null;

    const secret = stripeSecret();
    const stripeConfigured = Boolean(secret);
    const stripeMode = classifyStripeMode(secret);

    const sub = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .unique();
    if (!sub) {
      return {
        plan: null as PlanId | null,
        status: "none" as const,
        catalog: PLANS,
        currentPeriodEnd: null as number | null,
        stripeCustomerId: null as string | null,
        stripeSubscriptionId: null as string | null,
        hasCustomer: false,
        hasLiveSubscription: false,
        cancelAtPeriodEnd: false,
        stripeConfigured,
        stripeMode,
      };
    }
    return {
      plan: sub.plan as PlanId,
      status: sub.status,
      catalog: PLANS,
      currentPeriodEnd: sub.currentPeriodEnd,
      stripeCustomerId: sub.stripeCustomerId,
      stripeSubscriptionId: sub.stripeSubscriptionId,
      hasCustomer: Boolean(
        sub.stripeCustomerId && !sub.stripeCustomerId.startsWith("cus_mock_"),
      ),
      hasLiveSubscription: Boolean(
        sub.stripeSubscriptionId && !sub.stripeSubscriptionId.startsWith("sub_mock_"),
      ),
      cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
      stripeConfigured,
      stripeMode,
    };
  },
});

/**
 * Stripe Checkout Session (subscription mode).
 * Env: STRIPE_SECRET_KEY, STRIPE_PRICE_STARTER|PRO|ENTERPRISE, MC_APP_URL.
 */
export type CheckoutSessionResult =
  | { ok: true; sessionId?: string; url: string }
  | { ok: false; error: string; mockSuggested?: boolean; usePortal?: true };

export const createCheckoutSession = action({
  args: {
    plan: v.union(v.literal("starter"), v.literal("pro"), v.literal("enterprise")),
    successUrl: v.optional(v.string()),
    cancelUrl: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<CheckoutSessionResult> => {
    const { clerkOrgId: orgId, email } = await requireActionAgencyAdmin(ctx);

    const secret = stripeSecret();
    if (!secret) {
      return {
        ok: false as const,
        error: "Stripe billing is not configured on this environment.",
        mockSuggested: true,
      };
    }

    const mode = classifyStripeMode(secret);
    if (mode === "invalid") {
      return {
        ok: false as const,
        error: "Stripe API key format is invalid.",
        mockSuggested: false,
      };
    }

    const priceId = priceIdForPlan(args.plan);
    if (!priceId) {
      return {
        ok: false as const,
        error: `Billing price for "${args.plan}" is not configured yet.`,
        mockSuggested: false,
      };
    }

    const appUrl = getAppUrl();
    const liveSafety = isLiveAppUrlSafe(mode, appUrl);
    if (!liveSafety.ok) {
      return {
        ok: false as const,
        error: liveSafety.error,
        mockSuggested: false,
      };
    }

    const allowedOrigins = getAllowedOrigins();
    let successUrl = `${appUrl}/app/settings?billing=success&plan=${args.plan}&session_id={CHECKOUT_SESSION_ID}`;
    if (args.successUrl) {
      const checked = validateSameOriginUrl(args.successUrl, allowedOrigins);
      if (!checked.ok) {
        return { ok: false as const, error: `Invalid successUrl: ${checked.error}`, mockSuggested: false };
      }
      const urlSafe = isLiveAppUrlSafe(mode, checked.url);
      if (!urlSafe.ok) {
        return { ok: false as const, error: urlSafe.error, mockSuggested: false };
      }
      successUrl = checked.url;
    }

    let cancelUrl = `${appUrl}/app/settings?billing=cancel`;
    if (args.cancelUrl) {
      const checked = validateSameOriginUrl(args.cancelUrl, allowedOrigins);
      if (!checked.ok) {
        return { ok: false as const, error: `Invalid cancelUrl: ${checked.error}`, mockSuggested: false };
      }
      const urlSafe = isLiveAppUrlSafe(mode, checked.url);
      if (!urlSafe.ok) {
        return { ok: false as const, error: urlSafe.error, mockSuggested: false };
      }
      cancelUrl = checked.url;
    }

    const agency: { _id: Id<"agencies">; name: string; clerkOrgId: string } | null =
      await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
        clerkOrgId: orgId,
      });
    if (!agency) throw new Error("Agency not found — complete onboarding first");

    const existing: {
      stripeCustomerId: string;
      stripeSubscriptionId: string;
      status: string;
    } | null = await ctx.runQuery(internal.billing.getSubByAgencyInternal, {
      agencyId: agency._id,
    });
    if (hasActiveRealStripeSubscription(existing)) {
      return {
        ok: false as const,
        usePortal: true as const,
        error:
          existing?.status === "past_due"
            ? "Your subscription has a past-due payment. Update payment in the Billing Portal."
            : "An active subscription already exists. Manage or change your plan in the Billing Portal.",
        mockSuggested: false,
      };
    }

    const body = new URLSearchParams();
    body.set("mode", "subscription");
    body.set("success_url", successUrl);
    body.set("cancel_url", cancelUrl);
    body.set("line_items[0][price]", priceId);
    body.set("line_items[0][quantity]", "1");
    body.set("client_reference_id", agency._id);
    body.set("metadata[agencyId]", agency._id);
    body.set("metadata[plan]", args.plan);
    body.set("metadata[clerkOrgId]", orgId);
    body.set("subscription_data[metadata][agencyId]", agency._id);
    body.set("subscription_data[metadata][plan]", args.plan);
    if (email) body.set("customer_email", email);

    // Reuse existing real Stripe customer when present (e.g. re-subscribing after cancel)
    if (
      existing?.stripeCustomerId &&
      !existing.stripeCustomerId.startsWith("cus_mock_")
    ) {
      body.set("customer", existing.stripeCustomerId);
      body.delete("customer_email");
    }

    let res: Response;
    try {
      res = await fetchStripe("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
    } catch {
      return {
        ok: false as const,
        error: "Stripe Checkout request timed out or failed. Please try again.",
        mockSuggested: false,
      };
    }

    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      return {
        ok: false as const,
        error: json.error?.message ?? `Stripe Checkout HTTP ${res.status}`,
        mockSuggested: false,
      };
    }
    return {
      ok: true as const,
      sessionId: json.id,
      url: json.url,
    };
  },
});

/** Stripe Customer Billing Portal for plan changes / payment method. */
export const createPortalSession = action({
  args: {
    returnUrl: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
    const { clerkOrgId: orgId } = await requireActionAgencyAdmin(ctx);

    const secret = stripeSecret();
    if (!secret) {
      return { ok: false as const, error: "Stripe billing is not configured on this environment." };
    }

    const mode = classifyStripeMode(secret);
    if (mode === "invalid") {
      return { ok: false as const, error: "Stripe API key format is invalid." };
    }

    const appUrl = getAppUrl();
    const liveSafety = isLiveAppUrlSafe(mode, appUrl);
    if (!liveSafety.ok) {
      return { ok: false as const, error: liveSafety.error };
    }

    const allowedOrigins = getAllowedOrigins();
    let returnUrl = `${appUrl}/app/settings`;
    if (args.returnUrl) {
      const checked = validateSameOriginUrl(args.returnUrl, allowedOrigins);
      if (!checked.ok) {
        return { ok: false as const, error: `Invalid returnUrl: ${checked.error}` };
      }
      const urlSafe = isLiveAppUrlSafe(mode, checked.url);
      if (!urlSafe.ok) {
        return { ok: false as const, error: urlSafe.error };
      }
      returnUrl = checked.url;
    }

    const agency: { _id: Id<"agencies">; name: string; clerkOrgId: string } | null =
      await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
        clerkOrgId: orgId,
      });
    if (!agency) throw new Error("Agency not found");
    const existing: { stripeCustomerId: string } | null = await ctx.runQuery(
      internal.billing.getSubByAgencyInternal,
      {
        agencyId: agency._id,
      },
    );
    if (!existing?.stripeCustomerId || existing.stripeCustomerId.startsWith("cus_mock_")) {
      return { ok: false as const, error: "No Stripe customer found — start a checkout first." };
    }

    const body = new URLSearchParams();
    body.set("customer", existing.stripeCustomerId);
    body.set("return_url", returnUrl);

    let res: Response;
    try {
      res = await fetchStripe("https://api.stripe.com/v1/billing_portal/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
    } catch {
      return {
        ok: false as const,
        error: "Stripe Billing Portal request timed out or failed. Please try again.",
      };
    }

    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      return {
        ok: false as const,
        error: json.error?.message ?? `Stripe Portal HTTP ${res.status}`,
      };
    }
    return { ok: true as const, url: json.url };
  },
});

/** Internal: agency lookup for Checkout and other actions. */
export const getAgencyByClerkOrgInternal = internalQuery({
  args: { clerkOrgId: v.string() },
  handler: async (ctx, args) => {
    const agency = await getAgencyByClerkOrg(ctx, args.clerkOrgId);
    if (!agency) return null;
    return { _id: agency._id, name: agency.name, clerkOrgId: agency.clerkOrgId };
  },
});

export const getSubByAgencyInternal = internalQuery({
  args: { agencyId: v.id("agencies") },
  handler: async (ctx, args) => {
    return ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", args.agencyId))
      .unique();
  },
});

/**
 * Apply verified Stripe webhook event (from HTTP route after signature check).
 */
export const applyStripeEvent = internalMutation({
  args: {
    type: v.string(),
    eventId: v.optional(v.string()),
    eventCreated: v.optional(v.number()),
    agencyId: v.optional(v.string()),
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    plan: v.optional(
      v.union(v.literal("starter"), v.literal("pro"), v.literal("enterprise")),
    ),
    status: v.optional(
      v.union(
        v.literal("active"),
        v.literal("past_due"),
        v.literal("canceled"),
        v.literal("trialing"),
      ),
    ),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
    provisional: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // 1. Idempotency guard
    if (args.eventId) {
      const seen = await ctx.db
        .query("stripeWebhookEvents")
        .withIndex("by_event", (q) => q.eq("eventId", args.eventId!))
        .unique();
      if (seen) return { ok: true as const, reason: "duplicate" as const };
    }

    if (!args.stripeSubscriptionId) {
      return { ok: false as const, reason: "incomplete_payload" as const };
    }

    // 2. Safely normalize optional agencyId without throwing on malformed external input
    let normalizedAgencyId: Id<"agencies"> | null = null;
    if (args.agencyId) {
      normalizedAgencyId = ctx.db.normalizeId("agencies", args.agencyId);
      if (!normalizedAgencyId) {
        return { ok: false as const, reason: "invalid_agency_id" as const };
      }
    }

    // 3. Look up by stripeSubscriptionId first (handles partial invoice.* and subscription.* events)
    const byStripe = await ctx.db
      .query("subscriptions")
      .withIndex("by_stripeSub", (q) =>
        q.eq("stripeSubscriptionId", args.stripeSubscriptionId!),
      )
      .unique();

    let targetSub = byStripe;
    let resolvedAgencyId: Id<"agencies">;

    if (byStripe) {
      if (normalizedAgencyId && byStripe.agencyId !== normalizedAgencyId) {
        return { ok: false as const, reason: "agency_mismatch" as const };
      }
      resolvedAgencyId = byStripe.agencyId;
    } else {
      if (!normalizedAgencyId) {
        return { ok: false as const, reason: "subscription_not_found" as const };
      }
      const agency = await ctx.db.get(normalizedAgencyId);
      if (!agency) {
        return { ok: false as const, reason: "agency_not_found" as const };
      }
      resolvedAgencyId = agency._id;
      targetSub = await ctx.db
        .query("subscriptions")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .unique();
    }

    const existingLike: ExistingSubscriptionLike | null = targetSub
      ? {
          agencyId: String(targetSub.agencyId),
          stripeCustomerId: targetSub.stripeCustomerId,
          stripeSubscriptionId: targetSub.stripeSubscriptionId,
          plan: targetSub.plan,
          status: targetSub.status,
          currentPeriodEnd: targetSub.currentPeriodEnd,
          lastStripeEventCreated: targetSub.lastStripeEventCreated,
          cancelAtPeriodEnd: targetSub.cancelAtPeriodEnd,
        }
      : null;

    const transition = computeSubscriptionTransition(existingLike, {
      type: args.type,
      eventCreated: args.eventCreated,
      agencyId: String(resolvedAgencyId),
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      plan: args.plan,
      status: args.status,
      currentPeriodEnd: args.currentPeriodEnd,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd,
      provisional: args.provisional,
    });

    if (transition.action === "noop") {
      if (transition.recordIdempotency && args.eventId) {
        await ctx.db.insert("stripeWebhookEvents", {
          eventId: args.eventId,
          processedAt: Date.now(),
        });
      }
      return {
        ok: transition.recordIdempotency,
        reason: transition.reason,
      };
    }

    if (transition.action === "patch" && targetSub) {
      await ctx.db.patch(targetSub._id, transition.patch);
    } else if (transition.action === "insert") {
      await ctx.db.insert("subscriptions", {
        agencyId: resolvedAgencyId,
        ...transition.doc,
      });
    }

    await ctx.db.insert("activityEvents", {
      agencyId: resolvedAgencyId,
      kind: `billing.${args.type}`,
      message: `Stripe ${args.type}: ${transition.effectivePlan} → ${transition.effectiveStatus}`,
      entityType: "subscriptions",
      entityId: args.stripeSubscriptionId,
      createdAt: Date.now(),
    });

    if (args.eventId) {
      await ctx.db.insert("stripeWebhookEvents", {
        eventId: args.eventId,
        processedAt: Date.now(),
      });
    }

    return { ok: true as const };
  },
});

/**
 * Dev / ops mock: activate a plan without Stripe (settings UI).
 * Blocked whenever STRIPE_SECRET_KEY is configured.
 */
export const mockActivate = mutation({
  args: {
    plan: v.union(v.literal("starter"), v.literal("pro"), v.literal("enterprise")),
  },
  handler: async (ctx, args) => {
    if (stripeSecret()) {
      throw new Error("Mock activation is disabled when Stripe is configured — use Checkout.");
    }
    const { agency } = await requireAgencyAdmin(ctx);

    const existing = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .unique();

    const periodEnd = Date.now() + 30 * 864e5;
    if (existing) {
      await ctx.db.patch(existing._id, {
        stripeCustomerId: `cus_mock_${agency._id}`,
        stripeSubscriptionId: `sub_mock_${Date.now()}`,
        plan: args.plan,
        status: "active",
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      });
      return { id: existing._id, plan: args.plan, mock: true };
    }

    const id = await ctx.db.insert("subscriptions", {
      agencyId: agency._id,
      stripeCustomerId: `cus_mock_${agency._id}`,
      stripeSubscriptionId: `sub_mock_${Date.now()}`,
      plan: args.plan,
      status: "active",
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    });
    return { id, plan: args.plan, mock: true };
  },
});

/**
 * Mark canceled locally (mock/dev only when Stripe is configured).
 */
export const cancelMine = mutation({
  args: {},
  handler: async (ctx) => {
    const { agency } = await requireAgencyAdmin(ctx);
    const existing = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .unique();
    if (!existing) return { ok: false, reason: "no_subscription" as const };
    if (
      existing.stripeSubscriptionId &&
      !existing.stripeSubscriptionId.startsWith("sub_mock_")
    ) {
      throw new Error("Real Stripe subscriptions must be canceled via Stripe");
    }
    await ctx.db.patch(existing._id, { status: "canceled", cancelAtPeriodEnd: false });
    return { ok: true };
  },
});

export const markCanceledInternal = internalMutation({
  args: {
    agencyId: v.id("agencies"),
    stripeSubscriptionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", args.agencyId))
      .unique();
    if (!existing) return { ok: false as const };
    if (
      args.stripeSubscriptionId &&
      existing.stripeSubscriptionId !== args.stripeSubscriptionId
    ) {
      return { ok: false as const, reason: "subscription_mismatch" as const };
    }
    await ctx.db.patch(existing._id, { status: "canceled", cancelAtPeriodEnd: false });
    return { ok: true as const };
  },
});

/** Cancel at Stripe then patch local row (idempotent if already canceled). */
export const cancelViaStripe = action({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { clerkOrgId: orgId } = await requireActionAgencyAdmin(ctx);

    const secret = stripeSecret();
    if (!secret) {
      return { ok: false, error: "Stripe billing is not configured on this environment." };
    }
    const agency: { _id: Id<"agencies">; name: string; clerkOrgId: string } | null =
      await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
        clerkOrgId: orgId,
      });
    if (!agency) throw new Error("Agency not found");
    const existing = await ctx.runQuery(internal.billing.getSubByAgencyInternal, {
      agencyId: agency._id,
    });
    if (!existing?.stripeSubscriptionId || existing.stripeSubscriptionId.startsWith("sub_mock_")) {
      return { ok: false, error: "No live Stripe subscription" };
    }
    if (existing.status === "canceled") {
      return { ok: true };
    }

    let res: Response;
    try {
      res = await fetchStripe(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(existing.stripeSubscriptionId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${secret}` },
        },
      );
    } catch {
      return { ok: false, error: "Stripe cancel request timed out or failed. Please try again." };
    }

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return {
        ok: false,
        error: err.error?.message ?? `Stripe cancel HTTP ${res.status}`,
      };
    }
    await ctx.runMutation(internal.billing.markCanceledInternal, {
      agencyId: agency._id,
      stripeSubscriptionId: existing.stripeSubscriptionId,
    });
    return { ok: true };
  },
});

/** Stripe webhook / Trigger worker path — secret-gated HTTP only. */
export const upsertFromStripe = internalMutation({
  args: {
    agencyId: v.id("agencies"),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    plan: v.union(v.literal("starter"), v.literal("pro"), v.literal("enterprise")),
    status: v.union(
      v.literal("active"),
      v.literal("past_due"),
      v.literal("canceled"),
      v.literal("trialing"),
    ),
    currentPeriodEnd: v.number(),
  },
  handler: async (ctx, args) => {
    const byStripe = await ctx.db
      .query("subscriptions")
      .withIndex("by_stripeSub", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .unique();
    if (byStripe) {
      await ctx.db.patch(byStripe._id, {
        plan: args.plan,
        status: args.status,
        currentPeriodEnd: args.currentPeriodEnd,
        stripeCustomerId: args.stripeCustomerId,
      });
      return { id: byStripe._id };
    }
    const byAgency = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", args.agencyId))
      .unique();
    if (byAgency) {
      await ctx.db.patch(byAgency._id, {
        stripeCustomerId: args.stripeCustomerId,
        stripeSubscriptionId: args.stripeSubscriptionId,
        plan: args.plan,
        status: args.status,
        currentPeriodEnd: args.currentPeriodEnd,
      });
      return { id: byAgency._id };
    }
    const id = await ctx.db.insert("subscriptions", {
      agencyId: args.agencyId,
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      plan: args.plan,
      status: args.status,
      currentPeriodEnd: args.currentPeriodEnd,
    });
    return { id };
  },
});
