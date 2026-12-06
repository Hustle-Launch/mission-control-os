import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyOrg } from "./lib/auth";
import type { Id } from "./_generated/dataModel";

/**
 * Agent job queue (ADR-0004/0012).
 * Daemon claims queued crawlRuns and reports completion.
 */

async function agencyIdForSite(
  ctx: QueryCtx | MutationCtx,
  siteId: Id<"sites">,
): Promise<Id<"agencies"> | null> {
  const site = await ctx.db.get(siteId);
  if (!site) return null;
  const loc = await ctx.db.get(site.locationId);
  if (!loc) return null;
  const client = await ctx.db.get(loc.clientId);
  if (!client) return null;
  return client.agencyId;
}

async function collectQueuedCrawlsForAgency(
  ctx: QueryCtx,
  agencyId: Id<"agencies">,
  limit: number,
) {
  const clients = await ctx.db
    .query("clients")
    .withIndex("by_agency", (q) => q.eq("agencyId", agencyId))
    .collect();

  const locationGroups = await Promise.all(
    clients.map((c) =>
      ctx.db
        .query("locations")
        .withIndex("by_client", (q) => q.eq("clientId", c._id))
        .collect(),
    ),
  );
  const locations = locationGroups.flat();

  const siteGroups = await Promise.all(
    locations.map((loc) =>
      ctx.db
        .query("sites")
        .withIndex("by_location", (q) => q.eq("locationId", loc._id))
        .collect(),
    ),
  );
  const sites = siteGroups.flat();

  const runGroups = await Promise.all(
    sites.map(async (site) => {
      const runs = await ctx.db
        .query("crawlRuns")
        .withIndex("by_site_status", (q) =>
          q.eq("siteId", site._id).eq("status", "queued"),
        )
        .collect();
      return runs
        .filter((run) => run.mode !== "sample")
        .map((run) => ({
          crawlRunId: run._id,
          siteId: site._id,
          agencyId,
          origin: site.origin,
          mode: run.mode,
          ignoreRobots: run.ignoreRobots,
          startedAt: run.startedAt,
        }));
    }),
  );

  return runGroups
    .flat()
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(0, limit);
}

export const listQueuedCrawls = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];
    const limit = Math.max(1, Math.min(args.limit ?? 10, 50));
    const items = await collectQueuedCrawlsForAgency(ctx, agency._id, limit);
    return items.map(({ agencyId: _agencyId, ...rest }) => rest);
  },
});

export const claimCrawl = mutation({
  args: { crawlRunId: v.id("crawlRuns") },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");
    const run = await ctx.db.get(args.crawlRunId);
    if (!run || run.status !== "queued" || run.mode === "sample") {
      throw new Error("not claimable");
    }
    const site = await ctx.db.get(run.siteId);
    if (!site) throw new Error("site missing");
    const owner = await agencyIdForSite(ctx, site._id);
    if (owner !== agency._id) throw new Error("not in agency");
    await ctx.db.patch(args.crawlRunId, { status: "running" });
    return {
      crawlRunId: args.crawlRunId,
      origin: site.origin,
      mode: run.mode,
      ignoreRobots: run.ignoreRobots,
    };
  },
});

/**
 * Internal: list queued crawls strictly scoped to one agency.
 * Uses an O(1) idle fast-path on `by_status_startedAt`, then indexed `by_site_status`.
 */
export const listQueuedInternal = internalQuery({
  args: {
    limit: v.optional(v.number()),
    agencyId: v.id("agencies"),
  },
  handler: async (ctx, args) => {
    const anyQueued = await ctx.db
      .query("crawlRuns")
      .withIndex("by_status_startedAt", (q) => q.eq("status", "queued"))
      .first();
    if (!anyQueued) return [];

    const limit = Math.max(1, Math.min(args.limit ?? 10, 50));
    return collectQueuedCrawlsForAgency(ctx, args.agencyId, limit);
  },
});

export const claimInternal = internalMutation({
  args: {
    crawlRunId: v.id("crawlRuns"),
    agencyId: v.optional(v.id("agencies")),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.crawlRunId);
    if (!run || run.status !== "queued" || run.mode === "sample") {
      throw new Error("not claimable");
    }
    const site = await ctx.db.get(run.siteId);
    if (!site) throw new Error("site missing");
    const owner = await agencyIdForSite(ctx, site._id);
    if (args.agencyId && owner !== args.agencyId) {
      throw new Error("crawl run not in agency");
    }
    await ctx.db.patch(args.crawlRunId, { status: "running" });
    return {
      crawlRunId: args.crawlRunId,
      origin: site.origin,
      mode: run.mode,
      ignoreRobots: run.ignoreRobots,
      agencyId: owner,
    };
  },
});

async function insertFindingAndOpenIssue(
  ctx: MutationCtx,
  siteId: Id<"sites">,
  crawlRunId: Id<"crawlRuns">,
  item: { type: string; severity: string; url: string; message?: string },
) {
  const findingId = await ctx.db.insert("auditFindings", {
    crawlRunId,
    type: item.type,
    severity: item.severity,
    url: item.url,
    status: "open",
    shared: false,
    message: item.message,
  });
  const fingerprint = `${item.type}|${item.url}|${item.message ?? ""}`.slice(0, 400);
  const existing = await ctx.db
    .query("openIssues")
    .withIndex("by_site_fingerprint", (q) =>
      q.eq("siteId", siteId).eq("fingerprint", fingerprint),
    )
    .first();
  if (!existing) {
    await ctx.db.insert("openIssues", {
      siteId,
      fingerprint,
      type: item.type,
      url: item.url,
      status: "open",
      shared: false,
    });
  } else if (existing.status === "done" || existing.status === "wont_fix") {
    await ctx.db.patch(existing._id, { status: "open" });
  }
  return findingId;
}

