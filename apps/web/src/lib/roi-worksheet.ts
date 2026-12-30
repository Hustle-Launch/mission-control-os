/**
 * Pure Local-Agency ROI & Per-Location Stack Cost Worksheet logic.
 * Zero React/Convex runtime imports — safe in SSR, browser components, and root `bun test`.
 *
 * Pricing is derived 100% from `apps/web/convex/lib/plans.ts` via `recommendAgencyPlan(staffSeats, 0)`.
 * User-entered current-stack monthly invoices strictly default to $0 — NEVER invents competitor
 * vendor prices and keeps optional user-entered reclaimed hours strictly separate from software spend.
 */

import {
  PLAN_ORDER,
  PLANS,
  type PlanCatalogEntry,
  type PlanId,
} from "../../convex/lib/plans";
import {
  buildCompareHubSearch,
  MAX_CLIENT_LOCATIONS,
  MIN_CLIENT_LOCATIONS,
  normalizeCompareLocationsQuery,
  normalizeCompareSeatsQuery,
  type CompareCategoryQueryId,
  type CompareFilterId,
} from "./compare-switcher";
import {
  clampStaffSeats,
  DEFAULT_STAFF_SEATS,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  recommendAgencyPlan,
  STAFF_SEAT_PRESETS,
  type AgencyPlanRecommendation,
} from "./plan-estimator";
import type { PlanAttributionSource } from "./plan-intent";

export {
  clampStaffSeats,
  DEFAULT_STAFF_SEATS,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_CLIENT_LOCATIONS,
  MAX_STAFF_SEATS_INPUT,
  MIN_CLIENT_LOCATIONS,
  MIN_STAFF_SEATS,
  normalizeCompareLocationsQuery,
  normalizeCompareSeatsQuery,
  PLAN_ORDER,
  PLANS,
  STAFF_SEAT_PRESETS,
};
export type {
  AgencyPlanRecommendation,
  CompareCategoryQueryId,
  CompareFilterId,
  PlanCatalogEntry,
  PlanId,
};

export const ROI_WORKSHEET_SHARE_BASE_URL = "https://mc.hustlelaunch.com/compare";
export const ROI_WORKSHEET_HASH = "roi-worksheet" as const;

export const ROI_SPEND_CATEGORY_IDS = [
  "seo_crawler",
  "client_portal_reporting",
  "crm_pipeline",
  "task_delivery_pm",
  "social_calendar",
] as const;

export type RoiSpendCategoryId = (typeof ROI_SPEND_CATEGORY_IDS)[number];

const ROI_SPEND_CATEGORY_SET: ReadonlySet<string> = new Set(ROI_SPEND_CATEGORY_IDS);

export type RoiSpendCategorySpec = {
  readonly id: RoiSpendCategoryId;
  readonly label: string;
  readonly invoicePrompt: string;
  readonly mcModule: string;
  readonly routeHint: string;
};

export const ROI_SPEND_CATEGORIES: ReadonlyArray<RoiSpendCategorySpec> = [
  {
    id: "seo_crawler",
    label: "Technical SEO & AEO Crawler",
    invoicePrompt: "Your current monthly site crawler / technical audit invoice",
    mcModule: "Local Rust mc-agent + Audit Cockpit",
    routeHint: "/app/audit",
  },
  {
    id: "client_portal_reporting",
    label: "Client Portal & Reporting",
    invoicePrompt: "Your current monthly client portal / snapshot reporting invoice",
    mcModule: "Unlimited $0 /portal + Saved Reports",
    routeHint: "/portal",
  },
  {
    id: "crm_pipeline",
    label: "CRM & Sales Pipeline",
    invoicePrompt: "Your current monthly agency & client CRM invoice",
    mcModule: "Partitioned Dual CRM & 5-Stage Pipeline",
    routeHint: "/app/crm",
  },
  {
    id: "task_delivery_pm",
    label: "Task & Delivery PM",
    invoicePrompt: "Your current monthly delivery project / task board invoice",
    mcModule: "Tasks & Projects (Nurture + Client PM)",
    routeHint: "/app/tasks",
  },
  {
    id: "social_calendar",
    label: "Social Approval Calendar",
    invoicePrompt: "Your current monthly client content approval calendar invoice",
    mcModule: "1–12 Week Look-Ahead Social Calendar",
    routeHint: "/app/social",
  },
] as const;

