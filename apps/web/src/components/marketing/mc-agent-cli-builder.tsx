import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Link2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  buildMarketingSearch,
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  applyCliPreset,
  buildCliBuilderShareUrl,
  buildMcAgentCommand,
  CLI_BUILDER_PHANTOM_BEHAVIOR_SUMMARY,
  CLI_BUILDER_PHANTOM_COMMAND,
  CLI_BUILDER_PHANTOM_SECURITY_NOTE,
  CLI_BUILDER_PRESETS,
  CLI_CONTROL_PLANE_PLACEHOLDER,
  CLI_CONVEX_SITE_PLACEHOLDER,
  CLI_CRAWL_MODES,
  CLI_CREDENTIAL_MODES,
  CLI_EXAMPLE_ORIGINS,
  CLI_MAX_PAGES_PRESETS,
  CLI_PLAN_OPTIONS,
  CLI_SUBCOMMAND_META,
  CLI_SUBCOMMANDS,
  DEFAULT_CRAWL_SCHEDULE_STATE,
  DEFAULT_MC_AGENT_CLI_STATE,
  evaluateCrawlSchedule,
  findMatchingCliPresetId,
  formatCliBuilderRolloutMarkdown,
  normalizeCliIntervalQuery,
  normalizeCliMaxPagesQuery,
  normalizeCliModeQuery,
  normalizeMcAgentCliState,
  resolveCliBuilderPlan,
  resolveCliBuilderShareMode,
  SCHEDULE_INTERVAL_PRESETS,
  type CliCrawlMode,
  type CliCredentialMode,
  type CliPresetId,
  type CliSubcommand,
  type CrawlScheduleState,
  type McAgentCliState,
} from "@/lib/mc-agent-cli-builder";
import { PLANS, type PlanId } from "../../../convex/lib/plans";

type CopyFeedbackState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

const CRAWL_MODE_LABELS: Record<CliCrawlMode, { readonly title: string; readonly hint: string }> = {
  rendered: {
    title: "rendered",
    hint: "Playwright DOM + HTTP fallback",
  },
  http_only: {
    title: "http_only",
    hint: "Raw HTML (non-JS bot check)",
  },
  cwv: {
    title: "cwv",
    hint: "Rendered + LCP/CLS/FCP/TTFB",
  },
};

const CREDENTIAL_MODE_LABELS: Record<
  CliCredentialMode,
  { readonly title: string; readonly badge: string }
> = {
  config_json: {
    title: "0600 config.json",
    badge: "Recommended",
  },
  env_vars: {
    title: "Exported env vars",
    badge: "No argv secret",
  },
  cli_flags: {
    title: "CLI flags (reference)",
    badge: "Avoid in prod",
  },
};

const SCHEDULE_PRESET_LABELS: Record<(typeof SCHEDULE_INTERVAL_PRESETS)[number], string> = {
  6: "6h · 4× daily",
  24: "24h · Daily",
  168: "168h · Weekly",
  720: "720h · 30-day",
};

function resolveInitialCliState(
  initialMode: CliCrawlMode | null,
  initialMaxPages: number | null,
): McAgentCliState {
  if (initialMode === null && initialMaxPages === null) {
    return DEFAULT_MC_AGENT_CLI_STATE;
  }
  return normalizeMcAgentCliState({
    ...DEFAULT_MC_AGENT_CLI_STATE,
    ...(initialMode !== null ? { mode: initialMode, cwv: false } : {}),
    ...(initialMaxPages !== null ? { maxPages: initialMaxPages } : {}),
  });
}

function resolveInitialScheduleState(
  initialMode: CliCrawlMode | null,
  initialIntervalHours: number | null,
): CrawlScheduleState {
  if (initialMode === null && initialIntervalHours === null) {
    return DEFAULT_CRAWL_SCHEDULE_STATE;
  }
  return {
    ...DEFAULT_CRAWL_SCHEDULE_STATE,
    ...(initialMode !== null ? { mode: initialMode } : {}),
    ...(initialIntervalHours !== null ? { intervalHours: initialIntervalHours } : {}),
  };
}

/**
 * Pure-client, zero-login interactive `mc-agent` Local Crawler CLI & Recurring Schedule Builder (`#cli-builder`).
 * Embedded on `/docs` with 1:1 parity against `apps/agent/src/main.rs` and `apps/web/convex/schedules.ts`.
 */
