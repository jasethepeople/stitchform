import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { drawPatternCanvas, type PatternView } from "@/lib/pattern-renderer";
import type { Craft, CrochetPattern, StitchSymbol } from "@/lib/pattern";

type ChartCanvasProps = {
  pattern: CrochetPattern;
  craft: Craft;
  view: PatternView;
  cellSize: number;
  stitchesPerFourInches: number;
  rowsPerFourInches: number;
  activeColor: number;
  activeSymbol: StitchSymbol | null;
  editTool: "color" | "symbol";
  currentRow: number;
  completedRows: ReadonlySet<number>;
  onColorStitch: (x: number, y: number, colorIndex: number) => void;
  onMarkStitch: (x: number, y: number, symbol: StitchSymbol | null) => void;
};

export default function ChartCanvas({
  pattern,
  craft,
  view,
  cellSize,
  stitchesPerFourInches,
  rowsPerFourInches,
  activeColor,
  activeSymbol,
  editTool,
  currentRow,
  completedRows,
  onColorStitch,
  onMarkStitch,
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousRow = useRef(currentRow);
  const layoutRef = useRef<{ chartLeft: number; chartTop: number; cellWidth: number; cellHeight: number } | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    try {
      layoutRef.current = drawPatternCanvas(canvasRef.current, pattern, {
        craft,
        view,
        cellSize,
        stitchesPerFourInches,
        rowsPerFourInches,
        includeLegend: false,
        currentRow,
        completedRows,
        selectedCell,
      });
    } catch {
      layoutRef.current = null;
    }
  }, [pattern, craft, view, cellSize, stitchesPerFourInches, rowsPerFourInches, currentRow, completedRows, selectedCell]);

  useEffect(() => {
    if (previousRow.current !== currentRow && layoutRef.current && scrollRef.current) {
      const layout = layoutRef.current;
      const top = layout.chartTop + (pattern.height - currentRow) * layout.cellHeight;
      scrollRef.current.scrollTop = Math.max(0, top - scrollRef.current.clientHeight / 2);
    }
    previousRow.current = currentRow;
  }, [currentRow, pattern.height]);

  function findCell(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    const layout = layoutRef.current;
    if (!canvas || !layout) return null;
    const bounds = canvas.getBoundingClientRect();
    const scaleX = canvas.width / bounds.width;
    const scaleY = canvas.height / bounds.height;
    const x = Math.floor((clientX - bounds.left) * scaleX - layout.chartLeft) / layout.cellWidth;
    const y = Math.floor((clientY - bounds.top) * scaleY - layout.chartTop) / layout.cellHeight;
    const column = Math.floor(x);
    const row = Math.floor(y);
    if (column < 0 || row < 0 || column >= pattern.width || row >= pattern.height) return null;
    return { x: column, y: row };
  }

  function applyAt(clientX: number, clientY: number) {
    const cell = findCell(clientX, clientY);
    if (!cell) return;
    setSelectedCell(cell);
    if (editTool === "color") onColorStitch(cell.x, cell.y, activeColor);
    else onMarkStitch(cell.x, cell.y, activeSymbol);
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!selectedCell) return;
    const next = { ...selectedCell };
    if (event.key === "ArrowLeft") next.x = Math.max(0, next.x - 1);
    else if (event.key === "ArrowRight") next.x = Math.min(pattern.width - 1, next.x + 1);
    else if (event.key === "ArrowUp") next.y = Math.max(0, next.y - 1);
    else if (event.key === "ArrowDown") next.y = Math.min(pattern.height - 1, next.y + 1);
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (editTool === "color") onColorStitch(selectedCell.x, selectedCell.y, activeColor);
      else onMarkStitch(selectedCell.x, selectedCell.y, activeSymbol);
      return;
    } else return;
    event.preventDefault();
    setSelectedCell(next);
  }

  return (
    <div className="chart-scroll" ref={scrollRef}>
      <canvas
        ref={canvasRef}
        className="chart-canvas"
        tabIndex={0}
        role="application"
        aria-label={`Interactive ${craft === "crochet" ? "crochet" : "knitting"} chart, ${pattern.width} stitches wide and ${pattern.height} rows tall. Click a square to ${editTool === "color" ? "paint it with the selected color" : "add or remove a symbol"}. Use arrow keys to select a square, then press Enter to edit it.`}
        onClick={(event) => applyAt(event.clientX, event.clientY)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
