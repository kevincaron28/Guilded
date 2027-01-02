import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { RaidRole, RaidStatus } from "../generated/prisma/client.js";
import { t, type Lang } from "../i18n.js";
import { characterDisplayLine, hasStaleGear, staleGearNote, type ClassEmojis, type DisplayCharacter } from "./character-display.js";
import { boundRosterEmbed } from "./roster-embed-limits.js";
import { DPS_KINDS, type DpsKind } from "./dps-kind.js";
import { discordEnd } from "./raid-time.js";

// The live raid signup post: who signed up in each role (with the count and
// "FULL" when a role is at its limit), who is maybe or waiting, and for a
// core raid which players are core mains (⭐), on the bench (🪑) or still
// missing. Pure, so it can be tested without Discord.

// kind: melee or ranged for a DPS player whose spec is known (services/dps-kind.ts).
export interface SignupRow { memberId: string; characterId?: string | null; character?: DisplayCharacter | null; displayName: string; role: RaidRole; status: string; late?: boolean; kind?: DpsKind | null; roleGuessed?: boolean; fromGame?: boolean; /** Known to be under the raid's level (raid-level.ts): the level. */ tooLow?: number; }
export interface CoreRow { memberId: string; characterId?: string | null; character?: DisplayCharacter | null; backupCharacterIds?: string[]; displayName: string; role: RaidRole; bench: boolean; kind?: DpsKind | null; }

export interface SignupEmbedInput {
  lang: Lang;
  raid: {
    id: string; title: string; description: string | null; status: RaidStatus; scheduledAt: Date; plannedEndAt?: Date | null;
    tankLimit: number | null; healerLimit: number | null; dpsLimit: number | null;
    meleeLimit?: number | null; rangedLimit?: number | null;
    signupsCloseAt?: Date | null;
  };
  signups: SignupRow[];
  classEmojis?: ClassEmojis;
  now?: Date;
  // `loot`: the core's loot method in the guild's language (services/core-loot.ts), the same as on its card.
  core?: { name: string; members: CoreRow[]; loot?: string | null } | undefined;
  // A private core raid (core-privacy.ts): its open spots are the core's, not the whole guild's.
  coreOnly?: boolean | undefined;
  // Open raids (services/open-raid.ts): the loot method's label and the leader's name (null: one is wanted).
  openRaid?: { open: boolean; loot: string | null; leader: string | null } | undefined;
  // In-game calendar answers of characters not linked to Discord ("Name", "Name?" for tentative; services/calendar-sync.ts).
  gameOnly?: readonly string[] | undefined;
  // (10 Dec 2026) Signed-up characters already saved to this raid this reset, from their addon ("Thrall 3/8"; raid-progress.ts lockouts).
  saved?: readonly string[] | undefined;
  // (1 Jan 2027) The post has the Class & role button, where a player can say that an in-game answer (🎮) is theirs (raid-mine.ts).
  askMine?: boolean | undefined;
  // (2 Jan 2027) The raid's minimum level, for the line that explains the ⬆️ marks.
  minLevel?: number | undefined;
}

const ROLES: RaidRole[] = ["TANK", "HEALER", "DPS"];
const ROLE_ICON: Record<RaidRole, string> = { TANK: "🛡️", HEALER: "💚", DPS: "⚔️" };
const FIELD_MAX = 1000;

function clip(lines: string[]): string {
  let text = "";
  for (let i = 0; i < lines.length; i++) {
    const next = text ? `${text}\n${lines[i]}` : lines[i] ?? "";
    if (next.length > FIELD_MAX - 20) return `${text}\n… +${lines.length - i}`;
    text = next;
  }
  return text || "—";
}

// ⭐ for a core main and 🪑 for the core's bench, unless they signed up with a character
// that is neither their core character nor an approved backup.
export function coreMark(core: SignupEmbedInput["core"]): (memberId: string, characterId?: string | null) => string {
  const mains = new Set(core?.members.filter((m) => !m.bench).map((m) => m.memberId));
  const bench = new Set(core?.members.filter((m) => m.bench).map((m) => m.memberId));
  return (memberId, characterId) => {
    const spot = core?.members.find(member => member.memberId === memberId);
    if (characterId && spot && spot.characterId !== characterId && !spot.backupCharacterIds?.includes(characterId)) return "";
    return mains.has(memberId) ? "⭐ " : bench.has(memberId) ? "🪑 " : "";
  };
}

