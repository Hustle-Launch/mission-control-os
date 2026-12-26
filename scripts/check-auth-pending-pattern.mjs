#!/usr/bin/env node
/**
 * Static smoke: pending Clerk session tasks must not be treated as signed-out
 * on agency/portal/Convex/landing surfaces (#51).
 * Also enforces zero raw `@clerk/*` `useAuth`/`Show`/`SignedIn`/`SignedOut`
 * imports or JSX outside `apps/web/src/lib/clerk-auth.ts`.
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const failures = [];
const fileCache = new Map();

function readCached(absPath) {
  const cached = fileCache.get(absPath);
  if (cached !== undefined) return cached;
  const content = readFileSync(absPath, "utf8");
  fileCache.set(absPath, content);
  return content;
}

function read(rel) {
  const p = join(root, rel);
  if (!existsSync(p)) {
    failures.push(`missing file: ${rel}`);
    return "";
  }
  return readCached(p);
}

/** Strip JS/TS block and line comments so checks inspect live code only. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function walkTsFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const clerkAuth = read("apps/web/src/lib/clerk-auth.ts");
if (!clerkAuth.includes("treatPendingAsSignedOut: false")) {
  failures.push("clerk-auth.ts must set treatPendingAsSignedOut: false");
}
if (!clerkAuth.includes("export function useMcAuth")) {
  failures.push("clerk-auth.ts must export useMcAuth");
}
if (!clerkAuth.includes("export function useAuthForConvex")) {
  failures.push("clerk-auth.ts must export useAuthForConvex");
}

const guards = read("apps/web/src/lib/auth-guards.tsx");
for (const needle of ["useMcAuth", "choose-organization", "Selecting Agency"]) {
  if (!guards.includes(needle)) failures.push(`auth-guards.tsx missing: ${needle}`);
}

const selectAgency = read("apps/web/src/routes/select-agency.tsx");
for (const needle of [
  "useMcAuth",
  "createOrganization",
  "setActive",
  'location.assign("/app")',
  "withTimeout",
]) {
  if (!selectAgency.includes(needle)) {
    failures.push(`select-agency.tsx missing: ${needle}`);
  }
}

const marketingAuth = read("apps/web/src/lib/marketing-auth.ts");
for (const needle of ["useMcAuth", "choose-organization", "export function useMarketingAuth"]) {
  if (!marketingAuth.includes(needle)) {
    failures.push(`lib/marketing-auth.ts missing: ${needle}`);
  }
}

for (const rel of [
  "apps/web/src/routes/index.tsx",
  "apps/web/src/routes/pricing.tsx",
  "apps/web/src/routes/for-agencies.tsx",
  "apps/web/src/routes/use-cases.tsx",
  "apps/web/src/routes/use-cases_.local-seo-audits.tsx",
  "apps/web/src/routes/use-cases_.aeo-and-ai-search-audits.tsx",
  "apps/web/src/routes/use-cases_.agency-client-portal.tsx",
  "apps/web/src/routes/use-cases_.dual-agency-and-client-crm.tsx",
  "apps/web/src/routes/use-cases_.social-approvals-and-reporting.tsx",
  "apps/web/src/routes/use-cases_.multi-surface-agency-operations.tsx",
  "apps/web/src/routes/compare.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-screaming-frog-and-semrush.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-ahrefs-and-sitebulb.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-brightlocal-and-whitespark.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-gohighlevel-and-agencyanalytics.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-hubspot-and-monday.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-buffer-and-clickup.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-asana-and-sprout-social.tsx",
  "apps/web/src/routes/compare_.mission-control-os-vs-basecamp-and-looker-studio.tsx",
  "apps/web/src/routes/docs.tsx",
  "apps/web/src/routes/security.tsx",
  "apps/web/src/components/marketing/public-chrome.tsx",
  "apps/web/src/components/legal-page.tsx",
]) {
  const src = read(rel);
  if (!src.includes("useMarketingAuth")) {
    failures.push(`${rel} must consume useMarketingAuth() for pending-org-safe CTAs`);
  }
}

const rootTsx = read("apps/web/src/routes/__root.tsx");
if (!rootTsx.includes("useAuth={useAuthForConvex}")) {
  failures.push("__root.tsx must pass useAuthForConvex to ConvexProviderWithClerk");
}
if (!rootTsx.includes('"choose-organization": "/select-agency"')) {
  failures.push("__root.tsx must map choose-organization → /select-agency");
}
const rootCodeOnly = stripComments(rootTsx);
if (/publishableKey\s*[:=]\s*["']{2}/.test(rootCodeOnly)) {
  failures.push("__root.tsx must not override publishableKey with empty string");
}

const start = read("apps/web/src/start.ts");
if (!start.includes("clerkMiddleware")) {
  failures.push("start.ts must register clerkMiddleware for session cookies");
}
if (!start.includes("createConditionalClerkMiddleware")) {
  failures.push("start.ts must use createConditionalClerkMiddleware to keep public marketing SSR cookie-free");
}

const docs = read("docs/auth-start-clerk.md");
if (!docs.includes("treatPendingAsSignedOut")) {
  failures.push("docs/auth-start-clerk.md missing treatPendingAsSignedOut guidance");
}

// Recursive ban on raw @clerk/* useAuth / Show / SignedIn / SignedOut across apps/web/src
const srcRoot = join(root, "apps/web/src");
if (existsSync(srcRoot)) {
  const ALLOWED = new Set([
    "apps/web/src/lib/clerk-auth.ts",
    "apps/web/src/routeTree.gen.ts",
  ]);
  const BANNED_SPECIFIER = /\b(useAuth|Show|SignedIn|SignedOut)\b/;
  const CLERK_IMPORT_RE =
    /\bimport\s+(?:type\s+)?(\{[^}]*\}|\*\s+as\s+\w+|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+["']@clerk\/[^"']+["']/g;
  const BANNED_JSX_RE = /<(Show|SignedIn|SignedOut)\b/;

  for (const fullPath of walkTsFiles(srcRoot)) {
    const rel = relative(root, fullPath).replaceAll("\\", "/");
    if (ALLOWED.has(rel)) continue;
    const raw = readCached(fullPath);
    const code = stripComments(raw);

    let match;
    CLERK_IMPORT_RE.lastIndex = 0;
    while ((match = CLERK_IMPORT_RE.exec(code)) !== null) {
      const clause = match[1] ?? "";
      if (BANNED_SPECIFIER.test(clause) || /\*\s+as\s+/.test(clause)) {
        failures.push(
          `${rel}: banned raw @clerk/* import (${clause.replace(/\s+/g, " ").trim()}) — use useMcAuth() from @/lib/clerk-auth`,
        );
      }
    }

    if (BANNED_JSX_RE.test(code)) {
      failures.push(
        `${rel}: banned raw Clerk JSX (<Show>/<SignedIn>/<SignedOut>) — use useMcAuth() instead`,
      );
    }
  }
}

if (failures.length) {
  console.error("auth pending-pattern check FAILED:");
  for (const f of failures) console.error(" -", f);
  process.exit(1);
}

console.log("auth pending-pattern check OK");
