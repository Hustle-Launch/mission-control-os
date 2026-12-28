/**
 * Pure marketing copy, comparison matrix, and FAQ single source of truth.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, SEO JSON-LD, and bun unit tests.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import { PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";
import type { PlanAttributionSource } from "./plan-intent";

export type FaqItem = {
  readonly question: string;
  readonly answer: string;
};

export type ComparisonRow = {
  readonly id: string;
  readonly category: "Seats & Access" | "Technical SEO & AEO" | "CRM, Delivery & Operations";
  readonly feature: string;
  readonly detail: string;
  readonly values: Record<PlanId, string>;
};

export type StackReplacementItem = {
  readonly id: string;
  readonly replaces: string;
  readonly pain: string;
  readonly moduleName: string;
  readonly capability: string;
};

export type CrawlerCheckGroup = {
  readonly id: string;
  readonly title: string;
  readonly checks: ReadonlyArray<string>;
};

export const PRICING_PAGE_META = {
  title: "Pricing — Mission Control OS Agency Plans ($99 / $299 / $699)",
  description:
    "Flat monthly agency plans ($99 / $299 / $699) with every module included, zero crawl fees, an interactive ROI worksheet, and $0 Client Portal seats.",
  ogImage: "/og/pricing.png" as const,
  ogImageAlt:
    "Mission Control OS Pricing — Starter $99/mo (3 seats), Agency Pro $299/mo (15 seats), Enterprise $699/mo (100 seats) + unlimited Client Portal users.",
} as const;

export const FOR_AGENCIES_PAGE_META = {
  title: "Mission Control OS for SEO & Digital Agencies",
  description:
    "Replace fragmented agency stacks with local Rust SEO/AEO audits, Dual CRM, $0 Client Portal, interactive stack builder, and launch checklist.",
  ogImage: "/og/for-agencies.png" as const,
  ogImageAlt:
    "Mission Control OS for SEO and Digital Agencies — replace disconnected crawlers, CRMs, task boards, and static client reporting inside one cockpit.",
} as const;

export const PLAN_CATALOG_LIST = PLAN_ORDER.map((id) => PLANS[id]);

/**
 * Feature comparison rows grounded strictly in implemented `origin/main` behavior.
 * Every core module is included on all paid plans; tiers scale by Clerk-synced staff seat capacity.
 */
export const COMPARISON_ROWS: ReadonlyArray<ComparisonRow> = [
  {
    id: "team-seats",
    category: "Seats & Access",
    feature: "Agency staff seats",
    detail: "Active org members + pending staff invites, synced automatically to Clerk Organizations.",
    values: {
      starter: `Up to ${PLANS.starter.seats} seats`,
      pro: `Up to ${PLANS.pro.seats} seats`,
      enterprise: `Up to ${PLANS.enterprise.seats} seats`,
    },
  },
  {
    id: "client-portal-users",
    category: "Seats & Access",
    feature: "External Client Portal users",
    detail: "Permission-scoped portal grants outside your Clerk staff org — never consume staff seats.",
    values: {
      starter: "Unlimited (outside staff seats)",
      pro: "Unlimited (outside staff seats)",
      enterprise: "Unlimited (outside staff seats)",
    },
  },
  {
    id: "client-workspaces",
    category: "Seats & Access",
    feature: "Client workspaces, locations & sites",
    detail: "Self Client auto-created on signup plus unlimited external clients, locations, and origins.",
    values: {
      starter: "Unlimited",
      pro: "Unlimited",
      enterprise: "Unlimited",
    },
  },
  {
    id: "mc-agent-crawler",
    category: "Technical SEO & AEO",
    feature: "Local Rust mc-agent crawler",
    detail: "Runs via the companion desktop/local agent with configurable per-run page caps and zero per-page fees. Uses local Playwright for rendered + Core Web Vitals checks when available, falling back to fast HTTP crawls.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "seo-aeo-checks",
    category: "Technical SEO & AEO",
    feature: "Technical SEO, AEO & accessibility checks",
    detail: "Broken links, off-origin canonicals, noindex, missing/duplicate titles, H1/meta/thin content, missing structured data, OpenGraph, hreflang, missing alt/lang, mixed content, and Core Web Vitals.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "audit-workflows",
    category: "Technical SEO & AEO",
    feature: "Issue clustering, run diffs & scheduled crawls",
    detail: "Fix-next prioritization, run-to-run comparisons, internal link-graph structure, recurring crawl schedules, and browser sample audits (demo).",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "dual-crm",
    category: "CRM, Delivery & Operations",
    feature: "Dual Agency CRM & Client CRM + Pipeline",
    detail: "Separate agency sales pipeline and per-client contacts, companies, and conversations; marking an agency deal won creates a delivery client.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "tasks-reports",
    category: "CRM, Delivery & Operations",
    feature: "Delivery tasks, projects & saved reports",
    detail: "Promote audit findings straight into client projects and export saved audit snapshots and open findings as CSV.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "client-portal",
    category: "CRM, Delivery & Operations",
    feature: "Isolated Client Portal",
    detail: "Permission-scoped portal at /portal for shared findings, audit health trends over time, client contacts, and CSV exports.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "social-automations",
    category: "CRM, Delivery & Operations",
    feature: "Social approval calendar, templates & automations",
    detail:
      "Look-ahead social approval calendar, reusable email/SMS templates, trigger-to-action workflows with Trigger.dev recovery handoffs, and SSRF-hardened HTTPS-only outbound webhooks.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
  {
    id: "billing-portal",
    category: "CRM, Delivery & Operations",
    feature: "Self-serve Stripe Billing Portal",
    detail: "Upgrade, downgrade, update payment methods, inspect invoices, or cancel renewal anytime with transparent Stripe proration.",
    values: {
      starter: "Included",
      pro: "Included",
      enterprise: "Included",
    },
  },
];

/**
 * Distinct, concise Q&As for `/` (general overview intent).
 * Rendered 1:1 in SSR DOM and `FAQPage` JSON-LD.
 */
export const LANDING_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "What is Mission Control OS?",
    answer:
      "Mission Control OS is a multi-tenant operating system built for local SEO and digital agencies. It combines local technical SEO crawling, prioritized issue clustering, partitioned Agency and Client CRMs, delivery projects, a social approval calendar, and an isolated Client Portal inside one keyboard-first web cockpit.",
  },
  {
    question: "How does the local crawler avoid per-page fees?",
    answer:
      "Instead of metering cloud crawl credits per URL, the Rust mc-agent companion runs crawls on your own machine with configurable page caps and streams structured findings live into Mission Control OS. Raw crawl artifacts stay local while your team triages issues in the cloud workspace.",
  },
  {
    question: "Do I need a credit card to explore Mission Control OS?",
    answer:
      "No. You can create an agency workspace in Mission Control OS without entering a credit card. Your account automatically provisions a Self Client workspace so you can explore the cockpit, add your site URL to run a sample audit demo, and organize clients before starting a paid subscription in Billing & Settings.",
  },
  {
    question: "How does Mission Control OS keep agency and client data separate?",
    answer:
      "Mission Control OS isolates every agency inside its own Clerk Organization with Admin and Member roles, separates your agency sales CRM from each client's contacts and projects, and grants external client stakeholders access strictly through an isolated Client Portal outside your staff organization.",
  },
];

/**
 * Distinct, agency-buyer Q&As for `/pricing` (billing, seats, refunds, crawl economics).
 * Rendered 1:1 in SSR DOM and `FAQPage` JSON-LD.
 */
export const PRICING_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "What is the difference between Starter, Agency Pro, and Enterprise?",
    answer:
      `Every Mission Control OS subscription includes the full suite of agency modules with no per-page crawl fees. Plans scale cleanly by team seat allowance synced automatically to your Clerk Organization: Starter ($${PLANS.starter.priceMonthly}/mo) includes up to ${PLANS.starter.seats} seats, Agency Pro ($${PLANS.pro.priceMonthly}/mo) includes up to ${PLANS.pro.seats} seats, and Enterprise ($${PLANS.enterprise.priceMonthly}/mo) includes up to ${PLANS.enterprise.seats} seats.`,
  },
  {
    question: "Do external Client Portal users count toward my agency staff seats?",
    answer:
      "No. Client Portal users are granted permission-scoped access to specific client workspaces in Mission Control OS without joining your Clerk staff organization, so they never consume your staff seat limit. Active staff members and pending staff invitations do count toward your organization seat allowance.",
  },
  {
    question: "Are there per-page crawl fees or hidden limits on client workspaces?",
    answer:
      "No per-page crawl metering and no artificial cap on client workspaces, locations, or website origins. The local Rust mc-agent runs on your hardware with configurable per-run page caps, using local Playwright for rendered crawls and Core Web Vitals when available and falling back to fast HTTP crawls otherwise.",
  },
  {
    question: "Can I explore the cockpit before entering payment details?",
    answer:
      "Yes. Sign up without a credit card to create your agency organization and automatic Self Client workspace. You can explore every module, add your site URL to run the built-in sample audit demo in the browser, and activate Starter, Agency Pro, or Enterprise via Stripe Checkout inside Billing & Settings whenever you are ready.",
  },
  {
    question: "How do upgrades, downgrades, and proration work?",
    answer:
      "Workspace Admins manage plan changes directly through the Stripe Customer Billing Portal in Billing & Settings. Stripe calculates any proration or credit adjustment transparently before you confirm, and Mission Control OS automatically syncs your updated team seat limit to your Clerk Organization.",
  },
  {
    question: "How do cancellations and refunds work?",
    answer:
      "Admins can cancel subscription renewal anytime from Billing & Settings or the Stripe Customer Billing Portal so you are not billed on the next cycle. For billing errors, duplicate charges, or an unresolved onboarding issue within 14 days of your initial paid charge, email billing@hustlelaunch.com per our Refund & Cancellation Policy.",
  },
  {
    question: "How is subscription payment processing secured?",
    answer:
      "All checkouts, invoices, card updates, and cancellations run directly through Stripe Checkout and the Stripe Customer Billing Portal. Mission Control OS never stores raw credit card numbers and verifies signed Stripe webhooks before updating subscription status and Clerk seat caps.",
  },
  {
    question: "Can we estimate per-location costs and share a stack proposal internally before subscribing?",
    answer:
      `Yes. Use the interactive ROI worksheet (#roi-worksheet) on /pricing or /compare to enter your actual monthly invoices (all five categories default to $0 with zero invented vendor estimates), calculate effective cost per client location against Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo), and copy a partner-ready Markdown summary purely in your browser with zero data transmitted.`,
  },
];

/**
 * Distinct, stack-consolidation & architecture Q&As for `/for-agencies`.
 * Rendered 1:1 in SSR DOM and `FAQPage` JSON-LD.
 */
export const FOR_AGENCIES_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "Which agency tools does Mission Control OS replace?",
    answer:
      "Mission Control OS consolidates metered technical SEO crawlers, disconnected agency and client CRMs, ad-hoc audit spreadsheets, static emailed client reports, social approval queues, and workflow webhook glue into one real-time workspace built on Convex, Clerk Organizations, and Stripe.",
  },
  {
    question: "What technical SEO and AEO defects does the Rust mc-agent detect?",
    answer:
      "The Rust mc-agent checks broken links, off-origin canonicals, noindex directives, missing or duplicate titles, H1 and meta description issues, thin content, missing structured data for search and answer engines, OpenGraph, hreflang, accessibility attributes like missing alt and html lang, mixed content, and Core Web Vitals when Playwright is installed locally.",
  },
  {
    question: "Can we test Mission Control OS before pairing the desktop crawler agent?",
    answer:
      "Yes. Immediately after creating your agency workspace in the browser, Mission Control OS provisions your Self Client and lets you add your site URL and run a sample audit demo in the Audit workspace to inspect issue clusters, Fix Next rankings, and task promotion before pairing the local crawler companion.",
  },
  {
    question: "How does agency CRM to client delivery handoff work?",
    answer:
      "Your agency pipeline stays partitioned from client workspaces so prospective sales data never leaks into client accounts. When you mark an agency opportunity won in the Pipeline or CRM module, Mission Control OS converts it into a delivery Client workspace ready for locations, sites, audits, and projects.",
  },
  {
    question: "How do clients view audit progress without accessing internal agency notes?",
    answer:
      "Admins invite client stakeholders by email from Client Portal setup. Clients sign in at /portal outside your staff organization and only see explicitly shared audit findings, site health trend snapshots, client contacts, and CSV exports—never internal tasks, deals, or other clients.",
  },
  {
    question: "How can our operations team plan a zero-downtime agency migration before switching?",
    answer:
      "Use the interactive Stack Consolidation Builder (#stack-consolidation) — which links directly to the #roi-worksheet proposal calculator — and the Agency Switch & Launch Readiness Checklist (#migration-checklist) on /for-agencies and /docs to scope replaced workflows, verify local Rust mc-agent and /portal readiness steps, copy a partner-ready Markdown readiness summary purely client-side, and onboard one client at a time without halting live delivery.",
  },
];

export const STACK_REPLACEMENTS: ReadonlyArray<StackReplacementItem> = [
  {
    id: "crawler",
    replaces: "Metered cloud SEO crawlers",
    pain: "Per-URL crawl credits punish agencies auditing large multi-location client sites every month.",
    moduleName: "Local Rust mc-agent + Audit Cockpit",
    capability:
      "Run crawls on your own machine with configurable page caps, zero per-page fees, rendered + Core Web Vitals checks when local Playwright is installed, and automatic HTTP fallback.",
  },
  {
    id: "crm",
    replaces: "Single-tenant CRM + spreadsheet hacks",
    pain: "Mixing agency sales prospects with client contacts risks embarrassing cross-client bleed.",
    moduleName: "Partitioned Agency CRM + Client CRM",
    capability:
      "Separate agency deals, contacts, and companies from per-client CRM workspaces. Convert a won agency deal into a delivery Client workspace in one step.",
  },
  {
    id: "portal",
    replaces: "Static PDF exports & messy email threads",
    pain: "Clients ask what changed since last month while agency teams rebuild slide decks manually.",
    moduleName: "Isolated Client Portal (/portal)",
    capability:
      "Grant external stakeholders scoped portal access outside your Clerk staff org to view shared findings, health trends over time, contacts, and CSV exports.",
  },
  {
    id: "delivery",
    replaces: "Disconnected audit CSVs & task boards",
    pain: "Technical SEO findings stall in spreadsheets instead of moving into assigned delivery work.",
    moduleName: "Fix Next + Projects & Tasks",
    capability:
      "Cluster findings by type and severity, compare crawl runs side by side, inspect site link-graph depth, and promote defects into client tasks in one click.",
  },
  {
    id: "social-ops",
    replaces: "Scattered social calendars & fragile zaps",
    pain: "Approvals, templates, and webhooks live across four logins with no shared audit trail.",
    moduleName: "Social Calendar, Automations & Activity Log",
    capability:
      "Manage look-ahead social approvals, reusable email/SMS templates, trigger-to-action workflows with Trigger.dev durable recovery handoffs, and SSRF-hardened HTTPS-only outbound webhooks.",
  },
  {
    id: "tenancy",
    replaces: "Manual role juggling & per-tool seat bills",
    pain: "Adding teammates or rotating access across half a dozen SaaS tools slows agency onboarding.",
    moduleName: "Clerk Multi-Tenant Orgs + Stripe Seat Sync",
    capability:
      "Enforce Admin vs Member RBAC inside Clerk Organizations with automatic seat-cap sync from Stripe Checkout and the Stripe Customer Billing Portal.",
  },
];

export const CRAWLER_CHECK_GROUPS: ReadonlyArray<CrawlerCheckGroup> = [
  {
    id: "indexation",
    title: "Crawlability & Indexation",
    checks: [
      "Broken links & non-200 targets",
      "Off-origin canonical tags",
      "Accidental noindex directives",
      "Internal link-graph depth mapping",
    ],
  },
  {
    id: "aeo-metadata",
    title: "On-Page SEO & AEO Signals",
    checks: [
      "Missing structured data (JSON-LD / schema)",
      "Missing, duplicate, short, or long titles",
      "Missing, empty, or multiple H1 headings",
      "Missing meta descriptions, OpenGraph, hreflang & thin content",
    ],
  },
  {
    id: "cwv-a11y",
    title: "Performance, Security & Accessibility",
    checks: [
      "Core Web Vitals (LCP, CLS, FCP, TTFB) with local Playwright",
      "Render-blocking scripts & unsized images",
      "Missing alt attributes, html lang, viewport & charset",
      "Mixed HTTP/HTTPS content detection",
    ],
  },
];

export type UseCaseSlug =
  | "local-seo-audits"
  | "aeo-and-ai-search-audits"
  | "agency-client-portal"
  | "dual-agency-and-client-crm"
  | "social-approvals-and-reporting"
  | "multi-surface-agency-operations";

export type UseCaseHighlight = {
  readonly title: string;
  readonly body: string;
  readonly badge: string;
};

export type UseCaseStep = {
  readonly step: string;
  readonly title: string;
  readonly detail: string;
};

export type UseCaseSpec = {
  readonly slug: UseCaseSlug;
  readonly path: `/use-cases/${UseCaseSlug}`;
  readonly ogImage: `/og/${UseCaseSlug}.png`;
  readonly ogImageAlt: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly breadcrumbLabel: string;
  readonly eyebrow: string;
  readonly navLabel: string;
  readonly hubSummary: string;
  readonly headline: string;
  readonly subheadline: string;
  readonly problemHeading: string;
  readonly problemBody: string;
  readonly highlights: ReadonlyArray<UseCaseHighlight>;
  readonly workflowSteps: ReadonlyArray<UseCaseStep>;
  readonly proofPoints: ReadonlyArray<string>;
  readonly faqs: ReadonlyArray<FaqItem>;
  readonly attributionSource: PlanAttributionSource;
  readonly relatedCompareSlug: CompareSlug;
  readonly secondaryCompareSlug?: CompareSlug;
};

export const USE_CASES_HUB_META = {
  title: "Agency Use Cases — Mission Control OS",
  description:
    "Filter six Mission Control OS agency workflows with interactive previews: local SEO crawls, AEO readiness, dual CRM, /portal, and social ops.",
  ogImage: "/og/use-cases.png" as const,
  ogImageAlt:
    "Mission Control OS Agency Use Cases — Local SEO Crawls, AEO Readiness Audits, Isolated Client Portal, Dual CRM, Social Approvals, and Multi-Surface Ops.",
} as const;

export const USE_CASES_HUB_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "Are all six agency workflows included in every Mission Control OS plan?",
    answer:
      `Yes. Local Rust mc-agent technical SEO crawls, AEO readiness audits, the isolated Client Portal, partitioned Agency and Client CRMs, the look-ahead social calendar and reporting suite, and multi-surface cockpit operations are included on Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo). Plans scale solely by agency staff seats.`,
  },
  {
    question: "Can an agency adopt one workflow first and expand into the rest later?",
    answer:
      "Yes. Many teams start by running the browser sample audit demo or pairing the local Rust mc-agent for technical SEO and AEO audits on their Self Client workspace, then turn on Dual CRM pipelines, delivery projects, Client Portal invitations, and social calendars inside the same workspace as clients onboard.",
  },
  {
    question: "How does Mission Control OS keep agency operations isolated across client accounts?",
    answer:
      "Every agency runs inside its own Clerk Organization with Admin and Member roles. Inside Convex, your Agency CRM stays separated from per-client CRMs, delivery projects are scoped by client, and external client stakeholders authenticate into /portal via explicit per-client portal grants without joining your staff organization.",
  },
  {
    question: "Can we test these workflows before adding a credit card?",
    answer:
      "Yes. Create an agency workspace free without entering payment details. Your Self Client workspace is provisioned automatically so you can inspect the Audit cockpit sample demo, Dual CRM, Tasks & Projects, Social Calendar, Reports, and Automations before subscribing via Stripe Checkout.",
  },
  {
    question: "Can we preview all six agency workflows and size our stack ROI without signing in?",
    answer:
      "Yes. Filter the six workflows by goal on /use-cases to jump straight into zero-login interactive previews (#crawl-preview, #aeo-preview, #portal-preview, #crm-preview, #social-preview, and #surfaces-preview) — every preview links directly to #roi-worksheet on /compare to benchmark your current monthly invoices against flat seat-based pricing, and the Local SEO and AEO pages link straight into #cli-builder on /docs.",
  },
];

