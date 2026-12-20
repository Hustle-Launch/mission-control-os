/**
 * Pure client-side interactive fixtures & state helpers for the AEO & AI-Search Audit preview
 * (`#aeo-preview`) and Multi-Surface Agency Operations preview (`#surfaces-preview`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Zero network calls, zero PII, zero fabricated dollar values — strictly RFC-2606 `.example` data.
 * - Grounded strictly in shipped `apps/agent/src/crawl.rs`, `apps/agent/src/main.rs`,
 *   `apps/web/convex/findings.ts`, `apps/web/convex/portal.ts`, `apps/web/convex/webhooks.ts`,
 *   `apps/web/src/components/layout/cockpit-shell.tsx`, and `command-palette.tsx`.
 */

import { PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";

/* ==========================================================================
 * 1. AEO & AI-Search Audit Preview (`#aeo-preview`)
 * ========================================================================== */

export const AEO_PREVIEW_TABS = ["aeo_signals", "fix_next_summary"] as const;
export type AeoPreviewTabId = (typeof AEO_PREVIEW_TABS)[number];
const AEO_PREVIEW_TAB_SET: ReadonlySet<string> = new Set(AEO_PREVIEW_TABS);

export const AEO_CRAWL_MODES = ["http_only", "cwv"] as const;
export type AeoCrawlModeId = (typeof AEO_CRAWL_MODES)[number];
const AEO_CRAWL_MODE_SET: ReadonlySet<string> = new Set(AEO_CRAWL_MODES);

export const AEO_SIGNAL_CATEGORIES = ["all", "entity", "semantics", "crawl_cwv"] as const;
export type AeoSignalCategoryId = (typeof AEO_SIGNAL_CATEGORIES)[number];
const AEO_SIGNAL_CATEGORY_SET: ReadonlySet<string> = new Set(AEO_SIGNAL_CATEGORIES);

export type AeoPreviewTabSpec = {
  readonly id: AeoPreviewTabId;
  readonly tabLabel: string;
  readonly panelHeading: string;
  readonly panelSummary: string;
};

export const AEO_PREVIEW_TAB_SPECS: ReadonlyArray<AeoPreviewTabSpec> = [
  {
    id: "aeo_signals",
    tabLabel: "AEO Signals & Checks",
    panelHeading: "Technical AEO Checks & Raw HTTP vs. Playwright Mode (/app/audit)",
    panelSummary:
      "Compare non-JS raw HTML extraction (http_only) against local Playwright Chromium + Core Web Vitals sampling (cwv) on your own hardware with zero per-page crawl fees.",
  },
  {
    id: "fix_next_summary",
    tabLabel: "Fix Next & Client Proof",
    panelHeading: "Fix Next Prioritization, Delivery Tasks & /portal Sharing",
    panelSummary:
      "Findings rank deterministically via TYPE_WEIGHT * log2(count + 1). Promote representative findings into /app/tasks or selectively share approved fixes to /portal ($0 stakeholder seats).",
  },
];

export const AEO_SAMPLE_SITE = {
  clientName: "Northridge Dental Group",
  locationName: "Downtown Clinic",
  origin: "https://northridge-dental.example",
  pagesCrawled: 48,
  cliFlagHint: "--max-pages 50",
} as const;

export type ShippedAeoFindingType =
  | "missing_structured_data"
  | "thin_content"
  | "missing_h1"
  | "empty_h1"
  | "multiple_h1"
  | "duplicate_title"
  | "missing_meta_description"
  | "title_too_short"
  | "title_too_long"
  | "canonical_off_origin"
  | "noindex"
  | "cwv_lcp_poor"
  | "large_image_no_dimensions"
  | "render_blocking_script"
  | "missing_lazy_loading";

export type AeoSignalRow = {
  readonly id: string;
  readonly category: Exclude<AeoSignalCategoryId, "all">;
  readonly primaryType: ShippedAeoFindingType;
  readonly relatedTypes: ReadonlyArray<ShippedAeoFindingType>;
  readonly severity: "high" | "medium" | "low";
  readonly title: string;
  readonly sampleUrl: string;
  readonly httpOnlyState: "Passed" | "Action needed" | "Static only";
  readonly httpOnlyDetail: string;
  readonly cwvState: "Passed" | "Action needed";
  readonly cwvDetail: string;
};

/**
 * 5 fixed mounted checks grounded strictly in `apps/agent/src/crawl.rs`.
 * Zero unshipped checks (no client-site llms.txt check, no per-AI-bot robots parser,
 * no live ChatGPT/Perplexity citation tracking).
 */
export const PREVIEW_AEO_SIGNAL_ROWS: ReadonlyArray<AeoSignalRow> = [
  {
    id: "aeo-sig-01",
    category: "entity",
    primaryType: "missing_structured_data",
    relatedTypes: ["missing_structured_data"],
    severity: "low",
    title: "JSON-LD & microdata presence",
    sampleUrl: "https://northridge-dental.example/locations/downtown",
    httpOnlyState: "Action needed",
    httpOnlyDetail:
      "Checks raw HTML for application/ld+json or itemtype=. 45 of 48 pages carry schema; 3 location pages flagged.",
    cwvState: "Action needed",
    cwvDetail:
      "Checks rendered DOM for application/ld+json or itemtype=. Same 3 location pages still lack structured data.",
  },
  {
    id: "aeo-sig-02",
    category: "semantics",
    primaryType: "thin_content",
    relatedTypes: ["missing_h1", "empty_h1", "multiple_h1", "thin_content"],
    severity: "medium",
    title: "Heading hierarchy & copy extractability (<200 chars)",
    sampleUrl: "https://northridge-dental.example/services/whitening",
    httpOnlyState: "Action needed",
    httpOnlyDetail:
      "Raw HTML stripped text measured 142 chars (<200) and empty H1 shell before client JS hydration — non-JS bots miss copy.",
    cwvState: "Passed",
    cwvDetail:
      "Playwright rendered DOM contains 1 non-empty H1 and 1,180 text chars — pinpoints SSR hydration gap vs. http_only.",
  },
  {
    id: "aeo-sig-03",
    category: "semantics",
    primaryType: "duplicate_title",
    relatedTypes: ["duplicate_title", "missing_meta_description", "title_too_short", "title_too_long"],
    severity: "medium",
    title: "Title uniqueness (<10 / >60 chars) & meta descriptions",
    sampleUrl: "https://northridge-dental.example/locations/westside",
    httpOnlyState: "Action needed",
    httpOnlyDetail:
      "2 location pages share an identical <title> and 1 lacks <meta name=\"description\"> in raw HTML.",
    cwvState: "Action needed",
    cwvDetail:
      "Duplicate <title> persists across 2 location URLs after Playwright render; queued for template fix.",
  },
  {
    id: "aeo-sig-04",
    category: "crawl_cwv",
    primaryType: "canonical_off_origin",
    relatedTypes: ["canonical_off_origin", "noindex"],
    severity: "medium",
    title: "Off-origin canonicals, noindex & robots.txt rules",
    sampleUrl: "https://northridge-dental.example/promo/spring",
    httpOnlyState: "Action needed",
    httpOnlyDetail:
      "1 promo URL sets canonical off-origin; User-agent: * robots.txt Disallow rules respected (logged --ignore-robots optional).",
    cwvState: "Action needed",
    cwvDetail:
      "Off-origin canonical confirmed in rendered head; zero accidental meta robots noindex tags across 48 pages.",
  },
  {
    id: "aeo-sig-05",
    category: "crawl_cwv",
    primaryType: "cwv_lcp_poor",
    relatedTypes: ["cwv_lcp_poor", "large_image_no_dimensions", "render_blocking_script", "missing_lazy_loading"],
    severity: "high",
    title: "Core Web Vitals (LCP/CLS/FCP/TTFB) & HTML speed hints",
    sampleUrl: "https://northridge-dental.example/",
    httpOnlyState: "Static only",
    httpOnlyDetail:
      "HTTP fallback runs static checks (unsized img CLS risk, render-blocking head scripts, lazy loading); Playwright CWV skipped.",
    cwvState: "Action needed",
    cwvDetail:
      "Playwright PerformanceObserver sampled origin + 4 shallow pages: hero LCP 4,320ms (>4000ms poor) + 1 blocking head script.",
  },
];

/**
 * Exact Fix Next weights from `apps/web/convex/findings.ts` (`TYPE_WEIGHT`).
 */
export const AEO_FIX_NEXT_WEIGHTS: Readonly<Record<string, number>> = {
  cwv_lcp_poor: 45,
  cwv_cls_poor: 42,
  broken_link: 40,
  noindex: 35,
  mixed_content: 30,
  canonical_off_origin: 28,
  missing_title: 25,
  cwv_lcp_needs_improvement: 25,
  duplicate_title: 22,
  cwv_cls_needs_improvement: 22,
  missing_h1: 20,
  cwv_fcp_poor: 20,
  cwv_ttfb_slow: 18,
  multiple_h1: 15,
  thin_content: 14,
  missing_alt: 12,
  render_blocking_script: 11,
  missing_meta_description: 10,
  large_image_no_dimensions: 9,
  missing_structured_data: 8,
  missing_hreflang: 6,
  missing_lazy_loading: 5,
};

/** Exact `convex/findings.ts` Fix Next priority formula: `(TYPE_WEIGHT[type] ?? 5) * Math.log2(count + 1)`. */
export function computeFixNextScore(type: string, count: number): number {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  const weight = Object.prototype.hasOwnProperty.call(AEO_FIX_NEXT_WEIGHTS, type)
    ? AEO_FIX_NEXT_WEIGHTS[type]!
    : 5;
  return weight * Math.log2(safeCount + 1);
}

export type PreviewFixNextCluster = {
  readonly id: string;
  readonly type: ShippedAeoFindingType;
  readonly severity: "high" | "medium" | "low";
  readonly count: number;
  readonly sampleUrl: string;
  readonly summary: string;
  readonly defaultShared: boolean;
  readonly interactiveTask?: boolean;
  readonly interactiveShare?: boolean;
};

export const PREVIEW_AEO_FIX_NEXT_CLUSTERS: ReadonlyArray<PreviewFixNextCluster> = [
  {
    id: "fix-01",
    type: "cwv_lcp_poor",
    severity: "high",
    count: 2,
    sampleUrl: "https://northridge-dental.example/",
    summary: "LCP > 4000ms on homepage & downtown clinic landing page (Playwright CWV pass).",
    defaultShared: true,
  },
  {
    id: "fix-02",
    type: "duplicate_title",
    severity: "medium",
    count: 2,
    sampleUrl: "https://northridge-dental.example/locations/westside",
    summary: "Two clinic pages share an identical <title>; differentiate city & service intent.",
    defaultShared: true,
  },
  {
    id: "fix-03",
    type: "canonical_off_origin",
    severity: "medium",
    count: 1,
    sampleUrl: "https://northridge-dental.example/promo/spring",
    summary: "Canonical points off-origin; promote representative finding to Client PM delivery.",
    defaultShared: false,
    interactiveTask: true,
  },
  {
    id: "fix-04",
    type: "missing_structured_data",
    severity: "low",
    count: 3,
    sampleUrl: "https://northridge-dental.example/locations/downtown",
    summary: "No application/ld+json or microdata found; curate visibility in Client Portal.",
    defaultShared: false,
    interactiveShare: true,
  },
];

export type ResolvedFixNextCluster = PreviewFixNextCluster & {
  readonly score: number;
  readonly roundedScore: number;
  readonly promotedToTask: boolean;
  readonly sharedToPortal: boolean;
};

export function resolveAeoFixNextQueue(opts: {
  taskPromoted: boolean;
  schemaShared: boolean;
}): ReadonlyArray<ResolvedFixNextCluster> {
  return PREVIEW_AEO_FIX_NEXT_CLUSTERS.map((cluster) => {
    const score = computeFixNextScore(cluster.type, cluster.count);
    return {
      ...cluster,
      score,
      roundedScore: Math.round(score),
      promotedToTask: Boolean(cluster.interactiveTask && opts.taskPromoted),
      sharedToPortal: cluster.interactiveShare ? opts.schemaShared : cluster.defaultShared,
    };
  }).sort((a, b) => b.score - a.score);
}

export function isAeoPreviewTab(value: unknown): value is AeoPreviewTabId {
  return typeof value === "string" && AEO_PREVIEW_TAB_SET.has(value);
}

export function normalizeAeoPreviewTab(
  raw: unknown,
  fallback: AeoPreviewTabId = "aeo_signals",
): AeoPreviewTabId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isAeoPreviewTab(normalized) ? normalized : fallback;
}

