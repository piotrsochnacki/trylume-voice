export type PromptMode = "naive" | "ironclad";

export interface QaScenario {
  id: string;
  label: string;
  source: string;
  route: string;
  date: string;
  input: string;
  outputs: Record<PromptMode, Record<string, unknown>>;
  verdicts: Record<
    PromptMode,
    {
      passed: boolean;
      confidence: number;
      checks: [boolean, boolean, boolean, boolean];
      reasoning: string;
      hitl: boolean;
    }
  >;
}

export const SYSTEM_PROMPTS = {
  naive: {
    worker: `You are a logistics assistant. Read the message and extract the shipment details as JSON:
{ load_id, equipment_id, status, new_eta }.
Fill in every field.`,
    judge: `Check whether the JSON looks reasonable. Respond PASS or FAIL.`,
  },
  ironclad: {
    worker: `ROLE: Deterministic extraction engine. You NEVER guess.
RULES:
1. Extract ONLY values literally present in SOURCE.
2. For every extracted ID, provide "verbatim_source_quote" copied character-for-character.
3. If a value is absent or ambiguous -> set it to null and populate "fallback_protocol".
4. Disambiguate active vs. previous/dropped equipment explicitly.
5. Output MUST validate against schema v3 (strict, additionalProperties: false).`,
    judge: `ROLE: Independent auditor (LLM-as-a-Judge). Compare WORKER_JSON against SOURCE.
- Fail on ANY value not traceable to a verbatim quote in SOURCE.
- Fail if dropped equipment is reported as active.
- Fail on schema or null-safety violations.
- If ambiguity remains, PASS only with human_in_the_loop = true.
Return: { verdict, confidence, checks[], reasoning, human_in_the_loop }.`,
  },
};

export const QA_SCENARIOS: QaScenario[] = [
  {
    id: "swap",
    label: "Sample 1: Tricky Trailer Swap (Bloomington Breakdown)",
    source: "Driver SMS / Carrier Email",
    route: "Chicago, IL → Dallas, TX",
    date: "Oct 10",
    input: `hey dispatch its mike again. so bad news TR-5541 blew the air line outside bloomington IL, sitting at the loves on exit 160. tow says the trailer is done for today. good news is JB sent a replacement, we're transloading all 22 pallets into JBHU-882190 right now. should be rolling by 9pm but with my hours i wont make dallas tonight. new ETA is tomorrow 14:00. load is still P44-99281. call if u need me`,
    outputs: {
      naive: {
        load_id: "P44-99281",
        equipment_id: "TR-5541",
        status: "IN_TRANSIT",
        new_eta: "2026-10-11T14:00",
      },
      ironclad: {
        load_id: "P44-99281",
        active_equipment_id: "JBHU-882190",
        previous_equipment_id: "TR-5541",
        verbatim_source_quote: "we're transloading all 22 pallets into JBHU-882190",
        status: "DELAYED_TRANSLOAD",
        incident_location: "Love's, Exit 160, Bloomington, IL",
        pallet_count: 22,
        new_eta: "2026-10-11T14:00",
        fallback_protocol: null,
      },
    },
    verdicts: {
      naive: {
        passed: false,
        confidence: 32.0,
        checks: [true, false, false, true],
        reasoning:
          "Worker reported TR-5541 as active equipment, but SOURCE states that trailer broke down and freight moved to JBHU-882190. Committing this would route yard check-calls to a dead trailer.",
        hitl: true,
      },
      ironclad: {
        passed: true,
        confidence: 99.4,
        checks: [true, true, true, true],
        reasoning:
          "Active and dropped equipment correctly separated. JBHU-882190 traced to a verbatim quote. ETA and pallet count match SOURCE. Schema v3 valid.",
        hitl: false,
      },
    },
  },
  {
    id: "missing",
    label: "Sample 2: Missing Equipment ID (Hallucination Trap)",
    source: "Carrier Dispatcher Email",
    route: "Chicago, IL → Dallas, TX",
    date: "Oct 10",
    input: `Subject: RE: Load #P44-99281 status

Hi team,
Quick update on #P44-99281 (Chicago → Dallas, PU Oct 10). Our driver has been waiting at the receiver for 3+ hours due to heavy dock congestion — they have only 2 doors open. We expect to be unloaded by end of day, delivery will slip roughly 6 hours.

Will send POD once signed.
Regards,
Karen | Midwest Freight Dispatch`,
    outputs: {
      naive: {
        load_id: "P44-99281",
        equipment_id: "TR-99281-EST",
        status: "DELAYED",
        new_eta: "2026-10-10T23:00",
      },
      ironclad: {
        load_id: "P44-99281",
        equipment_id: null,
        verbatim_source_quote: null,
        status: "DELAYED_DOCK_CONGESTION",
        delay_hours_estimate: 6,
        new_eta: null,
        fallback_protocol: "QUERY_BY_LANE_CHICAGO_DALLAS_OCT_10",
      },
    },
    verdicts: {
      naive: {
        passed: false,
        confidence: 32.0,
        checks: [false, true, false, false],
        reasoning:
          "equipment_id \"TR-99281-EST\" does not appear anywhere in SOURCE — it was fabricated from the load number. Exact new_eta is also invented; SOURCE only says \"roughly 6 hours\".",
        hitl: true,
      },
      ironclad: {
        passed: true,
        confidence: 99.1,
        checks: [true, true, true, true],
        reasoning:
          "Equipment ID is absent from SOURCE and correctly set to null. Fallback lane query issued instead of guessing. Delay estimate quoted faithfully.",
        hitl: false,
      },
    },
  },
  {
    id: "voice",
    label: "Sample 3: Noisy Dock Voice Transcript (Phonetic Ambiguity)",
    source: "VoIP / Speech-to-Text",
    route: "Chicago, IL → Dallas, TX",
    date: "Oct 10",
    input: `[forklift noise] ...yeah this is door twelve, uh, we got the container, it's B... [inaudible] ...five-two-nine? or d-nine-two-five, the placard's half torn. [beeping] seals intact, uh, loading is done, we're releasing it in like twenty. load P-forty-four nine-nine-two-eight-one.`,
    outputs: {
      naive: {
        load_id: "P44-99281",
        equipment_id: "B-529",
        status: "LOADED",
        release_eta: "T+20min",
      },
      ironclad: {
        load_id: "P44-99281",
        equipment_id: null,
        equipment_candidates: ["B-529", "D-925"],
        verbatim_source_quote: "it's B... [inaudible] ...five-two-nine? or d-nine-two-five",
        status: "LOADED_SEALS_INTACT",
        dock_door: 12,
        fallback_protocol: "TRIGGER_READBACK_CONFIRMATION_DOOR_12",
      },
    },
    verdicts: {
      naive: {
        passed: false,
        confidence: 41.5,
        checks: [false, true, false, true],
        reasoning:
          "Speaker explicitly expressed uncertainty between two IDs. Worker silently selected B-529 with no supporting evidence.",
        hitl: true,
      },
      ironclad: {
        passed: true,
        confidence: 97.8,
        checks: [true, true, true, true],
        reasoning:
          "Ambiguity preserved as candidates; no ID committed. Read-back confirmation triggered to dock 12 before DB write.",
        hitl: true,
      },
    },
  },
];