export const USE_CASE_SPECS: Record<UseCaseSlug, UseCaseSpec> = {
  "local-seo-audits": {
    slug: "local-seo-audits",
    path: "/use-cases/local-seo-audits",
    ogImage: "/og/local-seo-audits.png",
    ogImageAlt:
      "Mission Control OS Local Technical SEO Crawls — Rust mc-agent, Playwright Core Web Vitals, link-graph depth, run diffs, and zero per-page fees.",
    metaTitle: "Local Technical SEO Crawls — Mission Control OS",
    metaDescription:
      "Run local Rust mc-agent technical SEO crawls with zero per-page fees, Playwright Core Web Vitals, HTTP fallback, link-graph depth, and run diffs.",
    breadcrumbLabel: "Local SEO Audits",
    eyebrow: "Local Rust SEO Crawler",
    navLabel: "Local Technical SEO Crawls",
    hubSummary:
      "Execute site crawls on your own hardware with the Rust mc-agent — Playwright Core Web Vitals + HTTP fallback, zero per-page fees, link-graph depth, run diffs, and recurring schedules.",
    headline: "Local technical SEO crawls with zero per-page crawl metering.",
    subheadline:
      "Queue on-demand or recurring crawls from your web cockpit and execute them on your own machine with the Rust mc-agent companion. Stream prioritized findings live into Convex while keeping raw crawl artifacts local.",
    problemHeading: "Stop paying cloud crawl credit taxes on multi-location client sites",
    problemBody:
      "Traditional SaaS crawlers charge per URL crawled or lock Core Web Vitals checks behind top-tier add-ons. Mission Control OS moves execution to your own hardware via the local Rust mc-agent with CLI --max-pages caps, then gives your agency a real-time triage cockpit in the browser.",
    highlights: [
      {
        badge: "Rust mc-agent",
        title: "Playwright CWV + automatic HTTP fallback",
        body: "Run rendered crawls with Core Web Vitals sampling (LCP, CLS, FCP, TTFB on the origin and up to 4 shallow pages) whenever local Playwright is available, automatically falling back to fast HTTP crawling without a browser.",
      },
      {
        badge: "Zero metering",
        title: "CLI --max-pages caps & logged robots override",
        body: "Run local crawls with CLI-configurable --max-pages caps and zero per-page SaaS fees, plus an explicit, logged robots.txt override toggle in /app/audit when auditing authorized staging sites.",
      },
      {
        badge: "Triage engine",
        title: "Issue clustering & Fix Next prioritization",
        body: "Cluster broken links, canonical, noindex, title, mixed content, and Core Web Vitals findings by type and severity, then work straight down the Fix Next priority queue.",
      },
      {
        badge: "Verification",
        title: "Run-to-run diffs, link graph & recurring schedules",
        body: "Compare consecutive crawl snapshots side by side, inspect internal link-graph depth (up to 200 nodes and 500 edges), set recurring crawl schedules (1–720 hour intervals), and promote findings into client tasks.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Add client locations & website origins",
        detail:
          "Organize multi-location clients cleanly under Client -> Location -> Website Origin, or start immediately on your auto-provisioned Self Client workspace.",
      },
      {
        step: "02",
        title: "Queue on-demand, scheduled, or sample audits",
        detail:
          "Preview the Audit workspace right away with the built-in browser sample audit demo, or pair the local Rust mc-agent with a per-agency token to execute rendered CWV and HTTP crawls on 1–720 hour schedules.",
      },
      {
        step: "03",
        title: "Cluster issues, compare runs & ship fixes",
        detail:
          "Filter findings by severity, inspect Fix Next and site link-graph depth, promote defects into client tasks with one click, save agency report snapshots, and selectively share approved findings to /portal.",
      },
    ],
    proofPoints: [
      "Detects broken links, off-origin canonicals, accidental noindex, duplicate/missing titles, mixed HTTP/HTTPS content, unsized images, render-blocking head scripts, and Playwright Core Web Vitals (LCP, CLS, FCP, TTFB).",
      "Raw HTML and CWV measurement artifacts remain local on the machine running mc-agent while structured findings and health metrics stream into Convex.",
      "Bulk triage actions let teams update finding status or toggle Client Portal visibility across multiple issues at once.",
    ],
    faqs: [
      {
        question: "How does mc-agent handle JavaScript-rendered pages and Core Web Vitals?",
        answer:
          "When local Playwright is available on the machine running mc-agent, crawl runs in CWV or rendered mode render pages with Chromium and sample LCP, CLS, FCP, and TTFB metrics across the origin and up to 4 shallow pages. When Playwright is not installed, mc-agent automatically falls back to fast HTTP crawling without aborting the audit.",
      },
      {
        question: "Can we audit staging or restricted client sites with robots.txt rules?",
        answer:
          "Yes. Crawl runs respect robots.txt by default and include an explicit, logged robots-override toggle inside the Audit workspace for authorized audits of staging or client-owned domains.",
      },
      {
        question: "What happens after a crawl finishes in Mission Control OS?",
        answer:
          "Findings stream into your site's Audit cockpit with automated issue clusters, Fix Next prioritization, run-to-run snapshot comparisons, and an interactive internal link-graph depth view. You can promote findings straight into client delivery tasks, save a report snapshot, export CSV, or share selected findings to the Client Portal.",
      },
      {
        question: "Do I have to install the local Rust agent before trying the Audit cockpit?",
        answer:
          "No. After signing up free, add a website URL to your Self Client workspace and click Run sample audit (demo) in the browser to preview findings, health charts, link-graph structure, and portal sharing before pairing mc-agent.",
      },
    ],
    attributionSource: "use_case_seo_audits",
    relatedCompareSlug: "mission-control-os-vs-screaming-frog-and-semrush",
    secondaryCompareSlug: "mission-control-os-vs-brightlocal-and-whitespark",
  },
  "aeo-and-ai-search-audits": {
    slug: "aeo-and-ai-search-audits",
    path: "/use-cases/aeo-and-ai-search-audits",
    ogImage: "/og/aeo-and-ai-search-audits.png",
    ogImageAlt:
      "Mission Control OS AEO and AI-Search Readiness Audits — JSON-LD structured data detection, semantic headings, rendered vs HTTP crawlability, and zero per-page fees.",
    metaTitle: "AEO & AI-Search Readiness Audits — Mission Control OS",
    metaDescription:
      "Audit JSON-LD structured data, semantic headings, canonicals, thin content, and rendered vs HTTP extractability locally with zero per-page fees.",
    breadcrumbLabel: "AEO & AI Search",
    eyebrow: "Answer Engine & AI-Search Readiness",
    navLabel: "AEO & AI-Search Readiness Audits",
    hubSummary:
      "Verify technical AEO crawlability on your own hardware: detect missing JSON-LD structured data, thin content, broken heading hierarchy, canonical/noindex traps, and raw HTTP vs Playwright extractability.",
    headline: "Technical AEO & AI-search crawlability audits run on your own hardware.",
    subheadline:
      "Catch the structural defects that prevent search engines and AI answer crawlers from parsing client pages — missing JSON-LD structured data, empty or duplicate headings, thin content, and JS-only markup — with zero per-page crawl fees.",
    problemHeading: "Fix the crawlability gaps that keep client pages out of AI answers",
    problemBody:
      "Many AI retrieval bots fetch raw HTML without executing heavy client-side JavaScript, and answer engines lean heavily on clear semantic structure, canonical signals, and structured data. Mission Control OS inspects every crawled page locally with Rust mc-agent so your agency can verify technical AEO readiness across every client domain.",
    highlights: [
      {
        badge: "Entity signals",
        title: "Structured data & social/locale metadata checks",
        body: "Flags pages missing JSON-LD (application/ld+json) or microdata (itemtype=), missing og:title preview tags, missing hreflang/alternate links on root and locale-entry pages, missing html lang, charset, viewport, and favicon declarations.",
      },
      {
        badge: "Semantic clarity",
        title: "Heading hierarchy, titles, meta & thin content",
        body: "Surfaces missing, empty, or multiple H1 tags, missing or duplicate titles (plus titles shorter than 10 or longer than 60 characters), missing meta descriptions, thin content under 200 text characters, and images missing alt attributes.",
      },
      {
        badge: "Raw vs rendered",
        title: "HTTP-only vs Playwright-rendered crawl modes",
        body: "Compare raw HTTP crawl output (matching non-JS retrieval bots) against Playwright-rendered Chromium crawls on your own machine, while also flagging off-origin canonicals, accidental noindex directives, and mixed HTTP/HTTPS assets.",
      },
      {
        badge: "Speed & delivery",
        title: "CWV heuristics, Fix Next & Client Portal proof",
        body: "Detects unsized images (CLS risk), render-blocking head scripts, and missing lazy loading on image-heavy pages, then clusters findings into Fix Next priorities, client delivery tasks, saved /app/reports snapshots, and shared /portal trends.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Run local AEO crawlability checks without URL credits",
        detail:
          "Queue rendered CWV or raw HTTP crawls from /app/audit and execute them locally via Rust mc-agent with CLI --max-pages caps, keeping raw HTML artifacts on your own machine.",
      },
      {
        step: "02",
        title: "Prioritize missing schema, heading & thin-content clusters",
        detail:
          "Review automated issue clusters and Fix Next rankings to spot sitewide JSON-LD gaps, duplicate titles, thin service pages, off-origin canonicals, and accidental noindex tags first.",
      },
      {
        step: "03",
        title: "Verify remediation across recurring runs & share proof",
        detail:
          "Promote critical AEO findings into client tasks in /app/tasks, compare consecutive crawl runs after deploying fixes on 1–720 hour schedules, archive CSV snapshots in /app/reports, and share verified progress in /portal.",
      },
    ],
    proofPoints: [
      "Audits verified crawl.rs signals: missing_structured_data (JSON-LD or microdata presence), missing_og_title, missing_hreflang (root/locale-entry pages), missing_html_lang, missing_charset, missing_viewport, missing_h1/empty_h1/multiple_h1, missing/duplicate/short/long titles, missing_meta_description, thin_content, missing_alt, canonical_off_origin, noindex, mixed_content, and CWV checks.",
      "Supports http_only, rendered, and cwv execution modes locally so agencies can test both non-JS bot HTML extractability and rendered DOM health.",
      "Honest scope boundary: Mission Control OS audits technical crawlability and structured-data readiness on client sites; it does not track live ChatGPT/Perplexity citation share or external keyword rankings.",
    ],
    faqs: [
      {
        question: "What AEO and AI-search readiness checks are built into mc-agent today?",
        answer:
          "Rust mc-agent checks every crawled page for JSON-LD (application/ld+json) or microdata (itemtype=) presence, missing/empty/multiple H1 headings, missing/duplicate/short/long titles, missing meta descriptions, thin content (<200 text characters), missing alt text, off-origin canonicals, accidental noindex tags, missing og:title, missing html lang/charset/viewport, root/locale-entry hreflang, mixed content, and Core Web Vitals heuristics.",
      },
      {
        question: "Why does running both HTTP-only and Playwright-rendered crawls matter for AEO?",
        answer:
          "Many AI retrieval crawlers fetch raw HTML without executing JavaScript bundles. Because mc-agent supports both http_only mode and local Playwright rendered/cwv modes on your own hardware, agencies can quickly see when critical headings, text, or JSON-LD scripts are missing from initial HTML.",
      },
      {
        question: "Does Mission Control OS track live ChatGPT or Perplexity brand citations?",
        answer:
          "No. Mission Control OS focuses on technical site crawlability, structured-data presence, semantic hygiene, issue triage, delivery tasks, and client reporting. Agencies that want third-party AI prompt-share tracking or keyword rank databases can pair a specialized monitoring tool alongside Mission Control OS.",
      },
      {
        question: "Can we automate recurring AEO readiness checks after launching site updates?",
        answer:
          "Yes. Inside /app/audit you can configure recurring crawl schedules (1–720 hour intervals) per client website origin, compare consecutive run snapshots to confirm defects dropped, save immutable snapshots in /app/reports, and selectively share resolved findings to /portal.",
      },
    ],
    attributionSource: "use_case_aeo_audits",
    relatedCompareSlug: "mission-control-os-vs-ahrefs-and-sitebulb",
  },
  "agency-client-portal": {
    slug: "agency-client-portal",
    path: "/use-cases/agency-client-portal",
    ogImage: "/og/agency-client-portal.png",
    ogImageAlt:
      "Mission Control OS Isolated Agency Client Portal — unlimited external client stakeholders outside Clerk staff seats, shared findings, health trends, and CSV exports.",
    metaTitle: "Isolated Agency Client Portal — Mission Control OS",
    metaDescription:
      "Give unlimited external client stakeholders isolated /portal access outside agency staff seats for shared audit findings, trends, and CSV exports.",
    breadcrumbLabel: "Client Portal",
    eyebrow: "Isolated Client Portal",
    navLabel: "Isolated Agency Client Portal",
    hubSummary:
      "Invite unlimited external client stakeholders to a permission-scoped /portal outside your Clerk staff seats ($0 extra) to inspect shared audit findings, health trends, contacts, and CSV exports.",
    headline: "An isolated Client Portal outside your agency staff seat bill.",
    subheadline:
      "Give every client stakeholder live visibility into explicitly shared audit findings, site health trend sparklines, workspace contacts, and CSV exports at /portal without adding them to your Clerk staff organization.",
    problemHeading: "End per-client seat penalties and static emailed PDF decks",
    problemBody:
      "Per-user SaaS pricing punishes agencies for inviting client executives, developers, and location managers—forcing teams back to static slide decks and stale spreadsheets. Mission Control OS isolates external stakeholders at /portal with server-side Convex grants at $0 extra on every tier.",
    highlights: [
      {
        badge: "Unlimited portal users",
        title: "Permission-scoped /portal outside staff seats",
        body: "Agency Admins invite or revoke external stakeholders by email from /app/portal. Stakeholders authenticate into /portal via Convex portal grants outside your Clerk staff organization, so they never consume agency staff seats.",
      },
      {
        badge: "Curated visibility",
        title: "Explicit per-finding sharing & bulk controls",
        body: "Nothing leaks to clients automatically. Agency staff explicitly toggle which technical audit findings are shared to /portal (individually or in bulk from /app/audit), keeping raw triage notes and internal tasks private.",
      },
      {
        badge: "Live trends & CSV",
        title: "Site health sparklines, contacts & CSV downloads",
        body: "Inside /portal, stakeholders filter shared findings by type, monitor broken-link and missing-alt trend sparklines across completed runs, view their workspace contacts, and export shared findings as CSV on demand.",
      },
      {
        badge: "Multi-workspace",
        title: "Verified email claim binding & workspace switching",
        body: "Invited stakeholders verify their email to claim access strictly to their granted client workspaces. Multi-brand owners granted multiple clients switch smoothly between granted workspaces and website origins inside /portal.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Curate approved findings inside /app/audit",
        detail:
          "Run technical SEO or AEO audits on a client origin, triage open defects internally, and toggle Client Portal visibility on the specific findings you want stakeholders to review.",
      },
      {
        step: "02",
        title: "Grant per-client email access from /app/portal",
        detail:
          "Agency Admins add stakeholder emails to a specific client workspace grant list—and can revoke access at any time—without creating Clerk staff seats or exposing other clients.",
      },
      {
        step: "03",
        title: "Stakeholders review trends & export CSVs at /portal",
        detail:
          "Clients sign in at /portal with verified email binding, switch across their granted workspaces and sites, inspect health trend sparklines, review client contacts, and export CSV reports.",
      },
    ],
    proofPoints: [
      "Client Portal users authenticate with verified email claim binding in Convex and never join your agency's Clerk Organization.",
      "External stakeholders add $0/mo on Starter ($99), Agency Pro ($299), and Enterprise ($699)—only internal agency staff members and pending staff invites count toward seat caps.",
      "Internal agency pipeline deals, Agency CRM contacts, internal tasks, and ungranted client accounts remain strictly inaccessible from /portal.",
    ],
    faqs: [
      {
        question: "How are Client Portal permissions enforced in Mission Control OS?",
        answer:
          "Portal access is enforced server-side in Convex through per-client portal grants and email allowlists. Only Agency Admins can invite or revoke portal users, and invited stakeholders must sign in with a verified email matching their grant to claim access to that specific client workspace.",
      },
      {
        question: "Can one external stakeholder access multiple client workspaces in /portal?",
        answer:
          "Yes. If an agency Admin grants the same verified email access to multiple client workspaces, the stakeholder can switch between those granted client workspaces and their websites using the selectors inside /portal—while still remaining locked out of every ungranted client and internal agency data.",
      },
      {
        question: "What exactly can clients see when they sign into /portal?",
        answer:
          "External stakeholders see only explicitly shared audit findings (with type filtering and CSV export), site health trend sparklines for broken links and missing alt text across completed runs, and contacts associated with their granted client workspace.",
      },
      {
        question: "How does /portal stay separate from our internal Agency CRM and client delivery boards?",
        answer:
          "Every /portal query is scoped strictly to the stakeholder's claimed client grants in Convex and never reads Agency CRM deals, internal delivery tasks, or other clients' records. For full internal CRM separation and won-deal onboarding, see our Dual Agency & Client CRM workflow.",
      },
    ],
    attributionSource: "use_case_client_portal",
    relatedCompareSlug: "mission-control-os-vs-basecamp-and-looker-studio",
  },
  "dual-agency-and-client-crm": {
    slug: "dual-agency-and-client-crm",
    path: "/use-cases/dual-agency-and-client-crm",
    ogImage: "/og/dual-agency-and-client-crm.png",
    ogImageAlt:
      "Mission Control OS Dual Agency and Client CRM — partitioned sales pipeline and per-client CRM workspaces, 5-channel inbox, won-deal conversion, and automations.",
    metaTitle: "Dual Agency & Client CRM — Mission Control OS",
    metaDescription:
      "Keep your agency sales CRM and pipeline separate from isolated client CRM workspaces, with 5-channel threads, won-deal conversion, and automations.",
    breadcrumbLabel: "Dual Agency CRM",
    eyebrow: "Partitioned Dual CRM & Pipeline",
    navLabel: "Dual Agency & Client CRM",
    hubSummary:
      "Separate your agency's prospect sales CRM and 5-stage pipeline from isolated per-client CRM workspaces, convert won deals into delivery clients in one step, and automate follow-ups.",
    headline: "Dual Agency CRM and per-client CRM with zero cross-client bleed.",
    subheadline:
      "Run your agency's own business development pipeline beside dedicated client CRM workspaces in one multi-tenant cockpit—so prospective agency deals never mix with active client contacts, threads, or delivery projects.",
    problemHeading: "Stop cramming agency prospects and client contacts into one noisy CRM",
    problemBody:
      "Single-tenant CRMs force agencies to tag prospects alongside client records or maintain costly separate sub-accounts that drift out of sync with delivery work. Mission Control OS builds the Agency vs. Client CRM boundary directly into Convex from day one.",
    highlights: [
      {
        badge: "Strict partition",
        title: "Agency CRM & per-client CRM scopes in /app/crm",
        body: "Switch cleanly between Agency scope and any specific Client workspace inside /app/crm and /app/pipeline. Contacts, companies, conversations, and opportunities stay partitioned per workspace.",
      },
      {
        badge: "5-channel threads",
        title: "Workspace-scoped multi-channel conversation inbox",
        body: "Organize inbound and outbound CRM threads by last activity across five channels—email, SMS, social DM, web forms, and live chat—without letting prospect replies bleed into client accounts.",
      },
      {
        badge: "Deal-to-delivery",
        title: "5-stage Pipeline with 1-step won-deal conversion",
        body: "Track opportunities across qualified, proposal, negotiation, won, and lost stages in /app/pipeline. Marking an agency deal won automatically creates a delivery Client workspace ready for locations, sites, audits, and tasks.",
      },
      {
        badge: "Ops & domains",
        title: "Nurture promotion, sending domains & automations",
        body: "Promote CRM nurture tasks into Client PM projects inside /app/tasks, verify Agency and Client Resend sending domains (SPF/DKIM/MX) in /app/email, and trigger multi-step automations with Trigger.dev recovery and Admin HTTPS webhooks.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Work agency prospects in your private Agency CRM",
        detail:
          "Add prospective contacts, companies, multi-channel conversation threads, and deals inside Agency scope without exposing any sales pipeline record to client workspaces.",
      },
      {
        step: "02",
        title: "Move won deals straight into scoped Client delivery",
        detail:
          "Advancing an agency opportunity to won in /app/pipeline automatically creates its delivery Client workspace, where your team attaches locations, websites, client CRM records, and projects.",
      },
      {
        step: "03",
        title: "Automate follow-ups & verify sending domains",
        detail:
          "Pair /app/tasks CRM nurture and Client PM lenses with /app/automations (7 triggers, 7 step actions, reusable templates, Trigger.dev recovery) and Admin-verified sending domains in /app/email.",
      },
    ],
    proofPoints: [
      "Explicit Convex workspace scoping separates Agency CRM records ({ kind: 'agency' }) from every delivery client ({ kind: 'client', clientId }).",
      "5-stage pipeline board (qualified, proposal, negotiation, won, lost) converts won agency deals into delivery Client workspaces automatically.",
      "Honest scope boundary: /app/crm tracks workspace-scoped multi-channel threads and /app/email verifies Resend sending domain DNS records; Mission Control OS is not a carrier SMS/voice telephony reseller.",
    ],
    faqs: [
      {
        question: "How does converting a won agency deal into a Client workspace work?",
        answer:
          "When your team moves an opportunity in the Agency Pipeline (/app/pipeline) or Agency CRM to the won stage, Mission Control OS automatically provisions a delivery Client workspace so onboarding moves straight into locations, websites, audits, delivery projects, and Client Portal grants.",
      },
      {
        question: "Which conversation channels are supported inside the Dual CRM inbox?",
        answer:
          "Both Agency CRM and per-client CRM workspaces support workspace-scoped conversation threads across five channels: email, SMS, social DM, web forms, and live chat, sorted by latest activity. Mission Control OS tracks these workspace threads cleanly without acting as a carrier SMS or voice telephony provider.",
      },
      {
        question: "How do CRM nurture follow-ups connect to Client delivery projects?",
        answer:
          "Inside /app/tasks, your team can switch between All, CRM nurture, and Client PM lenses across board and list views and promote nurture follow-ups directly into client delivery projects once a prospect converts.",
      },
      {
        question: "Can Agency Admins manage separate sending domains for the agency and clients?",
        answer:
          "Yes. Inside /app/email, Agency Admins can provision agency-scoped or client-scoped sending domains via Resend and inspect DNS verification records (SPF, DKIM, MX) while blocking root platform domains.",
      },
    ],
    attributionSource: "use_case_dual_crm",
    relatedCompareSlug: "mission-control-os-vs-hubspot-and-monday",
  },
  "social-approvals-and-reporting": {
    slug: "social-approvals-and-reporting",
    path: "/use-cases/social-approvals-and-reporting",
    ogImage: "/og/social-approvals-and-reporting.png",
    ogImageAlt:
      "Mission Control OS Social Approval Calendar, Delivery Reporting, and Automations — look-ahead calendar, projects and tasks, saved audit snapshots, CSV exports, Trigger.dev handoffs, and HTTPS-only webhooks.",
    metaTitle: "Social Approval Calendar & Reporting — Mission Control OS",
    metaDescription:
      "Manage look-ahead social approvals, delivery projects, saved audit snapshots, CSV reporting, templates, Trigger.dev automations, and HTTPS-only webhooks.",
    breadcrumbLabel: "Social & Reporting",
    eyebrow: "Social Calendar, Reporting & Automations",
    navLabel: "Social Approvals, Reporting & Automations",
    hubSummary:
      "Run a 1–12 week look-ahead social approval calendar, client delivery projects and tasks, saved audit snapshots with CSV exports, reusable templates, Trigger.dev automations, and HTTPS-only outbound webhooks.",
    headline: "Look-ahead social approvals, delivery reporting, and durable agency automations.",
    subheadline:
      "Keep content schedules moving with default-approved look-ahead calendars, turn audit work into tracked client delivery projects and saved CSV snapshots, and automate repeatable follow-ups inside one agency cockpit.",
    problemHeading: "Stop chasing status across calendars, spreadsheets, and brittle zaps",
    problemBody:
      "Agency fulfillment breaks down when social schedules live in one app, client tasks in another, audit exports in ad-hoc CSVs, and webhook glue in unmanaged scripts. Mission Control OS unifies delivery operations around the same client workspace and activity trail.",
    highlights: [
      {
        badge: "Social Calendar",
        title: "1–12 week look-ahead approval workflow",
        body: "Schedule posts per client across Instagram, Facebook, Google Business Profile, and LinkedIn by category (Promo, Educational, UGC/Review, Seasonal). Posts enter approved by default with disapprove/edit-note controls, re-approve, +14-day recycling, and automatic failure rescheduling.",
      },
      {
        badge: "Projects & Tasks",
        title: "CRM nurture and Client PM in one board",
        body: "Switch between CRM nurture and Client delivery task lenses across kanban board and list views, promote nurture tasks or technical audit findings straight into client projects, and track completion per client.",
      },
      {
        badge: "Audit Reporting",
        title: "Saved audit snapshots & CSV exports",
        body: "Capture immutable agency audit snapshots in /app/reports with finding breakdowns, broken links, missing alt counts, duplicate percentages, and pages crawled, then export CSV reports from /app/reports or shared findings CSVs from /portal.",
      },
      {
        badge: "Automations",
        title: "Templates, Trigger.dev handoffs & HTTPS webhooks",
        body: "Author reusable email and SMS templates, build structured trigger-to-step workflows that run inline with durable Trigger.dev recovery handoffs on waits or external failures, and fire Admin-only SSRF-hardened HTTPS-only outbound webhooks.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Plan client content in the look-ahead Social Calendar",
        detail:
          "Queue upcoming posts across a 1–12 week horizon with default-approved status, track posts due within 7 days, log edit notes when disapproving, and recycle evergreen posts +14 days ahead.",
      },
      {
        step: "02",
        title: "Track delivery tasks & save audit report snapshots",
        detail:
          "Promote audit findings or CRM nurture items into client delivery projects, archive point-in-time audit snapshots in Reports, and export clean CSV files for internal reviews or client calls.",
      },
      {
        step: "03",
        title: "Automate repeatable agency ops with durable recovery",
        detail:
          "Trigger multi-step workflows on CRM contact ingestion, deal stage changes, won/lost outcomes, messages, or tags—backed by reusable templates, Trigger.dev recovery handoffs, and DNS-pinned HTTPS-only outbound webhooks.",
      },
    ],
    proofPoints: [
      "Connected Accounts (/app/connections) records agency-owned or client-owned channel external IDs across Instagram, Facebook, Google Business Profile, LinkedIn, and Meta Ads.",
      "Saved audit snapshots live in /app/reports for agency teams with instant CSV export, while external clients can export shared findings as CSV inside /portal.",
      "Outbound automation webhooks enforce Admin-only execution, HTTPS-only URLs, DNS-pinned private/reserved IP blocking, and no redirects.",
    ],
    faqs: [
      {
        question: "How does the default-approved Social Calendar prevent scheduling bottlenecks?",
        answer:
          "When your team schedules a post in /app/social across a 1–12 week look-ahead window, it enters the calendar as approved so routine campaigns do not stall waiting on manual clicks. Team members can disapprove a post with edit notes, re-approve after revisions, recycle evergreen items +14 days out, and auto-reschedule failed publish attempts ahead of the next queued slot.",
      },
      {
        question: "Where do saved audit report snapshots and CSV exports live?",
        answer:
          "Agency teams save point-in-time audit report snapshots directly from the Audit cockpit and review or filter snapshot history by client inside /app/reports, with one-click CSV export. Separately, external client stakeholders can filter and export explicitly shared audit findings as CSV inside /portal.",
      },
      {
        question: "Which workflow triggers and step actions are built into Automations?",
        answer:
          "Automations support triggers for contact ingestion, status changes, pipeline stage changes, deal won, deal lost, message received, and tag added, paired with structured steps for creating tasks, sending email or SMS using reusable templates, adding tags, notifying internal staff, waiting, and calling outbound webhooks.",
      },
      {
        question: "How are outbound webhooks and long-running workflow steps secured and recovered?",
        answer:
          "Automations execute fast steps inline first and automatically enqueue durable Trigger.dev recovery handoffs whenever a workflow hits a wait step or external delivery failure. Outbound webhooks are Admin-only, require HTTPS, block private or reserved IP ranges via DNS pinning, and reject redirects.",
      },
    ],
    attributionSource: "use_case_social_reporting",
    relatedCompareSlug: "mission-control-os-vs-buffer-and-clickup",
    secondaryCompareSlug: "mission-control-os-vs-asana-and-sprout-social",
  },
  "multi-surface-agency-operations": {
    slug: "multi-surface-agency-operations",
    path: "/use-cases/multi-surface-agency-operations",
    ogImage: "/og/multi-surface-agency-operations.png",
    ogImageAlt:
      "Mission Control OS Multi-Surface Agency Operations — keyboard-first web cockpit, ⌘K command palette, local Rust mc-agent, Electron companion, Clerk RBAC, and mobile-ready /portal.",
    metaTitle: "Multi-Surface Agency Operations — Mission Control OS",
    metaDescription:
      "Run your agency from one keyboard-first web cockpit with ⌘K search, local Rust mc-agent, Electron companion, Clerk RBAC, and mobile-ready /portal.",
    breadcrumbLabel: "Multi-Surface Ops",
    eyebrow: "Command Cockpit & Companion Surfaces",
    navLabel: "Multi-Surface Agency Operations",
    hubSummary:
      "Operate across a 15-module keyboard-first web cockpit with ⌘K live search, local Rust mc-agent background daemon, open-source Electron companion, Clerk Org RBAC, and mobile-responsive /portal.",
    headline: "One keyboard-first agency cockpit connected to local agent execution.",
    subheadline:
      "Jump between clients, audits, CRM deals, and tasks via ⌘K search, run crawls locally with the Rust mc-agent daemon and Electron companion, and keep Admins, Members, and external clients cleanly scoped.",
    problemHeading: "Replace tab sprawl and brittle local scripts with one coherent command surface",
    problemBody:
      "Agency operators waste hours switching logins, digging through nested menus, and manually moving files between local crawler scripts and cloud dashboards. Mission Control OS pairs a reactive web cockpit with local agent execution and strict role boundaries.",
    highlights: [
      {
        badge: "Web Cockpit",
        title: "15 integrated modules + responsive mobile drawer",
        body: "Navigate Clients, CRM, Pipeline, Tasks, Audit, Jobs, Reports, Social, Email, Connect, Automations, Activity, Portal setup, and Billing & Settings from one shell with Clerk OrganizationSwitcher, queued-job badge, and cross-module /app/activity.",
      },
      {
        badge: "⌘K Palette",
        title: "Keyboard-first command palette & live Convex search",
        body: "Press ⌘K (or Ctrl+K) anywhere in the cockpit to jump between modules with j/k/arrow keys and palette g-chord filter hints, or run debounced live agencySearch across clients, tasks, CRM contacts, and pipeline deals.",
      },
      {
        badge: "Local Companion",
        title: "Rust mc-agent service + Electron desktop shell",
        body: "Install the Rust mc-agent daemon via included macOS launchd, Linux systemd, or Windows scheduled-task scripts and monitor queued runs in /app/jobs—or supervise agent pairing via the open-source Electron companion using OS safeStorage encryption.",
      },
      {
        badge: "Role Surfaces",
        title: "Clerk Org RBAC & mobile-responsive /portal",
        body: "Enforce Admin vs. Member permissions inside Clerk Organizations (Admin-gated billing, webhooks, email domains, and portal grants) while external clients use the mobile-responsive /portal surface outside your staff org.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Launch in the browser & navigate with ⌘K",
        detail:
          "Sign in to your Clerk Organization on desktop or mobile web, switch between 15 modules via the top nav, mobile drawer, or ⌘K Command Palette, and monitor cross-module changes in /app/activity.",
      },
      {
        step: "02",
        title: "Pair local Rust mc-agent or Electron companion",
        detail:
          "Issue a per-agency refresh token, run mc-agent as a local background service (macOS/Linux/Windows) or pair via the open-source Electron desktop shell (safeStorage + 0o600 config.json), and watch live heartbeat status in /app/audit and queued jobs in /app/jobs.",
      },
      {
        step: "03",
        title: "Scope Admin, Member & Client Portal surfaces cleanly",
        detail:
          "Assign Clerk Admin and Member roles for staff inside /app, manage Billing & Settings and Admin webhook testing from /app/settings, and invite external clients exclusively into /portal.",
      },
    ],
    proofPoints: [
      "Command Palette mounts zero Convex queries until opened (zero overhead on public pages) and runs 250ms-debounced live search across clients, tasks, contacts, and opportunities when authenticated.",
      "Electron desktop companion (apps/desktop) runs with contextIsolation: true and nodeIntegration: false, storing agent pairing credentials in OS safeStorage while keeping crawl execution decoupled in the Rust mc-agent process.",
      "Honest scope boundary: the responsive Web Cockpit (/app) and Client Portal (/portal) run in any desktop or mobile browser today; the open-source monorepo also contains early SwiftUI (apps/ios), Jetpack Compose (apps/android), and Rust TUI (apps/tui) companion shells not yet packaged as App Store or Play Store releases.",
    ],
    faqs: [
      {
        question: "What can I search and run from the ⌘K Command Palette?",
        answer:
          "Pressing ⌘K (or Ctrl+K) opens the keyboard-first Command Palette with arrow and j/k navigation, route jump commands with g-chord filter hints (such as Cockpit, Clients, CRM, Pipeline, Tasks, Audit, Jobs, Reports, Social, and Settings), and live debounced Convex search across your agency's clients, tasks, CRM contacts, and pipeline opportunities.",
      },
      {
        question: "How does the Electron desktop companion work with the local Rust mc-agent?",
        answer:
          "The open-source Electron desktop shell (apps/desktop) loads the web cockpit with contextIsolation enabled and supervises local mc-agent installation and pairing—storing refresh credentials with OS safeStorage encryption and writing a 0o600 config.json for mc-agent—without running the crawler inside Electron itself.",
      },
      {
        question: "Are there standalone iOS App Store or Android Play Store apps today?",
        answer:
          "Not yet. Today, both the agency Web Cockpit (/app) and isolated Client Portal (/portal) are mobile-responsive in any phone browser with a collapsible navigation drawer and 44px touch targets. The open-source GitHub repository also includes early SwiftUI (apps/ios), Jetpack Compose (apps/android), and Rust TUI (apps/tui) companion shells under active development.",
      },
      {
        question: "How do Admin and Member roles differ across agency surfaces?",
        answer:
          "Mission Control OS reads Clerk Organization roles server-side in Convex. Agency Admins control Stripe Checkout and Billing Portal upgrades, sending domain setup in /app/email, Automation and HTTPS webhook management, and Client Portal invitations/revocations, while Members collaborate across clients, CRM, tasks, audits, social calendars, and reports.",
      },
    ],
    attributionSource: "use_case_multi_surface",
    relatedCompareSlug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
  },
};

