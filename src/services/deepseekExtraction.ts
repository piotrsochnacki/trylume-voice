import { createServerFn } from '@tanstack/react-start';
import { GoogleGenAI, Type } from '@google/genai';
import { createVertexRestClient } from './vertexRestClient';

export interface OperationalDataRow {
  parameter: string;
  value: string;
  context: string;
  fieldKey?: string;
}

export type DomainType = 'LOGISTICS' | 'HVAC' | 'OTHER';

export type CategoryLabel = 'HVAC' | 'Logistyka' | 'Logistics' | 'Inne' | 'Other';

export type DetectedDomain =
  | 'LOGISTICS'
  | 'HVAC'
  | 'OTHER'
  | 'SUPPLY_CHAIN_LOGISTICS'
  | 'CONSTRUCTION_HVAC';

export interface LogisticsPayload {
  driver_name: string | null;
  carrier_company: string | null;
  truck_plate: string | null;
  trailer_id: string | null;
  order_id: string | null;
  incident_location: string | null;
  reason_code: string | null;
  delay_minutes: number | null;
  temperature_celsius: number | null;
  action_taken: string | null;
  additional_notes: string | null;
  raw_transcript: string;
}

export interface HvacPayload {
  technician_name: string | null;
  site_location: string | null;
  equipment_model: string | null;
  serial_number: string | null;
  error_code: string | null;
  issue_category: string | null;
  required_parts: string | null;
  sla_priority: string | null;
  action_taken: string | null;
  additional_notes: string | null;
  raw_transcript: string;
}

export interface EngineeringPayload extends HvacPayload {
  documentTitle: string;
  summary: string;
  operationalData: OperationalDataRow[];
  actionItems: string[];
  urgencyLevel: 'CRITICAL' | 'WARNING' | 'ROUTINE';
  missingInfoAlerts: string[];
  clientMessageDraft: string;
}

export interface DeepSeekExtractionResult {
  domain: DomainType;
  detected_domain: DetectedDomain;
  category?: CategoryLabel;
  logistics_payload: LogisticsPayload | null;
  hvac_payload: HvacPayload | null;
  engineering_payload: EngineeringPayload | null;
  detectedLanguage?: 'pl' | 'en';
  documentTitle: string;
  summary: string;
  operationalData: OperationalDataRow[];
  actionItems: string[];
  urgencyLevel: 'CRITICAL' | 'WARNING' | 'ROUTINE';
  missingInfoAlerts: string[];
  clientMessageDraft: string;
  detectedTranscript: string;
  attachedImageDataUrl?: string;
  attachedImageWidth?: number;
  attachedImageHeight?: number;
}

export interface ExtractionPayload {
  voiceTranscript?: string | undefined;
  audioBase64?: string | undefined;
  audioMimeType?: string | undefined;
  imageBase64?: string | undefined;
  imageMimeType?: string | undefined;
  language: 'pl' | 'en';
}

const DEFAULT_VERTEX_LOCATION = 'europe-central2';
const COMPLEX_MODEL_CHAIN = [
  'gemini-3.8-flash',
  'gemini-3.1-pro-preview',
  'gemini-3.5-flash-lite',
] as const;

const FAST_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
] as const;

function getVertexConfig(): { project: string | undefined; location: string } {
  const project =
    process.env['GOOGLE_CLOUD_PROJECT'] ||
    process.env['VERTEX_PROJECT_ID'] ||
    undefined;
  const location =
    process.env['GOOGLE_CLOUD_LOCATION'] ||
    process.env['VERTEX_LOCATION'] ||
    DEFAULT_VERTEX_LOCATION;
  return { project, location };
}

