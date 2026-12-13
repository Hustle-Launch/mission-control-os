#!/usr/bin/env node
/**
 * Local production deploy script for Mission Control OS.
 *
 * Parity with `.github/workflows/deploy-production.yml`:
 * - Gates read-only checks (`check:auth-pending`, `test`, `typecheck`) BEFORE pulling env vars.
 * - Pulls Vercel production env into a `0o700` temp directory, extracts `VITE_*`-only keys,
 *   and deletes the temp directory BEFORE invoking `bun run build` (plus SIGINT/SIGTERM cleanup).
 * - Promotes Nitro Vercel BOA via `scripts/vercel-promote-boa.mjs` and deploys prebuilt (`--prebuilt --prod`).
 * - Never runs GitHub Actions; leaves `.github/workflows/*` untouched.
 *
 * Usage:
 *   node scripts/deploy-production.mjs [--dry-run] [--with-convex] [--allow-dirty] [--allow-branch]
 */

import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDeployPlan,
  buildIsolatedViteBuildEnv,
  extractViteEnvVars,
  findUnoverriddenLocalViteKeys,
  parseDeployArgs,
  validateProdViteEnv,
} from "./deploy-production-lib.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");

const parsed = parseDeployArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(`[deploy-prod] ${parsed.error}`);
  process.exit(2);
}

const { options } = parsed;
if (options.help) {
  console.log(
    [
      "Usage: bun run deploy:prod -- [flags]",
      "",
      "Flags:",
      "  --dry-run       Run preflight and verification gates only (no env pull, no deploy)",
      "  --with-convex   Deploy apps/web Convex backend after web build succeeds and before Vercel deploy",
      "  --allow-dirty   Permit deploying from a dirty git working tree",
      "  --allow-branch  Permit deploying from a non-main branch",
      "  --help, -h      Show this message",
    ].join("\n"),
  );
  process.exit(0);
}

function runSync(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd ?? repoRoot,
    env: opts.env ?? process.env,
    stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: opts.capture ? "utf8" : undefined,
    shell: false,
  });
  if (res.error) {
    throw res.error;
  }
  return res;
}

function runAsync(cmd, args, opts = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd ?? repoRoot,
      env: opts.env ?? process.env,
      stdio: "inherit",
      shell: false,
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => resolvePromise(code ?? 1));
  });
}

function resolveVercelCommand() {
  const check = spawnSync("vercel", ["--version"], {
    cwd: repoRoot,
    stdio: "ignore",
    shell: false,
  });
  if (!check.error && check.status === 0) {
    return { cmd: "vercel", prefixArgs: [] };
  }
  return { cmd: "npx", prefixArgs: ["--yes", "vercel@58.9.1"] };
}

function checkVercelLinkage() {
  const projectJsonPath = join(repoRoot, ".vercel/project.json");
  if (existsSync(projectJsonPath)) {
    try {
      const parsedJson = JSON.parse(readFileSync(projectJsonPath, "utf8"));
      if (parsedJson?.projectId && parsedJson?.orgId) {
        return { ok: true, source: ".vercel/project.json" };
      }
    } catch {
      /* fall through to env check */
    }
  }
  if (process.env.VERCEL_ORG_ID?.trim() && process.env.VERCEL_PROJECT_ID?.trim()) {
    return { ok: true, source: "VERCEL_ORG_ID/VERCEL_PROJECT_ID" };
  }
  return {
    ok: false,
    error:
      "Vercel project is not linked in this checkout (.vercel/project.json missing and VERCEL_ORG_ID/VERCEL_PROJECT_ID unset). Link the project or pass VERCEL_ORG_ID + VERCEL_PROJECT_ID to prevent creating a rogue Vercel project.",
  };
}

