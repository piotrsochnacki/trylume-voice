/**
 * Corporate PDF Generator — Strict B2B Minimalism (v3)
 *
 * Design Specification:
 * 1. Top Logo Removed: No "TryLume. VOICE" header at top of Page 1.
 *    Starts cleanly with Report ID & Generation Timestamp in muted gray rgb(107, 114, 128),
 *    followed by the SLA Status badge and the main Report Title.
 * 2. Pure White & Grayscale (#FFFFFF background, zero colored rectangles/fills).
 *    Section headers: Bold, uppercase, dark gray rgb(17, 24, 39), 11.5pt, with a thin
 *    light-gray horizontal line rgb(229, 231, 235) of width 0.2 directly underneath.
 * 3. Table Styling ("DANE OPERACYJNE"):
 *    - theme: 'plain'
 *    - headStyles: { fillColor: false, textColor: [107, 114, 128], fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: [209, 213, 219] }
 *    - bodyStyles: { fillColor: false, textColor: [31, 41, 55], lineWidth: { bottom: 0.1 }, lineColor: [229, 231, 235] }
 *    - alternateRowStyles: { fillColor: false }
 *    - Zero vertical borders and zero background fills.
 * 4. Semantic SLA Status Color:
 *    - ONLY the SLA Status text at the top is allowed to have color: bold Crimson Red rgb(220, 38, 38) when critical/urgent.
 * 5. Bottom Watermark on Every Page:
 *    - Centered at y = pageHeight - 10, font size 9, rgb(156, 163, 175):
 *      `TryLume  •  Strona ${i} z ${pageCount}`
 */

import { jsPDF } from "jspdf";
import * as autoTableEs from "jspdf-autotable/es";
import type { UserOptions } from "jspdf-autotable";
import type { DeepSeekExtractionResult } from "@/services/deepseekExtraction";

type JsPDFWithAutoTable = jsPDF & {
  autoTable?: (options: UserOptions) => jsPDF;
  lastAutoTable?: { finalY?: number };
};

// Register autoTable plugin on jsPDF prototype and resolve callable function across ESM/CJS bundlers
type AutoTableCallable = (doc: jsPDF, options: UserOptions) => void;

const autoTableMod = autoTableEs as unknown as {
  default?:
    | (AutoTableCallable & {
        default?: AutoTableCallable;
        applyPlugin?: (jsPDFConstructor: typeof jsPDF) => void;
      })
    | {
        default?: AutoTableCallable;
        applyPlugin?: (jsPDFConstructor: typeof jsPDF) => void;
      };
  applyPlugin?: (jsPDFConstructor: typeof jsPDF) => void;
};

const applyPluginFn =
  autoTableMod.applyPlugin ?? autoTableMod.default?.applyPlugin;
if (typeof applyPluginFn === "function") {
  try {
    applyPluginFn(jsPDF);
  } catch {
    // Plugin already applied
  }
}

function invokeAutoTable(doc: JsPDFWithAutoTable, options: UserOptions): void {
  if (typeof doc.autoTable === "function") {
    doc.autoTable(options);
    return;
  }
  const fn =
    typeof autoTableMod.default === "function"
      ? autoTableMod.default
      : typeof autoTableMod.default?.default === "function"
        ? autoTableMod.default.default
        : null;
  if (fn) {
    fn(doc, options);
  }
}

export interface PDFOptions {
  format: string;
  language: "pl" | "en";
  timestamp: string;
  reportId: string;
}

// Strict Grayscale & Semantic RGB Constants
const COLOR_MUTED_GRAY: [number, number, number] = [107, 114, 128]; // rgb(107, 114, 128)
const COLOR_SECTION_HEADER: [number, number, number] = [17, 24, 39]; // rgb(17, 24, 39)
const COLOR_BODY_TEXT: [number, number, number] = [31, 41, 55]; // rgb(31, 41, 55)
const COLOR_LINE_LIGHT: [number, number, number] = [229, 231, 235]; // rgb(229, 231, 235)
const COLOR_HEAD_BORDER: [number, number, number] = [209, 213, 219]; // rgb(209, 213, 219)
const COLOR_WATERMARK: [number, number, number] = [156, 163, 175]; // rgb(156, 163, 175)
const COLOR_CRITICAL_RED: [number, number, number] = [220, 38, 38]; // rgb(220, 38, 38)

