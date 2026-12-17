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

export type UseCaseSlug =
  | "local-seo-audits"
  | "agency-client-portal"
  | "social-approvals-and-reporting";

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
};

export const USE_CASES_HUB_FAQS: ReadonlyArray<FaqItem> = [
  {
    question: "Are all three agency workflows included in every Mission Control OS plan?",
    answer:
      `Yes. Local Rust mc-agent SEO/AEO audits, the isolated Client Portal and partitioned CRMs, and the look-ahead social calendar, reporting, and automations suite are included on Starter ($${PLANS.starter.priceMonthly}/mo), Agency Pro ($${PLANS.pro.priceMonthly}/mo), and Enterprise ($${PLANS.enterprise.priceMonthly}/mo). Plans scale solely by agency staff seats.`,
  },
  {
    question: "Can an agency adopt one workflow first and expand into the rest later?",
    answer:
      "Yes. Many teams start by running the browser sample audit demo or pairing the local Rust mc-agent for technical SEO audits on their Self Client workspace, then turn on per-client CRMs, delivery projects, Client Portal invitations, and social calendars inside the same workspace as clients onboard.",
  },
  {
    question: "How does Mission Control OS keep agency operations isolated across client accounts?",
    answer:
      "Every agency runs inside its own Clerk Organization with Admin and Member roles. Inside Convex, your Agency CRM stays separated from per-client CRMs, delivery projects are scoped by client, and external client stakeholders authenticate into /portal via explicit per-client portal grants without joining your staff organization.",
  },
  {
    question: "Can we test these workflows before adding a credit card?",
    answer:
      "Yes. Create an agency workspace free without entering payment details. Your Self Client workspace is provisioned automatically so you can inspect the Audit cockpit sample demo, dual CRM, Tasks & Projects, Social Calendar, Reports, and Automations before subscribing via Stripe Checkout.",
  },
];

