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
  normalizePlanIntent,
  PLAN_ORDER,
  PLANS,
  type PlanCatalogEntry,
  type PlanId,
} from "../../convex/lib/plans";
import { ESTIMATOR_SALES_EMAIL, recommendAgencyPlan } from "./plan-estimator";

export const PORTAL_ROI_PRESET_IDS = ["boutique", "growing", "scale"] as const;

export type PortalRoiPresetId = (typeof PORTAL_ROI_PRESET_IDS)[number];

export const DEFAULT_PORTAL_ROI_PRESET_ID: PortalRoiPresetId = "growing";

export const MIN_PORTAL_STAKEHOLDERS = 1;
export const MAX_PORTAL_STAKEHOLDERS = 500;
export const PORTAL_STAKEHOLDER_QUICK_COUNTS = [10, 35, 120, 250] as const;

const PORTAL_ROI_PRESET_SET: ReadonlySet<string> = new Set(PORTAL_ROI_PRESET_IDS);
const STRICT_DECIMAL_RE = /^[+-]?\d+(?:\.\d+)?$/;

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
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (isPortalRoiPresetId(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_PORTAL_ROI_PRESET_ID;
}

/** Map a canonical `PLANS` tier ID fail-closed to its matching homepage agency preset. */
export function resolvePortalPresetForPlanId(rawPlanId: unknown): PortalRoiPresetId {
  const normalizedPlan = normalizePlanIntent(rawPlanId);
  return normalizedPlan ? PLAN_TO_PORTAL_PRESET[normalizedPlan] : DEFAULT_PORTAL_ROI_PRESET_ID;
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
 * Evaluate a closed-allowlist illustrative agency preset (with an optional clamped interactive
 * client-portal stakeholder count) against canonical `PLANS` tiers.
 * External `/portal` stakeholders stay outside Clerk staff seats at `$0` extra and local
 * `mc-agent` crawls stay at `$0` per page across every tier.
 */
export function evaluatePortalSeatRoiPreset(
  rawPresetId: unknown,
  rawClientStakeholders?: unknown,
): PortalSeatRoiEvaluation {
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
 * Hardened Markdown text sanitizer: strips ASCII control chars, Unicode line separators,
 * and bidi overrides FIRST before normalizing arrows, angle brackets, and Markdown link patterns.
 */
export function sanitizePortalSeatRoiMarkdownText(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "")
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
      readonly clientStakeholders?: number | unknown;
    }
  | null
  | undefined;

/**
 * Pure, deterministic, zero-PII partner-ready Markdown seat-isolation brief generator for
 * `#portal-seat-roi` on `/`.
 *
 * Re-validates preset/tier and interactive client-portal stakeholder count fail-closed via
 * `evaluatePortalSeatRoiPreset` (preserving truth-in-pricing so `presetId` cannot be overridden
 * by a mismatched `planId`, and discarding forged derived fields or throwing getters).
 */
export function formatPortalSeatRoiMarkdown(
  input?: PortalSeatRoiMarkdownInput | unknown,
): string {
  let safePresetId: PortalRoiPresetId = DEFAULT_PORTAL_ROI_PRESET_ID;
  let rawStakeholders: unknown = undefined;

  if (typeof input === "string") {
    const normalized = input.trim().toLowerCase();
    if (isPortalRoiPresetId(normalized)) {
      safePresetId = normalized;
    } else if (normalizePlanIntent(normalized) !== null) {
      safePresetId = resolvePortalPresetForPlanId(normalized);
    }
  } else if (input !== null && typeof input === "object" && !Array.isArray(input)) {
    const rawPresetId = readSafeOwnProp(input, "presetId");
    const rawPlanId = readSafeOwnProp(input, "planId");
    const rawNestedPreset = readSafeOwnProp(input, "preset");
    const rawNestedPresetId = readSafeOwnProp(rawNestedPreset, "id");

    if (rawPresetId !== undefined) {
      safePresetId = normalizePortalRoiPresetId(rawPresetId);
    } else if (rawNestedPresetId !== undefined) {
      safePresetId = normalizePortalRoiPresetId(rawNestedPresetId);
    } else if (rawPlanId !== undefined) {
      safePresetId = resolvePortalPresetForPlanId(rawPlanId);
    }
    rawStakeholders = readSafeOwnProp(input, "clientStakeholders");
  }

  const evaluation = evaluatePortalSeatRoiPreset(safePresetId, rawStakeholders);
  const headroomNote =
    evaluation.headroomSeats > 0
      ? `${evaluation.headroomSeats} staff seats of headroom`
      : `at full ${evaluation.includedStaffSeats}-seat tier cap`;
  const stakeholderNoun =
    evaluation.clientStakeholders === 1 ? "external stakeholder" : "external stakeholders";

  const lines: string[] = [
    `## Mission Control OS — Client Portal Seat-Isolation & ROI Brief (${sanitizePortalSeatRoiMarkdownText(evaluation.plan.label)})`,
    "",
    "> Generated client-side from the Mission Control OS Client Portal Seat-Isolation calculator (zero PII, zero outbound network requests, zero invented competitor dollar figures, zero fabricated ROI percentages — grounded strictly in live flat-tier PLANS).",
    "",
    "### Modeled Agency Sizing & Seat-Isolation Economics",
    `- Selected agency preset: ${sanitizePortalSeatRoiMarkdownText(evaluation.preset.label)} (${sanitizePortalSeatRoiMarkdownText(evaluation.preset.agencyProfile)})`,
    `- Matching flat monthly tier: ${sanitizePortalSeatRoiMarkdownText(evaluation.plan.label)} — $${evaluation.monthlyPrice}/mo (up to ${evaluation.includedStaffSeats} Clerk-synced agency staff seats)`,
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
    "- Interactive seat-isolation explainer: https://mc.hustlelaunch.com/#portal-seat-roi",
    "- Inspect the isolated /portal preview: https://mc.hustlelaunch.com/use-cases/agency-client-portal#portal-preview",
    "- Benchmark your real monthly tool invoices: https://mc.hustlelaunch.com/compare#roi-worksheet",
    "- Flat pricing & Agency Seat Estimator: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );

  return lines.join("\n");
}