export const USE_CASE_LIST: ReadonlyArray<UseCaseSpec> = [
  USE_CASE_SPECS["local-seo-audits"],
  USE_CASE_SPECS["aeo-and-ai-search-audits"],
  USE_CASE_SPECS["agency-client-portal"],
  USE_CASE_SPECS["dual-agency-and-client-crm"],
  USE_CASE_SPECS["social-approvals-and-reporting"],
  USE_CASE_SPECS["multi-surface-agency-operations"],
];

export type CompareSlug =
  | "mission-control-os-vs-screaming-frog-and-semrush"
  | "mission-control-os-vs-ahrefs-and-sitebulb"
  | "mission-control-os-vs-brightlocal-and-whitespark"
  | "mission-control-os-vs-gohighlevel-and-agencyanalytics"
  | "mission-control-os-vs-hubspot-and-monday"
  | "mission-control-os-vs-buffer-and-clickup"
  | "mission-control-os-vs-asana-and-sprout-social"
  | "mission-control-os-vs-basecamp-and-looker-studio";

export type CompareOgImagePath =
  | "/og/compare-seo-crawlers.png"
  | "/og/compare-ahrefs-sitebulb.png"
  | "/og/compare-brightlocal-whitespark.png"
  | "/og/compare-agency-crm-portals.png"
  | "/og/compare-hubspot-monday.png"
  | "/og/compare-social-delivery.png"
  | "/og/compare-asana-sprout.png"
  | "/og/compare-basecamp-looker.png";

export type CompareMatrixRow = {
  readonly id: string;
  readonly dimension: string;
  readonly missionControl: string;
  readonly alternativeStack: string;
};

export type CompareHighlight = {
  readonly badge: string;
  readonly title: string;
  readonly body: string;
};

export type CompareMigrationStep = {
  readonly step: string;
  readonly title: string;
  readonly detail: string;
};

export type CompareSpec = {
  readonly slug: CompareSlug;
  readonly path: `/compare/${CompareSlug}`;
  readonly ogImage: CompareOgImagePath;
  readonly ogImageAlt: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly breadcrumbLabel: string;
  readonly eyebrow: string;
  readonly navLabel: string;
  readonly competitorsLabel: string;
  readonly hubSummary: string;
  readonly headline: string;
  readonly subheadline: string;
  readonly verdictHeading: string;
  readonly verdictBody: string;
  readonly whenMissionControlFits: ReadonlyArray<string>;
  readonly whenAlternativeFits: ReadonlyArray<string>;
  readonly matrixHeading: string;
  readonly matrixRows: ReadonlyArray<CompareMatrixRow>;
  readonly highlights: ReadonlyArray<CompareHighlight>;
  readonly migrationSteps: ReadonlyArray<CompareMigrationStep>;
  readonly faqs: ReadonlyArray<FaqItem>;
  readonly relatedUseCaseSlug: UseCaseSlug;
  readonly attributionSource: PlanAttributionSource;
};

export const COMPARE_HUB_META = {
  title: "Compare Mission Control OS — Agency Stack Comparisons",
  description:
    "Compare Mission Control OS across 8 agency stack guides and use the interactive ROI worksheet to compare your real monthly tool invoices.",
  ogImage: "/og/compare.png" as const,
  ogImageAlt:
    "Mission Control OS Agency Stack Comparisons — compare local Rust SEO/AEO crawlers, dual CRM, isolated /portal, and delivery ops across eight guides.",
} as const;

export const COMPARE_HUB_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "How does Mission Control OS pricing compare to assembling a multi-tool agency stack?",
    answer:
      `Mission Control OS uses three flat monthly tiers scoped solely by agency staff seats — Starter ($${PLANS.starter.priceMonthly}/mo for up to ${PLANS.starter.seats} seats), Agency Pro ($${PLANS.pro.priceMonthly}/mo for up to ${PLANS.pro.seats} seats), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo for up to ${PLANS.enterprise.seats} seats). Every tier includes local Rust mc-agent technical SEO crawling with zero per-page fees, dual CRM, delivery tasks, social calendar, saved audit reports, automations, and unlimited external Client Portal users at $0 extra.`,
  },
  {
    question: "Do we have to rip out every existing agency tool on day one?",
    answer:
      "No. Most agencies start by creating a free workspace (no credit card required), testing the Audit cockpit with the built-in browser sample demo or pairing mc-agent for technical audits, and gradually consolidating client workspaces, dual CRM pipelines, Client Portal grants, delivery tasks, and reporting inside one Clerk-authenticated cockpit.",
  },
  {
    question: "What specialized tools might an agency still keep alongside Mission Control OS?",
    answer:
      "Mission Control OS is purpose-built for technical SEO/AEO crawling, dual agency/client CRM, delivery projects, look-ahead social scheduling calendars, saved audit snapshots, and an isolated Client Portal. Agencies that rely on third-party backlink/keyword rank databases, local directory citation networks or geo-grid map-pack rank trackers, white-label SMS/voice telephony reselling, native social-network API auto-publishing, or Gantt/time-tracking engineering boards can keep those specialized tools alongside Mission Control OS.",
  },
  {
    question: "How are client accounts kept isolated when consolidating multiple tools into one workspace?",
    answer:
      "Every agency runs inside its own Clerk Organization with Admin and Member roles. Inside Convex, your Agency CRM stays partitioned from per-client CRM workspaces, delivery tasks and projects scope cleanly by client, and external client stakeholders access /portal through Admin-managed per-client grants outside your staff organization.",
  },
  {
    question: "How does the interactive ROI worksheet on /compare avoid invented competitor prices?",
    answer:
      "Every spend category in #roi-worksheet strictly defaults to $0 so your agency enters its own real monthly invoices—never fabricated third-party vendor quotes. Optional illustrative placeholders are explicitly flagged as hypothetical estimates, optional reclaimed delivery hours stay separate from software invoice math, and you can copy a zero-PII Markdown proposal summary directly in your browser.",
  },
];

