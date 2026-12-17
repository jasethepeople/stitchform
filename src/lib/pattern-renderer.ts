import {
  defaultGauge,
  CROCHET_STITCHES,
  STITCH_SYMBOLS,
  type Craft,
  type CrochetPattern,
  type CrochetStitch,
  type StitchSymbol,
} from "./pattern";

export type PatternView = "chart" | "diagram";

export type RenderOptions = {
  craft: Craft;
  view: PatternView;
  stitchesPerFourInches?: number;
  rowsPerFourInches?: number;
  cellSize?: number;
  includeLegend?: boolean;
  currentRow?: number;
  completedRows?: ReadonlySet<number>;
  selectedCell?: { x: number; y: number } | null;
};

const LABEL_GUTTER = 34;
const TOP_GUTTER = 26;
const SYMBOLS = new Map(STITCH_SYMBOLS.map((symbol) => [symbol.id, symbol]));

function contrastInk(hex: string) {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 > 155 ? "#25352d" : "#fffaf1";
}

function drawSymbol(
  context: CanvasRenderingContext2D,
  symbol: StitchSymbol,
  centerX: number,
  centerY: number,
  size: number,
  ink: string,
) {
  const half = size / 2;
  context.save();
  context.strokeStyle = ink;
  context.fillStyle = ink;
  context.lineWidth = Math.max(0.65, size * 0.16);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();

  if (symbol === "dot") {
    context.arc(centerX, centerY, size * 0.19, 0, Math.PI * 2);
    context.fill();
  } else if (symbol === "circle") {
    context.arc(centerX, centerY, size * 0.34, 0, Math.PI * 2);
    context.stroke();
  } else if (symbol === "triangle") {
    context.moveTo(centerX, centerY - half * 0.82);
    context.lineTo(centerX + half * 0.78, centerY + half * 0.65);
    context.lineTo(centerX - half * 0.78, centerY + half * 0.65);
    context.closePath();
    context.stroke();
  } else if (symbol === "diamond") {
    context.moveTo(centerX, centerY - half * 0.8);
    context.lineTo(centerX + half * 0.8, centerY);
    context.lineTo(centerX, centerY + half * 0.8);
    context.lineTo(centerX - half * 0.8, centerY);
    context.closePath();
    context.stroke();
  } else if (symbol === "plus") {
    context.moveTo(centerX - half * 0.6, centerY);
    context.lineTo(centerX + half * 0.6, centerY);
    context.moveTo(centerX, centerY - half * 0.6);
    context.lineTo(centerX, centerY + half * 0.6);
    context.stroke();
  } else if (symbol === "cross") {
    context.moveTo(centerX - half * 0.58, centerY - half * 0.58);
    context.lineTo(centerX + half * 0.58, centerY + half * 0.58);
    context.moveTo(centerX + half * 0.58, centerY - half * 0.58);
    context.lineTo(centerX - half * 0.58, centerY + half * 0.58);
    context.stroke();
  } else if (symbol === "square") {
    context.rect(centerX - half * 0.65, centerY - half * 0.65, size * 0.65, size * 0.65);
    context.stroke();
  } else if (symbol === "dash") {
    context.moveTo(centerX - half * 0.68, centerY);
    context.lineTo(centerX + half * 0.68, centerY);
    context.stroke();
  }

  context.restore();
}

function drawCrochetStitch(
  context: CanvasRenderingContext2D,
  stitch: CrochetStitch,
  centerX: number,
  centerY: number,
  size: number,
  ink: string,
) {
  const half = size / 2;
  context.save();
  context.strokeStyle = ink;
  context.fillStyle = ink;
  context.lineWidth = Math.max(0.65, size * 0.16);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();

  if (stitch === "single") {
    // Standard single-crochet cross.
    context.moveTo(centerX - half * 0.58, centerY - half * 0.58);
    context.lineTo(centerX + half * 0.58, centerY + half * 0.58);
    context.moveTo(centerX + half * 0.58, centerY - half * 0.58);
    context.lineTo(centerX - half * 0.58, centerY + half * 0.58);
    context.stroke();
  } else {
    // T-shaped stem with slashes for hdc / dc / tr / dtr.
    const stemTop = centerY - half * 0.8;
    const stemBottom = centerY + half * 0.8;
    const barY = stemTop;
    const barHalf = half * 0.65;

    context.moveTo(centerX, stemTop);
    context.lineTo(centerX, stemBottom);
    context.moveTo(centerX - barHalf, barY);
    context.lineTo(centerX + barHalf, barY);
    context.stroke();

    const slashCount =
      stitch === "halfDouble"
        ? 1
        : stitch === "double"
          ? 2
          : stitch === "treble"
            ? 3
            : 4; // doubleTreble

    const slashSpacing = (stemBottom - stemTop) / (slashCount + 1);
    context.beginPath();
    for (let i = 1; i <= slashCount; i++) {
      const y = stemTop + slashSpacing * i;
      const xOffset = half * 0.35;
      context.moveTo(centerX - xOffset, y - xOffset);
      context.lineTo(centerX + xOffset, y + xOffset);
    }
    context.stroke();
  }

  context.restore();
}

