import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery, query } from "./_generated/server";
import {
  getAgencyByClerkOrg,
  requireActionAgencyAdmin,
  requireAgencyOrg,
} from "./lib/auth";
import { normalizeEmailDomain } from "./lib/security";
import { isLiveAppUrlSafe } from "./lib/stripeWebhook";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const RESEND_TIMEOUT_MS = 15_000;

async function fetchResend(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new ConvexError("Resend API request timed out or failed — please try again.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve dedicated domain-provisioning Resend key.
 * In live production (public https MC_APP_URL or configured RESEND_SYSTEM_API_KEY / RESEND_FROM),
 * fail closed unless `RESEND_DOMAINS_API_KEY` is explicitly configured so tenant ESP never uses
 * the platform invite-sending key or silently enters mock mode.
 */
function resolveResendDomainsApiKey(): string | null {
  const dedicated = process.env["RESEND_DOMAINS_API_KEY"]?.trim();
  if (dedicated) return dedicated;

  const isLiveProd =
    isLiveAppUrlSafe("live", process.env["MC_APP_URL"]?.trim()).ok ||
    Boolean(process.env["RESEND_SYSTEM_API_KEY"]?.trim()) ||
    Boolean(process.env["RESEND_FROM"]?.trim());
  if (isLiveProd) {
    throw new ConvexError(
      "Custom sending domain provisioning is not enabled on this environment yet.",
    );
  }
  return process.env["RESEND_API_KEY"]?.trim() || null;
}

/** List Email Domains for Agency (Agency ESP) or a Client (Client ESP). */
export const listDomains = query({
  args: {
    clientId: v.optional(v.id("clients")),
    /** When true, return all domains for the agency (agency + client). */
    all: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireAgencyOrg(ctx);
    const agency = await getAgencyByClerkOrg(ctx, clerkOrgId);
    if (!agency) return [];
    const rows = await ctx.db
      .query("emailDomains")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .collect();

    const filtered = args.all
      ? rows
      : args.clientId
        ? rows.filter((d) => d.clientId === args.clientId)
        : rows.filter((d) => d.clientId === undefined);

    return filtered.map((d) => ({
      id: d._id,
      domain: d.domain,
      verified: d.verified,
      status: d.status,
      resendDomainId: d.resendDomainId,
      dnsRecords: d.dnsRecords,
      clientId: d.clientId,
    }));
  },
});

export const getDomainInternal = internalQuery({
  args: { id: v.id("emailDomains") },
  handler: async (ctx, args) => {
    return ctx.db.get(args.id);
  },
});

/**
 * Read-only precondition check for domain provisioning:
 * verifies agency existence, optional clientId ownership, and domain ownership across tenants.
 */
export const checkProvisionPreconditions = internalQuery({
  args: {
    clerkOrgId: v.string(),
    domain: v.string(),
    clientId: v.optional(v.id("clients")),
  },
  handler: async (ctx, args) => {
    const agency = await getAgencyByClerkOrg(ctx, args.clerkOrgId);
    if (!agency) return null;

    let clientInvalid = false;
    if (args.clientId) {
      const client = await ctx.db.get(args.clientId);
      if (!client || client.agencyId !== agency._id) {
        clientInvalid = true;
      }
    }

    const existingRows = await ctx.db
      .query("emailDomains")
      .withIndex("by_domain", (q) => q.eq("domain", args.domain))
      .collect();

    const ownedByOtherAgency = existingRows.some((r) => r.agencyId !== agency._id);
    const existingLiveRow = existingRows.find(
      (r) =>
        r.agencyId === agency._id &&
        typeof r.resendDomainId === "string" &&
        r.resendDomainId.length > 0 &&
        !r.resendDomainId.startsWith("mock_"),
    );

    return {
      agencyId: agency._id,
      clientInvalid,
      ownedByOtherAgency,
      existingLiveResendId: existingLiveRow?.resendDomainId,
    };
  },
});

export const upsertDomainRecord = internalMutation({
  args: {
    agencyId: v.id("agencies"),
    clientId: v.optional(v.id("clients")),
    domain: v.string(),
    verified: v.boolean(),
    resendDomainId: v.optional(v.string()),
    dnsRecords: v.optional(v.any()),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Re-check cross-tenant ownership inside mutation to eliminate TOCTOU race
    const domainRows = await ctx.db
      .query("emailDomains")
      .withIndex("by_domain", (q) => q.eq("domain", args.domain))
      .collect();
    if (domainRows.some((r) => r.agencyId !== args.agencyId)) {
      throw new Error("This domain is already configured for another agency");
    }

    const existing = await ctx.db
      .query("emailDomains")
      .withIndex("by_agency", (q) => q.eq("agencyId", args.agencyId))
      .collect();
    const match = existing.find(
      (d) =>
        d.domain === args.domain &&
        (args.clientId ? d.clientId === args.clientId : d.clientId === undefined),
    );
    if (match) {
      await ctx.db.patch(match._id, {
        verified: args.verified,
        resendDomainId: args.resendDomainId,
        dnsRecords: args.dnsRecords,
        status: args.status,
      });
      return match._id;
    }
    return ctx.db.insert("emailDomains", {
      agencyId: args.agencyId,
      clientId: args.clientId,
      domain: args.domain,
      verified: args.verified,
      resendDomainId: args.resendDomainId,
      dnsRecords: args.dnsRecords,
      status: args.status,
    });
  },
});

/**
 * Provision domain via Resend API (ADR-0036).
 * Admin-only, FQDN-validated, and strictly tenant-isolated.
 */
type ProvisionResult = {
  id: Id<"emailDomains">;
  domain: string;
  verified: boolean;
  status: string;
  resendDomainId: string | undefined;
  dnsRecords: unknown;
  mock: boolean;
};

export const provisionDomain = action({
  args: {
    domain: v.string(),
    clientId: v.optional(v.id("clients")),
  },
  handler: async (ctx, args): Promise<ProvisionResult> => {
    const { clerkOrgId: orgId } = await requireActionAgencyAdmin(ctx);

    const normalized = normalizeEmailDomain(args.domain);
    if (!normalized.ok) {
      throw new Error(normalized.error);
    }
    const domain = normalized.domain;

    const pre = await ctx.runQuery(internal.email.checkProvisionPreconditions, {
      clerkOrgId: orgId,
      domain,
      clientId: args.clientId,
    });
    if (!pre) throw new Error("Agency not found — complete workspace setup first");
    if (pre.clientInvalid) throw new Error("Client not found in this agency");
    if (pre.ownedByOtherAgency) {
      throw new Error("This domain is already configured for another agency");
    }

    const agencyId = pre.agencyId;
    const apiKey = resolveResendDomainsApiKey();

    let resendDomainId: string | undefined;
    let dnsRecords: unknown = null;
    let status = "pending_dns";
    let verified = false;
    let mock = false;

    if (!apiKey) {
      mock = true;
      resendDomainId = `mock_${domain}`;
      dnsRecords = [
        {
          record: "DKIM",
          type: "TXT",
          name: "resend._domainkey",
          value: "p=mock-dkim — set RESEND_API_KEY on Convex for live provision",
          ttl: "Auto",
          status: "not_started",
        },
        {
          record: "SPF",
          type: "TXT",
          name: "send",
          value: "v=spf1 include:amazonses.com ~all",
          ttl: "Auto",
          status: "not_started",
        },
        {
          record: "MX",
          type: "MX",
          name: "send",
          value: "feedback-smtp.us-east-1.amazonses.com",
          priority: 10,
          ttl: "Auto",
          status: "not_started",
        },
      ];
      status = "pending_dns_mock";
    } else {
      const createRes = await fetchResend("https://api.resend.com/domains", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: domain }),
      });
      const createJson = (await createRes.json().catch(() => ({}))) as {
        id?: string;
        status?: string;
        records?: unknown;
        message?: string;
      };

      if (!createRes.ok) {
        // Security boundary: NEVER enumerate GET /domains or adopt by name,
        // and never forward raw upstream collision errors that could act as a domain oracle.
        if (!pre.existingLiveResendId) {
          throw new ConvexError(
            `Could not register sending domain (HTTP ${createRes.status}). Verify the domain is valid and not already registered.`,
          );
        }

        resendDomainId = pre.existingLiveResendId;
        const getRes = await fetchResend(
          `https://api.resend.com/domains/${encodeURIComponent(resendDomainId)}`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
          },
        );
        if (!getRes.ok) {
          throw new ConvexError(`Could not refresh sending domain (HTTP ${getRes.status}).`);
        }
        const getJson = (await getRes.json().catch(() => ({}))) as {
          records?: unknown;
          status?: string;
        };
        dnsRecords = getJson.records ?? null;
        status = getJson.status ?? "pending";
        verified = status === "verified";
      } else {
        resendDomainId = createJson.id;
        dnsRecords = createJson.records ?? null;
        status = createJson.status ?? "not_started";
        verified = status === "verified";
      }
    }

    const id: Id<"emailDomains"> = await ctx.runMutation(internal.email.upsertDomainRecord, {
      agencyId,
      clientId: args.clientId,
      domain,
      verified,
      resendDomainId,
      dnsRecords,
      status,
    });

    return { id, domain, verified, status, resendDomainId, dnsRecords, mock };
  },
});

