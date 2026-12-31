/**
 * Pure, deterministic, zero-PII partner-ready Markdown evaluation brief formatter,
 * fail-closed search validator, share-URL builder, and outbound `?seats=` bridge builder
 * shared across all 8 `/compare/*` agency buyer guides via `CompareDetailView`.
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Grounded strictly in canonical `COMPARE_SPECS`, `USE_CASE_SPECS`, and `PLANS` (`$99 / $299 / $699`,
 *   `3 / 15 / 100` staff seats) with `$0` unlimited `/portal` users and `$0` per-page local crawls.
 * - Zero invented competitor dollar figures, zero fabricated ROI percentages, zero PII, zero
 *   outbound network requests, and prototype-safe closed-allowlist fail-closed input handling.
 */

import {
  isPlanId,
  PLAN_ORDER,
  PLANS,
  type PlanId,
} from "../../convex/lib/plans";
import {
  buildCompareHubSearch,
  type CompareFilterId,
  type CompareHubSearch,
} from "./compare-switcher";
import {
  COMPARE_LIST,
  COMPARE_SPECS,
  USE_CASE_SPECS,
  type CompareSlug,
} from "./marketing-content";
import type { DocsSearch } from "./mc-agent-cli-builder";
import {
  buildPricingHubSearch,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
  recommendAgencyPlan,
  type PricingSearch,
} from "./plan-estimator";
import {
  buildMarketingSearch,
  isPlanAttributionSource,
  normalizePlanAttributionSource,
  validateStrictPlanSearch,
  type PlanAttributionSource,
} from "./plan-intent";
import type { SecuritySearch } from "./security-inspector";
import {
  buildForAgenciesSearch,
  serializeStackToolsQuery,
  type ForAgenciesSearch,
  type StackCategoryId,
} from "./stack-consolidation";

export const COMPARE_GUIDE_ORIGIN = "https://mc.hustlelaunch.com" as const;
export const COMPARE_BRIEF_HASH = "compare-brief" as const;

export const COMPARE_GUIDE_EXPORT_SLUGS: ReadonlyArray<CompareSlug> = COMPARE_LIST.map(
  (item) => item.slug,
);

const COMPARE_GUIDE_EXPORT_SLUG_SET: ReadonlySet<string> = new Set(COMPARE_GUIDE_EXPORT_SLUGS);

export const DEFAULT_COMPARE_GUIDE_SLUG: CompareSlug =
  "mission-control-os-vs-screaming-frog-and-semrush";

export const DEFAULT_COMPARE_GUIDE_PLAN_ID: PlanId = "pro";

const CONTROL_OR_BIDI_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const WHITESPACE_RE = /\s/;

export type CompareDetailSearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  seats?: number;
};

/**
 * Closed-allowlist mapping of all 8 `/compare/*` agency buyer guides to their matching
 * `#stack-consolidation` tool categories in canonical `STACK_CATEGORY_IDS` order.
 * Stored in a `ReadonlyMap` (never raw object indexing) for prototype safety.
 */
export const COMPARE_GUIDE_STACK_TOOLS: ReadonlyMap<
  CompareSlug,
  ReadonlyArray<StackCategoryId>
> = new Map<CompareSlug, ReadonlyArray<StackCategoryId>>([
  ["mission-control-os-vs-screaming-frog-and-semrush", ["seo_crawler", "client_portal"]],
  ["mission-control-os-vs-ahrefs-and-sitebulb", ["seo_crawler", "client_portal"]],
  [
    "mission-control-os-vs-brightlocal-and-whitespark",
    ["seo_crawler", "dual_crm", "client_portal"],
  ],
  [
    "mission-control-os-vs-gohighlevel-and-agencyanalytics",
    ["dual_crm", "client_portal", "automations_ops"],
  ],
  [
    "mission-control-os-vs-hubspot-and-monday",
    ["dual_crm", "client_portal", "delivery_pm"],
  ],
  [
    "mission-control-os-vs-buffer-and-clickup",
    ["social_calendar", "delivery_pm", "automations_ops"],
  ],
  ["mission-control-os-vs-asana-and-sprout-social", ["social_calendar", "delivery_pm"]],
  [
    "mission-control-os-vs-basecamp-and-looker-studio",
    ["client_portal", "delivery_pm"],
  ],
]);

