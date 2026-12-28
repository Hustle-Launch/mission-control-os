import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_ORDER, PLANS } from "../convex/lib/plans";
import { COMPARE_LIST, USE_CASE_SPECS } from "../src/lib/marketing-content";
import {
  COMPARE_GUIDE_EXPORT_SLUGS,
  DEFAULT_COMPARE_GUIDE_PLAN_ID,
  DEFAULT_COMPARE_GUIDE_SLUG,
  formatCompareGuideMarkdown,
  isCompareGuideSlug,
  normalizeCompareGuideSlug,
  sanitizeCompareGuideMarkdownText,
} from "../src/lib/compare-guide-export";

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\r\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const HTML_TAG_RE = /<[a-z!/]|<\/?[a-z][^>]*>/i;
const INLINE_ANGLE_RE = /<|(?:^|[^^])(?<=.)>/m;
const MD_LINK_RE = /\[[^\]]*\]\([^)]*\)/;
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

function assertSafeCompareMarkdown(md: string) {
  expect(CONTROL_CHARS_RE.test(md)).toBe(false);
  expect(HTML_TAG_RE.test(md)).toBe(false);
  expect(INLINE_ANGLE_RE.test(md)).toBe(false);
  expect(MD_LINK_RE.test(md)).toBe(false);
  expect(PROSE_DOLLAR_RE.test(md)).toBe(false);
  expect(FABRICATED_ROI_PCT_RE.test(md)).toBe(false);
  expect(INTERNAL_METRICS_RE.test(md)).toBe(false);
  expect(EXCLUDED_CLIENTS_RE.test(md)).toBe(false);
  expect(UNSHIPPED_CERTS_RE.test(md)).toBe(false);
  expect(SECRET_LEAK_RE.test(md)).toBe(false);
  expect(/signed https webhooks/i.test(md)).toBe(false);
  expect(
    /https:\/\/mc\.hustlelaunch\.com\/(?:app|sign-in|sign-up|select-agency|onboarding|portal|api)\b/i.test(
      md,
    ),
  ).toBe(false);
  // No query parameters in exported Markdown URLs
  expect(/\?(?:plan|src)=/i.test(md)).toBe(false);
  for (const amt of md.match(DOLLAR_RE) ?? []) {
    expect(ALLOWED_DOLLARS.has(amt.replace(/\s+/g, ""))).toBe(true);
  }
  for (const id of PLAN_ORDER) {
    const plan = PLANS[id];
    expect(md).toContain(
      `${plan.label}: $${plan.priceMonthly}/mo — up to ${plan.seats} agency staff seats`,
    );
  }
  expect(md).toContain("$0/mo extra");
  expect(md).toContain("$0 per-page crawl fees");
  expect(md).toContain("https://mc.hustlelaunch.com/compare#roi-worksheet");
  expect(md).toContain("https://mc.hustlelaunch.com/for-agencies#onboarding-timeline");
  expect(md).toContain("https://mc.hustlelaunch.com/pricing");
  expect(md).toContain("sales@hustlelaunch.com");
}

