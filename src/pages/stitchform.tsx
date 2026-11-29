import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Camera,
  Check,
  Copy,
  Download,
  FlipHorizontal,
  ImagePlus,
  Info,
  LoaderCircle,
  Printer,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  formatPatternText,
  getWrittenRows,
  quantizeRgba,
  type CrochetPattern,
} from "@/lib/pattern";

type PatternView = "chart" | "written";

const MAX_FILE_SIZE = 20 * 1024 * 1024;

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

function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Stitchform() {
  const [file, setFile] = useState<File | null>(null);
  const [isSample, setIsSample] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [stitchesWide, setStitchesWide] = useState(36);
  const [colorLimit, setColorLimit] = useState(6);
  const [mirrored, setMirrored] = useState(false);
  const [pattern, setPattern] = useState<CrochetPattern | null>(null);
  const [view, setView] = useState<PatternView>("chart");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    makeSampleFile()
      .then((sample) => {
        if (!cancelled) setFile(sample);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load the sample.");
      });
    return () => {
      cancelled = true;
    };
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
    if (!file) return;
    let cancelled = false;
    const imageUrl = URL.createObjectURL(file);
    const image = new Image();
    setProcessing(true);
    setError(null);
    setPattern(null);
    image.onload = () => {
      if (cancelled) return;
      try {
        const width = Math.max(1, Math.round(stitchesWide));
        const height = Math.max(1, Math.round(width / (image.naturalWidth / image.naturalHeight)));
        if (height > 160) {
          throw new Error("This photo would make a chart more than 160 rows tall. Crop it or lower the stitch width.");
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Your browser could not process this image.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        if (mirrored) {
          context.translate(width, 0);
          context.scale(-1, 1);
        }
        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height);
        setPattern(quantizeRgba(pixels.data, width, height, colorLimit));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not make a chart from this image.");
      } finally {
        setProcessing(false);
      }
    };
    image.onerror = () => {
      if (!cancelled) {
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
  }, [file, stitchesWide, colorLimit, mirrored]);

  function chooseImage(nextFile?: File) {
    if (!nextFile) return;
    if (!nextFile.type.startsWith("image/")) {
      setError("Choose an image file to make a crochet chart.");
      return;
    }
    if (nextFile.size > MAX_FILE_SIZE) {
      setError("That photo is over 20 MB. Choose a smaller image.");
      return;
    }
    setError(null);
    setIsSample(false);
    setFile(nextFile);
    setView("chart");
  }

  async function loadSample() {
    try {
      const sample = await makeSampleFile();
      setError(null);
      setIsSample(true);
      setFile(sample);
      setView("chart");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the sample.");
    }
  }

  async function copyInstructions() {
    if (!pattern) return;
    try {
      await navigator.clipboard.writeText(formatPatternText(pattern, mirrored));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy is not available here. Download the pattern text instead.");
    }
  }

  const writtenRows = pattern ? getWrittenRows(pattern) : [];
  const fileStem = (isSample ? "wildflower" : file?.name.replace(/\.[^.]+$/, "") || "crochet-pattern")
    .trim()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "") || "crochet-pattern";

  return (
    <main className="stitchform-app">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Stitchform home">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>stitchform</span>
        </a>
        <div className="topbar-right">
          <span className="privacy-note"><ShieldCheck size={15} strokeWidth={2} /> Your photo stays on this device</span>
          <button className="button button-soft top-print" onClick={() => window.print()} disabled={!pattern}>
            <Printer size={16} /> <span>Print / save PDF</span>
          </button>
        </div>
      </header>

      <section className="intro" id="top">
        <div>
          <p className="eyebrow">A little less pixel, a little more yarn</p>
          <h1>Make a crochet chart<br className="desktop-break" /> from any photo.</h1>
          <p className="intro-copy">Turn a picture into a color-by-color stitch grid, then take the pattern to your next project.</p>
        </div>
        <div className="intro-stamp" aria-hidden="true"><span>photo</span><b>→</b><span>pattern</span></div>
      </section>

      <div className="workspace">
        <aside className="settings-card">
          <div className="step-heading"><span className="step-number">1</span><div><h2>Start with a photo</h2><p>Choose one with clear shapes and contrast.</p></div></div>
          <div className="photo-preview">
            {previewUrl ? <img src={previewUrl} alt={isSample ? "Sample wildflower illustration" : "Selected photo"} /> : <div className="empty-photo"><ImagePlus size={28} /><span>Your photo will appear here</span></div>}
            {isSample && previewUrl ? <span className="sample-chip">Sample</span> : null}
          </div>
          <div className="photo-actions">
            <button className="button button-primary" onClick={() => galleryInput.current?.click()}><ImagePlus size={17} /> Choose photo</button>
            <button className="button button-outline" onClick={() => cameraInput.current?.click()}><Camera size={17} /> Take a photo</button>
            <input ref={galleryInput} className="visually-hidden" type="file" accept="image/*" aria-label="Choose a photo from your library" onChange={(event) => { chooseImage(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
            <input ref={cameraInput} className="visually-hidden" type="file" accept="image/*" capture="environment" aria-label="Take a photo with your camera" onChange={(event) => { chooseImage(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
          </div>
          <p className="fine-print">Images are processed in your browser, not uploaded.</p>

          <div className="divider" />
          <div className="step-heading settings-title"><span className="step-number">2</span><div><h2>Shape your chart</h2><p>Keep it simple for a cleaner result.</p></div></div>

          <div className="control-group">
            <div className="control-label"><label htmlFor="width-slider">Stitches wide</label><span className="value-pill">{stitchesWide}</span></div>
            <input id="width-slider" className="range-input" type="range" min="16" max="96" step="4" value={stitchesWide} onChange={(event) => setStitchesWide(Number(event.currentTarget.value))} />
            <div className="range-captions"><span>16</span><span>More detail</span><span>96</span></div>
          </div>

          <div className="control-group color-control">
            <div className="control-label"><label htmlFor="color-slider">Color limit</label><span className="value-pill">Up to {colorLimit}</span></div>
            <input id="color-slider" className="range-input" type="range" min="2" max="8" step="1" value={colorLimit} onChange={(event) => setColorLimit(Number(event.currentTarget.value))} />
            <div className="range-captions"><span>2 shades</span><span>8 shades</span></div>
          </div>

          <button className={`mirror-control ${mirrored ? "is-active" : ""}`} aria-pressed={mirrored} onClick={() => setMirrored((current) => !current)}>
            <span className="mirror-icon"><FlipHorizontal size={17} /></span>
            <span><strong>Mirror design</strong><small>Flip the chart left to right</small></span>
            <span className="switch-track" aria-hidden="true"><span /></span>
          </button>

          <div className="photo-tip"><Info size={16} /><p>Photos become a grid, so bold subjects and uncluttered backgrounds usually crochet best.</p></div>
          <button className="sample-link" onClick={() => void loadSample()}><RefreshCw size={14} /> Try the sample flower again</button>
          {error ? <p className="error-message" role="alert">{error}</p> : null}
        </aside>

        <section className="output-card" aria-label="Crochet pattern preview">
          <div className="output-header">
            <div><div className="section-kicker"><span className="step-number">3</span><span>Make it yours</span></div><h2>Your stitch pattern</h2></div>
            <div className="output-actions">
              <button className="button button-soft download-button" onClick={() => pattern && downloadText(formatPatternText(pattern, mirrored), `${fileStem}-crochet-pattern.md`)} disabled={!pattern}><Download size={16} /><span>Download pattern</span></button>
              <button className="button button-icon print-icon" aria-label="Print or save as PDF" onClick={() => window.print()} disabled={!pattern}><Printer size={17} /></button>
            </div>
          </div>

          <div className="pattern-meta">
            <span className="meta-count">{pattern ? <><strong>{pattern.width} × {pattern.height}</strong> stitches</> : "Waiting for a photo"}</span>
            <span className="meta-dot" />
            <span>{pattern ? `${pattern.palette.length} yarn colors` : "—"}</span>
            {mirrored ? <span className="mirror-tag"><FlipHorizontal size={12} /> Mirrored</span> : null}
          </div>

          <div className="view-switch" role="tablist" aria-label="Pattern format">
            <button role="tab" aria-selected={view === "chart"} className={view === "chart" ? "selected" : ""} onClick={() => setView("chart")}>Stitch chart</button>
            <button role="tab" aria-selected={view === "written"} className={view === "written" ? "selected" : ""} onClick={() => setView("written")}>Written rows</button>
          </div>

          {processing ? <div className="processing-state"><LoaderCircle className="spin" size={22} /><span>Turning pixels into stitches…</span></div> : null}

          {pattern && view === "chart" ? (
            <div className="chart-view">
              <div className="chart-scroll" aria-label={`${pattern.width} stitch by ${pattern.height} row color chart`}>
                <div className="chart-paper" style={{ "--cell-size": `${Math.max(7, Math.min(16, 640 / pattern.width))}px` } as CSSProperties}>
                  {pattern.grid.map((row, index) => (
                    <div className="chart-row" key={`row-${index}`}>
                      <span className="chart-row-label">{pattern.height - index}</span>
                      <div className="chart-cells" style={{ gridTemplateColumns: `repeat(${pattern.width}, var(--cell-size))` }}>
                        {row.map((colorIndex, cellIndex) => <span className="chart-cell" key={`cell-${index}-${cellIndex}`} style={{ backgroundColor: pattern.palette[colorIndex].hex }} />)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="chart-caption"><span>Row 1 starts at the bottom</span><span>↓</span></div>
            </div>
          ) : null}

          {pattern && view === "written" ? (
            <div className="written-view">
              <div className="written-heading"><div><strong>Row-by-row color counts</strong><span>Flat rows · right-handed direction</span></div><button className="button button-soft copy-button" onClick={() => void copyInstructions()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy rows"}</button></div>
              <div className="written-list">
                {writtenRows.map((row) => (
                  <div className="written-row" key={row.row}>
                    <div className="row-heading"><strong>Row {row.row}</strong><span>{row.side} · {row.direction} · {pattern.width} sts</span></div>
                    <div className="run-list">{row.runs.map((run, index) => <span className="run-chip" key={`${row.row}-${index}`}><i style={{ backgroundColor: run.hex }} />{run.stitches} {run.label}</span>)}</div>
                  </div>
                ))}
              </div>
              <p className="written-note">Row 1 starts at the lower-right. Turn after each row; yarn carrying depends on your chosen technique.</p>
            </div>
          ) : null}

          {!pattern && !processing ? <div className="empty-output"><ImagePlus size={30} /><strong>Your chart will appear here</strong><span>Choose or take a photo to get started.</span></div> : null}

          {pattern ? (
            <div className="legend-section">
              <div className="legend-title"><span>Yarn color key</span><span>Approximate photo colors</span></div>
              <div className="color-legend">
                {pattern.palette.map((color) => <div className="legend-item" key={color.label}><span className="legend-swatch" style={{ backgroundColor: color.hex }} /><span className="legend-letter">{color.label}</span><span className="legend-hex">{color.hex.toUpperCase()}</span><span className="legend-count">{color.stitches.toLocaleString()} sts</span></div>)}
              </div>
            </div>
          ) : null}

          <div className="accuracy-note"><Info size={15} /><span>Use the chart as a starting point: yarn shades, stitch gauge, and the photo can change the finished look. Swatch before committing.</span></div>
        </section>
      </div>

      <footer className="page-footer"><span>Made for curious hands and colorful yarn.</span><span>Stitch counts are a guide; always swatch first.</span></footer>
    </main>
  );
}