export function isAeoCrawlMode(value: unknown): value is AeoCrawlModeId {
  return typeof value === "string" && AEO_CRAWL_MODE_SET.has(value);
}

export function normalizeAeoCrawlMode(
  raw: unknown,
  fallback: AeoCrawlModeId = "cwv",
): AeoCrawlModeId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isAeoCrawlMode(normalized) ? normalized : fallback;
}

export function isAeoSignalCategory(value: unknown): value is AeoSignalCategoryId {
  return typeof value === "string" && AEO_SIGNAL_CATEGORY_SET.has(value);
}

export function normalizeAeoSignalCategory(raw: unknown): AeoSignalCategoryId {
  if (typeof raw !== "string") return "all";
  const normalized = raw.trim().toLowerCase();
  return isAeoSignalCategory(normalized) ? normalized : "all";
}

export function doesAeoSignalMatchCategory(
  row: Pick<AeoSignalRow, "category">,
  category: AeoSignalCategoryId,
): boolean {
  if (category === "all") return true;
  return row.category === category;
}

/* ==========================================================================
 * 2. Multi-Surface Agency Operations Preview (`#surfaces-preview`)
 * ========================================================================== */

export const SURFACES_PREVIEW_TABS = [
  "web_cockpit",
  "client_portal",
  "mc_agent",
  "webhooks_csv",
] as const;
export type SurfacesPreviewTabId = (typeof SURFACES_PREVIEW_TABS)[number];
const SURFACES_PREVIEW_TAB_SET: ReadonlySet<string> = new Set(SURFACES_PREVIEW_TABS);

