/**
 * Pure helpers for local production deploy (`scripts/deploy-production.mjs`).
 * Mirrors `.github/workflows/deploy-production.yml` (`vercel@58.9.1`, `VITE_*`-only
 * injection, `scripts/vercel-promote-boa.mjs`, `--prebuilt --prod`).
 */

const ALLOWED_FLAGS = new Set([
  "--dry-run",
  "--with-convex",
  "--allow-dirty",
  "--allow-branch",
  "--help",
  "-h",
]);

/**
 * Parse CLI flags fail-closed: unknown flags or positional args return `{ ok: false }`
 * so a typo like `--dryrun` can never trigger a real production deploy.
 */
export function parseDeployArgs(argv) {
  const options = {
    dryRun: false,
    withConvex: false,
    allowDirty: false,
    allowBranch: false,
    help: false,
  };

  for (const arg of argv) {
    if (!ALLOWED_FLAGS.has(arg)) {
      return {
        ok: false,
        error: `Unknown argument "${arg}". Allowed flags: --dry-run, --with-convex, --allow-dirty, --allow-branch, --help`,
      };
    }
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--with-convex") options.withConvex = true;
    else if (arg === "--allow-dirty") options.allowDirty = true;
    else if (arg === "--allow-branch") options.allowBranch = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
  }

  return { ok: true, options };
}

/**
 * Extract ONLY `VITE_*` variables from a dotenv file string.
 * Strictly strips server secrets (`CLERK_SECRET_KEY`, `STRIPE_SECRET_KEY`,
 * `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `VERCEL_TOKEN`, `MC_AGENT_SECRET`, etc.).
 */
export function extractViteEnvVars(raw) {
  const out = {};
  for (const line of String(raw ?? "").split(/\r?\n/)) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("export ")) {
      trimmed = trimmed.slice(7).trim();
    }
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^VITE_[A-Z0-9_]+$/.test(key)) continue;

    let val = trimmed.slice(eq + 1).trim();
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function isPublicHttpsUrl(raw) {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "127.0.0.1" ||
      host === "::1"
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Fail-closed check ensuring pulled `VITE_*` variables target production
 * (never dev/test Clerk keys or localhost Convex URLs).
 */
export function validateProdViteEnv(viteEnv) {
  const clerkPk = (viteEnv.VITE_CLERK_PUBLISHABLE_KEY ?? "").trim();
  if (!clerkPk.startsWith("pk_live_")) {
    return {
      ok: false,
      error: "VITE_CLERK_PUBLISHABLE_KEY must be a production pk_live_* key",
    };
  }

  const convexUrl = (viteEnv.VITE_CONVEX_URL ?? "").trim();
  if (!isPublicHttpsUrl(convexUrl) || !new URL(convexUrl).hostname.endsWith(".convex.cloud")) {
    return {
      ok: false,
      error: "VITE_CONVEX_URL must be a production https://*.convex.cloud URL",
    };
  }

  const convexSiteUrl = (viteEnv.VITE_CONVEX_SITE_URL ?? "").trim();
  if (convexSiteUrl && !isPublicHttpsUrl(convexSiteUrl)) {
    return {
      ok: false,
      error: "VITE_CONVEX_SITE_URL must be a public https:// URL when set",
    };
  }

  return { ok: true };
}

/**
 * Find any `VITE_*` keys defined in a local dotenv file that are NOT overridden
 * by the pulled production `VITE_*` map (which Vite would otherwise load during build).
 */
export function findUnoverriddenLocalViteKeys(localEnvRaw, pulledViteEnv) {
  const localVite = extractViteEnvVars(localEnvRaw);
  return Object.keys(localVite).filter(
    (key) => !Object.prototype.hasOwnProperty.call(pulledViteEnv, key),
  );
}

/**
 * Strip inherited `VITE_*` keys from a base process env before merging pulled prod `VITE_*`.
 */
export function buildIsolatedViteBuildEnv(baseEnv, pulledViteEnv) {
  const env = {};
  for (const [k, v] of Object.entries(baseEnv)) {
    if (k.startsWith("VITE_")) continue;
    if (v !== undefined) env[k] = v;
  }
  return {
    ...env,
    ...pulledViteEnv,
    VERCEL: "1",
    VERCEL_ENV: "production",
    NITRO_PRESET: "vercel",
  };
}

/**
 * Ordered step list for logging, `--dry-run`, and unit testing.
 */
export function buildDeployPlan(opts) {
  const steps = [
    "preflight:git",
    "gate:check:auth-pending",
    "gate:test+typecheck",
  ];
  if (opts.dryRun) {
    steps.push("dry-run:stop");
    return steps;
  }
  steps.push(
    "vercel:verify-link",
    "vercel:pull-prod-env-to-tmpdir",
    "env:extract-vite-only-and-delete-tmpdir",
    "env:validate-prod-vite-and-local-isolation",
    "web:build-nitro-vercel-boa",
    "web:promote-boa-and-assert-config",
  );
  if (opts.withConvex) {
    steps.push("convex:deploy-prod");
  }
  steps.push("vercel:deploy-prebuilt-prod");
  return steps;
}
