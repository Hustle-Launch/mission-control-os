import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import {
  AEO_CRAWL_MODES,
  AEO_FIX_NEXT_WEIGHTS,
  AEO_PREVIEW_TAB_SPECS,
  AEO_PREVIEW_TABS,
  AEO_SAMPLE_SITE,
  AEO_SIGNAL_CATEGORIES,
  COCKPIT_MODULES_LIST,
  COCKPIT_ROLE_PERMISSIONS,
  COMMAND_PALETTE_HINTS,
  computeFixNextScore,
  doesAeoSignalMatchCategory,
  isAeoCrawlMode,
  isAeoPreviewTab,
  isAeoSignalCategory,
  isPermissionAllowedForRole,
  isSurfaceRoleLens,
  isSurfacesPreviewTab,
  MC_AGENT_SURFACE_SUBCOMMANDS,
  normalizeAeoCrawlMode,
  normalizeAeoPreviewTab,
  normalizeAeoSignalCategory,
  normalizeSurfaceRoleLens,
  normalizeSurfacesPreviewTab,
  PORTAL_BOUNDARY_ROWS,
  PREVIEW_AEO_FIX_NEXT_CLUSTERS,
  PREVIEW_AEO_SIGNAL_ROWS,
  resolveAeoFixNextQueue,
  resolveAeoSurfacesPreviewPlan,
  SAMPLE_WEBHOOK_ENVELOPE_JSON,
  SAMPLE_WEBHOOK_TARGET,
  SURFACE_ROLE_LENSES,
  SURFACES_PLAN_OPTIONS,
  SURFACES_PREVIEW_TAB_SPECS,
  SURFACES_PREVIEW_TABS,
  WEBHOOK_GUARDRAILS,
} from "../src/lib/aeo-surfaces-previews";
import {
  buildMigrationChecklistBridgeSearches,
  buildMigrationChecklistShareUrl,
  CHECKLIST_ITEM_IDS,
  DEFAULT_MIGRATION_CHECKLIST_ROUTE,
  evaluateMigrationReadiness,
  formatMigrationChecklistMarkdown,
  isMigrationChecklistItemId,
  isMigrationChecklistRoute,
  MIGRATION_CHECKLIST_HASH,
  MIGRATION_CHECKLIST_ITEMS,
  MIGRATION_CHECKLIST_ORIGIN,
  MIGRATION_CHECKLIST_ROUTES,
  MIGRATION_SEAT_BANDS,
  normalizeChecklistItemIds,
  normalizeChecklistSeatsQuery,
  normalizeMigrationChecklistRoute,
  normalizeMigrationSeatBand,
  parseChecklistStepsParam,
  serializeChecklistStepsParam,
} from "../src/lib/migration-checklist";