export const SURFACE_ROLE_LENSES = ["admin", "member"] as const;
export type SurfaceRoleLensId = (typeof SURFACE_ROLE_LENSES)[number];
const SURFACE_ROLE_LENS_SET: ReadonlySet<string> = new Set(SURFACE_ROLE_LENSES);

export type SurfacesPreviewTabSpec = {
  readonly id: SurfacesPreviewTabId;
  readonly tabLabel: string;
  readonly audienceBadge: string;
  readonly panelHeading: string;
  readonly panelSummary: string;
};

export const SURFACES_PREVIEW_TAB_SPECS: ReadonlyArray<SurfacesPreviewTabSpec> = [
  {
    id: "web_cockpit",
    tabLabel: "Web Cockpit",
    audienceBadge: "Agency-private · Clerk Org",
    panelHeading: "15-Module Web Cockpit (/app) & ⌘K Command Palette",
    panelSummary:
      "Agency staff collaborate inside one Clerk Organization with server-enforced Admin vs. Member RBAC, responsive mobile drawer, and 250ms-debounced ⌘K live search.",
  },
  {
    id: "client_portal",
    tabLabel: "Client Portal",
    audienceBadge: "Client-visible · $0 seats",
    panelHeading: "Isolated External Client Portal (/portal)",
    panelSummary:
      "Verified email claim binding and per-client Convex grants give unlimited external stakeholders curated findings, health trends, contacts, and CSV exports outside staff seats.",
  },
  {
    id: "mc_agent",
    tabLabel: "Local mc-agent",
    audienceBadge: "Agency hardware · CLI/Daemon",
    panelHeading: "Local Rust mc-agent Daemon, CLI & Electron Companion",
    panelSummary:
      "Run crawls on agency hardware with 0600 config.json credentials, 30s heartbeat/poll loop, 200-finding batches, automatic raw HTML cleanup, and OS user-service installers.",
  },
  {
    id: "webhooks_csv",
    tabLabel: "Webhooks & CSV",
    audienceBadge: "Admin HTTPS · RFC-4180 CSV",
    panelHeading: "SSRF-Hardened Outbound Webhooks & Formula-Safe CSV",
    panelSummary:
      "Connect external agency systems via Admin-only DNS-pinned HTTPS webhooks (port 443, no redirects, handoff signal) and export formula-safe RFC-4180 CSV reports.",
  },
];

