#!/usr/bin/env bun
/**
 * Parallel workspace typecheck powered by `tsgo` (`@typescript/native-preview`)
 * with incremental buildinfo cached under `.cache/tsbuildinfo/` (gitignored).
 *
 * Usage:
 *   bun scripts/typecheck.mjs            # all workspaces (@mc/web + @mc/protocol)
 *   bun scripts/typecheck.mjs --web      # @mc/web only (tsconfig + tsconfig.tests)
 *   bun scripts/typecheck.mjs --no-cache # disable incremental buildinfo
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const cacheDir = join(repoRoot, ".cache", "tsbuildinfo");

const args = new Set(process.argv.slice(2));
const webOnly = args.has("--web");
const noCache = args.has("--no-cache");

const isWin = process.platform === "win32";
const tsgoBin = join(repoRoot, "node_modules", ".bin", isWin ? "tsgo.cmd" : "tsgo");
const cmd = existsSync(tsgoBin) ? tsgoBin : "tsgo";

const projects = webOnly
  ? [
      { name: "@mc/web", tsconfig: "apps/web/tsconfig.json", cache: "web.tsbuildinfo" },
      { name: "@mc/web:tests", tsconfig: "apps/web/tsconfig.tests.json", cache: "web-tests.tsbuildinfo" },
    ]
  : [
      { name: "@mc/web", tsconfig: "apps/web/tsconfig.json", cache: "web.tsbuildinfo" },
      { name: "@mc/web:tests", tsconfig: "apps/web/tsconfig.tests.json", cache: "web-tests.tsbuildinfo" },
      { name: "@mc/protocol", tsconfig: "packages/protocol/tsconfig.json", cache: "protocol.tsbuildinfo" },
    ];

if (!noCache) {
  mkdirSync(cacheDir, { recursive: true });
}

function runProject(project) {
  return new Promise((resolvePromise) => {
    const cliArgs = ["-p", join(repoRoot, project.tsconfig), "--noEmit"];
    if (!noCache) {
      cliArgs.push("--incremental", "--tsBuildInfoFile", join(cacheDir, project.cache));
    }
    const child = spawn(cmd, cliArgs, {
      cwd: repoRoot,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      resolvePromise({ project, code: 1, output: `${output}\n${err.message}`.trim() });
    });
    child.on("close", (code) => {
      resolvePromise({ project, code: code ?? 1, output: output.trim() });
    });
  });
}

const results = await Promise.all(projects.map(runProject));
let failed = false;
for (const res of results) {
  if (res.output) {
    const stream = res.code === 0 ? process.stdout : process.stderr;
    stream.write(`[typecheck:${res.project.name}]\n${res.output}\n`);
  }
  if (res.code !== 0) {
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
