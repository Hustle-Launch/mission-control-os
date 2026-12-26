/**
 * Deterministic local 1200x630 PNG OpenGraph & Twitter preview card generator.
 *
 * - Zero external API calls, zero headless browser, zero system-font fallback (`loadSystemFonts: false`).
 * - Renders pure SVG 1.1 with bundled Neue Haas Grotesk Display Pro TTF faces (`apps/web/public/max/`).
 * - Imports plan prices and seat limits strictly from `apps/web/convex/lib/plans.ts`.
 *
 * Usage: `bun --cwd apps/web run og:generate`
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderAsync, Resvg } from "@resvg/resvg-js";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = resolve(SCRIPT_DIR, "..");
const OUTPUT_DIR = resolve(WEB_DIR, "public/og");
const MAX_FONT_DIR = resolve(WEB_DIR, "public/max");

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;
const FONT_FAMILY = "Neue Haas Grotesk Display Pro";
const SAFE_FILENAME_RE = /^[a-z0-9][a-z0-9-]*\.png$/;

/**
 * Verified OpenType binary metadata (`name[16]` = "Neue Haas Grotesk Display Pro"):
 * - max45.ttf: OS/2 weight 400
 * - max65.ttf: OS/2 weight 500
 * - max75.ttf: OS/2 weight 700
 * - max95.ttf: OS/2 weight 900
 */
const FONT_FILES = [
  resolve(MAX_FONT_DIR, "max45.ttf"),
  resolve(MAX_FONT_DIR, "max65.ttf"),
  resolve(MAX_FONT_DIR, "max75.ttf"),
  resolve(MAX_FONT_DIR, "max95.ttf"),
] as const;

// Catppuccin Mocha + Mission Control Brand Tokens (packages/tokens/src/theme.css)
const C = {
  crust: "#11111b",
  mantle: "#181825",
  base: "#1e1e2e",
  surface0: "#313244",
  surface1: "#45475a",
  text: "#cdd6f4",
  white: "#f8fafc",
  subtext1: "#bac2de",
  subtext0: "#a6adc8",
  sky: "#89dceb",
  sapphire: "#74c7ec",
  flamingo: "#f2cdcd",
  green: "#a6e3a1",
  lavender: "#b4befe",
  peach: "#fab387",
} as const;

