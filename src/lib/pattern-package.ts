import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { canvasToBlob, createPatternCanvas } from "./pattern-renderer";
import {
  CROCHET_STITCHES,
  defaultGauge,
  describeRow,
  formatPatternText,
  STITCH_SYMBOLS,
  type Craft,
  type CrochetPattern,
  type CrochetStitch,
  type StitchSymbol,
  type PatternOptions,
} from "./pattern";

export type PatternPackageProgress = (message: string, percent: number) => void;

const PAGE_MARGIN = 12;
const PDF_CELL_WIDTH = 4.2;

function safePdfText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[×✕]/g, "x")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/·/g, "-")
    .replace(/✓/g, "done")
    .replace(/□/g, "[]")
    .replace(/[^\x20-\x7e]/g, " ");
}

function rgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function inkFor(hex: string): [number, number, number] {
  const [red, green, blue] = rgb(hex);
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 > 155 ? [38, 52, 43] : [255, 250, 241];
}

function pdfMark(document: jsPDF, symbol: StitchSymbol, x: number, y: number, width: number, height: number, color: [number, number, number]) {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const size = Math.min(width, height) * 0.62;
  const half = size / 2;
  document.setDrawColor(...color);
  document.setFillColor(...color);
  document.setLineWidth(Math.max(0.28, size * 0.08));
  if (symbol === "dot") document.circle(cx, cy, size * 0.18, "F");
  else if (symbol === "circle") document.circle(cx, cy, size * 0.32, "S");
  else if (symbol === "triangle") document.triangle(cx, cy - half, cx + half * 0.86, cy + half * 0.55, cx - half * 0.86, cy + half * 0.55, "S");
  else if (symbol === "diamond") {
    document.line(cx, cy - half, cx + half, cy);
    document.line(cx + half, cy, cx, cy + half);
    document.line(cx, cy + half, cx - half, cy);
    document.line(cx - half, cy, cx, cy - half);
  } else if (symbol === "plus") {
    document.line(cx - half * 0.7, cy, cx + half * 0.7, cy);
    document.line(cx, cy - half * 0.7, cx, cy + half * 0.7);
  } else if (symbol === "cross") {
    document.line(cx - half * 0.7, cy - half * 0.7, cx + half * 0.7, cy + half * 0.7);
    document.line(cx + half * 0.7, cy - half * 0.7, cx - half * 0.7, cy + half * 0.7);
  } else if (symbol === "square") document.rect(cx - half * 0.65, cy - half * 0.65, size * 0.65, size * 0.65, "S");
  else document.line(cx - half * 0.75, cy, cx + half * 0.75, cy);
}

function pdfCrochetStitch(
  document: jsPDF,
  stitch: CrochetStitch,
  x: number,
  y: number,
  width: number,
  height: number,
  color: [number, number, number],
) {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const size = Math.min(width, height) * 0.62;
  const half = size / 2;

  document.setDrawColor(...color);
  document.setFillColor(...color);
  document.setLineWidth(Math.max(0.28, size * 0.08));

  if (stitch === "single") {
    document.line(
      cx - half * 0.58,
      cy - half * 0.58,
      cx + half * 0.58,
      cy + half * 0.58,
    );
    document.line(
      cx + half * 0.58,
      cy - half * 0.58,
      cx - half * 0.58,
      cy + half * 0.58,
    );
  } else {
    const stemTop = cy - half * 0.8;
    const stemBottom = cy + half * 0.8;
    const barY = stemTop;
    const barHalf = half * 0.65;

    document.line(cx, stemTop, cx, stemBottom);
    document.line(cx - barHalf, barY, cx + barHalf, barY);

    const slashCount =
      stitch === "halfDouble"
        ? 1
        : stitch === "double"
          ? 2
          : stitch === "treble"
            ? 3
            : 4;

    const slashSpacing = (stemBottom - stemTop) / (slashCount + 1);
    for (let i = 1; i <= slashCount; i++) {
      const yPos = stemTop + slashSpacing * i;
      const xOffset = half * 0.35;
      document.line(
        cx - xOffset,
        yPos - xOffset,
        cx + xOffset,
        yPos + xOffset,
      );
    }
  }
}