export type CompareGuideExportInput =
  | CompareSlug
  | {
      readonly slug?: CompareSlug | unknown;
      readonly planId?: PlanId | unknown;
      readonly seats?: unknown;
    }
  | null
  | undefined;

/** Prototype-safe membership check against the closed 8-guide `/compare/*` slug allowlist. */
export function isCompareGuideSlug(value: unknown): value is CompareSlug {
  return typeof value === "string" && COMPARE_GUIDE_EXPORT_SLUG_SET.has(value);
}

/** Normalize an arbitrary guide slug fail-closed to the canonical default comparison slug. */
export function normalizeCompareGuideSlug(raw: unknown): CompareSlug {
  if (typeof raw === "string" && !CONTROL_OR_BIDI_RE.test(raw)) {
    const normalized = raw.trim().toLowerCase();
    if (isCompareGuideSlug(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_COMPARE_GUIDE_SLUG;
}

/** Prototype-safe lookup returning canonical `StackCategoryId[]` for a compare guide slug. */
export function getCompareGuideStackTools(rawSlug: unknown): ReadonlyArray<StackCategoryId> {
  const safeSlug = normalizeCompareGuideSlug(rawSlug);
  return COMPARE_GUIDE_STACK_TOOLS.get(safeSlug) ?? ["seo_crawler", "client_portal"];
}

/**
 * Strictly validate a `/compare/*?seats=` query value inside
 * `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`) fail-closed via `parseStrictBoundedInt`.
 */
export function normalizeCompareDetailSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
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

function isCleanTokenString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !WHITESPACE_RE.test(value) &&
    !CONTROL_OR_BIDI_RE.test(value)
  );
}

function alignCompareSeatsWithPlan(
  validatedSeats: number | null,
  planId: PlanId | null,
): number | null {
  if (validatedSeats === null) return null;
  if (planId === null) return validatedSeats;
  return recommendAgencyPlan(validatedSeats).planId === planId
    ? validatedSeats
    : initialStaffSeatsForPlan(planId);
}

/**
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator shared across all 8
 * `/compare/*` agency buyer guides.
 *
 * Accepts strictly closed-allowlist `plan` (`starter | pro | enterprise`), `src` (allowlisted
 * attribution source), and bounded canonical integer `seats` (`1..500`) ONLY — explicitly
 * dropping `from`, unknown keys, whitespace-padded/empty strings, control/bidi/BOM chars,
 * floats, negatives, `-0`, leading zeros, scientific notation, out-of-range ints, arrays,
 * arbitrary URLs/emails/PII, throwing getters, and prototype-mutating payloads fail-closed.
 */
export function validateCompareDetailSearch(
  search: Record<string, unknown>,
): CompareDetailSearch {
  if (!search || typeof search !== "object" || Array.isArray(search)) {
    return {};
  }
  const rawPlan = readSafeOwnProp(search, "plan");
  const rawSrc = readSafeOwnProp(search, "src");
  const cleanSubset: Record<string, unknown> = {};
  if (isCleanTokenString(rawPlan)) {
    const lowerPlan = rawPlan.toLowerCase();
    if (isPlanId(lowerPlan)) {
      cleanSubset.plan = lowerPlan;
    }
  }
  if (isCleanTokenString(rawSrc)) {
    const lowerSrc = rawSrc.toLowerCase();
    if (isPlanAttributionSource(lowerSrc)) {
      cleanSubset.src = lowerSrc;
    }
  }
  const base = validateStrictPlanSearch(cleanSubset);
  const seats = normalizeCompareDetailSeatsQuery(readSafeOwnProp(search, "seats"));
  return {
    ...base,
    ...(seats !== null ? { seats } : {}),
  };
}

/**
 * Prototype-safe builder for `/compare/*` TanStack Router search objects containing only
 * closed-allowlist `plan`, `src`, and tier-aligned bounded integer `seats` (`1..500`).
 */
export function buildCompareDetailSearch(
  opts?: {
    readonly plan?: PlanId | null;
    readonly src?: PlanAttributionSource | null;
    readonly seats?: unknown;
  } | null,
): CompareDetailSearch {
  if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
    return {};
  }
  const rawPlan = readSafeOwnProp(opts, "plan");
  const rawSrc = readSafeOwnProp(opts, "src");
  const plan = isPlanId(rawPlan) ? rawPlan : null;
  const src = normalizePlanAttributionSource(rawSrc);
  const validatedSeats = normalizeCompareDetailSeatsQuery(readSafeOwnProp(opts, "seats"));
  const alignedSeats = alignCompareSeatsWithPlan(validatedSeats, plan);
  const base = buildMarketingSearch(plan, src);
  return {
    ...base,
    ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
  };
}

