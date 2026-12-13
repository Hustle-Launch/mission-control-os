import { describe, expect, test } from "bun:test";
import {
  DEFAULT_FREE_SEATS,
  isPlanId,
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  resolvePlanSeats,
} from "../convex/lib/plans";
import { PLANS as BILLING_PLANS } from "../convex/billing";
import {
  FALLBACK_PLAN_META,
  getEffectiveSeatLimit,
  getPlanDisplayMeta,
} from "../src/lib/billing-ui";
import { handleApi } from "../src/server/api";
import {
  buildPathWithPlan,
  loadPlanIntent,
  reconcilePlanIntentSession,
  savePlanIntent,
  validatePlanSearch,
  validateSettingsSearch,
} from "../src/lib/plan-intent";

describe("Canonical plan pricing parity ($99 / $299 / $699)", () => {
  test("SSOT catalog matches locked schedule and labels", () => {
    expect(PLAN_ORDER).toEqual(["starter", "pro", "enterprise"]);
    expect(DEFAULT_FREE_SEATS).toBe(3);
    expect(PLANS.starter).toMatchObject({
      id: "starter",
      label: "Starter",
      priceMonthly: 99,
      seats: 3,
      featured: false,
    });
    expect(PLANS.pro).toMatchObject({
      id: "pro",
      label: "Agency Pro",
      priceMonthly: 299,
      seats: 15,
      featured: true,
    });
    expect(PLANS.enterprise).toMatchObject({
      id: "enterprise",
      label: "Enterprise",
      priceMonthly: 699,
      seats: 100,
      featured: false,
    });
  });

  test("billing.ts, billing-ui.ts, and /api/billing/mine dev stub stay in lockstep with plans.ts", async () => {
    expect(BILLING_PLANS).toEqual(PLANS);
    expect(FALLBACK_PLAN_META).toEqual(PLANS);
    for (const id of PLAN_ORDER) {
      expect(getPlanDisplayMeta(null, id)).toMatchObject({
        label: PLANS[id].label,
        priceMonthly: PLANS[id].priceMonthly,
        seats: PLANS[id].seats,
        summary: PLANS[id].summary,
        featured: PLANS[id].featured,
      });
    }

    const prevAllow = process.env.MC_ALLOW_MEMORY_API;
    const prevVercel = process.env.VERCEL_ENV;
    process.env.MC_ALLOW_MEMORY_API = "1";
    delete process.env.VERCEL_ENV;
    try {
      const res = await handleApi(
        new Request("http://127.0.0.1:5173/api/billing/mine", { method: "POST" }),
        "/api/billing/mine",
      );
      expect(res?.status).toBe(200);
      const body = (await res!.json()) as {
        ok: boolean;
        data: { catalog: typeof PLANS };
      };
      expect(body.ok).toBe(true);
      expect(body.data.catalog).toEqual(PLANS);
    } finally {
      if (prevAllow === undefined) delete process.env.MC_ALLOW_MEMORY_API;
      else process.env.MC_ALLOW_MEMORY_API = prevAllow;
      if (prevVercel === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercel;
    }
  });
});

describe("isPlanId, normalizePlanIntent, resolvePlanSeats & getEffectiveSeatLimit", () => {
  test("strictly allowlists plan IDs and rejects prototype keys", () => {
    expect(isPlanId("starter")).toBe(true);
    expect(isPlanId("pro")).toBe(true);
    expect(isPlanId("enterprise")).toBe(true);
    expect(isPlanId("toString")).toBe(false);
    expect(isPlanId("__proto__")).toBe(false);
    expect(isPlanId("constructor")).toBe(false);
    expect(isPlanId("free")).toBe(false);
    expect(isPlanId(null)).toBe(false);

    expect(normalizePlanIntent(" PRO ")).toBe("pro");
    expect(normalizePlanIntent("Enterprise")).toBe("enterprise");
    expect(normalizePlanIntent("invalid")).toBeNull();
    expect(normalizePlanIntent(123)).toBeNull();
  });

  test("grants paid tier seats strictly for active/trialing subscriptions", () => {
    expect(resolvePlanSeats("starter", "active")).toBe(3);
    expect(resolvePlanSeats("pro", "active")).toBe(15);
    expect(resolvePlanSeats("pro", "trialing")).toBe(15);
    expect(resolvePlanSeats("enterprise", "active")).toBe(100);
    expect(resolvePlanSeats("enterprise", "trialing")).toBe(100);

    // Unpaid / delinquent / canceled / empty states stay capped at DEFAULT_FREE_SEATS (3)
    expect(resolvePlanSeats("enterprise", "past_due")).toBe(3);
    expect(resolvePlanSeats("enterprise", "canceled")).toBe(3);
    expect(resolvePlanSeats("pro", "incomplete")).toBe(3);
    expect(resolvePlanSeats("pro", "paused")).toBe(3);
    expect(resolvePlanSeats("pro", "none")).toBe(3);
    expect(resolvePlanSeats(null, "active")).toBe(3);
    expect(resolvePlanSeats("toString", "active")).toBe(3);

    expect(getEffectiveSeatLimit(null)).toBe(3);
    expect(getEffectiveSeatLimit({ seatLimit: 15, plan: "pro", status: "active" })).toBe(15);
    expect(getEffectiveSeatLimit({ plan: "enterprise", status: "active" })).toBe(100);
    expect(getEffectiveSeatLimit({ plan: "enterprise", status: "canceled" })).toBe(3);
  });
});

describe("plan-intent validateSearch & buildPathWithPlan helpers", () => {
  test("validatePlanSearch preserves Clerk/OAuth params and drops invalid plan keys", () => {
    expect(
      validatePlanSearch({
        plan: "PRO",
        __clerk_ticket: "tok_123",
        code: "oauth_code",
      }),
    ).toEqual({
      plan: "pro",
      __clerk_ticket: "tok_123",
      code: "oauth_code",
    });

    expect(
      validatePlanSearch({
        plan: "__proto__",
        state: "abc",
      }),
    ).toEqual({
      state: "abc",
    });
  });

  test("validateSettingsSearch sanitizes plan, billing, and session_id without keeping garbage", () => {
    expect(
      validateSettingsSearch({
        plan: "enterprise",
        billing: "cancel",
        session_id: "cs_test_123",
        evil: "1",
      }),
    ).toEqual({
      plan: "enterprise",
      billing: "cancel",
      session_id: "cs_test_123",
    });

    expect(
      validateSettingsSearch({
        plan: "bad",
        billing: "refunded",
        session_id: "   ",
      }),
    ).toEqual({});
  });

  test("buildPathWithPlan only interpolates allowlisted plan IDs", () => {
    expect(buildPathWithPlan("/onboarding", "pro")).toBe("/onboarding?plan=pro");
    expect(buildPathWithPlan("/app/settings?billing=cancel", "starter")).toBe(
      "/app/settings?billing=cancel&plan=starter",
    );
    expect(buildPathWithPlan("/app", null)).toBe("/app");
    expect(buildPathWithPlan("/app", "javascript:alert(1)" as never)).toBe("/app");
  });

  test("reconcilePlanIntentSession preserves anonymous & initial null->orgId while clearing sign-out and orgA->orgB", () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    try {
      // 1. Anonymous user picking a plan on `/` -> `/sign-up?plan=pro` keeps intent
      savePlanIntent("pro");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 2. Signed in before org exists (null orgId) keeps intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: null,
      });
      expect(loadPlanIntent()).toBe("pro");

      // 3. Initial org activation (null -> org_A) keeps intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_A",
      });
      expect(loadPlanIntent()).toBe("pro");

      // 4. Real org-to-org switch (org_A -> org_B) clears intent
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: true,
        pendingOrgTask: false,
        userId: "user_1",
        orgId: "org_B",
      });
      expect(loadPlanIntent()).toBeNull();

      // 5. Signed-in -> signed-out clears intent (covers UserButton hard-reload sign-out)
      savePlanIntent("enterprise");
      reconcilePlanIntentSession({
        isLoaded: true,
        isSignedIn: false,
        pendingOrgTask: false,
        userId: null,
        orgId: null,
      });
      expect(loadPlanIntent()).toBeNull();
    } finally {
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