let robotoRegularB64: string | null = null;
let robotoBoldB64: string | null = null;
let fontLoadPromise: Promise<void> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function preloadUnicodeFonts(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  if (robotoRegularB64 && robotoBoldB64) {
    return Promise.resolve();
  }
  if (fontLoadPromise) {
    return fontLoadPromise;
  }

  fontLoadPromise = (async () => {
    try {
      const [regRes, boldRes] = await Promise.all([
        fetch(
          "https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.7/fonts/Roboto/Roboto-Regular.ttf"
        ),
        fetch(
          "https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.7/fonts/Roboto/Roboto-Medium.ttf"
        ),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        robotoRegularB64 = arrayBufferToBase64(regBuf);
        robotoBoldB64 = arrayBufferToBase64(boldBuf);
      }
    } catch {
      // Fallback handled via ASCII normalization
    }
  })();

  return fontLoadPromise;
}

if (typeof window !== "undefined") {
  void preloadUnicodeFonts();
}

function normalizeAsciiFallback(input: string): string {
  const map: Record<string, string> = {
    ą: "a",
    ć: "c",
    ę: "e",
    ł: "l",
    ń: "n",
    ó: "o",
    ś: "s",
    ź: "z",
    ż: "z",
    Ą: "A",
    Ć: "C",
    Ę: "E",
    Ł: "L",
    Ń: "N",
    Ó: "O",
    Ś: "S",
    Ź: "Z",
    Ż: "Z",
    "—": "-",
    "–": "-",
    "„": '"',
    "”": '"',
  };
  return (input || "").replace(
    /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ—–„”]/g,
    (ch) => map[ch] ?? ch
  );
}

export function isCriticalStatus(text: string): boolean {
  const upper = (text || "").trim().toUpperCase();
  return upper.includes("CRITICAL") || upper.includes("PILNE");
}

