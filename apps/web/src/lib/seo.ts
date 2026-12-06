/**
 * Canonical origin and route head helpers for SEO & indexation hygiene.
 */

export const CANONICAL_ORIGIN = "https://mc.hustlelaunch.com";
export const SITE_NAME = "Mission Control OS";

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
          children: JSON.stringify(opts.jsonLd),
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
