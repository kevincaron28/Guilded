import { describe, expect, it } from "vitest";
import { dungeonRunSchema } from "../src/services/dungeon-rules.js";
import { medianMeter, meterColumns } from "../src/services/dungeon-import.js";
import { meterLine, shortAmount } from "../src/services/dungeon-card.js";

// 9.6.11: per-player numbers from the game's damage meter (stage 1 of per-role dungeon scoring): accepted when well formed,
// dropped (never a refusal) when not, the median of every reporter's copy, and one role-fitting number on the run card.
const base = { id: "QG-1", protocolVersion: 1, state: "COMPLETED", instanceId: 36, name: "The Deadmines", difficultyId: 1 };
const meter = { damage: 60000, healing: 0, taken: 9000, interrupts: 3, dispels: 0 };

describe("dungeon meter numbers", () => {
  it("are accepted on a run and a malformed value is dropped, not refused", () => {
    const ok = dungeonRunSchema.parse({ ...base, meterSec: 600, players: [{ character: "Kev", meter }] });
    expect(ok.meterSec).toBe(600);
    expect(ok.players[0]!.meter).toEqual(meter);
    const bad = dungeonRunSchema.parse({ ...base, meterSec: -5, players: [{ character: "Kev", meter: { damage: -1 } }] });
    expect(bad.meterSec).toBeUndefined();
    expect(bad.players[0]!.meter).toBeUndefined();
    expect(dungeonRunSchema.parse({ ...base, players: [{ character: "Kev" }] }).players[0]!.meter).toBeUndefined();
  });

  it("take the median of the reporters' copies and map to the stored columns", () => {
    const reports = [1000, 1200, 50000].map(damage => ({ players: [{ character: "Kev", meter: { ...meter, damage } }, { character: "Bob" }] }));
    expect(medianMeter(reports, "kev")!.damage).toBe(1200);
    expect(medianMeter(reports, "Bob")).toBeUndefined();
    expect(meterColumns({ meter })).toEqual({ meterDamage: 60000, meterHealing: 0, meterTaken: 9000, meterInterrupts: 3, meterDispels: 0 });
    expect(meterColumns({})).toEqual({});
  });

  it("show the number that fits the role on the run card", () => {
    expect(meterLine({ meter }, 600, "DPS", "en")).toBe("100 DPS");
    expect(meterLine({ meter }, 600, "TANK", "en")).toBe("9.0k taken");
    expect(meterLine({ meter: { ...meter, healing: 120000 } }, 600, "HEALER", "fr")).toBe("200 soins/s");
    expect(meterLine({ meter }, undefined, "DPS", "en")).toBeUndefined();
    expect(meterLine({}, 600, "DPS", "en")).toBeUndefined();
    expect([shortAmount(840), shortAmount(1234), shortAmount(45_600), shortAmount(1_260_000)]).toEqual(["840", "1.2k", "46k", "1.3M"]);
  });
});
