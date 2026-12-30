import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  Link2,
  Lock,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
  X,
  XCircle,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import {
  resolveWidgetAttributionSource,
  type PlanAttributionSource,
} from "@/lib/plan-intent";
import {
  AGENCY_ID_BINDING_PRESETS,
  AUX_VERIFIER_MODES,
  buildSecurityInspectorBridgeSearches,
  buildSecurityInspectorShareUrl,
  formatSecurityInspectorMarkdown,
  getWebhookSsrfPreset,
  IDEMPOTENCY_PRESETS,
  INSPECTOR_ALLOWED_ORIGINS,
  inspectOperatorAgencyIdBinding,
  inspectOutboundWebhook,
  inspectResendFrom,
  inspectSameOriginRedirect,
  inspectWebhookIdempotency,
  MAX_INSPECTOR_INPUT_LEN,
  normalizeSecurityActorQuery,
  normalizeSecurityAuxQuery,
  normalizeSecurityPresetQuery,
  normalizeSecuritySeatsQuery,
  normalizeSecurityTabQuery,
  PLAN_ORDER,
  PLANS,
  RESEND_FROM_PRESETS,
  resolveInitialSecurityInspectorTab,
  resolveSecurityInspectorPlan,
  SAME_ORIGIN_PRESETS,
  TENANT_ACTOR_PROFILES,
  WEBHOOK_SSRF_PRESETS,
  type AgencyIdBindingPresetId,
  type AuxVerifierMode,
  type IdempotencyPresetId,
  type PlanId,
  type ResendFromPresetId,
  type SameOriginPresetId,
  type SecurityInspectorTabId,
  type TenantActorId,
  type WebhookSsrfPresetId,
} from "@/lib/security-inspector";

type ExportCopyState = "idle" | "copied" | "manual";
type ExportStatusHeader =
  | "idle"
  | "copied_link"
  | "copied_markdown"
  | "manual_link"
  | "manual_markdown";

const INSPECTOR_TABS: ReadonlyArray<{
  readonly id: SecurityInspectorTabId;
  readonly label: string;
}> = [
  { id: "ssrf_guard", label: "Outbound Webhook SSRF & Origin Guard" },
  { id: "tenant_scope", label: "Multi-Tenant Workspace & Role Scope" },
];

const AUX_VERIFIER_LABELS: Record<AuxVerifierMode, string> = {
  same_origin: "Same-Origin Redirect",
  idempotency: "Idempotency Key",
  resend_from: "Resend From Header",
};

const DEFAULT_WEBHOOK_URL = WEBHOOK_SSRF_PRESETS[0]!.url;

/**
 * Pure-client, zero-login, zero-network Interactive Tenant-Isolation & Outbound Webhook SSRF
 * Inspector (`#security-inspector`) mounted on `/security`.
 *
 * Strictly 1:1 parity-tested against `apps/web/convex/lib/security.ts` with ZERO outbound
 * network requests, React text-node rendering only, and closed-allowlist synthetic scenario
 * deep-linking (browser-typed inputs NEVER enter URLs, share links, storage, or Markdown).
 */
