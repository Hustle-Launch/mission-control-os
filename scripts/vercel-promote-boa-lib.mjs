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

/**
 * Transform a Vercel BOA `config.json` object:
 * 1. Ensure every header-only route rule (e.g., Nitro `routeRules` for `/og/**`, `/brand/**`, `/max/**`)
 *    sets `continue: true` so subsequent filesystem / asset rules still run.
 * 2. Ensure `STATIC_SECURITY_RULE` is present at index 0 so static files receive `nosniff` under
 *    `vercel deploy --prebuilt`.
 *
 * Idempotent across repeated calls.
 */
export function normalizeBoaConfig(config) {
  const baseRoutes = Array.isArray(config?.routes) ? config.routes : [];
  let normalizedHeaderRules = 0;

  const updatedRoutes = baseRoutes.map((rule) => {
    if (isHeaderOnlyRouteRule(rule) && rule.continue !== true) {
      normalizedHeaderRules += 1;
      return { ...rule, continue: true };
    }
    return rule;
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