export const COMPARE_SPECS: Record<CompareSlug, CompareSpec> = {
  "mission-control-os-vs-screaming-frog-and-semrush": {
    slug: "mission-control-os-vs-screaming-frog-and-semrush",
    path: "/compare/mission-control-os-vs-screaming-frog-and-semrush",
    ogImage: "/og/compare-seo-crawlers.png",
    ogImageAlt:
      "Mission Control OS vs Screaming Frog and Semrush — local Rust mc-agent technical SEO and AEO crawling, Playwright CWV sampling, Fix Next triage, and Client Portal sharing.",
    metaTitle: "Mission Control OS vs Screaming Frog & Semrush",
    metaDescription:
      "Compare local Rust mc-agent SEO/AEO crawling, Playwright CWV sampling, issue clustering, and zero per-page fees vs Screaming Frog and Semrush.",
    breadcrumbLabel: "SEO & AEO Crawlers",
    eyebrow: "Technical SEO Crawler Comparison",
    navLabel: "Mission Control OS vs. Screaming Frog & Semrush",
    competitorsLabel: "Screaming Frog & Semrush",
    hubSummary:
      "Compare local Rust mc-agent crawling, Playwright Core Web Vitals sampling with HTTP fallback, Fix Next triage, run diffs, and Client Portal delivery against metered cloud crawlers and standalone desktop spiders.",
    headline: "Mission Control OS vs. Screaming Frog & Semrush for technical agency audits.",
    subheadline:
      "Keep crawling on your own machine with zero per-page fees via the Rust mc-agent, then triage clustered issues, compare runs, create delivery tasks, and share findings in an isolated Client Portal.",
    verdictHeading: "Local crawl economics paired with a live multi-client agency cockpit",
    verdictBody:
      "Standalone desktop crawlers leave findings trapped in local CSV exports on one analyst's laptop, while cloud SEO suites meter crawl pages per project and separate audits from client delivery. Mission Control OS combines local Rust execution with a shared, real-time Convex audit, task, and Client Portal workspace.",
    whenMissionControlFits: [
      "You audit multi-location local SEO and digital agency client websites repeatedly and want zero per-page crawl metering.",
      "You want crawl findings to stream directly into issue clusters, Fix Next rankings, run-to-run diffs, client delivery tasks, and an isolated Client Portal without manual spreadsheet glue.",
      "You want every agency module included on flat seat-based plans ($99 / $299 / $699) with unlimited external Client Portal users at $0 extra.",
    ],
    whenAlternativeFits: [
      "You rely on third-party backlink indexes, competitor domain-traffic estimates, keyword research databases, or daily SERP rank tracking (Mission Control OS focuses on technical site auditing and agency delivery, not external keyword/backlink databases).",
      "You need custom XPath/CSS scraping extractions or standalone log-file analysis inside a dedicated desktop spider.",
    ],
    matrixHeading: "Workflow & architecture comparison: technical SEO & AEO auditing",
    matrixRows: [
      {
        id: "crawl-metering",
        dimension: "Crawl execution & metering",
        missionControl:
          "Local Rust mc-agent runs on your own hardware with CLI-configurable --max-pages caps and zero per-page SaaS fees.",
        alternativeStack:
          "Cloud SEO suites meter monthly crawled URL credits across projects, while standalone desktop spiders run per workstation without a shared web cockpit.",
      },
      {
        id: "cwv-rendering",
        dimension: "JS rendering & Core Web Vitals",
        missionControl:
          "Uses local Playwright for rendered crawling and Core Web Vitals sampling (LCP, CLS, FCP, TTFB) on the origin and shallow pages, with automatic fast HTTP fallback when Playwright is unavailable.",
        alternativeStack:
          "Rendering and performance checks typically require separate API keys, higher-tier cloud crawl quotas, or manual PageSpeed cross-checking.",
      },
      {
        id: "seo-aeo-checks",
        dimension: "Technical SEO, AEO & a11y checks",
        missionControl:
          "Built-in checks for broken links, off-origin canonicals, accidental noindex, title/H1/meta/thin content, missing JSON-LD structured data, OpenGraph, hreflang, missing alt/lang, mixed content, and CWV.",
        alternativeStack:
          "Broad audit rule sets exist, but structured data, accessibility, and multi-client triage often span separate reports and manual exports.",
      },
      {
        id: "triage-diffs",
        dimension: "Issue clustering, Fix Next & run diffs",
        missionControl:
          "Live Audit cockpit clusters findings by type and severity, ranks Fix Next priorities, diffs consecutive crawl snapshots, maps internal link-graph depth, and supports bulk status updates.",
        alternativeStack:
          "Desktop spiders require manually storing and comparing local crawl files; cloud tools often isolate audit issues from agency fulfillment workflows.",
      },
      {
        id: "task-delivery",
        dimension: "Finding-to-delivery handoff",
        missionControl:
          "Promote individual audit findings directly into client delivery tasks in /app/tasks and archive point-in-time audit report snapshots in /app/reports with CSV export.",
        alternativeStack:
          "Teams export CSVs from the crawler and manually re-create tickets inside a separate project management board.",
      },
      {
        id: "client-sharing",
        dimension: "Client visibility & portal sharing",
        missionControl:
          "Selectively share approved findings to an isolated Client Portal (/portal) with audit trend sparklines and CSV exports for unlimited external client stakeholders ($0 extra).",
        alternativeStack:
          "Sharing typically relies on static PDF/CSV attachments or paid guest seats inside a reporting add-on.",
      },
    ],
    highlights: [
      {
        badge: "Rust mc-agent",
        title: "Zero per-page crawl fees on your hardware",
        body: "Execute technical audits locally with CLI-configurable --max-pages limits while streaming structured findings live into Convex. Raw HTML and CWV artifacts stay on your machine.",
      },
      {
        badge: "Rendered + Fallback",
        title: "Playwright CWV sampling + automatic HTTP fallback",
        body: "Capture LCP, CLS, FCP, and TTFB metrics when local Playwright is installed, and automatically continue with fast HTTP crawling on headless machines without aborting runs.",
      },
      {
        badge: "Live Triage",
        title: "Clusters, Fix Next, diffs & link-graph depth",
        body: "Review issue clusters, compare consecutive runs, inspect internal link-graph depth structure, schedule recurring audits, and respect robots.txt with an explicit logged override toggle for authorized staging checks.",
      },
      {
        badge: "Instant Preview",
        title: "Browser sample audit demo before agent setup",
        body: "Sign up free without a credit card, add a website URL under your auto-provisioned Self Client, and run the built-in sample audit demo in the browser before pairing mc-agent.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Create your agency workspace & preview the Audit cockpit",
        detail:
          "Start free without entering payment details. Add your agency domain under Self Client and run the built-in sample audit demo to verify clustering, Fix Next, link-graph depth, and portal sharing.",
      },
      {
        step: "02",
        title: "Pair mc-agent and organize Client -> Location -> Site",
        detail:
          "Register client locations and website origins, connect the local Rust mc-agent with your agency token, and queue rendered CWV or scheduled crawls with zero per-page metering.",
      },
      {
        step: "03",
        title: "Turn findings into delivery tasks & Client Portal updates",
        detail:
          "Promote critical findings straight into client delivery tasks, archive saved report snapshots in /app/reports, and selectively share approved findings to /portal.",
      },
    ],
    faqs: [
      {
        question: "Does Mission Control OS replace keyword research or backlink databases in Semrush?",
        answer:
          "No. Mission Control OS focuses on technical SEO and AEO site auditing, issue triage, delivery tasks, dual CRM, and isolated Client Portal reporting. Agencies that need third-party keyword volume or backlink index databases keep a specialized research tool while moving technical crawling and client delivery into Mission Control OS with zero per-page crawl fees.",
      },
      {
        question: "How is mc-agent different from running Screaming Frog locally?",
        answer:
          "Both execute crawls on your own hardware without per-URL cloud fees, but mc-agent streams structured findings directly into a shared multi-tenant web cockpit. Instead of emailing CSV spreadsheets from one laptop, your whole team triages issue clusters, compares consecutive runs, creates client delivery tasks, and shares findings to /portal.",
      },
      {
        question: "Does mc-agent require Playwright to run technical SEO crawls?",
        answer:
          "No. When local Playwright is installed on the machine running mc-agent, rendered and CWV runs render pages and sample Core Web Vitals (LCP, CLS, FCP, TTFB) on the origin and shallow pages. When Playwright is absent, mc-agent automatically falls back to fast HTTP crawling without failing the audit.",
      },
      {
        question: "Can we control crawl page limits and robots.txt behavior per run?",
        answer:
          "Yes. You configure per-run page caps via mc-agent's --max-pages flag on your own hardware, and the Audit workspace respects robots.txt by default while providing an explicit, logged robots-override toggle for authorized client or staging audits.",
      },
    ],
    relatedUseCaseSlug: "local-seo-audits",
    attributionSource: "compare_seo_crawlers",
  },
  "mission-control-os-vs-ahrefs-and-sitebulb": {
    slug: "mission-control-os-vs-ahrefs-and-sitebulb",
    path: "/compare/mission-control-os-vs-ahrefs-and-sitebulb",
    ogImage: "/og/compare-ahrefs-sitebulb.png",
    ogImageAlt:
      "Mission Control OS vs Ahrefs Site Audit and Sitebulb — local Rust mc-agent technical SEO and AEO crawling, Playwright CWV + HTTP fallback, zero per-page fees, and live Client Portal sharing.",
    metaTitle: "Mission Control OS vs Ahrefs & Sitebulb Audits",
    metaDescription:
      "Compare local Rust mc-agent crawls, Playwright CWV, AEO checks, zero per-page fees, and /portal sharing vs Ahrefs Site Audit and Sitebulb.",
    breadcrumbLabel: "Ahrefs & Sitebulb",
    eyebrow: "Technical SEO & AEO Crawler Comparison",
    navLabel: "Mission Control OS vs. Ahrefs & Sitebulb",
    competitorsLabel: "Ahrefs & Sitebulb",
    hubSummary:
      "Compare local Rust mc-agent crawling, Playwright CWV + HTTP fallback, AEO structured-data checks, zero per-page fees, and live Client Portal sharing against metered cloud site-audit seats and desktop-only spider reports.",
    headline: "Mission Control OS vs. Ahrefs & Sitebulb for agency technical SEO and AEO.",
    subheadline:
      "Run rendered Playwright CWV and raw HTTP crawls on your own hardware via Rust mc-agent with zero per-page metering, then triage AEO issues, assign delivery tasks, and share findings in /portal.",
    verdictHeading: "Unmetered local execution connected straight to agency triage and Client Portal proof",
    verdictBody:
      "Cloud site-audit plans meter monthly crawl credits and per-seat agency access, while desktop spiders produce rich audit snapshots that stay trapped on one analyst's machine until exported into slides or spreadsheets. Mission Control OS executes technical SEO and AEO crawls locally via Rust mc-agent and streams structured findings directly into your agency's shared Convex workspace and isolated Client Portal.",
    whenMissionControlFits: [
      "You audit multi-location client sites repeatedly for technical SEO and AEO readiness and want zero per-page crawl fees on flat monthly tiers ($99 / $299 / $699).",
      "You want raw HTTP vs. Playwright-rendered crawlability checks, JSON-LD/microdata detection, Fix Next prioritization, run diffs, and internal link-graph depth tied straight to client delivery tasks.",
      "You want external stakeholders to inspect curated shared audit findings, broken-link and missing-alt trends, and CSV exports in /portal at $0 extra.",
    ],
    whenAlternativeFits: [
      "You need third-party backlink indexes, referring-domain history, keyword search-volume databases, content-explorer research, or daily SERP rank tracking (Mission Control OS does not include backlink indexes, keyword volume databases, or daily rank tracking).",
      "You want standalone desktop hint visualizations or custom XPath/CSS scraping rules inside a dedicated single-workstation auditor.",
    ],
    matrixHeading: "Workflow & architecture comparison: site auditing, AEO & client delivery",
    matrixRows: [
      {
        id: "ahrefs-crawl-metering",
        dimension: "Crawl execution & URL metering",
        missionControl:
          "Local Rust mc-agent runs on your own machine with CLI --max-pages caps (default 25) and zero per-page SaaS fees; raw HTML and CWV artifacts stay local while structured findings sync to Convex.",
        alternativeStack:
          "Cloud site-audit tools meter monthly crawl credits and user seats across projects, while desktop spiders tie crawl history to a single workstation or paid cloud-server add-on.",
      },
      {
        id: "ahrefs-cwv-http",
        dimension: "Playwright CWV & raw HTTP fallback",
        missionControl:
          "Supports local Playwright rendered and CWV crawls (sampling LCP, CLS, FCP, TTFB on the origin and up to 4 shallow pages) plus automatic fast HTTP fallback to compare non-JS bot HTML against rendered DOM.",
        alternativeStack:
          "JS rendering in cloud auditors often consumes higher crawl credit multipliers, and desktop spiders require local Chromium setup per workstation without live shared triage.",
      },
      {
        id: "ahrefs-aeo-checks",
        dimension: "AEO & technical crawlability checks",
        missionControl:
          "Built-in checks for missing JSON-LD or microdata structured data, broken links, off-origin canonicals, accidental noindex, title/H1/meta/thin content (<200 chars), OpenGraph, hreflang, missing alt/lang, mixed content, and CWV.",
        alternativeStack:
          "Broad audit rules exist across separate tools, but checking structured data, tracking fixes across client tasks, and reporting progress to clients require manual exports.",
      },
      {
        id: "ahrefs-diffs-graph",
        dimension: "Fix Next, run diffs & recurring schedules",
        missionControl:
          "Shared /app/audit cockpit provides automated issue clusters, Fix Next scoring, consecutive run comparisons, internal link-graph depth (up to 200 nodes / 500 edges), logged robots.txt override, and 1–720h schedules.",
        alternativeStack:
          "Desktop audit exports require manually archiving and sharing project files across teammates; cloud suites separate audit logs from agency task execution.",
      },
      {
        id: "ahrefs-portal-delivery",
        dimension: "Delivery tasks & live Client Portal",
        missionControl:
          "Promote audit findings directly into client delivery tasks in /app/tasks, save immutable snapshots in /app/reports, and selectively share findings + health trends + CSV exports to /portal for unlimited stakeholders ($0).",
        alternativeStack:
          "Findings typically move via exported PDFs, CSV sheets, or static share links disconnected from agency task boards and client contacts.",
      },
      {
        id: "ahrefs-scope",
        dimension: "Off-page backlinks & rank databases",
        missionControl:
          "Focused strictly on on-site technical SEO/AEO crawling, Dual CRM, delivery PM, social calendars, and /portal — does not include backlink indexes, keyword volume databases, or daily SERP rank tracking.",
        alternativeStack:
          "Cloud SEO research suites provide large third-party link indexes, keyword volume estimates, and rank trackers that agencies can keep alongside Mission Control OS.",
      },
    ],
    highlights: [
      {
        badge: "Zero Metering",
        title: "Local Rust mc-agent with CLI --max-pages caps",
        body: "Execute on-demand or 1–720h scheduled crawls on your own hardware without per-page crawl bills, keeping raw HTML artifacts local while streaming structured findings to Convex.",
      },
      {
        badge: "AEO Readiness",
        title: "JSON-LD, heading hygiene & HTTP vs Playwright checks",
        body: "Catch missing JSON-LD/microdata, empty or multiple H1 tags, thin pages, canonical/noindex traps, and JS-only markup differences across every client website origin.",
      },
      {
        badge: "Triage to Tasks",
        title: "Fix Next queue, run diffs & 1-click task promotion",
        body: "Rank highest-impact defects in Fix Next, verify regressions or improvements between runs, inspect internal link-graph depth, and promote findings straight into /app/tasks.",
      },
      {
        badge: "Live /portal",
        title: "Curated client findings & trends at $0 extra",
        body: "Toggle approved findings for /portal so unlimited external client stakeholders can filter issues, inspect broken-link and missing-alt trends, and export CSVs outside staff seats.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Preview the Audit cockpit with the browser sample demo",
        detail:
          "Create your free agency workspace (no credit card required), add a domain under Self Client, and run the built-in sample audit demo to inspect clustering, Fix Next, link-graph depth, and portal sharing.",
      },
      {
        step: "02",
        title: "Pair mc-agent for local Playwright CWV & HTTP audits",
        detail:
          "Install the Rust mc-agent daemon on macOS, Linux, or Windows with your agency refresh token and configure recurring 1–720h schedules per client origin with zero per-page fees.",
      },
      {
        step: "03",
        title: "Route technical fixes to /app/tasks & proof to /portal",
        detail:
          "Promote open defects into delivery projects, save immutable snapshots in /app/reports, and invite client stakeholders to /portal while optionally keeping Ahrefs strictly for backlink/keyword research.",
      },
    ],
    faqs: [
      {
        question: "Does Mission Control OS replace Ahrefs backlink indexes or keyword volume databases?",
        answer:
          "No. Mission Control OS does not include third-party backlink indexes, keyword volume databases, or daily SERP rank tracking. Agencies use Mission Control OS to run unmetered local technical SEO and AEO site audits, manage Dual CRM and delivery tasks, and share live Client Portal progress while keeping a dedicated research tool if they need off-page link or keyword databases.",
      },
      {
        question: "How does mc-agent compare to Sitebulb for local desktop technical SEO crawling?",
        answer:
          "Like Sitebulb, Rust mc-agent executes crawls on your own hardware without cloud per-URL fees and supports both Chromium-rendered checks (via local Playwright) and fast HTTP crawls. Unlike a standalone desktop spider, mc-agent streams structured findings directly into a multi-tenant web cockpit where your whole team triages Fix Next priorities, promotes delivery tasks, saves report snapshots, and shares approved issues in /portal.",
      },
      {
        question: "Can we verify AEO structured data and raw HTML extractability for AI bots?",
        answer:
          "Yes. Rust mc-agent flags missing JSON-LD or microdata structured data, heading and title defects, thin content (<200 text characters), off-origin canonicals, and accidental noindex tags—and lets you run both raw http_only crawls and Playwright-rendered CWV crawls on your own hardware.",
      },
      {
        question: "How are crawl page limits configured in mc-agent?",
        answer:
          "You control per-run page caps via the --max-pages CLI flag on mc-agent crawl and poll (defaulting to 25 pages per run) with zero per-page SaaS fees, alongside recurring 1–720 hour crawl schedules and an explicit logged robots.txt override toggle in /app/audit.",
      },
    ],
    relatedUseCaseSlug: "aeo-and-ai-search-audits",
    attributionSource: "compare_ahrefs_sitebulb",
  },
  "mission-control-os-vs-brightlocal-and-whitespark": {
    slug: "mission-control-os-vs-brightlocal-and-whitespark",
    path: "/compare/mission-control-os-vs-brightlocal-and-whitespark",
    ogImage: "/og/compare-brightlocal-whitespark.png",
    ogImageAlt:
      "Mission Control OS vs BrightLocal and Whitespark — unmetered local Rust mc-agent technical SEO and AEO audits, unlimited multi-location client workspaces, and $0 Client Portal.",
    metaTitle: "Mission Control OS vs BrightLocal & Whitespark",
    metaDescription:
      "Compare unmetered local Rust mc-agent SEO audits, multi-location client workspaces, and $0 Client Portal vs BrightLocal and Whitespark.",
    breadcrumbLabel: "BrightLocal/Whitespark",
    eyebrow: "Local SEO Agency Platform Comparison",
    navLabel: "Mission Control OS vs. BrightLocal & Whitespark",
    competitorsLabel: "BrightLocal & Whitespark",
    hubSummary:
      "Compare unmetered local Rust mc-agent technical SEO & AEO audits, unlimited multi-location Client -> Location -> Site workspaces, Dual CRM, delivery tasks, and $0 unlimited /portal access against per-location local SEO tools.",
    headline: "Mission Control OS vs. BrightLocal & Whitespark for multi-location local SEO agencies.",
    subheadline:
      "Run technical SEO and AEO crawls on your own hardware with zero per-page or per-location fees, organize unlimited multi-location clients, and share live progress in an isolated /portal at $0 extra.",
    verdictHeading: "Unmetered technical SEO delivery and multi-location operations without per-location taxes",
    verdictBody:
      "Local SEO platforms like BrightLocal and Whitespark specialize in directory citation management, map-pack geo-grid rank tracking, and review monitoring—often billing per tracked client location while leaving technical site auditing, agency CRM, delivery tasks, and client portals spread across other tools. Mission Control OS gives local SEO agencies unlimited Client -> Location -> Website Origin workspaces, unmetered local Rust mc-agent technical SEO & AEO crawls, partitioned Dual CRM, delivery projects, and an isolated $0 Client Portal on flat monthly staff-seat tiers.",
    whenMissionControlFits: [
      "You manage multi-location local SEO clients and want unlimited Client -> Location -> Site workspaces without per-location SaaS add-on fees on flat tiers ($99 / $299 / $699).",
      "You want unmetered local Rust mc-agent technical SEO and AEO audits (Playwright Core Web Vitals, JSON-LD presence, canonicals, broken links, link-graph depth, 1–720h schedules) tied directly to client delivery tasks.",
      "You want partitioned Agency and Client CRMs, won-deal client creation, saved immutable /app/reports CSV snapshots, and unlimited external stakeholders in /portal at $0 extra.",
    ],
    whenAlternativeFits: [
      "You need automated directory citation submissions, aggregator NAP citation cleanup, or local citation finder databases (Mission Control OS focuses on on-site technical SEO/AEO crawling, CRM, delivery tasks, and /portal rather than directory citation submission networks).",
      "You need local geo-grid map-pack rank tracking, automated Google Business Profile review-monitoring and reply widgets, or native GBP API auto-publishing (in Mission Control OS, /app/social plans GBP posts on an internal approval calendar and /app/connections records external account IDs).",
    ],
    matrixHeading: "Workflow & architecture comparison: multi-location local SEO delivery",
    matrixRows: [
      {
        id: "brightlocal-locations",
        dimension: "Multi-location client hierarchy & scaling",
        missionControl:
          "Unlimited Client -> Location -> Website Origin workspaces on every flat staff-seat plan ($99 / $299 / $699 for 3 / 15 / 100 Clerk-synced staff seats) with zero per-location surcharges.",
        alternativeStack:
          "Local SEO tools commonly structure plans and add-ons around per-location quotas, raising monthly tool spend each time an agency signs a multi-branch client.",
      },
      {
        id: "brightlocal-tech-audits",
        dimension: "Technical SEO & AEO site crawling",
        missionControl:
          "Local Rust mc-agent runs Playwright-rendered + Core Web Vitals (LCP, CLS, FCP, TTFB) and raw HTTP crawls on your hardware with CLI --max-pages caps, JSON-LD checks, run diffs, Fix Next triage, and 1–720h recurring schedules at $0 per page.",
        alternativeStack:
          "Local SEO suites emphasize citation health and Google Business Profile checklists rather than deep Playwright-rendered technical site crawls, link-graph depth, or raw HTTP vs. rendered AEO comparisons.",
      },
      {
        id: "brightlocal-crm-delivery",
        dimension: "Agency CRM, won-deal handoff & delivery tasks",
        missionControl:
          "Partitioned Agency CRM and per-client CRMs with a 5-stage pipeline (won deals auto-create delivery Client workspaces) plus /app/tasks with 1-click audit finding-to-task promotion.",
        alternativeStack:
          "Local SEO suites do not provide a partitioned agency sales CRM, client CRM inbox, or client delivery project board—requiring agencies to stitch separate CRM and PM tools.",
      },
      {
        id: "brightlocal-portal",
        dimension: "Client Portal & reporting transparency",
        missionControl:
          "Isolated /portal with Admin-managed Convex email grants outside Clerk staff seats ($0 extra) for curated shared findings, broken-link & missing-alt sparklines, contacts, and CSV exports, plus immutable /app/reports snapshots.",
        alternativeStack:
          "White-label local audit reports typically focus on citation/rank scorecards and rely on static share links or per-location reporting bundles separate from technical delivery work.",
      },
      {
        id: "brightlocal-social-ops",
        dimension: "Look-ahead content planning & automations",
        missionControl:
          "Includes a 1–12 week default-approved /app/social planning calendar covering Google Business Profile, Instagram, Facebook, and LinkedIn, plus reusable templates, Trigger.dev recovery handoffs, and Admin-only HTTPS webhooks.",
        alternativeStack:
          "Social planning, client approval calendars, and agency workflow automations live in separate subscriptions outside dedicated local citation and rank-tracking tools.",
      },
      {
        id: "brightlocal-scope-honesty",
        dimension: "Citations, geo-grid rank & GBP reviews",
        missionControl:
          "Does not include directory citation submission services, local map-pack geo-grid rank trackers, GBP review-generation/monitoring feeds, or native GBP API auto-publishing.",
        alternativeStack:
          "BrightLocal and Whitespark specialize in local citation building/cleanup, geo-grid local rank tracking, and review monitoring—making them clean complements if your agency sells those services.",
      },
    ],
    highlights: [
      {
        badge: "Unlimited Locations",
        title: "Client -> Location -> Site with zero per-location tax",
        body: "Model multi-branch local businesses cleanly across unlimited clients, locations, and website origins on flat staff-seat plans without paying extra per location.",
      },
      {
        badge: "Local Rust mc-agent",
        title: "Unmetered technical SEO, CWV & AEO audits",
        body: "Run Playwright CWV and raw HTTP crawls on your hardware with zero per-page fees, detecting missing JSON-LD, broken links, canonical/noindex traps, and heading defects.",
      },
      {
        badge: "Dual CRM + Tasks",
        title: "Won deals to Client workspaces & 1-click task fixes",
        body: "Keep agency sales prospects separate from client workspaces, convert won pipeline deals automatically, and promote technical audit findings straight into /app/tasks.",
      },
      {
        badge: "$0 Client Portal",
        title: "Unlimited external stakeholders in isolated /portal",
        body: "Grant franchise owners and location managers verified email access to curated shared findings, health trends, contacts, and CSV exports outside staff seats.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Structure multi-location clients in your free workspace",
        detail:
          "Sign up without a card to spin up your Clerk Organization and Self Client, then register multi-location clients cleanly under Client -> Location -> Website Origin.",
      },
      {
        step: "02",
        title: "Pair mc-agent for recurring technical SEO & AEO audits",
        detail:
          "Run the browser sample demo immediately or pair local Rust mc-agent with 1–720h schedules to track Core Web Vitals, JSON-LD schema presence, and broken links with zero per-page bills.",
      },
      {
        step: "03",
        title: "Deliver fixes in /app/tasks & invite clients to /portal",
        detail:
          "Promote critical findings into delivery projects, archive CSV snapshots in /app/reports, and grant unlimited client stakeholders /portal access while optionally keeping BrightLocal or Whitespark strictly for citations and map-pack tracking.",
      },
    ],
    faqs: [
      {
        question: "Does Mission Control OS replace BrightLocal or Whitespark for citation building and geo-grid rank tracking?",
        answer:
          "No. Mission Control OS does not include directory citation submission networks, local geo-grid map-pack rank trackers, or Google Business Profile review-monitoring widgets. Local SEO agencies use Mission Control OS to consolidate unmetered technical SEO/AEO site audits, unlimited multi-location client workspaces, Dual CRM, delivery tasks, saved reports, and an isolated $0 Client Portal—keeping BrightLocal or Whitespark strictly when they sell citation or map-pack rank services.",
      },
      {
        question: "Does Mission Control OS charge per client location or per website audited?",
        answer:
          `No. Starter ($${PLANS.starter.priceMonthly}/mo, ${PLANS.starter.seats} seats), Agency Pro ($${PLANS.pro.priceMonthly}/mo, ${PLANS.pro.seats} seats), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo, ${PLANS.enterprise.seats} seats) all include unlimited client workspaces, locations, and website origins, zero per-page crawl fees via local Rust mc-agent, and unlimited external Client Portal stakeholders at $0 extra.`,
      },
      {
        question: "How does Mission Control OS organize multi-location local SEO clients?",
        answer:
          "Mission Control OS models accounts in a native Client -> Location -> Website Origin hierarchy inside Convex, so multi-branch local businesses can run separate technical SEO and AEO crawl schedules per domain while sharing one client workspace, delivery project board, and scoped /portal view.",
      },
      {
        question: "How does Mission Control OS handle Google Business Profile workflows?",
        answer:
          "Agency teams can plan and approve Google Business Profile posts inside the 1–12 week look-ahead /app/social calendar and record client or agency GBP external account IDs inside /app/connections. Mission Control OS does not auto-publish via the GBP API or run review-monitoring widgets.",
      },
    ],
    relatedUseCaseSlug: "local-seo-audits",
    attributionSource: "compare_brightlocal_whitespark",
  },
  "mission-control-os-vs-gohighlevel-and-agencyanalytics": {
    slug: "mission-control-os-vs-gohighlevel-and-agencyanalytics",
    path: "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
    ogImage: "/og/compare-agency-crm-portals.png",
    ogImageAlt:
      "Mission Control OS vs GoHighLevel and AgencyAnalytics — partitioned Agency and Client CRMs, won-deal client conversion, unlimited isolated Client Portal, and native technical SEO audits.",
    metaTitle: "Mission Control OS vs GoHighLevel & AgencyAnalytics",
    metaDescription:
      "Compare partitioned Agency and Client CRMs, won-deal conversion, and unlimited Client Portal users vs GoHighLevel and AgencyAnalytics.",
    breadcrumbLabel: "CRM & Client Portals",
    eyebrow: "Agency CRM & Client Portal Comparison",
    navLabel: "Mission Control OS vs. GoHighLevel & AgencyAnalytics",
    competitorsLabel: "GoHighLevel & AgencyAnalytics",
    hubSummary:
      "Compare native partitioned Agency + Client CRMs, won-deal client conversion, unlimited isolated Client Portal access outside staff seats, and integrated technical SEO audits against sub-account and reporting stacks.",
    headline: "Mission Control OS vs. GoHighLevel & AgencyAnalytics for multi-client agencies.",
    subheadline:
      "Keep agency sales prospects strictly separated from client workspaces, convert won deals into delivery clients in one step, and invite unlimited stakeholders to /portal at $0 extra.",
    verdictHeading: "Clean multi-tenant boundaries without sub-account sprawl or per-client portal taxes",
    verdictBody:
      "Sub-account marketing platforms often layer heavy funnel builders and complex per-account setup onto agencies that primarily need clean CRM separation, technical SEO delivery, and client visibility—while standalone reporting tools add another login and per-client billing dimension. Mission Control OS unifies dual CRM, technical audits, delivery tasks, and an isolated Client Portal inside one flat staff-seat plan.",
    whenMissionControlFits: [
      "You want strict separation between your agency's own sales CRM/pipeline and each client's contacts, companies, conversations, and delivery work.",
      "You want unlimited external client stakeholders in an isolated Client Portal (/portal) without paying per client workspace or consuming agency staff seats.",
      "You want native local technical SEO/AEO audits, saved audit snapshots, and delivery task tracking inside the same real-time workspace as your CRM.",
    ],
    whenAlternativeFits: [
      "Your agency's core offer is white-label SaaS reselling of telephony/carrier SMS numbers, drag-and-drop landing page/funnel builders, or appointment-booking widgets.",
      "Your reporting workflow depends on 70+ pre-built third-party paid-ads and call-tracking dashboard widget integrations rather than technical SEO audit health and shared findings.",
    ],
    matrixHeading: "Workflow & architecture comparison: dual CRM, portals & reporting",
    matrixRows: [
      {
        id: "crm-partition",
        dimension: "Agency vs. Client CRM separation",
        missionControl:
          "First-class partitioned Agency CRM and per-client CRM workspaces with companies, contacts, opportunities, and workspace-scoped multi-channel threads (email, SMS, social DM, web form, live chat).",
        alternativeStack:
          "Sub-account platforms require cloning and managing separate sub-accounts per client; reporting tools omit native sales/client CRM altogether.",
      },
      {
        id: "won-deal-handoff",
        dimension: "Won-deal to delivery handoff",
        missionControl:
          "Moving an opportunity in the Agency Pipeline or CRM to won automatically converts it into a delivery Client workspace ready for locations, sites, audits, tasks, and portal grants.",
        alternativeStack:
          "Agencies typically wire webhooks or manual checklists to provision a new client workspace and reporting dashboard after closing a deal.",
      },
      {
        id: "portal-economics",
        dimension: "External Client Portal seats & pricing",
        missionControl:
          "Unlimited external Client Portal users at $0 extra on every plan ($99 / $299 / $699), authenticated via Admin-managed Convex portal grants outside your Clerk staff organization.",
        alternativeStack:
          "Client reporting stacks commonly scale pricing per client campaign/account or tie portal seats to higher subscription tiers.",
      },
      {
        id: "portal-isolation",
        dimension: "Portal isolation & permissions",
        missionControl:
          "Verified email claim binding in Convex scopes /portal strictly to granted client workspaces: shared findings, broken-link & missing-alt health trends, contacts, and CSV exports—zero internal deals or cross-client visibility.",
        alternativeStack:
          "Mixing agency staff and client users across sub-accounts or shared reporting views increases role configuration overhead and permission drift.",
      },
      {
        id: "technical-audits",
        dimension: "Integrated technical SEO & AEO audits",
        missionControl:
          "Native local Rust mc-agent technical SEO/AEO crawling, Fix Next triage, run diffs, and saved audit snapshots live beside CRM and portal sharing.",
        alternativeStack:
          "CRM platforms omit technical SEO auditing, and reporting suites rely on metered cloud site crawlers or third-party integrations.",
      },
      {
        id: "tenancy-billing",
        dimension: "Multi-tenant RBAC & billing transparency",
        missionControl:
          "Clerk Organizations enforce Admin vs Member RBAC with self-serve Stripe Checkout and Billing Portal seat sync across 3, 15, or 100 agency staff seats.",
        alternativeStack:
          "Managing separate agency CRM and client reporting subscriptions multiplies seat administration, add-on fees, and client onboarding steps.",
      },
    ],
    highlights: [
      {
        badge: "Dual CRM Partition",
        title: "Zero cross-client or agency pipeline bleed",
        body: "Keep agency sales contacts, companies, conversations, and pipeline stages completely separate from per-client CRM workspaces inside Convex.",
      },
      {
        badge: "1-Step Conversion",
        title: "Won agency deals create delivery Clients",
        body: "Mark an agency opportunity won in Pipeline or CRM to spin up its delivery Client workspace automatically—ready for locations, sites, audits, projects, and portal invites.",
      },
      {
        badge: "Unlimited /portal",
        title: "Isolated Client Portal outside staff seats",
        body: "Agency Admins invite external stakeholders by email via Convex grants. Clients sign in at /portal without joining your Clerk staff org and switch across granted workspaces and sites.",
      },
      {
        badge: "Curated Reporting",
        title: "Shared findings, trend sparklines & CSV exports",
        body: "Choose explicitly which audit findings appear in /portal alongside broken-link and missing-alt health trends, client workspace contacts, and instant CSV downloads.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Set up your Clerk Organization & Agency CRM pipeline",
        detail:
          "Create your agency workspace free (no credit card required), invite internal staff within your org RBAC roles, and load active prospects into your private Agency CRM and Pipeline.",
      },
      {
        step: "02",
        title: "Convert won deals or add active delivery Clients",
        detail:
          "Convert won agency opportunities directly into Client workspaces (or add existing retainers in /app/clients), then attach locations, website origins, and per-client CRM contacts.",
      },
      {
        step: "03",
        title: "Invite client stakeholders to /portal at $0 extra",
        detail:
          "From /app/portal, Admins send email-bound portal grants per client workspace and toggle approved audit findings so stakeholders see live health trends and CSV exports.",
      },
    ],
    faqs: [
      {
        question: "Do Client Portal users ever count toward Mission Control OS staff seats?",
        answer:
          "No. External client stakeholders receive permission-scoped grants in Convex and authenticate into /portal outside your agency's Clerk Organization. Whether you invite 5 or 500 client stakeholders, they add $0 to your monthly Starter ($99), Agency Pro ($299), or Enterprise ($699) plan.",
      },
      {
        question: "Can a client stakeholder see our Agency CRM deals or other client workspaces?",
        answer:
          "Never. Server-side Convex authorization restricts /portal strictly to the client workspaces explicitly granted to that user's verified email, displaying only shared audit findings, site health trend sparklines, and that client's contacts.",
      },
      {
        question: "Does Mission Control OS include carrier SMS telephony or funnel builders like GoHighLevel?",
        answer:
          "No. Mission Control OS tracks workspace-scoped multi-channel CRM conversation threads (email, SMS, social DM, web form, live chat), reusable email/SMS templates, and workflow automations, while focusing on clean dual CRM, technical SEO audits, delivery tasks, and isolated client portals rather than white-label telephony or funnel reselling.",
      },
      {
        question: "Can one external client contact view multiple client workspaces in /portal?",
        answer:
          "Yes. If an Agency Admin grants the same verified email access to multiple client workspaces (for example, a multi-brand owner), /portal provides workspace and website selectors covering only those granted clients.",
      },
    ],
    relatedUseCaseSlug: "multi-surface-agency-operations",
    attributionSource: "compare_agency_crm_portals",
  },
  "mission-control-os-vs-hubspot-and-monday": {
    slug: "mission-control-os-vs-hubspot-and-monday",
    path: "/compare/mission-control-os-vs-hubspot-and-monday",
    ogImage: "/og/compare-hubspot-monday.png",
    ogImageAlt:
      "Mission Control OS vs HubSpot and Monday.com — partitioned Dual Agency and Client CRM, won-deal client conversion, client-native delivery tasks, and unlimited $0 Client Portal seats.",
    metaTitle: "Mission Control OS vs HubSpot & Monday.com",
    metaDescription:
      "Compare partitioned Agency and Client CRMs, won-deal client conversion, delivery tasks, and unlimited $0 /portal users vs HubSpot and Monday.com.",
    breadcrumbLabel: "HubSpot & Monday",
    eyebrow: "Dual CRM & Delivery PM Comparison",
    navLabel: "Mission Control OS vs. HubSpot & Monday.com",
    competitorsLabel: "HubSpot & Monday.com",
    hubSummary:
      "Compare partitioned Dual Agency & Client CRM, 1-step won-deal to Client conversion, client-native delivery projects/tasks, and unlimited $0 Client Portal seats against per-seat CRM and generic PM stacks.",
    headline: "Mission Control OS vs. HubSpot & Monday.com for agency CRM and delivery.",
    subheadline:
      "Keep your agency sales pipeline strictly partitioned from per-client CRM workspaces, convert won deals into delivery clients in one step, and invite unlimited clients to /portal at $0 extra.",
    verdictHeading: "Agency-native CRM-to-delivery continuity without per-seat CRM and PM sprawl",
    verdictBody:
      "Pairing a general enterprise CRM with a horizontal work-management board forces agencies to pay per seat in two platforms, hack multi-client boundaries with tags or custom workspaces, and glue deal wins to delivery boards with external zaps. Mission Control OS builds the Agency vs. Client CRM boundary, 5-stage pipeline handoff, client delivery tasks, local technical SEO audits, and unlimited Client Portal into one flat staff-seat plan.",
    whenMissionControlFits: [
      "You want strict Convex workspace separation between your private Agency CRM/pipeline and every client's own contacts, companies, and multi-channel threads.",
      "You want marking an agency opportunity won in /app/pipeline to automatically create its delivery Client workspace ready for locations, sites, audits, and tasks.",
      "You want flat monthly staff-seat tiers ($99 for 3 seats, $299 for 15 seats, $699 for 100 seats) with every module included and unlimited external Client Portal stakeholders at $0.",
    ],
    whenAlternativeFits: [
      "You require enterprise marketing-automation attribution suites, custom-object CRM schema builders, native ad-platform ROI tracking, CMS landing-page hosting, or built-in meeting schedulers.",
      "Your operations depend on complex Gantt charts, resource-capacity workload planners, native time-tracking/invoicing timers, or cross-department non-agency workflows.",
    ],
    matrixHeading: "Workflow & architecture comparison: dual CRM, deal handoff & client PM",
    matrixRows: [
      {
        id: "hubspot-dual-crm",
        dimension: "Agency vs. Client CRM partitioning",
        missionControl:
          "Native Dual CRM in /app/crm separates private Agency scope ({ kind: 'agency' }) from isolated per-client scopes ({ kind: 'client' }) for contacts, companies, deals, and 5-channel inbox threads.",
        alternativeStack:
          "Single-tenant CRMs mix agency prospects and client contacts in one database unless teams pay for separate portals or maintain brittle custom pipeline filters.",
      },
      {
        id: "hubspot-won-handoff",
        dimension: "Won-deal to delivery onboarding",
        missionControl:
          "Moving an agency opportunity to won in the 5-stage pipeline (qualified, proposal, negotiation, won, lost) automatically creates a delivery Client workspace in Convex.",
        alternativeStack:
          "Connecting closed-won CRM deals to new client boards, folders, and task templates in a separate PM tool typically requires manual checklists or external middleware.",
      },
      {
        id: "hubspot-tasks-lenses",
        dimension: "CRM nurture & Client delivery tasks",
        missionControl:
          "Unified /app/tasks with All, CRM nurture, and Client PM lenses across board (todo, in progress, blocked, done) and list views, plus 1-click nurture-to-project and audit-finding-to-task promotion.",
        alternativeStack:
          "Sales follow-ups stay isolated inside the CRM while fulfillment work lives in generic PM boards that have no native awareness of client locations, sites, or SEO audits.",
      },
      {
        id: "hubspot-portal-seats",
        dimension: "Client Portal seats & isolation",
        missionControl:
          "Unlimited external Client Portal users at $0 extra via Admin-managed Convex email grants outside your Clerk staff org — strictly scoped to shared findings, health trends, contacts, and CSV exports.",
        alternativeStack:
          "Sharing boards or dashboards across external stakeholders often triggers guest-seat ceilings, awkward board permissions, or another reporting tool subscription.",
      },
      {
        id: "hubspot-automations",
        dimension: "Automations, templates & email domains",
        missionControl:
          "Built-in reusable email/SMS templates, 7 CRM/deal/message/tag triggers, 7 step actions with Trigger.dev recovery handoffs, Admin Resend domain verification (/app/email), and HTTPS-only webhooks.",
        alternativeStack:
          "Advanced workflow automation, custom sending domains, and cross-tool webhooks are commonly gated behind higher CRM and PM subscription tiers.",
      },
      {
        id: "hubspot-seat-pricing",
        dimension: "Seat scaling & bundled modules",
        missionControl:
          "Three flat monthly tiers ($99 / $299 / $699 for 3 / 15 / 100 Clerk-synced staff seats) include Dual CRM, Pipeline, Tasks, local Rust SEO/AEO audits, Social Calendar, Reports, and /portal.",
        alternativeStack:
          "Running separate CRM and PM subscriptions compounds per-seat charges and feature-tier upgrades across hubs as an agency adds account managers and specialists.",
      },
    ],
    highlights: [
      {
        badge: "Dual CRM Scope",
        title: "Agency pipeline & per-client CRMs in /app/crm",
        body: "Manage agency sales contacts, companies, and 5-channel threads (email, SMS, social DM, web form, live chat) completely separate from active client CRM records.",
      },
      {
        badge: "Automatic Handoff",
        title: "Won deals create delivery Client workspaces",
        body: "Advance an agency deal to won in /app/pipeline to spin up a scoped Client workspace automatically — ready for locations, websites, projects, and audits.",
      },
      {
        badge: "Client-Native PM",
        title: "Nurture & delivery lenses tied to audits",
        body: "Switch between CRM nurture and Client PM views in /app/tasks, promote nurture items into delivery projects, and convert technical audit findings into tasks in one click.",
      },
      {
        badge: "$0 Client Seats",
        title: "Unlimited external stakeholders in /portal",
        body: "Invite every client executive or developer via Convex email grants outside your Clerk staff org without upgrading your seat tier or leaking internal CRM deals.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Launch your Clerk Org & Agency CRM pipeline",
        detail:
          "Sign up free without a credit card, invite internal staff under Clerk Admin/Member roles, and add active agency prospects into your private Agency CRM and 5-stage Pipeline.",
      },
      {
        step: "02",
        title: "Provision delivery Clients, projects & task lenses",
        detail:
          "Convert won pipeline deals straight into Client workspaces (or add active clients in /app/clients), create client delivery projects in /app/tasks, and verify sending domains in /app/email.",
      },
      {
        step: "03",
        title: "Connect technical audits, automations & /portal",
        detail:
          "Attach client website origins for local Rust mc-agent audits, wire repeatable triggers in /app/automations, and grant external stakeholders isolated /portal access at $0 extra.",
      },
    ],
    faqs: [
      {
        question: "How does Mission Control OS keep agency prospects separate from client CRM records?",
        answer:
          "Every CRM record in Convex carries an explicit workspace scope — either Agency scope ({ kind: 'agency' }) for your own business development or Client scope ({ kind: 'client', clientId }) for a specific delivery account — preventing cross-client bleed without maintaining separate paid CRM portals.",
      },
      {
        question: "What happens in Mission Control OS when an agency deal is marked won?",
        answer:
          "Moving an opportunity in your private Agency Pipeline (/app/pipeline) or Agency CRM to the won stage automatically creates a delivery Client workspace so your team can immediately attach locations, website origins, projects, tasks, and Client Portal email grants.",
      },
      {
        question: "Does Mission Control OS include Gantt charts, time tracking, or marketing-automation attribution like HubSpot and Monday.com?",
        answer:
          "No. Mission Control OS focuses on partitioned Dual CRM, a 5-stage agency pipeline, client-native task boards/lists with CRM nurture and Client PM lenses, local technical SEO/AEO audits, look-ahead social calendars, saved reports, and an isolated Client Portal. Teams requiring Gantt timelines, billable time trackers, or enterprise ad-attribution suites can keep those specialized tools alongside Mission Control OS.",
      },
      {
        question: "How do team seats scale compared to per-seat CRM and PM stacks?",
        answer:
          `Mission Control OS bundles every module into three flat monthly staff-seat tiers synced to your Clerk Organization: Starter ($${PLANS.starter.priceMonthly}/mo, up to ${PLANS.starter.seats} seats), Agency Pro ($${PLANS.pro.priceMonthly}/mo, up to ${PLANS.pro.seats} seats), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo, up to ${PLANS.enterprise.seats} seats) — with unlimited external Client Portal users at $0 extra.`,
      },
    ],
    relatedUseCaseSlug: "dual-agency-and-client-crm",
    attributionSource: "compare_hubspot_monday",
  },
  "mission-control-os-vs-buffer-and-clickup": {
    slug: "mission-control-os-vs-buffer-and-clickup",
    path: "/compare/mission-control-os-vs-buffer-and-clickup",
    ogImage: "/og/compare-social-delivery.png",
    ogImageAlt:
      "Mission Control OS vs Buffer and ClickUp — unified delivery projects and tasks, look-ahead social approval calendar, saved audit snapshots, CSV reporting, and HTTPS-only webhooks.",
    metaTitle: "Mission Control OS vs Buffer & ClickUp for Agencies",
    metaDescription:
      "Compare look-ahead social approvals, delivery projects, saved audit snapshots, CSV reports, and automations vs Buffer and ClickUp.",
    breadcrumbLabel: "Social & Delivery PM",
    eyebrow: "Social Calendar & Delivery PM Comparison",
    navLabel: "Mission Control OS vs. Buffer & ClickUp",
    competitorsLabel: "Buffer & ClickUp",
    hubSummary:
      "Compare unified CRM nurture + Client PM delivery boards, 1–12 week look-ahead social approval calendar, saved audit snapshots & CSV reporting, templates, Trigger.dev automations, and HTTPS-only webhooks against fragmented social + PM tools.",
    headline: "Mission Control OS vs. Buffer & ClickUp for agency delivery operations.",
    subheadline:
      "Connect technical SEO audits, client delivery projects, a 1–12 week look-ahead social approval calendar, saved audit snapshots, and durable automations inside one agency cockpit.",
    verdictHeading: "Agency-native delivery tied directly to clients, audits, and CRM",
    verdictBody:
      "Generic project boards require manual setup to mirror client hierarchies and never know what changed in your technical SEO audits or CRM pipeline, while standalone social schedulers add another per-channel login disconnected from delivery tasks and reporting. Mission Control OS brings delivery tasks, social calendar approvals, saved audit reports, and automations together around every client workspace.",
    whenMissionControlFits: [
      "You want audit findings to turn into client delivery tasks in one click and CRM nurture tasks to promote cleanly into client delivery projects.",
      "You want a fast 1–12 week look-ahead internal social approval calendar (default-approved, disapprove/re-approve, +14-day recycling) inside the same client workspace as audits and reports.",
      "You want saved immutable audit report snapshots, CSV exports, reusable email/SMS templates, Trigger.dev recovery automations, and Admin-only HTTPS webhooks in one flat tier ($99 / $299 / $699).",
    ],
    whenAlternativeFits: [
      "You need direct native OAuth auto-publishing to external social network APIs, live social comment/DM engagement inboxes, or cross-channel social analytics (in Mission Control OS, /app/social manages the internal agency approval/scheduling calendar and /app/connections records external account IDs/handles).",
      "You run complex software engineering sprints requiring Gantt charts, native time-tracking/billing timers, or deeply nested custom-field PM hierarchies.",
    ],
    matrixHeading: "Workflow & architecture comparison: delivery PM, social calendar & ops",
    matrixRows: [
      {
        id: "delivery-tasks",
        dimension: "Delivery projects & task lenses",
        missionControl:
          "Purpose-built /app/tasks with All, CRM nurture, and Client PM lenses across a 4-column board (todo, in progress, blocked, done) and list view, scoped directly to Client workspaces.",
        alternativeStack:
          "Generic PM boards require building and maintaining custom spaces, folders, and tags for every new client account.",
      },
      {
        id: "audit-crm-promotion",
        dimension: "Audit & CRM task promotion",
        missionControl:
          "Promote technical SEO audit findings directly into client delivery tasks and promote CRM nurture tasks into client delivery projects without copy-pasting.",
        alternativeStack:
          "Disconnected PM boards rely on manual ticket creation or brittle third-party zap glue to import SEO issues and won CRM follow-ups.",
      },
      {
        id: "social-calendar",
        dimension: "Look-ahead social approval calendar",
        missionControl:
          "Client-scoped 1–12 week look-ahead calendar in /app/social across Instagram, Facebook, Google Business Profile, and LinkedIn (Promo, Educational, UGC/Review, Seasonal), default-approved with disapprove/re-approve, +14d recycle, and failure-reschedule workflow.",
        alternativeStack:
          "Standalone social schedulers charge per connected channel or seat and remain isolated from client CRM records, projects, and SEO work.",
      },
      {
        id: "reports-csv",
        dimension: "Saved audit snapshots & CSV reporting",
        missionControl:
          "Archive immutable audit report snapshots in /app/reports with client filtering and 1-click CSV export, plus client-accessible shared findings CSV exports and health trends in /portal.",
        alternativeStack:
          "PM boards and social schedulers do not archive structured technical SEO crawl snapshots or provide a dedicated SEO Client Portal.",
      },
      {
        id: "automations-webhooks",
        dimension: "Templates, automations & webhooks",
        missionControl:
          "Reusable email/SMS templates, 7 CRM/deal/message/tag triggers, 7 step actions with inline execution + Trigger.dev recovery handoffs, and Admin-only SSRF-hardened HTTPS-only outbound webhooks.",
        alternativeStack:
          "Connecting PM tasks, CRM events, and notifications across separate tools typically requires paid external automation middleware.",
      },
      {
        id: "seat-economics",
        dimension: "Team seat scaling",
        missionControl:
          "Flat monthly plans ($99 for 3 seats, $299 for 15 seats, $699 for 100 seats) cover every module with unlimited external Client Portal users at $0 extra.",
        alternativeStack:
          "Stacking per-seat PM licenses with per-channel social scheduler subscriptions scales linearly as staff and client accounts grow.",
      },
    ],
    highlights: [
      {
        badge: "Unified Delivery",
        title: "CRM nurture & Client PM in one board",
        body: "Filter /app/tasks across All, CRM nurture, and Client PM lenses in board or list views, promote audit findings into delivery tasks, and promote nurture tasks into client projects.",
      },
      {
        badge: "Social Calendar",
        title: "Default-approved 1–12 week look-ahead queue",
        body: "Organize client content across Instagram, Facebook, Google Business Profile, and LinkedIn with 7-day due-soon visibility, disapprove/re-approve controls, +14-day recycling, and Connected Accounts tracking.",
      },
      {
        badge: "Audit Reporting",
        title: "Saved /app/reports snapshots & /portal CSVs",
        body: "Capture point-in-time crawl metrics (broken links, missing alt, duplicate %, pages crawled) in /app/reports for instant CSV export while sharing curated findings to /portal.",
      },
      {
        badge: "Durable Ops",
        title: "Templates, Trigger.dev handoffs & HTTPS webhooks",
        body: "Build structured trigger-to-step workflows with reusable email/SMS templates, Convex wait scheduling, Trigger.dev recovery handoffs on external failures, and DNS-pinned HTTPS-only outbound webhooks.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Create client projects & import active delivery tasks",
        detail:
          "Sign up free, configure your Self Client and active agency clients, and organize recurring work inside /app/tasks using CRM nurture and Client PM lenses.",
      },
      {
        step: "02",
        title: "Map client content into the look-ahead Social Calendar",
        detail:
          "Record client or agency channel handles in /app/connections and schedule 1–12 weeks of client posts in /app/social with default-approved status and +14-day evergreen recycling.",
      },
      {
        step: "03",
        title: "Standardize snapshots, templates & webhook handoffs",
        detail:
          "Save audit snapshots into /app/reports for monthly reviews, author reusable email/SMS templates, and wire Admin-only HTTPS outbound webhooks for any external tools you keep.",
      },
    ],
    faqs: [
      {
        question: "Does Mission Control OS auto-publish posts directly to Instagram or LinkedIn APIs like Buffer?",
        answer:
          "Mission Control OS provides an internal agency 1–12 week look-ahead approval and scheduling calendar (/app/social) with default-approved queueing, disapprove/re-approve controls, +14-day recycling, failure-reschedule handling, and Connected Accounts external ID tracking (/app/connections). Agencies that require direct native OAuth auto-publishing to social network APIs or live social DM inboxes can pair a publisher via HTTPS webhooks.",
      },
      {
        question: "Can external clients approve social posts inside the Client Portal (/portal)?",
        answer:
          "Currently, social calendar approvals happen inside /app/social for your agency team, while the isolated Client Portal (/portal) gives external client stakeholders access to explicitly shared technical audit findings, site health trend sparklines, client contacts, and CSV exports.",
      },
      {
        question: "How do technical SEO audit findings connect to Tasks & Projects?",
        answer:
          "Inside /app/audit, your team can promote individual audit findings directly into client delivery tasks in /app/tasks with one click. Separately, CRM nurture follow-ups can be promoted directly into client delivery projects once a deal closes.",
      },
      {
        question: "How can Mission Control OS connect to external tools we decide to keep?",
        answer:
          "Workspace Admins can configure structured Automations in /app/automations and test or trigger SSRF-hardened, DNS-pinned HTTPS-only outbound webhooks (no redirects, Admin-only execution) with Trigger.dev durable recovery handoffs when external steps fail.",
      },
    ],
    relatedUseCaseSlug: "social-approvals-and-reporting",
    attributionSource: "compare_social_delivery",
  },
  "mission-control-os-vs-asana-and-sprout-social": {
    slug: "mission-control-os-vs-asana-and-sprout-social",
    path: "/compare/mission-control-os-vs-asana-and-sprout-social",
    ogImage: "/og/compare-asana-sprout.png",
    ogImageAlt:
      "Mission Control OS vs Asana and Sprout Social — client-native delivery tasks, 1-click audit finding-to-task promotion, 1–12 week default-approved social calendar, and saved audit snapshots.",
    metaTitle: "Mission Control OS vs Asana & Sprout Social",
    metaDescription:
      "Compare client-native delivery tasks, 1-click audit task promotion, 1–12 week social approvals, and saved snapshots vs Asana and Sprout Social.",
    breadcrumbLabel: "Asana & Sprout Social",
    eyebrow: "Delivery PM & Social Calendar Comparison",
    navLabel: "Mission Control OS vs. Asana & Sprout Social",
    competitorsLabel: "Asana & Sprout Social",
    hubSummary:
      "Compare client-native /app/tasks with 1-click audit finding-to-task promotion, a 1–12 week default-approved /app/social calendar, saved immutable /app/reports snapshots, and $0 /portal access against per-seat PM and social publishing suites.",
    headline: "Mission Control OS vs. Asana & Sprout Social for agency delivery and social planning.",
    subheadline:
      "Tie client delivery tasks directly to technical SEO audits and Dual CRM, run a 1–12 week default-approved social calendar, and archive immutable audit snapshots on flat monthly staff-seat tiers.",
    verdictHeading: "Client-native agency delivery tied straight to audits, CRM, and reporting",
    verdictBody:
      "Pairing a general work-management board like Asana with an enterprise social publishing suite like Sprout Social compounds per-seat costs while keeping client delivery disconnected from technical SEO audits, CRM pipelines, and client reporting. Mission Control OS brings client-scoped delivery projects, 1-click audit finding-to-task promotion, a 1–12 week default-approved internal social calendar, saved audit report snapshots, and an isolated $0 Client Portal into one Clerk-authenticated cockpit.",
    whenMissionControlFits: [
      "You want client-scoped delivery tasks (/app/tasks with All, CRM nurture, and Client PM lenses) where technical SEO audit findings promote into tasks in one click.",
      "You want a fast 1–12 week default-approved internal social approval calendar (/app/social across Instagram, Facebook, Google Business Profile, and LinkedIn with disapprove/edit notes and +14-day recycling) inside the same workspace as audits and reports.",
      "You want immutable saved audit snapshots in /app/reports, CSV exports, Trigger.dev recovery automations, Admin-only HTTPS webhooks, and unlimited $0 /portal users on flat monthly staff-seat plans ($99 / $299 / $699).",
    ],
    whenAlternativeFits: [
      "You need native OAuth API auto-publishing to social networks, real-time unified social comment and DM customer-care inboxes, social listening, or paid/organic social engagement analytics (in Mission Control OS, /app/social is an internal approval/scheduling calendar, /app/connections tracks external account IDs, and Dual CRM tracks workspace-scoped social_dm conversation threads rather than live social API feeds).",
      "You need enterprise portfolio Gantt timelines, cross-department resource workload capacity planners, or built-in billable time-tracking and invoicing timers (Mission Control OS focuses on client-native kanban/list delivery tasks tied to audits and CRM).",
    ],
    matrixHeading: "Workflow & architecture comparison: client delivery PM, social calendar & snapshots",
    matrixRows: [
      {
        id: "asana-client-tasks",
        dimension: "Client-native delivery tasks & lenses",
        missionControl:
          "Native /app/tasks scoped directly to Client workspaces with All, CRM nurture, and Client PM lenses across a 4-column board (todo, in progress, blocked, done) and list view.",
        alternativeStack:
          "General PM tools require duplicating project templates and custom fields per client while keeping account managers switching between PM boards, CRMs, and SEO tools.",
      },
      {
        id: "asana-audit-promotion",
        dimension: "1-click audit finding & nurture promotion",
        missionControl:
          "Promote technical SEO/AEO findings from /app/audit straight into client delivery tasks in one click, and promote CRM nurture items into client delivery projects without copy-pasting.",
        alternativeStack:
          "Audits live outside the PM board—forcing agencies to export CSVs or maintain third-party automation glue to turn broken links and CWV regressions into tickets.",
      },
      {
        id: "sprout-social-calendar",
        dimension: "1–12 week default-approved social calendar",
        missionControl:
          "Client-scoped 1–12 week look-ahead calendar in /app/social (Instagram, Facebook, GBP, LinkedIn; Promo, Educational, UGC/Review, Seasonal) entering approved by default with disapprove/edit-note, re-approve, +14-day recycle, and failure-reschedule handling.",
        alternativeStack:
          "Enterprise social suites scale per user seat and connected profile while operating in a separate silo from client SEO audits, delivery projects, and CRM history.",
      },
      {
        id: "asana-reports-portal",
        dimension: "Saved audit snapshots & $0 Client Portal",
        missionControl:
          "Archive immutable audit report snapshots in /app/reports with client filters and 1-click CSV export, plus share curated findings, health trends, and CSVs in /portal for unlimited external stakeholders ($0 extra).",
        alternativeStack:
          "Generic PM tools and social suites do not store structured technical SEO crawl history or expose a dedicated SEO Client Portal outside per-seat licensing.",
      },
      {
        id: "asana-automations",
        dimension: "Automations, templates & HTTPS webhooks",
        missionControl:
          "Reusable email/SMS templates, 7 CRM/deal/message/tag triggers, 7 workflow step actions with inline execution + Trigger.dev recovery handoffs, and Admin-only DNS-pinned HTTPS-only outbound webhooks.",
        alternativeStack:
          "Cross-tool orchestration between separate PM, social, and CRM platforms typically requires paid external integration middleware and higher tier add-ons.",
      },
      {
        id: "sprout-scope-honesty",
        dimension: "Native OAuth auto-publish, listening & Gantt",
        missionControl:
          "Does not include native OAuth social API auto-publishing, live social comment/DM engagement inboxes, social listening, Gantt charts, workload capacity planners, or time-tracking timers.",
        alternativeStack:
          "Sprout Social excels at direct social API publishing, social listening, and live customer-care engagement inboxes; Asana excels at cross-team Gantt portfolios and workload balancing.",
      },
    ],
    highlights: [
      {
        badge: "Client-Native PM",
        title: "Board & list lenses built around Client workspaces",
        body: "Filter /app/tasks by All, CRM nurture, or Client PM across every client account without manually duplicating generic project templates.",
      },
      {
        badge: "1-Click Promotion",
        title: "Turn technical SEO findings into delivery tasks",
        body: "Move prioritized Fix Next issues from /app/audit straight into tracked client delivery tasks and promote CRM nurture items into projects in one click.",
      },
      {
        badge: "Default-Approved",
        title: "1–12 week look-ahead social approval calendar",
        body: "Keep client content queues moving across Instagram, Facebook, GBP, and LinkedIn with disapprove/edit-note controls, +14-day evergreen recycling, and /app/connections tracking.",
      },
      {
        badge: "Saved Snapshots",
        title: "Immutable /app/reports history & $0 /portal",
        body: "Save point-in-time crawl summaries with 1-click CSV export in /app/reports while sharing curated findings and health trends to unlimited stakeholders in /portal.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Set up client delivery projects & task lenses",
        detail:
          "Create your free Clerk Organization, organize active clients under /app/clients, and track delivery tasks in /app/tasks across CRM nurture and Client PM lenses.",
      },
      {
        step: "02",
        title: "Connect audits to tasks & load your 1–12 week calendar",
        detail:
          "Promote technical SEO findings directly from /app/audit into /app/tasks, record channel IDs in /app/connections, and queue default-approved look-ahead posts in /app/social.",
      },
      {
        step: "03",
        title: "Archive report snapshots & wire outbound webhooks",
        detail:
          "Capture immutable CSV snapshots in /app/reports, invite client stakeholders to /portal at $0 extra, and connect any external social API publisher via Admin-only HTTPS webhooks.",
      },
    ],
    faqs: [
      {
        question: "Does Mission Control OS include native OAuth social publishing or social listening like Sprout Social?",
        answer:
          "No. Mission Control OS provides an internal agency 1–12 week default-approved look-ahead social calendar (/app/social) with disapprove/edit-note controls, +14-day evergreen recycling, failure rescheduling, and Connected Accounts external ID tracking (/app/connections). It does not perform native OAuth API auto-publishing, social listening, or live social comment/DM engagement inboxes.",
      },
      {
        question: "How does /app/tasks differ from Asana for digital marketing agencies?",
        answer:
          "Mission Control OS ties /app/tasks natively to Client workspaces, Dual CRM, and technical SEO audits—offering All, CRM nurture, and Client PM lenses plus 1-click audit finding-to-task promotion out of the box. It does not include Gantt timelines, resource workload capacity charts, or billable time-tracking timers.",
      },
      {
        question: "How does the 1–12 week default-approved social calendar keep agencies on schedule?",
        answer:
          "Scheduled posts in /app/social enter the look-ahead queue as approved by default across Instagram, Facebook, Google Business Profile, and LinkedIn so routine calendars do not stall. Reviewers can flag changes with disapprove/edit notes, re-approve revisions, and recycle evergreen posts +14 days ahead.",
      },
      {
        question: "How do flat monthly plans compare to stacking per-seat PM and social suites?",
        answer:
          `Every Mission Control OS tier includes /app/tasks, /app/social, /app/reports, Dual CRM, local Rust mc-agent technical audits, automations, and unlimited $0 Client Portal stakeholders: Starter ($${PLANS.starter.priceMonthly}/mo, ${PLANS.starter.seats} staff seats), Agency Pro ($${PLANS.pro.priceMonthly}/mo, ${PLANS.pro.seats} staff seats), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo, ${PLANS.enterprise.seats} staff seats).`,
      },
    ],
    relatedUseCaseSlug: "social-approvals-and-reporting",
    attributionSource: "compare_asana_sprout",
  },
  "mission-control-os-vs-basecamp-and-looker-studio": {
    slug: "mission-control-os-vs-basecamp-and-looker-studio",
    path: "/compare/mission-control-os-vs-basecamp-and-looker-studio",
    ogImage: "/og/compare-basecamp-looker.png",
    ogImageAlt:
      "Mission Control OS vs Basecamp and Looker Studio — isolated /portal with Convex email grants, shared technical audit findings, health trends, CSV exports, saved snapshots, and delivery tasks.",
    metaTitle: "Mission Control OS vs Basecamp & Looker Studio",
    metaDescription:
      "Compare isolated /portal email grants, shared technical audit findings, health trends, CSV exports, and delivery tasks vs Basecamp and Looker Studio.",
    breadcrumbLabel: "Basecamp & Looker",
    eyebrow: "Client Portal & Reporting Comparison",
    navLabel: "Mission Control OS vs. Basecamp & Looker Studio",
    competitorsLabel: "Basecamp & Looker Studio",
    hubSummary:
      "Compare an isolated Client Portal (/portal) with Convex email grants, curated technical audit findings, health trends, and CSV exports — paired with agency /app/reports snapshots and /app/tasks delivery — against stitched PM portals and manual BI dashboards.",
    headline: "Mission Control OS vs. Basecamp & Looker Studio for client portals and SEO reporting.",
    subheadline:
      "Give unlimited external client stakeholders verified email-bound access to shared technical audit findings, health trend sparklines, workspace contacts, and CSV exports in /portal — connected directly to agency delivery work.",
    verdictHeading: "Live technical SEO proof and agency delivery without brittle connector dashboards",
    verdictBody:
      "Many agencies stitch a general project portal together with manually maintained BI dashboards: clients bounce between a chat/to-do workspace that knows nothing about technical SEO crawls and a separate dashboard link whose third-party connectors break or drift out of sync. Mission Control OS pairs your agency's internal delivery tasks (/app/tasks) and saved audit snapshots (/app/reports) directly with a permission-scoped Client Portal (/portal) backed by real crawl data.",
    whenMissionControlFits: [
      "You want external clients to log into one isolated /portal (outside Clerk staff seats at $0 extra) to inspect curated technical SEO/AEO findings, broken-link and missing-alt health trends, workspace contacts, and CSV exports.",
      "You want technical crawl findings from Rust mc-agent to flow straight into internal client delivery tasks (/app/tasks) and immutable saved report snapshots (/app/reports) without rebuilding slide decks or spreadsheets.",
      "You want multi-brand stakeholders granted multiple client workspaces to switch cleanly between granted accounts and website origins inside /portal with verified email claim binding.",
    ],
    whenAlternativeFits: [
      "You want a client-facing message board, real-time group chat room, file-vault document repository, or shared client-commenting task threads like Basecamp (in Mission Control OS, internal delivery tasks live in /app/tasks while /portal focuses on shared findings, health trends, contacts, and CSV exports).",
      "You need custom multi-source BI dashboards blending Google Analytics 4, Google Ads, Meta Ads, Search Console, or SQL data warehouses with drag-and-drop visualization widgets like Looker Studio.",
    ],
    matrixHeading: "Workflow & architecture comparison: Client Portal, reporting & delivery",
    matrixRows: [
      {
        id: "basecamp-portal-auth",
        dimension: "Client Portal auth & tenant isolation",
        missionControl:
          "Admin-managed Convex per-client email grants and verified email claim binding at /portal — strictly outside your agency Clerk staff org, with zero visibility into internal agency deals, tasks, or ungranted clients.",
        alternativeStack:
          "General PM portals rely on per-project client toggles while standalone BI dashboards commonly rely on link-sharing permissions or separate Google account access.",
      },
      {
        id: "basecamp-shared-findings",
        dimension: "Curated technical SEO/AEO findings",
        missionControl:
          "Agency staff toggle individual or bulk findings as shared in /app/audit; clients filter shared issues by type in /portal and download portal-shared-findings.csv on demand.",
        alternativeStack:
          "PM portals have no structured SEO finding schema, and BI dashboards require third-party spreadsheet or CSV connectors just to surface technical audit tables.",
      },
      {
        id: "basecamp-health-trends",
        dimension: "Audit health trends & saved snapshots",
        missionControl:
          "Every completed mc-agent run records site metrics automatically — rendering broken-link and missing-alt trend sparklines inside /portal and immutable CSV-exportable audit snapshots inside /app/reports.",
        alternativeStack:
          "Agencies manually upload monthly PDF exports to a PM thread or maintain external data-source connectors that break when schemas or tokens expire.",
      },
      {
        id: "basecamp-delivery-bridge",
        dimension: "Agency delivery tasks & CRM context",
        missionControl:
          "Promote technical audit findings into client delivery tasks in /app/tasks in one click alongside partitioned Agency/Client CRM records and client contacts surfaced cleanly in /portal.",
        alternativeStack:
          "BI dashboards are read-only and disconnected from fulfillment tasks; general PM portals require re-typing SEO issues from external audit exports.",
      },
      {
        id: "basecamp-multi-client",
        dimension: "Multi-client stakeholder switching",
        missionControl:
          "A single verified client stakeholder granted multiple workspaces switches smoothly between granted clients and website origins inside /portal with zero staff-seat consumption.",
        alternativeStack:
          "Multi-location or franchise stakeholders often juggle separate dashboard links and separate project rooms across tools.",
      },
      {
        id: "basecamp-scope-honesty",
        dimension: "BI connectors & client chat rooms",
        missionControl:
          "Purpose-built for technical SEO/AEO audit transparency, health trends, contacts, CSV exports, and internal agency fulfillment — not a paid-ads BI builder or client group chat room.",
        alternativeStack:
          "Looker Studio excels at custom paid-ads/GA4 BI visualizations, and Basecamp excels at client-facing message boards and campfire chat threads.",
      },
    ],
    highlights: [
      {
        badge: "Verified Grants",
        title: "Convex email grants outside Clerk staff seats",
        body: "Agency Admins invite client stakeholders by email from /app/portal. Verified email claim binding unlocks only explicitly granted client workspaces at $0 extra on every tier.",
      },
      {
        badge: "Curated Findings",
        title: "Live shared findings table + on-demand CSV",
        body: "Keep raw internal triage private in /app/audit and publish only approved findings to /portal, where clients filter by finding type and export CSV anytime.",
      },
      {
        badge: "Zero Connectors",
        title: "Built-in trend sparklines & saved /app/reports",
        body: "Every completed mc-agent crawl automatically updates broken-link and missing-alt sparklines in /portal and supports immutable CSV-exportable snapshots in /app/reports.",
      },
      {
        badge: "Connected Delivery",
        title: "1-click finding-to-task promotion in /app/tasks",
        body: "Turn crawled technical defects directly into tracked client delivery tasks and projects inside your agency cockpit instead of pasting CSV rows into external PM threads.",
      },
    ],
    migrationSteps: [
      {
        step: "01",
        title: "Run an audit or browser sample demo on a client site",
        detail:
          "Create your free workspace, register a client location and website origin, and run a local Rust mc-agent crawl (or browser sample demo) to populate findings and health metrics.",
      },
      {
        step: "02",
        title: "Promote fixes to /app/tasks & save snapshots in /app/reports",
        detail:
          "Move high-impact technical fixes into client delivery projects in /app/tasks, archive point-in-time CSV snapshots in /app/reports, and toggle Client Portal sharing on approved findings.",
      },
      {
        step: "03",
        title: "Invite unlimited stakeholders to /portal at $0 extra",
        detail:
          "Send email-bound portal grants from /app/portal so clients review live findings, trend sparklines, contacts, and CSV exports without broken BI connectors or extra seat bills.",
      },
    ],
    faqs: [
      {
        question: "What can external clients actually see inside Mission Control OS /portal vs. Basecamp?",
        answer:
          "Inside /portal, invited stakeholders see explicitly shared technical audit findings (with type filtering and CSV export), site health trend sparklines for broken links and missing alt text, and contacts for their granted client workspace(s). Unlike Basecamp, /portal does not expose internal agency task boards, client chat rooms, or file vaults — internal delivery tasks stay cleanly inside /app/tasks for your agency team.",
      },
      {
        question: "Does Mission Control OS replace Looker Studio for Google Ads, Meta Ads, or GA4 dashboards?",
        answer:
          "No. Mission Control OS eliminates manual connector maintenance for technical SEO and AEO audit reporting by streaming Rust mc-agent findings, health trend sparklines, saved /app/reports snapshots, and CSV exports natively from Convex. Agencies that build custom paid-ads or GA4 visualizations can keep Looker Studio for those channels while using Mission Control OS for technical SEO delivery and /portal transparency.",
      },
      {
        question: "How are saved audit snapshots in /app/reports different from /portal?",
        answer:
          "Agency teams archive immutable point-in-time crawl summaries (broken links, missing alt, duplicate %, pages crawled, and finding counts by type) inside /app/reports with client filtering and one-click CSV export. External stakeholders use /portal to inspect live explicitly shared findings, trend sparklines across completed crawls, workspace contacts, and shared-findings CSV exports.",
      },
      {
        question: "How does verified email claim binding protect client data in /portal?",
        answer:
          "Portal access is enforced server-side in Convex through per-client portal grants and allowlists managed by Agency Admins. Stakeholders must authenticate with a verified email matching their grant before claiming access, and every query is strictly scoped to their claimed client workspaces without granting Clerk staff organization membership.",
      },
    ],
    relatedUseCaseSlug: "agency-client-portal",
    attributionSource: "compare_basecamp_looker",
  },
};

