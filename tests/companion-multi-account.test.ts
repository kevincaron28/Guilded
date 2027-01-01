import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createProfileEngine, planProfiles } from "../companion/profile-engine.mjs";
import { accountFiles, accountLabel, accountName, accountRows, answerAccount, chooseAccount, MAX_ACCOUNTS, newAccounts, switchAccount } from "../companion/wow-accounts.mjs";

// docs/plans/MULTI_ACCOUNT.md: sync every WoW account folder found. A further one is found by
// itself but syncs only after the member presses Add.
const require = createRequire(import.meta.url);
const detect = require("../companion-app/detect-wow.cjs");

const install = "D:/Games/World of Warcraft/_forever_/WTF/Account";
const file = (account: string) => `${install}/${account}/SavedVariables/Guilded.lua`;
const wow1 = file("WOW1"), wow2 = file("WOW2"), wow3 = file("WOW3");
const entry = (path: string, more = {}) => ({ path, exists: true, hasDatabase: true, ...more });
const guild = { uploadUrl: "https://bot.example/api/v1/companion/upload", guildDiscordId: "g", companionCredential: "c", wowGuildId: "w", watchFile: wow1 };

describe("which accounts sync", () => {
  it("a single-account setup is exactly as before", () => {
    expect(accountFiles({ watchFile: wow1 })).toEqual([wow1]);
    const plans = planProfiles(guild);
    expect(plans.map((p) => [p.id, p.config.watchFile, p.enabled])).toEqual([["default", wow1, true]]);
    expect(plans[0]).toMatchObject({ account: "WOW1" });
  });

  it("each account the member said yes to runs as its own engine; only the first writes the shared standings", () => {
    const plans = planProfiles({ ...guild, watchFiles: [wow2] });
    expect(plans.map((p) => [p.id, p.config.watchFile, p.enabled, p.writesStandings])).toEqual([["default", wow1, true, true], ["default~2", wow2, true, false]]);
    expect(plans[1]).toMatchObject({ accountOf: "default", account: "WOW2", name: "default", error: null });
    expect(plans[1]!.config.poeEnabled).toBe(false);
  });

  it("drops repeats, accounts of another install, and stops at the limit", () => {
    expect(accountFiles({ watchFile: wow1, watchFiles: [wow2, wow2.toUpperCase(), "C:/Other/WTF/Account/X/SavedVariables/Guilded.lua"] })).toEqual([wow1, wow2]);
    const many = Array.from({ length: 12 }, (_, index) => file(`WOW${index + 2}`));
    expect(accountFiles({ watchFile: wow1, watchFiles: many })).toHaveLength(MAX_ACCOUNTS);
    expect(accountName(wow2)).toBe("WOW2");
  });

  it("a paused connection pauses all its accounts", () => {
    const plans = planProfiles({ ...guild, activeProfile: "a", profiles: { b: { ...guild, watchFile: file("B1"), watchFiles: [file("B2")], syncEnabled: false } } });
    expect(plans.filter((p) => p.id.startsWith("b")).map((p) => p.enabled)).toEqual([false, false]);
  });
});

describe("which accounts are new", () => {
  it("finds another account of the same install that holds Guilded's data", () => {
    const entries = [entry(wow1), entry(wow2), entry(wow3, { hasDatabase: false }), entry(file("WOW4"), { exists: false }), entry("C:/Other/WTF/Account/X/SavedVariables/Guilded.lua")];
    expect(newAccounts({ watchFile: wow1 }, entries)).toEqual([{ path: wow2, account: "WOW2" }]);
    expect(newAccounts({ watchFile: wow1, wowEnabled: false }, entries)).toEqual([]);
    expect(newAccounts({}, entries)).toEqual([]);
  });

  it("yes adds it; no is remembered and never offered again", () => {
    const yes = answerAccount({ watchFile: wow1 }, wow2, true);
    expect(yes["watchFiles"]).toEqual([wow2]);
    expect(newAccounts(yes, [entry(wow1), entry(wow2)])).toEqual([]);
    const no = answerAccount({ watchFile: wow1 }, wow2, false);
    expect(no["accountsDeclined"]).toEqual([wow2]);
    expect(no["watchFiles"]).toBeUndefined();
    expect(newAccounts(no, [entry(wow1), entry(wow2)])).toEqual([]);
    // Answering about the first account again changes nothing.
    expect(answerAccount({ watchFile: wow1 }, wow1, false)).toEqual({ watchFile: wow1 });
  });
});

