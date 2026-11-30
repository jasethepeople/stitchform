import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  FileImage,
  FileText,
  ImagePlus,
  LoaderCircle,
  Printer,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  cleanRecognizedText,
  countPatternRows,
  createScannedPatternPackage,
  type ScannedPage,
} from "@/lib/scanned-pattern";

type ScanItem = ScannedPage & { id: string; scanned: boolean };
type OcrWorker = {
  recognize: (image: File, options?: { rotateAuto?: boolean }) => Promise<{ data: { text?: string; confidence?: number } }>;
  terminate: () => Promise<unknown>;
};

const MAX_PAGES = 8;
const MAX_PAGE_SIZE = 18 * 1024 * 1024;
const MAX_TOTAL_SIZE = 48 * 1024 * 1024;

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function confidenceLabel(value: number) {
  if (value >= 85) return "Clear text found";
  if (value >= 65) return "Review the text";
  return "Careful review needed";
}

function confidenceClass(value: number) {
  if (value >= 85) return "scan-confidence high";
  if (value >= 65) return "scan-confidence medium";
  return "scan-confidence low";
}

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "The scan could not be read.";
  if (/failed to fetch|network|load failed/i.test(message)) {
    return "The on-device OCR files could not load. Reconnect once, reload this page, and try again.";
  }
  return message.slice(0, 260);
}