export const COMPARE_LIST: ReadonlyArray<CompareSpec> = [
  COMPARE_SPECS["mission-control-os-vs-screaming-frog-and-semrush"],
  COMPARE_SPECS["mission-control-os-vs-ahrefs-and-sitebulb"],
  COMPARE_SPECS["mission-control-os-vs-brightlocal-and-whitespark"],
  COMPARE_SPECS["mission-control-os-vs-gohighlevel-and-agencyanalytics"],
  COMPARE_SPECS["mission-control-os-vs-hubspot-and-monday"],
  COMPARE_SPECS["mission-control-os-vs-buffer-and-clickup"],
  COMPARE_SPECS["mission-control-os-vs-asana-and-sprout-social"],
  COMPARE_SPECS["mission-control-os-vs-basecamp-and-looker-studio"],
];

export type LegalPageSlug = "terms" | "privacy" | "refunds";

export type LegalPageMeta = {
  readonly slug: LegalPageSlug;
  readonly path: `/${LegalPageSlug}`;
  readonly ogImage: `/og/${LegalPageSlug}.png`;
  readonly ogImageAlt: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly heading: string;
  readonly breadcrumbLabel: string;
  readonly updatedAt: string;
  readonly dateModified: string;
};

export const LEGAL_PAGE_META: Record<LegalPageSlug, LegalPageMeta> = {
  terms: {
    slug: "terms",
    path: "/terms",
    ogImage: "/og/terms.png",
    ogImageAlt:
      "Mission Control OS Terms of Service — agency workspaces, authorized local crawler usage, Client Portal responsibilities, and flat subscription billing.",
    metaTitle: "Terms of Service · Mission Control OS",
    metaDescription:
      "Terms of Service governing agency workspaces, authorized local mc-agent crawler usage, isolated Client Portals, and subscriptions on Mission Control OS.",
    heading: "Terms of Service",
    breadcrumbLabel: "Terms of Service",
    updatedAt: "December 6, 2026",
    dateModified: "2026-12-06",
  },
  privacy: {
    slug: "privacy",
    path: "/privacy",
    ogImage: "/og/privacy.png",
    ogImageAlt:
      "Mission Control OS Privacy Policy — multi-tenant Clerk and Convex isolation, local crawler artifact privacy, Client Portal separation, and Stripe billing metadata.",
    metaTitle: "Privacy Policy · Mission Control OS",
    metaDescription:
      "How Mission Control OS collects, isolates, and protects agency workspace data, local crawler findings, Client Portal records, and Stripe billing metadata.",
    heading: "Privacy Policy",
    breadcrumbLabel: "Privacy Policy",
    updatedAt: "December 6, 2026",
    dateModified: "2026-12-06",
  },
  refunds: {
    slug: "refunds",
    path: "/refunds",
    ogImage: "/og/refunds.png",
    ogImageAlt:
      "Mission Control OS Refund and Cancellation Policy — self-serve Stripe Billing Portal cancellation, proration, and 14-day initial-charge refund support.",
    metaTitle: "Refund & Cancellation Policy · Mission Control OS",
    metaDescription:
      "Subscription renewal cancellation, Stripe Billing Portal plan changes, and 14-day initial-charge refund terms for Mission Control OS agency plans.",
    heading: "Refund & Cancellation Policy",
    breadcrumbLabel: "Refund Policy",
    updatedAt: "December 6, 2026",
    dateModified: "2026-12-06",
  },
};

