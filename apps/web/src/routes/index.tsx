import { createFileRoute, Link, ClientOnly } from "@tanstack/react-router";
import { STATIONS } from "@/components/landing/stations";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { PortalSeatRoiCard } from "@/components/marketing/portal-seat-roi-card";
import { PricingTierCards } from "@/components/marketing/pricing-tier-cards";
import { UseCaseGoalQuickLinks } from "@/components/marketing/use-case-goal-quick-links";
import { FaqSection } from "@/components/marketing/faq-section";
import { useMarketingActivePlan, useMarketingAuth } from "@/lib/marketing-auth";
import { LANDING_FAQS } from "@/lib/marketing-content";
import { buildMarketingSearch } from "@/lib/plan-intent";
import { validateHomepageSearch } from "@/lib/portal-seat-roi";
import {
  buildLandingJsonLd,
  DEFAULT_OG_IMAGE_ALT,
  GITHUB_REPO_URL,
  OG_IMAGES,
  publicPageHead,
} from "@/lib/seo";
import {
  ArrowRight,
  Search,
  Sparkles,
  Zap,
  ShieldCheck,
  Layers,
  UsersRound,
  Megaphone,
  Inbox,
  Bot,
  Globe,
  LayoutGrid,
  Command,
  ChevronRight,
  Activity,
  Terminal,
  Smartphone,
  Monitor,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

const GITHUB_URL = GITHUB_REPO_URL;

const WorldStage = lazy(() =>
  import("@/components/landing/world-stage").then((m) => ({ default: m.WorldStage })),
);

const LANDING_JSON_LD = buildLandingJsonLd();

export const Route = createFileRoute("/")({
  validateSearch: validateHomepageSearch,
  head: () =>
    publicPageHead({
      title: "Mission Control OS — Local SEO & Digital Agency Operating System",
      description:
        "Run local technical SEO and AEO audits without per-page metering, separate agency and client CRM workspaces, manage social approval calendars, and share an isolated Client Portal.",
      path: "/",
      ogImage: OG_IMAGES.home,
      ogImageAlt: DEFAULT_OG_IMAGE_ALT,
      jsonLd: LANDING_JSON_LD,
    }),
  component: Landing,
});

function StaticStationsList() {
  return (
    <div className="relative bg-[#11111b] px-5 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-[48rem] space-y-8 sm:space-y-10">
        {STATIONS.map((s) => (
          <article key={s.id} className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em]" style={{ color: s.accent }}>
              {s.eyebrow}
            </p>
            <h3 className="text-[20px] font-semibold text-[#cdd6f4] sm:text-[24px]">{s.title}</h3>
            <p className="text-[14px] leading-relaxed text-[#a6adc8] sm:text-[15px]">{s.body}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function DeferredFlightSection() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [shouldLoad3d, setShouldLoad3d] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let obs: IntersectionObserver | null = null;
    const syncMotion = () => {
      if (mq.matches) {
        setReducedMotion(true);
        obs?.disconnect();
        obs = null;
        return;
      }
      setReducedMotion(false);
      const el = hostRef.current;
      if (!el || typeof IntersectionObserver === "undefined") {
        setShouldLoad3d(true);
        return;
      }
      if (!obs) {
        obs = new IntersectionObserver(
          (entries) => {
            if (entries[0]?.isIntersecting) {
              setShouldLoad3d(true);
              obs?.disconnect();
              obs = null;
            }
          },
          { rootMargin: "300px 0px" },
        );
        obs.observe(el);
      }
    };
    syncMotion();
    mq.addEventListener("change", syncMotion);
    return () => {
      mq.removeEventListener("change", syncMotion);
      obs?.disconnect();
    };
  }, []);

  if (reducedMotion || !shouldLoad3d) {
    return (
      <div ref={hostRef}>
        <StaticStationsList />
      </div>
    );
  }

  return (
    <div ref={hostRef}>
      <Suspense fallback={<StaticStationsList />}>
        <WorldStage />
      </Suspense>
    </div>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-600 dark:text-zinc-400">
      {children}
    </p>
  );
}

const WORKFLOW_PROOF = [
  {
    title: "Technical SEO & AEO Audits Without Per-Page Metering",
    body: "Queue crawls with configurable page caps through the companion local Rust mc-agent (rendered + Core Web Vitals with local Playwright, or fast HTTP fallback), cluster defects, and turn findings into delivery tasks in one click.",
    meta: "Local Agent + Issue Clustering",
    to: "/use-cases/local-seo-audits" as const,
    linkLabel: "Explore Local SEO Audits",
  },
  {
    title: "True Multi-Tenant Separation for Agency & Clients",
    body: "Keep your agency sales pipeline separate from each client's contacts and conversations — and convert won agency deals into delivery Client workspaces without cross-client bleed.",
    meta: "Agency CRM + Client CRM",
    to: "/use-cases/dual-agency-and-client-crm" as const,
    linkLabel: "Explore Dual Agency CRM",
  },
  {
    title: "Social Approvals, Reporting & Durable Automations",
    body: "Run a look-ahead social approval calendar, promote findings into client tasks, archive audit snapshots with CSV exports, and trigger HTTPS-only outbound webhooks.",
    meta: "Social Calendar + Reports",
    to: "/use-cases/social-approvals-and-reporting" as const,
    linkLabel: "Explore Social & Reporting",
  },
];

function Landing() {
  // Re-validate through validateHomepageSearch so rejected query keys from __root's
  // parentSearch merge can never leak into route state (without touching Clerk callbacks).
  const search = validateHomepageSearch(Route.useSearch() as Record<string, unknown>);
  const auth = useMarketingAuth();
  const { isReadySignedIn, needsAgencySetup } = auth;
  const { activePlan, hasActiveSubscription } = useMarketingActivePlan(isReadySignedIn);

  return (
    <div className="mc-light-surface bg-[#FCFCF9] text-[#0b0b0f] selection:bg-[#89dceb]/30 dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <PublicHeader auth={auth} />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <section className="relative overflow-hidden px-4 pb-8 pt-10 sm:px-6 sm:pb-8 sm:pt-14 lg:px-8 lg:pt-20">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.04)_1px,transparent_1px)] bg-[size:28px_28px] [mask-image:radial-gradient(ellipse_80%_60%_at_50%_0%,#000_70%,transparent_110%)] sm:bg-[size:32px_32px] dark:opacity-30" />
            <div className="absolute left-1/2 top-[-120px] h-[400px] w-[700px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] sm:h-[560px] sm:w-[900px] sm:blur-[80px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1200px] text-center">
            <h1 className="mx-auto max-w-[780px] text-[34px] font-[700] leading-[0.98] tracking-[-0.04em] text-[#0b0b0f] sm:text-[56px] lg:text-[72px] dark:text-white">
              Your shortcut to
              <br />
              <span className="bg-gradient-to-r from-[#dc2626] via-[#c2410c] to-[#0369a1] bg-clip-text text-transparent dark:from-[#ff4d4d] dark:via-[#ff8a5b] dark:to-[#38bdf8]">
                every client.
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-[580px] px-1 text-[15px] leading-6 text-zinc-600 sm:mt-6 sm:px-0 sm:text-[17px] dark:text-zinc-300">
              A collection of agency superpowers — local technical SEO audits, dual CRM, social
              approvals, automations, and an isolated client portal — inside one keyboard-first
              cockpit.
            </p>

            <div className="mx-auto mt-6 flex max-w-[420px] flex-col items-stretch gap-3 px-1 sm:mt-8 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:px-0">
              {needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  search={buildMarketingSearch(null, "home")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Finish agency setup <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : isReadySignedIn ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Open Cockpit <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/sign-up"
                    search={buildMarketingSearch(null, "home")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/pricing"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3.5 text-[15px] font-medium text-zinc-700 shadow-sm transition hover:bg-zinc-50 sm:w-auto sm:py-3 sm:text-[14px] dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <Command className="h-4 w-4" aria-hidden="true" /> View pricing
                  </Link>
                </>
              )}
            </div>
            <p className="mt-3 text-[13px] text-zinc-600 dark:text-zinc-400">
              Explore free with no credit card. Self Client workspace auto-created on signup.
            </p>

            <div className="relative mx-auto mt-8 max-w-[860px] sm:mt-12">
              <div className="relative overflow-hidden rounded-[16px] border border-black/10 bg-white shadow-[0_16px_32px_-12px_rgba(0,0,0,0.16),0_0_0_1px_rgba(0,0,0,0.03)] sm:rounded-[20px] sm:shadow-[0_32px_64px_-16px_rgba(0,0,0,0.18),0_0_0_1px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-zinc-900 dark:shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
                <div className="flex items-center gap-1.5 border-b border-black/[0.06] bg-[#fafaf8] px-3 py-2.5 sm:px-4 sm:py-3 dark:border-white/10 dark:bg-zinc-900">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#ff5f57] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#28c940] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span className="ml-2 truncate text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                    Mission Control — ⌘K
                  </span>
                  <span className="ml-auto hidden shrink-0 items-center gap-1 rounded-full bg-black px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white sm:inline-flex dark:bg-white dark:text-zinc-900">
                    Local Agent · companion
                  </span>
                </div>

                <div className="flex items-center gap-2 border-b border-black/[0.06] px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3 dark:border-white/10">
                  <Search className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <p className="min-w-0 flex-1 truncate text-left font-mono text-[13px] font-medium text-zinc-700 sm:text-[14px] dark:text-zinc-200">
                    crawl acme — rendered, respect robots.txt
                  </p>
                  <span className="hidden shrink-0 items-center gap-1 rounded-md border border-black/10 bg-white px-1.5 py-1 text-[10px] font-medium text-zinc-600 sm:inline-flex dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-400">
                    ↵ run
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-0 sm:grid-cols-[1.4fr_0.9fr]">
                  <div className="divide-y divide-black/[0.05] text-left dark:divide-white/5">
                    {[
                      { icon: Globe, label: "Start Crawl Run", desc: "acme.example · Rendered · configurable cap", hotkey: "↵", active: true },
                      { icon: Layers, label: "Open Issue Cluster", desc: "12× Missing canonical — /blog/*", hotkey: "⌘ ↵" },
                      { icon: UsersRound, label: "Find Contact", desc: "Maya Patel — Acme Co · Owner", hotkey: "⌘ C" },
                      { icon: Megaphone, label: "Schedule Social Post", desc: "Queue for approval — 2 wk look-ahead", hotkey: "⌘ S" },
                      { icon: Inbox, label: "Open Conversation", desc: "Re: Proposal — unread · SMS + Email", hotkey: "⌘ O" },
                    ].map((r) => (
                      <div
                        key={r.label}
                        className={`flex items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3 ${r.active ? "bg-[#f4f4f0] dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-white/5"}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${r.active ? "border-black/10 bg-white text-[#0b0b0f] dark:border-white/10 dark:bg-zinc-700 dark:text-white" : "border-black/5 bg-zinc-50 text-zinc-600 dark:border-white/5 dark:bg-zinc-800 dark:text-zinc-400"}`}
                        >
                          <r.icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium leading-none text-zinc-900 dark:text-zinc-100">
                            {r.label}
                          </p>
                          <p className="mt-1 truncate text-[12px] text-zinc-600 dark:text-zinc-400">
                            {r.desc}
                          </p>
                        </div>
                        <span className="hidden shrink-0 rounded-md bg-white px-1.5 py-1 text-[10px] font-medium text-zinc-600 ring-1 ring-black/10 sm:inline-flex dark:bg-zinc-700 dark:text-zinc-300 dark:ring-white/10">
                          {r.hotkey}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="hidden border-l border-black/[0.06] bg-[#fafaf8] p-4 text-left sm:block dark:border-white/10 dark:bg-zinc-900/50">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-600 dark:text-zinc-400">
                      Crawl preview
                    </p>
                    <div className="mt-3 overflow-hidden rounded-xl border border-black/10 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100">
                          acme.example
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800">
                          Rendered
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                        {[
                          { k: "Pages", v: "2,431" },
                          { k: "Issues", v: "87" },
                          { k: "Health", v: "92%" },
                        ].map((s) => (
                          <div
                            key={s.k}
                            className="rounded-lg bg-zinc-50 px-2 py-2 ring-1 ring-black/5 dark:bg-zinc-700/50 dark:ring-white/5"
                          >
                            <p className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                              {s.v}
                            </p>
                            <p className="text-[10px] uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                              {s.k}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                        Streaming findings live
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-700">
                        <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-[#89dceb] to-[#f2cdcd]" />
                      </div>
                    </div>
                    <p className="mt-3 text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                      Companion agent runs on your machine. Crawl artifacts stay local while
                      structured findings sync to your workspace — no per-page billing.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-black/10 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-white/10">
                        ⌘K — palette
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-black/10 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-white/10">
                        / — command
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#fafaf8] px-3 py-2 text-[11px] text-zinc-600 sm:px-4 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400">
                  <span className="hidden sm:inline">
                    Press{" "}
                    <kbd className="rounded border border-black/10 bg-white px-1 py-0.5 dark:border-white/10 dark:bg-zinc-800">
                      ↑↓
                    </kbd>{" "}
                    to navigate ·{" "}
                    <kbd className="rounded border border-black/10 bg-white px-1 py-0.5 dark:border-white/10 dark:bg-zinc-800">
                      ↵
                    </kbd>{" "}
                    to run
                  </span>
                  <span className="flex w-full items-center justify-center gap-1.5 sm:ml-auto sm:w-auto sm:justify-end">
                    <Sparkles className="h-3 w-3 text-amber-500" aria-hidden="true" /> Flat SaaS · Own the loop
                  </span>
                </div>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-4 -bottom-6 -z-10 h-32 bg-gradient-to-t from-[#89dceb]/15 via-[#f2cdcd]/10 to-transparent blur-2xl sm:-inset-x-8 sm:-bottom-10 sm:h-40 dark:from-[#89dceb]/10 dark:via-[#f2cdcd]/5"
              />
            </div>
          </div>
        </section>

        <section className="border-y border-black/[0.06] bg-white px-4 py-4 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-6 lg:px-8">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
              Built for agencies who ship
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[13px] font-medium text-zinc-700 sm:gap-6 sm:text-[14px] dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5 sm:gap-2">
                <span aria-hidden="true" className="h-5 w-5 rounded-full bg-zinc-900 sm:h-6 sm:w-6 dark:bg-white" />
                Local SEO
              </span>
              <span className="inline-flex items-center gap-1.5 sm:gap-2">
                <span aria-hidden="true" className="h-5 w-5 rounded-full bg-zinc-200 ring-1 ring-black/5 sm:h-6 sm:w-6 dark:bg-zinc-700 dark:ring-white/10" />
                Technical Audit
              </span>
              <span className="inline-flex items-center gap-1.5 sm:gap-2">
                <span aria-hidden="true" className="h-5 w-5 rounded-lg bg-gradient-to-br from-sky-400 to-fuchsia-400 sm:h-6 sm:w-6" />
                Client Portal
              </span>
              <span className="hidden items-center gap-2 text-zinc-600 sm:inline-flex dark:text-zinc-400">
                + CRM · Social · Automations
              </span>
            </div>
            <div className="hidden items-center gap-2 text-[12px] text-zinc-600 lg:flex dark:text-zinc-400">
              <Link
                to="/for-agencies"
                className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-3 py-1 font-medium text-white transition hover:bg-black dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
              >
                For Agencies <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <span>Starter · Agency Pro · Enterprise</span>
            </div>
          </div>
        </section>

        <section id="capabilities" className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-10 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-2xl text-center">
              <SectionEyebrow>Capabilities</SectionEyebrow>
              <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-[#0b0b0f] sm:text-[32px] lg:text-[36px] dark:text-white">
                There&apos;s a cockpit for that.
              </h2>
              <p className="mx-auto mt-3 max-w-[560px] px-1 text-[14px] leading-6 text-zinc-600 sm:px-0 dark:text-zinc-300">
                Run your agency&apos;s core workflows without opening twelve tools. Audit,
                pipeline, inbox, and social calendar — unified under one workspace.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {[
                { title: "Technical Audit", desc: "Local crawls with issue clustering, duplicate detection, structured data, and accessibility checks — plus a browser sample audit demo.", icon: Search, accent: "#89dceb" },
                { title: "Local Agent", desc: "Rust companion daemon on your machine with configurable page caps. No per-page bills; raw crawl artifacts stay local.", icon: Bot, accent: "#74c7ec" },
                { title: "Dual CRM", desc: "Agency CRM + Client CRM. Same workflow primitive with cleanly partitioned workspaces and won-deal to Client conversion.", icon: UsersRound, accent: "#cba6f7" },
                { title: "Social Calendar", desc: "Schedule posts, approve in a configurable look-ahead window, and recycle evergreen posts for each client.", icon: Megaphone, accent: "#f2cdcd" },
                { title: "Email & Automations", desc: "Transactional alerts, reusable email/SMS templates, trigger-to-action workflows with durable recovery, and HTTPS-only outbound webhooks.", icon: Inbox, accent: "#a6e3a1" },
                { title: "Client Portal", desc: "Isolated, permission-scoped portal outside staff seats for shared audit findings, health trends, contacts, and CSV exports.", icon: LayoutGrid, accent: "#fab387" },
              ].map((c) => (
                <div
                  key={c.title}
                  className="group relative overflow-hidden rounded-[16px] border border-black/[0.07] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-[0_12px_40px_rgba(0,0,0,0.08)] sm:rounded-[20px] sm:p-6 dark:border-white/10 dark:bg-zinc-900 dark:hover:shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
                >
                  <div
                    aria-hidden="true"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/5 bg-zinc-50 text-zinc-700 sm:h-10 sm:w-10 dark:border-white/5 dark:bg-zinc-800 dark:text-zinc-300"
                    style={{ boxShadow: `0 0 20px ${c.accent}30` }}
                  >
                    <c.icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <h3 className="mt-3 text-[15px] font-semibold tracking-tight text-zinc-900 sm:mt-4 dark:text-zinc-100">
                    {c.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-zinc-600 dark:text-zinc-400">
                    {c.desc}
                  </p>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-10 blur-2xl"
                    style={{ background: c.accent }}
                  />
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              {needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  search={buildMarketingSearch(null, "home")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Finish agency setup <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : isReadySignedIn ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Open Cockpit <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/sign-up"
                  search={buildMarketingSearch(null, "home")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Explore the cockpit <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/for-agencies"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold text-zinc-800 underline-offset-4 transition hover:underline sm:w-auto dark:text-zinc-200"
              >
                See how agencies replace 6 tools <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="border-y border-black/[0.06] bg-white px-4 py-8 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-12 lg:px-8">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 sm:grid-cols-3">
            {[
              { k: "Fast.", v: "Rendered crawls with local Playwright (or automatic HTTP fallback). Findings stream live into your workspace.", icon: Zap },
              { k: "Ergonomic.", v: "⌘K command palette everywhere. Sparse cockpit and progressive disclosure — not widget walls.", icon: Command },
              { k: "Reliable.", v: "Immediate inline automations with durable Trigger.dev background retry recovery.", icon: ShieldCheck },
            ].map((s) => (
              <div key={s.k} className="text-center sm:text-left">
                <div
                  aria-hidden="true"
                  className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-black/10 bg-zinc-50 text-zinc-700 sm:mx-0 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  <s.icon className="h-4 w-4" />
                </div>
                <p className="mt-3 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {s.k}
                </p>
                <p className="mt-1.5 text-[14px] leading-6 text-zinc-600 dark:text-zinc-400">
                  {s.v}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="surfaces" className="scroll-mt-28 lg:scroll-mt-20 bg-[#f6f6f3] px-4 py-10 dark:bg-[#121214] sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-center">
            <div className="min-w-0">
              <SectionEyebrow>Surfaces</SectionEyebrow>
              <h2 className="mt-3 max-w-[520px] text-[26px] font-semibold leading-[1.05] tracking-[-0.03em] text-zinc-900 sm:text-[32px] lg:text-[36px] dark:text-white">
                Web. Desktop. Terminal. Phone. Equal.
              </h2>
              <p className="mt-3 max-w-[520px] text-[14px] leading-6 text-zinc-600 sm:mt-4 dark:text-zinc-300">
                One real-time sync fabric across your browser cockpit, local agent companion,
                terminal operator workflows, and mobile triage — no second-class viewers.
              </p>
              <ul className="mt-5 space-y-2.5 text-[14px] text-zinc-700 sm:mt-6 sm:space-y-3 dark:text-zinc-300">
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Companion desktop app pairs and monitors your local crawler daemon cleanly.
                </li>
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Per-agency agent tokens stored locally for secure job pickup and live presence.
                </li>
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Responsive browser cockpit keeps audits, tasks, and approvals usable on mobile.
                </li>
              </ul>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
                {needsAgencySetup ? (
                  <Link
                    to="/select-agency"
                    search={buildMarketingSearch(null, "home")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Finish agency setup <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : isReadySignedIn ? (
                  <Link
                    to="/app"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Open app <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to="/sign-up"
                    search={buildMarketingSearch(null, "home")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  GitHub <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-[16px] border border-black/10 bg-white p-2 shadow-[0_20px_60px_rgba(0,0,0,0.10)] sm:rounded-[20px] dark:border-white/10 dark:bg-zinc-900 dark:shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Monitor className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Web — Cockpit
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">Audit loop · live</p>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1.5 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                      <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">200 OK</span>
                      <span className="ml-auto truncate text-[11px] text-zinc-600 dark:text-zinc-400">/services</span>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1.5 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                      <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">Issues: 12</span>
                      <span aria-hidden="true" className="ml-auto h-1 rounded bg-zinc-200 dark:bg-zinc-600" style={{ width: 36 }} />
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                      <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-sky-500 to-emerald-500" />
                    </div>
                  </div>
                </div>

                <div className="min-w-0 rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Activity className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Desktop — Agent
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">Background service</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-white p-2 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Local Agent
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800">
                        <span aria-hidden="true" className="h-1 w-1 rounded-full bg-emerald-500" />
                        running
                      </span>
                    </div>
                    <div className="mt-2 flex gap-1" aria-hidden="true">
                      <span className="h-1.5 flex-1 rounded-full bg-emerald-500" />
                      <span className="h-1.5 flex-1 rounded-full bg-emerald-500" />
                      <span className="h-1.5 flex-1 rounded-full bg-zinc-200 dark:bg-zinc-600" />
                    </div>
                    <p className="mt-1.5 text-[10px] leading-none text-zinc-600 dark:text-zinc-400">
                      2.4k urls · 0.8s avg
                    </p>
                  </div>
                </div>

                <div className="min-w-0 rounded-[12px] border border-black/5 bg-[#0a0a0a] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-800 ring-1 ring-white/10">
                      <Terminal className="h-3.5 w-3.5 text-zinc-300" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold leading-none text-white">TUI — Ops</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">Keyboard-first</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-black p-2 font-mono text-[10px] leading-relaxed text-zinc-300 ring-1 ring-white/10">
                    <p className="break-words text-zinc-400">&gt; mc crawl run --rendered</p>
                    <p>
                      <span className="text-emerald-400">✓</span> 2,431 pages
                    </p>
                    <p>
                      <span className="text-amber-400">●</span> 87 issues
                    </p>
                    <p className="text-sky-400">⌘K to palette</p>
                  </div>
                </div>

                <div className="min-w-0 rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Smartphone className="h-3.5 w-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Mobile — Triage
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">On-call</p>
                    </div>
                  </div>
                  <div className="mx-auto mt-3 w-[92px] rounded-[10px] border-[3px] border-zinc-900 bg-white p-1.5 shadow-sm dark:border-zinc-700 dark:bg-zinc-900" aria-hidden="true">
                    <div className="mx-auto h-1 w-8 rounded-full bg-zinc-900 dark:bg-zinc-700" />
                    <div className="mt-2 space-y-1">
                      <div className="h-6 rounded-md bg-zinc-100 p-1 dark:bg-zinc-800">
                        <div className="h-1.5 w-3/4 rounded bg-zinc-900 dark:bg-zinc-600" />
                        <div className="mt-1 h-1 w-1/2 rounded bg-zinc-300 dark:bg-zinc-600" />
                      </div>
                      <div className="flex gap-1">
                        <span className="flex-1 rounded bg-sky-500 py-1 text-center text-[7px] font-semibold text-white">
                          Approve
                        </span>
                        <span className="flex-1 rounded bg-zinc-200 py-1 text-center text-[7px] font-semibold text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                          Hold
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="flight" className="scroll-mt-28 lg:scroll-mt-20 bg-[#FCFCF9] px-4 py-10 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-2xl text-center">
              <SectionEyebrow>Walkthrough</SectionEyebrow>
              <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] lg:text-[36px] dark:text-white">
                Scroll to fly the agency.
              </h2>
              <p className="mt-3 px-1 text-[14px] leading-6 text-zinc-600 sm:px-0 dark:text-zinc-300">
                Five stations — Command, Local Agent, Dual CRM, Surfaces, and Client Portal.
                Reduced-motion devices render a clean, accessible overview automatically.
              </p>
            </div>
            <div className="mt-6 overflow-hidden rounded-[16px] border border-black/10 bg-[#11111b] shadow-[0_16px_40px_rgba(0,0,0,0.14)] sm:mt-8 sm:rounded-[24px] sm:shadow-[0_24px_64px_rgba(0,0,0,0.18)] dark:border-white/10">
              <ClientOnly fallback={<StaticStationsList />}>
                <DeferredFlightSection />
              </ClientOnly>
            </div>
          </div>
        </section>

        <PortalSeatRoiCard
          auth={auth}
          initialPlan={search.plan ?? null}
          initialSeats={search.seats ?? null}
          initialClients={search.clients ?? null}
          activePlan={activePlan}
          hasActiveSubscription={hasActiveSubscription}
          attributionSource="home"
          incomingAttributionSource={search.src ?? null}
        />

        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="scroll-mt-28 lg:scroll-mt-20 bg-white px-4 py-10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-[960px] text-center">
              <SectionEyebrow>Pricing</SectionEyebrow>
              <h2
                id="pricing-heading"
                className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[32px] dark:text-white"
              >
                Stop renting crawlers. Own the loop.
              </h2>
              <p className="mx-auto mt-3 max-w-[600px] text-[14px] leading-6 text-zinc-600 dark:text-zinc-300">
                Local technical audits, prioritized fix lists, dual CRM, and an isolated client
                portal. Flat monthly agency plans with zero per-page crawl metering.
              </p>

              <div className="mt-8">
                <PricingTierCards
                  auth={auth}
                  activePlan={activePlan}
                  hasActiveSubscription={hasActiveSubscription}
                  attributionSource="home"
                />
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-[14px]">
                <Link
                  to="/pricing"
                  className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                >
                  Compare full feature matrix &amp; billing FAQ{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>

              <p className="mt-3 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                Explore free with no credit card required. Upgrade, switch tiers, or cancel renewal
                anytime in the Stripe Billing Portal.{" "}
                <Link
                  to="/refunds"
                  className="font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-700 dark:text-zinc-100 dark:hover:text-zinc-300"
                >
                  Refund &amp; Cancellation Policy
                </Link>
                .
              </p>
            </div>

            <div className="mx-auto mt-12 max-w-[960px]">
              <h2 className="text-center text-[13px] font-semibold uppercase tracking-widest text-zinc-600 dark:text-zinc-400">
                Agency Workflow Proof
              </h2>
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                {WORKFLOW_PROOF.map((item) => (
                  <article
                    key={item.title}
                    className="flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-[#FCFCF9] p-5 text-left dark:border-white/10 dark:bg-zinc-800/60"
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        {item.meta}
                      </p>
                      <h3 className="mt-2 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-[13px] leading-6 text-zinc-600 dark:text-zinc-300">
                        {item.body}
                      </p>
                    </div>
                    <div className="mt-4">
                      <Link
                        to={item.to}
                        className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                      >
                        {item.linkLabel}{" "}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
              <UseCaseGoalQuickLinks
                selectedPlan={null}
                attributionSource="home"
                centered
                className="mt-[20px] border-t border-black/[0.06] pt-[16px] dark:border-white/10"
              />
              <div className="mt-5 flex flex-wrap items-center justify-center gap-5 text-center">
                <Link
                  to="/use-cases"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                >
                  Browse all agency use cases{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  to="/compare"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-zinc-900 underline underline-offset-4 hover:text-zinc-700 dark:text-white dark:hover:text-zinc-300"
                >
                  Compare agency tool stacks{" "}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <FaqSection
          id="landing-faq"
          eyebrow="FAQ"
          heading="Common questions about Mission Control OS"
          items={LANDING_FAQS}
          className="bg-[#FCFCF9] dark:bg-[#09090b]"
        />

        <section className="border-y border-black/[0.06] bg-[#f6f6f3] px-4 py-8 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-14 lg:px-8">
          <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-6 text-center lg:flex-row lg:justify-between lg:text-left">
            <div>
              <h2 className="text-[24px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-[28px] lg:text-[32px] dark:text-white">
                Take the short way.
              </h2>
              <p className="mt-2 text-[14px] text-zinc-600 dark:text-zinc-300">
                Launch your agency cockpit in the browser today — add the companion local crawler
                daemon whenever you&apos;re ready.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              {needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  search={buildMarketingSearch(null, "home")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Finish agency setup <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : isReadySignedIn ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Open Cockpit <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/sign-up"
                  search={buildMarketingSearch(null, "home")}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-[14px] font-semibold text-white shadow-sm hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Create agency <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/use-cases"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Use Cases
              </Link>
              <Link
                to="/compare"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Compare
              </Link>
              <Link
                to="/for-agencies"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                For Agencies
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter auth={auth} />
    </div>
  );
}