export function generateCorporatePDF(
  result: DeepSeekExtractionResult,
  options: PDFOptions
): void {
  const { format, language, timestamp, reportId } = options;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  let activeFont = "helvetica";
  if (robotoRegularB64 && robotoBoldB64) {
    try {
      doc.addFileToVFS("Roboto-Regular.ttf", robotoRegularB64);
      doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
      doc.addFileToVFS("Roboto-Medium.ttf", robotoBoldB64);
      doc.addFont("Roboto-Medium.ttf", "Roboto", "bold");
      activeFont = "Roboto";
    } catch {
      activeFont = "helvetica";
    }
  }

  const fmt = (val: string): string =>
    activeFont === "Roboto" ? val || "" : normalizeAsciiFallback(val || "");

  const t = {
    pl: {
      reportId: "ID Raportu",
      generated: "Data wygenerowania",
      urgencyLabel: "Status SLA",
      summary: "PODSUMOWANIE WYKONAWCZE",
      dataTable: "DANE OPERACYJNE",
      paramCol: "PARAMETR",
      valCol: "WARTOŚĆ",
      ctxCol: "STATUS / KONTEKST",
      keyTasks: "ZADANIA DO WYKONANIA",
      missingInfo: "AI RADAR — BRAKUJĄCE DANE",
      clientMessage: "GOTOWY KOMUNIKAT DLA KLIENTA",
      visualAttachment: "ZAŁĄCZNIK WIZUALNY",
      urgencyCritical: "PILNE / RYZYKO SLA",
      urgencyWarning: "OSTRZEŻENIE OPERACYJNE",
      urgencyRoutine: "RAPORT STANDARDOWY",
    },
    en: {
      reportId: "Report ID",
      generated: "Generated",
      urgencyLabel: "SLA Status",
      summary: "EXECUTIVE SUMMARY",
      dataTable: "OPERATIONAL DATA",
      paramCol: "PARAMETER",
      valCol: "EXTRACTED VALUE",
      ctxCol: "STATUS / CONTEXT",
      keyTasks: "ACTION ITEMS",
      missingInfo: "AI RADAR",
      clientMessage: "READY CLIENT MESSAGE",
      visualAttachment: "VISUAL ATTACHMENT",
      urgencyCritical: "CRITICAL / SLA RISK",
      urgencyWarning: "OPERATIONAL WARNING",
      urgencyRoutine: "ROUTINE REPORT",
    },
  };

  const labels = t[language];
  const rawStatusText =
    result.urgencyLevel === "CRITICAL"
      ? labels.urgencyCritical
      : result.urgencyLevel === "WARNING"
        ? labels.urgencyWarning
        : labels.urgencyRoutine;

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2; // 170mm
  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 22) {
      doc.addPage();
      y = 20;
    }
  };

  // Section Header Helper:
  // Bold, uppercase, dark gray rgb(17, 24, 39), 11.5pt, with a thin light-gray
  // horizontal line rgb(229, 231, 235) of width 0.2 directly underneath and generous top whitespace.
  const drawSectionHeader = (title: string) => {
    y += 9; // Plenty of whitespace above section headers
    ensureSpace(16);
    doc.setFont(activeFont, "bold");
    doc.setFontSize(11.5);
    doc.setTextColor(...COLOR_SECTION_HEADER);
    doc.text(fmt(title.toUpperCase()), marginX, y);
    y += 2.5;
    doc.setDrawColor(...COLOR_LINE_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
  };

  // 1. TOP METADATA (Timestamp with time first, then sequential Report ID e.g. ID0001)
  doc.setFont(activeFont, "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_MUTED_GRAY);
  doc.text(
    fmt(`${labels.generated}: ${timestamp}   |   ${labels.reportId}: ${reportId || "ID0001"}`),
    marginX,
    y
  );
  y += 8;

  // 2. SEMANTIC SLA STATUS BADGE (ONLY element allowed to have color: bold Crimson Red rgb(220, 38, 38) if critical/urgent)
  const statusIsCritical =
    result.urgencyLevel === "CRITICAL" || isCriticalStatus(rawStatusText);

  doc.setFont(activeFont, "bold");
  doc.setFontSize(10);
  if (statusIsCritical) {
    doc.setTextColor(...COLOR_CRITICAL_RED);
  } else {
    doc.setTextColor(...COLOR_BODY_TEXT);
  }
  doc.text(fmt(`${labels.urgencyLabel}: ${rawStatusText}`), marginX, y);
  y += 9;

  // 3. MAIN REPORT TITLE
  doc.setFont(activeFont, "bold");
  doc.setFontSize(15);
  doc.setTextColor(...COLOR_SECTION_HEADER);
  const titleLines = doc.splitTextToSize(
    fmt(result.documentTitle),
    contentWidth
  ) as string[];
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 6.5 + 2;

  // 4. PODSUMOWANIE WYKONAWCZE (Executive Summary)
  drawSectionHeader(labels.summary);
  doc.setFont(activeFont, "normal");
  doc.setFontSize(10);
  doc.setTextColor(...COLOR_BODY_TEXT);
  const summaryLines = doc.splitTextToSize(
    fmt(result.summary),
    contentWidth
  ) as string[];
  for (const line of summaryLines) {
    ensureSpace(6);
    doc.text(line, marginX, y);
    y += 5;
  }

  // 5. DANE OPERACYJNE TABLE — Strict autoTable with theme: 'plain', zero vertical lines, zero fills
  drawSectionHeader(labels.dataTable);

  const tableBody = result.operationalData.map((row) => [
    fmt(row.parameter),
    fmt(row.value),
    fmt(row.context),
  ]);

  invokeAutoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: "plain",
    head: [[fmt(labels.paramCol), fmt(labels.valCol), fmt(labels.ctxCol)]],
    body: tableBody,
    styles: {
      font: activeFont,
      fontSize: 9.5,
      cellPadding: { top: 3.2, right: 3, bottom: 3.2, left: 0 },
      fillColor: false,
      textColor: [31, 41, 55],
      lineWidth: { bottom: 0.1, top: 0, left: 0, right: 0 },
      lineColor: [229, 231, 235],
      valign: "top",
    },
    headStyles: {
      fillColor: false,
      textColor: COLOR_MUTED_GRAY,
      fontStyle: "bold",
      lineWidth: { bottom: 0.3, top: 0, left: 0, right: 0 },
      lineColor: COLOR_HEAD_BORDER,
    },
    bodyStyles: {
      fillColor: false,
      textColor: COLOR_BODY_TEXT,
      lineWidth: { bottom: 0.1, top: 0, left: 0, right: 0 },
      lineColor: COLOR_LINE_LIGHT,
    },
    alternateRowStyles: {
      fillColor: false,
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: "bold" },
      1: { cellWidth: 72 },
      2: { cellWidth: 48 },
    },
    didParseCell: (data) => {
      data.cell.styles.fillColor = false;
    },
  });

  const lastAutoTable = (
    doc as jsPDF & { lastAutoTable?: { finalY?: number } }
  ).lastAutoTable;
  y = (lastAutoTable?.finalY ?? y + 15) + 4;

  // 6. AI RADAR (if any)
  if (result.missingInfoAlerts.length > 0) {
    drawSectionHeader(labels.missingInfo);
    doc.setFont(activeFont, "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_BODY_TEXT);
    for (const alert of result.missingInfoAlerts) {
      const lines = doc.splitTextToSize(
        fmt(`-  ${alert}`),
        contentWidth
      ) as string[];
      for (const line of lines) {
        ensureSpace(6);
        doc.text(line, marginX, y);
        y += 5;
      }
    }
  }

  // 7. ZADANIA DO WYKONANIA (if any)
  if (result.actionItems.length > 0) {
    drawSectionHeader(labels.keyTasks);
    doc.setFont(activeFont, "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_BODY_TEXT);
    for (const item of result.actionItems) {
      const lines = doc.splitTextToSize(
        fmt(`-  ${item}`),
        contentWidth
      ) as string[];
      for (const line of lines) {
        ensureSpace(6);
        doc.text(line, marginX, y);
        y += 5;
      }
    }
  }

  // 8. GOTOWY KOMUNIKAT DLA KLIENTA (if any)
  if (result.clientMessageDraft) {
    drawSectionHeader(labels.clientMessage);
    doc.setFont(activeFont, "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_BODY_TEXT);
    const draftLines = doc.splitTextToSize(
      fmt(result.clientMessageDraft),
      contentWidth
    ) as string[];
    for (const line of draftLines) {
      ensureSpace(6);
      doc.text(line, marginX, y);
      y += 5;
    }
  }

  // 9. ZAŁĄCZNIK WIZUALNY / VISUAL ATTACHMENT (if any image was attached)
  if (result.attachedImageDataUrl) {
    try {
      const imgFormat = result.attachedImageDataUrl.startsWith("data:image/png")
        ? "PNG"
        : "JPEG";
      let naturalW = result.attachedImageWidth || 0;
      let naturalH = result.attachedImageHeight || 0;
      if (!naturalW || !naturalH) {
        try {
          const props = doc.getImageProperties(result.attachedImageDataUrl);
          naturalW = props.width;
          naturalH = props.height;
        } catch {
          naturalW = 4;
          naturalH = 3;
        }
      }

      const maxW = Math.min(contentWidth, 120);
      const maxH = 85;
      const ratio = Math.min(maxW / naturalW, maxH / naturalH);
      const renderW = Math.max(20, naturalW * ratio);
      const renderH = Math.max(15, naturalH * ratio);

      // Keep the section header and image together on the same page
      ensureSpace(renderH + 24);
      drawSectionHeader(labels.visualAttachment);

      doc.addImage(
        result.attachedImageDataUrl,
        imgFormat,
        marginX,
        y,
        renderW,
        renderH
      );
      doc.setDrawColor(...COLOR_LINE_LIGHT);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, renderW, renderH);
      y += renderH + 6;
    } catch (imgErr) {
      console.warn("Could not embed attached image into PDF:", imgErr);
    }
  }

  // 10. BOTTOM WATERMARK ON EVERY PAGE
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont(activeFont, "normal");
    doc.setFontSize(9);
    doc.setTextColor(...COLOR_WATERMARK);
    const separator = activeFont === "Roboto" ? "•" : "|";
    const pageLabel =
      language === "pl"
        ? `Strona ${i} z ${pageCount}`
        : `Page ${i} of ${pageCount}`;
    const watermarkText = `TryLume  ${separator}  ${pageLabel}`;
    doc.text(watermarkText, pageWidth / 2, pageHeight - 10, {
      align: "center",
    });
  }

  const safeTitle = (result.documentTitle || format || "Raport_TryLume")
    .replace(/[^\w\dąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  const fileName = `${safeTitle || "TryLume_Raport"}.pdf`;

  const pdfBlob = doc.output("blob");
  const blobUrl = URL.createObjectURL(pdfBlob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 15000);
}