// Free slots per role on a raid with slot caps (roles without a cap are left out).
export function openSpots(caps: Record<RaidRole, number | null>, signups: { role: RaidRole; status: string }[]): { role: RaidRole; open: number }[] {
  return ROLES.flatMap((role) => {
    const cap = caps[role];
    if (cap === null) return [];
    const open = cap - signups.filter((s) => s.status === "SIGNED_UP" && s.role === role).length;
    return open > 0 ? [{ role, open }] : [];
  });
}

// Free melee and ranged seats on a raid that limits them (kinds without a limit are left out).
export function openKindSpots(caps: Record<DpsKind, number | null | undefined>, signups: { role: RaidRole; status: string; kind?: DpsKind | null }[]): { kind: DpsKind; open: number }[] {
  return DPS_KINDS.flatMap((kind) => {
    const cap = caps[kind];
    if (cap === null || cap === undefined) return [];
    const open = cap - signups.filter((s) => s.status === "SIGNED_UP" && s.role === "DPS" && s.kind === kind).length;
    return open > 0 ? [{ kind, open }] : [];
  });
}

export function buildSignupEmbed(input: SignupEmbedInput): EmbedBuilder {
  const { lang, raid, signups, core } = input;
  const now = input.now ?? new Date();
  const label = (row: SignupRow | CoreRow) => characterDisplayLine(row.displayName, row.character, lang, input.classEmojis, now)
    + ("late" in row && row.late ? " ⏰" : "") + ("roleGuessed" in row && row.roleGuessed ? " ❔" : "") + ("tooLow" in row && row.tooLow ? ` ⬆️ ${row.tooLow}` : "");
  const roleName = (role: RaidRole) => t(lang, `role.${role}` as const);
  const mark = coreMark(core);
  const caps: Record<RaidRole, number | null> = { TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit };
  const signed = signups.filter((s) => s.status === "SIGNED_UP");
  const byName = (a: SignupRow, b: SignupRow) => a.displayName.localeCompare(b.displayName);

  const embed = new EmbedBuilder()
    .setTitle(`⚜️ ${raid.title}`)
    .addFields(
      { name: t(lang, "signup.status"), value: t(lang, `status.${raid.status}` as const), inline: true },
      { name: t(lang, "signup.start"), value: `<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:F>${discordEnd(raid.plannedEndAt, lang)}`, inline: true },
      { name: t(lang, "signup.total"), value: String(signed.length), inline: true }
    )
    .setFooter({ text: raid.status === "PLANNED" ? t(lang, "signup.footer.open") : t(lang, "signup.footer.closed", { id: raid.id }) });
  if (raid.description) embed.setDescription(raid.description);
  if (core?.loot) embed.addFields({ name: t(lang, "signup.loot"), value: core.loot, inline: true });
  if (input.openRaid) {
    if (input.openRaid.loot && !core) embed.addFields({ name: t(lang, "signup.loot"), value: input.openRaid.loot, inline: true });
    if (input.openRaid.open) embed.addFields({ name: `👑 ${t(lang, "signup.leader")}`, value: input.openRaid.leader ?? t(lang, "signup.leaderWanted"), inline: true });
  }
  // Discord renders <t:…:R> as a live "in 3 hours" / "2 hours ago", so the post needs no refresh at the deadline.
  if (raid.status === "PLANNED" && raid.signupsCloseAt) {
    embed.addFields({ name: t(lang, "signup.closes"), value: `<t:${Math.floor(raid.signupsCloseAt.getTime() / 1000)}:R>`, inline: true });
  }

  for (const role of ROLES) {
    const players = signed.filter((s) => s.role === role).sort(byName);
    const cap = caps[role];
    const full = cap !== null && players.length >= cap;
    const count = cap !== null ? `${players.length}/${cap}` : String(players.length);
    const split = role === "DPS" && players.some((p) => p.kind)
      ? ` · ${t(lang, "signup.dpsSplit", { melee: players.filter((p) => p.kind === "MELEE").length, ranged: players.filter((p) => p.kind === "RANGED").length })}` : "";
    embed.addFields({
      name: `${ROLE_ICON[role]} ${roleName(role)} ${count}${full ? ` · ${t(lang, "signup.full")}` : ""}${split}`,
      value: clip(players.map((p) => `${mark(p.memberId, p.characterId)}${label(p)}`)),
      inline: true
    });
  }

  const listOf = (status: string, showRole: boolean) => signups.filter((s) => s.status === status).sort(byName)
    .map((s) => `${mark(s.memberId, s.characterId)}${label(s)}${showRole ? ` (${roleName(s.role)})` : ""}`);
  const maybe = listOf("MAYBE", true);
  const waitlist = signups.filter((s) => s.status === "WAITLISTED")
    .map((s) => `${mark(s.memberId, s.characterId)}${label(s)} (${roleName(s.role)})`); // the store returns waitlisted players in order
  if (maybe.length) embed.addFields({ name: t(lang, "signup.maybe"), value: clip(maybe), inline: false });
  if (waitlist.length) embed.addFields({ name: t(lang, "signup.waitlist"), value: clip(waitlist), inline: false });
  if (input.saved?.length) embed.addFields({ name: `🔒 ${t(lang, "signup.section.saved")} (${input.saved.length})`, value: clip([input.saved.map(name => escapeMarkdown(name)).join(" · "), `-# ${t(lang, "signup.savedNote")}`]), inline: false });
  if (input.gameOnly?.length) embed.addFields({ name: `🎮 ${t(lang, "signup.section.gameOnly")} (${input.gameOnly.length})`, value: clip([input.gameOnly.map(name => escapeMarkdown(name)).join(" · "), `-# ${t(lang, "signup.gameOnlyNote")}`]), inline: false });

  if (core) {
    const answered = new Set(signups.map((s) => s.memberId));
    const missing = core.members.filter((m) => !m.bench && !answered.has(m.memberId)).sort((a, b) => a.displayName.localeCompare(b.displayName));
    const benchFree = core.members.filter((m) => m.bench && !answered.has(m.memberId)).sort((a, b) => a.displayName.localeCompare(b.displayName));
    embed.addFields({ name: t(lang, "signup.core"), value: `**${core.name}** — ${t(lang, "signup.coreLegend")}`, inline: false });
    if (missing.length) embed.addFields({ name: t(lang, "signup.coreMissing", { count: missing.length }), value: clip(missing.map((m) => `${label(m)} (${roleName(m.role)})`)), inline: false });
    if (benchFree.length) embed.addFields({ name: t(lang, "signup.benchFree", { count: benchFree.length }), value: clip(benchFree.map((m) => `🪑 ${label(m)} (${roleName(m.role)})`)), inline: false });
    // Not enough core members for tonight: anyone in the guild can take the free slots, unless the raid is still private to the core.
    const free = raid.status === "PLANNED" ? openSpots(caps, signups) : [];
    if (free.length) {
      embed.addFields({ name: t(lang, input.coreOnly ? "signup.openSpotsCore" : "signup.openSpots"), value: free.map((spot) => `${ROLE_ICON[spot.role]} ${spot.open} ${roleName(spot.role)}`).join(" · "), inline: false });
    }
  }
  if (input.minLevel && signups.some(row => row.tooLow)) embed.setFooter({ text: `${embed.data.footer?.text ?? ""}\n${t(lang, "signup.levelLegend", { min: input.minLevel })}`.trim() });
  if (signups.some(row => row.fromGame)) embed.setFooter({ text: `${embed.data.footer?.text ?? ""}\n${t(lang, input.askMine ? "signup.gameLegendAsk" : "signup.gameLegend")}`.trim() });
  if (signups.some(row => row.late && row.status !== "CANCELLED")) {
    embed.setFooter({ text: `${embed.data.footer!.text}\n${t(lang, "signup.lateLegend")}` });
  }
  if ([...signups, ...(core?.members ?? [])].some(row => hasStaleGear(row.character, now))) {
    embed.setFooter({ text: `${embed.data.footer!.text}\n${staleGearNote(lang)}` });
  }
  return boundRosterEmbed(embed);
}