export type RoiMonthlySpendMap = Record<RoiSpendCategoryId, number>;

export const ZERO_MONTHLY_SPEND: Readonly<RoiMonthlySpendMap> = {
  seo_crawler: 0,
  client_portal_reporting: 0,
  crm_pipeline: 0,
  task_delivery_pm: 0,
  social_calendar: 0,
};

export const DEFAULT_CLIENT_LOCATIONS = 10;
export const CLIENT_LOCATION_PRESETS = [5, 10, 25, 50, 100] as const;

/**
 * Pure canonical share-URL builder for `/compare#roi-worksheet`.
 * Always anchors to `https://mc.hustlelaunch.com/compare` (never dynamic host reflection),
 * emits ONLY strictly validated bounded integers (`seats`, `locations`), optional allowlisted
 * `src`, and optional non-"all" `category` — NEVER spend amounts, hourly rates, hours, plan,
 * or PII — and omits invalid or absent parameters fail-closed with no dangling `?`.
 */
export function buildRoiWorksheetShareUrl(
  opts?: {
    readonly seats?: unknown;
    readonly locations?: unknown;
    readonly src?: PlanAttributionSource | null;
    readonly category?: CompareFilterId | null;
  } | null,
): string {
  if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
    return `${ROI_WORKSHEET_SHARE_BASE_URL}#${ROI_WORKSHEET_HASH}`;
  }
  const record = opts as Record<string, unknown>;
  const rawSeats = Object.prototype.hasOwnProperty.call(record, "seats")
    ? record.seats
    : undefined;
  const rawLocations = Object.prototype.hasOwnProperty.call(record, "locations")
    ? record.locations
    : undefined;
  const rawSrc = Object.prototype.hasOwnProperty.call(record, "src")
    ? (record.src as PlanAttributionSource | null | undefined)
    : undefined;
  const rawCategory = Object.prototype.hasOwnProperty.call(record, "category")
    ? (record.category as CompareFilterId | null | undefined)
    : undefined;
  const validated = buildCompareHubSearch(null, rawSrc, rawCategory, {
    seats: rawSeats,
    locations: rawLocations,
  });
  const params = new URLSearchParams();
  if (validated.seats !== undefined) {
    params.set("seats", String(validated.seats));
  }
  if (validated.locations !== undefined) {
    params.set("locations", String(validated.locations));
  }
  if (validated.src !== undefined) {
    params.set("src", validated.src);
  }
  if (validated.category !== undefined) {
    params.set("category", validated.category);
  }
  const qs = params.toString();
  return qs
    ? `${ROI_WORKSHEET_SHARE_BASE_URL}?${qs}#${ROI_WORKSHEET_HASH}`
    : `${ROI_WORKSHEET_SHARE_BASE_URL}#${ROI_WORKSHEET_HASH}`;
}

export const MAX_CATEGORY_MONTHLY_USD = 50_000;
export const MAX_HOURS_SAVED_PER_LOCATION = 40;
export const MAX_HOURLY_RATE_USD = 1_000;

/** Strictly static mailto subject for 100+ custom Enterprise inquiries (zero financial/PII data). */
export const ROI_STATIC_ENTERPRISE_MAILTO_SUBJECT =
  "Mission Control OS Enterprise (100+ agency staff seats)";

export const ROI_ILLUSTRATIVE_PRESET_IDS = [
  "boutique_local",
  "growing_agency",
  "multi_location_scale",
] as const;

export type RoiIllustrativePresetId = (typeof ROI_ILLUSTRATIVE_PRESET_IDS)[number];

const ROI_ILLUSTRATIVE_PRESET_SET: ReadonlySet<string> = new Set(ROI_ILLUSTRATIVE_PRESET_IDS);

export type RoiIllustrativePreset = {
  readonly id: RoiIllustrativePresetId;
  readonly label: string;
  readonly subtitle: string;
  readonly staffSeats: number;
  readonly clientLocations: number;
  readonly monthlySpend: Readonly<RoiMonthlySpendMap>;
  readonly hoursSavedPerLocationMonth: number;
  readonly hourlyRateUsd: number;
};

/**
 * Strictly opt-in illustrative worksheet placeholders — NEVER presented as default inputs
 * and NEVER attributed to any third-party vendor's real pricing.
 */