export function SecurityInspectorWidget({
  auth,
  initialPlan = null,
  initialTab = null,
  initialPreset = null,
  initialActor = null,
  initialAux = null,
  controlledPlan = null,
  seats = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "security_inspector",
  incomingAttributionSource = null,
  genericHubSource = null,
  onPlanChange,
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  initialTab?: SecurityInspectorTabId | null;
  initialPreset?: WebhookSsrfPresetId | null;
  initialActor?: TenantActorId | null;
  initialAux?: AuxVerifierMode | null;
  controlledPlan?: PlanId | null;
  seats?: number | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  incomingAttributionSource?: PlanAttributionSource | null;
  genericHubSource?: PlanAttributionSource | null;
  onPlanChange?: (plan: PlanId) => void;
  className?: string;
}) {
  const baseId = useId();
  const safeInitialTab = normalizeSecurityTabQuery(initialTab);
  const safeInitialPreset = normalizeSecurityPresetQuery(initialPreset);
  const safeInitialActor = normalizeSecurityActorQuery(initialActor);
  const safeInitialAux = normalizeSecurityAuxQuery(initialAux);
  const safeSeats = normalizeSecuritySeatsQuery(seats);
  const initialWebhookPreset =
    (safeInitialPreset ? getWebhookSsrfPreset(safeInitialPreset) : null) ?? WEBHOOK_SSRF_PRESETS[0]!;
  const resolvedInitialTab = resolveInitialSecurityInspectorTab({
    tab: safeInitialTab,
    preset: safeInitialPreset,
    actor: safeInitialActor,
    aux: safeInitialAux,
  });
  const urlScenarioKey = `${safeInitialTab ?? ""}|${safeInitialPreset ?? ""}|${safeInitialActor ?? ""}|${safeInitialAux ?? ""}|${safeSeats ?? ""}`;

  const [activeTab, setActiveTab] = useState<SecurityInspectorTabId>(resolvedInitialTab);

  // Tab 1 state (browser-typed text stays strictly in memory; never enters URLs/storage/exports)
  const [webhookUrlInput, setWebhookUrlInput] = useState<string>(initialWebhookPreset.url);
  const [lastWebhookPresetId, setLastWebhookPresetId] = useState<WebhookSsrfPresetId>(
    initialWebhookPreset.id,
  );
  const [auxMode, setAuxMode] = useState<AuxVerifierMode>(safeInitialAux ?? "same_origin");
  const [sameOriginInput, setSameOriginInput] = useState<string>(SAME_ORIGIN_PRESETS[0]!.value);
  const [lastSameOriginPresetId, setLastSameOriginPresetId] = useState<SameOriginPresetId>(
    SAME_ORIGIN_PRESETS[0]!.id,
  );
  const [idempotencyInput, setIdempotencyInput] = useState<string>(IDEMPOTENCY_PRESETS[0]!.value);
  const [lastIdempotencyPresetId, setLastIdempotencyPresetId] = useState<IdempotencyPresetId>(
    IDEMPOTENCY_PRESETS[0]!.id,
  );
  const [resendFromInput, setResendFromInput] = useState<string>(RESEND_FROM_PRESETS[0]!.value);
  const [lastResendFromPresetId, setLastResendFromPresetId] = useState<ResendFromPresetId>(
    RESEND_FROM_PRESETS[0]!.id,
  );

  // Tab 2 state (synthetic RFC-2606 actors + Path 2 operator extractValidatedAgencyId tester)
  const [selectedActorId, setSelectedActorId] = useState<TenantActorId>(
    safeInitialActor ?? "agency_admin",
  );
  const [agencyHeaderInput, setAgencyHeaderInput] = useState<string>(
    AGENCY_ID_BINDING_PRESETS[0]!.headerVal,
  );
  const [agencyBodyInput, setAgencyBodyInput] = useState<string>(
    AGENCY_ID_BINDING_PRESETS[0]!.bodyVal,
  );
  const [lastAgencyBindingPresetId, setLastAgencyBindingPresetId] =
    useState<AgencyIdBindingPresetId>(AGENCY_ID_BINDING_PRESETS[0]!.id);

  // Bottom plan selector + pure-client Markdown & share-link export state
  const [uncontrolledPlan, setUncontrolledPlan] = useState<PlanId>(() =>
    resolveSecurityInspectorPlan(initialPlan),
  );
  const [announcement, setAnnouncement] = useState<string>("");
  const [markdownCopyState, setMarkdownCopyState] = useState<ExportCopyState>("idle");
  const [linkCopyState, setLinkCopyState] = useState<ExportCopyState>("idle");
  const [statusHeader, setStatusHeader] = useState<ExportStatusHeader>("idle");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [linkFallbackOpen, setLinkFallbackOpen] = useState<boolean>(false);
  const [manualFocusTick, setManualFocusTick] = useState<number>(0);
  const [linkManualFocusTick, setLinkManualFocusTick] = useState<number>(0);
  const [exportAnnouncement, setExportAnnouncement] = useState<string>("");

  const tabRefs = useRef<Record<SecurityInspectorTabId, HTMLButtonElement | null>>({
    ssrf_guard: null,
    tenant_scope: null,
  });
  const prevUrlScenarioKeyRef = useRef<string>(urlScenarioKey);
  const prevInitialPlanRef = useRef<PlanId | null>(initialPlan);
  const interactedRef = useRef<boolean>(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);
  const markdownCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linkCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingManualFocusRef = useRef<boolean>(false);
  const linkPendingFocusRef = useRef<boolean>(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkFallbackContainerRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);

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
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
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

  // Sync URL scenario params on SPA / Back-Forward navigation silently (overwriting stale custom inputs)
  useEffect(() => {
    if (urlScenarioKey !== prevUrlScenarioKeyRef.current) {
      prevUrlScenarioKeyRef.current = urlScenarioKey;
      interactedRef.current = false;
      pendingManualFocusRef.current = false;
      linkPendingFocusRef.current = false;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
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
      setMarkdownCopyState("idle");
      setLinkCopyState("idle");
      setLinkFallbackOpen(false);
      setStatusHeader("idle");
      setExportAnnouncement("");
      setActiveTab(resolvedInitialTab);
      setWebhookUrlInput(initialWebhookPreset.url);
      setLastWebhookPresetId(initialWebhookPreset.id);
      setAuxMode(safeInitialAux ?? "same_origin");
      setSameOriginInput(SAME_ORIGIN_PRESETS[0]!.value);
      setLastSameOriginPresetId(SAME_ORIGIN_PRESETS[0]!.id);
      setIdempotencyInput(IDEMPOTENCY_PRESETS[0]!.value);
      setLastIdempotencyPresetId(IDEMPOTENCY_PRESETS[0]!.id);
      setResendFromInput(RESEND_FROM_PRESETS[0]!.value);
      setLastResendFromPresetId(RESEND_FROM_PRESETS[0]!.id);
      setSelectedActorId(safeInitialActor ?? "agency_admin");
      setAgencyHeaderInput(AGENCY_ID_BINDING_PRESETS[0]!.headerVal);
      setAgencyBodyInput(AGENCY_ID_BINDING_PRESETS[0]!.bodyVal);
      setLastAgencyBindingPresetId(AGENCY_ID_BINDING_PRESETS[0]!.id);
    }
  }, [
    urlScenarioKey,
    resolvedInitialTab,
    initialWebhookPreset,
    safeInitialAux,
    safeInitialActor,
  ]);

  // Sync uncontrolled plan when initialPlan changes on standalone mounts
  useEffect(() => {
    if (initialPlan !== prevInitialPlanRef.current) {
      prevInitialPlanRef.current = initialPlan;
      setUncontrolledPlan(resolveSecurityInspectorPlan(initialPlan));
    }
  }, [initialPlan]);

  const chosenPlan: PlanId = controlledPlan
    ? resolveSecurityInspectorPlan(controlledPlan)
    : uncontrolledPlan;

  const effectiveAttributionSource = resolveWidgetAttributionSource(
    incomingAttributionSource,
    attributionSource,
    genericHubSource,
  );

  const {
    ctaSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    forAgenciesSearch,
    forwardedSeats,
  } = buildSecurityInspectorBridgeSearches({
    planId: chosenPlan,
    src: effectiveAttributionSource,
    seats: safeSeats,
  });

  const webhookInspection = useMemo(
    () => inspectOutboundWebhook(webhookUrlInput),
    [webhookUrlInput],
  );
  const sameOriginVerdict = useMemo(
    () => inspectSameOriginRedirect(sameOriginInput),
    [sameOriginInput],
  );
  const idempotencyVerdict = useMemo(
    () => inspectWebhookIdempotency(idempotencyInput),
    [idempotencyInput],
  );
  const resendFromVerdict = useMemo(
    () => inspectResendFrom(resendFromInput),
    [resendFromInput],
  );
  const agencyBindingVerdict = useMemo(
    () => inspectOperatorAgencyIdBinding(agencyHeaderInput, agencyBodyInput),
    [agencyHeaderInput, agencyBodyInput],
  );

  const activeActor = useMemo(
    () =>
      TENANT_ACTOR_PROFILES.find((actor) => actor.id === selectedActorId) ??
      TENANT_ACTOR_PROFILES[0]!,
    [selectedActorId],
  );

  // Match inputs against closed-allowlist synthetic presets; custom typed text is NEVER exported or serialized
  const matchedWebhookPreset = useMemo(
    () => WEBHOOK_SSRF_PRESETS.find((preset) => preset.url === webhookUrlInput) ?? null,
    [webhookUrlInput],
  );
  const matchedSameOriginPreset = useMemo(
    () => SAME_ORIGIN_PRESETS.find((preset) => preset.value === sameOriginInput) ?? null,
    [sameOriginInput],
  );
  const matchedIdempotencyPreset = useMemo(
    () => IDEMPOTENCY_PRESETS.find((preset) => preset.value === idempotencyInput) ?? null,
    [idempotencyInput],
  );
  const matchedResendFromPreset = useMemo(
    () => RESEND_FROM_PRESETS.find((preset) => preset.value === resendFromInput) ?? null,
    [resendFromInput],
  );
  const matchedAgencyBindingPreset = useMemo(
    () =>
      AGENCY_ID_BINDING_PRESETS.find(
        (preset) => preset.headerVal === agencyHeaderInput && preset.bodyVal === agencyBodyInput,
      ) ?? null,
    [agencyHeaderInput, agencyBodyInput],
  );

  const effectiveWebhookPresetId = matchedWebhookPreset?.id ?? lastWebhookPresetId;
  const effectiveAuxPresetId =
    auxMode === "same_origin"
      ? (matchedSameOriginPreset?.id ?? lastSameOriginPresetId)
      : auxMode === "idempotency"
        ? (matchedIdempotencyPreset?.id ?? lastIdempotencyPresetId)
        : (matchedResendFromPreset?.id ?? lastResendFromPresetId);
  const effectiveAgencyBindingPresetId =
    matchedAgencyBindingPreset?.id ?? lastAgencyBindingPresetId;

  const customInputOmitted =
    activeTab === "ssrf_guard"
      ? matchedWebhookPreset === null ||
        (auxMode === "same_origin"
          ? matchedSameOriginPreset === null
          : auxMode === "idempotency"
            ? matchedIdempotencyPreset === null
            : matchedResendFromPreset === null)
      : matchedAgencyBindingPreset === null;

  const shareUrl = useMemo(
    () =>
      buildSecurityInspectorShareUrl(
        activeTab === "ssrf_guard"
          ? {
              tab: "ssrf_guard",
              preset: effectiveWebhookPresetId,
              aux: auxMode,
              seats: forwardedSeats,
              src: effectiveAttributionSource,
            }
          : {
              tab: "tenant_scope",
              actor: selectedActorId,
              seats: forwardedSeats,
              src: effectiveAttributionSource,
            },
      ),
    [
      activeTab,
      effectiveWebhookPresetId,
      auxMode,
      selectedActorId,
      forwardedSeats,
      effectiveAttributionSource,
    ],
  );

  const securityMarkdown = useMemo(
    () =>
      formatSecurityInspectorMarkdown({
        activeTab,
        webhookPresetId: effectiveWebhookPresetId,
        auxMode,
        auxPresetId: effectiveAuxPresetId,
        actorId: selectedActorId,
        agencyBindingPresetId: effectiveAgencyBindingPresetId,
        planId: chosenPlan,
        seats: forwardedSeats,
        customInputOmitted,
      }),
    [
      activeTab,
      effectiveWebhookPresetId,
      auxMode,
      effectiveAuxPresetId,
      selectedActorId,
      effectiveAgencyBindingPresetId,
      chosenPlan,
      forwardedSeats,
      customInputOmitted,
    ],
  );

  // Reset stale copy feedback & close manual link fallback whenever exported Markdown or share URL changes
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
  }, [securityMarkdown, shareUrl]);

  // Polite debounced status announcement strictly after user interaction
  useEffect(() => {
    if (!interactedRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const text =
      activeTab === "ssrf_guard"
        ? `Webhook pre-flight verdict: ${webhookInspection.verdictBadge}.${
            webhookInspection.exactError ? ` ${webhookInspection.exactError}.` : ""
          }`
        : `Tenant scope matrix showing ${activeActor.title}. Operator header/body verdict: ${agencyBindingVerdict.badge}.`;

    debounceRef.current = setTimeout(() => {
      if (interactedRef.current) {
        setAnnouncement(text);
      }
    }, 300);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [activeTab, webhookInspection, activeActor, agencyBindingVerdict]);

  function selectTab(nextTab: SecurityInspectorTabId, focus = false) {
    interactedRef.current = true;
    setActiveTab(nextTab);
    if (focus) {
      tabRefs.current[nextTab]?.focus();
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

  async function handleCopyInspectorScenarioLink() {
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
    const customSuffix = customInputOmitted
      ? " using active synthetic preset IDs (custom typed input excluded)"
      : "";
    if (ok) {
      setLinkCopyState("copied");
      setLinkFallbackOpen(false);
      setStatusHeader("copied_link");
      schedulePoliteAnnouncement(
        `Copied shareable synthetic security scenario link to clipboard${customSuffix}.`,
      );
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
        `Clipboard unavailable. Shareable synthetic security scenario URL opened below${customSuffix} — press Command+C or Control+C to copy, or Escape to hide.`,
      );
    }
  }

  async function handleCopySecuritySummary() {
    if (markdownCopyTimerRef.current) {
      clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
    cancelPendingRaf();
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(securityMarkdown);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!mountedRef.current) return;
    const customSuffix = customInputOmitted
      ? " using active synthetic preset (custom typed input excluded)"
      : "";
    if (ok) {
      setMarkdownCopyState("copied");
      setStatusHeader("copied_markdown");
      schedulePoliteAnnouncement(
        `Copied partner-ready Markdown security verification summary to clipboard${customSuffix}.`,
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
        `Clipboard unavailable. Partner-ready Markdown security summary preview opened below for manual copy${customSuffix}.`,
      );
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = INSPECTOR_TABS.length;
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
      selectTab(INSPECTOR_TABS[nextIndex]!.id, true);
    }
  }

  const pillInactive =
    "border-black/15 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400";
  const pillActive =
    "border-zinc-900 bg-zinc-900 text-white focus-visible:outline-[#0284c7] dark:border-sky-400 dark:bg-sky-400 dark:text-zinc-950 dark:focus-visible:outline-white";

  function resolvePrimaryCtaLabel(planId: PlanId): string {
    const spec = PLANS[planId];
    if (auth.isReadySignedIn && activePlan === planId) return "Manage in Billing Portal";
    if (auth.needsAgencySetup) return `Finish setup with ${spec.label}`;
    if (auth.isReadySignedIn && hasActiveSubscription) return `Switch to ${spec.label} in Billing`;
    if (auth.isReadySignedIn) return `Activate ${spec.label} in Billing`;
    return `Start ${spec.label} — $${spec.priceMonthly}/mo`;
  }

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[20px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const bridgeLinkClass =
    "scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-[6px] rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400";

  const primaryCtaContent = (
    <>
      <span className="grid grid-cols-1 place-items-center">
        {PLAN_ORDER.map((planId) => {
          const isSelected = chosenPlan === planId;
          return (
            <span
              key={planId}
              aria-hidden={!isSelected ? "true" : undefined}
              className={`col-start-1 row-start-1 ${
                isSelected ? "visible" : "invisible pointer-events-none select-none"
              }`}
            >
              {resolvePrimaryCtaLabel(planId)}
            </span>
          );
        })}
      </span>
      <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
    </>
  );

  const isPassPreflight = webhookInspection.stage1Verdict === "pass_preflight";
  const shareLinkPanelId = `${baseId}-share-link-panel`;
  const markdownPanelId = `${baseId}-markdown-panel`;

  return (
    <section
      id="security-inspector"
      aria-labelledby={`${baseId}-heading`}
      className={`scroll-mt-28 lg:scroll-mt-20 px-[12px] py-[44px] sm:px-[24px] sm:py-[56px] lg:px-[32px] ${className}`}
    >
      <div className="mx-auto max-w-[1040px]">
        <div className="mx-auto max-w-[760px] text-center">
          <p className="inline-flex items-center gap-[6px] text-[11px] font-semibold uppercase leading-[16px] tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
            <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
            <span>Zero-login interactive security inspector</span>
          </p>
          <h2
            id={`${baseId}-heading`}
            className="mt-[10px] text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
          >
            Test SSRF webhook guards &amp; multi-tenant role boundaries live
          </h2>
          <p className="mt-[10px] text-[14px] leading-[22px] text-zinc-600 dark:text-zinc-300">
            Evaluated 100% locally in browser memory with{" "}
            <strong className="text-zinc-900 dark:text-white">zero outbound network requests</strong>
            . Every rule mirrors{" "}
            <code className="font-mono text-[12px]">convex/lib/security.ts</code>,{" "}
            <code className="font-mono text-[12px]">convex/lib/auth.ts</code>, and{" "}
            <code className="font-mono text-[12px]">convex/lib/tenant.ts</code> 1:1.
          </p>
        </div>

        <div className="mt-[24px] space-y-[16px] rounded-2xl border border-black/[0.08] bg-white p-[12px] shadow-sm sm:p-[20px] dark:border-white/10 dark:bg-zinc-900">
          {/* Trust Disclosure Strip + Primary WAI-ARIA Tablist */}
          <div className="flex flex-col gap-[10px] lg:flex-row lg:items-center lg:justify-between">
            <div
              role="tablist"
              aria-label="Security inspector modes"
              className="grid grid-cols-1 gap-[8px] sm:grid-cols-2"
            >
              {INSPECTOR_TABS.map((tab, index) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`${baseId}-panel-${tab.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => selectTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-[8px] rounded-xl border px-[14px] py-[8px] text-center text-[13px] font-semibold leading-[18px] transition ${
                      isActive ? pillActive : pillInactive
                    }`}
                  >
                    {tab.id === "ssrf_guard" ? (
                      <Lock className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    ) : (
                      <UsersRound className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="inline-flex items-center justify-center gap-[6px] rounded-full border border-emerald-300 bg-emerald-50 px-[12px] py-[6px] text-[12px] font-semibold leading-[16px] text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200">
              <ShieldCheck className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              <span>Offline browser evaluator · 0 network calls</span>
            </p>
          </div>

          {/* Zero-CLS Stacked Tabpanels (col-start-1 row-start-1 + React 19 inert + aria-hidden) */}
          <div className="grid min-w-0 grid-cols-1">
            {/* TAB 1: Outbound Webhook SSRF & Origin Guard */}
            <div
              id={`${baseId}-panel-ssrf_guard`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-ssrf_guard`}
              inert={activeTab !== "ssrf_guard"}
              aria-hidden={activeTab !== "ssrf_guard" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 space-y-[14px] ${
                activeTab === "ssrf_guard"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              {/* 10 Synthetic RFC-2606 / RFC-5737 / RFC-1918 / Metadata / IPv6 Presets */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center justify-between gap-[6px]">
                  <h3
                    id={`${baseId}-ssrf-presets-label`}
                    className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
                  >
                    1. Pick a synthetic SSRF test vector (RFC-2606 / RFC-5737 / RFC-1918)
                  </h3>
                  <span className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    Stage 1 URL guard · pure memory
                  </span>
                </div>

                <div
                  role="group"
                  aria-labelledby={`${baseId}-ssrf-presets-label`}
                  className="mt-[8px] grid grid-cols-2 gap-[6px] sm:grid-cols-5"
                >
                  {WEBHOOK_SSRF_PRESETS.map((preset) => {
                    const isSelected = webhookUrlInput === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          interactedRef.current = true;
                          setLastWebhookPresetId(preset.id);
                          setWebhookUrlInput(preset.url);
                        }}
                        className={`flex min-h-[48px] min-w-0 flex-col items-start justify-center rounded-xl border px-[8px] py-[6px] text-left transition ${
                          isSelected ? pillActive : pillInactive
                        }`}
                      >
                        <span className="text-[12px] font-semibold leading-[16px]">
                          {preset.label}
                        </span>
                        <span
                          className={`mt-[1px] text-[11px] leading-[14px] ${
                            isSelected
                              ? "text-zinc-200 dark:text-zinc-900"
                              : "text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          {preset.category}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Synthetic URL input (NEVER bound to href/src/fetch) */}
                <div className="mt-[10px]">
                  <label
                    htmlFor={`${baseId}-webhook-url-input`}
                    className="block text-[12px] font-semibold leading-[18px] text-zinc-800 dark:text-zinc-200"
                  >
                    Synthetic target URL (evaluated locally, max {MAX_INSPECTOR_INPUT_LEN} chars)
                  </label>
                  <div className="mt-[6px] flex flex-col gap-[8px] sm:flex-row">
                    <input
                      id={`${baseId}-webhook-url-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      value={webhookUrlInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setWebhookUrlInput(e.target.value);
                      }}
                      className="min-h-[44px] h-[44px] w-full min-w-0 rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] leading-[22px] text-zinc-900 focus-visible:outline-[#0284c7] sm:flex-1 sm:text-[14px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        interactedRef.current = true;
                        setLastWebhookPresetId(WEBHOOK_SSRF_PRESETS[0]!.id);
                        setWebhookUrlInput(DEFAULT_WEBHOOK_URL);
                      }}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-[6px] rounded-xl border border-black/15 bg-white px-[14px] text-[12px] font-semibold leading-[16px] text-zinc-900 transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
                    >
                      <RotateCcw className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Zero-CLS Verdict Banner + 4-Row Guard Breakdown */}
              <div className="grid min-w-0 grid-cols-1 gap-[12px] lg:grid-cols-[0.95fr_1.05fr]">
                {/* Verdict Card */}
                <div className="flex min-w-0 flex-col justify-between gap-[10px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                  {/* Stacked zero-CLS verdict banner */}
                  <div className="grid min-w-0 grid-cols-1">
                    <div
                      aria-hidden={!isPassPreflight ? "true" : undefined}
                      className={`col-start-1 row-start-1 rounded-xl border border-emerald-300 bg-emerald-50 p-[12px] dark:border-emerald-700 dark:bg-emerald-950/60 ${
                        isPassPreflight
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      <p className="inline-flex items-start gap-[6px] text-[12px] font-bold uppercase leading-[17px] tracking-[0.06em] text-emerald-800 dark:text-emerald-200">
                        <ShieldCheck className="mt-[1px] h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                        <span>PASSES URL PRE-FLIGHT (SERVER DNS CHECK AT DELIVERY)</span>
                      </p>
                      <p className="mt-[6px] text-[12px] leading-[18px] text-emerald-900 dark:text-emerald-100">
                        Passed Stage 1{" "}
                        <code className="font-mono text-[11px]">validateOutboundWebhookUrl</code>{" "}
                        for host{" "}
                        <code className="font-mono text-[11px] font-semibold [overflow-wrap:anywhere]">
                          {webhookInspection.parsedHostname ?? "hooks.example.com"}
                        </code>
                        . Stage 2 live DNS A/AAAA validation and IP-pinned TLS still run server-side
                        on <code className="font-mono text-[11px]">webhooks.fire</code>.
                      </p>
                    </div>

                    <div
                      aria-hidden={isPassPreflight ? "true" : undefined}
                      className={`col-start-1 row-start-1 rounded-xl border border-rose-300 bg-rose-50 p-[12px] dark:border-rose-700 dark:bg-rose-950/60 ${
                        !isPassPreflight
                          ? "visible"
                          : "invisible pointer-events-none select-none"
                      }`}
                    >
                      <p className="inline-flex items-start gap-[6px] text-[12px] font-bold uppercase leading-[17px] tracking-[0.06em] text-rose-800 dark:text-rose-200">
                        <ShieldAlert className="mt-[1px] h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                        <span>BLOCKED AT URL PRE-FLIGHT</span>
                      </p>
                      <p className="mt-[6px] text-[13px] font-semibold leading-[19px] text-rose-950 [overflow-wrap:anywhere] dark:text-rose-100">
                        {webhookInspection.exactError ?? "Blocked by validateOutboundWebhookUrl"}
                      </p>
                      <p className="mt-[4px] font-mono text-[11px] leading-[16px] text-rose-900/90 [overflow-wrap:anywhere] dark:text-rose-200/90">
                        Guard: {webhookInspection.guardSymbol}
                        {webhookInspection.normalizedIpv4
                          ? ` · parsed IPv4: ${webhookInspection.normalizedIpv4}`
                          : ""}
                      </p>
                    </div>
                  </div>

                  {/* Stage 2 server-only disclosure */}
                  <div className="rounded-xl border border-black/[0.06] bg-white p-[10px] text-[12px] leading-[18px] text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300">
                    <p className="flex items-center gap-[6px] font-semibold text-zinc-900 dark:text-white">
                      <Server
                        className="h-[14px] w-[14px] shrink-0 text-sky-700 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span>Stage 2 server delivery guard (convex/webhooks.ts)</span>
                    </p>
                    <p className="mt-[4px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      {webhookInspection.serverStage2Note}
                    </p>
                  </div>
                </div>

                {/* 4-Row Step-by-Step Guard Checklist */}
                <ul
                  aria-label="SSRF validation checklist"
                  className="space-y-[6px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60"
                >
                  {webhookInspection.checks.map((check) => (
                    <li
                      key={check.id}
                      className="min-w-0 rounded-xl border border-black/[0.06] bg-white p-[10px] dark:border-white/10 dark:bg-zinc-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[6px]">
                        <span className="text-[12px] font-semibold leading-[17px] text-zinc-900 dark:text-white">
                          {check.label}
                        </span>
                        {check.status === "pass" ? (
                          <span className="inline-flex items-center gap-[4px] rounded-full bg-emerald-50 px-[8px] py-[2px] text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700">
                            <CheckCircle2 className="h-[12px] w-[12px] shrink-0" aria-hidden="true" />
                            <span>PASS</span>
                          </span>
                        ) : check.status === "fail" ? (
                          <span className="inline-flex items-center gap-[4px] rounded-full bg-rose-50 px-[8px] py-[2px] text-[11px] font-semibold text-rose-800 ring-1 ring-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-700">
                            <XCircle className="h-[12px] w-[12px] shrink-0" aria-hidden="true" />
                            <span>BLOCKED</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-[4px] rounded-full bg-sky-50 px-[8px] py-[2px] text-[11px] font-semibold text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                            <Server className="h-[12px] w-[12px] shrink-0" aria-hidden="true" />
                            <span>SERVER-ONLY</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-[4px] min-h-[48px] text-[11px] leading-[16px] text-zinc-600 [overflow-wrap:anywhere] sm:min-h-[32px] dark:text-zinc-300">
                        {check.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Compact 3-Pill Auxiliary Verifier Sub-Switcher (0.0px CLS stacked panels) */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                    2. Companion guard verifiers (mirrored from convex/lib/security.ts)
                  </h3>
                  <div
                    role="group"
                    aria-label="Companion security guard verifiers"
                    className="grid grid-cols-1 gap-[6px] sm:grid-cols-3"
                  >
                    {AUX_VERIFIER_MODES.map((mode) => {
                      const isActive = auxMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => {
                            interactedRef.current = true;
                            setAuxMode(mode);
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold leading-[16px] transition ${
                            isActive ? pillActive : pillInactive
                          }`}
                        >
                          {AUX_VERIFIER_LABELS[mode]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Stacked 3-panel container for mathematical 0.0px CLS */}
                <div className="mt-[10px] grid min-w-0 grid-cols-1">
                  {/* Sub-panel A: Same-Origin Redirect */}
                  <div
                    inert={auxMode !== "same_origin"}
                    aria-hidden={auxMode !== "same_origin" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[8px] ${
                      auxMode === "same_origin"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      Allowed origin pinned strictly to{" "}
                      <code className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100">
                        {INSPECTOR_ALLOWED_ORIGINS[0]}
                      </code>{" "}
                      (preserves Stripe{" "}
                      <code className="font-mono text-[11px]">{"{CHECKOUT_SESSION_ID}"}</code>).
                    </p>
                    <div className="flex flex-wrap gap-[6px]">
                      {SAME_ORIGIN_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={sameOriginInput === p.value}
                          onClick={() => {
                            interactedRef.current = true;
                            setLastSameOriginPresetId(p.id);
                            setSameOriginInput(p.value);
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold leading-[16px] transition ${
                            sameOriginInput === p.value ? pillActive : pillInactive
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <label
                      htmlFor={`${baseId}-same-origin-input`}
                      className="sr-only"
                    >
                      Synthetic same-origin redirect URL
                    </label>
                    <input
                      id={`${baseId}-same-origin-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      value={sameOriginInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setSameOriginInput(e.target.value);
                      }}
                      className="h-[44px] w-full rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] text-zinc-900 focus-visible:outline-[#0284c7] sm:text-[13px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <AuxVerdictBanner verdict={sameOriginVerdict} />
                  </div>

                  {/* Sub-panel B: Idempotency Key */}
                  <div
                    inert={auxMode !== "idempotency"}
                    aria-hidden={auxMode !== "idempotency" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[8px] ${
                      auxMode === "idempotency"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      Validates outbound{" "}
                      <code className="font-mono text-[11px]">Idempotency-Key</code> headers (1–128
                      chars in <code className="font-mono text-[11px]">[A-Za-z0-9._:-]</code>,
                      blocks CRLF/whitespace injection).
                    </p>
                    <div className="flex flex-wrap gap-[6px]">
                      {IDEMPOTENCY_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={idempotencyInput === p.value}
                          onClick={() => {
                            interactedRef.current = true;
                            setLastIdempotencyPresetId(p.id);
                            setIdempotencyInput(p.value);
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold leading-[16px] transition ${
                            idempotencyInput === p.value ? pillActive : pillInactive
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <label htmlFor={`${baseId}-idempotency-input`} className="sr-only">
                      Synthetic webhook idempotency key
                    </label>
                    <input
                      id={`${baseId}-idempotency-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      value={idempotencyInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setIdempotencyInput(e.target.value);
                      }}
                      className="h-[44px] w-full rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] text-zinc-900 focus-visible:outline-[#0284c7] sm:text-[13px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <AuxVerdictBanner verdict={idempotencyVerdict} />
                  </div>

                  {/* Sub-panel C: Resend From Header */}
                  <div
                    inert={auxMode !== "resend_from"}
                    aria-hidden={auxMode !== "resend_from" ? "true" : undefined}
                    className={`col-start-1 row-start-1 min-w-0 space-y-[8px] ${
                      auxMode === "resend_from"
                        ? "visible opacity-100"
                        : "invisible pointer-events-none select-none opacity-0"
                    }`}
                  >
                    <p className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      Validates <code className="font-mono text-[11px]">RESEND_FROM</code> headers
                      fail-closed — rejects control chars, multi-address spoofing, and sandbox{" "}
                      <code className="font-mono text-[11px]">@resend.dev</code>.
                    </p>
                    <div className="flex flex-wrap gap-[6px]">
                      {RESEND_FROM_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={resendFromInput === p.value}
                          onClick={() => {
                            interactedRef.current = true;
                            setLastResendFromPresetId(p.id);
                            setResendFromInput(p.value);
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold leading-[16px] transition ${
                            resendFromInput === p.value ? pillActive : pillInactive
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <label htmlFor={`${baseId}-resend-from-input`} className="sr-only">
                      Synthetic Resend From sender header
                    </label>
                    <input
                      id={`${baseId}-resend-from-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      value={resendFromInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setResendFromInput(e.target.value);
                      }}
                      className="h-[44px] w-full rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] text-zinc-900 focus-visible:outline-[#0284c7] sm:text-[13px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                    <AuxVerdictBanner verdict={resendFromVerdict} />
                  </div>
                </div>
              </div>
            </div>

            {/* TAB 2: Multi-Tenant Workspace & Role Scope Inspector */}
            <div
              id={`${baseId}-panel-tenant_scope`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-tenant_scope`}
              inert={activeTab !== "tenant_scope"}
              aria-hidden={activeTab !== "tenant_scope" ? "true" : undefined}
              className={`col-start-1 row-start-1 min-w-0 space-y-[14px] ${
                activeTab === "tenant_scope"
                  ? "visible opacity-100"
                  : "invisible pointer-events-none select-none opacity-0"
              }`}
            >
              {/* Synthetic Actor Selector */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center justify-between gap-[6px]">
                  <h3
                    id={`${baseId}-actor-selector-label`}
                    className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white"
                  >
                    1. Select synthetic actor (Northwind Local Agency vs Beacon Ridge Agency)
                  </h3>
                  <span className="text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                    RFC-2606 tenants · convex/lib/auth.ts &amp; tenant.ts
                  </span>
                </div>

                <div
                  role="group"
                  aria-labelledby={`${baseId}-actor-selector-label`}
                  className="mt-[8px] grid grid-cols-2 gap-[6px] sm:grid-cols-5"
                >
                  {TENANT_ACTOR_PROFILES.map((actor) => {
                    const isSelected = activeActor.id === actor.id;
                    return (
                      <button
                        key={actor.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          interactedRef.current = true;
                          setSelectedActorId(actor.id);
                        }}
                        className={`inline-flex min-h-[44px] min-w-0 items-center justify-center rounded-xl border px-[8px] py-[6px] text-center text-[12px] font-semibold leading-[16px] transition ${
                          isSelected ? pillActive : pillInactive
                        }`}
                      >
                        {actor.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Actor Context Strip */}
                <div className="mt-[10px] min-h-[146px] rounded-xl border border-black/[0.06] bg-white p-[12px] sm:min-h-[104px] dark:border-white/10 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center justify-between gap-[6px]">
                    <p className="text-[14px] font-semibold leading-[20px] text-zinc-900 dark:text-white">
                      {activeActor.title}
                    </p>
                    <span className="inline-flex items-center rounded-full bg-sky-50 px-[10px] py-[2px] text-[11px] font-semibold leading-[16px] text-sky-900 ring-1 ring-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-700">
                      {activeActor.seatModel}
                    </span>
                  </div>
                  <p className="mt-[4px] font-mono text-[11px] leading-[16px] text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-400">
                    {activeActor.syntheticIdentity}
                  </p>
                  <p className="mt-[6px] text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                    {activeActor.summary}
                  </p>
                </div>
              </div>

              {/* Responsive Stacked Access Boundary Matrix (zero horizontal overflow on 375px) */}
              <ul
                aria-label="Multi-tenant authorization boundary matrix"
                className="grid min-w-0 grid-cols-1 gap-[8px] md:grid-cols-2"
              >
                {activeActor.rows.map((row) => {
                  const allowed = row.verdict === "ALLOW";
                  return (
                    <li
                      key={`${activeActor.id}-${row.resource}`}
                      className="flex min-w-0 flex-col justify-between gap-[8px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60"
                    >
                      <div className="space-y-[6px]">
                        <div className="flex items-start justify-between gap-[8px]">
                          <p className="min-w-0 text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                            {row.resource}
                          </p>
                          <span
                            className={`inline-flex shrink-0 items-center gap-[4px] rounded-full px-[8px] py-[2px] text-[11px] font-bold ${
                              allowed
                                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-700"
                                : "bg-rose-50 text-rose-800 ring-1 ring-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-700"
                            }`}
                          >
                            {allowed ? (
                              <CheckCircle2 className="h-[12px] w-[12px] shrink-0" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-[12px] w-[12px] shrink-0" aria-hidden="true" />
                            )}
                            <span>{row.verdict}</span>
                          </span>
                        </div>
                        <p className="text-[12px] leading-[18px] text-zinc-700 dark:text-zinc-300">
                          {row.explanation}
                        </p>
                      </div>

                      <div className="border-t border-black/[0.06] pt-[6px] font-mono text-[11px] leading-[16px] text-zinc-600 [overflow-wrap:anywhere] dark:border-white/10 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          Guard:
                        </span>{" "}
                        {row.serverGuard}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Interactive Path 2 Operator extractValidatedAgencyId Tester */}
              <div className="rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[12px] dark:border-white/10 dark:bg-zinc-950/60">
                <div className="flex flex-col gap-[8px] sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-[13px] font-semibold leading-[18px] text-zinc-900 dark:text-white">
                      2. Path 2 operator-secret agencyId binding tester (
                      <code className="font-mono text-[12px]">extractValidatedAgencyId</code>)
                    </h3>
                    <p className="mt-[2px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                      Separate from Path 1 per-agency SHA-256 mc-agent tokens (which return HTTP 403
                      agency_mismatch on conflict), Path 2 operator routes validate header vs body
                      agreement fail-closed with HTTP 400.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-[6px]">
                    {AGENCY_ID_BINDING_PRESETS.map((preset) => {
                      const isActive =
                        agencyHeaderInput === preset.headerVal &&
                        agencyBodyInput === preset.bodyVal;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => {
                            interactedRef.current = true;
                            setLastAgencyBindingPresetId(preset.id);
                            setAgencyHeaderInput(preset.headerVal);
                            setAgencyBodyInput(preset.bodyVal);
                          }}
                          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[10px] text-[12px] font-semibold leading-[16px] transition ${
                            isActive ? pillActive : pillInactive
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-[10px] grid grid-cols-1 gap-[8px] sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`${baseId}-agency-header-input`}
                      className="block text-[12px] font-semibold leading-[16px] text-zinc-800 dark:text-zinc-200"
                    >
                      X-MC-Agency-Id header
                    </label>
                    <input
                      id={`${baseId}-agency-header-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      placeholder="(empty)"
                      value={agencyHeaderInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setAgencyHeaderInput(e.target.value);
                      }}
                      className="mt-[4px] h-[44px] w-full rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] text-zinc-900 focus-visible:outline-[#0284c7] sm:text-[13px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`${baseId}-agency-body-input`}
                      className="block text-[12px] font-semibold leading-[16px] text-zinc-800 dark:text-zinc-200"
                    >
                      Request body agencyId
                    </label>
                    <input
                      id={`${baseId}-agency-body-input`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={MAX_INSPECTOR_INPUT_LEN}
                      placeholder="(empty)"
                      value={agencyBodyInput}
                      onChange={(e) => {
                        interactedRef.current = true;
                        setAgencyBodyInput(e.target.value);
                      }}
                      className="mt-[4px] h-[44px] w-full rounded-xl border border-black/15 bg-white px-[12px] font-mono text-[16px] text-zinc-900 focus-visible:outline-[#0284c7] sm:text-[13px] dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:focus-visible:outline-sky-400"
                    />
                  </div>
                </div>

                <div className="mt-[8px]">
                  <AuxVerdictBanner verdict={agencyBindingVerdict} />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Plan-Attributed Conversion Strip + ?seats= Pass-Through Bridges */}
          <div className="space-y-[12px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-col gap-[12px] lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-[6px]">
                <p className="text-[11px] font-semibold uppercase leading-[16px] tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  Every security control ships on all flat agency tiers
                </p>
                <div
                  role="group"
                  aria-label="Select Mission Control OS plan tier"
                  className="flex flex-wrap gap-[6px]"
                >
                  {PLAN_ORDER.map((planId) => {
                    const spec = PLANS[planId];
                    const isSelected = chosenPlan === planId;
                    return (
                      <button
                        key={planId}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          interactedRef.current = true;
                          setUncontrolledPlan(planId);
                          onPlanChange?.(planId);
                        }}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-[12px] text-[12px] font-semibold tabular-nums leading-[16px] transition ${
                          isSelected ? pillActive : pillInactive
                        }`}
                      >
                        {spec.label} · ${spec.priceMonthly}/mo ({spec.seats} seats)
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-[6px] sm:flex-row sm:items-center">
                {auth.needsAgencySetup ? (
                  <Link to="/select-agency" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                ) : auth.isReadySignedIn ? (
                  <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                ) : (
                  <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                    {primaryCtaContent}
                  </Link>
                )}
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-[8px] border-t border-black/[0.06] pt-[12px] sm:grid-cols-3 dark:border-white/10">
              <Link
                to="/pricing"
                hash="plan-estimator"
                search={pricingEstimatorSearch}
                className={bridgeLinkClass}
              >
                <UsersRound className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>Estimate Seats &amp; Pricing</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/compare"
                hash="roi-worksheet"
                search={compareRoiSearch}
                className={bridgeLinkClass}
              >
                <Calculator className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>Model Stack ROI Worksheet</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/for-agencies"
                hash="onboarding-timeline"
                search={forAgenciesSearch}
                className={bridgeLinkClass}
              >
                <CalendarRange className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
                <span>Day 1–7 Rollout Timeline</span>
                <ArrowRight className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Pure-Client Partner-Ready Security Verification Link & Markdown Export */}
          <div className="space-y-[10px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] dark:border-white/10 dark:bg-zinc-950/70">
            <div className="flex flex-wrap items-center justify-between gap-[6px]">
              <p className="text-[12px] font-semibold leading-[16px] text-zinc-900 dark:text-zinc-100">
                Share security verification proof with technical reviewers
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
                  Scenario link or Markdown for security reviews
                </span>
                <span
                  aria-hidden={statusHeader !== "copied_link" ? "true" : undefined}
                  className={`col-start-1 row-start-1 text-[11px] font-semibold leading-[16px] text-emerald-700 dark:text-emerald-400 ${
                    statusHeader === "copied_link"
                      ? "visible"
                      : "invisible pointer-events-none select-none"
                  }`}
                >
                  Copied scenario link to clipboard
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

            {/* Zero-CLS stacked synthetic-only privacy disclosure */}
            <div className="grid min-w-0 grid-cols-1">
              <div
                aria-hidden={!customInputOmitted ? "true" : undefined}
                className={`col-start-1 row-start-1 flex items-start gap-[8px] rounded-xl border border-amber-300 bg-amber-50 px-[10px] py-[8px] text-[12px] font-medium leading-[17px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 ${
                  customInputOmitted
                    ? "visible"
                    : "invisible pointer-events-none select-none"
                }`}
              >
                <Info className="mt-[1px] h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                <span>
                  Custom typed input stays strictly in browser memory — both Markdown export and
                  shareable scenario links reflect the active synthetic preset only.
                </span>
              </div>
              <div
                aria-hidden={customInputOmitted ? "true" : undefined}
                className={`col-start-1 row-start-1 flex items-start gap-[8px] rounded-xl border border-black/[0.08] bg-white px-[10px] py-[8px] text-[12px] font-medium leading-[17px] text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 ${
                  !customInputOmitted
                    ? "visible"
                    : "invisible pointer-events-none select-none"
                }`}
              >
                <CheckCircle2
                  className="mt-[1px] h-[15px] w-[15px] shrink-0 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>
                  Active synthetic scenario ready — shares and exports deterministic guardrails with
                  zero live credentials, zero PII, and zero network calls.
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
                    ? "Copied inspector scenario link to clipboard"
                    : "Copy inspector scenario link"
                }
                onClick={() => void handleCopyInspectorScenarioLink()}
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
                    <span>Copy inspector scenario link</span>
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
                    <span>Copied inspector scenario link</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                aria-label={
                  markdownCopyState === "copied"
                    ? "Copied summary — security verification Markdown"
                    : "Copy security summary as Markdown"
                }
                onClick={() => void handleCopySecuritySummary()}
                className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-900 whitespace-normal transition hover:bg-zinc-100 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 dark:focus-visible:outline-sky-400"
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
                    <span>Copy security summary</span>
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
                    <span>Copied summary</span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                aria-expanded={previewOpen}
                aria-controls={markdownPanelId}
                onClick={() => setPreviewOpen((prev) => !prev)}
                className="scroll-mt-28 lg:scroll-mt-20 inline-flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-full border border-zinc-500 bg-white px-[14px] py-[10px] text-center text-[12px] font-semibold leading-[16px] text-zinc-800 whitespace-normal transition hover:bg-zinc-50 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-400"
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
              Scenario links share only closed-allowlist synthetic tab, preset, actor, verifier, and
              seat-band IDs — zero custom URLs, hosts, emails, tokens, or PII.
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
                  aria-label="Shareable synthetic security scenario URL — press Command+C or Control+C to copy, Escape to hide"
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
                Clipboard unavailable — press ⌘C / Ctrl+C to copy this canonical synthetic scenario
                URL, or press Esc to hide.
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
                rows={10}
                autoComplete="off"
                spellCheck={false}
                aria-label="Partner-ready security verification Markdown summary"
                value={securityMarkdown}
                onFocus={(e) => e.currentTarget.select()}
                className="scroll-mt-28 lg:scroll-mt-20 block w-full min-w-0 resize-y rounded-xl border border-zinc-500 bg-white p-[10px] font-mono text-[12px] leading-[18px] text-zinc-900 focus-visible:outline-[#0284c7] dark:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-100 dark:focus-visible:outline-sky-400"
              />
              <p className="mt-[6px] text-[11px] leading-[16px] text-zinc-600 dark:text-zinc-400">
                Pure-client synthetic verification brief mirroring convex/lib/security.ts — zero
                network requests, zero credentials or PII.
              </p>
            </div>
          </div>
        </div>

        {/* Dedicated polite status regions — live evaluation & clipboard export never collide */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {exportAnnouncement}
        </p>
      </div>
    </section>
  );
}

function AuxVerdictBanner({
  verdict,
}: {
  verdict: {
    readonly ok: boolean;
    readonly badge: string;
    readonly detail: string;
    readonly sourceRef: string;
  };
}) {
  return (
    <div
      className={`min-h-[76px] min-w-0 rounded-xl border px-[12px] py-[8px] text-[12px] leading-[18px] sm:min-h-[60px] ${
        verdict.ok
          ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100"
          : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-100"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-[6px]">
        <span className="inline-flex items-center gap-[5px] font-bold">
          {verdict.ok ? (
            <CheckCircle2 className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
          ) : (
            <XCircle className="h-[14px] w-[14px] shrink-0" aria-hidden="true" />
          )}
          <span>{verdict.badge}</span>
        </span>
        <code className="font-mono text-[11px] opacity-90 [overflow-wrap:anywhere]">
          {verdict.sourceRef}
        </code>
      </div>
      <p className="mt-[4px] font-mono text-[11px] leading-[16px] [overflow-wrap:anywhere]">
        {verdict.detail}
      </p>
    </div>
  );
}