export function escapeXml(raw: string): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderMultilineText(opts: {
  x: number;
  y: number;
  lines: ReadonlyArray<string>;
  fontSize: number;
  lineHeight: number;
  fontWeight: 400 | 500 | 700 | 900;
  fill: string;
  letterSpacing?: number;
}): string {
  const ls = opts.letterSpacing ? ` letter-spacing="${opts.letterSpacing}"` : "";
  const tspans = opts.lines
    .map(
      (line, idx) =>
        `<tspan x="${opts.x}" dy="${idx === 0 ? 0 : opts.lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");
  return `<text x="${opts.x}" y="${opts.y}" font-family="${FONT_FAMILY}" font-size="${opts.fontSize}" font-weight="${opts.fontWeight}" fill="${opts.fill}"${ls}>${tspans}</text>`;
}

function renderCardChrome(opts: {
  routeDisplay: string;
  badgeText: string;
  eyebrow: string;
  titleLines: ReadonlyArray<string>;
  subtitleLines: ReadonlyArray<string>;
  bodySvg: string;
  accentGlow?: "sky" | "flamingo" | "green";
}): string {
  const planStrip = PLAN_ORDER.map((id) => {
    const p = PLANS[id];
    return `${p.label} $${p.priceMonthly}`;
  }).join("  ·  ");

  const secondaryGlow = opts.accentGlow === "green" ? C.green : C.flamingo;
  const routeFontSize =
    opts.routeDisplay.length > 78 ? 14 : opts.routeDisplay.length > 60 ? 15 : 18;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  <defs>
    <linearGradient id="bg-grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${C.crust}" />
      <stop offset="55%" stop-color="${C.mantle}" />
      <stop offset="100%" stop-color="${C.base}" />
    </linearGradient>
    <radialGradient id="glow-sky" cx="14%" cy="10%" r="58%">
      <stop offset="0%" stop-color="${C.sky}" stop-opacity="0.22" />
      <stop offset="55%" stop-color="${C.sky}" stop-opacity="0.06" />
      <stop offset="100%" stop-color="${C.sky}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glow-accent" cx="92%" cy="12%" r="50%">
      <stop offset="0%" stop-color="${secondaryGlow}" stop-opacity="0.18" />
      <stop offset="55%" stop-color="${secondaryGlow}" stop-opacity="0.04" />
      <stop offset="100%" stop-color="${secondaryGlow}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="panel-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.surface0}" stop-opacity="0.58" />
      <stop offset="100%" stop-color="${C.mantle}" stop-opacity="0.82" />
    </linearGradient>
    <linearGradient id="featured-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.sky}" stop-opacity="0.16" />
      <stop offset="100%" stop-color="${C.surface0}" stop-opacity="0.72" />
    </linearGradient>
  </defs>

  <!-- Base dark cockpit canvas -->
  <rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#bg-grad)" />
  <rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#glow-sky)" />
  <rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#glow-accent)" />

  <!-- Subtle cockpit grid accent lines -->
  <g stroke="${C.surface1}" stroke-opacity="0.22" stroke-width="1">
    <line x1="64" y1="112" x2="1136" y2="112" />
    <line x1="64" y1="548" x2="1136" y2="548" />
  </g>

  <!-- Outer subtle frame -->
  <rect x="20" y="20" width="1160" height="590" rx="24" fill="none" stroke="${C.sky}" stroke-opacity="0.18" stroke-width="1.5" />

  <!-- Brand mark (inlined launch-keyhole-sky.svg) + Wordmark -->
  <g transform="translate(64, 44) scale(0.24)">
    <circle cx="100" cy="100" r="92" fill="${C.base}" stroke="${C.sky}" stroke-width="10" />
    <path fill="${C.sky}" fill-rule="evenodd" d="M88 34h24v52l-28 36h28v44H88v-52l28-36H88V34z" />
  </g>
  <text x="126" y="76" font-family="${FONT_FAMILY}" font-size="24" font-weight="900" fill="${C.white}" letter-spacing="0.4">Mission Control OS</text>

  <!-- Top-right pill badge -->
  <rect x="854" y="47" width="282" height="40" rx="20" fill="${C.surface0}" fill-opacity="0.65" stroke="${C.sky}" stroke-opacity="0.35" stroke-width="1.2" />
  <circle cx="876" cy="67" r="5" fill="${C.sky}" />
  <text x="892" y="73" font-family="${FONT_FAMILY}" font-size="16" font-weight="500" fill="${C.text}">${escapeXml(opts.badgeText)}</text>

  <!-- Hero eyebrow, headline, subtitle -->
  <text x="64" y="156" font-family="${FONT_FAMILY}" font-size="15" font-weight="700" fill="${C.sky}" letter-spacing="2.2">${escapeXml(opts.eyebrow.toUpperCase())}</text>
  ${renderMultilineText({
    x: 64,
    y: 212,
    lines: opts.titleLines,
    fontSize: 48,
    lineHeight: 56,
    fontWeight: 700,
    fill: C.white,
    letterSpacing: -0.6,
  })}
  ${renderMultilineText({
    x: 64,
    y: opts.titleLines.length > 1 ? 302 : 254,
    lines: opts.subtitleLines,
    fontSize: 21,
    lineHeight: 30,
    fontWeight: 400,
    fill: C.subtext1,
  })}

  <!-- Card-specific dark glass module panel -->
  ${opts.bodySvg}

  <!-- Bottom footer strip -->
  <text x="64" y="584" font-family="${FONT_FAMILY}" font-size="${routeFontSize}" font-weight="700" fill="${C.sky}">${escapeXml(opts.routeDisplay)}</text>
  <text x="1136" y="584" text-anchor="end" font-family="${FONT_FAMILY}" font-size="17" font-weight="500" fill="${C.subtext0}">${escapeXml(`${planStrip} /mo`)}</text>
</svg>`;
}

function renderFeatureGrid(
  items: ReadonlyArray<{
    readonly tag: string;
    readonly title: string;
    readonly desc: string;
    readonly accent: string;
  }>,
  yTop = 360,
): string {
  const count = items.length;
  const gap = 18;
  const totalWidth = 1072;
  const cardWidth = Math.floor((totalWidth - gap * (count - 1)) / count);
  const cardHeight = 158;

  return items
    .map((item, idx) => {
      const x = 64 + idx * (cardWidth + gap);
      return `<g>
    <rect x="${x}" y="${yTop}" width="${cardWidth}" height="${cardHeight}" rx="18" fill="url(#panel-grad)" stroke="${item.accent}" stroke-opacity="0.32" stroke-width="1.2" />
    <rect x="${x + 20}" y="${yTop + 20}" width="10" height="10" rx="5" fill="${item.accent}" />
    <text x="${x + 38}" y="${yTop + 30}" font-family="${FONT_FAMILY}" font-size="13" font-weight="700" fill="${item.accent}" letter-spacing="1.2">${escapeXml(item.tag.toUpperCase())}</text>
    <text x="${x + 20}" y="${yTop + 68}" font-family="${FONT_FAMILY}" font-size="22" font-weight="700" fill="${C.white}">${escapeXml(item.title)}</text>
    ${renderMultilineText({
      x: x + 20,
      y: yTop + 100,
      lines: item.desc.split("\n"),
      fontSize: 16,
      lineHeight: 23,
      fontWeight: 400,
      fill: C.subtext1,
    })}
  </g>`;
    })
    .join("\n");
}

function renderPricingCardSvg(): string {
  const gap = 22;
  const totalWidth = 1072;
  const cardWidth = Math.floor((totalWidth - gap * 2) / 3);
  const yTop = 304;
  const cardHeight = 200;

  const tiersSvg = PLAN_ORDER.map((id, idx) => {
    const plan = PLANS[id];
    const x = 64 + idx * (cardWidth + gap);
    const isFeatured = plan.featured;
    const borderStroke = isFeatured ? C.sky : C.surface1;
    const borderOpacity = isFeatured ? "0.75" : "0.7";
    const fillUrl = isFeatured ? "url(#featured-grad)" : "url(#panel-grad)";

    const popularPill = isFeatured
      ? `<rect x="${x + cardWidth - 134}" y="${yTop + 18}" width="114" height="28" rx="14" fill="${C.sky}" />
         <text x="${x + cardWidth - 77}" y="${yTop + 37}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="12" font-weight="700" fill="${C.crust}">MOST POPULAR</text>`
      : "";

    return `<g>
      <rect x="${x}" y="${yTop}" width="${cardWidth}" height="${cardHeight}" rx="20" fill="${fillUrl}" stroke="${borderStroke}" stroke-opacity="${borderOpacity}" stroke-width="${isFeatured ? 2 : 1.2}" />
      <text x="${x + 24}" y="${yTop + 38}" font-family="${FONT_FAMILY}" font-size="16" font-weight="700" fill="${isFeatured ? C.sky : C.subtext1}" letter-spacing="1.4">${escapeXml(plan.label.toUpperCase())}</text>
      ${popularPill}
      <text x="${x + 24}" y="${yTop + 98}" font-family="${FONT_FAMILY}" font-size="48" font-weight="900" fill="${C.white}">$${plan.priceMonthly}<tspan font-size="20" font-weight="500" fill="${C.subtext0}">/mo</tspan></text>
      <text x="${x + 24}" y="${yTop + 136}" font-family="${FONT_FAMILY}" font-size="19" font-weight="700" fill="${C.green}">Up to ${plan.seats} agency staff seats</text>
      <text x="${x + 24}" y="${yTop + 164}" font-family="${FONT_FAMILY}" font-size="15" font-weight="400" fill="${C.subtext1}">+ Unlimited Client Portal users ($0)</text>
      <text x="${x + 24}" y="${yTop + 186}" font-family="${FONT_FAMILY}" font-size="14" font-weight="400" fill="${C.subtext0}">${escapeXml(plan.summary)}</text>
    </g>`;
  }).join("\n");

  const callout = `<text x="64" y="530" font-family="${FONT_FAMILY}" font-size="16" font-weight="500" fill="${C.subtext1}">Every module + local Rust mc-agent crawls included on every tier  ·  Zero per-page metering  ·  No card to start</text>`;

  return renderCardChrome({
    routeDisplay: "mc.hustlelaunch.com/pricing",
    badgeText: "Flat Agency Plans",
    eyebrow: "Transparent Monthly Pricing",
    titleLines: ["Every agency module included."],
    subtitleLines: [
      "Scale cleanly by Clerk-synced staff seats. External Client Portal users stay free.",
    ],
    bodySvg: `${tiersSvg}\n${callout}`,
    accentGlow: "sky",
  });
}

export type OgCardDefinition = {
  readonly filename: string;
  readonly routePath: string;
  readonly renderSvg: () => string;
};

export const OG_CARD_DEFINITIONS: ReadonlyArray<OgCardDefinition> = [
  {
    filename: "home.png",
    routePath: "/",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com",
        badgeText: "Agency Operating System",
        eyebrow: "Mission Control OS",
        titleLines: ["The operating system for", "local SEO & digital agencies."],
        subtitleLines: [
          "Local technical audits, partitioned dual CRM, delivery tasks, and an isolated Client Portal.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Rust mc-agent",
            title: "Zero Crawl Fees",
            desc: "Local Playwright CWV +\nHTTP fallback audits",
            accent: C.sky,
          },
          {
            tag: "Dual CRM",
            title: "Zero Client Bleed",
            desc: "Agency sales pipeline +\nper-client CRM spaces",
            accent: C.flamingo,
          },
          {
            tag: "Client Portal",
            title: "Unlimited Clients",
            desc: "Scoped /portal access\noutside staff seat caps",
            accent: C.green,
          },
          {
            tag: "Flat Billing",
            title: `$${PLANS.starter.priceMonthly} / $${PLANS.pro.priceMonthly} / $${PLANS.enterprise.priceMonthly}`,
            desc: `${PLANS.starter.seats}, ${PLANS.pro.seats}, or ${PLANS.enterprise.seats} seats —\nevery module included`,
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "pricing.png",
    routePath: "/pricing",
    renderSvg: renderPricingCardSvg,
  },
  {
    filename: "for-agencies.png",
    routePath: "/for-agencies",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/for-agencies",
        badgeText: "Stack Consolidation",
        eyebrow: "Built for SEO & Digital Agencies",
        titleLines: ["One multi-tenant cockpit.", "Replace six disconnected tools."],
        subtitleLines: [
          "Unify technical SEO/AEO crawling, dual CRM, delivery projects, social approvals, and /portal.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Replaces Crawlers",
            title: "Local Rust mc-agent",
            desc: "Configurable page caps, CWV +\nFix Next prioritization",
            accent: C.sky,
          },
          {
            tag: "Replaces Spreadsheets",
            title: "Dual CRM + Pipeline",
            desc: "Separate agency deals & clients;\nwon deals create Client spaces",
            accent: C.flamingo,
          },
          {
            tag: "Replaces Static PDFs",
            title: "Isolated /portal",
            desc: "Shared findings, health trends &\nCSV exports outside staff seats",
            accent: C.green,
          },
        ]),
      }),
  },
  {
    filename: "use-cases.png",
    routePath: "/use-cases",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases",
        badgeText: "Six Agency Workflows",
        eyebrow: "Use Cases",
        titleLines: ["Six agency workflows.", "One reactive workspace."],
        subtitleLines: [
          "Local SEO crawls, AEO readiness, isolated /portal, Dual CRM, social reporting, and multi-surface ops.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Crawl & Readiness",
            title: "SEO & AEO Audits",
            desc: "Local Rust mc-agent CWV,\nJSON-LD & HTTP extractability",
            accent: C.sky,
          },
          {
            tag: "Clients & Pipeline",
            title: "Dual CRM & /portal",
            desc: "Partitioned Agency + Client\nCRM & unlimited /portal ($0)",
            accent: C.green,
          },
          {
            tag: "Ops & Surfaces",
            title: "Delivery & Cockpit",
            desc: "Social approvals, CSV reports,\nCmd+K search & local companion",
            accent: C.flamingo,
          },
        ]),
      }),
  },
  {
    filename: "local-seo-audits.png",
    routePath: "/use-cases/local-seo-audits",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/local-seo-audits",
        badgeText: "Local SEO Crawler",
        eyebrow: "Use Case · Local Rust Crawler",
        titleLines: ["Local technical SEO crawls", "without per-page crawl bills."],
        subtitleLines: [
          "Execute site crawls on your hardware with Rust mc-agent and triage findings live in Convex.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Rendered + Fast",
            title: "Playwright CWV",
            desc: "LCP, CLS, FCP, TTFB +\nautomatic HTTP fallback",
            accent: C.sky,
          },
          {
            tag: "Zero Metering",
            title: "CLI Page Caps",
            desc: "--max-pages on your metal,\nlogged robots.txt override",
            accent: C.green,
          },
          {
            tag: "Change Tracking",
            title: "Diffs & Link Graph",
            desc: "Run comparisons, site depth\n& 1-click task promotion",
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "aeo-and-ai-search-audits.png",
    routePath: "/use-cases/aeo-and-ai-search-audits",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/aeo-and-ai-search-audits",
        badgeText: "AEO & AI Search",
        eyebrow: "Use Case · Answer Engine Readiness",
        titleLines: ["Technical AEO & AI-search", "audits on your own hardware."],
        subtitleLines: [
          "Verify JSON-LD schema presence, semantic headings, thin content, and raw HTTP vs rendered crawlability.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Entity Signals",
            title: "Schema & Metadata",
            desc: "JSON-LD / microdata presence,\nOG tags, hreflang & html lang",
            accent: C.sky,
          },
          {
            tag: "Semantic Hygiene",
            title: "H1, Titles & Content",
            desc: "Empty/multi H1, duplicates,\nthin pages & canonical traps",
            accent: C.green,
          },
          {
            tag: "Bot Extractability",
            title: "HTTP vs Playwright",
            desc: "Test raw HTML against JS\nrendering with zero URL fees",
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "agency-client-portal.png",
    routePath: "/use-cases/agency-client-portal",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/agency-client-portal",
        badgeText: "Isolated Client Portal",
        eyebrow: "Use Case · Client Portal Isolation",
        titleLines: ["Isolated Client Portal", "outside your staff seat bill."],
        subtitleLines: [
          "Share curated audit findings, site health trends, and CSV exports at /portal for unlimited stakeholders.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Zero Extra Seats",
            title: "Unlimited /portal",
            desc: "Convex email grants outside\nyour Clerk agency staff org",
            accent: C.green,
          },
          {
            tag: "Curated Sharing",
            title: "Approved Findings",
            desc: "Explicit per-finding toggles\nkeep internal tasks private",
            accent: C.sky,
          },
          {
            tag: "Client Proof",
            title: "Trends & CSV Export",
            desc: "Broken-link & alt sparklines,\ncontacts & multi-client switch",
            accent: C.flamingo,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "dual-agency-and-client-crm.png",
    routePath: "/use-cases/dual-agency-and-client-crm",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/dual-agency-and-client-crm",
        badgeText: "Dual Agency CRM",
        eyebrow: "Use Case · Partitioned CRM & Pipeline",
        titleLines: ["Dual Agency & Client CRM", "with zero cross-client bleed."],
        subtitleLines: [
          "Keep prospect pipelines separate from per-client workspaces and convert won deals in one step.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Strict Scope",
            title: "Agency vs Client CRM",
            desc: "Separate contacts, companies\n& 5-channel inbox threads",
            accent: C.sky,
          },
          {
            tag: "5-Stage Board",
            title: "Won Deal -> Client",
            desc: "Move agency deals to won\nto create delivery workspaces",
            accent: C.flamingo,
          },
          {
            tag: "Nurture & Ops",
            title: "Tasks & Automations",
            desc: "Promote nurture tasks, verify\ndomains & Trigger.dev flows",
            accent: C.green,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "social-approvals-and-reporting.png",
    routePath: "/use-cases/social-approvals-and-reporting",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/social-approvals-and-reporting",
        badgeText: "Delivery & Reporting",
        eyebrow: "Use Case · Agency Operations",
        titleLines: ["Social approval calendar,", "reporting & automations."],
        subtitleLines: [
          "Unify 1–12 week content queues, client projects, saved audit snapshots, and Trigger.dev ops.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Look-Ahead Queue",
            title: "Social Approvals",
            desc: "Default-approved calendar,\nedit notes & +14d recycle",
            accent: C.flamingo,
          },
          {
            tag: "Snapshots + CSV",
            title: "Audit Reporting",
            desc: "Saved /app/reports history +\nCSV exports & client tasks",
            accent: C.sky,
          },
          {
            tag: "Durable Ops",
            title: "Workflows & Hooks",
            desc: "Templates, Trigger.dev recovery\n& HTTPS-only webhooks",
            accent: C.green,
          },
        ]),
      }),
  },
  {
    filename: "multi-surface-agency-operations.png",
    routePath: "/use-cases/multi-surface-agency-operations",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/use-cases/multi-surface-agency-operations",
        badgeText: "Multi-Surface Ops",
        eyebrow: "Use Case · Command Cockpit",
        titleLines: ["One keyboard-first cockpit", "paired with local execution."],
        subtitleLines: [
          "15 web modules, Cmd+K live search, local Rust mc-agent, Electron companion, and Clerk RBAC.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Fast Navigation",
            title: "Cmd+K Live Search",
            desc: "15 modules, g-chord hints &\nConvex agencySearch results",
            accent: C.sky,
          },
          {
            tag: "Local Execution",
            title: "Agent + Electron",
            desc: "Rust daemon user services &\nOS safeStorage pairing shell",
            accent: C.lavender,
          },
          {
            tag: "Scoped Access",
            title: "RBAC & /portal",
            desc: "Clerk Admin/Member roles +\nmobile-ready client portal",
            accent: C.green,
          },
        ]),
      }),
  },
  {
    filename: "compare.png",
    routePath: "/compare",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/compare",
        badgeText: "Eight Stack Comparisons",
        eyebrow: "Compare Agency Stacks",
        titleLines: ["One flat agency cockpit.", "Eight buyer stack guides."],
        subtitleLines: [
          "Compare Mission Control OS against standalone crawlers, local SEO suites, CRMs, PM & social stacks.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "SEO & Local Audits",
            title: "Crawlers & Local SEO",
            desc: "Screaming Frog, Semrush, Ahrefs,\nSitebulb, BrightLocal & Whitespark",
            accent: C.sky,
          },
          {
            tag: "Dual CRM & PM",
            title: "CRM & Delivery Ops",
            desc: "GoHighLevel, HubSpot, Monday,\nClickUp, Asana & Sprout Social",
            accent: C.green,
          },
          {
            tag: "Portals & Reports",
            title: "Portals & Reporting",
            desc: "AgencyAnalytics, Buffer,\nBasecamp & Looker Studio",
            accent: C.flamingo,
          },
        ]),
      }),
  },
  {
    filename: "compare-seo-crawlers.png",
    routePath: "/compare/mission-control-os-vs-screaming-frog-and-semrush",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-screaming-frog-and-semrush",
        badgeText: "SEO Crawler Compare",
        eyebrow: "Compare · Technical SEO & AEO",
        titleLines: ["vs. Screaming Frog", "& Semrush Audits"],
        subtitleLines: [
          "Local Rust mc-agent crawling with Playwright CWV sampling, Fix Next triage, and /portal sharing.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Local Execution",
            title: "Zero Crawl Credits",
            desc: "Rust mc-agent on your hardware\nwith CLI --max-pages caps",
            accent: C.sky,
          },
          {
            tag: "Rendered + Fast",
            title: "Playwright CWV",
            desc: "LCP, CLS, FCP, TTFB sampling +\nautomatic HTTP fallback",
            accent: C.green,
          },
          {
            tag: "Live Cockpit",
            title: "Clusters & Diffs",
            desc: "Fix Next, run comparisons,\ntask creation & /portal share",
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "compare-ahrefs-sitebulb.png",
    routePath: "/compare/mission-control-os-vs-ahrefs-and-sitebulb",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-ahrefs-and-sitebulb",
        badgeText: "Ahrefs & Sitebulb",
        eyebrow: "Compare · Technical SEO & AEO",
        titleLines: ["vs. Ahrefs Site Audit", "& Sitebulb Crawls"],
        subtitleLines: [
          "Local Rust mc-agent crawls with Playwright CWV, AEO checks, zero URL fees & live /portal.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Zero Metering",
            title: "Local Rust Agent",
            desc: "CLI --max-pages on your\nhardware with zero URL fees",
            accent: C.sky,
          },
          {
            tag: "AEO + CWV",
            title: "Schema & Fallback",
            desc: "JSON-LD, H1/meta hygiene,\nPlaywright CWV + HTTP mode",
            accent: C.green,
          },
          {
            tag: "Client Proof",
            title: "Tasks & /portal",
            desc: "Fix Next queue, run diffs &\n$0 external client visibility",
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "compare-brightlocal-whitespark.png",
    routePath: "/compare/mission-control-os-vs-brightlocal-and-whitespark",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-brightlocal-and-whitespark",
        badgeText: "BrightLocal & Whitespark",
        eyebrow: "Compare · Local SEO Agencies",
        titleLines: ["vs. BrightLocal", "& Whitespark"],
        subtitleLines: [
          "Unlimited multi-location Client spaces, unmetered Rust mc-agent audits & $0 Client Portal.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Zero Location Tax",
            title: "Multi-Location Spaces",
            desc: "Unlimited Client -> Location\n-> Site workspaces included",
            accent: C.sky,
          },
          {
            tag: "Local Rust Agent",
            title: "Zero Crawl Fees",
            desc: "Playwright CWV, AEO schema &\n1–720h schedules on your metal",
            accent: C.green,
          },
          {
            tag: "Unlimited /portal",
            title: "$0 Client Portal",
            desc: "Shared findings, health trends\n& CSV exports outside seats",
            accent: C.flamingo,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "compare-agency-crm-portals.png",
    routePath: "/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-gohighlevel-and-agencyanalytics",
        badgeText: "CRM & Portal Compare",
        eyebrow: "Compare · Dual CRM & Portals",
        titleLines: ["vs. GoHighLevel", "& AgencyAnalytics"],
        subtitleLines: [
          "Partitioned Agency + Client CRM, won-deal conversion, and unlimited /portal users ($0 extra).",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Zero Bleed",
            title: "Partitioned CRMs",
            desc: "Separate Agency pipeline &\nper-client CRM workspaces",
            accent: C.sky,
          },
          {
            tag: "Zero Extra Seats",
            title: "Unlimited /portal",
            desc: "Convex grants outside staff org\nfor findings, trends & CSVs",
            accent: C.green,
          },
          {
            tag: "1-Step Handoff",
            title: "Won Deal -> Client",
            desc: "Convert pipeline wins into\nfull SEO & delivery spaces",
            accent: C.flamingo,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "compare-hubspot-monday.png",
    routePath: "/compare/mission-control-os-vs-hubspot-and-monday",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-hubspot-and-monday",
        badgeText: "HubSpot & Monday",
        eyebrow: "Compare · Dual CRM & Delivery",
        titleLines: ["vs. HubSpot", "& Monday.com"],
        subtitleLines: [
          "Partitioned Agency + Client CRM, won-deal conversion, delivery tasks & $0 Client Portal.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Strict Scope",
            title: "Dual Agency CRM",
            desc: "Private agency pipeline +\nisolated per-client CRMs",
            accent: C.sky,
          },
          {
            tag: "1-Step Handoff",
            title: "Won Deal -> Client",
            desc: "Pipeline wins create Client\nworkspaces & task lenses",
            accent: C.flamingo,
          },
          {
            tag: "Flat Staff Seats",
            title: "$0 Client Portal",
            desc: "Unlimited /portal grants\noutside Clerk staff orgs",
            accent: C.green,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "compare-social-delivery.png",
    routePath: "/compare/mission-control-os-vs-buffer-and-clickup",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-buffer-and-clickup",
        badgeText: "Social & PM Compare",
        eyebrow: "Compare · Social & Delivery Ops",
        titleLines: ["vs. Buffer & ClickUp", "for Digital Agencies"],
        subtitleLines: [
          "Unify delivery tasks, 1–12 week social approvals, saved audit reports, and durable automations.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Client Delivery",
            title: "Tasks & Projects",
            desc: "CRM nurture + Client PM lenses\n& audit finding task creation",
            accent: C.sky,
          },
          {
            tag: "Look-Ahead Queue",
            title: "Social Approvals",
            desc: "Default-approved calendar,\nre-approve & +14d recycle",
            accent: C.flamingo,
          },
          {
            tag: "Reports & Hooks",
            title: "Snapshots & Ops",
            desc: "Saved CSV reports, templates,\nTrigger.dev & HTTPS webhooks",
            accent: C.green,
          },
        ]),
      }),
  },
  {
    filename: "compare-asana-sprout.png",
    routePath: "/compare/mission-control-os-vs-asana-and-sprout-social",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-asana-and-sprout-social",
        badgeText: "Asana & Sprout Social",
        eyebrow: "Compare · Delivery PM & Social",
        titleLines: ["vs. Asana", "& Sprout Social"],
        subtitleLines: [
          "Client-native tasks, 1-click audit task promotion, 1–12 week social calendar & saved snapshots.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "1-Click Promotion",
            title: "Audit -> Client Tasks",
            desc: "CRM nurture + Client PM lenses\n& instant finding promotion",
            accent: C.sky,
          },
          {
            tag: "Default-Approved",
            title: "1–12w Social Queue",
            desc: "Edit notes, re-approve & +14d\nrecycle across client channels",
            accent: C.flamingo,
          },
          {
            tag: "Immutable History",
            title: "Reports & $0 /portal",
            desc: "Saved CSV audit snapshots,\nwebhooks & unlimited portal",
            accent: C.green,
          },
        ]),
      }),
  },
  {
    filename: "compare-basecamp-looker.png",
    routePath: "/compare/mission-control-os-vs-basecamp-and-looker-studio",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay:
          "mc.hustlelaunch.com/compare/mission-control-os-vs-basecamp-and-looker-studio",
        badgeText: "Basecamp & Looker",
        eyebrow: "Compare · Client Portal & Reports",
        titleLines: ["vs. Basecamp", "& Looker Studio"],
        subtitleLines: [
          "Verified Convex /portal grants, curated findings, health trends, CSVs & agency delivery.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Verified Grants",
            title: "Isolated /portal",
            desc: "Convex email grants outside\nClerk staff seats ($0 extra)",
            accent: C.green,
          },
          {
            tag: "Zero Connectors",
            title: "Live SEO Trends",
            desc: "Shared findings, sparklines\n& instant CSV exports",
            accent: C.sky,
          },
          {
            tag: "Agency Delivery",
            title: "Tasks & Snapshots",
            desc: "1-click finding -> task +\nsaved /app/reports history",
            accent: C.flamingo,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "docs.png",
    routePath: "/docs",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/docs",
        badgeText: "Docs & Quickstart",
        eyebrow: "Agency Onboarding & CLI",
        titleLines: ["Agency launch & local Rust", "mc-agent quickstart."],
        subtitleLines: [
          "Set up Clerk Orgs, run unmetered local crawls, invite /portal stakeholders, and connect Dual CRM.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "5-Step Launch",
            title: "Clerk Org Setup",
            desc: `Self Client + 8-step guide,\n${PLANS.starter.seats} / ${PLANS.pro.seats} / ${PLANS.enterprise.seats} staff seats`,
            accent: C.sky,
          },
          {
            tag: "Local Rust CLI",
            title: "mc-agent Daemon",
            desc: "paths, crawl, heartbeat,\npoll & Playwright CWV mode",
            accent: C.green,
          },
          {
            tag: "Client Delivery",
            title: "/portal & Dual CRM",
            desc: "$0 portal email grants,\n5-stage pipeline & tasks",
            accent: C.flamingo,
          },
        ]),
      }),
  },
  {
    filename: "security.png",
    routePath: "/security",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/security",
        badgeText: "Security Architecture",
        eyebrow: "Multi-Tenant Isolation",
        titleLines: ["Clerk RBAC, Dual CRM", "& local crawler privacy."],
        subtitleLines: [
          "Verifiable org isolation, verified-email /portal grants, DNS-pinned webhooks, and strict headers.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Tenant Scope",
            title: "Clerk Org RBAC",
            desc: "Server-checked Admin roles\n& partitioned Dual CRMs",
            accent: C.sky,
          },
          {
            tag: "Local Privacy",
            title: "Local Rust Agent",
            desc: "SHA-256 mc_agent tokens &\nraw HTML cleaned locally",
            accent: C.green,
          },
          {
            tag: "Hardened Edge",
            title: "SSRF & Headers",
            desc: "Stripe-hosted cards, DNS-\npinned hooks & HSTS/CSP",
            accent: C.lavender,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "terms.png",
    routePath: "/terms",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/terms",
        badgeText: "Legal · Terms",
        eyebrow: "Legal Documentation",
        titleLines: ["Terms of Service"],
        subtitleLines: [
          "Agency workspace responsibilities, authorized local crawling, Client Portal isolation & billing.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Multi-Tenant",
            title: "Agency Accounts",
            desc: "Isolated Clerk orgs, role\ncontrols & portal grants",
            accent: C.sky,
          },
          {
            tag: "Authorized Crawl",
            title: "Local mc-agent",
            desc: "Crawl only authorized sites;\nraw artifacts stay local",
            accent: C.green,
          },
          {
            tag: "Stripe Billing",
            title: "Flat Subscriptions",
            desc: "Transparent Checkout rates,\nrenewal & self-serve cancel",
            accent: C.lavender,
          },
        ]),
      }),
  },
  {
    filename: "privacy.png",
    routePath: "/privacy",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/privacy",
        badgeText: "Legal · Privacy",
        eyebrow: "Legal Documentation",
        titleLines: ["Privacy Policy"],
        subtitleLines: [
          "How Mission Control OS isolates agency workspaces, local crawl artifacts, /portal & billing.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Org Isolation",
            title: "Tenant Separation",
            desc: "Agency orgs & /portal grants\nstrictly scoped server-side",
            accent: C.green,
          },
          {
            tag: "Local Hardware",
            title: "Local Crawl Files",
            desc: "Raw HTML stays on device;\nfindings sync to Convex",
            accent: C.sky,
          },
          {
            tag: "Card Security",
            title: "Stripe-Only Cards",
            desc: "Zero raw payment cards on\nMission Control OS servers",
            accent: C.lavender,
          },
        ]),
        accentGlow: "green",
      }),
  },
  {
    filename: "refunds.png",
    routePath: "/refunds",
    renderSvg: () =>
      renderCardChrome({
        routeDisplay: "mc.hustlelaunch.com/refunds",
        badgeText: "Legal · Refunds",
        eyebrow: "Legal Documentation",
        titleLines: ["Refund & Cancellation", "Policy"],
        subtitleLines: [
          "Self-serve Stripe renewal cancellation, transparent proration & 14-day initial-charge support.",
        ],
        bodySvg: renderFeatureGrid([
          {
            tag: "Self-Serve",
            title: "Cancel Anytime",
            desc: "Stop next renewal via Billing\n& Settings or Stripe Portal",
            accent: C.sky,
          },
          {
            tag: "Plan Changes",
            title: "Stripe Proration",
            desc: "Upgrades & downgrades shown\ntransparently before confirm",
            accent: C.green,
          },
          {
            tag: "Billing Support",
            title: "14-Day Window",
            desc: "Errors, duplicates & initial\nonboarding issues via email",
            accent: C.flamingo,
          },
        ]),
      }),
  },
];

