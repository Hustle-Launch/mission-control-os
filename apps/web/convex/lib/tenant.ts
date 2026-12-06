import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

type DbCtx = QueryCtx | MutationCtx;

/**
 * Collect tasks strictly scoped to this agency via indexed `by_client` + `by_workspace`
 * queries (zero full-table scan, zero cross-tenant workspace leakage).
 */
export async function collectAgencyTasks(
  ctx: DbCtx,
  agencyId: Id<"agencies">,
  opts?: {
    clients?: Doc<"clients">[];
    workspaces?: Doc<"crmWorkspaces">[];
    perBucketLimit?: number;
  },
): Promise<Doc<"tasks">[]> {
  const [clients, workspaces] = await Promise.all([
    opts?.clients
      ? Promise.resolve(opts.clients)
      : ctx.db
          .query("clients")
          .withIndex("by_agency", (q) => q.eq("agencyId", agencyId))
          .collect(),
    opts?.workspaces
      ? Promise.resolve(opts.workspaces)
      : ctx.db
          .query("crmWorkspaces")
          .withIndex("by_agency", (q) => q.eq("agencyId", agencyId))
          .collect(),
  ]);

  const limit = opts?.perBucketLimit;

  const [clientBuckets, workspaceBuckets] = await Promise.all([
    Promise.all(
      clients.map((c) => {
        const q = ctx.db.query("tasks").withIndex("by_client", (idx) => idx.eq("clientId", c._id));
        return limit ? q.take(limit) : q.collect();
      }),
    ),
    Promise.all(
      workspaces.map((w) => {
        const q = ctx.db
          .query("tasks")
          .withIndex("by_workspace", (idx) => idx.eq("workspaceId", w._id));
        return limit ? q.take(limit) : q.collect();
      }),
    ),
  ]);

  const dedup = new Map<Id<"tasks">, Doc<"tasks">>();
  for (const list of [...clientBuckets, ...workspaceBuckets]) {
    for (const task of list) {
      dedup.set(task._id, task);
    }
  }
  return [...dedup.values()];
}

export type WorkspaceScopeArgs = {
  workspaceId?: Id<"crmWorkspaces">;
  kind?: "agency" | "client";
  clientId?: Id<"clients">;
};

/**
 * Read-only CRM workspace lookup (never mutates DB; safe for queries).
 * Enforces agency ownership on both `workspaceId` and `clientId`.
 * Returns `null` when a valid client does not have a CRM workspace row yet.
 */
export async function findCrmWorkspace(
  ctx: DbCtx,
  agencyId: Id<"agencies">,
  args: WorkspaceScopeArgs,
): Promise<Doc<"crmWorkspaces"> | null> {
  const workspaces = await ctx.db
    .query("crmWorkspaces")
    .withIndex("by_agency", (q) => q.eq("agencyId", agencyId))
    .collect();

  if (args.workspaceId) {
    return workspaces.find((w) => w._id === args.workspaceId) ?? null;
  }

  if (args.kind === "client" || args.clientId) {
    if (!args.clientId) return null;
    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agencyId) return null;
    return workspaces.find((w) => w.kind === "client" && w.clientId === args.clientId) ?? null;
  }

  return workspaces.find((w) => w.kind === "agency") ?? null;
}

/**
 * Mutation CRM workspace resolver: verifies agency/client ownership and auto-creates
 * missing Client CRM workspace rows when needed.
 */
export async function ensureCrmWorkspace(
  ctx: MutationCtx,
  agencyId: Id<"agencies">,
  args: WorkspaceScopeArgs,
): Promise<{
  _id: Id<"crmWorkspaces">;
  kind: "agency" | "client";
  agencyId: Id<"agencies">;
  clientId?: Id<"clients">;
}> {
  const workspaces = await ctx.db
    .query("crmWorkspaces")
    .withIndex("by_agency", (q) => q.eq("agencyId", agencyId))
    .collect();

  if (args.workspaceId) {
    const ws = workspaces.find((w) => w._id === args.workspaceId);
    if (!ws) throw new Error("workspace not found");
    return ws;
  }

  if (args.kind === "client" || args.clientId) {
    if (!args.clientId) throw new Error("clientId required for client CRM");
    const client = await ctx.db.get(args.clientId);
    if (!client || client.agencyId !== agencyId) throw new Error("client not found");
    const existing = workspaces.find((w) => w.kind === "client" && w.clientId === args.clientId);
    if (existing) return existing;
    const id = await ctx.db.insert("crmWorkspaces", {
      kind: "client",
      agencyId,
      clientId: args.clientId,
    });
    return { _id: id, kind: "client", agencyId, clientId: args.clientId };
  }

  const agencyWs = workspaces.find((w) => w.kind === "agency");
  if (!agencyWs) throw new Error("Agency CRM workspace missing — complete onboarding");
  return agencyWs;
}
