import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Several players' addons in one guild: what each one sends is delivered to the others as the game does (GUILD to everyone online,
// WHISPER to that player only), and every message is kept so a test can say who was told what.
interface Player { name: string; session: LuaSession; app: boolean; officer: boolean; online: boolean }
interface Message { from: string; channel: string; to: string; text: string }
let players: Player[] = [];
let wire: Message[] = [];
afterEach(() => { for (const player of players) player.session.close(); players = []; wire = []; });

const NOW = 1_800_000_000;
const iso = (offset: number) => new Date((NOW + offset) * 1000).toISOString().replace(".000", "");
const STAMP = iso(-600);
const ALL = ["Boss", "Ann", "Bob", "Cy", "Out"];
const row = (name: string, role = "D", status = "S", at = NOW - 9000) => `{ "${name}", "${role}", "WARRIOR", "${status}", ${at}, "M" }`;
const GUILD_RAID = (rows: string[], extra = "") => `{ id = "open1", title = "Onyxia's Lair", at = "${iso(200_000)}", core = "", note = "", signups = { ${rows.join(", ")} }${extra} }`;
// Boss, Ann and Bob are the core; Cy is a pug who signed up; Out is a guildmate outside it.
const CORE_RAID = (rows: string[], extra = "") => `{ id = "core1", title = "Secret night", at = "${iso(100_000)}", endAt = "${iso(110_800)}", core = "Pull", note = "bring flasks", signups = { ${rows.join(", ")} }, silent = { "Bob" }, crew = { "Boss", "Ann", "Bob" }, make = true, invite = { "Ann", "Bob" }${extra} }`;

