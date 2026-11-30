import { describe, expect, test } from "bun:test";
import { cleanRecognizedText, countPatternRows, makeScanMarkdown } from "./scanned-pattern";

describe("printed-pattern OCR cleanup", () => {
  test("cleans line endings and trailing spaces without altering stitch counts", () => {
    expect(cleanRecognizedText("Row 1 (RS): sc 20.  \r\n\r\nRow 2 (WS): ch 1, turn. sc 20.\t\n"))
      .toBe("Row 1 (RS): sc 20.\n\nRow 2 (WS): ch 1, turn. sc 20.");
  });

  test("counts consecutive written rows without skipping repeated headings", () => {
    const text = [
      "Row 1 (RS): sc 20.",
      "Row 2 (WS): ch 1, turn, sc 20.",
      "Round 3: repeat around.",
      "4. Finish off.",
      "Row 5: weave in ends.",
    ].join("\n");
    expect(countPatternRows(text)).toBe(5);
  });

  test("deduplicates row numbers and ignores unrelated numbers", () => {
    expect(countPatternRows("Gauge: 16 sts × 20 rows.\nRow 1: sc 20.\nR 1: repeat.\nHook size 4 mm.")).toBe(1);
  });

  test("adds a clear review warning and source-page list to the editable file", () => {
    const markdown = makeScanMarkdown({
      title: "Wildflower coaster",
      sourceNames: ["page-1.png", "page-2.jpg"],
      text: "Row 1: sc 20.",
      confidence: 61,
    });
    expect(markdown).toContain("OCR confidence estimate: 61%");
    expect(markdown).toContain("confidence is low");
    expect(markdown).toContain("- page-1.png\n- page-2.jpg");
  });
});
