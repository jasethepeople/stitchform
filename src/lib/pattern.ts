export type Craft = "crochet" | "knitting";

export type StitchSymbol = "dot" | "circle" | "triangle" | "diamond" | "plus" | "cross" | "square" | "dash";

export type CrochetStitch =
  | "single"
  | "halfDouble"
  | "double"
  | "treble"
  | "doubleTreble";

export type CrochetStitchOption = {
  id: CrochetStitch;
  name: string;
  abbreviation: string;
};

export const CROCHET_STITCHES: CrochetStitchOption[] = [
  { id: "single", name: "Single crochet", abbreviation: "sc" },
  { id: "halfDouble", name: "Half double crochet", abbreviation: "hdc" },
  { id: "double", name: "Double crochet", abbreviation: "dc" },
  { id: "treble", name: "Treble crochet", abbreviation: "tr" },
  { id: "doubleTreble", name: "Double treble crochet", abbreviation: "dtr" },
];

export type SymbolOption = { id: StitchSymbol; glyph: string; name: string };

export const STITCH_SYMBOLS: SymbolOption[] = [
  { id: "dot", glyph: "•", name: "Dot" },
  { id: "circle", glyph: "○", name: "Circle" },
  { id: "triangle", glyph: "△", name: "Triangle" },
  { id: "diamond", glyph: "◇", name: "Diamond" },
  { id: "plus", glyph: "+", name: "Plus" },
  { id: "cross", glyph: "×", name: "Cross" },
  { id: "square", glyph: "□", name: "Square" },
  { id: "dash", glyph: "—", name: "Dash" },
];

export type YarnColor = {
  label: string;
  yarnName?: string;
  hex: string;
  stitches: number;
};

export type CrochetPattern = {
  width: number;
  height: number;
  grid: number[][];
  palette: YarnColor[];
  symbols: (StitchSymbol | null)[][];
  crochetStitch: CrochetStitch;
};

export type PatternRun = {
  colorIndex: number;
  label: string;
  yarnName?: string;
  hex: string;
  stitches: number;
};

export type StitchMark = {
  position: number;
  symbol: StitchSymbol;
  glyph: string;
  name: string;
  colorLabel: string;
};

export type WrittenRow = {
  row: number;
  side: "right side" | "wrong side";
  direction: "right to left" | "left to right";
  runs: PatternRun[];
  marks: StitchMark[];
  totalStitches: number;
};

export type PatternOptions = {
  mirrored?: boolean;
  rotation?: number;
  stitchesPerFourInches?: number;
  rowsPerFourInches?: number;
};

export type PatternWorkload = {
  colorChanges: number;
  singleStitchRuns: number;
  busiestRowChanges: number;
};

type ColorSample = { r: number; g: number; b: number; count: number };
type ColorBox = ColorSample[];

const MAX_COLORS = 50;
const MAX_CHART_SIDE = 300;

export function defaultGauge(craft: Craft) {
  return craft === "crochet"
    ? { stitchesPerFourInches: 16, rowsPerFourInches: 20 }
    : { stitchesPerFourInches: 18, rowsPerFourInches: 24 };
}

function clampGauge(value: number | undefined, fallback: number) {
  return Math.max(4, Math.min(100, Number.isFinite(value) ? Number(value) : fallback));
}

export function approximateSizeInches(width: number, height: number, stitchesPerFourInches: number, rowsPerFourInches: number) {
  return {
    width: (width / clampGauge(stitchesPerFourInches, 16)) * 4,
    height: (height / clampGauge(rowsPerFourInches, 20)) * 4,
  };
}

function getChannelRange(box: ColorBox) {
  const mins = [255, 255, 255];
  const maxes = [0, 0, 0];
  for (const color of box) {
    const values = [color.r, color.g, color.b];
    for (let index = 0; index < 3; index += 1) {
      mins[index] = Math.min(mins[index], values[index]);
      maxes[index] = Math.max(maxes[index], values[index]);
    }
  }
  const ranges = maxes.map((value, index) => value - mins[index]);
  const channel = ranges.indexOf(Math.max(...ranges));
  const weight = box.reduce((sum, color) => sum + color.count, 0);
  return { channel, score: ranges[channel] * Math.log2(weight + 1) };
}