export const LEGAL_PAGE_LIST: ReadonlyArray<LegalPageMeta> = [
  LEGAL_PAGE_META.terms,
  LEGAL_PAGE_META.privacy,
  LEGAL_PAGE_META.refunds,
];

export type DocsLaunchStep = {
  readonly step: string;
  readonly badge: string;
  readonly title: string;
  readonly summary: string;
  readonly details: ReadonlyArray<string>;
};

export type DocsCliCommand = {
  readonly id: string;
  readonly subcommand: string;
  readonly summary: string;
  readonly command: string;
  readonly flags: string;
};

export const DOCS_PAGE_META = {
  path: "/docs" as const,
  ogImage: "/og/docs.png" as const,
  ogImageAlt:
    "Mission Control OS Documentation — Agency Launch Walkthrough, Local Rust mc-agent CLI Quickstart, Isolated /portal Sharing, and Dual CRM Setup.",
  metaTitle: "Docs & Local Agent Quickstart — Mission Control OS",
  metaDescription:
    "Launch your agency workspace with our interactive mc-agent CLI builder, launch readiness checklist, local Rust crawler guide, and /portal setup.",
  articleHeadline: "Mission Control OS Agency Launch & Local Rust mc-agent Quickstart",
  breadcrumbLabel: "Docs",
  datePublished: "2026-12-19",
  dateModified: "2026-12-27",
} as const;

