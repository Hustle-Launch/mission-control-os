#!/usr/bin/env bun
/**
 * Repeatable Stripe TEST-MODE Billing E2E runner for Mission Control OS.
 *
 * Usage:
 *   bun run billing:e2e:dry-run
 *   STRIPE_TEST_SECRET_KEY='sk_test_...' bun run billing:e2e:test-mode -- --deployment=gallant-mosquito-596
 *   STRIPE_TEST_SECRET_KEY='sk_test_...' STRIPE_TEST_WEBHOOK_SECRET='whsec_...' \
 *     bun run billing:e2e:test-mode -- \
 *       --deployment=gallant-mosquito-596 \
 *       --convex-site=https://gallant-mosquito-596.convex.site \
 *       --agency-id=<disposable_dev_agency_id>
 *
 * Safety:
 * - Reads ONLY `STRIPE_TEST_SECRET_KEY` and `STRIPE_TEST_WEBHOOK_SECRET` (never `STRIPE_SECRET_KEY`).
 * - Refuses live Stripe keys, prod Convex (`precise-anteater-354`), prod hosts, and prod Price/Portal IDs.
 * - Cleans up all run-created Stripe test-mode objects in `finally` and on SIGINT/SIGTERM.
 */

import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  assertSafeTestModeConfig,
  formatMissingTestKeyMessage,
  parseBillingE2eArgs,
  redactSecrets,
  runDryRunBillingE2e,
  runStripeTestModeE2e,
  type CleanupSummary,
} from "./billing-e2e-test-mode-lib";

function printHelp(): void {
  console.log(
    [
      "Usage: bun scripts/billing-e2e-test-mode.ts [flags]",
      "",
      "Modes:",
      "  --dry-run                  Run offline 13-step billing & safety-guard harness (zero network, zero secrets)",
      "  (default)                  Run automated Stripe TEST-MODE API E2E using STRIPE_TEST_SECRET_KEY",
      "  --interactive              Print hosted Checkout (card 4242) + Billing Portal URLs for manual browser E2E",
      "",
      "Options:",
      "  --deployment=<slug>        Non-production Convex deployment slug (e.g. gallant-mosquito-596; never precise-anteater-354)",
      "  --convex-site=<url>        Non-production Convex site URL (https://<dev-slug>.convex.site or localhost)",
      "  --agency-id=<id>           Disposable dev Convex agency ID (required with --convex-site)",
      "  --app-url=<url>            Non-production app origin for Checkout/Portal URLs (default http://127.0.0.1:5173)",
      "  --keep-stripe-objects      Keep ephemeral test Customer/Subscription after run (for manual inspection)",
      "  --help, -h                 Show this message",
      "",
      "Environment (strictly isolated — never falls back to STRIPE_SECRET_KEY or CONVEX_DEPLOYMENT):",
      "  STRIPE_TEST_SECRET_KEY     Required without --dry-run (sk_test_* or rk_test_*)",
      "  STRIPE_TEST_WEBHOOK_SECRET Required when delivering signed webhooks to --convex-site",
    ].join("\n"),
  );
}