function splitColorBox(box: ColorBox, channel: number) {
  const keys: ("r" | "g" | "b")[] = ["r", "g", "b"];
  const key = keys[channel];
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

function colorLabel(index: number) {
  let value = index + 1;
  let label = "";
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

export function getChartDimensions(
  imageWidth: number,
  imageHeight: number,
  requestedWidth: number,
  craft: Craft,
  stitchesPerFourInches?: number,
  rowsPerFourInches?: number,
  rotation = 0,
) {
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth < 1 || imageHeight < 1) throw new Error("The image has no usable size.");
  const width = Math.max(1, Math.min(MAX_CHART_SIDE, Math.round(Number.isFinite(requestedWidth) ? requestedWidth : 36)));
  const quarterTurns = Math.abs(Math.round(rotation / 90)) % 2;
  const sourceWidth = quarterTurns ? imageHeight : imageWidth;
  const sourceHeight = quarterTurns ? imageWidth : imageHeight;
  const imageAspect = sourceWidth / sourceHeight;
  const gauge = defaultGauge(craft);
  const stitches = clampGauge(stitchesPerFourInches, gauge.stitchesPerFourInches);
  const rows = clampGauge(rowsPerFourInches, gauge.rowsPerFourInches);
  const stitchRatio = rows / stitches;
  const height = Math.max(1, Math.round((width * stitchRatio) / imageAspect));
  return { width, height, withinLimit: height <= MAX_CHART_SIDE };
}

export function quantizeRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  requestedColors: number,
): CrochetPattern {
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_CHART_SIDE ||
    height > MAX_CHART_SIDE ||
    rgba.length !== width * height * 4
  ) {
    throw new Error("Image pixels do not match a chart up to 300 stitches wide and 300 rows tall.");
  }

  const colorLimit = Math.max(2, Math.min(MAX_COLORS, Math.round(requestedColors)));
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
      label: colorLabel(index),
      hex: toHex(entry.color),
      stitches: paletteCounts[index],
    })),
    symbols: Array.from({ length: height }, () => Array.from({ length: width }, () => null)),
    crochetStitch: "single",
  };
}

export function mirrorPattern(pattern: CrochetPattern): CrochetPattern {
  return {
    ...pattern,
    grid: pattern.grid.map((row) => [...row].reverse()),
    symbols: pattern.symbols.map((row) => [...row].reverse()),
  };
}

export function recalculateColorCounts(pattern: CrochetPattern): CrochetPattern {
  const counts = pattern.palette.map(() => 0);
  for (const row of pattern.grid) {
    for (const colorIndex of row) counts[colorIndex] += 1;
  }
  return {
    ...pattern,
    palette: pattern.palette.map((color, index) => ({ ...color, stitches: counts[index] ?? 0 })),
  };
}



function colorRuns(row: number[]) {
  const runs: { start: number; end: number; color: number }[] = [];
  if (!row.length) return runs;
  let start = 0;
  for (let index = 1; index <= row.length; index += 1) {
    if (index === row.length || row[index] !== row[start]) {
      runs.push({ start, end: index - 1, color: row[start] });
      start = index;
    }
  }
  return runs;
}