export function McAgentCliBuilder({
  auth,
  initialPlan = null,
  initialMode = null,
  initialIntervalHours = null,
  initialMaxPages = null,
  controlledPlan = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "docs_cli_builder",
  incomingAttributionSource = null,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialMode?: CliCrawlMode | null;
  initialIntervalHours?: number | null;
  initialMaxPages?: number | null;
  controlledPlan?: PlanId | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const safeInitialMode = normalizeCliModeQuery(initialMode);
  const safeInitialInterval = normalizeCliIntervalQuery(initialIntervalHours);
  const safeInitialMaxPages = normalizeCliMaxPagesQuery(initialMaxPages);
  const urlScenarioKey = `${safeInitialMode ?? ""}|${safeInitialInterval ?? ""}|${safeInitialMaxPages ?? ""}`;

  const [cliState, setCliState] = useState<McAgentCliState>(() =>
    resolveInitialCliState(safeInitialMode, safeInitialMaxPages),
  );
  const [scheduleState, setScheduleState] = useState<CrawlScheduleState>(() =>
    resolveInitialScheduleState(safeInitialMode, safeInitialInterval),
  );
  const [uncontrolledPlan, setUncontrolledPlan] = useState<PlanId>(() =>
    resolveCliBuilderPlan(initialPlan),
  );
  const [copyState, setCopyState] = useState<CopyFeedbackState>("idle");
  const [liveStatus, setLiveStatus] = useState("");
  const [markdownCopyState, setMarkdownCopyState] = useState<CopyFeedbackState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<CopyFeedbackState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");
  const tabRefs = useRef<Record<CliSubcommand, HTMLButtonElement | null>>({
    paths: null,
    crawl: null,
    poll: null,
    heartbeat: null,
    daemon: null,
  });
  const prevUrlScenarioKeyRef = useRef<string>(urlScenarioKey);
  const prevInitialPlanRef = useRef<PlanId | null>(initialPlan);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markdownCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const linkPendingFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkFallbackContainerRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);

  function cancelPendingRaf() {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }

  function schedulePoliteAnnouncement(message: string) {
    cancelPendingRaf();
    setExportAnnouncement("");
    if (typeof requestAnimationFrame === "function") {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (mountedRef.current) {
          setExportAnnouncement(message);
        }
      });
    } else if (mountedRef.current) {
      setExportAnnouncement(message);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingManualFocusRef.current = false;
      linkPendingFocusRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (markdownCopyTimerRef.current) {
        clearTimeout(markdownCopyTimerRef.current);
        markdownCopyTimerRef.current = null;
      }
      if (linkCopyTimerRef.current) {
        clearTimeout(linkCopyTimerRef.current);
        linkCopyTimerRef.current = null;
      }
      cancelPendingRaf();
    };
  }, []);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals textarea
  useEffect(() => {
    if (manualFocusTick > 0 && pendingManualFocusRef.current && previewOpen) {
      pendingManualFocusRef.current = false;
      markdownTextareaRef.current?.focus();
      markdownTextareaRef.current?.select();
    }
  }, [manualFocusTick, previewOpen]);

  // Deterministic one-shot post-commit focus & selection after clipboard-denied fallback reveals share URL input
  useEffect(() => {
    if (linkManualFocusTick > 0 && linkPendingFocusRef.current && linkFallbackOpen) {
      linkPendingFocusRef.current = false;
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    }
  }, [linkManualFocusTick, linkFallbackOpen]);

  // Sync URL scenario params on SPA / Back-Forward navigation without firing liveStatus announcements
  useEffect(() => {
    if (urlScenarioKey !== prevUrlScenarioKeyRef.current) {
      prevUrlScenarioKeyRef.current = urlScenarioKey;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setCopyState("idle");
      setCliState((prev) =>
        normalizeMcAgentCliState({
          ...prev,
          ...(safeInitialMode !== null || safeInitialMaxPages !== null
            ? { subcommand: "crawl" }
            : {}),
          mode: safeInitialMode ?? DEFAULT_MC_AGENT_CLI_STATE.mode,
          cwv: false,
          maxPages: safeInitialMaxPages ?? DEFAULT_MC_AGENT_CLI_STATE.maxPages,
        }),
      );
      setScheduleState((prev) => ({
        ...prev,
        mode: safeInitialMode ?? DEFAULT_CRAWL_SCHEDULE_STATE.mode,
        intervalHours: safeInitialInterval ?? DEFAULT_CRAWL_SCHEDULE_STATE.intervalHours,
      }));
    }
  }, [urlScenarioKey, safeInitialMode, safeInitialInterval, safeInitialMaxPages]);

  // Sync uncontrolled plan when initialPlan changes on standalone mounts
  useEffect(() => {
    if (initialPlan !== prevInitialPlanRef.current) {
      prevInitialPlanRef.current = initialPlan;
      setUncontrolledPlan(resolveCliBuilderPlan(initialPlan));
    }
  }, [initialPlan]);

  const chosenPlan: PlanId = controlledPlan
    ? resolveCliBuilderPlan(controlledPlan)
    : uncontrolledPlan;

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    "docs",
  );

  const built = useMemo(() => buildMcAgentCommand(cliState), [cliState]);
  const activePresetId = useMemo(
    () => findMatchingCliPresetId(built.effectiveState),
    [built.effectiveState],
  );
  const schedule = useMemo(() => evaluateCrawlSchedule(scheduleState), [scheduleState]);
  const shareUrl = useMemo(
    () =>
      buildCliBuilderShareUrl({
        mode: resolveCliBuilderShareMode(built.effectiveState, schedule),
        interval: schedule.intervalHours,
        maxPages: built.effectiveState.maxPages,
        src: effectiveAttributionSource,
      }),
    [built.effectiveState, schedule, effectiveAttributionSource],
  );
  const rolloutMarkdown = useMemo(
    () =>
      formatCliBuilderRolloutMarkdown({
        cliState: built.effectiveState,
        scheduleState: schedule,
        planId: chosenPlan,
      }),
    [built.effectiveState, schedule, chosenPlan],
  );

  // Reset stale copy feedback & close manual link fallback whenever generated Markdown or share URL changes
  useEffect(() => {
    pendingManualFocusRef.current = false;
    linkPendingFocusRef.current = false;
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    setMarkdownCopyState("idle");
    setLinkCopyState("idle");
    setLinkFallbackOpen(false);
    setStatusHeader("idle");
    setExportAnnouncement("");
  }, [rolloutMarkdown, shareUrl]);

  function resetCopyFeedback() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setCopyState("idle");
  }

  function updateCli(patch: Partial<McAgentCliState>, announcement?: string) {
    resetCopyFeedback();
    setCliState((prev) => ({ ...prev, ...patch }));
    if (announcement) {
      setLiveStatus(announcement);
    }
  }

  function handleSelectPreset(presetId: CliPresetId, label: string) {
    resetCopyFeedback();
    setCliState((prev) => applyCliPreset(prev, presetId));
    setLiveStatus(`Applied "${label}" preset.`);
  }

  function handleSelectSubcommand(sub: CliSubcommand, focusTab = false) {
    resetCopyFeedback();
    setCliState((prev) => ({ ...prev, subcommand: sub }));
    setLiveStatus(`Selected mc-agent ${sub} subcommand.`);
    if (focusTab) {
      tabRefs.current[sub]?.focus();
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = CLI_SUBCOMMANDS.length;
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % count;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + count) % count;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = count - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      handleSelectSubcommand(CLI_SUBCOMMANDS[nextIndex]!, true);
    }
  }

  async function handleCopyCommand() {
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(built.command);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (ok) {
      setCopyState("copied");
      setLiveStatus(`Copied mc-agent ${built.effectiveState.subcommand} command to clipboard.`);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (mountedRef.current) {
          setCopyState("idle");
        }
      }, 2200);
    } else {
      setCopyState("manual");
      setLiveStatus(
        `Command for mc-agent ${built.effectiveState.subcommand} is ready to select and copy manually.`,
      );
    }
  }

  function dismissLinkFallback(restoreFocus: boolean) {
    linkPendingFocusRef.current = false;
    setLinkFallbackOpen(false);
    setLinkCopyState("idle");
    setStatusHeader((curr) => (curr === "manual_link" ? "idle" : curr));
    if (restoreFocus) {
      copyLinkButtonRef.current?.focus();
    }
  }

  async function handleCopyCliPlanLink() {
    if (linkCopyTimerRef.current) {
      clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setLinkCopyState("copied");
      setLinkFallbackOpen(false);
      setStatusHeader("copied_link");
      schedulePoliteAnnouncement("Copied shareable CLI plan link to clipboard.");
      linkCopyTimerRef.current = setTimeout(() => {
        linkCopyTimerRef.current = null;
        if (mountedRef.current) {
          setLinkCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_link" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      linkPendingFocusRef.current = true;
      setLinkCopyState("manual");
      setLinkFallbackOpen(true);
      setStatusHeader("manual_link");
      setLinkManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(
        "Clipboard unavailable. Shareable CLI plan URL opened below — press Command+C or Control+C to copy, or Escape to hide.",
      );
    }
  }

  async function handleCopyRolloutPlan() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rolloutMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement(
        "Copied partner-ready mc-agent CLI and recurring crawl rollout plan Markdown to clipboard.",
      );
      markdownCopyTimerRef.current = setTimeout(() => {
        markdownCopyTimerRef.current = null;
        if (mountedRef.current) {
          setMarkdownCopyState("idle");
          setStatusHeader((curr) => (curr === "copied_markdown" ? "idle" : curr));
          setExportAnnouncement("");
        }
      }, 2200);
    } else {
      pendingManualFocusRef.current = true;
      setMarkdownCopyState("manual");
      setPreviewOpen(true);
      setStatusHeader("manual_markdown");
      setManualFocusTick((n) => n + 1);
      schedulePoliteAnnouncement(
        "Clipboard unavailable. Partner-ready mc-agent rollout plan Markdown preview opened below for manual copy.",
      );
    }
  }

  function handleSelectPlan(planId: PlanId) {
    setUncontrolledPlan(planId);
    onPlanChange?.(planId);
    const spec = PLANS[planId];
    setLiveStatus(
      `Selected ${spec.label} ($${spec.priceMonthly} per month, up to ${spec.seats} staff seats, $0 per-page crawl fees).`,
    );
  }

  const ctaSearch = buildMarketingSearch(chosenPlan, effectiveAttributionSource);
  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-rollout-markdown-panel`;
  const isCurrent = auth.isReadySignedIn && activePlan === chosenPlan;

  const primaryCtaLabelFor = (planId: PlanId) => {
    const spec = PLANS[planId];
    if (auth.isReadySignedIn && activePlan === planId) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${spec.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) return `Switch to ${spec.label} in Billing`;
    if (auth.isReadySignedIn) return `Activate ${spec.label} in Billing`;
    return `Start ${spec.label} — $${spec.priceMonthly}/mo`;
  };

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[18px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const secondaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full border border-black/15 bg-white px-[18px] py-[10px] text-center text-[13px] font-semibold leading-[18px] text-zinc-900 transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] sm:w-auto sm:text-[14px] dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const pillInactive =
    "border-black/10 bg-[#FCFCF9] text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";
  const pillActive =
    "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white";

  const effective = built.effectiveState;

  return (
    <section
      id="cli-builder"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[740px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <Terminal className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Interactive mc-agent CLI &amp; schedule builder</span>
          </p>
          <h2
            id={`${baseId}-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Build verified local crawler commands &amp; crawl schedules
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Zero-login command builder matched 1:1 to{" "}
            <code className="text-[12px]">apps/agent/src/main.rs</code> and{" "}
            <code className="text-[12px]">convex/schedules.ts</code>. Uses strictly RFC-2606 example
            origins and placeholder env references — run crawls on your hardware with{" "}
            <strong className="text-zinc-900 dark:text-white">$0 per-page fees</strong>.
          </p>
        </div>

        <div className="mt-[24px] space-y-[16px] rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* 1. Six 1-Click Scenario Presets */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <h3
                id={`${baseId}-presets-label`}
                className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
              >
                1. Quick presets
              </h3>
              <span className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                RFC-2606 examples only · zero live keys
              </span>
            </div>
            <div
              role="group"
              aria-labelledby={`${baseId}-presets-label`}
              className="mt-[8px] grid grid-cols-2 gap-[8px] lg:grid-cols-3"
            >
              {CLI_BUILDER_PRESETS.map((preset) => {
                const isSelected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectPreset(preset.id, preset.label)}
                    className={`flex min-h-[52px] min-w-0 flex-col items-start justify-center rounded-xl border px-[10px] py-[8px] text-left transition ${
                      isSelected ? pillActive : pillInactive
                    }`}
                  >
                    <span className="text-[12px] font-semibold leading-[17px] sm:text-[13px]">
                      {preset.label}
                    </span>
                    <span
                      className={`mt-[2px] font-mono text-[11px] leading-[15px] ${
                        isSelected
                          ? "text-zinc-200 dark:text-zinc-900"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {preset.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Full-Width Live Command Output + Runner Toggle + Copy Button (Mathematical 0.0px CLS) */}
          <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-col gap-[10px] sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="CLI invocation runner"
                className="grid grid-cols-2 gap-[6px] sm:inline-flex"
              >
                <button
                  type="button"
                  aria-pressed={effective.runner === "binary"}
                  onClick={() =>
                    updateCli({ runner: "binary" }, "Switched runner to installed mc-agent binary.")
                  }
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[14px] text-[12px] font-semibold leading-[16px] transition ${
                    effective.runner === "binary" ? pillActive : pillInactive
                  }`}
                >
                  mc-agent binary
                </button>
                <button
                  type="button"
                  aria-pressed={effective.runner === "cargo"}
                  onClick={() =>
                    updateCli(
                      { runner: "cargo" },
                      "Switched runner to cargo run from monorepo source.",
                    )
                  }
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[14px] text-[12px] font-semibold leading-[16px] transition ${
                    effective.runner === "cargo" ? pillActive : pillInactive
                  }`}
                >
                  cargo run (source)
                </button>
              </div>

              <div className="flex items-center justify-between gap-[10px] sm:justify-end">
                {/* Stacked copy status hint (0.0px CLS) */}
                <div className="grid min-w-0 grid-cols-1 text-right">
                  <span
                    aria-hidden={copyState !== "idle" ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400 ${
                      copyState === "idle"
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Ready to copy
                  </span>
                  <span
                    aria-hidden={copyState !== "copied" ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] font-semibold leading-[18px] text-emerald-700 dark:text-emerald-400 ${
                      copyState === "copied"
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Copied to clipboard
                  </span>
                  <span
                    aria-hidden={copyState !== "manual" ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] font-medium leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                      copyState === "manual"
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Select &amp; copy manually
                  </span>
                </div>

                {/* Fixed-width Copy Button with stacked label (0.0px jitter) */}
                <button
                  type="button"
                  aria-label={
                    copyState === "copied"
                      ? `Copied mc-agent ${effective.subcommand} command`
                      : `Copy mc-agent ${effective.subcommand} command`
                  }
                  onClick={() => void handleCopyCommand()}
                  className="inline-flex min-h-[44px] min-w-[144px] shrink-0 items-center justify-center rounded-full bg-zinc-900 px-[16px] text-[12px] font-semibold leading-[16px] text-white transition hover:bg-black focus-visible:outline-[#0284c7] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400"
                >
                  <span className="grid grid-cols-1 place-items-center">
                    <span
                      aria-hidden={copyState === "copied" ? "true" : undefined}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                        copyState === "copied"
                          ? "invisible pointer-events-none select-none"
                          : "visible"
                      }`}
                    >
                      <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      <span>Copy command</span>
                    </span>
                    <span
                      aria-hidden={copyState !== "copied" ? "true" : undefined}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-[6px] ${
                        copyState === "copied"
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      <Check
                        className="h-[14px] w-[14px] shrink-0 text-emerald-400 dark:text-emerald-700"
                        aria-hidden="true"
                      />
                      <span>Copied</span>
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Zero-CLS phantom-sized command preview box */}
            <div className="mt-[10px] grid min-w-0 grid-cols-1 rounded-xl bg-zinc-950 p-[12px] ring-1 ring-white/10">
              <pre
                aria-hidden="true"
                className="pointer-events-none col-start-1 row-start-1 min-w-0 select-none whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[12px] leading-[19px] text-transparent invisible"
              >
                <code>{CLI_BUILDER_PHANTOM_COMMAND}</code>
              </pre>
              <pre
                aria-label="Generated mc-agent command"
                className="col-start-1 row-start-1 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[12px] leading-[19px] text-zinc-100"
              >
                <code>{built.command}</code>
              </pre>
            </div>

            {/* Zero-CLS stacked behavior summary + security notice */}
            <div className="mt-[10px] space-y-[8px]">
              <div className="grid min-w-0 grid-cols-1">
                <p
                  aria-hidden="true"
                  className="pointer-events-none col-start-1 row-start-1 min-w-0 select-none [overflow-wrap:anywhere] text-[12px] leading-[18px] text-transparent invisible"
                >
                  {CLI_BUILDER_PHANTOM_BEHAVIOR_SUMMARY}
                </p>
                <p className="col-start-1 row-start-1 min-w-0 [overflow-wrap:anywhere] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                  {built.behaviorSummary}
                </p>
              </div>

              <div
                className={`grid min-w-0 grid-cols-1 rounded-xl border p-[10px] ${
                  effective.credentialMode === "cli_flags" &&
                  CLI_SUBCOMMAND_META[effective.subcommand].acceptsCredentials
                    ? "border-amber-400/70 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/30"
                    : "border-black/[0.06] bg-white dark:border-white/10 dark:bg-zinc-900"
                }`}
              >
                <p
                  aria-hidden="true"
                  className="pointer-events-none col-start-1 row-start-1 flex items-start gap-[8px] select-none text-[12px] leading-[18px] text-transparent invisible"
                >
                  <ShieldCheck className="mt-[2px] h-[15px] w-[15px] shrink-0" />
                  <span>{CLI_BUILDER_PHANTOM_SECURITY_NOTE}</span>
                </p>
                <p className="col-start-1 row-start-1 flex items-start gap-[8px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                  {effective.credentialMode === "cli_flags" &&
                  CLI_SUBCOMMAND_META[effective.subcommand].acceptsCredentials ? (
                    <ShieldAlert
                      className="mt-[2px] h-[15px] w-[15px] shrink-0 text-amber-700 dark:text-amber-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <ShieldCheck
                      className="mt-[2px] h-[15px] w-[15px] shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0">{built.securityNote}</span>
                </p>
              </div>
            </div>
          </div>

          {/* 3. Two-Column Builder Grid: Customize Subcommand & Flags | Recurring Schedule Builder */}
          <div className="grid min-w-0 grid-cols-1 gap-[16px] lg:grid-cols-2 lg:items-stretch">
            {/* Left column: WAI-ARIA Tablist + 5 Stacked Subcommand Panels (inert when inactive) */}
            <div className="flex min-w-0 flex-col justify-between gap-[12px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
              <div>
                <h3
                  id={`${baseId}-subcommands-label`}
                  className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
                >
                  2. Customize subcommand &amp; flags
                </h3>
                <div
                  role="tablist"
                  aria-labelledby={`${baseId}-subcommands-label`}
                  className="mt-[8px] grid grid-cols-3 gap-[6px] sm:grid-cols-5"
                >
                  {CLI_SUBCOMMANDS.map((sub, index) => {
                    const isActive = effective.subcommand === sub;
                    return (
                      <button
                        key={sub}
                        ref={(el) => {
                          tabRefs.current[sub] = el;
                        }}
                        id={`${baseId}-tab-${sub}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls={`${baseId}-panel-${sub}`}
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => handleSelectSubcommand(sub)}
                        onKeyDown={(e) => handleTabKeyDown(e, index)}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[8px] font-mono text-[12px] font-semibold leading-[16px] transition ${
                          isActive ? pillActive : pillInactive
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>

                {/* 5 Stacked Tabpanels in col-start-1 row-start-1 (mathematical 0.0px CLS + inert) */}
                <div className="mt-[12px] grid min-w-0 grid-cols-1">
                  {/* Panel: paths */}
                  <div
                    id={`${baseId}-panel-paths`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-paths`}
                    inert={effective.subcommand !== "paths"}
                    aria-hidden={effective.subcommand !== "paths" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[10px] ${
                      effective.subcommand === "paths"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <p className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                      Commands::Paths — zero CLI flags required
                    </p>
                    <ul className="space-y-[8px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                      {CLI_SUBCOMMAND_META.paths.operationalNotes.map((note) => (
                        <li key={note} className="flex items-start gap-[8px]">
                          <CheckCircle2
                            className="mt-[2px] h-[14px] w-[14px] shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{note}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="rounded-xl border border-black/[0.06] bg-white p-[10px] text-[12px] leading-[18px] text-zinc-600 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300">
                      <strong className="text-zinc-900 dark:text-white">Next step:</strong> After
                      running <code className="text-[11px]">mc-agent paths</code>, save your
                      Admin-issued <code className="text-[11px]">mc_agent_*</code> token inside{" "}
                      <code className="text-[11px]">0600 config.json</code>, then verify presence
                      with <code className="text-[11px]">heartbeat</code>.
                    </div>
                  </div>

                  {/* Panel: crawl */}
                  <div
                    id={`${baseId}-panel-crawl`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-crawl`}
                    inert={effective.subcommand !== "crawl"}
                    aria-hidden={effective.subcommand !== "crawl" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[12px] ${
                      effective.subcommand === "crawl"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <div>
                      <p
                        id={`${baseId}-crawl-origin-label`}
                        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                      >
                        RFC-2606 example <code className="text-[11px]">--origin</code>
                      </p>
                      <div
                        role="group"
                        aria-labelledby={`${baseId}-crawl-origin-label`}
                        className="mt-[6px] grid grid-cols-1 gap-[6px] sm:grid-cols-2"
                      >
                        {CLI_EXAMPLE_ORIGINS.map((origin) => (
                          <button
                            key={origin}
                            type="button"
                            aria-pressed={effective.origin === origin}
                            onClick={() =>
                              updateCli({ origin }, `Set crawl origin to ${origin}.`)
                            }
                            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[10px] font-mono text-[12px] font-semibold leading-[16px] transition ${
                              effective.origin === origin ? pillActive : pillInactive
                            }`}
                          >
                            {origin}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p
                        id={`${baseId}-crawl-mode-label`}
                        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                      >
                        CLI crawl mode (<code className="text-[11px]">--mode</code>)
                      </p>
                      <div
                        role="group"
                        aria-labelledby={`${baseId}-crawl-mode-label`}
                        className="mt-[6px] grid grid-cols-1 gap-[6px] sm:grid-cols-3"
                      >
                        {CLI_CRAWL_MODES.map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={effective.mode === mode}
                            onClick={() =>
                              updateCli(
                                { mode, cwv: mode === "rendered" ? effective.cwv : false },
                                `Set CLI crawl mode to ${mode}.`,
                              )
                            }
                            className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-[8px] py-[6px] text-center transition ${
                              effective.mode === mode ? pillActive : pillInactive
                            }`}
                          >
                            <span className="font-mono text-[12px] font-semibold leading-[16px]">
                              {CRAWL_MODE_LABELS[mode].title}
                            </span>
                            <span
                              className={`mt-[2px] text-[11px] leading-[14px] ${
                                effective.mode === mode
                                  ? "text-zinc-200 dark:text-zinc-900"
                                  : "text-zinc-600 dark:text-zinc-400"
                              }`}
                            >
                              {CRAWL_MODE_LABELS[mode].hint}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p
                        id={`${baseId}-crawl-max-pages-label`}
                        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                      >
                        Per-run cap (<code className="text-[11px]">--max-pages</code> · default 25)
                      </p>
                      <div
                        role="group"
                        aria-labelledby={`${baseId}-crawl-max-pages-label`}
                        className="mt-[6px] grid grid-cols-5 gap-[6px]"
                      >
                        {CLI_MAX_PAGES_PRESETS.map((pages) => (
                          <button
                            key={pages}
                            type="button"
                            aria-pressed={effective.maxPages === pages}
                            onClick={() =>
                              updateCli(
                                { maxPages: pages },
                                `Set crawl max pages to ${pages}.`,
                              )
                            }
                            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[6px] text-[12px] font-semibold leading-[16px] tabular-nums transition ${
                              effective.maxPages === pages ? pillActive : pillInactive
                            }`}
                          >
                            {pages}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                      <button
                        type="button"
                        aria-pressed={effective.ignoreRobots}
                        onClick={() =>
                          updateCli(
                            { ignoreRobots: !effective.ignoreRobots },
                            !effective.ignoreRobots
                              ? "Enabled logged --ignore-robots flag for authorized audits."
                              : "Disabled --ignore-robots; robots.txt will be respected.",
                          )
                        }
                        className={`flex min-h-[52px] items-start gap-[8px] rounded-xl border p-[10px] text-left transition ${
                          effective.ignoreRobots ? pillActive : pillInactive
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-[12px] font-semibold leading-[16px]">
                            --ignore-robots
                          </span>
                          <span
                            className={`mt-[2px] block text-[11px] leading-[15px] ${
                              effective.ignoreRobots
                                ? "text-zinc-200 dark:text-zinc-900"
                                : "text-zinc-600 dark:text-zinc-400"
                            }`}
                          >
                            Logged override (authorized sites)
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={effective.mode !== "rendered"}
                        aria-pressed={effective.mode === "cwv" || effective.cwv}
                        onClick={() =>
                          updateCli(
                            { cwv: !effective.cwv },
                            !effective.cwv
                              ? "Enabled --cwv Playwright pass on rendered mode."
                              : "Disabled extra --cwv pass.",
                          )
                        }
                        className={`flex min-h-[52px] items-start gap-[8px] rounded-xl border p-[10px] text-left transition ${
                          effective.mode !== "rendered"
                            ? "cursor-not-allowed border-black/[0.06] bg-zinc-100 text-zinc-500 dark:border-white/10 dark:bg-zinc-900/60 dark:text-zinc-400"
                            : effective.cwv
                              ? pillActive
                              : pillInactive
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-[12px] font-semibold leading-[16px]">
                            --cwv
                          </span>
                          <span
                            className={`mt-[2px] grid grid-cols-1 text-[11px] leading-[15px] ${
                              effective.mode === "rendered" && effective.cwv
                                ? "text-zinc-200 dark:text-zinc-900"
                                : "text-zinc-600 dark:text-zinc-400"
                            }`}
                          >
                            <span
                              aria-hidden={!built.cwvImplied ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                built.cwvImplied
                                  ? "visible"
                                  : "invisible pointer-events-none select-none"
                              }`}
                            >
                              Implied by --mode cwv
                            </span>
                            <span
                              aria-hidden={!built.cwvIgnoredInHttpOnly ? "true" : undefined}
                              className={`col-start-1 row-start-1 ${
                                built.cwvIgnoredInHttpOnly
                                  ? "visible"
                                  : "invisible pointer-events-none select-none"
                              }`}
                            >
                              N/A in http_only (forces Playwright)
                            </span>
                            <span
                              aria-hidden={
                                built.cwvImplied || built.cwvIgnoredInHttpOnly ? "true" : undefined
                              }
                              className={`col-start-1 row-start-1 ${
                                !built.cwvImplied && !built.cwvIgnoredInHttpOnly
                                  ? "visible"
                                  : "invisible pointer-events-none select-none"
                              }`}
                            >
                              Add Playwright CWV sampling
                            </span>
                          </span>
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Panel: poll */}
                  <div
                    id={`${baseId}-panel-poll`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-poll`}
                    inert={effective.subcommand !== "poll"}
                    aria-hidden={effective.subcommand !== "poll" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[12px] ${
                      effective.subcommand === "poll"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <p className="text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                      Requires <code className="text-[11px]">--convex-site</code> (or exported{" "}
                      <code className="text-[11px]">MC_CONVEX_SITE</code>) — unlike{" "}
                      <code className="text-[11px]">heartbeat</code>/
                      <code className="text-[11px]">daemon</code>,{" "}
                      <code className="text-[11px]">poll</code> does not fall back to{" "}
                      <code className="text-[11px]">config.json</code> for the Convex host.
                    </p>

                    <CredentialModeControls
                      baseId={`${baseId}-poll`}
                      credentialMode={effective.credentialMode}
                      includeAgencyId={effective.includeAgencyId}
                      pillActive={pillActive}
                      pillInactive={pillInactive}
                      onCredentialMode={(mode) =>
                        updateCli(
                          { credentialMode: mode },
                          `Set credential delivery mode to ${CREDENTIAL_MODE_LABELS[mode].title}.`,
                        )
                      }
                      onToggleAgencyId={() =>
                        updateCli(
                          { includeAgencyId: !effective.includeAgencyId },
                          !effective.includeAgencyId
                            ? "Added optional --agency-id flag."
                            : "Removed optional --agency-id flag.",
                        )
                      }
                    />

                    <div>
                      <p
                        id={`${baseId}-poll-max-pages-label`}
                        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                      >
                        Poll run cap (<code className="text-[11px]">--max-pages</code> · default 25)
                      </p>
                      <div
                        role="group"
                        aria-labelledby={`${baseId}-poll-max-pages-label`}
                        className="mt-[6px] grid grid-cols-5 gap-[6px]"
                      >
                        {CLI_MAX_PAGES_PRESETS.map((pages) => (
                          <button
                            key={pages}
                            type="button"
                            aria-pressed={effective.maxPages === pages}
                            onClick={() =>
                              updateCli({ maxPages: pages }, `Set poll max pages to ${pages}.`)
                            }
                            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[6px] text-[12px] font-semibold leading-[16px] tabular-nums transition ${
                              effective.maxPages === pages ? pillActive : pillInactive
                            }`}
                          >
                            {pages}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Panel: heartbeat */}
                  <div
                    id={`${baseId}-panel-heartbeat`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-heartbeat`}
                    inert={effective.subcommand !== "heartbeat"}
                    aria-hidden={effective.subcommand !== "heartbeat" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[12px] ${
                      effective.subcommand === "heartbeat"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <EndpointTargetControls
                      baseId={`${baseId}-hb`}
                      endpointTarget={effective.endpointTarget}
                      explicitConvexSite={effective.explicitConvexSite}
                      credentialMode={effective.credentialMode}
                      pillActive={pillActive}
                      pillInactive={pillInactive}
                      onSelectTarget={(target) =>
                        updateCli(
                          { endpointTarget: target },
                          target === "convex_site"
                            ? "Selected Convex agent endpoint (--convex-site)."
                            : "Selected local dev control-plane stub (--control-plane).",
                        )
                      }
                      onToggleExplicitConvexSite={() =>
                        updateCli(
                          { explicitConvexSite: !effective.explicitConvexSite },
                          !effective.explicitConvexSite
                            ? "Included explicit --convex-site flag."
                            : "Omitted --convex-site to read convex_site from 0600 config.json.",
                        )
                      }
                    />

                    <CredentialModeControls
                      baseId={`${baseId}-hb`}
                      credentialMode={effective.credentialMode}
                      includeAgencyId={effective.includeAgencyId}
                      pillActive={pillActive}
                      pillInactive={pillInactive}
                      onCredentialMode={(mode) =>
                        updateCli(
                          { credentialMode: mode },
                          `Set credential delivery mode to ${CREDENTIAL_MODE_LABELS[mode].title}.`,
                        )
                      }
                      onToggleAgencyId={() =>
                        updateCli(
                          { includeAgencyId: !effective.includeAgencyId },
                          !effective.includeAgencyId
                            ? "Added optional --agency-id flag."
                            : "Removed optional --agency-id flag.",
                        )
                      }
                    />

                    <p className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                      Refreshes <code className="text-[11px]">/app/audit</code> online badge (5-min
                      window) and recurring schedule eligibility (10-min window).
                    </p>
                  </div>

                  {/* Panel: daemon */}
                  <div
                    id={`${baseId}-panel-daemon`}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-daemon`}
                    inert={effective.subcommand !== "daemon"}
                    aria-hidden={effective.subcommand !== "daemon" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[12px] ${
                      effective.subcommand === "daemon"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <EndpointTargetControls
                      baseId={`${baseId}-daemon`}
                      endpointTarget={effective.endpointTarget}
                      explicitConvexSite={effective.explicitConvexSite}
                      credentialMode={effective.credentialMode}
                      pillActive={pillActive}
                      pillInactive={pillInactive}
                      onSelectTarget={(target) =>
                        updateCli(
                          { endpointTarget: target },
                          target === "convex_site"
                            ? "Selected Convex agent endpoint (--convex-site)."
                            : "Selected local dev control-plane stub (--control-plane).",
                        )
                      }
                      onToggleExplicitConvexSite={() =>
                        updateCli(
                          { explicitConvexSite: !effective.explicitConvexSite },
                          !effective.explicitConvexSite
                            ? "Included explicit --convex-site flag."
                            : "Omitted --convex-site to read convex_site from 0600 config.json.",
                        )
                      }
                    />

                    <CredentialModeControls
                      baseId={`${baseId}-daemon`}
                      credentialMode={effective.credentialMode}
                      includeAgencyId={effective.includeAgencyId}
                      pillActive={pillActive}
                      pillInactive={pillInactive}
                      onCredentialMode={(mode) =>
                        updateCli(
                          { credentialMode: mode },
                          `Set credential delivery mode to ${CREDENTIAL_MODE_LABELS[mode].title}.`,
                        )
                      }
                      onToggleAgencyId={() =>
                        updateCli(
                          { includeAgencyId: !effective.includeAgencyId },
                          !effective.includeAgencyId
                            ? "Added optional --agency-id flag."
                            : "Removed optional --agency-id flag.",
                        )
                      }
                    />

                    <p className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-400">
                      30-second loop: heartbeats Convex and spawns child{" "}
                      <code className="text-[11px]">poll --max-pages 25</code> with token passed via
                      environment variable (never argv). Installers live in{" "}
                      <code className="text-[11px]">apps/agent/install/</code>.
                    </p>
                  </div>
                </div>
              </div>

              {/* Zero-CLS env hint strip */}
              <div className="rounded-xl border border-black/[0.06] bg-white p-[10px] text-[12px] leading-[18px] text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300">
                <div className="grid min-w-0 grid-cols-1">
                  <p
                    aria-hidden="true"
                    className="pointer-events-none col-start-1 row-start-1 min-w-0 select-none text-transparent invisible"
                  >
                    <strong>Exported env vars read by clap:</strong>{" "}
                    <code className="text-[11px]">
                      MC_CONVEX_SITE, MC_AGENT_SECRET, MC_AGENCY_ID
                    </code>{" "}
                    (use your Admin-issued per-agency <code className="text-[11px]">mc_agent_*</code>{" "}
                    token, never a shared operator secret).
                  </p>
                  <p
                    aria-hidden={built.envHints.length === 0 ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 ${
                      built.envHints.length > 0
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <strong className="text-zinc-900 dark:text-white">
                      Exported env vars read by clap:
                    </strong>{" "}
                    <code className="text-[11px]">{built.envHints.join(", ")}</code> (use your
                    Admin-issued per-agency <code className="text-[11px]">mc_agent_*</code> token,
                    never a shared operator secret).
                  </p>
                  <p
                    aria-hidden={built.envHints.length > 0 ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 ${
                      built.envHints.length === 0
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <strong className="text-zinc-900 dark:text-white">
                      Zero per-page crawl metering:
                    </strong>{" "}
                    Every subcommand executes locally on agency hardware; replace{" "}
                    <code className="text-[11px]">{CLI_CONVEX_SITE_PLACEHOLDER}</code> with your
                    workspace host before running.
                  </p>
                </div>
              </div>
            </div>

            {/* Right column: Recurring Schedule Builder (grounded in convex/schedules.ts + convex/crons.ts) */}
            <div className="flex min-w-0 flex-col justify-between gap-[12px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
              <div className="space-y-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <h3
                    id={`${baseId}-schedule-label`}
                    className="inline-flex items-center gap-[6px] text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
                  >
                    <CalendarClock
                      className="h-[15px] w-[15px] shrink-0 text-sky-700 dark:text-sky-400"
                      aria-hidden="true"
                    />
                    <span>3. Recurring schedule planner (/app/audit)</span>
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                    $0 crawl fees
                  </span>
                </div>

                <p className="text-[12px] leading-[18px] text-zinc-600 dark:text-zinc-300">
                  Preview how <code className="text-[11px]">convex/schedules.ts</code> (1–720h
                  intervals) queues recurring crawls whenever your paired{" "}
                  <code className="text-[11px]">mc-agent daemon</code> is online.
                </p>

                <div>
                  <p
                    id={`${baseId}-schedule-interval-label`}
                    className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                  >
                    Schedule interval (<code className="text-[11px]">intervalHours</code> · 1–720h)
                  </p>
                  <div
                    role="group"
                    aria-labelledby={`${baseId}-schedule-interval-label`}
                    className="mt-[6px] grid grid-cols-2 gap-[6px]"
                  >
                    {SCHEDULE_INTERVAL_PRESETS.map((hours) => (
                      <button
                        key={hours}
                        type="button"
                        aria-pressed={schedule.intervalHours === hours}
                        onClick={() => {
                          setScheduleState((prev) => ({ ...prev, intervalHours: hours }));
                          setLiveStatus(
                            `Set recurring crawl cadence to ${SCHEDULE_PRESET_LABELS[hours]}.`,
                          );
                        }}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[10px] text-[12px] font-semibold leading-[16px] tabular-nums transition ${
                          schedule.intervalHours === hours ? pillActive : pillInactive
                        }`}
                      >
                        {SCHEDULE_PRESET_LABELS[hours]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p
                    id={`${baseId}-schedule-mode-label`}
                    className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                  >
                    Scheduled crawl mode
                  </p>
                  <div
                    role="group"
                    aria-labelledby={`${baseId}-schedule-mode-label`}
                    className="mt-[6px] grid grid-cols-3 gap-[6px]"
                  >
                    {CLI_CRAWL_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={schedule.mode === mode}
                        onClick={() => {
                          setScheduleState((prev) => ({ ...prev, mode }));
                          setLiveStatus(`Set scheduled crawl mode to ${mode}.`);
                        }}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-[8px] font-mono text-[12px] font-semibold leading-[16px] transition ${
                          schedule.mode === mode ? pillActive : pillInactive
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={schedule.ignoreRobots}
                    onClick={() => {
                      const next = !schedule.ignoreRobots;
                      setScheduleState((prev) => ({ ...prev, ignoreRobots: next }));
                      setLiveStatus(
                        next
                          ? "Enabled logged robots override on scheduled crawls."
                          : "Scheduled crawls will respect robots.txt.",
                      );
                    }}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-[10px] py-[8px] text-left transition ${
                      schedule.ignoreRobots ? pillActive : pillInactive
                    }`}
                  >
                    <span className="text-[12px] font-semibold leading-[16px]">
                      ignoreRobots: {schedule.ignoreRobots ? "true" : "false"}
                    </span>
                    <span
                      className={`mt-[2px] text-[11px] leading-[15px] ${
                        schedule.ignoreRobots
                          ? "text-zinc-200 dark:text-zinc-900"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      Authorized first-party audits only
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={schedule.enabled}
                    onClick={() => {
                      const next = !schedule.enabled;
                      setScheduleState((prev) => ({ ...prev, enabled: next }));
                      setLiveStatus(next ? "Enabled recurring schedule." : "Paused recurring schedule.");
                    }}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-[10px] py-[8px] text-left transition ${
                      schedule.enabled ? pillActive : pillInactive
                    }`}
                  >
                    <span className="text-[12px] font-semibold leading-[16px]">
                      enabled: {schedule.enabled ? "true" : "false"}
                    </span>
                    <span
                      className={`mt-[2px] text-[11px] leading-[15px] ${
                        schedule.enabled
                          ? "text-zinc-200 dark:text-zinc-900"
                          : "text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      Pause or resume anytime
                    </span>
                  </button>
                </div>
              </div>

              {/* Zero-CLS Schedule Summary Card */}
              <div className="rounded-xl border border-black/[0.08] bg-white p-[12px] dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.16em] text-zinc-600 dark:text-zinc-400">
                    Schedule runtime summary
                  </p>
                  <span className="font-mono text-[12px] font-bold leading-[16px] tabular-nums text-sky-800 dark:text-sky-300">
                    {schedule.runsPer30Days} runs / 30d · ${schedule.crawlFeeMonthlyUsd}
                  </span>
                </div>

                <div className="mt-[8px] grid min-w-0 grid-cols-1">
                  <p
                    aria-hidden="true"
                    className="pointer-events-none col-start-1 row-start-1 select-none text-[12px] leading-[18px] text-transparent invisible"
                  >
                    <strong>Every 720 hours (30-day cycle)</strong> in{" "}
                    <code className="text-[11px]">http_only</code> mode. Cron checks every{" "}
                    {schedule.tickIntervalMinutes} min (up to {schedule.maxDuePerTick} due
                    schedules/tick); daemon executes with fixed{" "}
                    <code className="text-[11px]">--max-pages {schedule.daemonMaxPages}</code>.
                  </p>
                  <p
                    aria-hidden={!schedule.enabled ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                      schedule.enabled
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <strong className="text-zinc-900 dark:text-white">
                      {schedule.cadenceLabel}
                    </strong>{" "}
                    in <code className="text-[11px]">{schedule.mode}</code> mode. Cron checks every{" "}
                    {schedule.tickIntervalMinutes} min (up to {schedule.maxDuePerTick} due
                    schedules/tick); daemon executes with fixed{" "}
                    <code className="text-[11px]">--max-pages {schedule.daemonMaxPages}</code>.
                  </p>
                  <p
                    aria-hidden={schedule.enabled ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300 ${
                      !schedule.enabled
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <strong className="text-zinc-900 dark:text-white">Schedule paused:</strong>{" "}
                    <code className="text-[11px]">tickDue</code> skips disabled schedules so zero
                    runs queue until re-enabled in <code className="text-[11px]">/app/audit</code>.
                  </p>
                </div>

                <div className="mt-[8px] grid min-w-0 grid-cols-1 border-t border-black/[0.06] pt-[8px] dark:border-white/10">
                  <p
                    aria-hidden={schedule.ignoreRobots ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                      !schedule.ignoreRobots
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    robots.txt respected · queues only if daemon heartbeated within{" "}
                    {schedule.heartbeatRequirementMinutes} min (else defers{" "}
                    {schedule.offlineDeferHours}h — never piles up duplicate runs).
                  </p>
                  <p
                    aria-hidden={!schedule.ignoreRobots ? "true" : undefined}
                    className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-amber-800 dark:text-amber-300 ${
                      schedule.ignoreRobots
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    Authorized robots.txt override logged per run · queues only if daemon
                    heartbeated within {schedule.heartbeatRequirementMinutes} min (else defers{" "}
                    {schedule.offlineDeferHours}h).
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4. Plan-Attributed Conversion Bar Highlighting $0 Per-Page Crawl Fees */}
          <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-col gap-[12px] lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-[6px]">
                <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-emerald-700 dark:text-emerald-400">
                  $0 per-page crawl fees · unlimited $0 Client Portal users
                </p>
                <div className="grid min-w-0 grid-cols-1">
                  {CLI_PLAN_OPTIONS.map((plan) => {
                    const isSelected = chosenPlan === plan.id;
                    return (
                      <p
                        key={plan.id}
                        aria-hidden={!isSelected ? "true" : undefined}
                        className={`col-start-1 row-start-1 text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white ${
                          isSelected
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        {plan.label}: ${plan.priceMonthly}/mo for up to {plan.seats} Clerk-synced
                        agency staff seats — local Rust mc-agent &amp; every module included.
                      </p>
                    );
                  })}
                </div>
                <div
                  role="group"
                  aria-label="Select Mission Control OS plan tier"
                  className="grid grid-cols-1 gap-[6px] pt-[2px] sm:grid-cols-3"
                >
                  {CLI_PLAN_OPTIONS.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      aria-pressed={chosenPlan === plan.id}
                      onClick={() => handleSelectPlan(plan.id)}
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold leading-[16px] tabular-nums transition ${
                        chosenPlan === plan.id ? pillActive : pillInactive
                      }`}
                    >
                      {plan.label} · ${plan.priceMonthly}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex w-full shrink-0 flex-col gap-[8px] sm:w-auto sm:flex-row sm:items-center">
                {auth.needsAgencySetup ? (
                  <Link to="/select-agency" search={ctaSearch} className={primaryCtaClass}>
                    <span className="grid grid-cols-1 place-items-center">
                      {CLI_PLAN_OPTIONS.map((plan) => (
                        <span
                          key={plan.id}
                          aria-hidden={chosenPlan !== plan.id ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            chosenPlan === plan.id
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          {primaryCtaLabelFor(plan.id)}
                        </span>
                      ))}
                    </span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                    <span className="grid grid-cols-1 place-items-center">
                      {CLI_PLAN_OPTIONS.map((plan) => (
                        <span
                          key={plan.id}
                          aria-hidden={chosenPlan !== plan.id ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            chosenPlan === plan.id
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          {primaryCtaLabelFor(plan.id)}
                        </span>
                      ))}
                    </span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                    <span className="grid grid-cols-1 place-items-center">
                      {CLI_PLAN_OPTIONS.map((plan) => (
                        <span
                          key={plan.id}
                          aria-hidden={chosenPlan !== plan.id ? "true" : undefined}
                          className={`col-start-1 row-start-1 ${
                            chosenPlan === plan.id
                              ? "visible"
                              : "invisible pointer-events-none select-none"
                          }`}
                        >
                          {primaryCtaLabelFor(plan.id)}
                        </span>
                      ))}
                    </span>
                    <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                  </Link>
                )}

                <Link to="/pricing" search={ctaSearch} className={secondaryCtaClass}>
                  <span className="grid grid-cols-1 place-items-center">
                    {CLI_PLAN_OPTIONS.map((plan) => (
                      <span
                        key={plan.id}
                        aria-hidden={chosenPlan !== plan.id ? "true" : undefined}
                        className={`col-start-1 row-start-1 ${
                          chosenPlan === plan.id
                            ? "visible"
                            : "invisible pointer-events-none select-none"
                        }`}
                      >
                        {isCurrent ? "View plans" : `Compare ${plan.label}`}
                      </span>
                    ))}
                  </span>
                  <ArrowRight className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
          {/* 5. Pure-Client Shareable CLI Plan Link & Partner/DevOps Rollout Plan Markdown Export */}
          <div className="space-y-[10px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] sm:p-[16px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <p className="text-[12px] font-semibold leading-[16px] text-zinc-900 dark:text-zinc-100">
                Share CLI &amp; schedule rollout plan
              </p>
              <div className="grid min-w-0 grid-cols-1 text-left sm:text-right">
                <span
                  aria-hidden={statusHeader !== "idle" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400 ${
                    statusHeader === "idle"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Link or Markdown for Slack, Notion, or DevOps
                </span>
                <span
                  aria-hidden={statusHeader !== "copied_link" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                    statusHeader === "copied_link"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Copied CLI plan link
                </span>
                <span
                  aria-hidden={statusHeader !== "copied_markdown" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                    statusHeader === "copied_markdown"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Copied Markdown to clipboard
                </span>
                <span
                  aria-hidden={statusHeader !== "manual_link" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                    statusHeader === "manual_link"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Select &amp; copy link below
                </span>
                <span
                  aria-hidden={statusHeader !== "manual_markdown" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] font-medium leading-[16px] text-zinc-700 dark:text-zinc-300 ${
                    statusHeader === "manual_markdown"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Select &amp; copy below
                </span>
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-[8px] sm:grid-cols-3">
              <button
                ref={copyLinkButtonRef}
                type="button"
                aria-expanded={linkFallbackOpen}
                aria-controls={shareLinkPanelId}
                aria-label={
                  linkCopyState === "copied"
                    ? "Copied CLI plan link to clipboard"
                    : "Copy CLI plan link"
                }
                onClick={() => void handleCopyCliPlanLink()}
                className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
              >
                <span className="grid grid-cols-1 place-items-center">
                  <span
                    aria-hidden={linkCopyState === "copied" ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                      linkCopyState === "copied"
                        ? "invisible pointer-events-none select-none"
                        : "visible"
                    }`}
                  >
                    <Link2 className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Copy CLI plan link</span>
                  </span>
                  <span
                    aria-hidden={linkCopyState !== "copied" ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                      linkCopyState === "copied"
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Copied CLI plan link</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                aria-label={
                  markdownCopyState === "copied"
                    ? "Copied plan — mc-agent CLI and schedule rollout Markdown"
                    : "Copy rollout plan — mc-agent CLI and schedule Markdown"
                }
                onClick={() => void handleCopyRolloutPlan()}
                className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
              >
                <span className="grid grid-cols-1 place-items-center">
                  <span
                    aria-hidden={markdownCopyState === "copied" ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                      markdownCopyState === "copied"
                        ? "invisible pointer-events-none select-none"
                        : "visible"
                    }`}
                  >
                    <Copy className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Copy rollout plan</span>
                  </span>
                  <span
                    aria-hidden={markdownCopyState !== "copied" ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] text-emerald-700 dark:text-emerald-400 ${
                      markdownCopyState === "copied"
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <Check className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Copied plan</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                aria-expanded={previewOpen}
                aria-controls={markdownPanelId}
                onClick={() => setPreviewOpen((prev) => !prev)}
                className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-800 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
              >
                <span className="grid grid-cols-1 place-items-center">
                  <span
                    aria-hidden={previewOpen ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                      previewOpen
                        ? "invisible pointer-events-none select-none"
                        : "visible"
                    }`}
                  >
                    <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Preview Markdown</span>
                  </span>
                  <span
                    aria-hidden={!previewOpen ? "true" : undefined}
                    className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-[6px] ${
                      previewOpen
                        ? "visible"
                        : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <FileText className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                    <span>Hide Markdown</span>
                  </span>
                </span>
              </button>
            </div>

            <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
              Plan links share only allowlisted crawl mode, schedule interval, and max-pages cap —
              zero custom domains, paths, tokens, or PII.
            </p>

            {/* Tier-3 clipboard-denied canonical share-URL fallback (rendered below entire button grid) */}
            <div
              id={shareLinkPanelId}
              ref={linkFallbackContainerRef}
              hidden={!linkFallbackOpen}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  dismissLinkFallback(true);
                }
              }}
              onBlur={(e) => {
                if (
                  !e.relatedTarget ||
                  linkFallbackContainerRef.current?.contains(e.relatedTarget as Node)
                ) {
                  return;
                }
                dismissLinkFallback(false);
              }}
              className={linkFallbackOpen ? "mt-[10px] min-w-0 space-y-[6px]" : "hidden"}
            >
              <div className="flex min-w-0 flex-col gap-[6px] sm:flex-row sm:items-center">
                <input
                  ref={linkInputRef}
                  type="text"
                  readOnly
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Shareable CLI plan URL — press Command+C or Control+C to copy, Escape to hide"
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                  className="scroll-mt-28 lg:scroll-mt-20 block min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-zinc-500 bg-white px-[10px] py-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
                />
                <button
                  type="button"
                  onClick={() => dismissLinkFallback(true)}
                  className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-[4px] rounded-xl border border-zinc-500 bg-white px-[12px] py-[10px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] sm:w-auto dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
                >
                  <X className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                  <span>Hide link</span>
                </button>
              </div>
              <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical CLI plan URL, or
                press Esc to hide.
              </p>
            </div>

            <div
              id={markdownPanelId}
              hidden={!previewOpen}
              className={previewOpen ? "mt-[10px]" : "hidden"}
            >
              <textarea
                ref={markdownTextareaRef}
                readOnly
                rows={12}
                autoComplete="off"
                spellCheck={false}
                aria-label="Partner-ready mc-agent CLI and recurring crawl rollout plan Markdown"
                value={rolloutMarkdown}
                onFocus={(e) => e.currentTarget.select()}
                className="scroll-mt-28 lg:scroll-mt-20 block w-full min-w-0 resize-y rounded-xl border border-zinc-500 bg-white p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
              />
              <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                Pure-client rollout brief matched 1:1 to apps/agent/src/main.rs and
                convex/schedules.ts — zero network requests, zero live credentials or PII.
              </p>
            </div>
          </div>
        </div>

        {/* Dedicated polite status regions — CLI controls & rollout plan export never collide */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveStatus}
        </p>
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {exportAnnouncement}
        </p>
      </div>
    </section>
  );
}

function EndpointTargetControls({
  baseId,
  endpointTarget,
  explicitConvexSite,
  credentialMode,
  pillActive,
  pillInactive,
  onSelectTarget,
  onToggleExplicitConvexSite,
}: {
  baseId: string;
  endpointTarget: "convex_site" | "control_plane";
  explicitConvexSite: boolean;
  credentialMode: CliCredentialMode;
  pillActive: string;
  pillInactive: string;
  onSelectTarget: (target: "convex_site" | "control_plane") => void;
  onToggleExplicitConvexSite: () => void;
}) {
  const effectiveExplicit =
    endpointTarget === "convex_site" &&
    credentialMode !== "env_vars" &&
    (explicitConvexSite || credentialMode === "cli_flags");
  const isStub = endpointTarget === "control_plane";
  const isEnv = !isStub && credentialMode === "env_vars";
  const isExplicitCli = !isStub && !isEnv && effectiveExplicit;
  const isConfigFile = !isStub && !isEnv && !effectiveExplicit;

  return (
    <div className="space-y-[8px]">
      <p
        id={`${baseId}-endpoint-label`}
        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
      >
        Endpoint target
      </p>
      <div
        role="group"
        aria-labelledby={`${baseId}-endpoint-label`}
        className="grid grid-cols-1 gap-[6px] sm:grid-cols-2"
      >
        <button
          type="button"
          aria-pressed={endpointTarget === "convex_site"}
          onClick={() => onSelectTarget("convex_site")}
          className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-[10px] py-[6px] text-left transition ${
            endpointTarget === "convex_site" ? pillActive : pillInactive
          }`}
        >
          <span className="font-mono text-[12px] font-semibold leading-[16px]">--convex-site</span>
          <span
            className={`mt-[2px] text-[11px] leading-[15px] ${
              endpointTarget === "convex_site"
                ? "text-zinc-200 dark:text-zinc-900"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            Production Convex agent routes
          </span>
        </button>

        <button
          type="button"
          aria-pressed={endpointTarget === "control_plane"}
          onClick={() => onSelectTarget("control_plane")}
          className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-[10px] py-[6px] text-left transition ${
            endpointTarget === "control_plane" ? pillActive : pillInactive
          }`}
        >
          <span className="font-mono text-[12px] font-semibold leading-[16px]">
            --control-plane
          </span>
          <span
            className={`mt-[2px] text-[11px] leading-[15px] ${
              endpointTarget === "control_plane"
                ? "text-zinc-200 dark:text-zinc-900"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            Local dev stub only (501 in prod)
          </span>
        </button>
      </div>

      <button
        type="button"
        disabled={endpointTarget !== "convex_site" || credentialMode !== "config_json"}
        aria-pressed={effectiveExplicit}
        onClick={onToggleExplicitConvexSite}
        className={`flex min-h-[44px] w-full items-center justify-between gap-[8px] rounded-xl border px-[10px] py-[6px] text-left text-[12px] leading-[16px] transition ${
          endpointTarget !== "convex_site" || credentialMode !== "config_json"
            ? "cursor-not-allowed border-black/[0.06] bg-zinc-100 text-zinc-500 dark:border-white/10 dark:bg-zinc-900/60 dark:text-zinc-400"
            : effectiveExplicit
              ? pillActive
              : pillInactive
        }`}
      >
        <span className="grid min-w-0 flex-1 grid-cols-1 font-semibold">
          <span
            aria-hidden={!isStub ? "true" : undefined}
            className={`col-start-1 row-start-1 min-w-0 [overflow-wrap:anywhere] ${
              isStub ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Placeholder: {CLI_CONTROL_PLANE_PLACEHOLDER}
          </span>
          <span
            aria-hidden={!isEnv ? "true" : undefined}
            className={`col-start-1 row-start-1 min-w-0 ${
              isEnv ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Read MC_CONVEX_SITE from exported env
          </span>
          <span
            aria-hidden={!isExplicitCli ? "true" : undefined}
            className={`col-start-1 row-start-1 min-w-0 ${
              isExplicitCli ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Pass --convex-site explicitly
          </span>
          <span
            aria-hidden={!isConfigFile ? "true" : undefined}
            className={`col-start-1 row-start-1 min-w-0 ${
              isConfigFile ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            Read convex_site from 0600 config.json
          </span>
        </span>
        <span className="grid shrink-0 grid-cols-1 text-right font-mono text-[11px]">
          <span
            aria-hidden={!isStub ? "true" : undefined}
            className={`col-start-1 row-start-1 ${
              isStub ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            stub
          </span>
          <span
            aria-hidden={!isEnv ? "true" : undefined}
            className={`col-start-1 row-start-1 ${
              isEnv ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            env
          </span>
          <span
            aria-hidden={!isExplicitCli ? "true" : undefined}
            className={`col-start-1 row-start-1 ${
              isExplicitCli ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            CLI
          </span>
          <span
            aria-hidden={!isConfigFile ? "true" : undefined}
            className={`col-start-1 row-start-1 ${
              isConfigFile ? "visible" : "invisible pointer-events-none select-none"
            }`}
          >
            config
          </span>
        </span>
      </button>
    </div>
  );
}

function CredentialModeControls({
  baseId,
  credentialMode,
  includeAgencyId,
  pillActive,
  pillInactive,
  onCredentialMode,
  onToggleAgencyId,
}: {
  baseId: string;
  credentialMode: CliCredentialMode;
  includeAgencyId: boolean;
  pillActive: string;
  pillInactive: string;
  onCredentialMode: (mode: CliCredentialMode) => void;
  onToggleAgencyId: () => void;
}) {
  return (
    <div className="space-y-[8px]">
      <p
        id={`${baseId}-cred-label`}
        className="text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
      >
        Per-agency token delivery (<code className="text-[11px]">mc_agent_*</code>)
      </p>
      <div
        role="group"
        aria-labelledby={`${baseId}-cred-label`}
        className="grid grid-cols-1 gap-[6px] sm:grid-cols-3"
      >
        {CLI_CREDENTIAL_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={credentialMode === mode}
            onClick={() => onCredentialMode(mode)}
            className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-[8px] py-[6px] text-center transition ${
              credentialMode === mode ? pillActive : pillInactive
            }`}
          >
            <span className="text-[12px] font-semibold leading-[16px]">
              {CREDENTIAL_MODE_LABELS[mode].title}
            </span>
            <span
              className={`mt-[2px] text-[11px] leading-[14px] ${
                credentialMode === mode
                  ? "text-zinc-200 dark:text-zinc-900"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              {CREDENTIAL_MODE_LABELS[mode].badge}
            </span>
          </button>
        ))}
      </div>

      <button
        type="button"
        aria-pressed={includeAgencyId}
        onClick={onToggleAgencyId}
        className={`flex min-h-[44px] w-full items-center justify-between gap-[8px] rounded-xl border px-[10px] py-[6px] text-left text-[12px] leading-[16px] transition ${
          includeAgencyId ? pillActive : pillInactive
        }`}
      >
        <span className="min-w-0 font-semibold">
          Optional <code className="text-[11px]">--agency-id</code> (token already binds agency;
          mismatches 403)
        </span>
        <span className="shrink-0 font-mono text-[11px]">{includeAgencyId ? "ON" : "OFF"}</span>
      </button>
    </div>
  );
}
