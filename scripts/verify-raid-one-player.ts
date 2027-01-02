import assert from "node:assert/strict";
import { Collection } from "discord.js";
import type { RaidSignupStatus } from "../src/generated/prisma/client.js";

// One player, shown once on a raid (services/raid-mine.ts), against a real PostgreSQL: the button, the question, the player's pick,
// and every list a raid is shown in; then the raid's minimum level (services/raid-level.ts). Disposable local database only (scripts/test-postgres.mjs).
const value = process.env["TEST_DATABASE_URL"];
if (!value) throw new Error("TEST_DATABASE_URL required");
const url = new URL(value);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/guilded_release_test") throw new Error("Disposable local database required");
process.env["DATABASE_URL"] = value;
for (const [key, placeholder] of [["DISCORD_TOKEN", "placeholder"], ["DISCORD_CLIENT_ID", "123"], ["DISCORD_GUILD_ID", "456"]] as const) process.env[key] ??= placeholder;
// Loaded after the address is set: the handlers use the shared client.
const { prisma: db } = await import("../src/database.js");
const { handleRaidMineSelect, handleRaidSignupButton } = await import("../src/commands/raid.js");
const { contestCharacter, officerMoveCharacter } = await import("../src/services/character-move.js");
const { unlinkCharacter } = await import("../src/services/character-verify.js");
const { planCalendarSync, runCalendarPlan, upcomingRaidsForAddon } = await import("../src/services/calendar-sync.js");
const { mineOptions } = await import("../src/services/raid-mine.js");
const { officerRaidRoster } = await import("../src/services/mobile-raid-officer.js");

const HYJAL = "onehyjalraid00000000001", NEXT = "onenextraid000000000001", MADE = "onemaderaid000000000001";
const guildId = "one-player", day = 86_400_000;
const soon = new Date(Date.now() + 2 * day);
type Menu = { custom_id: string; options?: { label: string; value: string; description?: string }[] };

// The sign-up channel: the last text of each raid's own post, as Discord would show it.
const posts = new Map<string, string>();
const textOf = (part: unknown): string => Array.isArray(part) ? part.map(textOf).join("\n") : part && typeof part === "object"
  ? [(part as { content?: unknown }).content, (part as { components?: unknown }).components, (part as { accessory?: unknown }).accessory].map(entry => typeof entry === "string" ? entry : textOf(entry)).filter(Boolean).join("\n") : "";
const message = (id: string) => ({ id, flags: { has: () => true }, edit: async (payload: { components: { toJSON(): unknown }[] }) => { posts.set(id, textOf(payload.components.map(row => row.toJSON()))); } });
const channel = { isTextBased: () => true, messages: { fetch: async (id: string) => message(id), delete: async () => undefined },
  send: async (payload: { content?: string; components?: { toJSON(): unknown }[] }) => { if (!payload.components) { log.push(payload.content ?? ""); return message("log"); } const sent = message(`post-${posts.size + 1}`); await sent.edit({ components: payload.components }); return sent; } };
// Lines in the officers' log channel.
const log: string[] = [];
const onPost = async (raidId: string) => posts.get((await db.raid.findUniqueOrThrow({ where: { id: raidId } })).signupMessageId ?? "") ?? "";