function rgbFromHex(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function colorDistance(first: YarnColor, second: YarnColor) {
  const a = rgbFromHex(first.hex);
  const b = rgbFromHex(second.hex);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function analyzePattern(pattern: CrochetPattern): PatternWorkload {
  let colorChanges = 0;
  let singleStitchRuns = 0;
  let busiestRowChanges = 0;
  for (const row of pattern.grid) {
    const runs = colorRuns(row);
    const rowChanges = Math.max(0, runs.length - 1);
    colorChanges += rowChanges;
    singleStitchRuns += runs.filter((run) => run.end === run.start).length;
    busiestRowChanges = Math.max(busiestRowChanges, rowChanges);
  }
  return { colorChanges, singleStitchRuns, busiestRowChanges };
}

export function simplifySingleStitchRuns(pattern: CrochetPattern): CrochetPattern {
  const grid = pattern.grid.map((row) => [...row]);
  let changed = false;
  for (const row of grid) {
    for (let pass = 0; pass < row.length; pass += 1) {
      const runs = colorRuns(row);
      const runIndex = runs.findIndex((run) => run.end === run.start);
      if (runIndex < 0 || runs.length < 2) break;
      const run = runs[runIndex];
      const left = runs[runIndex - 1];
      const right = runs[runIndex + 1];
      let targetColor: number;
      if (!left) targetColor = right.color;
      else if (!right) targetColor = left.color;
      else if (left.color === right.color) targetColor = left.color;
      else {
        const leftDistance = colorDistance(pattern.palette[run.color], pattern.palette[left.color]);
        const rightDistance = colorDistance(pattern.palette[run.color], pattern.palette[right.color]);
        if (leftDistance !== rightDistance) targetColor = leftDistance < rightDistance ? left.color : right.color;
        else if (left.end - left.start !== right.end - right.start) targetColor = left.end - left.start > right.end - right.start ? left.color : right.color;
        else targetColor = pattern.palette[left.color].stitches >= pattern.palette[right.color].stitches ? left.color : right.color;
      }
      row[run.start] = targetColor;
      changed = true;
    }
  }
  if (!changed) return pattern;
  const usedColors = [...new Set(grid.flat())].sort((a, b) => a - b);
  const remap = new Map(usedColors.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  const nextGrid = grid.map((row) => row.map((oldIndex) => remap.get(oldIndex) ?? 0));
  const palette = usedColors.map((oldIndex, index) => ({
    ...pattern.palette[oldIndex],
    label: colorLabel(index),
    stitches: 0,
  }));
  return recalculateColorCounts({ ...pattern, grid: nextGrid, palette });
}

export function setStitchColor(pattern: CrochetPattern, x: number, y: number, colorIndex: number): CrochetPattern {
  if (
    !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(colorIndex) ||
    x < 0 || y < 0 || x >= pattern.width || y >= pattern.height ||
    colorIndex < 0 || colorIndex >= pattern.palette.length
  ) return pattern;
  if (pattern.grid[y][x] === colorIndex) return pattern;
  const grid = pattern.grid.map((row, rowIndex) =>
    rowIndex === y ? row.map((color, columnIndex) => columnIndex === x ? colorIndex : color) : row,
  );
  return recalculateColorCounts({ ...pattern, grid });
}

export function setPaletteColor(pattern: CrochetPattern, colorIndex: number, hex: string): CrochetPattern {
  if (!pattern.palette[colorIndex] || !/^#[0-9a-f]{6}$/i.test(hex)) return pattern;
  return {
    ...pattern,
    palette: pattern.palette.map((color, index) => index === colorIndex ? { ...color, hex } : color),
  };
}

export function setPaletteYarnName(pattern: CrochetPattern, colorIndex: number, name: string): CrochetPattern {
  const color = pattern.palette[colorIndex];
  if (!color) return pattern;
  const yarnName = name.trim().slice(0, 36) || undefined;
  if (color.yarnName === yarnName) return pattern;
  return {
    ...pattern,
    palette: pattern.palette.map((entry, index) => index === colorIndex ? { ...entry, yarnName } : entry),
  };
}

export function replacePatternColor(pattern: CrochetPattern, fromIndex: number, toIndex: number): CrochetPattern {
  if (fromIndex === toIndex || !pattern.palette[fromIndex] || !pattern.palette[toIndex]) return pattern;
  const replaced = pattern.grid.map((row) => row.map((colorIndex) => colorIndex === fromIndex ? toIndex : colorIndex));
  const usedIndexes = [...new Set(replaced.flat())].sort((a, b) => a - b);
  const nextIndex = new Map(usedIndexes.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  const palette = usedIndexes.map((oldIndex, index) => ({
    ...pattern.palette[oldIndex],
    label: colorLabel(index),
    stitches: 0,
  }));
  const grid = replaced.map((row) => row.map((oldIndex) => nextIndex.get(oldIndex) ?? 0));
  return recalculateColorCounts({ ...pattern, grid, palette });
}

export function setStitchSymbol(
  pattern: CrochetPattern,
  x: number,
  y: number,
  symbol: StitchSymbol | null,
): CrochetPattern {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= pattern.width || y >= pattern.height) return pattern;
  if (pattern.symbols[y][x] === symbol) return pattern;
  const symbols = pattern.symbols.map((row, rowIndex) =>
    rowIndex === y ? row.map((value, columnIndex) => columnIndex === x ? symbol : value) : row,
  );
  return { ...pattern, symbols };
}

export function setCrochetStitch(
  pattern: CrochetPattern,
  stitch: CrochetStitch,
): CrochetPattern {
  if (pattern.crochetStitch === stitch) return pattern;
  return { ...pattern, crochetStitch: stitch };
}

export function getWrittenRows(pattern: CrochetPattern): WrittenRow[] {
  const rows: WrittenRow[] = [];
  for (let rowIndex = 0; rowIndex < pattern.height; rowIndex += 1) {
    const gridY = pattern.height - rowIndex - 1;
    const chartRow = pattern.grid[gridY];
    const direction = rowIndex % 2 === 0 ? "right to left" : "left to right";
    const stitchColumns = Array.from({ length: pattern.width }, (_, index) =>
      direction === "right to left" ? pattern.width - index - 1 : index,
    );
    const workedRow = stitchColumns.map((column) => chartRow[column]);
    const runs: PatternRun[] = [];
    for (const colorIndex of workedRow) {
      const lastRun = runs[runs.length - 1];
      if (lastRun?.colorIndex === colorIndex) lastRun.stitches += 1;
      else {
        const color = pattern.palette[colorIndex];
        runs.push({ colorIndex, label: color.label, yarnName: color.yarnName, hex: color.hex, stitches: 1 });
      }
    }
    const marks = stitchColumns.flatMap((column, index) => {
      const symbol = pattern.symbols[gridY]?.[column];
      if (!symbol) return [];
      const option = STITCH_SYMBOLS.find((entry) => entry.id === symbol);
      return option ? [{ position: index + 1, symbol, glyph: option.glyph, name: option.name, colorLabel: pattern.palette[chartRow[column]].label }] : [];
    });
    rows.push({
      row: rowIndex + 1,
      side: rowIndex % 2 === 0 ? "right side" : "wrong side",
      direction,
      runs,
      marks,
      totalStitches: pattern.width,
    });
  }
  return rows;
}

export function describeRow(
  row: WrittenRow,
  craft: Craft,
  crochetStitch: CrochetStitch = "single",
) {
  const stitchName =
    CROCHET_STITCHES.find((s) => s.id === crochetStitch)?.name ??
    "Single crochet";

  const sections = row.runs.map((run) => {
    const count = `${run.stitches} ${run.stitches === 1 ? "stitch" : "stitches"}`;
    const yarn = `Color ${run.label}${run.yarnName ? ` (${run.yarnName})` : ""}`;

    if (craft === "knitting") {
      return `${row.side === "right side" ? "knit" : "purl"} ${count} in ${yarn}`;
    }

    return run.stitches === 1
      ? `make one ${stitchName.toLowerCase()} stitch in ${yarn}`
      : `make ${run.stitches} ${stitchName.toLowerCase()} stitches in ${yarn}`;
  });

  const marks = row.marks.length
    ? ` Marks: ${row.marks
        .map(
          (mark) =>
            `place a ${mark.name.toLowerCase()} over stitch ${mark.position} in Color ${mark.colorLabel}`,
        )
        .join("; ")}.`
    : "";

  return `Row ${row.row}, ${row.side}, from ${row.direction}: ${sections.join(", then ")}. Total: ${row.totalStitches} ${row.totalStitches === 1 ? "stitch" : "stitches"}.${marks}`;
}

export function formatPatternText(pattern: CrochetPattern, craft: Craft, options: PatternOptions = {}) {
  const colors = pattern.palette
    .map((color) => `- Color ${color.label}${color.yarnName ? ` (${color.yarnName})` : ""}: ${color.hex.toUpperCase()}, ${color.stitches.toLocaleString()} ${color.stitches === 1 ? "stitch" : "stitches"}`)
    .join("\n");
  const usedSymbols = [...new Set(pattern.symbols.flat().filter((symbol): symbol is StitchSymbol => Boolean(symbol)))];
  const symbolLines = usedSymbols
    .map((symbol) => {
      const option = STITCH_SYMBOLS.find((entry) => entry.id === symbol);
      return `- ${option?.glyph ?? "?"}: ${option?.name ?? symbol}`;
    })
    .join("\n");
  const workload = analyzePattern(pattern);
  const gaugeDefaults = defaultGauge(craft);
  const stitchGauge = clampGauge(options.stitchesPerFourInches, gaugeDefaults.stitchesPerFourInches);
  const rowGauge = clampGauge(options.rowsPerFourInches, gaugeDefaults.rowsPerFourInches);
  const estimatedSize = approximateSizeInches(pattern.width, pattern.height, stitchGauge, rowGauge);
  const details = [
    `Chart size: ${pattern.width} stitches wide by ${pattern.height} rows.`,
    `Craft: ${craft === "crochet" ? "crochet" : "knitting"}.`,
    `Colors: ${pattern.palette.length}.`,
    `Color changes across rows: ${workload.colorChanges}.`,
    `Single-stitch color runs to review: ${workload.singleStitchRuns}.`,
    `Gauge: ${stitchGauge} stitches and ${rowGauge} rows per 4 inches. Estimated finished size: ${estimatedSize.width.toFixed(1)} × ${estimatedSize.height.toFixed(1)} inches; confirm with a swatch.`,
    options.mirrored ? "The chart has been mirrored left to right." : "",
    options.rotation ? `The source photo was rotated ${options.rotation} degrees clockwise before charting.` : "",
  ].filter(Boolean);
  const crochetStitchOption = CROCHET_STITCHES.find(
    (s) => s.id === pattern.crochetStitch,
  );

  const stitchKeyLines =
    craft === "crochet" && crochetStitchOption
      ? [`- ${crochetStitchOption.name} (${crochetStitchOption.abbreviation})`]
      : [];

  const stitchInstruction = crochetStitchOption
    ? `Each square is one ${crochetStitchOption.name.toLowerCase()} stitch.`
    : "Each square is one single crochet stitch.";

  const craftNotes = craft === "crochet"
    ? [
      "Work from the bottom of the chart to the top. Row 1 starts at the lower-right corner. Turn the work after every row.",
      "The right side means the front of your work; the wrong side means the back.",
      stitchInstruction,
      "Each number tells you how many stitches in a row use one color. Change yarn at each color change. Carry unused yarn or cut it using the method you prefer.",
    ]
    : [
      "Work flat rows from the bottom of the chart to the top. The right side means the front; the wrong side means the back. Turn the work after every row.",
      "On right-side rows, knit each stitch. On wrong-side rows, purl each stitch. The row tells you how many stitches to make in each color.",
      "To knit, insert the right needle into the next stitch from front to back, wrap the yarn around it, and pull a loop through. To purl, keep the yarn in front, insert the needle from right to left, wrap the yarn, and pull a loop through.",
      `The chart uses ${options.stitchesPerFourInches ?? 18} stitches and ${options.rowsPerFourInches ?? 24} rows per 4 inches to shape its boxes. Your actual size depends on your yarn and tension.`,
    ];

  return [
    `# Stitchform ${craft === "crochet" ? "crochet" : "knitting"} pattern`,
    "",
    ...details,
    "",
    "## Color key",
    colors,
    ...(stitchKeyLines.length ? ["", "## Stitch key", ...stitchKeyLines] : []),
    ...(symbolLines ? ["", "## Extra stitch marks", ...symbolLines] : []),
    "",
    "## How to work this pattern",
    ...craftNotes,
    "",
    "## Row-by-row instructions",
    ...getWrittenRows(pattern).map((row) =>
      describeRow(row, craft, pattern.crochetStitch),
    ),
    "",
    "Swatch first. Yarn shades, lighting, and stitch tension can change the finished look.",
  ].join("\n");
}
