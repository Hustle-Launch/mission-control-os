import { ConvexError, v } from "convex/values";
import { action, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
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
const PORTAL_INVITE_HOURLY_CAP = 20;
const PORTAL_INVITE_HOURLY_WINDOW_MS = 3_600_000;
const PORTAL_INVITE_RECIPIENT_COOLDOWN_MS = 300_000;

/**
 * Verify agency exists, `to` has an active portal grant under this agency (preferring `clientId`
 * when specified), and rate-limit caps have not been exceeded.
 */
export const checkPortalInviteTarget = internalQuery({
  args: {
    clerkOrgId: v.string(),
    to: v.string(),
    clientId: v.optional(v.id("clients")),
  },
  handler: async (ctx, args) => {
    const agency = await getAgencyByClerkOrg(ctx, args.clerkOrgId);
    if (!agency) return null;

    const grants = await ctx.db
      .query("portalGrants")
      .withIndex("by_email", (q) => q.eq("email", args.to))
      .collect();

    let matchedClientName: string | undefined;
    let hasGrant = false;
    for (const g of grants) {
      if (args.clientId && g.clientId !== args.clientId) continue;
      const client = await ctx.db.get(g.clientId);
      if (client && client.agencyId === agency._id) {
        hasGrant = true;
        matchedClientName = client.name;
        break;
      }
    }

    const now = Date.now();
    const hourCutoff = now - PORTAL_INVITE_HOURLY_WINDOW_MS;
    const recipientCutoff = now - PORTAL_INVITE_RECIPIENT_COOLDOWN_MS;
    const recentEvents = await ctx.db
      .query("activityEvents")
      .withIndex("by_agency", (q) => q.eq("agencyId", agency._id))
      .order("desc")
      .take(100);

    let sentLastHour = 0;
    let sentToRecipientRecently = false;
    for (const ev of recentEvents) {
      if (ev.kind !== "portal.invite_email_sent") continue;
      if (ev.createdAt >= hourCutoff) {
        sentLastHour++;
      }
      if (ev.entityId === args.to && ev.createdAt >= recipientCutoff) {
        sentToRecipientRecently = true;
      }
    }

    let rateLimitError: string | undefined;
    if (sentToRecipientRecently) {
      rateLimitError =
        "An invite email was already sent to this address within the last 5 minutes.";
    } else if (sentLastHour >= PORTAL_INVITE_HOURLY_CAP) {
      rateLimitError =
        "Hourly portal invite email limit (20/hour) reached. Share the /portal link directly or try again shortly.";
    }

    return {
      agencyId: agency._id,
      agencyName: agency.name,
      hasGrant,
      clientName: matchedClientName,
      rateLimitError,
    };
  },
});

export const recordPortalInviteEmailSent = internalMutation({
  args: {
    agencyId: v.id("agencies"),
    to: v.string(),
    resendId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("activityEvents", {
      agencyId: args.agencyId,
      kind: "portal.invite_email_sent",
      message: `Sent Client Portal invite email to ${args.to}${args.resendId ? ` (${args.resendId})` : ""}`,
      entityType: "portalGrants",
      entityId: args.to,
      createdAt: Date.now(),
    });
  },
});

/**
 * System mail via Resend (ADR-0036) — portal invites, product mail.
 * Admin-only, verified against agency portal grants, rate-limited, HTML-escaped, and same-origin locked.
 */
export type PortalInviteEmailResult =
  | { ok: true; mock: true; to: string; subject: string; note: string }
  | { ok: true; mock: false; id?: string; to: string };

export const sendPortalInviteEmail = action({
  args: {
    to: v.string(),
    clientId: v.optional(v.id("clients")),
    /** @deprecated Ignored (derived from DB); retained for deploy-skew compatibility. */
    agencyName: v.optional(v.string()),
    /** @deprecated Ignored (derived from DB); retained for deploy-skew compatibility. */
    clientName: v.optional(v.string()),
    portalUrl: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<PortalInviteEmailResult> => {
    const { clerkOrgId } = await requireActionAgencyAdmin(ctx);

    const to = args.to.trim().toLowerCase();
    if (!isValidEmail(to)) {
      throw new ConvexError("Valid recipient email address is required");
    }

    const target: {
      agencyId: Id<"agencies">;
      agencyName: string;
      hasGrant: boolean;
      clientName?: string;
      rateLimitError?: string;
    } | null = await ctx.runQuery(internal.notify.checkPortalInviteTarget, {
      clerkOrgId,
      to,
      clientId: args.clientId,
    });
    if (!target) throw new ConvexError("Agency not found");
    if (!target.hasGrant) {
      throw new ConvexError("Create a portal grant for this email before sending an invite email");
    }

    const apiKey =
      process.env["RESEND_SYSTEM_API_KEY"]?.trim() || process.env["RESEND_API_KEY"]?.trim();
    const configuredAppUrl = process.env["MC_APP_URL"]?.trim();
    if (apiKey) {
      const liveCheck = isLiveAppUrlSafe("live", configuredAppUrl);
      if (!liveCheck.ok) {
        throw new ConvexError(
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
      throw new ConvexError(`Invalid portalUrl: ${checked.error}`);
    }
    if (apiKey) {
      const urlSafety = isLiveAppUrlSafe("live", checked.url);
      if (!urlSafety.ok) {
        throw new ConvexError("Live portal invite URLs must use a public https:// origin");
      }
    }
    // Canonicalize strictly to `${origin}/portal` so query strings or fragments are never reflected in emails.
    const portalUrl = `${new URL(checked.url).origin}/portal`;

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

    if (target.rateLimitError) {
      throw new ConvexError(target.rateLimitError);
    }

    const fromCheck = validateResendFromAddress(process.env["RESEND_FROM"]);
    if (!fromCheck.ok) {
      throw new ConvexError(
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
    } catch {
      throw new ConvexError(
        "Email service timed out or could not be reached — please try again shortly.",
      );
    } finally {
      clearTimeout(timer);
    }

    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new ConvexError(json.message ?? `Email delivery failed (HTTP ${res.status})`);
    }
    await ctx.runMutation(internal.notify.recordPortalInviteEmailSent, {
      agencyId: target.agencyId,
      to,
      resendId: json.id,
    });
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