describe("Add and Not mine", () => {
  const entries = [entry(wow1), entry(wow2), entry(wow3)];
  it("a found account syncs only after Add, and one answer is about one account", () => {
    const start = { watchFile: wow1 };
    expect(accountFiles(start)).toEqual([wow1]);
    const added = chooseAccount(start, wow2, true, entries);
    expect(accountFiles(added)).toEqual([wow1, wow2]);
    expect(newAccounts(added, entries).map((a) => a.account)).toEqual(["WOW3"]);
    // A second click on the same button changes nothing: it never answers for the next account.
    expect(accountFiles(chooseAccount(added, wow2, true, entries))).toEqual([wow1, wow2]);
  });

  it("Not mine is remembered, and can be changed in the list", () => {
    const no = chooseAccount({ watchFile: wow1 }, wow2, false, entries);
    expect(accountFiles(no)).toEqual([wow1]);
    expect(newAccounts(no, entries).map((a) => a.account)).toEqual(["WOW3"]);
    expect(accountFiles(chooseAccount(no, wow2, true, entries))).toEqual([wow1, wow2]);
  });

  it("refuses a file the companion did not find", () => {
    const start = { watchFile: wow1 };
    expect(chooseAccount(start, file("WOW9"), true, entries)).toBe(start);
    expect(chooseAccount(start, "C:/Other/WTF/Account/X/SavedVariables/Guilded.lua", true, entries)).toBe(start);
  });

  it("the list offers it, and says it is not synced", () => {
    const rows = accountRows({ watchFile: wow1 }, [], [entry(wow1), entry(wow2, { characters: ["Guldal Foecrusher"] })]);
    expect(rows.map((row) => [accountLabel(row), row.on, row.offered])).toEqual([["WOW1", true, false], ["Guldal Foecrusher", false, true]]);
  });
});

describe("the engine runs every account", () => {
  it("starts one engine per account, shows each, and Sync now uploads them all", async () => {
    const started: string[] = [], uploaded: string[] = [];
    const factory = (p: { watchFile: string }) => ({
      start: async () => { started.push(p.watchFile); return true; }, stop: async () => {},
      state: () => ({ running: true, lastUpload: null, syncPhase: "synced" }), uploadNow: () => uploaded.push(p.watchFile), refreshStandings: async () => {}
    });
    const manager = createProfileEngine({ ...guild, watchFiles: [wow2] }, {}, factory as never);
    await manager.start();
    expect(started.sort()).toEqual([wow1, wow2]);
    const state = manager.state();
    expect(state.accounts.map((a: { account: string, running: boolean }) => [a.account, a.running])).toEqual([["WOW1", true], ["WOW2", true]]);
    // The connection list still shows one connection.
    expect(state.profiles.map((p: { id: string }) => p.id)).toEqual(["default"]);
    manager.uploadNow();
    expect(uploaded.sort()).toEqual([wow1, wow2]);
    await manager.stop();
  });
});

