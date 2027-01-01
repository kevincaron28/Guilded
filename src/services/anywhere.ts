import type { PrismaClient } from "../generated/prisma/client.js";
import { classColor, drawable, type CardRow, type ScoreCard } from "./score-card.js";
import { runLabel } from "./dungeon-card.js";
import { storedDungeonName } from "./dungeon-names.js";
import { ROUTE_WINGS } from "./dungeon-rating.js";
import { formatDuration } from "./dungeon-rules.js";
import { canonicalClass } from "./character-display.js";
import { CLASS_NAMES_FR } from "../permissions.js";

// 10.1 "Use Guilded anywhere": /guilded profile and /guilded runs, a user-installable command (Discord's "Add to My Apps"), so a member
// can pull up their own Guilded profile and dungeon runs in DMs, group DMs and servers that don't have the bot. Everything here is about
// the person who runs it, read across every server they are a member of; nothing about anyone else.
//
// Private (default): only the person sees the answer, with all of their own data (server names included).
// Shared (share:true): a message everyone in that chat sees, so the public-page rules hold, the same as the website:
//   - "Hide my profile" (/character privacy action:hide) is on: nothing is shared; the person gets their private card and how to show it again;
//   - runs only from servers that share their runs publicly (/mod leaderboard: publicDungeonRuns, from publicDungeonRunsSince), never test servers;
//   - no Discord server names, and no character an officer or the owner took off the public pages (PublicBoardHide);
//   - no other party member's name (a run row shows the person's own character only).

export type AnywhereLang = "en" | "fr";

export interface AnywhereCharacter {
  name: string; realm: string; level: number | null; className: string; race: string | null; isMain: boolean;
  serverName: string;
  /** An officer or the owner took this character off the public pages. */
  boardHidden: boolean;
}

export interface AnywhereRun {
  runRef: string; dungeonName: string; instanceId: number; difficultyId: number;
  state: string; durationSec: number | null; endedAt: Date | null;
  /** The person's own character in the run, and their deaths (null: not tracked). */
  character: string; deaths: number | null;
  /** The run's server shares its runs publicly, and this run falls in the shared window. */
  publicOk: boolean;
  /** The run's character is one an officer or the owner took off the public pages (its runs read as hidden there too). */
  boardHidden?: boolean;
}

export interface AnywhereData {
  hidden: boolean;
  characters: AnywhereCharacter[];
  /** Newest first, one row per run (a run several servers received counts once). */
  runs: AnywhereRun[];
}

/** How many of the newest runs are read (counts on the card say so past this). */
export const ANYWHERE_RUNS_READ = 500;
/** Rows on the runs card. */
export const ANYWHERE_RUN_ROWS = 8;
const CHARACTER_ROWS = 10;

