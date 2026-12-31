import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateClientExcel,
  buildFlatStructuredRecord,
} from "@/utils/excelExport";
import {
  getSystemPrompt,
  resolveStrictDomain,
  enforcePolymorphicResult,
  type DeepSeekExtractionResult,
} from "@/services/deepseekExtraction";

const mockLogisticsResult: DeepSeekExtractionResult = {
  documentTitle: "Raport Operacyjny: Opóźnienie A2",
  urgencyLevel: "CRITICAL",
  summary: "Awaria agregatu chłodniczego na trasie A2 pod Poznaniem.",
  domain: "LOGISTICS",
  detected_domain: "LOGISTICS",
  logistics_payload: {
    driver_name: "Jan Kowalski",
    carrier_company: "TransPol Logistics",
    truck_plate: "PO 45890",
    trailer_id: "Krone CoolLiner",
    order_id: "ORD-9941",
    incident_location: "Autostrada A2, MOP Krzyżowniki",
    reason_code: "Awaria techniczna",
    delay_minutes: 95,
    temperature_celsius: 8.4,
    action_taken: "Wezwano serwis mobilny Thermo King",
    additional_notes: "Alarm E04 na sterowniku Thermo King.",
    raw_transcript: "Tu Jan Kowalski, stoimy na A2, agregat pokazuje błąd E04.",
  },
  hvac_payload: null,
  engineering_payload: null,
  operationalData: [
    {
      parameter: "Kierowca",
      value: "Jan Kowalski",
      context: "ZWERYFIKOWANO",
    },
    {
      parameter: "Temperatura ładunku",
      value: "8.4 °C",
      context: "PILNE / RYZYKO SLA",
    },
  ],
  missingInfoAlerts: ["Brak numeru plomby celnej"],
  clientMessageDraft: "Szanowni Państwo, informujemy o opóźnieniu 95 min na A2.",
  actionItems: ["Potwierdzić przyjazd serwisu Thermo King"],
  detectedTranscript: "Tu Jan Kowalski, stoimy na A2, agregat pokazuje błąd E04.",
};

