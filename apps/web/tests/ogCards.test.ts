import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { PLANS } from "../convex/lib/plans";
import { escapeXml, OG_CARD_DEFINITIONS, renderCardPng } from "../scripts/generate-og-cards";
import { COMPARE_HUB_META, COMPARE_LIST, USE_CASE_LIST } from "../src/lib/marketing-content";
import { ALL_OG_IMAGE_PATHS, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "../src/lib/seo";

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

function measureStandaloneTextBBox(textElement: string) {
  const wrapped = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}">${textElement}</svg>`;
  const resvg = new Resvg(wrapped, {
    fitTo: { mode: "width", value: OG_IMAGE_WIDTH },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: "Neue Haas Grotesk Display Pro",
    },
  });
  return resvg.getBBox();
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
    expect(seoPaths).toHaveLength(11);

    // Every use-case and compare spec points to an existing OG PNG
    for (const uc of USE_CASE_LIST) {
      expect(seoPaths).toContain(uc.ogImage);
    }
    expect(seoPaths).toContain(COMPARE_HUB_META.ogImage);
    for (const cmp of COMPARE_LIST) {
      expect(seoPaths).toContain(cmp.ogImage);
    }
  });

  test("every generated PNG has valid PNG signature, exact 1200x630 IHDR, valid IEND, healthy size, unique SHA-256, and byte-for-byte generator parity", () => {
    const hashes = new Set<string>();

    for (const def of OG_CARD_DEFINITIONS) {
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
      const rendered = renderCardPng(def);
      const renderedDigest = createHash("sha256").update(rendered).digest("hex");
      expect(renderedDigest).toBe(diskDigest);
    }

    expect(hashes.size).toBe(ALL_OG_IMAGE_PATHS.length);
  });

  test("generator XML-escapes safely, enforces SVG safety & footer/badge layout bounds across all 11 cards, and stays in lockstep with plans.ts", () => {
    expect(escapeXml(`Social & <Reporting> "Test" '1'\x00\x07`)).toBe(
      "Social &amp; &lt;Reporting&gt; &quot;Test&quot; &apos;1&apos;",
    );

    const allowedDollarFigures = new Set([
      "$0",
      `$${PLANS.starter.priceMonthly}`,
      `$${PLANS.pro.priceMonthly}`,
      `$${PLANS.enterprise.priceMonthly}`,
    ]);
    const internalRevenueLeakRe = /\b(wrr|mrr|arr)\b/i;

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

      // Every card carries the SSOT plan prices in its footer strip
      expect(svg).toContain(`$${PLANS.starter.priceMonthly}`);
      expect(svg).toContain(`$${PLANS.pro.priceMonthly}`);
      expect(svg).toContain(`$${PLANS.enterprise.priceMonthly}`);

      // Every dollar amount on compare cards must strictly be $0 or a published MC-OS plan price
      if (def.filename.startsWith("compare")) {
        const dollarMatches = svg.match(/\$\d+/g) ?? [];
        for (const amt of dollarMatches) {
          expect(allowedDollarFigures.has(amt)).toBe(true);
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
    }

    const pricingDef = OG_CARD_DEFINITIONS.find((d) => d.filename === "pricing.png");
    expect(pricingDef).toBeDefined();
    const pricingSvg = pricingDef!.renderSvg();
    expect(pricingSvg).toContain(`Up to ${PLANS.starter.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.pro.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.enterprise.seats} agency staff seats`);
  });
});
