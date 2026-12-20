/**
 * Canonical origin, route head helpers, OG image allowlist, and Schema.org JSON-LD graph
 * builders for SEO & AEO.
 * Zero React/Convex runtime imports — directly unit-testable with relative imports.
 */

import { PLAN_ORDER, PLANS } from "../../convex/lib/plans";
import {
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_LIST,
  COMPARE_SPECS,
  DOCS_FAQS,
  DOCS_PAGE_META,
  FOR_AGENCIES_FAQS,
  LANDING_FAQS,
  LEGAL_PAGE_META,
  PRICING_FAQS,
  SECURITY_FAQS,
  SECURITY_PAGE_META,
  USE_CASE_LIST,
  USE_CASE_SPECS,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
  type CompareSlug,
  type FaqItem,
  type LegalPageSlug,
  type UseCaseSlug,
} from "./marketing-content";

export const CANONICAL_ORIGIN = "https://mc.hustlelaunch.com";
export const SITE_NAME = "Mission Control OS";
export const GITHUB_REPO_URL = "https://github.com/Hustle-Launch/mission-control-os";
export const SALES_EMAIL = "sales@hustlelaunch.com";

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const DEFAULT_OG_IMAGE_PATH = "/og/home.png" as const;
export const DEFAULT_OG_IMAGE_ALT =
  "Mission Control OS — Local SEO and digital agency operating system with flat monthly plans.";

export const OG_IMAGES = {
  home: "/og/home.png",
  pricing: "/og/pricing.png",
  forAgencies: "/og/for-agencies.png",
  useCases: "/og/use-cases.png",
  localSeoAudits: "/og/local-seo-audits.png",
  aeoAndAiSearchAudits: "/og/aeo-and-ai-search-audits.png",
  agencyClientPortal: "/og/agency-client-portal.png",
  dualAgencyAndClientCrm: "/og/dual-agency-and-client-crm.png",
  socialApprovalsAndReporting: "/og/social-approvals-and-reporting.png",
  multiSurfaceAgencyOperations: "/og/multi-surface-agency-operations.png",
  compare: "/og/compare.png",
  compareSeoCrawlers: "/og/compare-seo-crawlers.png",
  compareAhrefsSitebulb: "/og/compare-ahrefs-sitebulb.png",
  compareBrightlocalWhitespark: "/og/compare-brightlocal-whitespark.png",
  compareAgencyCrmPortals: "/og/compare-agency-crm-portals.png",
  compareHubspotMonday: "/og/compare-hubspot-monday.png",
  compareSocialDelivery: "/og/compare-social-delivery.png",
  compareAsanaSprout: "/og/compare-asana-sprout.png",
  compareBasecampLooker: "/og/compare-basecamp-looker.png",
  docs: "/og/docs.png",
  security: "/og/security.png",
  terms: "/og/terms.png",
  privacy: "/og/privacy.png",
  refunds: "/og/refunds.png",
} as const;

export const ALL_OG_IMAGE_PATHS: ReadonlyArray<string> = Object.values(OG_IMAGES);

const OG_IMAGE_PATH_SET: ReadonlySet<string> = new Set(ALL_OG_IMAGE_PATHS);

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

/**
 * Strictly allowlist registered static PNG OG card paths in `ALL_OG_IMAGE_PATHS`.
 * Fails closed to `/og/home.png` on any unregistered path, external URL, protocol-relative path,
 * traversal, query/hash suffix, non-PNG extension, whitespace, or control characters.
 */
export function normalizeOgImagePath(rawPath?: string | null): string {
  if (typeof rawPath !== "string") return DEFAULT_OG_IMAGE_PATH;
  const trimmed = rawPath.trim();
  return OG_IMAGE_PATH_SET.has(trimmed) ? trimmed : DEFAULT_OG_IMAGE_PATH;
}