describe("Interactive pure-client AEO Audit (#aeo-preview) & Multi-Surface (#surfaces-preview) logic", () => {
  test("strictly allowlists tabs, modes, categories, and role lenses and rejects prototype keys fail-closed", () => {
    expect(AEO_PREVIEW_TABS).toEqual(["aeo_signals", "fix_next_summary"]);
    expect(AEO_PREVIEW_TAB_SPECS).toHaveLength(2);
    expect(AEO_CRAWL_MODES).toEqual(["http_only", "cwv"]);
    expect(AEO_SIGNAL_CATEGORIES).toEqual(["all", "entity", "semantics", "crawl_cwv"]);

    expect(SURFACES_PREVIEW_TABS).toEqual([
      "web_cockpit",
      "client_portal",
      "mc_agent",
      "webhooks_csv",
    ]);
    expect(SURFACES_PREVIEW_TAB_SPECS).toHaveLength(4);
    expect(SURFACE_ROLE_LENSES).toEqual(["admin", "member"]);

    for (const tab of AEO_PREVIEW_TABS) {
      expect(isAeoPreviewTab(tab)).toBe(true);
      expect(normalizeAeoPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const mode of AEO_CRAWL_MODES) {
      expect(isAeoCrawlMode(mode)).toBe(true);
      expect(normalizeAeoCrawlMode(` ${mode.toUpperCase()} `)).toBe(mode);
    }
    for (const cat of AEO_SIGNAL_CATEGORIES) {
      expect(isAeoSignalCategory(cat)).toBe(true);
      expect(normalizeAeoSignalCategory(` ${cat.toUpperCase()} `)).toBe(cat);
    }
    for (const tab of SURFACES_PREVIEW_TABS) {
      expect(isSurfacesPreviewTab(tab)).toBe(true);
      expect(normalizeSurfacesPreviewTab(` ${tab.toUpperCase()} `)).toBe(tab);
    }
    for (const role of SURFACE_ROLE_LENSES) {
      expect(isSurfaceRoleLens(role)).toBe(true);
      expect(normalizeSurfaceRoleLens(` ${role.toUpperCase()} `)).toBe(role);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "unknown_key",
      "",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(isAeoPreviewTab(bad)).toBe(false);
      expect(normalizeAeoPreviewTab(bad, "fix_next_summary")).toBe("fix_next_summary");
      expect(isAeoCrawlMode(bad)).toBe(false);
      expect(normalizeAeoCrawlMode(bad, "http_only")).toBe("http_only");
      expect(isAeoSignalCategory(bad)).toBe(false);
      expect(normalizeAeoSignalCategory(bad)).toBe("all");
      expect(isSurfacesPreviewTab(bad)).toBe(false);
      expect(normalizeSurfacesPreviewTab(bad, "mc_agent")).toBe("mc_agent");
      expect(isSurfaceRoleLens(bad)).toBe(false);
      expect(normalizeSurfaceRoleLens(bad)).toBe("admin");
    }
  });

  test("grounds every AEO finding type strictly in apps/agent/src/crawl.rs and matches convex/findings.ts Fix Next math", () => {
    const crawlRs = readFileSync(new URL("../../../apps/agent/src/crawl.rs", import.meta.url), "utf8");
    const findingsTs = readFileSync(new URL("../convex/findings.ts", import.meta.url), "utf8");

    expect(PREVIEW_AEO_SIGNAL_ROWS).toHaveLength(5);
    for (const row of PREVIEW_AEO_SIGNAL_ROWS) {
      expect(crawlRs).toContain(`"${row.primaryType}"`);
      for (const rel of row.relatedTypes) {
        expect(crawlRs).toContain(`"${rel}"`);
      }
    }
    for (const cluster of PREVIEW_AEO_FIX_NEXT_CLUSTERS) {
      expect(crawlRs).toContain(`"${cluster.type}"`);
      expect(findingsTs).toContain(`${cluster.type}:`);
    }

    // Exact Fix Next formula: (TYPE_WEIGHT[type] ?? 5) * Math.log2(count + 1)
    expect(Math.abs(computeFixNextScore("cwv_lcp_poor", 2) - 45 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("duplicate_title", 2) - 22 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("canonical_off_origin", 1) - 28 * Math.log2(2))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("missing_structured_data", 3) - 8 * Math.log2(4))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("__proto__", 2) - 5 * Math.log2(3))).toBeLessThan(1e-9);
    expect(Math.abs(computeFixNextScore("constructor", 3) - 5 * Math.log2(4))).toBeLessThan(1e-9);
    expect(Object.keys(AEO_FIX_NEXT_WEIGHTS).length).toBeGreaterThanOrEqual(20);

    // Deterministic descending order + interactive task & /portal toggles
    const baseQueue = resolveAeoFixNextQueue({ taskPromoted: false, schemaShared: false });
    expect(baseQueue.map((c) => c.type)).toEqual([
      "cwv_lcp_poor",
      "duplicate_title",
      "canonical_off_origin",
      "missing_structured_data",
    ]);
    expect(baseQueue.filter((c) => c.sharedToPortal)).toHaveLength(2);
    expect(baseQueue.find((c) => c.interactiveTask)?.promotedToTask).toBe(false);

    const toggledQueue = resolveAeoFixNextQueue({ taskPromoted: true, schemaShared: true });
    expect(toggledQueue.filter((c) => c.sharedToPortal)).toHaveLength(3);
    expect(toggledQueue.find((c) => c.interactiveTask)?.promotedToTask).toBe(true);
    expect(toggledQueue.find((c) => c.interactiveShare)?.sharedToPortal).toBe(true);

    // Category filter matches accurately
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "all")),
    ).toHaveLength(5);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "entity")),
    ).toHaveLength(1);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "semantics")),
    ).toHaveLength(2);
    expect(
      PREVIEW_AEO_SIGNAL_ROWS.filter((r) => doesAeoSignalMatchCategory(r, "crawl_cwv")),
    ).toHaveLength(2);
  });

  test("matches exact 15 CockpitShell modules, CommandPalette hints, 5 mc-agent CLI subcommands, and Clerk RBAC lens", () => {
    const shellSrc = readFileSync(
      new URL("../src/components/layout/cockpit-shell.tsx", import.meta.url),
      "utf8",
    );
    const navEntries = [...shellSrc.matchAll(/\{\s*to:\s*"([^"]+)",\s*label:\s*"([^"]+)"\s*\}/g)].map(
      (m) => ({ to: m[1]!, label: m[2]! }),
    );
    expect(navEntries).toHaveLength(15);
    expect(COCKPIT_MODULES_LIST).toEqual(navEntries);

    const paletteSrc = readFileSync(
      new URL("../src/components/layout/command-palette.tsx", import.meta.url),
      "utf8",
    );
    for (const hint of COMMAND_PALETTE_HINTS) {
      expect(paletteSrc).toContain(`to: "${hint.to}"`);
      expect(paletteSrc).toContain(`keys: "${hint.keys}"`);
    }

    const agentMainRs = readFileSync(
      new URL("../../../apps/agent/src/main.rs", import.meta.url),
      "utf8",
    );
    expect(MC_AGENT_SURFACE_SUBCOMMANDS.map((c) => c.subcommand)).toEqual([
      "paths",
      "crawl",
      "heartbeat",
      "poll",
      "daemon",
    ]);
    for (const enumVariant of ["Paths", "Crawl", "Heartbeat", "Poll", "Daemon"]) {
      expect(agentMainRs).toContain(enumVariant);
    }

    expect(
      COCKPIT_ROLE_PERMISSIONS.filter((p) => isPermissionAllowedForRole(p, "admin")),
    ).toHaveLength(4);
    expect(
      COCKPIT_ROLE_PERMISSIONS.filter((p) => isPermissionAllowedForRole(p, "member")),
    ).toHaveLength(1);
    expect(PORTAL_BOUNDARY_ROWS.filter((r) => r.visibility === "Client-visible")).toHaveLength(2);
    expect(PORTAL_BOUNDARY_ROWS.filter((r) => r.visibility === "Agency-private")).toHaveLength(2);

    // Valid RFC-2606 webhook payload JSON matching convex/webhooks.ts shape
    const parsedEnvelope = JSON.parse(SAMPLE_WEBHOOK_ENVELOPE_JSON) as {
      source: string;
      at: number;
      payload: { origin: string };
    };
    expect(parsedEnvelope.source).toBe("mission-control");
    expect(typeof parsedEnvelope.at).toBe("number");
    expect(parsedEnvelope.payload.origin).toBe(AEO_SAMPLE_SITE.origin);

    // Plan parity & prototype-safe plan resolution
    expect(SURFACES_PLAN_OPTIONS.map((p) => p.priceMonthly)).toEqual([
      PLANS.starter.priceMonthly,
      PLANS.pro.priceMonthly,
      PLANS.enterprise.priceMonthly,
    ]);
    expect(resolveAeoSurfacesPreviewPlan("starter")).toBe("starter");
    expect(resolveAeoSurfacesPreviewPlan("enterprise")).toBe("enterprise");
    expect(resolveAeoSurfacesPreviewPlan(null)).toBe("pro");
    expect(resolveAeoSurfacesPreviewPlan("__proto__" as never)).toBe("pro");
  });
});

