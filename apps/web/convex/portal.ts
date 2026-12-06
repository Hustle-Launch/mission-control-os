import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  extractVerifiedIdentityEmail,
  getActivePortalGrants,
  getAgencyByClerkOrg,
  requireAgencyAdmin,
  requireAgencyOrg,
  requireUser,
} from "./lib/auth";
import { isValidEmail } from "./lib/security";

/**
 * Client portal grants — Client Users are outside Agency Clerk Org (ADR-0026).
 * Authorization is Convex ACL only: invite binds userId/email -> Client.
 */

export const listGrants = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];

    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agency._id) return [];

    return ctx.db
      .query("portalGrants")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
  },
});

export const invite = mutation({
  args: {
    clientId: v.id("clients"),
    email: v.string(),
    role: v.union(v.literal("admin"), v.literal("member")),
  },
  handler: async (ctx, args) => {
    const { agency } = await requireAgencyAdmin(ctx);

    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agency._id) {
      throw new Error("client not found");
    }

    const email = args.email.trim().toLowerCase();
    if (!isValidEmail(email)) {
      throw new Error("Enter a valid email address");
    }

    // Idempotent invite: reuse existing grant for same client+email
    const existing = await ctx.db
      .query("portalGrants")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    const match = existing.find((g) => g.clientId === args.clientId);
    if (match) {
      await ctx.db.patch(match._id, { role: args.role });
      return { grantId: match._id, email, role: args.role, existing: true };
    }

    const grantId = await ctx.db.insert("portalGrants", {
      clientId: args.clientId,
      email,
      role: args.role,
    });

    // Allowlist entry for sign-in binding (ADR-0027)
    const allow = await ctx.db
      .query("portalAllowlist")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    if (!allow.some((a) => a.clientId === args.clientId)) {
      await ctx.db.insert("portalAllowlist", {
        clientId: args.clientId,
        email,
      });
    }

    return { grantId, email, role: args.role, existing: false };
  },
});

/** Revoke a Client Portal grant and matching allowlist entry (Admin-only). */
export const revoke = mutation({
  args: { grantId: v.id("portalGrants") },
  handler: async (ctx, args) => {
    const { agency } = await requireAgencyAdmin(ctx);
    const grant = await ctx.db.get(args.grantId);
    if (!grant) throw new Error("Portal grant not found");

    const client = await ctx.db.get(grant.clientId);
    if (!client || client.agencyId !== agency._id) {
      throw new Error("Portal grant not found");
    }

    const allowRows = await ctx.db
      .query("portalAllowlist")
      .withIndex("by_client", (q) => q.eq("clientId", grant.clientId))
      .collect();
    await Promise.all(
      allowRows
        .filter((a) => a.email.toLowerCase() === grant.email.toLowerCase())
        .map((a) => ctx.db.delete(a._id)),
    );
    await ctx.db.delete(grant._id);
    return { ok: true };
  },
});

/**
 * Grants for the signed-in user (portal session), enriched with clientName.
 * Works without Agency org membership.
 */
export const myGrants = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    return getActivePortalGrants(
      ctx,
      identity as { subject: string } & Record<string, unknown>,
    );
  },
});

/** Bind signed-in Clerk user (verified email) to matching unbound grants for existing clients. */
export const claimInvite = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireUser(ctx);
    const email = extractVerifiedIdentityEmail(identity as Record<string, unknown>);
    if (!email) {
      throw new Error("Verified user email required to claim portal invite");
    }

    const grants = await ctx.db
      .query("portalGrants")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    let claimed = 0;
    for (const g of grants) {
      if (g.clerkUserId) continue;
      const client = await ctx.db.get(g.clientId);
      if (!client) continue;
      await ctx.db.patch(g._id, { clerkUserId: identity.subject });
      claimed++;
    }
    return { claimed };
  },
});

export const listAllowlist = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];
    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agency._id) return [];
    return ctx.db
      .query("portalAllowlist")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
  },
});