export const streamFindingInternal = internalMutation({
  args: {
    crawlRunId: v.id("crawlRuns"),
    type: v.string(),
    severity: v.string(),
    url: v.string(),
    message: v.optional(v.string()),
    agencyId: v.optional(v.id("agencies")),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.crawlRunId);
    if (!run) throw new Error("crawl run not found");
    if (args.agencyId) {
      const owner = await agencyIdForSite(ctx, run.siteId);
      if (owner !== args.agencyId) throw new Error("crawl run not in agency");
    }
    const findingId = await insertFindingAndOpenIssue(ctx, run.siteId, args.crawlRunId, {
      type: args.type,
      severity: args.severity,
      url: args.url,
      message: args.message,
    });
    return { findingId };
  },
});

export const streamFindingsBatchInternal = internalMutation({
  args: {
    crawlRunId: v.id("crawlRuns"),
    agencyId: v.id("agencies"),
    findings: v.array(
      v.object({
        type: v.string(),
        severity: v.string(),
        url: v.string(),
        message: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    if (args.findings.length > 50) {
      throw new Error("findings chunk exceeds 50");
    }
    const run = await ctx.db.get(args.crawlRunId);
    if (!run) throw new Error("crawl run not found");
    const owner = await agencyIdForSite(ctx, run.siteId);
    if (owner !== args.agencyId) throw new Error("crawl run not in agency");

    const itemsWithFp = args.findings.map((item) => ({
      item,
      fingerprint: `${item.type}|${item.url}|${item.message ?? ""}`.slice(0, 400),
    }));

    const uniqueByFp = new Map<
      string,
      { type: string; severity: string; url: string; message?: string }
    >();
    for (const { item, fingerprint } of itemsWithFp) {
      if (!uniqueByFp.has(fingerprint)) {
        uniqueByFp.set(fingerprint, item);
      }
    }

    const uniqueEntries = Array.from(uniqueByFp.entries());
    const [ids, existingIssues] = await Promise.all([
      Promise.all(
        itemsWithFp.map(({ item }) =>
          ctx.db.insert("auditFindings", {
            crawlRunId: args.crawlRunId,
            type: item.type,
            severity: item.severity,
            url: item.url,
            status: "open",
            shared: false,
            message: item.message,
          }),
        ),
      ),
      Promise.all(
        uniqueEntries.map(([fingerprint]) =>
          ctx.db
            .query("openIssues")
            .withIndex("by_site_fingerprint", (q) =>
              q.eq("siteId", run.siteId).eq("fingerprint", fingerprint),
            )
            .first(),
        ),
      ),
    ]);

    const issueWrites: Promise<unknown>[] = [];
    for (let i = 0; i < uniqueEntries.length; i++) {
      const [fingerprint, item] = uniqueEntries[i]!;
      const existing = existingIssues[i];
      if (!existing) {
        issueWrites.push(
          ctx.db.insert("openIssues", {
            siteId: run.siteId,
            fingerprint,
            type: item.type,
            url: item.url,
            status: "open",
            shared: false,
          }),
        );
      } else if (existing.status === "done" || existing.status === "wont_fix") {
        issueWrites.push(ctx.db.patch(existing._id, { status: "open" }));
      }
    }
    await Promise.all(issueWrites);
    return { count: ids.length, ids };
  },
});

export const completeInternal = internalMutation({
  args: {
    crawlRunId: v.id("crawlRuns"),
    metrics: v.object({
      brokenLinks: v.number(),
      missingAlt: v.number(),
      duplicatePercent: v.number(),
      pagesRetrieved: v.number(),
    }),
    structure: v.optional(
      v.object({
        origin: v.string(),
        maxDepth: v.number(),
        nodeCount: v.number(),
        edgeCount: v.number(),
        nodes: v.array(
          v.object({
            id: v.string(),
            url: v.string(),
            path: v.string(),
            depth: v.number(),
            title: v.optional(v.string()),
            outDegree: v.optional(v.number()),
          }),
        ),
        edges: v.array(v.object({ from: v.string(), to: v.string() })),
      }),
    ),
    agencyId: v.optional(v.id("agencies")),
  },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.crawlRunId);
    if (!run) throw new Error("crawl run not found");
    if (args.agencyId) {
      const owner = await agencyIdForSite(ctx, run.siteId);
      if (owner !== args.agencyId) throw new Error("crawl run not in agency");
    }
    if (args.structure) {
      if (args.structure.nodes.length > 200) throw new Error("structure.nodes exceeds 200");
      if (args.structure.edges.length > 500) throw new Error("structure.edges exceeds 500");
    }
    const completedAt = Date.now();
    await ctx.db.patch(args.crawlRunId, { status: "completed", completedAt });
    await ctx.db.insert("metricsSnapshots", {
      crawlRunId: args.crawlRunId,
      siteId: run.siteId,
      completedAt,
      ...args.metrics,
    });
    if (args.structure) {
      await ctx.db.insert("siteStructures", {
        siteId: run.siteId,
        crawlRunId: args.crawlRunId,
        origin: args.structure.origin,
        nodes: args.structure.nodes,
        edges: args.structure.edges,
        maxDepth: args.structure.maxDepth,
        nodeCount: args.structure.nodeCount,
        edgeCount: args.structure.edgeCount,
        completedAt,
      });
    }
    return { ok: true, completedAt };
  },
});
