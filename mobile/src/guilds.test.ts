import { describe, expect, it } from "vitest";
import { MAX_PARKED, guildLabel, parkSession, takeSession } from "./guilds";

const s = (id: string, origin = "https://guilded.kcaron.top", name: string | null = `Guild ${id}`) => ({ guildDiscordId: id, apiOrigin: origin, guildName: name, companionCredential: `c-${id}` });

describe("two guild servers on one phone", () => {
  it("parks the current server first, replacing an older copy of it", () => {
    const parked = parkSession([s("2"), s("1")], { ...s("1"), companionCredential: "renewed" });
    expect(parked.map((x) => x.guildDiscordId)).toEqual(["1", "2"]);
    expect(parked[0]!.companionCredential).toBe("renewed");
    expect(parkSession([s("2")], null)).toEqual([s("2")]);
  });
  it("keeps the same server id on another bot apart", () => {
    expect(parkSession([s("1", "https://other.example")], s("1")).length).toBe(2);
  });
  it("keeps a few servers at most", () => {
    let list: ReturnType<typeof s>[] = [];
    for (let i = 0; i < MAX_PARKED + 3; i++) list = parkSession(list, s(String(i)));
    expect(list.length).toBe(MAX_PARKED);
    expect(list[0]!.guildDiscordId).toBe(String(MAX_PARKED + 2));
  });
  it("takes one server out to switch to it", () => {
    const { chosen, rest } = takeSession([s("1"), s("2")], "2");
    expect(chosen?.guildDiscordId).toBe("2");
    expect(rest.map((x) => x.guildDiscordId)).toEqual(["1"]);
    expect(takeSession([s("1")], "9")).toEqual({ chosen: null, rest: [s("1")] });
  });
  it("names a server without a saved name by the end of its id", () => {
    expect(guildLabel(s("123456789", undefined, null))).toBe("#6789");
    expect(guildLabel(s("1"))).toBe("Guild 1");
  });
});
