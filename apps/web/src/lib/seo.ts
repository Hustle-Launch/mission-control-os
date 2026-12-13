/**
 * Canonical origin and route head helpers for SEO & indexation hygiene.
 */

import { PLAN_ORDER, PLANS } from "../../convex/lib/plans";

export const CANONICAL_ORIGIN = "https://mc.hustlelaunch.com";
export const SITE_NAME = "Mission Control OS";
export const GITHUB_REPO_URL = "https://github.com/Hustle-Launch/mission-control-os";

/**
 * Pure Schema.org JSON-LD graph for the `/` landing page.
 * Derives `SoftwareApplication.offers` directly from the canonical `convex/lib/plans.ts` SSOT.
 */
export function buildLandingJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${CANONICAL_ORIGIN}/#organization`,
        name: "Hustle Launch",
        url: `${CANONICAL_ORIGIN}/`,
        sameAs: [GITHUB_REPO_URL],
      },
      {
        "@type": "WebSite",
        "@id": `${CANONICAL_ORIGIN}/#website`,
        name: SITE_NAME,
        url: `${CANONICAL_ORIGIN}/`,
        publisher: { "@id": `${CANONICAL_ORIGIN}/#organization` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${CANONICAL_ORIGIN}/#software`,
        name: SITE_NAME,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, macOS, Linux, Windows",
        url: `${CANONICAL_ORIGIN}/`,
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
}

export function publicPageHead(opts: {
  title: string;
  description: string;
  path: string;
  jsonLd?: Record<string, unknown>;
}) {
  const canonicalPath = opts.path === "/" ? "/" : opts.path.replace(/\/$/, "");
  const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`;

  const meta: Array<Record<string, string>> = [
    { title: opts.title },
    { name: "description", content: opts.description },
    { property: "og:title", content: opts.title },
    { property: "og:description", content: opts.description },
    { property: "og:url", content: canonicalUrl },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_NAME },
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