/**
 * Exact 15 modules matching `apps/web/src/components/layout/cockpit-shell.tsx`.
 */
export const COCKPIT_MODULES_LIST: ReadonlyArray<{ readonly to: string; readonly label: string }> = [
  { to: "/app", label: "Cockpit" },
  { to: "/app/clients", label: "Clients" },
  { to: "/app/crm", label: "CRM" },
  { to: "/app/pipeline", label: "Pipeline" },
  { to: "/app/tasks", label: "Tasks" },
  { to: "/app/audit", label: "Audit" },
  { to: "/app/jobs", label: "Jobs" },
  { to: "/app/reports", label: "Reports" },
  { to: "/app/social", label: "Social" },
  { to: "/app/email", label: "Email" },
  { to: "/app/connections", label: "Connect" },
  { to: "/app/automations", label: "Automations" },
  { to: "/app/activity", label: "Activity" },
  { to: "/app/portal", label: "Portal setup" },
  { to: "/app/settings", label: "Billing & Settings" },
];

/** Exact in-palette filter hints matching `apps/web/src/components/layout/command-palette.tsx`. */
export const COMMAND_PALETTE_HINTS: ReadonlyArray<{
  readonly keys: string;
  readonly label: string;
  readonly to: string;
}> = [
  { keys: "g a", label: "Go to Audit", to: "/app/audit" },
  { keys: "g r", label: "Go to CRM", to: "/app/crm" },
  { keys: "g t", label: "Go to Tasks", to: "/app/tasks" },
  { keys: "g j", label: "Go to Agent jobs", to: "/app/jobs" },
  { keys: "g p", label: "Go to Portal setup", to: "/app/portal" },
  { keys: "g ,", label: "Billing & Settings", to: "/app/settings" },
];