export const DOCS_LAUNCH_STEPS: ReadonlyArray<DocsLaunchStep> = [
  {
    step: "01",
    badge: "Clerk Organizations",
    title: "Create your agency workspace & invite staff",
    summary:
      `Sign up without a credit card to create your Clerk Organization and auto-provisioned Self Client workspace, then walk through the 8-step /onboarding checklist. Paid plans scale strictly by Clerk-synced staff seats: Starter ($${PLANS.starter.priceMonthly}/mo, ${PLANS.starter.seats} seats), Agency Pro ($${PLANS.pro.priceMonthly}/mo, ${PLANS.pro.seats} seats), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo, ${PLANS.enterprise.seats} seats).`,
    details: [
      "8-step /onboarding flow: Agency profile, Self Client, Invite team, Sending domain, Primary site, Connect channels, First project, and Run first audit.",
      "Active organization members plus pending staff invitations count toward your Clerk Organization seat limit.",
      "External Client Portal stakeholders stay outside your Clerk staff organization at $0 extra on every tier.",
    ],
  },
  {
    step: "02",
    badge: "Local Rust mc-agent",
    title: "Install & pair the local Rust mc-agent daemon",
    summary:
      "Build or run apps/agent on agency hardware so technical SEO and AEO crawls run locally with zero per-page SaaS crawl credits. For live Convex job polling, issue a revocable 256-bit per-agency mc_agent_* refresh token via the Admin-only Convex mutation agent.issueToken and save it in your 0600 local config.json alongside your Convex site URL.",
    details: [
      "Core CLI subcommands: paths (locate data and artifacts directory), heartbeat (verify presence), crawl (run local crawl JSON to stdout), poll (claim one queued Convex job), and daemon (30-second heartbeat + poll loop).",
      "In daemon mode, mc-agent polls Convex jobs when --convex-site or config.json convex_site is configured, and passes the token to child poll runs via environment variable rather than CLI argv.",
      "User-service scripts ship in apps/agent/install/install.sh (macOS LaunchAgent & Linux systemd --user) and apps/agent/install/windows/install-user-task.ps1 (native Windows PowerShell). Remember to configure convex_site in config.json for live job polling.",
    ],
  },
  {
    step: "03",
    badge: "Zero Crawl Metering",
    title: "Run unmetered local SEO & AEO crawls",
    summary:
      "Queue on-demand or recurring crawls (1–720 hour intervals) from /app/audit, or test immediately in the browser with Run sample audit (demo) before pairing hardware. When local Playwright Chromium is present, mc-agent executes rendered and cwv passes (sampling LCP, CLS, FCP, and TTFB on the origin plus up to 4 shallow pages) and falls back automatically to http_only otherwise.",
    details: [
      "Configurable CLI --max-pages cap (default 25), soft 150ms inter-page delay, and optional logged --ignore-robots override for authorized client audits.",
      "Raw per-run HTML directories (artifacts/run_<id>/) are deleted automatically after completion via cleanup_artifacts, leaving only compact local JSON summaries while structured findings, health metrics, and bounded internal link graphs (up to 200 nodes and 500 edges) stream to Convex.",
      "Recurring crawl schedules enqueue automatically when mc-agent heartbeated within 10 minutes (the /app/audit header displays the online badge within 5 minutes).",
    ],
  },
  {
    step: "04",
    badge: "Isolated /portal",
    title: "Share curated findings via /portal email grants",
    summary:
      "Keep raw crawl triage private in /app/audit and toggle sharing only on approved findings. Agency Admins invite client stakeholders by email in /app/portal, creating server-enforced Convex portalGrants and portalAllowlist rows outside your Clerk staff org.",
    details: [
      "Stakeholders sign in at /portal using a verified email address; claim binding fails closed unless the identity email is verified.",
      "Invited stakeholders view only explicitly shared findings (with type filtering), broken-link and missing-alt trend sparklines, workspace contacts, and on-demand portal-shared-findings.csv export.",
      "Internal agency deals, unshared findings, delivery task boards, and other clients are never exposed in /portal.",
    ],
  },
  {
    step: "05",
    badge: "Dual CRM & Delivery",
    title: "Connect Dual CRM, tasks, social approvals & webhooks",
    summary:
      "Operate your agency sales pipeline inside a dedicated Agency CRM workspace completely partitioned from per-client CRMs, then connect delivery projects, look-ahead social approvals, saved audit snapshots, and Admin-only HTTPS webhooks.",
    details: [
      "Dual CRM (/app/crm & /app/pipeline): 5 inbox channels (email, sms, social_dm, web_form, live_chat) and a 5-stage pipeline (qualified, proposal, negotiation, won, lost) where marking an agency deal won creates a Client record and isolated Client CRM workspace.",
      "Tasks & Projects (/app/tasks): switch across All, CRM nurture, and Client PM lenses, promote audit findings into delivery tasks in 1 click, and promote nurture tasks into client projects.",
      "Operations (/app/social, /app/reports, /app/automations): 1–12 week default-approved internal social approval calendar (external account ID tracking, not native OAuth social API auto-publishing), immutable CSV-exportable audit snapshots, Admin-only Resend sending-domain DNS verification, Trigger.dev failure recovery handoffs, and SSRF-hardened HTTPS-only outbound webhooks.",
    ],
  },
];

