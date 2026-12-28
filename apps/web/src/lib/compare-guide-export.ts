/**
 * Pure, deterministic, zero-PII partner-ready Markdown evaluation brief formatter shared
 * across all 8 `/compare/*` agency buyer guides via `CompareDetailView`.
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Grounded strictly in canonical `COMPARE_SPECS`, `USE_CASE_SPECS`, and `PLANS` (`$99 / $299 / $699`,
 *   `3 / 15 / 100` staff seats) with `$0` unlimited `/portal` users and `$0` per-page local crawls.
 * - Zero invented competitor dollar figures, zero fabricated ROI percentages, zero PII, zero
 *   outbound network requests, and prototype-safe closed-allowlist fail-closed input handling.
 */

import {
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  type PlanId,
} from "../../convex/lib/plans";
import {
  COMPARE_LIST,
  COMPARE_SPECS,
  USE_CASE_SPECS,
  type CompareSlug,
} from "./marketing-content";
import { ESTIMATOR_SALES_EMAIL } from "./plan-estimator";

export const COMPARE_GUIDE_EXPORT_SLUGS: ReadonlyArray<CompareSlug> = COMPARE_LIST.map(
  (item) => item.slug,
);

const COMPARE_GUIDE_EXPORT_SLUG_SET: ReadonlySet<string> = new Set(COMPARE_GUIDE_EXPORT_SLUGS);

export const DEFAULT_COMPARE_GUIDE_SLUG: CompareSlug =
  "mission-control-os-vs-screaming-frog-and-semrush";

export const DEFAULT_COMPARE_GUIDE_PLAN_ID: PlanId = "pro";

export type CompareGuideExportInput =
  | CompareSlug
  | {
      readonly slug?: CompareSlug | unknown;
      readonly planId?: PlanId | unknown;
    }
  | null
  | undefined;

/** Prototype-safe membership check against the closed 8-guide `/compare/*` slug allowlist. */
export function isCompareGuideSlug(value: unknown): value is CompareSlug {
  return typeof value === "string" && COMPARE_GUIDE_EXPORT_SLUG_SET.has(value);
}

