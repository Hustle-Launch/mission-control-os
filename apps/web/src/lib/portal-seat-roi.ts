/**
 * Pure client-side logic for the Homepage Client Portal Seat-Isolation & ROI Explainer Card
 * (`#portal-seat-roi` on `/`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Strictly driven by `apps/web/convex/lib/plans.ts` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats)
 *   and `apps/web/src/lib/plan-estimator.ts` with zero invented competitor pricing and prototype-safe
 *   closed preset allowlists.
 */

import {
  isPlanId,
  PLAN_ORDER,
  PLANS,
  type PlanCatalogEntry,
  type PlanId,
} from "../../convex/lib/plans";
import { buildCompareHubSearch, type CompareHubSearch } from "./compare-switcher";
import type { DocsSearch } from "./mc-agent-cli-builder";
import {
  buildPricingHubSearch,
  ESTIMATOR_SALES_EMAIL,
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
import { buildUseCaseDetailSearch, type UseCaseDetailSearch } from "./portal-crawl-preview";
import type { SecuritySearch } from "./security-inspector";
import { buildForAgenciesSearch, type ForAgenciesSearch } from "./stack-consolidation";

export const PORTAL_SEAT_ROI_SHARE_BASE_URL = "https://mc.hustlelaunch.com/" as const;
export const PORTAL_SEAT_ROI_HASH = "portal-seat-roi" as const;

export const PORTAL_ROI_PRESET_IDS = ["boutique", "growing", "scale"] as const;

export type PortalRoiPresetId = (typeof PORTAL_ROI_PRESET_IDS)[number];

export const DEFAULT_PORTAL_ROI_PRESET_ID: PortalRoiPresetId = "growing";

export const MIN_PORTAL_STAKEHOLDERS = 1;
export const MAX_PORTAL_STAKEHOLDERS = 500;
export const PORTAL_STAKEHOLDER_QUICK_COUNTS = [10, 35, 120, 250] as const;

export type HomepageSearch = {
  plan?: PlanId;
  src?: PlanAttributionSource;
  seats?: number;
  clients?: number;
};

const PORTAL_ROI_PRESET_SET: ReadonlySet<string> = new Set(PORTAL_ROI_PRESET_IDS);
const STRICT_DECIMAL_RE = /^[+-]?\d+(?:\.\d+)?$/;
const CONTROL_OR_BIDI_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const WHITESPACE_RE = /\s/;

export type PortalRoiPresetSpec = {
  readonly id: PortalRoiPresetId;
  readonly label: string;
  readonly subtitle: string;
  readonly agencyProfile: string;
  readonly staffSeats: number;
  readonly clientStakeholders: number;
};

export const PORTAL_ROI_PRESETS: ReadonlyArray<PortalRoiPresetSpec> = [
  {
    id: "boutique",
    label: "Boutique",
    subtitle: "3 staff · 10 default clients",
    agencyProfile: "Founder-led or boutique local SEO shop",
    staffSeats: 3,
    clientStakeholders: 10,
  },
  {
    id: "growing",
    label: "Growing",
    subtitle: "10 staff · 35 default clients",
    agencyProfile: "Multi-client SEO, CRM & reporting team",
    staffSeats: 10,
    clientStakeholders: 35,
  },
  {
    id: "scale",
    label: "Scale",
    subtitle: "30 staff · 120 default clients",
    agencyProfile: "Multi-location delivery & account org",
    staffSeats: 30,
    clientStakeholders: 120,
  },
] as const;

const PLAN_TO_PORTAL_PRESET: Readonly<Record<PlanId, PortalRoiPresetId>> = {
  starter: "boutique",
  pro: "growing",
  enterprise: "scale",
};

export type PortalSeatRoiEvaluation = {
  readonly preset: PortalRoiPresetSpec;
  readonly planId: PlanId;
  readonly plan: PlanCatalogEntry;
  readonly monthlyPrice: number;
  readonly staffSeats: number;
  readonly includedStaffSeats: number;
  readonly headroomSeats: number;
  readonly exceedsEnterpriseSeats: boolean;
  readonly extraSeatsNeeded: number;
  readonly clientStakeholders: number;
  readonly clientPortalExtraUsd: 0;
  readonly perPageCrawlFeeUsd: 0;
  readonly totalPeopleCovered: number;
  readonly staffSharePercent: number;
  readonly portalSharePercent: number;
};

/** Prototype-safe membership check against the closed homepage preset allowlist. */
export function isPortalRoiPresetId(value: unknown): value is PortalRoiPresetId {
  return typeof value === "string" && PORTAL_ROI_PRESET_SET.has(value);
}

/** Normalize an arbitrary preset input fail-closed to an allowlisted preset ID. */
export function normalizePortalRoiPresetId(raw: unknown): PortalRoiPresetId {
  if (typeof raw === "string" && !CONTROL_OR_BIDI_RE.test(raw)) {
    const normalized = raw.trim().toLowerCase();
    if (isPortalRoiPresetId(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_PORTAL_ROI_PRESET_ID;
}

/** Map a canonical `PLANS` tier ID fail-closed to its matching homepage agency preset. */
export function resolvePortalPresetForPlanId(rawPlanId: unknown): PortalRoiPresetId {
  if (typeof rawPlanId === "string" && !CONTROL_OR_BIDI_RE.test(rawPlanId)) {
    const normalizedPlan = rawPlanId.trim().toLowerCase();
    if (isPlanId(normalizedPlan)) {
      return PLAN_TO_PORTAL_PRESET[normalizedPlan];
    }
  }
  return DEFAULT_PORTAL_ROI_PRESET_ID;
}

/** Strictly validate a `/?seats=` query value inside `[MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT]` (`1..500`). */
export function normalizePortalSeatRoiSeatsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_STAFF_SEATS, MAX_STAFF_SEATS_INPUT);
}

/** Strictly validate a `/?clients=` query value inside `[MIN_PORTAL_STAKEHOLDERS, MAX_PORTAL_STAKEHOLDERS]` (`1..500`). */
export function normalizePortalSeatRoiClientsQuery(raw: unknown): number | null {
  return parseStrictBoundedInt(raw, MIN_PORTAL_STAKEHOLDERS, MAX_PORTAL_STAKEHOLDERS);
}

function isCleanTokenString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !WHITESPACE_RE.test(value) &&
    !CONTROL_OR_BIDI_RE.test(value)
  );
}