export const ROI_ILLUSTRATIVE_PRESETS: ReadonlyArray<RoiIllustrativePreset> = [
  {
    id: "boutique_local",
    label: "Boutique Local Example",
    subtitle: "3 seats · 8 locations (placeholder)",
    staffSeats: 3,
    clientLocations: 8,
    monthlySpend: {
      seo_crawler: 120,
      client_portal_reporting: 60,
      crm_pipeline: 80,
      task_delivery_pm: 40,
      social_calendar: 50,
    },
    hoursSavedPerLocationMonth: 0,
    hourlyRateUsd: 0,
  },
  {
    id: "growing_agency",
    label: "Growing Team Example",
    subtitle: "10 seats · 25 locations (placeholder)",
    staffSeats: 10,
    clientLocations: 25,
    monthlySpend: {
      seo_crawler: 250,
      client_portal_reporting: 180,
      crm_pipeline: 200,
      task_delivery_pm: 140,
      social_calendar: 150,
    },
    hoursSavedPerLocationMonth: 0,
    hourlyRateUsd: 0,
  },
  {
    id: "multi_location_scale",
    label: "Multi-Location Example",
    subtitle: "25 seats · 60 locations (placeholder)",
    staffSeats: 25,
    clientLocations: 60,
    monthlySpend: {
      seo_crawler: 450,
      client_portal_reporting: 350,
      crm_pipeline: 420,
      task_delivery_pm: 300,
      social_calendar: 280,
    },
    hoursSavedPerLocationMonth: 0,
    hourlyRateUsd: 0,
  },
] as const;

export type RoiComparisonOutcome =
  | "custom_volume"
  | "unentered"
  | "lower_with_mc"
  | "even"
  | "current_costs_less";

export type RoiWorksheetInput = {
  readonly staffSeats?: unknown;
  readonly clientLocations?: unknown;
  readonly monthlySpend?: unknown;
  readonly hoursSavedPerLocationMonth?: unknown;
  readonly hourlyRateUsd?: unknown;
};

export type RoiWorksheetEvaluation = {
  readonly staffSeats: number;
  readonly clientLocations: number;
  readonly monthlySpend: RoiMonthlySpendMap;
  readonly hoursSavedPerLocationMonth: number;
  readonly hourlyRateUsd: number;
  readonly recommendation: AgencyPlanRecommendation;
  readonly mcMonthlyUsd: number;
  /** `null` when `exceedsEnterpriseSeats` (>100 seats requires custom volume quote). */
  readonly mcAnnualUsd: number | null;
  readonly currentStackMonthlyUsd: number;
  readonly currentStackAnnualUsd: number;
  readonly hasEnteredSpend: boolean;
  /**
   * Sign convention: `currentStackMonthlyUsd - mcMonthlyUsd`.
   * Positive -> entered stack costs more than Mission Control OS (`lower_with_mc`).
   * Zero -> exact match (`even`).
   * Negative -> entered stack costs less (`current_costs_less`).
   * `null` when `custom_volume` (>100 seats) OR `unentered` ($0 current spend).
   */
  readonly netMonthlyDifferenceUsd: number | null;
  readonly netAnnualDifferenceUsd: number | null;
  readonly comparisonOutcome: RoiComparisonOutcome;
  /** Effective monthly Mission Control OS cost per active location (`null` for >100 custom seats). */
  readonly mcCostPerLocationMonthlyUsd: number | null;
  /** Effective monthly entered stack cost per active location (`null` when $0 entered). */
  readonly currentCostPerLocationMonthlyUsd: number | null;
  readonly monthlyHoursReclaimed: number;
  readonly annualHoursReclaimed: number;
  /** Optional user-entered capacity value strictly separated from software invoice math. */
  readonly monthlyCapacityValueUsd: number | null;
  readonly annualCapacityValueUsd: number | null;
};

const SAFE_DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Non-throwing finite numeric parser that strictly rejects booleans, symbols, objects
 * (including `Object.create(null)`), empty strings, and non-finite inputs, normalizing `-0` to `0`.
 */
export function parseSafeFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return Object.is(raw, -0) ? 0 : raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !SAFE_DECIMAL_RE.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return null;
    return Object.is(parsed, -0) ? 0 : parsed;
  }
  return null;
}

