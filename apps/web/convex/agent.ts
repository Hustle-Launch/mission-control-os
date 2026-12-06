import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import {
  getAgencyByClerkOrg,
  requireAgencyAdmin,
  requireAgencyOrg,
} from "./lib/auth";
import { generateAgentRefreshToken, sha256Hex } from "./lib/security";

/** Issue cryptographically strong per-agency Agent refresh token (Admin-only, ADR-0016). */
export const issueToken = mutation({
  args: {
    deviceLabel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { agency, identity } = await requireAgencyAdmin(ctx);

    const refreshToken = generateAgentRefreshToken();
    const refreshHash = await sha256Hex(refreshToken);

    // Revoke previous tokens for this user+agency (single active device simplify)
    const existing = await ctx.db
      .query("agentTokens")
      .withIndex("by_user", (q) => q.eq("clerkUserId", identity.subject))
      .collect();
    for (const t of existing) {
      if (t.agencyId === agency._id) {
        await ctx.db.delete(t._id);
      }
    }

    await ctx.db.insert("agentTokens", {
      clerkUserId: identity.subject,
      agencyId: agency._id,
      refreshHash,
      deviceLabel: args.deviceLabel?.trim() || "desktop",
    });

    return {
      refreshToken,
      agencyId: agency._id,
      expiresIn: 60 * 60 * 24 * 90, // 90d policy hint
      tokenType: "agent_refresh",
    };
  },
});

/** List active agent tokens for the current user in the active agency (never exposes refreshHash). */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const { clerkOrgId, identity } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];

    const rows = await ctx.db
      .query("agentTokens")
      .withIndex("by_user", (q) => q.eq("clerkUserId", identity.subject))
      .collect();
    return rows
      .filter((t) => t.agencyId === agency._id)
      .map((t) => ({
        id: t._id,
        agencyId: t.agencyId,
        deviceLabel: t.deviceLabel,
      }));
  },
});

export const revoke = mutation({
  args: { tokenId: v.optional(v.id("agentTokens")) },
  handler: async (ctx, args) => {
    const { clerkOrgId, identity } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return { ok: true, revoked: 0 };

    if (args.tokenId) {
      const row = await ctx.db.get(args.tokenId);
      if (
        row &&
        row.clerkUserId === identity.subject &&
        row.agencyId === agency._id
      ) {
        await ctx.db.delete(args.tokenId);
        return { ok: true, revoked: 1 };
      }
      return { ok: true, revoked: 0 };
    }

    const rows = await ctx.db
      .query("agentTokens")
      .withIndex("by_user", (q) => q.eq("clerkUserId", identity.subject))
      .collect();
    const scoped = rows.filter((t) => t.agencyId === agency._id);
    for (const t of scoped) await ctx.db.delete(t._id);
    return { ok: true, revoked: scoped.length };
  },
});

/** Internal: look up a per-agency agent token by SHA-256 hash for HTTP auth. */
export const verifyTokenInternal = internalQuery({
  args: { refreshHash: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("agentTokens")
      .withIndex("by_refreshHash", (q) => q.eq("refreshHash", args.refreshHash))
      .unique();
    if (!row) return null;
    return {
      id: row._id,
      agencyId: row.agencyId,
      clerkUserId: row.clerkUserId,
      deviceLabel: row.deviceLabel,
    };
  },
});