/**
 * Prototype-safe, fail-closed TanStack Router `validateSearch` validator for `/`.
 * Accepts strictly closed-allowlist `plan` (`starter | pro | enterprise`), `src` (allowlisted
 * attribution source), bounded canonical integer `seats` (`1..500`), and bounded canonical
 * integer `clients` (`1..500`) ONLY — dropping legacy `from`, unknown keys, whitespace-padded
 * or empty strings, control/bidi/BOM chars, floats, negatives, `-0`, leading zeros, scientific
 * notation, out-of-range ints, arrays, arbitrary URLs/emails/PII, throwing getters, and
 * prototype-mutating payloads fail-closed.
 */
export function validateHomepageSearch(search: Record<string, unknown>): HomepageSearch {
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
  const seats = normalizePortalSeatRoiSeatsQuery(readSafeOwnProp(search, "seats"));
  const clients = normalizePortalSeatRoiClientsQuery(readSafeOwnProp(search, "clients"));
  return {
    ...base,
    ...(seats !== null ? { seats } : {}),
    ...(clients !== null ? { clients } : {}),
  };
}

/**
 * Pure canonical share-URL builder for `/#portal-seat-roi`.
 * Always anchors strictly to `https://mc.hustlelaunch.com/#portal-seat-roi` (never dynamic host
 * reflection), emits ONLY strictly validated bounded integer `seats` (`1..500`), bounded integer
 * `clients` (`1..500`), and optional canonical allowlisted `src` — ZERO PII or free-form strings —
 * with no dangling `?`.
 */
export function buildPortalSeatRoiShareUrl(
  opts?: {
    readonly seats?: unknown;
    readonly clients?: unknown;
    readonly src?: PlanAttributionSource | null;
  } | null,
): string {
  if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
    return `${PORTAL_SEAT_ROI_SHARE_BASE_URL}#${PORTAL_SEAT_ROI_HASH}`;
  }
  const seats = normalizePortalSeatRoiSeatsQuery(readSafeOwnProp(opts, "seats"));
  const clients = normalizePortalSeatRoiClientsQuery(readSafeOwnProp(opts, "clients"));
  const rawSrc = readSafeOwnProp(opts, "src");
  const src = isPlanAttributionSource(rawSrc) ? rawSrc : null;

  const params = new URLSearchParams();
  if (seats !== null) {
    params.set("seats", String(seats));
  }
  if (clients !== null) {
    params.set("clients", String(clients));
  }
  if (src !== null) {
    params.set("src", src);
  }
  const qs = params.toString();
  return qs
    ? `${PORTAL_SEAT_ROI_SHARE_BASE_URL}?${qs}#${PORTAL_SEAT_ROI_HASH}`
    : `${PORTAL_SEAT_ROI_SHARE_BASE_URL}#${PORTAL_SEAT_ROI_HASH}`;
}