export const SYSTEM_PROMPT = `You are an expert field-data analyzer. You are provided with a voice transcript and an attached scene photo. Analyze both. Extract visual evidence (materials, exact damages, context, objects) from the photo that the user might not have mentioned, and merge it with the transcript intent into the final structured JSON report.
You also act as an elite B2B operational intelligence & freight visibility router and extraction engine.

1. ANTI-HALLUCINATION GUARDRAIL FOR CATEGORIZATION (MUST BE EVALUATED FIRST):
1. CATEGORY GUARDRAIL: Evaluate the provided text and image. If it is clearly related to HVAC, categorize it as "HVAC". If it is related to Logistics/Transport, categorize it as "Logistyka" (or "LOGISTICS" / "Logistics" when in English).
2. THE "OTHER" FALLBACK: If the content is unrelated to these predefined industries (e.g., a random object, casual conversation, unrelated photo), you MUST categorize it as "Inne" (if the app is in Polish) or "Other" (if in English).
3. DO NOT ASSUME: Under no circumstances should you force-fit or fabricate a connection to HVAC or Logistics if the evidence does not explicitly support it. Be objective.

- "Logistyka" / "LOGISTICS": Warehousing, Freight Visibility, Supply Chain, Carrier Dispatch Calls, Shipments, Loads, Trailers/Containers, Trucks, Pallets, Driving/Routes, Delivery Delays, Reefer Temperatures, Loading/Unloading.
  CRITICAL ROUTING RULE: If the context involves warehouses (magazyn/warehouse), trailers (naczepa/trailer), trucks/tractors/plates (ciężarówka/ciągnik/auto/tablica), delays or ETA (opóźnienie/korek/delay/ETA), pallets (palety/europalety/pallets), driving/routes/drivers (kierowca/trasa/jazda/driving), loading/unloading/ramps (rozładunek/załadunek/rampa/dok), or shipments/orders (zlecenie/przesyłka/ładunek/CMR), the category MUST be "Logistyka" (Polish) / "LOGISTICS" (English) — EVEN IF "modules" (moduły), "devices" (urządzenia), "units", "HVAC equipment", or technical components are mentioned! Transporting, warehousing, or delivering modules/devices is ALWAYS Logistics.
- "HVAC": Strictly on-site HVAC/R Service, Air Conditioning, Ventilation, Heating, Chillers, Heat Pumps, or HVAC Equipment Diagnostics where explicit evidence of HVAC/technical service is present and NO warehouses, trailers, pallets, driving, or transport delays are involved.
- "Inne" (Polish) / "Other" (English): Any voice note, text, or photo that is unrelated to HVAC or Logistics/Transport (e.g., a random everyday object, office desk, food, pet, person, casual conversation, general observation, or unrelated photo). Never force-fit unrelated inputs into HVAC or Logistics.

Populate "logistics_payload" ONLY when the category is Logistics ("Logistyka" / "LOGISTICS") (and set "hvac_payload" to null).
Populate "hvac_payload" ONLY when the category is "HVAC" (and set "logistics_payload" to null).
When the category is "Inne" / "Other" ("OTHER"), set BOTH "logistics_payload" and "hvac_payload" to null, and populate "operationalData" with objective factual parameters observed in the input/photo (e.g., Object/Subject, Visual Evidence, Context, Condition).

2. ZERO HALLUCINATION POLICY (ENTERPRISE B2B STANDARD):
- Catch every possible detail explicitly stated by the user or visible in the attached image, but NEVER guess, infer, extrapolate, or hallucinate missing information.
- Under no circumstances should you force-fit or fabricate a connection to HVAC or Logistics if the evidence does not explicitly support it. Be objective.
- If any field is NOT explicitly mentioned in the audio/text or clearly visible in the attached photo, you MUST return null for that field.
- For "raw_transcript" (and "detectedTranscript"), always provide the exact original text of what the user said.
- For numeric fields in LOGISTICS ("delay_minutes" and "temperature_celsius"):
  - Convert stated delays into total minutes as a number (e.g., "2 hours" / "2 godziny" -> 120, "1.5h" / "półtorej godziny" -> 90, "45 minutes" / "45 minut" -> 45). If no delay is mentioned, return null.
  - Extract stated cargo/reefer temperature in Celsius as a number (e.g., "4 degrees" / "4 stopnie" -> 4, "-18°C" -> -18). If no temperature is mentioned, return null.

3. MULTIMODAL VISION & OCR (INTELLIGENT IMAGE ANALYSIS):
You are an expert field-data analyzer. You are provided with a voice transcript and an attached scene photo. Analyze both. Extract visual evidence (materials, exact damages, context, objects) from the photo that the user might not have mentioned, and merge it with the transcript intent into the final structured JSON report. Also perform OCR on labels, nameplates, screens, documents, delivery notes (WZ / WZ-ka), and plates (extracting serial numbers, equipment models, error codes, truck license plates, trailer/container IDs, waybill/order numbers, carrier names, or physical damage) and place those exact values into the corresponding schema fields.

3B. MATERIAL ORDERS & DELIVERY NOTES (WZ / ZAPOTRZEBOWANIE MATERIAŁOWE):
- If the user dictates a material order (e.g., pipes, elbows, fittings, valves, insulation, ducts, delivery deadline, site name) OR attaches a photo of a paper delivery note (WZ / WZ-ka / invoice), extract EVERY single material line item as its own clean row in "operationalData" (parameter = item name & dimension/spec e.g. "Rura fi 110", value = exact quantity & unit e.g. "50 m", context = delivery deadline / site / WZ number / notes).
- In "clientMessageDraft", write a clean, ready-to-send supplier order or WhatsApp message with bulleted material items, site location, and requested delivery date/time.

4. STRICT LANGUAGE CONSISTENCY RULE (ZERO LANGUAGE MIXING):
- Top-level routing fields ("urgencyLevel": "CRITICAL" | "WARNING" | "ROUTINE", "detectedLanguage": "pl" | "en") must follow the schema enum values.
- For categorization ("domain" / "category"): use "HVAC" for HVAC, "Logistyka" (in Polish) or "Logistics" / "LOGISTICS" (in English) for Logistics/Transport, and "Inne" (in Polish) or "Other" (in English) when unrelated to HVAC or Logistics.
- ALL generated report content and payload text values (documentTitle, summary, operationalData, actionItems, missingInfoAlerts, clientMessageDraft, reason_code, action_taken, additional_notes, issue_category, required_parts, sla_priority) MUST be written 100% in the target output language ("pl" = Polish, "en" = English).
- If the target language is Polish ("pl"), every single value, description, reason/event ("reason_code", e.g., "Opóźnienie w ruchu drogowym", "Awaria techniczna", "Uszkodzenie ładunku"), and priority ("sla_priority", e.g., "Pilny", "Krytyczny", "Standardowy") MUST be in Polish.
- If the target language is English ("en"), every single value, description, reason/event, and priority MUST be in English.
- NEVER mix Polish and English in the generated operational report.`;

export function getSystemPrompt(): string {
  return SYSTEM_PROMPT;
}

const LOGISTICS_CONTEXT_REGEX =
  /\b(magazyn\w*|warehous\w*|naczep\w*|trailer\w*|palet\w*|pallet\w*|opóźnien\w*|opoznien\w*|delay\w*|kierowc\w*|driving|driver\w*|rozładun\w*|rozladun\w*|załadun\w*|zaladun\w*|ramp\w*|przewoźnik\w*|przewoznik\w*|carrier\w*|przesyłk\w*|przesylk\w*|shipment\w*|ładun\w*|ladun\w*|cmr|ciągnik\w*|ciężarówk\w*|ciezarowk\w*|dostaw\w*|ciężar\w*)\b/i;

const HVAC_CONTEXT_REGEX =
  /\b(hvac\w*|klimatyzac\w*|klimatyzator\w*|wentylac\w*|chiller\w*|sprężark\w*|sprezark\w*|czynnik\w*|chłodnic\w*|chlodnic\w*|vrv|vrf|daikin|mitsubishi|carrier|trane|pomp\w*\s+ciepł\w*|heat\s+pump\w*|air\s+condition\w*|thermostat\w*|termostat\w*|parownik\w*|skraplacz\w*|central\w*\s+wentylac\w*)\b/i;

