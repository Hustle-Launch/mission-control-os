import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  getAgencyByClerkOrg,
  orgClaims,
  requireAgencyAdmin,
  requireAgencyOrg,
} from "./lib/auth";
import { internal } from "./_generated/api";
import { validateQaAgencyPurgeGuard } from "./lib/security";
import type { Id, TableNames } from "./_generated/dataModel";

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

const MAX_QA_FINDINGS_DELETE_PER_RUN = 500;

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
    const agency = await ctx.db.get(args.agencyId);
    if (!agency) {
      return { ok: false as const, reason: "agency_not_found" as const };
    }

    const [subs, emailDomains] = await Promise.all([
      ctx.db
        .query("subscriptions")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
      ctx.db
        .query("emailDomains")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
    ]);

    const guard = validateQaAgencyPurgeGuard({
      expectedClerkOrgId: args.expectedClerkOrgId,
      expectedNamePrefix: args.expectedNamePrefix,
      agency: { clerkOrgId: agency.clerkOrgId, name: agency.name },
      subscriptions: subs,
      emailDomains,
    });
    if (!guard.ok) {
      throw new Error(guard.error);
    }

    const deletedTasks = new Set<Id<"tasks">>();
    let deletedCount = 0;
    const del = async <T extends TableNames>(id: Id<T>) => {
      await ctx.db.delete(id);
      deletedCount++;
    };
    const delMany = async <T extends TableNames>(ids: ReadonlyArray<Id<T>>) => {
      await Promise.all(ids.map((id) => ctx.db.delete(id)));
      deletedCount += ids.length;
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
          const [runs, openIssues, metrics, structures] = await Promise.all([
            ctx.db
              .query("crawlRuns")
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
          ]);
          for (const run of runs) {
            const findings = await ctx.db
              .query("auditFindings")
              .withIndex("by_run", (q) => q.eq("crawlRunId", run._id))
              .take(MAX_QA_FINDINGS_DELETE_PER_RUN);
            await delMany(findings.map((f) => f._id));
            if (findings.length === MAX_QA_FINDINGS_DELETE_PER_RUN) {
              await ctx.scheduler.runAfter(0, internal.clients.purgeRunFindingsBatch, {
                crawlRunId: run._id,
              });
            }
            await del(run._id);
          }
          await delMany(openIssues.map((oi) => oi._id));
          await delMany(metrics.map((m) => m._id));
          await delMany(structures.map((st) => st._id));
          await del(site._id);
        }
        await del(loc._id);
      }

      const [projects, cTasks, posts, grants, allowlist] = await Promise.all([
        ctx.db
          .query("projects")
          .withIndex("by_client", (q) => q.eq("clientId", client._id))
          .collect(),
        ctx.db
          .query("tasks")
          .withIndex("by_client", (q) => q.eq("clientId", client._id))
          .collect(),
        ctx.db
          .query("socialPosts")
          .withIndex("by_client", (q) => q.eq("clientId", client._id))
          .collect(),
        ctx.db
          .query("portalGrants")
          .withIndex("by_client", (q) => q.eq("clientId", client._id))
          .collect(),
        ctx.db
          .query("portalAllowlist")
          .withIndex("by_client", (q) => q.eq("clientId", client._id))
          .collect(),
      ]);
      for (const p of projects) {
        const pTasks = await ctx.db
          .query("tasks")
          .withIndex("by_project", (q) => q.eq("projectId", p._id))
          .collect();
        for (const t of pTasks) deletedTasks.add(t._id);
        await del(p._id);
      }
      for (const t of cTasks) deletedTasks.add(t._id);
      await delMany(posts.map((post) => post._id));
      await delMany(grants.map((g) => g._id));
      await delMany(allowlist.map((a) => a._id));
      await del(client._id);
    }

    // 2. CRM workspaces and their child tables
    const workspaces = await ctx.db
      .query("crmWorkspaces")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    for (const ws of workspaces) {
      const [contacts, companies, opps, convs, autos, templates, wTasks] = await Promise.all([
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
      await delMany(contacts.map((c) => c._id));
      await delMany(companies.map((co) => co._id));
      await delMany(opps.map((o) => o._id));
      for (const conv of convs) {
        const msgs = await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
          .collect();
        await delMany(msgs.map((m) => m._id));
        await del(conv._id);
      }
      await delMany(autos.map((a) => a._id));
      await delMany(templates.map((tpl) => tpl._id));
      for (const t of wTasks) deletedTasks.add(t._id);
      await del(ws._id);
    }

    // Deduplicated task deletion across client / project / workspace references
    await delMany(Array.from(deletedTasks));

    // 3. Direct agency-scoped tables
    await delMany(subs.map((sub) => sub._id));
    await delMany(emailDomains.map((dom) => dom._id));

    const directTables = [
      "agentTokens",
      "agentPresence",
      "crawlSchedules",
      "activityEvents",
      "auditReports",
      "connectedAccounts",
      "automationHandoffs",
    ] as const;
    for (const table of directTables) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect();
      await delMany(rows.map((row) => row._id));
    }

    await del(agency._id);
    return { ok: true as const, deletedCount };
  },
});
