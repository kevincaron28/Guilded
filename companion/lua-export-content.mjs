import { exportCarriedRecords } from "./carry-content.mjs";
import { exportProbes } from "./probes-content.mjs";
import { dungeonRole } from "./dungeon-role.mjs";
import luaparse from "luaparse";
import { editionMetadata, gameEditionOf, GAME_EDITIONS } from "./game-edition.mjs";
import { normalizeExportIdentities, characterReference, characterId } from "./character-identity.mjs";

// (9.6.11) A player's meter totals from the saved run ({ d, h, t, i, x, a }), as { damage, healing, taken, interrupts, dispels, avoidable? }:
// whole, non-negative and bounded, or undefined when the run has no readable meter.
const METER_FIELDS = [["d", "damage", 2_000_000_000], ["h", "healing", 2_000_000_000], ["t", "taken", 2_000_000_000], ["i", "interrupts", 10_000], ["x", "dispels", 10_000]];
export function meterOf(meter, meterSec) {
  if (!meter || typeof meter !== "object" || !(Number.isInteger(meterSec) && meterSec > 0)) return undefined;
  const out = {};
  for (const [key, field, max] of METER_FIELDS) {
    const value = Number(meter[key]);
    out[field] = Number.isFinite(value) && value > 0 ? Math.min(Math.trunc(value), max) : 0;
  }
  if (!Object.values(out).some((value) => value > 0)) return undefined;
  // (10.0.3) Avoidable damage taken (`a`), only when the addon could read it: absent means not known, 0 means none taken.
  const avoidable = Number(meter.a);
  if (meter.a !== undefined && meter.a !== null && Number.isFinite(avoidable)) out.avoidable = avoidable > 0 ? Math.min(Math.trunc(avoidable), 2_000_000_000) : 0;
  return out;
}

const iso = (epoch) => new Date(Number(epoch) * 1000).toISOString();
export const MAX_SAVED_VARIABLE_CHARACTERS = 16_000_000;
// Values in one SavedVariables file. 21 Nov 2026: 500,000 stopped every upload of an officer whose file (4.1 MB) carried parked
// copies of the guild after the Forever 1.60.1 realm hotfix. Sized with the character limit above (a value takes 4+ characters).
export const MAX_LUA_NODES = 4_000_000;