describe("first setup and Repair never guess between several accounts", () => {
  const dirs: string[] = [];
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  it("ask which one is the member's; the others are offered after", () => {
    const root = mkdtempSync(join(tmpdir(), "qg-multi-")); dirs.push(root);
    for (const name of ["WOW1", "WOW2"]) {
      const folder = join(root, "World of Warcraft", "_forever_", "WTF", "Account", name, "SavedVariables");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = {}\n");
    }
    const accounts = detect.accountsUnder(join(root, "World of Warcraft"));
    expect(detect.pickSavedVariables(accounts.filter((a: { exists: boolean }) => a.exists))).toBeNull();
    // One clearly newer than the other is no reason to guess: it may be the other person's.
    utimesSync(accounts[1].path, 1000, 1000);
    const again = detect.accountsUnder(join(root, "World of Warcraft"));
    expect(detect.pickOwnAccount(again)).toBeNull();
    expect(detect.accountsToChoose(again).map((a: { account: string }) => a.account).sort()).toEqual(["WOW1", "WOW2"]);
    // An install that moved: the account watched so far is found again by its name.
    expect(detect.pickOwnAccount(again, join("X:", "WTF", "Account", "WOW2", "SavedVariables", "Guilded.lua")).account).toBe("WOW2");
    const first = again[0];
    const others = newAccounts({ watchFile: first.path }, accounts);
    expect(others).toHaveLength(1);
    expect(others[0]!.account).not.toBe(first.account);
  });

  it("a single account needs no question; a played one without Guilded data counts, an empty folder does not", () => {
    const root = mkdtempSync(join(tmpdir(), "qg-single-")); dirs.push(root);
    const account = (name: string) => join(root, "_forever_", "WTF", "Account", name);
    mkdirSync(join(account("WOW1"), "SavedVariables"), { recursive: true });
    writeFileSync(join(account("WOW1"), "SavedVariables", "Guilded.lua"), "GuildedDB = {}\n");
    mkdirSync(account("EMPTY"), { recursive: true });
    expect(detect.pickOwnAccount(detect.accountsUnder(root)).account).toBe("WOW1");
    mkdirSync(join(account("WOW2"), "91", "Guldal-Foecrusher"), { recursive: true });
    expect(detect.pickOwnAccount(detect.accountsUnder(root))).toBeNull();
    // Nothing found, or one fresh account: as before.
    expect(detect.pickOwnAccount([])).toBeNull();
    expect(detect.pickOwnAccount([{ path: join(account("EMPTY"), "SavedVariables", "Guilded.lua"), account: "EMPTY", game: "_forever_", exists: false, modifiedMs: 0, hasDatabase: false }]).account).toBe("EMPTY");
  });

  it("the main process offers accounts, answers only about files it found, and packages the module", () => {
    const main = readFileSync("companion-app/main.cjs", "utf8");
    expect(main).toContain("otherAccount: otherAccount()");
    expect(main).toContain("engineModules.chooseAccount(config, file, on, foundAccounts)");
    expect(main).toContain("pick: (entries) => pickOwnAccount(entries, config.watchFile)");
    const security = readFileSync("companion-app/ipc-security.cjs", "utf8");
    expect(security).toContain('"set-account"');
    expect(readFileSync("companion-app/package.json", "utf8")).toContain('"wow-accounts.mjs"');
    // The window says it through the status model's needs-you line, with Add and Not mine.
    expect(readFileSync("companion/main-status.mjs", "utf8")).toContain('"new-wow-account"');
  });
});

