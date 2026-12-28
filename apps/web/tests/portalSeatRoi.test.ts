import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  DEFAULT_PORTAL_ROI_PRESET_ID,
  evaluatePortalSeatRoiPreset,
  isPortalRoiPresetId,
  normalizePortalRoiPresetId,
  PORTAL_ROI_EVALUATIONS,
  PORTAL_ROI_PRESET_IDS,
  PORTAL_ROI_PRESETS,
} from "../src/lib/portal-seat-roi";

describe("Homepage Client Portal Seat-Isolation & ROI Explainer Card (strict PLANS parity)", () => {
  test("strictly allowlists closed preset IDs and normalizes invalid/prototype inputs fail-closed", () => {
    expect(PORTAL_ROI_PRESET_IDS).toEqual(["boutique", "growing", "scale"]);
    expect(PORTAL_ROI_PRESETS).toHaveLength(3);
    expect(PORTAL_ROI_EVALUATIONS).toHaveLength(3);
    expect(DEFAULT_PORTAL_ROI_PRESET_ID).toBe("growing");

    for (const id of PORTAL_ROI_PRESET_IDS) {
      expect(isPortalRoiPresetId(id)).toBe(true);
      expect(normalizePortalRoiPresetId(` ${id.toUpperCase()} `)).toBe(id);
    }

    const nullProto = Object.create(null);
    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "custom_1000",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      Symbol("preset"),
      nullProto,
      {},
      [],
    ]) {
      expect(isPortalRoiPresetId(bad)).toBe(false);
      expect(normalizePortalRoiPresetId(bad)).toBe(DEFAULT_PORTAL_ROI_PRESET_ID);
    }
  });

  test("evaluates all 3 agency presets with exact PLANS parity ($99 / $299 / $699), $0 portal extras, and $0 crawl fees", () => {
    const boutique = evaluatePortalSeatRoiPreset("boutique");
    expect(boutique.planId).toBe("starter");
    expect(boutique.monthlyPrice).toBe(PLANS.starter.priceMonthly);
    expect(boutique.includedStaffSeats).toBe(PLANS.starter.seats);
    expect(boutique.staffSeats).toBe(3);
    expect(boutique.headroomSeats).toBe(0);
    expect(boutique.clientStakeholders).toBe(10);
    expect(boutique.clientPortalExtraUsd).toBe(0);
    expect(boutique.perPageCrawlFeeUsd).toBe(0);
    expect(boutique.totalPeopleCovered).toBe(13);
    expect(boutique.staffSharePercent + boutique.portalSharePercent).toBe(100);

    const growing = evaluatePortalSeatRoiPreset("growing");
    expect(growing.planId).toBe("pro");
    expect(growing.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    expect(growing.includedStaffSeats).toBe(PLANS.pro.seats);
    expect(growing.staffSeats).toBe(10);
    expect(growing.headroomSeats).toBe(5);
    expect(growing.clientStakeholders).toBe(35);
    expect(growing.clientPortalExtraUsd).toBe(0);
    expect(growing.perPageCrawlFeeUsd).toBe(0);
    expect(growing.totalPeopleCovered).toBe(45);
    expect(growing.staffSharePercent + growing.portalSharePercent).toBe(100);

    const scale = evaluatePortalSeatRoiPreset("scale");
    expect(scale.planId).toBe("enterprise");
    expect(scale.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(scale.includedStaffSeats).toBe(PLANS.enterprise.seats);
    expect(scale.staffSeats).toBe(30);
    expect(scale.headroomSeats).toBe(70);
    expect(scale.clientStakeholders).toBe(120);
    expect(scale.clientPortalExtraUsd).toBe(0);
    expect(scale.perPageCrawlFeeUsd).toBe(0);
    expect(scale.totalPeopleCovered).toBe(150);
    expect(scale.staffSharePercent + scale.portalSharePercent).toBe(100);

    // Invalid input falls back cleanly to default preset
    expect(evaluatePortalSeatRoiPreset("__proto__")).toEqual(growing);
    expect(evaluatePortalSeatRoiPreset(Symbol("bad"))).toEqual(growing);
  });

  test("enforces zero invented dollars, zero forbidden runtime sinks, explicit px typography, 3-branch auth CTAs & homepage mounting", () => {
    const libSrc = readFileSync(new URL("../src/lib/portal-seat-roi.ts", import.meta.url), "utf8");
    const cardSrc = readFileSync(
      new URL("../src/components/marketing/portal-seat-roi-card.tsx", import.meta.url),
      "utf8",
    );
    const indexSrc = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const competitorBrands = [
      "brightlocal",
      "whitespark",
      "semrush",
      "ahrefs",
      "screaming frog",
      "sitebulb",
      "gohighlevel",
      "agencyanalytics",
      "hubspot",
      "monday.com",
      "asana",
      "sprout social",
      "basecamp",
      "looker",
    ];
    const forbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\bnew\s+Image\b/,
      /node:(?:dns|https?|tls)/,
      /\bdangerouslySetInnerHTML\b/,
      /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/,
      /\bdocument\.write\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\bnew\s+RegExp\s*\(/,
      /javascript:/i,
      /\bsrcDoc\b/i,
      /\b(?:localStorage|sessionStorage|indexedDB)\b/,
      /\bdocument\.cookie\b/,
      /\bhistory\.(?:pushState|replaceState)\b/,
      /\bconsole\./,
      /from\s+["']@clerk\//,
      /from\s+["']convex\//,
      /convex\/_generated/,
      /from\s+["']stripe["']/,
    ];

    for (const src of [libSrc, cardSrc]) {
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(excludedClientsRe.test(src)).toBe(false);
      expect(internalMetricsRe.test(src)).toBe(false);
      expect(unshippedCertsRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const brand of competitorBrands) {
        expect(src.toLowerCase()).not.toContain(brand);
      }
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
    }

    // Explicit pixel typography, zero `inert=""`, anchor scroll offset, accessible live region & 3 auth CTA branches
    expect(cardSrc).toContain('id="portal-seat-roi"');
    expect(cardSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(cardSrc).not.toContain('inert=""');
    expect(cardSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(cardSrc).toContain('aria-live="polite"');
    expect(cardSrc).toContain("auth.needsAgencySetup");
    expect(cardSrc).toContain("auth.isReadySignedIn");
    expect(cardSrc).toContain('to="/select-agency"');
    expect(cardSrc).toContain('to="/app/settings"');
    expect(cardSrc).toContain('to="/sign-up"');

    // Direct zero-PII attributed bridges
    expect(cardSrc).toContain('to="/use-cases/agency-client-portal"');
    expect(cardSrc).toContain('hash="portal-preview"');
    expect(cardSrc).toContain("Inspect the isolated /portal preview");
    expect(cardSrc).toContain('to="/compare"');
    expect(cardSrc).toContain('hash="roi-worksheet"');
    expect(cardSrc).toContain("Calculate full stack ROI");
    expect(cardSrc).toContain("normalizePlanAttributionSource");

    // Mounted cleanly on `/` while leaving PricingTierCards intact
    expect(indexSrc).toContain("<PortalSeatRoiCard");
    expect(indexSrc).toContain("activePlan={activePlan}");
    expect(indexSrc).toContain("hasActiveSubscription={hasActiveSubscription}");
    expect(indexSrc).toContain("<PricingTierCards");
  });
});