function player(name: string, options: { app?: boolean; officer?: boolean; raids?: string; core?: string; stamp?: string } = {}): Player {
  const s = newLuaSession();
  const { app = false, officer = false } = options;
  s.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    function UnitClass() return "Warrior", "WARRIOR" end
    math.random = function() return 0 end
    TIMERS = {}
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { delay = delay, fn = fn } end }
    -- Runs what is due within that many seconds, and what those set off in turn.
    function advance(seconds)
      local stop = NOW + seconds
      for _, t in ipairs(TIMERS) do t.at = t.at or NOW + t.delay end
      while true do
        local best
        for i, t in ipairs(TIMERS) do t.at = t.at or NOW + t.delay; if t.at <= stop and (not best or t.at < TIMERS[best].at) then best = i end end
        if not best then break end
        local t = table.remove(TIMERS, best)
        NOW = math.max(NOW, t.at); t.fn()
      end
      NOW = stop
    end
    ROSTER = { ${ALL.map((n) => `"${n}"`).join(", ")} }
    ONLINE = {}
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) return ROSTER[i], "Rank", 1, 60, "", "", "", "", ONLINE[ROSTER[i]] == true end
    DB = {}; CHAT = {}; SENT = {}
    NS = {
      L = function(t) return t end, moduleActive = function() return true end, message = function(t) CHAT[#CHAT + 1] = t end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end, playerName = function() return "${name}" end,
      getDb = function() return DB end, isSecret = function() return false end, isOfficer = function() return ${officer} end,
      isOfficerName = function(n) return n == "Boss" end,
      isGuildMember = function(n) for _, r in ipairs(ROSTER) do if r == n then return true end end return false end,
      commandHandlers = {}, commandHelp = {},
      syncNow = { companionSeenAge = function() return ${app ? "60" : "nil"} end },
    }
    GuildedRaids = { ${options.raids ?? GUILD_RAID([row("Ann")])} }
    ${options.raids === "" ? "GuildedRaids = nil" : ""}
    ${options.core ? `GuildedCoreRaids = { ${options.core} }` : ""}
    GuildedStandings = ${options.raids === "" ? "nil" : `{ updatedAt = "${options.stamp ?? STAMP}" }`}
  `);
  s.load("Util.lua"); s.load("Transport.lua"); s.load("Modules/OfficerBridge.lua"); s.load("Modules/Calendar.lua"); s.load("Modules/RaidSignup.lua"); s.load("Modules/SignupSync.lua"); s.load("Modules/GroupFinder.lua");
  s.run(String.raw`NS.comm.send = function(prefix, text, channel, target) if prefix == "GuildedSignup" then SENT[#SENT + 1] = { text, channel, target or "" } end return true end
    NS.comm.register = function() end`);
  const made = { name, session: s, app, officer, online: true };
  players.push(made);
  for (const one of players) for (const other of players) one.session.run(`ONLINE["${other.name}"] = true`);
  return made;
}
/** Delivers everything waiting to be sent, and the answers it sets off, until the guild is quiet. */
function settle() {
  for (let round = 0; round < 50; round++) {
    let moved = 0;
    for (const from of players) {
      while (Number(from.session.run("return #SENT")) > 0) {
        const text = from.session.run("return SENT[1][1]"), channel = from.session.run("return SENT[1][2]"), to = from.session.run("return SENT[1][3]");
        from.session.run("table.remove(SENT, 1)");
        if (new TextEncoder().encode(text).length > 255) throw new Error(`too long: ${text}`);
        wire.push({ from: from.name, channel, to, text });
        moved++;
        for (const other of players) if (other !== from && other.online && (channel === "GUILD" || other.name === to)) hear(other, text, channel, from.name);
      }
    }
    if (!moved) return;
  }
  throw new Error("the guild never went quiet");
}
const hear = (to: Player, text: string, channel: string, from: string) => to.session.run(`fire_event("CHAT_MSG_ADDON", "GuildedSignup", ${JSON.stringify(text)}, "${channel}", "${from}")`);
const advance = (seconds: number) => { for (const one of players) one.session.run(`advance(${seconds})`); settle(); };
/** Lets time pass in small steps, so a question, its answer and the answer to that all happen. */
const wait = (seconds: number) => { for (let i = 0; i < seconds; i += 5) advance(5); };
const click = (who: Player, raid: string, status: string, role = "DPS") =>
  who.session.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.raidId == "${raid}" then NS.raidSignup.answer(e, "${status}", "${role}") end end`);
const seen = (who: Player, raid: string) => who.session.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.raidId == "${raid}" then
  local b, out = NS.raidSignup.board(e), {}
  local function add(label, list) for _, r in ipairs(list) do out[#out + 1] = label .. r.name .. (r.late and "*" or "") end end
  add("T:", b.columns.T); add("H:", b.columns.H); add("M:", b.columns.M); add("maybe:", b.maybe); add("out:", b.out); add("silent:", b.silent)
  table.sort(out); return table.concat(out, " ") end end return "unknown"`);
const start = () => { for (const one of players) one.session.run(`fire_event("PLAYER_ENTERING_WORLD")`); };

describe("SignupSync.lua: a guild raid", () => {
  it("shows a click to everyone online at once, app or not, and the later change wins", () => {
    const boss = player("Boss", { app: true, officer: true }), ann = player("Ann"), out = player("Out");
    click(ann, "open1", "ACCEPTED", "TANK"); settle();
    expect(seen(boss, "open1")).toBe("T:Ann");
    expect(seen(out, "open1")).toBe("T:Ann");
    expect(wire).toEqual([{ from: "Ann", channel: "GUILD", to: "", text: expect.stringMatching(/^A1\|open1\|A\|T\|-\|-\|0\|0\|\d+\|WARRIOR$/) }]);
    for (const one of players) one.session.run("NOW = NOW + 10");
    click(ann, "open1", "DECLINED"); settle();
    expect(seen(boss, "open1")).toBe("out:Ann");
    expect(boss.session.run(`return DB.sharedAnswers.open1.Ann.status`)).toBe("DECLINED");
    // An older message that arrives late changes nothing.
    hear(boss, `A1|open1|A|H|-|-|0|0|${NOW + 1}|WARRIOR`, "GUILD", "Ann");
    expect(seen(boss, "open1")).toBe("out:Ann");
    // The player is told how it gets to Discord.
    expect(ann.session.run("return CHAT[1]")).toContain("Online guildmates see it now. Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.");
  });

  it("sends I'll be late too", () => {
    const boss = player("Boss", { app: true, officer: true }), ann = player("Ann");
    ann.session.run(`NS.raidSignup.setLate(NS.raidSignup.events()[1], true)`); settle();
    expect(seen(boss, "open1")).toBe("M:Ann*");
  });

  it("takes an answer only from the player who gives it, about a raid it knows, with a time that can be true", () => {
    const boss = player("Boss", { app: true, officer: true, core: CORE_RAID([row("Boss")]) });
    const held = () => boss.session.run(`local n = 0; for _, list in pairs(DB.sharedAnswers or {}) do for _ in pairs(list) do n = n + 1 end end return n`);
    const good = `A1|open1|A|T|-|-|0|0|${NOW - 5}|WARRIOR`;
    hear(boss, good, "GUILD", "Stranger");
    hear(boss, good, "PARTY", "Ann");
    hear(boss, good, "WHISPER", "Ann");
    hear(boss, good.replace("open1", "other"), "GUILD", "Ann");
    hear(boss, good.replace(String(NOW - 5), String(NOW + 9000)), "GUILD", "Ann");
    hear(boss, good.replace("|A|", "|X|"), "GUILD", "Ann");
    hear(boss, `${good}|extra`, "GUILD", "Ann");
    expect(held()).toBe("0");
    hear(boss, good, "GUILD", "Ann");
    expect(held()).toBe("1");
  });

  it("drops a guildmate's answer once a list written after it is here, and keeps it until then", () => {
    const boss = player("Boss", { app: true, officer: true }), ann = player("Ann");
    click(ann, "open1", "DECLINED"); settle();
    // /reload: saved, uploaded, and the list the companion wrote afterwards.
    boss.session.run(`fire_event("PLAYER_LOGOUT"); NS.signupSync.prune()`);
    expect(boss.session.run(`return DB.sharedAnswers.open1.Ann.status`)).toBe("DECLINED");
    boss.session.run(`NOW = NOW + 600; GuildedStandings.updatedAt = "${iso(500)}"; GuildedRaids[1].signups = {}; GuildedRaids[1].out = { "Ann" }; NS.signupSync.prune()`);
    expect(boss.session.run(`return tostring(DB.sharedAnswers.open1)`)).toBe("nil");
    expect(seen(boss, "open1")).toBe("out:Ann");
  });

  it("keeps the answer of a player without the app until the list names them, and gives it again when an officer comes online", () => {
    const bob = player("Bob");
    click(bob, "open1", "ACCEPTED", "HEALER"); settle();
    // A newer list from an officer who never heard it: with the app that would mean Discord changed; without, only that nobody took it there.
    bob.session.run(`fire_event("PLAYER_LOGOUT"); NOW = NOW + 5000; GuildedStandings.updatedAt = "${iso(4000)}"`);
    expect(seen(bob, "open1")).toBe("H:Bob M:Ann");
    wire = [];
    const boss = player("Boss", { app: true, officer: true });
    boss.session.run(`NOW = NOW + 5000`);
    start(); wait(120);
    expect(wire.filter((m) => m.from === "Boss").map((m) => m.text)).toContain("Q1");
    expect(seen(boss, "open1")).toBe("H:Bob M:Ann");
    // On the list now: nothing left to tell.
    bob.session.run(`GuildedRaids[1].signups[2] = { "Bob", "H", "WARRIOR", "S", NOW, "" }`);
    expect(bob.session.run(`return tostring(NS.signupSync.pending("open1", DB.signupAnswers.open1))`)).toBe("false");
  });

  it("does not ask from a member's PC, and answers no question that is not an officer's", () => {
    const ann = player("Ann", { app: true }), bob = player("Bob");
    click(bob, "open1", "ACCEPTED"); settle(); wire = [];
    hear(bob, "Q1", "GUILD", "Ann"); wait(60);
    expect(wire).toEqual([]);
    ann.session.run(`fire_event("PLAYER_ENTERING_WORLD")`); wait(120);
    expect(wire.map((m) => m.text)).not.toContain("Q1");
  });
});

describe("SignupSync.lua: a core's own raid is private", () => {
  const core = CORE_RAID([row("Boss", "T"), row("Ann", "H"), row("Cy")]);

  it("whispers a click to the online players of that raid's list only, and tells the guild nothing", () => {
    const boss = player("Boss", { app: true, officer: true, core }), ann = player("Ann", { app: true, core }), out = player("Out", { app: true });
    player("Cy", { app: true, core });
    click(ann, "core1", "TENTATIVE", "HEALER"); settle();
    expect(seen(boss, "core1")).toBe("M:Cy T:Boss maybe:Ann silent:Bob");
    expect(wire.map((m) => `${m.channel}:${m.to}`).sort()).toEqual(["WHISPER:Boss", "WHISPER:Cy"]);
    expect(seen(out, "core1")).toBe("unknown");
    expect(out.session.run(`return tostring(DB.sharedAnswers)`)).toBe("nil");
  });

  it("never puts a core raid's id, name or players in a guild message, whatever happens", () => {
    player("Boss", { app: true, officer: true, core }); const ann = player("Ann", { app: true, core }), bob = player("Bob"), out = player("Out");
    start(); wait(200);
    click(ann, "core1", "DECLINED"); click(bob, "core1", "ACCEPTED"); settle();
    out.session.run(`fire_event("PLAYER_ENTERING_WORLD")`); wait(1500);
    const guild = wire.filter((m) => m.channel === "GUILD");
    expect(guild.length).toBeGreaterThan(0);
    for (const m of guild) expect(m.text).toMatch(/^(Q1|C1\|(0|[\dTZ:-]+)|A1\|open1\|.*)$/);
    // Nothing at all was whispered to the guildmate outside the core.
    expect(wire.filter((m) => m.to === "Out")).toEqual([]);
    expect(seen(out, "core1")).toBe("unknown");
  });

  it("drops a core answer that did not come in a whisper from the raid's own list", () => {
    const boss = player("Boss", { app: true, officer: true, core });
    const text = `A1|core1|A|T|-|-|0|0|${NOW - 5}|WARRIOR`;
    hear(boss, text, "GUILD", "Ann");
    hear(boss, text, "WHISPER", "Out");
    expect(boss.session.run(`return tostring(DB.sharedAnswers and DB.sharedAnswers.core1)`)).toBe("nil");
    hear(boss, text, "WHISPER", "Bob");
    expect(seen(boss, "core1")).toBe("H:Ann M:Cy T:Bob T:Boss");
  });

  it("hands the raid to a core player without the app, who can answer it, and never the maker's invite list", () => {
    const boss = player("Boss", { app: true, officer: true, core }), bob = player("Bob");
    expect(seen(bob, "core1")).toBe("unknown");
    start(); wait(120);
    expect(seen(bob, "core1")).toBe("H:Ann M:Cy T:Boss silent:Bob");
    expect(bob.session.run(`local r = NS.calendar.coreRaids()[1]; return r.title .. "|" .. tostring(r.coreOnly) .. "|" .. tostring(r.make) .. "|" .. tostring(r.invite)`)).toBe("Secret night|true|nil|nil");
    // The planned end comes along (10,800 seconds after the start).
    expect(bob.session.run(`local r = NS.calendar.coreRaids()[1]; return tostring(r.endsAt and r.endsAt - r.at)`)).toBe("10800");
    expect(bob.session.run(`local r = DB.coreHandover.raids[1]; return tostring(r.make) .. tostring(r.invite) .. DB.coreHandover.from`)).toBe("nilnilBoss");
    // The guild's own list of raids never gets it.
    expect(bob.session.run(`return #NS.calendar.discordRaids()`)).toBe("1");
    click(bob, "core1", "ACCEPTED"); settle();
    expect(seen(boss, "core1")).toBe("H:Ann M:Bob M:Cy T:Boss");
    expect(bob.session.run("return CHAT[#CHAT]")).toContain("Your core sees it when they are online");
  });

  it("hands a 40-player core its soonest raids when all of them are too long to whisper", () => {
    const names = Array.from({ length: 40 }, (_, i) => `Longplayername${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    const big = Array.from({ length: 5 }, (_, i) => `{ id = "big${i}", title = "Night ${i}", at = "${iso(100_000 + i * 86_400)}", core = "Pull", note = "", signups = { ${names.map((name) => row(name)).join(", ")} }, crew = { "Boss", "Bob", ${names.map((name) => `"${name}"`).join(", ")} } }`).join(", ");
    const boss = player("Boss", { app: true, officer: true, core: big }), bob = player("Bob");
    start(); wait(120);
    const got = Number(bob.session.run(`return #NS.calendar.coreRaids()`));
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(5);
    expect(bob.session.run(`return NS.calendar.coreRaids()[1].id .. #NS.calendar.coreRaids()[1].signups`)).toBe("big040");
    expect(boss.session.run(`return #GuildedCoreRaids`)).toBe("5");
  });

  it("gives nothing to a guildmate outside the core who asks, however they ask", () => {
    const boss = player("Boss", { app: true, officer: true, core }), out = player("Out");
    start(); wait(120);
    hear(boss, "G1", "WHISPER", "Out"); hear(boss, "C1|0", "GUILD", "Out"); wait(60);
    expect(wire.filter((m) => m.from === "Boss" && m.text !== "Q1")).toEqual([]);
    expect(out.session.run(`return tostring(DB.coreHandover)`)).toBe("nil");
  });

  it("does not pass a handed list on, and forgets it after two days without a new one", () => {
    const boss = player("Boss", { app: true, officer: true, core }), bob = player("Bob");
    start(); wait(120);
    expect(seen(bob, "core1")).not.toBe("unknown");
    boss.online = false; wire = [];
    player("Ann"); players[2]!.session.run(`NOW = NOW + 200; fire_event("PLAYER_ENTERING_WORLD")`); wait(200);
    expect(wire.filter((m) => m.from === "Bob" && m.channel === "WHISPER")).toEqual([]);
    bob.session.run(`NOW = DB.coreHandover.at + 2 * 86400 + 1; GuildedRaids = nil`);
    expect(bob.session.run(`return #NS.calendar.coreRaids()`)).toBe("0");
    bob.session.run(`NS.signupSync.prune()`);
    expect(bob.session.run(`return tostring(DB.coreHandover)`)).toBe("nil");
  });

  it("ignores a list nobody asked for, and one that does not name this player", () => {
    const boss = player("Boss", { app: true, officer: true, core }), out = player("Out");
    const parts = (who: string) => { boss.session.run(`SENT = {}`); return who; };
    parts("Out");
    const payload = boss.session.run(`local list = { { id = "core1", title = "Secret night", at = GuildedCoreRaids[1].at, crew = { "Ann" } } }; return NS.bridgeCodec.escape(NS.bridgeCodec.encode(list))`);
    hear(out, `L1|${STAMP}|1|1|${payload}`, "WHISPER", "Boss");
    expect(out.session.run(`return tostring(DB.coreHandover)`)).toBe("nil");
    // Even as the answer to its own question, a list this player is not on is thrown away.
    out.session.run(`fire_event("PLAYER_ENTERING_WORLD"); advance(61)`); out.session.run("SENT = {}");
    hear(out, `O1|${STAMP}`, "WHISPER", "Boss"); out.session.run("advance(13)");
    expect(out.session.run("return SENT[1][1]")).toBe("G1"); out.session.run("SENT = {}");
    hear(out, `L1|${STAMP}|1|1|${payload}`, "WHISPER", "Boss");
    expect(out.session.run(`return tostring(DB.coreHandover)`)).toBe("nil");
  });

  it("leaves private raids and guildmates' answers out of a backup code", () => {
    const boss = player("Boss", { app: true, officer: true, core });
    boss.session.load("Modules/Backup.lua");
    boss.session.run(`DB.coreHandover = { raids = { { title = "Secret night" } } }; DB.sharedAnswers = { core1 = { Ann = { status = "ACCEPTED" } } }; DB.kept = "yes"`);
    const kept = boss.session.run(`local code = assert(NS.backup.build()); local data = NS.backup.decode(NS.backup.b64decode((code:match("([^:]+)$")))).data
      return tostring(data.kept) .. tostring(data.coreHandover) .. tostring(data.sharedAnswers)`);
    expect(kept).toBe("yesnilnil");
  });
});

