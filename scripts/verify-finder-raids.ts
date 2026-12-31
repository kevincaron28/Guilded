/* eslint-disable @typescript-eslint/no-explicit-any -- raw Discord payloads */
import assert from "node:assert/strict";

// Raids from the group finder (31 December 2026), the whole way: the real menu, forms and posts against a pretend Discord and a real
// disposable database. A member, a Raid Leader, a core's officer, a member with no rights, a missing channel, French, a server with no cores.
const value = process.env["TEST_DATABASE_URL"];
if (!value) throw new Error("TEST_DATABASE_URL required");
const url = new URL(value);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/guilded_release_test") throw new Error("Disposable local database required");
process.env["DATABASE_URL"] = value;

const { FakeDiscord, FAKE_GUILD_ID, messageProblem } = await import("../tests/helpers/fake-discord.js");
const { BOT_INVITE_PERMISSIONS } = await import("../src/services/bot-permissions.js");
const { handleDungeonGuideButton, handleDungeonGuideSelect } = await import("../src/commands/dungeon-group.js");
const { handleFinderRaidModal, handleFinderRaidSelect, releaseOpenRaids } = await import("../src/commands/finder-raid.js");
const { handleLeadButton, handleLeaderPanelButton } = await import("../src/commands/raid-open.js");
const { handleOfficerButton, handleOfficerModal } = await import("../src/commands/officer-tools.js");
const { upcomingRaidsForAddon } = await import("../src/services/calendar-sync.js");
const { raidViewers } = await import("../src/services/core-privacy.js");
const { publicRaids } = await import("../src/services/public-raids.js");
const { localParts, nextDays } = await import("../src/services/raid-time.js");
const { MemberAnswerError } = await import("../src/services/member-answer.js");
const { createRaidService } = await import("../src/services/raid.js");
const { fillCoreWeeklyRaids, saveCoreWeeklySchedule } = await import("../src/services/core-weekly-raids.js");
const { prisma } = await import("../src/database.js");

const ZONE = "America/Toronto", MEMBER = "800000000000000001", LEADER = "800000000000000002", CORE_OFFICER = "800000000000000003", OTHER = "800000000000000004";
const shots: Record<string, unknown> = {};

async function server(language: "en" | "fr", options: { cores?: boolean; channel?: boolean; leadersOnly?: boolean } = {}) {
  await prisma.guild.deleteMany({ where: { discordId: FAKE_GUILD_ID } });
  const discord = new FakeDiscord({ permissions: BOT_INVITE_PERMISSIONS, name: "Pull Before Ready", roles: [{ name: "Raid Leader" }, { name: "PBR Officer" }, { name: "Membre" }],
    channels: [{ name: "group-finder" }, { name: "raid-signup" }, { name: "pbr-raids", hidden: true }, { name: "officer-log" }] });
  const channel = (name: string) => discord.channelNamed(name)!.id, role = (name: string) => discord.roleNamed(name)!.id;
  discord.addMember(MEMBER, "Thibault", [role("Membre")]); discord.addMember(LEADER, "Kevin", [role("Raid Leader")]);
  discord.addMember(CORE_OFFICER, "Maude", [role("PBR Officer")]); discord.addMember(OTHER, "Zed", []);
  // The bot reads its core's hidden channel as on a real server.
  discord.channelNamed("pbr-raids")!.permission_overwrites.push({ id: "900000000000000005", type: 0, allow: "1024", deny: "0" });
  (discord.client as any).actions.ChannelUpdate.handle(structuredClone(discord.channelNamed("pbr-raids")));
  const guild = await prisma.guild.create({ data: { discordId: FAKE_GUILD_ID, name: "Pull Before Ready", settings: { create: { language, timezone: ZONE, dungeonSignupChannelId: channel("group-finder"),
    logChannelId: channel("officer-log"), openRaidsLeadersOnly: options.leadersOnly ?? false, ...(options.channel === false ? {} : { raidSignupChannelId: channel("raid-signup") }) } } } });
  const core = options.cores ? await prisma.raidCore.create({ data: { guildId: guild.id, name: "Pull Before Ready", raidSize: 20, tankLimit: 2, healerLimit: 6, dpsLimit: 12, officerRoleId: role("PBR Officer"), signupChannelId: channel("pbr-raids") } }) : null;
  if (options.cores) await prisma.raidCore.create({ data: { guildId: guild.id, name: "Alt Night", raidSize: 10, tankLimit: 2, healerLimit: 2, dpsLimit: 6 } });
  return { discord, guild, core, channel };
}
type World = Awaited<ReturnType<typeof server>>;

