import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAgencyByClerkOrg, requireAgencyOrg } from "./lib/auth";
import { collectAgencyTasks } from "./lib/tenant";
import type { Id } from "./_generated/dataModel";

const taskFlag = v.union(v.literal("crm_nurture"), v.literal("delivery"));

async function assertClientInAgency(
  ctx: { db: { get: (id: Id<"clients">) => Promise<{ agencyId: Id<"agencies"> } | null> } },
  clientId: Id<"clients">,
  agencyId: Id<"agencies">,
) {
  const client = await ctx.db.get(clientId);
  if (!client || client.agencyId !== agencyId) return null;
  return client;
}

export const list = query({
  args: {
    /** Filter lens: CRM nurture vs Client PM delivery (ADR-0035) */
    lens: v.optional(v.union(v.literal("crm_nurture"), v.literal("delivery"), v.literal("all"))),
    clientId: v.optional(v.id("clients")),
    projectId: v.optional(v.id("projects")),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];

    let rows;
    if (args.projectId) {
      const project = await ctx.db.get(args.projectId);
      if (!project) return [];
      const client = await assertClientInAgency(ctx, project.clientId, agency._id);
      if (!client) return [];
      rows = await ctx.db
        .query("tasks")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
        .collect();
    } else if (args.clientId) {
      const client = await assertClientInAgency(ctx, args.clientId, agency._id);
      if (!client) return [];
      rows = await ctx.db
        .query("tasks")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId))
        .collect();
    } else {
      rows = await collectAgencyTasks(ctx, agency._id);
    }

    const lens = args.lens ?? "all";
    if (lens === "crm_nurture") {
      rows = rows.filter((t) => t.flags.includes("crm_nurture"));
    } else if (lens === "delivery") {
      rows = rows.filter((t) => t.flags.includes("delivery"));
    }
    if (args.status) {
      rows = rows.filter((t) => t.status === args.status);
    }

    return rows.map((t) => ({
      id: t._id,
      title: t.title,
      status: t.status,
      flags: t.flags,
      tags: t.tags,
      clientId: t.clientId,
      projectId: t.projectId,
      contactId: t.contactId,
      workspaceId: t.workspaceId,
      assigneeUserId: t.assigneeUserId,
    }));
  },
});

export const add = mutation({
  args: {
    title: v.string(),
    flags: v.array(taskFlag),
    tags: v.optional(v.array(v.string())),
    clientId: v.optional(v.id("clients")),
    projectId: v.optional(v.id("projects")),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId, identity } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");

    const title = args.title.trim();
    if (!title) throw new Error("title required");

    const flags: ("crm_nurture" | "delivery")[] = args.flags.length
      ? args.flags
      : ["crm_nurture"];

    let clientId = args.clientId;
    let workspaceId: Id<"crmWorkspaces"> | undefined;

    if (args.projectId) {
      const project = await ctx.db.get(args.projectId);
      if (!project) throw new Error("project not found");
      const client = await assertClientInAgency(ctx, project.clientId, agency._id);
      if (!client) throw new Error("project not in agency");
      if (clientId && clientId !== project.clientId) {
        throw new Error("project does not belong to specified client");
      }
      clientId = project.clientId;
    } else if (clientId) {
      const client = await assertClientInAgency(ctx, clientId, agency._id);
      if (!client) throw new Error("client not found");
    }

    // Delivery tasks need a client
    if (flags.includes("delivery") && !clientId) {
      throw new Error("delivery tasks require clientId or projectId");
    }

    // CRM nurture without client → Agency CRM workspace
    if (flags.includes("crm_nurture") && !clientId) {
      const workspaces = await ctx.db
        .query("crmWorkspaces")
        .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
        .collect();
      const agencyWs = workspaces.find((w) => w.kind === "agency");
      workspaceId = agencyWs?._id;
    }

    if (!clientId && !workspaceId) {
      throw new Error("Task must belong to a client or agency CRM workspace");
    }

    const id = await ctx.db.insert("tasks", {
      title,
      status: args.status ?? "todo",
      flags,
      tags: args.tags ?? [],
      clientId,
      projectId: args.projectId,
      workspaceId,
      assigneeUserId: identity.subject,
    });

    const row = await ctx.db.get(id);
    return {
      id,
      title: row!.title,
      status: row!.status,
      flags: row!.flags,
      tags: row!.tags,
      clientId: row!.clientId,
      projectId: row!.projectId,
    };
  },
});

