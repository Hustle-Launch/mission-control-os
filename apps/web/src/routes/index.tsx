import { createFileRoute, Link, ClientOnly } from "@tanstack/react-router";
import { UserButton, useSession } from "@clerk/tanstack-react-start";
import { useMcAuth } from "@/lib/clerk-auth";
import { LogoLockup } from "@/components/mc/logo";
import { STATIONS } from "@/components/landing/stations";
import { CANONICAL_ORIGIN, publicPageHead } from "@/lib/seo";
import { PLAN_ORDER, PLANS } from "../../convex/lib/plans";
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

const GITHUB_URL = "https://github.com/Hustle-Launch/mission-control-os";

const WorldStage = lazy(() =>
  import("@/components/landing/world-stage").then((m) => ({ default: m.WorldStage })),
);

const LANDING_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${CANONICAL_ORIGIN}/#organization`,
      name: "Hustle Launch",
      url: CANONICAL_ORIGIN,
      sameAs: [GITHUB_URL],
    },
    {
      "@type": "WebSite",
      "@id": `${CANONICAL_ORIGIN}/#website`,
      name: "Mission Control OS",
      url: CANONICAL_ORIGIN,
      publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${CANONICAL_ORIGIN}/#software`,
      name: "Mission Control OS",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, macOS, Linux, Windows",
      url: CANONICAL_ORIGIN,
      description:
        "Local SEO and digital agency operating system combining technical site audits, local crawling, dual agency and client CRM, social approval calendars, and an isolated client portal.",
      publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
      offers: PLAN_ORDER.map((id) => {
        const plan = PLANS[id];
        return {
          "@type": "Offer",
          name: `${plan.label} (${plan.seats} seats)`,
          description: plan.summary,
          price: plan.priceMonthly,
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: `${CANONICAL_ORIGIN}/#pricing`,
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: plan.priceMonthly,
            priceCurrency: "USD",
            billingDuration: 1,
            unitCode: "MON",
          },
        };
      }),
    },
  ],
};

export const Route = createFileRoute("/")({
  head: () =>
    publicPageHead({
      title: "Mission Control OS — Local SEO & Digital Agency Operating System",
      description:
        "Run technical SEO audits on your own machine, separate agency and client CRM workspaces, manage social approval calendars, and share a branded client portal.",
      path: "/",
      jsonLd: LANDING_JSON_LD,
    }),
  component: Landing,
});

