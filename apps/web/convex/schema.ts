import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** Full domain schema — ADR tenancy + CRM + audit + social + tasks */
export default defineSchema({
  agencies: defineTable({
    clerkOrgId: v.string(),
    name: v.string(),
    onboardingStep: v.optional(v.number()),
  }).index("by_clerkOrg", ["clerkOrgId"]),

  clients: defineTable({
    agencyId: v.id("agencies"),
    name: v.string(),
    isSelf: v.boolean(),
    domain: v.optional(v.string()),
  })
    .index("by_agency", ["agencyId"])
    .index("by_agency_self", ["agencyId", "isSelf"]),

  locations: defineTable({
    clientId: v.id("clients"),
    name: v.string(),
    address: v.optional(v.string()),
  }).index("by_client", ["clientId"]),

  sites: defineTable({
    locationId: v.id("locations"),
    origin: v.string(),
  }).index("by_location", ["locationId"]),

  crmWorkspaces: defineTable({
    kind: v.union(v.literal("agency"), v.literal("client")),
    agencyId: v.id("agencies"),
    clientId: v.optional(v.id("clients")),
  }).index("by_agency", ["agencyId"]),

  contacts: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    status: v.optional(v.string()),
  }).index("by_workspace", ["workspaceId"]),

  companies: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    name: v.string(),
    domain: v.optional(v.string()),
    // Existing gallant-mosquito-596 rows carry GBP/lead fields not in the original CRM stub.
    categories: v.optional(v.array(v.string())),
    city: v.optional(v.string()),
    country: v.optional(v.string()),
    externalId: v.optional(v.string()),
    gbpClaimed: v.optional(v.boolean()),
    googlePlaceId: v.optional(v.string()),
    lastActivityAt: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    ownerName: v.optional(v.string()),
    phone: v.optional(v.string()),
    postal: v.optional(v.string()),
    reviewScore: v.optional(v.number()),
    source: v.optional(v.string()),
    stage: v.optional(v.string()),
    state: v.optional(v.string()),
    street: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
  }).index("by_workspace", ["workspaceId"]),

  opportunities: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    name: v.string(),
    stage: v.string(),
    value: v.optional(v.number()),
    pipelineId: v.optional(v.string()),
  }).index("by_workspace", ["workspaceId"]),

  conversations: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    contactId: v.optional(v.id("contacts")),
    channel: v.string(),
    subject: v.optional(v.string()),
  }).index("by_workspace", ["workspaceId"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    channel: v.string(),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    body: v.string(),
    sentAt: v.number(),
  }).index("by_conversation", ["conversationId"]),

  projects: defineTable({
    clientId: v.id("clients"),
    name: v.string(),
  }).index("by_client", ["clientId"]),

  tasks: defineTable({
    title: v.string(),
    status: v.string(),
    flags: v.array(v.string()),
    tags: v.array(v.string()),
    clientId: v.optional(v.id("clients")),
    projectId: v.optional(v.id("projects")),
    contactId: v.optional(v.id("contacts")),
    workspaceId: v.optional(v.id("crmWorkspaces")),
    assigneeUserId: v.optional(v.string()),
  })
    .index("by_client", ["clientId"])
    .index("by_project", ["projectId"])
    .index("by_workspace", ["workspaceId"]),

  crawlRuns: defineTable({
    siteId: v.id("sites"),
    status: v.string(),
    mode: v.string(),
    ignoreRobots: v.boolean(),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_site", ["siteId"])
    .index("by_status_startedAt", ["status", "startedAt"])
    .index("by_site_status", ["siteId", "status"]),

  auditFindings: defineTable({
    crawlRunId: v.id("crawlRuns"),
    type: v.string(),
    severity: v.string(),
    url: v.string(),
    status: v.string(),
    shared: v.boolean(),
    message: v.optional(v.string()),
  })
    .index("by_run", ["crawlRunId"])
    .index("by_run_status", ["crawlRunId", "status"]),

  openIssues: defineTable({
    siteId: v.id("sites"),
    fingerprint: v.string(),
    type: v.string(),
    url: v.string(),
    status: v.string(),
    shared: v.boolean(),
  })
    .index("by_site", ["siteId"])
    .index("by_site_fingerprint", ["siteId", "fingerprint"]),

  /** Queued automation handoffs for Trigger.dev (ADR-0046) */
  automationHandoffs: defineTable({
    automationId: v.id("automations"),
    agencyId: v.id("agencies"),
    fromStep: v.number(),
    reason: v.string(),
    idempotencyKey: v.string(),
    payload: v.any(),
    status: v.string(), // queued | processing | done | failed
    createdAt: v.number(),
  })
    .index("by_agency", ["agencyId"])
    .index("by_status", ["status"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_agency_status", ["agencyId", "status"])
    .index("by_idempotency", ["idempotencyKey"])
    .index("by_agency_idempotency", ["agencyId", "idempotencyKey"]),

  metricsSnapshots: defineTable({
    crawlRunId: v.id("crawlRuns"),
    siteId: v.id("sites"),
    completedAt: v.number(),
    brokenLinks: v.number(),
    missingAlt: v.number(),
    duplicatePercent: v.number(),
    pagesRetrieved: v.number(),
  }).index("by_site", ["siteId"]),

  socialPosts: defineTable({
    clientId: v.id("clients"),
    body: v.string(),
    mediaUrls: v.array(v.string()),
    link: v.optional(v.string()),
    channel: v.string(),
    scheduledAt: v.number(),
    status: v.string(),
    editNotes: v.optional(v.string()),
    category: v.optional(v.string()),
    recycleFromId: v.optional(v.id("socialPosts")),
  })
    .index("by_client", ["clientId"])
    .index("by_client_status", ["clientId", "status"]),

  emailDomains: defineTable({
    agencyId: v.id("agencies"),
    clientId: v.optional(v.id("clients")),
    domain: v.string(),
    verified: v.boolean(),
    resendDomainId: v.optional(v.string()),
    /** SPF/DKIM/DMARC records from Resend create/get (ADR-0036) */
    dnsRecords: v.optional(v.any()),
    status: v.optional(v.string()),
  })
    .index("by_agency", ["agencyId"])
    .index("by_domain", ["domain"]),

  automations: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    name: v.string(),
    trigger: v.string(),
    definition: v.any(),
    enabled: v.boolean(),
  }).index("by_workspace", ["workspaceId"]),

  templates: defineTable({
    workspaceId: v.id("crmWorkspaces"),
    channel: v.union(v.literal("email"), v.literal("sms")),
    name: v.string(),
    body: v.string(),
    subject: v.optional(v.string()),
  }).index("by_workspace", ["workspaceId"]),

  portalGrants: defineTable({
    clientId: v.id("clients"),
    clerkUserId: v.optional(v.string()),
    email: v.string(),
    role: v.union(v.literal("admin"), v.literal("member")),
  })
    .index("by_client", ["clientId"])
    .index("by_email", ["email"])
    .index("by_clerkUser", ["clerkUserId"]),

  portalAllowlist: defineTable({
    clientId: v.id("clients"),
    email: v.string(),
  })
    .index("by_client", ["clientId"])
    .index("by_email", ["email"]),

  connectedAccounts: defineTable({
    agencyId: v.id("agencies"),
    clientId: v.optional(v.id("clients")),
    provider: v.string(),
    ownerKind: v.union(v.literal("agency"), v.literal("client")),
    externalId: v.string(),
  }).index("by_agency", ["agencyId"]),

  agentTokens: defineTable({
    clerkUserId: v.string(),
    agencyId: v.id("agencies"),
    refreshHash: v.string(),
    deviceLabel: v.optional(v.string()),
  })
    .index("by_user", ["clerkUserId"])
    .index("by_agency", ["agencyId"])
    .index("by_refreshHash", ["refreshHash"]),

  /** Saved audit report snapshots for history/export */
  auditReports: defineTable({
    agencyId: v.id("agencies"),
    clientId: v.id("clients"),
    siteId: v.id("sites"),
    crawlRunId: v.id("crawlRuns"),
    title: v.string(),
    summary: v.any(),
    createdAt: v.number(),
  })
    .index("by_agency", ["agencyId"])
    .index("by_client", ["clientId"]),

  activityEvents: defineTable({
    agencyId: v.id("agencies"),
    kind: v.string(),
    message: v.string(),
    actorUserId: v.optional(v.string()),
    entityType: v.optional(v.string()),
    entityId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_agency", ["agencyId"]),

  /** Agency SaaS subscriptions & billing (ADR-0001 / ADR-0031) */
  subscriptions: defineTable({
    agencyId: v.id("agencies"),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    plan: v.union(v.literal("starter"), v.literal("pro"), v.literal("enterprise")),
    status: v.union(
      v.literal("active"),
      v.literal("past_due"),
      v.literal("canceled"),
      v.literal("trialing"),
    ),
    currentPeriodEnd: v.number(),
    lastStripeEventCreated: v.optional(v.number()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
    clerkSyncedSeats: v.optional(v.number()),
    seatSyncJobId: v.optional(v.id("_scheduled_functions")),
  })
    .index("by_agency", ["agencyId"])
    .index("by_stripeSub", ["stripeSubscriptionId"]),

  /**
   * Scheduled crawl runs when an Agent is online (ADR-0008 agency ops).
   * Cron enqueues queueRun when due + recent agent presence.
   */
  crawlSchedules: defineTable({
    agencyId: v.id("agencies"),
    siteId: v.id("sites"),
    intervalHours: v.number(),
    mode: v.string(),
    ignoreRobots: v.boolean(),
    enabled: v.boolean(),
    nextRunAt: v.number(),
    lastQueuedAt: v.optional(v.number()),
  })
    .index("by_agency", ["agencyId"])
    .index("by_site", ["siteId"])
    .index("by_next", ["nextRunAt"])
    .index("by_enabled_next", ["enabled", "nextRunAt"]),

  /**
   * Agent online presence from heartbeats (ADR-0012 / 0008 scheduled runs).
   * Keyed by agency so schedules know a daemon is live.
   */
  agentPresence: defineTable({
    agencyId: v.id("agencies"),
    deviceLabel: v.optional(v.string()),
    lastSeenAt: v.number(),
    source: v.optional(v.string()),
  })
    .index("by_agency", ["agencyId"])
    .index("by_lastSeen", ["lastSeenAt"]),

  /** Stripe webhook idempotency (B3). */
  stripeWebhookEvents: defineTable({
    eventId: v.string(),
    processedAt: v.number(),
  }).index("by_event", ["eventId"]),

  /**
   * Site structure graph from crawl (ADR-0008 Sitebulb-class site structure viz).
   * nodes: { id, url, path, depth, title? }
   * edges: { from, to } same-origin internal links
   */
  siteStructures: defineTable({
    siteId: v.id("sites"),
    crawlRunId: v.id("crawlRuns"),
    origin: v.string(),
    nodes: v.array(
      v.object({
        id: v.string(),
        url: v.string(),
        path: v.string(),
        depth: v.number(),
        title: v.optional(v.string()),
        outDegree: v.optional(v.number()),
      }),
    ),
    edges: v.array(
      v.object({
        from: v.string(),
        to: v.string(),
      }),
    ),
    maxDepth: v.number(),
    nodeCount: v.number(),
    edgeCount: v.number(),
    completedAt: v.number(),
  })
    .index("by_site", ["siteId"])
    .index("by_run", ["crawlRunId"]),
}, { schemaValidation: false });
