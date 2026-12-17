import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FlipHorizontal,
  Grid3X3,
  ImagePlus,
  Info,
  LoaderCircle,
  Minus,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  ShieldCheck,  ScanLine,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
} from "lucide-react";
import CameraDialog from "@/components/camera-dialog";
import ChartCanvas from "@/components/chart-canvas";
import {
  analyzePattern,
  CROCHET_STITCHES,
  defaultGauge,
  describeRow,
  formatPatternText,
  getChartDimensions,
  getWrittenRows,
  mirrorPattern,
  replacePatternColor,
  setCrochetStitch,
  setPaletteColor,
  setStitchColor,
  setStitchSymbol,
  simplifySingleStitchRuns,
  STITCH_SYMBOLS,
  quantizeRgba,
  type Craft,
  type CrochetPattern,
  type CrochetStitch,
  type StitchSymbol,
  type WrittenRow,
} from "@/lib/pattern";
import { adjustPhotoPixels, getPhotoCrop } from "@/lib/photo-processing";
import { createPatternHistory, recordPatternChange, redoPatternChange, undoPatternChange, type PatternHistory } from "@/lib/pattern-history";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_WIDTH = 300;
const MAX_COLORS = 50;
type PatternView = "chart" | "diagram" | "written";

function makeSampleFile() {
  return new Promise<File>((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = 420;
    canvas.height = 420;
    const context = canvas.getContext("2d");
    if (!context) {
      reject(new Error("Your browser could not create the sample image."));
      return;
    }

    context.fillStyle = "#efe8da";
    context.fillRect(0, 0, 420, 420);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#496554";
    context.lineWidth = 15;
    context.beginPath();
    context.moveTo(211, 375);
    context.bezierCurveTo(205, 304, 212, 251, 210, 205);
    context.stroke();
    context.lineWidth = 11;
    context.beginPath();
    context.moveTo(210, 313);
    context.quadraticCurveTo(155, 275, 134, 242);
    context.moveTo(211, 290);
    context.quadraticCurveTo(278, 250, 291, 216);
    context.stroke();
    context.fillStyle = "#76906f";
    context.beginPath();
    context.ellipse(161, 280, 34, 15, -0.65, 0, Math.PI * 2);
    context.ellipse(267, 253, 36, 15, -0.6, 0, Math.PI * 2);
    context.fill();

    const centerX = 210;
    const centerY = 155;
    const petalColors = ["#d78370", "#cf765f", "#e29a7f"];
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2;
      context.save();
      context.translate(centerX, centerY);
      context.rotate(angle);
      context.fillStyle = petalColors[index % petalColors.length];
      context.beginPath();
      context.ellipse(0, -49, 25, 45, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.fillStyle = "#e7b85d";
    context.beginPath();
    context.arc(centerX, centerY, 33, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#6e5136";
    for (let dot = 0; dot < 16; dot += 1) {
      const angle = dot * 2.4;
      const radius = 8 + (dot % 4) * 5;
      context.beginPath();
      context.arc(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius, 2.1, 0, Math.PI * 2);
      context.fill();
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Your browser could not create the sample image."));
        return;
      }
      resolve(new File([blob], "sample-wildflower.png", { type: "image/png" }));
    }, "image/png");
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function fileSlug(filename: string) {
  return filename
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "stitchform-pattern";
}

function humanFileSize(size: number) {
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
}

export default function Stitchform() {
  const [file, setFile] = useState<File | null>(null);
  const [isSample, setIsSample] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [stitchesWide, setStitchesWide] = useState(36);
  const [colorLimit, setColorLimit] = useState(6);
  const [rotation, setRotation] = useState(0);
  const [mirrored, setMirrored] = useState(false);
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoPanX, setPhotoPanX] = useState(0);
  const [photoPanY, setPhotoPanY] = useState(0);
  const [photoBrightness, setPhotoBrightness] = useState(0);
  const [photoContrast, setPhotoContrast] = useState(0);
  const [craft, setCraft] = useState<Craft>("crochet");
  const [stitchesPerFourInches, setStitchesPerFourInches] = useState(
    () => defaultGauge(craft).stitchesPerFourInches,
  );
  const [rowsPerFourInches, setRowsPerFourInches] = useState(
    () => defaultGauge(craft).rowsPerFourInches,
  );
  const [pattern, setPattern] = useState<CrochetPattern | null>(null);
  const [history, setHistory] = useState<PatternHistory>(createPatternHistory);
  const [view, setView] = useState<PatternView>("chart");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [activeColor, setActiveColor] = useState(0);
  const [activeSymbol, setActiveSymbol] = useState<StitchSymbol | null>("cross");
  const [editTool, setEditTool] = useState<"color" | "symbol">("color");
  const [replaceFrom, setReplaceFrom] = useState(0);
  const [replaceTo, setReplaceTo] = useState(1);
  const [currentRow, setCurrentRow] = useState(1);
  const [completedRows, setCompletedRows] = useState<Set<number>>(() => new Set());
  const [cellSize, setCellSize] = useState(8);
  const [exportProgress, setExportProgress] = useState<{ message: string; percent: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [writtenRows, setWrittenRows] = useState<WrittenRow[]>([]);
  const galleryInput = useRef<HTMLInputElement>(null);
  const chosenByUser = useRef(false);

  useEffect(() => {
    const gauge = defaultGauge(craft);
    setStitchesPerFourInches(gauge.stitchesPerFourInches);
    setRowsPerFourInches(gauge.rowsPerFourInches);
  }, [craft]);

  useEffect(() => {
    let cancelled = false;
    void makeSampleFile()
      .then((sample) => {
        if (!cancelled && !chosenByUser.current) setFile(sample);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load the sample.");
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!file) {
      setProcessing(false);
      setPattern(null);
      setImageSize(null);
      return;
    }
    let cancelled = false;
    const imageUrl = URL.createObjectURL(file);
    const image = new Image();
    setProcessing(true);
    setError(null);
    setHistory(createPatternHistory());
    image.onload = () => {
      if (cancelled) return;
      try {
        const dimensions = getChartDimensions(
          image.naturalWidth,
          image.naturalHeight,
          stitchesWide,
          craft,
          stitchesPerFourInches,
          rowsPerFourInches,
          rotation,
        );
        setImageSize({ width: image.naturalWidth, height: image.naturalHeight });
        if (!dimensions.withinLimit) {
          setPattern(null);
          throw new Error("That shape needs more than 300 rows. Reduce the stitch width or rotate the picture.");
        }
        const canvas = document.createElement("canvas");
        canvas.width = dimensions.width;
        canvas.height = dimensions.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Your browser could not process this image.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        const quarterTurn = rotation % 180 !== 0;
        const drawWidth = quarterTurn ? canvas.height : canvas.width;
        const drawHeight = quarterTurn ? canvas.width : canvas.height;
        const crop = getPhotoCrop(image.naturalWidth, image.naturalHeight, photoZoom, photoPanX, photoPanY);
        context.translate(canvas.width / 2, canvas.height / 2);
        if (mirrored) context.scale(-1, 1);
        context.rotate((rotation * Math.PI) / 180);
        context.drawImage(image, crop.x, crop.y, crop.width, crop.height, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const adjustedPixels = adjustPhotoPixels(pixels.data, photoBrightness, photoContrast);
        const nextPattern = quantizeRgba(adjustedPixels, canvas.width, canvas.height, colorLimit);
        setPattern(nextPattern);
        setActiveColor(0);
        setCurrentRow(1);
        setCompletedRows(new Set());
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not make a pattern from this image.");
      } finally {
        setProcessing(false);
      }
    };
    image.onerror = () => {
      if (!cancelled) {
        setPattern(null);
        setError("This image could not be opened. Try a common format such as JPEG or PNG.");
        setProcessing(false);
      }
    };
    image.src = imageUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(imageUrl);
    };
  }, [file, stitchesWide, colorLimit, craft, stitchesPerFourInches, rowsPerFourInches, rotation, photoZoom, photoPanX, photoPanY, photoBrightness, photoContrast]);

  useEffect(() => {
    setWrittenRows(pattern && view === "written" ? getWrittenRows(pattern) : []);
  }, [pattern, view]);

  function commitPattern(nextPattern: CrochetPattern) {
    if (!pattern || pattern === nextPattern) return;
    setHistory((current) => recordPatternChange(current, pattern, nextPattern));
    setPattern(nextPattern);
  }

  function undoEdit() {
    const result = undoPatternChange(history, pattern);
    if (!result) return;
    setHistory(result.history);
    setPattern(result.pattern);
  }

  function redoEdit() {
    const result = redoPatternChange(history, pattern);
    if (!result) return;
    setHistory(result.history);
    setPattern(result.pattern);
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoEdit();
        else undoEdit();
      } else if (key === "y") {
        event.preventDefault();
        redoEdit();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [history, pattern]);

  const dimensions = imageSize
    ? getChartDimensions(imageSize.width, imageSize.height, stitchesWide, craft, stitchesPerFourInches, rowsPerFourInches, rotation)
    : null;
  const chartCellAspect = Math.max(
    0.3,
    Math.min(2, stitchesPerFourInches / rowsPerFourInches),
  );
  const maxZoom = pattern ? Math.max(4, Math.min(20, Math.floor(3600 / Math.max(pattern.width, pattern.height * chartCellAspect)))) : 20;
  const visibleZoom = Math.min(cellSize, maxZoom);
  const workload = pattern ? analyzePattern(pattern) : null;
  const unrotatedPreviewAspect = imageSize ? imageSize.width / imageSize.height : 1;
  const previewAspect = rotation % 180 === 0 ? unrotatedPreviewAspect : 1 / unrotatedPreviewAspect;
  const previewWidth = Math.max(1, Math.min(58, 58 * previewAspect));
  const previewHeight = Math.max(1, Math.min(58, 58 / previewAspect));
  const previewImageWidth = rotation % 180 === 0 ? previewWidth : previewHeight;
  const previewImageHeight = rotation % 180 === 0 ? previewHeight : previewWidth;
  const previewPanShift = photoZoom > 1 ? ((photoZoom - 1) / (2 * photoZoom)) * 100 : 0;
  const fileStem = fileSlug(isSample ? "wildflower" : file?.name ?? "stitchform-pattern");
  const packageOptions = {
    mirrored,
    rotation,
    stitchesPerFourInches,
    rowsPerFourInches,
  };

  useEffect(() => {
    if (!pattern) return;
    setActiveColor((value) => Math.min(value, pattern.palette.length - 1));
    setReplaceFrom((value) => Math.min(value, Math.max(0, pattern.palette.length - 1)));
    setReplaceTo((value) => Math.min(value, Math.max(0, pattern.palette.length - 1)));
    setCurrentRow((value) => Math.min(value, pattern.height));
  }, [pattern]);

  function resetPhotoAdjustments() {
    setPhotoZoom(1);
    setPhotoPanX(0);
    setPhotoPanY(0);
    setPhotoBrightness(0);
    setPhotoContrast(0);
  }

  function chooseImage(nextFile?: File) {
    if (!nextFile) return;
    if (!nextFile.type.startsWith("image/")) {
      setError("Choose an image file to make a pattern.");
      return;
    }
    if (nextFile.size > MAX_FILE_SIZE) {
      setError("That photo is over 20 MB. Choose a smaller image.");
      return;
    }
    chosenByUser.current = true;
    setError(null);
    setPattern(null);
    setImageSize(null);
    setProcessing(true);
    setIsSample(false);
    setFile(nextFile);
    setMirrored(false);
    setRotation(0);
    setCurrentRow(1);
    resetPhotoAdjustments();
    setCompletedRows(new Set());
    setView("chart");
  }

  async function loadSample() {
    try {
      const sample = await makeSampleFile();
      chosenByUser.current = true;
      setIsSample(true);
      setPattern(null);
      setImageSize(null);
      setProcessing(true);
      setFile(sample);
      setMirrored(false);
      setRotation(0);
      setError(null);
      resetPhotoAdjustments();
      setView("chart");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the sample image.");
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (nextFile) chooseImage(nextFile);
  }

  function rotatePhoto(amount: number) {
    setRotation((value) => (value + amount + 360) % 360);
    setCurrentRow(1);
    setCompletedRows(new Set());
  }

  function toggleMirror() {
    if (pattern) commitPattern(mirrorPattern(pattern));
    setMirrored((value) => !value);
    setCurrentRow(1);
    setCompletedRows(new Set());
  }

  function markRowDone() {
    setCompletedRows((previous) => {
      const next = new Set(previous);
      if (next.has(currentRow)) next.delete(currentRow);
      else next.add(currentRow);
      return next;
    });
  }

  function moveRow(direction: -1 | 1) {
    if (!pattern) return;
    if (direction === 1) {
      setCompletedRows((previous) => new Set(previous).add(currentRow));
      setCurrentRow((value) => Math.min(pattern.height, value + 1));
    } else {
      setCurrentRow((value) => Math.max(1, value - 1));
    }
  }

  async function copyPattern() {
    if (!pattern) return;
    try {
      await navigator.clipboard.writeText(formatPatternText(pattern, craft, packageOptions));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Copy is not available here. Use the package download to save the pattern instead.");
    }
  }

  async function downloadPatternPackage() {
    if (!pattern || exportProgress) return;
    setError(null);
    setExportProgress({ message: "Getting everything ready", percent: 1 });
    try {
      const { createPatternPackage } = await import("@/lib/pattern-package");
      const blob = await createPatternPackage(pattern, craft, packageOptions, (message, percent) => {
        setExportProgress({ message, percent });
      });
      downloadBlob(blob, `${fileStem}-${craft}-pattern.zip`);
      setExportProgress({ message: "Download ready", percent: 100 });
      window.setTimeout(() => setExportProgress(null), 1800);
    } catch (reason) {
      setExportProgress(null);
      setError(reason instanceof Error ? reason.message : "The pattern package could not be created.");
    }
  }

  function updateCurrentColor(x: number, y: number, index: number) {
    if (pattern) commitPattern(setStitchColor(pattern, x, y, index));
  }

  function updateSymbol(x: number, y: number, symbol: StitchSymbol | null) {
    if (pattern) commitPattern(setStitchSymbol(pattern, x, y, symbol));
  }

  function replaceColors() {
    if (!pattern || replaceFrom === replaceTo) return;
    const usedColors = new Set<number>();
    for (const row of pattern.grid) {
      for (const colorIndex of row) usedColors.add(colorIndex === replaceFrom ? replaceTo : colorIndex);
    }
    const nextIndex = [...usedColors].sort((a, b) => a - b).indexOf(replaceTo);
    const nextPattern = replacePatternColor(pattern, replaceFrom, replaceTo);
    commitPattern(nextPattern);
    setActiveColor(Math.max(0, nextIndex));
    setReplaceFrom(0);
    setReplaceTo(nextPattern.palette.length > 1 ? 1 : 0);
  }

  const directionHint = craft === "crochet"
    ? "Row 1 starts at the lower-right; turn after every row."
    : "Read front-facing rows from right to left, back-facing rows from left to right.";

  return (
    <main className="stitchform-app" id="top">
      <header className="topbar app-topbar">
        <a href="#top" className="brand" aria-label="Stitchform home"><span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span><span>Stitchform</span></a>
        <div className="topbar-right topbar-actions">
          <span className="privacy-note privacy-pill"><ShieldCheck size={14} /> Runs on this device</span>
          <Link className="button button-soft top-scan" to="/scan"><ScanLine size={15} /><span>Scan</span></Link>
          <button className="button button-soft top-print" onClick={() => window.print()} disabled={!pattern}><Printer size={16} /> Print</button>
        </div>
      </header>

      <section className="intro app-intro">
        <div>
          <div className="intro-eyebrow"><span className="eyebrow-dot" /> PHOTO → STITCH → PROJECT</div>
          <h1>Pictures into patterns.<br /><span>Yarn in your hands.</span></h1>
          <p className="intro-copy">Make a crochet or knitting chart from a photo, fine-tune the colors, and keep your place row by row.</p>
          <Link className="scan-promo-link" to="/scan"><ScanLine size={14} /> Have a printed pattern? Scan its instructions <ChevronRight size={14} /></Link>
        </div>
        <div className="intro-stamp" aria-label="Crochet and knitting supported"><span>crochet</span><b>+</b><span>knitting</span></div>
      </section>

      <div className="workspace app-workspace">
        <section className="settings-card app-settings" aria-label="Pattern settings">
          <div className="step-heading settings-title"><span className="step-number">1</span><div><h2>Choose a picture</h2><p>Start with a clear, well-lit image.</p></div></div>
          <div className="source-actions">
            <button type="button" className="button button-primary source-button" onClick={() => setCameraOpen(true)}><Camera size={17} /> Take a photo</button>
            <button type="button" className="button button-outline source-button" onClick={() => galleryInput.current?.click()}><ImagePlus size={17} /> Choose a photo</button>
            <input ref={galleryInput} className="visually-hidden" type="file" accept="image/*" onChange={chooseFile} />
          </div>
          {previewUrl ? (
            <>
              <div className="photo-summary">
              <div className="photo-preview-frame" style={{ width: `${previewWidth}px`, height: `${previewHeight}px` }}>
                <img
                  src={previewUrl}
                  alt="Selected photo preview"
                  style={{
                    width: `${previewImageWidth}px`,
                    height: `${previewImageHeight}px`,
                    transform: `rotate(${rotation}deg) scaleX(${mirrored ? -1 : 1}) scale(${photoZoom}) translate(${-photoPanX * previewPanShift}%, ${-photoPanY * previewPanShift}%)`,
                  }}
                />
              </div>
              <div><strong>{isSample ? "Wildflower sample" : file?.name}</strong><span>{imageSize ? `${imageSize.width} × ${imageSize.height} px` : file ? humanFileSize(file.size) : "Sample image"}</span><span>{isSample ? "Try the controls with this sample" : "Your photo stays on this device"}</span></div>
              <button type="button" className="button button-icon photo-remove" aria-label="Remove photo" onClick={() => { chosenByUser.current = true; setFile(null); setPattern(null); setImageSize(null); setIsSample(false); setError(null); resetPhotoAdjustments(); }}><X size={16} /></button>
            </div>
            <details className="photo-tuning">
              <summary><span>Frame & tune photo</span><small>Crop, brightness, contrast</small></summary>
              <div className="photo-tuning-fields">
                <label className="tuning-control" htmlFor="photo-zoom"><span>Zoom in</span><strong>{photoZoom.toFixed(1)}×</strong></label>
                <input id="photo-zoom" className="range-input" type="range" min="1" max="4" step="0.1" value={photoZoom} onChange={(event) => setPhotoZoom(Number(event.currentTarget.value))} />
                {photoZoom > 1 ? (
                  <div className="pan-controls">
                    <label htmlFor="photo-pan-x">Move left / right</label>
                    <input id="photo-pan-x" className="range-input" type="range" min="-1" max="1" step="0.05" value={photoPanX} onChange={(event) => setPhotoPanX(Number(event.currentTarget.value))} />
                    <label htmlFor="photo-pan-y">Move up / down</label>
                    <input id="photo-pan-y" className="range-input" type="range" min="-1" max="1" step="0.05" value={photoPanY} onChange={(event) => setPhotoPanY(Number(event.currentTarget.value))} />
                  </div>
                ) : null}
                <label className="tuning-control" htmlFor="photo-brightness"><span>Brightness</span><strong>{photoBrightness > 0 ? "+" : ""}{photoBrightness}</strong></label>
                <input id="photo-brightness" className="range-input" type="range" min="-50" max="50" step="1" value={photoBrightness} onChange={(event) => setPhotoBrightness(Number(event.currentTarget.value))} />
                <label className="tuning-control" htmlFor="photo-contrast"><span>Contrast</span><strong>{photoContrast > 0 ? "+" : ""}{photoContrast}</strong></label>
                <input id="photo-contrast" className="range-input" type="range" min="-50" max="50" step="1" value={photoContrast} onChange={(event) => setPhotoContrast(Number(event.currentTarget.value))} />
                <button type="button" className="button button-soft reset-tuning" onClick={resetPhotoAdjustments}>Reset photo adjustments</button>
                <p className="helper-text">Changing these settings rebuilds the chart and clears stitch edits. Your photo stays on this device.</p>
              </div>
            </details>
            </>
          ) : null}
          <button type="button" className="text-button sample-link" onClick={() => void loadSample()}><Sparkles size={14} /> Try the sample flower</button>

          <div className="divider" />
          <div className="step-heading settings-title"><span className="step-number">2</span><div><h2>Shape your chart</h2><p>Choose your craft and stitch count.</p></div></div>
          <div className="craft-switch" role="group" aria-label="Choose a craft">
            <button type="button" className={craft === "crochet" ? "craft-option selected" : "craft-option"} aria-pressed={craft === "crochet"} onClick={() => setCraft("crochet")}>Crochet</button>
            <button type="button" className={craft === "knitting" ? "craft-option selected" : "craft-option"} aria-pressed={craft === "knitting"} onClick={() => setCraft("knitting")}>Knitting</button>
          </div>

          {craft === "crochet" ? (
            <div className="stitch-choice">
              <label className="control-label" htmlFor="crochet-stitch">
                <span>Crochet stitch</span>
              </label>
              <select
                id="crochet-stitch"
                className="stitch-select"
                value={pattern?.crochetStitch ?? "single"}
                onChange={(event) => {
                  if (!pattern) return;
                  commitPattern(
                    setCrochetStitch(
                      pattern,
                      event.currentTarget.value as CrochetStitch,
                    ),
                  );
                }}
                disabled={!pattern || processing}
              >
                {CROCHET_STITCHES.map((stitch) => (
                  <option key={stitch.id} value={stitch.id}>
                    {stitch.name} ({stitch.abbreviation})
                  </option>
                ))}
              </select>
              <p className="helper-text">
                The stitch diagram and written instructions will use this symbol.
              </p>
            </div>
          ) : null}

          <label className="control-label" htmlFor="stitch-width"><span>Stitches across</span><strong className="value-pill">{stitchesWide}</strong></label>
          <input id="stitch-width" className="range-input" type="range" min="4" max={MAX_WIDTH} step="1" value={stitchesWide} onChange={(event) => setStitchesWide(Number(event.currentTarget.value))} />
          <div className="range-caption"><span>4</span><span>Up to 300 wide</span></div>

          <div className="gauge-controls">
            <div className="control-label"><span>{craft === "crochet" ? "Crochet gauge" : "Knitting gauge"}</span><span className="gauge-unit">per 4 inches</span></div>
            <div className="gauge-inputs">
              <label><span>Stitches</span><input id="gauge-stitches" type="number" min="4" max="100" value={stitchesPerFourInches} onChange={(event) => setStitchesPerFourInches(Math.max(4, Math.min(100, Number(event.currentTarget.value) || 16)))} /></label>
              <span className="gauge-by">×</span>
              <label><span>Rows</span><input id="gauge-rows" type="number" min="4" max="100" value={rowsPerFourInches} onChange={(event) => setRowsPerFourInches(Math.max(4, Math.min(100, Number(event.currentTarget.value) || 20)))} /></label>
            </div>
            <p className="helper-text">{craft === "crochet" ? "Default: 16 stitches × 20 rows. Adjust to match your yarn and hook." : "Default: 18 stitches × 24 rows. This makes the chart match the shape of knitted stitches."}</p>
          </div>

          <label className="control-label color-limit-label" htmlFor="color-limit"><span>Yarn colors</span><strong className="value-pill">Up to {colorLimit}</strong></label>
          <input id="color-limit" className="range-input" type="range" min="2" max={MAX_COLORS} step="1" value={colorLimit} onChange={(event) => setColorLimit(Number(event.currentTarget.value))} />
          <div className="range-caption"><span>2</span><span>Up to 50 colors</span></div>

          <div className="photo-adjustments">
            <span className="control-label">Adjust photo</span>
            <div className="adjustment-buttons">
              <button type="button" className="button button-outline" onClick={() => rotatePhoto(-90)} disabled={!file}><RotateCcw size={15} /> Rotate left</button>
              <button type="button" className="button button-outline" onClick={() => rotatePhoto(90)} disabled={!file}><RotateCw size={15} /> Rotate right</button>
              <button type="button" className={mirrored ? "button button-primary" : "button button-outline"} onClick={toggleMirror} disabled={!pattern} aria-pressed={mirrored}><FlipHorizontal size={15} /> Mirror</button>
            </div>
            <p className="helper-text">The chart keeps the photo's shape. Rotate it before making the chart, then mirror it if needed.</p>
          </div>

          {error ? <p className="error-banner" role="alert"><Info size={16} />{error}</p> : null}
          {processing ? <p className="processing-banner" role="status"><LoaderCircle className="spin" size={16} /> Making your chart on this device…</p> : null}
        </section>

        <section className="output-card app-output" aria-label="Pattern workspace">
          <div className="output-header app-output-head">
            <div><div className="section-kicker"><span className="step-number">3</span><span>Make it yours</span></div><h2>Your {craft === "crochet" ? "crochet" : "knitting"} pattern</h2></div>
            <button type="button" className="button button-primary package-button" onClick={() => void downloadPatternPackage()} disabled={!pattern || processing || Boolean(exportProgress)}><FileArchive size={16} /><span>{exportProgress ? "Preparing files…" : "Download all files"}</span></button>
          </div>

          <div className="pattern-meta">
            <span className="meta-count">{pattern ? <><strong>{pattern.width} × {pattern.height}</strong> stitches and rows</> : "Waiting for a photo"}</span>
            <span>{pattern ? `${pattern.palette.length} yarn colors` : "—"}</span>
            {pattern ? <span>{craft === "knitting" ? `${stitchesPerFourInches} st × ${rowsPerFourInches} rows / 4 in` : "One stitch per square"}</span> : null}
          </div>

          {pattern && workload ? (
            <div className="workload-card">
              <div><strong>{workload.colorChanges.toLocaleString()} color changes</strong><span>{workload.singleStitchRuns ? `${workload.singleStitchRuns} single-stitch color runs to review` : "No single-stitch color runs"}</span></div>
              {workload.singleStitchRuns ? <button type="button" className="button button-soft tidy-button" onClick={() => commitPattern(simplifySingleStitchRuns(pattern))}><Sparkles size={14} /> Tidy small runs</button> : null}
            </div>
          ) : null}

          <div className="view-tabs" role="tablist" aria-label="Pattern view">
            <button type="button" role="tab" aria-selected={view === "chart"} className={view === "chart" ? "view-tab active" : "view-tab"} onClick={() => setView("chart")}><Grid3X3 size={15} /> Color chart</button>
            <button type="button" role="tab" aria-selected={view === "diagram"} className={view === "diagram" ? "view-tab active" : "view-tab"} onClick={() => setView("diagram")}><Sparkles size={15} /> Stitch diagram</button>
            <button type="button" role="tab" aria-selected={view === "written"} className={view === "written" ? "view-tab active" : "view-tab"} onClick={() => setView("written")}><Info size={15} /> Written pattern</button>
          </div>

          {pattern && view !== "written" ? (
            <div className="canvas-panel">
              <ChartCanvas
                pattern={pattern}
                craft={craft}
                view={view}
                cellSize={visibleZoom}
                stitchesPerFourInches={stitchesPerFourInches}
                rowsPerFourInches={rowsPerFourInches}
                activeColor={activeColor}
                activeSymbol={activeSymbol}
                editTool={editTool}
                currentRow={currentRow}
                completedRows={completedRows}
                onColorStitch={updateCurrentColor}
                onMarkStitch={updateSymbol}
              />
              <div className="canvas-zoom-control">
                <span>Zoom</span>
                <button type="button" className="button button-icon" aria-label="Zoom out" onClick={() => setCellSize(Math.max(4, visibleZoom - 1))} disabled={visibleZoom <= 4}><ZoomOut size={16} /></button>
                <input aria-label="Chart zoom" type="range" min="4" max={maxZoom} value={visibleZoom} onChange={(event) => setCellSize(Number(event.currentTarget.value))} />
                <button type="button" className="button button-icon" aria-label="Zoom in" onClick={() => setCellSize(Math.min(maxZoom, visibleZoom + 1))} disabled={visibleZoom >= maxZoom}><ZoomIn size={16} /></button>
              </div>
            </div>
          ) : null}

          {pattern && view === "written" ? (
            <div className="written-view app-written-view">
              <div className="written-intro"><strong>Work from the bottom of the chart upward.</strong><span>{directionHint} One number means how many stitches to make in that yarn color.</span></div>
              <div className="written-list">
                {writtenRows.map((row) => (
                  <article className={row.row === currentRow ? "written-row current-written-row" : "written-row"} key={row.row}>
                    <div className="row-heading"><strong>Row {row.row}</strong><span>{row.side} · {row.direction} · {row.totalStitches} sts</span></div>
                    <p className="written-sentence">{describeRow(row, craft, pattern.crochetStitch)}</p>
                    <div className="run-list">
                      {row.runs.map((run, index) => <span className="run-chip" key={`${row.row}-${index}`}><span className="run-swatch" style={{ backgroundColor: run.hex }} />{run.stitches} in Color {run.label}</span>)}
                    </div>
                    {row.marks.length ? <p className="row-marks">Extra marks: {row.marks.map((mark) => `${mark.name} on stitch ${mark.position}`).join(", ")}</p> : null}
                  </article>
                ))}
              </div>
            </div>
          ) : null}

          {!pattern && !processing ? <div className="empty-output"><ImagePlus size={30} /><strong>Your pattern will appear here</strong><span>Choose a photo or use the sample to get started.</span></div> : null}
          {processing && !pattern ? <div className="empty-output"><LoaderCircle className="spin" size={30} /><strong>Reading your picture</strong><span>Your photo is being converted on this device.</span></div> : null}

          {exportProgress ? <div className="export-status" role="status"><div><span>{exportProgress.message}</span><strong>{exportProgress.percent}%</strong></div><progress max={100} value={exportProgress.percent} /></div> : null}

          {pattern ? (
            <>
              <div className="palette-section">
                <div className="palette-heading"><div><h3><Palette size={16} /> Yarn colors</h3><p>Adjust shades or replace one color everywhere.</p></div><button type="button" className="button button-soft copy-button" onClick={() => void copyPattern()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy text"}</button></div>
                <div className="palette-grid">
                  {pattern.palette.map((color, index) => (
                    <div className={activeColor === index ? "palette-chip active" : "palette-chip"} key={color.label}>
                      <button type="button" className="palette-select" aria-pressed={activeColor === index} onClick={() => { setActiveColor(index); setEditTool("color"); }}>
                        <span className="palette-swatch" style={{ backgroundColor: color.hex }} />
                        <span className="palette-chip-name">{color.label}<small>{color.stitches.toLocaleString()} stitches</small></span>
                      </button>
                      <label className="palette-color-edit" aria-label={`Choose a new shade for Color ${color.label}`}>
                        <input type="color" value={color.hex} onChange={(event) => commitPattern(setPaletteColor(pattern, index, event.currentTarget.value))} />
                        <span>Pick shade</span>
                      </label>
                    </div>
                  ))}
                </div>
                {pattern.palette.length > 1 ? (
                  <div className="replace-colors">
                    <label>Replace <select value={replaceFrom} onChange={(event) => setReplaceFrom(Number(event.currentTarget.value))}>{pattern.palette.map((color, index) => <option value={index} key={`from-${color.label}`}>{color.label}</option>)}</select></label>
                    <label>with <select value={replaceTo} onChange={(event) => setReplaceTo(Number(event.currentTarget.value))}>{pattern.palette.map((color, index) => <option value={index} key={`to-${color.label}`}>{color.label}</option>)}</select></label>
                    <button type="button" className="button button-outline" disabled={replaceFrom === replaceTo} onClick={replaceColors}>Replace all</button>
                  </div>
                ) : null}
              </div>

              {view !== "written" ? (
                <div className="editor-tools">
                  <div className="editor-heading"><div><h3>Touch up the chart</h3><p>Tap a square to change its color or add a mark.</p></div><div className="editor-controls"><div className="history-controls" role="group" aria-label="Edit history"><button type="button" className="button button-icon" aria-label="Undo edit" onClick={undoEdit} disabled={history.past.length === 0}><Undo2 size={15} /></button><button type="button" className="button button-icon" aria-label="Redo edit" onClick={redoEdit} disabled={history.future.length === 0}><Redo2 size={15} /></button></div><div className="tool-toggle" role="group" aria-label="Choose chart editing tool"><button type="button" className={editTool === "color" ? "selected" : ""} aria-pressed={editTool === "color"} onClick={() => setEditTool("color")}><Palette size={14} /> Color</button><button type="button" className={editTool === "symbol" ? "selected" : ""} aria-pressed={editTool === "symbol"} onClick={() => setEditTool("symbol")}><Sparkles size={14} /> Mark</button></div></div></div>
                  {editTool === "color" ? <p className="editor-hint">Selected color: <strong>{pattern.palette[activeColor]?.label}</strong>. Choose a different color above, then tap a square.</p> : (
                    <div className="symbol-picker" role="group" aria-label="Choose a stitch mark">
                      {STITCH_SYMBOLS.map((symbol) => <button type="button" key={symbol.id} className={activeSymbol === symbol.id ? "symbol-choice selected" : "symbol-choice"} aria-pressed={activeSymbol === symbol.id} onClick={() => setActiveSymbol(symbol.id)}><span>{symbol.glyph}</span><small>{symbol.name}</small></button>)}
                      <button type="button" className={activeSymbol === null ? "symbol-choice selected" : "symbol-choice"} aria-pressed={activeSymbol === null} onClick={() => setActiveSymbol(null)}><X size={17} /><small>Clear</small></button>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="row-tracker">
                <div className="tracker-copy"><span className="tracker-kicker">KEEP YOUR PLACE</span><strong>Row {currentRow} of {pattern.height}</strong><span>{currentRow % 2 ? "Start at the lower-right" : "Start at the lower-left"}; {completedRows.size} rows marked done.</span></div>
                <div className="tracker-actions">
                  <button type="button" className="button button-outline" aria-label="Previous row" onClick={() => moveRow(-1)} disabled={currentRow <= 1}><ChevronLeft size={16} /> Previous</button>
                  <button type="button" className={completedRows.has(currentRow) ? "button button-primary row-done" : "button button-outline"} onClick={markRowDone}><Check size={16} /> {completedRows.has(currentRow) ? "Unmark row" : "Mark row done"}</button>
                  <button type="button" className="button button-primary" aria-label="Mark row done and go to next row" onClick={() => moveRow(1)} disabled={currentRow >= pattern.height}>Next <ChevronRight size={16} /></button>
                </div>
              </div>
              <div className="pattern-note"><Info size={15} /><span>Color blocks are estimates from your picture. Screen colors and yarn shades differ; make a small sample first.</span></div>
            </>
          ) : null}
        </section>
      </div>

      <footer className="page-footer app-footer"><span>Made for curious hands and colorful yarn.</span><span><ShieldCheck size={14} /> Photos stay on this device. Nothing is uploaded or saved.</span></footer>

      {cameraOpen ? <CameraDialog onCapture={chooseImage} onClose={() => setCameraOpen(false)} /> : null}
    </main>
  );
}
