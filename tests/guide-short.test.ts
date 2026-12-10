import { describe, expect, it } from "vitest";
import { gettingStartedPost } from "../src/services/bot-messages.js";

// The guide is meant to be read in under a minute: three steps, what to try, and where to get help.
describe("getting started guide", () => {
  for (const lang of ["en", "fr"] as const) {
    it(`stays short and lists the essential commands (${lang})`, () => {
      const text = gettingStartedPost(lang).data.description!;
      expect(text.length).toBeLessThan(900);
      for (const command of ["/help", "/report bug"]) expect(text).toContain(command);
      // linking is a DM of the full name since 9.4.1, not a pasted line
      expect(text).not.toMatch(/paste the line|colle la ligne/i);
      // retired features must not come back
      expect(text).not.toMatch(/\/organize poll|\/character guild|Classic|raid tools/i);
    });
  }
});
