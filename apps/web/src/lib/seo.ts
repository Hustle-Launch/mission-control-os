/**
 * Canonical origin, route head helpers, and Schema.org JSON-LD graph builders for SEO & AEO.
 * Zero React/Convex runtime imports — directly unit-testable with relative imports.
 */

import { PLAN_ORDER, PLANS } from "../../convex/lib/plans";
import {
  FOR_AGENCIES_FAQS,
  LANDING_FAQS,
  PRICING_FAQS,
  type FaqItem,
} from "./marketing-content";

export const CANONICAL_ORIGIN = "https://mc.hustlelaunch.com";
export const SITE_NAME = "Mission Control OS";
export const GITHUB_REPO_URL = "https://github.com/Hustle-Launch/mission-control-os";
export const SALES_EMAIL = "sales@hustlelaunch.com";

const ORG_ID = `${CANONICAL_ORIGIN}/#organization`;
const WEBSITE_ID = `${CANONICAL_ORIGIN}/#website`;
const SOFTWARE_ID = `${CANONICAL_ORIGIN}/#software`;

const SOFTWARE_FEATURE_LIST = [
  "Local Rust mc-agent technical SEO and AEO crawler with zero per-page metering",
  "Rendered Playwright crawling and Core Web Vitals checks with automatic HTTP fallback",
  "Issue clustering, Fix Next prioritization, run comparisons, and site link-graph depth",
  "Partitioned Agency CRM and per-client CRM with won-deal to Client workspace conversion",
  "Delivery projects, tasks, saved audit snapshots, and CSV reporting",
  "Isolated, permission-scoped Client Portal outside agency staff seats",
  "Social approval calendar, reusable templates, automations, and HTTPS-only outbound webhooks",
  "Multi-tenant Clerk Organizations with Stripe Checkout and self-serve Billing Portal seat sync",
] as const;

/**
 * Normalize a canonical route path: strips `?query` and `#hash`, removes trailing slashes
 * (except `/`), collapses duplicate leading slashes, and enforces a leading `/`.
 */
export function normalizeCanonicalPath(rawPath: string): string {
  const withoutSuffix = (rawPath || "/").split(/[?#]/)[0] ?? "/";
  const trimmed = withoutSuffix.trim().replace(/^\/+/, "/");
  if (!trimmed || trimmed === "/") return "/";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const stripped = withLeadingSlash.replace(/\/+$/, "");
  return stripped || "/";
}

function buildCoreEntityNodes(): Array<Record<string, unknown>> {
  return [
    {
      "@type": "Organization",
      "@id": ORG_ID,
      name: "Hustle Launch",
      url: `${CANONICAL_ORIGIN}/`,
      email: SALES_EMAIL,
      sameAs: [GITHUB_REPO_URL],
    },
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      name: SITE_NAME,
      url: `${CANONICAL_ORIGIN}/`,
      inLanguage: "en-US",
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "SoftwareApplication",
      "@id": SOFTWARE_ID,
      name: SITE_NAME,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: `${CANONICAL_ORIGIN}/`,
      sameAs: [GITHUB_REPO_URL],
      description:
        "Multi-tenant operating system for local SEO and digital agencies combining local technical SEO and AEO audits, partitioned Agency and Client CRMs, delivery projects, social approvals, and an isolated Client Portal.",
      audience: {
        "@type": "BusinessAudience",
        audienceType: "Local SEO and digital marketing agencies",
      },
      featureList: [...SOFTWARE_FEATURE_LIST],
      publisher: { "@id": ORG_ID },
      offers: PLAN_ORDER.map((id) => {
        const plan = PLANS[id];
        return {
          "@type": "Offer",
          name: `${plan.label} (${plan.seats} seats)`,
          description: plan.summary,
          price: plan.priceMonthly,
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: `${CANONICAL_ORIGIN}/pricing`,
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: plan.priceMonthly,
            priceCurrency: "USD",
            billingDuration: 1,
            unitCode: "MON",
            referenceQuantity: {
              "@type": "QuantitativeValue",
              value: 1,
              unitCode: "MON",
            },
          },
        };
      }),
    },
  ];
}

