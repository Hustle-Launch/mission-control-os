import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
  XCircle,
} from "lucide-react";
import type { MarketingAuthState } from "@/lib/marketing-auth";
import { buildMarketingSearch, type PlanAttributionSource } from "@/lib/plan-intent";
import {
  AGENCY_ID_BINDING_PRESETS,
  AUX_VERIFIER_MODES,
  IDEMPOTENCY_PRESETS,
  INSPECTOR_ALLOWED_ORIGINS,
  inspectOperatorAgencyIdBinding,
  inspectOutboundWebhook,
  inspectResendFrom,
  inspectSameOriginRedirect,
  inspectWebhookIdempotency,
  MAX_INSPECTOR_INPUT_LEN,
  PLAN_ORDER,
  PLANS,
  RESEND_FROM_PRESETS,
  resolveSecurityInspectorPlan,
  SAME_ORIGIN_PRESETS,
  TENANT_ACTOR_PROFILES,
  WEBHOOK_SSRF_PRESETS,
  type AuxVerifierMode,
  type PlanId,
  type TenantActorId,
} from "@/lib/security-inspector";

type InspectorTabId = "ssrf_guard" | "tenant_scope";

const INSPECTOR_TABS: ReadonlyArray<{
  readonly id: InspectorTabId;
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
 * network requests, React text-node rendering only, and ZERO URL-param/storage reads or writes.
 */
export function SecurityInspectorWidget({
  auth,
  initialPlan = null,
  activePlan = null,
  hasActiveSubscription = false,
  attributionSource = "security_inspector",
  className = "",
}: {
  auth: MarketingAuthState;
  initialPlan?: PlanId | null;
  activePlan?: PlanId | null;
  hasActiveSubscription?: boolean;
  attributionSource?: PlanAttributionSource;
  className?: string;
}) {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<InspectorTabId>("ssrf_guard");

  // Tab 1 state (purely in browser memory; never read from or written to URL/storage)
  const [webhookUrlInput, setWebhookUrlInput] = useState<string>(DEFAULT_WEBHOOK_URL);
  const [auxMode, setAuxMode] = useState<AuxVerifierMode>("same_origin");
  const [sameOriginInput, setSameOriginInput] = useState<string>(SAME_ORIGIN_PRESETS[0]!.value);
  const [idempotencyInput, setIdempotencyInput] = useState<string>(IDEMPOTENCY_PRESETS[0]!.value);
  const [resendFromInput, setResendFromInput] = useState<string>(RESEND_FROM_PRESETS[0]!.value);

  // Tab 2 state (synthetic RFC-2606 actors + Path 2 operator extractValidatedAgencyId tester)
  const [selectedActorId, setSelectedActorId] = useState<TenantActorId>("agency_admin");
  const [agencyHeaderInput, setAgencyHeaderInput] = useState<string>(
    AGENCY_ID_BINDING_PRESETS[0]!.headerVal,
  );
  const [agencyBodyInput, setAgencyBodyInput] = useState<string>(
    AGENCY_ID_BINDING_PRESETS[0]!.bodyVal,
  );

  // Bottom plan selector state
  const [chosenPlan, setChosenPlan] = useState<PlanId>(() =>
    resolveSecurityInspectorPlan(initialPlan),
  );
  const [announcement, setAnnouncement] = useState<string>("");

  const tabRefs = useRef<Record<InspectorTabId, HTMLButtonElement | null>>({
    ssrf_guard: null,
    tenant_scope: null,
  });
  const interactedRef = useRef<boolean>(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  function selectTab(nextTab: InspectorTabId, focus = false) {
    interactedRef.current = true;
    setActiveTab(nextTab);
    if (focus) {
      tabRefs.current[nextTab]?.focus();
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

  const selectedPlanSpec = PLANS[chosenPlan];
  const ctaSearch = buildMarketingSearch(chosenPlan, attributionSource);
  const isCurrent = auth.isReadySignedIn && activePlan === chosenPlan;
  const primaryCtaLabel = isCurrent
    ? "Manage in Billing Portal"
    : auth.needsAgencySetup
      ? `Finish setup with ${selectedPlanSpec.label}`
      : auth.isReadySignedIn && hasActiveSubscription
        ? `Switch to ${selectedPlanSpec.label} in Billing`
        : auth.isReadySignedIn
          ? `Activate ${selectedPlanSpec.label} in Billing`
          : `Start ${selectedPlanSpec.label} — $${selectedPlanSpec.priceMonthly}/mo`;

  const primaryCtaClass =
    "inline-flex min-h-[44px] w-full items-center justify-center gap-[8px] rounded-full bg-zinc-900 px-[20px] py-[10px] text-center text-[14px] font-semibold leading-[20px] text-white shadow-sm transition hover:bg-black focus-visible:outline-[#0284c7] sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:outline-sky-400";

  const isPassPreflight = webhookInspection.stage1Verdict === "pass_preflight";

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

          {/* Bottom Plan-Attributed Conversion Strip */}
          <div className="flex flex-col gap-[12px] rounded-xl border border-black/[0.08] bg-[#FCFCF9] p-[14px] lg:flex-row lg:items-center lg:justify-between dark:border-white/10 dark:bg-zinc-950/70">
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
                        setChosenPlan(planId);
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
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              ) : auth.isReadySignedIn ? (
                <Link to="/app/settings" search={ctaSearch} className={primaryCtaClass}>
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/sign-up" search={ctaSearch} className={primaryCtaClass}>
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated polite status region — announces only after user interaction */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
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
