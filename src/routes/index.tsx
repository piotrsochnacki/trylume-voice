import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Upload,
  ArrowUp,
  X,
  ChevronRight,
  RefreshCw,
  FileText,
  Table,
  Copy,
  Check,
  PlusCircle,
  Info,
  Mail,
  Layers,
  Cpu,
  Workflow,
  Sun,
  Moon,
  Menu,
  Paperclip,
  Pencil,
  AudioLines,
  MessageCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  extractWithDeepSeek,
  buildLogisticsOperationalData,
  buildHvacOperationalData,
  type DeepSeekExtractionResult,
  type HvacPayload,
  type LogisticsPayload,
} from "@/services/deepseekExtraction";
import { generateCorporatePDF } from "@/utils/pdfGenerator";
import { copyTextWithFallback } from "@/utils/googleSheetsExport";
import { generateClientExcel } from "@/utils/excelExport";
import {
  saveReportToHistory,
  updateReportInHistory,
  getReportHistory,
  formatTimestamp,
  generateReportId,
  type SavedReport,
} from "@/utils/reportHistory";
import {
  enqueueOfflineJob,
  getOfflineJobs,
  removeOfflineJob,
} from "@/utils/offlineQueue";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TryLume Voice — Raporty głosowe i terenowe" },
      {
        name: "description",
        content: "Inteligentne raporty głosowe, zdjęcia z budowy i zamówienia materiałowe w terenie.",
      },
      { property: "og:title", content: "TryLume Voice" },
      { property: "og:description", content: "AI-powered voice to structured reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Flow,
});

type Language = "pl" | "en";
type AppState = "welcome" | "recording" | "result";

// LANGUAGE TRANSLATIONS
const TRANSLATIONS = {
  pl: {
    welcomeHeadline:
      "Opisz sytuację. AI zamieni głos, tekst i zdjęcie w ustrukturyzowany raport oraz pliki do wysłania.",
    uploadAudio: "Dodaj zdjęcie (JPG / PNG)",
    removeImage: "Usuń załączone zdjęcie",
    visualAttachment: "ZAŁĄCZNIK WIZUALNY",
    domainBadgeLogistics: "Kategoria: Logistyka i Łańcuch Dostaw",
    domainBadgeEngineering: "Kategoria: Inżynieria i Budowa (HVAC)",
    domainBadgeOther: "Kategoria: Inne",
    logisticsCardTitle: "DANE OPERACYJNE — DYSPOZYTORNIA",
    logisticsActionTakenLabel: "PODJĘTE DZIAŁANIA",
    logisticsNotesLabel: "NOTATKA OPERACYJNA",
    logisticsFields: {
      driver_name: "Kierowca",
      carrier_company: "Przewoźnik",
      truck_plate: "Nr rej. ciągnika",
      trailer_id: "Nr naczepy",
      order_id: "Nr zlecenia",
      incident_location: "Lokalizacja",
      reason_code: "Zdarzenie",
      delay_minutes: "Opóźnienie (min)",
      temperature_celsius: "Temperatura (°C)",
    },
    nullPlaceholder: "Brak w zgłoszeniu",
    compactInputPlaceholder: "Wklej lub wpisz notatkę...",
    listeningPrompt: "Słucham...",
    analyzeTextBtn: "Generuj raport",
    cancelRecording: "Anuluj",
    urgencyCritical: "PILNY / RYZYKO SLA",
    urgencyWarning: "OSTRZEŻENIE OPERACYJNE",
    urgencyRoutine: "RAPORT STANDARDOWY",
    missingInfoTitle: "RADAR AI: SUGEROWANE DOPYTANIE",
    clientMessageTitle: "GOTOWY KOMUNIKAT DLA KLIENTA",
    copyMessage: "KOPIUJ WIADOMOŚĆ",
    msgCopiedShort: "✓ Skopiowano",
    messageCopied: "Wiadomość skopiowana do schowka",
    actionItems: "ZADANIA DO WYKONANIA",
    pdf: "Pobierz PDF",
    pdfDownloaded: "✓ Pobrano PDF",
    excelDownload: "Excel (.xlsx)",
    excelDownloaded: "✓ Pobrano .xlsx",
    sendEmail: "Wyślij E-mail",
    newReport: "Nowy raport",
    history: "Historia",
    recentReports: "Ostatnie raporty",
    noHistory: "Brak zapisanych raportów",
    editNoticeBanner:
      "Możesz samodzielnie edytować zawartość w polach tekstowych poniżej, jeśli AI pominęło lub źle wyłapało kluczowe informacje.",
    summary: "PODSUMOWANIE WYKONAWCZE",
    sourceTranscript: "TRANSKRYPCJA / TEKST ŹRÓDŁOWY",
    toggleSourceShow: "Pokaż tekst źródłowy",
    toggleSourceHide: "Ukryj tekst źródłowy",
    reanalyzeBtn: "Odśwież raport",
    operationalData: "DANE OPERACYJNE",
    parameterCol: "PARAMETR",
    valueCol: "WARTOŚĆ",
    contextCol: "STATUS / KONTEKST",
    infoModalTitle: "Architektura i stos technologiczny",
    infoModalSubtitle:
      "Prototyp klasy enterprise stworzony dla logistyki i operacji terenowych.",
    infoFrontendLabel: "Warstwa kliencka:",
    infoFrontendText:
      "React, Vite, Tailwind CSS (architektura Mobile-First PWA).",
    infoAiLabel: "Silnik AI:",
    infoAiText:
      "Google Cloud Platform (GCP) i Vertex AI (Gemini) do wielomodalnej ekstrakcji głosu, tekstu i zdjęć oraz klasyfikacji SLA.",
    infoAutoLabel: "Eksport i automatyzacja:",
    infoAutoText:
      "Lokalne generowanie arkuszy Excel (.xlsx), korporacyjny eksport PDF oraz integracja z protokołem pocztowym.",
  },
  en: {
    welcomeHeadline:
      "Describe the situation. AI turns voice, text, and photos into a structured report and ready-to-send files.",
    uploadAudio: "Attach image (JPG / PNG)",
    removeImage: "Remove attached image",
    visualAttachment: "VISUAL ATTACHMENT",
    domainBadgeLogistics: "Category: Supply Chain & Logistics",
    domainBadgeEngineering: "Category: Engineering & Construction (HVAC)",
    domainBadgeOther: "Category: Other",
    logisticsCardTitle: "OPERATIONAL DATA — DISPATCH",
    logisticsActionTakenLabel: "ACTION TAKEN",
    logisticsNotesLabel: "OPERATIONAL NOTES",
    logisticsFields: {
      driver_name: "Driver Name",
      carrier_company: "Carrier Company",
      truck_plate: "Truck Plate",
      trailer_id: "Trailer ID",
      order_id: "Order ID",
      incident_location: "Incident Location",
      reason_code: "Event / Reason",
      delay_minutes: "Delay (min)",
      temperature_celsius: "Temperature (°C)",
    },
    nullPlaceholder: "Not stated in report",
    compactInputPlaceholder: "Paste or type a note...",
    listeningPrompt: "Listening...",
    analyzeTextBtn: "Generate report",
    cancelRecording: "Cancel",
    urgencyCritical: "CRITICAL / SLA RISK",
    urgencyWarning: "OPERATIONAL WARNING",
    urgencyRoutine: "ROUTINE REPORT",
    missingInfoTitle: "AI RADAR: FOLLOW-UP REQUIRED",
    clientMessageTitle: "READY CLIENT MESSAGE",
    copyMessage: "COPY MESSAGE",
    msgCopiedShort: "✓ Copied",
    messageCopied: "Message copied to clipboard",
    actionItems: "ACTION ITEMS",
    pdf: "Download PDF",
    pdfDownloaded: "✓ PDF Saved",
    excelDownload: "Excel (.xlsx)",
    excelDownloaded: "✓ .xlsx Saved",
    sendEmail: "Send Email",
    newReport: "New report",
    history: "History",
    recentReports: "Recent Reports",
    noHistory: "No history",
    editNoticeBanner:
      "You can edit any field below if the AI missed or misread key operational details.",
    summary: "EXECUTIVE SUMMARY",
    sourceTranscript: "SOURCE TRANSCRIPT / INPUT",
    toggleSourceShow: "Show source transcript",
    toggleSourceHide: "Hide source transcript",
    reanalyzeBtn: "Refresh report",
    operationalData: "OPERATIONAL DATA",
    parameterCol: "PARAMETER",
    valueCol: "EXTRACTED VALUE",
    contextCol: "STATUS / CONTEXT",
    infoModalTitle: "Architecture & Tech Stack",
    infoModalSubtitle:
      "Enterprise prototype built for logistics & field operations.",
    infoFrontendLabel: "Frontend:",
    infoFrontendText:
      "React, Vite, Tailwind CSS (Mobile-First PWA architecture).",
    infoAiLabel: "AI Engine:",
    infoAiText:
      "Google Cloud Platform (GCP) & Vertex AI (Gemini) for multimodal voice, text, and scene photo extraction and SLA triage.",
    infoAutoLabel: "Automation:",
    infoAutoText:
      "Client-side Excel (.xlsx) workbook generation, automated B2B PDF export, and mailto protocol integration.",
  },
};

interface AttachedImage {
  base64: string;
  mimeType: "image/jpeg" | "image/png";
  dataUrl: string;
  width: number;
  height: number;
  name: string;
}

type SpeechRecognitionEventLike = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
};

type SpeechInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/wav",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        const base64 = reader.result.split(",")[1] ?? "";
        resolve(base64);
      } else {
        reject(new Error("Failed to convert audio Blob to base64"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}

function processSelectedImageFile(file: File): Promise<AttachedImage> {
  return new Promise((resolve, reject) => {
    const targetMime: "image/jpeg" | "image/png" =
      file.type === "image/png" ? "image/png" : "image/jpeg";
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read image"));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawDataUrl) {
        reject(new Error("Empty image data"));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        let width = img.naturalWidth || img.width || 800;
        let height = img.naturalHeight || img.height || 600;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const resizedDataUrl = canvas.toDataURL(
              targetMime,
              targetMime === "image/jpeg" ? 0.88 : undefined
            );
            const base64 = resizedDataUrl.split(",")[1] ?? "";
            resolve({
              base64,
              mimeType: targetMime,
              dataUrl: resizedDataUrl,
              width,
              height,
              name: file.name,
            });
            return;
          }
        }
        const base64 = rawDataUrl.split(",")[1] ?? "";
        resolve({
          base64,
          mimeType: targetMime,
          dataUrl: rawDataUrl,
          width,
          height,
          name: file.name,
        });
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

// TryLume Swiss Shift Emblem (all-white, prominent, icon-only)
function BrandLogo({ onClick }: { onClick?: () => void }) {
  const content = (
    <div className="flex items-center select-none py-0.5" aria-label="TryLume Voice">
      <svg
        className="w-9 h-9 text-white drop-shadow-[0_2px_10px_rgba(255,255,255,0.28)]"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
        <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
      </svg>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group transition-opacity hover:opacity-90 active:scale-95"
      >
        {content}
      </button>
    );
  }

  return content;
}

// High-Density Animated Waveform Component (16 bars)
function Waveform({ isActive }: { isActive: boolean }) {
  return (
    <div className="flex items-center justify-center gap-[2.5px] h-8">
      {[...Array(16)].map((_, i) => (
        <div
          key={i}
          className={cn(
            "w-[2.5px] rounded-full bg-sky-400 transition-all",
            isActive ? "animate-waveform" : "h-2"
          )}
          style={{
            animationDelay: `${i * 0.08}s`,
            animationDuration: `${0.6 + (i % 4) * 0.1}s`,
            height: isActive ? undefined : "8px",
          }}
        />
      ))}
    </div>
  );
}

// Wispr Flow Continuous Full-Viewport Animated SVG Ribbon (Centered on 50% vertical axis)
function OrganicFlowStream({ language }: { language: Language }) {
  const chaosUnit =
    language === "en"
      ? " ...hey dispatch, backed up on I-5 near Seattle for 2 hours, reefer holding at 4 degrees, load TR-9482 for Fresh Market... "
      : " ...tu Marek z A4 pod Wrocławiem, stoimy w korku 2 godziny, agregat trzyma 4 stopnie, zlecenie TR-9482 dla Frisco... ";

  const structuredUnit =
    language === "en"
      ? " ORDER #TR-9482  •  DELAY: +2H (I-5 SEATTLE)  •  REEFER: 4°C [OK]  •  STATUS: URGENT SLA  • "
      : " ZLECENIE #TR-9482  •  OPÓŹNIENIE: +2H (A4 WROCŁAW)  •  CHŁODNIA: 4°C [OK]  •  STATUS: PILNE SLA  • ";

  // 8 repetitions (~6000px of text) ensure continuous edge-to-edge coverage on all viewport widths
  const chaosStream = chaosUnit.repeat(8);
  const structuredStream = structuredUnit.repeat(8);

  return (
    <div
      className="w-screen max-w-[100vw] relative overflow-hidden h-[110px] flex items-center justify-center select-none pointer-events-none"
      style={{
        WebkitMaskImage:
          "linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)",
        maskImage:
          "linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)",
      }}
    >
      <svg
        viewBox="0 0 1600 120"
        className="w-full min-w-[1000px] sm:min-w-[1400px] max-w-none h-[110px] shrink-0"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          {/* Symmetrical cubic bezier curve passing dead-center through (800, 60) */}
          <path
            id="wispr-flow-path"
            d="M -100,32 C 320,4 480,108 800,60 C 1120,12 1280,108 1700,82"
            fill="none"
          />
          <clipPath id="left-clip">
            <rect x="-100" y="0" width="900" height="120" />
          </clipPath>
          <clipPath id="right-clip">
            <rect x="800" y="0" width="900" height="120" />
          </clipPath>
        </defs>

        {/* LEFT HALF (0% to 50%): Raw semi-transparent italic voice stream */}
        <g clipPath="url(#left-clip)">
          <text
            fontSize="14"
            fontFamily="sans-serif"
            fontStyle="italic"
            fill="rgba(255, 255, 255, 0.45)"
            dy="5"
          >
            <textPath href="#wispr-flow-path" startOffset="-50%">
              <animate
                attributeName="startOffset"
                from="-50%"
                to="0%"
                dur="18s"
                repeatCount="indefinite"
              />
              {chaosStream}
            </textPath>
          </text>
        </g>

        {/* RIGHT HALF (50% to 100%): Solid dark curved ribbon with cyan glow + structured uppercase output */}
        <g clipPath="url(#right-clip)">
          <use
            href="#wispr-flow-path"
            stroke="rgba(56, 189, 248, 0.35)"
            strokeWidth="36"
            strokeLinecap="butt"
            fill="none"
          />
          <use
            href="#wispr-flow-path"
            stroke="#0b1528"
            strokeWidth="34"
            strokeLinecap="butt"
            fill="none"
          />
          <text
            fontSize="12"
            fontFamily="monospace"
            fontWeight="700"
            letterSpacing="1.2"
            fill="#38bdf8"
            dy="4"
          >
            <textPath href="#wispr-flow-path" startOffset="-50%">
              <animate
                attributeName="startOffset"
                from="-50%"
                to="0%"
                dur="18s"
                repeatCount="indefinite"
              />
              {structuredStream}
            </textPath>
          </text>
        </g>
      </svg>

      {/* Center Equalizer Capsule dead-centered at 50% */}
      <div className="absolute inset-0 flex items-center justify-center z-10">
        <div className="rounded-full bg-[#050b16]/95 border border-sky-400/30 shadow-[0_0_32px_rgba(56,189,248,0.28)] flex items-center justify-center px-5 py-2.5 backdrop-blur-xl">
          <Waveform isActive={true} />
        </div>
      </div>
    </div>
  );
}

function Flow() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [splashPhase, setSplashPhase] = useState<"enter" | "fade" | "done">("enter");
  const [typedIntro, setTypedIntro] = useState("");
  const [introPhase, setIntroPhase] = useState<"typing" | "hold" | "deleting" | "done">("typing");
  const [lang, setLang] = useState<Language>("pl");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("trylume_voice_theme");
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
    try {
      window.localStorage.setItem("trylume_voice_theme", theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
        setIsInfoModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === "light" ? "dark" : "light"));
  const [activeState, setActiveState] = useState<AppState>("welcome");
  const [input, setInput] = useState("");
  const [showComposer, setShowComposer] = useState(false);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [busyStage, setBusyStage] = useState(0);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [pinChecked, setPinChecked] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(true);
  const [pinDigits, setPinDigits] = useState("");
  const [pinError, setPinError] = useState(false);
  const [pinVerifying, setPinVerifying] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const demo = params.get("demo") === "1";
      setIsDemoMode(demo);
      if (demo) {
        setPinUnlocked(true);
        setPinChecked(true);
        return;
      }
      if (window.localStorage.getItem("trylume_voice_pin_ok") === "1") {
        setPinUnlocked(true);
        setPinChecked(true);
        return;
      }
      void fetch("/api/pin-status", { cache: "no-store" })
        .then((r) => r.json() as Promise<{ required?: boolean }>)
        .then((d) => {
          setPinUnlocked(!d.required);
          setPinChecked(true);
        })
        .catch(() => {
          setPinUnlocked(true);
          setPinChecked(true);
        });
    } catch {
      setPinUnlocked(true);
      setPinChecked(true);
    }
  }, []);

  const handlePinTap = async (digit: string) => {
    if (pinVerifying || pinDigits.length >= 4) return;
    const next = pinDigits + digit;
    setPinDigits(next);
    setPinError(false);
    try {
      navigator.vibrate?.(15);
    } catch {}
    if (next.length === 4) {
      setPinVerifying(true);
      try {
        const res = await fetch("/api/verify-pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin: next }),
        });
        if (res.ok) {
          try {
            window.localStorage.setItem("trylume_voice_pin_ok", "1");
          } catch {}
          setPinUnlocked(true);
        } else {
          setPinError(true);
          try {
            navigator.vibrate?.([40, 40, 40]);
          } catch {}
          window.setTimeout(() => {
            setPinDigits("");
            setPinError(false);
          }, 420);
        }
      } catch {
        setPinError(true);
        setPinDigits("");
      } finally {
        setPinVerifying(false);
      }
    }
  };

  useEffect(() => {
    const flushOfflineQueue = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const jobs = await getOfflineJobs();
      if (!jobs.length) return;
      for (const job of jobs) {
        try {
          const data = await extractWithDeepSeek({
            voiceTranscript: job.voiceTranscript,
            audioBase64: job.audioBase64,
            audioMimeType: job.audioMimeType,
            imageBase64: job.imageBase64,
            imageMimeType: job.imageMimeType,
            language: job.language,
          });
          const newId = generateReportId();
          saveReportToHistory(
            data.detectedTranscript || job.voiceTranscript || "",
            data,
            job.language === "pl" ? "Raport Operacyjny" : "Operational Report",
            job.language,
            newId
          );
          await removeOfflineJob(job.id);
          setHistory(getReportHistory());
          toast.success(
            job.language === "pl"
              ? `Wysłano zaległy raport offline (${newId}) — dostępny w Historii.`
              : `Synced offline report (${newId}) — saved to History.`
          );
        } catch {
          break;
        }
      }
    };
    void flushOfflineQueue();
    window.addEventListener("online", flushOfflineQueue);
    return () => window.removeEventListener("online", flushOfflineQueue);
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const vip = params.get("vip")?.trim();
      if (vip) {
        document.cookie = `trylume_vip=${encodeURIComponent(vip)}; path=/; max-age=31536000; SameSite=Lax; Secure`;
        params.delete("vip");
        const nextUrl =
          window.location.pathname +
          (params.toString() ? `?${params.toString()}` : "") +
          window.location.hash;
        window.history.replaceState({}, "", nextUrl);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const tFade = window.setTimeout(() => setSplashPhase("fade"), 1400);
    const tDone = window.setTimeout(() => setSplashPhase("done"), 1950);
    return () => {
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
    };
  }, []);

  useEffect(() => {
    if (activeState !== "welcome" || splashPhase !== "done") return;
    const fullText = TRANSLATIONS[lang].welcomeHeadline;
    let cancelled = false;
    let timerId: number | undefined;
    let idx = 0;

    setTypedIntro("");
    setIntroPhase("typing");

    const typeNext = () => {
      if (cancelled) return;
      if (idx < fullText.length) {
        idx += 1;
        setTypedIntro(fullText.slice(0, idx));
        const ch = fullText[idx - 1];
        const delay = ch === "." || ch === "?" || ch === "!" ? 168 : ch === "," ? 84 : 28;
        timerId = window.setTimeout(typeNext, delay);
      } else {
        setIntroPhase("hold");
        timerId = window.setTimeout(() => {
          if (cancelled) return;
          setIntroPhase("deleting");
          deletePrev();
        }, 2400);
      }
    };

    const deletePrev = () => {
      if (cancelled) return;
      if (idx > 0) {
        idx = Math.max(0, idx - 2);
        setTypedIntro(fullText.slice(0, idx));
        timerId = window.setTimeout(deletePrev, 16);
      } else {
        setIntroPhase("done");
      }
    };

    timerId = window.setTimeout(typeNext, 260);
    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [activeState, lang, splashPhase]);

  useEffect(() => {
    if (input.trim().length > 0 && introPhase !== "done") {
      setTypedIntro("");
      setIntroPhase("done");
    }
  }, [input, introPhase]);
  const [result, setResult] = useState<DeepSeekExtractionResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!busy) {
      setBusyStage(0);
      return;
    }
    setBusyStage(0);
    const t1 = window.setTimeout(() => setBusyStage(1), 1500);
    const t2 = window.setTimeout(() => setBusyStage(2), 3200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [busy]);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<SavedReport[]>([]);
  const [currentReportId, setCurrentReportId] = useState("");
  const [editingField, setEditingField] = useState<string | null>(null);
  const [showSourceTranscript, setShowSourceTranscript] = useState(false);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [actionFeedback, setActionFeedback] = useState<
    "pdf" | "excel" | "clientMsg" | null
  >(null);

  const speech = useRef<SpeechInstance | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioMimeTypeRef = useRef<string>("audio/webm");
  const transcriptRef = useRef<string>("");
  const isRecordingRef = useRef<boolean>(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRecording = activeState === "recording";
  const t = TRANSLATIONS[lang];

  // Load history on mount
  useEffect(() => {
    setHistory(getReportHistory());
  }, []);

  // Keep <html lang="..."> synchronized with active UI language
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(
    () => () => {
      isRecordingRef.current = false;
      speech.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  const runLiveExtraction = async (
    textToProcess: string,
    audioPayload?: { base64: string; mimeType: string }
  ) => {
    const trimmedText = textToProcess.trim();
    const imagePayload = attachedImage
      ? { base64: attachedImage.base64, mimeType: attachedImage.mimeType }
      : result?.attachedImageDataUrl
        ? {
            base64: result.attachedImageDataUrl.split(",")[1] ?? "",
            mimeType: result.attachedImageDataUrl.startsWith("data:image/png")
              ? "image/png"
              : "image/jpeg",
          }
        : undefined;

    if (!trimmedText && !audioPayload?.base64 && !imagePayload?.base64) {
      toast.error(
        lang === "pl"
          ? "Brak nagrania, tekstu lub zdjęcia do analizy."
          : "No audio, text, or image provided for analysis."
      );
      setActiveState("welcome");
      return;
    }

    const activeImageSnapshot = attachedImage
      ? {
          dataUrl: attachedImage.dataUrl,
          width: attachedImage.width,
          height: attachedImage.height,
        }
      : result?.attachedImageDataUrl
        ? {
            dataUrl: result.attachedImageDataUrl,
            width: result.attachedImageWidth || 800,
            height: result.attachedImageHeight || 600,
          }
        : null;

    setBusy(true);
    setActiveState("welcome");

    try {
      const extractedResult = await extractWithDeepSeek(
        trimmedText,
        lang,
        audioPayload,
        imagePayload
      );
      const effectiveLang = extractedResult.detectedLanguage || lang;
      if (extractedResult.detectedLanguage && extractedResult.detectedLanguage !== lang) {
        setLang(extractedResult.detectedLanguage);
      }
      const reportId = generateReportId();
      const finalTranscript = extractedResult.detectedTranscript || trimmedText;

      const finalResult: DeepSeekExtractionResult = {
        ...extractedResult,
        detectedTranscript: finalTranscript,
        ...(activeImageSnapshot
          ? {
              attachedImageDataUrl: activeImageSnapshot.dataUrl,
              attachedImageWidth: activeImageSnapshot.width,
              attachedImageHeight: activeImageSnapshot.height,
            }
          : {}),
      };

      setInput(finalTranscript);
      setTranscript(finalTranscript);
      setResult(finalResult);
      setCurrentReportId(reportId);
      setAttachedImage(null);
      setBusy(false);
      setActiveState("result");

      saveReportToHistory(
        finalTranscript,
        finalResult,
        effectiveLang === "en" ? "Operational Report" : "Raport operacyjny",
        effectiveLang,
        reportId
      );
      setHistory(getReportHistory());
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Extraction failed";
      const isNetworkOffline =
        (typeof navigator !== "undefined" && !navigator.onLine) ||
        /failed to fetch|networkerror|load failed|offline|network/i.test(message);

      if (isNetworkOffline) {
        try {
          await enqueueOfflineJob({
            id: `offline_${Date.now()}`,
            createdAt: Date.now(),
            voiceTranscript: trimmed || undefined,
            audioBase64: audioPayload?.base64,
            audioMimeType: audioPayload?.mimeType,
            imageBase64: attachedImage?.base64,
            imageMimeType: attachedImage?.mimeType,
            language: lang,
          });
          toast.info(
            lang === "pl"
              ? "Brak zasięgu — zapisano lokalnie. Raport wyśle się automatycznie po powrocie sieci."
              : "No connection — saved locally. Your report will sync automatically when back online."
          );
          setBusy(false);
          setActiveState("welcome");
          return;
        } catch {
          // Fall through to standard error toast if IndexedDB is blocked
        }
      }

      toast.error(
        lang === "pl"
          ? `Błąd analizy raportu: ${message}`
          : `Report analysis error: ${message}`
      );
      setBusy(false);
      setActiveState("welcome");
    }
  };

  const cleanupRecordingResources = () => {
    isRecordingRef.current = false;
    try {
      speech.current?.stop();
    } catch {
      // Ignore stop errors if already stopped
    }
    speech.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  };

  const startRecording = async () => {
    try {
      navigator.vibrate?.(35);
    } catch {}
    try {
      const navWithWake = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      if (navWithWake.wakeLock) {
        wakeLockRef.current = await navWithWake.wakeLock.request("screen");
      }
    } catch {}
    setSeconds(0);
    transcriptRef.current = "";
    setTranscript("");
    setActiveState("recording");
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => setSeconds((sec) => sec + 1), 1000);
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = mediaStream;
      isRecordingRef.current = true;
      audioChunksRef.current = [];

      // 1. Start MediaRecorder to capture raw audio for multimodal processing
      const mimeType = getSupportedAudioMimeType();
      audioMimeTypeRef.current = mimeType || "audio/webm";
      const recorder = mimeType
        ? new MediaRecorder(mediaStream, { mimeType })
        : new MediaRecorder(mediaStream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;

      // 2. Run browser SpeechRecognition in parallel for live visual preview (deferred slightly on mobile so MediaRecorder starts instantly)
      const isMobileDevice =
        typeof navigator !== "undefined" &&
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechInstance;
        webkitSpeechRecognition?: new () => SpeechInstance;
      };
      const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
      if (Recognition) {
        const s = new Recognition();
        speech.current = s;
        s.lang = lang === "en" ? "en-US" : "pl-PL";
        s.continuous = true;
        s.interimResults = true;

        let sessionFinalizedText = "";

        s.onresult = (e) => {
          const currentSessionText = Array.from(e.results)
            .map((r) => r[0]?.transcript ?? "")
            .join(" ")
            .trim();
          const liveText = [sessionFinalizedText, currentSessionText]
            .filter(Boolean)
            .join(" ")
            .trim();
          if (liveText) {
            transcriptRef.current = liveText;
            setTranscript(liveText);
          }
        };

        s.onerror = () => {
          // Do not abort recording if browser SpeechRecognition hiccups;
          // MediaRecorder is still capturing raw audio.
        };

        s.onend = () => {
          sessionFinalizedText = transcriptRef.current.trim();
          // Keep SpeechRecognition alive across pauses while user is still recording
          if (isRecordingRef.current && speech.current) {
            try {
              speech.current.start();
            } catch {
              // Ignore if already started
            }
          }
        };

        if (isMobileDevice) {
          window.setTimeout(() => {
            if (!isRecordingRef.current || !speech.current) return;
            try {
              speech.current.start();
            } catch {
              // Ignore if browser blocks concurrent start
            }
          }, 300);
        } else {
          try {
            s.start();
          } catch {
            // Ignore if browser blocks concurrent start
          }
        }
      }

    } catch {
      cleanupRecordingResources();
      setActiveState("welcome");
      toast.error(
        lang === "pl"
          ? "Zezwól na dostęp do mikrofonu w przeglądarce."
          : "Please enable microphone access in your browser."
      );
    }
  };

  const handleCancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    cleanupRecordingResources();
    setActiveState("welcome");
  };

  const handleStopRecording = async () => {
    try {
      navigator.vibrate?.([25, 35, 25]);
    } catch {}
    isRecordingRef.current = false;
    try {
      speech.current?.stop();
    } catch {
      // Ignore if already stopped
    }
    const recorder = mediaRecorderRef.current;

    let audioPayload: { base64: string; mimeType: string } | undefined;

    if (recorder && recorder.state !== "inactive") {
      const audioBlob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          const mime =
            (recorder.mimeType || audioMimeTypeRef.current || "audio/webm").split(";")[0] ||
            "audio/webm";
          resolve(new Blob(audioChunksRef.current, { type: mime }));
        };
        recorder.onerror = () => {
          resolve(new Blob());
        };
        try {
          recorder.stop();
        } catch {
          resolve(new Blob());
        }
      });

      if (audioBlob.size > 0) {
        try {
          const base64 = await blobToBase64(audioBlob);
          if (base64.length > 0) {
            audioPayload = {
              base64,
              mimeType: audioBlob.type || "audio/webm",
            };
          }
        } catch {
          // Fall back to transcript if blob conversion fails
        }
      }
    }

    const capturedTranscript = transcriptRef.current.trim();
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    cleanupRecordingResources();

    await runLiveExtraction(capturedTranscript, audioPayload);
  };

  const handleAnalyzeText = async () => {
    if (!input.trim() && !attachedImage) {
      toast.error(
        lang === "pl"
          ? "Wpisz tekst lub dodaj zdjęcie przed uruchomieniem analizy."
          : "Please enter text or attach an image before analyzing."
      );
      return;
    }
    await runLiveExtraction(input);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validTypes = ["image/jpeg", "image/png", "image/jpg"];
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!validTypes.includes(file.type) && !["jpg", "jpeg", "png"].includes(ext)) {
      toast.error(
        lang === "pl"
          ? "Wybierz plik obrazu w formacie JPG lub PNG."
          : "Please select a JPG or PNG image file."
      );
      return;
    }

    try {
      const processed = await processSelectedImageFile(file);
      setAttachedImage(processed);
    } catch {
      toast.error(
        lang === "pl"
          ? "Nie udało się wczytać wybranego zdjęcia."
          : "Failed to read the selected image file."
      );
    }
  };

  const triggerActionFeedback = (type: "pdf" | "excel" | "clientMsg") => {
    setActionFeedback(type);
    setTimeout(() => {
      setActionFeedback((prev) => (prev === type ? null : prev));
    }, 2500);
  };

  const clearAll = () => {
    setInput("");
    setTranscript("");
    transcriptRef.current = "";
    setResult(null);
    setAttachedImage(null);
    setCurrentReportId("");
    setShowSourceTranscript(false);
    setActiveState("welcome");
  };

  const handleLanguageSwitch = (nextLang: Language) => {
    setLang(nextLang);
    if (!result) return;
    if (result.logistics_payload) {
      setResult({
        ...result,
        category: nextLang === "en" ? "Logistics" : "Logistyka",
        operationalData: buildLogisticsOperationalData(
          result.logistics_payload,
          nextLang
        ),
      });
    } else if (result.hvac_payload || result.engineering_payload) {
      const hp = result.hvac_payload ?? result.engineering_payload;
      if (hp) {
        const nextOpData = buildHvacOperationalData(hp, nextLang);
        setResult({
          ...result,
          category: "HVAC",
          operationalData: nextOpData,
          engineering_payload: result.engineering_payload
            ? { ...result.engineering_payload, operationalData: nextOpData }
            : null,
        });
      }
    } else if (result.domain === "OTHER" || result.detected_domain === "OTHER") {
      setResult({
        ...result,
        category: nextLang === "en" ? "Other" : "Inne",
      });
    }
  };

  const loadHistoryReport = (report: SavedReport) => {
    setInput(report.voiceInput);
    setResult(report.result);
    setLang(report.language);
    setCurrentReportId(report.id);
    setShowSourceTranscript(false);
    setActiveState("result");
    setShowHistory(false);
  };

  const applyEditedResult = (nextResult: DeepSeekExtractionResult) => {
    setResult(nextResult);
    if (currentReportId) {
      updateReportInHistory(currentReportId, nextResult);
      setHistory(getReportHistory());
    }
  };

  const handleExportPDF = () => {
    if (!result) return;
    try {
      generateCorporatePDF(result, {
        format:
          lang === "pl"
            ? "Raport Operacyjny TryLume"
            : "TryLume Operational Report",
        language: lang,
        timestamp: new Date().toLocaleString(lang === "pl" ? "pl-PL" : "en-US"),
        reportId: currentReportId,
      });
      triggerActionFeedback("pdf");
      toast.success(lang === "pl" ? "Pobrano plik PDF" : "PDF downloaded");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "PDF error";
      toast.error(
        lang === "pl" ? `Błąd generowania PDF: ${msg}` : `PDF error: ${msg}`
      );
    }
  };

  const handleDownloadExcel = async () => {
    if (!result) return;
    try {
      await generateClientExcel(result, {
        format: "TryLume_Report",
        language: lang,
        timestamp: new Date()
          .toISOString()
          .slice(0, 19)
          .replace(/:/g, "-")
          .replace("T", "_"),
        reportId: currentReportId || "TR-LIVE",
      });
      triggerActionFeedback("excel");
      toast.success(
        lang === "pl"
          ? "Pobrano arkusz Excel (.xlsx)"
          : "Excel (.xlsx) file downloaded"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Excel error";
      toast.error(
        lang === "pl"
          ? `Błąd generowania pliku Excel: ${msg}`
          : `Excel generation error: ${msg}`
      );
    }
  };

  const isLogisticsResult =
    result?.domain === "LOGISTICS" ||
    result?.detected_domain === "LOGISTICS" ||
    result?.detected_domain === "SUPPLY_CHAIN_LOGISTICS";

  const isOtherResult =
    result?.domain === "OTHER" || result?.detected_domain === "OTHER";

  const handleCopyClientMessage = async () => {
    if (!result) return;
    try {
      await copyTextWithFallback(result.clientMessageDraft);
      triggerActionFeedback("clientMsg");
      toast.success(t.messageCopied);
    } catch {
      toast.error(
        lang === "pl"
          ? "Nie udało się skopiować wiadomości"
          : "Failed to copy message"
      );
    }
  };

  const handleSendEmail = () => {
    if (!result) return;
    const isEnglish = lang === "en";
    const reportTitle =
      result.documentTitle || (isEnglish ? "Operational Report" : "Raport Operacyjny");
    const slaStatus =
      result.urgencyLevel === "CRITICAL"
        ? t.urgencyCritical
        : result.urgencyLevel === "WARNING"
          ? t.urgencyWarning
          : t.urgencyRoutine;
    const executiveSummary = result.summary;
    const clientMessage = result.clientMessageDraft;

    const summaryHeader = isEnglish
      ? "EXECUTIVE SUMMARY:"
      : "PODSUMOWANIE WYKONAWCZE:";
    const clientHeader = isEnglish
      ? "CLIENT MESSAGE:"
      : "KOMUNIKAT DLA KLIENTA:";
    const subjectPrefix = isEnglish
      ? "[TryLume Voice Report]"
      : "[Raport TryLume Voice]";
    const footerLine = isEnglish
      ? "--- Generated automatically by TryLume Voice"
      : "--- Wygenerowano automatycznie przez TryLume Voice";

    const subject = encodeURIComponent(
      `${subjectPrefix} ${reportTitle} - SLA: ${slaStatus}`
    );
    const bodyText = `${summaryHeader}\n${executiveSummary}\n\n${clientHeader}\n${clientMessage || ""}\n\n${footerLine}`;
    const body = encodeURIComponent(bodyText);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const handleSendWhatsApp = () => {
    if (!result) return;
    const reportTitle =
      result.documentTitle || (lang === "en" ? "Operational Report" : "Raport Operacyjny");
    const draft = (result.clientMessageDraft || result.summary || "").trim();
    const lines = [
      `*${reportTitle}*`,
      draft,
    ].filter(Boolean);
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Inline editing handler for LOGISTICS payload
  const handleLogisticsFieldEdit = (
    field: keyof LogisticsPayload,
    rawValue: string
  ) => {
    if (!result) return;
    const currentLp: LogisticsPayload = result.logistics_payload ?? {
      driver_name: null,
      carrier_company: null,
      truck_plate: null,
      trailer_id: null,
      order_id: null,
      incident_location: null,
      reason_code: null,
      delay_minutes: null,
      temperature_celsius: null,
      action_taken: null,
      additional_notes: result.summary || null,
      raw_transcript: result.detectedTranscript || input,
    };

    const nextLp: LogisticsPayload = { ...currentLp };
    const toNullOrString = (v: string): string | null => {
      const trimmed = v.trim();
      if (!trimmed || trimmed.toUpperCase() === "NULL" || trimmed === "—") {
        return null;
      }
      return v;
    };
    const toNullOrNumber = (v: string): number | null => {
      const trimmed = v.trim();
      if (!trimmed || trimmed.toUpperCase() === "NULL" || trimmed === "—") {
        return null;
      }
      const parsed = Number(trimmed.replace(",", "."));
      return Number.isFinite(parsed) ? parsed : null;
    };

    if (field === "delay_minutes" || field === "temperature_celsius") {
      nextLp[field] = toNullOrNumber(rawValue);
    } else if (field === "raw_transcript") {
      nextLp.raw_transcript = rawValue;
    } else {
      nextLp[field] = toNullOrString(rawValue);
    }

    const titlePrefix =
      lang === "en" ? "Logistics Report" : "Raport Logistyczny";
    const idSuffix =
      nextLp.order_id ||
      nextLp.trailer_id ||
      nextLp.truck_plate ||
      nextLp.carrier_company ||
      nextLp.incident_location ||
      (lang === "en" ? "Dispatch" : "Dyspozytornia");

    const updatedSummary =
      [nextLp.action_taken, nextLp.additional_notes]
        .filter(Boolean)
        .join(" — ") ||
      result.summary ||
      nextLp.raw_transcript;

    applyEditedResult({
      ...result,
      domain: "LOGISTICS",
      detected_domain: "LOGISTICS",
      logistics_payload: nextLp,
      documentTitle: `${titlePrefix}: ${idSuffix}`,
      summary: updatedSummary,
      operationalData: buildLogisticsOperationalData(nextLp, lang),
    });
  };

  // Inline editing handlers for HVAC & shared fields
  const handleFieldEdit = (field: string, value: string) => {
    if (!result) return;

    if (field === "documentTitle") {
      applyEditedResult({
        ...result,
        documentTitle: value,
        engineering_payload: result.engineering_payload
          ? { ...result.engineering_payload, documentTitle: value }
          : null,
      });
    } else if (field === "summary") {
      applyEditedResult({
        ...result,
        summary: value,
        engineering_payload: result.engineering_payload
          ? { ...result.engineering_payload, summary: value }
          : null,
      });
    } else if (field === "clientMessageDraft") {
      applyEditedResult({
        ...result,
        clientMessageDraft: value,
        engineering_payload: result.engineering_payload
          ? { ...result.engineering_payload, clientMessageDraft: value }
          : null,
      });
    } else if (field === "detectedTranscript") {
      applyEditedResult({
        ...result,
        detectedTranscript: value,
        logistics_payload: result.logistics_payload
          ? { ...result.logistics_payload, raw_transcript: value }
          : null,
        hvac_payload: result.hvac_payload
          ? { ...result.hvac_payload, raw_transcript: value }
          : null,
        engineering_payload: result.engineering_payload
          ? { ...result.engineering_payload, raw_transcript: value }
          : null,
      });
      setInput(value);
    } else if (field.startsWith("opdata-")) {
      const parts = field.split("-");
      const idx = parts[1] ? parseInt(parts[1], 10) : -1;
      const prop = parts[2];
      const newData = [...result.operationalData];
      const currentRow = newData[idx];
      if (
        currentRow &&
        (prop === "parameter" || prop === "value" || prop === "context")
      ) {
        newData[idx] = { ...currentRow, [prop]: value };

        let nextHvac: HvacPayload | null = result.hvac_payload;
        let nextEng = result.engineering_payload;
        if (prop === "value" && currentRow.fieldKey) {
          const cleanVal =
            !value.trim() ||
            value.trim() === "—" ||
            value.trim().toUpperCase() === "NULL"
              ? null
              : value.trim();
          const hvacKey = currentRow.fieldKey as keyof HvacPayload;
          if (nextHvac && hvacKey in nextHvac && hvacKey !== "raw_transcript") {
            nextHvac = { ...nextHvac, [hvacKey]: cleanVal };
          }
          if (nextEng && hvacKey in nextEng && hvacKey !== "raw_transcript") {
            nextEng = { ...nextEng, [hvacKey]: cleanVal };
          }
        }

        applyEditedResult({
          ...result,
          operationalData: newData,
          hvac_payload: nextHvac,
          engineering_payload: nextEng
            ? { ...nextEng, operationalData: newData }
            : null,
        });
      }
    } else if (field.startsWith("action-")) {
      const idxStr = field.split("-")[1];
      const index = idxStr ? parseInt(idxStr, 10) : -1;
      if (index >= 0 && index < result.actionItems.length) {
        const newActions = [...result.actionItems];
        newActions[index] = value;
        applyEditedResult({
          ...result,
          actionItems: newActions,
          engineering_payload: result.engineering_payload
            ? { ...result.engineering_payload, actionItems: newActions }
            : null,
        });
      }
    }
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  const transcriptWords = transcript.trim() ? transcript.trim().split(/\s+/) : [];
  const activeWordSlice = 8;
  const wordSplitIndex = Math.max(0, transcriptWords.length - activeWordSlice);
  const olderTranscriptText = transcriptWords.slice(0, wordSplitIndex).join(" ");
  const activeTranscriptText = transcriptWords.slice(wordSplitIndex).join(" ");

  const urgencyColor =
    result?.urgencyLevel === "CRITICAL"
      ? "border-red-500/40 bg-red-500/10 text-red-200"
      : result?.urgencyLevel === "WARNING"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200";
  const urgencyDot =
    result?.urgencyLevel === "CRITICAL"
      ? "bg-red-500"
      : result?.urgencyLevel === "WARNING"
        ? "bg-amber-500"
        : "bg-emerald-500";

  return (
    <div className="flex min-h-[100dvh] w-full flex-col relative overflow-x-hidden bg-[#f6f6f3] text-[#111111] dark:bg-[#050505] dark:text-white transition-colors duration-200">
      {/* INTRO SPLASH SCREEN — Clean White (Light) / Black (Dark) + Smooth Two-Magnet Logo + Silky Fade */}
      {splashPhase !== "done" && (
        <div
          aria-hidden="true"
          className={cn(
            "fixed inset-0 z-[100] bg-[#ffffff] dark:bg-[#050505] flex items-center justify-center transition-opacity duration-[520ms] ease-out",
            splashPhase === "fade" ? "opacity-0 pointer-events-none" : "opacity-100"
          )}
        >
          <div
            className={cn(
              "relative z-10 w-20 h-20 sm:w-24 sm:h-24 text-[#0a0a0a] dark:text-white shrink-0 transition-all duration-[520ms] ease-out",
              splashPhase === "fade" ? "opacity-0 scale-105" : "opacity-100 scale-100"
            )}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="absolute inset-0 w-full h-full trylume-magnet-left--once">
              <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
            </svg>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="absolute inset-0 w-full h-full trylume-magnet-right--once">
              <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
            </svg>
          </div>
        </div>
      )}

      {/* IPHONE-STYLE 4-DIGIT PIN LOCK SCREEN (Sits directly under splash — zero flash of main screen) */}
      {pinChecked && !pinUnlocked && !isDemoMode && (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-10 px-6 pb-10 bg-[#f6f6f3] text-[#111111] dark:bg-[#050505] dark:text-white select-none">
          <div className="voice-ambient-bg" aria-hidden="true">
            <div className="voice-ambient-orb voice-ambient-orb--cool" />
            <div className="voice-ambient-orb voice-ambient-orb--warm" />
            <div className="voice-ambient-orb voice-ambient-orb--glow" />
          </div>

          {/* Top: Logo + Prompt + 4 Dots */}
          <div className="relative z-10 flex flex-col items-center">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-10 h-10 mb-4 text-[#111111] dark:text-white">
              <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
              <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
            </svg>
            <p className="text-[17px] font-normal text-[#111111]/85 dark:text-white/85 mb-5 tracking-tight">
              {pinError
                ? lang === "pl" ? "Nieprawidłowy kod PIN" : "Incorrect Passcode"
                : lang === "pl" ? "Wpisz kod PIN" : "Enter Passcode"}
            </p>
            <div className={cn("flex items-center gap-5", pinError && "animate-pulse")}>
              {[0, 1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className={cn(
                    "w-3 h-3 rounded-full border-[1.5px] transition-all duration-150",
                    pinError
                      ? "border-red-500 bg-red-500"
                      : idx < pinDigits.length
                        ? "border-[#111111] bg-[#111111] dark:border-white dark:bg-white scale-110"
                        : "border-black/30 dark:border-white/35 bg-transparent"
                  )}
                />
              ))}
            </div>
          </div>

          {/* Natural iOS Passcode Keypad */}
          <div className="relative z-10 w-full max-w-[288px] grid grid-cols-3 gap-x-6 gap-y-4 justify-items-center">
            {(
              [
                ["1", ""],
                ["2", "ABC"],
                ["3", "DEF"],
                ["4", "GHI"],
                ["5", "JKL"],
                ["6", "MNO"],
                ["7", "PQRS"],
                ["8", "TUV"],
                ["9", "WXYZ"],
              ] as const
            ).map(([d, sub]) => (
              <button
                key={d}
                type="button"
                onClick={() => void handlePinTap(d)}
                className="ambient-dock-btn w-[76px] h-[76px] flex flex-col items-center justify-center cursor-pointer active:scale-95"
              >
                <span className="text-[28px] font-light leading-none tracking-tight">{d}</span>
                {sub && (
                  <span className="text-[9px] font-semibold tracking-[0.16em] opacity-55 mt-1 leading-none">
                    {sub}
                  </span>
                )}
              </button>
            ))}
            <div />
            <button
              type="button"
              onClick={() => void handlePinTap("0")}
              className="ambient-dock-btn w-[76px] h-[76px] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <span className="text-[28px] font-light leading-none">0</span>
            </button>
            <button
              type="button"
              onClick={() => setPinDigits((p) => p.slice(0, -1))}
              aria-label="Backspace"
              className="w-[76px] h-[76px] rounded-full flex items-center justify-center text-[15px] font-normal text-[#111111]/75 dark:text-white/75 hover:text-[#111111] dark:hover:text-white active:scale-90 transition-transform cursor-pointer"
            >
              {lang === "pl" ? "Usuń" : "Delete"}
            </button>
          </div>
        </div>
      )}

      {/* WELCOME SCREEN — Locked Native-App Frame (Header pinned, Pill composer above keyboard) */}
      {activeState === "welcome" && (
        <div
          className={cn(
            "fixed inset-0 z-10 w-full flex flex-col justify-between overflow-hidden pt-[max(0.5rem,env(safe-area-inset-top))]",
            isComposerFocused
              ? "pb-3"
              : "pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1rem))]"
          )}
        >
          {/* Animated Organic Ambient Background */}
          <div className="voice-ambient-bg" aria-hidden="true">
            <div className="voice-ambient-orb voice-ambient-orb--cool" />
            <div className="voice-ambient-orb voice-ambient-orb--warm" />
            <div className="voice-ambient-orb voice-ambient-orb--glow" />
          </div>

          {/* TOP HEADER BAR — TryLume + VOICE wordmark left, Hamburger menu right */}
          <header className="relative z-20 max-w-3xl mx-auto w-full px-5 sm:px-6 flex items-center justify-between pt-8 sm:pt-9 pb-3">
            <div className="flex flex-col items-start select-none leading-none">
              <span
                className="inline-flex items-center gap-[9px] text-[1.24rem] font-semibold tracking-[-0.025em] text-[#0a0a0a] dark:text-white leading-none"
                style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
              >
                <span>TryLume</span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="w-[22px] h-[22px] shrink-0 block"
                >
                  <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
                  <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
                </svg>
              </span>
              <span
                className="text-[10px] font-bold uppercase tracking-[0.28em] opacity-65 text-[#2b3439] dark:text-white/65 mt-1.5 pl-[1px] leading-none"
                style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
              >
                VOICE
              </span>
            </div>

            {/* Right: Hamburger Menu Button + Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-label="Menu"
                aria-expanded={isMenuOpen}
                className="ambient-dock-btn w-10 h-10 text-[#111111] dark:text-white cursor-pointer"
              >
                {isMenuOpen ? (
                  <X className="w-4 h-4" />
                ) : (
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-[18px] h-[18px]" aria-hidden="true">
                    <line x1="3.5" y1="7.2" x2="16.5" y2="7.2" />
                    <line x1="3.5" y1="12.8" x2="16.5" y2="12.8" />
                  </svg>
                )}
              </button>

              {isMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2.5 w-60 rounded-2xl bg-[#ffffff] dark:bg-[#0e0e0e] border border-black/[0.09] dark:border-white/[0.12] shadow-[0_18px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.65)] p-3 z-50 space-y-2.5">
                    {/* Theme Row */}
                    <div className="flex items-center justify-between px-2 py-1.5">
                      <span className="text-xs font-medium text-[#5e5e5e] dark:text-white/65">
                        {lang === "pl" ? "Motyw" : "Theme"}
                      </span>
                      <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
                        className="flex items-center gap-1 bg-[#f2f2ee] dark:bg-white/[0.06] rounded-full p-1 border border-black/[0.08] dark:border-white/[0.1] cursor-pointer"
                      >
                        <span
                          className={cn(
                            "flex items-center justify-center h-6 w-6 rounded-full transition-all",
                            theme === "light"
                              ? "bg-[#0a0a0a] text-white"
                              : "text-[#5e5e5e] dark:text-white/50"
                          )}
                        >
                          <Sun strokeWidth={1.75} className="h-3.5 w-3.5" />
                        </span>
                        <span
                          className={cn(
                            "flex items-center justify-center h-6 w-6 rounded-full transition-all",
                            theme === "dark"
                              ? "bg-white text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/50"
                          )}
                        >
                          <Moon strokeWidth={1.75} className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    </div>

                    {/* Language Row */}
                    <div className="flex items-center justify-between px-2 py-1.5 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-xs font-medium text-[#5e5e5e] dark:text-white/65">
                        {lang === "pl" ? "Język" : "Language"}
                      </span>
                      <div className="inline-flex items-center rounded-full bg-[#f2f2ee] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] p-0.5">
                        <button
                          type="button"
                          onClick={() => handleLanguageSwitch("pl")}
                          className={cn(
                            "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer",
                            lang === "pl"
                              ? "bg-[#0a0a0a] text-white dark:bg-white dark:text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/55"
                          )}
                        >
                          PL
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLanguageSwitch("en")}
                          className={cn(
                            "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer",
                            lang === "en"
                              ? "bg-[#0a0a0a] text-white dark:bg-white dark:text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/55"
                          )}
                        >
                          EN
                        </button>
                      </div>
                    </div>

                    {/* History Row (if any) */}
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          setShowHistory(true);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-[#111111] dark:text-white hover:bg-[#f2f2ee] dark:hover:bg-white/[0.06] border-t border-black/[0.06] dark:border-white/[0.08] transition-colors cursor-pointer"
                      >
                        <span>{t.history}</span>
                        <span className="text-[11px] opacity-60">{history.length}</span>
                      </button>
                    )}

                    {/* Info Row */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsInfoModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#111111] dark:text-white hover:bg-[#f2f2ee] dark:hover:bg-white/[0.06] border-t border-black/[0.06] dark:border-white/[0.08] transition-colors cursor-pointer"
                    >
                      <Info className="w-4 h-4 opacity-70" />
                      <span>{t.infoModalTitle}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>

          {busy ? (
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center py-10 px-4 animate-scale-in">
              <div className="w-16 h-16 rounded-full bg-white/80 dark:bg-white/[0.08] border border-black/[0.07] dark:border-white/[0.12] backdrop-blur-md flex items-center justify-center mb-6 shadow-[0_12px_30px_rgba(0,0,0,0.08)]">
                <div className="relative w-7 h-7 text-[#111111] dark:text-white">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="absolute inset-0 w-full h-full trylume-magnet-left">
                    <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
                  </svg>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="absolute inset-0 w-full h-full trylume-magnet-right">
                    <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
                  </svg>
                </div>
              </div>
              <p className="text-sm sm:text-base font-normal text-[#222b30] dark:text-white/80 tracking-tight text-center max-w-md transition-opacity duration-300">
                {lang === "pl"
                  ? busyStage === 0
                    ? "Przetwarzam głosówkę i kontekst..."
                    : busyStage === 1
                      ? "Rozpoznaję pozycje, parametry i SLA..."
                      : "Składam raport, tabelę i pliki..."
                  : busyStage === 0
                    ? "Processing audio and visual context..."
                    : busyStage === 1
                      ? "Extracting items, parameters & SLA..."
                      : "Assembling report and export files..."}
              </p>
            </div>
          ) : (
            <>
              {/* CENTER EDITORIAL GREETING — Centered & Larger for Mobile Impact */}
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center max-w-xl mx-auto w-full px-6 sm:px-8 py-6">
                <p className="text-base sm:text-lg font-normal text-[#2b363c]/75 dark:text-white/70 tracking-[-0.01em] mb-3">
                  {lang === "pl" ? "Gotowy na szybki raport?" : "Ready for a quick report?"}
                </p>
                <h1 className="text-[2.6rem] sm:text-[3.4rem] font-normal text-[#10161a] dark:text-white leading-[1.08] tracking-[-0.035em]">
                  {lang === "pl" ? (
                    <>
                      Od czego chcesz
                      <br />
                      zacząć?
                    </>
                  ) : (
                    <>
                      Where would you like
                      <br />
                      to begin?
                    </>
                  )}
                </h1>
              </div>

              {/* BOTTOM DOCK OR RECESSED COMPOSER */}
              <div className="relative z-10 w-full px-4 sm:px-6 pt-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg, image/png"
                  onChange={(e) => {
                    void handleImageFileUpload(e);
                    setShowComposer(true);
                  }}
                  className="hidden"
                />

                {!showComposer && !attachedImage && !input.trim() ? (
                  <>
                  <div className="max-w-sm mx-auto flex items-end justify-center gap-7 sm:gap-9 pb-2 animate-fade-in-up">
                    {/* Left: Type */}
                    <div className="flex flex-col items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowComposer(true);
                          window.setTimeout(() => textareaRef.current?.focus(), 60);
                        }}
                        aria-label={lang === "pl" ? "Napisz notatkę" : "Type a note"}
                        className="ambient-dock-btn w-16 h-16 cursor-pointer"
                      >
                        <Pencil className="w-[23px] h-[23px]" strokeWidth={1.8} />
                      </button>
                      <span className="text-xs font-medium text-[#222b30]/80 dark:text-white/75 tracking-tight">
                        {lang === "pl" ? "napisz" : "type"}
                      </span>
                    </div>

                    {/* Center (Primary): Record Voice */}
                    <div className="flex flex-col items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void startRecording()}
                        disabled={busy}
                        aria-label={lang === "pl" ? "Nagraj głosówkę" : "Record voice"}
                        className="ambient-dock-btn w-[88px] h-[88px] cursor-pointer disabled:opacity-50"
                      >
                        <AudioLines className="w-9 h-9" strokeWidth={2} />
                      </button>
                      <span className="text-xs font-medium text-[#222b30]/85 dark:text-white/85 tracking-tight">
                        {lang === "pl" ? "nagraj" : "voice"}
                      </span>
                    </div>

                    {/* Right: Attach Photo */}
                    <div className="flex flex-col items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={busy}
                        aria-label={t.uploadAudio}
                        className="ambient-dock-btn w-16 h-16 cursor-pointer disabled:opacity-50"
                      >
                        <Paperclip className="w-[23px] h-[23px]" strokeWidth={1.8} />
                      </button>
                      <span className="text-xs font-medium text-[#222b30]/80 dark:text-white/75 tracking-tight">
                        {lang === "pl" ? "zdjęcie" : "photo"}
                      </span>
                    </div>
                  </div>
                  {isDemoMode && (
                    <div className="mt-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          const demoText =
                            lang === "pl"
                              ? "Tu Przemek, budowa biurowca w Katowicach, budynek B, poziom minus jeden. Centrala wentylacyjna Daikin VAM-1500, numer seryjny SN-84210, wywala błąd E3 na sterowniku. Uszkodzony czujnik temperatury nawiewu, potrzebna pilna wymiana przed jutrzejszym odbiorem. Dodatkowo zamówcie 50 metrów rury spiro fi 250 na piątek."
                              : "This is Marek at Katowice Office Building B, level -1. Daikin VAM-1500 air handling unit (SN-84210) is showing error E3 on the controller. Supply air temperature sensor is faulty, urgent replacement needed before tomorrow's inspection. Also order 50m of 250mm spiro duct for Friday.";
                          void runLiveExtraction(demoText);
                        }}
                        disabled={busy}
                        className="text-[11px] font-medium text-[#222b30]/65 dark:text-white/55 hover:text-[#111111] dark:hover:text-white underline underline-offset-4 decoration-black/20 dark:decoration-white/25 transition-colors cursor-pointer disabled:opacity-40"
                      >
                        {lang === "pl" ? "Załaduj demo" : "Load demo"}
                      </button>
                    </div>
                  )}
                  </>
                ) : (
                  <div className="max-w-md sm:max-w-lg mx-auto w-full">
                    {attachedImage && (
                      <div className="w-full mb-2.5 flex items-center px-1">
                        <div className="relative inline-flex items-center gap-2.5 p-1.5 pr-3 rounded-xl bg-[#ffffff]/90 dark:bg-[#1b1b20]/90 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.12] shadow-sm">
                          <img
                            src={attachedImage.dataUrl}
                            alt={attachedImage.name || "Attached preview"}
                            className="h-10 w-10 rounded-lg object-cover border border-black/[0.08] dark:border-white/10 shrink-0"
                          />
                          <span className="text-xs text-[#2b2b2b] dark:text-white/75 truncate max-w-[160px] sm:max-w-[240px]">
                            {attachedImage.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAttachedImage(null)}
                            title={t.removeImage}
                            aria-label={t.removeImage}
                            className="ml-1 w-5 h-5 rounded-full bg-black/10 dark:bg-white/10 hover:bg-red-500 text-[#111111] dark:text-white hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAnalyzeText();
                      }}
                      className="cv-composer-box w-full min-h-[70px] px-4 sm:px-5 py-3.5 flex items-center gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowComposer(false);
                          setInput("");
                        }}
                        aria-label={lang === "pl" ? "Wróć do przycisków" : "Back to actions"}
                        className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-[#6e6e6a] dark:text-white/45 hover:text-[#111111] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={busy}
                        title={t.uploadAudio}
                        aria-label={t.uploadAudio}
                        className={cn(
                          "w-9 h-9 shrink-0 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40",
                          attachedImage
                            ? "text-[#111111] dark:text-white bg-black/[0.08] dark:bg-white/[0.12]"
                            : "text-[#6e6e6a] dark:text-white/45 hover:text-[#111111] dark:hover:text-white"
                        )}
                      >
                        <Paperclip className="h-4 w-4" />
                      </button>

                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={input}
                        onFocus={() => setIsComposerFocused(true)}
                        onBlur={() => setIsComposerFocused(false)}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleAnalyzeText();
                          }
                        }}
                        placeholder={t.compactInputPlaceholder}
                        className="flex-1 min-w-0 resize-none bg-transparent text-[16px] leading-snug text-[#172033] dark:text-white placeholder:text-[#7c7c76] dark:placeholder:text-white/40 focus:outline-none py-1.5 max-h-32"
                      />

                      <button
                        type="submit"
                        disabled={busy || (!input.trim() && !attachedImage)}
                        aria-label={t.analyzeTextBtn}
                        className={cn(
                          "w-11 h-11 shrink-0 rounded-full flex items-center justify-center transition-all cursor-pointer",
                          input.trim() || attachedImage
                            ? "bg-[#111111] text-white hover:bg-[#2a2a2a] dark:bg-white dark:text-[#0a0a0a] dark:hover:bg-neutral-200 active:scale-95 shadow-sm"
                            : "bg-black/[0.08] dark:bg-white/[0.08] text-black/30 dark:text-white/30 cursor-not-allowed"
                        )}
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* RECORDING SCREEN — Unified Monochrome Ambient Surface + Single Continuous 2px Orbiting Edge Beam */}
      {activeState === "recording" && (
        <div className="rec-screen-shell">
          <div className="rec-screen-beam" aria-hidden="true" />
          <div className="relative z-10 w-full h-full bg-[#f6f6f3] text-[#111111] dark:bg-[#050505] dark:text-white flex flex-col overflow-hidden transition-colors duration-200">
            <div className="voice-ambient-bg" aria-hidden="true">
              <div className="voice-ambient-orb voice-ambient-orb--cool" />
              <div className="voice-ambient-orb voice-ambient-orb--warm" />
              <div className="voice-ambient-orb voice-ambient-orb--glow" />
            </div>
            <div className="relative z-10 max-w-2xl mx-auto w-full h-full flex flex-col justify-between px-5 pt-[max(3.5rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1rem))]">
              {/* LARGE STREAMING TRANSCRIPT TYPOGRAPHY */}
              <div className="flex-1 flex flex-col justify-center pb-6 overflow-y-auto">
                {transcriptWords.length > 0 ? (
                  <p className="text-2xl sm:text-3xl font-normal leading-snug tracking-tight text-left break-words">
                    {olderTranscriptText && (
                      <span className="text-[#777777] dark:text-white/55 transition-colors duration-500">
                        {olderTranscriptText}{" "}
                      </span>
                    )}
                    <span className="text-[#111111] dark:text-white font-medium transition-colors duration-300">
                      {activeTranscriptText}
                    </span>
                  </p>
                ) : (
                  <p className="text-2xl sm:text-3xl font-normal leading-snug tracking-tight text-center text-[#222b30]/75 dark:text-white/75 select-none">
                    {t.listeningPrompt}
                  </p>
                )}
              </div>

              {/* BOTTOM MINIMALIST RECORDING DOCK (Cancel + Wave + Timer + Stop) */}
              <div className="flex flex-col items-center justify-center pt-2">
                {attachedImage && (
                  <div className="mb-4 inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-xl bg-[#ffffff] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.12]">
                    <img
                      src={attachedImage.dataUrl}
                      alt={attachedImage.name || "Attached preview"}
                      className="h-10 w-10 rounded-lg object-cover border border-black/10 dark:border-white/10 shrink-0"
                    />
                    <span className="text-xs text-[#2b2b2b] dark:text-white/75 truncate max-w-[150px]">
                      {attachedImage.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      title={t.removeImage}
                      aria-label={t.removeImage}
                      className="w-5 h-5 rounded-full bg-black/10 dark:bg-white/10 hover:bg-red-500 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                <div className="cv-composer-box w-full max-w-md min-h-[70px] px-3.5 py-2.5 flex items-center justify-between gap-3">
                  {/* Cancel */}
                  <button
                    type="button"
                    onClick={handleCancelRecording}
                    aria-label={t.cancelRecording}
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[#5e5e5e] dark:text-white/60 hover:text-[#111111] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>

                  {/* Listening Wave ("wężyk") + Timer */}
                  <div className="flex items-center justify-center gap-3.5 flex-1 min-w-0">
                    <div className="flex items-center gap-[3.5px] text-[#111111] dark:text-white" aria-hidden="true">
                      {[0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.98].map((delay, idx) => (
                        <span
                          key={idx}
                          className="rec-wave-bar"
                          style={{ animationDelay: `${delay}s` }}
                        />
                      ))}
                    </div>
                    <span className="text-sm font-mono font-medium tracking-wider text-[#111111]/85 dark:text-white/85 tabular-nums">
                      {mm}:{ss}
                    </span>
                  </div>

                  {/* Stop / Finish */}
                  <button
                    type="button"
                    onClick={() => void handleStopRecording()}
                    aria-label="Stop recording and generate report"
                    className="w-11 h-11 rounded-full bg-[#111111] text-white dark:bg-white dark:text-[#0a0a0a] flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition-transform cursor-pointer"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Architecture & Tech Stack Info Modal — Pure Light/Dark Monochrome (zero blue) */}
      {isInfoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={() => setIsInfoModalOpen(false)}
        >
          <div
            className="bg-[#ffffff] dark:bg-[#0e0e0e] border border-black/[0.1] dark:border-white/[0.12] rounded-2xl max-w-md w-full p-6 text-[#111111] dark:text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-1">
              <h3 className="text-base font-semibold tracking-tight text-[#111111] dark:text-white">
                {t.infoModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setIsInfoModalOpen(false)}
                aria-label={lang === "pl" ? "Zamknij" : "Close"}
                className="p-1.5 rounded-full text-[#5e5e5e] dark:text-white/55 hover:text-[#111111] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6e6e6a] dark:text-white/55 mb-4">
              {t.infoModalSubtitle}
            </p>
            <div className="space-y-3.5 text-xs leading-relaxed text-[#333333] dark:text-white/75">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 p-2 rounded-lg bg-[#f2f2ee] dark:bg-white/[0.07] border border-black/[0.07] dark:border-white/[0.1] text-[#111111] dark:text-white shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <strong className="text-[#111111] dark:text-white font-semibold">{t.infoFrontendLabel}</strong>{" "}
                  {t.infoFrontendText}
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 p-2 rounded-lg bg-[#f2f2ee] dark:bg-white/[0.07] border border-black/[0.07] dark:border-white/[0.1] text-[#111111] dark:text-white shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <strong className="text-[#111111] dark:text-white font-semibold">{t.infoAiLabel}</strong>{" "}
                  {t.infoAiText}
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 p-2 rounded-lg bg-[#f2f2ee] dark:bg-white/[0.07] border border-black/[0.07] dark:border-white/[0.1] text-[#111111] dark:text-white shrink-0">
                  <Workflow className="w-4 h-4" />
                </div>
                <div>
                  <strong className="text-[#111111] dark:text-white font-semibold">{t.infoAutoLabel}</strong>{" "}
                  {t.infoAutoText}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* History Slide-over Drawer — Pure Light/Dark Monochrome (zero blue) */}
      {showHistory && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="absolute right-0 top-0 bottom-0 w-full max-w-md bg-[#ffffff] dark:bg-[#0e0e0e] border-l border-black/[0.09] dark:border-white/[0.1] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-white/[0.06] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white/90 uppercase tracking-widest">
                {t.recentReports}
              </h3>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-white/[0.05] active:scale-95 rounded-lg transition-all"
              >
                <X className="h-5 w-5 text-white/60" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {history.length === 0 ? (
                <div className="p-8 text-center text-white/30 text-sm">
                  {t.noHistory}
                </div>
              ) : (
                history.map((report) => (
                  <button
                    type="button"
                    key={report.id}
                    onClick={() => loadHistoryReport(report)}
                    className="w-full text-left p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] active:scale-[0.99] border border-white/[0.06] transition-all group"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white/90 truncate mb-1">
                          {report.result.documentTitle}
                        </p>
                        <p className="text-[11px] text-white/45 uppercase tracking-wider">
                          {formatTimestamp(report.timestamp, report.language)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-white/30 group-hover:text-white/60 transition-colors shrink-0" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* RESULT SCREEN — Unified Monochrome Light/Dark Report View */}
      {activeState === "result" && result && (
        <div className="relative z-10 flex-1 flex flex-col min-h-[100dvh] bg-[#f6f6f3] text-[#111111] dark:bg-[#050505] dark:text-white pt-[env(safe-area-inset-top)] transition-colors duration-200">
          {/* UNIFIED HEADER BAR — Exact TryLume + VOICE wordmark + Hamburger menu */}
          <header className="relative z-20 max-w-3xl mx-auto w-full px-5 sm:px-6 flex items-center justify-between pt-5 sm:pt-6 pb-3">
            <button
              type="button"
              onClick={clearAll}
              className="flex flex-col items-start select-none leading-none cursor-pointer text-left"
              aria-label="TryLume Voice"
            >
              <span
                className="inline-flex items-center gap-[9px] text-[1.24rem] font-semibold tracking-[-0.025em] text-[#0a0a0a] dark:text-white leading-none"
                style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
              >
                <span>TryLume</span>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="w-[22px] h-[22px] shrink-0 block"
                >
                  <path fill="currentColor" d="M10.8 1.5A9.2 9.2 0 0 0 10.8 19.9V1.5Z" />
                  <path fill="currentColor" d="M13.2 4.1A9.2 9.2 0 0 1 13.2 22.5V4.1Z" />
                </svg>
              </span>
              <span
                className="text-[10px] font-bold uppercase tracking-[0.28em] opacity-65 text-[#2b3439] dark:text-white/65 mt-1.5 pl-[1px] leading-none"
                style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
              >
                VOICE
              </span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-label="Menu"
                aria-expanded={isMenuOpen}
                className="ambient-dock-btn w-10 h-10 text-[#111111] dark:text-white cursor-pointer"
              >
                {isMenuOpen ? (
                  <X className="w-4 h-4" />
                ) : (
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-[18px] h-[18px]" aria-hidden="true">
                    <line x1="3.5" y1="7.2" x2="16.5" y2="7.2" />
                    <line x1="3.5" y1="12.8" x2="16.5" y2="12.8" />
                  </svg>
                )}
              </button>

              {isMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2.5 w-60 rounded-2xl bg-[#ffffff] dark:bg-[#0e0e0e] border border-black/[0.09] dark:border-white/[0.12] shadow-[0_18px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.65)] p-3 z-50 space-y-2.5">
                    <div className="flex items-center justify-between px-2 py-1.5">
                      <span className="text-xs font-medium text-[#5e5e5e] dark:text-white/65">
                        {lang === "pl" ? "Motyw" : "Theme"}
                      </span>
                      <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
                        className="flex items-center gap-1 bg-[#f2f2ee] dark:bg-white/[0.06] rounded-full p-1 border border-black/[0.08] dark:border-white/[0.1] cursor-pointer"
                      >
                        <span
                          className={cn(
                            "flex items-center justify-center h-6 w-6 rounded-full transition-all",
                            theme === "light"
                              ? "bg-[#0a0a0a] text-white"
                              : "text-[#5e5e5e] dark:text-white/50"
                          )}
                        >
                          <Sun strokeWidth={1.75} className="h-3.5 w-3.5" />
                        </span>
                        <span
                          className={cn(
                            "flex items-center justify-center h-6 w-6 rounded-full transition-all",
                            theme === "dark"
                              ? "bg-white text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/50"
                          )}
                        >
                          <Moon strokeWidth={1.75} className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between px-2 py-1.5 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <span className="text-xs font-medium text-[#5e5e5e] dark:text-white/65">
                        {lang === "pl" ? "Język" : "Language"}
                      </span>
                      <div className="inline-flex items-center rounded-full bg-[#f2f2ee] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] p-0.5">
                        <button
                          type="button"
                          onClick={() => handleLanguageSwitch("pl")}
                          className={cn(
                            "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer",
                            lang === "pl"
                              ? "bg-[#0a0a0a] text-white dark:bg-white dark:text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/55"
                          )}
                        >
                          PL
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLanguageSwitch("en")}
                          className={cn(
                            "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer",
                            lang === "en"
                              ? "bg-[#0a0a0a] text-white dark:bg-white dark:text-[#0a0a0a]"
                              : "text-[#5e5e5e] dark:text-white/55"
                          )}
                        >
                          EN
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setShowHistory(true);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-[#111111] dark:text-white hover:bg-[#f2f2ee] dark:hover:bg-white/[0.06] border-t border-black/[0.06] dark:border-white/[0.08] transition-colors cursor-pointer"
                    >
                      <span>{t.history}</span>
                      <span className="text-[11px] opacity-60">{history.length}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsInfoModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#111111] dark:text-white hover:bg-[#f2f2ee] dark:hover:bg-white/[0.06] border-t border-black/[0.06] dark:border-white/[0.08] transition-colors cursor-pointer"
                    >
                      <Info className="w-4 h-4 opacity-70" />
                      <span>{t.infoModalTitle}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>

          {/* MAIN CONTENT */}
          <main className="flex-1 max-w-md sm:max-w-2xl mx-auto w-full px-4 py-3 space-y-4">
            {/* Top Edit Notice Banner */}
            <div className="text-xs text-[#5e5e5e] dark:text-white/60 bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.07] dark:border-white/[0.08] rounded-xl py-2 px-3 mb-4 text-center">
              {t.editNoticeBanner}
            </div>

            {/* Report Card Container */}
            <div className="report-card-surface rounded-2xl bg-white dark:bg-[#111113] text-[#111111] dark:text-white border border-black/[0.08] dark:border-white/[0.09] p-4 sm:p-6 space-y-5 shadow-[0_14px_36px_rgba(0,0,0,0.06)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.35)]">
              {/* Top Badges Row: Auto-Detected Category Badge + Urgency Badge */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-200 font-semibold text-[10px] uppercase tracking-widest">
                  <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                  {isLogisticsResult
                    ? t.domainBadgeLogistics
                    : isOtherResult
                      ? t.domainBadgeOther
                      : t.domainBadgeEngineering}
                </div>

                <div
                  className={cn(
                    "inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-semibold text-[10px] uppercase tracking-widest",
                    urgencyColor
                  )}
                >
                  <span className={cn("w-2 h-2 rounded-full shrink-0", urgencyDot)} />
                  {result.urgencyLevel === "CRITICAL"
                    ? t.urgencyCritical
                    : result.urgencyLevel === "WARNING"
                      ? t.urgencyWarning
                      : t.urgencyRoutine}
                </div>
              </div>

              {isLogisticsResult ? (
                /* LOGISTICS — Structured Editable Dispatcher Card/Table */
                <div className="space-y-4">
                  {/* Document Title - Editable */}
                  <div>
                    {editingField === "documentTitle" ? (
                      <input
                        type="text"
                        value={result.documentTitle}
                        onChange={(e) => handleFieldEdit("documentTitle", e.target.value)}
                        onBlur={() => setEditingField(null)}
                        autoFocus
                        className="w-full text-lg sm:text-xl font-semibold text-white/95 bg-white/[0.04] border border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none"
                      />
                    ) : (
                      <h2
                        onClick={() => setEditingField("documentTitle")}
                        className="text-lg sm:text-2xl font-semibold text-white/95 leading-snug cursor-pointer active:bg-white/[0.04] rounded-xl px-2 py-1 -mx-2 -my-1 transition-colors break-words"
                      >
                        {result.documentTitle}
                      </h2>
                    )}
                  </div>

                  {/* Structured Enterprise Logistics Dispatcher Fields Table */}
                  <div className="space-y-2">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.logisticsCardTitle}
                    </p>
                    <div className="rounded-xl border border-white/10 overflow-hidden bg-white/[0.015] divide-y divide-white/10">
                      {(
                        [
                          { key: "driver_name", isNumber: false },
                          { key: "carrier_company", isNumber: false },
                          { key: "truck_plate", isNumber: false },
                          { key: "trailer_id", isNumber: false },
                          { key: "order_id", isNumber: false },
                          { key: "incident_location", isNumber: false },
                          { key: "reason_code", isNumber: false },
                          { key: "delay_minutes", isNumber: true },
                          { key: "temperature_celsius", isNumber: true },
                        ] as const
                      ).map(({ key, isNumber }) => {
                        const rawVal = result.logistics_payload?.[key];
                        const displayVal =
                          rawVal === null || rawVal === undefined ? "" : String(rawVal);
                        return (
                          <div
                            key={key}
                            className="grid grid-cols-12 gap-2 px-3.5 py-2.5 items-center hover:bg-white/[0.02] transition-colors"
                          >
                            <label className="col-span-5 sm:col-span-4 text-xs font-medium text-white/65">
                              {t.logisticsFields[key]}
                            </label>
                            <div className="col-span-7 sm:col-span-8">
                              <input
                                type={isNumber ? "number" : "text"}
                                value={displayVal}
                                onChange={(e) =>
                                  handleLogisticsFieldEdit(key, e.target.value)
                                }
                                placeholder={t.nullPlaceholder}
                                className="w-full text-xs sm:text-sm font-mono font-semibold text-white/95 placeholder:text-white/30 bg-white/[0.04] hover:bg-white/[0.07] focus:bg-white/[0.08] border border-white/10 focus:border-sky-400/50 rounded-lg px-2.5 py-1.5 focus:outline-none transition-colors"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* action_taken */}
                  <div className="border-l-2 border-emerald-400/40 pl-3.5 space-y-1.5">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.logisticsActionTakenLabel}
                    </p>
                    <textarea
                      value={result.logistics_payload?.action_taken ?? ""}
                      onChange={(e) =>
                        handleLogisticsFieldEdit("action_taken", e.target.value)
                      }
                      placeholder={t.nullPlaceholder}
                      rows={2}
                      className="w-full text-sm text-white/90 placeholder:text-white/30 bg-white/[0.03] hover:bg-white/[0.05] focus:bg-white/[0.06] border border-white/10 focus:border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none leading-relaxed transition-colors"
                    />
                  </div>

                  {/* additional_notes */}
                  <div className="border-l-2 border-sky-400/40 pl-3.5 space-y-1.5">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.logisticsNotesLabel}
                    </p>
                    <textarea
                      value={result.logistics_payload?.additional_notes ?? result.summary ?? ""}
                      onChange={(e) =>
                        handleLogisticsFieldEdit("additional_notes", e.target.value)
                      }
                      placeholder={t.nullPlaceholder}
                      rows={3}
                      className="w-full text-sm text-white/90 placeholder:text-white/30 bg-white/[0.03] hover:bg-white/[0.05] focus:bg-white/[0.06] border border-white/10 focus:border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none leading-relaxed transition-colors"
                    />
                  </div>
                </div>
              ) : (
                /* CONSTRUCTION_HVAC — Full Operational Report UI */
                <>
                  {/* Document Title - Editable */}
                  <div>
                    {editingField === "documentTitle" ? (
                      <input
                        type="text"
                        value={result.documentTitle}
                        onChange={(e) => handleFieldEdit("documentTitle", e.target.value)}
                        onBlur={() => setEditingField(null)}
                        autoFocus
                        className="w-full text-lg sm:text-xl font-semibold text-white/95 bg-white/[0.04] border border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none"
                      />
                    ) : (
                      <h2
                        onClick={() => setEditingField("documentTitle")}
                        className="text-lg sm:text-2xl font-semibold text-white/95 leading-snug cursor-pointer active:bg-white/[0.04] rounded-xl px-2 py-1 -mx-2 -my-1 transition-colors break-words"
                      >
                        {result.documentTitle}
                      </h2>
                    )}
                  </div>

                  {/* Executive Summary - Editable */}
                  <div className="border-l-2 border-sky-400/40 pl-3.5 space-y-1">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.summary}
                    </p>
                    {editingField === "summary" ? (
                      <textarea
                        value={result.summary}
                        onChange={(e) => handleFieldEdit("summary", e.target.value)}
                        onBlur={() => setEditingField(null)}
                        autoFocus
                        rows={3}
                        className="w-full text-base text-white/85 bg-white/[0.04] border border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none leading-relaxed"
                      />
                    ) : (
                      <div
                        onClick={() => setEditingField("summary")}
                        className="text-sm text-white/80 leading-relaxed cursor-pointer active:bg-white/[0.04] rounded-lg px-2 py-1 -mx-2 -my-1 transition-colors"
                      >
                        {result.summary}
                      </div>
                    )}
                  </div>

                  {/* Operational Data — Clean, Compact 3-Column Table Layout */}
                  <div className="space-y-2.5">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.operationalData}
                    </p>
                    <div className="rounded-xl border border-white/10 overflow-hidden bg-white/[0.015]">
                      {/* Table Header */}
                      <div className="grid grid-cols-12 gap-2 px-3.5 py-2.5 bg-white/[0.03] border-b border-white/10 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                        <div className="col-span-4">{t.parameterCol}</div>
                        <div className="col-span-4">{t.valueCol}</div>
                        <div className="col-span-4 text-right sm:text-left">
                          {t.contextCol}
                        </div>
                      </div>

                      {/* Table Rows */}
                      <div className="divide-y divide-white/10">
                        {result.operationalData.map((row, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-12 gap-2 px-3.5 py-2.5 items-baseline hover:bg-white/[0.02] transition-colors"
                          >
                            {/* Column 1: Parameter */}
                            <div className="col-span-4 min-w-0">
                              {editingField === `opdata-${idx}-parameter` ? (
                                <input
                                  type="text"
                                  value={row.parameter}
                                  onChange={(e) =>
                                    handleFieldEdit(
                                      `opdata-${idx}-parameter`,
                                      e.target.value
                                    )
                                  }
                                  onBlur={() => setEditingField(null)}
                                  autoFocus
                                  className="w-full text-xs text-white/90 bg-white/[0.06] border border-sky-400/50 rounded px-1.5 py-1 focus:outline-none"
                                />
                              ) : (
                                <span
                                  onClick={() =>
                                    setEditingField(`opdata-${idx}-parameter`)
                                  }
                                  className="text-xs font-medium text-white/65 cursor-pointer block break-words leading-snug"
                                >
                                  {row.parameter}
                                </span>
                              )}
                            </div>

                            {/* Column 2: Extracted Value */}
                            <div className="col-span-4 min-w-0">
                              {editingField === `opdata-${idx}-value` ? (
                                <input
                                  type="text"
                                  value={row.value}
                                  onChange={(e) =>
                                    handleFieldEdit(`opdata-${idx}-value`, e.target.value)
                                  }
                                  onBlur={() => setEditingField(null)}
                                  autoFocus
                                  className="w-full text-xs text-white/95 font-mono bg-white/[0.06] border border-sky-400/50 rounded px-1.5 py-1 focus:outline-none"
                                />
                              ) : (
                                <span
                                  onClick={() => setEditingField(`opdata-${idx}-value`)}
                                  className="text-xs sm:text-sm font-semibold text-white/95 font-mono cursor-pointer block break-words leading-snug"
                                >
                                  {row.value}
                                </span>
                              )}
                            </div>

                            {/* Column 3: Status / Context (Clean text, no pill borders) */}
                            <div className="col-span-4 min-w-0 text-right sm:text-left">
                              {editingField === `opdata-${idx}-context` ? (
                                <input
                                  type="text"
                                  value={row.context}
                                  onChange={(e) =>
                                    handleFieldEdit(
                                      `opdata-${idx}-context`,
                                      e.target.value
                                    )
                                  }
                                  onBlur={() => setEditingField(null)}
                                  autoFocus
                                  className="w-full text-xs text-white/90 bg-white/[0.06] border border-sky-400/50 rounded px-1.5 py-1 focus:outline-none"
                                />
                              ) : (
                                <span
                                  onClick={() =>
                                    setEditingField(`opdata-${idx}-context`)
                                  }
                                  className="text-xs text-white/55 cursor-pointer block break-words leading-snug"
                                >
                                  {row.context}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Missing Info Alerts */}
                  {result.missingInfoAlerts.length > 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-200">
                          {t.missingInfoTitle}
                        </p>
                      </div>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-amber-100/85">
                        {result.missingInfoAlerts.map((alert, i) => (
                          <li
                            key={i}
                            className="pl-3.5 relative before:content-['—'] before:absolute before:left-0 before:text-amber-400/70 leading-relaxed"
                          >
                            {alert}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Action Items */}
                  <div className="rounded-xl bg-white/[0.015] border border-white/[0.06] p-3.5 space-y-2.5">
                    <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                      {t.actionItems}
                    </p>
                    <ul className="space-y-2">
                      {result.actionItems.map((item, idx) => {
                        const fieldKey = `action-${idx}`;
                        return (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="mt-1.5 w-1.5 h-1.5 shrink-0 rounded-full bg-sky-400" />
                            {editingField === fieldKey ? (
                              <input
                                type="text"
                                value={item}
                                onChange={(e) => handleFieldEdit(fieldKey, e.target.value)}
                                onBlur={() => setEditingField(null)}
                                autoFocus
                                className="flex-1 text-base text-white/90 bg-white/[0.05] border border-sky-400/50 rounded-lg px-2.5 py-1 focus:outline-none"
                              />
                            ) : (
                              <span
                                onClick={() => setEditingField(fieldKey)}
                                className="flex-1 text-xs sm:text-sm text-white/80 leading-relaxed cursor-pointer active:bg-white/[0.04] rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 break-words"
                              >
                                {item}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Client Message Draft — Title and Copy Button on Single Horizontal Row */}
                  <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-sky-200 truncate">
                          {t.clientMessageTitle}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyClientMessage()}
                        className={cn(
                          "shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all active:scale-95 border",
                          actionFeedback === "clientMsg"
                            ? "bg-emerald-500/25 border-emerald-400/40 text-emerald-100"
                            : "bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/30 text-sky-100"
                        )}
                      >
                        {actionFeedback === "clientMsg" ? (
                          <>
                            <Check className="h-3 w-3 shrink-0" />
                            <span>{t.msgCopiedShort}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3 shrink-0" />
                            <span>{t.copyMessage}</span>
                          </>
                        )}
                      </button>
                    </div>
                    {editingField === "clientMessageDraft" ? (
                      <textarea
                        value={result.clientMessageDraft}
                        onChange={(e) =>
                          handleFieldEdit("clientMessageDraft", e.target.value)
                        }
                        onBlur={() => setEditingField(null)}
                        autoFocus
                        rows={4}
                        className="w-full text-base text-sky-100/90 bg-white/[0.05] border border-sky-400/50 rounded-xl px-3 py-2 focus:outline-none leading-relaxed whitespace-pre-wrap"
                      />
                    ) : (
                      <div
                        onClick={() => setEditingField("clientMessageDraft")}
                        className="text-xs sm:text-sm text-sky-100/85 leading-relaxed whitespace-pre-wrap cursor-pointer active:bg-white/[0.04] rounded-lg px-2 py-1 -mx-2 -my-1 break-words"
                      >
                        {result.clientMessageDraft}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Attached Image Preview in Results View (if any) */}
              {result.attachedImageDataUrl && (
                <div className="rounded-xl bg-white/[0.015] border border-white/[0.08] p-3.5 space-y-2.5">
                  <p className="text-[10px] uppercase tracking-widest text-white/45 font-semibold">
                    {t.visualAttachment}
                  </p>
                  <div className="inline-block rounded-lg overflow-hidden border border-white/10 bg-black/20">
                    <img
                      src={result.attachedImageDataUrl}
                      alt={t.visualAttachment}
                      className="max-h-44 w-auto object-contain block"
                    />
                  </div>
                </div>
              )}

              {/* Collapsible Source Transcript Toggle at the Very Bottom */}
              <div className="pt-1 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowSourceTranscript(!showSourceTranscript)}
                  className="text-[11px] text-white/40 hover:text-white/70 transition-colors flex items-center gap-1.5"
                >
                  <ChevronRight
                    className={cn(
                      "h-3.5 w-3.5 transition-transform",
                      showSourceTranscript && "rotate-90"
                    )}
                  />
                  <span>
                    {showSourceTranscript ? t.toggleSourceHide : t.toggleSourceShow}
                  </span>
                </button>

                {showSourceTranscript && (
                  <div className="mt-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-widest text-white/40 font-semibold">
                        {t.sourceTranscript}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void runLiveExtraction(result.detectedTranscript || input)
                        }
                        disabled={busy}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 active:scale-95 text-[10px] font-semibold uppercase tracking-wider text-sky-300 transition-all"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {t.reanalyzeBtn}
                      </button>
                    </div>
                    {editingField === "detectedTranscript" ? (
                      <textarea
                        value={result.detectedTranscript || input}
                        onChange={(e) =>
                          handleFieldEdit("detectedTranscript", e.target.value)
                        }
                        onBlur={() => setEditingField(null)}
                        autoFocus
                        rows={3}
                        className="w-full text-base text-white/85 font-mono bg-white/[0.04] border border-sky-400/50 rounded-lg px-3 py-2 focus:outline-none leading-relaxed"
                      />
                    ) : (
                      <p
                        onClick={() => setEditingField("detectedTranscript")}
                        className="text-xs text-white/60 font-mono leading-relaxed cursor-pointer active:bg-white/[0.04] rounded px-1.5 py-1 -mx-1.5 -my-1 break-words"
                      >
                        "{result.detectedTranscript || input}"
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </main>

          {/* STICKY THUMB-ZONE EXPORT BAR — Clean Monochrome Light/Dark (zero navy blue) */}
          <div className="sticky bottom-0 z-20 border-t border-black/[0.08] dark:border-white/[0.08] bg-[#f6f6f3]/92 dark:bg-[#050505]/92 backdrop-blur-2xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 max-w-md sm:max-w-2xl mx-auto w-full items-center justify-center">
              <button
                type="button"
                onClick={handleExportPDF}
                className={cn(
                  "min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-[11px] font-semibold uppercase tracking-wider transition-all active:scale-95 whitespace-nowrap cursor-pointer",
                  actionFeedback === "pdf"
                    ? "bg-emerald-600 border-emerald-600 text-white"
                    : "bg-[#111111] hover:bg-[#2a2a2a] border-[#111111] text-white dark:bg-white dark:hover:bg-neutral-200 dark:border-white dark:text-[#0a0a0a]"
                )}
              >
                {actionFeedback === "pdf" ? (
                  <>
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.pdfDownloaded}</span>
                  </>
                ) : (
                  <>
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.pdf}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className={cn(
                  "min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-[11px] font-semibold uppercase tracking-wider transition-all active:scale-95 whitespace-nowrap cursor-pointer",
                  actionFeedback === "excel"
                    ? "bg-emerald-600 border-emerald-600 text-white"
                    : "bg-white hover:bg-[#efefe9] border-black/[0.1] text-[#111111] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:border-white/[0.12] dark:text-white"
                )}
              >
                {actionFeedback === "excel" ? (
                  <>
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.excelDownloaded}</span>
                  </>
                ) : (
                  <>
                    <Table className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.excelDownload}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#efefe9] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] active:scale-95 border border-black/[0.1] dark:border-white/[0.12] text-[#111111] dark:text-white text-[11px] font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleSendEmail}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#efefe9] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] active:scale-95 border border-black/[0.1] dark:border-white/[0.12] text-[#111111] dark:text-white text-[11px] font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>{t.sendEmail}</span>
              </button>

              <button
                type="button"
                onClick={clearAll}
                className="col-span-2 sm:col-span-1 min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.04] dark:hover:bg-white/[0.08] active:scale-95 border border-black/[0.08] dark:border-white/[0.08] text-[#111111]/80 dark:text-white/80 text-[11px] font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer"
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{t.newReport}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
