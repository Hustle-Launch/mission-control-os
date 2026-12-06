import { query } from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyOrg } from "./lib/auth";
import { collectAgencyTasks } from "./lib/tenant";

/** Cockpit home stats (ADR-0031 ops overview). */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) {
      return {
        clients: 0,
        openTasks: 0,
        queuedCrawls: 0,
        approvedPosts: 0,
        openFindings: 0,
        openDeals: 0,
        queuedHandoffs: 0,
      };
    }

    const [clients, workspaces, queuedHandoffRows, processingHandoffRows] = await Promise.all([
      ctx.db
        .query("clients")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
      ctx.db
        .query("crmWorkspaces")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect(),
      ctx.db
        .query("automationHandoffs")
        .withIndex("by_agency_status", (q) =>
          q.eq("agencyId", agency._id).eq("status", "queued"),
        )
        .collect(),
      ctx.db
        .query("automationHandoffs")
        .withIndex("by_agency_status", (q) =>
          q.eq("agencyId", agency._id).eq("status", "processing"),
        )
        .collect(),
    ]);

    const [agencyTasks, clientStats, dealCounts] = await Promise.all([
      collectAgencyTasks(ctx, agency._id, { clients, workspaces }),
      Promise.all(
        clients.map(async (client) => {
          const [approvedPostsRows, locations] = await Promise.all([
            ctx.db
              .query("socialPosts")
              .withIndex("by_client_status", (q) =>
                q.eq("clientId", client._id).eq("status", "approved"),
              )
              .collect(),
            ctx.db
              .query("locations")
              .withIndex("by_client", (q) => q.eq("clientId", client._id))
              .collect(),
          ]);

          const siteLists = await Promise.all(
            locations.map((loc) =>
              ctx.db
                .query("sites")
                .withIndex("by_location", (q) => q.eq("locationId", loc._id))
                .collect(),
            ),
          );
          const sites = siteLists.flat();

          const siteStats = await Promise.all(
            sites.map(async (site) => {
              const [queuedRuns, latestRun] = await Promise.all([
                ctx.db
                  .query("crawlRuns")
                  .withIndex("by_site_status", (q) =>
                    q.eq("siteId", site._id).eq("status", "queued"),
                  )
                  .collect(),
                ctx.db
                  .query("crawlRuns")
                  .withIndex("by_site", (q) => q.eq("siteId", site._id))
                  .order("desc")
                  .first(),
              ]);

              let latestOpenFindings = 0;
              if (latestRun) {
                const openRows = await ctx.db
                  .query("auditFindings")
                  .withIndex("by_run_status", (q) =>
                    q.eq("crawlRunId", latestRun._id).eq("status", "open"),
                  )
                  .take(1000);
                latestOpenFindings = openRows.length;
              }
              return {
                queuedCrawls: queuedRuns.length,
                openFindings: latestOpenFindings,
              };
            }),
          );

          return {
            approvedPosts: approvedPostsRows.length,
            queuedCrawls: siteStats.reduce((sum, s) => sum + s.queuedCrawls, 0),
            openFindings: siteStats.reduce((sum, s) => sum + s.openFindings, 0),
          };
        }),
      ),
      Promise.all(
        workspaces.map(async (ws) => {
          const opps = await ctx.db
            .query("opportunities")
            .withIndex("by_workspace", (q) => q.eq("workspaceId", ws._id))
            .collect();
          return opps.filter((o) => o.stage !== "won" && o.stage !== "lost").length;
        }),
      ),
    ]);

    const openTasks = agencyTasks.filter((t) => t.status !== "done").length;
    const approvedPosts = clientStats.reduce((sum, s) => sum + s.approvedPosts, 0);
    const queuedCrawls = clientStats.reduce((sum, s) => sum + s.queuedCrawls, 0);
    const openFindings = clientStats.reduce((sum, s) => sum + s.openFindings, 0);
    const openDeals = dealCounts.reduce((sum, n) => sum + n, 0);
    const queuedHandoffs = queuedHandoffRows.length + processingHandoffRows.length;

    return {
      clients: clients.length,
      openTasks,
      queuedCrawls,
      approvedPosts,
      openFindings,
      openDeals,
      queuedHandoffs,
    };
  },
});
