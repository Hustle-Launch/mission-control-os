/**
 * Pure client-side logic for the Homepage Client Portal Seat-Isolation & ROI Explainer Card
 * (`#portal-seat-roi` on `/`).
 *
 * - Zero React, Convex, Clerk, or Stripe runtime imports — directly unit-testable with relative imports.
 * - Strictly driven by `apps/web/convex/lib/plans.ts` (`$99 / $299 / $699`, `3 / 15 / 100` staff seats)
 *   and `apps/web/src/lib/plan-estimator.ts` with zero invented competitor pricing and prototype-safe
 *   closed preset allowlists.
 */

import type { PlanCatalogEntry, PlanId } from "../../convex/lib/plans";
import { recommendAgencyPlan } from "./plan-estimator";

export const PORTAL_ROI_PRESET_IDS = ["boutique", "growing", "scale"] as const;

export type PortalRoiPresetId = (typeof PORTAL_ROI_PRESET_IDS)[number];

export const DEFAULT_PORTAL_ROI_PRESET_ID: PortalRoiPresetId = "growing";

const PORTAL_ROI_PRESET_SET: ReadonlySet<string> = new Set(PORTAL_ROI_PRESET_IDS);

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
    subtitle: "3 staff · 10 clients",
    agencyProfile: "Founder-led or boutique local SEO shop",
    staffSeats: 3,
    clientStakeholders: 10,
  },
  {
    id: "growing",
    label: "Growing",
    subtitle: "10 staff · 35 clients",
    agencyProfile: "Multi-client SEO, CRM & reporting team",
    staffSeats: 10,
    clientStakeholders: 35,
  },
  {
    id: "scale",
    label: "Scale",
    subtitle: "30 staff · 120 clients",
    agencyProfile: "Multi-location delivery & account org",
    staffSeats: 30,
    clientStakeholders: 120,
  },
] as const;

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

/**
 * Evaluate a closed-allowlist illustrative agency preset against canonical `PLANS` tiers.
 * External `/portal` stakeholders stay outside Clerk staff seats at `$0` extra and local
 * `mc-agent` crawls stay at `$0` per page across every tier.
 */
export function evaluatePortalSeatRoiPreset(rawPresetId: unknown): PortalSeatRoiEvaluation {
  const safeId = normalizePortalRoiPresetId(rawPresetId);
  const preset = PORTAL_ROI_PRESETS.find((item) => item.id === safeId)!;
  const rec = recommendAgencyPlan(preset.staffSeats, preset.clientStakeholders);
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
