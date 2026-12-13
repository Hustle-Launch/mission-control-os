import { v } from "convex/values";
import { action, internalAction, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAgencyByClerkOrg, requireActionAgencyAdmin } from "./lib/auth";
import {
  escapeHtml,
  getAllowedOrigins,
  getAppUrl,
  isValidEmail,
  stripCrlf,
  validateResendFromAddress,
  validateSameOriginUrl,
} from "./lib/security";
import { isLiveAppUrlSafe } from "./lib/stripeWebhook";

const RESEND_TIMEOUT_MS = 10_000;

/**
 * Verify agency exists and `to` has an active portal grant under one of this agency's clients.
 */
export const checkPortalInviteTarget = internalQuery({
  args: {
    clerkOrgId: v.string(),
    to: v.string(),
  },
  handler: async (ctx, args) => {
    const agency = await getAgencyByClerkOrg(ctx, args.clerkOrgId);
    if (!agency) return null;

    const grants = await ctx.db
      .query("portalGrants")
      .withIndex("by_email", (q) => q.eq("email", args.to))
      .collect();

    for (const g of grants) {
      const client = await ctx.db.get(g.clientId);
      if (client && client.agencyId === agency._id) {
        return {
          agencyId: agency._id,
          agencyName: agency.name,
          hasGrant: true,
          clientName: client.name,
        };
      }
    }

    return {
      agencyId: agency._id,
      agencyName: agency.name,
      hasGrant: false,
      clientName: undefined as string | undefined,
    };
  },
});

/**
 * System mail via Resend (ADR-0036) — portal invites, product mail.
 * Admin-only, verified against agency portal grants, HTML-escaped, and same-origin locked.
 */
export type PortalInviteEmailResult =
  | { ok: true; mock: true; to: string; subject: string; note: string }
  | { ok: true; mock: false; id?: string; to: string };

export const sendPortalInviteEmail = action({
  args: {
    to: v.string(),
    agencyName: v.optional(v.string()),
    clientName: v.optional(v.string()),
    portalUrl: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<PortalInviteEmailResult> => {
    const { clerkOrgId } = await requireActionAgencyAdmin(ctx);

    const to = args.to.trim().toLowerCase();
    if (!isValidEmail(to)) {
      throw new Error("Valid recipient email address is required");
    }

    const target: {
      agencyName: string;
      hasGrant: boolean;
      clientName?: string;
    } | null = await ctx.runQuery(internal.notify.checkPortalInviteTarget, {
      clerkOrgId,
      to,
    });
    if (!target) throw new Error("Agency not found");
    if (!target.hasGrant) {
      throw new Error("Create a portal grant for this email before sending an invite email");
    }

    const apiKey = process.env["RESEND_API_KEY"]?.trim();
    const configuredAppUrl = process.env["MC_APP_URL"]?.trim();
    if (apiKey) {
      const liveCheck = isLiveAppUrlSafe("live", configuredAppUrl);
      if (!liveCheck.ok) {
        throw new Error(
          "MC_APP_URL must be configured as a public https:// origin before sending live portal invite emails",
        );
      }
    }

    const allowedOrigins = getAllowedOrigins();
    if (!apiKey && !configuredAppUrl) {
      allowedOrigins.push("http://localhost:5173", "http://127.0.0.1:5173");
    }

    const candidatePortalUrl = args.portalUrl?.trim() || `${getAppUrl()}/portal`;
    const checked = validateSameOriginUrl(candidatePortalUrl, allowedOrigins, {
      exactPathname: "/portal",
    });
    if (!checked.ok) {
      throw new Error(`Invalid portalUrl: ${checked.error}`);
    }
    if (apiKey) {
      const urlSafety = isLiveAppUrlSafe("live", checked.url);
      if (!urlSafety.ok) {
        throw new Error("Live portal invite URLs must use a public https:// origin");
      }
    }
    const portalUrl = checked.url;

    // Derive both agencyName and clientName strictly from DB (never untrusted caller overrides)
    const safeAgencyName = stripCrlf(target.agencyName || "Your agency").slice(0, 120);
    const rawClientName = target.clientName?.trim() || "";
    const safeClientName = stripCrlf(rawClientName).slice(0, 120);

    const subject = stripCrlf(`${safeAgencyName} invited you to Mission Control`).slice(0, 200);
    const html = `
      <p>You've been invited to the Client Portal${safeClientName ? ` for <strong>${escapeHtml(safeClientName)}</strong>` : ""} by ${escapeHtml(safeAgencyName)}.</p>
      <p><a href="${escapeHtml(portalUrl)}">Open portal</a></p>
      <p>You will sign in with this email and will <em>not</em> join the agency's staff organization.</p>
    `;

    if (!apiKey) {
      return {
        ok: true,
        mock: true,
        to,
        subject,
        note: "Email delivery is in preview mode (RESEND_API_KEY unset) — invite email not sent",
      };
    }

    const fromCheck = validateResendFromAddress(process.env["RESEND_FROM"]);
    if (!fromCheck.ok) {
      throw new Error(
        `Email sender not ready (${fromCheck.error}) — set RESEND_FROM to a verified sender domain`,
      );
    }
    const from = fromCheck.from;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          html,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new Error(json.message ?? `Resend error ${res.status}`);
    }
    return { ok: true, mock: false, id: json.id, to };
  },
});

/** Internal ping for scheduled jobs / Trigger handoff smoke. */
export const logSystem = internalAction({
  args: { message: v.string() },
  handler: async (_ctx, args) => {
    console.log("[mc-notify]", args.message);
    return { ok: true };
  },
});

/**
 * SMS notify stub (ADR-0033 channel readiness).
 * Admin-only; wire Twilio / provider when SMS_PROVIDER_* env is set.
 */
export const sendSms = action({
  args: {
    to: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireActionAgencyAdmin(ctx);
    const agency = await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
      clerkOrgId,
    });
    if (!agency) throw new Error("Agency not found");

    const sid = process.env["TWILIO_ACCOUNT_SID"]?.trim();
    const token = process.env["TWILIO_AUTH_TOKEN"]?.trim();
    const from = process.env["TWILIO_FROM"]?.trim();
    if (!sid || !token || !from) {
      return {
        ok: true,
        mock: true,
        to: args.to,
        note: "SMS provider env unset — message not sent",
      };
    }
    return {
      ok: true,
      mock: false,
      to: args.to,
      note: "Twilio credentials present — implement send in next iteration",
    };
  },
});