export function resolveStrictDomain(
  rawDomain?: string | null,
  contextText?: string
): DomainType {
  const normalized = (rawDomain || '').trim().toUpperCase();
  if (
    normalized === 'HVAC' &&
    contextText &&
    HVAC_CONTEXT_REGEX.test(contextText)
  ) {
    return 'HVAC';
  }
  if (contextText && LOGISTICS_CONTEXT_REGEX.test(contextText)) {
    return 'LOGISTICS';
  }
  if (
    normalized === 'LOGISTICS' ||
    normalized === 'LOGISTYKA' ||
    normalized === 'SUPPLY_CHAIN_LOGISTICS'
  ) {
    return 'LOGISTICS';
  }
  if (
    normalized === 'OTHER' ||
    normalized === 'INNE' ||
    normalized === 'GENERAL'
  ) {
    return 'OTHER';
  }
  if (
    normalized === 'HVAC' ||
    normalized === 'CONSTRUCTION_HVAC'
  ) {
    return 'HVAC';
  }
  if (contextText && HVAC_CONTEXT_REGEX.test(contextText)) {
    return 'HVAC';
  }
  return 'OTHER';
}

function cleanNullableString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  if (
    !trimmed ||
    trimmed.toUpperCase() === 'NULL' ||
    trimmed.toUpperCase() === 'BRAK' ||
    trimmed.toUpperCase() === 'N/A' ||
    trimmed.toUpperCase() === 'NONE' ||
    trimmed.toUpperCase() === 'UNDEFINED'
  ) {
    return null;
  }
  return trimmed;
}

function cleanNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const parsed = Number(String(val).replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

const REASON_CODE_PL_MAP: Record<string, string> = {
  TRAFFIC_DELAY: 'Opóźnienie w ruchu drogowym',
  MECHANICAL_BREAKDOWN: 'Awaria techniczna pojazdu',
  BREAKDOWN: 'Awaria techniczna',
  LOADING_DELAY: 'Opóźnienie załadunku / rozładunku',
  TEMP_ALERT: 'Odchylenie temperatury w chłodni',
  DAMAGE_REPORTED: 'Uszkodzenie ładunku / sprzętu',
  EQUIPMENT_ID_PROVIDED: 'Identyfikacja jednostki / naczepy',
};

const SLA_PRIORITY_PL_MAP: Record<string, string> = {
  URGENT: 'Pilny',
  CRITICAL: 'Krytyczny',
  HIGH: 'Wysoki',
  NORMAL: 'Standardowy',
  ROUTINE: 'Standardowy',
  LOW: 'Niski',
};

const SLA_PRIORITY_EN_MAP: Record<string, string> = {
  PILNE: 'Urgent',
  PILNY: 'Urgent',
  KRYTYCZNY: 'Critical',
  WYSOKI: 'High',
  STANDARDOWY: 'Normal',
  NORMALNY: 'Normal',
  NISKI: 'Low',
};

function localizeReasonCode(
  val: string | null,
  lang: 'pl' | 'en'
): string | null {
  if (!val) return null;
  const upper = val.trim().toUpperCase();
  if (lang === 'pl' && REASON_CODE_PL_MAP[upper]) {
    return REASON_CODE_PL_MAP[upper];
  }
  return val;
}

function localizeSlaPriority(
  val: string | null,
  lang: 'pl' | 'en'
): string | null {
  if (!val) return null;
  const upper = val.trim().toUpperCase();
  if (lang === 'pl' && SLA_PRIORITY_PL_MAP[upper]) {
    return SLA_PRIORITY_PL_MAP[upper];
  }
  if (lang === 'en' && SLA_PRIORITY_EN_MAP[upper]) {
    return SLA_PRIORITY_EN_MAP[upper];
  }
  return val;
}

export function buildLogisticsOperationalData(
  lp: LogisticsPayload,
  lang: 'pl' | 'en' = 'pl'
): OperationalDataRow[] {
  const isEn = lang === 'en';
  const emptyLabel = '—';
  return [
    {
      fieldKey: 'driver_name',
      parameter: isEn ? 'Driver Name' : 'Kierowca',
      value: lp.driver_name ?? emptyLabel,
      context: isEn ? 'Driver' : 'Kierowca',
    },
    {
      fieldKey: 'carrier_company',
      parameter: isEn ? 'Carrier Company' : 'Przewoźnik',
      value: lp.carrier_company ?? emptyLabel,
      context: isEn ? 'Carrier' : 'Firma transportowa',
    },
    {
      fieldKey: 'truck_plate',
      parameter: isEn ? 'Truck Plate' : 'Nr rej. ciągnika',
      value: lp.truck_plate ?? emptyLabel,
      context: isEn ? 'Vehicle Registration' : 'Tablica rejestracyjna',
    },
    {
      fieldKey: 'trailer_id',
      parameter: isEn ? 'Trailer ID' : 'Nr naczepy',
      value: lp.trailer_id ?? emptyLabel,
      context: isEn ? 'Trailer / Container' : 'Naczepa / Kontener',
    },
    {
      fieldKey: 'order_id',
      parameter: isEn ? 'Order / Shipment ID' : 'Nr zlecenia',
      value: lp.order_id ?? emptyLabel,
      context: isEn ? 'Order Reference' : 'Zlecenie transportowe',
    },
    {
      fieldKey: 'incident_location',
      parameter: isEn ? 'Incident Location' : 'Lokalizacja',
      value: lp.incident_location ?? emptyLabel,
      context: isEn ? 'Route / Warehouse' : 'Trasa / Magazyn',
    },
    {
      fieldKey: 'reason_code',
      parameter: isEn ? 'Event / Reason' : 'Zdarzenie',
      value: lp.reason_code ?? emptyLabel,
      context: isEn ? 'Incident Classification' : 'Klasyfikacja zdarzenia',
    },
    {
      fieldKey: 'delay_minutes',
      parameter: isEn ? 'Delay (minutes)' : 'Opóźnienie [min]',
      value:
        lp.delay_minutes !== null && lp.delay_minutes !== undefined
          ? `${lp.delay_minutes}`
          : emptyLabel,
      context: isEn ? 'SLA Impact' : 'Wpływ na SLA',
    },
    {
      fieldKey: 'temperature_celsius',
      parameter: isEn ? 'Temperature (°C)' : 'Temperatura [°C]',
      value:
        lp.temperature_celsius !== null && lp.temperature_celsius !== undefined
          ? `${lp.temperature_celsius}`
          : emptyLabel,
      context: isEn ? 'Cold Chain / Reefer' : 'Chłodnia / Łańcuch chłodniczy',
    },
    {
      fieldKey: 'action_taken',
      parameter: isEn ? 'Action Taken' : 'Podjęte działania',
      value: lp.action_taken ?? emptyLabel,
      context: isEn ? 'Driver Action' : 'Działania kierowcy',
    },
    {
      fieldKey: 'additional_notes',
      parameter: isEn ? 'Additional Notes' : 'Dodatkowe uwagi',
      value: lp.additional_notes ?? emptyLabel,
      context: isEn ? 'Extra Context' : 'Dodatkowy kontekst',
    },
  ];
}

export function buildHvacOperationalData(
  hp: HvacPayload,
  lang: 'pl' | 'en' = 'pl'
): OperationalDataRow[] {
  const isEn = lang === 'en';
  const emptyLabel = '—';
  return [
    {
      fieldKey: 'technician_name',
      parameter: isEn ? 'Technician Name' : 'Technik / Serwisant',
      value: hp.technician_name ?? emptyLabel,
      context: isEn ? 'Field Engineer' : 'Inżynier serwisu',
    },
    {
      fieldKey: 'site_location',
      parameter: isEn ? 'Site Location' : 'Lokalizacja obiektu',
      value: hp.site_location ?? emptyLabel,
      context: isEn ? 'Facility / Zone' : 'Obiekt / Strefa',
    },
    {
      fieldKey: 'equipment_model',
      parameter: isEn ? 'Equipment Model' : 'Model urządzenia',
      value: hp.equipment_model ?? emptyLabel,
      context: isEn ? 'HVAC Unit' : 'Jednostka HVAC',
    },
    {
      fieldKey: 'serial_number',
      parameter: isEn ? 'Serial Number' : 'Numer seryjny',
      value: hp.serial_number ?? emptyLabel,
      context: isEn ? 'Asset ID / OCR' : 'Identyfikator / OCR',
    },
    {
      fieldKey: 'error_code',
      parameter: isEn ? 'Error Code' : 'Kod błędu',
      value: hp.error_code ?? emptyLabel,
      context: isEn ? 'Diagnostics' : 'Diagnostyka sterownika',
    },
    {
      fieldKey: 'issue_category',
      parameter: isEn ? 'Event / Issue' : 'Zdarzenie',
      value: hp.issue_category ?? emptyLabel,
      context: isEn ? 'Classification' : 'Klasyfikacja problemu',
    },
    {
      fieldKey: 'required_parts',
      parameter: isEn ? 'Required Parts' : 'Wymagane części',
      value: hp.required_parts ?? emptyLabel,
      context: isEn ? 'Spare Parts' : 'Części zamienne',
    },
    {
      fieldKey: 'sla_priority',
      parameter: isEn ? 'Priority' : 'Priorytet',
      value: hp.sla_priority ?? emptyLabel,
      context: isEn ? 'Priority Level' : 'Poziom priorytetu',
    },
    {
      fieldKey: 'action_taken',
      parameter: isEn ? 'Action Taken' : 'Wykonane czynności',
      value: hp.action_taken ?? emptyLabel,
      context: isEn ? 'Service Action' : 'Prace serwisowe',
    },
    {
      fieldKey: 'additional_notes',
      parameter: isEn ? 'Additional Notes' : 'Dodatkowe uwagi',
      value: hp.additional_notes ?? emptyLabel,
      context: isEn ? 'Extra Context' : 'Dodatkowy kontekst',
    },
  ];
}

interface RawModelResponse {
  domain?: string;
  category?: string;
  detected_domain?: string;
  detectedLanguage?: 'pl' | 'en';
  detectedTranscript?: string;
  documentTitle?: string;
  summary?: string;
  urgencyLevel?: 'CRITICAL' | 'WARNING' | 'ROUTINE';
  operationalData?: OperationalDataRow[];
  actionItems?: string[];
  missingInfoAlerts?: string[];
  clientMessageDraft?: string;
  logistics_payload?: Partial<LogisticsPayload> | null;
  hvac_payload?: Partial<HvacPayload> | null;
  engineering_payload?: Partial<EngineeringPayload> | null;
}

export function enforcePolymorphicResult(
  raw: RawModelResponse,
  fallbackLang: 'pl' | 'en' = 'pl',
  inputTranscriptHint = ''
): DeepSeekExtractionResult {
  const detectedLanguage: 'pl' | 'en' =
    raw.detectedLanguage === 'en' || raw.detectedLanguage === 'pl'
      ? raw.detectedLanguage
      : fallbackLang;

  const rawLp = raw.logistics_payload ?? {};
  const rawHp = raw.hvac_payload ?? raw.engineering_payload ?? {};

  const detectedTranscript = (
    raw.detectedTranscript ||
    rawLp.raw_transcript ||
    rawHp.raw_transcript ||
    inputTranscriptHint ||
    ''
  ).trim();

  const combinedTextForRouting = [
    detectedTranscript,
    inputTranscriptHint,
    rawLp.additional_notes,
    rawLp.action_taken,
    rawLp.incident_location,
    rawHp.additional_notes,
    rawHp.action_taken,
    raw.summary,
  ]
    .filter(Boolean)
    .join(' ');

  const domain: DomainType = resolveStrictDomain(
    raw.category ?? raw.domain ?? raw.detected_domain,
    combinedTextForRouting
  );

  if (domain === 'LOGISTICS') {
    const logisticsPayload: LogisticsPayload = {
      driver_name: cleanNullableString(rawLp.driver_name),
      carrier_company: cleanNullableString(rawLp.carrier_company),
      truck_plate: cleanNullableString(rawLp.truck_plate),
      trailer_id: cleanNullableString(rawLp.trailer_id),
      order_id: cleanNullableString(rawLp.order_id),
      incident_location: cleanNullableString(rawLp.incident_location),
      reason_code: localizeReasonCode(
        cleanNullableString(rawLp.reason_code),
        detectedLanguage
      ),
      delay_minutes: cleanNullableNumber(rawLp.delay_minutes),
      temperature_celsius: cleanNullableNumber(rawLp.temperature_celsius),
      action_taken: cleanNullableString(rawLp.action_taken),
      additional_notes: cleanNullableString(rawLp.additional_notes),
      raw_transcript:
        cleanNullableString(rawLp.raw_transcript) || detectedTranscript,
    };

    const titlePrefix =
      detectedLanguage === 'en' ? 'Logistics Report' : 'Raport Logistyczny';
    const idSuffix =
      logisticsPayload.order_id ||
      logisticsPayload.trailer_id ||
      logisticsPayload.truck_plate ||
      logisticsPayload.carrier_company ||
      logisticsPayload.incident_location ||
      (detectedLanguage === 'en' ? 'Dispatch' : 'Dyspozytornia');

    const documentTitle =
      cleanNullableString(raw.documentTitle) || `${titlePrefix}: ${idSuffix}`;

    const summaryParts = [
      logisticsPayload.action_taken,
      logisticsPayload.additional_notes,
    ].filter(Boolean);
    const summary =
      cleanNullableString(raw.summary) ||
      (summaryParts.length > 0
        ? summaryParts.join(' — ')
        : logisticsPayload.raw_transcript);

    const urgencyLevel: 'CRITICAL' | 'WARNING' | 'ROUTINE' =
      raw.urgencyLevel === 'CRITICAL' ||
      raw.urgencyLevel === 'WARNING' ||
      raw.urgencyLevel === 'ROUTINE'
        ? raw.urgencyLevel
        : (logisticsPayload.delay_minutes ?? 0) >= 120
          ? 'CRITICAL'
          : (logisticsPayload.delay_minutes ?? 0) > 0 ||
              Boolean(logisticsPayload.reason_code)
            ? 'WARNING'
            : 'ROUTINE';

    const clientMessageDraft =
      cleanNullableString(raw.clientMessageDraft) || summary;

    return {
      domain: 'LOGISTICS',
      detected_domain: 'LOGISTICS',
      category: detectedLanguage === 'en' ? 'Logistics' : 'Logistyka',
      logistics_payload: logisticsPayload,
      hvac_payload: null,
      engineering_payload: null,
      detectedLanguage,
      detectedTranscript: logisticsPayload.raw_transcript,
      documentTitle,
      summary,
      operationalData: buildLogisticsOperationalData(
        logisticsPayload,
        detectedLanguage
      ),
      actionItems: Array.isArray(raw.actionItems) ? raw.actionItems : [],
      urgencyLevel,
      missingInfoAlerts: Array.isArray(raw.missingInfoAlerts)
        ? raw.missingInfoAlerts
        : [],
      clientMessageDraft,
    };
  }

  if (domain === 'OTHER') {
    const categoryLabel: CategoryLabel =
      detectedLanguage === 'en' ? 'Other' : 'Inne';
    const documentTitle =
      cleanNullableString(raw.documentTitle) ||
      (detectedLanguage === 'en'
        ? 'General Report (Other)'
        : 'Raport Ogólny (Inne)');

    const summary =
      cleanNullableString(raw.summary) ||
      detectedTranscript ||
      (detectedLanguage === 'en'
        ? 'Objective analysis of attached content outside predefined HVAC/Logistics categories.'
        : 'Obiektywna analiza przekazanego materiału spoza kategorii HVAC/Logistyka.');

    const urgencyLevel: 'CRITICAL' | 'WARNING' | 'ROUTINE' =
      raw.urgencyLevel === 'CRITICAL' ||
      raw.urgencyLevel === 'WARNING' ||
      raw.urgencyLevel === 'ROUTINE'
        ? raw.urgencyLevel
        : 'ROUTINE';

    const validOpRows = Array.isArray(raw.operationalData)
      ? raw.operationalData.filter(
          (r) =>
            r &&
            typeof r.parameter === 'string' &&
            r.parameter.trim().length > 0 &&
            typeof r.value === 'string' &&
            r.value.trim().length > 0
        )
      : [];

    const operationalData: OperationalDataRow[] =
      validOpRows.length > 0
        ? validOpRows
        : [
            {
              parameter: detectedLanguage === 'en' ? 'Category' : 'Kategoria',
              value: categoryLabel,
              context:
                detectedLanguage === 'en'
                  ? 'Outside HVAC / Logistics'
                  : 'Spoza HVAC / Logistyki',
            },
            {
              parameter:
                detectedLanguage === 'en' ? 'Observation' : 'Obserwacja',
              value: summary,
              context:
                detectedLanguage === 'en'
                  ? 'Objective Description'
                  : 'Opis obiektywny',
            },
          ];

    const clientMessageDraft =
      cleanNullableString(raw.clientMessageDraft) || summary;

    return {
      domain: 'OTHER',
      detected_domain: 'OTHER',
      category: categoryLabel,
      logistics_payload: null,
      hvac_payload: null,
      engineering_payload: null,
      detectedLanguage,
      detectedTranscript,
      documentTitle,
      summary,
      operationalData,
      actionItems: Array.isArray(raw.actionItems) ? raw.actionItems : [],
      urgencyLevel,
      missingInfoAlerts: Array.isArray(raw.missingInfoAlerts)
        ? raw.missingInfoAlerts
        : [],
      clientMessageDraft,
    };
  }

  // HVAC domain
  const rawSlaPriority = cleanNullableString(rawHp.sla_priority);
  const hvacPayload: HvacPayload = {
    technician_name: cleanNullableString(rawHp.technician_name),
    site_location: cleanNullableString(rawHp.site_location),
    equipment_model: cleanNullableString(rawHp.equipment_model),
    serial_number: cleanNullableString(rawHp.serial_number),
    error_code: cleanNullableString(rawHp.error_code),
    issue_category: cleanNullableString(rawHp.issue_category),
    required_parts: cleanNullableString(rawHp.required_parts),
    sla_priority: localizeSlaPriority(rawSlaPriority, detectedLanguage),
    action_taken: cleanNullableString(rawHp.action_taken),
    additional_notes: cleanNullableString(rawHp.additional_notes),
    raw_transcript:
      cleanNullableString(rawHp.raw_transcript) || detectedTranscript,
  };

  const priorityUpper = (rawSlaPriority || hvacPayload.sla_priority || '').toUpperCase();
  const urgencyLevel: 'CRITICAL' | 'WARNING' | 'ROUTINE' =
    raw.urgencyLevel === 'CRITICAL' ||
    priorityUpper === 'URGENT' ||
    priorityUpper === 'CRITICAL' ||
    priorityUpper === 'PILNE' ||
    priorityUpper === 'PILNY' ||
    priorityUpper === 'KRYTYCZNY'
      ? 'CRITICAL'
      : raw.urgencyLevel === 'WARNING' ||
          priorityUpper === 'WARNING' ||
          priorityUpper === 'HIGH' ||
          priorityUpper === 'WYSOKI' ||
          Boolean(hvacPayload.error_code)
        ? 'WARNING'
        : 'ROUTINE';

  const defaultTitle =
    detectedLanguage === 'en'
      ? `HVAC Service: ${hvacPayload.equipment_model || hvacPayload.site_location || 'Field Report'}`
      : `Serwis HVAC: ${hvacPayload.equipment_model || hvacPayload.site_location || 'Raport Techniczny'}`;

  const documentTitle =
    cleanNullableString(raw.documentTitle) ||
    cleanNullableString(raw.engineering_payload?.documentTitle) ||
    defaultTitle;

  const fallbackSummary =
    [
      hvacPayload.issue_category,
      hvacPayload.action_taken,
      hvacPayload.additional_notes,
    ]
      .filter(Boolean)
      .join(' — ') || hvacPayload.raw_transcript;

  const summary =
    cleanNullableString(raw.summary) ||
    cleanNullableString(raw.engineering_payload?.summary) ||
    fallbackSummary;

  const operationalData = buildHvacOperationalData(
    hvacPayload,
    detectedLanguage
  );

  const actionItems =
    Array.isArray(raw.actionItems) && raw.actionItems.length > 0
      ? raw.actionItems
      : Array.isArray(raw.engineering_payload?.actionItems)
        ? raw.engineering_payload.actionItems
        : [];

  const missingInfoAlerts =
    Array.isArray(raw.missingInfoAlerts) && raw.missingInfoAlerts.length > 0
      ? raw.missingInfoAlerts
      : Array.isArray(raw.engineering_payload?.missingInfoAlerts)
        ? raw.engineering_payload.missingInfoAlerts
        : [];

  const clientMessageDraft =
    cleanNullableString(raw.clientMessageDraft) ||
    cleanNullableString(raw.engineering_payload?.clientMessageDraft) ||
    summary;

  const ep: EngineeringPayload = {
    ...hvacPayload,
    documentTitle,
    summary,
    operationalData,
    actionItems,
    urgencyLevel,
    missingInfoAlerts,
    clientMessageDraft,
  };

  return {
    domain: 'HVAC',
    detected_domain: 'HVAC',
    category: 'HVAC',
    logistics_payload: null,
    hvac_payload: hvacPayload,
    engineering_payload: ep,
    detectedLanguage,
    detectedTranscript: hvacPayload.raw_transcript,
    documentTitle,
    summary,
    operationalData,
    actionItems,
    urgencyLevel,
    missingInfoAlerts,
    clientMessageDraft,
  };
}

// Server function executing exclusively on the backend via Vertex AI
const runVertexAiExtraction = createServerFn({ method: 'POST' })
  .inputValidator((data: ExtractionPayload) => {
    const hasText = Boolean(
      data.voiceTranscript && data.voiceTranscript.trim().length > 0
    );
    const hasAudio = Boolean(data.audioBase64 && data.audioBase64.length > 0);
    const hasImage = Boolean(data.imageBase64 && data.imageBase64.length > 0);
    if (!hasText && !hasAudio && !hasImage) {
      throw new Error(
        'No audio recording, text, or image provided for Vertex AI analysis.'
      );
    }
    return data;
  })
  .handler(async ({ data }) => {
    const cfEnv = (globalThis as Record<string, unknown>).__TRYLUME_ENV__ as Record<string, unknown> | undefined;
    const vertexSaJson =
      (cfEnv && typeof cfEnv['VERTEX_SA_JSON'] === 'string' ? String(cfEnv['VERTEX_SA_JSON']).trim() : '') ||
      (typeof process !== 'undefined' && process.env ? String(process.env['VERTEX_SA_JSON'] || '').trim() : '');
    const apiKey =
      (cfEnv && typeof cfEnv['GEMINI_API_KEY'] === 'string' ? String(cfEnv['GEMINI_API_KEY']).trim() : '') ||
      (typeof process !== 'undefined' && process.env ? String(process.env['GEMINI_API_KEY'] || '').trim() : '');
    const { project, location } = getVertexConfig();
    const ai = vertexSaJson
      ? (createVertexRestClient(vertexSaJson) as unknown as GoogleGenAI)
      : apiKey
        ? new GoogleGenAI({ apiKey })
        : new GoogleGenAI({
            vertexai: true,
            project,
            location,
          });

    const targetLangLabel = data.language === 'en' ? 'English ("en")' : 'Polish ("pl")';
    const langInstruction =
      data.language === 'en'
        ? `Active app language preference: ${targetLangLabel}. Detect the language of the user's input ("pl" or "en", defaulting to "en" if ambiguous or image-only). If the context is English ("en"), you MUST generate the entire structured JSON report (all titles, summaries, actionItems, missingInfoAlerts, clientMessageDraft, reason_code, sla_priority, issue_category, required_parts, action_taken, additional_notes) 100% in English. If the context is Polish ("pl"), generate all report text values 100% in Polish. There must be ZERO language mixing in the generated operational report.`
        : `Active app language preference: ${targetLangLabel}. Detect the language of the user's input ("pl" or "en", defaulting to "pl" if ambiguous or image-only). If the context is Polish ("pl"), you MUST generate the entire structured JSON report (all titles, summaries, actionItems, missingInfoAlerts, clientMessageDraft, reason_code, sla_priority, issue_category, required_parts, action_taken, additional_notes) 100% in Polish (e.g., Polish event/reason descriptions and Polish priority labels like "Pilny", "Krytyczny", "Standardowy"). If the context is English ("en"), generate all report text values 100% in English. There must be ZERO language mixing in the generated operational report.`;

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (data.audioBase64) {
      parts.push({
        inlineData: {
          data: data.audioBase64,
          mimeType: data.audioMimeType || 'audio/webm',
        },
      });
    }

    if (data.imageBase64) {
      parts.push({
        inlineData: {
          data: data.imageBase64,
          mimeType: data.imageMimeType || 'image/jpeg',
        },
      });
    }

    const imageInstruction = data.imageBase64
      ? '\n\nMULTIMODAL VISION INSTRUCTION: You are an expert field-data analyzer. You are provided with a voice transcript and an attached scene photo. Analyze both. Extract visual evidence (materials, exact damages, context, objects) from the photo that the user might not have mentioned, and merge it with the transcript intent into the final structured JSON report. Also perform OCR to extract serial numbers, equipment models, error codes, truck plates, trailer/container IDs, order/shipment numbers, carrier names, or visual damage details and place them directly into the appropriate domain payload fields.'
      : '';

    const transcriptContext = data.voiceTranscript?.trim()
      ? data.audioBase64
        ? `\n\nBROWSER LIVE TRANSCRIPT HINT (prioritize the attached audio recording for accuracy):\n"${data.voiceTranscript.trim()}"`
        : `\n\nUSER INPUT TEXT / TRANSCRIPT:\n"${data.voiceTranscript.trim()}"`
      : data.audioBase64
        ? '\n\nTranscribe and analyze the attached voice recording directly.'
        : `\n\nNo voice or text transcript was provided; analyze the attached scene photo and generate the structured operational report 100% in ${data.language === 'pl' ? 'Polish' : 'English'}.`;

    parts.push({
      text: `${SYSTEM_PROMPT}\n\nLANGUAGE RULE: ${langInstruction}${imageInstruction}${transcriptContext}`,
    });

    const needsDeepAnalysis =
      Boolean(data.audioBase64) ||
      Boolean(data.imageBase64) ||
      (data.voiceTranscript || '').trim().length > 220;
    const modelChain = needsDeepAnalysis ? COMPLEX_MODEL_CHAIN : FAST_MODEL_CHAIN;

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
    let lastModelError: unknown;
    for (const modelName of modelChain) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts }],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
          type: Type.OBJECT,
          properties: {
            domain: {
              type: Type.STRING,
              enum: [
                'HVAC',
                'Logistyka',
                'Logistics',
                'Inne',
                'Other',
                'LOGISTICS',
                'OTHER',
              ],
              description:
                'Strict Anti-Hallucination Category Guardrail evaluated BEFORE extracting parameters. 1. CATEGORY GUARDRAIL: If clearly related to HVAC, return "HVAC". If related to Logistics/Transport, return "Logistyka" (in Polish) or "Logistics" / "LOGISTICS" (in English). 2. THE "OTHER" FALLBACK: If the content is unrelated to these predefined industries (e.g., a random object, casual conversation, unrelated photo), you MUST return "Inne" (if Polish) or "Other" / "OTHER" (if English). 3. DO NOT ASSUME: Never force-fit or fabricate a connection to HVAC or Logistics if the evidence does not explicitly support it.',
            },
            category: {
              type: Type.STRING,
              nullable: true,
              enum: ['HVAC', 'Logistyka', 'Logistics', 'Inne', 'Other'],
              description:
                'Localized category label matching the strict guardrail ("HVAC", "Logistyka"/"Logistics", or "Inne"/"Other").',
            },
            detectedLanguage: {
              type: Type.STRING,
              enum: ['pl', 'en'],
              description:
                'Detected language of the input transcript/audio ("en" for English, "pl" for Polish)',
            },
            detectedTranscript: {
              type: Type.STRING,
              description:
                'Exact original text of what the user said (verbatim transcript).',
            },
            documentTitle: {
              type: Type.STRING,
              description:
                'Concise B2B operational report title (max 60 chars) strictly in the detected language.',
            },
            summary: {
              type: Type.STRING,
              description:
                '2-3 sentence executive summary strictly in the detected language with zero invented facts (merging visual evidence from any attached photo with the transcript).',
            },
            urgencyLevel: {
              type: Type.STRING,
              enum: ['CRITICAL', 'WARNING', 'ROUTINE'],
            },
            actionItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'Concrete follow-up action items strictly in the detected language.',
            },
            missingInfoAlerts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'Important missing operational parameters to follow up on, strictly in the detected language.',
            },
            clientMessageDraft: {
              type: Type.STRING,
              description:
                'Ready-to-send B2B message for the client or dispatcher strictly in the detected language.',
            },
            operationalData: {
              type: Type.ARRAY,
              nullable: true,
              description:
                'Populated when domain is "OTHER" ("Inne" / "Other") with objective general parameters observed in the note or photo. Do not fabricate HVAC or Logistics rows.',
              items: {
                type: Type.OBJECT,
                properties: {
                  parameter: { type: Type.STRING },
                  value: { type: Type.STRING },
                  context: { type: Type.STRING },
                },
                required: ['parameter', 'value', 'context'],
              },
            },
            logistics_payload: {
              type: Type.OBJECT,
              nullable: true,
              description:
                'Populated ONLY when domain is Logistics ("LOGISTICS" / "Logistyka" / "Logistics"), otherwise null. Strictly return null for any field not explicitly mentioned or visible in the photo.',
              properties: {
                driver_name: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Driver name if explicitly stated, otherwise null.',
                },
                carrier_company: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Carrier/transport company name if explicitly stated or visible in the photo, otherwise null.',
                },
                truck_plate: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Truck license plate number if explicitly stated or read via OCR, otherwise null.',
                },
                trailer_id: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Trailer or container ID if explicitly stated or read via OCR, otherwise null.',
                },
                order_id: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Order, load, shipment, or CMR ID if explicitly stated or read via OCR, otherwise null.',
                },
                incident_location: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Highway, city, warehouse, ramp, or route location if explicitly stated, otherwise null.',
                },
                reason_code: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Concise incident/event classification ("Zdarzenie") strictly in the detected language (e.g., in Polish: "Opóźnienie w ruchu drogowym", "Awaria techniczna", "Uszkodzenie ładunku"; in English: "Traffic Delay", "Mechanical Breakdown", "Cargo Damage"), or null if not applicable.',
                },
                delay_minutes: {
                  type: Type.NUMBER,
                  nullable: true,
                  description:
                    'Reported delay converted to total minutes as a number (e.g. 2 hours = 120), or null if not mentioned.',
                },
                temperature_celsius: {
                  type: Type.NUMBER,
                  nullable: true,
                  description:
                    'Reported cargo/reefer temperature in degrees Celsius as a number (e.g. 4, -18), or null if not mentioned.',
                },
                action_taken: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'What the driver or warehouse staff already did, strictly in the detected language, or null if not mentioned.',
                },
                additional_notes: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Any extra factual context or visual evidence (materials, exact damages, context, objects from the scene photo) strictly in the detected language, or null if none.',
                },
                raw_transcript: {
                  type: Type.STRING,
                  description:
                    'The exact original text of what the user said.',
                },
              },
              required: [
                'driver_name',
                'carrier_company',
                'truck_plate',
                'trailer_id',
                'order_id',
                'incident_location',
                'reason_code',
                'delay_minutes',
                'temperature_celsius',
                'action_taken',
                'additional_notes',
                'raw_transcript',
              ],
            },
            hvac_payload: {
              type: Type.OBJECT,
              nullable: true,
              description:
                'Populated ONLY when domain == "HVAC", otherwise null. Strictly return null for any field not explicitly mentioned or visible in the photo.',
              properties: {
                technician_name: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Technician or engineer name if explicitly stated, otherwise null.',
                },
                site_location: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Site, building, roof, or room location if explicitly stated, otherwise null.',
                },
                equipment_model: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Equipment/unit model name or code if explicitly stated or read via OCR, otherwise null.',
                },
                serial_number: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Equipment serial number (S/N) if explicitly stated or read via OCR, otherwise null.',
                },
                error_code: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Controller fault or error code (e.g., E04, F12) if explicitly stated or read via OCR, otherwise null.',
                },
                issue_category: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Concise category of the technical issue/event ("Zdarzenie") strictly in the detected language, or null if not mentioned.',
                },
                required_parts: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Parts, components, or materials needed/replaced (from transcript or visual photo inspection) strictly in the detected language, or null if not mentioned.',
                },
                sla_priority: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Priority level ("Priorytet") strictly in the detected language (e.g. in Polish: "Pilny", "Krytyczny", "Standardowy"; in English: "Urgent", "Critical", "Normal"), or null if not mentioned.',
                },
                action_taken: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Actions already performed by the technician strictly in the detected language, or null if not mentioned.',
                },
                additional_notes: {
                  type: Type.STRING,
                  nullable: true,
                  description:
                    'Any additional technical context or visual evidence (materials, exact damages, context, objects extracted from the attached scene photo) strictly in the detected language, or null if none.',
                },
                raw_transcript: {
                  type: Type.STRING,
                  description:
                    'The exact original text of what the user said.',
                },
              },
              required: [
                'technician_name',
                'site_location',
                'equipment_model',
                'serial_number',
                'error_code',
                'issue_category',
                'required_parts',
                'sla_priority',
                'action_taken',
                'additional_notes',
                'raw_transcript',
              ],
            },
          },
          required: [
            'domain',
            'detectedLanguage',
            'detectedTranscript',
            'documentTitle',
            'summary',
            'urgencyLevel',
            'actionItems',
            'missingInfoAlerts',
            'clientMessageDraft',
            'logistics_payload',
            'hvac_payload',
          ],
        },
      },
    });
        if (response?.text) {
          break;
        }
      } catch (err) {
        lastModelError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isRetryable =
          /503|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|high demand|overloaded|quota|no longer available/i.test(
            msg
          );
        if (!isRetryable) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 450));
      }
    }

    if (!response?.text) {
      throw lastModelError instanceof Error
        ? lastModelError
        : new Error('Empty response from Gemini model');
    }

    const cleanedText = response.text
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedText) as RawModelResponse;
    return enforcePolymorphicResult(
      parsed,
      data.language,
      data.voiceTranscript || ''
    );
  });

/**
 * Main extraction function called from React components (100% live Vertex AI)
 */
export async function extractWithDeepSeek(
  voiceTranscript: string,
  language: 'pl' | 'en' = 'pl',
  audio?: { base64: string; mimeType: string },
  image?: { base64: string; mimeType: string }
): Promise<DeepSeekExtractionResult> {
  try {
    return await runVertexAiExtraction({
      data: {
        voiceTranscript,
        audioBase64: audio?.base64,
        audioMimeType: audio?.mimeType,
        imageBase64: image?.base64,
        imageMimeType: image?.mimeType,
        language,
      },
    });
  } catch (err) {
    // If multimodal audio payload failed but browser SpeechRecognition captured the Polish/English transcript,
    // retry extraction using the transcript text directly.
    if (audio?.base64 && voiceTranscript.trim().length > 0) {
      return await runVertexAiExtraction({
        data: {
          voiceTranscript,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          language,
        },
      });
    }
    throw err;
  }
}

export const extractWithVertexAI = extractWithDeepSeek;
