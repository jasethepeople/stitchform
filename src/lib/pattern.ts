export type YarnColor = {
  label: string;
  hex: string;
  stitches: number;
};

export type CrochetPattern = {
  width: number;
  height: number;
  grid: number[][];
  palette: YarnColor[];
};

export type PatternRun = {
  colorIndex: number;
  label: string;
  hex: string;
  stitches: number;
};

export type WrittenRow = {
  row: number;
  side: "RS" | "WS";
  direction: "right to left" | "left to right";
  runs: PatternRun[];
};

type ColorSample = { r: number; g: number; b: number; count: number };
type ColorBox = ColorSample[];

const labels = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function getChannelRange(box: ColorBox) {
  const mins = [255, 255, 255];
  const maxes = [0, 0, 0];
  for (const color of box) {
    const values = [color.r, color.g, color.b];
    for (let i = 0; i < 3; i += 1) {
      mins[i] = Math.min(mins[i], values[i]);
      maxes[i] = Math.max(maxes[i], values[i]);
    }
  }
  const ranges = maxes.map((value, index) => value - mins[index]);
  const channel = ranges.indexOf(Math.max(...ranges));
  const weight = box.reduce((sum, color) => sum + color.count, 0);
  return { channel, score: ranges[channel] * Math.log2(weight + 1), weight };
}

function splitColorBox(box: ColorBox, channel: number) {
  const values: ("r" | "g" | "b")[] = ["r", "g", "b"];
  const key = values[channel];
  const sorted = [...box].sort((a, b) => a[key] - b[key]);
  const halfway = sorted.reduce((sum, color) => sum + color.count, 0) / 2;
  let weight = 0;
  let splitAt = 1;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    weight += sorted[index].count;
    if (weight >= halfway) {
      splitAt = index + 1;
      break;
    }
  }
  return [sorted.slice(0, splitAt), sorted.slice(splitAt)] as [ColorBox, ColorBox];
}

function averageColor(box: ColorBox): ColorSample {
  const weight = box.reduce((sum, color) => sum + color.count, 0);
  return {
    r: Math.round(box.reduce((sum, color) => sum + color.r * color.count, 0) / weight),
    g: Math.round(box.reduce((sum, color) => sum + color.g * color.count, 0) / weight),
    b: Math.round(box.reduce((sum, color) => sum + color.b * color.count, 0) / weight),
    count: weight,
  };
}