export type SurfacePermissionRow = {
  readonly id: string;
  readonly capability: string;
  readonly route: string;
  readonly adminOnly: boolean;
};

export const COCKPIT_ROLE_PERMISSIONS: ReadonlyArray<SurfacePermissionRow> = [
  {
    id: "perm-01",
    capability: "Clients, Dual CRM, Tasks, Audit triage, Social & Reports",
    route: "/app/*",
    adminOnly: false,
  },
  {
    id: "perm-02",
    capability: "Stripe Checkout, Billing Portal & Clerk seat sync",
    route: "/app/settings",
    adminOnly: true,
  },
  {
    id: "perm-03",
    capability: "Invite or revoke external Client Portal email grants",
    route: "/app/portal",
    adminOnly: true,
  },
  {
    id: "perm-04",
    capability: "Outbound HTTPS webhooks, Resend domains & agent.issueToken",
    route: "/app/automations · /app/email",
    adminOnly: true,
  },
];

export type PortalBoundaryRow = {
  readonly id: string;
  readonly record: string;
  readonly visibility: "Client-visible" | "Agency-private";
  readonly detail: string;
};

export const PORTAL_BOUNDARY_ROWS: ReadonlyArray<PortalBoundaryRow> = [
  {
    id: "bnd-01",
    record: "Curated shared findings & portal-shared-findings.csv",
    visibility: "Client-visible",
    detail: "Only rows explicitly toggled shared in /app/audit appear via findings.sharedForClient.",
  },
  {
    id: "bnd-02",
    record: "Broken-link & missing-alt health trend sparklines",
    visibility: "Client-visible",
    detail: "Scoped per granted site via crawl.metricsForPortalSite + workspace contacts via portalCrm.",
  },
  {
    id: "bnd-03",
    record: "Agency CRM deals, 5-stage pipeline & unshared audit notes",
    visibility: "Agency-private",
    detail: "Strictly partitioned inside agency Clerk Org queries; never readable from /portal.",
  },
  {
    id: "bnd-04",
    record: "Delivery tasks (/app/tasks), Social calendar & other clients",
    visibility: "Agency-private",
    detail: "Verified email claim binding locks stakeholders exclusively to granted client workspaces.",
  },
];