// SavedVariables and compact backups may use Lua decimal byte escapes, which
// JSON.parse cannot decode. Decode their UTF-8 bytes without evaluating Lua.
function luaString(raw) {
  if (raw.startsWith('"')) { try { return JSON.parse(raw); } catch { /* Lua escapes below */ } }
  const long = /^\[(=*)\[/.exec(raw);
  if (long) return raw.slice(long[0].length, -(long[1].length + 2)).replace(/^\r?\n/, '');
  const body = raw.slice(1, -1).replace(/\\\r\n/g, '\\\n');
  const bytes = [], encoder = new TextEncoder();
  const append = text => { for (const byte of encoder.encode(text)) bytes.push(byte); };
  const escapes = { a:7, b:8, f:12, n:10, r:13, t:9, v:11, '\n':10, '\r':10 };
  let at = 0;
  for (const match of body.matchAll(/\\(\d{1,3}|[\s\S])/g)) {
    append(body.slice(at, match.index));
    const value = match[1];
    if (/^\d+$/.test(value)) bytes.push(Number(value));
    else if (Object.hasOwn(escapes, value)) bytes.push(escapes[value]); else append(value);
    at = match.index + match[0].length;
  }
  append(body.slice(at));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// "Alchemy:300,Mining:275" from a peer's digest. A part with no name or no number is dropped:
// the text came from another player's addon and one bad part must not spoil the upload.
function digestProfessions(text) {
  return String(text ?? "").split(",").filter(Boolean).flatMap((part) => {
    const [name, skill] = part.split(":");
    const skillLevel = Math.trunc(Number(skill));
    if (!name || !name.trim() || !Number.isFinite(skillLevel) || skillLevel < 0) return [];
    return [{ name: name.trim().slice(0, 40), skillLevel }];
  }).slice(0, 10);
}
const digestLevel = (value) => { const level = Math.trunc(Number(value)) || 0; return level >= 0 && level <= 100 ? level : 0; };

function evaluate(node) {
  if (!node) return null;
  if (node.type === "StringLiteral") {
    if (node.value !== null) return node.value;
    const raw = node.raw ?? "";
    return luaString(raw);
  }
  if (node.type === "NumericLiteral" || node.type === "BooleanLiteral") return node.value;
  if (node.type === "NilLiteral") return null;
  if (node.type === "UnaryExpression" && node.operator === "-") return -evaluate(node.argument);
  if (node.type !== "TableConstructorExpression") throw new Error(`Unsupported Lua value: ${node.type}`);

  // WoW's SavedVariables writer always serializes array-like tables with
  // explicit bracketed keys (e.g. `{ [1] = a, [2] = b }`), never the compact
  // `{ a, b }` literal form. Without detecting that, every array field the
  // addon exports (items, findings, professions, consumables, ledger
  // entries, ...) would come out as a plain object with numeric-string keys
  // instead of a real array, which fails every array schema on the bot
  // side. An empty table is ambiguous between "empty array" and "empty
  // object" — resolve it as an array, since every consumer of an object
  // result here only calls Object.entries/Object.values, which behave
  // identically on an empty array.
  if (node.fields.length === 0) return [];

  const entries = [];
  let index = 1;
  for (const field of node.fields) {
    if (field.type === "TableKeyString") entries.push([field.key.name, evaluate(field.value)]);
    else if (field.type === "TableKey") entries.push([String(evaluate(field.key)), evaluate(field.value)]);
    else entries.push([String(index++), evaluate(field.value)]);
  }

  const isArrayLike = entries.every(([key], position) => key === String(position + 1));
  if (isArrayLike) return entries.map(([, value]) => value);

  const object = Object.create(null);
  for (const [key, value] of entries) object[key] = value;
  return object;
}

// A SavedVariables table (GuildedDB by default; GuildedDungeonsDB for personal-runs.mjs). The
// spreadsheet export reads it too.
export function readDatabase(lua, name = "GuildedDB") {
  if (typeof lua !== "string" || lua.length > MAX_SAVED_VARIABLE_CHARACTERS) throw new Error("SavedVariables exceeds the 16-million-character parsing limit. Keep your original file and ask an officer for help.");
  let nodes = 0;
  const ast = luaparse.parse(lua.replace(/^\uFEFF/, ""), { onCreateNode() {
    if (++nodes > MAX_LUA_NODES) throw new Error("SavedVariables contains too many Lua values. Keep your original file and ask an officer for help.");
  } });
  const assignment = ast.body.find((statement) =>
    statement.type === "AssignmentStatement" &&
    statement.variables.some((variable) => variable.type === "Identifier" && variable.name === name)
  );
  if (!assignment) throw new Error(`${name} was not found in the SavedVariables file.`);
  return evaluate(assignment.init[0]);
}

// The optional details of an in-game calendar event (addon Modules/Calendar.lua, 11 Dec 2026): text fields only, trimmed to the
// bot's limits, left out when empty.
const CALENDAR_DETAIL_LIMITS = { kind: 20, creator: 60, creatorClass: 20, description: 500, instance: 80, core: 80, loot: 30, lead: 60 };
function calendarDetails(event) {
  const out = {};
  for (const [key, limit] of Object.entries(CALENDAR_DETAIL_LIMITS)) {
    const value = typeof event[key] === "string" ? event[key].trim().slice(0, limit) : "";
    if (value) out[key] = value;
  }
  return out;
}

export function parseAddonExportText(text, realm) {
  return parseAddonExportDatabase(readDatabase(text.replace(/^\uFEFF/, "")), realm);
}

// The export of an already read GuildedDB. A synthetic one built from a standalone Guilded Dungeons file
// (addon-files.mjs) goes through the same code, so it has the same shape as a full-Guilded save with nothing in it.
export function parseAddonExportDatabase(database, realm) {
  const edition = editionMetadata(database.character ?? {});
  if (edition.gameEdition !== "forever") realm = String(database.character?.realm || realm);
  const transactions = [];
  const epgpTransactions = [];
  // The addon migrates its legacy db.dkp ledger into db.epgp on login, so a
  // fresh SavedVariables file only ever has one or the other populated.
  const usingEpgpLedger = database.epgp !== undefined;
  const ledger = database.epgp ?? database.dkp ?? {};
  for (const [character, account] of Object.entries(ledger)) {
    for (const [index, entry] of Object.entries(account.ledger ?? {})) {
      // Every export carries the whole ledger, so this ref must be stable
      // across exports: the bot skips refs it already imported. Addon v1.2+
      // stamps a unique id on each entry; older entries fall back to
      // character + timestamp + position (the addon never trims the ledger).
      const sourceRef = entry.id
        ? `qg:${entry.id}`
        : `qg:${character}:${entry.at ?? "unknown"}:${entry.by ?? "unknown"}:${index}`;
      // An entry that changes nothing (older addons could write one) is not a ledger entry.
      if (usingEpgpLedger && !Number(entry.epAmount ?? 0) && !Number(entry.gpAmount ?? 0)) continue;
      let reason = String(entry.reason ?? "").trim();
      if (reason.length < 3) reason = `Guilded addon ledger${reason ? `: ${reason}` : ""}`;
      if (usingEpgpLedger) {
        epgpTransactions.push({
          character,
          realm,
          ...(entry.coreId ? { coreId: String(entry.coreId) } : {}),
          ...(entry.at ? { createdAt: typeof entry.at === "number" ? iso(entry.at) : String(entry.at) } : {}),
          epAmount: Number(entry.epAmount ?? 0),
          gpAmount: Number(entry.gpAmount ?? 0),
          type: entry.type ?? "ADJUSTMENT",
          reason,
          sourceRef,
          // /guilded void: the bot never imports it, or reverses it when it already did.
          ...(entry.voided ? { voided: true } : {})
        });
      } else {
        transactions.push({
          character,
          realm,
          amount: Number(entry.amount),
          ...(entry.at ? { createdAt: typeof entry.at === "number" ? iso(entry.at) : String(entry.at) } : {}),
          type: entry.type === "DEDUCTION" ? "DEDUCTION" : "AWARD",
          reason,
          sourceRef
        });
      }
    }
  }
  const attunements = [];
  for (const [character, entries] of Object.entries(database.attunements ?? {})) {
    for (const [name, entry] of Object.entries(entries ?? {})) {
      attunements.push({ character, realm, name, completed: entry.completed !== false });
    }
  }

  // Peer roster digests are compact status/profession summaries broadcast by
  // other online clients (see the addon README's "Automatic readiness sync"
  // section) rather than a full /guilded inspect. They carry no item list, so
  // they're converted into readiness entries with synthesized findings
  // instead of real gear data — this is what lets one officer's export
  // carry a readiness picture for the whole online guild, not just themselves.
  // (9.0) A digest a guildmate forwarded during catch-up (Modules/CatchUp.lua) is old news for
  // readiness: it still feeds the character list below, never a readiness row.
  const peerReadiness = Object.entries(database.peerRoster ?? {}).filter(([, entry]) => entry?.forwarded !== true).map(([character, entry]) => {
    const professions = digestProfessions(entry.professions);
    const findings = [];
    if ((entry.missing ?? 0) > 0) {
      findings.push({
        code: "PEER_MISSING_GEAR",
        severity: "ERROR",
        message: `${entry.missing} required gear slot(s) reported missing by peer sync.`
      });
    }
    if ((entry.minDurability ?? 100) < 50) {
      findings.push({
        code: "PEER_LOW_DURABILITY",
        severity: "WARNING",
        message: `Lowest reported equipment durability: ${entry.minDurability}%.`
      });
    }
    // Reason flags from the peer's digest (Core.lua): NOFLASK, NOFOOD, ENCH:Chest+Legs.
    for (const flag of String(entry.flags ?? "").split(",").filter(Boolean)) {
      if (flag === "NOFLASK") findings.push({ code: "NO_FLASK", severity: "WARNING", message: "No flask or elixir active." });
      else if (flag === "NOFOOD") findings.push({ code: "NO_FOOD", severity: "WARNING", message: "No food buff active." });
      else if (flag.startsWith("ENCH:")) findings.push({ code: "MISSING_ENCHANTS", severity: "WARNING", message: `Missing enchants: ${flag.slice(5).split("+").join(", ")}.` });
    }
    return {
      character,
      realm,
      professions,
      professionsComplete: entry.professionsComplete === true,
      ...(entry.professionsAt ? { professionsAt: iso(entry.professionsAt) } : {}),
      findings,
      inspectedAt: entry.updatedAt
    };
  });

  // Everyone who has told the guild who they are (class, race, level, spec),
  // so the bot can discover characters nobody has linked yet.
  const characters = Object.entries(database.peerRoster ?? {})
    .filter(([, entry]) => entry?.identity?.class)
    .map(([name, entry]) => ({
      name,
      ...(characterId(entry.id) ? { id: characterId(entry.id) } : {}),
      ...(database.displayNames?.[name] ? { displayName: String(database.displayNames[name]) } : {}),
      realm,
      class: String(entry.identity.class),
      race: String(entry.identity.race ?? ""),
      level: digestLevel(entry.identity.level),
      spec: String(entry.identity.spec ?? ""),
      ...guildRankFields(database.roster?.[name]),
      professionsComplete: entry.professionsComplete === true,
      ...(entry.professionsAt ? { professionsAt: iso(entry.professionsAt) } : {}),
      professions: digestProfessions(entry.professions),
      // When this addon heard their digest (provenance: the bot prefers newer, first-hand data).
      ...(Number.isFinite(Number(entry.seenAt)) && Number(entry.seenAt) > 0 ? { observedAt: iso(entry.seenAt) } : {}),
      // Their /guilded verify code: the bot links this character to whoever owns the code.
      ...(typeof entry.verify === "string" && /^[A-Z]{8}$/.test(entry.verify) ? { verify: entry.verify } : {})
    }));

  // Finished in-game raids: explicit attendance marks plus everyone the addon
  // saw in the raid group (db.presence). Still-running raids wait for /guilded end.
  const raids = [];
  for (const raid of Object.values(database.raids ?? {})) {
    if (!raid?.id || !raid.startedAt || !raid.endedAt) continue;
    const marked = database.attendance?.[raid.id] ?? {};
    const seen = database.presence?.[raid.id] ?? {};
    const names = new Set([...Object.keys(marked), ...Object.keys(seen)]);
    raids.push({
      ref: raid.id,
      title: String(raid.title || "Raid"),
      ...(raid.coreId ? { coreId: String(raid.coreId) } : {}),
      startedAt: raid.startedAt,
      endedAt: raid.endedAt,
      players: [...names].sort().map((character) => ({
        character,
        realm,
        ...(marked[character]?.status ? { status: marked[character].status } : {}),
        seen: character in seen
      }))
    });
  }

  // Items given out in game. Rows from before loot ids existed fall back to
  // a ref built from who/what/when, which is just as stable.
  const loot = [];
  for (const row of Object.values(database.loot ?? {})) {
    if (!row?.player || !row.item) continue;
    const item = String(row.item).replace(/\|c[0-9a-fA-F]{8}\|H[^|]*\|h(\[[^\]]*\])\|h\|r/g, "$1");
    loot.push({
      ref: row.id ? `qg-loot:${row.id}` : `qg-loot:${row.player}:${row.at ?? "unknown"}:${item}`,
      character: row.player,
      realm,
      item,
      gp: Math.max(0, Math.trunc(Number(row.cost) || 0)),
      ...(row.at ? { awardedAt: row.at } : {}),
      ...(row.raid ? { raidRef: row.raid } : {}),
      ...(row.pricing ? { pricing: row.pricing } : {}),
      // MS > OS rolls, +1: main counts as a +1, offspec and other (enchanter, bank) do not. Voided: /guilded void loot.
      ...(["main", "offspec", "other"].includes(row.response) ? { response: row.response } : {}),
      ...(row.voided ? { voided: true } : {}),
      ...(row.boss ? { boss: row.boss } : {})
    });
  }

  const dungeonRuns = exportDungeonRuns(database, realm);
  const battlegroundReports = exportBattlegroundReports(database);
  const duelResults = exportDuelResults(database);
  const externalDuels = exportExternalDuels(database);
  const carriedRecords = exportCarriedRecords(database);
  const probes = exportProbes(database);
  const milestones = exportMilestones(database);
  const hardcore = exportHardcore(database);
  const guildData = exportGuildData(database);
  const guildBank = exportGuildBank(database);
  const craftOrders = exportCraftOrders(database);
  const inviteReports = exportInviteReports(database);
  const guildMap = exportGuildMap(database);
  const worldPvp = exportWorldPvp(database);
  const raidKills = exportRaidKills(database);
  const raidPulls = exportRaidPulls(database);
  const raidLockouts = exportRaidLockouts(database);

  // Soft reserves (addon Modules/Reserve.lua): the whole list, replaced in Discord when newer.
  const reserves = buildReserves(database.reserves, realm);

  // Guild events from the in-game calendar and each member's answer (addon Modules/Calendar.lua).
  const calendarEvents = Object.values(database.calendarEvents?.events ?? {})
    .filter((event) => event && Number(event.startsAt) > 0 && event.title)
    .slice(0, 100)
    .map((event) => ({
      ref: String(event.ref).slice(0, 80),
      ...(typeof event.botRaidId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(event.botRaidId) ? { botRaidId: event.botRaidId } : {}),
      title: String(event.title).slice(0, 100),
      startsAt: new Date(Number(event.startsAt) * 1000).toISOString(),
      // (11 Dec 2026) Event details for the raid the bot makes by itself; absent from older addons.
      ...calendarDetails(event),
      invites: Object.values(event.invites ?? {})
        .filter((invite) => invite?.name && ["ACCEPTED", "TENTATIVE", "DECLINED"].includes(invite.status))
        .slice(0, 200)
        .map((invite) => ({ character: String(invite.name), realm, status: String(invite.status),
          // (11 Dec 2026) The class file name (WARRIOR...), for answers from characters linked to nobody.
          ...(typeof invite.class === "string" && /^[A-Z]{2,20}$/.test(invite.class) ? { class: invite.class } : {}) }))
    }));

  const calendarScannedAt = typeof database.calendarEvents?.scannedAt === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(database.calendarEvents.scannedAt)
    ? database.calendarEvents.scannedAt : null;

  // Raid answers given in game (addon Modules/RaidSignup.lua): Sign up / Tentative / Can't per raid.
  const signupAnswers = Object.entries(database.signupAnswers ?? {})
    .filter(([raidId, answer]) => /^[a-zA-Z0-9_-]{1,80}$/.test(String(raidId)) && answer?.name && Number(answer.at) > 0
      && ["ACCEPTED", "TENTATIVE", "DECLINED"].includes(answer.status))
    .slice(0, 100)
    .map(([raidId, answer]) => ({
      raidId: String(raidId), character: String(answer.name), realm, status: String(answer.status),
      ...(["TANK", "HEALER", "DPS"].includes(answer.role) ? { role: String(answer.role) } : {}),
      at: new Date(Number(answer.at) * 1000).toISOString(),
      // Open raids: Lead pressed in game (the addon drops it once the standings show a leader).
      ...(answer.lead === true ? { lead: true } : {}),
      // (11 Dec 2026) Melee or ranged picked on the sign-up panel, and a role the addon guessed (class, talents) the player has not confirmed.
      ...(answer.kind === "M" || answer.kind === "R" ? { kind: answer.kind } : {}),
      ...(answer.guessed === true ? { roleGuessed: true } : {}),
      // (31 Dec 2026) "I'll be late" switched on or off on the sign-up page.
      ...(typeof answer.late === "boolean" ? { late: answer.late } : {})
    }));

  // (31 Dec 2026) Raid answers guildmates gave in game and this PC's addon heard from them (addon Modules/SignupSync.lua): the name is the
  // one the game delivered the message from. The bot takes them from an officer's upload only.
  const relayedAnswers = Object.entries(database.sharedAnswers ?? {})
    .filter(([raidId, answers]) => /^[a-zA-Z0-9_-]{1,80}$/.test(String(raidId)) && answers && typeof answers === "object")
    .flatMap(([raidId, answers]) => Object.entries(answers).map(([name, answer]) => ({ raidId: String(raidId), name: String(name), answer })))
    .filter(({ name, answer }) => name && name.length <= 60 && Number(answer?.at) > 0 && ["ACCEPTED", "TENTATIVE", "DECLINED"].includes(answer.status))
    .sort((a, b) => Number(b.answer.at) - Number(a.answer.at)).slice(0, 200)
    .map(({ raidId, name, answer }) => ({
      raidId, character: name, realm, status: String(answer.status),
      ...(["TANK", "HEALER", "DPS"].includes(answer.role) ? { role: String(answer.role) } : {}),
      at: new Date(Number(answer.at) * 1000).toISOString(),
      ...(answer.lead === true ? { lead: true } : {}),
      ...(answer.kind === "M" || answer.kind === "R" ? { kind: answer.kind } : {}),
      ...(answer.guessed === true ? { roleGuessed: true } : {}),
      ...(typeof answer.late === "boolean" ? { late: answer.late } : {})
    }));

  // (23 Dec 2026) Group finder answers given in game (addon Modules/GroupFinder.lua): Join as a role, or Leave, per group.
  const groupAnswerRows = (rows, max) => rows
    .filter(([groupId, answer]) => /^[a-zA-Z0-9_-]{1,80}$/.test(String(groupId)) && answer?.name && Number(answer.at) > 0 && ["JOIN", "LEAVE"].includes(answer.action))
    .sort(([, a], [, b]) => Number(b.at) - Number(a.at)).slice(0, max)
    .map(([groupId, answer]) => ({
      groupId: String(groupId), character: String(answer.name), realm, action: String(answer.action),
      ...(answer.action === "JOIN" && ["TANK", "HEALER", "DPS"].includes(answer.role) ? { role: String(answer.role) } : {}),
      at: new Date(Number(answer.at) * 1000).toISOString()
    }));
  const groupAnswers = groupAnswerRows(Object.entries(database.groupAnswers ?? {}), 30);
  // (31 Dec 2026) And those guildmates gave, heard by this PC's addon (addon Modules/SignupSync.lua): { [group] = { [name] = click } }, the
  // name being the one the game delivered the message from. The bot takes them from an officer's upload only.
  const relayedGroupAnswers = groupAnswerRows(Object.entries(database.sharedGroupAnswers ?? {})
    .flatMap(([groupId, clicks]) => Object.entries(clicks && typeof clicks === "object" ? clicks : {}).map(([name, click]) => [groupId, { ...click, name }])), 100);

  // (24 Dec 2026) Raid supplies promised in game (addon Modules/RaidSupplies.lua): db.supplyAnswers["raid:item"] = { qty, at, name }.
  const supplyAnswers = Object.entries(database.supplyAnswers ?? {})
    .map(([key, answer]) => ({ match: /^([a-zA-Z0-9_-]{1,80}):(\d{1,7})$/.exec(String(key)), answer }))
    .filter(({ match, answer }) => match && answer?.name && Number(answer.at) > 0 && Number.isInteger(Number(answer.qty)) && Number(answer.qty) >= 0 && Number(answer.qty) <= 200)
    .sort((a, b) => Number(b.answer.at) - Number(a.answer.at)).slice(0, 60)
    .map(({ match, answer }) => ({ raidId: match[1], itemId: Number(match[2]), quantity: Number(answer.qty), character: String(answer.name), realm, at: new Date(Number(answer.at) * 1000).toISOString() }));

  // (23 Dec 2026) New groups posted in game (addon Modules/GroupFinder.lua "Post a group"), until the bot answered them (`done`).
  const cleanText = (value, max) => typeof value === "string" ? value.replace(/[\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
  const groupPostRows = (rows, max) => rows
    .filter(([id, post]) => /^[a-zA-Z0-9_-]{4,40}$/.test(String(id)) && post?.name && Number(post.at) > 0 && post.done !== true
      && typeof post.dungeon === "string" && /^[a-z0-9_-]{1,20}$/.test(post.dungeon))
    .sort(([, a], [, b]) => Number(b.at) - Number(a.at))
    .slice(0, max)
    .map(([id, post]) => {
      const roles = Object.values(post.roles && typeof post.roles === "object" ? post.roles : {}).filter((role) => ["TANK", "HEALER", "DPS"].includes(role));
      const levels = cleanText(post.levels, 9), when = cleanText(post.when, 20), note = cleanText(post.note, 60);
      return {
        id: String(id), character: String(post.name), realm, dungeon: post.dungeon,
        ...(levels ? { levels } : {}), ...(when ? { when } : {}), roles: [...new Set(roles)],
        ...(["TANK", "HEALER", "DPS"].includes(post.role) ? { role: String(post.role) } : {}),
        ...(note ? { note } : {}),
        ...(Number.isInteger(Number(post.size)) && Number(post.size) >= 2 && Number(post.size) <= 40 ? { size: Number(post.size) } : {}),
        // An open raid (dungeon "raid-barrow"): its day and loot method.
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(post.day ?? "")) ? { day: String(post.day) } : {}),
        ...(/^[A-Z0-9_]{1,20}$/.test(String(post.loot ?? "")) ? { loot: String(post.loot) } : {}),
        at: new Date(Number(post.at) * 1000).toISOString()
      };
    });
  const groupPosts = groupPostRows(Object.entries(database.groupPosts ?? {}), 5);
  // (31 Dec 2026) Guildmates' posts heard in game: { [name] = { id, ... } }, one waiting at a time each.
  const relayedGroupPosts = groupPostRows(Object.entries(database.sharedGroupPosts ?? {})
    .filter(([, post]) => typeof post?.id === "string").map(([name, post]) => [post.id, { ...post, name }]), 30);

  // Who can craft what, and profession cooldowns (addon Modules/Recipes.lua).
  const recipeData = buildRecipes(database.recipeBook, realm);

  // SavedVariables key order is arbitrary; the ISO timestamps sort correctly.
  const alts = Object.values(database.myCharacters ?? {})
    .filter((entry) => entry?.name && entry.class)
    .slice(0, 50)
    .map((entry) => exportCharacter({ ...edition, ...entry }, realm, database.roster));
  // Item prices officers set in game (addon Modules/Loot.lua); the bot keeps the newer of this and Discord's.
  const itemPrices = Object.values(database.itemPrices ?? {})
    .filter((entry) => entry?.name && Number.isFinite(Number(entry.gp)) && entry.at)
    .slice(0, 500)
    .map((entry) => ({
      name: String(entry.name).slice(0, 100),
      ...(Number(entry.id) > 0 ? { id: Math.trunc(Number(entry.id)) } : {}),
      gp: Math.max(0, Math.min(100000, Math.trunc(Number(entry.gp)))),
      ...(entry.core ? { coreId: String(entry.core).slice(0, 40) } : {}),
      at: String(entry.at)
    }));
  const exportKeys = Object.keys(database.exports ?? {}).sort();
  const exportedAt = exportKeys.at(-1) ?? new Date().toISOString();
  const syncStats = exportSyncStats(database);
  const identities = normalizeExportIdentities({
    source: "Guilded",
    ...edition,
    exportedAt,
    // The WoW guild this saved data belongs to ("Guild Name-Realm").
    ...(database.guildKey ? { wowGuild: String(database.guildKey) } : {}),
    ...(database.character?.name ? { character: exportCharacter(database.character, realm, database.roster) } : {}),
    // Every character that logged in on this PC for this guild (addon Core.lua, myCharacters):
    // a paired companion links them all to the same Discord member.
    ...(alts.length ? { alts } : {}),
    ...(itemPrices.length ? { itemPrices } : {}),
    transactions,
    epgpTransactions,
    addonVersion: database.addonVersion ?? null,
    readiness: [
      ...Object.values(database.readiness ?? {}).map((entry) => ({ ...entry, realm })),
      ...peerReadiness
    ],
    attunements,
    ...(characters.length ? { characters } : {}),
    ...(database.consumeScan?.players ? {
      consumeScan: {
        at: String(database.consumeScan.at ?? exportedAt),
        by: String(database.consumeScan.by ?? ""),
        players: Object.values(database.consumeScan.players).map((player) => ({
          character: String(player.character),
          realm: String(player.realm || realm),
          flask: player.flask ? String(player.flask) : undefined,
          elixirs: Object.values(player.elixirs ?? {}).map(String),
          food: player.food ? String(player.food) : undefined,
          weapon: player.weapon ? String(player.weapon) : undefined
        }))
      }
    } : {}),
    ...(reserves ? { reserves: { ...reserves, at: reserves.at ?? exportedAt } } : {}),
    ...(recipeData.recipes.length ? { recipes: recipeData.recipes, recipeNames: recipeData.recipeNames } : {}),
    ...(recipeData.cooldowns.length ? { cooldowns: recipeData.cooldowns } : {}),
    ...(calendarEvents.length ? { calendarEvents } : {}),
    ...(calendarScannedAt ? { calendarScannedAt } : {}),
    ...(signupAnswers.length ? { signupAnswers } : {}),
    ...(relayedAnswers.length ? { relayedAnswers } : {}),
    ...(groupAnswers.length ? { groupAnswers } : {}),
    ...(groupPosts.length ? { groupPosts } : {}),
    ...(relayedGroupAnswers.length ? { relayedGroupAnswers } : {}),
    ...(relayedGroupPosts.length ? { relayedGroupPosts } : {}),
    ...(supplyAnswers.length ? { supplyAnswers } : {}),
    raids,
    loot,
    dungeonRuns,
    ...(battlegroundReports.length ? { battlegroundReports } : {}),
    ...(duelResults.length ? { duelResults } : {}),
    ...(externalDuels.length ? { externalDuels } : {}),
    ...(carriedRecords.length ? { carriedRecords } : {}),
    ...(probes ? { probes } : {}),
    ...(milestones.length ? { milestones } : {}),
    ...(hardcore.length ? { hardcore } : {}),
    ...guildData,
    ...guildBank,
    ...craftOrders,
    ...inviteReports,
    ...guildMap,
    ...worldPvp,
    ...(raidKills.length ? { raidKills } : {}),
    ...(raidPulls.length ? { raidPulls } : {}),
    ...(raidLockouts.length ? { raidLockouts } : {})
  }, edition.gameEdition, realm);
  return syncStats ? { ...identities, syncStats } : identities;
}

// Guild sync counters (addon Modules/CatchUp.lua, 9.0): numbers and two dates, never names. The
// companion shows them in its support summary and does not upload them (engine.mjs).
export function exportSyncStats(database) {
  const saved = database?.syncStats;
  if (!saved || typeof saved !== "object") return null;
  const count = (v) => Number.isSafeInteger(v) && v >= 0 && v < 1e12 ? v : 0;
  const epoch = (v) => Number.isSafeInteger(v) && v > 1_600_000_000 && v < 4_102_444_800;
  const fields = ["sent", "bytes", "received", "receivedBytes", "held", "relayedIn", "relayedOut", "rounds", "acksSent", "acksHeard"];
  const stats = Object.fromEntries(fields.map((field) => [field, count(saved[field])]));
  if (epoch(saved.since)) stats.since = new Date(saved.since * 1000).toISOString();
  if (epoch(saved.lastCatchUpAt)) stats.lastCatchUpAt = new Date(saved.lastCatchUpAt * 1000).toISOString();
  return stats;
}

// Private self-reports only: whitelist the protocol rather than forwarding arbitrary
// SavedVariables fields (which could contain other players or stale consent).
export function exportBattlegroundReports(database) {
  const edition = gameEditionOf(database.character ?? database);
  if (!GAME_EDITIONS.includes(edition)) return [];
  const d = database?.battleground;
  if (!d || typeof d.reports !== "object" || !d.reports) return [];
  const text = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
  const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
  return Object.values(d.reports).filter(r => r && r.version === 1 && r.edition === edition
    && r.adapter === `${edition}-postmatch-v1` && r.realmType === "normal" && r.postmatch === true && r.consent === true
    && text(r.character, 80) && (r.realm === "" || text(r.realm, 100))
    && typeof r.reportId === "string" && /^[a-zA-Z0-9_:-]{8,100}$/.test(r.reportId)
    && ["casual", "rated", "blitz"].includes(r.mode) && text(r.bracket, 30)
    && integer(r.mapId, 1, 1000000) && integer(r.endedAt, 1, 4102444800)
    && integer(r.durationSeconds, 0, 14400) && ["win", "loss", "draw", "unknown"].includes(r.outcome)
    && ["complete", "backfill", "early-exit", "unknown"].includes(r.presence) && typeof r.reloaded === "boolean")
    .sort((a, b) => b.endedAt - a.endedAt).slice(0, 100).map(r => ({
      version: 1, reportId: r.reportId, adapter: r.adapter, edition: r.edition,
      character: r.character, realm: r.realm, realmType: "normal", mode: r.mode,
      mapId: r.mapId, bracket: r.bracket, endedAt: r.endedAt, durationSeconds: r.durationSeconds,
      outcome: r.outcome, presence: r.presence, reloaded: r.reloaded, postmatch: true, consent: true
    }));
}

// Guild duels the addon recorded (Modules/Duels.lua): who beat whom and when, nothing else. The bot checks that
// both are guild members and that the uploader is one of them. Whitelisted field by field.
export function exportDuelResults(database) {
  const results = database?.duels?.results;
  if (!results || typeof results !== "object") return [];
  // eslint-disable-next-line no-control-regex
  const name = (v) => typeof v === "string" && v.length > 0 && v.length <= 80 && !/[|\u0000-\u001f]/.test(v);
  return Object.values(results)
    .filter((r) => r && name(r.winner) && name(r.loser) && r.winner !== r.loser && Number.isSafeInteger(r.at) && r.at > 0 && r.at < 4102444800
      && (r.reason === "knockout" || r.reason === "retreat"))
    .sort((a, b) => b.at - a.at || (a.winner < b.winner ? -1 : a.winner > b.winner ? 1 : 0))
    .map((r) => ({ winner: r.winner, loser: r.loser, at: r.at, reason: r.reason,
      // Character ids of both sides when the addon knew them (stage B); the bot ignores unreadable ones.
      ...(characterId(r.wid) ? { winnerId: characterId(r.wid) } : {}), ...(characterId(r.lid) ? { loserId: characterId(r.lid) } : {}),
      ...duelMeasurements(r) }));
}

// (9.5) What each side's own addon measured of a duel: its own health going down and up (no combat log on WoW Forever), the lowest
// health and the health left. Whole numbers in range only; anything else is left out (the bot keeps unknown as null).
function duelMeasurements(r) {
  const whole = (v, min, max) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : undefined);
  const out = {};
  const dur = whole(r.dur, 3, 1800);
  if (dur !== undefined) out.durationSec = dur;
  for (const [side, word] of [["w", "winner"], ["l", "loser"]]) {
    const s = r.stats && typeof r.stats === "object" ? r.stats[side] : undefined;
    if (!s || typeof s !== "object") continue;
    const set = (key, value) => { if (value !== undefined) out[`${word}${key}`] = value; };
    set("DamageTaken", whole(s.taken, 0, 10_000_000));
    set("Healing", whole(s.heal, 0, 10_000_000));
    set("LowestHealth", whole(s.low, 0, 100));
    set("HealthLeft", whole(s.left, 0, 100));
  }
  return out;
}

// Duels the addon recorded against players outside the guild (Modules/Duels.lua `external`), for the global ladder. Field by field:
// anything not in the list is dropped, and a record with an impossible value is left out whole (docs/DUEL_RATING_ADDON_SPEC.md section 8).
export function exportExternalDuels(database) {
  const records = database?.duels?.external;
  if (!records || typeof records !== "object") return [];
  // eslint-disable-next-line no-control-regex
  const text = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max && !/[| -]/.test(v);
  const int = (v, low, high) => Number.isSafeInteger(v) && v >= low && v <= high;
  const hex16 = (v) => typeof v === "string" && /^[0-9a-f]{16}$/.test(v);
  const out = [];
  for (const r of Object.values(records)) {
    if (!r || !text(r.winner, 80) || !text(r.loser, 80) || r.winner.toLowerCase() === r.loser.toLowerCase()) continue;
    if (!int(r.at, 1, 4102444799) || (r.reason !== "knockout" && r.reason !== "retreat") || (r.side !== "winner" && r.side !== "loser")) continue;
    const row = { winner: r.winner, loser: r.loser, winnerRealm: text(r.winnerRealm, 60) ? r.winnerRealm : "", loserRealm: text(r.loserRealm, 60) ? r.loserRealm : "", at: r.at, reason: r.reason, side: r.side };
    for (const key of ["winnerClass", "loserClass"]) if (text(r[key], 30)) row[key] = r[key];
    for (const key of ["winnerLevel", "loserLevel"]) if (int(r[key], 1, 60)) row[key] = r[key];
    for (const key of ["winnerGuild", "loserGuild", "zone"]) if (text(r[key], 80)) row[key] = r[key];
    if (int(r.durationSec, 3, 1800)) row.durationSec = r.durationSec;
    if (int(r.seq, 1, 2_000_000_000)) row.seq = r.seq;
    if (typeof r.nonce === "string" && /^[0-9a-f]{8,64}$/.test(r.nonce)) row.nonce = r.nonce;
    if (hex16(r.prev)) row.prev = r.prev;
    if (hex16(r.chain)) row.chain = r.chain;
    const e = r.evidence;
    if (e && typeof e === "object") {
      const evidence = {};
      for (const key of ["countdownAt", "startAt", "endAt"]) if (int(e[key], 1, 4102444799)) evidence[key] = e[key];
      for (const key of ["zoneWinner", "zoneLoser"]) if (text(e[key], 80)) evidence[key] = e[key];
      if (Object.keys(evidence).length > 0) row.evidence = evidence;
    }
    out.push(row);
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 200);
}

// The guild bank (addon Modules/GuildBank.lua, 9.0): the last contents and gold, the gold history
// and the game's item and money logs. Whitelisted field by field (docs/GUILD_BANK_LEDGER.md).
export function exportGuildBank(database) {
  const epoch = (v) => Number.isSafeInteger(v) && v > 1_600_000_000 && v < 4_102_444_800;
  const name = (v) => typeof v === "string" && v.length > 0 && v.length <= 80 && !/[|\p{Cc}]/u.test(v);
  const kind = (v) => typeof v === "string" && /^[A-Za-z]{1,20}$/.test(v);
  const copper = (v) => Number.isSafeInteger(v) && v >= 0 && v < 1e13;
  const label = (v, max) => typeof v === "string" && v.trim() ? v.trim().replace(/[|\p{Cc}]/gu, " ").slice(0, max) : undefined;
  const bank = {};
  const snap = database?.guildBank;
  if (snap && typeof snap === "object" && snap.tabs && typeof snap.tabs === "object") {
    const at = typeof snap.at === "string" ? Date.parse(snap.at) : NaN;
    // The addon saves tabs[1..n], a Lua list: readDatabase gives a JS array, whose keys start at 0 (E2E check 3 Dec 2026: tab 1 was
    // dropped and every other tab was shown one lower). A keyed table (tabs[2] without tabs[1]) stays an object and keeps its keys.
    const tabs = Object.entries(snap.tabs).flatMap(([tab, info]) => {
      const index = Array.isArray(snap.tabs) ? Number(tab) + 1 : Math.trunc(Number(tab));
      if (!Number.isInteger(index) || index < 1 || index > 8 || !info || typeof info !== "object") return [];
      const items = Object.entries(info.items ?? {}).flatMap(([id, item]) => {
        const itemId = Math.trunc(Number(id)), count = Math.trunc(Number(item?.count));
        const quality = Number.isInteger(item?.q) && item.q >= 0 && item.q <= 7 ? { q: item.q } : {};
        return itemId > 0 && count > 0 ? [{ id: itemId, name: label(item?.name, 100) ?? `Item ${itemId}`, count: Math.min(count, 1_000_000), ...quality }] : [];
      }).slice(0, 200);
      return [{ tab: index, name: label(info.name, 40) ?? `Tab ${index}`, items }];
    });
    if (Number.isFinite(at) && tabs.length) bank.contents = { at: Math.floor(at / 1000), ...(copper(snap.money) ? { money: snap.money } : {}), tabs };
  }
  const log = database?.guildBankLog;
  const list = (value) => Object.values(value ?? {});
  const gold = list(log?.gold).filter((p) => p && epoch(p.at) && copper(p.money)).map((p) => ({ at: p.at, money: p.money })).slice(-400);
  if (gold.length) bank.gold = gold;
  const items = list(log?.items).filter((l) => l && kind(l.type) && name(l.name) && Number.isInteger(l.item) && l.item > 0 && epoch(Math.trunc(Number(l.at))))
    .map((l) => ({ type: l.type, name: l.name, itemId: l.item, ...(label(l.itemName, 100) ? { itemName: label(l.itemName, 100) } : {}),
      count: Math.max(1, Math.min(1_000_000, Math.trunc(Number(l.count)) || 1)), ...(Number.isInteger(l.tab) ? { tab: l.tab } : {}),
      ...(Number.isInteger(l.tab2) ? { tab2: l.tab2 } : {}), at: Math.trunc(Number(l.at)) }))
    .sort((a, b) => b.at - a.at).slice(0, 1000);
  if (items.length) bank.itemLog = items;
  const money = list(log?.money).filter((l) => l && kind(l.type) && name(l.name) && copper(l.amount) && epoch(Math.trunc(Number(l.at))))
    .map((l) => ({ type: l.type, name: l.name, amount: l.amount, at: Math.trunc(Number(l.at)) })).sort((a, b) => b.at - a.at).slice(0, 1000);
  if (money.length) bank.moneyLog = money;
  // 9.1: requests made in game (/guilded gbank request), this member's own; the bot keeps each ref once.
  const requests = list(database?.bankRequests).filter((r) => r && typeof r.ref === "string" && /^[A-Za-z0-9-]{6,40}$/.test(r.ref) && label(r.item, 100))
    .map((r) => ({ ref: r.ref, item: label(r.item, 100), ...(Number.isSafeInteger(r.itemId) && r.itemId > 0 ? { itemId: r.itemId } : {}),
      count: Math.max(1, Math.min(1000, Math.trunc(Number(r.count)) || 1)) })).slice(0, 10);
  return { ...(Object.keys(bank).length ? { guildBank: bank } : {}), ...(requests.length ? { bankRequests: requests } : {}) };
}

// Crafting orders in game (addon Modules/CraftOrders.lua, docs/plans/CRAFTING_ORDERS.md): this player's own
// claims, finishes and give-backs (db.craftOrders.actions, one per order) and guildmates' heard on GUILD
// (db.craftOrders.heard, with the sender as the game reported it). Whitelisted field by field.
export function exportCraftOrders(database) {
  const epoch = (v) => Number.isSafeInteger(v) && v > 1_600_000_000 && v < 4_102_444_800;
  const orderId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{6,40}$/.test(v);
  const name = (v) => typeof v === "string" && v.trim().length > 1 && v.length <= 80 && !/[|\p{Cc}]/u.test(v);
  const action = (v) => v === "claim" || v === "done" || v === "release" || v === "cancel";
  const state = database?.craftOrders && typeof database.craftOrders === "object" ? database.craftOrders : {};
  const row = (v) => v && orderId(v.order) && action(v.action) && name(v.character) && epoch(v.at);
  const own = Object.values(state.actions ?? {}).filter(row).sort((a, b) => a.at - b.at).slice(-30)
    .map((v) => ({ order: v.order, action: v.action, character: v.character, at: v.at }));
  const heard = Object.values(state.heard ?? {}).filter((v) => row(v) && name(v.name)).sort((a, b) => b.at - a.at).slice(0, 100)
    .map((v) => ({ order: v.order, action: v.action, character: v.character, at: v.at, name: v.name }));
  // Requests made in game: this player's own (db.craftOrders.requests, by ref) and guildmates' heard on GUILD
  // (db.craftOrders.heardRequests, with the sender). The bot checks every row again and never reads an id from them.
  const text = (v, max) => typeof v === "string" ? v.replace(/[|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
  const request = (v) => v && typeof v.ref === "string" && orderId(v.ref) && text(v.item, 100).length >= 2 && name(v.character) && epoch(v.at);
  const shape = (v) => ({
    ref: v.ref, item: text(v.item, 100), character: v.character, at: v.at,
    ...(Number.isInteger(v.key) && v.key !== 0 && Math.abs(v.key) <= 9_999_999 ? { key: v.key } : {}),
    ...(text(v.prof, 40) ? { prof: text(v.prof, 40) } : {}),
    ...(Number.isInteger(v.qty) && v.qty >= 1 && v.qty <= 200 ? { qty: v.qty } : {}),
    ...(text(v.note, 300) ? { note: text(v.note, 300) } : {}),
    ...(v.mats === true ? { mats: true } : {}),
    ...(name(v.asked) ? { asked: v.asked.trim().slice(0, 60) } : {})
  });
  const requests = Object.values(state.requests ?? {}).filter(request).sort((a, b) => a.at - b.at).slice(-20).map(shape);
  const heardRequests = Object.values(state.heardRequests ?? {}).filter((v) => request(v) && name(v.name)).sort((a, b) => b.at - a.at).slice(0, 60)
    .map((v) => ({ ...shape(v), name: v.name }));
  return {
    ...(own.length ? { craftOrderActions: own } : {}), ...(heard.length ? { craftOrderRelayActions: heard } : {}),
    ...(requests.length ? { craftOrderRequests: requests } : {}), ...(heardRequests.length ? { craftOrderRelayRequests: heardRequests } : {})
  };
}

// Invite requests (addon Modules/InviteQueue.lua, db.inviteReports, keyed by the bot's request id): how many invites this
// officer sent, what the game answered last (declined / inguild / notfound) and whether the row was removed. The bot checks
// every row again and only applies them to this server's own requests.
export function exportInviteReports(database) {
  const epoch = (v) => Number.isSafeInteger(v) && v > 1_600_000_000 && v < 4_102_444_800;
  const reports = Object.entries(database?.inviteReports && typeof database.inviteReports === "object" ? database.inviteReports : {})
    .filter(([id, v]) => /^[A-Za-z0-9_-]{8,40}$/.test(id) && v && typeof v === "object" && epoch(Math.trunc(Number(v.at))))
    .map(([id, v]) => ({ id, sent: Math.max(0, Math.min(999, Math.trunc(Number(v.sent)) || 0)), at: Math.trunc(Number(v.at)),
      ...(v.state === "declined" || v.state === "inguild" || v.state === "notfound" ? { state: v.state } : {}), ...(v.removed === true ? { removed: true } : {}) }))
    .sort((a, b) => b.at - a.at).slice(0, 60);
  return reports.length ? { inviteReports: reports } : {};
}

// Track M phone map (addon Modules/GuildMap.lua and Modules/CallForHelp.lua): this player's own
// last-seen outdoor positions (db.mapSeen, one per character, plus a short db.mapTrail) and their own
// calls for help (db.helpCalls). Whitelisted field by field; the bot keeps them only for the uploader
// and only while they share (src/services/guild-map.ts).
export function exportGuildMap(database) {
  const text = (v, max) => typeof v === "string" && v.trim() ? v.trim().replace(/[|\p{Cc}]/gu, " ").slice(0, max) : undefined;
  const share = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * 10000) / 10000 : undefined;
  const id = (v) => Number.isInteger(v) && v > 0 && v < 100000 ? v : undefined;
  const at = (v) => Number.isInteger(v) && v > 1_600_000_000 && v < 4_000_000_000 ? v : undefined;
  const place = (row) => {
    const out = {};
    const mapId = id(row.m), x = share(row.x), y = share(row.y);
    if (mapId && x !== undefined && y !== undefined) Object.assign(out, { mapId, x, y });
    const continentId = id(row.c), cx = share(row.cx), cy = share(row.cy);
    if (out.mapId && continentId && cx !== undefined && cy !== undefined) Object.assign(out, { continentId, cx, cy, ...(text(row.cn, 60) ? { continent: text(row.cn, 60) } : {}) });
    return out;
  };
  const sightings = new Map();
  const add = (character, row) => {
    const name = text(character, 80), when = row && at(row.at), zone = row && text(row.z, 60);
    if (!name || !when || !zone) return;
    const where = place(row);
    if (!where.mapId) return;
    const key = `${name}|${when}`;
    if (!sightings.has(key)) sightings.set(key, { character: name, zone, ...where, at: when });
  };
  for (const [character, row] of Object.entries(database?.mapSeen ?? {})) add(character, row);
  for (const row of Object.values(database?.mapTrail ?? {})) if (row && typeof row === "object") add(row.n, row);
  const mapSightings = [...sightings.values()].sort((a, b) => a.at - b.at).slice(-60);
  const helpCalls = Object.values(database?.helpCalls ?? {}).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const ref = typeof row.id === "string" && /^[A-Za-z0-9-]{1,40}$/.test(row.id) ? row.id : undefined;
    const character = text(row.n, 80), when = at(row.at);
    if (!ref || !character || !when) return [];
    const attackers = Object.values(row.a ?? {}).flatMap((a) => {
      const name = a && text(a.n, 40);
      if (!name) return [];
      const level = Number.isInteger(a.l) && a.l >= 0 && a.l <= 100 ? { level: a.l } : {};
      return [{ name, ...(text(a.c, 20) ? { class: text(a.c, 20) } : {}), ...level }];
    }).slice(0, 3);
    return [{ ref, character, zone: text(row.z, 60) ?? "", ...(text(row.sz, 60) ? { subzone: text(row.sz, 60) } : {}), ...place(row),
      attackers, at: when, ...(at(row.clr) ? { clearedAt: at(row.clr) } : {}) }];
  }).sort((a, b) => a.at - b.at).slice(-10);
  return { ...(mapSightings.length ? { mapSightings } : {}), ...(helpCalls.length ? { helpCalls } : {}) };
}

