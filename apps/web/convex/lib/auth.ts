import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export type AuthCtx = QueryCtx | MutationCtx;

/** Require signed-in Clerk user. */
export async function requireUser(ctx: AuthCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated");
  }
  return identity;
}

/** Clerk JWT may expose org as org_id (template), orgId, or nested JWT v2 `o` claims. */
export function orgClaims(identity: Record<string, unknown>) {
  const nested = identity.o as { id?: unknown; rol?: unknown; slg?: unknown } | undefined;
  const nonEmpty = (val: unknown): string | undefined =>
    typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
  const orgId = nonEmpty(identity.org_id) ?? nonEmpty(identity.orgId) ?? nonEmpty(nested?.id);
  const orgRole =
    nonEmpty(identity.org_role) ?? nonEmpty(identity.orgRole) ?? nonEmpty(nested?.rol);
  const orgName = nonEmpty(identity.org_name) ?? nonEmpty(identity.orgName);
  return { orgId, orgRole, orgName };
}

export function isAdminRole(orgRole: string | undefined): boolean {
  return orgRole === "org:admin" || orgRole === "admin";
}

/**
 * Agency staff: active Clerk Organization = Agency (ADR-0015).
 * Client portal users have no orgId — use portal grants instead (ADR-0026).
 */
export async function requireAgencyOrg(ctx: AuthCtx) {
  const identity = await requireUser(ctx);
  const { orgId, orgRole, orgName } = orgClaims(identity as Record<string, unknown>);
  if (!orgId) {
    throw new Error("No active Agency organization — create or select an org");
  }
  return {
    identity,
    clerkOrgId: orgId,
    orgRole: orgRole ?? "org:member",
    orgName,
    isAdmin: isAdminRole(orgRole),
  };
}

export async function getAgencyByClerkOrg(ctx: AuthCtx, clerkOrgId: string) {
  return ctx.db
    .query("agencies")
    .withIndex("by_clerkOrg", (q) => q.eq("clerkOrgId", clerkOrgId))
    .unique();
}

/**
 * Single helper for agency staff mutations/queries (ADR-0015).
 * requireAgencyOrg + load agency row; throws if missing.
 */
export async function requireAgency(ctx: AuthCtx) {
  const claims = await requireAgencyOrg(ctx);
  const agency = await getAgencyByClerkOrg(ctx, claims.clerkOrgId);
  if (!agency) {
    throw new Error("Agency not found — complete onboarding first");
  }
  return { ...claims, agency };
}

/** Require Agency Admin role + loaded Agency row (ADR-0045). */
export async function requireAgencyAdmin(ctx: AuthCtx) {
  const ctxData = await requireAgency(ctx);
  if (!ctxData.isAdmin) {
    throw new Error("Admin role required");
  }
  return ctxData;
}

/** Extract Clerk Agency org claims inside Convex actions (supports nested JWT v2 `o` claims). */
export async function requireActionAgencyOrg(ctx: Pick<ActionCtx, "auth">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated");
  }
  const rec = identity as Record<string, unknown>;
  const { orgId, orgRole, orgName } = orgClaims(rec);
  if (!orgId) {
    throw new Error("No active Agency organization");
  }
  const email =
    (rec.email as string | undefined) ??
    (typeof identity.email === "string" ? identity.email : undefined);
  return {
    identity,
    clerkOrgId: orgId,
    orgRole: orgRole ?? "org:member",
    orgName,
    email,
    isAdmin: isAdminRole(orgRole),
  };
}

/** Require Agency Admin role inside Convex actions (ADR-0045). */
export async function requireActionAgencyAdmin(ctx: Pick<ActionCtx, "auth">) {
  const claims = await requireActionAgencyOrg(ctx);
  if (!claims.isAdmin) {
    throw new Error("Admin only");
  }
  return claims;
}

export function extractVerifiedIdentityEmail(
  identity: Record<string, unknown>,
): string | undefined {
  if (typeof identity.email !== "string") return undefined;
  const rawEmail = identity.email.trim().toLowerCase();
  if (!rawEmail) return undefined;
  const emailVerified = identity.emailVerified ?? identity.email_verified;
  if (emailVerified !== true && emailVerified !== "true") return undefined;
  return rawEmail;
}

/**
 * Unified Client Portal ACL reader (ADR-0026 / ADR-0027).
 * - Matches grants bound to `identity.subject` via `by_clerkUser`.
 * - Matches unbound (or self-bound) grants via `by_email` ONLY when email is non-empty and verified.
 * - Deduplicates by `_id` and drops grants referencing deleted clients.
 */
export async function getActivePortalGrants(
  ctx: AuthCtx,
  identity: { subject: string } & Record<string, unknown>,
): Promise<Array<Doc<"portalGrants"> & { clientName: string }>> {
  const userId = identity.subject;
  const email = extractVerifiedIdentityEmail(identity);

  const [byUser, byEmail] = await Promise.all([
    ctx.db
      .query("portalGrants")
      .withIndex("by_clerkUser", (q) => q.eq("clerkUserId", userId))
      .collect(),
    email
      ? ctx.db
          .query("portalGrants")
          .withIndex("by_email", (q) => q.eq("email", email))
          .collect()
      : Promise.resolve([] as Doc<"portalGrants">[]),
  ]);

  const seen = new Map<Id<"portalGrants">, Doc<"portalGrants">>();
  for (const g of byUser) {
    seen.set(g._id, g);
  }
  for (const g of byEmail) {
    if (!g.clerkUserId || g.clerkUserId === userId) {
      seen.set(g._id, g);
    }
  }

  const results: Array<Doc<"portalGrants"> & { clientName: string }> = [];
  const uniqueClientIds = Array.from(new Set([...seen.values()].map((g) => g.clientId)));
  const clientDocs = await Promise.all(uniqueClientIds.map((id) => ctx.db.get(id)));
  const clientMap = new Map<Id<"clients">, Doc<"clients">>();
  for (let i = 0; i < uniqueClientIds.length; i++) {
    const doc = clientDocs[i];
    if (doc) clientMap.set(uniqueClientIds[i]!, doc);
  }

  for (const g of seen.values()) {
    const client = clientMap.get(g.clientId);
    if (!client) continue;
    results.push({ ...g, clientName: client.name });
  }

  return results;
}

/** Confirm the signed-in portal user has an active grant for an existing Client. */
export async function hasPortalGrantForClient(
  ctx: AuthCtx,
  identity: { subject: string } & Record<string, unknown>,
  clientId: Id<"clients">,
): Promise<boolean> {
  const grants = await getActivePortalGrants(ctx, identity);
  return grants.some((g) => g.clientId === clientId);
}