/**
 * Pure canonical share-URL builder for `/compare/<slug>#compare-brief` across all 8 agency
 * buyer guides.
 *
 * Always validates `slug` against the closed 8-guide allowlist BEFORE constructing the static
 * `https://mc.hustlelaunch.com/compare/<slug>#compare-brief` origin+path (never dynamic host
 * reflection, never raw path interpolation), emits ONLY canonical allowlisted `plan`,
 * tier-aligned bounded integer `seats` (`1..500`, preserving `>100` on Enterprise), and
 * optional canonical allowlisted `src` — ZERO PII or free-form strings — with no dangling `?`.
 */
export function buildCompareGuideShareUrl(
  opts?: {
    readonly slug?: unknown;
    readonly plan?: unknown;
    readonly seats?: unknown;
    readonly src?: PlanAttributionSource | null;
  } | null,
): string {
  const safeSlug = normalizeCompareGuideSlug(readSafeOwnProp(opts, "slug"));
  const baseUrl = `${COMPARE_GUIDE_ORIGIN}${COMPARE_SPECS[safeSlug].path}`;
  if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
    return `${baseUrl}#${COMPARE_BRIEF_HASH}`;
  }

  const rawPlan = readSafeOwnProp(opts, "plan");
  const plan = isPlanId(rawPlan) ? rawPlan : null;
  const validatedSeats = normalizeCompareDetailSeatsQuery(readSafeOwnProp(opts, "seats"));
  const alignedSeats = alignCompareSeatsWithPlan(validatedSeats, plan);
  const rawSrc = readSafeOwnProp(opts, "src");
  const src = isPlanAttributionSource(rawSrc) ? rawSrc : null;

  const params = new URLSearchParams();
  if (plan !== null) {
    params.set("plan", plan);
  }
  if (alignedSeats !== null) {
    params.set("seats", String(alignedSeats));
  }
  if (src !== null) {
    params.set("src", src);
  }
  const qs = params.toString();
  return qs ? `${baseUrl}?${qs}#${COMPARE_BRIEF_HASH}` : `${baseUrl}#${COMPARE_BRIEF_HASH}`;
}

export type CompareDetailBridgeSearchInput =
  | {
      readonly slug?: unknown;
      readonly planId?: unknown;
      readonly src?: unknown;
      readonly seats?: unknown;
      readonly categoryId?: unknown;
    }
  | null
  | undefined;

