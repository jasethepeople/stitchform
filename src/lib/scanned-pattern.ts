import JSZip from "jszip";
import { jsPDF } from "jspdf";

export type ScannedPage = {
  file: File;
  text: string;
  confidence: number;
};

export type ScanBundleInput = {
  title: string;
  pages: ScannedPage[];
  text: string;
  onProgress?: (message: string, percent: number) => void;
};

export function cleanRecognizedText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .split("\n")
    .map((line) => line.replace(/[\t ]+$/g, ""))
    .join("\n")
    .trim();
}

export function countPatternRows(text: string) {
  const rows = new Set<string>();
  const expressions = [
    /^\s*(?:row|rnd|round|r)\s*[#.: -]*\s*(\d+)\b/i,
    /^\s*(\d+)\s*[.)-]\s+/i,
  ];
  for (const line of cleanRecognizedText(text).split("\n")) {
    for (const expression of expressions) {
      const match = expression.exec(line);
      if (match) rows.add(match[1]);
    }
  }
  return rows.size;
}

export function makeScanMarkdown(input: {
  title: string;
  sourceNames: string[];
  text: string;
  confidence: number;
}) {
  const title = input.title.trim() || "Scanned craft pattern";
  const text = cleanRecognizedText(input.text) || "No readable text was recognized.";
  const caution = input.confidence < 72
    ? "OCR confidence is low. Compare every line with the source pages before using this pattern."
    : "Check the transcription against the source pages, especially stitch counts and abbreviations.";
  const sources = input.sourceNames.map((name) => `- ${name}`).join("\n");
  return [
    `# ${title}`,
    "",
    `OCR confidence estimate: ${Math.round(input.confidence)}%. ${caution}`,
    "",
    "## Scanned pages",
    sources || "- No source-page names recorded.",
    "",
    "## Recognized instructions",
    text,
    "",
    "The scan was processed on this device. OCR can confuse stitch abbreviations and counts; verify this transcription before stitching.",
    "",
  ].join("\n");
}

function pdfText(value: string) {
  return value
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, "-")
    .replace(/[×✕]/g, "x")
    .replace(/[^\x20-\x7E\n]/g, "?");
}

function downloadName(value: string) {
  return (value.trim() || "scanned-pattern")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 64) || "scanned-pattern";
}

function sourceName(value: string, index: number) {
  const base = value.replace(/\\/g, "/").split("/").pop() || `scan-${index + 1}.jpg`;
  return base.replace(/[^a-z0-9._-]/gi, "_").slice(0, 100) || `scan-${index + 1}.jpg`;
}

type DrawablePage = { source: CanvasImageSource; width: number; height: number; cleanup: () => void };

async function loadPageDrawable(file: File): Promise<DrawablePage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("This browser could not decode the scanned page."));
      image.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function imageAsJpeg(file: File, maxSide = 2400) {
  const drawable = await loadPageDrawable(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(drawable.width, drawable.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(drawable.width * scale));
    canvas.height = Math.max(1, Math.round(drawable.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the scanned page for printing.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(drawable.source, 0, 0, canvas.width, canvas.height);
    return {
      data: canvas.toDataURL("image/jpeg", 0.9),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    drawable.cleanup();
  }
}

function createTextPdf(title: string, text: string, confidence: number) {
  const pdf = new jsPDF({ unit: "mm", format: "letter", orientation: "portrait" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  pdf.text(pdfText(title || "Scanned craft pattern"), margin, y);
  y += 9;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(`OCR confidence estimate: ${Math.round(confidence)}%. Verify stitch counts and abbreviations against the scan.`, margin, y);
  y += 8;
  pdf.setFont("courier", "normal");
  pdf.setFontSize(9);
  const lines = pdf.splitTextToSize(pdfText(cleanRecognizedText(text) || "No readable text was recognized."), contentWidth) as string[];
  const lineHeight = 4.6;
  for (const line of lines) {
    if (y > pageHeight - margin) {
      pdf.addPage("letter", "portrait");
      y = margin;
    }
    pdf.text(line || " ", margin, y);
    y += lineHeight;
  }
  return pdf.output("blob");
}

async function createSourcePdf(pages: ScannedPage[]) {
  const pdf = new jsPDF({ unit: "mm", format: "letter", orientation: "portrait" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  for (let index = 0; index < pages.length; index += 1) {
    if (index > 0) pdf.addPage("letter", "portrait");
    const page = await imageAsJpeg(pages[index].file);
    const maxWidth = pageWidth - margin * 2;
    const maxHeight = pageHeight - margin * 2;
    const scale = Math.min(maxWidth / page.width, maxHeight / page.height);
    const width = page.width * scale;
    const height = page.height * scale;
    pdf.addImage(page.data, "JPEG", (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
  }
  return pdf.output("blob");
}

export async function createScannedPatternPackage(input: ScanBundleInput) {
  if (!input.pages.length) throw new Error("Add at least one scanned page first.");
  if (!cleanRecognizedText(input.text)) throw new Error("Recognize or enter the pattern text before downloading.");
  const zip = new JSZip();
  const slug = downloadName(input.title);
  const confidence = input.pages.reduce((sum, page) => sum + page.confidence, 0) / input.pages.length;
  const markdown = makeScanMarkdown({
    title: input.title,
    sourceNames: input.pages.map((page) => page.file.name),
    text: input.text,
    confidence,
  });
  input.onProgress?.("Preparing the editable transcription", 20);
  zip.file(`${slug}-transcription.md`, markdown);
  zip.file(`${slug}-printable.pdf`, createTextPdf(input.title, input.text, confidence));
  input.onProgress?.("Preparing original scan pages", 48);
  zip.file(`${slug}-original-scans.pdf`, await createSourcePdf(input.pages));
  input.onProgress?.("Adding source images", 72);
  for (let index = 0; index < input.pages.length; index += 1) {
    const page = input.pages[index];
    const name = sourceName(page.file.name, index);
    zip.file(`original-scans/${String(index + 1).padStart(2, "0")}-${name}`, page.file);
  }
  zip.file("README.md", [
    `# ${input.title.trim() || "Scanned craft pattern"}`,
    "",
    "This package contains an editable OCR transcription, a printable transcription PDF, a PDF of the original page scans, and the original image files.",
    "",
    "OCR ran locally in the browser. Review the transcription carefully before stitching; stitch abbreviations and numbers can be misread.",
    "",
  ].join("\n"));
  input.onProgress?.("Compressing the download", 88);
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 4 } }, (metadata) => {
    input.onProgress?.("Compressing the download", 88 + Math.round(metadata.percent * 0.12));
  });
  input.onProgress?.("Download ready", 100);
  return { blob, filename: `${slug}-scan-package.zip`, markdown };
}