// World PvP counters (addon Modules/WorldPvP.lua, db.worldPvp): this week's kills, defends and calls answered, and the last
// 30 kills (victim and time only, for the repeat-victim cap), and this week's death count (never who killed: no enemy name, class or zone list leaves the PC). The bot caps and checks them
// (src/services/world-pvp.ts).
export function exportWorldPvp(database) {
  const state = database?.worldPvp;
  if (!state || typeof state !== "object") return {};
  const count = (v) => Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : 0;
  const recent = Object.values(state.recent ?? {}).flatMap((row) => {
    const n = row && typeof row.n === "string" ? row.n.replace(/[|\p{Cc}]/gu, " ").trim().slice(0, 40) : "";
    return n && Number.isInteger(row.at) && row.at > 1_600_000_000 && row.at < 4_000_000_000 ? [{ n, at: row.at, ...(row.d === 1 ? { d: 1 } : {}) }] : [];
  }).slice(-30);
  // This week, and the week before when the player's session crossed the Tuesday reset (addon worldPvp.prev): the bot takes
  // the last two weeks and keeps the larger number.
  const block = (weekKey, week) => {
    if (!week || typeof week !== "object" || !Number.isInteger(weekKey) || weekKey < 0) return [];
    const kills = count(week.kills), defends = count(week.defends), responded = count(week.responded), deaths = count(week.deaths);
    return kills || defends || responded || deaths ? [{ weekKey, kills, defends, responded, deaths, recent }] : [];
  };
  const blocks = [...block(state.weekKey, state.week), ...block(state.prev?.weekKey, state.prev?.week)];
  // Kills and deaths with their place (the newest 300, no enemy name): kept in the export, sent only to a bot that announced "pvp-events"
  // (companion/delta.mjs removes them otherwise, so an older bot gets exactly what it always did).
  const pvpEvents = exportPvpEvents(state.events);
  return { ...(blocks.length ? { worldPvp: blocks } : {}), ...(pvpEvents.length ? { pvpEvents } : {}) };
}