function toHex(color: ColorSample) {
  return `#${[color.r, color.g, color.b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

export function quantizeRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  requestedColors: number,
): CrochetPattern {
  if (width < 1 || height < 1 || rgba.length !== width * height * 4) {
    throw new Error("Image pixels do not match the requested chart size.");
  }

  const colorLimit = Math.max(2, Math.min(12, Math.round(requestedColors)));
  const histogram = new Map<number, ColorSample>();
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];
    const key = (r << 16) | (g << 8) | b;
    const sample = histogram.get(key);
    if (sample) sample.count += 1;
    else histogram.set(key, { r, g, b, count: 1 });
  }

  const samples = [...histogram.values()];
  const boxes: ColorBox[] = [samples];
  while (boxes.length < Math.min(colorLimit, samples.length)) {
    let candidate = -1;
    let highestScore = -1;
    let candidateChannel = 0;
    for (let index = 0; index < boxes.length; index += 1) {
      if (boxes[index].length < 2) continue;
      const range = getChannelRange(boxes[index]);
      if (range.score > highestScore) {
        candidate = index;
        highestScore = range.score;
        candidateChannel = range.channel;
      }
    }
    if (candidate < 0 || highestScore <= 0) break;
    const [first, second] = splitColorBox(boxes[candidate], candidateChannel);
    if (!first.length || !second.length) break;
    boxes.splice(candidate, 1, first, second);
  }

  const centers = boxes.map(averageColor);
  const quantized: number[] = [];
  const counts = centers.map(() => 0);
  for (let offset = 0; offset < rgba.length; offset += 4) {
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < centers.length; index += 1) {
      const dr = rgba[offset] - centers[index].r;
      const dg = rgba[offset + 1] - centers[index].g;
      const db = rgba[offset + 2] - centers[index].b;
      const distance = dr * dr + dg * dg + db * db;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = index;
      }
    }
    quantized.push(nearest);
    counts[nearest] += 1;
  }

  const used = centers
    .map((color, index) => ({ color, count: counts[index], oldIndex: index }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);
  const retained = used.filter((entry) => entry.count >= 2);
  const paletteEntries = retained.length ? retained : [used[0]];
  const retainedIndexes = new Map(paletteEntries.map((entry, index) => [entry.oldIndex, index]));
  const remap = new Map<number, number>();
  for (const entry of used) {
    const directIndex = retainedIndexes.get(entry.oldIndex);
    if (directIndex !== undefined) {
      remap.set(entry.oldIndex, directIndex);
      continue;
    }
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < paletteEntries.length; index += 1) {
      const candidate = paletteEntries[index].color;
      const dr = entry.color.r - candidate.r;
      const dg = entry.color.g - candidate.g;
      const db = entry.color.b - candidate.b;
      const distance = dr * dr + dg * dg + db * db;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = index;
      }
    }
    remap.set(entry.oldIndex, nearest);
  }

  const paletteCounts = paletteEntries.map(() => 0);
  const grid: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: number[] = [];
    for (let x = 0; x < width; x += 1) {
      const colorIndex = remap.get(quantized[y * width + x]) ?? 0;
      row.push(colorIndex);
      paletteCounts[colorIndex] += 1;
    }
    grid.push(row);
  }

  return {
    width,
    height,
    grid,
    palette: paletteEntries.map((entry, index) => ({
      label: labels[index] ?? `C${index + 1}`,
      hex: toHex(entry.color),
      stitches: paletteCounts[index],
    })),
  };
}

export function mirrorPattern(pattern: CrochetPattern): CrochetPattern {
  return {
    ...pattern,
    grid: pattern.grid.map((row) => [...row].reverse()),
  };
}

export function getWrittenRows(pattern: CrochetPattern): WrittenRow[] {
  const rows: WrittenRow[] = [];
  for (let rowIndex = 0; rowIndex < pattern.height; rowIndex += 1) {
    const chartRow = pattern.grid[pattern.height - rowIndex - 1];
    const direction = rowIndex % 2 === 0 ? "right to left" : "left to right";
    const workedRow = direction === "right to left" ? [...chartRow].reverse() : chartRow;
    const runs: PatternRun[] = [];
    for (const colorIndex of workedRow) {
      const lastRun = runs[runs.length - 1];
      if (lastRun?.colorIndex === colorIndex) lastRun.stitches += 1;
      else {
        const color = pattern.palette[colorIndex];
        runs.push({ colorIndex, label: color.label, hex: color.hex, stitches: 1 });
      }
    }
    rows.push({
      row: rowIndex + 1,
      side: rowIndex % 2 === 0 ? "RS" : "WS",
      direction,
      runs,
    });
  }
  return rows;
}

export function formatPatternText(pattern: CrochetPattern, mirrored: boolean) {
  const rows = getWrittenRows(pattern);
  const palette = pattern.palette
    .map((color) => `${color.label}: ${color.hex.toUpperCase()} · ${color.stitches.toLocaleString()} stitches`)
    .join("\n");
  const instructions = rows
    .map((row) => {
      const runs = row.runs.map((run) => `${run.stitches} ${run.label}`).join(", ");
      return `Row ${row.row} (${row.side}, ${row.direction}): ${runs} — ${pattern.width} sts`;
    })
    .join("\n");

  return [
    "# Stitchform crochet chart",
    `${pattern.width} stitches wide × ${pattern.height} rows · ${pattern.palette.length} colors${mirrored ? " · mirrored" : ""}`,
    "",
    "## Color key",
    palette,
    "",
    "## Row instructions",
    "Flat rows, right-handed direction: Row 1 starts at the lower-right; turn after each row.",
    "Stitch counts describe color blocks. Yarn carrying and color changes depend on your chosen technique.",
    "",
    instructions,
    "",
    "Swatch first; stitch gauge, yarn, lighting, and display colors affect the finished result.",
  ].join("\n");
}