export type PortalSeatRoiBridgeSearchInput =
  | {
      readonly staffSeats?: unknown;
      readonly planId?: unknown;
      readonly src?: unknown;
    }
  | null
  | undefined;

export type PortalSeatRoiBridgeSearches = {
  readonly planId: PlanId;
  readonly staffSeats: number;
  readonly src: PlanAttributionSource | null;
  readonly ctaSearch: { plan?: PlanId; src?: PlanAttributionSource };
  readonly pricingEstimatorSearch: PricingSearch;
  readonly forAgenciesTimelineSearch: ForAgenciesSearch;
  readonly compareRoiSearch: CompareHubSearch;
  readonly portalPreviewSearch: UseCaseDetailSearch;
  readonly docsChecklistSearch: DocsSearch;
  readonly securityInspectorSearch: SecuritySearch;
};

/**
 * Pure, prototype-safe outbound bridge search builder for `/` `#portal-seat-roi`.
 * - Keeps `ctaSearch` (`/sign-up`, `/select-agency`, `/app/settings`) strictly seats-free and
 *   clients-free.
 * - Forwards ONLY bounded staff `seats` (never `clients` or PII) alongside authoritative `plan`
 *   and allowlisted `src` into `/pricing#plan-estimator`, `/for-agencies#onboarding-timeline`,
 *   `/compare#roi-worksheet`, `/use-cases/agency-client-portal#portal-preview`,
 *   `/docs#migration-checklist`, and `/security#security-inspector`.
 * - Uses type-only `DocsSearch` and `SecuritySearch` to keep `/` bundle DAG minimal.
 */
export function buildPortalSeatRoiBridgeSearches(
  input?: PortalSeatRoiBridgeSearchInput | unknown,
): PortalSeatRoiBridgeSearches {
  const validatedSeats = normalizePortalSeatRoiSeatsQuery(readSafeOwnProp(input, "staffSeats"));
  const rawPlan = readSafeOwnProp(input, "planId");
  const normalizedPlan: PlanId | null =
    isCleanTokenString(rawPlan) && isPlanId(rawPlan.toLowerCase())
      ? (rawPlan.toLowerCase() as PlanId)
      : null;
  const src = normalizePlanAttributionSource(readSafeOwnProp(input, "src"));

  let staffSeats: number;
  let planId: PlanId;
  if (validatedSeats !== null) {
    staffSeats = validatedSeats;
    planId = recommendAgencyPlan(staffSeats).planId;
  } else {
    const presetId = normalizedPlan
      ? resolvePortalPresetForPlanId(normalizedPlan)
      : DEFAULT_PORTAL_ROI_PRESET_ID;
    const preset = PORTAL_ROI_PRESETS.find((item) => item.id === presetId)!;
    staffSeats = preset.staffSeats;
    planId = recommendAgencyPlan(staffSeats).planId;
  }

  const ctaSearch = buildMarketingSearch(planId, src);
  const pricingEstimatorSearch = buildPricingHubSearch({
    plan: planId,
    src,
    seats: staffSeats,
  });
  const forAgenciesTimelineSearch = buildForAgenciesSearch({
    plan: planId,
    src,
    seats: staffSeats,
  });
  const compareRoiSearch = buildCompareHubSearch(planId, src, null, {
    seats: staffSeats,
  });
  const portalPreviewSearch = buildUseCaseDetailSearch({
    plan: planId,
    src,
    seats: staffSeats,
  });
  const docsChecklistSearch: DocsSearch = {
    ...ctaSearch,
    seats: staffSeats,
  };
  const securityInspectorSearch: SecuritySearch = {
    ...ctaSearch,
    seats: staffSeats,
  };

  return {
    planId,
    staffSeats,
    src,
    ctaSearch,
    pricingEstimatorSearch,
    forAgenciesTimelineSearch,
    compareRoiSearch,
    portalPreviewSearch,
    docsChecklistSearch,
    securityInspectorSearch,
  };
}