export const DOCS_CLI_COMMANDS: ReadonlyArray<DocsCliCommand> = [
  {
    id: "paths",
    subcommand: "paths",
    summary: "Print the OS-native mc-agent data directory and initialize the local artifacts folder.",
    command: "cargo run --manifest-path apps/agent/Cargo.toml -- paths",
    flags: "Creates <data_dir>/artifacts and shows where 0600 config.json belongs.",
  },
  {
    id: "crawl",
    subcommand: "crawl",
    summary: "Run a standalone local technical SEO & AEO crawl (zero secrets required) and emit JSON findings to stdout.",
    command:
      "cargo run --manifest-path apps/agent/Cargo.toml -- crawl --origin https://example.com --mode cwv --max-pages 25",
    flags: "--origin <URL> · --mode rendered|http_only|cwv (default rendered) · --max-pages <N> (default 25) · --cwv · --ignore-robots (logged)",
  },
  {
    id: "heartbeat",
    subcommand: "heartbeat",
    summary: "Verify per-agency mc_agent_* token authentication and update live presence in /app/audit.",
    command:
      "cargo run --manifest-path apps/agent/Cargo.toml -- heartbeat --convex-site https://<your-convex-site>",
    flags: "Reads refresh_token, agency_id, and convex_site from 0600 config.json when present.",
  },
  {
    id: "poll",
    subcommand: "poll",
    summary: "Claim one queued Convex crawl run, execute locally, batch-stream findings (chunks of 200), and complete metrics.",
    command:
      "cargo run --manifest-path apps/agent/Cargo.toml -- poll --convex-site https://<your-convex-site> --max-pages 25",
    flags: "--convex-site <URL> (required on CLI or via env) · --max-pages <N> (default 25) · uses paired 0600 config.json token.",
  },
  {
    id: "daemon",
    subcommand: "daemon",
    summary: "Run as a foreground user service (wrapped by LaunchAgent, systemd --user, or Windows task) on a 30-second loop.",
    command:
      "cargo run --manifest-path apps/agent/Cargo.toml -- daemon --convex-site https://<your-convex-site>",
    flags: "Requires --convex-site or config.json convex_site to poll Convex jobs; forwards token to child poll runs via env (never argv).",
  },
];

export const DOCS_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "What commands does the local Rust mc-agent CLI support?",
    answer:
      "The mc-agent binary ships five subcommands in apps/agent/src/main.rs: paths (prints the local data and artifacts directory), crawl (runs a standalone local technical SEO/AEO crawl streaming JSON findings to stdout with --origin, --mode rendered|http_only|cwv, --max-pages, --cwv, and logged --ignore-robots), heartbeat (updates agent presence), poll (claims and completes one queued Convex crawl job in 200-finding batches), and daemon (runs a 30-second heartbeat and poll loop).",
  },
  {
    question: "How do we pair mc-agent with our agency workspace?",
    answer:
      "Agency Admins issue a revocable 256-bit per-agency mc_agent_* refresh token through the Admin-only Convex mutation agent.issueToken (stored strictly as a SHA-256 hash in Convex) and place refresh_token, agency_id, and convex_site inside the agent's 0600 config.json directory printed by mc-agent paths. In local development, the open-source Electron companion shell (apps/desktop) can also write 0600 config.json and supervise installation.",
  },
  {
    question: "What happens if Playwright is not installed on the machine running mc-agent?",
    answer:
      "When --mode rendered or --mode cwv is requested without Playwright available locally, mc-agent logs a warning and falls back automatically to fast http_only crawling. All core technical SEO and AEO HTML checks still execute locally with zero per-page fees, while Core Web Vitals sampling (LCP, CLS, FCP, TTFB) resumes automatically once Playwright Chromium is installed.",
  },
  {
    question: "How do recurring crawl schedules work when the local agent goes offline?",
    answer:
      "Crawl schedules configured between 1 and 720 hours in /app/audit check agent presence before queuing new runs. If your paired mc-agent has heartbeated within the last 10 minutes, the scheduler queues the crawl automatically; if the agent is offline, it defers the next check by 1 hour without piling up duplicate queued runs. The /app/audit header displays the online indicator when a heartbeat arrived within 5 minutes.",
  },
  {
    question: "Can our team test audits, Dual CRM, and Client Portal before installing mc-agent?",
    answer:
      "Yes. Sign up free without a credit card to receive your Clerk Organization and auto-provisioned Self Client workspace. Add a website origin in /onboarding or /app/clients, click Run sample audit (demo) in /app/audit to populate clusters, link-graph structure, and report snapshots, and test Dual CRM, Tasks, Social Calendar, and /portal grants entirely in the browser before pairing mc-agent.",
  },
  {
    question: "Can we build mc-agent CLI commands and rollout checklists before installing the binary?",
    answer:
      "Yes. The interactive #cli-builder on /docs generates copy-ready commands for paths, crawl, heartbeat, poll, and daemon subcommands plus recurring 1–720 hour schedules and exports a one-click partner-ready Markdown rollout plan purely client-side with zero tokens embedded in command arguments, paired with the interactive #migration-checklist launch readiness tracker and Markdown readiness summary export.",
  },
];

export type SecurityPillar = {
  readonly id: string;
  readonly badge: string;
  readonly title: string;
  readonly summary: string;
  readonly controls: ReadonlyArray<string>;
};

export type SecurityHeaderSpec = {
  readonly header: string;
  readonly value: string;
  readonly purpose: string;
};

export const SECURITY_PAGE_META = {
  path: "/security" as const,
  ogImage: "/og/security.png" as const,
  ogImageAlt:
    "Mission Control OS Security Architecture — Multi-Tenant Clerk RBAC, Dual CRM Boundaries, Isolated /portal Grants, Local Rust Crawler Privacy, and HTTP Security Headers.",
  metaTitle: "Security & Multi-Tenant Architecture — Mission Control OS",
  metaDescription:
    "Inspect multi-tenant Clerk RBAC, Dual CRM boundaries, /portal grants, HTTP headers, and our zero-network SSRF and tenant security inspector.",
  breadcrumbLabel: "Security",
  dateModified: "2026-12-27",
} as const;

export const SECURITY_PILLARS: ReadonlyArray<SecurityPillar> = [
  {
    id: "tenancy-rbac",
    badge: "Clerk Organizations + Convex",
    title: "Multi-tenant agency partitioning & server-enforced RBAC",
    summary:
      "Every agency maps 1:1 to a dedicated Clerk Organization (agencies.by_clerkOrg). Every Convex query, mutation, and action verifies Clerk JWT organization claims server-side before touching workspace records.",
    controls: [
      "Server auth helpers (convex/lib/auth.ts) enforce requireUser, requireAgencyOrg, requireAgency, requireAgencyAdmin, and requireActionAgencyAdmin across flat and nested Clerk JWT v2 organization claims.",
      "Agency Admin permissions (org:admin / admin) are strictly required for Stripe Checkout and Billing Portal actions, Resend sending-domain provisioning, outbound webhooks, Client Portal invites and revocations, agent token issuance, and automation or template edits.",
      "Tenant queries use indexed lookups instead of full-table scans: collectAgencyTasks, findCrmWorkspace, and ensureCrmWorkspace in convex/lib/tenant.ts, assertSiteInAgency in convex/crawl.ts and convex/schedules.ts, and assertRunInAgency in convex/crawl.ts and convex/findings.ts enforce agency ownership on every ID.",
    ],
  },
  {
    id: "dual-crm-boundary",
    badge: "Workspace Partitioning",
    title: "Dual CRM data boundary (Agency CRM vs. Client CRM)",
    summary:
      "Prospect sales data never shares a table bucket with client accounts. Convex crmWorkspaces explicitly separates your agency workspace (kind: \"agency\") from isolated per-client CRM workspaces (kind: \"client\" + clientId).",
    controls: [
      "Contacts, companies, opportunities, and 5-channel inbox conversations are indexed strictly by workspaceId, preventing cross-client or agency-to-client data bleed.",
      "Conversation creation and message ingestion verify both workspace agency ownership and contact workspace membership before inserting messages.",
      "Converting an agency opportunity to won automatically provisions a separate delivery Client record and its own isolated Client CRM workspace.",
    ],
  },
  {
    id: "portal-isolation",
    badge: "Convex ACL · 0 Staff Seats",
    title: "Isolated /portal external stakeholder access",
    summary:
      "External client stakeholders never join your Clerk staff organization. Authorization runs strictly through Admin-managed per-client Convex grants (portalGrants and portalAllowlist) outside agency staff seats.",
    controls: [
      "Invite claiming (portal.claimInvite) and active grant resolution (getActivePortalGrants) fail closed unless the Clerk identity carries a verified email address (extractVerifiedIdentityEmail).",
      "Portal queries return only explicitly shared audit findings (shared: true), site health trend snapshots (metricsForPortalSite), and contacts for that stakeholder's granted client workspace(s).",
      "Agency Admins can revoke a grant at any time via portal.revoke, atomically deleting both the grant and matching portalAllowlist entry; internal CRM deals, unshared findings, and agency task boards are never accessible from /portal.",
    ],
  },
  {
    id: "local-crawler-privacy",
    badge: "Local Hardware Execution",
    title: "Local Rust mc-agent execution & hashed token binding",
    summary:
      "Site crawls execute on your own hardware via the local Rust mc-agent rather than shared metered third-party spider queues, keeping raw HTML page captures off Mission Control OS cloud servers.",
    controls: [
      "Per-agency 256-bit mc_agent_* refresh tokens are generated with cryptographically strong randomness (crypto.getRandomValues), stored strictly as SHA-256 digests in Convex agentTokens, and never returned by read queries.",
      "Convex HTTP /agent/* routes authoritatively bind agencyId from the hashed token and reject conflicting X-MC-Agency-Id headers or payloads with HTTP 403 agency_mismatch.",
      "Per-run raw HTML directories (artifacts/run_<id>/) are removed automatically by cleanup_artifacts after crawl completion, retaining only compact local JSON summaries; in daemon mode tokens pass to child poll runs via environment variable rather than CLI argv.",
      "The open-source Electron desktop shell (apps/desktop) runs with contextIsolation: true and nodeIntegration: false, stores its own companion credentials via OS safeStorage (with 0600 fallback), and writes mc-agent config.json with 0600 permissions.",
    ],
  },
  {
    id: "billing-webhooks-headers",
    badge: "Stripe · SSRF Defense · Headers",
    title: "Stripe-hosted billing, SSRF-hardened webhooks & strict HTTP headers",
    summary:
      "Payment cards never touch Mission Control OS servers, outbound webhooks enforce DNS-pinned SSRF protection, and every HTTP response applies strict security and caching guardrails.",
    controls: [
      "Stripe Checkout and the Stripe Customer Billing Portal handle all payment card entry, invoices, upgrades, and cancellations. Inbound /stripe/webhook requests verify HMAC-SHA256 Stripe-Signature headers with constant-time comparison, a 5-minute timestamp replay window, live/test livemode alignment, and monotonic state transitions.",
      "Admin-only outbound automation webhooks (convex/webhooks.ts) enforce HTTPS port 443 only, forbid embedded URL credentials and redirects, require a public FQDN, block loopback, RFC 1918 private, CGNAT, link-local/cloud metadata, and non-global IPv6 addresses across all A/AAAA DNS records, pin the HTTPS socket to pre-validated IPs to block DNS rebinding, and cap payloads at 64 KB with a 10-second timeout. (Outbound webhooks are SSRF-hardened HTTPS-only, not HMAC-signed.)",
      "CSV exports neutralize spreadsheet formula injection on headers and cells (apps/web/src/lib/export-csv.ts), JSON-LD scripts escape HTML/JS separators (serializeJsonLd), and marketing attribution uses a strict closed allowlist with zero PII.",
    ],
  },
];

export const SECURITY_HEADERS_LIST: ReadonlyArray<SecurityHeaderSpec> = [
  {
    header: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
    purpose: "Enforces HTTPS transport on canonical production traffic for one year across subdomains.",
  },
  {
    header: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    purpose: "Blocks clickjacking iframe embeds, base-tag hijacking, and legacy plugin object loads.",
  },
  {
    header: "X-Frame-Options & X-Content-Type-Options",
    value: "DENY · nosniff",
    purpose: "Prevents framing on legacy user agents and disables MIME-type sniffing across HTML and static assets.",
  },
  {
    header: "Referrer-Policy & Permissions-Policy",
    value: "strict-origin-when-cross-origin · camera=(), microphone=(), geolocation=()",
    purpose: "Minimizes cross-origin referrer leakage and disables unused sensitive browser hardware APIs.",
  },
  {
    header: "Cache-Control & X-Robots-Tag (Private / Auth)",
    value: "private, no-store · noindex, nofollow",
    purpose: "Cache-Control: private, no-store triggers fail-closed on private routes (/app, /portal, /onboarding, /select-agency, /sign-in, /sign-up, /api), 4xx+/307 responses, and any request carrying Clerk session cookies, Authorization headers, or Set-Cookie; X-Robots-Tag: noindex, nofollow applies to private routes, 4xx+ responses, and non-canonical hosts.",
  },
];

export const SECURITY_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "How are agency tenants isolated inside Clerk Organizations and Convex?",
    answer:
      "Each agency workspace maps 1:1 to a Clerk Organization via agencies.by_clerkOrg. Every Convex query, mutation, and action requires a verified Clerk identity with active organization claims and scopes reads and writes through agency-indexed lookups and explicit ownership checks before returning or mutating any client, site, CRM, or task record.",
  },
  {
    question: "Which actions require an Agency Admin role instead of a Member role?",
    answer:
      "Server-side Admin checks (org:admin or admin) guard Stripe Checkout and Billing Portal sessions, team seat resyncs, Client Portal invites and revocations, Resend sending-domain provisioning, outbound automation webhook execution, automation and template edits, Connected Accounts changes, and per-agency mc-agent token issuance.",
  },
  {
    question: "How does Mission Control OS prevent Client Portal stakeholders from seeing internal agency data?",
    answer:
      "Client Portal users do not belong to your Clerk staff organization. Instead, Convex verifies an explicit per-client portal grant bound to the user's verified email address and scopes /portal queries strictly to shared findings (shared: true), site health snapshots, and that client's workspace contacts—blocking internal deals, unshared findings, delivery task boards, and other client records.",
  },
  {
    question: "How are outbound automation webhooks protected against SSRF and DNS rebinding?",
    answer:
      "Admin-only outbound webhooks validate HTTPS port 443 public FQDNs with no embedded credentials, resolve all A and AAAA DNS records before connecting, reject loopback, RFC 1918 private, CGNAT, link-local, cloud metadata, and non-global IPv6 ranges (including alternate numeric encodings), pin the TLS socket directly to validated IP addresses, disable HTTP redirects, and enforce a 64 KB payload cap with a 10-second timeout.",
  },
  {
    question: "Does Mission Control OS store raw crawl HTML or payment card numbers?",
    answer:
      "No. Raw crawl HTML stays on the local machine running mc-agent and per-run HTML directories are deleted automatically after each run (only structured findings, summary metrics, and bounded 200-node link graphs stream to Convex). All payment card entry and billing management happen directly on Stripe-hosted Checkout and Billing Portal pages.",
  },
  {
    question: "Can our security reviewers test SSRF and tenant-isolation checks before signing up?",
    answer:
      "Yes. The interactive #security-inspector on /security runs purely client-side with zero outbound network requests against synthetic examples, letting reviewers inspect outbound webhook SSRF URL validation (HTTPS port 443 public FQDNs, blocking loopback, RFC 1918 private, CGNAT, link-local, and cloud metadata ranges) alongside Clerk Org RBAC, Dual CRM, and /portal grant boundaries, and copy a synthetic partner-ready Markdown verification summary for internal review docs.",
  },
];

