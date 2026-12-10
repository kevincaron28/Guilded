import { describe, expect, it } from "vitest";
import { BOUNTY_BONUS, bountiesFor, bountyDay, dayKey, parseBountyDay, trackBounties, type BountyFacts } from "./bounties";
import { grantRun, newAccount, parseAccount } from "./account";

const none: BountyFacts = { kills: 0, elites: 0, won: false, twist: false, shrines: 0, feats: 0, big: false, heat: 0 };

describe("daily bounties", () => {
  it("gives three different bounties a day, the same for everyone on that date", () => {
    const a = bountiesFor("2026-12-10", 10), b = bountiesFor("2026-12-10", 10);
    expect(a).toEqual(b);
    expect(new Set(a.map((x) => x.kind)).size).toBe(3);
    const days = new Set(Array.from({ length: 20 }, (_, i) => bountiesFor(`2026-12-${String(i + 1).padStart(2, "0")}`, 10).map((x) => x.kind).join()));
    expect(days.size).toBeGreaterThan(5);
  });
  it("never asks for Heat before Heat opens", () => {
    for (let i = 1; i <= 28; i++) expect(bountiesFor(`2027-02-${String(i).padStart(2, "0")}`, 1).some((b) => b.kind === "heat")).toBe(false);
  });
  it("counts runs, pays once when done and adds the bonus for all three", () => {
    const day = "2026-12-10";
    let state = bountyDay(undefined, day, 10);
    const big: BountyFacts = { kills: 999, elites: 99, won: true, twist: true, shrines: 9, feats: 9, big: true, heat: 3 };
    let paid = 0, bonus = 0;
    for (let i = 0; i < 4; i++) { const r = trackBounties(state, day, 10, big); paid += r.paid.length; bonus += r.bonus; state = r.state; }
    expect(paid).toBe(3);
    expect(bonus).toBe(BOUNTY_BONUS);
    const again = trackBounties(state, day, 10, big);
    expect(again.paid).toHaveLength(0);
    expect(again.bonus).toBe(0);
  });
  it("starts fresh on a new day and keeps a day's list when renown rises", () => {
    const s = trackBounties(undefined, "2026-12-10", 1, { ...none, kills: 10 }).state;
    expect(trackBounties(s, "2026-12-10", 30, none).state.list).toEqual(s.list);
    expect(trackBounties(s, "2026-12-11", 1, none).state.day).toBe("2026-12-11");
  });
  it("survives a save round trip and refuses junk", () => {
    const a = newAccount();
    grantRun(a, { kills: 120, elites: 2 }, { id: "brightvale-4", level: 5, kind: "hunt" }, true, 0, "2026-12-10");
    expect(parseAccount(JSON.stringify(a)).bounty).toEqual(a.bounty);
    expect(parseBountyDay({ day: "x", list: [], got: [], paid: [] })).toBeUndefined();
    expect(parseAccount(JSON.stringify({ ...a, bounty: { day: "2026-12-10", list: [{ kind: "nope", need: 1, embers: 5 }], got: [], paid: [] } })).bounty).toBeUndefined();
  });
  it("pays the bounty embers on top of the run's", () => {
    const a = newAccount(), day = "2026-12-10";
    const list = bountiesFor(day, 1);
    const gain = grantRun(a, { kills: 2000, elites: 50, mods: { twist: "fog" }, shrines: Array.from({ length: 5 }, () => ({ got: true })), feats: [{ level: 3 }, { level: 3 }] }, { id: "brightvale-9", level: 10, kind: "dungeon" }, true, 0, day);
    const want = list.filter((b) => b.kind !== "heat" && (b.kind !== "wins" && b.kind !== "twist" || b.need === 1)).reduce((n, b) => n + b.embers, 0);
    expect(gain.bounties.reduce((n, b) => n + b.embers, 0)).toBe(want);
    expect(a.embers).toBe(gain.embers + want + gain.bountyBonus);
  });
  it("uses the local date", () => { expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05"); });
});