/**
 * Clamp an external `/portal` stakeholder count into `[1, 500]` fail-closed.
 * Rejects booleans, symbols, objects, hex/scientific strings, trailing junk, `NaN`, and `Infinity`.
 */
export function clampPortalClientStakeholders(raw: unknown, fallback = 35): number {
  const safeFallback =
    typeof fallback === "number" && Number.isFinite(fallback)
      ? Math.min(MAX_PORTAL_STAKEHOLDERS, Math.max(MIN_PORTAL_STAKEHOLDERS, Math.round(fallback)))
      : 35;

  let parsed: number | null = null;
  if (typeof raw === "number") {
    if (Number.isFinite(raw)) {
      parsed = raw === 0 ? 0 : raw;
    }
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (STRICT_DECIMAL_RE.test(trimmed)) {
      const candidate = Number(trimmed);
      if (Number.isFinite(candidate)) {
        parsed = candidate === 0 ? 0 : candidate;
      }
    }
  }

  if (parsed === null) {
    return safeFallback;
  }
  return Math.min(MAX_PORTAL_STAKEHOLDERS, Math.max(MIN_PORTAL_STAKEHOLDERS, Math.round(parsed)));
}

/**
 * Evaluate a specific bounded staff seat count (`1..500`) and external `/portal` stakeholder
 * count (`1..500`) against canonical `PLANS` tiers, mapping cleanly to the authoritative tier
 * preset while preserving exact staff seats (including `>100` custom Enterprise volume).
 */
export function evaluatePortalSeatRoiScenario(
  rawStaffSeats: unknown,
  rawClientStakeholders?: unknown,
): PortalSeatRoiEvaluation {
  const validatedSeats = normalizePortalSeatRoiSeatsQuery(rawStaffSeats);
  if (validatedSeats === null) {
    return evaluatePortalSeatRoiPreset(DEFAULT_PORTAL_ROI_PRESET_ID, rawClientStakeholders);
  }
  const baseRec = recommendAgencyPlan(validatedSeats);
  const presetId = resolvePortalPresetForPlanId(baseRec.planId);
  const preset = PORTAL_ROI_PRESETS.find((item) => item.id === presetId)!;
  const safeStakeholders =
    rawClientStakeholders === undefined
      ? preset.clientStakeholders
      : clampPortalClientStakeholders(rawClientStakeholders, preset.clientStakeholders);
  const rec = recommendAgencyPlan(validatedSeats, safeStakeholders);
  const totalPeopleCovered = rec.totalPeopleCovered;
  const portalSharePercent = Math.round((rec.clientPortalUsers / totalPeopleCovered) * 100);
  const staffSharePercent = 100 - portalSharePercent;

  return {
    preset,
    planId: rec.planId,
    plan: rec.plan,
    monthlyPrice: rec.monthlyPrice,
    staffSeats: rec.staffSeats,
    includedStaffSeats: rec.includedStaffSeats,
    headroomSeats: rec.headroomSeats,
    exceedsEnterpriseSeats: rec.exceedsEnterpriseSeats,
    extraSeatsNeeded: rec.extraSeatsNeeded,
    clientStakeholders: rec.clientPortalUsers,
    clientPortalExtraUsd: 0,
    perPageCrawlFeeUsd: 0,
    totalPeopleCovered,
    staffSharePercent,
    portalSharePercent,
  };
}

/**
 * Evaluate a closed-allowlist illustrative agency preset (with optional clamped interactive
 * client-portal stakeholder count and optional exact staff-seat override) against canonical
 * `PLANS` tiers. External `/portal` stakeholders stay outside Clerk staff seats at `$0` extra
 * and local `mc-agent` crawls stay at `$0` per page across every tier.
 */