async function promptEnter(message: string): Promise<void> {
  const rl = createInterface({ input, output });
  try {
    await rl.question(`${message} `);
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const parsed = parseBillingE2eArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`[billing-e2e] ${redactSecrets(parsed.error)}`);
    process.exit(2);
  }

  const { options } = parsed;
  if (options.help) {
    printHelp();
    process.exit(0);
  }

  if (options.dryRun) {
    // Still fail closed if caller passed prod deployment/host flags alongside --dry-run
    const dryGuard = assertSafeTestModeConfig({
      dryRun: true,
      deployment: options.deployment,
      convexSite: options.convexSite,
      agencyId: options.agencyId,
      appUrl: options.appUrl,
    });
    if (!dryGuard.ok) {
      console.error(`[billing-e2e] ${redactSecrets(dryGuard.error)}`);
      process.exit(2);
    }
    console.log("[billing-e2e] Running offline Stripe TEST-MODE dry-run harness (zero network, zero secrets)...");
    const report = await runDryRunBillingE2e();
    for (const step of report.steps) {
      const tag = step.ok ? "PASS" : "FAIL";
      console.log(`  [${tag}] ${step.id} — ${step.name}: ${step.detail}`);
    }
    console.log(
      `[billing-e2e] Dry-run summary: ${report.passed}/${report.steps.length} passed (${report.failed} failed).`,
    );
    process.exit(report.ok ? 0 : 1);
  }

  // Strictly read ONLY STRIPE_TEST_SECRET_KEY / STRIPE_TEST_WEBHOOK_SECRET.
  // Never read STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET so live keys from shell/.env cannot leak in.
  const stripeTestSecretKey = process.env.STRIPE_TEST_SECRET_KEY?.trim();
  const stripeTestWebhookSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET?.trim();

  if (!stripeTestSecretKey) {
    console.error(`[billing-e2e] ${formatMissingTestKeyMessage()}`);
    process.exit(2);
  }

  const runnerAbort = new AbortController();
  let activeCleanup: (() => Promise<CleanupSummary>) | null = null;
  let signalHandled = false;
  const handleSignal = (sig: "SIGINT" | "SIGTERM") => {
    if (signalHandled) return;
    signalHandled = true;
    const code = sig === "SIGINT" ? 130 : 143;
    runnerAbort.abort();
    console.error(`\n[billing-e2e] Received ${sig} — aborting run and awaiting async Stripe test-mode cleanup...`);
    Promise.resolve(activeCleanup ? activeCleanup() : null)
      .then((summary) => {
        if (summary && summary.errors.length > 0) {
          console.error(
            `[billing-e2e] Cleanup completed with warnings: ${redactSecrets(summary.errors.join("; "), [stripeTestSecretKey, stripeTestWebhookSecret])}`,
          );
        }
      })
      .catch((err) => {
        console.error(
          `[billing-e2e] Cleanup error: ${redactSecrets(err, [stripeTestSecretKey, stripeTestWebhookSecret])}`,
        );
      })
      .finally(() => {
        process.exit(code);
      });
  };

  process.on("SIGINT", () => handleSignal("SIGINT"));
  process.on("SIGTERM", () => handleSignal("SIGTERM"));

  console.log("[billing-e2e] Running Stripe TEST-MODE E2E...");
  const report = await runStripeTestModeE2e(
    {
      stripeTestSecretKey,
      stripeTestWebhookSecret,
      deployment: options.deployment,
      convexSite: options.convexSite,
      agencyId: options.agencyId,
      appUrl: options.appUrl,
      interactive: options.interactive,
      keepStripeObjects: options.keepStripeObjects,
    },
    {
      log: (line) => console.log(line),
      promptInteractive: options.interactive ? promptEnter : undefined,
      abortSignal: runnerAbort.signal,
      onCleanupController: (fn) => {
        activeCleanup = fn;
      },
    },
  );

  if (report.cleanup.attempted) {
    console.log(
      `[billing-e2e] Cleanup: expired_sessions=${report.cleanup.expiredCheckoutSessions.length} canceled_subs=${report.cleanup.canceledSubscriptions.length} deleted_customers=${report.cleanup.deletedCustomers.length} errors=${report.cleanup.errors.length}`,
    );
    if (report.cleanup.errors.length > 0) {
      console.error(`[billing-e2e] Cleanup warnings: ${report.cleanup.errors.join("; ")}`);
    }
  } else if (report.cleanup.skipped) {
    console.log("[billing-e2e] Cleanup skipped (--keep-stripe-objects).");
  }

  if (!report.ok) {
    console.error(
      `[billing-e2e] FAILED (run=${report.runId}): ${report.error ?? "one or more checks failed"}`,
    );
    process.exit(1);
  }

  console.log(
    `[billing-e2e] PASSED (run=${report.runId}, account=${report.accountId ?? "unknown"}, steps=${report.steps.length}/${report.steps.length}).`,
  );
  process.exit(0);
}

main().catch((err) => {
  const secrets = [process.env.STRIPE_TEST_SECRET_KEY, process.env.STRIPE_TEST_WEBHOOK_SECRET];
  console.error(`[billing-e2e] Fatal error: ${redactSecrets(err, secrets)}`);
  process.exit(1);
});
