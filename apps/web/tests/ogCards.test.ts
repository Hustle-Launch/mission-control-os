import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PLANS } from "../convex/lib/plans";
import { escapeXml, OG_CARD_DEFINITIONS } from "../scripts/generate-og-cards";
import { USE_CASE_LIST } from "../src/lib/marketing-content";
import { ALL_OG_IMAGE_PATHS, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "../src/lib/seo";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND_TRAILER = new Uint8Array([
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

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
    expect(seoPaths).toHaveLength(7);

    // Every use-case spec points to an existing OG PNG
    for (const uc of USE_CASE_LIST) {
      expect(seoPaths).toContain(uc.ogImage);
    }
  });

  test("every generated PNG has valid PNG signature, exact 1200x630 IHDR, valid IEND, healthy size, and unique SHA-256", () => {
    const hashes = new Set<string>();

    for (const relPath of ALL_OG_IMAGE_PATHS) {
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
      const digest = createHash("sha256").update(bytes).digest("hex");
      expect(hashes.has(digest)).toBe(false);
      hashes.add(digest);
    }

    expect(hashes.size).toBe(ALL_OG_IMAGE_PATHS.length);
  });

  test("generator XML-escapes safely and pricing card stays in lockstep with plans.ts", () => {
    expect(escapeXml(`Social & <Reporting> "Test" '1'\x00\x07`)).toBe(
      "Social &amp; &lt;Reporting&gt; &quot;Test&quot; &apos;1&apos;",
    );

    const pricingDef = OG_CARD_DEFINITIONS.find((d) => d.filename === "pricing.png");
    expect(pricingDef).toBeDefined();
    const pricingSvg = pricingDef!.renderSvg();
    expect(pricingSvg).toContain(`$${PLANS.starter.priceMonthly}`);
    expect(pricingSvg).toContain(`$${PLANS.pro.priceMonthly}`);
    expect(pricingSvg).toContain(`$${PLANS.enterprise.priceMonthly}`);
    expect(pricingSvg).toContain(`Up to ${PLANS.starter.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.pro.seats} agency staff seats`);
    expect(pricingSvg).toContain(`Up to ${PLANS.enterprise.seats} agency staff seats`);
    expect(pricingSvg).not.toContain("<filter");
    expect(pricingSvg).not.toContain("<foreignObject");
    expect(pricingSvg).not.toContain("<image");
    expect(pricingSvg).toContain('font-family="Neue Haas Grotesk Display Pro"');
  });
});
