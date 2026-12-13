import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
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

const QA_NAME_PREFIX = "[QA] ";

function isSyntheticStripeId(id: string | undefined | null, kind: "sub" | "cus"): boolean {
  if (!id) return true;
  return id.startsWith(`${kind}_mock_`) || id.startsWith(`${kind}_qa_`);
}

/**
 * Strictly-guarded internal cleanup for synthetic `[QA] ` agencies created during live E2E checks.
 * Always close any open browser tab first (live WebSocket AgencyBootstrap would otherwise call ensureMine)
 * and delete the corresponding Clerk Organization afterward.
 */
export const purgeQaAgencyInternal = internalMutation({
  args: {
    agencyId: v.id("agencies"),
    expectedClerkOrgId: v.string(),
    expectedNamePrefix: v.string(),
  },
  handler: async (ctx, args) => {
    if (!args.expectedNamePrefix.startsWith(QA_NAME_PREFIX)) {
      throw new Error(`expectedNamePrefix must start with "${QA_NAME_PREFIX}"`);
    }
    const agency = await ctx.db.get(args.agencyId);
    if (!agency) {
      return { ok: false as const, reason: "agency_not_found" as const };
    }
    if (agency.clerkOrgId !== args.expectedClerkOrgId) {
      throw new Error("clerkOrgId mismatch — refusing to purge agency");
    }
    if (!agency.name.startsWith(args.expectedNamePrefix)) {
      throw new Error("Agency name does not match QA prefix — refusing to purge");
    }

    const subs = await ctx.db
      .query("subscriptions")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    for (const sub of subs) {
      if (
        !isSyntheticStripeId(sub.stripeSubscriptionId, "sub") ||
        !isSyntheticStripeId(sub.stripeCustomerId, "cus")
      ) {
        throw new Error(
          "Refusing to purge agency with a real Stripe customer or subscription ID",
        );
      }
    }

    const deletedTasks = new Set<Id<"tasks">>();
    let deletedCount = 0;
    const del = async (id: Id<any>) => {
      await ctx.db.delete(id);
      deletedCount++;
    };

    // 1. Clients and all client-owned trees
    const clients = await ctx.db
      .query("clients")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    for (const client of clients) {
      const locations = await ctx.db
        .query("locations")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const loc of locations) {
        const sites = await ctx.db
          .query("sites")
          .withIndex("by_location", (q) => q.eq("locationId", loc._id))
          .collect();
        for (const site of sites) {
          const runs = await ctx.db
            .query("crawlRuns")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect();
          for (const run of runs) {
            const findings = await ctx.db
              .query("auditFindings")
              .withIndex("by_run", (q) => q.eq("crawlRunId", run._id))
              .collect();
            for (const f of findings) await del(f._id);
            await del(run._id);
          }
          const openIssues = await ctx.db
            .query("openIssues")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect();
          for (const oi of openIssues) await del(oi._id);
          const metrics = await ctx.db
            .query("metricsSnapshots")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect();
          for (const m of metrics) await del(m._id);
          const structures = await ctx.db
            .query("siteStructures")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect();
          for (const st of structures) await del(st._id);
          await del(site._id);
        }
        await del(loc._id);
      }

      const projects = await ctx.db
        .query("projects")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const p of projects) {
        const pTasks = await ctx.db
          .query("tasks")
          .withIndex("by_project", (q) => q.eq("projectId", p._id))
          .collect();
        for (const t of pTasks) deletedTasks.add(t._id);
        await del(p._id);
      }

      const cTasks = await ctx.db
        .query("tasks")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const t of cTasks) deletedTasks.add(t._id);

      const posts = await ctx.db
        .query("socialPosts")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const post of posts) await del(post._id);

      const grants = await ctx.db
        .query("portalGrants")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const g of grants) await del(g._id);

      const allowlist = await ctx.db
        .query("portalAllowlist")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect();
      for (const a of allowlist) await del(a._id);

      await del(client._id);
    }

    // 2. CRM workspaces and their child tables
    const workspaces = await ctx.db
      .query("crmWorkspaces")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    for (const ws of workspaces) {
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const c of contacts) await del(c._id);

      const companies = await ctx.db
        .query("companies")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const co of companies) await del(co._id);

      const opps = await ctx.db
        .query("opportunities")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const o of opps) await del(o._id);

      const convs = await ctx.db
        .query("conversations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const conv of convs) {
        const msgs = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
          .collect();
        for (const m of msgs) await del(m._id);
        await del(conv._id);
      }

      const autos = await ctx.db
        .query("automations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const a of autos) await del(a._id);

      const templates = await ctx.db
        .query("templates")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const tpl of templates) await del(tpl._id);

      const wTasks = await ctx.db
        .query("tasks")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
        .collect();
      for (const t of wTasks) deletedTasks.add(t._id);

      await del(ws._id);
    }

    // Deduplicated task deletion across client / project / workspace references
    for (const taskId of deletedTasks) {
      await del(taskId);
    }

    // 3. Direct agency-scoped tables
    for (const sub of subs) await del(sub._id);

    const directTables = [
      "agentTokens",
      "agentPresence",
      "crawlSchedules",
      "activityEvents",
      "auditReports",
      "connectedAccounts",
      "emailDomains",
      "automationHandoffs",
    ] as const;
    for (const table of directTables) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect();
      for (const row of rows) await del(row._id);
    }

    await del(agency._id);
    return { ok: true as const, deletedCount };
  },
});
