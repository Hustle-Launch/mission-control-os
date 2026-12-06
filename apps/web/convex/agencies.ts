import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getAgencyByClerkOrg,
  orgClaims,
  requireAgencyAdmin,
  requireAgencyOrg,
} from "./lib/auth";
import type { Id } from "./_generated/dataModel";

/** Current Agency row for active Clerk org (creates nothing). */
export const getMine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const { orgId } = orgClaims(identity as Record<string, unknown>);
    if (!orgId) return null;
    return getAgencyByClerkOrg(ctx, orgId);
  },
});

/**
 * Ensure Agency exists for active Clerk Organization.
 * Also seeds and self-heals Self Client + Agency/Self Client CRM workspaces (ADR-0040).
 */
export const ensureMine = mutation({
  args: {
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId, orgName, isAdmin } = await requireAgencyOrg(ctx);
    const trimmedName = args.name?.trim();
    const existing = await getAgencyByClerkOrg(ctx, clerkOrgId);

    if (existing) {
      const prevName = existing.name;
      let currentName = existing.name;
      if (trimmedName && trimmedName !== existing.name && isAdmin) {
        await ctx.db.patch(existing._id, { name: trimmedName });
        currentName = trimmedName;
      }

      // Self-heal missing Self Client and required CRM workspaces
      const existingSelf = await ctx.db
        .query("clients")
        .withIndex("by_agency_self", (q) =>
          q.eq("agencyId", existing._id).eq("isSelf", true),
        )
        .first();
      let selfClientId: Id<"clients">;
      if (existingSelf) {
        selfClientId = existingSelf._id;
        if (currentName !== prevName && existingSelf.name === prevName) {
          await ctx.db.patch(existingSelf._id, { name: currentName });
        }
      } else {
        selfClientId = await ctx.db.insert("clients", {
          agencyId: existing._id,
          name: currentName,
          isSelf: true,
        });
      }

      const workspaces = await ctx.db
        .query("crmWorkspaces")
        .withIndex("by_agency", (q) => q.eq("agencyId", existing._id))
        .collect();
      if (!workspaces.some((w) => w.kind === "agency")) {
        await ctx.db.insert("crmWorkspaces", {
          kind: "agency",
          agencyId: existing._id,
        });
      }
      if (!workspaces.some((w) => w.kind === "client" && w.clientId === selfClientId)) {
        await ctx.db.insert("crmWorkspaces", {
          kind: "client",
          agencyId: existing._id,
          clientId: selfClientId,
        });
      }

      return { agencyId: existing._id, created: false, selfClientId };
    }

    const name = (isAdmin ? trimmedName : undefined) || orgName?.trim() || "My Agency";

    const agencyId = await ctx.db.insert("agencies", {
      clerkOrgId,
      name,
      onboardingStep: 0,
    });

    // Self Client — operator is first client (ADR-0040)
    const selfClientId = await ctx.db.insert("clients", {
      agencyId,
      name,
      isSelf: true,
    });

    // Agency CRM workspace
    await ctx.db.insert("crmWorkspaces", {
      kind: "agency",
      agencyId,
    });

    // Client CRM workspace for Self Client
    await ctx.db.insert("crmWorkspaces", {
      kind: "client",
      agencyId,
      clientId: selfClientId,
    });

    return { agencyId, created: true, selfClientId };
  },
});

const ONBOARDING_MAX_STEP = 8; // 0–7 active steps, 8 = completed

export const setOnboardingStep = mutation({
  args: { step: v.number() },
  handler: async (ctx, args) => {
    if (!Number.isInteger(args.step) || args.step < 0 || args.step > ONBOARDING_MAX_STEP) {
      throw new Error(`step must be an integer 0–${ONBOARDING_MAX_STEP}`);
    }
    const { agency } = await requireAgencyAdmin(ctx);
    const nextStep = Math.max(agency.onboardingStep ?? 0, args.step);
    await ctx.db.patch(agency._id, { onboardingStep: nextStep });
    return { ok: true, step: nextStep };
  },
});

/** Debug: current identity claims (no secrets). */
export const whoami = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { signedIn: false as const };
    const rec = identity as Record<string, unknown>;
    const { orgId, orgRole, orgName } = orgClaims(rec);
    return {
      signedIn: true as const,
      subject: identity.subject,
      email: (rec.email as string | undefined) ?? null,
      orgId: orgId ?? null,
      orgRole: orgRole ?? null,
      orgName: orgName ?? null,
    };
  },
});