export function evaluatePortalSeatRoiPreset(
  rawPresetId: unknown,
  rawClientStakeholders?: unknown,
  rawStaffSeatsOverride?: unknown,
): PortalSeatRoiEvaluation {
  const validatedOverride = normalizePortalSeatRoiSeatsQuery(rawStaffSeatsOverride);
  if (validatedOverride !== null) {
    return evaluatePortalSeatRoiScenario(validatedOverride, rawClientStakeholders);
  }
  const safeId = normalizePortalRoiPresetId(rawPresetId);
  const preset = PORTAL_ROI_PRESETS.find((item) => item.id === safeId)!;
  const safeStakeholders =
    rawClientStakeholders === undefined
      ? preset.clientStakeholders
      : clampPortalClientStakeholders(rawClientStakeholders, preset.clientStakeholders);
  const rec = recommendAgencyPlan(preset.staffSeats, safeStakeholders);
  const totalPeopleCovered = rec.totalPeopleCovered;
  const portalSharePercent = Math.round((rec.clientPortalUsers / totalPeopleCovered) * 100);
  const staffSharePercent = 100 - portalSharePercent;

  return {
    preset,
    planId: rec.planId,
    plan: rec.plan,
    monthlyPrice: rec.monthlyPrice,
    staffSeats: rec.staffSeats,
    includedStaffSeats: rec.includedStaffSeats,
    headroomSeats: rec.headroomSeats,
    exceedsEnterpriseSeats: rec.exceedsEnterpriseSeats,
    extraSeatsNeeded: rec.extraSeatsNeeded,
    clientStakeholders: rec.clientPortalUsers,
    clientPortalExtraUsd: 0,
    perPageCrawlFeeUsd: 0,
    totalPeopleCovered,
    staffSharePercent,
    portalSharePercent,
  };
}

export const PORTAL_ROI_EVALUATIONS: ReadonlyArray<PortalSeatRoiEvaluation> =
  PORTAL_ROI_PRESETS.map((preset) => evaluatePortalSeatRoiPreset(preset.id));

/**
 * Hardened Markdown text sanitizer: strips ASCII/C1 control chars, Unicode line separators,
 * BOM, and bidi overrides FIRST before normalizing arrows, angle brackets, and Markdown link patterns.
 */
export function sanitizePortalSeatRoiMarkdownText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replaceAll("->", "→")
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

export type PortalSeatRoiMarkdownInput =
  | PortalRoiPresetId
  | PlanId
  | PortalSeatRoiEvaluation
  | {
      readonly presetId?: PortalRoiPresetId | unknown;
      readonly planId?: PlanId | unknown;
      readonly staffSeats?: number | unknown;
      readonly clientStakeholders?: number | unknown;
    }
  | null
  | undefined;

/**
 * Pure, deterministic, zero-PII partner-ready Markdown seat-isolation brief generator for
 * `#portal-seat-roi` on `/`.
 *
 * Re-validates sizing inputs fail-closed with strict truth-in-pricing precedence
 * (`staffSeats` `1..500` > `presetId` > `planId` > `"growing"`), discarding forged derived
 * fields or throwing getters, handling `>100` Enterprise custom volume honestly, and appending
 * a canonical reopen link carrying strictly closed-allowlist integer `seats` and `clients`
 * (unconditionally omitting `src`).
 */
