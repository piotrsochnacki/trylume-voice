/**
 * Client-Side Excel (.xlsx) Generation
 * Zero server-side Google/Microsoft dependencies, zero Service Accounts or OAuth required.
 */

import type { DeepSeekExtractionResult } from "@/services/deepseekExtraction";

export interface ExportActionOptions {
  format: string;
  language: "pl" | "en";
  timestamp: string;
  reportId: string;
}

function toCleanCell(val: string | number | null | undefined): string | number {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : "";
  }
  const trimmed = String(val).trim();
  if (
    !trimmed ||
    trimmed === "—" ||
    trimmed.toUpperCase() === "NULL" ||
    trimmed.toUpperCase() === "BRAK" ||
    trimmed.toUpperCase() === "UNDEFINED"
  ) {
    return "";
  }
  return trimmed;
}

/**
 * Builds the flat structured record for worksheet row conversion & automation mapping
 */
export function buildFlatStructuredRecord(
  result: DeepSeekExtractionResult,
  options: ExportActionOptions
): Record<string, string | number> {
  const isLogistics =
    result.domain === "LOGISTICS" ||
    result.detected_domain === "LOGISTICS" ||
    result.detected_domain === "SUPPLY_CHAIN_LOGISTICS";

  const isOther =
    result.domain === "OTHER" || result.detected_domain === "OTHER";

  const rawTranscript = result.detectedTranscript || "";

  if (isLogistics) {
    const lp = result.logistics_payload;
    return {
      report_id: options.reportId || "TR-LIVE",
      timestamp: options.timestamp,
      domain: "LOGISTICS",
      category:
        result.category ?? (options.language === "en" ? "Logistics" : "Logistyka"),
      urgency_level: result.urgencyLevel,
      document_title: toCleanCell(result.documentTitle),
      driver_name: toCleanCell(lp?.driver_name),
      carrier_company: toCleanCell(lp?.carrier_company),
      truck_plate: toCleanCell(lp?.truck_plate),
      trailer_id: toCleanCell(lp?.trailer_id),
      order_id: toCleanCell(lp?.order_id),
      incident_location: toCleanCell(lp?.incident_location),
      reason_code: toCleanCell(lp?.reason_code),
      delay_minutes: toCleanCell(lp?.delay_minutes),
      temperature_celsius: toCleanCell(lp?.temperature_celsius),
      action_taken: toCleanCell(lp?.action_taken),
      additional_notes: toCleanCell(lp?.additional_notes ?? result.summary),
      summary: toCleanCell(result.summary),
      action_items: result.actionItems.join(" | "),
      missing_info_alerts: result.missingInfoAlerts.join(" | "),
      client_message_draft: toCleanCell(result.clientMessageDraft),
      raw_transcript: toCleanCell(lp?.raw_transcript ?? rawTranscript),
    };
  }

  if (isOther) {
    return {
      report_id: options.reportId || "TR-LIVE",
      timestamp: options.timestamp,
      domain: "OTHER",
      category:
        result.category ?? (options.language === "en" ? "Other" : "Inne"),
      urgency_level: result.urgencyLevel,
      document_title: toCleanCell(result.documentTitle),
      summary: toCleanCell(result.summary),
      action_items: result.actionItems.join(" | "),
      missing_info_alerts: result.missingInfoAlerts.join(" | "),
      client_message_draft: toCleanCell(result.clientMessageDraft),
      raw_transcript: toCleanCell(rawTranscript),
    };
  }

  const hp = result.hvac_payload ?? result.engineering_payload;
  return {
    report_id: options.reportId || "TR-LIVE",
    timestamp: options.timestamp,
    domain: "HVAC",
    category: "HVAC",
    urgency_level: result.urgencyLevel,
    document_title: toCleanCell(result.documentTitle),
    technician_name: toCleanCell(hp?.technician_name),
    site_location: toCleanCell(hp?.site_location),
    equipment_model: toCleanCell(hp?.equipment_model),
    serial_number: toCleanCell(hp?.serial_number),
    error_code: toCleanCell(hp?.error_code),
    issue_category: toCleanCell(hp?.issue_category),
    required_parts: toCleanCell(hp?.required_parts),
    sla_priority: toCleanCell(hp?.sla_priority),
    action_taken: toCleanCell(hp?.action_taken),
    additional_notes: toCleanCell(hp?.additional_notes ?? result.summary),
    summary: toCleanCell(result.summary),
    action_items: result.actionItems.join(" | "),
    missing_info_alerts: result.missingInfoAlerts.join(" | "),
    client_message_draft: toCleanCell(result.clientMessageDraft),
    raw_transcript: toCleanCell(hp?.raw_transcript ?? rawTranscript),
  };
}

/**
 * Client-side Excel (.xlsx) generator using SheetJS (`xlsx`).
 * Converts the AI structured JSON into an Excel workbook and triggers a native browser download.
 */
