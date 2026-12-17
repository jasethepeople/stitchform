import { describe, expect, test } from "bun:test";
import {
  analyzePattern,
  CROCHET_STITCHES,
  describeRow,
  formatPatternText,
  getChartDimensions,
  getWrittenRows,
  mirrorPattern,
  quantizeRgba,
  replacePatternColor,
  setCrochetStitch,
  setStitchColor,
  setStitchSymbol,
  simplifySingleStitchRuns,
  type CrochetPattern,
} from "./pattern";

function makePattern(): CrochetPattern {
  return {
    width: 4,
    height: 2,
    grid: [
      [0, 0, 1, 1],
      [2, 2, 2, 0],
    ],
    palette: [
      { label: "A", hex: "#111111", stitches: 3 },
      { label: "B", hex: "#222222", stitches: 2 },
      { label: "C", hex: "#333333", stitches: 3 },
    ],
    symbols: Array.from({ length: 2 }, () =>
      Array.from({ length: 4 }, () => null),
    ),
    crochetStitch: "single",
  };
}

describe("photo-to-pattern conversion", () => {
  test("quantizes a pixel buffer into a grid with accurate color totals", () => {
    const pixels = new Uint8ClampedArray([
      230, 40, 40, 255, 230, 40, 40, 255,
      30, 70, 220, 255, 30, 70, 220, 255,
    ]);
    const pattern = quantizeRgba(pixels, 2, 2, 2);

    expect(pattern.width).toBe(2);
    expect(pattern.height).toBe(2);
    expect(pattern.palette).toHaveLength(2);
    expect(pattern.grid.flat()).toHaveLength(4);
    expect(pattern.palette.reduce((total, color) => total + color.stitches, 0)).toBe(4);
    expect(pattern.symbols).toEqual([[null, null], [null, null]]);
  });

  test("folds one-stitch color specks into the closest yarn color", () => {
    const pixels = new Uint8ClampedArray([
      240, 30, 30, 255, 240, 30, 30, 255, 240, 30, 30, 255,
      20, 60, 230, 255, 20, 60, 230, 255, 20, 220, 40, 255,
    ]);
    const pattern = quantizeRgba(pixels, 3, 2, 3);

    expect(pattern.palette).toHaveLength(2);
    expect(pattern.palette.reduce((total, color) => total + color.stitches, 0)).toBe(6);
    expect(pattern.grid.flat()).toHaveLength(6);
  });

  test("uses craft-specific gauge to preserve photo proportions", () => {
    const crochet = getChartDimensions(400, 200, 100, "crochet", 16, 20);
    const knit = getChartDimensions(400, 200, 100, "knitting", 18, 24);
    const rotated = getChartDimensions(400, 200, 100, "knitting", 18, 24, 90);

    expect(crochet).toEqual({ width: 100, height: 63, withinLimit: true });
    expect(knit).toEqual({ width: 100, height: 67, withinLimit: true });
    expect(rotated).toEqual({ width: 100, height: 267, withinLimit: true });
    expect(getChartDimensions(10, 1000, 300, "crochet").withinLimit).toBe(false);
  });

  test("handles a full 300-by-300 chart and clamps palettes to 50 colors", () => {
    const pixels = new Uint8ClampedArray(300 * 300 * 4);
    for (let index = 0; index < 300 * 300; index += 1) {
      const color = index % 100;
      const offset = index * 4;
      pixels[offset] = color;
      pixels[offset + 1] = Math.floor(color / 10);
      pixels[offset + 2] = color % 7;
      pixels[offset + 3] = 255;
    }
    const pattern = quantizeRgba(pixels, 300, 300, 500);
    expect(pattern.width).toBe(300);
    expect(pattern.height).toBe(300);
    expect(pattern.palette).toHaveLength(50);
    expect(pattern.palette.reduce((total, color) => total + color.stitches, 0)).toBe(90_000);
    expect(() => quantizeRgba(new Uint8ClampedArray([0, 0, 0, 255]), 301, 1, 2)).toThrow();
  });

  test("writes flat rows bottom-up and alternates work direction", () => {
    const rows = getWrittenRows(makePattern());
    expect(rows[0]).toMatchObject({ row: 1, side: "right side", direction: "right to left", totalStitches: 4 });
    expect(rows[0].runs.map(({ label, stitches }) => [label, stitches])).toEqual([["A", 1], ["C", 3]]);
    expect(rows[1]).toMatchObject({ row: 2, side: "wrong side", direction: "left to right", totalStitches: 4 });
    expect(rows[1].runs.map(({ label, stitches }) => [label, stitches])).toEqual([["A", 2], ["B", 2]]);
  });

  test("mirrors colors and symbols without mutating the original", () => {
    const pattern = makePattern();
    const marked = setStitchSymbol(pattern, 0, 0, "cross");
    const mirrored = mirrorPattern(marked);

    expect(mirrored.grid[0]).toEqual([1, 1, 0, 0]);
    expect(mirrored.symbols[0]).toEqual([null, null, null, "cross"]);
    expect(marked.grid[0]).toEqual([0, 0, 1, 1]);
  });

  test("recolors one stitch, updates yarn counts, and replaces a color across the chart", () => {
    const changed = setStitchColor(makePattern(), 0, 0, 1);
    expect(changed.palette.map(({ stitches }) => stitches)).toEqual([2, 3, 3]);
    const replaced = replacePatternColor(changed, 1, 2);
    expect(replaced.palette.map(({ stitches }) => stitches)).toEqual([2, 6]);
    expect(replaced.grid.flat()).toEqual([1, 0, 1, 1, 1, 1, 1, 0]);
  });

  test("flags isolated color runs and removes them without mutating the original", () => {
    const pattern: CrochetPattern = {
      width: 4,
      height: 2,
      grid: [[0, 1, 0, 0], [1, 1, 0, 0]],
      palette: [
        { label: "A", hex: "#000000", stitches: 5 },
        { label: "B", hex: "#ffffff", stitches: 3 },
      ],
      symbols: Array.from({ length: 2 }, () => Array.from({ length: 4 }, () => null)),
      crochetStitch: "single",
    };
    const simplified = simplifySingleStitchRuns(pattern);
    expect(analyzePattern(pattern)).toEqual({ colorChanges: 3, singleStitchRuns: 2, busiestRowChanges: 2 });
    expect(analyzePattern(simplified)).toEqual({ colorChanges: 2, singleStitchRuns: 0, busiestRowChanges: 1 });
    expect(simplified.grid).toEqual([[1, 1, 0, 0], [1, 1, 0, 0]]);
    expect(pattern.grid).toEqual([[0, 1, 0, 0], [1, 1, 0, 0]]);
  });

  test("spots and tidies isolated color stitches without losing work or marks", () => {
    const pattern: CrochetPattern = {
      width: 5,
      height: 2,
      grid: [[0, 1, 0, 2, 2], [2, 1, 1, 1, 2]],
      palette: [
        { label: "A", hex: "#333333", stitches: 2 },
        { label: "B", hex: "#eeeeee", stitches: 4 },
        { label: "C", hex: "#555555", stitches: 4 },
      ],
      symbols: Array.from({ length: 2 }, () => Array.from({ length: 5 }, () => null)),
      crochetStitch: "single",
    };
    const marked = setStitchSymbol(pattern, 2, 0, "dot");
    const before = analyzePattern(marked);
    const simplified = simplifySingleStitchRuns(marked);
    const after = analyzePattern(simplified);

    expect(before.singleStitchRuns).toBe(5);
    expect(after.singleStitchRuns).toBe(0);
    expect(after.colorChanges).toBeLessThan(before.colorChanges);
    expect(simplified.grid.flat()).toHaveLength(10);
    expect(simplified.palette.reduce((total, color) => total + color.stitches, 0)).toBe(10);
    expect(simplified.symbols[0][2]).toBe("dot");
    expect(simplifySingleStitchRuns(simplified)).toBe(simplified);
  });

  test("adds and clears an extra symbol on a single stitch", () => {
    const marked = setStitchSymbol(makePattern(), 2, 1, "triangle");
    expect(marked.symbols[1][2]).toBe("triangle");
    expect(setStitchSymbol(marked, 2, 1, null).symbols[1][2]).toBeNull();
  });

  test("generates plain-language knitting and crochet pattern instructions", () => {
    const pattern = makePattern();
    const crochet = formatPatternText(pattern, "crochet");
    const knitting = formatPatternText(pattern, "knitting", { stitchesPerFourInches: 18, rowsPerFourInches: 24 });

    expect(crochet).toContain("one single crochet stitch");
    expect(crochet).toContain("Total: 4 stitches");
    expect(knitting).toContain("knit 1 stitch in Color A");
    expect(knitting).toContain("purl 2 stitches in Color A");
    expect(knitting).toContain("18 stitches and 24 rows per 4 inches");
  });
});

describe("crochet stitch support", () => {
  test("setCrochetStitch returns a new pattern with the chosen stitch", () => {
    const pattern = makePattern();
    const next = setCrochetStitch(pattern, "double");
    expect(next.crochetStitch).toBe("double");
    expect(next).not.toBe(pattern);
    expect(setCrochetStitch(next, "double")).toBe(next);
  });

  test("describeRow uses the crochet stitch name", () => {
    const row = getWrittenRows(makePattern())[0];
    const single = describeRow(row, "crochet", "single");
    expect(single).toContain("single crochet");
    const double = describeRow(row, "crochet", "double");
    expect(double).toContain("double crochet");
    expect(double).not.toContain("single crochet");
  });

  test("formatPatternText includes a stitch key for crochet", () => {
    const pattern = setCrochetStitch(makePattern(), "halfDouble");
    const text = formatPatternText(pattern, "crochet");
    expect(text).toContain("## Stitch key");
    expect(text).toContain("Half double crochet (hdc)");
    expect(text).toContain("half double crochet stitch");
  });
});