// Raid boss kills (addon Modules/RaidProgress.lua, db.raidProgress.kills): the newest 60, field by field. The bot checks them again
// (src/services/raid-progress.ts); an older bot ignores the unknown field.
export const RAID_KILLS_MAX = 60;
export function exportRaidKills(database) {
  const kills = database?.raidProgress?.kills;
  if (!kills || typeof kills !== "object") return [];
  const text = (v, max) => typeof v === "string" ? v.replace(/[|\p{Cc}]/gu, " ").trim().slice(0, max) : "";
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max ? v : null;
  const out = [];
  for (const row of Object.values(kills)) {
    if (!row || typeof row !== "object") continue;
    const at = int(row.at, 1_600_000_000, 4_000_000_000), instanceId = int(row.instanceId, 1, 1_000_000), encounterId = int(row.encounterId, 1, 10_000_000);
    const ref = text(row.ref, 80), instance = text(row.instance, 60);
    const groupSize = int(row.groupSize, 1, 40), guildCount = int(row.guildCount, 0, 40);
    if (!at || !instanceId || !encounterId || !ref || !instance || !groupSize || guildCount === null) continue;
    const names = Array.isArray(row.guildNames) ? row.guildNames.map((n) => text(n, 40)).filter(Boolean).slice(0, 40) : [];
    out.push({
      ref, instanceId, instance, encounterId, boss: text(row.boss, 60), difficultyId: int(row.difficultyId, 0, 1000) ?? 0,
      ...(text(row.difficulty, 30) ? { difficulty: text(row.difficulty, 30) } : {}), groupSize, guildCount, guildNames: names, at,
      ...(int(row.durationSec, 1, 21_600) ? { durationSec: row.durationSec } : {}), ...(text(row.reporter, 40) ? { reporter: text(row.reporter, 40) } : {}),
      ...(raidComposition(row.comp) ? { comp: raidComposition(row.comp) } : {})
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, RAID_KILLS_MAX);
}

// (10 Dec 2026) A raid boss's pulls this PC saw (addon RaidProgress.lua, db.raidProgress.pulls): wipes, the longest pull, the lowest boss
// health a wipe reached (0..1), and the guild make-up of the last pull. An older bot ignores the field.
export const RAID_PULLS_MAX = 60;
export function exportRaidPulls(database) {
  const pulls = database?.raidProgress?.pulls;
  if (!pulls || typeof pulls !== "object") return [];
  const text = (v, max) => typeof v === "string" ? v.replace(/[|\p{Cc}]/gu, " ").trim().slice(0, max) : "";
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max ? v : null;
  const out = [];
  for (const row of Object.values(pulls)) {
    if (!row || typeof row !== "object") continue;
    const instanceId = int(row.instanceId, 1, 1_000_000), encounterId = int(row.encounterId, 1, 10_000_000), instance = text(row.instance, 60);
    const wipes = int(row.wipes, 0, 1000), firstAt = int(row.firstAt, 1_600_000_000, 4_000_000_000), lastAt = int(row.lastAt, 1_600_000_000, 4_000_000_000);
    const groupSize = int(row.groupSize, 1, 40), guildCount = int(row.guildCount, 0, 40);
    if (!instanceId || !encounterId || !instance || !wipes || !firstAt || !lastAt || firstAt > lastAt || !groupSize || guildCount === null) continue;
    const bestPct = typeof row.bestPct === "number" && row.bestPct >= 0 && row.bestPct <= 1 ? Math.round(row.bestPct * 1000) / 1000 : null;
    out.push({
      instanceId, instance, encounterId, boss: text(row.boss, 60), difficultyId: int(row.difficultyId, 0, 1000) ?? 0, wipes,
      ...(int(row.longestSec, 1, 21_600) ? { longestSec: row.longestSec } : {}), ...(bestPct !== null ? { bestPct } : {}),
      firstAt, lastAt, groupSize, guildCount,
      guildNames: Array.isArray(row.guildNames) ? row.guildNames.map((n) => text(n, 40)).filter(Boolean).slice(0, 40) : []
    });
  }
  return out.sort((a, b) => b.lastAt - a.lastAt).slice(0, RAID_PULLS_MAX);
}

// (10 Dec 2026) Raid lockouts of this account's characters (addon RaidProgress.lua, db.raidProgress.lockouts[character]): which raid,
// bosses killed of how many, and when it resets. Read by each character's own addon at login, so one row per character.
export const RAID_LOCKOUT_CHARACTERS = 20;
export function exportRaidLockouts(database) {
  const lockouts = database?.raidProgress?.lockouts;
  if (!lockouts || typeof lockouts !== "object") return [];
  const text = (v, max) => typeof v === "string" ? v.replace(/[|\p{Cc}]/gu, " ").trim().slice(0, max) : "";
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max ? v : null;
  const out = [];
  for (const [character, entry] of Object.entries(lockouts)) {
    const name = text(character, 40), at = int(entry?.at, 1_600_000_000, 4_000_000_000);
    if (!name || !at) continue;
    const rows = Object.values(entry.rows ?? {}).slice(0, 20).flatMap((row) => {
      const instanceId = int(row?.instanceId, 1, 1_000_000), instance = text(row?.instance, 60), killed = int(row?.killed, 0, 40), total = int(row?.total, 1, 40), resetAt = int(row?.resetAt, 1_600_000_000, 4_000_000_000);
      return instanceId && instance && killed !== null && total && killed <= total && resetAt ? [{ instanceId, instance, difficultyId: int(row.difficultyId, 0, 1000) ?? 0, killed, total, resetAt }] : [];
    });
    out.push({ character: name, at, rows });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, RAID_LOCKOUT_CHARACTERS);
}

// (9.5.12) The raid's make-up the addon saw at the kill: { classes: { WARRIOR: 3, ... }, roles: { TANK: 2, HEALER: 6, DPS: 12 } }.
// Only known class files and roles with counts 1..40 are kept; nothing when neither is left. An older bot ignores the field.
const RAID_CLASSES = new Set(["WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "SHAMAN", "MAGE", "WARLOCK", "DRUID", "DEATHKNIGHT", "MONK", "DEMONHUNTER", "EVOKER"]);
const RAID_ROLES = new Set(["TANK", "HEALER", "DPS"]);
export function raidComposition(comp) {
  if (!comp || typeof comp !== "object") return null;
  const counts = (table, allowed) => {
    const out = {};
    if (!table || typeof table !== "object") return out;
    for (const [name, count] of Object.entries(table)) if (allowed.has(name) && Number.isSafeInteger(count) && count >= 1 && count <= 40) out[name] = count;
    return out;
  };
  const classes = counts(comp.classes, RAID_CLASSES), roles = counts(comp.roles, RAID_ROLES);
  return Object.keys(classes).length || Object.keys(roles).length ? { classes, roles } : null;
}

export const PVP_EVENTS_FEATURE = "pvp-events";
export const PVP_EVENTS_MAX = 500;
// { k: "kill" | "death", t: unix seconds, m: uiMapID, s: stable id (below 2^31), x, y } (x and y only when both are known, 0..1 with 4 decimals), newest last.
export function exportPvpEvents(events) {
  if (!events || typeof events !== "object") return [];
  const out = [];
  for (const e of Object.values(events)) {
    if (!e || (e.k !== "kill" && e.k !== "death") || !Number.isSafeInteger(e.t) || e.t <= 1_600_000_000 || e.t >= 4_000_000_000) continue;
    if (!Number.isSafeInteger(e.m) || e.m <= 0 || e.m > 100_000) continue;
    const row = { k: e.k, t: e.t, m: e.m, s: Number.isSafeInteger(e.s) && e.s > 0 && e.s < 2_147_483_648 ? e.s : e.t % 2_000_000_000 };
    if (typeof e.x === "number" && typeof e.y === "number" && e.x >= 0 && e.x <= 1 && e.y >= 0 && e.y <= 1 && Number.isFinite(e.x) && Number.isFinite(e.y)) {
      row.x = Math.round(e.x * 10000) / 10000;
      row.y = Math.round(e.y * 10000) / 10000;
      if (e.a === 1) row.a = 1; // approximate: the last position seen before the game refused it
    }
    if (e.k === "death") {
      // Who killed me (ROADMAP E5, the guild chose to keep the name) and the zone's own name, for the gank log.
      const text = (v) => (typeof v === "string" && !/[|\p{Cc}]/u.test(v) ? v.trim().slice(0, 40) : "");
      if (text(e.w)) row.w = text(e.w);
      if (text(e.z)) row.z = text(e.z);
    }
    out.push(row);
  }
  return out.sort((a, b) => a.t - b.t).slice(-PVP_EVENTS_MAX);
}

// What the game shows every member about the whole guild (addon Modules/GuildSnapshot.lua and
// Modules/GuildLog.lua): the roster with levels, classes, ranks and last online, the guild event
// log, the MOTD and info text. Whitelisted field by field; notes are never read by the addon.
export function exportGuildData(database) {
  const out = {};
  const name = (v) => typeof v === "string" && v.length > 0 && v.length <= 80 && !/[|\p{Cc}]/u.test(v);
  const epoch = (v) => Number.isSafeInteger(v) && v > 1_600_000_000 && v < 4_102_444_800;
  const snap = database?.guildSnapshot;
  if (snap && typeof snap === "object" && epoch(snap.at) && snap.members && typeof snap.members === "object") {
    const members = Object.entries(snap.members).filter(([key, m]) => name(key) && m && typeof m === "object").slice(0, 1000).map(([key, m]) => ({
      name: key,
      ...(Number.isInteger(m.level) && m.level >= 1 && m.level <= 100 ? { level: m.level } : {}),
      ...(typeof m.class === "string" && /^[A-Z]{1,20}$/.test(m.class) ? { class: m.class } : {}),
      ...(typeof m.rankName === "string" && m.rankName.trim() ? { rankName: m.rankName.trim().slice(0, 60) } : {}),
      ...(Number.isInteger(m.rankIndex) && m.rankIndex >= 0 && m.rankIndex < 20 ? { rankIndex: m.rankIndex } : {}),
      ...(typeof m.guid === "string" && /^Player-[^-]*-[0-9A-Fa-f]+$/.test(m.guid) && m.guid.length <= 40 ? { guid: m.guid } : {}),
      ...(characterId(m.id) ? { id: characterId(m.id) } : {}),
      online: m.online === true,
      ...(epoch(m.lastOnline) ? { lastOnline: m.lastOnline } : {})
    }));
    if (members.length) out.guildRoster = { at: snap.at, complete: snap.complete === true, members };
    const text = (v, max) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
    if (text(snap.motd, 255) !== undefined || text(snap.info, 1000) !== undefined) {
      out.guildInfo = { at: epoch(snap.textAt) ? snap.textAt : snap.at, ...(text(snap.motd, 255) !== undefined ? { motd: text(snap.motd, 255) } : {}), ...(text(snap.info, 1000) !== undefined ? { info: text(snap.info, 1000) } : {}) };
    }
  }
  const kinds = new Set(["invite", "join", "promote", "demote", "remove", "quit"]);
  const events = Object.values(database?.guildLog?.events ?? {})
    .filter((e) => e && kinds.has(e.type) && name(e.p1) && (e.p2 === undefined || e.p2 === null || name(e.p2)) && epoch(Math.trunc(Number(e.at))))
    .map((e) => ({ type: e.type, actor: e.p1, ...(name(e.p2) ? { target: e.p2 } : {}), ...(typeof e.rank === "string" && e.rank.trim() ? { rank: e.rank.trim().slice(0, 60) } : {}), at: Math.trunc(Number(e.at)) }))
    .sort((a, b) => b.at - a.at).slice(0, 500);
  if (events.length) out.guildEvents = events;
  return out;
}

// The text of an in-game achievement row (kind "ach"): name, description, category and points as the client showed them.
const clean = (value, max) => typeof value === "string" ? value.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
function achievementText(row) {
  const out = {};
  const label = clean(row.label, 80), desc = clean(row.desc, 200), category = clean(row.category, 60);
  if (label) out.label = label;
  if (desc) out.desc = desc;
  if (category) out.category = category;
  if (Number.isSafeInteger(row.points) && row.points >= 0 && row.points <= 1000) out.points = row.points;
  return out;
}

// 10.1 Hardcore death cards (Modules/Hardcore.lua, db.hardcore): the player's own Hardcore characters, their time played and their death
// (level, zone, killer). Nothing at all when the member turned it off (/guilded hardcore off). The bot decides what Discord sees.
const HARDCORE_MAX = 40;
const hardcoreText = (value, max) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;
const hardcoreStamp = (value) => Number.isSafeInteger(value) && value > 1_000_000_000 && value < 4_102_444_800 ? value : undefined;
export function exportHardcore(database) {
  const state = database?.hardcore;
  if (!state || typeof state !== "object" || state.off === true || !state.chars || typeof state.chars !== "object") return [];
  const out = [];
  for (const entry of Object.values(state.chars)) {
    const name = hardcoreText(entry?.name, 40), first = hardcoreStamp(entry?.first);
    if (!name || !first) continue;
    const level = Number.isSafeInteger(entry.level) && entry.level >= 1 && entry.level <= 80 ? entry.level : undefined;
    const played = Number.isSafeInteger(entry.played) && entry.played >= 0 && entry.played < 1_000_000_000 ? entry.played : undefined;
    const died = hardcoreStamp(entry.died);
    const dlevel = Number.isSafeInteger(entry.dlevel) && entry.dlevel >= 1 && entry.dlevel <= 80 ? entry.dlevel : undefined;
    const className = typeof entry.class === "string" && /^[A-Z]{3,20}$/.test(entry.class) ? entry.class : undefined;
    out.push({
      character: name, realm: hardcoreText(entry.realm, 60) ?? "", firstSeen: first,
      ...(hardcoreStamp(entry.last) ? { lastSeen: entry.last } : {}),
      ...(className ? { className } : {}), ...(level ? { level } : {}), ...(played !== undefined ? { played } : {}),
      ...(died ? { died, ...(dlevel ? { diedLevel: dlevel } : {}), ...(hardcoreText(entry.zone, 60) ? { zone: hardcoreText(entry.zone, 60) } : {}),
        ...(hardcoreText(entry.killer, 60) ? { killer: hardcoreText(entry.killer, 60) } : {}), ...(entry.late === true ? { late: true } : {}) } : {})
    });
  }
  return out.sort((a, b) => (b.lastSeen ?? b.firstSeen) - (a.lastSeen ?? a.firstSeen)).slice(0, HARDCORE_MAX);
}

// Personal milestones (Modules/Milestones.lua): level steps, first dungeon clears, honorable kills, duel wins. Own characters
// only, numbers and dates; the Discord echo is the server's own opt-in, never decided here.
export function exportMilestones(database) {
  const chars = database?.milestones?.chars;
  if (!chars || typeof chars !== "object") return [];
  const out = [];
  for (const entry of Object.values(chars)) {
    if (!entry || typeof entry.name !== "string" || !entry.name || entry.name.length > 80 || typeof entry.log !== "object" || !entry.log) continue;
    for (const row of Object.values(entry.log)) {
      if (!row || !["level", "dungeon", "hk", "duel", "prof", "ach", "secret", "gold", "auction"].includes(row.kind) || typeof row.ref !== "string"
        || !/^[a-z]{2,10}:[A-Za-z0-9_-]{1,30}$/.test(row.ref) || !Number.isSafeInteger(row.value) || row.value < 0 || row.value > 1000000
        || !Number.isSafeInteger(row.at) || row.at <= 0 || row.at >= 4102444800) continue;
      if (row.kind === "gold" && (row.value < 1 || row.value > 4 || row.ref !== `gold:${row.value}`)) continue; // only a tier 1-4, never an amount
      if (row.kind === "auction" && (row.value < 1 || row.value > 3 || (row.ref !== `auction:sold-${row.value}` && row.ref !== `auction:profit-${row.value}`))) continue; // only a tier 1-3, never a count or an amount
      const extra = row.kind === "ach" ? achievementText(row) : {};
      if (row.kind === "ach" && !extra.label) continue; // an in-game achievement without its name cannot become a badge
      out.push({ character: entry.name, realm: typeof entry.realm === "string" ? entry.realm.slice(0, 100) : "", kind: row.kind, ref: row.ref, value: row.value, at: row.at, ...extra });
    }
  }
  return out.sort((a, b) => b.at - a.at || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0) || (a.character < b.character ? -1 : a.character > b.character ? 1 : 0)); // every milestone: upload-split.mjs sends them in several requests
}

// The character's rank in the WoW guild the saved data belongs to: { guildRankName, guildRankIndex }
// or nothing. Optional and additive; a missing or malformed rank is simply left out. Index 0 is the guild master.
export function guildRankFields(...sources) {
  for (const source of sources) {
    const name = typeof source?.guildRankName === "string" ? source.guildRankName : source?.rankName;
    const index = source?.guildRankIndex ?? source?.rankIndex;
    if (typeof name === "string" && name.trim() && Number.isInteger(index) && index >= 0 && index < 20) {
      return { guildRankName: name.trim().slice(0, 60), guildRankIndex: index };
    }
  }
  return {};
}

// One character as the bot's addonCharacterSchema expects it. (9.5.16) A character the addon saw leave this guild (its roster
// entry says inGuild = false, addon Core.lua noteGuildLeft) carries no rank and is marked leftGuild: an unsigned upload no longer
// reports it as this guild's, and the bot never reads a stale rank from it. Older bots ignore the extra field.
function exportCharacter(entry, realm, roster) {
  const left = roster?.[String(entry.name)]?.inGuild === false;
  return {
    ...(left ? { leftGuild: true } : guildRankFields(roster?.[String(entry.name)], entry)),
    ...editionMetadata(entry),
    name: String(entry.name),
    ...(characterId(entry.id) ? { id: characterId(entry.id) } : {}),
    ...(entry.displayName ? { displayName: String(entry.displayName) } : {}),
    realm: String(entry.realm || realm),
    class: String(entry.class ?? ""),
    race: String(entry.race ?? ""),
    level: digestLevel(entry.level),
    spec: String(entry.spec ?? ""),
    professions: Array.isArray(entry.professions) ? entry.professions : Object.values(entry.professions ?? {}),
    professionsComplete: entry.professionsComplete === true,
    ...(entry.professionsAt ? { professionsAt: entry.professionsAt } : {})
  };
}

// The addon keeps reserves as entries[player] = { itemId, ... } and names[itemId] = "Name".
// A cleared list (no keeper) is still sent, empty, so Discord forgets the old one.
function buildReserves(saved, realm) {
  if (!saved || typeof saved !== "object" || !saved.updatedAt) return null;
  const active = Boolean(saved.host);
  const entries = [];
  if (active) {
    for (const [player, ids] of Object.entries(saved.entries ?? {})) {
      for (const id of Object.values(ids ?? {})) {
        const itemId = Math.trunc(Number(id));
        if (!Number.isFinite(itemId) || itemId <= 0) continue;
        const name = saved.names?.[itemId] ?? saved.names?.[String(itemId)];
        entries.push({ character: String(player), realm, itemId, itemName: String(name || `Item ${itemId}`).slice(0, 100) });
      }
    }
  }
  return {
    at: String(saved.updatedAt),
    by: active ? String(saved.host) : "",
    title: active ? String(saved.title ?? "") : "",
    limit: Math.max(1, Math.min(5, Math.trunc(Number(saved.limit)) || 1)),
    open: active && saved.open === true,
    active,
    entries: entries.slice(0, 2000)
  };
}

// The addon keeps people[player][profession] = { v = epoch, keys = { id, ... } }, names[id] = "Name"
// and cooldowns[player] = { { prof, name, readyAt = epoch }, ... }. Recipe ids are item ids, or
// minus a spell id for enchants. Only cooldowns from the last week are sent.
function buildRecipes(saved, realm) {
  const out = { recipes: [], recipeNames: {}, cooldowns: [] };
  if (!saved || typeof saved !== "object") return out;
  const used = new Set();
  for (const [player, professions] of Object.entries(saved.people ?? {})) {
    for (const [profession, entry] of Object.entries(professions ?? {})) {
      const keys = Object.values(entry?.keys ?? {}).map(Number).filter((key) => Number.isInteger(key) && key !== 0).sort((a, b) => a - b).slice(0, 800);
      if (!entry?.v || keys.length === 0) continue;
      out.recipes.push({ character: String(player), realm, profession: String(profession).slice(0, 40), at: iso(entry.v), keys });
      for (const key of keys) used.add(key);
    }
  }
  // Every (character, profession) pair, newest first; upload-split.mjs sends them in requests of 400.
  out.recipes.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) || (a.character < b.character ? -1 : a.character > b.character ? 1 : 0) || (a.profession < b.profession ? -1 : 1));
  for (const key of used) {
    const name = saved.names?.[key] ?? saved.names?.[String(key)];
    if (typeof name === "string" && name) out.recipeNames[String(key)] = name.slice(0, 100);
  }
  const weekAgo = Date.now() / 1000 - 7 * 24 * 3600;
  for (const [player, list] of Object.entries(saved.cooldowns ?? {})) {
    const entries = Object.values(list ?? {})
      .filter((cooldown) => cooldown && Number(cooldown.readyAt) > weekAgo)
      .slice(0, 20)
      .map((cooldown) => ({ profession: String(cooldown.prof).slice(0, 40), name: String(cooldown.name).slice(0, 60), readyAt: iso(cooldown.readyAt) }));
    if (entries.length === 0) continue;
    out.cooldowns.push({ character: String(player), realm, at: iso(saved.cooldownAt?.[player] ?? Date.now() / 1000), entries });
  }
  out.cooldowns = out.cooldowns.slice(0, 300);
  return out;
}

// Dungeon runs (addon Modules/Dungeon.lua) in the bot's dungeonRunSchema shape. Shared by the
// guild upload and the personal one (personal-runs.mjs, GuildedDungeonsDB has the same shape).
export function exportDungeonRuns(database, realm, options = {}) {
  // 9.4: Forever has no realms, so the caller's realm can be empty; the bot refused every such run (players.N.realm too_small) and the companion resent it for days. "-" is the unknown-realm marker.
  realm = String(realm ?? "").trim() || "-";
  const dungeonRuns = [];
  // Dungeon runs (addon Modules/Dungeon.lua). The bot validates each run and
  // ignores ones it already has, so exporting all of them every time is safe.
  // (9.3.1) Runs that reached this PC only through its party or raid are kept in their own table (dungeon.carried) that an older
  // companion never reads; they are exported marked viaGroup so the bot places them on the public boards, never in a guild.
  const carried = Object.values(database.dungeon?.carried ?? {}).filter((run) => run && typeof run === "object").map((run) => ({ ...run, viaGroup: true }));
  for (const run of [...Object.values(database.dungeon?.runs ?? {}), ...carried]) {
    if (options.skipSynced && run?.synced) continue;
    if (!run?.id || !run.state || !run.instanceId) continue;
    dungeonRuns.push({
      id: String(run.id),
      protocolVersion: Number(run.protocolVersion ?? 1),
      ...(run.addonVersion ? { addonVersion: String(run.addonVersion) } : {}),
      ...(run.gameBuild ? { gameBuild: String(run.gameBuild) } : {}),
      ...editionMetadata(run.interface !== undefined || run.gameEdition !== undefined ? run : { gameEdition: gameEditionOf(database.character ?? {}) }),
      ...(run.startTrigger ? { startTrigger: String(run.startTrigger) } : {}),
      ...(run.integrity?.version === 2 ? { integrity: { version: 2, startWitness: run.integrity.startWitness,
        startTrigger: run.integrity.startTrigger, continuous: run.integrity.continuous,
        ...(run.integrity.observer ? { observer: String(run.integrity.observer) } : {}),
        ...(run.integrity.detectedAt ? { detectedAt: run.integrity.detectedAt } : {}),
        ...(run.integrity.combatAt ? { combatAt: run.integrity.combatAt } : {}),
        ...(run.integrity.witnessAt ? { witnessAt: run.integrity.witnessAt } : {}) } } : {}),
      ...(typeof run.challengeMode === "boolean" ? { challengeMode: run.challengeMode } : {}),
      ...(run.challenge ? { challenge: { ...run.challenge, affixIds: Object.values(run.challenge.affixIds ?? {}) } } : {}),
      state: String(run.state),
      instanceId: Number(run.instanceId),
      name: String(run.name ?? "Unknown dungeon"),
      difficultyId: Number(run.difficultyId ?? 0),
      ...(run.startedAt ? { startedAt: Math.trunc(Number(run.startedAt)) } : {}),
      ...(run.endedAt ? { endedAt: Math.trunc(Number(run.endedAt)) } : {}),
      ...(run.completedBy ? { completedBy: String(run.completedBy) } : {}),
      ...(run.endReason ? { endReason: String(run.endReason) } : {}),
      ...(run.recorder ? { recorder: String(run.recorder) } : {}),
      // (9.3) The final boss was only seen in a guildmate's copy of this run: the bot ranks it once the guildmate's own copy agrees.
      // Carried only here; the kill itself is exported WITHOUT a source, so a bot that predates `peerConfirmed` still reads every encounter.
      ...(run.peerConfirmed === true ? { peerConfirmed: true } : {}),
      // (9.3) Why an ABANDONED run did not complete: ids and boss names only (addon Dungeon.lua explainAbandoned).
      ...(typeof run.diagnostic === "string" && run.diagnostic ? { diagnostic: run.diagnostic.slice(0, 240) } : {}),
      encounters: Object.values(run.encounters ?? {}).slice(0, 100).flatMap(encounter => {
        if (!encounter || !Number.isInteger(encounter.id) || encounter.id <= 0 || typeof encounter.success !== "boolean") return [];
        return [{ id: encounter.id, success: encounter.success,
          ...(encounter.kind === "npc" ? { kind: "npc" } : {}),
          ...(typeof encounter.name === "string" ? { name: encounter.name.slice(0, 100) } : {}),
          ...(["native", "combat-log"].includes(encounter.source) ? { source: encounter.source } : {}),
          ...(Number.isInteger(encounter.at) && encounter.at > 0 ? { at: encounter.at } : {}),
          ...(Number.isInteger(encounter.startedAt) && encounter.startedAt > 0 ? { startedAt: encounter.startedAt } : {}) }];
      }),
      // Death positions (9.1): fractions of a map, per uiMapID, at most 60 per run; anything out of range is dropped.
      ...(run.deathPoints ? { deathPoints: Object.values(run.deathPoints).slice(0, 60).flatMap(point => {
        if (!point || typeof point !== "object") return [];
        const x = Number(point.x), y = Number(point.y), map = Number(point.map);
        if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1) || !Number.isInteger(map) || map <= 0 || map > 100000) return [];
        return [{ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, map, ...(typeof point.name === "string" && point.name ? { character: point.name.slice(0, 40) } : {}) }];
      }) } : {}),
      // Traced dungeon maps (9.2): the recorder's own breadcrumb, snapped grid cells per uiMapID ("key,key,..." strings in the
      // SavedVariables, key = column * 200 + row). No times. At most 20 floors and 600 cells; anything malformed is dropped.
      ...(run.trace ? (() => {
        let budget = 600;
        const mapCells = Object.values(run.trace).slice(0, 20).flatMap(entry => {
          const map = Number(entry?.map);
          if (!Number.isInteger(map) || map <= 0 || map > 100000 || typeof entry.cells !== "string" || budget <= 0) return [];
          const cells = [...new Set(entry.cells.split(",").filter(Boolean).map(Number).filter(key => Number.isInteger(key) && key >= 0 && key < 40000))].slice(0, budget);
          budget -= cells.length;
          return cells.length ? [{ map, cells }] : [];
        });
        return mapCells.length ? { mapCells } : {};
      })() : {}),
      // (9.3.1) A run that only reached this PC through the group (a player outside the guild): the bot places it on the public boards.
      ...(run.viaGroup === true ? { viaGroup: true } : {}),
      ...(Number.isInteger(run.meterSec) && run.meterSec > 0 && run.meterSec <= 86_400 ? { meterSec: run.meterSec } : {}),
      reporters: Object.keys(run.reporters ?? {}).length || 1,
      // Who reported it, so the bot can check at least one of them was in the run.
      ...(run.reporters && Object.keys(run.reporters).length ? { reporterNames: Object.keys(run.reporters).slice(0, 10) } : {}),
      players: Object.entries(run.players ?? {}).map(([character, player]) => ({
        ...characterReference(character, realm, gameEditionOf(run.gameEdition !== undefined || run.interface !== undefined ? run : database.character ?? {})),
        ...(database.displayNames?.[character] ? { displayName: String(database.displayNames[character]) } : {}),
        ...(characterId(player.id) ? { id: characterId(player.id) } : {}),
        ...(player.class ? { class: String(player.class) } : {}),
        ...(dungeonRole(player.role) ? { role: dungeonRole(player.role) } : {}),
        ...(player.integrity ? { integrity: { knownSec: player.integrity.knownSec, unknownSec: player.integrity.unknownSec,
          ...(player.integrity.knownIntervals ? { knownIntervals: Object.values(player.integrity.knownIntervals).map(interval => Object.values(interval)) } : {}),
          mixedRole: player.integrity.mixedRole, ...(dungeonRole(player.integrity.lockedRole) ? { lockedRole: dungeonRole(player.integrity.lockedRole) } : {}) } } : {}),
        ...(player.spec ? { spec: String(player.spec).slice(0, 40) } : {}),
        // (9.3) The guild the game reported for this player (absent when none or unknown); old runs have none.
        ...(typeof player.guild === "string" && player.guild.trim() ? { guild: player.guild.trim().slice(0, 80) } : {}),
        // (9.3.6) The faction the client reported (Alliance or Horde); absent when unknown, and in runs from older addons.
        ...(player.faction === "ALLIANCE" || player.faction === "HORDE" ? { faction: player.faction } : {}),
        deaths: typeof player.deaths === "number" ? player.deaths : null,
        ...(Number.isInteger(player.level) && player.level >= 1 && player.level <= 100 ? { level: player.level } : {}),
        ...(Number.isInteger(player.minLevel) && player.minLevel >= 1 && player.minLevel <= 100 ? { minLevel: player.minLevel } : {}),
        presentSec: Math.max(0, Math.trunc(Number(player.presentSec) || 0)),
        inGuild: player.inGuild === true,
        // (9.6.11) The game's damage meter for this player in the run (absent when it was not read).
        ...(meterOf(player.meter, run.meterSec) ? { meter: meterOf(player.meter, run.meterSec) } : {})
      }))
    });
  }
  return dungeonRuns;
}