export function formatPortalSeatRoiMarkdown(
  input?: PortalSeatRoiMarkdownInput | unknown,
): string {
  let safePresetId: PortalRoiPresetId = DEFAULT_PORTAL_ROI_PRESET_ID;
  let safeStaffSeats: number | null = null;
  let rawStakeholders: unknown = undefined;

  if (typeof input === "string" && !CONTROL_OR_BIDI_RE.test(input)) {
    const normalized = input.trim().toLowerCase();
    if (isPortalRoiPresetId(normalized)) {
      safePresetId = normalized;
    } else if (isPlanId(normalized)) {
      safePresetId = resolvePortalPresetForPlanId(normalized);
    }
  } else if (input !== null && typeof input === "object" && !Array.isArray(input)) {
    const rawStaffSeats = readSafeOwnProp(input, "staffSeats");
    const rawPresetId = readSafeOwnProp(input, "presetId");
    const rawPlanId = readSafeOwnProp(input, "planId");
    const rawNestedPreset = readSafeOwnProp(input, "preset");
    const rawNestedPresetId = readSafeOwnProp(rawNestedPreset, "id");

    safeStaffSeats = normalizePortalSeatRoiSeatsQuery(rawStaffSeats);
    if (safeStaffSeats === null) {
      if (rawPresetId !== undefined) {
        safePresetId = normalizePortalRoiPresetId(rawPresetId);
      } else if (rawNestedPresetId !== undefined) {
        safePresetId = normalizePortalRoiPresetId(rawNestedPresetId);
      } else if (rawPlanId !== undefined) {
        safePresetId = resolvePortalPresetForPlanId(rawPlanId);
      }
    }
    rawStakeholders = readSafeOwnProp(input, "clientStakeholders");
  }

  const evaluation =
    safeStaffSeats !== null
      ? evaluatePortalSeatRoiScenario(safeStaffSeats, rawStakeholders)
      : evaluatePortalSeatRoiPreset(safePresetId, rawStakeholders);
  const extraWord = evaluation.extraSeatsNeeded === 1 ? "seat" : "seats";
  const headroomNote = evaluation.exceedsEnterpriseSeats
    ? `+${evaluation.extraSeatsNeeded} extra ${extraWord} above ${evaluation.includedStaffSeats}-seat Enterprise base via ${ESTIMATOR_SALES_EMAIL}`
    : evaluation.headroomSeats > 0
      ? `${evaluation.headroomSeats} staff seats of headroom`
      : `at full ${evaluation.includedStaffSeats}-seat tier cap`;
  const tierLine = evaluation.exceedsEnterpriseSeats
    ? `- Matching flat monthly tier: ${sanitizePortalSeatRoiMarkdownText(evaluation.plan.label)} ($${evaluation.monthlyPrice}/mo base for up to ${evaluation.includedStaffSeats} Clerk-synced agency staff seats) + custom seat volume (+${evaluation.extraSeatsNeeded} extra ${extraWord} via ${ESTIMATOR_SALES_EMAIL})`
    : `- Matching flat monthly tier: ${sanitizePortalSeatRoiMarkdownText(evaluation.plan.label)} — $${evaluation.monthlyPrice}/mo (up to ${evaluation.includedStaffSeats} Clerk-synced agency staff seats)`;
  const stakeholderNoun =
    evaluation.clientStakeholders === 1 ? "external stakeholder" : "external stakeholders";
  const reopenUrl = buildPortalSeatRoiShareUrl({
    seats: evaluation.staffSeats,
    clients: evaluation.clientStakeholders,
  });

  const lines: string[] = [
    `## Mission Control OS — Client Portal Seat-Isolation & ROI Brief (${sanitizePortalSeatRoiMarkdownText(evaluation.plan.label)})`,
    "",
    "> Generated client-side from the Mission Control OS Client Portal Seat-Isolation calculator (zero PII, zero outbound network requests, zero invented competitor dollar figures, zero fabricated ROI percentages — grounded strictly in live flat-tier PLANS).",
    "",
    "### Modeled Agency Sizing & Seat-Isolation Economics",
    `- Selected agency preset: ${sanitizePortalSeatRoiMarkdownText(evaluation.preset.label)} (${sanitizePortalSeatRoiMarkdownText(evaluation.preset.agencyProfile)})`,
    tierLine,
    `- Internal Clerk staff seats modeled: ${evaluation.staffSeats} of ${evaluation.includedStaffSeats} cap (${headroomNote})`,
    `- External Client Portal logins (/portal): ${evaluation.clientStakeholders} ${stakeholderNoun} at $0/mo extra — 0 paid Clerk staff seats consumed (Admin-managed Convex email grants)`,
    `- Seat-isolation split: ${evaluation.totalPeopleCovered} total people covered (${evaluation.portalSharePercent}% outside paid staff seats · ${evaluation.staffSharePercent}% internal Clerk staff)`,
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per page on agency hardware (Playwright CWV sampling with automatic HTTP fallback; raw HTML stays local).",
    "- Isolation boundary: Clients see only explicitly shared audit findings, broken-link & missing-alt health trends, workspace contacts, and CSV exports — never internal Agency CRM deals or other client workspaces.",
    "",
    "### Published Mission Control OS Flat Monthly Plans",
  ];

  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    lines.push(
      `- ${sanitizePortalSeatRoiMarkdownText(plan.label)}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats (${sanitizePortalSeatRoiMarkdownText(plan.summary)})`,
    );
  }

  lines.push(
    `- Reopen this seat-isolation brief: ${reopenUrl}`,
    "- Interactive seat-isolation explainer: https://mc.hustlelaunch.com/#portal-seat-roi",
    "- Inspect the isolated /portal preview: https://mc.hustlelaunch.com/use-cases/agency-client-portal#portal-preview",
    "- Benchmark your real monthly tool invoices: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- Flat pricing & Agency Seat Estimator: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );

  return lines.join("\n");
}