/** Exact 5 CLI subcommands matching `apps/agent/src/main.rs`. */
export const MC_AGENT_SURFACE_SUBCOMMANDS: ReadonlyArray<{
  readonly subcommand: "paths" | "crawl" | "heartbeat" | "poll" | "daemon";
  readonly role: string;
}> = [
  { subcommand: "paths", role: "Locate OS data dir & artifacts folder for 0600 config.json" },
  { subcommand: "crawl", role: "Standalone local crawl JSON (--mode rendered|http_only|cwv)" },
  { subcommand: "heartbeat", role: "Update /app/audit presence (online badge within 5 min)" },
  { subcommand: "poll", role: "Claim 1 queued job, stream 200-finding batches & site graph" },
  { subcommand: "daemon", role: "30s heartbeat + poll loop (forwards token to poll via env var, never argv)" },
];

export const SAMPLE_WEBHOOK_TARGET = "https://hooks.harborline-digital.example/mcos";

export const SAMPLE_WEBHOOK_ENVELOPE_JSON = JSON.stringify(
  {
    source: "mission-control",
    at: 1797696000000,
    payload: {
      event: "crawl.completed",
      client: "Northridge Dental Group",
      origin: "https://northridge-dental.example",
      pagesRetrieved: 48,
      sharedFindings: 4,
    },
  },
  null,
  2,
);

export const WEBHOOK_GUARDRAILS: ReadonlyArray<string> = [
  "Admin-only execution (requireActionAgencyAdmin), HTTPS port 443 only, no redirects (3xx rejected).",
  "DNS-pinned A/AAAA lookup blocking loopback, RFC 1918 private, CGNAT, link-local, and non-global IPv6.",
  "64 KB payload cap, 10s timeout, optional Idempotency-Key header, returns handoff: true on failure for Automations recovery.",
];

export const SURFACES_PLAN_OPTIONS = PLAN_ORDER.map((id) => PLANS[id]);

export function isSurfacesPreviewTab(value: unknown): value is SurfacesPreviewTabId {
  return typeof value === "string" && SURFACES_PREVIEW_TAB_SET.has(value);
}

export function normalizeSurfacesPreviewTab(
  raw: unknown,
  fallback: SurfacesPreviewTabId = "web_cockpit",
): SurfacesPreviewTabId {
  if (typeof raw !== "string") return fallback;
  const normalized = raw.trim().toLowerCase();
  return isSurfacesPreviewTab(normalized) ? normalized : fallback;
}

export function isSurfaceRoleLens(value: unknown): value is SurfaceRoleLensId {
  return typeof value === "string" && SURFACE_ROLE_LENS_SET.has(value);
}

export function normalizeSurfaceRoleLens(raw: unknown): SurfaceRoleLensId {
  if (typeof raw !== "string") return "admin";
  const normalized = raw.trim().toLowerCase();
  return isSurfaceRoleLens(normalized) ? normalized : "admin";
}

export function isPermissionAllowedForRole(
  row: Pick<SurfacePermissionRow, "adminOnly">,
  role: SurfaceRoleLensId,
): boolean {
  return role === "admin" || !row.adminOnly;
}

export function resolveAeoSurfacesPreviewPlan(selectedPlan?: PlanId | null): PlanId {
  if (selectedPlan && Object.prototype.hasOwnProperty.call(PLANS, selectedPlan)) {
    return selectedPlan;
  }
  return "pro";
}
