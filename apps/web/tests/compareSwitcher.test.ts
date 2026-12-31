import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import { COMPARE_LIST, type CompareSlug } from "../src/lib/marketing-content";
import {
  buildCompareHubSearch,
  COMPARE_CARD_QUICK_JUMP_HASH,
  COMPARE_CATEGORY_QUERY_GROUPS,
  COMPARE_CATEGORY_QUERY_IDS,
  COMPARE_FILTER_GROUPS,
  COMPARE_FILTER_IDS,
  COMPARE_HUB_GRID_HASH,
  COMPARE_NEXT_GUIDE_LIST,
  filterCompares,
  getCompareFilterCount,
  getNextCompareGuide,
  isCompareCategoryQueryId,
  isCompareFilterId,
  isCompareInFilter,
  MAX_CLIENT_LOCATIONS,
  MIN_CLIENT_LOCATIONS,
  normalizeCompareCategoryQuery,
  normalizeCompareFilterId,
  normalizeCompareLocationsQuery,
  normalizeCompareSeatsQuery,
  validateCompareHubSearch,
} from "../src/lib/compare-switcher";
import {
  MAX_STAFF_SEATS_INPUT,
  MIN_STAFF_SEATS,
  parseStrictBoundedInt,
} from "../src/lib/plan-estimator";

const DOLLAR_RE = /\$\s*\d[\d,]*(?:\.\d+)?/g;
const PROSE_DOLLAR_RE = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
const FABRICATED_ROI_PCT_RE = /\b\d+(?:\.\d+)?\s*%\s*(?:roi|savings?|faster|reduction|boost|lift)\b/i;
const INTERNAL_METRICS_RE = /\b(wrr|mrr|arr)\b/i;
const EXCLUDED_CLIENTS_RE =
  /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
const UNSHIPPED_CERTS_RE =
  /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
const SECRET_LEAK_RE =
  /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\b(?:re|org|user|ins|app)_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,}\b|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|MC_AGENT_SECRET|MC_TRIGGER_SECRET|VERCEL_TOKEN|BEGIN PRIVATE KEY|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;

const ALLOWED_DOLLARS = new Set([
  "$0",
  `$${PLANS.starter.priceMonthly}`,
  `$${PLANS.pro.priceMonthly}`,
  `$${PLANS.enterprise.priceMonthly}`,
]);