/**
 * Serialize a JSON-LD object safely for inline `<script type="application/ld+json">`
 * injection (`dangerouslySetInnerHTML`), escaping `<`, `>`, `&`, and JS line separators
 * while preserving valid JSON round-trip parsing.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildImageObject(ogImagePath: string, caption?: string): Record<string, unknown> {
  const safePath = normalizeOgImagePath(ogImagePath);
  return {
    "@type": "ImageObject",
    url: `${CANONICAL_ORIGIN}${safePath}`,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    encodingFormat: "image/png",
    ...(caption ? { caption } : {}),
  };
}

function buildCoreEntityNodes(): Array<Record<string, unknown>> {
  const defaultOgUrl = `${CANONICAL_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`;
  return [
    {
      "@type": "Organization",
      "@id": ORG_ID,
      name: "Hustle Launch",
      url: `${CANONICAL_ORIGIN}/`,
      email: SALES_EMAIL,
      logo: buildImageObject(DEFAULT_OG_IMAGE_PATH, `${SITE_NAME} brand card`),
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
      image: defaultOgUrl,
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
  ogImage?: string;
  ogImageAlt?: string;
  pageType?: "WebPage" | "CollectionPage";
  hasBreadcrumb?: boolean;
  hasFaq?: boolean;
  dateModified?: string;
  mainEntity?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    "@type": opts.pageType ?? "WebPage",
    "@id": `${opts.canonicalUrl}#webpage`,
    url: opts.canonicalUrl,
    name: opts.name,
    description: opts.description,
    inLanguage: "en-US",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": SOFTWARE_ID },
    primaryImageOfPage: buildImageObject(opts.ogImage ?? DEFAULT_OG_IMAGE_PATH, opts.ogImageAlt),
    ...(opts.hasFaq !== false ? { hasPart: { "@id": `${opts.canonicalUrl}#faq` } } : {}),
    ...(opts.hasBreadcrumb ? { breadcrumb: { "@id": `${opts.canonicalUrl}#breadcrumb` } } : {}),
    ...(opts.dateModified ? { dateModified: opts.dateModified } : {}),
    ...(opts.mainEntity ? { mainEntity: opts.mainEntity } : {}),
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
        ogImage: OG_IMAGES.home,
        ogImageAlt: DEFAULT_OG_IMAGE_ALT,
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
        ogImage: OG_IMAGES.pricing,
        ogImageAlt:
          "Mission Control OS Pricing — Starter $99/mo (3 seats), Agency Pro $299/mo (15 seats), Enterprise $699/mo (100 seats) + unlimited Client Portal users.",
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
        ogImage: OG_IMAGES.forAgencies,
        ogImageAlt:
          "Mission Control OS for SEO and Digital Agencies — replace disconnected crawlers, CRMs, task boards, and static client reporting inside one cockpit.",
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

/**
 * Schema.org JSON-LD graph for `/use-cases` hub.
 * Uses `CollectionPage` with an `ItemList` of all 6 agency workflow pages, plus BreadcrumbList and FAQPage.
 */
export function buildUseCasesIndexJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/use-cases`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        pageType: "CollectionPage",
        name: USE_CASES_HUB_META.title,
        description: USE_CASES_HUB_META.description,
        ogImage: OG_IMAGES.useCases,
        ogImageAlt: USE_CASES_HUB_META.ogImageAlt,
        hasBreadcrumb: true,
        mainEntity: {
          "@type": "ItemList",
          "@id": `${canonicalUrl}#use-cases-list`,
          name: "Mission Control OS Agency Workflows",
          itemListElement: USE_CASE_LIST.map((uc, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: uc.navLabel,
            description: uc.hubSummary,
            url: `${CANONICAL_ORIGIN}${uc.path}`,
          })),
        },
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "Use Cases", path: "/use-cases" },
      ]),
      buildFaqPageNode(canonicalUrl, USE_CASES_HUB_FAQS),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for an individual `/use-cases/*` buyer page.
 * Includes 3-level BreadcrumbList (`Home -> Use Cases -> Page`) and 1:1 visible FAQPage.
 */
