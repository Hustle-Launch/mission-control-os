import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyAdmin, requireAgencyOrg } from "./lib/auth";

export const list = query({
  args: {
    query: v.optional(v.string()),
    isSelf: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];

    let rows = await ctx.db
      .query("clients")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();

    if (args.isSelf !== undefined) {
      rows = rows.filter((c) => c.isSelf === args.isSelf);
    }
    if (args.query) {
      const q = args.query.toLowerCase();
      rows = rows.filter((c) => c.name.toLowerCase().includes(q));
    }

    return rows.map((c) => ({
      id: c._id,
      name: c.name,
      isSelf: c.isSelf,
      domain: c.domain,
      agencyId: c.agencyId,
    }));
  },
});

export const add = mutation({
  args: {
    name: v.string(),
    domain: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId, identity } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found — complete onboarding first");

    const name = args.name.trim();
    if (!name) throw new Error("name required");
    const domain = args.domain?.trim() || undefined;

    const clientId = await ctx.db.insert("clients", {
      agencyId: agency._id,
      name,
      isSelf: false,
      domain,
    });

    await ctx.db.insert("crmWorkspaces", {
      kind: "client",
      agencyId: agency._id,
      clientId,
    });

    await ctx.db.insert("activityEvents", {
      agencyId: agency._id,
      kind: "client.created",
      message: `Client added: ${name}`,
      actorUserId: identity.subject,
      entityType: "clients",
      entityId: clientId,
      createdAt: Date.now(),
    });

    const row = await ctx.db.get(clientId);
    return {
      id: clientId,
      name: row!.name,
      isSelf: row!.isSelf,
      domain: row!.domain,
    };
  },
});