// A Discord click or menu pick by one member, and what they privately got back.
function click(customId: string, user: { id: string; name: string }, values: string[] = [], options: string[] = []) {
  const state: { content: string; menus: Menu[] } = { content: "", menus: [] };
  const answer = async (payload: { content?: string; components?: { toJSON(): { components: Menu[] } }[] }) => {
    state.content = payload.content ?? ""; state.menus = (payload.components ?? []).flatMap(row => row.toJSON().components);
  };
  const guild = { id: "one-player-discord", name: "Test", channels: { fetch: async () => channel, cache: new Collection() }, members: { cache: new Collection(), me: null }, roles: { cache: new Collection() }, emojis: { fetch: async () => new Collection(), cache: new Collection() },
    client: { user: { id: "bot" }, guilds: { fetch: async () => null }, application: null }, iconURL: () => null };
  const interaction = { customId, values, component: { options: options.map(entry => ({ value: entry })) },
    message: { components: options.length ? [{ components: [{ customId, options: options.map(entry => ({ value: entry })) }] }] : [] }, guild, client: guild.client, user: { id: user.id, username: user.name }, member: { displayName: user.name }, replied: false, deferred: false,
    deferReply: async () => { interaction.deferred = true; }, deferUpdate: async () => { interaction.deferred = true; }, editReply: answer, reply: answer, followUp: async () => undefined };
  return { interaction: interaction as never, state };
}
const press = async (raidId: string, action: string, user: { id: string; name: string }) => {
  const { interaction, state } = click(`raidsignup:${raidId}:${action}`, user);
  await handleRaidSignupButton(interaction);
  return { ...state, mine: state.menus.find(menu => menu.custom_id === `raidmine:${raidId}`) };
};
const pick = async (raidId: string, user: { id: string; name: string }, choice: string, shown: string[]) => {
  const { interaction, state } = click(`raidmine:${raidId}`, user, [choice], shown);
  await handleRaidMineSelect(interaction);
  return state;
};
const onAddon = async (raidId: string) => ((await upcomingRaidsForAddon(db, guildId)).find(raid => raid.id === raidId)?.signups ?? []).map(row => row.name).sort();
const onPhone = async (raidId: string) => {
  const result = await officerRaidRoster(db, guildId, raidId);
  assert.equal(result.status, "ok");
  const roster = (result as { roster: { signedUp: Record<string, { name: string }[]>; maybe: { name: string }[]; waitlist: { name: string }[] } }).roster;
  return [...Object.values(roster.signedUp).flat(), ...roster.maybe, ...roster.waitlist].map(row => row.name).sort();
};
const signups = (raidId: string) => db.raidSignup.findMany({ where: { raidId }, orderBy: { memberId: "asc" }, select: { memberId: true, role: true, status: true, characterName: true, signedUpAt: true } });

