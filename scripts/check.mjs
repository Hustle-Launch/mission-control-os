#!/usr/bin/env bun
/**
 * Parallel full verification gate: runs auth-pending smoke, unit tests, and
 * workspace typecheck concurrently so wall-clock time is max(gates) instead of sum(gates).
 */

import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");

const checks = [
  { name: "check:auth-pending", cmd: process.execPath, args: ["scripts/check-auth-pending-pattern.mjs"] },
  { name: "test", cmd: process.execPath, args: ["test", "apps/web/tests"] },
  { name: "typecheck", cmd: process.execPath, args: ["scripts/typecheck.mjs"] },
];

function runCheck(check) {
  const started = performance.now();
  return new Promise((resolvePromise) => {
    const child = spawn(check.cmd, check.args, {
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
      resolvePromise({
        check,
        code: 1,
        durationMs: performance.now() - started,
        output: `${output}\n${err.message}`.trim(),
      });
    });
    child.on("close", (code) => {
      resolvePromise({
        check,
        code: code ?? 1,
        durationMs: performance.now() - started,
        output: output.trim(),
      });
    });
  });
}

const results = await Promise.all(checks.map(runCheck));
let failed = false;
for (const res of results) {
  const status = res.code === 0 ? "PASS" : "FAIL";
  const stream = res.code === 0 ? process.stdout : process.stderr;
  stream.write(`\n[${res.check.name}] ${status} (${(res.durationMs / 1000).toFixed(2)}s)\n`);
  if (res.output) {
    stream.write(`${res.output}\n`);
  }
  if (res.code !== 0) {
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