function StaticStationsList() {
  return (
    <div className="relative bg-[#11111b] px-6 py-14 sm:py-16">
      <div className="mx-auto max-w-[48rem] space-y-10">
        {STATIONS.map((s) => (
          <article key={s.id} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: s.accent }}>
              {s.eyebrow}
            </p>
            <h3 className="text-xl font-semibold text-[#cdd6f4] sm:text-2xl">{s.title}</h3>
            <p className="text-sm leading-relaxed text-[#a6adc8] sm:text-base">{s.body}</p>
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
    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
      {children}
    </p>
  );
}

const WORKFLOW_PROOF = [
  {
    title: "Technical SEO Audits Without Per-Page Metering",
    body: "Queue rendered crawls across every client location, cluster recurring technical defects, and turn high-impact findings into delivery tasks in one click.",
    meta: "Local Agent + Issue Clustering",
  },
  {
    title: "True Multi-Tenant Separation for Agency & Clients",
    body: "Keep your agency sales pipeline separate from each client's contacts and conversations — no spreadsheet syncs, no cross-client data bleed.",
    meta: "Agency CRM + Client CRM",
  },
  {
    title: "Client Approvals Without Back-and-Forth Email",
    body: "Share only approved findings, health trend snapshots, and upcoming social posts inside a permission-scoped portal outside your staff organization.",
    meta: "Isolated Client Portal",
  },
];

const PLAN_TIERS = PLAN_ORDER.map((id) => PLANS[id]);

function Landing() {
  const [mounted, setMounted] = useState(false);
  const { isLoaded, isSignedIn, orgId } = useMcAuth();
  const { session } = useSession();

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasChooseOrgTask =
    mounted &&
    isLoaded &&
    Boolean(session?.currentTask && session.currentTask.key === "choose-organization");
  const isReadySignedIn = mounted && isLoaded && isSignedIn && Boolean(orgId) && !hasChooseOrgTask;
  const needsAgencySetup =
    mounted && isLoaded && (hasChooseOrgTask || (isSignedIn && !orgId));
  const cockpitDest = needsAgencySetup ? "/select-agency" : isReadySignedIn ? "/app" : "/sign-up";

  return (
    <div className="mc-light-surface bg-[#FCFCF9] text-[#0b0b0f] selection:bg-[#89dceb]/30 dark:bg-[#09090b] dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-[#0b0b0f] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white dark:focus:bg-white dark:focus:text-zinc-900"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-50 border-b border-black/[0.06] bg-[#FCFCF9]/80 backdrop-blur-xl supports-[backdrop-filter]:bg-[#FCFCF9]/70 dark:border-white/10 dark:bg-[#09090b]/80 dark:supports-[backdrop-filter]:bg-[#09090b]/70">
        <div className="mx-auto flex h-[52px] max-w-[1200px] items-center justify-between gap-3 px-4 sm:h-[56px] sm:gap-6 sm:px-6 lg:px-8">
          <Link to="/" className="shrink-0">
            <LogoLockup className="scale-[0.70] origin-left sm:scale-[0.78] [&_span]:!text-[#0b0b0f] dark:[&_span]:!text-white" />
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 text-[13px] font-medium text-zinc-500 md:flex dark:text-zinc-400"
          >
            <a href="#capabilities" className="rounded-full px-3 py-1.5 transition hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white">
              Capabilities
            </a>
            <a href="#surfaces" className="rounded-full px-3 py-1.5 transition hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white">
              Surfaces
            </a>
            <a href="#flight" className="rounded-full px-3 py-1.5 transition hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white">
              Audit
            </a>
            <a href="#pricing" className="rounded-full px-3 py-1.5 transition hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white">
              Plans
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full px-3 py-1.5 transition hover:bg-black/[0.04] hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
            >
              GitHub
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {needsAgencySetup ? (
              <>
                <Link
                  to="/select-agency"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0b0f] px-3.5 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 sm:px-4 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Finish agency setup <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="ml-1">
                  <UserButton />
                </span>
              </>
            ) : isReadySignedIn ? (
              <>
                <Link
                  to="/app"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0b0b0f] px-3.5 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 sm:px-4 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Open Cockpit <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="ml-1">
                  <UserButton />
                </span>
              </>
            ) : (
              <>
                <Link
                  to="/sign-in"
                  className="hidden rounded-full px-4 py-2 text-[13px] font-medium text-zinc-600 transition hover:bg-black/[0.06] hover:text-zinc-900 sm:inline-flex dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  Log in
                </Link>
                <Link
                  to="/sign-up"
                  className="hidden items-center gap-1.5 rounded-full bg-[#0b0b0f] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-zinc-800 sm:inline-flex dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Create agency <ChevronRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                </Link>
                <Link
                  to="/sign-up"
                  className="inline-flex items-center rounded-full bg-[#0b0b0f] px-3.5 py-2 text-[13px] font-medium text-white sm:hidden dark:bg-white dark:text-zinc-900"
                >
                  Create agency
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <section className="relative overflow-hidden px-4 pb-8 pt-10 sm:px-6 sm:pb-8 sm:pt-14 lg:px-8 lg:pt-20">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.04)_1px,transparent_1px)] bg-[size:28px_28px] [mask-image:radial-gradient(ellipse_80%_60%_at_50%_0%,#000_70%,transparent_110%)] sm:bg-[size:32px_32px] dark:opacity-30" />
            <div className="absolute left-1/2 top-[-120px] h-[400px] w-[700px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#89dceb]/20 via-[#cba6f7]/15 to-[#f2cdcd]/20 blur-[70px] sm:h-[560px] sm:w-[900px] sm:blur-[80px] dark:from-[#89dceb]/10 dark:via-[#cba6f7]/10 dark:to-[#f2cdcd]/10" />
          </div>

          <div className="mx-auto max-w-[1200px] text-center">
            <h1 className="mx-auto max-w-[780px] text-[32px] font-[700] leading-[0.95] tracking-[-0.04em] text-[#0b0b0f] sm:text-[56px] lg:text-[72px] dark:text-white">
              Your shortcut to
              <br />
              <span className="bg-gradient-to-r from-[#ff4d4d] via-[#ff8a5b] to-[#0ea5e9] bg-clip-text text-transparent">
                every client.
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-[560px] px-2 text-[15px] leading-6 text-zinc-500 sm:mt-6 sm:px-0 sm:text-[17px] dark:text-zinc-400">
              A collection of agency superpowers — technical SEO audits, dual CRM, social
              approvals, email domains, automations, and a real client portal — inside one
              extendable cockpit.
            </p>

            <div className="mx-auto mt-6 flex max-w-[420px] flex-col items-stretch gap-3 px-2 sm:mt-8 sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:px-0">
              {needsAgencySetup ? (
                <Link
                  to="/select-agency"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Finish agency setup <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : isReadySignedIn ? (
                <Link
                  to="/app"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  Open Cockpit <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/sign-up"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0b0b0f] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.15)] transition hover:bg-zinc-800 sm:w-auto sm:py-3 sm:text-[14px] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                  >
                    Create agency — free <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/sign-in"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3.5 text-[15px] font-medium text-zinc-700 shadow-sm transition hover:bg-zinc-50 sm:w-auto sm:py-3 sm:text-[14px] dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Command className="h-4 w-4" aria-hidden="true" /> Log in
                  </Link>
                </>
              )}
            </div>
            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
              No credit card required to explore. Self Client workspace auto-created on signup.
            </p>

            <div className="relative mx-auto mt-8 max-w-[860px] sm:mt-12">
              <div className="relative overflow-hidden rounded-[16px] border border-black/10 bg-white shadow-[0_16px_32px_-12px_rgba(0,0,0,0.16),0_0_0_1px_rgba(0,0,0,0.03)] sm:rounded-[20px] sm:shadow-[0_32px_64px_-16px_rgba(0,0,0,0.18),0_0_0_1px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-zinc-900 dark:shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
                <div className="flex items-center gap-1.5 border-b border-black/[0.06] bg-[#fafaf8] px-3 py-2.5 sm:px-4 sm:py-3 dark:border-white/10 dark:bg-zinc-900">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#ff5f57] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#28c940] ring-1 ring-black/10 sm:h-3 sm:w-3 dark:ring-white/10" />
                  <span className="ml-2 truncate text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Mission Control — ⌘K
                  </span>
                  <span className="ml-auto hidden shrink-0 items-center gap-1 rounded-full bg-black px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white sm:inline-flex dark:bg-white dark:text-zinc-900">
                    Local Agent · live
                  </span>
                </div>

                <div className="flex items-center gap-2 border-b border-black/[0.06] px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3 dark:border-white/10">
                  <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                  <input
                    readOnly
                    aria-label="Sample command preview"
                    value="crawl acme — rendered, respect robots.txt"
                    className="min-w-0 flex-1 truncate bg-transparent text-[13px] font-medium text-zinc-700 placeholder:text-zinc-400 sm:text-[14px] dark:text-zinc-200"
                  />
                  <span className="hidden shrink-0 items-center gap-1 rounded-md border border-black/10 bg-white px-1.5 py-1 text-[10px] font-medium text-zinc-500 sm:inline-flex dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-400">
                    ↵ run
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-0 sm:grid-cols-[1.4fr_0.9fr]">
                  <div className="divide-y divide-black/[0.05] text-left dark:divide-white/5">
                    {[
                      { icon: Globe, label: "Start Crawl Run", desc: "acme.example · Rendered · 2.4k URLs", hotkey: "↵", active: true },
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
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${r.active ? "border-black/10 bg-white text-[#0b0b0f] dark:border-white/10 dark:bg-zinc-700 dark:text-white" : "border-black/5 bg-zinc-50 text-zinc-500 dark:border-white/5 dark:bg-zinc-800 dark:text-zinc-400"}`}
                        >
                          <r.icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium leading-none text-zinc-900 dark:text-zinc-100">
                            {r.label}
                          </p>
                          <p className="mt-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
                            {r.desc}
                          </p>
                        </div>
                        <span className="hidden shrink-0 rounded-md bg-white px-1.5 py-1 text-[10px] font-medium text-zinc-500 ring-1 ring-black/10 sm:inline-flex dark:bg-zinc-700 dark:text-zinc-300 dark:ring-white/10">
                          {r.hotkey}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="hidden border-l border-black/[0.06] bg-[#fafaf8] p-4 text-left sm:block dark:border-white/10 dark:bg-zinc-900/50">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                      Crawl preview
                    </p>
                    <div className="mt-3 overflow-hidden rounded-xl border border-black/10 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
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
                            <p className="text-[10px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                              {s.k}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                        Streaming findings live
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-700">
                        <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-[#89dceb] to-[#f2cdcd]" />
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Agent runs on your machine. Crawl artifacts stay local while structured
                      findings sync to your agency workspace — no per-page billing.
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

                <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#fafaf8] px-3 py-2 text-[11px] text-zinc-500 sm:px-4 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400">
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
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
              Built for agencies who ship
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-zinc-600 sm:gap-6 sm:text-sm dark:text-zinc-300">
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
              <span className="hidden items-center gap-2 text-zinc-500 sm:inline-flex dark:text-zinc-400">
                + CRM · Email · Social
              </span>
            </div>
            <div className="hidden items-center gap-2 text-xs text-zinc-500 lg:flex dark:text-zinc-400">
              <span className="rounded-full bg-zinc-900 px-2.5 py-1 font-medium text-white dark:bg-white dark:text-zinc-900">
                Flat plans
              </span>
              <span>Starter · Agency Pro · Enterprise</span>
            </div>
          </div>
        </section>

        <section id="capabilities" className="bg-[#FCFCF9] px-4 py-10 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-2xl text-center">
              <SectionEyebrow>Capabilities</SectionEyebrow>
              <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-[#0b0b0f] sm:text-3xl lg:text-4xl dark:text-white">
                There&apos;s a cockpit for that.
              </h2>
              <p className="mx-auto mt-3 max-w-[560px] px-2 text-[13px] leading-6 text-zinc-500 sm:px-0 sm:text-sm dark:text-zinc-400">
                Run your agency&apos;s core workflows without opening twelve tools. Audit,
                pipeline, inbox, and social calendar — unified under one workspace.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {[
                { title: "Technical Audit", desc: "Rendered crawl, open issue tracking, duplicate clusters, and accessibility checks — streamed live.", icon: Search, accent: "#89dceb" },
                { title: "Local Agent", desc: "Lightweight daemon on your machine. No per-page bills. Raw crawl artifacts stay local.", icon: Bot, accent: "#74c7ec" },
                { title: "Dual CRM", desc: "Agency CRM + Client CRM. Same workflow primitive with cleanly partitioned workspaces.", icon: UsersRound, accent: "#cba6f7" },
                { title: "Social Calendar", desc: "Schedule once, approve in a configurable look-ahead window, and recycle evergreen posts.", icon: Megaphone, accent: "#f2cdcd" },
                { title: "Email & Automations", desc: "Custom sending domains, reusable templates, and reliable trigger-to-action workflows.", icon: Inbox, accent: "#a6e3a1" },
                { title: "Client Portal", desc: "Permission-scoped, branded workspace for shared findings, trend charts, and approvals.", icon: LayoutGrid, accent: "#fab387" },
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
                  <h3 className="mt-3 text-[14px] font-semibold tracking-tight text-zinc-900 sm:mt-4 sm:text-[15px] dark:text-zinc-100">
                    {c.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-zinc-500 dark:text-zinc-400">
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

            <div className="mt-6 flex justify-center">
              <Link
                to={cockpitDest}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-4 py-3 text-sm font-medium text-zinc-700 shadow-sm transition hover:bg-zinc-50 sm:w-auto sm:py-2 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {needsAgencySetup
                  ? "Finish agency setup"
                  : isReadySignedIn
                    ? "Open Cockpit"
                    : "Explore the cockpit"}{" "}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="border-y border-black/[0.06] bg-white px-4 py-8 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-12 lg:px-8">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 sm:grid-cols-3">
            {[
              { k: "Fast.", v: "Rendered crawls by default. Findings stream live into your workspace as pages complete.", icon: Zap },
              { k: "Ergonomic.", v: "⌘K command palette everywhere. Sparse cockpit and progressive disclosure — not widget walls.", icon: Command },
              { k: "Reliable.", v: "Immediate inline automations with background retry recovery and resilient publishing.", icon: ShieldCheck },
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
                <p className="mt-1.5 text-sm leading-6 text-zinc-500 dark:text-zinc-400">
                  {s.v}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="surfaces" className="bg-[#f6f6f3] px-4 py-10 dark:bg-[#121214] sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <SectionEyebrow>Surfaces</SectionEyebrow>
              <h2 className="mt-3 max-w-[520px] text-[26px] font-semibold leading-[1.05] tracking-[-0.03em] text-zinc-900 sm:text-3xl lg:text-4xl dark:text-white">
                Web. Desktop. Terminal. Phone. Equal.
              </h2>
              <p className="mt-3 max-w-[520px] text-[13px] leading-6 text-zinc-600 sm:mt-4 sm:text-sm dark:text-zinc-400">
                One real-time sync fabric across your browser cockpit, desktop agent companion,
                terminal operator workflows, and mobile approvals — no second-class viewers.
              </p>
              <ul className="mt-5 space-y-2.5 text-[13px] text-zinc-600 sm:mt-6 sm:space-y-3 sm:text-sm dark:text-zinc-400">
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Desktop app installs and monitors your local crawler daemon cleanly.
                </li>
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Per-agency agent tokens stored locally for secure job pickup and live presence.
                </li>
                <li className="flex gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900 dark:bg-white" />
                  Terminal and mobile surfaces share the same audit and approval loop.
                </li>
              </ul>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
                <Link
                  to={cockpitDest}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-4 py-3 text-sm font-medium text-white hover:bg-black sm:w-auto sm:py-2 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
                >
                  {needsAgencySetup
                    ? "Finish agency setup"
                    : isReadySignedIn
                      ? "Open app"
                      : "Get started"}{" "}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-4 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto sm:py-2 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  GitHub <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-[16px] border border-black/10 bg-white p-2 shadow-[0_20px_60px_rgba(0,0,0,0.10)] sm:rounded-[20px] dark:border-white/10 dark:bg-zinc-900 dark:shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Monitor className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Web — Cockpit
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Audit loop · live</p>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1.5 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300">200 OK</span>
                      <span className="ml-auto text-[10px] text-zinc-500 dark:text-zinc-400">/services</span>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1.5 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300">Issues: 12</span>
                      <span aria-hidden="true" className="ml-auto h-1 rounded bg-zinc-200 dark:bg-zinc-600" style={{ width: 36 }} />
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                      <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-sky-500 to-emerald-500" />
                    </div>
                  </div>
                </div>

                <div className="rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Activity className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Desktop — Agent
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Background service</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-white p-2 ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Local Agent
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800">
                        <span aria-hidden="true" className="h-1 w-1 rounded-full bg-emerald-500" />
                        running
                      </span>
                    </div>
                    <div className="mt-2 flex gap-1" aria-hidden="true">
                      <span className="h-1.5 flex-1 rounded-full bg-emerald-500" />
                      <span className="h-1.5 flex-1 rounded-full bg-emerald-500" />
                      <span className="h-1.5 flex-1 rounded-full bg-zinc-200 dark:bg-zinc-600" />
                    </div>
                    <p className="mt-1.5 text-[9px] leading-none text-zinc-500 dark:text-zinc-400">
                      2.4k urls · 0.8s avg
                    </p>
                  </div>
                </div>

                <div className="rounded-[12px] border border-black/5 bg-[#0a0a0a] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-800 ring-1 ring-white/10">
                      <Terminal className="h-3.5 w-3.5 text-zinc-300" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold leading-none text-white">TUI — Ops</p>
                      <p className="text-[11px] text-zinc-400">Keyboard-first</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-black p-2 font-mono text-[9px] leading-relaxed text-zinc-300 ring-1 ring-white/10">
                    <p className="text-zinc-400">&gt; mc crawl run --rendered</p>
                    <p>
                      <span className="text-emerald-400">✓</span> 2,431 pages
                    </p>
                    <p>
                      <span className="text-amber-400">●</span> 87 issues
                    </p>
                    <p className="text-sky-400">⌘K to palette</p>
                  </div>
                </div>

                <div className="rounded-[12px] border border-black/5 bg-[#fafaf8] p-3 sm:rounded-[14px] sm:p-4 dark:border-white/5 dark:bg-zinc-800">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-md bg-white ring-1 ring-black/5 dark:bg-zinc-700 dark:ring-white/10">
                      <Smartphone className="h-3.5 w-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                        Mobile — Triage
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">On-call</p>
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

        <section id="flight" className="bg-[#FCFCF9] px-4 py-10 dark:bg-[#09090b] sm:px-6 sm:py-16 lg:px-8">
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-2xl text-center">
              <SectionEyebrow>Walkthrough</SectionEyebrow>
              <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-3xl lg:text-4xl dark:text-white">
                Scroll to fly the agency.
              </h2>
              <p className="mt-3 px-2 text-[13px] leading-6 text-zinc-500 sm:px-0 sm:text-sm dark:text-zinc-400">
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

        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="bg-white px-4 py-10 dark:bg-zinc-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-[960px] text-center">
              <SectionEyebrow>Pricing</SectionEyebrow>
              <h2
                id="pricing-heading"
                className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-3xl dark:text-white"
              >
                Stop renting crawlers. Own the loop.
              </h2>
              <p className="mx-auto mt-3 max-w-[600px] text-[13px] leading-6 text-zinc-600 sm:text-sm dark:text-zinc-300">
                Deep technical audits, prioritized fix lists, dual CRM, and a branded client
                portal. Flat monthly agency plans with zero per-page crawl metering.
              </p>

              <ul
                role="list"
                className="mx-auto mt-8 grid max-w-[960px] grid-cols-1 gap-4 md:grid-cols-3"
              >
                {PLAN_TIERS.map((p) => {
                  const ctaLabel = isReadySignedIn
                    ? `Manage ${p.label}`
                    : `Choose ${p.label}`;
                  const ctaClass = p.featured
                    ? "mt-6 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-center text-sm font-semibold text-zinc-900 transition hover:bg-zinc-100 whitespace-normal dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
                    : "mt-6 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-black whitespace-normal dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100";

                  return (
                    <li
                      key={p.id}
                      className={`flex min-w-0 flex-col justify-between rounded-2xl border p-6 text-left ${
                        p.featured
                          ? "border-zinc-900 bg-zinc-900 text-white shadow-lg dark:border-white dark:bg-white dark:text-zinc-900"
                          : "border-black/10 bg-[#FCFCF9] text-zinc-900 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-100"
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3
                            className={`text-sm font-semibold uppercase tracking-[0.14em] ${
                              p.featured
                                ? "text-zinc-200 dark:text-zinc-700"
                                : "text-zinc-700 dark:text-zinc-200"
                            }`}
                          >
                            {p.label}
                          </h3>
                          {p.featured ? (
                            <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/25 dark:bg-zinc-900/10 dark:text-zinc-900 dark:ring-zinc-900/20">
                              Most popular
                            </span>
                          ) : null}
                        </div>

                        <p className="text-3xl font-bold tracking-tight tabular-nums">
                          ${p.priceMonthly}
                          <span
                            aria-hidden="true"
                            className={`text-sm font-medium ${
                              p.featured
                                ? "text-zinc-200 dark:text-zinc-700"
                                : "text-zinc-600 dark:text-zinc-300"
                            }`}
                          >
                            /mo
                          </span>
                          <span className="sr-only"> per month</span>
                        </p>

                        <p
                          className={`text-sm font-medium ${
                            p.featured
                              ? "text-white dark:text-zinc-900"
                              : "text-zinc-800 dark:text-zinc-100"
                          }`}
                        >
                          Up to {p.seats} team seats
                        </p>

                        <p
                          className={`text-xs leading-relaxed ${
                            p.featured
                              ? "text-zinc-200 dark:text-zinc-700"
                              : "text-zinc-600 dark:text-zinc-300"
                          }`}
                        >
                          {p.summary}
                        </p>
                      </div>

                      {needsAgencySetup ? (
                        <Link
                          to="/select-agency"
                          search={{ plan: p.id }}
                          className={ctaClass}
                        >
                          {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : isReadySignedIn ? (
                        <Link
                          to="/app/settings"
                          search={{ plan: p.id }}
                          className={ctaClass}
                        >
                          {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : (
                        <Link
                          to="/sign-up"
                          search={{ plan: p.id }}
                          className={ctaClass}
                        >
                          {ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>

              <p className="mt-6 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                No credit card required to explore your workspace. Upgrade, switch tiers, or cancel
                renewal anytime in the Stripe Billing Portal.{" "}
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
              <p className="text-center text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                Agency Workflow Proof
              </p>
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                {WORKFLOW_PROOF.map((item) => (
                  <article
                    key={item.title}
                    className="rounded-2xl border border-black/[0.07] bg-[#FCFCF9] p-5 text-left dark:border-white/10 dark:bg-zinc-800/60"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      {item.meta}
                    </p>
                    <h3 className="mt-2 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs leading-6 text-zinc-600 dark:text-zinc-400">
                      {item.body}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-black/[0.06] bg-[#f6f6f3] px-4 py-8 dark:border-white/10 dark:bg-zinc-900 sm:px-6 sm:py-14 lg:px-8">
          <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-6 text-center lg:flex-row lg:justify-between lg:text-left">
            <div>
              <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-zinc-900 sm:text-2xl lg:text-3xl dark:text-white">
                Take the short way.
              </h2>
              <p className="mt-2 text-[13px] text-zinc-500 sm:text-sm dark:text-zinc-400">
                Launch your agency cockpit in the browser today — add the local crawler daemon
                whenever you&apos;re ready.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Link
                to={cockpitDest}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-black sm:w-auto dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
              >
                {needsAgencySetup
                  ? "Finish agency setup"
                  : isReadySignedIn
                    ? "Open Cockpit"
                    : "Create agency"}{" "}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                View on GitHub
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white px-4 py-8 dark:bg-zinc-900 sm:px-6 sm:py-12 lg:px-8">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-6 text-sm sm:gap-8 lg:grid-cols-5">
          <div className="col-span-2 lg:col-span-1">
            <LogoLockup className="scale-[0.68] origin-left sm:scale-[0.72] [&_span]:!text-zinc-900 dark:[&_span]:!text-white" />
            <p className="mt-3 max-w-[220px] text-xs leading-5 text-zinc-500 dark:text-zinc-400">
              Mission Control OS — the operating system for local SEO and digital agencies.
            </p>
            <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">© 2026 Hustle Launch</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
              Product
            </p>
            <ul className="mt-3 space-y-2 text-zinc-500 dark:text-zinc-400">
              <li>
                <a href="#capabilities" className="hover:text-zinc-900 dark:hover:text-white">
                  Capabilities
                </a>
              </li>
              <li>
                <a href="#surfaces" className="hover:text-zinc-900 dark:hover:text-white">
                  Surfaces
                </a>
              </li>
              <li>
                <a href="#flight" className="hover:text-zinc-900 dark:hover:text-white">
                  Audit Walkthrough
                </a>
              </li>
              <li>
                <Link to="/portal" className="hover:text-zinc-900 dark:hover:text-white">
                  Client Portal
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
              Platform
            </p>
            <ul className="mt-3 space-y-2 text-zinc-500 dark:text-zinc-400">
              <li>
                <Link to={cockpitDest} className="hover:text-zinc-900 dark:hover:text-white">
                  Cockpit
                </Link>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-900 dark:hover:text-white"
                >
                  Desktop Agent
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-900 dark:hover:text-white"
                >
                  GitHub
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
              Company &amp; Legal
            </p>
            <ul className="mt-3 space-y-2 text-zinc-500 dark:text-zinc-400">
              <li>
                <a href="#pricing" className="hover:text-zinc-900 dark:hover:text-white">
                  Plans
                </a>
              </li>
              <li>
                <a href="mailto:sales@hustlelaunch.com" className="hover:text-zinc-900 dark:hover:text-white">
                  Contact
                </a>
              </li>
              <li>
                <Link to="/terms" className="hover:text-zinc-900 dark:hover:text-white">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-zinc-900 dark:hover:text-white">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/refunds" className="hover:text-zinc-900 dark:hover:text-white">
                  Refund Policy
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-900 dark:text-white">
              Get started
            </p>
            <ul className="mt-3 space-y-2 text-zinc-500 dark:text-zinc-400">
              <li>
                <Link to="/sign-up" className="hover:text-zinc-900 dark:hover:text-white">
                  Create agency
                </Link>
              </li>
              <li>
                <Link to="/sign-in" className="hover:text-zinc-900 dark:hover:text-white">
                  Log in
                </Link>
              </li>
              <li>
                <Link to="/select-agency" className="hover:text-zinc-900 dark:hover:text-white">
                  Select agency
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