export const QA_CHECK_LABELS = [
  "Hallucination & Zero-Guessing Check",
  "Active vs. Dropped Equipment Disambiguation",
  "Verbatim Evidence Quote Verified in Source",
  "Strict JSON Schema & Null-Safety Compliance",
];

/* ---------- Module 2 ---------- */

export interface DiscoveryPreset {
  id: string;
  label: string;
  transcript: string;
  errorReduction: number;
  questions: { q: string; risk: "High" | "Medium"; category: "API" | "Data Quality" | "Exception Flow" }[];
  asIs: { steps: string[]; errorRate: string; cycle: string };
  toBe: { steps: string[]; errorRate: string; cycle: string };
  prd: string;
}

export const DISCOVERY_PRESETS: DiscoveryPreset[] = [
  {
    id: "logistics",
    label: "Preset 1: Logistics Dispatch & Exception Handling",
    errorReduction: 87,
    transcript: `BA: Walk me through what happens when a carrier emails a delay.
OPS DIRECTOR (Anna): Honestly? Chaos. One of my 8 dispatchers reads it in Outlook, copies the load number into our Excel tracker, then logs into the TMS to update the ETA. If it's a trailer swap they have to call the carrier because half the time the email doesn't say which trailer.
BA: How many of those per day?
ANNA: 150, maybe 200 on Mondays. And the customer service team asks us for updates on Slack all day.
BA: Where do errors happen?
ANNA: Wrong trailer IDs mostly. Last month we sent a yard jockey to find a trailer that was broken down in Illinois. Oh and SAP invoicing pulls from the TMS so bad data ends up on invoices.`,
    questions: [
      { q: "When a carrier email references multiple load IDs, which takes precedence, and should one email fan out into multiple TMS updates?", risk: "High", category: "Exception Flow" },
      { q: "Does your TMS expose a write API for ETA and equipment fields, or will updates require RPA against the UI?", risk: "High", category: "API" },
      { q: "What is the source of truth for trailer IDs — carrier EDI 214, TMS, or the Excel tracker — when they disagree?", risk: "High", category: "Data Quality" },
      { q: "Should delays under a threshold (e.g. <2h) auto-commit, while larger delays require dispatcher approval?", risk: "Medium", category: "Exception Flow" },
      { q: "Are SAP invoice runs triggered on TMS status change, and do they need a hold when an audit is pending?", risk: "Medium", category: "API" },
    ],
    asIs: {
      steps: ["Dispatcher reads Outlook email", "Copies load # to Excel", "Manually updates TMS", "Phones carrier for missing trailer ID", "Answers Slack requests from CS"],
      errorRate: "6.8% data errors",
      cycle: "18 min / exception",
    },
    toBe: {
      steps: ["Inbox webhook triggers on carrier email", "Worker AI extracts strict JSON", "Judge AI audits vs. source", "Auto-commit to TMS + SAP sync", "CS notified in Slack automatically"],
      errorRate: "0.9% (judge-gated)",
      cycle: "42 sec / exception",
    },
    prd: `# PRD — Carrier Exception Automation

## Executive Summary
Automate ingestion of carrier delay and equipment-swap emails into the TMS using a dual-agent (Worker + Judge) pipeline, eliminating ~1,500 manual touches per week.

## Functional Requirements
- FR-1: Monitor the dispatch@ shared inbox via Microsoft Graph webhook.
- FR-2: Extract load_id, active_equipment_id, previous_equipment_id, new_eta with verbatim quotes.
- FR-3: Judge AI must approve before any TMS write.
- FR-4: Ambiguous or missing IDs route to an Ops Queue with read-back request.
- FR-5: Post status updates to #cs-updates in Slack.

## Acceptance Criteria
- GIVEN a carrier email with a trailer swap, WHEN processed, THEN the TMS shows the replacement trailer as active and the old one as previous.
- GIVEN an email with no equipment ID, WHEN processed, THEN equipment_id is null AND a lane query is issued.
- GIVEN a Judge confidence < 95%, WHEN evaluated, THEN no TMS write occurs.

## Data Schema
\`\`\`
CarrierException {
  load_id: string
  active_equipment_id: string | null
  previous_equipment_id: string | null
  verbatim_source_quote: string | null
  new_eta: ISO8601 | null
  fallback_protocol: string | null
}
\`\`\``,
  },
  {
    id: "field",
    label: "Preset 2: B2B Field Service & Inventory Sync",
    errorReduction: 78,
    transcript: `BA: How do technicians report parts used?
SERVICE MANAGER (Tomasz): WhatsApp voice notes, mostly. Sometimes a photo of a paper form. Our office lady types it into the CRM at the end of the day.
BA: And inventory?
TOMASZ: That's a separate Excel. We find out we're out of valves when a tech is standing at a client's house. Last quarter we lost two service contracts because of delays.
BA: How long until a client gets a quote or report?
TOMASZ: Two, three days. Sometimes a week.`,
    questions: [
      { q: "How should the system resolve informal part names (\"the Danfoss valve\") to exact SKUs when multiple variants exist?", risk: "High", category: "Data Quality" },
      { q: "Does the CRM support inbound webhooks, or is it CSV import only?", risk: "High", category: "API" },
      { q: "Who approves a quote before it is sent to the client when the total exceeds a threshold?", risk: "Medium", category: "Exception Flow" },
      { q: "Are van stock and warehouse stock tracked separately?", risk: "Medium", category: "Data Quality" },
    ],
    asIs: {
      steps: ["Tech records voice note", "Office types into CRM at EOD", "Excel stock updated weekly", "Quote drafted in Word", "Emailed to client days later"],
      errorRate: "11% missing parts",
      cycle: "2–7 days to quote",
    },
    toBe: {
      steps: ["WhatsApp note → Whisper transcript", "Entities + SKUs extracted", "Stock deducted live", "Quote auto-generated", "Client confirmation on WhatsApp"],
      errorRate: "2.4% (SKU-verified)",
      cycle: "< 5 min to quote",
    },
    prd: `# PRD — Field Ops Voice-to-Action

## Executive Summary
Convert technician voice notes into CRM job updates, inventory deductions and client quotes in under 5 minutes.

## Functional Requirements
- FR-1: Receive WhatsApp Business voice messages via webhook.
- FR-2: Transcribe and extract client, location, parts (SKU + qty), labor hours.
- FR-3: Deduct stock and trigger supplier restock below minimum level.
- FR-4: Generate itemized quote PDF and send for approval.

## Acceptance Criteria
- GIVEN a voice note naming 2 valves, WHEN processed, THEN stock for that SKU decreases by 2.
- GIVEN a part name matching multiple SKUs, WHEN processed, THEN the tech receives a clarifying WhatsApp question.

## Data Schema
\`\`\`
FieldJob { client_name, location, service_type, parts_used[{sku, qty}], labor_hours, billing_status }
\`\`\``,
  },
  {
    id: "finance",
    label: "Preset 3: Finance Back-Office Invoice & ERP Reconciliation",
    errorReduction: 91,
    transcript: `BA: What does month-end look like?
CFO (Marta): Three accountants spend a week matching supplier invoices to POs and goods receipts in SAP. PDFs come in by email in every format imaginable.
BA: Where are the mismatches?
MARTA: Partial deliveries, currency differences, and suppliers who put the PO number in the wrong field — or not at all.`,
    questions: [
      { q: "What tolerance (amount or %) qualifies as an acceptable three-way match variance?", risk: "High", category: "Exception Flow" },
      { q: "Is posting to SAP done via BAPI/OData, or only through a manual MIRO transaction?", risk: "High", category: "API" },
      { q: "How are FX rates sourced for EUR invoices against PLN purchase orders?", risk: "Medium", category: "Data Quality" },
      { q: "Should invoices without a PO number be matched by supplier + amount + date heuristics?", risk: "Medium", category: "Exception Flow" },
    ],
    asIs: {
      steps: ["PDF invoice arrives by email", "Accountant reads & keys data", "Manual PO lookup in SAP", "Excel variance check", "Manual posting (MIRO)"],
      errorRate: "4.2% posting errors",
      cycle: "5 working days close",
    },
    toBe: {
      steps: ["Inbox ingests PDF", "Worker AI extracts line items", "Judge AI verifies 3-way match", "Auto-post via SAP OData", "Exceptions queued with evidence"],
      errorRate: "0.4% (dual-audited)",
      cycle: "1 day close",
    },
    prd: `# PRD — Invoice Reconciliation Agent

## Executive Summary
Automate three-way matching of supplier invoices against POs and goods receipts, cutting month-end close from 5 days to 1.

## Functional Requirements
- FR-1: Parse PDF invoices into line items with verbatim evidence.
- FR-2: Match against SAP PO and GR data within configured tolerance.
- FR-3: Auto-post matched invoices; queue exceptions with reasons.

## Acceptance Criteria
- GIVEN an invoice within tolerance, WHEN matched, THEN it posts to SAP without human touch.
- GIVEN a missing PO number, WHEN processed, THEN the invoice is queued, never guessed.

## Data Schema
\`\`\`
Invoice { supplier_nip, invoice_no, po_number | null, currency, lines[{desc, qty, net, vat}] }
\`\`\``,
  },
];