export const update = mutation({
  args: {
    taskId: v.id("tasks"),
    patch: v.object({
      title: v.optional(v.string()),
      status: v.optional(v.string()),
      flags: v.optional(v.array(taskFlag)),
      tags: v.optional(v.array(v.string())),
      projectId: v.optional(v.union(v.id("projects"), v.null())),
      clientId: v.optional(v.union(v.id("clients"), v.null())),
    }),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");

    const task = await ctx.db.get(args.taskId);
    if (!task) throw new Error("task not found");

    if (task.clientId) {
      const client = await assertClientInAgency(ctx, task.clientId, agency._id);
      if (!client) throw new Error("task not in agency");
    } else if (task.workspaceId) {
      const ws = await ctx.db.get(task.workspaceId);
      if (!ws || ws.agencyId !== agency._id) throw new Error("task not in agency");
    } else {
      throw new Error("task not in agency");
    }

    const patch: Record<string, unknown> = {};
    if (args.patch.title !== undefined) {
      const trimmed = args.patch.title.trim();
      if (!trimmed) throw new Error("title required");
      patch.title = trimmed;
    }
    if (args.patch.status !== undefined) patch.status = args.patch.status;
    if (args.patch.flags !== undefined) patch.flags = args.patch.flags;
    if (args.patch.tags !== undefined) patch.tags = args.patch.tags;

    let nextClientId: Id<"clients"> | undefined =
      args.patch.clientId === undefined
        ? task.clientId
        : args.patch.clientId === null
          ? undefined
          : args.patch.clientId;
    const nextProjectId: Id<"projects"> | undefined =
      args.patch.projectId === undefined
        ? task.projectId
        : args.patch.projectId === null
          ? undefined
          : args.patch.projectId;

    if (nextProjectId !== undefined) {
      const project = await ctx.db.get(nextProjectId);
      if (!project) throw new Error("project not found");
      const projectClient = await assertClientInAgency(ctx, project.clientId, agency._id);
      if (!projectClient) throw new Error("project not in agency");
      if (args.patch.clientId !== undefined && nextClientId !== project.clientId) {
        throw new Error("project does not belong to specified client");
      }
      nextClientId = project.clientId;
    } else if (nextClientId !== undefined) {
      const targetClient = await assertClientInAgency(ctx, nextClientId, agency._id);
      if (!targetClient) throw new Error("client not found");
    }

    if (!nextClientId && !task.workspaceId) {
      throw new Error("Cannot orphan task without client or workspace");
    }

    if (args.patch.projectId !== undefined) {
      patch.projectId = nextProjectId;
    }
    if (args.patch.clientId !== undefined || nextClientId !== task.clientId) {
      patch.clientId = nextClientId;
    }

    await ctx.db.patch(args.taskId, patch);
    const row = await ctx.db.get(args.taskId);
    return {
      id: row!._id,
      title: row!.title,
      status: row!.status,
      flags: row!.flags,
      tags: row!.tags,
      clientId: row!.clientId,
      projectId: row!.projectId,
    };
  },
});

/** Promote CRM nurture task into Client PM delivery under a Project (ADR-0035). */
export const promoteToProject = mutation({
  args: {
    taskId: v.id("tasks"),
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");

    const task = await ctx.db.get(args.taskId);
    if (!task) throw new Error("task not found");

    // Source task must already belong to this agency
    if (task.clientId) {
      const srcClient = await assertClientInAgency(ctx, task.clientId, agency._id);
      if (!srcClient) throw new Error("task not in agency");
    } else if (task.workspaceId) {
      const ws = await ctx.db.get(task.workspaceId);
      if (!ws || ws.agencyId !== agency._id) throw new Error("task not in agency");
    } else {
      throw new Error("task not in agency");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("project not found");
    const client = await assertClientInAgency(ctx, project.clientId, agency._id);
    if (!client) throw new Error("project not in agency");

    const flags = Array.from(new Set([...task.flags.filter((f) => f !== "crm_nurture"), "delivery"]));

    await ctx.db.patch(args.taskId, {
      flags,
      projectId: args.projectId,
      clientId: project.clientId,
    });

    return { id: args.taskId, flags, projectId: args.projectId, clientId: project.clientId };
  },
});

export const listProjects = query({
  args: { clientId: v.optional(v.id("clients")) },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];

    if (args.clientId) {
      const client = await assertClientInAgency(ctx, args.clientId, agency._id);
      if (!client) return [];
      const rows = await ctx.db
        .query("projects")
        .withIndex("by_client", (q) => q.eq("clientId", args.clientId!))
        .collect();
      return rows.map((p) => ({ id: p._id, name: p.name, clientId: p.clientId }));
    }

    const clients = await ctx.db
      .query("clients")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();
    const projectBuckets = await Promise.all(
      clients.map((c) =>
        ctx.db
          .query("projects")
          .withIndex("by_client", (q) => q.eq("clientId", c._id))
          .collect(),
      ),
    );
    return projectBuckets
      .flat()
      .map((p) => ({ id: p._id, name: p.name, clientId: p.clientId }));
  },
});

export const addProject = mutation({
  args: {
    clientId: v.id("clients"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) throw new Error("Agency not found");
    const client = await assertClientInAgency(ctx, args.clientId, agency._id);
    if (!client) throw new Error("client not found");
    const name = args.name.trim();
    if (!name) throw new Error("name required");
    const id = await ctx.db.insert("projects", { clientId: args.clientId, name });
    return { id, name, clientId: args.clientId };
  },
});
