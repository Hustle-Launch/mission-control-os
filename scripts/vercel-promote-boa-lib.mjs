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

/**
 * Transform a Vercel BOA `config.json` object:
 * 1. Ensure every header-only route rule (e.g., Nitro `routeRules` for `/og/**`, `/brand/**`, `/max/**`, `/llms.txt`)
 *    sets `continue: true` so subsequent filesystem / asset rules still run.
 * 2. Anchor and dot-escape exact literal static-file rules (e.g., `"/llms.txt"` -> `"^/llms\\.txt$"`,
 *    `caseSensitive: true`, `methods: ["GET", "HEAD"]`) independently of `continue`, preventing Vercel BOA PCRE
 *    wildcards from matching 404 paths like `/llms-txt`, `/llms.txt/`, or `/LLMS.TXT`.
 * 3. Ensure `STATIC_SECURITY_RULE` is present at index 0 so static files receive `nosniff` under
 *    `vercel deploy --prebuilt`.
 *
 * Idempotent across repeated calls.
 */
export function normalizeBoaConfig(config) {
  const baseRoutes = Array.isArray(config?.routes) ? config.routes : [];
  let normalizedHeaderRules = 0;

  const updatedRoutes = baseRoutes.map((rule) => {
    if (!isHeaderOnlyRouteRule(rule)) {
      return rule;
    }

    const needsContinue = rule.continue !== true;
    const needsExactAnchor =
      typeof rule.src === "string" && LITERAL_STATIC_PATH_RE.test(rule.src);

    if (!needsContinue && !needsExactAnchor) {
      return rule;
    }

    normalizedHeaderRules += 1;
    return {
      ...rule,
      ...(needsExactAnchor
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