export async function generateClientExcel(
  result: DeepSeekExtractionResult,
  options: ExportActionOptions
): Promise<string> {
  const xlsxMod = await import("xlsx");
  const XLSX = xlsxMod.utils
    ? xlsxMod
    : ((xlsxMod as unknown as { default: typeof xlsxMod }).default ?? xlsxMod);

  const { format, language, timestamp, reportId } = options;
  const workbook = XLSX.utils.book_new();

  // 1. Sheet 1: Structured AI JSON Record (1st row headers, 2nd row extracted values)
  const flatRecord = buildFlatStructuredRecord(result, options);
  const structuredWorksheet = XLSX.utils.json_to_sheet([flatRecord]);
  structuredWorksheet["!cols"] = Object.keys(flatRecord).map((key) => {
    const valStr = String(flatRecord[key] ?? "");
    return {
      wch: Math.min(55, Math.max(key.length + 4, Math.min(valStr.length + 4, 42))),
    };
  });

  const structuredSheetName =
    language === "pl" ? "Dane_Strukturalne" : "Structured_Data";
  XLSX.utils.book_append_sheet(
    workbook,
    structuredWorksheet,
    structuredSheetName
  );

  // 2. Sheet 2: Full Operational Report Breakdown (Vertical B2B View)
  const labels =
    language === "pl"
      ? {
          reportId: "ID Raportu",
          generated: "Wygenerowano",
          format: "Format",
          domain: "Kategoria",
          urgency: "Status SLA",
          title: "Tytuł raportu",
          summary: "PODSUMOWANIE WYKONAWCZE",
          operationalHeader: ["PARAMETR", "WARTOŚĆ", "STATUS / KONTEKST"],
          missingInfo: "AI RADAR — BRAKUJĄCE INFORMACJE",
          actionItems: "ZADANIA DO WYKONANIA",
          clientMessage: "GOTOWY KOMUNIKAT DLA KLIENTA",
          transcript: "TRANSKRYPCJA ŹRÓDŁOWA",
          urgencyCritical: "PILNE / RYZYKO SLA",
          urgencyWarning: "OSTRZEŻENIE OPERACYJNE",
          urgencyRoutine: "RAPORT STANDARDOWY",
        }
      : {
          reportId: "Report ID",
          generated: "Generated",
          format: "Format",
          domain: "Domain",
          urgency: "SLA Status",
          title: "Report Title",
          summary: "EXECUTIVE SUMMARY",
          operationalHeader: ["PARAMETER", "EXTRACTED VALUE", "STATUS / CONTEXT"],
          missingInfo: "AI RADAR — FOLLOW-UP REQUIRED",
          actionItems: "ACTION ITEMS",
          clientMessage: "READY CLIENT MESSAGE",
          transcript: "SOURCE TRANSCRIPT",
          urgencyCritical: "CRITICAL / SLA RISK",
          urgencyWarning: "OPERATIONAL WARNING",
          urgencyRoutine: "ROUTINE REPORT",
        };

  const urgencyLabel =
    result.urgencyLevel === "CRITICAL"
      ? labels.urgencyCritical
      : result.urgencyLevel === "WARNING"
        ? labels.urgencyWarning
        : labels.urgencyRoutine;

  const reportRows: Array<Array<string | number>> = [
    [labels.reportId, reportId || "TR-LIVE"],
    [labels.generated, timestamp],
    [labels.format, format],
    [labels.domain, String(flatRecord["domain"] || result.domain)],
    [labels.urgency, urgencyLabel],
    [labels.title, result.documentTitle],
    [],
    [labels.summary],
    [result.summary],
    [],
    labels.operationalHeader,
    ...result.operationalData.map((row) => [
      row.parameter,
      row.value,
      row.context,
    ]),
  ];

  if (result.missingInfoAlerts.length > 0) {
    reportRows.push([]);
    reportRows.push([labels.missingInfo]);
    for (const alert of result.missingInfoAlerts) {
      reportRows.push([alert]);
    }
  }

  if (result.actionItems.length > 0) {
    reportRows.push([]);
    reportRows.push([labels.actionItems]);
    for (const item of result.actionItems) {
      reportRows.push([item]);
    }
  }

  if (result.clientMessageDraft) {
    reportRows.push([]);
    reportRows.push([labels.clientMessage]);
    reportRows.push([result.clientMessageDraft]);
  }

  if (result.detectedTranscript) {
    reportRows.push([]);
    reportRows.push([labels.transcript]);
    reportRows.push([result.detectedTranscript]);
  }

  const reportWorksheet = XLSX.utils.aoa_to_sheet(reportRows);
  reportWorksheet["!cols"] = [{ wch: 36 }, { wch: 46 }, { wch: 32 }];

  const reportSheetName =
    language === "pl" ? "Raport_Operacyjny" : "Operational_Report";
  XLSX.utils.book_append_sheet(workbook, reportWorksheet, reportSheetName);

  const safeTitle = (result.documentTitle || format || "TryLume_Report")
    .replace(/[^\w\dąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  const fileName = `${safeTitle || "TryLume_Report"}_${timestamp}.xlsx`;

  // Generate binary .xlsx array entirely on client side and trigger download
  const wbBuffer = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  }) as ArrayBuffer;

  if (typeof document !== "undefined") {
    const blob = new Blob([wbBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 15000);
  }

  return fileName;
}