describe("Client-Side Excel (.xlsx) Export & Multimodal Language Consistency", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("includes the required Multimodal Vision field-data analyzer instruction in SYSTEM_PROMPT", () => {
    expect(getSystemPrompt()).toContain(
      "You are an expert field-data analyzer. You are provided with a voice transcript and an attached scene photo. Analyze both. Extract visual evidence (materials, exact damages, context, objects) from the photo that the user might not have mentioned, and merge it with the transcript intent into the final structured JSON report."
    );
  });

  it("enforces strict Polish language consistency with Polish labels (Zdarzenie, Priorytet) when language is pl", () => {
    const resultPl = enforcePolymorphicResult(
      {
        domain: "HVAC",
        detectedLanguage: "pl",
        hvac_payload: {
          technician_name: "Marek Nowak",
          site_location: "Dach budynku B",
          equipment_model: "Daikin VRV IV",
          error_code: "U4",
          issue_category: "Awaria komunikacji",
          sla_priority: "URGENT",
        },
      },
      "pl",
      "Zgłoszenie serwisowe HVAC: dach budynku B, klimatyzator Daikin VRV IV pokazuje błąd U4."
    );

    const paramNamesPl = resultPl.operationalData.map((r) => r.parameter);
    expect(paramNamesPl).toContain("Zdarzenie");
    expect(paramNamesPl).toContain("Priorytet");
    expect(resultPl.hvac_payload?.sla_priority).toBe("Pilny");
    // Ensure zero English parentheticals in Polish parameter labels
    for (const row of resultPl.operationalData) {
      expect(row.parameter).not.toMatch(/\(issue_category\)|\(sla_priority\)|\(technician_name\)/);
      expect(row.context).not.toContain("Field Engineer");
    }
  });

  it("enforces strict English language consistency when language is en", () => {
    const resultEn = enforcePolymorphicResult(
      {
        domain: "HVAC",
        detectedLanguage: "en",
        hvac_payload: {
          technician_name: "John Smith",
          site_location: "Building B Rooftop",
          equipment_model: "Daikin VRV IV",
          error_code: "U4",
          issue_category: "Communication fault",
          sla_priority: "PILNE",
        },
      },
      "en",
      "HVAC field report: Daikin VRV IV rooftop unit on Building B showing error code U4."
    );

    const paramNamesEn = resultEn.operationalData.map((r) => r.parameter);
    expect(paramNamesEn).toContain("Event / Issue");
    expect(paramNamesEn).toContain("Priority");
    expect(resultEn.hvac_payload?.sla_priority).toBe("Urgent");
    for (const row of resultEn.operationalData) {
      expect(row.context).not.toContain("Inżynier serwisu");
    }
  });

  it("builds a structured flat record for Excel worksheet rows", () => {
    const record = buildFlatStructuredRecord(mockLogisticsResult, {
      format: "TryLume_Report",
      language: "pl",
      timestamp: "2026-10-21_12-00-00",
      reportId: "TR-1001",
    });

    expect(record["report_id"]).toBe("TR-1001");
    expect(record["domain"]).toBe("LOGISTICS");
    expect(record["driver_name"]).toBe("Jan Kowalski");
    expect(record["delay_minutes"]).toBe(95);
    expect(record["temperature_celsius"]).toBe(8.4);
  });

  it("generates a valid .xlsx workbook on the client side and triggers a browser download", async () => {
    let capturedBlob: Blob | null = null;
    const createObjectURLSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockImplementation((obj: Blob | MediaSource) => {
        capturedBlob = obj as Blob;
        return "blob:mock-excel-url";
      });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const fileName = await generateClientExcel(mockLogisticsResult, {
      format: "TryLume_Report",
      language: "pl",
      timestamp: "2026-10-21_12-00-00",
      reportId: "TR-1001",
    });

    expect(fileName.endsWith(".xlsx")).toBe(true);
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).not.toBeNull();
    expect(capturedBlob!.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(capturedBlob!.size).toBeGreaterThan(1000);
  });

  it("includes the strict Anti-Hallucination Guardrail rules in SYSTEM_PROMPT", () => {
    const prompt = getSystemPrompt();
    expect(prompt).toContain("1. CATEGORY GUARDRAIL:");
    expect(prompt).toContain('2. THE "OTHER" FALLBACK:');
    expect(prompt).toContain("3. DO NOT ASSUME:");
    expect(prompt).toContain('"Inne"');
    expect(prompt).toContain('"Other"');
    expect(prompt).toContain(
      "Under no circumstances should you force-fit or fabricate a connection to HVAC or Logistics if the evidence does not explicitly support it. Be objective."
    );
  });

  it("categorizes unrelated content as Inne (PL) / Other (EN) and never force-fits into HVAC", () => {
    expect(
      resolveStrictDomain("Inne", "Zdjęcie kubka kawy na biurku w domu.")
    ).toBe("OTHER");
    expect(
      resolveStrictDomain(undefined, "Casual conversation about weekend plans.")
    ).toBe("OTHER");
    expect(
      resolveStrictDomain("HVAC", "Awaria sprężarki w klimatyzatorze Daikin.")
    ).toBe("HVAC");
    expect(
      resolveStrictDomain("Logistyka", "Kierowca stoi w korku, opóźnienie 45 minut.")
    ).toBe("LOGISTICS");

    const unrelatedPl = enforcePolymorphicResult(
      {
        domain: "Inne",
        detectedLanguage: "pl",
        documentTitle: "Notatka ogólna: Kubek kawy",
        summary: "Zdjęcie przedstawia ceramiczny kubek kawy na drewnianym stole.",
        urgencyLevel: "ROUTINE",
      },
      "pl",
      "Zdjęcie przedstawia ceramiczny kubek kawy na drewnianym stole."
    );

    expect(unrelatedPl.domain).toBe("OTHER");
    expect(unrelatedPl.detected_domain).toBe("OTHER");
    expect(unrelatedPl.category).toBe("Inne");
    expect(unrelatedPl.hvac_payload).toBeNull();
    expect(unrelatedPl.logistics_payload).toBeNull();

    const unrelatedEn = enforcePolymorphicResult(
      {
        domain: "Other",
        detectedLanguage: "en",
        documentTitle: "General Note: Coffee Mug",
        summary: "The photo shows a ceramic coffee mug on a wooden desk.",
        urgencyLevel: "ROUTINE",
      },
      "en",
      "The photo shows a ceramic coffee mug on a wooden desk."
    );

    expect(unrelatedEn.domain).toBe("OTHER");
    expect(unrelatedEn.detected_domain).toBe("OTHER");
    expect(unrelatedEn.category).toBe("Other");
    expect(unrelatedEn.hvac_payload).toBeNull();
    expect(unrelatedEn.logistics_payload).toBeNull();
  });
});