export default function ScanPatternPage() {
  const [pages, setPages] = useState<ScanItem[]>([]);
  const [title, setTitle] = useState("Scanned craft pattern");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [packageProgress, setPackageProgress] = useState("");
  const [packagePercent, setPackagePercent] = useState(0);
  const [dragging, setDragging] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const workerRef = useRef<OcrWorker | null>(null);
  const jobRef = useRef(0);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Scan a Printed Pattern | Stitchform";
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => () => {
    jobRef.current += 1;
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) void worker.terminate().catch(() => undefined);
  }, []);

  const totalBytes = pages.reduce((sum, page) => sum + page.file.size, 0);
  const scannedPages = pages.filter((page) => page.scanned);
  const pagesWithConfidence = scannedPages.filter((page) => page.confidence > 0);
  const averageConfidence = pagesWithConfidence.length
    ? pagesWithConfidence.reduce((sum, page) => sum + page.confidence, 0) / pagesWithConfidence.length
    : 0;
  const scannedCount = scannedPages.length;
  const recognizedRows = pages.reduce((sum, page) => sum + countPatternRows(page.text), 0);
  const transcriptionText = pages
    .map((page, index) => page.text.trim() ? `## Page ${index + 1} — ${page.file.name}\n\n${page.text.trim()}` : "")
    .filter(Boolean)
    .join("\n\n");
  const readyToExport = pages.length > 0 && Boolean(transcriptionText.trim()) && !busy && !packageProgress;

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    setError("");
    setNotice("");
    const accepted: ScanItem[] = [];
    let runningBytes = totalBytes;
    let rejected = 0;
    let duplicates = 0;
    for (const file of incoming) {
      const fileIsImage = file.type.toLowerCase().startsWith("image/") || /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i.test(file.name);
      if (!fileIsImage || file.size === 0) {
        rejected += 1;
        continue;
      }
      if (file.size > MAX_PAGE_SIZE || runningBytes + file.size > MAX_TOTAL_SIZE) {
        rejected += 1;
        continue;
      }
      if (pages.length + accepted.length >= MAX_PAGES) {
        rejected += 1;
        continue;
      }
      if ([...pages, ...accepted].some((page) => page.file.name === file.name && page.file.size === file.size)) {
        duplicates += 1;
        continue;
      }
      runningBytes += file.size;
      accepted.push({ id: fileId(), file, text: "", confidence: 0, scanned: false });
    }
    if (accepted.length) setPages((current) => [...current, ...accepted].slice(0, MAX_PAGES));
    if (rejected) {
      setNotice(`Added ${accepted.length} page${accepted.length === 1 ? "" : "s"}. ${rejected} file${rejected === 1 ? " was" : "s were"} skipped: use images under 18 MB each, no more than 8 pages or 48 MB total.`);
    } else if (duplicates) {
      setNotice(`${duplicates} duplicate page${duplicates === 1 ? " was" : "s were"} skipped.`);
    }
    if (!accepted.length && !rejected && duplicates) return;
    if (!accepted.length && !rejected && !duplicates) setNotice("Choose a JPG, PNG, or other image file to add a scan.");
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.currentTarget.files) addFiles(event.currentTarget.files);
    event.currentTarget.value = "";
  }

  function reorderPage(id: string, direction: -1 | 1) {
    setPages((current) => {
      const index = current.findIndex((page) => page.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  }

  function removePage(id: string) {
    setPages((current) => current.filter((page) => page.id !== id));
    setError("");
    setNotice("Page removed. The other scans and any edits are unchanged.");
  }

  async function recognizePages() {
    if (!pages.length || busy) return;
    const runId = jobRef.current + 1;
    jobRef.current = runId;
    setBusy(true);
    setError("");
    setNotice("");
    setProgress(0);
    setProgressText("Starting on-device OCR");
    let worker: OcrWorker | null = null;
    let activeIndex = 0;
    const pagesToRead = [...pages];
    try {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr",
        langPath: "/ocr",
        cachePath: "stitchform-ocr-v1",
        cacheMethod: "write",
        gzip: true,
        workerBlobURL: false,
        logger: (message) => {
          if (jobRef.current !== runId) return;
          const fraction = Number.isFinite(message.progress) ? Number(message.progress) : 0;
          setProgress(Math.min(99, Math.round(((activeIndex + fraction) / pagesToRead.length) * 100)));
          setProgressText(message.status.replaceAll("_", " "));
        },
      }) as unknown as OcrWorker;
      workerRef.current = worker;
      for (let index = 0; index < pagesToRead.length; index += 1) {
        if (jobRef.current !== runId) return;
        activeIndex = index;
        const result = await worker.recognize(pagesToRead[index].file, { rotateAuto: true });
        if (jobRef.current !== runId) return;
        const text = cleanRecognizedText(result.data.text ?? "");
        const confidence = Math.max(0, Math.min(100, Number(result.data.confidence) || 0));
        setPages((current) => current.map((page) => page.id === pagesToRead[index].id ? { ...page, text, confidence, scanned: true } : page));
        setProgress(Math.round(((index + 1) / pagesToRead.length) * 100));
        setProgressText(`Read page ${index + 1} of ${pagesToRead.length}`);
      }
      setNotice("Scan complete. Check every stitch count, abbreviation, and symbol against the original.");
    } catch (reason) {
      if (jobRef.current === runId) setError(safeError(reason));
    } finally {
      if (worker && workerRef.current === worker) {
        workerRef.current = null;
        await worker.terminate().catch(() => undefined);
      }
      if (jobRef.current === runId) {
        setBusy(false);
        setProgressText("");
      }
    }
  }

  async function loadSampleScan() {
    try {
      const response = await fetch("/scan-sample.jpg", { cache: "no-cache" });
      if (!response.ok) throw new Error("Sample scan unavailable.");
      const file = new File([await response.blob()], "wildflower-coaster-pattern.jpg", { type: "image/jpeg" });
      addFiles([file]);
      setTitle("Wildflower coaster pattern");
    } catch {
      setError("The sample scan could not be loaded. Choose a photo or take a page picture instead.");
    }
  }

  async function downloadPackage() {
    if (!readyToExport) return;
    setPackageProgress("Preparing your scan package");
    setPackagePercent(0);
    setError("");
    try {
      const result = await createScannedPatternPackage({
        title,
        pages: pages.map(({ file, text, confidence }) => ({ file, text, confidence })),
        text: transcriptionText,
        onProgress: (message, percent) => {
          setPackageProgress(message);
          setPackagePercent(percent);
        },
      });
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1800);
      setNotice("Your ZIP is downloaded. It includes an editable transcription, printable PDFs, and original scans.");
    } catch (reason) {
      setError(safeError(reason));
    } finally {
      setPackageProgress("");
      setPackagePercent(0);
    }
  }

  function printTranscription() {
    if (!transcriptionText.trim()) return;
    window.print();
  }

  return (
    <main className="stitchform-app scan-app">
      <header className="topbar app-topbar">
        <a href="/" className="brand" aria-label="Stitchform home"><span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span><span>Stitchform</span></a>
        <div className="topbar-right topbar-actions">
          <span className="privacy-note privacy-pill"><ShieldCheck size={14} /> Runs on this device</span>
          <a className="button button-soft scan-back" href="/"><ArrowLeft size={15} /> Photo chart</a>
        </div>
      </header>

      <section className="app-intro scan-intro">
        <p className="eyebrow"><span className="eyebrow-dot" /> PRINTED-PATTERN SCANNER</p>
        <h1>Turn paper patterns into usable files.</h1>
        <p>Add page photos, scan the printed instructions on this device, correct any misread text, then download a print-ready package with the original pages included.</p>
        <div className="scan-capability-note"><Sparkles size={15} /><span>Reads English printed instructions. It preserves chart symbols in the page scan but does not yet convert chart grids into stitch cells.</span></div>
        <div className="scan-first-run-note"><ShieldCheck size={15} /><span>The first scan downloads a local OCR engine and English text model. Later scans reuse them; neither your pages nor their text are sent to a server.</span></div>
      </section>

      <section className="scan-workspace" aria-label="Printed pattern scanner">
        <div className="scan-controls card-shell">
          <div className="section-heading"><span className="step-number">1</span><div><h2>Add pattern pages</h2><p>Take a photo of each page or select scans from your device.</p></div></div>
          <div className="scan-add-actions">
            <button className="button button-primary" type="button" onClick={() => cameraInput.current?.click()}><ScanLine size={17} /> Scan a page</button>
            <button className="button button-outline" type="button" onClick={() => imageInput.current?.click()}><ImagePlus size={17} /> Choose scan images</button>
            <button className="button button-soft" type="button" onClick={() => void loadSampleScan()}><Sparkles size={15} /> Try sample</button>
          </div>
          <input ref={cameraInput} className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={handleInput} aria-label="Take a pattern-page photo" />
          <input ref={imageInput} className="visually-hidden" type="file" accept="image/*" multiple onChange={handleInput} aria-label="Choose pattern-page images" />
          <div
            className={dragging ? "scan-dropzone dragging" : "scan-dropzone"}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
          >
            <FileImage size={19} /><span>or drag and drop up to {MAX_PAGES} page images here</span><small>JPG, PNG, WebP, and other browser-readable images · 18 MB per page</small>
          </div>
          <div className="scan-limits"><span>{pages.length}/{MAX_PAGES} pages</span><span>{formatFileSize(totalBytes)} / 48 MB</span></div>
          {pages.length ? (
            <div className="scan-page-list">
              {pages.map((page, index) => <ScanPageCard
                key={page.id}
                page={page}
                index={index}
                total={pages.length}
                busy={busy}
                onTextChange={(text) => setPages((current) => current.map((item) => item.id === page.id ? { ...item, text, confidence: 0, scanned: false } : item))}
                onMove={(direction) => reorderPage(page.id, direction)}
                onRemove={() => removePage(page.id)}
              />)}
            </div>
          ) : (
            <div className="scan-empty"><FileText size={22} /><strong>Your scan pages will appear here.</strong><span>For best OCR, use a flat page, bright even light, and keep the full text in frame.</span></div>
          )}
          {pages.length ? (
            <div className="scan-run-actions">
              <button type="button" className="button button-primary scan-run-button" onClick={() => void recognizePages()} disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}{busy ? "Reading pages…" : scannedCount ? "Scan or refresh text" : "Read printed instructions"}
              </button>
              {busy ? <button type="button" className="button button-outline" onClick={() => { jobRef.current += 1; const worker = workerRef.current; workerRef.current = null; if (worker) void worker.terminate().catch(() => undefined); setBusy(false); setProgressText(""); setNotice("Scan stopped. Your pages and any completed text are still here."); }}>Cancel scan</button> : null}
              {busy ? <div className="scan-progress" role="status" aria-live="polite"><div className="scan-progress-label"><span>{progressText || "Preparing local OCR"}</span><span>{progress}%</span></div><progress max={100} value={progress} /></div> : null}
            </div>
          ) : null}
        </div>

        <aside className="scan-output card-shell" aria-label="Pattern output">
          <div className="section-heading"><span className="step-number">2</span><div><h2>Review and save</h2><p>Fix OCR mistakes before you print or share the scan files.</p></div></div>
          <label className="scan-title-field">Pattern name<input value={title} maxLength={72} onChange={(event) => setTitle(event.currentTarget.value)} placeholder="e.g. Wildflower coaster" /></label>
          <div className="scan-summary">
            <div><strong>{scannedCount}/{pages.length || 0}</strong><span>pages read</span></div>
            <div><strong>{recognizedRows}</strong><span>numbered rows found</span></div>
            <div><strong>{pagesWithConfidence.length ? `${Math.round(averageConfidence)}%` : "—"}</strong><span>OCR confidence</span></div>
          </div>
          {pagesWithConfidence.length ? <div className={confidenceClass(averageConfidence)}><strong>{confidenceLabel(averageConfidence)}</strong><span>Confidence is only a hint. Check every count, abbreviation, and symbol against the scan.</span></div> : <div className="scan-review-note"><ShieldCheck size={16} /><span>{transcriptionText ? "Manually entered text has no OCR confidence score. Compare it with the source before stitching." : "Your pages never leave this device. English OCR uses local app files; no scan is uploaded."}</span></div>}
          {busy ? <div className="scan-review-note"><LoaderCircle className="spin" size={16} /><span>{progressText || "Reading the page locally"}</span></div> : null}
          {error ? <p className="error-banner" role="alert">{error}</p> : null}
          {notice ? <p className="scan-notice" role="status"><Check size={15} />{notice}</p> : null}
          <section className="scan-transcript" aria-label="Printable transcription">
            <h3>Recognized instructions</h3>
            {transcriptionText ? pages.map((page, index) => page.text.trim() ? <article className="scan-transcript-page" key={page.id}><h4>Page {index + 1} — {page.file.name}</h4><pre>{page.text.trim()}</pre></article> : null) : <p className="scan-transcript-empty">Your editable transcription will appear here after you scan or type it.</p>}
          </section>
          <div className="scan-output-actions">
            <button type="button" className="button button-primary" onClick={() => void downloadPackage()} disabled={!readyToExport}>
              {packageProgress ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}{packageProgress ? `${packagePercent}%` : "Download scan package"}
            </button>
            <button type="button" className="button button-outline" onClick={printTranscription} disabled={!transcriptionText.trim()}><Printer size={16} /> Print transcription</button>
          </div>
          <div className="scan-print-content">
            <h1>{title.trim() || "Scanned craft pattern"}</h1>
            <p>Review every stitch count and abbreviation against the original scans before stitching.</p>
            {pages.map((page, index) => page.text.trim() ? <section key={page.id}><h2>Page {index + 1} — {page.file.name}</h2><pre>{page.text}</pre></section> : null)}
          </div>
          <div className="scan-export-note"><strong>Package contents</strong><span>Editable Markdown transcript · print-ready transcript PDF · original scan PDF · original image files.</span></div>
        </aside>
      </section>

      <footer className="app-footer scan-footer"><ShieldCheck size={14} /><span>Local OCR, local edits, local downloads. Always proofread before stitching.</span><a href="/">Back to photo charts</a></footer>
    </main>
  );
}