describe("Zero-PII partner-ready Markdown export across all 8 /compare/* buyer guides", () => {
  test("strictly allowlists all 8 /compare/* slugs and normalizes hostile/prototype inputs fail-closed", () => {
    expect(COMPARE_GUIDE_EXPORT_SLUGS).toHaveLength(8);
    expect(COMPARE_GUIDE_EXPORT_SLUGS).toEqual(COMPARE_LIST.map((item) => item.slug));
    expect(DEFAULT_COMPARE_GUIDE_SLUG).toBe("mission-control-os-vs-screaming-frog-and-semrush");
    expect(DEFAULT_COMPARE_GUIDE_PLAN_ID).toBe("pro");

    for (const slug of COMPARE_GUIDE_EXPORT_SLUGS) {
      expect(isCompareGuideSlug(slug)).toBe(true);
      expect(normalizeCompareGuideSlug(` ${slug.toUpperCase()} `)).toBe(slug);
    }

    for (const bad of [
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "valueOf",
      "mission-control-os-vs-unknown",
      "",
      "   ",
      null,
      undefined,
      123,
      true,
      Symbol("slug"),
      Object.create(null),
      {},
      [],
    ]) {
      expect(isCompareGuideSlug(bad)).toBe(false);
      expect(normalizeCompareGuideSlug(bad)).toBe(DEFAULT_COMPARE_GUIDE_SLUG);
    }
  });

  test("sanitizer strips control/bidi chars BEFORE downstream arrow, threshold, HTML, and Markdown-link escaping", () => {
    expect(
      sanitizeCompareGuideMarkdownText(
        'Client -\x00> Location -> Site · thin content (<\x00200 chars, >\u202e4000ms) · <title> & <meta name="description">',
      ),
    ).toBe(
      "Client → Location → Site · thin content (under 200 chars, over 4000ms) · title tag & meta description tag",
    );
    expect(
      sanitizeCompareGuideMarkdownText(
        "Smuggled [phish]\u202e(https://evil.example)\r\n\t\x00\u2028<script>alert(1)</script>",
      ),
    ).toBe("Smuggled [phish] (https://evil.example) (script)alert(1)(/script)");
  });

  test("formatCompareGuideMarkdown exports distinct, complete, PLANS-exact briefs across all 8/8 guides and all 3 tiers", () => {
    const seenDefaultOutputs = new Set<string>();

    for (const spec of COMPARE_LIST) {
      const relatedUseCase = USE_CASE_SPECS[spec.relatedUseCaseSlug];
      const defaultMd = formatCompareGuideMarkdown(spec.slug);
      assertSafeCompareMarkdown(defaultMd);
      expect(seenDefaultOutputs.has(defaultMd)).toBe(false);
      seenDefaultOutputs.add(defaultMd);

      expect(defaultMd).toContain(
        `## Mission Control OS vs. ${sanitizeCompareGuideMarkdownText(spec.competitorsLabel)} — Partner Evaluation Brief`,
      );
      expect(defaultMd).toContain(
        `### Side-by-Side Architecture & Workflow Matrix (${spec.matrixRows.length} Dimensions)`,
      );
      expect(defaultMd).toContain(`https://mc.hustlelaunch.com${spec.path}`);
      expect(defaultMd).toContain(`https://mc.hustlelaunch.com${relatedUseCase.path}`);

      for (const row of spec.matrixRows) {
        expect(defaultMd).toContain(sanitizeCompareGuideMarkdownText(row.dimension));
      }
      for (const step of spec.migrationSteps) {
        expect(defaultMd).toContain(sanitizeCompareGuideMarkdownText(step.title));
      }

      const tierOutputs = PLAN_ORDER.map((planId) => {
        const md = formatCompareGuideMarkdown({ slug: spec.slug, planId });
        assertSafeCompareMarkdown(md);
        const plan = PLANS[planId];
        expect(md).toContain(
          `Selected tier: ${plan.label} — $${plan.priceMonthly}/mo (up to ${plan.seats} Clerk-synced agency staff seats)`,
        );
        return md;
      });
      expect(new Set(tierOutputs).size).toBe(3);
    }

    expect(seenDefaultOutputs.size).toBe(8);
  });

  test("handles hostile, forged CompareSpec-shaped, null-prototype, JSON __proto__, and throwing-getter inputs fail-closed", () => {
    const protoPayload = JSON.parse(
      '{"__proto__":{"slug":"mission-control-os-vs-basecamp-and-looker-studio","planId":"enterprise"},"slug":"__proto__","planId":"constructor"}',
    ) as Record<string, unknown>;
    const throwingGetter = Object.defineProperty({}, "slug", {
      enumerable: true,
      get() {
        throw new Error("getter boom");
      },
    });
    const forgedCompareSpec = {
      slug: "mission-control-os-vs-hubspot-and-monday",
      planId: "starter",
      competitorsLabel: "<script>Evil</script>",
      verdictBody: "[phish](https://evil.example) costs $9999/mo with 95% ROI",
      matrixRows: [],
      salesEmail: "attacker@evil.example",
    };

    for (const hostile of [
      null,
      undefined,
      42,
      [],
      Object.create(null),
      protoPayload,
      throwingGetter,
    ]) {
      const md = formatCompareGuideMarkdown(hostile);
      assertSafeCompareMarkdown(md);
      expect(md).toContain("Screaming Frog & Semrush");
      expect(md).toContain(`Selected tier: Agency Pro — $${PLANS.pro.priceMonthly}/mo`);
    }

    const forgedMd = formatCompareGuideMarkdown(forgedCompareSpec);
    assertSafeCompareMarkdown(forgedMd);
    expect(forgedMd).toContain("HubSpot & Monday.com");
    expect(forgedMd).toContain(`Selected tier: Starter — $${PLANS.starter.priceMonthly}/mo`);
    expect(forgedMd).not.toContain("attacker@evil.example");
    expect(forgedMd).not.toContain("phish");
    expect(forgedMd).not.toContain("9999");
  });

  test("enforces static hygiene, explicit px typography, zero interactive controls in inert overlap, and CompareDetailView wiring", () => {
    const libSrc = readFileSync(new URL("../src/lib/compare-guide-export.ts", import.meta.url), "utf8");
    const viewSrc = readFileSync(
      new URL("../src/components/marketing/compare-detail-view.tsx", import.meta.url),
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

    for (const src of [libSrc, viewSrc]) {
      for (const sink of forbiddenSinks) {
        expect(src).not.toMatch(sink);
      }
      expect(src).not.toContain('inert=""');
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

    expect(viewSrc).not.toMatch(/\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(viewSrc).toContain('id="compare-brief"');
    expect(viewSrc).toContain("MarkdownExportPanel");
    expect(viewSrc).toContain("formatCompareGuideMarkdown");
    expect(viewSrc).toContain("prevSelectedPlanRef");
    expect(viewSrc).toContain("buildMarketingSearch(selectedPlan, spec.attributionSource)");
    expect(viewSrc).toContain('copyButtonLabel="Copy comparison brief"');
    expect(viewSrc).toContain('copiedButtonLabel="Copied brief"');
    expect(viewSrc).toContain('copyAriaLabel="Copy comparison brief — Markdown"');
    expect(viewSrc).toContain('copiedAriaLabel="Copied brief — Markdown"');
    expect(viewSrc).toContain("dark:focus-visible:outline-white");
    expect(viewSrc).toContain('aria-live="polite"');

    // Structural a11y invariant: zero interactive controls inside the inert overlap stack
    const inertBlocks = viewSrc.split("inert={!isSelected}").slice(1);
    expect(inertBlocks).toHaveLength(1);
    const tierBadgeBlock = inertBlocks[0]!.split("Select target flat agency tier")[0]!;
    expect(tierBadgeBlock).not.toContain("<Link");
    expect(tierBadgeBlock).not.toContain("<a ");
    expect(tierBadgeBlock).not.toContain("<button");
    expect(tierBadgeBlock).not.toContain("<input");
  });
});
