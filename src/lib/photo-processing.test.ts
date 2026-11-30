import { describe, expect, test } from "bun:test";
import { adjustPhotoPixels, getPhotoCrop } from "./photo-processing";

describe("photo framing and tuning", () => {
  test("keeps the complete image at 1× regardless of pan", () => {
    expect(getPhotoCrop(400, 200, 1, 1, -1)).toEqual({ x: 0, y: 0, width: 400, height: 200 });
  });

  test("frames a bounded crop and clamps zoom and pan", () => {
    expect(getPhotoCrop(400, 200, 2, 1, -1)).toEqual({ x: 200, y: 0, width: 200, height: 100 });
    expect(getPhotoCrop(400, 200, 0, 9, -9)).toEqual({ x: 0, y: 0, width: 400, height: 200 });
  });

  test("adjusts brightness and contrast without mutating alpha or source pixels", () => {
    const source = new Uint8ClampedArray([128, 128, 128, 64, 0, 255, 80, 192]);
    const adjusted = adjustPhotoPixels(source, 20, 0);
    expect([...adjusted]).toEqual([148, 148, 148, 64, 20, 255, 100, 192]);
    expect([...source]).toEqual([128, 128, 128, 64, 0, 255, 80, 192]);
  });

  test("keeps extreme adjustments within the valid pixel range", () => {
    expect([...adjustPhotoPixels(new Uint8ClampedArray([0, 128, 255, 255]), 100, 100)]).toEqual([0, 228, 255, 255]);
  });

  test("rejects invalid dimensions and incomplete pixel buffers", () => {
    expect(() => getPhotoCrop(0, 200, 1, 0, 0)).toThrow("no usable size");
    expect(() => adjustPhotoPixels(new Uint8ClampedArray([1, 2, 3]), 0, 0)).toThrow("complete color values");
  });
});