describe("per-account status and switches (step 2)", () => {
  const two = { watchFile: wow1, watchFiles: [wow2] };

  it("switches a further account off and on; never the first, never an unknown file", () => {
    const off = switchAccount(two, wow2, false);
    expect(accountFiles(off)).toEqual([wow1]);
    expect(off["accountsDeclined"]).toEqual([wow2]);
    expect(newAccounts(off, [entry(wow1), entry(wow2)])).toEqual([]);
    expect(accountFiles(switchAccount(off, wow2, true))).toEqual([wow1, wow2]);
    expect(switchAccount(two, wow1, false)).toBe(two);
    expect(switchAccount(two, wow3, true)).toBe(two);
    expect(switchAccount(two, "C:/Other/WTF/Account/X/SavedVariables/Guilded.lua", true)).toBe(two);
  });

  it("one line per account with what it is doing; the first account leads", () => {
    const rows = accountRows({ ...two, accountsDeclined: [wow3] }, [
      { file: wow1, running: true, lastUpload: { at: "2026-11-07T17:00:00Z" } },
      { file: wow2, running: true, lastUpload: null }
    ]);
    expect(rows.map((row) => [row.account, row.on, row.first])).toEqual([["WOW1", true, true], ["WOW2", true, false], ["WOW3", false, false]]);
    expect(rows[0]!.text).toEqual(["{0}: synced {1}", "WOW1", { ago: "2026-11-07T17:00:00Z" }]);
    expect(rows[1]!.text[0]).toBe("{0}: waiting for WoW to save Guilded's data. Log in on that account and type /reload once.");
    expect(accountRows({ ...two, wowEnabled: false })).toEqual([]);
    expect(accountRows(two, [{ file: wow2, error: "Missing folder" }])[1]!.text).toEqual(["{0}: {1}", "WOW2", "Missing folder"]);
  });

  it("keeps every account in its place when one is switched off or added", () => {
    const found = [entry(wow1), entry(wow2), entry(wow3)];
    const order = (config: object) => accountRows(config, [], found).map((row) => row.account);
    expect(order(two)).toEqual(["WOW1", "WOW2", "WOW3"]);
    expect(order(switchAccount(two, wow2, false))).toEqual(["WOW1", "WOW2", "WOW3"]);
    expect(order(answerAccount(two, wow3, true))).toEqual(["WOW1", "WOW2", "WOW3"]);
  });

  it("says why another account cannot be added at the limit, switched off or new", () => {
    const files = Array.from({ length: MAX_ACCOUNTS + 2 }, (_, index) => file(`WOW${index + 1}`));
    const full = { ...guild, watchFile: files[0], watchFiles: files.slice(1, MAX_ACCOUNTS), accountsDeclined: [files.at(-1)!] };
    const rows = accountRows(full, [], files.map((path) => entry(path)));
    expect(rows).toHaveLength(MAX_ACCOUNTS + 2);
    for (const row of rows.slice(-2)) {
      expect(row).toMatchObject({ on: false, offered: false, waiting: true });
      expect(row.text).toEqual(["{0}: not synced. At most {1} accounts sync here; untick one first.", row.account, MAX_ACCOUNTS]);
    }
  });

  it("names accounts by their characters, and lists one that has no Guilded data yet", () => {
    const rows = accountRows({ watchFile: wow1 }, [], [
      entry(wow1, { characters: ["Lebowski Banker", "Lebowski Haze"] }),
      entry(wow2, { exists: false, hasDatabase: false, characters: ["Guldal Foecrusher"] }),
      entry(wow3, { exists: false, hasDatabase: false, characters: [] })
    ]);
    expect(rows.map((row) => [accountLabel(row), row.on, row.waiting])).toEqual([["Lebowski Banker +1", true, false], ["Guldal Foecrusher", false, true]]);
    expect(rows[1]!.text[0]).toContain("no Guilded data yet");
    expect(accountLabel({ account: "WOW9", characters: [] })).toBe("WOW9");
  });

  it("reads an account's characters from its folders, last played first", () => {
    const root = mkdtempSync(join(tmpdir(), "qg-chars-"));
    try {
      const old = join(root, "91", "Lebowski-Haze"), recent = join(root, "91", "Lebowski-Banker");
      for (const dir of [old, recent, join(root, "SavedVariables")]) mkdirSync(dir, { recursive: true });
      utimesSync(old, 1000, 1000);
      expect(detect.charactersIn(root, "_forever_")).toEqual(["Lebowski Banker", "Lebowski Haze"]);
      expect(detect.charactersIn(join(root, "missing"), "_forever_")).toEqual([]);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});