function roundCents(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Prototype-safe membership check against the closed spend-category allowlist. */
export function isRoiSpendCategoryId(value: unknown): value is RoiSpendCategoryId {
  return typeof value === "string" && ROI_SPEND_CATEGORY_SET.has(value);
}

/** Prototype-safe membership check against the closed illustrative preset allowlist. */
export function isRoiIllustrativePresetId(value: unknown): value is RoiIllustrativePresetId {
  return typeof value === "string" && ROI_ILLUSTRATIVE_PRESET_SET.has(value);
}

/** Clamp active client locations to a safe positive integer (`1..500`, default `10`). */
export function clampClientLocations(raw: unknown): number {
  const num = parseSafeFiniteNumber(raw);
  if (num === null) return DEFAULT_CLIENT_LOCATIONS;
  const rounded = Math.round(num);
  if (rounded < MIN_CLIENT_LOCATIONS) return MIN_CLIENT_LOCATIONS;
  if (rounded > MAX_CLIENT_LOCATIONS) return MAX_CLIENT_LOCATIONS;
  return rounded;
}

/** Clamp a monthly category USD invoice to a safe non-negative integer (`0..50_000`, default `0`). */
export function clampCategoryMonthlyUsd(raw: unknown): number {
  const num = parseSafeFiniteNumber(raw);
  if (num === null) return 0;
  const rounded = Math.round(num);
  if (rounded <= 0) return 0;
  if (rounded > MAX_CATEGORY_MONTHLY_USD) return MAX_CATEGORY_MONTHLY_USD;
  return rounded;
}

/** Clamp hours saved per location/month to `0..40` at exact 0.1-hour increments (default `0`). */
export function clampHoursSavedPerLocation(raw: unknown): number {
  const num = parseSafeFiniteNumber(raw);
  if (num === null || num <= 0) return 0;
  const capped = Math.min(MAX_HOURS_SAVED_PER_LOCATION, num);
  const tenths = Math.round(capped * 10);
  return tenths === 0 ? 0 : tenths / 10;
}

/** Clamp optional user-entered agency hourly rate to `0..1_000` integer USD (default `0`). */
export function clampHourlyRateUsd(raw: unknown): number {
  const num = parseSafeFiniteNumber(raw);
  if (num === null) return 0;
  const rounded = Math.round(num);
  if (rounded <= 0) return 0;
  if (rounded > MAX_HOURLY_RATE_USD) return MAX_HOURLY_RATE_USD;
  return rounded;
}

/**
 * Prototype-safe spend-map normalizer: iterates strictly over canonical `ROI_SPEND_CATEGORY_IDS`
 * using `Object.prototype.hasOwnProperty.call` so prototype keys and unknown fields are ignored.
 */
export function normalizeMonthlySpend(raw: unknown): RoiMonthlySpendMap {
  const out: RoiMonthlySpendMap = {
    seo_crawler: 0,
    client_portal_reporting: 0,
    crm_pipeline: 0,
    task_delivery_pm: 0,
    social_calendar: 0,
  };
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return out;
  }
  const record = raw as Record<string, unknown>;
  for (const id of ROI_SPEND_CATEGORY_IDS) {
    if (Object.prototype.hasOwnProperty.call(record, id)) {
      out[id] = clampCategoryMonthlyUsd(record[id]);
    }
  }
  return out;
}

/** Retrieve an opt-in illustrative preset by allowlisted ID, or `null` fail-closed. */
export function getRoiIllustrativePreset(rawId: unknown): RoiIllustrativePreset | null {
  if (!isRoiIllustrativePresetId(rawId)) return null;
  return ROI_ILLUSTRATIVE_PRESETS.find((preset) => preset.id === rawId) ?? null;
}

/** Check whether the current worksheet values match one of the opt-in illustrative presets. */
export function findMatchingRoiPresetId(state: {
  readonly staffSeats: number;
  readonly clientLocations: number;
  readonly monthlySpend: Readonly<RoiMonthlySpendMap>;
}): RoiIllustrativePresetId | null {
  for (const preset of ROI_ILLUSTRATIVE_PRESETS) {
    if (
      preset.staffSeats === state.staffSeats &&
      preset.clientLocations === state.clientLocations &&
      ROI_SPEND_CATEGORY_IDS.every((id) => preset.monthlySpend[id] === state.monthlySpend[id])
    ) {
      return preset.id;
    }
  }
  return null;
}

