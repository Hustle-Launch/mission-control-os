import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  AGENT_SCHEDULER_HEARTBEAT_WINDOW_MINUTES,
  AGENT_UI_ONLINE_WINDOW_MINUTES,
  applyCliPreset,
  buildCliBuilderShareUrl,
  buildDocsSearch,
  buildMcAgentCommand,
  clampMaxPages,
  clampScheduleIntervalHours,
  CLI_BUILDER_HASH,
  CLI_BUILDER_PHANTOM_BEHAVIOR_SUMMARY,
  CLI_BUILDER_PHANTOM_COMMAND,
  CLI_BUILDER_PHANTOM_SECURITY_NOTE,
  CLI_BUILDER_PRESETS,
  CLI_BUILDER_SHARE_BASE_URL,
  CLI_CONTROL_PLANE_PLACEHOLDER,
  CLI_CONVEX_SITE_PLACEHOLDER,
  CLI_CRAWL_MODES,
  CLI_CREDENTIAL_MODES,
  CLI_ENDPOINT_TARGETS,
  CLI_EXAMPLE_ORIGINS,
  CLI_MAX_PAGES_DEFAULT,
  CLI_MAX_PAGES_MAX,
  CLI_MAX_PAGES_MIN,
  CLI_MAX_PAGES_PRESETS,
  CLI_PLAN_OPTIONS,
  CLI_RUNNERS,
  CLI_SUBCOMMAND_META,
  CLI_SUBCOMMANDS,
  DAEMON_LOOP_INTERVAL_SECONDS,
  DAEMON_POLL_MAX_PAGES,
  DEFAULT_CRAWL_SCHEDULE_STATE,
  DEFAULT_MC_AGENT_CLI_STATE,
  evaluateCrawlSchedule,
  findMatchingCliPresetId,
  formatCliBuilderRolloutMarkdown,
  formatScheduleCadenceLabel,
  isCliCrawlMode,
  isCliCredentialMode,
  isCliEndpointTarget,
  isCliExampleOrigin,
  isCliRunner,
  isCliSubcommand,
  MAX_FINDINGS_BATCH,
  normalizeCliCrawlMode,
  normalizeCliCredentialMode,
  normalizeCliEndpointTarget,
  normalizeCliExampleOrigin,
  normalizeCliIntervalQuery,
  normalizeCliMaxPagesQuery,
  normalizeCliModeQuery,
  normalizeCliRunner,
  normalizeCliSubcommand,
  resolveCliBuilderPlan,
  resolveCliBuilderShareMode,
  SCHEDULE_INTERVAL_DEFAULT_HOURS,
  SCHEDULE_INTERVAL_MAX_HOURS,
  SCHEDULE_INTERVAL_MIN_HOURS,
  SCHEDULE_INTERVAL_PRESETS,
  SCHEDULE_MAX_DUE_PER_TICK,
  SCHEDULE_OFFLINE_DEFER_HOURS,
  SCHEDULE_TICK_INTERVAL_MINUTES,
  validateDocsSearch,
} from "../src/lib/mc-agent-cli-builder";

