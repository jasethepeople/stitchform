export type PhotoCrop = { x: number; y: number; width: number; height: number };

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export function getPhotoCrop(width: number, height: number, zoom: number, panX: number, panY: number): PhotoCrop {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The photo has no usable size.");
  }
  const scale = clamp(zoom, 1, 4);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  const maxX = width - cropWidth;
  const maxY = height - cropHeight;
  return {
    x: maxX * (0.5 + clamp(panX, -1, 1) / 2),
    y: maxY * (0.5 + clamp(panY, -1, 1) / 2),
    width: cropWidth,
    height: cropHeight,
  };
}

export function adjustPhotoPixels(rgba: Uint8ClampedArray, brightness: number, contrast: number) {
  if (rgba.length % 4 !== 0) throw new Error("Image pixels must contain complete color values.");
  const output = new Uint8ClampedArray(rgba);
  const offset = clamp(brightness, -100, 100);
  const value = clamp(contrast, -100, 100);
  const factor = (259 * (value + 255)) / (255 * (259 - value));
  for (let index = 0; index < output.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      output[index + channel] = factor * (output[index + channel] - 128) + 128 + offset;
    }
  }
  return output;
}