function buildFaqPageNode(
  canonicalUrl: string,
  faqs: ReadonlyArray<FaqItem>,
): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    "@id": `${canonicalUrl}#faq`,
    url: canonicalUrl,
    inLanguage: "en-US",
    isPartOf: { "@id": `${canonicalUrl}#webpage` },
    about: { "@id": SOFTWARE_ID },
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

function buildBreadcrumbNode(
  canonicalUrl: string,
  items: ReadonlyArray<{ readonly name: string; readonly path: string }>,
): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    "@id": `${canonicalUrl}#breadcrumb`,
    itemListElement: items.map((entry, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: entry.name,
      item: `${CANONICAL_ORIGIN}${normalizeCanonicalPath(entry.path)}`,
    })),
  };
}

function buildWebPageNode(opts: {
  canonicalUrl: string;
  name: string;
  description: string;
  hasBreadcrumb?: boolean;
}): Record<string, unknown> {
  return {
    "@type": "WebPage",
    "@id": `${opts.canonicalUrl}#webpage`,
    url: opts.canonicalUrl,
    name: opts.name,
    description: opts.description,
    inLanguage: "en-US",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": SOFTWARE_ID },
    hasPart: { "@id": `${opts.canonicalUrl}#faq` },
    ...(opts.hasBreadcrumb ? { breadcrumb: { "@id": `${opts.canonicalUrl}#breadcrumb` } } : {}),
  };
}

/**
 * Schema.org JSON-LD graph for `/`.
 * Includes Organization, WebSite, SoftwareApplication (from `convex/lib/plans.ts`), WebPage, and FAQPage.
 */
export function buildLandingJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: "Mission Control OS — Local SEO & Digital Agency Operating System",
        description:
          "Run local technical SEO and AEO audits without per-page metering, separate agency and client CRMs, manage delivery tasks and social approvals, and share an isolated Client Portal.",
      }),
      buildFaqPageNode(canonicalUrl, LANDING_FAQS),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for `/pricing`.
 * Includes Organization, WebSite, SoftwareApplication, WebPage, BreadcrumbList, and FAQPage.
 */
export function buildPricingJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/pricing`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: "Pricing — Mission Control OS Agency Plans",
        description:
          "Flat monthly agency pricing for Mission Control OS: Starter ($99/mo, 3 seats), Agency Pro ($299/mo, 15 seats), and Enterprise ($699/mo, 100 seats) with every module included and zero per-page crawl fees.",
        hasBreadcrumb: true,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "Pricing", path: "/pricing" },
      ]),
      buildFaqPageNode(canonicalUrl, PRICING_FAQS),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for `/for-agencies`.
 * Includes Organization, WebSite, SoftwareApplication, WebPage, BreadcrumbList, and FAQPage.
 */
export function buildForAgenciesJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/for-agencies`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: "Mission Control OS for SEO & Digital Agencies",
        description:
          "Replace fragmented agency tool stacks with one multi-tenant workspace: local Rust SEO/AEO crawler, partitioned Agency and Client CRM, delivery projects, social approvals, and an isolated Client Portal.",
        hasBreadcrumb: true,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "For Agencies", path: "/for-agencies" },
      ]),
      buildFaqPageNode(canonicalUrl, FOR_AGENCIES_FAQS),
    ],
  };
}

export function publicPageHead(opts: {
  title: string;
  description: string;
  path: string;
  jsonLd?: Record<string, unknown>;
}) {
  const canonicalPath = normalizeCanonicalPath(opts.path);
  const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`;

  const meta: Array<Record<string, string>> = [
    { title: opts.title },
    { name: "description", content: opts.description },
    { property: "og:title", content: opts.title },
    { property: "og:description", content: opts.description },
    { property: "og:url", content: canonicalUrl },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "en_US" },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: opts.title },
    { name: "twitter:description", content: opts.description },
  ];

  const links: Array<Record<string, string>> = [
    { rel: "canonical", href: canonicalUrl },
  ];

  const scripts = opts.jsonLd
    ? [
        {
          type: "application/ld+json",
          children: JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c"),
        },
      ]
    : [];

  return { meta, links, scripts };
}

export function privatePageHead(title: string) {
  return {
    meta: [
      { title: `${title} · ${SITE_NAME}` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}
