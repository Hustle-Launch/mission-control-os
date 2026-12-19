/**
 * Pure Vercel Build Output API (`config.json`) security & Nitro header-rule normalization.
 * Extracted for direct unit testing.
 */

export const STATIC_SECURITY_RULE = Object.freeze({
  src: "/(.*)",
  headers: Object.freeze({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  }),
  continue: true,
});

const LITERAL_STATIC_PATH_RE = /^\/[A-Za-z0-9/_.-]+$/;
const SAFE_OG_FILENAME_RE = /^[a-z0-9][a-z0-9-]*\.png$/;
const OG_WILDCARD_SRC_RE = /^\/og\/\(\.\*\)$/;

function isHeaderOnlyRouteRule(rule) {
  return Boolean(
    rule &&
      typeof rule === "object" &&
      rule.headers &&
      typeof rule.headers === "object" &&
      !rule.dest &&
      !rule.status &&
      !rule.handle,
  );
}

function escapeExactStaticPath(pathname) {
  return `^${pathname.replaceAll(".", "\\.")}$`;
}

function buildExactOgPattern(ogFiles) {
  if (!Array.isArray(ogFiles)) {
    return "^/og/[a-z0-9][a-z0-9-]*\\.png$";
  }
  const slugs = Array.from(
    new Set(
      ogFiles
        .filter((name) => typeof name === "string" && SAFE_OG_FILENAME_RE.test(name))
        .map((name) => name.slice(0, -4)),
    ),
  ).sort();
  if (slugs.length === 0) {
    return "^/og/[a-z0-9][a-z0-9-]*\\.png$";
  }
  return `^/og/(?:${slugs.join("|")})\\.png$`;
}

/**
 * Transform a Vercel BOA `config.json` object:
 * 1. Ensure every header-only route rule (e.g., Nitro `routeRules` for `/og/**`, `/brand/**`, `/max/**`, `/llms.txt`)
 *    sets `continue: true` so subsequent filesystem / asset rules still run.
 * 2. Anchor and dot-escape exact literal static-file rules (e.g., `"/llms.txt"` -> `"^/llms\\.txt$"`,
 *    `caseSensitive: true`, `methods: ["GET", "HEAD"]`) independently of `continue`, preventing Vercel BOA PCRE
 *    wildcards from matching 404 paths like `/llms-txt`, `/llms.txt/`, or `/LLMS.TXT`.
 * 3. Anchor `/og/(.*)` strictly to existing `/og/<slug>.png` files (or safe lowercase PNG pattern when `ogFiles`
 *    is omitted) with `caseSensitive: true` and `methods: ["GET", "HEAD"]`, so missing `/og/missing.png` 404s
 *    never inherit static public `Cache-Control` headers at the Vercel BOA edge.
 * 4. Ensure `STATIC_SECURITY_RULE` is present at index 0 so static files receive `nosniff` under
 *    `vercel deploy --prebuilt`.
 *
 * Idempotent across repeated calls.
 */
export function normalizeBoaConfig(config, options = {}) {
  const baseRoutes = Array.isArray(config?.routes) ? config.routes : [];
  const exactOgSrc = buildExactOgPattern(options?.ogFiles);
  let normalizedHeaderRules = 0;

  const updatedRoutes = baseRoutes.map((rule) => {
    if (!isHeaderOnlyRouteRule(rule)) {
      return rule;
    }

    const needsContinue = rule.continue !== true;
    const isLiteralStatic =
      typeof rule.src === "string" && LITERAL_STATIC_PATH_RE.test(rule.src);
    const isOgWildcard =
      typeof rule.src === "string" && OG_WILDCARD_SRC_RE.test(rule.src);

    if (isOgWildcard) {
      const methodsMatch =
        Array.isArray(rule.methods) &&
        rule.methods.length === 2 &&
        rule.methods[0] === "GET" &&
        rule.methods[1] === "HEAD";
      if (
        !needsContinue &&
        rule.src === exactOgSrc &&
        rule.caseSensitive === true &&
        methodsMatch
      ) {
        return rule;
      }
      normalizedHeaderRules += 1;
      return {
        ...rule,
        src: exactOgSrc,
        caseSensitive: true,
        methods: ["GET", "HEAD"],
        continue: true,
      };
    }

    if (!needsContinue && !isLiteralStatic) {
      return rule;
    }

    normalizedHeaderRules += 1;
    return {
      ...rule,
      ...(isLiteralStatic
        ? {
            src: escapeExactStaticPath(rule.src),
            caseSensitive: true,
            methods: ["GET", "HEAD"],
          }
        : {}),
      continue: true,
    };
  });

  const alreadyInjected = updatedRoutes.some(
    (r) =>
      r &&
      r.src === "/(.*)" &&
      r.continue === true &&
      r.headers?.["X-Content-Type-Options"] === "nosniff",
  );

  const routes = alreadyInjected ? updatedRoutes : [STATIC_SECURITY_RULE, ...updatedRoutes];

  return {
    config: {
      ...config,
      routes,
    },
    injectedSecurityRule: !alreadyInjected,
    normalizedHeaderRules,
    changed: !alreadyInjected || normalizedHeaderRules > 0,
  };
}
