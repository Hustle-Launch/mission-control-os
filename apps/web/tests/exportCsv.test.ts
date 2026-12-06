import { describe, expect, test } from "bun:test";
import { buildCsv } from "../src/lib/export-csv";

describe("buildCsv RFC 4180 + formula injection safety", () => {
  test("returns empty string for empty input", () => {
    expect(buildCsv([])).toBe("");
  });

  test("neutralizes leading formula triggers, leading whitespace formulas, pipes, and headers", () => {
    const csv = buildCsv([
      {
        "=evilHeader": "=HYPERLINK(\"http://evil\",\"click\")",
        " normal,header ": "  +SUM(A1:A2)",
        pipe: "|cmd|' /C calc'!A0",
        dash: "-2+3",
        at: "@SUM(1+1)",
        quoted: "hello, \"world\"\nline2",
        missing: null,
      },
    ]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("'=evilHeader,\" normal,header \",pipe,dash,at,quoted,missing");
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://evil\"\",\"\"click\"\")\"");
    expect(csv).toContain("'  +SUM(A1:A2)");
    expect(csv).toContain("'|cmd|' /C calc'!A0");
    expect(csv).toContain("'-2+3");
    expect(csv).toContain("'@SUM(1+1)");
    expect(csv).toContain("\"hello, \"\"world\"\"\nline2\"");
  });

  test("handles sparse rows across heterogeneous keys", () => {
    const csv = buildCsv([{ a: 1 }, { b: "two" }]);
    expect(csv).toBe("a,b\n1,\n,two");
  });
});