/** What someone answers to the questions about the date (commands/when.ts): a button, or the date form opened, looked at and sent. Then nothing: it expires. */
type Answer = "evening" | "morning" | "ok" | { date: string; time: string; see?: (form: any) => void };
const BUTTON = { evening: "when-pm:", morning: "when-am:", ok: "when-ok:" };
/** One press or form by one person. */
function act(world: World, userId: string, customId: string, extra: Record<string, unknown> = {}, ...answers: Answer[]) {
  const { discord } = world, member = discord.guild.members.cache.get(userId)!;
  const state: { last: any; all: any[]; modal: any; forms: any[] } = { last: null, all: [], modal: null, forms: [] };
  let formOpen = false;
  const accept = (payload: any) => {
    const json = JSON.parse(JSON.stringify({ ...(state.last ?? {}), ...payload, ...(payload.components ? { components: payload.components.map((c: any) => c.toJSON?.() ?? c) } : {}) }));
    assert.equal(messageProblem(json), null);
    state.last = json; state.all.push(json);
  };
  const i: any = { customId, id: discord.id(), guild: discord.guild, guildId: discord.guild.id, client: discord.client, member, user: member.user, memberPermissions: member.permissions, deferred: false, replied: false, channel: null,
    reply: async (p: any) => { assert.ok(!i.deferred && !i.replied); i.replied = true; accept(p); }, update: async (p: any) => { assert.ok(!i.deferred && !i.replied); i.replied = true; accept(p); },
    editReply: async (p: any) => { assert.ok(i.deferred || i.replied); accept(p); }, followUp: async (p: any) => accept(p),
    deferReply: async () => { assert.ok(!i.deferred && !i.replied); i.deferred = true; }, deferUpdate: async () => { i.deferred = true; },
    showModal: async (m: any) => { assert.ok(!i.deferred && !i.replied); i.replied = true; state.modal = m.toJSON(); modalProblem(state.modal); },
    fetchReply: async () => ({ awaitMessageComponent: ({ filter }: any) => {
      // While the date form is open nobody presses anything else.
      if (formOpen) return new Promise(() => undefined);
      const answer = answers.shift();
      if (!answer) return Promise.reject(new Error("expired"));
      const ids: string[] = state.last.components.flatMap((row: any) => row.components.map((c: any) => c.custom_id));
      const id = ids.find((one) => one.startsWith(typeof answer === "string" ? BUTTON[answer] : "when-fix:"));
      assert.ok(id, `no such button in ${JSON.stringify(state.last)}`);
      assert.ok(!filter({ user: { id: OTHER }, customId: id }), "somebody else's press is ignored");
      const press = { user: { id: userId }, customId: id, id: discord.id(), isModalSubmit: () => false, update: async (p: any) => accept(p),
        showModal: async (m: any) => { formOpen = true; const modal = m.toJSON(); modalProblem(modal); state.forms.push(modal); if (typeof answer !== "string") answer.see?.(modal); },
        awaitModalSubmit: async ({ filter: mine }: any) => {
          const sent = { customId: state.forms.at(-1).custom_id, user: { id: userId }, isModalSubmit: () => true, deferUpdate: async () => { formOpen = false; }, fields: { getTextInputValue: (name: "date" | "time") => (answer as { date: string; time: string })[name] } };
          assert.ok(mine(sent) && !mine({ ...sent, user: { id: OTHER } }));
          return sent;
        } };
      assert.ok(filter(press));
      return Promise.resolve(press);
    } }), ...extra };
  return { i, state };
}
/** Discord's limits for a form with labels. */
function modalProblem(modal: any): void {
  assert.ok(modal.title.length <= 45 && modal.custom_id.length <= 100 && modal.components.length >= 1 && modal.components.length <= 5, "form size");
  for (const label of modal.components) {
    if (!label.component) continue;
    assert.ok(label.label.length <= 45, label.label); assert.ok((label.description ?? "").length <= 100, label.description);
    if (label.component.options) { assert.ok(label.component.options.length <= 25); assert.ok(label.component.options.filter((o: any) => o.default).length <= 1); for (const o of label.component.options) assert.ok(o.label.length <= 100 && (o.description ?? "").length <= 100); }
  }
}
async function menu(world: World, userId: string) { const a = act(world, userId, "dguide:create"); await handleDungeonGuideButton(a.i); return a.state.last; }
const values = (screen: any): string[] => screen.components[0].components[0].options.map((o: any) => o.value);
async function pickRaid(world: World, userId: string) { const a = act(world, userId, "dguide:kind", { values: ["RAID"] }); await handleDungeonGuideSelect(a.i); return a.state; }
async function pickFor(world: World, userId: string, target: string) { const a = act(world, userId, "dguide:raidfor", { values: [target] }); await handleFinderRaidSelect(a.i); return a.state; }
async function send(world: World, userId: string, target: string, fields: Record<string, string>, ...answers: Answer[]) {
  const a = act(world, userId, `dguide:raid:${target}`, { fields: { fields: new Map(Object.keys(fields).map((key) => [key, 1])), getTextInputValue: (id: string) => fields[id] ?? "", getStringSelectValues: (id: string) => fields[id] ? [fields[id]] : [] } }, ...answers);
  await handleFinderRaidModal(a.i);
  return a.state;
}
const refused = async (work: Promise<unknown>, text: RegExp) => assert.rejects(work, (error: unknown) => error instanceof MemberAnswerError && text.test(error.message));
/** This server's raids only: the database also holds what the scripts before this one made. */
const raidsHere = (world: World) => prisma.raid.count({ where: { guildId: world.guild.id } });
const day = nextDays(ZONE, 5, "en")[3]!.value;
const posts = (world: World, name: string) => world.discord.messagesIn(world.channel(name));
const form = (over: Record<string, string> = {}) => ({ raid: "hyjal", day, time: "7:00", loot: "MS_OS_PLUS1", note: "", ...over });