const RESVG_OPTIONS = {
  fitTo: { mode: "width" as const, value: CARD_WIDTH },
  font: {
    fontFiles: [...FONT_FILES],
    loadSystemFonts: false,
    defaultFontFamily: FONT_FAMILY,
  },
};

export function renderCardPng(def: OgCardDefinition): Uint8Array {
  if (!SAFE_FILENAME_RE.test(def.filename)) {
    throw new Error(`Unsafe OG card filename: ${def.filename}`);
  }
  const svg = def.renderSvg();
  const resvg = new Resvg(svg, RESVG_OPTIONS);
  const rendered = resvg.render();
  if (rendered.width !== CARD_WIDTH || rendered.height !== CARD_HEIGHT) {
    throw new Error(
      `Unexpected OG card dimensions for ${def.filename}: ${rendered.width}x${rendered.height}`,
    );
  }
  return rendered.asPng();
}

export async function renderCardPngAsync(def: OgCardDefinition): Promise<Uint8Array> {
  if (!SAFE_FILENAME_RE.test(def.filename)) {
    throw new Error(`Unsafe OG card filename: ${def.filename}`);
  }
  const svg = def.renderSvg();
  const rendered = await renderAsync(svg, RESVG_OPTIONS);
  if (rendered.width !== CARD_WIDTH || rendered.height !== CARD_HEIGHT) {
    throw new Error(
      `Unexpected OG card dimensions for ${def.filename}: ${rendered.width}x${rendered.height}`,
    );
  }
  return rendered.asPng();
}

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const renderedCards = await Promise.all(
    OG_CARD_DEFINITIONS.map(async (def) => ({
      def,
      png: await renderCardPngAsync(def),
    })),
  );
  for (const { def, png } of renderedCards) {
    const outPath = resolve(OUTPUT_DIR, def.filename);
    writeFileSync(outPath, png);
    console.log(
      `[og:generate] wrote public/og/${def.filename} (${CARD_WIDTH}x${CARD_HEIGHT}, ${(png.byteLength / 1024).toFixed(1)} KB)`,
    );
  }
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  await main();
}