function drawBaseStitch(
  context: CanvasRenderingContext2D,
  craft: Craft,
  crochetStitch: CrochetStitch,
  x: number,
  y: number,
  width: number,
  height: number,
  ink: string,
) {
  const size = Math.min(width, height) * 0.72;
  const centerX = x + width / 2;
  const centerY = y + height / 2;

  if (craft === "crochet") {
    drawCrochetStitch(context, crochetStitch, centerX, centerY, size, ink);
  } else {
    // Knit square.
    context.save();
    context.strokeStyle = ink;
    context.lineWidth = Math.max(0.55, size * 0.12);
    context.strokeRect(
      centerX - size * 0.21,
      centerY - size * 0.27,
      size * 0.42,
      size * 0.54,
    );
    context.restore();
  }
}

export function drawPatternCanvas(
  canvas: HTMLCanvasElement,
  pattern: CrochetPattern,
  options: RenderOptions,
) {
  const cellWidth = Math.max(3, options.cellSize ?? 6);
  const gauge = defaultGauge(options.craft);
  const stitchGauge = Math.max(4, Math.min(100, options.stitchesPerFourInches ?? gauge.stitchesPerFourInches));
  const rowGauge = Math.max(4, Math.min(100, options.rowsPerFourInches ?? gauge.rowsPerFourInches));
  const cellHeight = cellWidth * Math.max(0.3, Math.min(2, stitchGauge / rowGauge));
  const legendWidth = options.includeLegend ? 230 : 0;
  const chartWidth = pattern.width * cellWidth;
  const chartHeight = pattern.height * cellHeight;
  const padding = 12;
  const chartLeft = LABEL_GUTTER;
  const chartTop = TOP_GUTTER;
  const legendLeft = chartLeft + chartWidth + 24;
  const usedSymbols = [...new Set(pattern.symbols.flat().filter((value): value is StitchSymbol => Boolean(value)))];
  const legendHeight =
    48 +
    pattern.palette.length * 18 +
    usedSymbols.length * 15 +
    (options.craft === "knitting" ? 16 : 0) +
    (options.craft === "crochet" ? 20 : 0);
  const legendBottom = chartTop + legendHeight;
  const canvasWidth = Math.ceil(chartLeft + chartWidth + (legendWidth ? legendWidth + padding : padding));
  const canvasHeight = Math.ceil(Math.max(chartTop + chartHeight + padding, options.includeLegend ? legendBottom + padding : 0));
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not draw this chart.");
  context.clearRect(0, 0, canvasWidth, canvasHeight);
  context.fillStyle = "#fffefa";
  context.fillRect(0, 0, canvasWidth, canvasHeight);
  context.fillStyle = "#526156";
  context.font = "600 8px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";

  for (let column = 0; column < pattern.width; column += 1) {
    if (column === 0 || (column + 1) % 5 === 0 || column === pattern.width - 1 || pattern.width <= 8) {
      context.fillText(String(column + 1), chartLeft + column * cellWidth + cellWidth / 2, chartTop / 2);
    }
  }

  for (let topRow = 0; topRow < pattern.height; topRow += 1) {
    const rowNumber = pattern.height - topRow;
    const y = chartTop + topRow * cellHeight;
    const gridRow = pattern.grid[topRow];
    const isDone = options.completedRows?.has(rowNumber) ?? false;
    const isCurrent = options.currentRow === rowNumber;

    if (rowNumber % 5 === 0 || pattern.height <= 12 || isCurrent || isDone) {
      context.fillStyle = isDone ? "#47715a" : isCurrent ? "#c15f48" : "#526156";
      context.textAlign = "right";
      context.fillText(`${isDone ? "✓ " : ""}${rowNumber}`, chartLeft - 5, y + cellHeight / 2);
    }

    for (let column = 0; column < pattern.width; column += 1) {
      const x = chartLeft + column * cellWidth;
      const color = pattern.palette[gridRow[column]];
      context.fillStyle = color.hex;
      context.fillRect(x, y, cellWidth, cellHeight);
      const symbol = pattern.symbols[topRow]?.[column];
      const ink = contrastInk(color.hex);

      if (symbol) drawSymbol(context, symbol, x + cellWidth / 2, y + cellHeight / 2, Math.min(cellWidth, cellHeight) * 0.72, ink);
      else if (options.view === "diagram")
        drawBaseStitch(
          context,
          options.craft,
          pattern.crochetStitch,
          x,
          y,
          cellWidth,
          cellHeight,
          ink,
        );

      context.strokeStyle = "rgba(53, 63, 53, 0.42)";
      context.lineWidth = 0.42;
      context.strokeRect(x + 0.2, y + 0.2, cellWidth - 0.4, cellHeight - 0.4);
      if (options.selectedCell?.x === column && options.selectedCell?.y === topRow) {
        context.strokeStyle = "#fffefa";
        context.lineWidth = Math.max(1, Math.min(cellWidth, cellHeight) * 0.2);
        context.strokeRect(x + 1, y + 1, cellWidth - 2, cellHeight - 2);
        context.strokeStyle = "#26372e";
        context.lineWidth = Math.max(0.8, Math.min(cellWidth, cellHeight) * 0.11);
        context.strokeRect(x + 2.5, y + 2.5, cellWidth - 5, cellHeight - 5);
      }
      if (isDone) {
        context.fillStyle = "rgba(223, 239, 224, 0.2)";
        context.fillRect(x, y, cellWidth, cellHeight);
      }
    }

    if (isCurrent) {
      context.strokeStyle = "#b55a41";
      context.lineWidth = Math.max(1, cellHeight * 0.2);
      context.strokeRect(chartLeft, y, chartWidth, cellHeight);
    }
  }

  if (options.includeLegend) {
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "#27352e";
    context.font = "700 12px Arial, sans-serif";
    context.fillText("Color key", legendLeft, chartTop + 8);
    context.font = "9px Arial, sans-serif";
    pattern.palette.forEach((color, index) => {
      const y = chartTop + 25 + index * 18;
      context.fillStyle = color.hex;
      context.fillRect(legendLeft, y, 12, 12);
      context.strokeStyle = "#59685c";
      context.lineWidth = 0.7;
      context.strokeRect(legendLeft, y, 12, 12);
      context.fillStyle = "#26342d";
      context.fillText(`${color.label}  ${color.hex.toUpperCase()}  ${color.stitches.toLocaleString()} sts`, legendLeft + 18, y + 6);
    });

    let keyY = chartTop + 35 + pattern.palette.length * 18;
    context.fillStyle = "#27352e";
    context.font = "700 11px Arial, sans-serif";
    context.fillText("Stitch key", legendLeft, keyY);
    keyY += 17;
    context.font = "9px Arial, sans-serif";
    if (options.craft === "crochet") {
      const stitchOption = CROCHET_STITCHES.find(
        (s) => s.id === pattern.crochetStitch,
      );
      if (stitchOption) {
        drawCrochetStitch(
          context,
          pattern.crochetStitch,
          legendLeft + 6,
          keyY + 6,
          12,
          "#27352e",
        );
        context.fillText(
          `${stitchOption.name} (${stitchOption.abbreviation})`,
          legendLeft + 18,
          keyY + 6,
        );
        keyY += 16;
      }
    } else {
      context.fillText("□ Knit on the front", legendLeft, keyY);
      keyY += 16;
      context.fillText("Purl on the back", legendLeft, keyY);
      keyY += 16;
    }
    for (const id of usedSymbols) {
      const option = SYMBOLS.get(id);
      if (option) {
        context.fillText(`${option.glyph}  ${option.name}`, legendLeft, keyY);
        keyY += 15;
      }
    }
  }

  return { width: canvasWidth, height: canvasHeight, cellWidth, cellHeight, chartLeft, chartTop };
}

export function createPatternCanvas(pattern: CrochetPattern, options: RenderOptions) {
  const canvas = document.createElement("canvas");
  drawPatternCanvas(canvas, pattern, options);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png") {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Your browser could not prepare the chart image."));
    }, type);
  });
}