describe("Interactive pure-client Agency Switch & Launch Readiness Checklist (#migration-checklist) logic", () => {
  test("strictly allowlists checklist IDs & seat bands, rejects prototype keys, and mirrors PLANS", () => {
    expect(CHECKLIST_ITEM_IDS).toHaveLength(5);
    expect(MIGRATION_CHECKLIST_ITEMS).toHaveLength(5);
    expect(MIGRATION_SEAT_BANDS).toHaveLength(3);
    expect(MIGRATION_SEAT_BANDS.map((b) => [b.planId, b.plan.priceMonthly, b.plan.seats])).toEqual([
      ["starter", 99, 3],
      ["pro", 299, 15],
      ["enterprise", 699, 100],
    ]);

    for (const id of CHECKLIST_ITEM_IDS) {
      expect(isMigrationChecklistItemId(id)).toBe(true);
    }
    for (const bad of ["__proto__", "constructor", "prototype", "toString", "unknown", "", null, 7]) {
      expect(isMigrationChecklistItemId(bad)).toBe(false);
      expect(normalizeMigrationSeatBand(bad)).toBe("pro");
    }

    expect(
      normalizeChecklistItemIds([
        "webhooks_reporting",
        "__proto__",
        "clerk_seats",
        "clerk_seats",
        "constructor",
        "bad_item",
      ]),
    ).toEqual(["clerk_seats", "webhooks_reporting"]);

    const zero = evaluateMigrationReadiness([], "starter");
    expect(zero.checkedCount).toBe(0);
    expect(zero.percentComplete).toBe(0);
    expect(zero.stageId).toBe("starting");
    expect(zero.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[0]!.title);
    expect(zero.planId).toBe("starter");
    expect(zero.plan.priceMonthly).toBe(PLANS.starter.priceMonthly);

    const mid = evaluateMigrationReadiness(["clerk_seats", "portal_roster"], "pro");
    expect(mid.checkedCount).toBe(2);
    expect(mid.percentComplete).toBe(40);
    expect(mid.stageId).toBe("in_progress");
    expect(mid.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[2]!.title);
    expect(mid.planId).toBe("pro");
    expect(mid.plan.priceMonthly).toBe(PLANS.pro.priceMonthly);

    const nearly = evaluateMigrationReadiness(
      ["clerk_seats", "portal_roster", "mc_agent_host", "dual_crm_split"],
      "enterprise",
    );
    expect(nearly.checkedCount).toBe(4);
    expect(nearly.percentComplete).toBe(80);
    expect(nearly.stageId).toBe("nearly_ready");
    expect(nearly.nextStepTitle).toBe(MIGRATION_CHECKLIST_ITEMS[4]!.title);

    const done = evaluateMigrationReadiness(CHECKLIST_ITEM_IDS, "enterprise");
    expect(done.checkedCount).toBe(5);
    expect(done.percentComplete).toBe(100);
    expect(done.stageId).toBe("ready");
    expect(done.nextStepTitle).toBeNull();
    expect(done.planId).toBe("enterprise");
    expect(done.plan.priceMonthly).toBe(PLANS.enterprise.priceMonthly);
    expect(done.plan.seats).toBe(PLANS.enterprise.seats);

    // Non-iterable, string, boxed String, throwing & infinite iterable inputs fail closed
    const throwingIterable = {
      [Symbol.iterator]() {
        return {
          next(): IteratorResult<unknown> {
            throw new Error("hostile iterator");
          },
        };
      },
    };
    const infiniteIterable = {
      [Symbol.iterator]() {
        let count = 0;
        return {
          next(): IteratorResult<unknown> {
            count += 1;
            return { done: false, value: count === 1 ? "clerk_seats" : "unknown" };
          },
        };
      },
    };
    for (const nonIter of [
      null,
      undefined,
      42,
      true,
      false,
      "clerk_seats",
      new String("clerk_seats"),
      Symbol("steps"),
      {},
      Object.create(null),
      throwingIterable,
    ]) {
      expect(() => normalizeChecklistItemIds(nonIter)).not.toThrow();
      expect(normalizeChecklistItemIds(nonIter)).toEqual([]);
      expect(evaluateMigrationReadiness(nonIter, "pro").checkedCount).toBe(0);
    }
    expect(normalizeChecklistItemIds(infiniteIterable)).toEqual(["clerk_seats"]);
  });

  test("strictly validates #migration-checklist ?steps=/seats queries, share URLs across /docs & /for-agencies, and ?seats= bridges fail-closed", () => {
    expect(MIGRATION_CHECKLIST_ORIGIN).toBe("https://mc.hustlelaunch.com");
    expect(MIGRATION_CHECKLIST_HASH).toBe("migration-checklist");
    expect(MIGRATION_CHECKLIST_ROUTES).toEqual(["/docs", "/for-agencies"]);
    expect(DEFAULT_MIGRATION_CHECKLIST_ROUTE).toBe("/docs");

    expect(isMigrationChecklistRoute("/docs")).toBe(true);
    expect(isMigrationChecklistRoute("/for-agencies")).toBe(true);
    expect(isMigrationChecklistRoute("/pricing")).toBe(false);
    expect(isMigrationChecklistRoute("https://evil.example")).toBe(false);
    expect(isMigrationChecklistRoute("__proto__")).toBe(false);
    expect(normalizeMigrationChecklistRoute("/for-agencies")).toBe("/for-agencies");
    expect(normalizeMigrationChecklistRoute("https://evil.example")).toBe("/docs");

    // Canonical ordering regardless of input order
    expect(parseChecklistStepsParam("clerk_seats")).toEqual(["clerk_seats"]);
    expect(parseChecklistStepsParam("webhooks_reporting,mc_agent_host,clerk_seats")).toEqual([
      "clerk_seats",
      "mc_agent_host",
      "webhooks_reporting",
    ]);
    expect(
      parseChecklistStepsParam(
        "webhooks_reporting,dual_crm_split,mc_agent_host,portal_roster,clerk_seats",
      ),
    ).toEqual([...CHECKLIST_ITEM_IDS]);

    // Strict fail-closed rejection of duplicates, unknowns, whitespace, uppercase, oversized, control chars, arrays, prototype keys
    for (const badSteps of [
      "",
      "   ",
      ",clerk_seats",
      "clerk_seats,",
      "clerk_seats,,portal_roster",
      " clerk_seats",
      "clerk_seats ",
      "clerk_seats, portal_roster",
      "CLERK_SEATS",
      "clerk_seats,clerk_seats",
      "clerk_seats,portal_roster,clerk_seats",
      "clerk_seats,evil",
      "evil",
      "__proto__",
      "clerk_seats,__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "clerk_seats\n",
      "clerk_seats\x00",
      "<script>alert(1)</script>",
      "a".repeat(200),
      ["clerk_seats"],
      123,
      true,
      null,
      undefined,
      {},
      Object.create(null),
      Symbol("steps"),
    ]) {
      expect(parseChecklistStepsParam(badSteps)).toBeNull();
    }

    expect(serializeChecklistStepsParam(["mc_agent_host", "clerk_seats", "clerk_seats"])).toBe(
      "clerk_seats,mc_agent_host",
    );
    expect(serializeChecklistStepsParam("mc_agent_host,clerk_seats")).toBe(
      "clerk_seats,mc_agent_host",
    );
    expect(serializeChecklistStepsParam("clerk_seats,clerk_seats")).toBeNull();
    expect(serializeChecklistStepsParam([])).toBeNull();

    for (const validSeats of [1, 3, 12, 25, 100, 150, 500, "1", "12", "500"]) {
      expect(normalizeChecklistSeatsQuery(validSeats)).toBe(Number(validSeats));
    }
    for (const badSeats of [
      0,
      -5,
      -0,
      12.5,
      "012",
      "1e2",
      "+12",
      " 12 ",
      501,
      "__proto__",
      "evil",
      [12],
      null,
      undefined,
    ]) {
      expect(normalizeChecklistSeatsQuery(badSeats)).toBeNull();
    }

    // buildMigrationChecklistShareUrl across /docs and /for-agencies (canonical ordering, plan<->seats alignment, empty omission)
    expect(
      buildMigrationChecklistShareUrl({
        route: "/docs",
        steps: ["mc_agent_host", "clerk_seats", "clerk_seats", "__proto__"],
        plan: "pro",
        seats: 12,
        src: "docs_checklist",
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/docs?steps=clerk_seats%2Cmc_agent_host&plan=pro&seats=12&src=docs_checklist#migration-checklist",
    );
    expect(
      buildMigrationChecklistShareUrl({
        route: "/for-agencies",
        steps: ["portal_roster", "clerk_seats"],
        plan: "enterprise",
        seats: 150,
        src: "for_agencies_checklist",
      }),
    ).toBe(
      "https://mc.hustlelaunch.com/for-agencies?steps=clerk_seats%2Cportal_roster&plan=enterprise&seats=150&src=for_agencies_checklist#migration-checklist",
    );

    // Mismatched plan + seats aligns seats to plan so share links never contradict themselves
    expect(
      buildMigrationChecklistShareUrl({
        route: "/docs",
        steps: ["clerk_seats"],
        plan: "starter",
        seats: 25,
      }),
    ).toBe(
      `https://mc.hustlelaunch.com/docs?steps=clerk_seats&plan=starter&seats=${PLANS.starter.seats}#migration-checklist`,
    );

    // Empty steps omits `steps=` cleanly; completely empty/hostile input omits dangling `?`
    expect(
      buildMigrationChecklistShareUrl({
        route: "/for-agencies",
        steps: [],
        plan: "pro",
      }),
    ).toBe("https://mc.hustlelaunch.com/for-agencies?plan=pro#migration-checklist");
    expect(buildMigrationChecklistShareUrl()).toBe(
      "https://mc.hustlelaunch.com/docs#migration-checklist",
    );
    expect(buildMigrationChecklistShareUrl(null)).toBe(
      "https://mc.hustlelaunch.com/docs#migration-checklist",
    );
    const protoOpts = JSON.parse(
      '{"__proto__":{"route":"/for-agencies","steps":"clerk_seats","plan":"enterprise","seats":25},"route":"https://evil.example","steps":"__proto__","plan":"__proto__","seats":"-5","src":"evil@example.com"}',
    );
    expect(buildMigrationChecklistShareUrl(protoOpts)).toBe(
      "https://mc.hustlelaunch.com/docs#migration-checklist",
    );
    const throwingOpts = Object.defineProperty({}, "steps", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(buildMigrationChecklistShareUrl(throwingOpts)).toBe(
      "https://mc.hustlelaunch.com/docs#migration-checklist",
    );

    // buildMigrationChecklistBridgeSearches: seats-free ctaSearch, aligned ?seats= continuity
    const bridgeUnset = buildMigrationChecklistBridgeSearches({
      planId: "pro",
      src: "docs_checklist",
      seats: null,
    });
    expect(bridgeUnset.forwardedSeats).toBeNull();
    expect(bridgeUnset.ctaSearch).toEqual({ plan: "pro", src: "docs_checklist" });
    expect(bridgeUnset.pricingEstimatorSearch).toEqual({ plan: "pro", src: "docs_checklist" });
    expect(bridgeUnset.compareRoiSearch).toEqual({ plan: "pro", src: "docs_checklist" });

    const bridge12 = buildMigrationChecklistBridgeSearches({
      planId: "pro",
      src: "for_agencies_checklist",
      seats: 12,
    });
    expect(bridge12.forwardedSeats).toBe(12);
    expect(bridge12.ctaSearch).toEqual({ plan: "pro", src: "for_agencies_checklist" });
    expect("seats" in bridge12.ctaSearch).toBe(false);
    expect(bridge12.pricingEstimatorSearch).toEqual({
      plan: "pro",
      src: "for_agencies_checklist",
      seats: 12,
    });
    expect(bridge12.compareRoiSearch).toEqual({
      plan: "pro",
      src: "for_agencies_checklist",
      seats: 12,
    });

    const bridgeEnt150 = buildMigrationChecklistBridgeSearches({
      planId: "enterprise",
      src: "for_agencies_checklist",
      seats: 150,
    });
    expect(bridgeEnt150.forwardedSeats).toBe(150);
    expect(bridgeEnt150.pricingEstimatorSearch.seats).toBe(150);

    const bridgeMismatch = buildMigrationChecklistBridgeSearches({
      planId: "starter",
      src: "docs_checklist",
      seats: 25,
    });
    expect(bridgeMismatch.forwardedSeats).toBe(PLANS.starter.seats);
    expect(bridgeMismatch.compareRoiSearch.seats).toBe(PLANS.starter.seats);
  });

  test("formatMigrationChecklistMarkdown covers all stages, PLANS tiers, forged summaries, and adversarial/XSS/control-char safety", () => {
    const controlCharsRe = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r]/;
    const htmlTagRe = /<[a-z!/]|<\/?[a-z][^>]*>/i;
    const inlineAngleRe = /<|(?:^|[^^])(?<=.)>/m;
    const mdLinkRe = /\[[^\]]*\]\([^)]*\)/;
    const allowedDollars = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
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

    function assertSafeChecklistMarkdown(md: string) {
      expect(controlCharsRe.test(md)).toBe(false);
      expect(htmlTagRe.test(md)).toBe(false);
      expect(inlineAngleRe.test(md)).toBe(false);
      expect(mdLinkRe.test(md)).toBe(false);
      expect(/\b(wrr|mrr|arr)\b/i.test(md)).toBe(false);
      expect(
        /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i.test(
          md,
        ),
      ).toBe(false);
      expect(
        /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i.test(
          md,
        ),
      ).toBe(false);
      for (const brand of competitorBrands) {
        expect(md.toLowerCase()).not.toContain(brand);
      }
      for (const amt of md.match(dollarRe) ?? []) {
        expect(allowedDollars.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(md).toContain(
        `Starter: $${PLANS.starter.priceMonthly}/mo — up to ${PLANS.starter.seats} agency staff seats`,
      );
      expect(md).toContain(
        `Agency Pro: $${PLANS.pro.priceMonthly}/mo — up to ${PLANS.pro.seats} agency staff seats`,
      );
      expect(md).toContain(
        `Enterprise: $${PLANS.enterprise.priceMonthly}/mo — up to ${PLANS.enterprise.seats} agency staff seats`,
      );
      expect(md).toContain("Unlimited ($0/mo extra, outside Clerk staff seats)");
      expect(md).toContain("$0 per-page crawl fees");
      expect(md).toContain("- Reopen this readiness checklist: https://mc.hustlelaunch.com/");
      expect(md).toContain("#migration-checklist");
      expect(md).not.toMatch(/Reopen this readiness checklist:[^\n]*[?&]src=/);
      expect(md).toContain("https://mc.hustlelaunch.com/docs");
      expect(md).toContain("sales@hustlelaunch.com");
    }

    // 1. 0/5 starting (Starter)
    const zeroMd = formatMigrationChecklistMarkdown([], "starter");
    assertSafeChecklistMarkdown(zeroMd);
    expect(zeroMd).toContain("0 of 5 prerequisites confirmed (0%)");
    expect(zeroMd).toContain("Readiness stage: Not started");
    expect(zeroMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo (up to ${PLANS.starter.seats} Clerk-synced staff seats`);
    expect(zeroMd).toContain("### Completed Prerequisites (0 of 5)\n- None confirmed yet.");
    expect(zeroMd).toContain("### Remaining Prerequisites (5 of 5)");
    expect(zeroMd).toContain("/app/portal → /portal");
    expect(zeroMd).toContain(
      "- Reopen this readiness checklist: https://mc.hustlelaunch.com/docs?plan=starter#migration-checklist",
    );

    // 2. 2/5 in_progress (Agency Pro via summary object)
    const midSummary = evaluateMigrationReadiness(["clerk_seats", "portal_roster"], "pro");
    const midMd = formatMigrationChecklistMarkdown(midSummary);
    assertSafeChecklistMarkdown(midMd);
    expect(midMd).toContain("2 of 5 prerequisites confirmed (40%)");
    expect(midMd).toContain("Readiness stage: Core scope mapped");
    expect(midMd).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo (up to ${PLANS.pro.seats} Clerk-synced staff seats`);
    expect(midMd).toContain("### Completed Prerequisites (2 of 5)");
    expect(midMd).toContain("### Remaining Prerequisites (3 of 5)");
    expect(midMd).toContain(
      "- Reopen this readiness checklist: https://mc.hustlelaunch.com/docs?steps=clerk_seats%2Cportal_roster&plan=pro#migration-checklist",
    );

    // 2b. /for-agencies route option with seats + zero src leak
    const forAgenciesMd = formatMigrationChecklistMarkdown(midSummary, undefined, {
      route: "/for-agencies",
      seats: 12,
    });
    assertSafeChecklistMarkdown(forAgenciesMd);
    expect(forAgenciesMd).toContain(
      "- Reopen this readiness checklist: https://mc.hustlelaunch.com/for-agencies?steps=clerk_seats%2Cportal_roster&plan=pro&seats=12#migration-checklist",
    );

    // 3. 4/5 nearly_ready (Enterprise via summary + explicit plan override)
    const nearlySummary = evaluateMigrationReadiness(
      ["clerk_seats", "portal_roster", "mc_agent_host", "dual_crm_split"],
      "starter",
    );
    const nearlyMd = formatMigrationChecklistMarkdown(nearlySummary, "enterprise");
    assertSafeChecklistMarkdown(nearlyMd);
    expect(nearlyMd).toContain("4 of 5 prerequisites confirmed (80%)");
    expect(nearlyMd).toContain("Readiness stage: Nearly launch-ready");
    expect(nearlyMd).toContain(`Selected tier: Enterprise — $${PLANS.enterprise.priceMonthly}/mo (up to ${PLANS.enterprise.seats} Clerk-synced staff seats`);

    // 4. 5/5 ready
    const doneMd = formatMigrationChecklistMarkdown(CHECKLIST_ITEM_IDS, "enterprise");
    assertSafeChecklistMarkdown(doneMd);
    expect(doneMd).toContain("5 of 5 prerequisites confirmed (100%)");
    expect(doneMd).toContain("Readiness stage: Ready to launch today");
    expect(doneMd).toContain("None — all 5 launch prerequisites confirmed");
    expect(doneMd).toContain("### Remaining Prerequisites (0 of 5)");

    // 5. Forged summary derived fields are discarded and recomputed strictly from PLANS
    const forgedSummary = {
      checkedIds: ["clerk_seats"],
      checkedCount: 99,
      totalCount: 1,
      percentComplete: 999,
      stageId: "ready",
      stageLabel: "<script>alert(1)</script>",
      nextStepTitle: "[evil](https://evil.example)",
      planId: "starter",
      plan: { label: "Free Forever", priceMonthly: 1, seats: 9999, summary: "fake" },
      salesEmail: "evil@evil.example",
    };
    const recomputedMd = formatMigrationChecklistMarkdown(forgedSummary as never);
    assertSafeChecklistMarkdown(recomputedMd);
    expect(recomputedMd).toContain("1 of 5 prerequisites confirmed (20%)");
    expect(recomputedMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(recomputedMd).not.toContain("Free Forever");
    expect(recomputedMd).not.toContain("evil@evil.example");
    expect(recomputedMd).not.toContain("script");

    // 6. Adversarial non-iterable, string, null-proto, and __proto__ payloads fail closed
    const protoPayload = JSON.parse(
      '{"__proto__":{"planId":"enterprise","checkedIds":["clerk_seats"]},"checkedIds":"<script>","planId":"__proto__"}',
    ) as Record<string, unknown>;
    for (const badInput of [null, undefined, 42, "clerk_seats", Object.create(null), protoPayload]) {
      const safeMd = formatMigrationChecklistMarkdown(badInput as never, "<script>" as never);
      assertSafeChecklistMarkdown(safeMd);
      expect(safeMd).toContain("0 of 5 prerequisites confirmed (0%)");
      expect(safeMd).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
    }
  });
});

describe("RFC-2606 hygiene, zero runtime imports/leaks/XSS, explicit px typography, and 6/6 route wiring", () => {
  test("enforces RFC-2606 domains, zero unshipped AEO/compliance/secret/dollar leaks, zero XSS sinks, and explicit px typography", () => {
    const rfc2606UrlRe = /^https:\/\/(?:[a-z0-9-]+\.)+(?:example|example\.com)(?:\/[^\s]*)?$/;
    expect(AEO_SAMPLE_SITE.origin).toMatch(rfc2606UrlRe);
    expect(SAMPLE_WEBHOOK_TARGET).toMatch(rfc2606UrlRe);
    for (const row of PREVIEW_AEO_SIGNAL_ROWS) {
      expect(row.sampleUrl).toMatch(rfc2606UrlRe);
    }
    for (const c of PREVIEW_AEO_FIX_NEXT_CLUSTERS) {
      expect(c.sampleUrl).toMatch(rfc2606UrlRe);
    }

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;
    const excludedClientNamesRe = /\b(jennings|mack['’]?s\s+shack|king['’]?s\s+roofing|monarch)\b/i;
    const unshippedCertRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const secretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;
    const unshippedAeoClaimRe = /\b(gptbot|claudebot|perplexitybot|missing_sitemap|missing_robots_txt)\b/i;

    const fixtureText = JSON.stringify({
      AEO_PREVIEW_TAB_SPECS,
      AEO_SAMPLE_SITE,
      PREVIEW_AEO_SIGNAL_ROWS,
      PREVIEW_AEO_FIX_NEXT_CLUSTERS,
      SURFACES_PREVIEW_TAB_SPECS,
      COCKPIT_MODULES_LIST,
      COCKPIT_ROLE_PERMISSIONS,
      PORTAL_BOUNDARY_ROWS,
      MC_AGENT_SURFACE_SUBCOMMANDS,
      SAMPLE_WEBHOOK_TARGET,
      SAMPLE_WEBHOOK_ENVELOPE_JSON,
      WEBHOOK_GUARDRAILS,
      MIGRATION_CHECKLIST_ITEMS,
      MIGRATION_SEAT_BANDS,
    });
    for (const amt of fixtureText.match(dollarRe) ?? []) {
      expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
    }
    expect(proseDollarRe.test(fixtureText)).toBe(false);
    expect(internalRevenueLeakRe.test(fixtureText)).toBe(false);
    expect(excludedClientNamesRe.test(fixtureText)).toBe(false);
    expect(unshippedCertRe.test(fixtureText)).toBe(false);
    expect(secretLeakRe.test(fixtureText)).toBe(false);
    expect(unshippedAeoClaimRe.test(fixtureText)).toBe(false);
    expect(/signed https webhooks/i.test(fixtureText)).toBe(false);

    for (const relPath of [
      "../src/lib/aeo-surfaces-previews.ts",
      "../src/lib/migration-checklist.ts",
      "../src/components/marketing/aeo-surfaces-preview-widget.tsx",
      "../src/components/marketing/migration-readiness-checklist.tsx",
    ]) {
      const src = readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const amt of src.match(dollarRe) ?? []) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      expect(proseDollarRe.test(src)).toBe(false);
      expect(internalRevenueLeakRe.test(src)).toBe(false);
      expect(excludedClientNamesRe.test(src)).toBe(false);
      expect(unshippedCertRe.test(src)).toBe(false);
      expect(secretLeakRe.test(src)).toBe(false);
      expect(unshippedAeoClaimRe.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      expect(src).not.toMatch(/from\s+["']@clerk\//);
      expect(src).not.toMatch(/from\s+["']convex\//);
      expect(src).not.toMatch(/convex\/_generated/);
      expect(src).not.toMatch(/from\s+["']stripe["']/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toContain("sessionStorage");
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toContain("innerHTML");
      expect(src).not.toContain('inert=""');
    }

    const previewWidgetSrc = readFileSync(
      new URL("../src/components/marketing/aeo-surfaces-preview-widget.tsx", import.meta.url),
      "utf8",
    );
    expect(previewWidgetSrc).toContain('id="aeo-preview"');
    expect(previewWidgetSrc).toContain('id="surfaces-preview"');
    expect(previewWidgetSrc).toContain('role="tablist"');
    expect(previewWidgetSrc).toContain('role="tab"');
    expect(previewWidgetSrc).toContain('role="tabpanel"');
    expect(previewWidgetSrc).toContain("inert={activeTab !==");
    expect(previewWidgetSrc).toContain('to="/compare"');
    expect(previewWidgetSrc).toContain('hash="roi-worksheet"');
    expect(previewWidgetSrc).toContain("Benchmark your stack ROI");
    expect(previewWidgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    const checklistWidgetSrc = readFileSync(
      new URL("../src/components/marketing/migration-readiness-checklist.tsx", import.meta.url),
      "utf8",
    );
    const checklistLibSrc = readFileSync(
      new URL("../src/lib/migration-checklist.ts", import.meta.url),
      "utf8",
    );
    const fullForbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\b(?:window|globalThis|self|document)\.location\b/,
      /\bdocument\.execCommand\b/,
      /\bdocument\.referrer\b/,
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
    ];
    for (const sink of fullForbiddenSinks) {
      expect(checklistLibSrc).not.toMatch(sink);
      expect(checklistWidgetSrc).not.toMatch(sink);
    }
    expect(checklistLibSrc).not.toContain("@/");
    expect(checklistWidgetSrc).toContain('id="migration-checklist"');
    expect(checklistWidgetSrc).toContain('role="progressbar"');
    expect(checklistWidgetSrc).toContain("aria-valuetext=");
    expect(checklistWidgetSrc).toContain("formatMigrationChecklistMarkdown");
    expect(checklistWidgetSrc).toContain("buildMigrationChecklistShareUrl");
    expect(checklistWidgetSrc).toContain("buildMigrationChecklistBridgeSearches");
    expect(checklistWidgetSrc).toContain("Copy checklist link");
    expect(checklistWidgetSrc).toContain("Copied checklist link to clipboard");
    expect(checklistWidgetSrc).toContain("Copy readiness summary");
    expect(checklistWidgetSrc).toContain("Preview Markdown");
    expect(checklistWidgetSrc).toContain("Hide link");
    expect(checklistWidgetSrc).toContain("aria-expanded={linkFallbackOpen}");
    expect(checklistWidgetSrc).toContain("aria-controls={shareLinkPanelId}");
    expect(checklistWidgetSrc).toContain("requestAnimationFrame");
    expect(checklistWidgetSrc).toContain("cancelAnimationFrame");
    expect(checklistWidgetSrc).toContain("markdownCopyTimerRef");
    expect(checklistWidgetSrc).toContain("linkCopyTimerRef");
    expect(checklistWidgetSrc).toContain("!e.relatedTarget");
    expect(checklistWidgetSrc).toContain('e.key === "Escape"');
    expect(checklistWidgetSrc).toContain("border-zinc-500");
    expect(checklistWidgetSrc).toContain("dark:border-zinc-400");
    expect(checklistWidgetSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(checklistWidgetSrc).toContain("whitespace-normal");
    // Narrow right-column export panel button grid (never cramped sm:grid-cols-3)
    const exportSection = checklistWidgetSrc.split("Share internally with partners")[1] ?? "";
    expect(exportSection).toContain("sm:grid-cols-2 lg:grid-cols-1");
    expect(exportSection).toContain("sm:col-span-2 lg:col-span-1");
    expect(exportSection).not.toContain("sm:grid-cols-3");
    expect(checklistWidgetSrc).toContain('hash="plan-estimator"');
    expect(checklistWidgetSrc).toContain('hash="roi-worksheet"');
    expect(checklistWidgetSrc).toContain("<textarea");
    expect(checklistWidgetSrc).toContain("readOnly");
    expect(checklistWidgetSrc).toContain('aria-live="polite"');
    expect(checklistWidgetSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(checklistWidgetSrc).toContain("dark:focus-visible:outline-sky-400");
    expect(checklistWidgetSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
  });

  test("wires all 6/6 interactive previews across routes and embeds #migration-checklist on /docs and /for-agencies", () => {
    const aeoRoute = readFileSync(
      new URL("../src/routes/use-cases_.aeo-and-ai-search-audits.tsx", import.meta.url),
      "utf8",
    );
    expect(aeoRoute).toContain("AeoAuditPreviewWidget");
    expect(aeoRoute).toContain('attributionSource="use_case_aeo_preview"');
    expect(aeoRoute).toContain("useMarketingActivePlan");

    const surfacesRoute = readFileSync(
      new URL("../src/routes/use-cases_.multi-surface-agency-operations.tsx", import.meta.url),
      "utf8",
    );
    expect(surfacesRoute).toContain("MultiSurfacePreviewWidget");
    expect(surfacesRoute).toContain('attributionSource="use_case_surfaces_preview"');
    expect(surfacesRoute).toContain("useMarketingActivePlan");

    const docsRoute = readFileSync(new URL("../src/routes/docs.tsx", import.meta.url), "utf8");
    expect(docsRoute).toContain("MigrationReadinessChecklist");
    expect(docsRoute).toContain('attributionSource="docs_checklist"');
    expect(docsRoute).toContain('shareRoute="/docs"');
    expect(docsRoute).toContain("initialCheckedIds={initialChecklistSteps}");
    expect(docsRoute).toContain("seats={search.seats ?? null}");
    expect(docsRoute).toContain("useMarketingActivePlan");

    const forAgenciesRoute = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    expect(forAgenciesRoute).toContain("MigrationReadinessChecklist");
    expect(forAgenciesRoute).toContain('attributionSource="for_agencies_checklist"');
    expect(forAgenciesRoute).toContain('shareRoute="/for-agencies"');
    expect(forAgenciesRoute).toContain("initialCheckedIds={initialChecklistSteps}");
    expect(forAgenciesRoute).toContain("seats={hasConfiguredSeats ? sharedStaffSeats : null}");
    expect(forAgenciesRoute).toContain("incomingAttributionSource={search.src ?? null}");
    expect(forAgenciesRoute).toContain('genericHubSource="for_agencies"');

    const expectedHashes = [
      'hash="crawl-preview"',
      'hash="aeo-preview"',
      'hash="portal-preview"',
      'hash="crm-preview"',
      'hash="social-preview"',
      'hash="surfaces-preview"',
    ];
    for (const hubPath of ["../src/routes/use-cases.tsx", "../src/routes/pricing.tsx"]) {
      const hubSrc = readFileSync(new URL(hubPath, import.meta.url), "utf8");
      for (const h of expectedHashes) {
        expect(hubSrc).toContain(h);
      }
    }
  });
});
