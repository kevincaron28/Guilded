import { describe, expect, it } from "vitest";
import { localSample, sampleStandingsBody } from "./sample";

describe("the sample guild in French", () => {
  it("names its raid teams in French, and leaves English alone", () => {
    const fr = JSON.stringify(localSample(sampleStandingsBody, "fr"));
    expect(fr).toContain("\"Jeudi\"");
    expect(fr).toContain("\"Dimanche\"");
    expect(fr).not.toContain("\"Thursday\"");
    expect(localSample(sampleStandingsBody, "en")).toBe(sampleStandingsBody);
  });
});