// (31 Dec 2026) The guild group finder: a member's click or post reaches Discord through any officer's app.
describe("SignupSync.lua: the group finder", () => {
  const GROUPS = (members = `{ "Ann", "T", "WARRIOR", 60, false }`, stamp = STAMP, at = iso(-3600)) =>
    `GuildedGroups = { updatedAt = "${stamp}", handed = true, list = { { id = "g1", kind = "DUNGEON", activity = "", title = "Blackrock Depths", dungeon = "Blackrock Depths", size = 5, status = "OPEN", leader = "Ann", at = "${at}", needs = { "HEALER", "DPS" }, members = { ${members} } } } }`;
  const press = (who: Player, action: string, role = "HEALER") => who.session.run(`NS.groupFinder.answer(NS.groupFinder.groups()[1], "${action}", "${role}")`);
  const kept = (who: Player) => who.session.run(`local out = {}; for id, list in pairs(DB.sharedGroupAnswers or {}) do for name, c in pairs(list) do out[#out + 1] = id .. ":" .. name .. ":" .. c.action .. ":" .. tostring(c.role) end end table.sort(out); return table.concat(out, " ")`);
  const posts = (who: Player) => who.session.run(`local out = {}; for name, p in pairs(DB.sharedGroupPosts or {}) do out[#out + 1] = table.concat({ name, p.dungeon, tostring(p.size), tostring(p.levels), tostring(p.when), table.concat(p.roles, "+"), p.role, tostring(p.note) }, "/") end table.sort(out); return table.concat(out, " ")`);
  const mine = (who: Player) => who.session.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`);

  it("brings a click to every officer who has the app, and to nobody else's saved data", () => {
    const boss = player("Boss", { app: true, officer: true }), noApp = player("Cy", { officer: true }), member = player("Out", { app: true }), bob = player("Bob");
    for (const one of players) one.session.run(GROUPS());
    press(bob, "JOIN"); settle();
    expect(wire).toEqual([{ from: "Bob", channel: "GUILD", to: "", text: expect.stringMatching(/^F1\|g1\|J\|H\|\d+$/) }]);
    expect(kept(boss)).toBe("g1:Bob:JOIN:HEALER");
    expect(kept(noApp) + kept(member)).toBe("");
    expect(mine(bob)).toBe("Joining as Healer. Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.");
    // A second click in the same second is still the later one.
    press(bob, "LEAVE"); settle();
    expect(kept(boss)).toBe("g1:Bob:LEAVE:nil");
  });

  it("only ever speaks for the player the game names, and drops what is malformed, old or from outside the guild", () => {
    const boss = player("Boss", { app: true, officer: true });
    const click = (at = NOW) => `F1|g1|J|T|${at}`;
    hear(boss, click(), "WHISPER", "Bob"); hear(boss, click(), "GUILD", "Stranger");
    hear(boss, click(NOW - 3 * 86_400), "GUILD", "Bob"); hear(boss, click(NOW + 5000), "GUILD", "Bob");
    for (const bad of ["F1|g 1|J|T|1", "F1|g1|X|T|1", `F1|g1|J|T|${NOW}|Ann`, `P1|p1234567|brd||||T|T|${NOW - 7 * 3600}|`, `P1|p1234567|BRD;||||T|T|${NOW}|`, "P1|x"]) hear(boss, bad, "GUILD", "Bob");
    expect(kept(boss) + posts(boss)).toBe("");
    hear(boss, click(), "GUILD", "Bob");
    expect(kept(boss)).toBe("g1:Bob:JOIN:TANK");
  });

  it("brings an open raid with its day, hours and loot", () => {
    const boss = player("Boss", { app: true, officer: true }), bob = player("Bob");
    bob.session.run(`NS.groupFinder.post({ dungeon = "raid-barrow", day = "2027-01-09", when = "20:00 to 23:00", loot = "SOFT_RES", note = "alts welcome" })`); settle();
    expect(boss.session.run(`local p = DB.sharedGroupPosts.Bob; return table.concat({ p.dungeon, p.day, p.when, p.loot, tostring(p.levels), p.note }, "/")`)).toBe("raid-barrow/2027-01-09/20:00 to 23:00/SOFT_RES/nil/alts welcome");
    // A raid without a readable day is dropped, never posted for today.
    hear(boss, `P1|p1234567|raid-hyjal||soon|8pm||D|${NOW}|`, "GUILD", "Ann");
    expect(boss.session.run(`return tostring(DB.sharedGroupPosts.Ann)`)).toBe("nil");
  });

  it("brings a post with everything the form holds, one per player, and forgets it when its maker does", () => {
    const boss = player("Boss", { app: true, officer: true }), bob = player("Bob");
    const post = (form: string) => bob.session.run(`local ok, id = NS.groupFinder.post(${form}); return tostring(ok) .. ":" .. tostring(id)`);
    post(`{ dungeon = "brd", levels = "55-60", when = "20:00", roles = { TANK = true, HEALER = true }, role = "DPS", note = "quick | run" }`); settle();
    expect(posts(boss)).toBe("Bob/brd/nil/55-60/20:00/TANK+HEALER/DPS/quick run");
    expect(bob.session.run("return CHAT[#CHAT]")).toBe("Posting Blackrock Depths. Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.");
    // Somebody else cannot take it back.
    const id = bob.session.run("return NS.groupFinder.posts()[1].id");
    hear(boss, `N1|${id}`, "GUILD", "Ann");
    expect(posts(boss)).not.toBe("");
    bob.session.run(`NS.groupFinder.forgetPost("${id}")`); settle();
    expect(posts(boss)).toBe("");
    bob.session.run("NOW = NOW + 5");
    post(`{ dungeon = "wsg", size = "12", role = "TANK" }`); settle();
    expect(posts(boss)).toBe("Bob/wsg/12/nil/nil//TANK/nil");
  });

  it("the longest post fits in one message", () => {
    const boss = player("Boss", { app: true, officer: true }), bob = player("Bob");
    bob.session.run(`NS.groupFinder.post({ dungeon = "worldpvp", size = "40", levels = "55 - 60", when = "${"9".repeat(30)}", roles = { TANK = true, HEALER = true, DPS = true }, role = "HEALER", note = "${"n".repeat(80)}" })`);
    settle();
    expect(posts(boss)).toBe(`Bob/worldpvp/40/55 - 60/${"9".repeat(20)}/TANK+HEALER+DPS/HEALER/${"n".repeat(40)}`);
  });

  it("tells an officer who comes online later, until the list shows it", () => {
    const bob = player("Bob"); bob.session.run(GROUPS());
    press(bob, "JOIN"); bob.session.run(`NS.groupFinder.post({ dungeon = "brd", role = "TANK" })`); settle();
    const boss = player("Boss", { app: true, officer: true });
    boss.session.run(`fire_event("PLAYER_ENTERING_WORLD")`); wait(120);
    expect(kept(boss)).toBe("g1:Bob:JOIN:HEALER");
    expect(posts(boss)).toContain("Bob/brd/");
    // A newer list without the click proves nothing; one that shows it ends the wait, and the group Bob leads says the post arrived.
    bob.session.run(GROUPS(undefined, iso(600)));
    expect(mine(bob)).toContain("Joining as Healer.");
    bob.session.run(GROUPS(`{ "Ann", "T", "WARRIOR", 60, false }, { "Bob", "H", "PRIEST", 60, false }`, iso(600)));
    expect(mine(bob)).toBe("You are in as Healer.");
    expect(bob.session.run("return NS.groupFinder.posts()[1].state")).toBe("pending");
    bob.session.run(`GuildedGroups.list[2] = { id = "g2", title = "Blackrock Depths - tonight", leader = "Bob", at = "${iso(300)}", members = {} }`);
    expect(bob.session.run("return NS.groupFinder.postText(NS.groupFinder.posts()[1])")).toBe("Posted on Discord: Blackrock Depths - tonight. It shows in this list after the next companion refresh.");
  });

  it("never claims a post failed for certain when no answer can come back, and drops old groups of a handed list", () => {
    const bob = player("Bob");
    bob.session.run(`NS.groupFinder.post({ dungeon = "brd", role = "TANK" }); NOW = NOW + 7 * 3600`);
    expect(bob.session.run("return NS.groupFinder.postText(NS.groupFinder.posts()[1])")).toBe("No answer for Blackrock Depths: no officer's app took it in time, or Discord refused it. Look on Discord before you post it again.");
    bob.session.run(GROUPS(undefined, STAMP, iso(-20 * 3600)));
    expect(bob.session.run("return #NS.groupFinder.groups()")).toBe("0");
  });
});