const say = (lang: AnywhereLang, en: string, fr: string) => lang === "fr" ? fr : en;
const realmKeyOf = (realm: string | null | undefined) => (realm ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const isHiddenProfile = async (db: Pick<PrismaClient, "publicProfileHidden">, discordUserId: string): Promise<boolean> =>
  Boolean(await db.publicProfileHidden.findUnique({ where: { discordUserId }, select: { discordUserId: true } }));

type Db = Pick<PrismaClient, "publicProfileHidden" | "member" | "character" | "publicBoardHide" | "dungeonRun">;

/** Everything the two cards need about one Discord user, across every server they are a member of (members who left are skipped). */
export async function loadAnywhere(db: Db, discordUserId: string): Promise<AnywhereData> {
  const [hidden, members] = await Promise.all([
    isHiddenProfile(db, discordUserId),
    db.member.findMany({
      where: { discordUserId, status: { not: "LEFT" } },
      select: { id: true, guildId: true, guild: { select: { name: true, isTestServer: true, settings: { select: { publicDungeonRuns: true, publicDungeonRunsSince: true } } } } },
      take: 100
    })
  ]);
  if (!members.length) return { hidden, characters: [], runs: [] };
  const memberIds = members.map((member) => member.id);
  const byMember = new Map(members.map((member) => [member.id, member]));
  const byGuild = new Map(members.map((member) => [member.guildId, member.guild]));

  const characterRows = await db.character.findMany({
    where: { memberId: { in: memberIds } },
    select: { name: true, displayName: true, realm: true, level: true, className: true, race: true, isMain: true, memberId: true },
    orderBy: [{ isMain: "desc" }, { level: "desc" }, { name: "asc" }],
    take: 50
  });
  // Run rows keep only the character's name, so their names are looked up too.
  const runRows = await db.dungeonRun.findMany({
    where: { valid: true, players: { some: { memberId: { in: memberIds } } } },
    orderBy: [{ endedAt: "desc" }, { createdAt: "desc" }],
    select: {
      runRef: true, guildId: true, dungeonName: true, instanceId: true, difficultyId: true, state: true, durationSec: true, startedAt: true, endedAt: true,
      players: { where: { memberId: { in: memberIds } }, select: { character: true, deaths: true }, take: 1 }
    },
    take: ANYWHERE_RUNS_READ
  });
  const nameKeyOf = (name: string) => name.trim().toLowerCase();
  const names = [...new Set([
    ...characterRows.flatMap((row) => [row.name, row.displayName ?? ""]),
    ...runRows.map((row) => row.players[0]?.character ?? "")
  ].map(nameKeyOf).filter(Boolean))];
  const boardHides = names.length ? await db.publicBoardHide.findMany({ where: { nameKey: { in: names } }, select: { nameKey: true, realmKey: true }, take: 500 }) : [];
  const isBoardHidden = (name: string, realm: string) => boardHides.some((hide) => hide.nameKey === nameKeyOf(name) && (hide.realmKey === "" || hide.realmKey === realmKeyOf(realm)));
  // A run row has no realm: any hide of that name counts (privacy errs on the hiding side, as on the public pages).
  const isRunNameHidden = (name: string) => Boolean(name) && boardHides.some((hide) => hide.nameKey === nameKeyOf(name));

  // The same character linked in two servers is one character.
  const seen = new Set<string>();
  const characters: AnywhereCharacter[] = [];
  for (const row of characterRows) {
    const key = `${row.name.trim().toLowerCase()}|${realmKeyOf(row.realm)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    characters.push({
      name: (row.displayName || row.name).trim(), realm: row.realm, level: row.level ?? null, className: row.className, race: row.race?.trim() || null,
      isMain: row.isMain, serverName: byMember.get(row.memberId)?.guild?.name ?? "",
      boardHidden: isBoardHidden(row.name, row.realm) || (Boolean(row.displayName) && isBoardHidden(row.displayName!, row.realm))
    });
  }

  const runs: AnywhereRun[] = [];
  const runIndex = new Map<string, number>();
  for (const row of runRows) {
    const guild = byGuild.get(row.guildId);
    const since = guild?.settings?.publicDungeonRunsSince ?? null;
    const when = row.startedAt ?? row.endedAt;
    const publicOk = Boolean(guild && !guild.isTestServer && guild.settings?.publicDungeonRuns && (!since || (when !== null && when >= since)));
    const player = row.players[0];
    const known = runIndex.get(row.runRef);
    if (known !== undefined) {
      // A run more than one of their servers received: public when any of those servers shares it.
      if (publicOk) runs[known]!.publicOk = true;
      continue;
    }
    runIndex.set(row.runRef, runs.length);
    runs.push({ runRef: row.runRef, dungeonName: row.dungeonName, instanceId: row.instanceId, difficultyId: row.difficultyId, state: row.state,
      durationSec: row.durationSec, endedAt: row.endedAt, character: player?.character ?? "", deaths: player?.deaths ?? null, publicOk,
      boardHidden: isRunNameHidden(player?.character ?? "") });
  }
  // Name the wing of the runs the card can show (Lower or Upper Blackrock Spire): only theirs are read again with their kills.
  const shown = runs.filter((run) => ROUTE_WINGS[run.instanceId]);
  const fastest = shown.filter((run) => run.state === "COMPLETED" && run.durationSec !== null).sort((a, b) => a.durationSec! - b.durationSec!)[0];
  const refs = [...new Set([...shown.slice(0, 3 * ANYWHERE_RUN_ROWS), ...(fastest ? [fastest] : [])].map((run) => run.runRef))];
  if (refs.length) {
    const kills = await db.dungeonRun.findMany({ where: { valid: true, runRef: { in: refs }, guildId: { in: [...byGuild.keys()] } }, select: { runRef: true, competitionData: true } });
    const byRef = new Map(kills.map((row) => [row.runRef, row.competitionData]));
    for (const run of runs) if (byRef.has(run.runRef)) run.dungeonName = storedDungeonName({ dungeonName: run.dungeonName, instanceId: run.instanceId, competitionData: byRef.get(run.runRef) });
  }
  return { hidden, characters, runs };
}

export const hasAnything = (data: AnywhereData) => data.characters.length > 0 || data.runs.length > 0;

/** What a card may show: all of it in private; in a shared post only what the public pages would show. */
export function visibleOf(data: AnywhereData, share: boolean): { characters: AnywhereCharacter[]; runs: AnywhereRun[] } {
  if (!share) return { characters: data.characters, runs: data.runs };
  if (data.hidden) return { characters: [], runs: [] };
  return { characters: data.characters.filter((character) => !character.boardHidden), runs: data.runs.filter((run) => run.publicOk && !run.boardHidden) };
}

function classLabel(className: string, lang: AnywhereLang): string {
  const canonical = canonicalClass(className) ?? className;
  return lang === "fr" ? CLASS_NAMES_FR[canonical] ?? canonical : canonical;
}

function characterSub(character: AnywhereCharacter, lang: AnywhereLang, share: boolean): string {
  const parts = [
    character.level ? say(lang, `Level ${character.level}`, `Niveau ${character.level}`) : null,
    [character.race, classLabel(character.className, lang)].filter(Boolean).join(" "),
    character.realm || null,
    // A server's name stays in the private view: a shared post never says which Discord servers someone is in.
    !share && character.serverName ? character.serverName : null
  ].filter((part): part is string => Boolean(part));
  return parts.join(" · ");
}

const completedOf = (runs: AnywhereRun[]) => runs.filter((run) => run.state === "COMPLETED");
const cap = (count: number, total: number) => total >= ANYWHERE_RUNS_READ ? `${count}+` : String(count);

export interface AnywherePerson { name: string; portrait?: string | undefined }

/** /guilded profile: the person's characters (main first) and dungeon totals. */
export function profileCard(person: AnywherePerson, data: AnywhereData, options: { share: boolean; lang: AnywhereLang; footer: string }): ScoreCard {
  const { lang, share } = options;
  const { characters, runs } = visibleOf(data, share);
  const main = characters.find((character) => character.isMain) ?? characters[0];
  const done = completedOf(runs);
  const rows: CardRow[] = characters.slice(0, CHARACTER_ROWS).map((character) => ({
    name: character.name, color: classColor(canonicalClass(character.className) ?? character.className), sub: characterSub(character, lang, share),
    ...(character.isMain ? { right: say(lang, "Main", "Principal"), rightTone: "gold" as const } : {})
  }));
  const rowsMore = Math.max(0, characters.length - CHARACTER_ROWS);
  return {
    eyebrow: say(lang, "Guilded profile", "Profil Guilded"),
    title: drawable(person.name) ? person.name : say(lang, "Guilded member", "Membre Guilded"),
    subtitle: main
      ? `${main.name}${main.level ? ` · ${say(lang, "Level", "Niveau")} ${main.level}` : ""} · ${classLabel(main.className, lang)}`
      : say(lang, "No character linked yet", "Aucun personnage lié pour l'instant"),
    stats: [
      { label: say(lang, "Characters", "Personnages"), value: String(characters.length) },
      { label: say(lang, "Dungeons cleared", "Donjons terminés"), value: cap(done.length, runs.length), accent: "gold" },
      { label: say(lang, "Deathless", "Sans mort"), value: cap(done.filter((run) => run.deaths === 0).length, runs.length), accent: "green" }
    ],
    ...(rows.length ? { rowsLabel: say(lang, "Characters", "Personnages"), rows, rowsMore, moreLabel: say(lang, "more", "de plus") } : {}),
    ...(person.portrait ? { portrait: person.portrait } : {}),
    footer: options.footer
  };
}

function runRow(run: AnywhereRun, lang: AnywhereLang): CardRow {
  const when = run.endedAt ? run.endedAt.toISOString().slice(0, 10) : "";
  const completed = run.state === "COMPLETED";
  return {
    name: runLabel(run, lang),
    sub: [run.character, when].filter(Boolean).join(" · "),
    right: completed ? (run.durationSec !== null ? formatDuration(run.durationSec) : say(lang, "Cleared", "Terminé")) : say(lang, "Not finished", "Non terminé"),
    rightTone: completed ? (run.deaths === 0 ? "green" : "gold") : "red"
  };
}

/** /guilded runs: the person's newest dungeon runs and their fastest clear. */
export function runsCard(person: AnywherePerson, data: AnywhereData, options: { share: boolean; lang: AnywhereLang; footer: string }): ScoreCard {
  const { lang, share } = options;
  const { runs } = visibleOf(data, share);
  const done = completedOf(runs);
  const fastest = done.filter((run) => run.durationSec !== null).sort((a, b) => a.durationSec! - b.durationSec!)[0];
  return {
    eyebrow: say(lang, "Guilded dungeon runs", "Donjons Guilded"),
    title: drawable(person.name) ? person.name : say(lang, "Guilded member", "Membre Guilded"),
    subtitle: runs.length
      ? share ? say(lang, "Newest public runs", "Derniers donjons publics") : say(lang, "Newest runs, every server", "Derniers donjons, tous les serveurs")
      : share ? say(lang, "No public runs yet", "Aucun donjon public pour l'instant") : say(lang, "No runs yet", "Aucun donjon pour l'instant"),
    stats: [
      { label: say(lang, "Dungeons cleared", "Donjons terminés"), value: cap(done.length, runs.length), accent: "gold" },
      { label: say(lang, "Deathless", "Sans mort"), value: cap(done.filter((run) => run.deaths === 0).length, runs.length), accent: "green" },
      ...(fastest ? [{ label: say(lang, "Fastest clear", "Plus rapide"), value: formatDuration(fastest.durationSec!), note: runLabel(fastest, lang) }] : [])
    ],
    ...(runs.length ? { rowsLabel: say(lang, "Newest runs", "Derniers donjons"), rows: runs.slice(0, ANYWHERE_RUN_ROWS).map((run) => runRow(run, lang)), moreLabel: say(lang, "more", "de plus") } : {}),
    ...(person.portrait ? { portrait: person.portrait } : {}),
    footer: options.footer
  };
}

/** The same card as plain text, for when the picture can't be drawn (both render slots busy). */
export function cardText(card: ScoreCard): string {
  const lines = [`**${card.title}** · ${card.subtitle}`, card.stats.map((stat) => `${stat.label}: ${stat.value}`).join(" · ")];
  for (const row of card.rows ?? []) lines.push(`• ${row.name}${row.sub ? ` (${row.sub})` : ""}${row.right ? `: ${row.right}` : ""}`);
  if (card.rowsMore) lines.push(`• +${card.rowsMore} ${card.moreLabel ?? ""}`.trimEnd());
  return lines.join("\n").slice(0, 1900);
}