export const update = mutation({
  args: {
    clientId: v.id("clients"),
    patch: v.object({
      name: v.optional(v.string()),
      domain: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");

    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agency._id) {
      throw new Error("client not found");
    }

    const patch: { name?: string; domain?: string | undefined } = {};
    if (args.patch.name !== undefined) {
      const trimmed = args.patch.name.trim();
      if (!trimmed) throw new Error("name required");
      patch.name = trimmed;
    }
    if (args.patch.domain !== undefined) {
      const trimmedDomain = args.patch.domain.trim();
      patch.domain = trimmedDomain ? trimmedDomain : undefined;
    }
    await ctx.db.patch(args.clientId, patch);

    const row = await ctx.db.get(args.clientId);
    return {
      id: row!._id,
      name: row!.name,
      isSelf: row!.isSelf,
      domain: row!.domain,
    };
  },
});

const MAX_FINDINGS_DELETE_PER_RUN = 500;

/** Background batch purge for large crawl runs exceeding MAX_FINDINGS_DELETE_PER_RUN findings. */
export const purgeRunFindingsBatch = internalMutation({
  args: { crawlRunId: v.id("crawlRuns") },
  handler: async (ctx, args): Promise<{ deleted: number }> => {
    const findings = await ctx.db
      .query("auditFindings")
      .withIndex("by_run", (q) => q.eq("crawlRunId", args.crawlRunId))
      .take(MAX_FINDINGS_DELETE_PER_RUN);
    await Promise.all(findings.map((f) => ctx.db.delete(f._id)));
    if (findings.length === MAX_FINDINGS_DELETE_PER_RUN) {
      await ctx.scheduler.runAfter(0, internal.clients.purgeRunFindingsBatch, {
        crawlRunId: args.crawlRunId,
      });
    }
    return { deleted: findings.length };
  },
});

/** Soft-block delete of Self Client (ADR-0040); cascade-delete dependent records cleanly. */
export const remove = mutation({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    const { agency } = await requireAgencyAdmin(ctx);
    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agency._id) throw new Error("client not found");
    if (client.isSelf) throw new Error("Cannot delete Self Client");

    // 1. Portal grants & allowlist
    const [grants, allowlist] = await Promise.all([
      ctx.db
        .query("portalGrants")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
      ctx.db
        .query("portalAllowlist")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
    ]);
    await Promise.all([
      ...grants.map((g) => ctx.db.delete(g._id)),
      ...allowlist.map((a) => ctx.db.delete(a._id)),
    ]);

    // 2. Locations -> Sites -> Crawl schedules / open issues / metrics / structures / runs -> findings
    const locations = await ctx.db
      .query("locations")
      .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
      .collect();
    for (const loc of locations) {
      const sites = await ctx.db
        .query("sites")
        .withIndex("by_location", (q) => q.eq("locationId", loc._id))
        .collect();
      for (const site of sites) {
        const [schedules, openIssues, metrics, structures, runs] = await Promise.all([
          ctx.db
            .query("crawlSchedules")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect(),
          ctx.db
            .query("openIssues")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect(),
          ctx.db
            .query("metricsSnapshots")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect(),
          ctx.db
            .query("siteStructures")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect(),
          ctx.db
            .query("crawlRuns")
            .withIndex("by_site", (q) => q.eq("siteId", site._id))
            .collect(),
        ]);

        for (const run of runs) {
          const findings = await ctx.db
            .query("auditFindings")
            .withIndex("by_run", (q) => q.eq("crawlRunId", run._id))
            .take(MAX_FINDINGS_DELETE_PER_RUN);
          await Promise.all(findings.map((f) => ctx.db.delete(f._id)));
          if (findings.length === MAX_FINDINGS_DELETE_PER_RUN) {
            await ctx.scheduler.runAfter(0, internal.clients.purgeRunFindingsBatch, {
              crawlRunId: run._id,
            });
          }
          await ctx.db.delete(run._id);
        }

        await Promise.all([
          ...schedules.map((s) => ctx.db.delete(s._id)),
          ...openIssues.map((i) => ctx.db.delete(i._id)),
          ...metrics.map((m) => ctx.db.delete(m._id)),
          ...structures.map((st) => ctx.db.delete(st._id)),
        ]);
        await ctx.db.delete(site._id);
      }
      await ctx.db.delete(loc._id);
    }

    // 3. Projects -> Tasks, direct Client Tasks, Social Posts, Audit Reports
    const [projects, clientTasks, socialPosts, auditReports] = await Promise.all([
      ctx.db
        .query("projects")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
      ctx.db
        .query("tasks")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
      ctx.db
        .query("socialPosts")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
      ctx.db
        .query("auditReports")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect(),
    ]);

    const deletedTaskIds = new Set<string>();
    for (const p of projects) {
      const pTasks = await ctx.db
        .query("tasks")
        .withIndex("by_project", (q) => q.eq("projectId", p._id))
        .collect();
      for (const t of pTasks) {
        if (!deletedTaskIds.has(String(t._id))) {
          deletedTaskIds.add(String(t._id));
          await ctx.db.delete(t._id);
        }
      }
      await ctx.db.delete(p._id);
    }
    for (const t of clientTasks) {
      if (!deletedTaskIds.has(String(t._id))) {
        deletedTaskIds.add(String(t._id));
        await ctx.db.delete(t._id);
      }
    }
    await Promise.all([
      ...socialPosts.map((s) => ctx.db.delete(s._id)),
      ...auditReports.map((r) => ctx.db.delete(r._id)),
    ]);

    // 4. Client CRM workspaces + child records
    const agencyWorkspaces = await ctx.db
      .query("crmWorkspaces")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    const clientWorkspaces = agencyWorkspaces.filter(
      (w) => w.kind === "client" && w.clientId === args.clientId,
    );
    const deletedAutomationIds = new Set<string>();
    for (const ws of clientWorkspaces) {
      const [contacts, companies, opps, convs, automations, templates, wsTasks] =
        await Promise.all([
          ctx.db
            .query("contacts")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("companies")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("opportunities")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("conversations")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("automations")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("templates")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
          ctx.db
            .query("tasks")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect(),
        ]);

      for (const conv of convs) {
        const msgs = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
          .collect();
        await Promise.all(msgs.map((m) => ctx.db.delete(m._id)));
        await ctx.db.delete(conv._id);
      }
      for (const a of automations) {
        deletedAutomationIds.add(String(a._id));
      }
      for (const t of wsTasks) {
        if (!deletedTaskIds.has(String(t._id))) {
          deletedTaskIds.add(String(t._id));
          await ctx.db.delete(t._id);
        }
      }
      await Promise.all([
        ...contacts.map((c) => ctx.db.delete(c._id)),
        ...companies.map((c) => ctx.db.delete(c._id)),
        ...opps.map((o) => ctx.db.delete(o._id)),
        ...automations.map((a) => ctx.db.delete(a._id)),
        ...templates.map((t) => ctx.db.delete(t._id)),
      ]);
      await ctx.db.delete(ws._id);
    }

    if (deletedAutomationIds.size > 0) {
      const handoffs = await ctx.db
        .query("automationHandoffs")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect();
      await Promise.all(
        handoffs
          .filter((h) => deletedAutomationIds.has(String(h.automationId)))
          .map((h) => ctx.db.delete(h._id)),
      );
    }

    // 5. Client-scoped emailDomains & connectedAccounts
    const [domains, accounts] = await Promise.all([
      ctx.db
        .query("emailDomains")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
      ctx.db
        .query("connectedAccounts")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
    ]);
    await Promise.all([
      ...domains
        .filter((d) => d.clientId === args.clientId)
        .map((d) => ctx.db.delete(d._id)),
      ...accounts
        .filter((a) => a.clientId === args.clientId)
        .map((a) => ctx.db.delete(a._id)),
    ]);

    await ctx.db.delete(args.clientId);
    return { ok: true };
  },
});