function ScanPageCard(props: {
  page: ScanItem;
  index: number;
  total: number;
  busy: boolean;
  onTextChange: (text: string) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { page, index, total, busy, onTextChange, onMove, onRemove } = props;
  const [previewUrl, setPreviewUrl] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(page.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [page.file]);
  return (
    <article className="scan-page-card">
      <div className="scan-page-topline">
        <div className="scan-thumb">{previewUrl ? <img src={previewUrl} alt={`Preview of scan page ${index + 1}`} /> : null}</div>
        <div className="scan-page-file"><strong>Page {index + 1}</strong><span title={page.file.name}>{page.file.name}</span><small>{formatFileSize(page.file.size)}</small></div>
        <div className="scan-page-tools">
          <button type="button" aria-label={`Move page ${index + 1} up`} className="icon-button" onClick={() => onMove(-1)} disabled={index === 0 || busy}><ArrowUp size={15} /></button>
          <button type="button" aria-label={`Move page ${index + 1} down`} className="icon-button" onClick={() => onMove(1)} disabled={index === total - 1 || busy}><ArrowDown size={15} /></button>
          <button type="button" aria-label={`Remove page ${index + 1}`} className="icon-button danger" onClick={onRemove} disabled={busy}><Trash2 size={15} /></button>
        </div>
      </div>
      {page.scanned ? <div className="scan-page-recognition">{page.confidence > 0 ? <span className={confidenceClass(page.confidence)}><strong>{confidenceLabel(page.confidence)}</strong><small>{Math.round(page.confidence)}% confidence</small></span> : <span className="manual-text-tag">Low OCR confidence</span>}<span>{countPatternRows(page.text)} numbered rows found</span></div> : page.text ? <div className="scan-page-recognition"><span className="manual-text-tag">Entered manually</span><span>{countPatternRows(page.text)} numbered rows found</span></div> : <p className="scan-page-unread">Not scanned yet. You can also type or paste the instructions below.</p>}
      <label className="scan-text-label">Editable page text<textarea value={page.text} onChange={(event) => onTextChange(event.currentTarget.value)} disabled={busy} rows={page.text ? Math.min(14, Math.max(4, page.text.split("\n").length)) : 4} placeholder="Recognized instructions will appear here. You can correct them or type them in manually." /></label>
    </article>
  );
}