export function buildUseCaseDetailJsonLd(slug: UseCaseSlug): Record<string, unknown> {
  const spec = USE_CASE_SPECS[slug];
  const canonicalUrl = `${CANONICAL_ORIGIN}${spec.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: spec.metaTitle,
        description: spec.metaDescription,
        ogImage: spec.ogImage,
        ogImageAlt: spec.ogImageAlt,
        hasBreadcrumb: true,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "Use Cases", path: "/use-cases" },
        { name: spec.breadcrumbLabel, path: spec.path },
      ]),
      buildFaqPageNode(canonicalUrl, spec.faqs),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for `/compare` Agency Stack Comparison Hub.
 * Uses `CollectionPage` with an `ItemList` of all 8 comparison guides, plus BreadcrumbList and FAQPage.
 */
export function buildCompareIndexJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/compare`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        pageType: "CollectionPage",
        name: COMPARE_HUB_META.title,
        description: COMPARE_HUB_META.description,
        ogImage: OG_IMAGES.compare,
        ogImageAlt: COMPARE_HUB_META.ogImageAlt,
        hasBreadcrumb: true,
        mainEntity: {
          "@type": "ItemList",
          "@id": `${canonicalUrl}#compare-list`,
          name: "Mission Control OS Agency Stack Comparisons",
          itemListElement: COMPARE_LIST.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.navLabel,
            description: item.hubSummary,
            url: `${CANONICAL_ORIGIN}${item.path}`,
          })),
        },
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "Compare", path: "/compare" },
      ]),
      buildFaqPageNode(canonicalUrl, COMPARE_HUB_FAQS),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for an individual `/compare/*` buyer comparison page.
 * Includes 3-level BreadcrumbList (`Home -> Compare -> Page`) and 1:1 visible FAQPage.
 */
export function buildCompareDetailJsonLd(slug: CompareSlug): Record<string, unknown> {
  const spec = COMPARE_SPECS[slug];
  const canonicalUrl = `${CANONICAL_ORIGIN}${spec.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: spec.metaTitle,
        description: spec.metaDescription,
        ogImage: spec.ogImage,
        ogImageAlt: spec.ogImageAlt,
        hasBreadcrumb: true,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: "Compare", path: "/compare" },
        { name: spec.breadcrumbLabel, path: spec.path },
      ]),
      buildFaqPageNode(canonicalUrl, spec.faqs),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for public legal pages (`/terms`, `/privacy`, `/refunds`).
 * Includes core entity nodes, `WebPage` (`hasFaq: false` — zero dangling `#faq`),
 * dedicated 1200x630 `primaryImageOfPage`, `dateModified`, and 2-level `BreadcrumbList`
 * matching the visible `MarketingBreadcrumb` 1:1.
 */
export function buildLegalPageJsonLd(slug: LegalPageSlug): Record<string, unknown> {
  const meta = LEGAL_PAGE_META[slug];
  const canonicalUrl = `${CANONICAL_ORIGIN}${meta.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: meta.metaTitle,
        description: meta.metaDescription,
        ogImage: meta.ogImage,
        ogImageAlt: meta.ogImageAlt,
        hasBreadcrumb: true,
        hasFaq: false,
        dateModified: meta.dateModified,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: meta.breadcrumbLabel, path: meta.path },
      ]),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for `/docs` (Agency Launch & Local Rust mc-agent Quickstart).
 * Includes core entity nodes, `WebPage`, `TechArticle`, 2-level `BreadcrumbList`, and 1:1 `FAQPage`.
 */
export function buildDocsJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}${DOCS_PAGE_META.path}`;
  const articleId = `${canonicalUrl}#article`;
  const imageNode = buildImageObject(OG_IMAGES.docs, DOCS_PAGE_META.ogImageAlt);
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: DOCS_PAGE_META.metaTitle,
        description: DOCS_PAGE_META.metaDescription,
        ogImage: OG_IMAGES.docs,
        ogImageAlt: DOCS_PAGE_META.ogImageAlt,
        hasBreadcrumb: true,
        dateModified: DOCS_PAGE_META.dateModified,
        mainEntity: { "@id": articleId },
      }),
      {
        "@type": "TechArticle",
        "@id": articleId,
        headline: DOCS_PAGE_META.articleHeadline,
        description: DOCS_PAGE_META.metaDescription,
        url: canonicalUrl,
        inLanguage: "en-US",
        author: { "@id": ORG_ID },
        publisher: { "@id": ORG_ID },
        about: { "@id": SOFTWARE_ID },
        mainEntityOfPage: { "@id": `${canonicalUrl}#webpage` },
        image: imageNode,
        datePublished: DOCS_PAGE_META.datePublished,
        dateModified: DOCS_PAGE_META.dateModified,
        proficiencyLevel: "Beginner",
      },
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: DOCS_PAGE_META.breadcrumbLabel, path: DOCS_PAGE_META.path },
      ]),
      buildFaqPageNode(canonicalUrl, DOCS_FAQS),
    ],
  };
}