export type CompareDetailBridgeSearches = {
  readonly slug: CompareSlug;
  readonly effectivePlan: PlanId | null;
  readonly src: PlanAttributionSource | null;
  readonly forwardedSeats: number | null;
  readonly stackTools: ReadonlyArray<StackCategoryId>;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly migrationBridgeSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly pricingEstimatorSearch: PricingSearch;
  readonly compareRoiSearch: CompareHubSearch;
  readonly categoryHubSearch: CompareHubSearch;
  readonly forAgenciesTimelineSearch: ForAgenciesSearch;
  readonly forAgenciesStackSearch: ForAgenciesSearch;
  readonly docsChecklistSearch: DocsSearch;
  readonly securityInspectorSearch: SecuritySearch;
  readonly portalUseCaseSearch: { plan?: PlanId; src?: PlanAttributionSource; seats?: number };
  readonly siblingCompareSearch: CompareDetailSearch;
};

/**
 * Pure, prototype-safe outbound bridge search builder for `CompareDetailView` across all 8
 * `/compare/*` agency buyer guides.
 *
 * - Keeps `ctaSearch` (`/sign-up`, `/select-agency`, `/app/settings`) and `migrationBridgeSearch`
 *   (`/docs#cli-builder`) strictly seats-free.
 * - Preserves plan-free `{ src }` defaults when neither `planId` nor `seats` is provided.
 * - Derives `effectivePlan` from `seats` when `planId` is omitted, and aligns mismatched `seats`
 *   to `initialStaffSeatsForPlan(effectivePlan)` (preserving `>100` on Enterprise) so no outbound
 *   link ever contradicts the selected tier.
 * - Attaches each guide's canonical closed-allowlist `StackCategoryId[]` `tools` onto
 *   `forAgenciesStackSearch` (`/for-agencies?seats=...&tools=...#stack-consolidation`).
 * - Uses type-only `DocsSearch` and `SecuritySearch` to avoid bundling CLI/SSRF modules into
 *   `/compare/*` routes.
 */
export function buildCompareDetailBridgeSearches(
  input?: CompareDetailBridgeSearchInput | unknown,
): CompareDetailBridgeSearches {
  const slug = normalizeCompareGuideSlug(readSafeOwnProp(input, "slug"));
  const rawPlan = readSafeOwnProp(input, "planId");
  const normalizedPlan: PlanId | null =
    isCleanTokenString(rawPlan) && isPlanId(rawPlan.toLowerCase())
      ? (rawPlan.toLowerCase() as PlanId)
      : null;
  const src = normalizePlanAttributionSource(readSafeOwnProp(input, "src"));
  const validatedSeats = normalizeCompareDetailSeatsQuery(readSafeOwnProp(input, "seats"));
  const effectivePlan: PlanId | null =
    normalizedPlan ?? (validatedSeats !== null ? recommendAgencyPlan(validatedSeats).planId : null);
  const forwardedSeats = alignCompareSeatsWithPlan(validatedSeats, effectivePlan);
  const rawCategory = readSafeOwnProp(input, "categoryId");
  const stackTools = getCompareGuideStackTools(slug);
  const serializedTools = serializeStackToolsQuery(stackTools);

  const ctaSearch = buildMarketingSearch(effectivePlan, src);
  const migrationBridgeSearch = buildMarketingSearch(effectivePlan, src);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const compareRoiSearch = buildCompareHubSearch(
    effectivePlan,
    src,
    null,
    forwardedSeats !== null ? { seats: forwardedSeats } : undefined,
  );
  const categoryHubSearch = buildCompareHubSearch(
    effectivePlan,
    src,
    (typeof rawCategory === "string" ? rawCategory : null) as CompareFilterId | null,
    forwardedSeats !== null ? { seats: forwardedSeats } : undefined,
  );
  const forAgenciesTimelineSearch = buildForAgenciesSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });
  const forAgenciesStackSearch = buildForAgenciesSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
    ...(serializedTools !== null ? { tools: serializedTools } : {}),
  });
  const docsChecklistSearch: DocsSearch = {
    ...ctaSearch,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  };
  const securityInspectorSearch: SecuritySearch = {
    ...ctaSearch,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  };
  const portalUseCaseSearch = {
    ...ctaSearch,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  };
  const siblingCompareSearch = buildCompareDetailSearch({
    plan: effectivePlan,
    src,
    ...(forwardedSeats !== null ? { seats: forwardedSeats } : {}),
  });

  return {
    slug,
    effectivePlan,
    src,
    forwardedSeats,
    stackTools,
    ctaSearch,
    migrationBridgeSearch,
    pricingEstimatorSearch,
    compareRoiSearch,
    categoryHubSearch,
    forAgenciesTimelineSearch,
    forAgenciesStackSearch,
    docsChecklistSearch,
    securityInspectorSearch,
    portalUseCaseSearch,
    siblingCompareSearch,
  };
}

