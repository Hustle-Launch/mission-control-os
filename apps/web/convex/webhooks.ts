"use node";

import dns from "node:dns/promises";
import https from "node:https";
import type { LookupAddress } from "node:dns";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireActionAgencyAdmin } from "./lib/auth";
import {
  isPrivateOrReservedIp,
  validateOutboundWebhookUrl,
  validateWebhookIdempotencyKey,
} from "./lib/security";

const MAX_WEBHOOK_PAYLOAD_BYTES = 65_536;
const WEBHOOK_TIMEOUT_MS = 10_000;

/**
 * Outbound webhook for automations (ADR-0043 action catalog).
 * Admin-only, SSRF-hardened (HTTPS-only, DNS-pinned A/AAAA validation, no redirects).
 */
export const fire = action({
  args: {
    url: v.string(),
    payload: v.optional(v.any()),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clerkOrgId } = await requireActionAgencyAdmin(ctx);

    const agency = await ctx.runQuery(internal.billing.getAgencyByClerkOrgInternal, {
      clerkOrgId,
    });
    if (!agency) throw new Error("Agency not found");

    const validated = validateOutboundWebhookUrl(args.url);
    if (!validated.ok) {
      throw new Error(validated.error);
    }

    if (args.idempotencyKey !== undefined && !validateWebhookIdempotencyKey(args.idempotencyKey)) {
      throw new Error("Invalid idempotencyKey format");
    }

    const bodyStr = JSON.stringify({
      source: "mission-control",
      at: Date.now(),
      payload: args.payload ?? {},
    });
    const bodyBytes = Buffer.byteLength(bodyStr, "utf8");
    if (bodyBytes > MAX_WEBHOOK_PAYLOAD_BYTES) {
      throw new Error("Webhook payload exceeds 64 KB limit");
    }

    // Resolve all A and AAAA records and verify none point to private/reserved space.
    let resolved: LookupAddress[];
    try {
      resolved = await dns.lookup(validated.hostname, { all: true });
    } catch {
      return {
        ok: false,
        handoff: true,
        error: "Could not resolve webhook hostname",
      };
    }

    if (!resolved.length) {
      return {
        ok: false,
        handoff: true,
        error: "Webhook hostname returned no DNS records",
      };
    }

    for (const record of resolved) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new Error("Webhook target resolved to a blocked private or reserved IP address");
      }
    }

    const pinned = resolved.map((r) => ({ address: r.address, family: r.family }));
    const primary = pinned[0]!;

    const headers: Record<string, string | number> = {
      "Content-Type": "application/json",
      "Content-Length": bodyBytes,
      Host: validated.url.host,
    };
    if (args.idempotencyKey) {
      headers["Idempotency-Key"] = args.idempotencyKey;
    }

    return new Promise<{
      ok: boolean;
      status?: number;
      handoff: boolean;
      error?: string;
    }>((resolve) => {
      const req = https.request(
        {
          hostname: validated.hostname,
          port: 443,
          path: `${validated.url.pathname}${validated.url.search}`,
          method: "POST",
          servername: validated.hostname,
          headers,
          timeout: WEBHOOK_TIMEOUT_MS,
          // Pin connection strictly to pre-validated DNS addresses (Node 20/22 `all: true` safe)
          lookup: (_host, options, cb) => {
            if (typeof options === "object" && options !== null && "all" in options && options.all) {
              cb(null, pinned as unknown as string, primary.family);
            } else {
              cb(null, primary.address, primary.family);
            }
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          res.resume();
          if (status >= 300 && status < 400) {
            resolve({
              ok: false,
              status,
              handoff: true,
              error: "Webhook redirects are not allowed",
            });
            return;
          }
          if (status < 200 || status >= 300) {
            resolve({
              ok: false,
              status,
              handoff: true,
              error: `Webhook HTTP ${status}`,
            });
            return;
          }
          resolve({ ok: true, status, handoff: false });
        },
      );

      req.on("timeout", () => {
        req.destroy();
        resolve({
          ok: false,
          handoff: true,
          error: "Webhook request timed out",
        });
      });

      req.on("error", () => {
        resolve({
          ok: false,
          handoff: true,
          error: "Webhook delivery failed (network error)",
        });
      });

      req.write(bodyStr);
      req.end();
    });
  },
});