for (const language of ["en", "fr"] as const) {
  // 1. A member on a server with cores: no choice of core anywhere, straight to the form, morning or evening asked, posted for everyone.
  let world = await server(language, { cores: true });
  const first = await menu(world, MEMBER);
  shots[`${language}-menu`] = first;
  assert.deepEqual(values(first), ["DUNGEON", "RAID", "BATTLEGROUND", "ARENA", "WORLDPVP"]);
  assert.ok(!JSON.stringify(first).includes("Pull Before Ready"), "a member's menu names no core");
  const opened = await pickRaid(world, MEMBER);
  assert.equal(opened.modal.custom_id, "dguide:raid:open");
  shots[`${language}-open-form`] = opened.modal;
  const sent = await send(world, MEMBER, "open", form({ note: language === "fr" ? "rerolls bienvenus" : "alts welcome" }), "evening");
  shots[`${language}-half`] = sent.all[0]; shots[`${language}-open-done`] = sent.last;
  assert.equal(sent.all[0].components[0].components.length, 3);
  const open = await prisma.raid.findFirstOrThrow({ where: { guildId: world.guild.id }, include: { leader: true } });
  assert.equal(open.title, "Hyjal Summit"); assert.equal(open.open, true); assert.equal(open.coreId, null); assert.equal(open.publicPug, false);
  assert.equal(localParts(open.scheduledAt, ZONE).hour, 19); assert.equal(open.leader?.discordUserId, MEMBER);
  assert.deepEqual([open.tankLimit, open.healerLimit, open.dpsLimit, open.lootMethod], [2, 5, 13, "MS_OS_PLUS1"]);
  assert.equal(posts(world, "raid-signup").length, 1); assert.equal(posts(world, "pbr-raids").length, 0);
  shots[`${language}-open-post`] = structuredClone(posts(world, "raid-signup")[0]);
  // Nobody is pinged by the post, and it is on no public page.
  assert.ok(!/<@&?\d|@everyone|@here/.test(posts(world, "raid-signup")[0]!.content));
  assert.equal((await publicRaids(prisma, () => true)).length, 0);

  // 2. Limits: the same raid twice, then a third one.
  await refused(send(world, MEMBER, "open", form({ time: "7 pm" })), language === "fr" ? /déjà publié/ : /already posted/);
  await send(world, MEMBER, "open", form({ raid: "barrow", time: "9 p.m.", loot: "SOFT_RES" }));
  const third = await send(world, MEMBER, "open", form({ raid: "onyxia", time: "20h30" }));
  assert.match(third.last.content, language === "fr" ? /déjà 2 raids ouverts/ : /already have 2 open raids/);
  shots[`${language}-limit`] = third.last;
  assert.equal(await prisma.raid.count({ where: { guildId: world.guild.id } }), 2);
  const unread = await send(world, LEADER, "open", form({ time: "soon" }));
  assert.match(unread.all[0].content, language === "fr" ? /pas compris/ : /couldn't read/); shots[`${language}-unread`] = unread.all[0];
  const unanswered = await send(world, LEADER, "open", form());
  assert.match(unanswered.last.content, language === "fr" ? /expiré/ : /expired/);
  assert.equal(await prisma.raid.count({ where: { guildId: world.guild.id } }), 2);

  // 3. The poster edits and cancels; another member can't.
  const lead = act(world, MEMBER, "x"); await handleLeadButton(lead.i, open.id);
  shots[`${language}-panel`] = lead.state.last;
  const editId = lead.state.last.components.flatMap((row: any) => row.components).find((c: any) => c.custom_id.endsWith(":edit")).custom_id as string;
  const edit = act(world, MEMBER, editId); await handleOfficerButton(edit.i);
  shots[`${language}-edit-form`] = edit.state.modal;
  const boxes = Object.fromEntries(edit.state.modal.components.map((row: any) => [row.components[0].custom_id, row.components[0].value ?? ""]));
  assert.equal(boxes["time"], `${day} 19:00`);
  const submitEdit = (userId: string, time: string, ...answers: Answer[]) => { const a = act(world, userId, edit.state.modal.custom_id, { fields: { getTextInputValue: (id: string) => id === "time" ? time : boxes[id] ?? "" } }, ...answers); return handleOfficerModal(a.i).then(() => a.state.last); };
  await submitEdit(MEMBER, `${day} 20:00`);
  assert.equal((await prisma.raid.findUniqueOrThrow({ where: { id: open.id } })).healerLimit, 5, "a new hour keeps the seats");
  assert.equal(localParts((await prisma.raid.findUniqueOrThrow({ where: { id: open.id } })).scheduledAt, ZONE).hour, 20);
  await submitEdit(MEMBER, `${language === "fr" ? "demain" : "tomorrow"} 8:30`, "evening");
  assert.deepEqual([20, 30], (({ hour, minute }) => [hour, minute])(localParts((await prisma.raid.findUniqueOrThrow({ where: { id: open.id } })).scheduledAt, ZONE)));
  // An end added, kept with a new hour on the raid's own day, then taken out of the box.
  const now = async () => prisma.raid.findUniqueOrThrow({ where: { id: open.id } });
  const clock = (date: Date | null) => { if (!date) return null; const { hour, minute, day } = localParts(date, ZONE); return [day, hour, minute]; };
  const on = Number(day.slice(8)), next = Number(nextDays(ZONE, 5, "en")[4]!.value.slice(8));
  const edited = await submitEdit(MEMBER, language === "fr" ? `${day} 20h à 0h30` : `${day} 8pm to 12:30am`);
  assert.deepEqual([clock((await now()).scheduledAt), clock((await now()).plannedEndAt)], [[on, 20, 0], [next, 0, 30]]);
  assert.match(edited.content, language === "fr" ? /:F> à <t:/ : /:F> to <t:/);
  assert.match(JSON.stringify(posts(world, "raid-signup")[0]), language === "fr" ? /:F> à <t:\d+:t>/ : /:F> to <t:\d+:t>/);
  await submitEdit(MEMBER, language === "fr" ? "21h à 23h" : "9pm to 11pm");
  assert.deepEqual([clock((await now()).scheduledAt), clock((await now()).plannedEndAt)], [[on, 21, 0], [on, 23, 0]]);
  await submitEdit(MEMBER, `${day} 21:00`);
  assert.equal((await now()).plannedEndAt, null);
  // A date that can be two days: nothing moves until it is fixed, and what was typed is still in the form.
  let refill: any = null;
  await submitEdit(MEMBER, "05/01 20h", { date: language === "fr" ? "12 mars" : "Mar 12", time: "20h", see: (one) => { refill = one; } }, "ok");
  assert.deepEqual(refill.components.map((label: any) => label.component.value), ["05/01", "20h"]);
  assert.equal(clock((await now()).scheduledAt)![0], 12);
  assert.match((await submitEdit(OTHER, `${day} 21:00`)).content, /Only Officers/);
  const stranger = act(world, OTHER, editId); await handleOfficerButton(stranger.i); assert.equal(stranger.state.modal, null);
  const noCancel = act(world, OTHER, `raidlead:${open.id}:CANCEL`); await handleLeaderPanelButton(noCancel.i);
  assert.equal((await prisma.raid.findUniqueOrThrow({ where: { id: open.id } })).status, "PLANNED");

  // 3b. "Other date…": the day is typed, shown in full, then posted with its end, past midnight.
  assert.equal(opened.modal.components[1].component.options.at(-1).value, "other");
  await prisma.raid.updateMany({ where: { guildId: world.guild.id, NOT: { id: open.id } }, data: { status: "CANCELLED" } });
  let blank: any = null;
  const far = await send(world, MEMBER, "open", form({ day: "other", time: language === "fr" ? "20h à 0h30" : "8 pm to 12:30 am" }),
    { date: language === "fr" ? "20 janv" : "jan 20", time: language === "fr" ? "20h à 0h30" : "8 pm to 12:30 am", see: (one) => { blank = one; } }, "ok");
  assert.deepEqual(blank.components.map((label: any) => label.component.value ?? null), [null, language === "fr" ? "20h à 0h30" : "8 pm to 12:30 am"]);
  shots[`${language}-other-ask`] = far.all[0]; shots[`${language}-other-form`] = blank; shots[`${language}-other-check`] = far.all[1]; shots[`${language}-other-done`] = far.last;
  const typedDay = await prisma.raid.findFirstOrThrow({ where: { guildId: world.guild.id }, orderBy: { createdAt: "desc" } });
  assert.deepEqual([clock(typedDay.scheduledAt), clock(typedDay.plannedEndAt)], [[20, 20, 0], [21, 0, 30]]);
  shots[`${language}-other-post`] = structuredClone(posts(world, "raid-signup").at(-1));
  await prisma.raid.delete({ where: { id: typedDay.id } });
  // Left at the check: nothing is posted.
  const count = await raidsHere(world);
  assert.match((await send(world, MEMBER, "open", form({ day: "other" }), { date: "jan 20", time: "8pm" })).last.content, language === "fr" ? /expiré/ : /expired/);
  assert.equal(await raidsHere(world), count);
  await prisma.raid.updateMany({ where: { guildId: world.guild.id }, data: { status: "PLANNED" } });

  // 4. Its leader leaves the server: the raid stays, asks for a leader, and the officers' log says so.
  const log: string[] = [];
  assert.equal(await releaseOpenRaids(world.discord.guild, world.guild.id, MEMBER, async (text) => { log.push(text(language)); }), 2);
  assert.equal(await prisma.raid.count({ where: { guildId: world.guild.id, leaderMemberId: null, status: "PLANNED" } }), 2);
  assert.match(log[0]!, language === "fr" ? /Thibault a quitté/ : /Thibault left/);
  shots[`${language}-left`] = { content: log[0] };
  const cancel = act(world, LEADER, `raidlead:${open.id}:CANCEL`); await handleLeaderPanelButton(cancel.i);
  assert.equal((await prisma.raid.findUniqueOrThrow({ where: { id: open.id } })).status, "CANCELLED");

  // 5. A Raid Leader picks a core: private everywhere.
  world = await server(language, { cores: true });
  const who = await pickRaid(world, LEADER);
  assert.deepEqual(values(who.last).length, 3); assert.equal(values(who.last)[0], "open");
  shots[`${language}-who`] = who.last;
  const coreForm = await pickFor(world, LEADER, world.core!.id);
  shots[`${language}-core-form`] = coreForm.modal;
  assert.equal(coreForm.modal.components.length, 4);
  assert.equal(coreForm.modal.components[0].component.options.find((o: any) => o.default).value, "hyjal");
  const done = await send(world, LEADER, world.core!.id, form({ time: "8 pm" }));
  shots[`${language}-core-done`] = done.last;
  const made = await prisma.raid.findFirstOrThrow({ where: { guildId: world.guild.id } });
  assert.deepEqual([made.title, made.coreId, made.recruitingAt, made.open, made.publicPug], ["Hyjal Summit — Pull Before Ready", world.core!.id, null, false, false]);
  assert.deepEqual([made.tankLimit, made.healerLimit, made.dpsLimit], [2, 6, 12], "the core's own seats");
  assert.equal(posts(world, "pbr-raids").length, 1); shots[`${language}-core-post`] = structuredClone(posts(world, "pbr-raids")[0]);
  for (const name of ["raid-signup", "group-finder", "officer-log"]) assert.equal(posts(world, name).length, 0, `${name} says nothing of a core's raid`);
  // The addon's guild event list is split by raidViewers: this raid has viewers, so it never becomes a guild event.
  const viewers = await raidViewers(prisma, world.guild.id);
  assert.ok(viewers[0]!.viewers instanceof Set && viewers[0]!.viewers.size === 0);
  assert.equal((await upcomingRaidsForAddon(prisma, world.guild.id)).filter((raid) => !viewers.find((v) => v.id === raid.id)?.viewers).length, 0);
  await refused(send(world, LEADER, world.core!.id, form({ time: "8 pm" })), language === "fr" ? /déjà un raid/ : /already has a raid/);
  // Another size takes that raid's seats; a core with no channel of its own posts nowhere.
  await send(world, LEADER, world.core!.id, form({ raid: "onyxia", time: "9 pm" }));
  assert.equal((await prisma.raid.findFirstOrThrow({ where: { guildId: world.guild.id, title: { startsWith: "Onyxia" } } })).healerLimit, 8);
  const alt = await prisma.raidCore.findFirstOrThrow({ where: { guildId: world.guild.id, name: "Alt Night" } });
  const nowhere = await send(world, LEADER, alt.id, form({ raid: "barrow", time: "9 pm" }));
  assert.match(nowhere.last.content, language === "fr" ? /rien n'est publié/ : /nothing was posted/);
  assert.equal(posts(world, "raid-signup").length, 0);

  // 6. A core's officer who leads nothing else: open raids and that core only. A member who guesses the form's id gets nothing.
  assert.deepEqual(values((await pickRaid(world, CORE_OFFICER)).last), ["open", world.core!.id]);
  const before = await raidsHere(world);
  const wrongCore = await send(world, CORE_OFFICER, alt.id, form({ time: "10 pm" })); assert.match(wrongCore.last.content, /access/);
  await send(world, MEMBER, world.core!.id, form({ time: "10 pm" }));
  assert.equal((await pickFor(world, MEMBER, world.core!.id)).modal, null);
  assert.equal(await raidsHere(world), before);
  await prisma.raidCore.update({ where: { id: alt.id }, data: { archivedAt: new Date() } });
  await send(world, LEADER, alt.id, form({ time: "10 pm" })); assert.equal(await raidsHere(world), before);

  // 7. Raid Leaders only: members lose the choice, a form already open is refused, a core's officer keeps the core.
  world = await server(language, { cores: true, leadersOnly: true });
  assert.ok(!values(await menu(world, MEMBER)).includes("RAID"));
  assert.match((await send(world, MEMBER, "open", form({ time: "8 pm" }))).last.content, language === "fr" ? /seuls les chefs de raid/ : /only Raid Leaders/);
  assert.deepEqual(values((await pickRaid(world, CORE_OFFICER)).last), [world.core!.id]);
  await send(world, LEADER, "open", form({ time: "8 pm" })); assert.equal(await raidsHere(world), 1);

  // 7b. A weekly core raid and a cancelled one keep their length, and an old raid without an end stays without one.
  const service = createRaidService(prisma), week = 7 * 86_400_000, start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 86_400_000), length = 4.5 * 3_600_000;
  const weekly = await service.create({ guildId: world.guild.id, title: "Weekly night", scheduledAt: start, plannedEndAt: new Date(start.getTime() + length), createdBy: LEADER, repeatWeekly: true });
  const nextWeek = await service.createNextRepeat(weekly.id, world.guild.id);
  assert.equal(nextWeek!.plannedEndAt!.getTime() - nextWeek!.scheduledAt.getTime(), length);
  assert.equal((await service.edit(weekly.id, world.guild.id, { scheduledAt: new Date(start.getTime() + 3_600_000) })).plannedEndAt!.getTime(), start.getTime() + 3_600_000 + length);
  await service.cancel(weekly.id, world.guild.id);
  const back = await service.reopen(weekly.id, world.guild.id, { weekly: true }, new Date(start.getTime() + 2 * 86_400_000));
  assert.equal(back.scheduledAt.getTime(), start.getTime() + 3_600_000 + week); assert.equal(back.plannedEndAt!.getTime() - back.scheduledAt.getTime(), length);
  const old = await service.create({ guildId: world.guild.id, title: "Old raid", scheduledAt: start, createdBy: LEADER });
  assert.equal((await service.edit(old.id, world.guild.id, { scheduledAt: new Date(start.getTime() + 3_600_000) })).plannedEndAt, null);
  await assert.rejects(service.edit(old.id, world.guild.id, { plannedEndAt: start }), /end must be after the start/);
  // A core's weekly schedule gives each night its end.
  await saveCoreWeeklySchedule(prisma, world.guild.id, world.core!.id, "mardi/jeudi 20h à 0h30", LEADER);
  const nights = await prisma.raid.findMany({ where: { id: { in: await fillCoreWeeklyRaids(prisma, world.guild.id, world.core!.id) } } });
  assert.ok(nights.length >= 1 && nights.every((night) => night.plannedEndAt!.getTime() - night.scheduledAt.getTime() === length && localParts(night.plannedEndAt!, ZONE).minute === 30));

  // 8. No signup channel: members are not offered it, a Raid Leader is told what to set. No cores: a Raid Leader gets the form at once.
  world = await server(language, { channel: false });
  assert.ok(!values(await menu(world, MEMBER)).includes("RAID"));
  assert.ok(values(await menu(world, LEADER)).includes("RAID"));
  const told = await pickRaid(world, LEADER);
  assert.equal(told.modal, null); assert.match(told.last.content, /\/config channel/); shots[`${language}-no-channel`] = told.last;
  world = await server(language);
  assert.equal((await pickRaid(world, LEADER)).modal.custom_id, "dguide:raid:open");
}
await prisma.guild.deleteMany({ where: { discordId: FAKE_GUILD_ID } });
if (process.env["FINDER_RAIDS_SHOTS"]) (await import("node:fs")).writeFileSync(process.env["FINDER_RAIDS_SHOTS"], JSON.stringify(shots, null, 1));
console.log("Group finder raids: members, leaders, core officers, limits, privacy, missing channel, English and French passed.");
await prisma.$disconnect();
