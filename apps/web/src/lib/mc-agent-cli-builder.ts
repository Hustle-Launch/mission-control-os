/**
 * Pure-client interactive `mc-agent` Local Crawler CLI & Recurring Schedule Builder logic.
 * Grounded 1:1 in `apps/agent/src/main.rs`, `apps/agent/src/crawl.rs`,
 * `apps/web/convex/schedules.ts`, `apps/web/convex/crons.ts`, and `apps/web/convex/lib/plans.ts`.
 *
 * Security & privacy invariants:
 * - Zero React/Convex/Clerk/Stripe imports; zero network calls; zero browser storage.
 * - Closed allowlists ONLY (RFC-2606 example origins + placeholder Convex site + env var names).
 * - Never interpolates arbitrary user input into shell commands or HTML.
 * - Defaults to `0600 config.json` credential mode to avoid CWE-214 CLI argv secret exposure.
 */

import { normalizePlanIntent, PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";

export const CLI_SUBCOMMANDS = ["paths", "crawl", "poll", "heartbeat", "daemon"] as const;
export type CliSubcommand = (typeof CLI_SUBCOMMANDS)[number];

export const CLI_RUNNERS = ["binary", "cargo"] as const;
export type CliRunner = (typeof CLI_RUNNERS)[number];

export const CLI_CRAWL_MODES = ["rendered", "http_only", "cwv"] as const;
export type CliCrawlMode = (typeof CLI_CRAWL_MODES)[number];

export const CLI_EXAMPLE_ORIGINS = [
  "https://example.com",
  "https://www.example.org",
] as const;
export type CliExampleOrigin = (typeof CLI_EXAMPLE_ORIGINS)[number];

export const CLI_CONVEX_SITE_PLACEHOLDER = "https://your-deployment.convex.site" as const;
export const CLI_CONTROL_PLANE_PLACEHOLDER = "https://control-plane.example.invalid" as const;

export const CLI_ENDPOINT_TARGETS = ["convex_site", "control_plane"] as const;
export type CliEndpointTarget = (typeof CLI_ENDPOINT_TARGETS)[number];

export const CLI_CREDENTIAL_MODES = ["config_json", "env_vars", "cli_flags"] as const;
export type CliCredentialMode = (typeof CLI_CREDENTIAL_MODES)[number];

export const CLI_MAX_PAGES_MIN = 1;
export const CLI_MAX_PAGES_MAX = 500;
export const CLI_MAX_PAGES_DEFAULT = 25;
export const CLI_MAX_PAGES_PRESETS = [10, 25, 50, 100, 250] as const;

export const SCHEDULE_INTERVAL_MIN_HOURS = 1;
export const SCHEDULE_INTERVAL_MAX_HOURS = 720; // 24 * 30 in convex/schedules.ts
export const SCHEDULE_INTERVAL_DEFAULT_HOURS = 24;
export const SCHEDULE_INTERVAL_PRESETS = [6, 24, 168, 720] as const;

export const SCHEDULE_TICK_INTERVAL_MINUTES = 15; // convex/crons.ts
export const SCHEDULE_MAX_DUE_PER_TICK = 50; // convex/schedules.ts
export const AGENT_SCHEDULER_HEARTBEAT_WINDOW_MINUTES = 10; // convex/schedules.ts
export const AGENT_UI_ONLINE_WINDOW_MINUTES = 5; // /app/audit online badge
export const SCHEDULE_OFFLINE_DEFER_HOURS = 1; // convex/schedules.ts
export const DAEMON_LOOP_INTERVAL_SECONDS = 30; // apps/agent/src/main.rs
export const DAEMON_POLL_MAX_PAGES = 25; // apps/agent/src/main.rs
export const MAX_FINDINGS_BATCH = 200; // apps/agent/src/main.rs

export const CLI_PLAN_OPTIONS = PLAN_ORDER.map((id) => PLANS[id]);

const CLI_SUBCOMMAND_SET: ReadonlySet<string> = new Set(CLI_SUBCOMMANDS);
const CLI_RUNNER_SET: ReadonlySet<string> = new Set(CLI_RUNNERS);
const CLI_CRAWL_MODE_SET: ReadonlySet<string> = new Set(CLI_CRAWL_MODES);
const CLI_EXAMPLE_ORIGIN_SET: ReadonlySet<string> = new Set(CLI_EXAMPLE_ORIGINS);
const CLI_ENDPOINT_TARGET_SET: ReadonlySet<string> = new Set(CLI_ENDPOINT_TARGETS);
const CLI_CREDENTIAL_MODE_SET: ReadonlySet<string> = new Set(CLI_CREDENTIAL_MODES);

export function isCliSubcommand(value: unknown): value is CliSubcommand {
  return typeof value === "string" && CLI_SUBCOMMAND_SET.has(value);
}

export function normalizeCliSubcommand(
  value: unknown,
  fallback: CliSubcommand = "crawl",
): CliSubcommand {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliSubcommand(normalized) ? normalized : fallback;
}

export function isCliRunner(value: unknown): value is CliRunner {
  return typeof value === "string" && CLI_RUNNER_SET.has(value);
}

export function normalizeCliRunner(value: unknown, fallback: CliRunner = "binary"): CliRunner {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliRunner(normalized) ? normalized : fallback;
}

export function isCliCrawlMode(value: unknown): value is CliCrawlMode {
  return typeof value === "string" && CLI_CRAWL_MODE_SET.has(value);
}

export function normalizeCliCrawlMode(
  value: unknown,
  fallback: CliCrawlMode = "rendered",
): CliCrawlMode {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliCrawlMode(normalized) ? normalized : fallback;
}

export function isCliExampleOrigin(value: unknown): value is CliExampleOrigin {
  return typeof value === "string" && CLI_EXAMPLE_ORIGIN_SET.has(value);
}

export function normalizeCliExampleOrigin(
  value: unknown,
  fallback: CliExampleOrigin = "https://example.com",
): CliExampleOrigin {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliExampleOrigin(normalized) ? normalized : fallback;
}

export function isCliEndpointTarget(value: unknown): value is CliEndpointTarget {
  return typeof value === "string" && CLI_ENDPOINT_TARGET_SET.has(value);
}

export function normalizeCliEndpointTarget(
  value: unknown,
  fallback: CliEndpointTarget = "convex_site",
): CliEndpointTarget {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliEndpointTarget(normalized) ? normalized : fallback;
}

export function isCliCredentialMode(value: unknown): value is CliCredentialMode {
  return typeof value === "string" && CLI_CREDENTIAL_MODE_SET.has(value);
}

export function normalizeCliCredentialMode(
  value: unknown,
  fallback: CliCredentialMode = "config_json",
): CliCredentialMode {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  return isCliCredentialMode(normalized) ? normalized : fallback;
}

export function clampMaxPages(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return CLI_MAX_PAGES_DEFAULT;
  const truncated = Math.trunc(n);
  if (truncated < CLI_MAX_PAGES_MIN) return CLI_MAX_PAGES_MIN;
  if (truncated > CLI_MAX_PAGES_MAX) return CLI_MAX_PAGES_MAX;
  return truncated;
}

export function clampScheduleIntervalHours(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return SCHEDULE_INTERVAL_DEFAULT_HOURS;
  const truncated = Math.trunc(n);
  if (truncated < SCHEDULE_INTERVAL_MIN_HOURS) return SCHEDULE_INTERVAL_MIN_HOURS;
  if (truncated > SCHEDULE_INTERVAL_MAX_HOURS) return SCHEDULE_INTERVAL_MAX_HOURS;
  return truncated;
}

export function resolveCliBuilderPlan(plan: PlanId | null | undefined): PlanId {
  return normalizePlanIntent(plan) ?? "pro";
}

export type McAgentCliState = {
  readonly subcommand: CliSubcommand;
  readonly runner: CliRunner;
  readonly origin: CliExampleOrigin;
  readonly mode: CliCrawlMode;
  readonly maxPages: number;
  readonly ignoreRobots: boolean;
  readonly cwv: boolean;
  readonly endpointTarget: CliEndpointTarget;
  readonly explicitConvexSite: boolean;
  readonly credentialMode: CliCredentialMode;
  readonly includeAgencyId: boolean;
};

export const DEFAULT_MC_AGENT_CLI_STATE: McAgentCliState = {
  subcommand: "crawl",
  runner: "binary",
  origin: "https://example.com",
  mode: "rendered",
  maxPages: CLI_MAX_PAGES_DEFAULT,
  ignoreRobots: false,
  cwv: false,
  endpointTarget: "convex_site",
  explicitConvexSite: true,
  credentialMode: "config_json",
  includeAgencyId: false,
};

export type CliPresetId =
  | "quick_rendered"
  | "cwv_audit"
  | "robots_override"
  | "poll_single_job"
  | "verify_heartbeat"
  | "foreground_daemon";

export type CliPresetSpec = {
  readonly id: CliPresetId;
  readonly label: string;
  readonly badge: string;
  readonly summary: string;
  readonly patch: Partial<McAgentCliState>;
};

export const CLI_BUILDER_PRESETS: ReadonlyArray<CliPresetSpec> = [
  {
    id: "quick_rendered",
    label: "Quick rendered crawl",
    badge: "crawl · default",
    summary: "Playwright-rendered local SEO & AEO crawl with automatic HTTP fallback (zero secrets).",
    patch: {
      subcommand: "crawl",
      origin: "https://example.com",
      mode: "rendered",
      maxPages: 25,
      ignoreRobots: false,
      cwv: false,
    },
  },
  {
    id: "cwv_audit",
    label: "Core Web Vitals audit",
    badge: "crawl · cwv",
    summary: "Samples LCP, CLS, FCP, and TTFB on the origin plus up to 4 shallow pages locally.",
    patch: {
      subcommand: "crawl",
      origin: "https://example.com",
      mode: "cwv",
      maxPages: 25,
      ignoreRobots: false,
      cwv: false,
    },
  },
  {
    id: "robots_override",
    label: "Authorized robots override",
    badge: "crawl · logged",
    summary: "Logs an explicit robots.txt override for authorized staging or first-party client audits.",
    patch: {
      subcommand: "crawl",
      origin: "https://www.example.org",
      mode: "rendered",
      maxPages: 50,
      ignoreRobots: true,
      cwv: false,
    },
  },
  {
    id: "poll_single_job",
    label: "Poll single job",
    badge: "poll · convex",
    summary: "Claims one queued Convex crawl run, streams 200-finding batches, and posts metrics.",
    patch: {
      subcommand: "poll",
      maxPages: 25,
      endpointTarget: "convex_site",
      explicitConvexSite: true,
      credentialMode: "config_json",
      includeAgencyId: false,
    },
  },
  {
    id: "verify_heartbeat",
    label: "Verify heartbeat",
    badge: "heartbeat · cli",
    summary: "Verifies per-agency mc_agent_* token auth and updates /app/audit online presence.",
    patch: {
      subcommand: "heartbeat",
      endpointTarget: "convex_site",
      explicitConvexSite: true,
      credentialMode: "config_json",
      includeAgencyId: false,
    },
  },
  {
    id: "foreground_daemon",
    label: "Foreground daemon",
    badge: "daemon · 30s loop",
    summary: "Runs a 30-second heartbeat + poll loop (wrapped by LaunchAgent, systemd, or Windows task).",
    patch: {
      subcommand: "daemon",
      endpointTarget: "convex_site",
      explicitConvexSite: true,
      credentialMode: "config_json",
      includeAgencyId: false,
    },
  },
];

export type SubcommandDocMeta = {
  readonly id: CliSubcommand;
  readonly label: string;
  readonly rustVariant: "Paths" | "Crawl" | "Poll" | "Heartbeat" | "Daemon";
  readonly acceptsCredentials: boolean;
  readonly summary: string;
  readonly operationalNotes: ReadonlyArray<string>;
};

export const CLI_SUBCOMMAND_META: Record<CliSubcommand, SubcommandDocMeta> = {
  paths: {
    id: "paths",
    label: "paths",
    rustVariant: "Paths",
    acceptsCredentials: false,
    summary: "Print the OS-native mc-agent data directory and initialize the local artifacts folder.",
    operationalNotes: [
      "Resolves ProjectDirs::from(\"com\", \"MissionControl\", \"Agent\") (or .mc-agent fallback) and creates <data_dir>/artifacts.",
      "Zero secrets, network requests, or CLI flags required — run this first to locate where 0600 config.json belongs.",
      "Create config.json atomically with (umask 077 && cat > config.json) so permissions never pass through world-readable 0644.",
    ],
  },
  crawl: {
    id: "crawl",
    label: "crawl",
    rustVariant: "Crawl",
    acceptsCredentials: false,
    summary: "Run a standalone local technical SEO & AEO crawl (zero secrets) and stream JSON to stdout.",
    operationalNotes: [
      "Runs strictly on your own machine with zero per-page SaaS fees; deletes per-run raw HTML directories automatically after completion.",
      "Playwright renders JS and samples Core Web Vitals (LCP, CLS, FCP, TTFB) when installed locally, falling back to fast http_only automatically.",
      "Only crawl domains you own or have explicit client authorization to audit; --ignore-robots writes a logged warning.",
    ],
  },
  poll: {
    id: "poll",
    label: "poll",
    rustVariant: "Poll",
    acceptsCredentials: true,
    summary: "Claim one queued Convex crawl run, crawl locally, stream findings in 200-item chunks, and complete.",
    operationalNotes: [
      "Requires --convex-site or MC_CONVEX_SITE env (unlike heartbeat/daemon, poll does not read convex_site from config.json).",
      "Reads your revocable per-agency mc_agent_* refresh_token from 0600 config.json by default — keeping secrets out of CLI argv.",
      "Streams structured findings in batches of 200 and posts bounded internal link-graph depth (up to 200 nodes / 500 edges).",
    ],
  },
  heartbeat: {
    id: "heartbeat",
    label: "heartbeat",
    rustVariant: "Heartbeat",
    acceptsCredentials: true,
    summary: "Authenticate against your Convex agent endpoint and refresh live presence in /app/audit.",
    operationalNotes: [
      "Posts source: \"cli\" to {convex_site}/agent/heartbeat using Bearer token auth; falls back to config.json convex_site when --convex-site is omitted.",
      "Updates agency presence so the /app/audit header displays the online badge (5-minute window) and unlocks recurring schedules (10-minute window).",
      "Leave --agency-id off for per-agency mc_agent_* tokens unless matching your exact agency record ID (mismatches return HTTP 403).",
    ],
  },
  daemon: {
    id: "daemon",
    label: "daemon",
    rustVariant: "Daemon",
    acceptsCredentials: true,
    summary: "Run the continuous 30-second foreground heartbeat + Convex job polling service.",
    operationalNotes: [
      "Sends a heartbeat every 30 seconds and spawns child poll runs with fixed --max-pages 25 when convex_site is configured.",
      "Forwards the agent token to child poll processes strictly via MC_AGENT_SECRET environment variable — never via CLI argv.",
      "Wrapped by macOS LaunchAgent, Linux systemd --user (apps/agent/install/install.sh), or Windows scheduled task (install-user-task.ps1).",
    ],
  },
};

export type BuiltMcAgentCommand = {
  readonly command: string;
  readonly effectiveState: McAgentCliState;
  readonly envHints: ReadonlyArray<string>;
  readonly securityNote: string;
  readonly behaviorSummary: string;
  readonly cwvImplied: boolean;
  readonly cwvIgnoredInHttpOnly: boolean;
  readonly requiresConvexSite: boolean;
  readonly isLocalDevStub: boolean;
};

export function normalizeMcAgentCliState(raw: Partial<McAgentCliState>): McAgentCliState {
  const subcommand = normalizeCliSubcommand(raw.subcommand, DEFAULT_MC_AGENT_CLI_STATE.subcommand);
  const runner = normalizeCliRunner(raw.runner, DEFAULT_MC_AGENT_CLI_STATE.runner);
  const origin = normalizeCliExampleOrigin(raw.origin, DEFAULT_MC_AGENT_CLI_STATE.origin);
  const mode = normalizeCliCrawlMode(raw.mode, DEFAULT_MC_AGENT_CLI_STATE.mode);
  const maxPages = clampMaxPages(
    raw.maxPages !== undefined ? raw.maxPages : DEFAULT_MC_AGENT_CLI_STATE.maxPages,
  );
  const ignoreRobots = Boolean(raw.ignoreRobots);
  const cwv = mode === "rendered" ? Boolean(raw.cwv) : false;
  const endpointTarget: CliEndpointTarget =
    subcommand === "poll"
      ? "convex_site"
      : normalizeCliEndpointTarget(raw.endpointTarget, DEFAULT_MC_AGENT_CLI_STATE.endpointTarget);
  const explicitConvexSite =
    subcommand === "poll"
      ? true
      : raw.explicitConvexSite !== undefined
        ? Boolean(raw.explicitConvexSite)
        : DEFAULT_MC_AGENT_CLI_STATE.explicitConvexSite;
  const credentialMode = normalizeCliCredentialMode(
    raw.credentialMode,
    DEFAULT_MC_AGENT_CLI_STATE.credentialMode,
  );
  const includeAgencyId = Boolean(raw.includeAgencyId);

  return {
    subcommand,
    runner,
    origin,
    mode,
    maxPages,
    ignoreRobots,
    cwv,
    endpointTarget,
    explicitConvexSite,
    credentialMode,
    includeAgencyId,
  };
}

export function applyCliPreset(
  current: McAgentCliState,
  presetId: CliPresetId,
): McAgentCliState {
  const preset = CLI_BUILDER_PRESETS.find((p) => p.id === presetId);
  if (!preset) return normalizeMcAgentCliState(current);
  return normalizeMcAgentCliState({
    ...current,
    ...preset.patch,
  });
}

export function findMatchingCliPresetId(state: McAgentCliState): CliPresetId | null {
  const normalized = normalizeMcAgentCliState(state);
  for (const preset of CLI_BUILDER_PRESETS) {
    const patch = preset.patch;
    let matches = true;
    for (const [key, expected] of Object.entries(patch)) {
      if (normalized[key as keyof McAgentCliState] !== expected) {
        matches = false;
        break;
      }
    }
    if (matches) return preset.id;
  }
  return null;
}

export function buildMcAgentCommand(raw: Partial<McAgentCliState>): BuiltMcAgentCommand {
  const s = normalizeMcAgentCliState(raw);
  const prefix =
    s.runner === "cargo"
      ? "cargo run --manifest-path apps/agent/Cargo.toml --"
      : "mc-agent";

  const parts: string[] = [prefix, s.subcommand];
  const envHints: string[] = [];
  let securityNote =
    "Runs locally with zero credentials or cloud crawl credits; raw HTML artifacts stay on your machine.";
  let behaviorSummary = CLI_SUBCOMMAND_META[s.subcommand].summary;
  const cwvImplied = s.subcommand === "crawl" && s.mode === "cwv";
  const cwvIgnoredInHttpOnly = s.subcommand === "crawl" && s.mode === "http_only";
  const requiresConvexSite = s.subcommand === "poll";
  const isLocalDevStub =
    (s.subcommand === "heartbeat" || s.subcommand === "daemon") &&
    s.endpointTarget === "control_plane";

  if (s.subcommand === "paths") {
    securityNote =
      "No network calls or secrets used. Create 0600 config.json inside the returned path via (umask 077 && cat > config.json).";
  } else if (s.subcommand === "crawl") {
    parts.push("--origin", s.origin);
    parts.push("--mode", s.mode);
    parts.push("--max-pages", String(s.maxPages));
    if (s.mode === "rendered" && s.cwv) {
      parts.push("--cwv");
    }
    if (s.ignoreRobots) {
      parts.push("--ignore-robots");
    }
    securityNote = s.ignoreRobots
      ? "Authorized override enabled (--ignore-robots logs a warning). Only crawl domains you own or have explicit permission to audit."
      : "Respects robots.txt by default. Zero tokens required; raw HTML directories are cleaned automatically after each run.";
    behaviorSummary =
      s.mode === "cwv" || (s.mode === "rendered" && s.cwv)
        ? `Crawls up to ${s.maxPages} pages on ${s.origin} with Playwright rendering + CWV sampling (auto HTTP fallback if Playwright is absent).`
        : s.mode === "http_only"
          ? `Crawls up to ${s.maxPages} pages on ${s.origin} using raw HTTP only (matches non-JS AI retrieval bots).`
          : `Crawls up to ${s.maxPages} pages on ${s.origin} with Playwright rendered DOM extraction (auto HTTP fallback if Playwright is absent).`;
  } else {
    // poll | heartbeat | daemon
    const emitAgencyFlag = s.includeAgencyId && s.credentialMode !== "env_vars";

    if (s.subcommand === "poll") {
      if (s.credentialMode !== "env_vars") {
        parts.push("--convex-site", CLI_CONVEX_SITE_PLACEHOLDER);
      } else {
        envHints.push("MC_CONVEX_SITE");
      }
      if (s.credentialMode === "cli_flags") {
        parts.push("--agent-secret", '"$MC_AGENT_SECRET"');
      } else if (s.credentialMode === "env_vars") {
        envHints.push("MC_AGENT_SECRET");
      }
      if (emitAgencyFlag) {
        parts.push("--agency-id", '"$MC_AGENCY_ID"');
      } else if (s.includeAgencyId && s.credentialMode === "env_vars") {
        envHints.push("MC_AGENCY_ID");
      }
      parts.push("--max-pages", String(s.maxPages));
      behaviorSummary = `Polls ${CLI_CONVEX_SITE_PLACEHOLDER}/agent/jobs for 1 queued run, crawls up to ${s.maxPages} pages, streams 200-finding batches, and completes metrics.`;
    } else {
      // heartbeat | daemon
      if (s.endpointTarget === "control_plane") {
        // main.rs has no env binding and never reads AgentConfig.control_plane — always emit flag
        parts.push("--control-plane", CLI_CONTROL_PLANE_PLACEHOLDER);
      } else if (s.credentialMode === "env_vars") {
        envHints.push("MC_CONVEX_SITE");
      } else if (s.explicitConvexSite || s.credentialMode === "cli_flags") {
        parts.push("--convex-site", CLI_CONVEX_SITE_PLACEHOLDER);
      }

      if (s.credentialMode === "cli_flags") {
        parts.push("--agent-secret", '"$MC_AGENT_SECRET"');
      } else if (s.credentialMode === "env_vars") {
        envHints.push("MC_AGENT_SECRET");
      }

      if (emitAgencyFlag) {
        parts.push("--agency-id", '"$MC_AGENCY_ID"');
      } else if (s.includeAgencyId && s.credentialMode === "env_vars") {
        envHints.push("MC_AGENCY_ID");
      }

      behaviorSummary =
        s.endpointTarget === "control_plane"
          ? `Local dev stub only: posts idle heartbeat to {control_plane}/api/agent/heartbeat (returns HTTP 501 in production; never polls Convex jobs).`
          : s.subcommand === "daemon"
            ? `Runs a 30s heartbeat + poll loop against Convex (child poll uses fixed --max-pages 25 and receives token via env, never argv).`
            : `Posts a CLI heartbeat to {convex_site}/agent/heartbeat to verify token auth and refresh /app/audit presence.`;
    }

    if (s.credentialMode === "config_json") {
      securityNote =
        "Recommended: reads per-agency mc_agent_* refresh_token from owner-only 0600 config.json — keeping secrets out of CLI argv and shell history. Replace placeholder host with your Convex deployment URL.";
    } else if (s.credentialMode === "env_vars") {
      securityNote =
        "Reads already-exported environment variables via clap #[arg(env = ...)] without placing secrets in CLI argv. Replace placeholder values in your shell or service manager before running.";
    } else {
      securityNote =
        "Reference flag syntax matching apps/agent/src/main.rs. Passing secrets in CLI arguments can expose tokens in process listings (ps) and shell history — prefer 0600 config.json or exported env vars in production.";
    }
  }

  return {
    command: parts.join(" "),
    effectiveState: s,
    envHints,
    securityNote,
    behaviorSummary,
    cwvImplied,
    cwvIgnoredInHttpOnly,
    requiresConvexSite,
    isLocalDevStub,
  };
}

/**
 * Longest possible built command, behavior summary, and security note across all combinations.
 * Rendered as `aria-hidden` invisible sizers in `col-start-1 row-start-1` for mathematical 0.0px CLS.
 */
export const CLI_BUILDER_PHANTOM_COMMAND = buildMcAgentCommand({
  subcommand: "poll",
  runner: "cargo",
  maxPages: 250,
  endpointTarget: "convex_site",
  explicitConvexSite: true,
  credentialMode: "cli_flags",
  includeAgencyId: true,
}).command;

export const CLI_BUILDER_PHANTOM_BEHAVIOR_SUMMARY = buildMcAgentCommand({
  subcommand: "poll",
  maxPages: 250,
  credentialMode: "config_json",
}).behaviorSummary;

export const CLI_BUILDER_PHANTOM_SECURITY_NOTE = buildMcAgentCommand({
  subcommand: "poll",
  credentialMode: "cli_flags",
}).securityNote;

export type CrawlScheduleState = {
  readonly intervalHours: number;
  readonly mode: CliCrawlMode;
  readonly ignoreRobots: boolean;
  readonly enabled: boolean;
};

export const DEFAULT_CRAWL_SCHEDULE_STATE: CrawlScheduleState = {
  intervalHours: SCHEDULE_INTERVAL_DEFAULT_HOURS,
  mode: "rendered",
  ignoreRobots: false,
  enabled: true,
};

export type EvaluatedCrawlSchedule = CrawlScheduleState & {
  readonly cadenceLabel: string;
  readonly runsPer30Days: number;
  readonly crawlFeeMonthlyUsd: 0;
  readonly daemonMaxPages: number;
  readonly heartbeatRequirementMinutes: number;
  readonly onlineBadgeMinutes: number;
  readonly tickIntervalMinutes: number;
  readonly maxDuePerTick: number;
  readonly offlineDeferHours: number;
};

export function formatScheduleCadenceLabel(intervalHours: number): string {
  const h = clampScheduleIntervalHours(intervalHours);
  if (h === 6) return "Every 6 hours (4× daily)";
  if (h === 24) return "Every 24 hours (Daily)";
  if (h === 168) return "Every 168 hours (Weekly)";
  if (h === 720) return "Every 720 hours (30-day cycle)";
  return `Every ${h} ${h === 1 ? "hour" : "hours"}`;
}

export function evaluateCrawlSchedule(
  raw: Partial<CrawlScheduleState>,
): EvaluatedCrawlSchedule {
  const intervalHours = clampScheduleIntervalHours(
    raw.intervalHours !== undefined ? raw.intervalHours : DEFAULT_CRAWL_SCHEDULE_STATE.intervalHours,
  );
  const mode = normalizeCliCrawlMode(raw.mode, DEFAULT_CRAWL_SCHEDULE_STATE.mode);
  const ignoreRobots = Boolean(raw.ignoreRobots);
  const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_CRAWL_SCHEDULE_STATE.enabled;
  const runsPer30Days = enabled ? Math.floor(720 / intervalHours) : 0;

  return {
    intervalHours,
    mode,
    ignoreRobots,
    enabled,
    cadenceLabel: formatScheduleCadenceLabel(intervalHours),
    runsPer30Days,
    crawlFeeMonthlyUsd: 0,
    daemonMaxPages: DAEMON_POLL_MAX_PAGES,
    heartbeatRequirementMinutes: AGENT_SCHEDULER_HEARTBEAT_WINDOW_MINUTES,
    onlineBadgeMinutes: AGENT_UI_ONLINE_WINDOW_MINUTES,
    tickIntervalMinutes: SCHEDULE_TICK_INTERVAL_MINUTES,
    maxDuePerTick: SCHEDULE_MAX_DUE_PER_TICK,
    offlineDeferHours: SCHEDULE_OFFLINE_DEFER_HOURS,
  };
}
