import { describe, expect, test } from "bun:test";
import {
  formatPatternText,
  getWrittenRows,
  mirrorPattern,
  quantizeRgba,
  type CrochetPattern,
} from "./pattern";

describe("crochet pattern conversion", () => {
  test("quantizes image pixels into a grid with complete color counts", () => {
    const pixels = new Uint8ClampedArray([
      230, 40, 40, 255, 230, 40, 40, 255,
      30, 70, 220, 255, 30, 70, 220, 255,
    ]);
    const pattern = quantizeRgba(pixels, 2, 2, 2);

    expect(pattern.width).toBe(2);
    expect(pattern.height).toBe(2);
    expect(pattern.palette).toHaveLength(2);
    expect(pattern.grid).toHaveLength(2);
    expect(pattern.palette.reduce((total, color) => total + color.stitches, 0)).toBe(4);
    expect(pattern.grid.flat()).toHaveLength(4);
  });

  test("folds single-stitch color specks into a nearby palette color", () => {
    const pixels = new Uint8ClampedArray([
      240, 30, 30, 255, 240, 30, 30, 255, 240, 30, 30, 255,
      20, 60, 230, 255, 20, 60, 230, 255, 20, 220, 40, 255,
    ]);
    const pattern = quantizeRgba(pixels, 3, 2, 3);

    expect(pattern.palette).toHaveLength(2);
    expect(pattern.palette.reduce((total, color) => total + color.stitches, 0)).toBe(6);
    expect(pattern.grid.flat()).toHaveLength(6);
  });

  test("writes flat rows bottom-up with alternating directions and stitch totals", () => {
    const pattern: CrochetPattern = {
      width: 4,
      height: 2,
      grid: [[0, 0, 1, 1], [2, 2, 2, 0]],
      palette: [
        { label: "A", hex: "#111111", stitches: 3 },
        { label: "B", hex: "#222222", stitches: 2 },
        { label: "C", hex: "#333333", stitches: 3 },
      ],
    };
    const rows = getWrittenRows(pattern);

    expect(rows[0]).toMatchObject({ row: 1, side: "RS", direction: "right to left" });
    expect(rows[0].runs.map(({ label, stitches }) => [label, stitches])).toEqual([["A", 1], ["C", 3]]);
    expect(rows[1]).toMatchObject({ row: 2, side: "WS", direction: "left to right" });
    expect(rows[1].runs.map(({ label, stitches }) => [label, stitches])).toEqual([["A", 2], ["B", 2]]);
    expect(rows.every((row) => row.runs.reduce((sum, run) => sum + run.stitches, 0) === pattern.width)).toBe(true);
  });

  test("mirrors each row without changing its stitch count", () => {
    const pattern: CrochetPattern = {
      width: 3,
      height: 1,
      grid: [[0, 1, 2]],
      palette: [
        { label: "A", hex: "#111111", stitches: 1 },
        { label: "B", hex: "#222222", stitches: 1 },
        { label: "C", hex: "#333333", stitches: 1 },
      ],
    };
    const mirrored = mirrorPattern(pattern);

    expect(mirrored.grid).toEqual([[2, 1, 0]]);
    expect(mirrored.palette).toEqual(pattern.palette);
    expect(pattern.grid).toEqual([[0, 1, 2]]);
  });

  test("rejects pixel buffers with inconsistent dimensions", () => {
    expect(() => quantizeRgba(new Uint8ClampedArray([0, 0, 0, 255]), 2, 2, 2)).toThrow(
      "Image pixels do not match the requested chart size.",
    );
  });

  test("exports Markdown with the color key, row labels, and mirror note", () => {
    const pattern: CrochetPattern = {
      width: 2,
      height: 1,
      grid: [[0, 1]],
      palette: [
        { label: "A", hex: "#111111", stitches: 1 },
        { label: "B", hex: "#eeeeee", stitches: 1 },
      ],
    };
    const text = formatPatternText(pattern, true);

    expect(text).toContain("# Stitchform crochet chart");
    expect(text).toContain("## Color key");
    expect(text).toContain("Row 1 (RS, right to left)");    expect(text).toContain("— 2 sts");
    expect(text).toContain("· mirrored");
  });
});
