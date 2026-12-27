import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { USE_CASE_LIST, type UseCaseSlug } from "../src/lib/marketing-content";
import {
  filterUseCases,
  getUseCaseFilterCount,
  isUseCaseFilterId,
  isUseCaseInFilter,
  normalizeUseCaseFilterId,
  USE_CASE_FILTER_GROUPS,
  USE_CASE_FILTER_IDS,
  USE_CASE_PREVIEW_LINKS,
} from "../src/lib/use-case-switcher";

describe("/use-cases interactive workflow switcher & preview taxonomy", () => {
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

  test("fails closed to 'all' (all 6 cards) on unknown, XSS, or prototype-key filter values", () => {
    for (const id of USE_CASE_FILTER_IDS) {
      expect(isUseCaseFilterId(id)).toBe(true);
      expect(normalizeUseCaseFilterId(` ${id.toUpperCase()} `)).toBe(id);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "unknown",
      "<script>alert(1)</script>",
      "",
      "   ",
      null,
      undefined,
      123,
      {},
      [],
    ]) {
      expect(isUseCaseFilterId(bad)).toBe(false);
      expect(normalizeUseCaseFilterId(bad)).toBe("all");
      expect(filterUseCases(bad)).toHaveLength(6);
      expect(getUseCaseFilterCount(bad)).toBe(6);
      expect(isUseCaseInFilter("local-seo-audits", bad)).toBe(true);
    }
  });

  test("preserves SSR default 'all', accessibility toolbar, #roi-worksheet bridge, and strict hygiene invariants", () => {
    const switcherLibSrc = readFileSync(
      new URL("../src/lib/use-case-switcher.ts", import.meta.url),
      "utf8",
    );
    const useCasesRouteSrc = readFileSync(
      new URL("../src/routes/use-cases.tsx", import.meta.url),
      "utf8",
    );

    const excludedClientsRe =
      /(jennings|mack['’]?s\s*shack|king['’]?s\s*roofing|monarch|appalachian\s+estate\s+sales|wnc\s+history\s+tours|reaferral|\.golf\b)/i;
    const internalMetricsRe = /\b(wrr|mrr|arr)\b/i;
    const unshippedCertsRe = /\b(soc\s*2|iso\s*27001|hipaa|pci[\s-]*dss|fedramp|hitrust)\b/i;
    const forbiddenSinks = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /\bdangerouslySetInnerHTML\b/,
      /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/,
      /\b(?:localStorage|sessionStorage|indexedDB)\b/,
      /\bhistory\.(?:pushState|replaceState)\b/,
      /\bconsole\./,
      /@clerk\//,
      /convex\/_generated/,
      /convex\/react/,
    ];

    for (const src of [switcherLibSrc, useCasesRouteSrc]) {
      expect(src).not.toMatch(excludedClientsRe);
      expect(src).not.toMatch(internalMetricsRe);
      expect(src).not.toMatch(unshippedCertsRe);
      expect(src).not.toContain("signed HTTPS webhooks");
    }
    for (const sink of forbiddenSinks) {
      expect(switcherLibSrc).not.toMatch(sink);
    }

    // Default SSR state is "all" so all 6 cards render visibly in initial SSR HTML
    expect(useCasesRouteSrc).toContain('useState<UseCaseFilterId>("all")');
    expect(useCasesRouteSrc).toContain('role="toolbar"');
    expect(useCasesRouteSrc).toContain('aria-live="polite"');
    expect(useCasesRouteSrc).toContain('hash="roi-worksheet"');
    expect(useCasesRouteSrc).toContain("Calculate your stack ROI");
    expect(useCasesRouteSrc).toContain('to="/sign-up"');
  });
});
