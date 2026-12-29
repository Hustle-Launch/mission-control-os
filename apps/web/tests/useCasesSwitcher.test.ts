import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLANS } from "../convex/lib/plans";
import { USE_CASE_LIST, type UseCaseSlug } from "../src/lib/marketing-content";
import {
  buildUseCasesHubSearch,
  filterUseCases,
  getNextUseCaseRollout,
  getUseCaseFilterCount,
  isUseCaseFilterId,
  isUseCaseGoalQueryId,
  isUseCaseInFilter,
  normalizeUseCaseFilterId,
  normalizeUseCaseGoalQuery,
  USE_CASE_FILTER_GROUPS,
  USE_CASE_FILTER_IDS,
  USE_CASE_GOAL_QUERY_GROUPS,
  USE_CASE_GOAL_QUERY_IDS,
  USE_CASE_HUB_GRID_HASH,
  USE_CASE_NEXT_WORKFLOW_LIST,
  USE_CASE_PREVIEW_LINKS,
  validateUseCasesHubSearch,
} from "../src/lib/use-case-switcher";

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

describe("/use-cases interactive workflow switcher, ?goal= deep-linking & preview taxonomy", () => {
  test("partitions all 6 real use cases 1:1 with zero duplicates or gaps and maps all 6 preview hashes", () => {
    expect(USE_CASE_LIST).toHaveLength(6);
    expect(USE_CASE_FILTER_IDS).toEqual(["all", "seo_aeo", "portal_reporting", "crm_ops"]);
    expect(USE_CASE_FILTER_GROUPS).toHaveLength(4);

    const canonicalSlugs = USE_CASE_LIST.map((uc) => uc.slug);
    expect(filterUseCases("all").map((uc) => uc.slug)).toEqual(canonicalSlugs);
    expect(getUseCaseFilterCount("all")).toBe(6);

    // Non-"all" goal groups form a disjoint exact partition of all 6 use cases
    const partitionedSlugs: UseCaseSlug[] = [];
    for (const group of USE_CASE_FILTER_GROUPS) {
      if (group.id === "all") continue;
      expect(group.slugs.length).toBeGreaterThan(0);
      expect(getUseCaseFilterCount(group.id)).toBe(group.slugs.length);
      expect(filterUseCases(group.id).map((uc) => uc.slug)).toEqual([...group.slugs]);
      for (const slug of group.slugs) {
        expect(isUseCaseInFilter(slug, group.id)).toBe(true);
        expect(isUseCaseInFilter(slug, "all")).toBe(true);
        for (const other of USE_CASE_FILTER_GROUPS) {
          if (other.id !== "all" && other.id !== group.id) {
            expect(isUseCaseInFilter(slug, other.id)).toBe(false);
          }
        }
        partitionedSlugs.push(slug);
      }
    }
    expect(partitionedSlugs).toHaveLength(6);
    expect(new Set(partitionedSlugs)).toEqual(new Set(canonicalSlugs));

    // Exact 1:1 preview hash mapping for all 6 use cases
    const expectedPreviewHashes = {
      "local-seo-audits": "crawl-preview",
      "aeo-and-ai-search-audits": "aeo-preview",
      "agency-client-portal": "portal-preview",
      "dual-agency-and-client-crm": "crm-preview",
      "social-approvals-and-reporting": "social-preview",
      "multi-surface-agency-operations": "surfaces-preview",
    } as const;

    for (const uc of USE_CASE_LIST) {
      const preview = USE_CASE_PREVIEW_LINKS[uc.slug];
      expect(preview).toBeDefined();
      expect(preview.hash).toBe(expectedPreviewHashes[uc.slug]);
      expect(preview.label.length).toBeGreaterThan(5);
    }
  });

  test("fails closed to 'all' (all 6 cards) on hostile, XSS, non-string, and prototype-key filter values and slugs", () => {
    for (const id of USE_CASE_FILTER_IDS) {
      expect(isUseCaseFilterId(id)).toBe(true);
      expect(normalizeUseCaseFilterId(` ${id.toUpperCase()} `)).toBe(id);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "unknown",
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
    ]) {
      expect(isUseCaseFilterId(bad)).toBe(false);
      expect(normalizeUseCaseFilterId(bad)).toBe("all");
      expect(filterUseCases(bad)).toHaveLength(6);
      expect(getUseCaseFilterCount(bad)).toBe(6);
      expect(isUseCaseInFilter("local-seo-audits", bad)).toBe(true);
      // Hostile/unknown/non-string slugs ALWAYS return false even under "all"
      expect(isUseCaseInFilter(bad, "all")).toBe(false);
      expect(isUseCaseInFilter(bad, "seo_aeo")).toBe(false);
    }
  });

  test("strictly allowlists non-'all' ?goal= deep-links in validateUseCasesHubSearch & buildUseCasesHubSearch fail-closed", () => {
    expect(USE_CASE_HUB_GRID_HASH).toBe("workflows");
    expect(USE_CASE_GOAL_QUERY_IDS).toEqual(["seo_aeo", "portal_reporting", "crm_ops"]);
    expect(USE_CASE_GOAL_QUERY_GROUPS.map((g) => g.id)).toEqual([...USE_CASE_GOAL_QUERY_IDS]);

    for (const id of USE_CASE_GOAL_QUERY_IDS) {
      expect(isUseCaseGoalQueryId(id)).toBe(true);
      expect(normalizeUseCaseGoalQuery(id)).toBe(id);
      expect(validateUseCasesHubSearch({ goal: id })).toEqual({ goal: id });
      expect(
        validateUseCasesHubSearch({ plan: "PRO", src: "home", goal: id, rogue: "dropped" }),
      ).toEqual({
        plan: "pro",
        src: "home",
        goal: id,
      });
      expect(
        validateUseCasesHubSearch({ plan: "starter", from: "for_agencies", goal: id }),
      ).toEqual({
        plan: "starter",
        src: "for_agencies",
        goal: id,
      });
      expect(buildUseCasesHubSearch("pro", "for_agencies", id)).toEqual({
        plan: "pro",
        src: "for_agencies",
        goal: id,
      });
    }

    // "all", whitespace, mixed/uppercase, arrays, unknown strings, non-strings, and prototype keys fail closed
    const rejectedGoals: ReadonlyArray<unknown> = [
      "all",
      "ALL",
      " seo_aeo ",
      "seo_aeo ",
      " seo_aeo",
      "SEO_AEO",
      "Seo_Aeo",
      "Portal_Reporting",
      "CRM_OPS",
      ["seo_aeo"],
      ["seo_aeo", "crm_ops"],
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

    for (const bad of rejectedGoals) {
      expect(isUseCaseGoalQueryId(bad)).toBe(false);
      expect(normalizeUseCaseGoalQuery(bad)).toBeNull();
      const validated = validateUseCasesHubSearch({ plan: "pro", src: "home", goal: bad });
      expect(validated).toEqual({ plan: "pro", src: "home" });
      expect("goal" in validated).toBe(false);
      const built = buildUseCasesHubSearch("pro", "home", bad as never);
      expect(built).toEqual({ plan: "pro", src: "home" });
      expect("goal" in built).toBe(false);
    }

    // Case-variant keys, non-object/array inputs, null-prototype objects, and __proto__ JSON payloads
    expect(validateUseCasesHubSearch({ GOAL: "seo_aeo", plan: "pro" })).toEqual({ plan: "pro" });
    expect(validateUseCasesHubSearch(null as never)).toEqual({});
    expect(validateUseCasesHubSearch(undefined as never)).toEqual({});
    expect(validateUseCasesHubSearch(["seo_aeo"] as never)).toEqual({});
    expect(validateUseCasesHubSearch("seo_aeo" as never)).toEqual({});

    const nullProto = Object.assign(Object.create(null), {
      plan: "enterprise",
      src: "for_agencies",
      goal: "crm_ops",
    }) as Record<string, unknown>;
    const validatedNullProto = validateUseCasesHubSearch(nullProto);
    expect(validatedNullProto).toEqual({
      plan: "enterprise",
      src: "for_agencies",
      goal: "crm_ops",
    });
    expect(Object.getPrototypeOf(validatedNullProto)).toBe(Object.prototype);

    const protoPayload = JSON.parse(
      '{"__proto__":{"goal":"seo_aeo","plan":"pro","src":"home","polluted":true}}',
    ) as Record<string, unknown>;
    const sanitized = validateUseCasesHubSearch(protoPayload);
    expect(sanitized).toEqual({});
    expect(Object.getPrototypeOf(sanitized)).toBe(Object.prototype);
    expect((sanitized as { polluted?: unknown }).polluted).toBeUndefined();
  });

  test("USE_CASE_NEXT_WORKFLOW_LIST & getNextUseCaseRollout form a 6/6 prototype-safe rollout bijection across USE_CASE_LIST", () => {
    const canonicalSlugs = USE_CASE_LIST.map((uc) => uc.slug);
    expect(USE_CASE_NEXT_WORKFLOW_LIST).toHaveLength(6);

    const fromSlugs = USE_CASE_NEXT_WORKFLOW_LIST.map((item) => item.fromSlug);
    const nextSlugs = USE_CASE_NEXT_WORKFLOW_LIST.map((item) => item.nextSlug);
    expect(new Set(fromSlugs)).toEqual(new Set(canonicalSlugs));
    expect(new Set(nextSlugs)).toEqual(new Set(canonicalSlugs));
    expect(USE_CASE_NEXT_WORKFLOW_LIST.map((item) => item.stepNumber)).toEqual([1, 2, 3, 4, 5, 6]);

    // Walk the single 6-cycle starting from local-seo-audits
    const visited: UseCaseSlug[] = [];
    let cursor: UseCaseSlug = "local-seo-audits";
    for (let i = 0; i < 6; i++) {
      const resolved = getNextUseCaseRollout(cursor);
      expect(resolved).not.toBeNull();
      expect(resolved!.fromSlug).toBe(cursor);
      expect(resolved!.nextSlug).not.toBe(cursor);
      expect(resolved!.nextSpec.slug).toBe(resolved!.nextSlug);
      expect(USE_CASE_GOAL_QUERY_IDS).toContain(resolved!.goalId);
      expect(USE_CASE_FILTER_IDS).toContain(resolved!.goalId);
      expect(isUseCaseInFilter(cursor, resolved!.goalId)).toBe(true);
      expect(resolved!.goalGroup.id).toBe(resolved!.goalId);
      expect(resolved!.totalSteps).toBe(6);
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
    expect(cursor).toBe("local-seo-audits");

    // Prototype-safe fail-closed rejection on hostile/unknown/non-string slugs
    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "unknown-workflow",
      " local-seo-audits ",
      "LOCAL-SEO-AUDITS",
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
      expect(getNextUseCaseRollout(bad)).toBeNull();
    }
  });

  test("preserves SSR default 'all', URL-synced ?goal= toolbar, quick links on / & /for-agencies, #next-workflow detail bridge, #roi-worksheet bridge, and strict hygiene invariants", () => {
    const switcherLibSrc = readFileSync(
      new URL("../src/lib/use-case-switcher.ts", import.meta.url),
      "utf8",
    );
    const useCasesRouteSrc = readFileSync(
      new URL("../src/routes/use-cases.tsx", import.meta.url),
      "utf8",
    );
    const useCaseDetailSrc = readFileSync(
      new URL("../src/components/marketing/use-case-detail-view.tsx", import.meta.url),
      "utf8",
    );
    const quickLinksSrc = readFileSync(
      new URL("../src/components/marketing/use-case-goal-quick-links.tsx", import.meta.url),
      "utf8",
    );
    const homeRouteSrc = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    const forAgenciesSrc = readFileSync(
      new URL("../src/routes/for-agencies.tsx", import.meta.url),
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
      expect(useCasesRouteSrc).not.toMatch(sink);
      expect(useCaseDetailSrc).not.toMatch(sink);
      expect(quickLinksSrc).not.toMatch(sink);
    }

    for (const src of [switcherLibSrc, useCasesRouteSrc, useCaseDetailSrc, quickLinksSrc]) {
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

    // UseCaseDetailView #next-workflow rollout bridge wiring
    expect(useCaseDetailSrc).toContain('id="next-workflow"');
    expect(useCaseDetailSrc).toContain("Next workflow in your rollout");
    expect(useCaseDetailSrc).toContain("getNextUseCaseRollout(spec.slug)");
    expect(useCaseDetailSrc).toContain("excludedSiblingSlugs");
    expect(useCaseDetailSrc).toContain("buildUseCasesHubSearch");
    expect(useCaseDetailSrc).toContain("hash={USE_CASE_HUB_GRID_HASH}");
    expect(useCaseDetailSrc).toContain('hash="onboarding-timeline"');
    expect(useCaseDetailSrc).toContain('hash="plan-estimator"');
    expect(useCaseDetailSrc).toContain("scroll-mt-28 lg:scroll-mt-20");
    expect(useCaseDetailSrc).toContain("border-zinc-500");
    expect(useCaseDetailSrc).toContain("dark:border-zinc-400");

    // Pure module must not import React or path aliases
    expect(switcherLibSrc).not.toMatch(/from\s+["']react/);
    expect(switcherLibSrc).not.toContain("@/");
    expect(switcherLibSrc).toContain('from "./marketing-content"');
    expect(switcherLibSrc).toContain('from "./plan-intent"');

    // /use-cases route: fail-closed validateUseCasesHubSearch, static canonical /use-cases, URL-driven filter, zero scroll jump
    expect(useCasesRouteSrc).toContain("validateSearch: validateUseCasesHubSearch");
    expect(useCasesRouteSrc).toContain('path: "/use-cases"');
    expect(useCasesRouteSrc).toContain('const activeFilter: UseCaseFilterId = search.goal ?? "all";');
    expect(useCasesRouteSrc).toContain("const navigate = Route.useNavigate();");
    expect(useCasesRouteSrc).toContain("prevFilterRef");
    expect(useCasesRouteSrc).toContain("hash: undefined");
    expect(useCasesRouteSrc).toContain("hashScrollIntoView: false");
    expect(useCasesRouteSrc).toContain("resetScroll: false");
    expect(useCasesRouteSrc).toContain("replace: opts?.replace ?? false");
    expect(useCasesRouteSrc).toContain("replace: true");
    expect(useCasesRouteSrc).toContain('id="workflows"');
    expect(useCasesRouteSrc).toContain('useState<string>("")');
    expect(useCasesRouteSrc).toContain('role="toolbar"');
    expect(useCasesRouteSrc).toContain("tabIndex={isActive ? 0 : -1}");
    expect(useCasesRouteSrc).toContain("aria-pressed={isActive}");
    expect(useCasesRouteSrc).toContain("dark:focus-visible:outline-white");
    expect(useCasesRouteSrc).not.toContain(
      "focus-visible:outline-[#0284c7] dark:focus-visible:outline-sky-400 ${",
    );
    expect(useCasesRouteSrc).toContain('e.key === "ArrowRight"');
    expect(useCasesRouteSrc).toContain('e.key === "ArrowLeft"');
    expect(useCasesRouteSrc).toContain('e.key === "Home"');
    expect(useCasesRouteSrc).toContain('e.key === "End"');
    expect(useCasesRouteSrc).toContain("e.preventDefault()");
    expect(useCasesRouteSrc).toContain('aria-live="polite"');
    expect(useCasesRouteSrc).toContain('count === 1 ? "workflow" : "workflows"');
    expect(useCasesRouteSrc).toContain('hash="roi-worksheet"');
    expect(useCasesRouteSrc).toContain("Calculate your stack ROI");
    expect(useCasesRouteSrc).toContain('to="/sign-up"');
    expect(useCasesRouteSrc).not.toMatch(/to="\/app"\s+search=/);
    expect(useCasesRouteSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    // Stacked summary bar has zero interactive elements inside
    const summaryBlock = useCasesRouteSrc
      .split("Stacked single-cell summary bar")[1]!
      .split('role="status"')[0]!;
    expect(summaryBlock).not.toContain("<Link");
    expect(summaryBlock).not.toContain("<a ");
    expect(summaryBlock).not.toContain("<button");
    expect(summaryBlock).not.toContain("<input");

    // UseCaseGoalQuickLinks: explicit px typography, >= 44px tap targets, singularized SR text, mounted on / and /for-agencies
    expect(quickLinksSrc).toContain("USE_CASE_GOAL_QUERY_GROUPS");
    expect(quickLinksSrc).toContain("hash={USE_CASE_HUB_GRID_HASH}");
    expect(quickLinksSrc).toContain("buildUseCasesHubSearch(selectedPlan, attributionSource, group.id)");
    expect(quickLinksSrc).toContain("min-h-[44px]");
    expect(quickLinksSrc).toContain("whitespace-normal");
    expect(quickLinksSrc).toContain('count === 1 ? "workflow" : "workflows"');
    expect(quickLinksSrc).toContain("focus-visible:outline-[#0284c7]");
    expect(quickLinksSrc).toContain("dark:focus-visible:outline-sky-400");
    expect(quickLinksSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);

    expect(homeRouteSrc).toContain("<UseCaseGoalQuickLinks");
    expect(homeRouteSrc).toContain('attributionSource="home"');
    expect(forAgenciesSrc).toContain("<UseCaseGoalQuickLinks");
    expect(forAgenciesSrc).toContain('attributionSource="for_agencies"');
  });
});