function drawBaseSymbol(
  document: jsPDF,
  craft: Craft,
  crochetStitch: CrochetStitch,
  x: number,
  y: number,
  width: number,
  height: number,
  color: [number, number, number],
) {
  if (craft === "crochet") {
    pdfCrochetStitch(document, crochetStitch, x, y, width, height, color);
    return;
  }

  document.setDrawColor(...color);
  document.setLineWidth(Math.max(0.24, Math.min(width, height) * 0.07));
  const markWidth = width * 0.24;
  const markHeight = height * 0.44;
  document.rect(
    x + (width - markWidth) / 2,
    y + (height - markHeight) / 2,
    markWidth,
    markHeight,
    "S",
  );
}

function makeGridPdf(pattern: CrochetPattern, craft: Craft, options: PatternOptions, view: "chart" | "diagram") {
  const document = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const gauge = defaultGauge(craft);
  const stitchGauge = Math.max(4, Math.min(100, options.stitchesPerFourInches ?? gauge.stitchesPerFourInches));
  const rowGauge = Math.max(4, Math.min(100, options.rowsPerFourInches ?? gauge.rowsPerFourInches));
  const cellHeight = PDF_CELL_WIDTH * Math.max(0.3, Math.min(2, stitchGauge / rowGauge));
  const gutter = 9;
  const header = 21;
  const availableWidth = pageWidth - PAGE_MARGIN * 2 - gutter;
  const availableHeight = pageHeight - PAGE_MARGIN * 2 - header - 8;
  const columnsPerPage = Math.max(1, Math.floor(availableWidth / PDF_CELL_WIDTH));
  const rowsPerPage = Math.max(1, Math.floor(availableHeight / cellHeight));
  const pageCount = Math.ceil(pattern.width / columnsPerPage) * Math.ceil(pattern.height / rowsPerPage);
  let pageIndex = 0;

  for (let topRow = 0; topRow < pattern.height; topRow += rowsPerPage) {
    for (let leftColumn = 0; leftColumn < pattern.width; leftColumn += columnsPerPage) {
      if (pageIndex > 0) document.addPage();
      const rowCount = Math.min(rowsPerPage, pattern.height - topRow);
      const columnCount = Math.min(columnsPerPage, pattern.width - leftColumn);
      const bottomRowNumber = pattern.height - topRow - rowCount + 1;
      const topRowNumber = pattern.height - topRow;
      const rightColumnNumber = leftColumn + columnCount;
      pageIndex += 1;

      document.setFont("helvetica", "bold");
      document.setFontSize(12);
      document.setTextColor(38, 55, 46);
      document.text(view === "chart" ? "Color chart" : "Stitch diagram", PAGE_MARGIN, PAGE_MARGIN + 4);
      document.setFont("helvetica", "normal");
      document.setFontSize(7);
      document.setTextColor(85, 96, 86);
      document.text(`Columns ${leftColumn + 1}-${rightColumnNumber} | Rows ${bottomRowNumber}-${topRowNumber} | Tile ${pageIndex} of ${pageCount}`, PAGE_MARGIN, PAGE_MARGIN + 10);

      const gridX = PAGE_MARGIN + gutter;
      const gridY = PAGE_MARGIN + header;
      for (let localColumn = 0; localColumn < columnCount; localColumn += 1) {
        const columnNumber = leftColumn + localColumn + 1;
        if (columnNumber % 5 === 0 || localColumn === 0 || localColumn === columnCount - 1) {
          document.setFont("helvetica", "normal");
          document.setFontSize(5.5);
          document.setTextColor(74, 85, 76);
          document.text(String(columnNumber), gridX + localColumn * PDF_CELL_WIDTH + PDF_CELL_WIDTH / 2, gridY - 2, { align: "center" });
        }
      }

      for (let localRow = 0; localRow < rowCount; localRow += 1) {
        const gridYIndex = topRow + localRow;
        const rowNumber = pattern.height - gridYIndex;
        const y = gridY + localRow * cellHeight;
        if (rowNumber % 5 === 0 || localRow === 0 || localRow === rowCount - 1) {
          document.setFont("helvetica", "normal");
          document.setFontSize(5.5);
          document.setTextColor(74, 85, 76);
          document.text(String(rowNumber), gridX - 2, y + cellHeight * 0.72, { align: "right" });
        }
        for (let localColumn = 0; localColumn < columnCount; localColumn += 1) {
          const column = leftColumn + localColumn;
          const colorIndex = pattern.grid[gridYIndex][column];
          const yarnColor = pattern.palette[colorIndex];
          const x = gridX + localColumn * PDF_CELL_WIDTH;
          const color = rgb(yarnColor.hex);
          document.setFillColor(...color);
          document.rect(x, y, PDF_CELL_WIDTH, cellHeight, "F");
          const custom = pattern.symbols[gridYIndex]?.[column];
          if (custom) pdfMark(document, custom, x, y, PDF_CELL_WIDTH, cellHeight, inkFor(yarnColor.hex));
          else if (view === "diagram")
            drawBaseSymbol(
              document,
              craft,
              pattern.crochetStitch,
              x,
              y,
              PDF_CELL_WIDTH,
              cellHeight,
              inkFor(yarnColor.hex),
            );
        }
      }

      document.setDrawColor(104, 114, 103);
      document.setLineWidth(0.12);
      for (let column = 0; column <= columnCount; column += 1) {
        const x = gridX + column * PDF_CELL_WIDTH;
        document.line(x, gridY, x, gridY + rowCount * cellHeight);
      }
      for (let row = 0; row <= rowCount; row += 1) {
        const y = gridY + row * cellHeight;
        document.line(gridX, y, gridX + columnCount * PDF_CELL_WIDTH, y);
      }
      document.setFont("helvetica", "normal");
      document.setFontSize(6);
      document.setTextColor(90, 100, 91);
      document.text("Rows are shown from the top down; Row 1 is at the bottom of the full chart.", PAGE_MARGIN, pageHeight - 6);
    }
  }

  drawColorKey(document, pattern, "Yarn color key");
  if (view === "diagram") drawStitchKey(document, craft, pattern);
  return document.output("blob");
}

