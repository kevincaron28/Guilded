import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createProfileEngine, planProfiles } from "../companion/profile-engine.mjs";
import { accountFiles, accountLabel, accountName, accountRows, addFoundAccounts, announcedAccount, answerAccount, MAX_ACCOUNTS, newAccounts, settleAccount, switchAccount } from "../companion/wow-accounts.mjs";

// docs/plans/MULTI_ACCOUNT.md: sync every WoW account folder found. Since 1 January 2027 a further one
// is added by itself and said once, with a Not mine button.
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

  it("yes adds it; no is remembered and never added by itself", () => {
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

describe("adding by itself", () => {
  it("adds every new account, announces each once, and OK keeps it", () => {
    const { config, added } = addFoundAccounts({ watchFile: wow1 }, [entry(wow1), entry(wow2), entry(wow3)]);
    expect(added.map((a) => a.account)).toEqual(["WOW2", "WOW3"]);
    expect(accountFiles(config)).toEqual([wow1, wow2, wow3]);
    expect(announcedAccount(config)).toEqual({ path: wow2, account: "WOW2" });
    const ok = settleAccount(config, wow2, true);
    expect(announcedAccount(ok)?.account).toBe("WOW3");
    expect(accountFiles(ok)).toEqual([wow1, wow2, wow3]);
    // A second look adds nothing and changes nothing.
    expect(addFoundAccounts(ok, [entry(wow1), entry(wow2), entry(wow3)])).toEqual({ config: ok, added: [] });
  });

  it("Not mine stops it for good; an earlier no is respected", () => {
    const entries = [entry(wow1), entry(wow2)];
    const no = settleAccount(addFoundAccounts({ watchFile: wow1 }, entries).config, wow2, false);
    expect(accountFiles(no)).toEqual([wow1]);
    expect(announcedAccount(no)).toBeNull();
    expect(addFoundAccounts(no, entries).added).toEqual([]);
    expect(addFoundAccounts({ watchFile: wow1, accountsDeclined: [wow2] }, entries).added).toEqual([]);
  });

  it("stops at the limit, and never announces an account that no longer syncs", () => {
    const many = Array.from({ length: 12 }, (_, index) => entry(file(`WOW${index + 1}`)));
    expect(accountFiles(addFoundAccounts({ watchFile: wow1 }, many).config)).toHaveLength(MAX_ACCOUNTS);
    expect(addFoundAccounts({ watchFile: wow1 }, many).added).toHaveLength(MAX_ACCOUNTS - 1);
    expect(announcedAccount({ watchFile: wow1, accountsNew: [wow2] })).toBeNull();
    expect(announcedAccount({ watchFile: wow1, watchFiles: [wow2], accountsNew: [wow2], wowEnabled: false })).toBeNull();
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

describe("setup and Repair no longer stop at several accounts", () => {
  const dirs: string[] = [];
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  it("start with the newest account; the others are added", () => {
    const root = mkdtempSync(join(tmpdir(), "qg-multi-")); dirs.push(root);
    for (const name of ["WOW1", "WOW2"]) {
      const folder = join(root, "World of Warcraft", "_forever_", "WTF", "Account", name, "SavedVariables");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "Guilded.lua"), "GuildedDB = {}\n");
    }
    const accounts = detect.accountsUnder(join(root, "World of Warcraft"));
    expect(detect.pickSavedVariables(accounts.filter((a: { exists: boolean }) => a.exists))).toBeNull();
    const first = detect.pickPrimaryAccount(accounts.filter((a: { exists: boolean }) => a.exists));
    expect(first).toBeTruthy();
    const others = newAccounts({ watchFile: first.path }, accounts);
    expect(others).toHaveLength(1);
    expect(others[0]!.account).not.toBe(first.account);
  });

  it("the main process adds accounts, answers from its own added file, and packages the module", () => {
    const main = readFileSync("companion-app/main.cjs", "utf8");
    expect(main).toContain('registerIpc("account-yes", () => answerOtherAccount(true));');
    expect(main).toContain('registerIpc("account-no", () => answerOtherAccount(false));');
    expect(main).toContain("otherAccount: otherAccount()");
    expect(main).toContain("engineModules.addFoundAccounts(config, foundAccounts)");
    expect(main).toContain("pick: (entries) => pickPrimaryAccount(");
    const security = readFileSync("companion-app/ipc-security.cjs", "utf8");
    expect(security).toContain('"account-no"');
    expect(security).toContain('"account-yes"');
    expect(readFileSync("companion-app/package.json", "utf8")).toContain('"wow-accounts.mjs"');
    // The window says it through the status model's needs-you line, with OK and Not mine.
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

  it("one line per account with what it is doing; switched-off accounts last", () => {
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