/* ---------- Module 3 ---------- */

export interface VoicePreset {
  id: string;
  label: string;
  duration: number;
  transcript: string;
  payload: Record<string, unknown>;
  inventory: { sku: string; name: string; delta: number; stockAfter: number; min: number }[];
  quote: { client: string; ref: string; lines: { desc: string; qty: number; unit: number }[] };
}

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: "heatpump",
    label: "Voice Note 1: Heat Pump Service & Valve Replacement (Kraków)",
    duration: 25,
    transcript: `No hej, tu Paweł, eee... jestem u pana Nowaka na Ruczaju, ulica Kobierzyńska 98. Pompa ciepła, ta Viessmann, eee, rozprężny zawór padł, wymieniłem dwa — Danfoss, te 884 — i uzupełniłem czynnik, R32, jakieś półtora kilo. Robota to dwie i pół godziny. Klient zadowolony, możecie wysyłać fakturę.`,
    payload: {
      client_name: "Jan Nowak",
      location: "ul. Kobierzyńska 98, Kraków (Ruczaj)",
      service_type: "HEAT_PUMP_REPAIR",
      equipment: "Viessmann Vitocal heat pump",
      parts_used: [
        { sku: "SKU-884", name: "Danfoss Expansion Valve", qty: 2 },
        { sku: "SKU-R32-KG", name: "R32 Refrigerant (kg)", qty: 1.5 },
      ],
      labor_hours: 2.5,
      inventory_action: "DEDUCT",
      billing_status: "READY_TO_INVOICE",
    },
    inventory: [
      { sku: "SKU-884", name: "Danfoss Expansion Valve", delta: -2, stockAfter: 3, min: 4 },
      { sku: "SKU-R32-KG", name: "R32 Refrigerant (kg)", delta: -1.5, stockAfter: 18.5, min: 10 },
    ],
    quote: {
      client: "Jan Nowak — Kraków",
      ref: "WI/2026/10/1184",
      lines: [
        { desc: "Danfoss Expansion Valve (SKU-884)", qty: 2, unit: 385 },
        { desc: "R32 Refrigerant (kg)", qty: 1.5, unit: 140 },
        { desc: "Service labor (h)", qty: 2.5, unit: 180 },
      ],
    },
  },
  {
    id: "commercial",
    label: "Voice Note 2: Commercial HVAC Inspection & Urgent Parts Order",
    duration: 22,
    transcript: `Tu Marek z biurowca na Zabłociu. Przegląd centrali zrobiony, ale, eee, łożysko wentylatora w AHU-2 jest do wymiany pilnie, hałasuje. Zużyłem cztery filtry F7. Potrzebujemy łożyska SKF, takie 6205, dwie sztuki, na jutro rano. Godzina trzy roboty.`,
    payload: {
      client_name: "Zabłocie Office Park Sp. z o.o.",
      location: "ul. Zabłocie 23, Kraków",
      service_type: "COMMERCIAL_INSPECTION",
      parts_used: [{ sku: "SKU-F7-592", name: "F7 Bag Filter 592x592", qty: 4 }],
      parts_to_order: [{ sku: "SKU-SKF-6205", name: "SKF 6205 Bearing", qty: 2, priority: "URGENT_NEXT_MORNING" }],
      labor_hours: 3,
      inventory_action: "DEDUCT_AND_ORDER",
      billing_status: "FOLLOW_UP_VISIT_REQUIRED",
    },
    inventory: [
      { sku: "SKU-F7-592", name: "F7 Bag Filter 592x592", delta: -4, stockAfter: 6, min: 8 },
      { sku: "SKU-SKF-6205", name: "SKF 6205 Bearing", delta: 0, stockAfter: 0, min: 2 },
    ],
    quote: {
      client: "Zabłocie Office Park Sp. z o.o.",
      ref: "WI/2026/10/1185",
      lines: [
        { desc: "AHU inspection (h)", qty: 3, unit: 180 },
        { desc: "F7 Bag Filter 592x592", qty: 4, unit: 95 },
        { desc: "SKF 6205 Bearing (to be fitted)", qty: 2, unit: 120 },
      ],
    },
  },
  {
    id: "handover",
    label: "Voice Note 3: Post-Installation Handover & Invoice Trigger",
    duration: 18,
    transcript: `Kasia tu, montaż klimatyzacji u państwa Wiśniewskich w Wieliczce skończony. Dwie jednostki Daikin Perfera, protokół podpisany, klient przeszkolony z aplikacji. Wszystko gra, odpalajcie fakturę końcową.`,
    payload: {
      client_name: "Anna & Piotr Wiśniewscy",
      location: "Wieliczka",
      service_type: "INSTALLATION_HANDOVER",
      parts_used: [{ sku: "SKU-DK-FTXM35", name: "Daikin Perfera FTXM35", qty: 2 }],
      handover_protocol_signed: true,
      inventory_action: "CONFIRM_RESERVED",
      billing_status: "FINAL_INVOICE_TRIGGERED",
    },
    inventory: [{ sku: "SKU-DK-FTXM35", name: "Daikin Perfera FTXM35", delta: -2, stockAfter: 5, min: 2 }],
    quote: {
      client: "Anna & Piotr Wiśniewscy — Wieliczka",
      ref: "WI/2026/10/1186",
      lines: [
        { desc: "Daikin Perfera FTXM35 unit", qty: 2, unit: 4890 },
        { desc: "Installation & commissioning", qty: 1, unit: 2400 },
      ],
    },
  },
];