function createInstructionsPdf(markdown: string) {
  const document = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const margin = 14;
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const bodyWidth = pageWidth - margin * 2;
  let y = 18;

  for (const sourceLine of markdown.split("\n")) {
    const headingLevel = sourceLine.startsWith("# ") ? 1 : sourceLine.startsWith("## ") ? 2 : 0;
    const line = safePdfText(sourceLine.replace(/^#{1,2}\s*/, "").replace(/^-\s*/, ""));
    if (!line) {
      y += 3;
      continue;
    }
    document.setFont("helvetica", headingLevel ? "bold" : "normal");
    document.setFontSize(headingLevel === 1 ? 16 : headingLevel === 2 ? 12 : 9);
    document.setTextColor(headingLevel ? 38 : 45, headingLevel ? 55 : 51, headingLevel ? 46 : 45);
    const lines = document.splitTextToSize(line, bodyWidth) as string[];
    const lineHeight = headingLevel ? 7 : 5;
    for (const wrapped of lines) {
      if (y > pageHeight - margin) {
        document.addPage();
        y = 18;
      }
      document.text(wrapped, margin, y);
      y += lineHeight;
    }
  }
  return document.output("blob");
}

function drawColorKey(document: jsPDF, pattern: CrochetPattern, title: string) {
  document.addPage();
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  document.setFont("helvetica", "bold");
  document.setFontSize(14);
  document.setTextColor(38, 55, 46);
  document.text(title, PAGE_MARGIN, 17);
  document.setFont("helvetica", "normal");
  document.setFontSize(7);
  document.setTextColor(85, 96, 86);
  const gauge = defaultGauge("crochet");
  document.text(`${pattern.width} stitches wide | ${pattern.height} rows | ${pattern.palette.length} yarn colors`, PAGE_MARGIN, 23);
  const columns = 2;
  const columnWidth = (pageWidth - PAGE_MARGIN * 2) / columns;
  const rowsPerColumn = Math.ceil(pattern.palette.length / columns);
  const lineHeight = Math.min(8, (pageHeight - 42) / Math.max(rowsPerColumn, 1));
  pattern.palette.forEach((color, index) => {
    const column = Math.floor(index / rowsPerColumn);
    const row = index % rowsPerColumn;
    const x = PAGE_MARGIN + column * columnWidth;
    const y = 31 + row * lineHeight;
    const [red, green, blue] = rgb(color.hex);
    document.setFillColor(red, green, blue);
    document.setDrawColor(110, 116, 106);
    document.rect(x, y - 3.5, 5, 5, "FD");
    document.setFont("helvetica", "normal");
    document.setFontSize(7);
    document.setTextColor(38, 52, 43);
    const yarnName = color.yarnName ? ` (${safePdfText(color.yarnName)})` : "";
    document.text(`Color ${color.label}${yarnName} | ${color.hex.toUpperCase()} | ${color.stitches.toLocaleString()} stitches`, x + 8, y, { maxWidth: columnWidth - 10 });
  });
}

function drawStitchKey(
  document: jsPDF,
  craft: Craft,
  pattern: CrochetPattern,
) {
  document.addPage();
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();

  document.setFont("helvetica", "bold");
  document.setFontSize(14);
  document.setTextColor(38, 55, 46);
  document.text("Stitch key", PAGE_MARGIN, 17);

  let y = 31;

  if (craft === "crochet") {
    const stitchOption = CROCHET_STITCHES.find(
      (s) => s.id === pattern.crochetStitch,
    );

    if (stitchOption) {
      pdfCrochetStitch(
        document,
        pattern.crochetStitch,
        PAGE_MARGIN,
        y - 4,
        10,
        10,
        [38, 52, 43],
      );
      document.setFont("helvetica", "normal");
      document.setFontSize(9);
      document.setTextColor(38, 52, 43);
      document.text(
        `${stitchOption.name} (${stitchOption.abbreviation})`,
        PAGE_MARGIN + 14,
        y + 2,
      );
      y += 12;
    }

    document.setFont("helvetica", "normal");
    document.setFontSize(9);
    document.setTextColor(38, 52, 43);
    document.text(
      "Each square shows one stitch in its yarn color.",
      PAGE_MARGIN,
      y,
    );
    y += 10;
  } else {
    document.setFont("helvetica", "normal");
    document.setFontSize(9);
    document.setTextColor(38, 52, 43);
    const notes = [
      "A small square means knit on the front side and purl on the back side.",
      "Each square shows one stitch in its yarn color.",
    ];
    notes.forEach((note, index) => {
      document.text(note, PAGE_MARGIN, y + index * 7);
    });
    y += notes.length * 7 + 4;
  }

  const usedSymbols = [
    ...new Set(
      pattern.symbols
        .flat()
        .filter((symbol): symbol is StitchSymbol => Boolean(symbol)),
    ),
  ];

  document.setFont("helvetica", "bold");
  document.text("Extra marks", PAGE_MARGIN, y);
  y += 7;

  document.setFont("helvetica", "normal");
  usedSymbols.forEach((symbol) => {
    const option = STITCH_SYMBOLS.find((item) => item.id === symbol);
    if (option) {
      document.text(`${option.name} mark`, PAGE_MARGIN, y);
      y += 6;
    }
  });

  if (y > pageHeight - 16) {
    document.setFontSize(7);
    document.text(
      `${usedSymbols.length} extra mark types used in this chart.`,
      PAGE_MARGIN,
      pageHeight - 10,
    );
  }
}

export async function createPatternPackage(
  pattern: CrochetPattern,
  craft: Craft,
  options: PatternOptions,
  onProgress?: PatternPackageProgress,
): Promise<Blob> {
  onProgress?.("Drawing the color chart", 12);
  const chartCanvas = createPatternCanvas(pattern, {
    craft,
    view: "chart",
    cellSize: 8,
    stitchesPerFourInches: options.stitchesPerFourInches,
    rowsPerFourInches: options.rowsPerFourInches,
    includeLegend: true,
  });
  const chartPng = await canvasToBlob(chartCanvas);
  onProgress?.("Building printable charts", 32);
  const chartPdf = makeGridPdf(pattern, craft, options, "chart");
  const stitchDiagramPdf = makeGridPdf(pattern, craft, options, "diagram");
  const instructionsMarkdown = formatPatternText(pattern, craft, options);
  const instructionsPdf = createInstructionsPdf(instructionsMarkdown);
  onProgress?.("Packing the files", 78);

  const zip = new JSZip();
  zip.file("color-chart.png", chartPng);
  zip.file("color-chart.pdf", chartPdf);
  zip.file("written-instructions.md", instructionsMarkdown);
  zip.file("written-instructions.pdf", instructionsPdf);
  zip.file("stitch-diagram.pdf", stitchDiagramPdf);
  zip.file("README.md", [
    "# Stitchform pattern package",
    "",
    "This package was prepared entirely on your device. It does not contain the source photo.",
    "",
    "- `color-chart.png`: full color chart with color key.",
    "- `color-chart.pdf`: printable chart pages and color key.",
    "- `written-instructions.md` and `written-instructions.pdf`: complete row-by-row instructions.",
    "- `stitch-diagram.pdf`: stitch symbols, color key, and symbol key.",
    "",
  ].join("\n"));
  const output = await zip.generateAsync(
    { type: "blob", compression: "DEFLATE", compressionOptions: { level: 5 } },
    (metadata) => onProgress?.("Packing the files", 78 + Math.round(metadata.percent * 0.22)),
  );
  onProgress?.("Pattern package ready", 100);
  return output;
}