async function main() {
  const plan = buildDeployPlan({
    dryRun: options.dryRun,
    withConvex: options.withConvex,
  });
  console.log(`[deploy-prod] Plan: ${plan.join(" -> ")}`);

  // 1. Git preflight
  if (!options.allowDirty) {
    const status = runSync("git", ["status", "--porcelain"], { capture: true });
    if (status.status !== 0) {
      console.error("[deploy-prod] git status failed");
      process.exit(1);
    }
    if ((status.stdout ?? "").trim().length > 0) {
      console.error(
        "[deploy-prod] Working tree is dirty. Commit/stash changes or pass --allow-dirty.",
      );
      process.exit(1);
    }
  }

  if (!options.allowBranch) {
    const branch = runSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { capture: true });
    const branchName = (branch.stdout ?? "").trim();
    if (branchName !== "main") {
      console.error(
        `[deploy-prod] Current branch is "${branchName}" (expected "main"). Pass --allow-branch to override.`,
      );
      process.exit(1);
    }
  }

  // 2. Fastest-first verification gates BEFORE pulling any production env vars
  console.log("[deploy-prod] Running auth-pending smoke check...");
  const authCheck = runSync("bun", ["run", "check:auth-pending"]);
  if (authCheck.status !== 0) process.exit(authCheck.status ?? 1);

  console.log("[deploy-prod] Running unit tests and workspace typecheck in parallel...");
  const [testCode, typecheckCode] = await Promise.all([
    runAsync("bun", ["run", "test"]),
    runAsync("bun", ["run", "typecheck"]),
  ]);
  if (testCode !== 0 || typecheckCode !== 0) {
    process.exit(testCode !== 0 ? testCode : typecheckCode);
  }

  // Check if convex/ changed relative to origin/main when --with-convex omitted
  if (!options.withConvex) {
    const diffConvex = runSync(
      "git",
      ["diff", "--name-only", "origin/main...HEAD", "--", "apps/web/convex"],
      { capture: true },
    );
    if (diffConvex.status === 0 && (diffConvex.stdout ?? "").trim().length > 0) {
      console.warn(
        "[deploy-prod] WARNING: apps/web/convex/ differs from origin/main, but --with-convex was not passed.",
      );
    }
  }

  if (options.dryRun) {
    const link = checkVercelLinkage();
    console.log(
      `[deploy-prod] Dry-run complete. Vercel linkage: ${link.ok ? link.source : "not linked (required for live deploy)"}. No mutations performed.`,
    );
    return;
  }

  // 3. Fail-closed Vercel linkage check before `vercel env pull`
  const linkage = checkVercelLinkage();
  if (!linkage.ok) {
    console.error(`[deploy-prod] ${linkage.error}`);
    process.exit(1);
  }

  const vercelCli = resolveVercelCommand();
  let tempDir = null;
  const cleanupTempDir = () => {
    if (tempDir) {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        /* ignore cleanup errors */
      }
      tempDir = null;
    }
  };
  const onSignal = (sig) => {
    cleanupTempDir();
    process.exit(sig === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  process.once("exit", cleanupTempDir);

  let viteEnv;
  try {
    tempDir = mkdtempSync(join(tmpdir(), "mcos-deploy-"));
    const tempEnvPath = join(tempDir, "prod.env");
    console.log("[deploy-prod] Pulling Vercel production environment into isolated temp file...");
    const pullRes = runSync(vercelCli.cmd, [
      ...vercelCli.prefixArgs,
      "env",
      "pull",
      tempEnvPath,
      "--environment=production",
      "--yes",
    ]);
    if (pullRes.status !== 0 || !existsSync(tempEnvPath)) {
      console.error("[deploy-prod] Failed to pull Vercel production environment variables.");
      process.exit(pullRes.status ?? 1);
    }
    const rawEnv = readFileSync(tempEnvPath, "utf8");
    viteEnv = extractViteEnvVars(rawEnv);
  } finally {
    // Delete temp dir immediately BEFORE build so server secrets never linger on disk
    cleanupTempDir();
  }

  const envCheck = validateProdViteEnv(viteEnv);
  if (!envCheck.ok) {
    console.error(`[deploy-prod] Invalid production VITE_* env: ${envCheck.error}`);
    process.exit(1);
  }

  // Guard against local dev dotenv files leaking un-overridden VITE_* keys into Vite build
  for (const relFile of [
    "apps/web/.env",
    "apps/web/.env.local",
    "apps/web/.env.production",
    "apps/web/.env.production.local",
  ]) {
    const absFile = join(repoRoot, relFile);
    if (existsSync(absFile)) {
      const leaked = findUnoverriddenLocalViteKeys(readFileSync(absFile, "utf8"), viteEnv);
      if (leaked.length > 0) {
        console.error(
          `[deploy-prod] Refusing build: ${relFile} defines local VITE_* keys not overridden by Vercel prod (${leaked.join(", ")}). Remove or rename ${relFile} first.`,
        );
        process.exit(1);
      }
    }
  }

  // 4. Clean and build Nitro Vercel BOA with isolated VITE_* env
  rmSync(join(repoRoot, "apps/web/.vercel/output"), { recursive: true, force: true });
  rmSync(join(repoRoot, ".vercel/output"), { recursive: true, force: true });

  console.log("[deploy-prod] Building @mc/web (Nitro Vercel BOA)...");
  const buildEnv = buildIsolatedViteBuildEnv(process.env, viteEnv);
  const buildRes = runSync("bun", ["run", "build"], { env: buildEnv });
  if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);

  console.log("[deploy-prod] Promoting BOA to monorepo root...");
  const promoteRes = runSync("node", ["scripts/vercel-promote-boa.mjs"]);
  if (promoteRes.status !== 0) process.exit(promoteRes.status ?? 1);

  if (!existsSync(join(repoRoot, ".vercel/output/config.json"))) {
    console.error("[deploy-prod] Missing .vercel/output/config.json after BOA promotion.");
    process.exit(1);
  }

  // 5. Optional Convex deploy AFTER build succeeds and BEFORE Vercel deploy goes live
  if (options.withConvex) {
    console.log("[deploy-prod] Deploying Convex backend to production...");
    const convexRes = runSync("bunx", ["convex", "deploy", "--yes"], {
      cwd: join(repoRoot, "apps/web"),
    });
    if (convexRes.status !== 0) process.exit(convexRes.status ?? 1);
  }

  // 6. Deploy prebuilt BOA to Vercel production
  console.log("[deploy-prod] Deploying prebuilt output to Vercel production...");
  const deployRes = runSync(vercelCli.cmd, [
    ...vercelCli.prefixArgs,
    "deploy",
    "--prebuilt",
    "--prod",
  ]);
  if (deployRes.status !== 0) process.exit(deployRes.status ?? 1);

  console.log("[deploy-prod] Production deploy complete.");
}

main().catch((err) => {
  console.error("[deploy-prod] Fatal error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