/**
 * Evaluate the Local-Agency ROI & Per-Location Stack Cost Worksheet.
 *
 * Precedence:
 * 1. `staffSeats > 100` -> `comparisonOutcome: "custom_volume"` (`mcAnnualUsd`, net diffs, and
 *    `mcCostPerLocationMonthlyUsd` are all `null` so savings are never overstated above the 100-seat cap).
 * 2. `currentStackMonthlyUsd === 0` -> `comparisonOutcome: "unentered"` (net diffs are `null`).
 * 3. Otherwise compares user-entered total vs `PLANS` flat monthly rate (`lower_with_mc` / `even` / `current_costs_less`).
 */
export function evaluateRoiWorksheet(input: RoiWorksheetInput = {}): RoiWorksheetEvaluation {
  const safeSeatsRaw = parseSafeFiniteNumber(input.staffSeats);
  const staffSeats = clampStaffSeats(safeSeatsRaw === null ? DEFAULT_STAFF_SEATS : safeSeatsRaw);
  const clientLocations = clampClientLocations(input.clientLocations);
  const monthlySpend = normalizeMonthlySpend(input.monthlySpend);
  const hoursSavedPerLocationMonth = clampHoursSavedPerLocation(input.hoursSavedPerLocationMonth);
  const hourlyRateUsd = clampHourlyRateUsd(input.hourlyRateUsd);

  // Pass `0` for `rawClientPortalUsers` so client locations are never conflated with external portal user seats.
  const recommendation = recommendAgencyPlan(staffSeats, 0);
  const mcMonthlyUsd = recommendation.monthlyPrice;

  let currentStackMonthlyUsd = 0;
  for (const id of ROI_SPEND_CATEGORY_IDS) {
    currentStackMonthlyUsd += monthlySpend[id];
  }
  const currentStackAnnualUsd = currentStackMonthlyUsd * 12;
  const hasEnteredSpend = currentStackMonthlyUsd > 0;

  let comparisonOutcome: RoiComparisonOutcome;
  let mcAnnualUsd: number | null;
  let netMonthlyDifferenceUsd: number | null;
  let netAnnualDifferenceUsd: number | null;
  let mcCostPerLocationMonthlyUsd: number | null;

  if (recommendation.exceedsEnterpriseSeats) {
    comparisonOutcome = "custom_volume";
    mcAnnualUsd = null;
    netMonthlyDifferenceUsd = null;
    netAnnualDifferenceUsd = null;
    mcCostPerLocationMonthlyUsd = null;
  } else if (!hasEnteredSpend) {
    comparisonOutcome = "unentered";
    mcAnnualUsd = mcMonthlyUsd * 12;
    netMonthlyDifferenceUsd = null;
    netAnnualDifferenceUsd = null;
    mcCostPerLocationMonthlyUsd = roundCents(mcMonthlyUsd / clientLocations);
  } else {
    mcAnnualUsd = mcMonthlyUsd * 12;
    netMonthlyDifferenceUsd = currentStackMonthlyUsd - mcMonthlyUsd;
    netAnnualDifferenceUsd = netMonthlyDifferenceUsd * 12;
    mcCostPerLocationMonthlyUsd = roundCents(mcMonthlyUsd / clientLocations);
    if (netMonthlyDifferenceUsd > 0) {
      comparisonOutcome = "lower_with_mc";
    } else if (netMonthlyDifferenceUsd === 0) {
      comparisonOutcome = "even";
    } else {
      comparisonOutcome = "current_costs_less";
    }
  }

  const currentCostPerLocationMonthlyUsd = hasEnteredSpend
    ? roundCents(currentStackMonthlyUsd / clientLocations)
    : null;

  // Compute hours in exact integer tenths to eliminate IEEE 754 floating-point drift (e.g. 12 * 0.3).
  const hoursTenths = Math.round(hoursSavedPerLocationMonth * 10);
  const monthlyHoursTenths = hoursTenths * clientLocations;
  const monthlyHoursReclaimed = monthlyHoursTenths / 10;
  const annualHoursReclaimed = (monthlyHoursTenths * 12) / 10;

  const monthlyCapacityValueUsd =
    hourlyRateUsd > 0 && monthlyHoursTenths > 0
      ? roundCents((monthlyHoursTenths * hourlyRateUsd) / 10)
      : null;
  const annualCapacityValueUsd =
    monthlyCapacityValueUsd !== null
      ? roundCents((monthlyHoursTenths * 12 * hourlyRateUsd) / 10)
      : null;

  return {
    staffSeats,
    clientLocations,
    monthlySpend,
    hoursSavedPerLocationMonth,
    hourlyRateUsd,
    recommendation,
    mcMonthlyUsd,
    mcAnnualUsd,
    currentStackMonthlyUsd,
    currentStackAnnualUsd,
    hasEnteredSpend,
    netMonthlyDifferenceUsd,
    netAnnualDifferenceUsd,
    comparisonOutcome,
    mcCostPerLocationMonthlyUsd,
    currentCostPerLocationMonthlyUsd,
    monthlyHoursReclaimed,
    annualHoursReclaimed,
    monthlyCapacityValueUsd,
    annualCapacityValueUsd,
  };
}