describe("Interactive mc-agent CLI & Schedule Builder (#cli-builder) 1:1 Rust/Convex parity", () => {
  test("matches apps/agent/src/main.rs Commands enum, flags, defaults, env bindings, and constants 1:1", () => {
    const mainRs = readFileSync(new URL("../../agent/src/main.rs", import.meta.url), "utf8");
    const crawlRs = readFileSync(new URL("../../agent/src/crawl.rs", import.meta.url), "utf8");
    const schedulesTs = readFileSync(new URL("../convex/schedules.ts", import.meta.url), "utf8");
    const cronsTs = readFileSync(new URL("../convex/crons.ts", import.meta.url), "utf8");

    // Exact 5 Commands enum variants in apps/agent/src/main.rs
    expect(CLI_SUBCOMMANDS).toEqual(["paths", "crawl", "poll", "heartbeat", "daemon"]);
    for (const sub of CLI_SUBCOMMANDS) {
      expect(mainRs).toContain(CLI_SUBCOMMAND_META[sub].rustVariant);
    }

    // Extract enum Commands block and confirm every flag, env var, and default matches 1:1
    const enumBlock = mainRs.slice(mainRs.indexOf("enum Commands"), mainRs.indexOf("struct AgentConfig"));
    for (const token of [
      "control_plane: String",
      'env = "MC_CONVEX_SITE"',
      'env = "MC_AGENT_SECRET"',
      'env = "MC_AGENCY_ID"',
      "convex_site: Option<String>",
      "convex_site: String",
      "origin: String",
      'default_value = "rendered"',
      "ignore_robots: bool",
      "default_value_t = 25",
      "max_pages: usize",
      "cwv: bool",
    ]) {
      expect(enumBlock).toContain(token);
    }

    // Runtime constants parity with main.rs, crawl.rs, schedules.ts, and crons.ts
    expect(mainRs).toContain(`const MAX_FINDINGS_BATCH: usize = ${MAX_FINDINGS_BATCH};`);
    expect(mainRs).toContain(`Duration::from_secs(${DAEMON_LOOP_INTERVAL_SECONDS})`);
    expect(mainRs).toContain(`"--max-pages",\n                        "${DAEMON_POLL_MAX_PAGES}",`);
    expect(mainRs).toContain('cmd.env("MC_AGENT_SECRET", &token)');
    expect(crawlRs).toContain('let want_cwv = opts.cwv || opts.mode == "cwv";');
    expect(crawlRs).toContain('opts.mode != "http_only" || want_cwv');
    expect(schedulesTs).toContain("Math.max(1, Math.min(args.intervalHours, 24 * 30))");
    expect(schedulesTs).toContain('mode: args.mode ?? "rendered"');
    expect(schedulesTs).toContain(`.take(${SCHEDULE_MAX_DUE_PER_TICK})`);
    expect(schedulesTs).toContain(`${AGENT_SCHEDULER_HEARTBEAT_WINDOW_MINUTES} * 60_000`);
    expect(cronsTs).toContain(`minutes: ${SCHEDULE_TICK_INTERVAL_MINUTES}`);

    expect(CLI_MAX_PAGES_DEFAULT).toBe(25);
    expect(SCHEDULE_INTERVAL_MIN_HOURS).toBe(1);
    expect(SCHEDULE_INTERVAL_MAX_HOURS).toBe(720);
    expect(SCHEDULE_INTERVAL_DEFAULT_HOURS).toBe(24);
    expect(AGENT_UI_ONLINE_WINDOW_MINUTES).toBe(5);
    expect(SCHEDULE_OFFLINE_DEFER_HOURS).toBe(1);

    // PLANS parity ($99 / $299 / $699)
    expect(CLI_PLAN_OPTIONS.map((p) => [p.id, p.priceMonthly, p.seats])).toEqual([
      ["starter", PLANS.starter.priceMonthly, PLANS.starter.seats],
      ["pro", PLANS.pro.priceMonthly, PLANS.pro.seats],
      ["enterprise", PLANS.enterprise.priceMonthly, PLANS.enterprise.seats],
    ]);
  });

  test("strictly allowlists all enums/origins, clamps numbers safely, and rejects prototype keys fail-closed", () => {
    for (const v of CLI_SUBCOMMANDS) {
      expect(isCliSubcommand(v)).toBe(true);
      expect(normalizeCliSubcommand(` ${v.toUpperCase()} `)).toBe(v);
    }
    for (const v of CLI_RUNNERS) {
      expect(isCliRunner(v)).toBe(true);
      expect(normalizeCliRunner(` ${v.toUpperCase()} `)).toBe(v);
    }
    for (const v of CLI_CRAWL_MODES) {
      expect(isCliCrawlMode(v)).toBe(true);
      expect(normalizeCliCrawlMode(` ${v.toUpperCase()} `)).toBe(v);
    }
    for (const v of CLI_EXAMPLE_ORIGINS) {
      expect(isCliExampleOrigin(v)).toBe(true);
      expect(normalizeCliExampleOrigin(` ${v.toUpperCase()} `)).toBe(v);
    }
    for (const v of CLI_ENDPOINT_TARGETS) {
      expect(isCliEndpointTarget(v)).toBe(true);
      expect(normalizeCliEndpointTarget(` ${v.toUpperCase()} `)).toBe(v);
    }
    for (const v of CLI_CREDENTIAL_MODES) {
      expect(isCliCredentialMode(v)).toBe(true);
      expect(normalizeCliCredentialMode(` ${v.toUpperCase()} `)).toBe(v);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "https://evil.com; rm -rf /",
      "$(whoami)",
      "",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(isCliSubcommand(bad)).toBe(false);
      expect(normalizeCliSubcommand(bad)).toBe("crawl");
      expect(isCliRunner(bad)).toBe(false);
      expect(normalizeCliRunner(bad)).toBe("binary");
      expect(isCliCrawlMode(bad)).toBe(false);
      expect(normalizeCliCrawlMode(bad)).toBe("rendered");
      expect(isCliExampleOrigin(bad)).toBe(false);
      expect(normalizeCliExampleOrigin(bad)).toBe("https://example.com");
      expect(isCliEndpointTarget(bad)).toBe(false);
      expect(normalizeCliEndpointTarget(bad)).toBe("convex_site");
      expect(isCliCredentialMode(bad)).toBe(false);
      expect(normalizeCliCredentialMode(bad)).toBe("config_json");
    }

    // Numeric clamping (NaN, Infinity, negative, zero, decimals, over-max, Symbol, Object.create(null), empty/null/boolean)
    expect(clampMaxPages(0)).toBe(CLI_MAX_PAGES_MIN);
    expect(clampMaxPages(-50)).toBe(CLI_MAX_PAGES_MIN);
    expect(clampMaxPages(9999)).toBe(CLI_MAX_PAGES_MAX);
    expect(clampMaxPages(42.9)).toBe(42);
    expect(clampMaxPages("100")).toBe(100);
    expect(clampMaxPages(Number.NaN)).toBe(CLI_MAX_PAGES_DEFAULT);
    expect(clampMaxPages(Number.POSITIVE_INFINITY)).toBe(CLI_MAX_PAGES_DEFAULT);
    expect(clampMaxPages("not-a-number")).toBe(CLI_MAX_PAGES_DEFAULT);
    for (const nonNum of ["", "   ", null, undefined, true, false, [], {}, Symbol("x"), Object.create(null)]) {
      expect(clampMaxPages(nonNum)).toBe(CLI_MAX_PAGES_DEFAULT);
      expect(clampScheduleIntervalHours(nonNum)).toBe(SCHEDULE_INTERVAL_DEFAULT_HOURS);
    }

    expect(clampScheduleIntervalHours(0)).toBe(1);
    expect(clampScheduleIntervalHours(-10)).toBe(1);
    expect(clampScheduleIntervalHours(2000)).toBe(720);
    expect(clampScheduleIntervalHours(12.7)).toBe(12);
    expect(clampScheduleIntervalHours("168")).toBe(168);
    expect(clampScheduleIntervalHours(Number.NaN)).toBe(24);
    expect(clampScheduleIntervalHours(Number.POSITIVE_INFINITY)).toBe(24);

    expect(resolveCliBuilderPlan("starter")).toBe("starter");
    expect(resolveCliBuilderPlan("enterprise")).toBe("enterprise");
    expect(resolveCliBuilderPlan(null)).toBe("pro");
    expect(resolveCliBuilderPlan("__proto__")).toBe("pro");
    expect(resolveCliBuilderPlan(Symbol("plan"))).toBe("pro");
    expect(resolveCliBuilderPlan(Object.create(null))).toBe("pro");
  });

  test("generates exact commands across all 5 subcommands, presets, credential modes, and schedule states", () => {
    // paths: zero flags, zero credentials even when credential flags are passed
    const pathsCmd = buildMcAgentCommand({
      subcommand: "paths",
      runner: "binary",
      credentialMode: "cli_flags",
      includeAgencyId: true,
    });
    expect(pathsCmd.command).toBe("mc-agent paths");
    expect(pathsCmd.envHints).toEqual([]);

    // crawl: default rendered, zero credentials, --cwv only when rendered, implied when cwv, disabled when http_only
    expect(buildMcAgentCommand(DEFAULT_MC_AGENT_CLI_STATE).command).toBe(
      "mc-agent crawl --origin https://example.com --mode rendered --max-pages 25",
    );
    expect(
      buildMcAgentCommand({
        subcommand: "crawl",
        origin: "https://www.example.org",
        mode: "rendered",
        maxPages: 100,
        cwv: true,
        ignoreRobots: true,
      }).command,
    ).toBe("mc-agent crawl --origin https://www.example.org --mode rendered --max-pages 100 --cwv --ignore-robots");

    const cwvModeCmd = buildMcAgentCommand({ subcommand: "crawl", mode: "cwv", cwv: true });
    expect(cwvModeCmd.cwvImplied).toBe(true);
    expect(cwvModeCmd.command).toBe(
      "mc-agent crawl --origin https://example.com --mode cwv --max-pages 25",
    );

    const httpOnlyCmd = buildMcAgentCommand({ subcommand: "crawl", mode: "http_only", cwv: true });
    expect(httpOnlyCmd.cwvIgnoredInHttpOnly).toBe(true);
    expect(httpOnlyCmd.command).toBe(
      "mc-agent crawl --origin https://example.com --mode http_only --max-pages 25",
    );
    expect(httpOnlyCmd.command).not.toContain("--cwv");

    // poll: ALWAYS includes --convex-site in config_json & cli_flags (main.rs:66-67 has no config.json fallback)
    const pollConfig = buildMcAgentCommand({ subcommand: "poll", credentialMode: "config_json" });
    expect(pollConfig.requiresConvexSite).toBe(true);
    expect(pollConfig.command).toBe(
      `mc-agent poll --convex-site ${CLI_CONVEX_SITE_PLACEHOLDER} --max-pages 25`,
    );
    expect(pollConfig.command).not.toContain("--agent-secret");

    const pollEnv = buildMcAgentCommand({
      subcommand: "poll",
      credentialMode: "env_vars",
      includeAgencyId: true,
      maxPages: 50,
    });
    expect(pollEnv.command).toBe("mc-agent poll --max-pages 50");
    expect(pollEnv.envHints).toEqual(["MC_CONVEX_SITE", "MC_AGENT_SECRET", "MC_AGENCY_ID"]);

    const pollCli = buildMcAgentCommand({
      subcommand: "poll",
      runner: "cargo",
      credentialMode: "cli_flags",
      includeAgencyId: true,
      maxPages: 250,
    });
    expect(pollCli.command).toBe(
      `cargo run --manifest-path apps/agent/Cargo.toml -- poll --convex-site ${CLI_CONVEX_SITE_PLACEHOLDER} --agent-secret "$MC_AGENT_SECRET" --agency-id "$MC_AGENCY_ID" --max-pages 250`,
    );

    // heartbeat & daemon: explicit vs config.json convex_site, and --control-plane ALWAYS emitted when selected
    expect(
      buildMcAgentCommand({
        subcommand: "heartbeat",
        endpointTarget: "convex_site",
        explicitConvexSite: false,
        credentialMode: "config_json",
      }).command,
    ).toBe("mc-agent heartbeat");

    expect(
      buildMcAgentCommand({
        subcommand: "daemon",
        endpointTarget: "convex_site",
        explicitConvexSite: true,
        credentialMode: "config_json",
      }).command,
    ).toBe(`mc-agent daemon --convex-site ${CLI_CONVEX_SITE_PLACEHOLDER}`);

    for (const cred of CLI_CREDENTIAL_MODES) {
      const stubHb = buildMcAgentCommand({
        subcommand: "heartbeat",
        endpointTarget: "control_plane",
        credentialMode: cred,
      });
      expect(stubHb.isLocalDevStub).toBe(true);
      expect(stubHb.command).toContain(`--control-plane ${CLI_CONTROL_PLANE_PLACEHOLDER}`);
      expect(stubHb.command).not.toContain("--convex-site");
    }

    // All 6 presets round-trip through findMatchingCliPresetId, and manual edits clear preset match
    expect(CLI_BUILDER_PRESETS).toHaveLength(6);
    for (const preset of CLI_BUILDER_PRESETS) {
      const applied = applyCliPreset(DEFAULT_MC_AGENT_CLI_STATE, preset.id);
      expect(findMatchingCliPresetId(applied)).toBe(preset.id);
    }
    const customized = {
      ...applyCliPreset(DEFAULT_MC_AGENT_CLI_STATE, "quick_rendered"),
      maxPages: 250,
    };
    expect(findMatchingCliPresetId(customized)).toBeNull();

    // Schedule evaluator math (defaults match convex/schedules.ts:87 `mode: "rendered"`)
    const daily = evaluateCrawlSchedule(DEFAULT_CRAWL_SCHEDULE_STATE);
    expect(daily.intervalHours).toBe(24);
    expect(daily.mode).toBe("rendered");
    expect(daily.runsPer30Days).toBe(30);
    expect(daily.crawlFeeMonthlyUsd).toBe(0);
    expect(daily.cadenceLabel).toBe("Every 24 hours (Daily)");

    expect(evaluateCrawlSchedule({ intervalHours: 6, enabled: true }).runsPer30Days).toBe(120);
    expect(evaluateCrawlSchedule({ intervalHours: 168, enabled: true }).runsPer30Days).toBe(4);
    expect(evaluateCrawlSchedule({ intervalHours: 720, enabled: true }).runsPer30Days).toBe(1);
    expect(evaluateCrawlSchedule({ intervalHours: 6, enabled: false }).runsPer30Days).toBe(0);
    expect(formatScheduleCadenceLabel(1)).toBe("Every 1 hour");
    expect(formatScheduleCadenceLabel(12)).toBe("Every 12 hours");
  });

  test("verifies phantom sizer >= every generated command and bans shell injection across full Cartesian product", () => {
    const forbiddenShellMetaRe = /[;`|\r\n\0<>]|&&|\$\(/;

    for (const subcommand of CLI_SUBCOMMANDS) {
      for (const runner of CLI_RUNNERS) {
        for (const origin of CLI_EXAMPLE_ORIGINS) {
          for (const mode of CLI_CRAWL_MODES) {
            for (const maxPages of CLI_MAX_PAGES_PRESETS) {
              for (const ignoreRobots of [false, true]) {
                for (const cwv of [false, true]) {
                  for (const endpointTarget of CLI_ENDPOINT_TARGETS) {
                    for (const explicitConvexSite of [false, true]) {
                      for (const credentialMode of CLI_CREDENTIAL_MODES) {
                        for (const includeAgencyId of [false, true]) {
                          const res = buildMcAgentCommand({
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
                          });
                          expect(res.command.length).toBeLessThanOrEqual(
                            CLI_BUILDER_PHANTOM_COMMAND.length,
                          );
                          expect(res.behaviorSummary.length).toBeLessThanOrEqual(
                            CLI_BUILDER_PHANTOM_BEHAVIOR_SUMMARY.length,
                          );
                          expect(res.securityNote.length).toBeLessThanOrEqual(
                            CLI_BUILDER_PHANTOM_SECURITY_NOTE.length,
                          );
                          expect(forbiddenShellMetaRe.test(res.command)).toBe(false);
                          // Env var expansion ($MC_AGENT_SECRET / $MC_AGENCY_ID) allowed only in explicit flags
                          if (res.command.includes("$MC_AGENT_SECRET")) {
                            expect(credentialMode).toBe("cli_flags");
                            expect(CLI_SUBCOMMAND_META[subcommand].acceptsCredentials).toBe(true);
                          }
                          if (res.command.includes("$MC_AGENCY_ID")) {
                            expect(includeAgencyId).toBe(true);
                            expect(credentialMode).not.toBe("env_vars");
                            expect(CLI_SUBCOMMAND_META[subcommand].acceptsCredentials).toBe(true);
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  });
});

describe("Security, RFC-2606 origin hygiene, zero XSS/leaks, explicit px typography, and route wiring", () => {
  test("enforces RFC-2606 origins, zero real convex.site/secret leaks, zero XSS/storage/runtime imports, and explicit px typography", () => {
    const rfc2606OriginRe = /^https:\/\/(?:[a-z0-9-]+\.)*(?:example\.com|example\.org|example\.invalid)$/;
    for (const origin of CLI_EXAMPLE_ORIGINS) {
      expect(origin).toMatch(rfc2606OriginRe);
    }
    expect(CLI_CONTROL_PLANE_PLACEHOLDER).toMatch(rfc2606OriginRe);
    expect(CLI_CONVEX_SITE_PLACEHOLDER).toBe("https://your-deployment.convex.site");

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;
    const excludedClientNamesRe =
      /\b(jennings|mack['’]?s\s+shack|king['’]?s\s+roofing|monarch|wnc\s+history\s+tours)\b/i;
    const unshippedCertRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const realSecretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;

    for (const relPath of [
      "../src/lib/mc-agent-cli-builder.ts",
      "../src/components/marketing/mc-agent-cli-builder.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");

      // Every *.convex.site / *.convex.cloud host match MUST strictly equal the exact placeholder
      const convexHostMatches = src.match(/[a-z0-9.-]+\.convex\.(?:site|cloud)/gi) ?? [];
      for (const host of convexHostMatches) {
        expect(host.toLowerCase()).toBe("your-deployment.convex.site");
      }
      // Never assign a literal value to MC_AGENT_SECRET
      expect(/MC_AGENT_SECRET\s*=/i.test(src)).toBe(false);

      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertRe.test(src)).toBe(false);
      expect(realSecretLeakRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);

      // Zero auth/db/billing/network/storage/XSS sinks
      expect(src).not.toMatch(/from\s+["']@clerk\//);
      expect(src).not.toMatch(/from\s+["']convex\//);
      expect(src).not.toMatch(/convex\/_generated/);
      expect(src).not.toMatch(/from\s+["']stripe["']/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toContain("sessionStorage");
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toContain("innerHTML");
      expect(src).not.toContain("outerHTML");
      expect(src).not.toContain("document.write");
      expect(src).not.toContain("eval(");
      expect(src).not.toContain("new Function");
      expect(src).not.toContain("javascript:");
      expect(src).not.toContain('inert=""');
    }

    // Verify all 21 forbidden sinks (matching aeoSurfacesChecklist.test.ts), zero raw inert="", and explicit px typography
    const fullForbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\bnew\s+Image\b/,
      /node:(?:dns|https?|tls)/,
      /\bdangerouslySetInnerHTML\b/,
      /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/,
      /\bdocument\.write\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\bnew\s+RegExp\s*\(/,
      /javascript:/i,
      /\bsrcDoc\b/i,
      /\b(?:localStorage|sessionStorage|indexedDB)\b/,
      /\bdocument\.cookie\b/,
      /\bhistory\.(?:pushState|replaceState)\b/,
      /\bconsole\./,
    ];
    for (const relPath of [
      "../src/lib/mc-agent-cli-builder.ts",
      "../src/components/marketing/mc-agent-cli-builder.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const sink of fullForbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
    }

    const widgetSrc = readFileSync(
      new URL("../src/components/marketing/mc-agent-cli-builder.tsx", import.meta.url),
      "utf8",
    );
    expect(widgetSrc).toContain('id="cli-builder"');
    expect(widgetSrc).toContain('role="tablist"');
    expect(widgetSrc).toContain('role="tab"');
    expect(widgetSrc).toContain('role="tabpanel"');
    expect(widgetSrc).toContain('aria-live="polite"');
    expect(widgetSrc).toContain("inert={effective.subcommand !==");
    expect(widgetSrc).toContain("CLI_BUILDER_PHANTOM_COMMAND");
    expect(widgetSrc).toContain("formatCliBuilderRolloutMarkdown");
    expect(widgetSrc).toContain("buildCliBuilderShareUrl");
    expect(widgetSrc).toContain("resolveCliBuilderShareMode");
    expect(widgetSrc).toContain("Copy CLI plan link");
    expect(widgetSrc).toContain("Copied CLI plan link");
    expect(widgetSrc).toContain("Copied CLI plan link to clipboard");
    expect(widgetSrc).toContain("Copy rollout plan — mc-agent CLI and schedule Markdown");
    expect(widgetSrc).toContain("Copy rollout plan");
    expect(widgetSrc).toContain("Preview Markdown");
    expect(widgetSrc).toContain("Hide link");
    expect(widgetSrc).toContain("border-zinc-500");
    expect(widgetSrc).toContain("dark:border-zinc-400");
    expect(widgetSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(widgetSrc).toContain("whitespace-normal");
    expect(widgetSrc).toContain("aria-expanded={linkFallbackOpen}");
    expect(widgetSrc).toContain("aria-controls={shareLinkPanelId}");
    expect(widgetSrc).toContain("requestAnimationFrame");
    expect(widgetSrc).toContain("!e.relatedTarget");
    expect(widgetSrc).toContain('e.key === "Escape"');
    expect(widgetSrc).toContain("<textarea");
    expect(widgetSrc).toContain("readOnly");
    expect(widgetSrc).toContain("incomingAttributionSource");
    expect(widgetSrc).toContain("resolveWidgetAttributionSource");
    expect(widgetSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(widgetSrc).toContain("dark:focus-visible:outline-sky-400");
    expect(widgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    // Verify route wiring on /docs, cross-link from /for-agencies, and SEO/AEO /use-cases/* jump CTAs
    const docsSrc = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    expect(docsSrc).toContain("validateSearch: validateDocsSearch");
    expect(docsSrc).toContain("validateDocsSearch(Route.useSearch()");
    expect(docsSrc).toContain("McAgentCliBuilder");
    expect(docsSrc).toContain('attributionSource="docs_cli_builder"');
    expect(docsSrc).toContain("initialMode={search.mode ?? null}");
    expect(docsSrc).toContain("initialIntervalHours={search.interval ?? null}");
    expect(docsSrc).toContain("initialMaxPages={search.maxPages ?? null}");
    expect(docsSrc).toContain("controlledPlan={widgetControlledPlan}");
    expect(docsSrc).toContain("incomingAttributionSource={search.src ?? null}");
    expect(docsSrc).toContain("prevUrlPlanRef");
    expect(docsSrc).toContain("setSelectedPlan(nextPlan)");
    expect(docsSrc).toContain('href="#cli-builder"');

    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    expect(forAgenciesSrc).toContain('hash="cli-builder"');

    const useCaseDetailSrc = readFileSync(
      new URL("../src/components/marketing/use-case-detail-view.tsx", import.meta.url),
      "utf8",
    );
    expect(useCaseDetailSrc).toContain("showCliBuilderLink");
    expect(useCaseDetailSrc).toContain('to="/docs"');
    expect(useCaseDetailSrc).toContain('hash="cli-builder"');
    expect(useCaseDetailSrc).toContain("Build CLI rollout plan");
    expect(useCaseDetailSrc).toContain("Configure recurring mc-agent crawl");

    for (const cliUseCaseRoute of [
      "../src/routes/use-cases_.local-seo-audits.tsx",
      "../src/routes/use-cases_.aeo-and-ai-search-audits.tsx",
    ]) {
      const routeSrc = readFileSync(new URL(cliUseCaseRoute, import.meta.url), "utf8");
      expect(routeSrc).toContain("showCliBuilderLink");
    }
    for (const nonCliUseCaseRoute of [
      "../src/routes/use-cases_.agency-client-portal.tsx",
      "../src/routes/use-cases_.dual-agency-and-client-crm.tsx",
      "../src/routes/use-cases_.social-approvals-and-reporting.tsx",
      "../src/routes/use-cases_.multi-surface-agency-operations.tsx",
    ]) {
      const routeSrc = readFileSync(new URL(nonCliUseCaseRoute, import.meta.url), "utf8");
      expect(routeSrc).not.toContain("showCliBuilderLink");
    }
  });

  test("formatCliBuilderRolloutMarkdown generates deterministic, zero-PII, XSS-safe rollout plans across presets, subcommands, schedules, plans, and adversarial inputs", () => {
    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const inlineAngleRe = /<|(?<=.)>/;
    const mdLinkRe = /\[[^\]]+\]\([^)]+\)/;
    const rawControlRe = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\r]/;
    const realSecretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;

    function assertSafeRolloutMarkdown(md: string) {
      expect(md).toContain("## Mission Control OS — Local Rust mc-agent CLI & Recurring-Crawl Rollout Plan");
      expect(md).toContain("apps/agent/install/install.sh");
      expect(md).toContain("apps/agent/install/windows/install-user-task.ps1");
      expect(md).toContain("YOUR_PER_AGENCY_TOKEN");
      expect(md).toContain("YOUR_AGENCY_RECORD_ID");
      expect(md).toContain("https://your-deployment.convex.site");
      expect(md).toContain("- Reopen this exact CLI crawl plan: https://mc.hustlelaunch.com/docs?");
      expect(md).toContain("https://mc.hustlelaunch.com/docs#cli-builder");
      expect(md).not.toMatch(/Reopen this exact CLI crawl plan:[^\n]*[?&]src=/);
      expect(md).not.toMatch(/Reopen this exact CLI crawl plan:[^\n]*[?&](?:origin|domain|url|host|path|token|secret|plan)=/i);
      expect(md).toContain("https://github.com/Hustle-Launch/mission-control-os");
      expect(md).toContain("sales@hustlelaunch.com");
      expect(md).not.toContain("cat ) config.json");
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(rawControlRe.test(md)).toBe(false);
      expect(/MC_AGENT_SECRET\s*=/i.test(md)).toBe(false);
      expect(/javascript:/i.test(md)).toBe(false);
      expect(realSecretLeakRe.test(md)).toBe(false);
      expect(excludedClientsRe.test(md)).toBe(false);
      expect(/\b(wrr|mrr|arr)\b/i.test(md)).toBe(false);
      expect(/signed https webhooks/i.test(md)).toBe(false);
      for (const amt of md.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      const convexHosts = md.match(/[a-z0-9.-]+\.convex\.(?:site|cloud)/gi) ?? [];
      for (const host of convexHosts) {
        expect(host.toLowerCase()).toBe("your-deployment.convex.site");
      }
    }

    // 1. Default output is deterministic
    const defaultMd1 = formatCliBuilderRolloutMarkdown();
    const defaultMd2 = formatCliBuilderRolloutMarkdown({});
    expect(defaultMd1).toBe(defaultMd2);
    assertSafeRolloutMarkdown(defaultMd1);
    expect(defaultMd1).toContain("Quick rendered crawl");
    expect(defaultMd1).toContain("mc-agent crawl --origin https://example.com --mode rendered --max-pages 25");
    expect(defaultMd1).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);

    // 2. All 6 presets round-trip cleanly
    for (const preset of CLI_BUILDER_PRESETS) {
      const state = applyCliPreset(DEFAULT_MC_AGENT_CLI_STATE, preset.id);
      const md = formatCliBuilderRolloutMarkdown({
        cliState: state,
        scheduleState: DEFAULT_CRAWL_SCHEDULE_STATE,
        planId: "starter",
      });
      assertSafeRolloutMarkdown(md);
      expect(md).toContain(preset.label);
      expect(md).toContain(buildMcAgentCommand(state).command);
      expect(md).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    }

    // 3. All 5 subcommands x all 3 credential modes x both runners + control_plane stub
    for (const subcommand of CLI_SUBCOMMANDS) {
      for (const credentialMode of CLI_CREDENTIAL_MODES) {
        for (const runner of CLI_RUNNERS) {
          const cliState = {
            subcommand,
            runner,
            credentialMode,
            includeAgencyId: true,
            endpointTarget: subcommand === "daemon" ? ("control_plane" as const) : ("convex_site" as const),
          };
          const md = formatCliBuilderRolloutMarkdown({
            cliState,
            scheduleState: { intervalHours: 168, mode: "cwv", ignoreRobots: true, enabled: true },
            planId: "enterprise",
          });
          assertSafeRolloutMarkdown(md);
          expect(md).toContain(`Commands::${CLI_SUBCOMMAND_META[subcommand].rustVariant}`);
          expect(md).toContain(buildMcAgentCommand(cliState).command);
          expect(md).toContain("Every 168 hours (Weekly)");
          expect(md).toContain("4 runs / 30d at $0 per-page crawl fees");
          expect(md).toContain(`Selected tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo`);
        }
      }
    }

    // 4. Paused schedule & all 4 interval presets
    for (const hours of SCHEDULE_INTERVAL_PRESETS) {
      const md = formatCliBuilderRolloutMarkdown({
        scheduleState: { intervalHours: hours, mode: "http_only", enabled: false },
      });
      assertSafeRolloutMarkdown(md);
      expect(md).toContain("Paused (skipped by tickDue until re-enabled)");
      expect(md).toContain("0 runs / 30d at $0 per-page crawl fees");
    }

    // 5. Strict boolean customInputOmitted disclosure
    const omittedMd = formatCliBuilderRolloutMarkdown({ customInputOmitted: true });
    assertSafeRolloutMarkdown(omittedMd);
    expect(omittedMd).toContain("Custom Input Excluded");
    for (const truthyNonBool of ["true", 1, {}, []]) {
      const nonBoolMd = formatCliBuilderRolloutMarkdown({ customInputOmitted: truthyNonBool });
      expect(nonBoolMd).not.toContain("Custom Input Excluded");
    }

    // 6. Adversarial, prototype-polluted, XSS, CRLF, and secret-stuffed inputs fail closed with zero leakage
    const fakeSecretToken = ["sk", "live", "secret1234567890"].join("_");
    const fakeSecretPrefix = ["sk", "live", ""].join("_");
    const adversarialInput = JSON.parse(
      JSON.stringify({
        cliState: {
          subcommand: "<script>alert(1)</script>",
          runner: "__proto__",
          origin: "https://admin:hunter2@secret-client.corp.internal; rm -rf /",
          mode: "constructor",
          maxPages: "999999999",
          ignoreRobots: "true",
          cwv: "true",
          endpointTarget: "https://real-prod-123.convex.site",
          credentialMode: "bad\r\nX-Inject: 1",
          includeAgencyId: 1,
          token: ["mc", "agent", "deadbeef12345678"].join("_"),
          email: "owner@realagency.com",
          markdownLink: "[click](https://evil.example)",
        },
        scheduleState: {
          intervalHours: "not-a-number",
          mode: "javascript:alert(1)",
          ignoreRobots: "true",
          enabled: "false",
          notes: `${fakeSecretToken} <img src=x onerror=alert(1)>`,
        },
        planId: "prototype",
        customInputOmitted: "true",
      }),
    ) as Record<string, unknown>;

    const adversarialMd = formatCliBuilderRolloutMarkdown(adversarialInput);
    assertSafeRolloutMarkdown(adversarialMd);
    expect(adversarialMd).not.toContain("Custom Input Excluded");
    for (const leaked of [
      "hunter2",
      "secret-client",
      "corp.internal",
      "real-prod-123",
      "deadbeef",
      "realagency.com",
      "evil.example",
      fakeSecretPrefix,
      "script",
      "onerror",
      "X-Inject",
    ]) {
      expect(adversarialMd).not.toContain(leaked);
    }
    expect(adversarialMd).toContain("mc-agent crawl --origin https://example.com --mode rendered --max-pages 500");
    expect(adversarialMd).toContain("Every 24 hours (Daily)");
    expect(adversarialMd).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);

    // Primitives / null / arrays never throw
    for (const badRoot of [null, undefined, [], "bad", 42, Symbol("bad"), Object.create(null)]) {
      assertSafeRolloutMarkdown(formatCliBuilderRolloutMarkdown(badRoot as never));
    }

    // Reopen link carries strictly allowlisted mode/interval/maxPages and never leaks src/domains/PII
    const reopenCheckMd = formatCliBuilderRolloutMarkdown({
      cliState: { subcommand: "crawl", mode: "cwv", maxPages: 100 },
      scheduleState: { intervalHours: 168, mode: "rendered", enabled: true },
    });
    assertSafeRolloutMarkdown(reopenCheckMd);
    expect(reopenCheckMd).toContain(
      "- Reopen this exact CLI crawl plan: https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100#cli-builder",
    );

    const daemonReopenMd = formatCliBuilderRolloutMarkdown({
      cliState: { subcommand: "daemon", mode: "cwv", maxPages: 50 },
      scheduleState: { intervalHours: 6, mode: "http_only", enabled: true },
    });
    assertSafeRolloutMarkdown(daemonReopenMd);
    expect(daemonReopenMd).toContain(
      "- Reopen this exact CLI crawl plan: https://mc.hustlelaunch.com/docs?mode=http_only&interval=6&maxPages=50#cli-builder",
    );
  });

  test("strictly validates /docs#cli-builder query params fail-closed and builds canonical zero-PII share URLs", () => {
    expect(CLI_BUILDER_SHARE_BASE_URL).toBe("https://mc.hustlelaunch.com/docs");
    expect(CLI_BUILDER_HASH).toBe("cli-builder");

    // Valid canonical enum & bounded integer inputs
    for (const mode of CLI_CRAWL_MODES) {
      expect(normalizeCliModeQuery(mode)).toBe(mode);
    }
    for (const badMode of [
      "CWV",
      "Rendered",
      " rendered ",
      "cwv\n",
      "http-only",
      "",
      "   ",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "https://evil.com",
      ["cwv"],
      123,
      true,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("mode"),
    ]) {
      expect(normalizeCliModeQuery(badMode)).toBeNull();
    }

    for (const validInterval of [1, 6, 24, 168, 720, "1", "24", "168", "720"]) {
      expect(normalizeCliIntervalQuery(validInterval)).toBe(Number(validInterval));
    }
    for (const badInterval of [
      0,
      -1,
      -99,
      -0,
      721,
      9999,
      24.5,
      "0",
      "-1",
      "-99",
      "721",
      "24.5",
      "024",
      "006",
      "+24",
      "1e2",
      " 24 ",
      "24\n",
      "",
      "evil",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      ["24"],
      Number.NaN,
      Number.POSITIVE_INFINITY,
      true,
      false,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("interval"),
    ]) {
      expect(normalizeCliIntervalQuery(badInterval)).toBeNull();
    }

    for (const validPages of [1, 10, 25, 100, 250, 500, "1", "25", "100", "500"]) {
      expect(normalizeCliMaxPagesQuery(validPages)).toBe(Number(validPages));
    }
    for (const badPages of [
      0,
      -1,
      -99,
      -0,
      501,
      10000,
      25.5,
      "0",
      "-99",
      "501",
      "25.5",
      "025",
      "+25",
      "1e2",
      " 25 ",
      "25\r",
      "",
      "evil",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      ["25"],
      Number.NaN,
      Number.POSITIVE_INFINITY,
      true,
      false,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("maxPages"),
    ]) {
      expect(normalizeCliMaxPagesQuery(badPages)).toBeNull();
    }

    // validateDocsSearch round-trips valid allowlisted keys (including #migration-checklist steps & seats) without conflict
    expect(
      validateDocsSearch({
        plan: "enterprise",
        src: "docs_cli_builder",
        mode: "cwv",
        interval: "168",
        maxPages: "100",
        steps: "mc_agent_host,clerk_seats",
        seats: "12",
      }),
    ).toEqual({
      plan: "enterprise",
      src: "docs_cli_builder",
      mode: "cwv",
      interval: 168,
      maxPages: 100,
      steps: "clerk_seats,mc_agent_host",
      seats: 12,
    });

    const hostileSearch = JSON.parse(
      '{"__proto__":{"mode":"cwv","interval":24,"maxPages":100,"steps":"clerk_seats","seats":12},"constructor":"bad","prototype":"bad","toString":"bad","mode":"__proto__","interval":"evil","maxPages":"-99","steps":"__proto__,evil","seats":"-5","STEPS":"clerk_seats","SEATS":"12","maxpages":"50","max_pages":"50","origin":"https://secret.corp.example","domain":"secret.com","url":"https://secret.com","path":"/etc/passwd","token":"mc_agent_deadbeef12345678","apiKey":"sk_test_12345","workspaceId":"org_123","email":"owner@agency.com","ignoreRobots":"true","credentialMode":"cli_flags","subcommand":"daemon"}',
    ) as Record<string, unknown>;
    expect(validateDocsSearch(hostileSearch)).toEqual({});
    expect(validateDocsSearch(null as unknown as Record<string, unknown>)).toEqual({});
    expect(validateDocsSearch([] as unknown as Record<string, unknown>)).toEqual({});

    // Rejects invalid steps/mode independently without corrupting valid sibling keys
    expect(
      validateDocsSearch({
        steps: "__proto__,evil",
        mode: "cwv",
        seats: "12",
      }),
    ).toEqual({
      mode: "cwv",
      seats: 12,
    });
    expect(
      validateDocsSearch({
        steps: "__proto__,evil",
        mode: "daemon",
      }),
    ).toEqual({});

    const throwingSearch = Object.defineProperty({}, "mode", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    }) as Record<string, unknown>;
    Object.defineProperty(throwingSearch, "plan", {
      enumerable: true,
      get() {
        throw new Error("plan boom");
      },
    });
    Object.defineProperty(throwingSearch, "steps", {
      enumerable: true,
      get() {
        throw new Error("steps boom");
      },
    });
    expect(validateDocsSearch(throwingSearch)).toEqual({});

    // buildDocsSearch parity & fail-closed behavior (including steps iterable/string & seats)
    expect(
      buildDocsSearch({
        plan: "pro",
        src: "docs_cli_builder",
        mode: "http_only",
        interval: 6,
        maxPages: 250,
        steps: ["mc_agent_host", "clerk_seats", "clerk_seats"],
        seats: 12,
      }),
    ).toEqual({
      plan: "pro",
      src: "docs_cli_builder",
      mode: "http_only",
      interval: 6,
      maxPages: 250,
      steps: "clerk_seats,mc_agent_host",
      seats: 12,
    });
    expect(
      buildDocsSearch({
        plan: "bad" as never,
        src: "evil" as never,
        mode: "CWV",
        interval: "06",
        maxPages: 999,
        steps: "clerk_seats,clerk_seats",
        seats: "012",
      }),
    ).toEqual({});
    expect(buildDocsSearch(null)).toEqual({});

    // resolveCliBuilderShareMode single source of truth
    expect(
      resolveCliBuilderShareMode(
        { subcommand: "crawl", mode: "cwv" },
        { mode: "http_only" },
      ),
    ).toBe("cwv");
    for (const nonCrawl of ["paths", "poll", "heartbeat", "daemon"] as const) {
      expect(
        resolveCliBuilderShareMode(
          { subcommand: nonCrawl, mode: "cwv" },
          { mode: "http_only" },
        ),
      ).toBe("http_only");
    }

    // buildCliBuilderShareUrl canonical output, zero dangling ?, zero domains/plan/PII
    expect(
      buildCliBuilderShareUrl({
        mode: "cwv",
        interval: 168,
        maxPages: 100,
      }),
    ).toBe("https://mc.hustlelaunch.com/docs?mode=cwv&interval=168&maxPages=100#cli-builder");
    expect(
      buildCliBuilderShareUrl({
        mode: "http_only",
        interval: 24,
        maxPages: 50,
        src: "docs_cli_builder",
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/docs?mode=http_only&interval=24&maxPages=50&src=docs_cli_builder#cli-builder",
    );
    expect(buildCliBuilderShareUrl()).toBe("https://mc.hustlelaunch.com/docs#cli-builder");
    expect(buildCliBuilderShareUrl({})).toBe("https://mc.hustlelaunch.com/docs#cli-builder");
    expect(buildCliBuilderShareUrl(null)).toBe("https://mc.hustlelaunch.com/docs#cli-builder");
    expect(buildCliBuilderShareUrl([] as never)).toBe("https://mc.hustlelaunch.com/docs#cli-builder");
    expect(
      buildCliBuilderShareUrl({
        mode: "__proto__",
        interval: -1,
        maxPages: "1e2",
        src: "evil" as never,
        ...({
          plan: "enterprise",
          origin: "https://secret-client.com",
          domain: "secret-client.com",
          path: "/etc/passwd",
          token: "mc_agent_deadbeef12345678",
          ignoreRobots: true,
        } as Record<string, unknown>),
      }),
    ).toBe("https://mc.hustlelaunch.com/docs#cli-builder");
  });
});