describe("/compare interactive replaced-tool category switcher & /compare/* #migration rollout bridges", () => {
  test("partitions all 8/8 COMPARE_LIST guides 1:1 with zero duplicates/gaps and preserves canonical order", () => {
    expect(COMPARE_LIST).toHaveLength(8);
    expect(COMPARE_FILTER_IDS).toEqual([
      "all",
      "seo_crawlers",
      "local_seo",
      "crm_portals",
      "social_delivery",
    ]);
    expect(COMPARE_FILTER_GROUPS).toHaveLength(5);
    expect(COMPARE_CARD_QUICK_JUMP_HASH).toBe("migration");

    const canonicalSlugs = COMPARE_LIST.map((item) => item.slug);
    expect(filterCompares("all").map((item) => item.slug)).toEqual(canonicalSlugs);
    expect(getCompareFilterCount("all")).toBe(8);

    const expectedCounts = {
      all: 8,
      seo_crawlers: 2,
      local_seo: 1,
      crm_portals: 3,
      social_delivery: 2,
    } as const;

    const partitionedSlugs: CompareSlug[] = [];
    for (const group of COMPARE_FILTER_GROUPS) {
      expect(getCompareFilterCount(group.id)).toBe(expectedCounts[group.id]);
      expect(group.label.length).toBeGreaterThan(2);
      expect(group.summary.length).toBeGreaterThan(20);
      if (group.id === "all") continue;

      const filtered = filterCompares(group.id).map((item) => item.slug);
      expect(filtered).toEqual([...group.slugs]);

      // Canonical order check: indices in COMPARE_LIST are strictly increasing
      const canonicalIndices = filtered.map((slug) => canonicalSlugs.indexOf(slug));
      for (let i = 1; i < canonicalIndices.length; i += 1) {
        expect(canonicalIndices[i]!).toBeGreaterThan(canonicalIndices[i - 1]!);
      }

      for (const slug of group.slugs) {
        expect(isCompareInFilter(slug, group.id)).toBe(true);
        expect(isCompareInFilter(slug, "all")).toBe(true);
        for (const other of COMPARE_FILTER_GROUPS) {
          if (other.id !== "all" && other.id !== group.id) {
            expect(isCompareInFilter(slug, other.id)).toBe(false);
          }
        }
        partitionedSlugs.push(slug);
      }
    }

    // Disjoint exact 8/8 bijection across all non-"all" categories
    expect(partitionedSlugs).toHaveLength(8);
    expect(new Set(partitionedSlugs)).toEqual(new Set(canonicalSlugs));
  });

  test("fails closed on hostile, XSS, non-string, and prototype-pollution filter IDs and slugs", () => {
    for (const id of COMPARE_FILTER_IDS) {
      expect(isCompareFilterId(id)).toBe(true);
      expect(normalizeCompareFilterId(` ${id.toUpperCase()} `)).toBe(id);
    }

    const hostileValues: ReadonlyArray<unknown> = [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "unknown_category",
      "<script>alert(1)</script>",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      Symbol("filter"),
      Object.create(null),
      {},
      [],
    ];

    for (const bad of hostileValues) {
      expect(isCompareFilterId(bad)).toBe(false);
      expect(normalizeCompareFilterId(bad)).toBe("all");
      expect(filterCompares(bad)).toHaveLength(8);
      expect(getCompareFilterCount(bad)).toBe(8);
      expect(isCompareInFilter("mission-control-os-vs-screaming-frog-and-semrush", bad)).toBe(true);
      // Hostile/unknown/non-string slugs ALWAYS return false even under "all"
      expect(isCompareInFilter(bad, "all")).toBe(false);
      expect(isCompareInFilter(bad, "seo_crawlers")).toBe(false);
    }
  });

  test("strictly allowlists non-'all' ?category= deep-links in validateCompareHubSearch & buildCompareHubSearch fail-closed", () => {
    expect(COMPARE_HUB_GRID_HASH).toBe("comparisons");
    expect(COMPARE_CATEGORY_QUERY_IDS).toEqual([
      "seo_crawlers",
      "local_seo",
      "crm_portals",
      "social_delivery",
    ]);
    expect(COMPARE_CATEGORY_QUERY_GROUPS.map((g) => g.id)).toEqual([...COMPARE_CATEGORY_QUERY_IDS]);

    for (const id of COMPARE_CATEGORY_QUERY_IDS) {
      expect(isCompareCategoryQueryId(id)).toBe(true);
      expect(normalizeCompareCategoryQuery(id)).toBe(id);
      expect(validateCompareHubSearch({ category: id })).toEqual({ category: id });
      expect(
        validateCompareHubSearch({ plan: "PRO", src: "pricing", category: id, rogue: "dropped" }),
      ).toEqual({
        plan: "pro",
        src: "pricing",
        category: id,
      });
      expect(
        validateCompareHubSearch({ plan: "starter", from: "for_agencies", category: id }),
      ).toEqual({
        plan: "starter",
        src: "for_agencies",
        category: id,
      });
      expect(buildCompareHubSearch("pro", "use_cases", id)).toEqual({
        plan: "pro",
        src: "use_cases",
        category: id,
      });
    }

    // "all", whitespace, mixed/uppercase, arrays, unknown strings, non-strings, and prototype keys fail closed
    const rejectedCategories: ReadonlyArray<unknown> = [
      "all",
      "ALL",
      " seo_crawlers ",
      "seo_crawlers ",
      " seo_crawlers",
      "SEO_CRAWLERS",
      "Seo_Crawlers",
      "Local_Seo",
      ["seo_crawlers"],
      ["seo_crawlers", "local_seo"],
      "invalid-evil-param",
      "<script>alert(1)</script>",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      {},
      Object.create(null),
    ];

    for (const bad of rejectedCategories) {
      expect(isCompareCategoryQueryId(bad)).toBe(false);
      expect(normalizeCompareCategoryQuery(bad)).toBeNull();
      const validated = validateCompareHubSearch({ plan: "pro", src: "pricing", category: bad });
      expect(validated).toEqual({ plan: "pro", src: "pricing" });
      expect("category" in validated).toBe(false);
      const built = buildCompareHubSearch("pro", "pricing", bad as never);
      expect(built).toEqual({ plan: "pro", src: "pricing" });
      expect("category" in built).toBe(false);
    }

    // Case-variant keys, non-object/array inputs, null-prototype objects, and __proto__ JSON payloads
    expect(validateCompareHubSearch({ CATEGORY: "seo_crawlers", plan: "pro" })).toEqual({
      plan: "pro",
    });
    expect(validateCompareHubSearch(null as never)).toEqual({});
    expect(validateCompareHubSearch(undefined as never)).toEqual({});
    expect(validateCompareHubSearch(["seo_crawlers"] as never)).toEqual({});
    expect(validateCompareHubSearch("seo_crawlers" as never)).toEqual({});

    const nullProto = Object.assign(Object.create(null), {
      plan: "enterprise",
      src: "for_agencies",
      category: "crm_portals",
    }) as Record<string, unknown>;
    const validatedNullProto = validateCompareHubSearch(nullProto);
    expect(validatedNullProto).toEqual({
      plan: "enterprise",
      src: "for_agencies",
      category: "crm_portals",
    });
    expect(Object.getPrototypeOf(validatedNullProto)).toBe(Object.prototype);

    const protoPayload = JSON.parse(
      '{"__proto__":{"category":"seo_crawlers","plan":"pro","src":"pricing","polluted":true}}',
    ) as Record<string, unknown>;
    const sanitized = validateCompareHubSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();
  });

  test("validates bounded canonical integer ?seats= and ?locations= fail-closed in validateCompareHubSearch & buildCompareHubSearch", () => {
    // Shared strict integer parser rejects negative bounds
    expect(parseStrictBoundedInt(5, -1, 10)).toBeNull();
    expect(parseStrictBoundedInt(5, 10, 1)).toBeNull();

    // Exact boundary and canonical integer acceptance
    expect(normalizeCompareSeatsQuery(MIN_STAFF_SEATS)).toBe(1);
    expect(normalizeCompareSeatsQuery("1")).toBe(1);
    expect(normalizeCompareSeatsQuery(12)).toBe(12);
    expect(normalizeCompareSeatsQuery("12")).toBe(12);
    expect(normalizeCompareSeatsQuery(MAX_STAFF_SEATS_INPUT)).toBe(500);
    expect(normalizeCompareSeatsQuery("500")).toBe(500);

    expect(normalizeCompareLocationsQuery(MIN_CLIENT_LOCATIONS)).toBe(1);
    expect(normalizeCompareLocationsQuery("1")).toBe(1);
    expect(normalizeCompareLocationsQuery(25)).toBe(25);
    expect(normalizeCompareLocationsQuery("25")).toBe(25);
    expect(normalizeCompareLocationsQuery(MAX_CLIENT_LOCATIONS)).toBe(500);
    expect(normalizeCompareLocationsQuery("500")).toBe(500);

    // Combined plan, src, category, seats, locations, tools, and unknown/PII-key stripping
    expect(
      validateCompareHubSearch({
        plan: "PRO",
        src: "compare_roi_worksheet",
        category: "local_seo",
        seats: 12,
        locations: "25",
        tools: "delivery_pm,seo_crawler",
        seo_crawler: 500,
        hourlyRateUsd: 150,
        email: "pii@agency.example",
      }),
    ).toEqual({
      plan: "pro",
      src: "compare_roi_worksheet",
      category: "local_seo",
      seats: 12,
      locations: 25,
      tools: "seo_crawler,delivery_pm",
    });
    expect(
      buildCompareHubSearch("pro", "pricing_roi_worksheet", "seo_crawlers", {
        seats: 12,
        locations: "25",
        tools: ["delivery_pm", "seo_crawler", "delivery_pm"],
      }),
    ).toEqual({
      plan: "pro",
      src: "pricing_roi_worksheet",
      category: "seo_crawlers",
      seats: 12,
      locations: 25,
      tools: "seo_crawler,delivery_pm",
    });
    expect(buildCompareHubSearch("pro", "compare", "all", { seats: 20 })).toEqual({
      plan: "pro",
      src: "compare",
      seats: 20,
    });

    // Reject duplicate, unknown, whitespace, oversized, array, control-char & prototype `?tools=` payloads on /compare
    for (const badTools of [
      "",
      "seo_crawler,seo_crawler",
      "seo_crawler,evil",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      " seo_crawler ",
      "SEO_CRAWLER",
      ["seo_crawler"],
      "a".repeat(200),
      "seo_crawler\x00",
    ]) {
      const validatedTools = validateCompareHubSearch({
        plan: "pro",
        seats: 12,
        tools: badTools,
      });
      expect(validatedTools).toEqual({ plan: "pro", seats: 12 });
      expect("tools" in validatedTools).toBe(false);
    }

    const rejectedInts: ReadonlyArray<unknown> = [
      0,
      "0",
      -0,
      -1,
      "-5",
      12.5,
      "12.5",
      "12.0",
      "00",
      "01",
      "012",
      "007",
      "1e2",
      "1E2",
      "+12",
      " 12 ",
      "12 ",
      " 12",
      "12abc",
      501,
      "501",
      999999,
      "invalid-evil-param",
      "<script>alert(1)</script>",
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "",
      "   ",
      null,
      undefined,
      true,
      false,
      [12],
      ["12"],
      {},
      Object.create(null),
      Symbol("seats"),
    ];

    for (const bad of rejectedInts) {
      expect(normalizeCompareSeatsQuery(bad)).toBeNull();
      expect(normalizeCompareLocationsQuery(bad)).toBeNull();
      const validated = validateCompareHubSearch({
        plan: "pro",
        src: "compare",
        category: "local_seo",
        seats: bad,
        locations: bad,
      });
      expect(validated).toEqual({ plan: "pro", src: "compare", category: "local_seo" });
      expect("seats" in validated).toBe(false);
      expect("locations" in validated).toBe(false);

      const built = buildCompareHubSearch("pro", "compare", "local_seo", {
        seats: bad,
        locations: bad,
      });
      expect(built).toEqual({ plan: "pro", src: "compare", category: "local_seo" });
      expect("seats" in built).toBe(false);
      expect("locations" in built).toBe(false);
    }

    // Case-variant keys and hostile scenario argument in buildCompareHubSearch
    expect(validateCompareHubSearch({ SEATS: 12, LOCATIONS: 25, plan: "pro" })).toEqual({
      plan: "pro",
    });
    const protoScenario = JSON.parse(
      '{"__proto__":{"seats":20,"locations":50,"polluted":true}}',
    ) as Record<string, unknown>;
    expect(validateCompareHubSearch(protoScenario)).toEqual({});
    expect(buildCompareHubSearch(null, null, null, protoScenario as never)).toEqual({});
    expect(buildCompareHubSearch(null, null, null, [12] as never)).toEqual({});
  });

  test("COMPARE_NEXT_GUIDE_LIST & getNextCompareGuide form a prototype-safe 8/8 single-cycle bijection across COMPARE_LIST", () => {
    const canonicalSlugs = COMPARE_LIST.map((item) => item.slug);
    expect(COMPARE_NEXT_GUIDE_LIST).toHaveLength(8);

    const fromSlugs = COMPARE_NEXT_GUIDE_LIST.map((item) => item.fromSlug);
    const nextSlugs = COMPARE_NEXT_GUIDE_LIST.map((item) => item.nextSlug);
    expect(new Set(fromSlugs)).toEqual(new Set(canonicalSlugs));
    expect(new Set(nextSlugs)).toEqual(new Set(canonicalSlugs));
    expect(COMPARE_NEXT_GUIDE_LIST.map((item) => item.stepNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    // Walk the single 8-cycle starting from screaming-frog-and-semrush
    const visited: CompareSlug[] = [];
    let cursor: CompareSlug = "mission-control-os-vs-screaming-frog-and-semrush";
    for (let i = 0; i < 8; i++) {
      const resolved = getNextCompareGuide(cursor);
      expect(resolved).not.toBeNull();
      expect(resolved!.fromSlug).toBe(cursor);
      expect(resolved!.nextSlug).not.toBe(cursor);
      expect(resolved!.nextSpec.slug).toBe(resolved!.nextSlug);
      expect(COMPARE_CATEGORY_QUERY_IDS).toContain(resolved!.categoryId);
      expect(COMPARE_FILTER_IDS).toContain(resolved!.categoryId);
      expect(isCompareInFilter(cursor, resolved!.categoryId)).toBe(true);
      expect(resolved!.categoryGroup.id).toBe(resolved!.categoryId);
      expect(resolved!.totalSteps).toBe(8);
      expect(resolved!.handoffReason.length).toBeGreaterThan(40);
      expect(PROSE_DOLLAR_RE.test(resolved!.handoffReason)).toBe(false);
      expect(FABRICATED_ROI_PCT_RE.test(resolved!.handoffReason)).toBe(false);
      expect(INTERNAL_METRICS_RE.test(resolved!.handoffReason)).toBe(false);
      expect(EXCLUDED_CLIENTS_RE.test(resolved!.handoffReason)).toBe(false);
      expect(UNSHIPPED_CERTS_RE.test(resolved!.handoffReason)).toBe(false);
      expect(SECRET_LEAK_RE.test(resolved!.handoffReason)).toBe(false);
      expect(/signed https webhooks/i.test(resolved!.handoffReason)).toBe(false);
      for (const amt of resolved!.handoffReason.match(DOLLAR_RE) ?? []) {
        expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
      visited.push(cursor);
      cursor = resolved!.nextSlug;
    }
    expect(new Set(visited)).toEqual(new Set(canonicalSlugs));
    expect(cursor).toBe("mission-control-os-vs-screaming-frog-and-semrush");

    // Prototype-safe fail-closed rejection on hostile/unknown/non-string slugs
    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "unknown-guide",
      " mission-control-os-vs-screaming-frog-and-semrush ",
      "MISSION-CONTROL-OS-VS-SCREAMING-FROG-AND-SEMRUSH",
      "",
      null,
      undefined,
      123,
      true,
      {},
      [],
      Object.create(null),
      Symbol("slug"),
    ]) {
      expect(getNextCompareGuide(bad)).toBeNull();
    }
  });

  test("enforces SSR default 'all', URL-synced ?category= toolbar, quick links, #migration bridges, and static hygiene", () => {
    const switcherLibSrc = readFileSync(
      new URL("../src/lib/compare-switcher.ts", import.meta.url),
      "utf8",
    );
    const compareRouteSrc = readFileSync(
      new URL("../src/routes/compare.tsx", import.meta.url),
      "utf8",
    );
    const compareDetailSrc = readFileSync(
      new URL("../src/components/marketing/compare-detail-view.tsx", import.meta.url),
      "utf8",
    );
    const quickLinksSrc = readFileSync(
      new URL("../src/components/marketing/compare-category-quick-links.tsx", import.meta.url),
      "utf8",
    );
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
      "utf8",
    );
    const pricingSrc = readFileSync(new URL("../src/routes/pricing.tsx", import.meta.url), "utf8");
    const useCasesSrc = readFileSync(
      new URL("../src/routes/use-cases.tsx", import.meta.url),
      "utf8",
    );

    const forbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bwindow\.open\b/,
      /\blocation\.(?:href|assign|replace)\b/,
      /\b(?:window|globalThis|self|document)\.location\b/,
      /\bdocument\.execCommand\b/,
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

    for (const sink of forbiddenSinks) {
      expect(switcherLibSrc).not.toMatch(sink);
      expect(compareRouteSrc).not.toMatch(sink);
      expect(compareDetailSrc).not.toMatch(sink);
      expect(quickLinksSrc).not.toMatch(sink);
    }

    for (const src of [switcherLibSrc, compareRouteSrc, compareDetailSrc, quickLinksSrc]) {
      expect(PROSE_DOLLAR_RE.test(src)).toBe(false);
      expect(FABRICATED_ROI_PCT_RE.test(src)).toBe(false);
      expect(INTERNAL_METRICS_RE.test(src)).toBe(false);
      expect(EXCLUDED_CLIENTS_RE.test(src)).toBe(false);
      expect(UNSHIPPED_CERTS_RE.test(src)).toBe(false);
      expect(SECRET_LEAK_RE.test(src)).toBe(false);
      expect(/signed https webhooks/i.test(src)).toBe(false);
      for (const amt of src.match(DOLLAR_RE) ?? []) {
        expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
      }
    }

    // Pure module must not import React or path aliases
    expect(switcherLibSrc).not.toMatch(/from\s+["']react/);
    expect(switcherLibSrc).not.toContain("@/");
    expect(switcherLibSrc).toContain('from "./marketing-content"');
    expect(switcherLibSrc).toContain('from "./plan-intent"');

    // /compare route: fail-closed validateCompareHubSearch, static canonical /compare, URL-driven filter & seats/locations, zero scroll jump
    expect(compareRouteSrc).toContain("validateSearch: validateCompareHubSearch");
    expect(compareRouteSrc).toContain("validateCompareHubSearch(Route.useSearch()");
    expect(compareRouteSrc).toContain("prevUrlSeatsRef");
    expect(compareRouteSrc).toContain("validateCompareHubSearch(prev");
    expect(compareRouteSrc).toContain("tools: safePrev.tools");
    expect(compareRouteSrc).toContain('shareRoute="/compare"');
    expect(compareRouteSrc).toContain("initialToolIds={initialStackTools}");
    expect(compareRouteSrc).toContain("initialClientLocations={search.locations ?? null}");
    expect(compareRouteSrc).toContain("activeCategory={search.category ?? null}");
    expect(compareRouteSrc).toContain('path: "/compare"');
    expect(compareRouteSrc).toContain('const activeFilter: CompareFilterId = search.category ?? "all";');
    expect(compareRouteSrc).toContain("const navigate = Route.useNavigate();");
    expect(compareRouteSrc).toContain("prevFilterRef");
    expect(compareRouteSrc).toContain("hash: undefined");
    expect(compareRouteSrc).toContain("hashScrollIntoView: false");
    expect(compareRouteSrc).toContain("resetScroll: false");
    expect(compareRouteSrc).toContain("replace: opts?.replace ?? false");
    expect(compareRouteSrc).toContain("replace: true");
    expect(compareRouteSrc).toContain('id="comparisons"');
    expect(compareRouteSrc).toContain('useState<string>("")');
    expect(compareRouteSrc).toContain('role="toolbar"');
    expect(compareRouteSrc).toContain("tabIndex={isActive ? 0 : -1}");
    expect(compareRouteSrc).toContain("aria-pressed={isActive}");
    expect(compareRouteSrc).toContain("dark:focus-visible:outline-white");
    expect(compareRouteSrc).toContain('e.key === "ArrowRight"');
    expect(compareRouteSrc).toContain('e.key === "ArrowLeft"');
    expect(compareRouteSrc).toContain('e.key === "Home"');
    expect(compareRouteSrc).toContain('e.key === "End"');
    expect(compareRouteSrc).toContain("e.preventDefault()");
    expect(compareRouteSrc).toContain('aria-live="polite"');
    expect(compareRouteSrc).toContain('count === 1 ? "comparison" : "comparisons"');
    expect(compareRouteSrc).toContain("hash={COMPARE_CARD_QUICK_JUMP_HASH}");
    expect(compareRouteSrc).toContain("for {item.competitorsLabel}");
    expect(compareRouteSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    // CompareCategoryQuickLinks: explicit px typography, >= 44px tap targets, singularized SR text, mounted on 3 hub pages
    expect(quickLinksSrc).toContain("COMPARE_CATEGORY_QUERY_GROUPS");
    expect(quickLinksSrc).toContain("hash={COMPARE_HUB_GRID_HASH}");
    expect(quickLinksSrc).toContain("buildCompareHubSearch(selectedPlan, attributionSource, group.id)");
    expect(quickLinksSrc).toContain("min-h-[44px]");
    expect(quickLinksSrc).toContain("whitespace-normal");
    expect(quickLinksSrc).toContain('count === 1 ? "comparison" : "comparisons"');
    expect(quickLinksSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(quickLinksSrc).toContain("dark:focus-visible:outline-sky-400");
    expect(quickLinksSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    expect(forAgenciesSrc).toContain("<CompareCategoryQuickLinks");
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies"');
    expect(forAgenciesSrc).toContain("COMPARE_LIST.map");
    expect(pricingSrc).toContain("<CompareCategoryQuickLinks");
    expect(pricingSrc).toContain('attributionSource="pricing"');
    expect(pricingSrc).toContain("COMPARE_LIST.map");
    expect(useCasesSrc).toContain("<CompareCategoryQuickLinks");
    expect(useCasesSrc).toContain('attributionSource="use_cases"');

    // Stacked summary bar has zero interactive elements inside
    const summaryBlock = compareRouteSrc
      .split("Stacked single-cell summary bar")[1]!
      .split('role="status"')[0]!;
    expect(summaryBlock).not.toContain("<Link");
    expect(summaryBlock).not.toContain("<a ");
    expect(summaryBlock).not.toContain("<button");
    expect(summaryBlock).not.toContain("<input");

    // /compare/* #migration Rollout & Local-Agent Next Steps bridge bar across all 8/8 guides
    const migrationSection = compareDetailSrc
      .split('id="migration"')[1]!
      .split('id="compare-pricing"')[0]!;
    expect(migrationSection).toContain("Rollout &amp; local-agent next steps");
    expect(migrationSection).toContain("<h3");
    expect(migrationSection).toContain('to="/for-agencies"');
    expect(migrationSection).toContain('hash="onboarding-timeline"');
    expect(migrationSection).toContain("search={forAgenciesTimelineSearch}");
    expect(migrationSection).toContain('to="/docs"');
    expect(migrationSection).toContain('hash="cli-builder"');
    expect(migrationSection).toContain('hash="migration-checklist"');
    expect(migrationSection).toContain("search={migrationBridgeSearch}");
    expect(migrationSection).toContain("search={docsChecklistSearch}");
    expect(migrationSection).toContain('to="/security"');
    expect(migrationSection).toContain('hash="security-inspector"');
    expect(migrationSection).toContain("search={securityInspectorSearch}");
    expect(migrationSection).toContain("whitespace-normal");
    expect(migrationSection).not.toContain("whitespace-nowrap");
    expect(compareDetailSrc).toContain(
      'normalizePlanAttributionSource(spec.attributionSource) ?? "compare"',
    );

    // /compare/* #next-comparison deterministic cross-guide bridge & deduped sibling cards across all 8/8 guides
    expect(compareDetailSrc).toContain('id="next-comparison"');
    expect(compareDetailSrc).toContain("Next guide in your comparison");
    expect(compareDetailSrc).toContain("getNextCompareGuide(spec.slug)");
    expect(compareDetailSrc).toContain("normalizePlanIntent(selectedPlan)");
    expect(compareDetailSrc).toContain("excludedSiblingSlugs");
    expect(compareDetailSrc).toContain("buildCompareDetailBridgeSearches");
    expect(compareDetailSrc).toContain("hash={COMPARE_HUB_GRID_HASH}");
    expect(compareDetailSrc).toContain('hash="roi-worksheet"');
    expect(compareDetailSrc).toContain('hash="plan-estimator"');
    expect(compareDetailSrc).toContain("border-zinc-500");
    expect(compareDetailSrc).toContain("dark:border-zinc-400");
  });
});
