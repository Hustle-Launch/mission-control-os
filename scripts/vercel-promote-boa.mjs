#!/usr/bin/env node
/**
 * Promote Nitro Vercel Build Output API from the web package to the monorepo root.
 *
 * Vercel project Root Directory is `.` (repo root). Workspace build writes
 * `apps/web/.vercel/output`; the platform only auto-consumes `.vercel/output`
 * at the project root (STATIC_BUILD_NO_OUT_DIR if missing).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeBoaConfig } from "./vercel-promote-boa-lib.mjs";

const root = process.cwd();
const src = join(root, "apps/web/.vercel/output");
const dest = join(root, ".vercel/output");

if (!existsSync(src)) {
  console.error(
    "[vercel-promote-boa] Missing apps/web/.vercel/output — run the web build first (nitro vercel preset).",
  );
  process.exit(1);
}

const configJson = join(src, "config.json");
const nitroJson = join(src, "nitro.json");
if (!existsSync(configJson) && !existsSync(nitroJson)) {
  console.error(
    "[vercel-promote-boa] apps/web/.vercel/output has no config.json/nitro.json — incomplete BOA.",
  );
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(join(root, ".vercel"), { recursive: true });
try {
  renameSync(src, dest);
} catch (err) {
  if (err && typeof err === "object" && "code" in err && err.code === "EXDEV") {
    cpSync(src, dest, { recursive: true });
  } else {
    throw err;
  }
}

// Ensure baseline security headers apply to static files under `vercel deploy --prebuilt`,
// header-only Nitro route rules set `continue: true`, and `/og/(.*)` is exact-anchored to built PNG files.
const destConfigPath = join(dest, "config.json");
if (existsSync(destConfigPath)) {
  const cfg = JSON.parse(readFileSync(destConfigPath, "utf8"));
  const ogStaticDir = join(dest, "static/og");
  const ogFiles = existsSync(ogStaticDir) ? readdirSync(ogStaticDir) : undefined;
  const result = normalizeBoaConfig(cfg, { ogFiles });
  if (result.changed) {
    writeFileSync(destConfigPath, `${JSON.stringify(result.config, null, 2)}\n`, "utf8");
    console.log(
      `[vercel-promote-boa] Updated .vercel/output/config.json (securityRule=${result.injectedSecurityRule}, normalizedHeaderRules=${result.normalizedHeaderRules})`,
    );
  }
}

console.log("[vercel-promote-boa] Promoted apps/web/.vercel/output → .vercel/output");