const USD_WHOLE_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const USD_EXACT_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const HOURS_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** Deterministic SSR + client USD formatter (whole dollars, explicit `en-US` locale). */
export function formatUsdWhole(amount: number): string {
  const safe = Number.isFinite(amount) ? (Object.is(amount, -0) ? 0 : amount) : 0;
  return USD_WHOLE_FORMATTER.format(Math.round(safe));
}

/** Deterministic SSR + client USD formatter (exact cents, explicit `en-US` locale). */
export function formatUsdExact(amount: number): string {
  const safe = Number.isFinite(amount) ? (Object.is(amount, -0) ? 0 : amount) : 0;
  return USD_EXACT_FORMATTER.format(safe);
}

/** Deterministic SSR + client reclaimed-hours formatter (explicit `en-US` locale). */
export function formatHours(hours: number): string {
  const safe = Number.isFinite(hours) ? (Object.is(hours, -0) ? 0 : hours) : 0;
  return HOURS_FORMATTER.format(safe);
}

export type RoiMarkdownExportOptions = {
  readonly isIllustrativeExample?: boolean;
  readonly activePresetId?: RoiIllustrativePresetId | null;
};

function pickOwnWorksheetField(
  primary: unknown,
  fallback: unknown,
  key: keyof RoiWorksheetInput,
): unknown {
  if (primary !== null && typeof primary === "object" && !Array.isArray(primary)) {
    const rec = primary as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(rec, key) && rec[key] !== undefined) {
      return rec[key];
    }
  }
  if (fallback !== null && typeof fallback === "object" && !Array.isArray(fallback)) {
    const rec = fallback as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(rec, key) && rec[key] !== undefined) {
      return rec[key];
    }
  }
  return undefined;
}

/**
 * Pure, deterministic, zero-PII, vendor-neutral Markdown proposal summary generator for `#roi-worksheet`.
 *
 * Re-sanitizes all inputs through `evaluateRoiWorksheet` (ignoring any forged or stale derived values),
 * grounds every plan price and seat cap 100% in `PLANS`, explicitly labels illustrative placeholder
 * inputs whenever active, preserves honest zero/negative/custom-volume (>100 seats) verdicts, keeps
 * optional reclaimed capacity strictly separate from software invoice math, and never interpolates
 * arbitrary user text or competitor brand names.
 */