try {
  await db.guild.create({ data: { id: guildId, discordId: "one-player-discord", name: "Test", settings: { create: { language: "en", raidSignupChannelId: "signups", logChannelId: "log" } } } });
  const person = async (id: string, displayName: string, character?: string, className = "Warlock") => {
    await db.member.create({ data: { id, guildId, discordUserId: `d-${id}`, displayName } });
    if (character) await db.character.create({ data: { guildId, memberId: id, name: character, displayName: character, realm: "WoW Forever", className, level: 60, isMain: true } });
    return { id: `d-${id}`, name: displayName };
  };
  const pirate = await person("pirate", "Pirate Qc", "El Corsair"), friend = await person("friend", "Somebody", "Other Player", "Mage");
  const stray = (name: string, className: string, level: number, displayName = name) => db.unclaimedCharacter.create({ data: { guildId, nameKey: name.toLowerCase(), name, displayName, realm: "WoW Forever", className, level } });
  const george = await stray("Georgy Lark", "Warrior", 48), amy = await stray("Amy", "Priest", 60, "Amy Frost");
  const raid = (id: string, calendarUnlinked: string[], extra: Record<string, unknown> = {}) => db.raid.create({ data: { id, guildId, title: id === HYJAL ? "Hyjal Summit" : id, scheduledAt: soon, createdBy: "x", calendarUnlinked, ...extra } });
  const answers = ["Georgy Lark [WARRIOR]", "Amy Frost [PRIEST]?", "Passing Stranger [ROGUE]"];
  await raid(HYJAL, answers); await raid(NEXT, ["Georgy Lark [WARRIOR]"]);
  await raid(MADE, ["Georgy Lark [WARRIOR] \u{1F451}"], { open: true });

  // 1. They sign up on Discord with another character: both names show, and only a private question is added to their answer.
  const before = await press(HYJAL, "DPS", pirate);
  assert.match(before.content, /signed up/i);
  assert.deepEqual(before.mine?.options?.map(option => option.value), [george.id, amy.id, "none"], "only characters the bot knows are offered");
  assert.deepEqual(await onAddon(HYJAL), ["Amy Frost", "El Corsair", "Georgy Lark", "Passing Stranger"]);
  assert.match(await onPost(HYJAL), /Georgy Lark 🎮[\s\S]*press Class & role/);
  assert.equal(await db.character.count({ where: { memberId: "pirate" } }), 1, "asking links nothing");

  // A second press, a change of mind, or "can't come" then back: never asked about them again. The panel they open keeps the menu.
  for (const action of ["DPS", "MAYBE", "CANCEL", "DPS"]) assert.equal((await press(HYJAL, action, pirate)).mine, undefined, `asked once: ${action}`);
  const panel = await press(HYJAL, "CLASSROLE", pirate);
  assert.deepEqual([panel.mine?.options?.length, panel.content.includes("\u{1F3AE}")], [3, false], "the panel has the menu, without the question");

  // 2. Two friends: "None of these" changes nothing on the raid, is remembered for the names they saw, and for them only.
  const asked = await press(HYJAL, "TANK", friend);
  const late = await stray("Late Comer", "Hunter", 60);
  await db.raid.update({ where: { id: HYJAL }, data: { calendarUnlinked: [...answers, "Late Comer [HUNTER]"] } });
  await pick(HYJAL, friend, "none", asked.mine!.options!.map(option => option.value));
  assert.deepEqual((await press(HYJAL, "TANK", friend)).mine?.options?.map(option => option.value), [late.id, "none"], "a name that answered later was not refused");
  assert.equal((await press(NEXT, "TANK", friend)).mine, undefined, "not asked again on the next raid");
  await db.raidSignup.deleteMany({ where: { raidId: NEXT } });
  assert.equal((await onAddon(HYJAL)).includes("Georgy Lark"), true);
  assert.equal(await db.character.count({ where: { memberId: "friend" } }), 1);

  // 3. A name that isn't in this raid's own list links nothing (a stale menu, or a made-up value).
  const outsider = await stray("Not Here", "Druid", 60);
  await pick(HYJAL, pirate, outsider.id, [outsider.id]);
  assert.equal(await db.character.count({ where: { memberId: "pirate" } }), 1);

  // 4. "Yes, it's mine": counted once at once, on this raid and the later ones; nobody else's sign-up or place in line moves.
  await press(MADE, "DPS", pirate);
  const then = await signups(HYJAL);
  const done = await pick(HYJAL, pirate, george.id, [george.id, amy.id, "none"]);
  assert.match(done.content, /Linked \*\*Georgy Lark\*\* to you/);
  assert.ok(done.menus.some(menu => menu.custom_id.startsWith("linked:no:")), "a Not mine button undoes it");
  assert.deepEqual(await signups(HYJAL), then, "sign-ups untouched: role, character, place in line");
  assert.deepEqual(await onAddon(HYJAL), ["Amy Frost", "El Corsair", "Late Comer", "Other Player", "Passing Stranger"]);
  assert.deepEqual(await onPhone(HYJAL), ["Amy Frost", "Late Comer", "Passing Stranger", "Pirate Qc", "Somebody"]);
  assert.equal((await onPost(HYJAL)).includes("Georgy Lark"), false, "the post is drawn again at once");
  assert.match(await onPost(HYJAL), /Passing Stranger 🎮/);
  assert.deepEqual(await onAddon(NEXT), ["Georgy Lark"], "not signed up there on Discord: the in-game answer still counts");
  await press(NEXT, "DPS", pirate);
  assert.deepEqual(await onAddon(NEXT), ["El Corsair"]);
  // A raid their character made in game keeps its leader.
  assert.equal((await db.raid.findUniqueOrThrow({ where: { id: MADE } })).leaderMemberId, "pirate");

  assert.deepEqual(log, ["\u{1F3AE} <@d-pirate> said **Georgy Lark** is their character, on a raid sign-up. If it isn't: /character unlink, or /character move to its player."], "one line for the officers");

  // 5. The next calendar read agrees, and a player who can't come is not hidden.
  const linked = await db.character.findMany({ where: { guildId }, select: { id: true, name: true, realm: true, memberId: true } });
  const event = { ref: "e1", title: NEXT, startsAt: soon, botRaidId: NEXT, invites: [{ character: "Georgy Lark", realm: "WoW Forever", status: "ACCEPTED", class: "WARRIOR" }, { character: "El Corsair", realm: "WoW Forever", status: "TENTATIVE", class: "WARLOCK" }] };
  await runCalendarPlan(db, guildId, await planCalendarSync(db, guildId, [event as never], linked));
  assert.deepEqual(await onAddon(NEXT), ["El Corsair"]);
  await db.raidSignup.updateMany({ where: { raidId: HYJAL, memberId: "pirate" }, data: { status: "CANCELLED" satisfies RaidSignupStatus } });
  assert.equal((await onAddon(HYJAL)).includes("Georgy Lark"), true, "only an active sign-up takes the place of the in-game answer");

  // 6. Somebody claims a character that isn't theirs. Its real player's own companion takes it back by itself; an officer can too.
  const row = () => db.character.findFirstOrThrow({ where: { guildId, name: "Amy" } });
  const claimAmy = async () => { await db.character.deleteMany({ where: { guildId, name: "Amy" } }); await db.characterVerifyClaim.deleteMany({ where: { guildId, nameKey: "amy" } });
    await db.unclaimedCharacter.deleteMany({ where: { guildId, nameKey: "amy" } }); const again = await stray("Amy", "Priest", 60, "Amy Frost"); await pick(HYJAL, friend, again.id, [again.id, "none"]); };
  const owner = await person("owner", "Real Owner");
  await claimAmy();
  assert.equal((await row()).memberId, "friend");
  assert.equal((await row()).confirmedAt, null, "a picked name is never proof");
  assert.equal(await db.$transaction(async tx => contestCharacter(tx, { guildId, claimantMemberId: "owner", evidence: "companion", character: await row() })), "moved");
  assert.equal((await row()).memberId, "owner");
  await claimAmy();
  await officerMoveCharacter(db, (await row()).id, "owner");
  assert.equal((await row()).memberId, "owner", "/character move");
  await claimAmy();
  await unlinkCharacter(db, await row(), guildId, true);
  await db.character.deleteMany({ where: { guildId, name: "Amy" } }); await stray("Amy", "Priest", 60, "Amy Frost").catch(() => undefined);
  assert.equal(JSON.stringify((await press(HYJAL, "CLASSROLE", friend)).mine ?? {}).includes("Amy"), false, "an officer's unlink: never offered to them again");
  assert.equal(JSON.stringify((await press(HYJAL, "CLASSROLE", owner)).mine ?? {}).includes("Amy"), true);

  // A guild officer's character is never in the list: its in-game rank can give a Discord role.
  await db.guildRosterEntry.create({ data: { guildId, nameKey: "amy frost", name: "Amy Frost", rankName: "Officer", rankIndex: 1, observedAt: new Date() } });
  assert.equal(JSON.stringify((await press(HYJAL, "CLASSROLE", owner)).mine ?? {}).includes("Amy"), false);
  await db.guildRosterEntry.deleteMany({ where: { guildId } });

  // 7. A private core raid names its in-game answers to its own core only, until it recruits.
  const SECRET = "onecoreraid0000000000001";
  await db.raidCore.create({ data: { id: "one-core", guildId, name: "Core", members: { create: { memberId: "friend" } } } });
  await raid(SECRET, ["Amy Frost [PRIEST]"], { coreId: "one-core" });
  const names = async (memberId: string) => (await mineOptions(db, guildId, SECRET, memberId)).map(option => option.name);
  await db.characterVerifyClaim.deleteMany({ where: { guildId, nameKey: "amy" } });
  assert.deepEqual([await names("owner"), await names("friend")], [[], ["Amy Frost"]]);
  const amyNow = (await db.unclaimedCharacter.findFirstOrThrow({ where: { guildId, name: "Amy" } })).id;
  await pick(SECRET, owner, amyNow, [amyNow]);
  assert.equal(await db.character.count({ where: { guildId, name: "Amy" } }), 0, "nor can they pick from it");
  await db.raid.update({ where: { id: SECRET }, data: { recruitingAt: new Date() } });
  assert.deepEqual(await names("owner"), ["Amy Frost"]);

  // 8. The raid's level (services/raid-level.ts): a level 48 can't take a seat on Hyjal; their own level 60 can, in one pick.
  const LEVELS = "onelevelraid00000000001", hours = (count: number) => new Date(Date.now() - count * 3_600_000);
  await db.guildSettings.update({ where: { guildId }, data: { characterSignups: true } });
  const climber = await person("climber", "Climber");
  const own = (memberId: string, name: string, level: number | null, seen: Date | null) => db.character.create({ data: { guildId, memberId, name, displayName: name, realm: "WoW Forever", className: "Warrior", level, lastSeenAt: seen } });
  const small = await own("climber", "Small Climber", 48, hours(5));
  await db.unclaimedCharacter.create({ data: { guildId, nameKey: "in gameonly", name: "In Gameonly", displayName: "In Gameonly", realm: "WoW Forever", className: "Mage", level: 40, lastSeenAt: hours(300) } });
  await db.guildRosterEntry.create({ data: { guildId, nameKey: "in gameonly", name: "In Gameonly", level: 41, observedAt: hours(1) } });
  await raid(LEVELS, ["In Gameonly [MAGE]"]);
  await db.raid.update({ where: { id: LEVELS }, data: { title: "Hyjal Summit mardi" } });
  const alone = await press(LEVELS, "TANK", climber);
  assert.match(alone.content, /\*\*Small Climber\*\* is level 48, and Hyjal Summit needs level 60, so this sign-up wasn't saved/);
  assert.match(alone.content, /None of your other linked characters is level 60 yet[\s\S]*Press \*\*Maybe\*\*/);
  assert.equal(await db.raidSignup.count({ where: { raidId: LEVELS } }), 0, "nothing saved");
  await press(LEVELS, "MAYBE", climber);
  assert.deepEqual((await signups(LEVELS)).map(row => row.status), ["MAYBE"], "still leveling: on the list without a seat");
  assert.match(await onPost(LEVELS), /Small Climber.*⬆️ 48/);
  assert.match(await onPost(LEVELS), /In Gameonly 🎮.*⬆️ 41[\s\S]*this raid needs level 60/, "an in-game answer is kept and marked");
  const big = await own("climber", "Big Climber", 60, hours(900));
  const { interaction: again, state: offer } = click(`raidlevel:${LEVELS}:TANK`, climber, [big.id]);
  await (await import("../src/commands/raid.js")).handleRaidLevelSelect(again);
  assert.match(offer.content, /Big Climber[\s\S]*signed up as \*\*Tank/);
  assert.deepEqual((await signups(LEVELS)).map(row => [row.characterName, row.status, row.role]), [["Big Climber", "SIGNED_UP", "TANK"]]);
  assert.equal((await onPost(LEVELS)).includes("⬆️ 48"), false);
  // The phone app says the same and saves nothing; an old or unknown level stops nobody; a place they already have stays theirs.
  const { signUpFor } = await import("../src/services/mobile-raid-signup.js"), { createRaidService } = await import("../src/services/raid.js");
  const raids = createRaidService(db), phone = (role: string) => signUpFor(db, raids, climber.id, { raidId: LEVELS, guildDiscordId: "123456", choice: "YES", role });
  await db.guild.update({ where: { id: guildId }, data: { discordId: "123456" } });
  await db.raidSignup.deleteMany({ where: { raidId: LEVELS } });
  await db.character.update({ where: { id: small.id }, data: { isMain: true } });
  const refused = await phone("TANK");
  assert.equal(refused.status, "refused");
  assert.match((refused as { message: string }).message, /^Small Climber is level 48, and Hyjal Summit needs 60\. Sign up with Big Climber/);
  assert.equal(await db.raidSignup.count({ where: { raidId: LEVELS } }), 0);
  await db.guildSettings.update({ where: { guildId }, data: { language: "fr" } });
  assert.match((await phone("TANK") as { message: string }).message, /niveau 48/);
  for (const [level, seen] of [[48, hours(100)], [null, hours(1)], [59, hours(3)]] as const) {
    await db.character.update({ where: { id: small.id }, data: { level, lastSeenAt: seen } });
    assert.equal((await phone("TANK")).status, "ok", `level ${level} is not known well enough to refuse`);
    await db.raidSignup.deleteMany({ where: { raidId: LEVELS } });
  }
  // A click made in the game can't be answered: kept, with the character that answered.
  await db.character.update({ where: { id: small.id }, data: { level: 48, lastSeenAt: hours(1) } });
  const { applySignupAnswers } = await import("../src/services/signup-answers.js");
  assert.equal((await applySignupAnswers(db, guildId, [{ raidId: LEVELS, memberId: "climber", status: "ACCEPTED", role: "DPS", at: new Date().toISOString(), characterId: small.id }])).applied, 1);
  assert.deepEqual((await signups(LEVELS)).map(row => [row.characterName, row.status]), [["Small Climber", "SIGNED_UP"]]);
  assert.equal((await phone("HEALER")).status, "ok", "another role on a place they already have");
  // A raid whose title names no raid with a minimum asks for nothing.
  await db.raidSignup.deleteMany({ where: { raidId: LEVELS } });
  await db.raid.update({ where: { id: LEVELS }, data: { title: "Soirée 20 joueurs" } });
  assert.equal((await phone("TANK")).status, "ok");

  // 9. Officers and raid leaders: the same rule for their own sign-up. Adding a player under the level by hand stays an officer's choice.
  await db.raid.update({ where: { id: LEVELS }, data: { title: "Hyjal Summit mardi", leaderMemberId: "climber", createdBy: climber.id } });
  await db.raidSignup.deleteMany({ where: { raidId: LEVELS } });
  assert.equal((await phone("TANK")).status, "refused", "the raid's own leader is asked for level 60 too");
  const server = (discordId: string) => db.guild.update({ where: { id: guildId }, data: { discordId } });
  await db.guildSettings.update({ where: { guildId }, data: { language: "en" } });
  await raids.signup(LEVELS, guildId, "climber", "TANK", "MAYBE", small.id, true);
  await raids.officerSetSignupStatus(LEVELS, guildId, "climber", "SIGNED_UP");
  assert.deepEqual((await signups(LEVELS)).map(row => [row.characterName, row.status]), [["Small Climber", "SIGNED_UP"]], "Officer, Signups, moved into the raid");
  assert.equal((await phone("HEALER")).status, "ok", "and a role change afterwards keeps that place");
  await server("one-player-discord");
  await press(LEVELS, "LATE", climber);
  assert.match(await onPost(LEVELS), /Small Climber.*⬆️ 48/, "the post still shows the level to everyone");
  console.log("One player is shown once on a raid only on their own word; two friends, other sign-ups and the lists stay as they are.");
  console.log("A raid's level is asked on Discord and the phone, unknown and old levels stop nobody, and in-game clicks are kept and marked.");
} finally {
  await db.guild.deleteMany({ where: { id: guildId } });
  await db.$disconnect();
}
