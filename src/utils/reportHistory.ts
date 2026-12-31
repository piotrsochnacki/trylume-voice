/**
 * Local Storage Utilities for Report History
 */

import type { DeepSeekExtractionResult } from "@/services/deepseekExtraction";

export interface SavedReport {
  id: string;
  timestamp: string;
  language: "pl" | "en";
  format: string;
  voiceInput: string;
  result: DeepSeekExtractionResult;
}

const STORAGE_KEY = "trylume_voice2action_history";
const MAX_HISTORY = 5;

function writeHistoryToStorage(items: SavedReport[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    const compactHistory = items.map((item, idx) =>
      idx === 0
        ? item
        : {
            ...item,
            result: { ...item.result, attachedImageDataUrl: undefined },
          }
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compactHistory));
  }
}

/**
 * Save a report to history using a consistent Report ID
 */
export function saveReportToHistory(
  voiceInput: string,
  result: DeepSeekExtractionResult,
  format: string,
  language: "pl" | "en",
  reportId?: string
): string {
  const id = reportId || generateReportId();
  try {
    const history = getReportHistory().filter((item) => item.id !== id);
    const newReport: SavedReport = {
      id,
      timestamp: new Date().toISOString(),
      language,
      format,
      voiceInput,
      result,
    };

    history.unshift(newReport);
    const trimmedHistory = history.slice(0, MAX_HISTORY);
    writeHistoryToStorage(trimmedHistory);
  } catch (error) {
    console.error("Failed to save report to history:", error);
  }
  return id;
}

/**
 * Update an existing report in localStorage history when edited inline
 */
export function updateReportInHistory(
  reportId: string,
  updatedResult: DeepSeekExtractionResult,
  updatedVoiceInput?: string
): void {
  if (!reportId) return;
  try {
    const history = getReportHistory();
    const index = history.findIndex((item) => item.id === reportId);
    if (index === -1) return;

    const current = history[index];
    if (!current) return;

    history[index] = {
      ...current,
      result: updatedResult,
      ...(updatedVoiceInput !== undefined ? { voiceInput: updatedVoiceInput } : {}),
    };
    writeHistoryToStorage(history);
  } catch (error) {
    console.error("Failed to update report in history:", error);
  }
}

/**
 * Get all saved reports from history
 */
export function getReportHistory(): SavedReport[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return [];
    return JSON.parse(data) as SavedReport[];
  } catch (error) {
    console.error("Failed to load report history:", error);
    return [];
  }
}

const SEQ_STORAGE_KEY = "trylume_voice_report_seq";

/**
 * Generate a clean sequential report ID (ID0001, ID0002, ...)
 */
export function generateReportId(): string {
  try {
    if (typeof localStorage !== "undefined") {
      const prev = parseInt(localStorage.getItem(SEQ_STORAGE_KEY) || "0", 10) || 0;
      const next = prev + 1;
      localStorage.setItem(SEQ_STORAGE_KEY, String(next));
      return `ID${String(next).padStart(4, "0")}`;
    }
  } catch {
    // Fallback if storage is restricted
  }
  return "ID0001";
}

/**
 * Format timestamp for display
 */
export function formatTimestamp(isoString: string, language: "pl" | "en"): string {
  const date = new Date(isoString);
  const locale = language === "pl" ? "pl-PL" : "en-US";

  const dateStr = date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const timeStr = date.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${dateStr} ${timeStr}`;
}