/**
 * Schema.org JSON-LD graph for `/security` (Multi-Tenant Isolation, Clerk RBAC & Local Crawler Architecture).
 * Includes core entity nodes, `WebPage`, 2-level `BreadcrumbList`, and 1:1 `FAQPage`.
 */
export function buildSecurityJsonLd(): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}${SECURITY_PAGE_META.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...buildCoreEntityNodes(),
      buildWebPageNode({
        canonicalUrl,
        name: SECURITY_PAGE_META.metaTitle,
        description: SECURITY_PAGE_META.metaDescription,
        ogImage: OG_IMAGES.security,
        ogImageAlt: SECURITY_PAGE_META.ogImageAlt,
        hasBreadcrumb: true,
        dateModified: SECURITY_PAGE_META.dateModified,
      }),
      buildBreadcrumbNode(canonicalUrl, [
        { name: "Home", path: "/" },
        { name: SECURITY_PAGE_META.breadcrumbLabel, path: SECURITY_PAGE_META.path },
      ]),
      buildFaqPageNode(canonicalUrl, SECURITY_FAQS),
    ],
  };
}

export function publicPageHead(opts: {
  title: string;
  description: string;
  path: string;
  ogImage?: string;
  ogImageAlt?: string;
  jsonLd?: Record<string, unknown>;
}) {
  const canonicalPath = normalizeCanonicalPath(opts.path);
  const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`;
  const ogImagePath = normalizeOgImagePath(opts.ogImage);
  const ogImageUrl = `${CANONICAL_ORIGIN}${ogImagePath}`;
  const ogImageAlt = opts.ogImageAlt?.trim() || opts.title || DEFAULT_OG_IMAGE_ALT;

  const meta: Array<Record<string, string>> = [
    { title: opts.title },
    { name: "description", content: opts.description },
    { property: "og:title", content: opts.title },
    { property: "og:description", content: opts.description },
    { property: "og:url", content: canonicalUrl },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "en_US" },
    { property: "og:image", content: ogImageUrl },
    { property: "og:image:secure_url", content: ogImageUrl },
    { property: "og:image:width", content: String(OG_IMAGE_WIDTH) },
    { property: "og:image:height", content: String(OG_IMAGE_HEIGHT) },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:alt", content: ogImageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: opts.title },
    { name: "twitter:description", content: opts.description },
    { name: "twitter:image", content: ogImageUrl },
    { name: "twitter:image:alt", content: ogImageAlt },
  ];

  const links: Array<Record<string, string>> = [
    { rel: "canonical", href: canonicalUrl },
    {
      rel: "alternate",
      type: "text/plain",
      href: `${CANONICAL_ORIGIN}/llms.txt`,
      title: `${SITE_NAME} llms.txt`,
    },
  ];

  const scripts = opts.jsonLd
    ? [
        {
          type: "application/ld+json",
          children: serializeJsonLd(opts.jsonLd),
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
