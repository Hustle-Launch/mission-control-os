/**
 * Pure marketing copy, comparison matrix, and FAQ single source of truth.
 * Zero React/Convex runtime imports — safe in SSR, browser routes, SEO JSON-LD, and bun unit tests.
 * Uses relative imports so monorepo root `bun test` resolves cleanly without tsconfig path aliases.
 */

import { PLAN_ORDER, PLANS, type PlanId } from "../../convex/lib/plans";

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