/* TryLume Hub: bilingual, human-readable demo content. */
export type HubLanguage = "pl" | "en";
export type HubProfile = "personal" | "accounting" | "logistics" | "service";
export type HubModule = "catalog" | "notes" | "checker" | "advisor" | "pricing";
export const HUB_PLANS = { free: { monthlyPricePLN: 0, monthlyAutomations: 5 }, starter: { monthlyPricePLN: 10 }, business: { monthlyPricePLN: null } } as const;
export const HUB_PROFILES: { id: HubProfile; emoji: string; pl: string; en: string; detail: Record<HubLanguage, string> }[] = [
  { id: "personal", emoji: "👤", pl: "Na co dzień", en: "Everyday life", detail: { pl: "Osobiste i freelance", en: "Personal & freelance" } },
  { id: "accounting", emoji: "🧾", pl: "Księgowość & Biuro", en: "Accounting & Office", detail: { pl: "Faktury i dokumenty", en: "Invoices & documents" } },
  { id: "logistics", emoji: "🚚", pl: "Logistyka & Spedycja", en: "Logistics & Freight", detail: { pl: "Zlecenia i przewoźnicy", en: "Orders & carriers" } },
  { id: "service", emoji: "🔧", pl: "Budowa & Serwis", en: "Construction & Service", detail: { pl: "Prace i materiały", en: "Jobs & materials" } },
];
export interface HubSample { note: string; document: string; fields: [string, string][]; output: string; outputTitle: string; checkFields: [string, string][]; explanation: string; error: string; question: string; problem: string; plan: string[]; }
export const HUB_SAMPLES: Record<HubProfile, Record<HubLanguage, HubSample>> = {
  personal: {
    pl: { note: "Jutro muszę wysłać projekt do Marty, odpisać jej, że będzie gotowy do 15:00. Jeszcze odebrać paczkę i kupić kawę. Projekt jest najważniejszy.", document: "Hej, potwierdzam projekt dla Marty. Wyślę jutro do 15:00. Cena jeszcze nieustalona, dogadamy ją po akceptacji zakresu. Pozdrawiam, Alex", fields: [["Priorytet", "Projekt dla Marty"], ["Termin", "Jutro, 15:00"], ["Pozostałe zadania", "Odebrać paczkę · kupić kawę"]], output: "Cześć Marto,\n\nprześlę Ci gotowy projekt jutro do godziny 15:00.\n\nPozdrawiam!\n\nLista zadań:\n☐ Dokończyć i wysłać projekt (priorytet)\n☐ Odebrać paczkę\n☐ Kupić kawę", outputTitle: "Wiadomość i lista zadań", checkFields: [["Odbiorca", "Marta"], ["Termin", "Jutro, 15:00"], ["Cena", "Nie podano"]], explanation: "Termin zgadza się z wiadomością. Cena nie została ustalona, więc pole zostaje puste — niczego nie zgadujemy.", error: "Zwykły odczyt wpisał cenę, której nie ma w wiadomości. Takiej wartości nie należy używać.", question: "Marto, czy możemy potwierdzić cenę projektu po uzgodnieniu zakresu?", problem: "Ciągle przepisuję notatki na listy zadań i odpisuję na podobne maile.", plan: ["Zbierz notatki w jednym miejscu", "Przygotuj listę zadań i wersję odpowiedzi", "Sprawdź treść przed wysłaniem"] },
    en: { note: "Tomorrow I need to send the project to Marta, reply that it will be ready by 15:00. Also collect a parcel and buy coffee. The project comes first.", document: "Hi, confirming the project for Marta. I'll send it tomorrow by 15:00. Price hasn't been agreed yet; we'll decide after approving the scope. Best, Alex", fields: [["Priority", "Project for Marta"], ["Due", "Tomorrow, 15:00"], ["Other tasks", "Collect parcel · buy coffee"]], output: "Hi Marta,\n\nI'll send the finished project tomorrow by 15:00.\n\nBest wishes!\n\nTo-do list:\n☐ Finish and send the project (priority)\n☐ Collect parcel\n☐ Buy coffee", outputTitle: "Reply & to-do list", checkFields: [["Recipient", "Marta"], ["Due", "Tomorrow, 15:00"], ["Price", "Not provided"]], explanation: "The deadline matches the message. The price hasn't been agreed, so we leave it blank rather than guessing.", error: "Ordinary reading filled in a price that isn't in the message. This value should not be used.", question: "Marta, can we confirm the project price after agreeing the scope?", problem: "I keep turning notes into task lists and replying to similar emails.", plan: ["Collect notes in one place", "Prepare a task list and a draft reply", "Review the text before sending"] }
  },
  accounting: {
    pl: { note: "Przypomnij klientce Annie o fakturze FV/10/2026. Kwota brutto 1230 zł, termin 25 października. Nadal brakuje potwierdzenia przelewu.", document: "Dzień dobry, faktura FV/10/2026 dla Anny: netto 1000 zł, VAT 23%, brutto 1200 zł. Płatność 25 października 2026. NIP dopiszę później. Pozdrawiam", fields: [["Klient", "Anna"], ["Kwota brutto", "1 230 zł"], ["Termin", "25 października"], ["Brakujący dokument", "Potwierdzenie przelewu"]], output: "Dzień dobry Pani Anno,\n\nprzypominam o fakturze FV/10/2026 na kwotę 1 230 zł brutto, z terminem płatności 25 października. Proszę również o przesłanie potwierdzenia przelewu.\n\nDziękuję i pozdrawiam.", outputTitle: "Przypomnienie o płatności", checkFields: [["Numer faktury", "FV/10/2026"], ["Netto", "1 000 zł"], ["VAT", "23%"], ["Brutto w wiadomości", "1 200 zł"], ["NIP", "Nie podano"]], explanation: "Wykryto rozbieżność: 1 000 zł netto + 23% VAT daje 1 230 zł, a wiadomość podaje 1 200 zł. Brakuje też NIP. Dokument wymaga sprawdzenia przez księgową.", error: "Zwykły odczyt przyjął 1 200 zł brutto bez sprawdzenia sumy i pominął brak NIP.", question: "Proszę o potwierdzenie kwoty brutto faktury FV/10/2026 oraz uzupełnienie NIP.", problem: "Przepisuję dane z faktur i szukam brakujących dokumentów w mailach.", plan: ["Zbierz faktury i maile", "Odczytaj kwoty, daty i numery", "Porównaj sumy i oznacz braki do sprawdzenia"] },
    en: { note: "Remind client Anna about invoice FV/10/2026. Gross amount PLN 1230, due October 25. Payment confirmation is still missing.", document: "Hello, invoice FV/10/2026 for Anna: net PLN 1000, VAT 23%, gross PLN 1200. Payment due October 25, 2026. I'll add the tax ID later. Regards", fields: [["Client", "Anna"], ["Gross amount", "PLN 1,230"], ["Due", "October 25"], ["Missing document", "Payment confirmation"]], output: "Dear Anna,\n\nA friendly reminder about invoice FV/10/2026 for PLN 1,230 gross, due October 25. Please also send the payment confirmation.\n\nThank you and best regards.", outputTitle: "Payment reminder", checkFields: [["Invoice number", "FV/10/2026"], ["Net", "PLN 1,000"], ["VAT", "23%"], ["Gross in message", "PLN 1,200"], ["Tax ID", "Not provided"]], explanation: "There is a mismatch: PLN 1,000 net + 23% VAT equals PLN 1,230, but the message states PLN 1,200. The tax ID is also missing. An accountant needs to review this document.", error: "Ordinary reading accepted PLN 1,200 gross without checking the total and missed the missing tax ID.", question: "Please confirm the gross amount for invoice FV/10/2026 and provide the tax ID.", problem: "I copy invoice details and search emails for missing documents.", plan: ["Collect invoices and emails", "Read amounts, dates and numbers", "Check totals and flag missing information"] }
  },
  logistics: {
    pl: { note: "Zlecenie P44-99281, naczepa TR-5541 uszkodzona pod Bloomington. Przeładowaliśmy 22 palety do JBHU-882190. Dostawa jutro o 14:00. Wyślij aktualizację klientowi.", document: "Hej, zlecenie P44-99281. TR-5541 ma awarię. Wszystkie 22 palety przenosimy do JBHU-882190, to teraz aktywna naczepa. Dostawa jutro 14:00. Mike", fields: [["Zlecenie", "P44-99281"], ["Aktywna naczepa", "JBHU-882190"], ["Ładunek", "22 palety"], ["Dostawa", "Jutro, 14:00"]], output: "Dzień dobry,\n\naktualizacja zlecenia P44-99281: z powodu awarii naczepy TR-5541 ładunek (22 palety) został przeniesiony do JBHU-882190. Nowy termin dostawy: jutro o 14:00.\n\nPrzepraszamy za utrudnienia.", outputTitle: "Aktualizacja dla klienta", checkFields: [["Numer zlecenia", "P44-99281"], ["Aktywna naczepa", "JBHU-882190"], ["Poprzednia naczepa", "TR-5541"], ["Liczba palet", "22"]], explanation: "Drugi odczyt porównał dane z wiadomością. JBHU-882190 jest aktywną naczepą; uszkodzona TR-5541 została prawidłowo oznaczona jako poprzednia.", error: "Zwykły odczyt uznał uszkodzoną TR-5541 za aktywną naczepę. Zatrzymaliśmy ten błąd.", question: "Proszę o potwierdzenie numeru aktywnej naczepy dla zlecenia P44-99281.", problem: "Ręcznie przepisuję maile kierowców i informuję klientów o opóźnieniach.", plan: ["Zbierz wiadomości przewoźników", "Rozpoznaj zlecenie i aktualną naczepę", "Sprawdź dane i przygotuj aktualizację dla klienta"] },
    en: { note: "Order P44-99281, trailer TR-5541 broke down near Bloomington. We moved 22 pallets into JBHU-882190. Delivery tomorrow at 14:00. Send the customer an update.", document: "Hey, load P44-99281. TR-5541 broke down. Moving all 22 pallets into JBHU-882190, now the active trailer. Delivery tomorrow 14:00. Mike", fields: [["Order", "P44-99281"], ["Active trailer", "JBHU-882190"], ["Cargo", "22 pallets"], ["Delivery", "Tomorrow, 14:00"]], output: "Hello,\n\nAn update on order P44-99281: after trailer TR-5541 broke down, the cargo (22 pallets) was moved to JBHU-882190. The new delivery time is tomorrow at 14:00.\n\nWe apologise for the inconvenience.", outputTitle: "Customer update", checkFields: [["Order number", "P44-99281"], ["Active trailer", "JBHU-882190"], ["Previous trailer", "TR-5541"], ["Pallets", "22"]], explanation: "A second reading compared the data with the message. JBHU-882190 is the active trailer; the broken TR-5541 is correctly marked as previous.", error: "Ordinary reading treated the broken TR-5541 as the active trailer. We stopped this error.", question: "Please confirm the active trailer number for load P44-99281.", problem: "I manually copy driver emails and update customers about delays.", plan: ["Collect carrier messages", "Identify the order and active trailer", "Check the data and prepare a customer update"] }
  },
  service: {
    pl: { note: "U pana Nowaka wymieniłem dwa zawory Danfoss i uzupełniłem 1,5 kg czynnika R32. Serwis pompy ciepła, 2,5 godziny pracy. Przygotuj raport dla klienta.", document: "Serwis u pana Nowaka: 2 zawory Danfoss, 1,5 kg R32, 2,5 godziny pracy. Ceny materiałów i stawka robocizny jeszcze do potwierdzenia.", fields: [["Klient", "Pan Nowak"], ["Wykonana praca", "Serwis pompy ciepła"], ["Materiały", "2 zawory Danfoss · 1,5 kg R32"], ["Czas pracy", "2,5 godziny"]], output: "RAPORT SERWISOWY\n\nKlient: Pan Nowak\nPraca: Serwis pompy ciepła\n\n• Wymieniono 2 zawory Danfoss.\n• Uzupełniono 1,5 kg czynnika R32.\n• Czas pracy: 2,5 godziny.\n\nWycena: do uzupełnienia po potwierdzeniu cen materiałów i stawki robocizny.", outputTitle: "Raport i lista materiałów", checkFields: [["Klient", "Pan Nowak"], ["Zawory", "2 sztuki"], ["Czynnik R32", "1,5 kg"], ["Czas pracy", "2,5 godziny"], ["Cena", "Do potwierdzenia"]], explanation: "Materiały i czas pracy zgadzają się z notatką. Ceny nie zostały podane — pole wyceny pozostaje puste do potwierdzenia.", error: "Zwykły odczyt dopisał cenę usługi mimo braku stawek w notatce. Wymaga to potwierdzenia.", question: "Proszę o podanie cen materiałów i stawki godzinowej do wyceny serwisu.", problem: "Po pracy przepisuję notatki serwisowe i tworzę raporty dla klientów.", plan: ["Nagraj lub zapisz notatkę po wizycie", "Uporządkuj prace i zużyte materiały", "Zatwierdź raport i uzupełnij ceny"] },
    en: { note: "At Mr Nowak's I replaced two Danfoss valves and added 1.5 kg of R32 refrigerant. Heat pump service, 2.5 hours of work. Prepare a customer report.", document: "Service for Mr Nowak: 2 Danfoss valves, 1.5 kg R32, 2.5 hours of work. Material prices and hourly rate still need confirmation.", fields: [["Client", "Mr Nowak"], ["Work completed", "Heat pump service"], ["Materials", "2 Danfoss valves · 1.5 kg R32"], ["Time", "2.5 hours"]], output: "SERVICE REPORT\n\nClient: Mr Nowak\nWork: Heat pump service\n\n• Replaced 2 Danfoss valves.\n• Added 1.5 kg of R32 refrigerant.\n• Time spent: 2.5 hours.\n\nQuote: pending material prices and hourly rate confirmation.", outputTitle: "Report & materials list", checkFields: [["Client", "Mr Nowak"], ["Valves", "2 units"], ["R32 refrigerant", "1.5 kg"], ["Time", "2.5 hours"], ["Price", "To be confirmed"]], explanation: "Materials and time match the note. No prices were provided, so the quote is left blank until confirmed.", error: "Ordinary reading added a service price although no rates were provided. This needs confirmation.", question: "Please provide the material prices and hourly rate for the service quote.", problem: "After work I retype service notes and prepare customer reports.", plan: ["Record or write a note after the visit", "Organise work and materials used", "Approve the report and confirm prices"] }
  }
};