/** Normalize an arbitrary guide slug fail-closed to the canonical default comparison slug. */
export function normalizeCompareGuideSlug(raw: unknown): CompareSlug {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (isCompareGuideSlug(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_COMPARE_GUIDE_SLUG;
}

/**
 * Hardened Markdown text sanitizer:
 * 1. Normalizes whitespace and strips ASCII control chars, Unicode line separators, and bidi
 *    override chars FIRST so invisible control sequences cannot smuggle tokens past downstream rules.
 * 2. Normalizes canonical comparison arrows (`->`), known HTML tags, and `<N`/`>N` thresholds.
 * 3. Neutralizes any remaining `<`/`>` and breaks `[text](url)` Markdown link injection.
 */
export function sanitizeCompareGuideMarkdownText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "")
    .replaceAll("->", "→")
    .replace(/<title>/gi, "title tag")
    .replace(/<meta\s+name="description">/gi, "meta description tag")
    .replace(/(?<=^|[\s(\[])<(?=\s*\d)/g, "under ")
    .replace(/(?<=^|[\s(\[])>(?=\s*\d)/g, "over ")
    .replaceAll("<", "(")
    .replaceAll(">", ")")
    .replace(/\]\s*\(/g, "] (")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function readSafeOwnProp(obj: unknown, key: string): unknown {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    return undefined;
  }
  try {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return undefined;
    }
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

/**
 * Pure, deterministic, zero-PII partner-ready Markdown comparison brief generator for all 8
 * `/compare/*` agency buyer guides.
 *
 * Accepts untrusted/partial input safely: validates both `slug` and `planId` fail-closed
 * against closed allowlists, ignores forged derived fields or throwing getters, and emits
 * strictly verified comparison rows, honest fit boundaries, migration steps, and live `PLANS`.
 */
export function formatCompareGuideMarkdown(input?: CompareGuideExportInput | unknown): string {
  const rawSlug = typeof input === "string" ? input : readSafeOwnProp(input, "slug");
  const rawPlanId = typeof input === "string" ? undefined : readSafeOwnProp(input, "planId");

  const slug = normalizeCompareGuideSlug(rawSlug);
  const planId: PlanId = normalizePlanIntent(rawPlanId) ?? DEFAULT_COMPARE_GUIDE_PLAN_ID;

  const spec = COMPARE_SPECS[slug];
  const relatedUseCase = USE_CASE_SPECS[spec.relatedUseCaseSlug];
  const selectedPlan = PLANS[planId];
  const competitorsLabel = sanitizeCompareGuideMarkdownText(spec.competitorsLabel);

  const lines: string[] = [
    `## Mission Control OS vs. ${competitorsLabel} — Partner Evaluation Brief`,
    "",
    "> Generated client-side from the Mission Control OS agency buyer guide (zero PII, zero outbound network requests, zero invented competitor dollar figures, zero fabricated ROI percentages — grounded strictly in verified shipped modules and live flat-tier pricing).",
    "",
    "### Evaluation Verdict & Fit Boundaries",
    `- Summary: ${sanitizeCompareGuideMarkdownText(spec.verdictBody)}`,
    "",
    "#### When Mission Control OS Fits Best",
  ];

  for (const point of spec.whenMissionControlFits) {
    lines.push(`- ${sanitizeCompareGuideMarkdownText(point)}`);
  }

  lines.push("", `#### Honest Boundaries — When You Might Keep ${competitorsLabel}`);
  for (const point of spec.whenAlternativeFits) {
    lines.push(`- ${sanitizeCompareGuideMarkdownText(point)}`);
  }

  lines.push(
    "",
    `### Side-by-Side Architecture & Workflow Matrix (${spec.matrixRows.length} Dimensions)`,
  );
  for (const row of spec.matrixRows) {
    lines.push(
      `- **${sanitizeCompareGuideMarkdownText(row.dimension)}** — Mission Control OS: ${sanitizeCompareGuideMarkdownText(row.missionControl)} · ${competitorsLabel}: ${sanitizeCompareGuideMarkdownText(row.alternativeStack)}`,
    );
  }

  lines.push("", "### 3-Step Migration Path");
  for (const step of spec.migrationSteps) {
    lines.push(
      `- Step ${sanitizeCompareGuideMarkdownText(step.step)} — ${sanitizeCompareGuideMarkdownText(step.title)}: ${sanitizeCompareGuideMarkdownText(step.detail)}`,
    );
  }

  lines.push(
    "",
    "### Selected Flat Agency Tier & Platform Economics",
    `- Selected tier: ${sanitizeCompareGuideMarkdownText(selectedPlan.label)} — $${selectedPlan.priceMonthly}/mo (up to ${selectedPlan.seats} Clerk-synced agency staff seats)`,
    "- External Client Portal logins (/portal): Unlimited external client stakeholders at $0/mo extra — isolated outside Clerk staff seats via Admin-managed Convex email grants.",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees on agency hardware (Playwright CWV sampling with automatic HTTP fallback; raw HTML stays local).",
    "- Free exploration: Create your Clerk Organization and Self Client workspace free (no credit card required) before activating billing via Stripe Checkout.",
    "",
    "### Published Mission Control OS Flat Monthly Plans",
  );

  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    lines.push(
      `- ${sanitizeCompareGuideMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizeCompareGuideMarkdownText(plan.summary)})`,
    );
  }

  lines.push(
    `- Full comparison guide: https://mc.hustlelaunch.com${spec.path}`,
    "- Benchmark your real monthly invoices: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- First-week self-paced rollout timeline: https://mc.hustlelaunch.com/for-agencies#onboarding-timeline",
    `- Related workflow deep dive (${sanitizeCompareGuideMarkdownText(relatedUseCase.breadcrumbLabel)}): https://mc.hustlelaunch.com${relatedUseCase.path}`,
    "- Flat pricing & Agency Seat Estimator: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );

  return lines.join("\n");
}
