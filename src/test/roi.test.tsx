import { describe, it, expect } from "vitest";
import { computeRoi } from "@/services/aiPipelineService";

describe("ROI calculator", () => {
  it("defaults (8 people, 11 h, 120 PLN) save ~305 hours per month", () => {
    expect(Math.round(computeRoi(8, 11, 120, "PLN").monthlyHoursSaved)).toBe(305);
  });
  it("payback is implementation cost divided by monthly savings", () => {
    const r = computeRoi(8, 11, 120, "PLN");
    expect(r.paybackMonths).toBeCloseTo(45000 / r.monthlySavings, 5);
  });
});