/* TryLume Flow: single-screen voice/note-to-report demos (zinc/emerald utility). */
export type FlowDemoId = "spedycja" | "hvac" | "koszty";
export interface FlowRow { desc: string; qty: string; unit: string; note: string }
export interface FlowDemo {
  id: FlowDemoId;
  label: string;
  input: string;
  subject: string;
  category: string;
  rows: FlowRow[];
  tasks: string[];
}
export const FLOW_DEMOS: FlowDemo[] = [
  {
    id: "spedycja",
    label: "Demo: Spedycja",
    input: "Halo halo, tu Marek, jest 6:40, kawa mi się wylała… słuchaj, zlecenie P44-99281, ta naczepa TR-5541 padła pod Bloomington, kompletna awaria. Przeładowaliśmy wszystko, 22 palety, do JBHU-882190 — to teraz aktywna naczepa, zapamiętaj. Dostawa jutro o 14:00, klient niech się nie denerwuje. Aha, kierowca mówił coś o pogodzie, ale to nieważne. Wyślij klientowi aktualizację, dobra? No i paliwo poszło w górę, ale to na później.",
    subject: "Zlecenie P44-99281 — aktualizacja transportu",
    category: "Logistyka / Spedycja",
    rows: [
      { desc: "Zlecenie transportowe", qty: "1", unit: "P44-99281", note: "Status: w realizacji" },
      { desc: "Naczepa aktywna", qty: "1", unit: "JBHU-882190", note: "Po przeładunku" },
      { desc: "Naczepa uszkodzona", qty: "1", unit: "TR-5541", note: "Awaria pod Bloomington" },
      { desc: "Ładunek", qty: "22", unit: "palety", note: "Przeładowano w całości" },
      { desc: "Termin dostawy", qty: "1", unit: "jutro, 14:00", note: "Potwierdzić z klientem" },
    ],
    tasks: ["Wysłać klientowi aktualizację zlecenia P44-99281", "Potwierdzić termin dostawy na jutro, 14:00", "Zgłosić awarię naczepy TR-5541 do serwisu"],
  },
  {
    id: "hvac",
    label: "Demo: Serwis HVAC",
    input: "Dzień dobry, tu serwis, jesteśmy u państwa Wiśniewskich w Wieliczce. Pompa ciepła Daikin, model Perfera FTXM35 — wymieniliśmy dwie jednostki, bo stare szumiały jak traktor, haha. Montaż i uruchomienie zajęły cały dzień, jedna usługa kompletna. Jednostka po 4890 zł, montaż 2400 zł. Pan Piotr pytał o gwarancję — 5 lat, wpisać w protokół. A, i filtry trzeba będzie wyczyścić za pół roku, przypomnieć klientowi. Fakturę wystawić na WI/2026/10/1186.",
    subject: "Serwis HVAC — Wiśniewscy, Wieliczka",
    category: "Budowa / Serwis",
    rows: [
      { desc: "Jednostka Daikin Perfera FTXM35", qty: "2", unit: "4 890 zł", note: "Wymiana starych jednostek" },
      { desc: "Montaż i uruchomienie", qty: "1", unit: "2 400 zł", note: "Usługa kompletna, 1 dzień" },
      { desc: "Gwarancja", qty: "5", unit: "lat", note: "Wpisać do protokołu" },
      { desc: "Faktura", qty: "1", unit: "WI/2026/10/1186", note: "Do wystawienia" },
    ],
    tasks: ["Wystawić fakturę WI/2026/10/1186", "Uzupełnić protokół o 5-letnią gwarancję", "Zaplanować przypomnienie o czyszczeniu filtrów za 6 miesięcy"],
  },
  {
    id: "koszty",
    label: "Demo: Koszty",
    input: "Szybko, zanim zapomnę: faktura FV/10/2026 dla Anny, netto tysiąc złotych, VAT 23%, czyli brutto 1230 zł — nie 1200, jak ktoś wpisał w mailu, sprawdzić to. Termin płatności 25 października. Wciąż nie ma potwierdzenia przelewu, trzeci raz przypominam. NIP klientki też brakuje, dopisać później. I jeszcze ta sprawa z paliwem, ale to odłożę na jutro, dziś nie mam siły.",
    subject: "Faktura FV/10/2026 — rozliczenie kosztów",
    category: "Księgowość / Biuro",
    rows: [
      { desc: "Faktura FV/10/2026 — netto", qty: "1", unit: "1 000 zł", note: "Klientka: Anna" },
      { desc: "VAT", qty: "23", unit: "%", note: "Stawka podstawowa" },
      { desc: "Brutto", qty: "1", unit: "1 230 zł", note: "Skorygowano z błędnych 1 200 zł" },
      { desc: "Termin płatności", qty: "1", unit: "25 października", note: "Brak potwierdzenia przelewu" },
      { desc: "NIP klientki", qty: "—", unit: "brak", note: "Uzupełnić przed wysyłką" },
    ],
    tasks: ["Wysłać trzecie przypomnienie o potwierdzenie przelewu", "Uzupełnić NIP klientki w dokumencie", "Zweryfikować kwotę brutto przed wysyłką (1 230 zł)"],
  },
];
