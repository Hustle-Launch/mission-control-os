import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  extractValidatedAgencyId,
  sha256Hex,
  verifySecretToken,
} from "./lib/security";
import {
  classifyStripeMode,
  normalizeStripeEvent,
  readStripePriceMapFromEnv,
  shouldDispatchStripeEvent,
  verifyStripeSignature,
} from "./lib/stripeWebhook";

/**
 * Agent, Trigger handoff, & Stripe webhook HTTP surface (ADR-0004/0012/0031/0046).
 * - /agent/*: fail-closed per-agency `mc_agent_*` token (authoritatively binds agencyId)
 *   OR operator `MC_AGENT_SECRET` (requires validated agencyId).
 * - /trigger/handoffs*: fail-closed `MC_TRIGGER_SECRET || MC_AGENT_SECRET` (rejects `mc_agent_*`).
 * - /stripe/webhook: fail-closed `STRIPE_WEBHOOK_SECRET` HMAC verify + state-machine dispatch.
 */
const http = httpRouter();

const MAX_FINDINGS_PER_REQUEST = 200;
const FINDINGS_BATCH_CHUNK = 50;

function jsonError(status: number, error: string) {
  return new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function optionalString(val: unknown): string | undefined {
  return typeof val === "string" ? val : undefined;
}

function bearerTokenFrom(req: Request): string {
  const auth = req.headers.get("Authorization") ?? "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

async function authenticateAgentRequest(
  ctx: ActionCtx,
  req: Request,
  bodyAgencyId?: string,
): Promise<
  | { ok: true; agencyId: Id<"agencies"> }
  | { ok: false; response: Response }
> {
  const token = bearerTokenFrom(req);

  // Path 1: Per-agency agent token (`mc_agent_*`) — authoritatively binds agencyId.
  if (token.startsWith("mc_agent_")) {
    const refreshHash = await sha256Hex(token);
    const verified = await ctx.runQuery(internal.agent.verifyTokenInternal, {
      refreshHash,
    });
    if (!verified) {
      return { ok: false, response: jsonError(401, "unauthorized") };
    }
    const headerAgency = req.headers.get("X-MC-Agency-Id")?.trim();
    const bodyAgency = bodyAgencyId?.trim();
    if (
      (headerAgency && headerAgency !== String(verified.agencyId)) ||
      (bodyAgency && bodyAgency !== String(verified.agencyId))
    ) {
      return { ok: false, response: jsonError(403, "agency_mismatch") };
    }
    return { ok: true, agencyId: verified.agencyId };
  }

  // Path 2: Fail-closed operator MC_AGENT_SECRET + explicit validated agencyId.
  const secretCheck = verifySecretToken(
    req.headers.get("Authorization"),
    process.env.MC_AGENT_SECRET,
  );
  if (!secretCheck.ok) {
    return {
      ok: false,
      response: jsonError(secretCheck.status, secretCheck.error),
    };
  }

  const agencyCheck = extractValidatedAgencyId(
    req.headers.get("X-MC-Agency-Id"),
    bodyAgencyId,
  );
  if (!agencyCheck.ok) {
    return { ok: false, response: jsonError(400, agencyCheck.error) };
  }
  return { ok: true, agencyId: agencyCheck.agencyId as Id<"agencies"> };
}

function authenticateTriggerRequest(
  req: Request,
): { ok: true } | { ok: false; response: Response } {
  const token = bearerTokenFrom(req);
  if (token.startsWith("mc_agent_")) {
    return { ok: false, response: jsonError(403, "trigger_secret_required") };
  }
  const expected =
    process.env.MC_TRIGGER_SECRET?.trim() || process.env.MC_AGENT_SECRET?.trim();
  const check = verifySecretToken(req.headers.get("Authorization"), expected);
  if (!check.ok) {
    return { ok: false, response: jsonError(check.status, check.error) };
  }
  return { ok: true };
}

http.route({
  path: "/agent/health",
  method: "GET",
  handler: httpAction(async () => {
    return Response.json({
      ok: true,
      service: "mission-control-agent-http",
      ts: Date.now(),
    });
  }),
});

http.route({
  path: "/agent/heartbeat",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await readJsonObject(req);
    const auth = await authenticateAgentRequest(ctx, req, optionalString(body.agencyId));
    if (!auth.ok) return auth.response;

    try {
      await ctx.runMutation(internal.schedules.touchPresence, {
        agencyId: auth.agencyId,
        deviceLabel: optionalString(body.deviceLabel),
        source: optionalString(body.source) ?? "heartbeat",
      });
      return Response.json({ ok: true, ts: Date.now() });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

/** Trigger.dev / local worker handoff plane (ADR-0046). */
http.route({
  path: "/trigger/handoffs",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const auth = authenticateTriggerRequest(req);
    if (!auth.ok) return auth.response;
    const items = await ctx.runQuery(internal.handoffs.listQueuedInternal, {
      limit: 20,
    });
    return Response.json({ ok: true, data: { items } });
  }),
});

http.route({
  path: "/trigger/handoffs/claim",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const auth = authenticateTriggerRequest(req);
    if (!auth.ok) return auth.response;
    const body = await readJsonObject(req);
    const handoffId = optionalString(body.handoffId);
    if (!handoffId) {
      return jsonError(400, "handoffId required");
    }
    try {
      const job = await ctx.runMutation(internal.handoffs.claimInternal, {
        handoffId: handoffId as Id<"automationHandoffs">,
      });
      return Response.json({ ok: true, data: job });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

http.route({
  path: "/trigger/handoffs/complete",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const auth = authenticateTriggerRequest(req);
    if (!auth.ok) return auth.response;
    const body = await readJsonObject(req);
    const handoffId = optionalString(body.handoffId);
    if (!handoffId) {
      return jsonError(400, "handoffId required");
    }
    if (body.status != null && body.status !== "done" && body.status !== "failed") {
      return jsonError(400, "status must be done|failed");
    }
    try {
      const res = await ctx.runMutation(internal.handoffs.completeInternal, {
        handoffId: handoffId as Id<"automationHandoffs">,
        status: body.status === "failed" ? "failed" : "done",
        note: optionalString(body.note),
      });
      return Response.json({ ok: true, data: res });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

http.route({
  path: "/agent/jobs",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const auth = await authenticateAgentRequest(ctx, req);
    if (!auth.ok) return auth.response;
    try {
      const jobs = await ctx.runQuery(internal.jobs.listQueuedInternal, {
        limit: 10,
        agencyId: auth.agencyId,
      });
      return Response.json({ ok: true, data: { items: jobs } });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

http.route({
  path: "/agent/jobs/claim",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await readJsonObject(req);
    const auth = await authenticateAgentRequest(ctx, req, optionalString(body.agencyId));
    if (!auth.ok) return auth.response;
    const crawlRunId = optionalString(body.crawlRunId);
    if (!crawlRunId) {
      return jsonError(400, "crawlRunId required");
    }
    try {
      const job = await ctx.runMutation(internal.jobs.claimInternal, {
        crawlRunId: crawlRunId as Id<"crawlRuns">,
        agencyId: auth.agencyId,
      });
      return Response.json({ ok: true, data: job });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

http.route({
  path: "/agent/findings",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await readJsonObject(req);
    const auth = await authenticateAgentRequest(ctx, req, optionalString(body.agencyId));
    if (!auth.ok) return auth.response;

    const crawlRunId = optionalString(body.crawlRunId);
    if (crawlRunId && Array.isArray(body.findings)) {
      const findings = body.findings as Array<{
        type?: unknown;
        severity?: unknown;
        url?: unknown;
        message?: unknown;
      }>;
      if (findings.length > MAX_FINDINGS_PER_REQUEST) {
        return jsonError(
          400,
          `findings batch exceeds limit of ${MAX_FINDINGS_PER_REQUEST}`,
        );
      }
      for (const f of findings) {
        if (!f || typeof f.type !== "string" || !f.type.trim() || typeof f.url !== "string" || !f.url.trim()) {
          return jsonError(400, "each finding requires non-empty type and url");
        }
      }
      try {
        const ids: unknown[] = [];
        for (let i = 0; i < findings.length; i += FINDINGS_BATCH_CHUNK) {
          const chunk = findings.slice(i, i + FINDINGS_BATCH_CHUNK).map((f) => ({
            type: String(f.type),
            severity: typeof f.severity === "string" && f.severity ? f.severity : "medium",
            url: String(f.url),
            message: typeof f.message === "string" ? f.message : undefined,
          }));
          const res = await ctx.runMutation(internal.jobs.streamFindingsBatchInternal, {
            crawlRunId: crawlRunId as Id<"crawlRuns">,
            agencyId: auth.agencyId,
            findings: chunk,
          });
          ids.push(...res.ids);
        }
        return Response.json({ ok: true, data: { count: ids.length, ids } });
      } catch (e) {
        return jsonError(400, e instanceof Error ? e.message : String(e));
      }
    }

    const type = optionalString(body.type);
    const url = optionalString(body.url);
    if (!crawlRunId || !type || !url) {
      return jsonError(400, "crawlRunId, type, url required");
    }
    try {
      const res = await ctx.runMutation(internal.jobs.streamFindingInternal, {
        crawlRunId: crawlRunId as Id<"crawlRuns">,
        type,
        severity: optionalString(body.severity) ?? "medium",
        url,
        message: optionalString(body.message),
        agencyId: auth.agencyId,
      });
      return Response.json({ ok: true, data: res });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

http.route({
  path: "/agent/complete",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const rawBody = await readJsonObject(req);
    const body = rawBody as {
      crawlRunId?: string;
      agencyId?: string;
      metrics?: {
        brokenLinks: number;
        missingAlt: number;
        duplicatePercent: number;
        pagesRetrieved: number;
      };
      structure?: {
        origin: string;
        maxDepth: number;
        nodeCount: number;
        edgeCount: number;
        nodes: {
          id: string;
          url: string;
          path: string;
          depth: number;
          title?: string | null;
          outDegree?: number | null;
        }[];
        edges: { from: string; to: string }[];
      };
    };
    const auth = await authenticateAgentRequest(ctx, req, optionalString(rawBody.agencyId));
    if (!auth.ok) return auth.response;
    const crawlRunId = optionalString(rawBody.crawlRunId);
    if (!crawlRunId || !body.metrics) {
      return jsonError(400, "crawlRunId + metrics required");
    }
    const sanitizedStructure = body.structure
      ? {
          ...body.structure,
          nodes: body.structure.nodes.map((n) => ({
            id: n.id,
            url: n.url,
            path: n.path,
            depth: n.depth,
            ...(typeof n.title === "string" ? { title: n.title } : {}),
            ...(typeof n.outDegree === "number" ? { outDegree: n.outDegree } : {}),
          })),
        }
      : undefined;
    try {
      const res = await ctx.runMutation(internal.jobs.completeInternal, {
        crawlRunId: crawlRunId as Id<"crawlRuns">,
        metrics: body.metrics,
        structure: sanitizedStructure,
        agencyId: auth.agencyId,
      });
      return Response.json({ ok: true, data: res });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }),
});

/**
 * Stripe webhooks (ADR-0001 / 0031).
 * Configure endpoint: https://<deployment>.convex.site/stripe/webhook
 * Env: STRIPE_WEBHOOK_SECRET
 */
http.route({
  path: "/stripe/webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const whSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!whSecret) {
      return jsonError(503, "STRIPE_WEBHOOK_SECRET not configured");
    }
    const rawBody = await req.text();
    const verified = await verifyStripeSignature(
      rawBody,
      req.headers.get("stripe-signature"),
      whSecret,
    );
    if (!verified.ok) {
      return jsonError(400, verified.error);
    }

    let event: {
      id?: string;
      created?: number;
      livemode?: boolean;
      type: string;
      data?: { object?: Record<string, unknown> };
    };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return jsonError(400, "invalid json");
    }

    // Enforce livemode alignment when STRIPE_SECRET_KEY is configured
    const keyMode = classifyStripeMode(process.env.STRIPE_SECRET_KEY);
    if (keyMode === "live" && event.livemode !== true) {
      return jsonError(400, "livemode_mismatch");
    }
    if (keyMode === "test" && event.livemode === true) {
      return jsonError(400, "livemode_mismatch");
    }

    const n = normalizeStripeEvent(event, readStripePriceMapFromEnv());
    if (shouldDispatchStripeEvent(n)) {
      try {
        const res = await ctx.runMutation(internal.billing.applyStripeEvent, {
          type: n.type,
          eventId: event.id,
          eventCreated: n.eventCreated,
          agencyId: n.agencyId,
          stripeCustomerId: n.stripeCustomerId,
          stripeSubscriptionId: n.stripeSubscriptionId,
          plan: n.plan,
          status: n.status,
          currentPeriodEnd: n.currentPeriodEnd,
          cancelAtPeriodEnd: n.cancelAtPeriodEnd,
          provisional: n.provisional,
        });
        if (!res.ok && res.reason === "subscription_not_found") {
          return Response.json(
            { ok: false, retryable: true, reason: res.reason },
            { status: 500 },
          );
        }
        return Response.json({ ok: true, applied: res });
      } catch (e) {
        return jsonError(500, e instanceof Error ? e.message : "webhook_apply_failed");
      }
    }

    return Response.json({
      ok: true,
      applied: false,
      type: n.type,
      note: n.ignored
        ? "event ignored by billing filter"
        : "event acknowledged; incomplete billing fields (wait for subscription.*)",
    });
  }),
});

export default http;
