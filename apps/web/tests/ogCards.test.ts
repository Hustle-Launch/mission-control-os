import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { PLANS } from "../convex/lib/plans";
import { escapeXml, OG_CARD_DEFINITIONS, renderCardPngAsync } from "../scripts/generate-og-cards";
import {
  COMPARE_HUB_META,
  COMPARE_LIST,
  DOCS_PAGE_META,
  LEGAL_PAGE_LIST,
  SECURITY_PAGE_META,
  USE_CASE_LIST,
  USE_CASES_HUB_META,
} from "../src/lib/marketing-content";
import { ALL_OG_IMAGE_PATHS, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "../src/lib/seo";
import { PUBLIC_MARKETING_PATHS } from "../src/server/security-headers";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND_TRAILER = new Uint8Array([
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);
const FONT_FILES = [
  fileURLToPath(new URL("../public/max/max45.ttf", import.meta.url)),
  fileURLToPath(new URL("../public/max/max65.ttf", import.meta.url)),
  fileURLToPath(new URL("../public/max/max75.ttf", import.meta.url)),
  fileURLToPath(new URL("../public/max/max95.ttf", import.meta.url)),
];

const FONT_FILE_BY_WEIGHT: Record<string, string> = {
  "400": FONT_FILES[0]!,
  "500": FONT_FILES[1]!,
  "700": FONT_FILES[2]!,
  "900": FONT_FILES[3]!,
};
const STANDALONE_BBOX_CACHE = new Map<string, ReturnType<Resvg["getBBox"]>>();

function measureStandaloneTextBBox(textElement: string) {
  if (STANDALONE_BBOX_CACHE.has(textElement)) {
    return STANDALONE_BBOX_CACHE.get(textElement);
  }
  const weightMatch = textElement.match(/\bfont-weight="(\d+)"/);
  const matchedFont = weightMatch?.[1] ? FONT_FILE_BY_WEIGHT[weightMatch[1]] : undefined;
  const wrapped = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}">${textElement}</svg>`;
  const resvg = new Resvg(wrapped, {
    fitTo: { mode: "width", value: OG_IMAGE_WIDTH },
    font: {
      fontFiles: matchedFont ? [matchedFont] : FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: "Neue Haas Grotesk Display Pro",
    },
  });
  const bbox = resvg.getBBox();
  STANDALONE_BBOX_CACHE.set(textElement, bbox);
  return bbox;
}

describe("Static 1200x630 PNG OpenGraph & Twitter card integrity", () => {
  test("exact 1:1 bijection between seo.ts OG paths, generator definitions, and public/og/*.png (no SVGs, no orphans)", () => {
    const ogDir = fileURLToPath(new URL("../public/og/", import.meta.url));
    const diskFiles = readdirSync(ogDir).sort();

    // Never ship SVG files inside public/og/
    expect(diskFiles.filter((f) => f.endsWith(".svg"))).toEqual([]);
    expect(diskFiles.every((f) => /^[a-z0-9][a-z0-9-]*\.png$/.test(f))).toBe(true);

    const seoPaths = [...ALL_OG_IMAGE_PATHS].sort();
    const diskPaths = diskFiles.map((f) => `/og/${f}`).sort();
    const generatorPaths = OG_CARD_DEFINITIONS.map((d) => `/og/${d.filename}`).sort();

    expect(diskPaths).toEqual(seoPaths);
    expect(generatorPaths).toEqual(seoPaths);
    expect(seoPaths).toHaveLength(24);

    // Exact 1:1 bijection between OG card routes, PUBLIC_MARKETING_PATHS, and sitemap.xml (all 24 URLs)
    const generatorRoutes = OG_CARD_DEFINITIONS.map((d) => d.routePath).sort();
    expect(generatorRoutes).toEqual([...PUBLIC_MARKETING_PATHS].sort());

    const sitemapXml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
    const sitemapRoutes = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => new URL(m[1]!).pathname)
      .sort();
    expect(generatorRoutes).toEqual(sitemapRoutes);

    // Every use-case, compare, and legal spec points to an existing OG PNG
    expect(seoPaths).toContain(USE_CASES_HUB_META.ogImage);
    for (const uc of USE_CASE_LIST) {
      expect(seoPaths).toContain(uc.ogImage);
    }
    expect(seoPaths).toContain(COMPARE_HUB_META.ogImage);
    for (const cmp of COMPARE_LIST) {
      expect(seoPaths).toContain(cmp.ogImage);
    }
    for (const legal of LEGAL_PAGE_LIST) {
      expect(seoPaths).toContain(legal.ogImage);
    }
    expect(seoPaths).toContain(DOCS_PAGE_META.ogImage);
    expect(seoPaths).toContain(SECURITY_PAGE_META.ogImage);
  });

  test("every generated PNG has valid PNG signature, exact 1200x630 IHDR, valid IEND, healthy size, unique SHA-256, and byte-for-byte generator parity", async () => {
    const hashes = new Set<string>();
    const renderedCards = await Promise.all(
      OG_CARD_DEFINITIONS.map(async (def) => ({
        def,
        rendered: await renderCardPngAsync(def),
      })),
    );

    for (const { def, rendered } of renderedCards) {
      const relPath = `/og/${def.filename}`;
      const bytes = readFileSync(new URL(`../public${relPath}`, import.meta.url));

      // Size bounds: > 10 KB (catches blank solid-fill / missing-font cards) and < 500 KB (social share budget)
      expect(bytes.byteLength).toBeGreaterThan(10_000);
      expect(bytes.byteLength).toBeLessThan(500_000);

      // Exact 8-byte PNG signature
      for (let i = 0; i < PNG_SIGNATURE.length; i++) {
        expect(bytes[i]).toBe(PNG_SIGNATURE[i]);
      }

      // IHDR chunk at offset 12..23: "IHDR" + 4-byte BE width + 4-byte BE height
      const ihdrType = bytes.subarray(12, 16).toString("ascii");
      expect(ihdrType).toBe("IHDR");
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      expect(width).toBe(OG_IMAGE_WIDTH);
      expect(height).toBe(OG_IMAGE_HEIGHT);

      // Valid IEND trailer at EOF
      const tail = bytes.subarray(bytes.byteLength - PNG_IEND_TRAILER.length);
      for (let i = 0; i < PNG_IEND_TRAILER.length; i++) {
        expect(tail[i]).toBe(PNG_IEND_TRAILER[i]);
      }

      // Unique SHA-256 across all cards
      const diskDigest = createHash("sha256").update(bytes).digest("hex");
      expect(hashes.has(diskDigest)).toBe(false);
      hashes.add(diskDigest);

      // Deterministic byte-for-byte parity with generator output (catches stale PNGs)
      const renderedDigest = createHash("sha256").update(rendered).digest("hex");
      expect(renderedDigest).toBe(diskDigest);
    }

    expect(hashes.size).toBe(ALL_OG_IMAGE_PATHS.length);
  });

  test("generator XML-escapes safely, enforces SVG safety, zero fabricated prices/excluded names, & footer/badge/hero/card layout bounds across all 24 cards, and stays in lockstep with plans.ts", () => {
    expect(escapeXml(`Social & <Reporting> "Test" '1'\x00\x07`)).toBe(
      "Social &amp; &lt;Reporting&gt; &quot;Test&quot; &apos;1&apos;",
    );

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const dollarRe = /\$\s*\d[\d,]*(?:\.\d+)?/g;
    const proseDollarRe = /\b\d[\d,]*\s*(?:usd|dollars?)\b/i;
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;
    const excludedClientNamesRe =
      /\b(jennings|mack['’]?s\s+shack|king['’]?s\s+roofing|monarch|wnc\s+history\s+tours)\b/i;
    const unshippedCertRe =
      /\b(soc\s*(?:2|ii)|iso(?:\/iec)?\s*27001|hipaa|pci(?:\s*-?\s*dss)?|fedramp|hitrust)\b/i;
    const secretLeakRe =
      /(?:pk_live_|pk_test_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|\bmc_agent_[0-9a-f]{8,}\b|CLERK_SECRET_KEY|STRIPE_SECRET_KEY|MC_AGENT_SECRET|\.convex\.(?:cloud|site)|hustle-testing|127\.0\.0\.1|localhost|vercel\.app)/i;

    const checkedNonAsciiChars = new Set<string>();

    for (const def of OG_CARD_DEFINITIONS) {
      const svg = def.renderSvg();

      // Strict SVG safety: zero filters, foreignObject, embedded images, scripts, or external hrefs
      expect(svg).not.toContain("<filter");
      expect(svg).not.toContain("<foreignObject");
      expect(svg).not.toContain("<image");
      expect(svg).not.toContain("<script");
      expect(/\b(?:xlink:)?href=/i.test(svg)).toBe(false);
      expect(svg).toContain('font-family="Neue Haas Grotesk Display Pro"');
      expect(internalRevenueLeakRe.test(svg)).toBe(false);
      expect(excludedClientNamesRe.test(svg)).toBe(false);
      expect(proseDollarRe.test(svg)).toBe(false);
      expect(unshippedCertRe.test(svg)).toBe(false);
      expect(secretLeakRe.test(svg)).toBe(false);
      expect(/signed https webhooks/i.test(svg)).toBe(false);

      // Every card carries the SSOT plan prices in its footer strip
      expect(svg).toContain(`$${PLANS.starter.priceMonthly}`);
      expect(svg).toContain(`$${PLANS.pro.priceMonthly}`);
      expect(svg).toContain(`$${PLANS.enterprise.priceMonthly}`);

      // Every dollar amount across ALL 22 cards must strictly be $0 or a published MC-OS plan price
      const dollarMatches = svg.match(dollarRe) ?? [];
      for (const amt of dollarMatches) {
        expect(allowedDollarFigures.has(amt.replace(/\s+/g, ""))).toBe(true);
      }

      // routeDisplay matches canonical route path exactly
      const expectedRouteDisplay = `mc.hustlelaunch.com${def.routePath === "/" ? "" : def.routePath}`;
      expect(svg).toContain(`>${expectedRouteDisplay}</text>`);

      // Guard against missing non-ASCII glyphs in bundled Neue Haas Grotesk Display Pro TTFs (loadSystemFonts: false)
      const nonAsciiChars = new Set<string>();
      for (const textBlock of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)) {
        const plain = (textBlock[1] ?? "").replace(/<[^>]+>/g, "");
        for (const ch of plain) {
          if (ch.codePointAt(0)! > 0x7f) {
            nonAsciiChars.add(ch);
          }
        }
      }
      for (const ch of nonAsciiChars) {
        if (checkedNonAsciiChars.has(ch)) continue;
        checkedNonAsciiChars.add(ch);
        for (const weight of [400, 500, 700, 900] as const) {
          const glyphBox = measureStandaloneTextBBox(
            `<text x="64" y="200" font-family="Neue Haas Grotesk Display Pro" font-size="32" font-weight="${weight}" fill="#ffffff">${escapeXml(ch)}</text>`,
          );
          expect(glyphBox).not.toBeNull();
          expect(glyphBox!.width).toBeGreaterThan(0);
          expect(glyphBox!.height).toBeGreaterThan(0);
        }
      }

      // Measure footer left/right text and top-right pill badge via Resvg getBBox()
      const leftFooterMatch = svg.match(/<text x="64" y="584"[^>]*>[\s\S]*?<\/text>/);
      const rightFooterMatch = svg.match(/<text x="1136" y="584"[^>]*>[\s\S]*?<\/text>/);
      const badgeMatch = svg.match(/<text x="892" y="73"[^>]*>[\s\S]*?<\/text>/);
      expect(leftFooterMatch).not.toBeNull();
      expect(rightFooterMatch).not.toBeNull();
      expect(badgeMatch).not.toBeNull();

      const leftBox = measureStandaloneTextBBox(leftFooterMatch![0]);
      const rightBox = measureStandaloneTextBBox(rightFooterMatch![0]);
      const badgeBox = measureStandaloneTextBBox(badgeMatch![0]);
      expect(leftBox).not.toBeNull();
      expect(rightBox).not.toBeNull();
      expect(badgeBox).not.toBeNull();

      // Require >= 24px visual gutter between left routeDisplay and right planStrip
      expect(leftBox!.x + leftBox!.width + 24).toBeLessThanOrEqual(rightBox!.x);
      // Require top-right pill badge text to stay comfortably inside pill right edge (x <= 1126)
      expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(1126);

      // Verify hero headline & subtitle stay within frame right margin (x <= 1136) and above body cards
      const heroTitleMatch = svg.match(/<text x="64" y="212"[^>]*>[\s\S]*?<\/text>/);
      const heroSubMatch = svg.match(/<text x="64" y="(?:254|302)"[^>]*>[\s\S]*?<\/text>/);
      expect(heroTitleMatch).not.toBeNull();
      expect(heroSubMatch).not.toBeNull();
      const heroTitleBox = measureStandaloneTextBBox(heroTitleMatch![0]);
      const heroSubBox = measureStandaloneTextBBox(heroSubMatch![0]);
      expect(heroTitleBox).not.toBeNull();
      expect(heroSubBox).not.toBeNull();
      expect(heroTitleBox!.x + heroTitleBox!.width).toBeLessThanOrEqual(1136);
      expect(heroSubBox!.x + heroSubBox!.width).toBeLessThanOrEqual(1136);
      const bodyTopY = def.filename === "pricing.png" ? 304 : 360;
      expect(heroSubBox!.y + heroSubBox!.height).toBeLessThanOrEqual(bodyTopY);

      // Verify every feature-grid card's text stays inside its enclosing <rect> bounds
      if (def.filename !== "pricing.png") {
        const cardGroups = [
          ...svg.matchAll(
            /<g>\s*<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="18"[^>]*\/>([\s\S]*?)<\/g>/g,
          ),
        ];
        expect(cardGroups.length).toBeGreaterThanOrEqual(3);
        for (const group of cardGroups) {
          const rx = Number(group[1]);
          const ry = Number(group[2]);
          const rw = Number(group[3]);
          const rh = Number(group[4]);
          const inner = group[5] ?? "";
          for (const textEl of inner.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/g)) {
            const box = measureStandaloneTextBBox(textEl[0]);
            expect(box).not.toBeNull();
            expect(box!.x + box!.width).toBeLessThanOrEqual(rx + rw - 10);
            expect(box!.y + box!.height).toBeLessThanOrEqual(ry + rh - 4);
          }
        }
      }
    }

    const pricingDef = OG_CARD_DEFINITIONS.find((d) => d.filename === "pricing.png");
    expect(pricingDef).toBeDefined();
    const pricingSvg = pricingDef!.renderSvg();
    expect(pricingSvg).toContain(`Up to ${PLANS.starter.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.pro.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.enterprise.seats} agency staff seats`);
  });
});
