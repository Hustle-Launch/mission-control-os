import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyOrg } from "./lib/auth";
import { ensureCrmWorkspace, findCrmWorkspace } from "./lib/tenant";
import type { Id } from "./_generated/dataModel";

export const list = query({
  args: {
    workspaceId: v.optional(v.id("crmWorkspaces")),
    kind: v.optional(v.union(v.literal("agency"), v.literal("client"))),
    clientId: v.optional(v.id("clients")),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];
    const ws = await findCrmWorkspace(ctx, agency._id, args);
    if (!ws) return [];
    const rows = await ctx.db
      .query("opportunities")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
      .collect();
    return rows.map((o) => ({
      id: o._id,
      name: o.name,
      stage: o.stage,
      value: o.value,
      workspaceId: o.workspaceId,
    }));
  },
});

export const listCompanies = query({
  args: {
    workspaceId: v.optional(v.id("crmWorkspaces")),
    kind: v.optional(v.union(v.literal("agency"), v.literal("client"))),
    clientId: v.optional(v.id("clients")),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];
    const ws = await findCrmWorkspace(ctx, agency._id, args);
    if (!ws) return [];
    const rows = await ctx.db
      .query("companies")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
      .collect();
    return rows.map((c) => ({
      id: c._id,
      name: c.name,
      domain: c.domain,
      workspaceId: c.workspaceId,
    }));
  },
});

export const addCompany = mutation({
  args: {
    kind: v.optional(v.union(v.literal("agency"), v.literal("client"))),
    clientId: v.optional(v.id("clients")),
    name: v.string(),
    domain: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");
    const name = args.name.trim();
    if (!name) throw new Error("name required");
    const ws = await ensureCrmWorkspace(ctx, agency._id, args);
    const id = await ctx.db.insert("companies", {
      workspaceId: ws._id,
      name,
      domain: args.domain?.trim() || undefined,
    });
    return { id };
  },
});

export const add = mutation({
  args: {
    kind: v.optional(v.union(v.literal("agency"), v.literal("client"))),
    clientId: v.optional(v.id("clients")),
    name: v.string(),
    stage: v.optional(v.string()),
    value: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");
    const name = args.name.trim();
    if (!name) throw new Error("name required");
    const ws = await ensureCrmWorkspace(ctx, agency._id, args);
    const id = await ctx.db.insert("opportunities", {
      workspaceId: ws._id,
      name,
      stage: args.stage ?? "qualified",
      value: args.value,
    });
    return { id };
  },
});

export const setStage = mutation({
  args: {
    opportunityId: v.id("opportunities"),
    stage: v.string(),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");
    const opp = await ctx.db.get(args.opportunityId);
    if (!opp) throw new Error("not found");
    const ws = await ctx.db.get(opp.workspaceId);
    if (!ws || ws.agencyId !== agency._id) throw new Error("not found");
    await ctx.db.patch(args.opportunityId, { stage: args.stage });

    // Won deal → optionally create delivery Client (open question default: prompt via return)
    let createdClientId: Id<"clients"> | undefined;
    if (args.stage === "won" && ws.kind === "agency") {
      // Create linked delivery client from opportunity name if none self-named match
      const existing = await ctx.db
        .query("clients")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect();
      const match = existing.find(
        (c) => c.name.toLowerCase() === opp.name.toLowerCase() && !c.isSelf,
      );
      if (!match) {
        createdClientId = await ctx.db.insert("clients", {
          agencyId: agency._id,
          name: opp.name,
          isSelf: false,
        });
        await ctx.db.insert("crmWorkspaces", {
          kind: "client",
          agencyId: agency._id,
          clientId: createdClientId,
        });
      } else {
        createdClientId = match._id;
      }
    }

    return { id: args.opportunityId, stage: args.stage, createdClientId };
  },
});