export const USE_CASE_SPECS: Record<UseCaseSlug, UseCaseSpec> = {
  "local-seo-audits": {
    slug: "local-seo-audits",
    path: "/use-cases/local-seo-audits",
    ogImage: "/og/local-seo-audits.png",
    ogImageAlt:
      "Mission Control OS Local Technical SEO and AEO Audits — Rust mc-agent, Playwright Core Web Vitals, issue clustering, run diffs, and zero per-page metering.",
    metaTitle: "Local Technical SEO & AEO Audits — Mission Control OS",
    metaDescription:
      "Run local Rust mc-agent technical SEO and AEO crawls with Playwright Core Web Vitals, HTTP fallback, issue clustering, run diffs, and zero per-page fees.",
    breadcrumbLabel: "Local SEO Audits",
    eyebrow: "Technical SEO & AEO Auditing",
    navLabel: "Local Technical SEO & AEO Audits",
    hubSummary:
      "Crawl client websites with the local Rust mc-agent — Playwright Core Web Vitals + HTTP fallback, zero per-page fees, issue clustering, Fix Next rankings, run diffs, and link-graph depth.",
    headline: "Local technical SEO & AEO audits with zero per-page crawl metering.",
    subheadline:
      "Queue recurring or on-demand crawls from your web cockpit and execute them on your own machine with the Rust mc-agent companion. Stream prioritized findings live into Convex while keeping raw crawl artifacts local.",
    problemHeading: "Stop paying cloud crawl credit taxes on multi-location client sites",
    problemBody:
      "Traditional SaaS crawlers charge per URL crawled or lock Core Web Vitals checks behind top-tier add-ons. Mission Control OS moves execution to your own hardware via the local Rust mc-agent with configurable per-run page caps, then gives your agency a real-time triage cockpit in the browser.",
    highlights: [
      {
        badge: "Rust mc-agent",
        title: "Playwright CWV + automatic HTTP fallback",
        body: "Run rendered crawls with Core Web Vitals checks (LCP, CLS, FCP, TTFB) whenever local Playwright is available, automatically falling back to fast HTTP crawling when running headless without a browser.",
      },
      {
        badge: "Zero metering",
        title: "Configurable per-run page caps, no URL credits",
        body: "Control crawl depth and max_pages per run on your own hardware without per-page SaaS fees, plus opt-in logged robots.txt override controls when auditing staging sites with authorization.",
      },
      {
        badge: "Triage engine",
        title: "Issue clustering & Fix Next prioritization",
        body: "Group findings across technical SEO, AEO structured data, metadata, mixed content, and accessibility defects, then work straight down the Fix Next priority queue.",
      },
      {
        badge: "Verification",
        title: "Run-to-run diffs & site link-graph depth",
        body: "Compare consecutive crawl snapshots side by side, inspect internal link-graph depth structure across pages, schedule recurring crawls, and promote open findings straight into client tasks.",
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
          "Preview the Audit workspace right away with the built-in browser sample audit demo, or pair the local Rust mc-agent with a per-agency token to execute rendered CWV and HTTP crawls on schedule.",
      },
      {
        step: "03",
        title: "Cluster issues, compare runs & ship fixes",
        detail:
          "Filter findings by severity, inspect Fix Next and link-graph depth, promote defects into client tasks with one click, save agency report snapshots, and selectively share approved findings to /portal.",
      },
    ],
    proofPoints: [
      "Detects broken links, off-origin canonicals, accidental noindex, duplicate/missing titles, H1/meta/thin content, missing JSON-LD structured data, OpenGraph, hreflang, missing alt/lang, mixed content, and Core Web Vitals.",
      "Raw HTML and CWV measurement artifacts remain local on the machine running mc-agent while structured findings and health metrics stream into Convex.",
      "Bulk triage actions let teams update finding status or toggle Client Portal visibility across multiple issues at once.",
    ],
    faqs: [
      {
        question: "How does mc-agent handle JavaScript-rendered pages and Core Web Vitals?",
        answer:
          "When local Playwright is available on the machine running mc-agent, crawl runs in CWV or rendered mode render pages with Chromium and capture LCP, CLS, FCP, and TTFB metrics. When Playwright is not installed, mc-agent automatically falls back to fast HTTP crawling without aborting the audit.",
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
  },
  "agency-client-portal": {
    slug: "agency-client-portal",
    path: "/use-cases/agency-client-portal",
    ogImage: "/og/agency-client-portal.png",
    ogImageAlt:
      "Mission Control OS Isolated Agency Client Portal and Dual CRM — unlimited external client users outside staff seats, partitioned Agency and Client CRMs, and won-deal conversion.",
    metaTitle: "Isolated Agency Client Portal & CRM — Mission Control OS",
    metaDescription:
      "Share audit findings, site health trends, and contacts in an isolated Client Portal outside staff seats, backed by partitioned Agency and Client CRMs.",
    breadcrumbLabel: "Client Portal & CRM",
    eyebrow: "Client Portal & Multi-Tenant CRM",
    navLabel: "Isolated Client Portal & Dual CRM",
    hubSummary:
      "Invite unlimited external client stakeholders to a permission-scoped /portal outside your staff seats, backed by partitioned Agency CRM, per-client CRMs, and won-deal client conversion.",
    headline: "An isolated Client Portal and partitioned CRM built for real agency boundaries.",
    subheadline:
      "Give every client stakeholder visibility into shared audit findings, site health trends, contacts, and CSV exports at /portal without adding them to your staff seat bill or risking cross-client CRM leaks.",
    problemHeading: "End cross-client CRM bleed and per-client seat penalties",
    problemBody:
      "Single-tenant CRMs force agencies to cram prospective agency deals and active client contacts into one noisy database, while per-user SaaS pricing punishes agencies for inviting client stakeholders. Mission Control OS isolates Agency CRM, per-client CRM workspaces, and external Client Portal access by design.",
    highlights: [
      {
        badge: "Unlimited portal users",
        title: "Permission-scoped /portal outside staff seats",
        body: "Admins invite external client stakeholders by email via Convex portal grants and allowlists. Clients authenticate into /portal outside your Clerk staff organization, so they never consume agency staff seats.",
      },
      {
        badge: "Curated client view",
        title: "Shared findings, health trends & CSV exports",
        body: "Inside /portal, stakeholders switch between granted client workspaces and websites to inspect explicitly shared audit findings, broken-link and missing-alt trend sparklines, client contacts, and CSV exports.",
      },
      {
        badge: "Dual CRM partition",
        title: "Separate Agency CRM & per-client CRM workspaces",
        body: "Keep your agency's own sales contacts, companies, deals, and multi-channel threads (email, SMS, social DM, web forms, live chat) completely separate from every client's CRM workspace.",
      },
      {
        badge: "Deal-to-delivery",
        title: "Convert won agency deals into delivery Clients",
        body: "Track opportunities across your Agency Pipeline board and mark a deal won to create a delivery Client workspace ready for locations, sites, audits, tasks, and portal grants.",
      },
    ],
    workflowSteps: [
      {
        step: "01",
        title: "Work agency prospects in your private Agency CRM",
        detail:
          "Manage agency contacts, companies, conversations, and deal stages inside the Agency CRM and Pipeline board without exposing prospect records to any client account.",
      },
      {
        step: "02",
        title: "Convert won deals into scoped Client workspaces",
        detail:
          "Moving an agency opportunity to won provisions a dedicated delivery Client workspace where your team manages client-specific CRM records, locations, sites, audits, and projects.",
      },
      {
        step: "03",
        title: "Invite client stakeholders to /portal with Admin RBAC",
        detail:
          "Agency Admins create or revoke per-client portal grants by email. Invited clients verify their email, claim their grant at /portal, and view only the findings and metrics explicitly shared for their workspace.",
      },
    ],
    proofPoints: [
      "Client Portal users authenticate with verified email claim binding in Convex and never join your agency's Clerk Organization.",
      "Agency Admins control portal grants (invite and revoke per client workspace) and explicitly choose which audit findings are shared to /portal.",
      "Internal agency pipeline deals, agency CRM contacts, internal tasks, and other client accounts remain strictly inaccessible from /portal.",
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
        question: "How does converting a won agency deal into a Client workspace work?",
        answer:
          "When your team moves an opportunity in the Agency Pipeline or Agency CRM to the won stage, Mission Control OS automatically converts that opportunity into a delivery Client workspace so onboarding moves directly into site setup, audits, projects, and Client Portal setup.",
      },
    ],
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
  },
};

export const USE_CASE_LIST: ReadonlyArray<UseCaseSpec> = [
  USE_CASE_SPECS["local-seo-audits"],
  USE_CASE_SPECS["agency-client-portal"],
  USE_CASE_SPECS["social-approvals-and-reporting"],
];