export function formatRoiWorksheetMarkdown(
  result: RoiWorksheetEvaluation,
  inputs?: RoiWorksheetInput,
  options: RoiMarkdownExportOptions = {},
): string {
  const safeEval = evaluateRoiWorksheet({
    staffSeats: pickOwnWorksheetField(inputs, result, "staffSeats"),
    clientLocations: pickOwnWorksheetField(inputs, result, "clientLocations"),
    monthlySpend: pickOwnWorksheetField(inputs, result, "monthlySpend"),
    hoursSavedPerLocationMonth: pickOwnWorksheetField(
      inputs,
      result,
      "hoursSavedPerLocationMonth",
    ),
    hourlyRateUsd: pickOwnWorksheetField(inputs, result, "hourlyRateUsd"),
  });

  const matchedPresetId = findMatchingRoiPresetId({
    staffSeats: safeEval.staffSeats,
    clientLocations: safeEval.clientLocations,
    monthlySpend: safeEval.monthlySpend,
  });
  const hasOptionsObj = options !== null && typeof options === "object" && !Array.isArray(options);
  const explicitPreset = hasOptionsObj ? getRoiIllustrativePreset(options.activePresetId) : null;
  const matchedPreset = matchedPresetId ? getRoiIllustrativePreset(matchedPresetId) : null;
  const isIllustrative =
    (hasOptionsObj && options.isIllustrativeExample === true) ||
    matchedPreset !== null ||
    explicitPreset !== null;
  const presetLabel = explicitPreset?.label ?? matchedPreset?.label ?? null;

  const rec = safeEval.recommendation;
  const locWord = safeEval.clientLocations === 1 ? "location" : "locations";
  const verdictTag = isIllustrative ? " (Illustrative Estimate)" : "";

  const lines: string[] = [
    "## Mission Control OS — Agency Stack Cost & Sizing Summary",
    "",
  ];

  if (isIllustrative) {
    const originPhrase = presetLabel
      ? `Loaded from "${presetLabel}" hypothetical worksheet placeholders`
      : "One or more figures use hypothetical worksheet placeholders";
    lines.push(
      `> **Illustrative Estimate Notice:** ${originPhrase} (never third-party vendor list prices). Replace every placeholder line with your agency's actual monthly invoices before finalizing.`,
    );
  } else {
    lines.push(
      "> Generated client-side from self-entered monthly stack invoices and live Mission Control OS flat-tier pricing (zero third-party vendor estimates, zero data transmitted).",
    );
  }

  lines.push(
    "",
    "### Agency Sizing & Recommended Tier",
    `- Internal agency staff seats: ${safeEval.staffSeats}`,
    `- Active client locations / accounts: ${safeEval.clientLocations}`,
    "- External Client Portal users (/portal): Unlimited ($0/mo extra, outside Clerk staff seats)",
    "- Local Rust mc-agent technical SEO & AEO crawls: $0 per-page crawl fees",
  );

  if (rec.exceedsEnterpriseSeats) {
    lines.push(
      `- Recommended tier: ${rec.plan.label} (${PLANS.enterprise.seats}+ seats — custom volume quote required; base ${rec.plan.label} includes ${PLANS.enterprise.seats} seats at ${formatUsdWhole(PLANS.enterprise.priceMonthly)}/mo; contact ${ESTIMATOR_SALES_EMAIL})`,
      `- Effective Mission Control OS cost per location: Custom quote required above ${PLANS.enterprise.seats} staff seats`,
    );
  } else {
    lines.push(
      `- Recommended tier: ${rec.plan.label} — ${formatUsdWhole(safeEval.mcMonthlyUsd)}/mo (${formatUsdWhole(safeEval.mcAnnualUsd ?? 0)}/yr) · up to ${rec.includedStaffSeats} Clerk-synced staff seats`,
      `- Effective Mission Control OS cost per location: ${formatUsdExact(safeEval.mcCostPerLocationMonthlyUsd ?? 0)}/loc/mo (${formatUsdWhole(safeEval.mcMonthlyUsd)} / ${safeEval.clientLocations} ${locWord})`,
    );
  }

  lines.push(
    "",
    `### Current Monthly Stack Invoices (${isIllustrative ? "Illustrative Estimate" : "Self-Entered"})`,
    "| Workflow Category | Mission Control OS Module | Monthly Spend |",
    "| --- | --- | ---: |",
  );

  for (const category of ROI_SPEND_CATEGORIES) {
    lines.push(
      `| ${category.label} | ${category.mcModule} (\`${category.routeHint}\`) | ${formatUsdWhole(safeEval.monthlySpend[category.id])}/mo |`,
    );
  }

  lines.push(
    `| **Entered Stack Total** | **All 5 modules included in flat tier** | **${formatUsdWhole(safeEval.currentStackMonthlyUsd)}/mo (${formatUsdWhole(safeEval.currentStackAnnualUsd)}/yr)** |`,
    "",
    "### Software Invoice Comparison Verdict",
  );

  if (safeEval.comparisonOutcome === "custom_volume") {
    lines.push(
      `- **Verdict:** Custom Enterprise volume quote required above ${PLANS.enterprise.seats} staff seats (${safeEval.staffSeats} seats entered). Annualized Mission Control OS total, net software difference, and per-location Mission Control OS cost are paused so volume pricing is never overstated. Contact ${ESTIMATOR_SALES_EMAIL}.`,
    );
  } else if (safeEval.comparisonOutcome === "unentered") {
    lines.push(
      `- **Verdict:** No current monthly tool invoices entered ($0/mo). Replace the $0 category fields with your agency's actual monthly billing statements to compare against ${rec.plan.label} (${formatUsdWhole(safeEval.mcMonthlyUsd)}/mo).`,
    );
  } else if (safeEval.comparisonOutcome === "lower_with_mc") {
    lines.push(
      `- **Verdict${verdictTag}:** Estimated monthly software reduction of **${formatUsdWhole(Math.max(0, safeEval.netMonthlyDifferenceUsd ?? 0))}/mo** (${formatUsdWhole(Math.max(0, safeEval.netAnnualDifferenceUsd ?? 0))}/yr) — based strictly on your entered stack (${formatUsdWhole(safeEval.currentStackMonthlyUsd)}/mo) minus ${rec.plan.label} (${formatUsdWhole(safeEval.mcMonthlyUsd)}/mo).`,
    );
  } else if (safeEval.comparisonOutcome === "even") {
    lines.push(
      `- **Verdict${verdictTag}:** Cost-neutral match ($0/mo software difference) — your entered stack (${formatUsdWhole(safeEval.currentStackMonthlyUsd)}/mo) matches ${rec.plan.label} (${formatUsdWhole(safeEval.mcMonthlyUsd)}/mo), consolidating workflows with $0 external Client Portal seats and $0 local crawl fees.`,
    );
  } else {
    lines.push(
      `- **Verdict${verdictTag}:** Your current entered stack (${formatUsdWhole(safeEval.currentStackMonthlyUsd)}/mo) costs **${formatUsdWhole(Math.abs(safeEval.netMonthlyDifferenceUsd ?? 0))}/mo less** (${formatUsdWhole(Math.abs(safeEval.netAnnualDifferenceUsd ?? 0))}/yr less) than ${rec.plan.label} (${formatUsdWhole(safeEval.mcMonthlyUsd)}/mo). Switch only if workflow consolidation, unmetered local crawling, and $0 Client Portal seats justify the difference.`,
    );
  }

  lines.push(
    `- Entered stack cost per location: ${
      safeEval.currentCostPerLocationMonthlyUsd !== null
        ? `${formatUsdExact(safeEval.currentCostPerLocationMonthlyUsd)}/loc/mo`
        : "$0.00/loc/mo (no current invoices entered)"
    }`,
    "",
    "### Optional Reclaimed Delivery Capacity (Separate from Software Invoices)",
  );

  if (safeEval.monthlyHoursReclaimed > 0) {
    lines.push(
      `- Reclaimed delivery time: ${formatHours(safeEval.monthlyHoursReclaimed)} hrs/mo (${formatHours(safeEval.annualHoursReclaimed)} hrs/yr) at ${formatHours(safeEval.hoursSavedPerLocationMonth)} hrs/location/month across ${safeEval.clientLocations} ${locWord}`,
    );
    if (safeEval.monthlyCapacityValueUsd !== null && safeEval.annualCapacityValueUsd !== null) {
      lines.push(
        `- Self-entered billable rate (${formatUsdWhole(safeEval.hourlyRateUsd)}/hr): ${formatUsdExact(safeEval.monthlyCapacityValueUsd)}/mo (${formatUsdExact(safeEval.annualCapacityValueUsd)}/yr) — tracked strictly separate from software invoice math`,
      );
    } else {
      lines.push(
        "- Billable rate not entered ($0/hr) — reclaimed hours are tracked strictly separate from software invoice math",
      );
    }
  } else {
    lines.push(
      "- Not modeled (0 hrs/location/month entered; always tracked strictly separate from software invoice math)",
    );
  }

  lines.push("", "### Published Mission Control OS Flat Monthly Plans");
  for (const planId of PLAN_ORDER) {
    const plan = PLANS[planId];
    lines.push(
      `- ${plan.label}: ${formatUsdWhole(plan.priceMonthly)}/mo — up to ${plan.seats} agency staff seats (${plan.summary})`,
    );
  }
  const shareUrl = buildRoiWorksheetShareUrl({
    seats: safeEval.staffSeats,
    locations: safeEval.clientLocations,
  });
  lines.push(
    `- Reopen this exact seat/location scenario: ${shareUrl}`,
    "- Explore free without a credit card: https://mc.hustlelaunch.com/pricing",
    `- Custom 100+ seat inquiries: ${ESTIMATOR_SALES_EMAIL}`,
  );

  return lines.join("\n");
}
