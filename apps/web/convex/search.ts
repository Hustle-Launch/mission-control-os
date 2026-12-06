import { v } from "convex/values";
import { query } from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyOrg } from "./lib/auth";
import { collectAgencyTasks } from "./lib/tenant";

const MAX_HITS = 8;
const SCAN_LIMIT = 200;

/** Global agency search for palette / quick jump. */
export const agencySearch = query({
  args: { q: v.string() },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return { clients: [], tasks: [], contacts: [], opportunities: [] };
    const q = args.q.trim().toLowerCase();
    if (q.length < 1) return { clients: [], tasks: [], contacts: [], opportunities: [] };

    const [clients, workspaces] = await Promise.all([
      ctx.db
        .query("clients")
        .withIndex("by_agency", (idx) => idx.eq("agencyId", agency._id))
        .take(SCAN_LIMIT),
      ctx.db
        .query("crmWorkspaces")
        .withIndex("by_agency", (idx) => idx.eq("agencyId", agency._id))
        .take(SCAN_LIMIT),
    ]);

    const clientHits: { id: string; name: string; domain?: string; isSelf: boolean }[] = [];
    for (const c of clients) {
      if (c.name.toLowerCase().includes(q) || (c.domain ?? "").toLowerCase().includes(q)) {
        clientHits.push({ id: c._id, name: c.name, domain: c.domain, isSelf: c.isSelf });
        if (clientHits.length >= MAX_HITS) break;
      }
    }

    const agencyTasks = await collectAgencyTasks(ctx, agency._id, {
      clients,
      workspaces,
      perBucketLimit: SCAN_LIMIT,
    });
    const taskHits: { id: string; title: string; status: string }[] = [];
    for (const t of agencyTasks) {
      if (t.title.toLowerCase().includes(q)) {
        taskHits.push({ id: t._id, title: t.title, status: t.status });
        if (taskHits.length >= MAX_HITS) break;
      }
    }

    const contactHits: { id: string; name: string; email?: string }[] = [];
    for (const ws of workspaces) {
      if (contactHits.length >= MAX_HITS) break;
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_workspace", (idx) => idx.eq("workspaceId", ws._id))
        .take(SCAN_LIMIT);
      for (const c of contacts) {
        if (
          c.name.toLowerCase().includes(q) ||
          (c.email ?? "").toLowerCase().includes(q)
        ) {
          contactHits.push({ id: c._id, name: c.name, email: c.email });
          if (contactHits.length >= MAX_HITS) break;
        }
      }
    }

    const oppHits: { id: string; name: string; stage: string }[] = [];
    for (const ws of workspaces) {
      if (oppHits.length >= MAX_HITS) break;
      const opps = await ctx.db
        .query("opportunities")
        .withIndex("by_workspace", (idx) => idx.eq("workspaceId", ws._id))
        .take(SCAN_LIMIT);
      for (const o of opps) {
        if (o.name.toLowerCase().includes(q)) {
          oppHits.push({ id: o._id, name: o.name, stage: o.stage });
          if (oppHits.length >= MAX_HITS) break;
        }
      }
    }

    return {
      clients: clientHits,
      tasks: taskHits,
      contacts: contactHits,
      opportunities: oppHits,
    };
  },
});
