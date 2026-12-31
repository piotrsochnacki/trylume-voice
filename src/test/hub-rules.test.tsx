import { describe, expect, it } from "vitest";
import { FLOW_DEMOS } from "@/data/mockScenarios";
import { organiseHubNote } from "@/services/aiPipelineService";

describe("TryLume Flow demos", () => {
  it("provides the three header demos: Spedycja, Serwis HVAC, Koszty", () => {
    expect(FLOW_DEMOS.map(d => d.label)).toEqual(["Demo: Spedycja", "Demo: Serwis HVAC", "Demo: Koszty"]);
  });
  it("keeps replacement and previous trailer IDs distinct in the Spedycja demo", () => {
    const demo = FLOW_DEMOS.find(d => d.id === "spedycja")!;
    expect(demo.rows.find(r => r.desc === "Naczepa aktywna")?.unit).toBe("JBHU-882190");
    expect(demo.rows.find(r => r.desc === "Naczepa uszkodzona")?.unit).toBe("TR-5541");
  });
  it("corrects the gross amount to 1 230 zł in the Koszty demo", () => {
    const demo = FLOW_DEMOS.find(d => d.id === "koszty")!;
    expect(demo.rows.find(r => r.desc === "Brutto")?.unit).toBe("1 230 zł");
  });
  it("every demo has structured rows and key tasks", () => {
    for (const demo of FLOW_DEMOS) {
      expect(demo.rows.length).toBeGreaterThanOrEqual(4);
      expect(demo.tasks.length).toBeGreaterThanOrEqual(3);
      expect(demo.input.length).toBeGreaterThan(100);
    }
  });
});
describe("Safe source handling", () => {
  it("uses custom input rather than unrelated sample results", async () => {
    const result = await organiseHubNote("personal", "en", "Call Alex. Buy tea.");
    expect(result.fields).toEqual([["Note 1", "Call Alex."], ["Note 2", "Buy tea."]]);
    expect(result.output).not.toContain("Marta");
  });
});