/**
 * Hardened Markdown text sanitizer:
 * 1. Normalizes whitespace and strips ASCII control chars, Unicode line separators, BOM, and bidi
 *    override chars FIRST so invisible control sequences cannot smuggle tokens past downstream rules.
 * 2. Normalizes canonical comparison arrows (`->`), known HTML tags, and `<N`/`>N` thresholds.
 * 3. Neutralizes any remaining `<`/`>` and breaks `[text](url)` Markdown link injection.
 */
export function sanitizeCompareGuideMarkdownText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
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

/**
 * Pure, deterministic, zero-PII partner-ready Markdown comparison brief generator for all 8
 * `/compare/*` agency buyer guides.
 *
 * Accepts untrusted/partial input safely: validates `slug`, `planId`, and optional `seats`
 * fail-closed against closed allowlists, ignores forged derived fields or throwing getters,
 * appends a canonical reopen link carrying strictly closed-allowlist `plan` and optional
 * tier-aligned `seats` (unconditionally omitting `src`), and emits strictly verified comparison
 * rows, honest fit boundaries, migration steps, and live `PLANS`.
 */
export function formatCompareGuideMarkdown(input?: CompareGuideExportInput | unknown): string {
  const rawSlug = typeof input === "string" ? input : readSafeOwnProp(input, "slug");
  const rawPlanId = typeof input === "string" ? undefined : readSafeOwnProp(input, "planId");
  const rawSeats = typeof input === "string" ? undefined : readSafeOwnProp(input, "seats");

  const slug = normalizeCompareGuideSlug(rawSlug);
  const validatedSeats = normalizeCompareDetailSeatsQuery(rawSeats);
  const explicitPlan: PlanId | null =
    typeof rawPlanId === "string" && !CONTROL_OR_BIDI_RE.test(rawPlanId)
      ? (() => {
          const normalized = rawPlanId.trim().toLowerCase();
          return isPlanId(normalized) ? normalized : null;
        })()
      : null;
  const planId: PlanId =
    explicitPlan ??
    (validatedSeats !== null
      ? recommendAgencyPlan(validatedSeats).planId
      : DEFAULT_COMPARE_GUIDE_PLAN_ID);
  const alignedSeats = alignCompareSeatsWithPlan(validatedSeats, planId);
  const reopenUrl = buildCompareGuideShareUrl({
    slug,
    plan: planId,
    ...(alignedSeats !== null ? { seats: alignedSeats } : {}),
  });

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
    `- Reopen this comparison brief: ${reopenUrl}`,
    `- Full comparison guide: ${COMPARE_GUIDE_ORIGIN}${spec.path}`,
    "- Benchmark your real monthly invoices: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- First-week self-paced rollout timeline: https://mc.hustlelaunch.com/for-agencies#onboarding-timeline",
    `- Related workflow deep dive (${sanitizeCompareGuideMarkdownText(relatedUseCase.breadcrumbLabel)}): ${COMPARE_GUIDE_ORIGIN}${relatedUseCase.path}`,
    "- Flat pricing & Agency Seat Estimator: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );

  return lines.join("\n");
}
