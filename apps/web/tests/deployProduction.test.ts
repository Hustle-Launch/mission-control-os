import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDeployPlan,
  buildIsolatedViteBuildEnv,
  extractViteEnvVars,
  findUnoverriddenLocalViteKeys,
  parseDeployArgs,
  validateProdViteEnv,
} from "../../../scripts/deploy-production-lib.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("scripts/deploy-production-lib helpers", () => {
  test("parseDeployArgs accepts allowed flags and fails closed on unknown flags or typos", () => {
    expect(parseDeployArgs([])).toEqual({
      ok: true,
      options: {
        dryRun: false,
        withConvex: false,
        allowDirty: false,
        allowBranch: false,
        help: false,
      },
    });
    expect(parseDeployArgs(["--dry-run", "--with-convex", "--allow-dirty", "--allow-branch"])).toEqual({
      ok: true,
      options: {
        dryRun: true,
        withConvex: true,
        allowDirty: true,
        allowBranch: true,
        help: false,
      },
    });
    expect(parseDeployArgs(["--dryrun"]).ok).toBe(false);
    expect(parseDeployArgs(["--prod"]).ok).toBe(false);
    expect(parseDeployArgs(["extra-arg"]).ok).toBe(false);
  });

  test("extractViteEnvVars retains ONLY VITE_* keys and strips all server secrets", () => {
    const fakePubKey = ["pk", "live", "demo=123"].join("_");
    const sample = [
      "# Vercel production pull",
      "",
      `VITE_CLERK_PUBLISHABLE_KEY="${fakePubKey}"`,
      "export VITE_CONVEX_URL='https://precise-anteater-354.convex.cloud'",
      "VITE_CONVEX_SITE_URL=https://precise-anteater-354.convex.site",
      `CLERK_SECRET_KEY=${["sk", "live", "secret", "value"].join("_")}`,
      `STRIPE_SECRET_KEY=${["sk", "live", "stripe", "secret"].join("_")}`,
      `STRIPE_WEBHOOK_SECRET=${["whsec", "secret"].join("_")}`,
      `RESEND_API_KEY=${["re", "secret"].join("_")}`,
      "VERCEL_TOKEN=tok_secret",
      "MC_AGENT_SECRET=agent_secret",
      "VITE_lowercase_ignored=1",
    ].join("\n");

    const extracted = extractViteEnvVars(sample);
    expect(extracted).toEqual({
      VITE_CLERK_PUBLISHABLE_KEY: fakePubKey,
      VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud",
      VITE_CONVEX_SITE_URL: "https://precise-anteater-354.convex.site",
    });
    expect(Object.keys(extracted)).not.toContain("CLERK_SECRET_KEY");
    expect(Object.keys(extracted)).not.toContain("STRIPE_SECRET_KEY");
    expect(Object.keys(extracted)).not.toContain("RESEND_API_KEY");
    expect(Object.keys(extracted)).not.toContain("VERCEL_TOKEN");
  });

  test("validateProdViteEnv, local isolation, and buildIsolatedViteBuildEnv fail closed on dev/test values", () => {
    const fakeLivePk = ["pk", "live", "example123"].join("_");
    const fakeTestPk = ["pk", "test", "example123"].join("_");

    expect(
      validateProdViteEnv({
        VITE_CLERK_PUBLISHABLE_KEY: fakeLivePk,
        VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud",
        VITE_CONVEX_SITE_URL: "https://precise-anteater-354.convex.site",
      }),
    ).toEqual({ ok: true });

    expect(
      validateProdViteEnv({
        VITE_CLERK_PUBLISHABLE_KEY: fakeTestPk,
        VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud",
      }).ok,
    ).toBe(false);

    expect(
      validateProdViteEnv({
        VITE_CLERK_PUBLISHABLE_KEY: fakeLivePk,
        VITE_CONVEX_URL: "http://127.0.0.1:3210",
      }).ok,
    ).toBe(false);

    expect(
      validateProdViteEnv({
        VITE_CLERK_PUBLISHABLE_KEY: fakeLivePk,
        VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud",
        VITE_CONVEX_SITE_URL: "http://localhost:3211",
      }).ok,
    ).toBe(false);

    expect(
      validateProdViteEnv({
        VITE_CLERK_PUBLISHABLE_KEY: fakeLivePk,
        VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud",
        VITE_CONVEX_SITE_URL: "https://[::1]:3211",
      }).ok,
    ).toBe(false);

    expect(
      findUnoverriddenLocalViteKeys(
        "VITE_CONVEX_URL=https://dev.convex.cloud\nVITE_DEV_FEATURE=1\n",
        { VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud" },
      ),
    ).toEqual(["VITE_DEV_FEATURE"]);

    const isolated = buildIsolatedViteBuildEnv(
      { PATH: "/usr/bin", VITE_STALE_DEV: "bad", VITE_CONVEX_URL: "http://localhost" },
      { VITE_CONVEX_URL: "https://precise-anteater-354.convex.cloud" },
    );
    expect(isolated.VITE_STALE_DEV).toBeUndefined();
    expect(isolated.VITE_CONVEX_URL).toBe("https://precise-anteater-354.convex.cloud");
    expect(isolated.NITRO_PRESET).toBe("vercel");
    expect(isolated.VERCEL_ENV).toBe("production");
  });

  test("buildDeployPlan orders gates before env pull and convex deploy between build and vercel deploy", () => {
    const dryPlan = buildDeployPlan({ dryRun: true, withConvex: true });
    expect(dryPlan).toEqual([
      "preflight:git",
      "gate:check:auth-pending",
      "gate:test+typecheck",
      "dry-run:stop",
    ]);

    const prodPlan = buildDeployPlan({ dryRun: false, withConvex: false });
    expect(prodPlan.indexOf("gate:test+typecheck")).toBeLessThan(
      prodPlan.indexOf("vercel:pull-prod-env-to-tmpdir"),
    );
    expect(prodPlan.indexOf("env:extract-vite-only-and-delete-tmpdir")).toBeLessThan(
      prodPlan.indexOf("web:build-nitro-vercel-boa"),
    );
    expect(prodPlan).not.toContain("convex:deploy-prod");

    const withConvexPlan = buildDeployPlan({ dryRun: false, withConvex: true });
    expect(withConvexPlan.indexOf("web:promote-boa-and-assert-config")).toBeLessThan(
      withConvexPlan.indexOf("convex:deploy-prod"),
    );
    expect(withConvexPlan.indexOf("convex:deploy-prod")).toBeLessThan(
      withConvexPlan.indexOf("vercel:deploy-prebuilt-prod"),
    );
  });

  test("CLI --help exits 0 and unknown flag exits 2 cleanly without side effects", async () => {
    const runNode = (args: string[]) =>
      new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise, rejectPromise) => {
        const child = spawn("node", args, {
          cwd: repoRoot,
          stdio: ["ignore", "pipe", "pipe"],
          shell: false,
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (chunk) => {
          stdout += chunk.toString("utf8");
        });
        child.stderr.on("data", (chunk) => {
          stderr += chunk.toString("utf8");
        });
        child.on("error", rejectPromise);
        child.on("close", (status) => resolvePromise({ status, stdout, stderr }));
      });

    const [helpRes, badRes] = await Promise.all([
      runNode(["scripts/deploy-production.mjs", "--help"]),
      runNode(["scripts/deploy-production.mjs", "--dryrun"]),
    ]);
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout).toContain("--dry-run");
    expect(badRes.status).toBe(2);
    expect(badRes.stderr).toContain("Unknown argument");
  });
});
