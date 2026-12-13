import { describe, expect, it } from "vitest";
import { characterName } from "../src/services/character-display.js";

describe("characterName", () => {
  it("shows the full Forever name of the same character", () => {
    expect(characterName({ name: "El", displayName: "El Pirata" })).toBe("El Pirata");
    expect(characterName({ name: "El Pirata", displayName: "El Pirata" })).toBe("El Pirata");
    expect(characterName({ name: "Thrall", displayName: null })).toBe("Thrall");
  });

  // 13 Dec 2026: El Daron was stored with the display name "El Pirata" (his main), so the sign-up picker listed El Pirata twice.
  it("ignores a display name that names another character", () => {
    expect(characterName({ name: "El Daron", displayName: "El Pirata" })).toBe("El Daron");
  });
});