/** Trigger Resend verify + refresh DNS/status (Admin-only, agency-scoped). */
export const verifyDomain = action({
  args: {
    emailDomainId: v.id("emailDomains"),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ verified: boolean; status: string; mock: boolean }> => {
    const { clerkOrgId } = await requireActionAgencyAdmin(ctx);

    const agency = await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
      clerkOrgId,
    });
    if (!agency) throw new Error("Agency not found");

    const row = await ctx.runQuery(internal.email.getDomainInternal, {
      id: args.emailDomainId,
    });
    if (!row || row.agencyId !== agency._id) throw new Error("Domain not found");

    const apiKey = resolveResendDomainsApiKey();

    if (!apiKey) {
      await ctx.runMutation(internal.email.upsertDomainRecord, {
        agencyId: row.agencyId,
        clientId: row.clientId,
        domain: row.domain,
        verified: true,
        resendDomainId: row.resendDomainId,
        dnsRecords: row.dnsRecords,
        status: "verified_mock",
      });
      return { verified: true, status: "verified_mock", mock: true };
    }

    if (!row.resendDomainId || row.resendDomainId.startsWith("mock_")) {
      throw new ConvexError(
        "This domain was provisioned in mock mode. Re-provision it with live Resend before verifying.",
      );
    }

    const encodedId = encodeURIComponent(row.resendDomainId);
    const verifyRes = await fetchResend(
      `https://api.resend.com/domains/${encodedId}/verify`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
      },
    );
    if (!verifyRes.ok) {
      throw new ConvexError(`Resend verify failed (HTTP ${verifyRes.status}).`);
    }

    const getRes = await fetchResend(`https://api.resend.com/domains/${encodedId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!getRes.ok) {
      throw new ConvexError(`Resend status lookup failed (HTTP ${getRes.status}).`);
    }
    const getJson = (await getRes.json().catch(() => ({}))) as {
      status?: string;
      records?: unknown;
    };
    const status = getJson.status ?? "pending";
    const verified = status === "verified";

    await ctx.runMutation(internal.email.upsertDomainRecord, {
      agencyId: row.agencyId,
      clientId: row.clientId,
      domain: row.domain,
      verified,
      resendDomainId: row.resendDomainId,
      dnsRecords: getJson.records ?? row.dnsRecords,
      status,
    });

    return { verified, status, mock: false };
  },
});
