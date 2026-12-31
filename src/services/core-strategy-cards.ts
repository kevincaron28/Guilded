import type { Lang } from "../i18n.js";

// The words of a raid core's strategies channel (28 December 2026): one pinned list and one card per boss. Text only, no Discord and
// no database, so the same words can be drawn or tested anywhere; services/core-strategies.ts posts them.
//
// Every raid comes with Kevin's own guide (28 December 2026, for every guild): an overview and a picture per boss, in data/raid-guides.
// The core's officers add their notes to it. Without a picture (a raid added later, or a server where the bot may not attach files) the bot
// knows the bosses' names, never how to kill them: a card is empty until an officer of the core writes its plan.

export interface StrategyBoss { key: string; name: string }
/** `guide`: data/raid-guides/<key>/ holds one picture per boss key; `overview`: and overview.jpg, shown on the list. */
export interface StrategyRaid { key: string; name: string; size: number; bosses: readonly StrategyBoss[]; guide: boolean; overview: boolean }

export const bossKey = (name: string): string => name.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const raid = (key: string, name: string, size: number, bosses: readonly string[], guide = false, overview = guide): StrategyRaid =>
  ({ key, name, size, guide, overview, bosses: bosses.map((boss) => ({ key: bossKey(boss), name: boss })) });

/**
 * WoW Forever's raids by the preset ids of raid-presets.ts, one raid per size. Bosses are in the order of the game's own achievement
 * (docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md), which is not a confirmed kill order; Barrow Deeps is in the guide's own order and has its secret
 * ninth boss, which the raid boards do not know (its encounter id is missing, see RAID_CATALOG). Names stay English on every server (owner, 22 December 2026).
 */
export const STRATEGY_RAIDS: readonly StrategyRaid[] = [
  raid("barrow", "Barrow Deeps", 10, ["Chillhowl", "Khalith the Dreadspinner", "Amethrax", "Elder Tangleclaw", "Well of Sorrow", "Ravus and Darlissa", "Del'lynar Songwood", "Sonya Darkhallow", "Umbrinoth"], true),
  raid("hyjal", "Hyjal Summit", 20, ["Bandalar", "Ancient of Decay", "Time-Lost Battalion", "Sylvestris Dusksong", "Old Gloomlurker", "Gharalis the Abyssal", "Kathris the Haunted",
    "Anara Chillwind", "Elder Minderel", "Tracker Stillwind", "Council of Thorns", "Nythus the Dreambound", "The Wild King"], true),
  // One boss: her picture is the whole guide.
  raid("onyxia", "Onyxia's Lair", 40, ["Onyxia"], true, false)
];

/** The raid a core of this size runs; null without a size, for a size no raid has, and on the other WoW versions (their bosses are not listed). */
export const strategyRaidFor = (raidSize: number | null, edition: string): StrategyRaid | null =>
  edition === "forever" ? STRATEGY_RAIDS.find((entry) => entry.size === raidSize) ?? null : null;

/** Every raid with a guide, the core's own first: a core's channel holds them all (Kevin, 28 December 2026). None on the other WoW versions. */
export const strategyRaidsFor = (raidSize: number | null, edition: string): readonly StrategyRaid[] =>
  edition === "forever" ? [...STRATEGY_RAIDS].sort((a, b) => Number(b.size === raidSize) - Number(a.size === raidSize)) : [];

/** The "boss" key under which another raid's own list is kept. No boss has it, so it never opens a form. */
export const RAID_LIST_KEY = "overview";

export function findStrategyBoss(raidKey: string, key: string): { raid: StrategyRaid; boss: StrategyBoss } | null {
  const found = STRATEGY_RAIDS.find((entry) => entry.key === raidKey);
  const boss = found?.bosses.find((entry) => entry.key === key);
  return found && boss ? { raid: found, boss } : null;
}

/** A form field takes 4000 characters and a card 4096, so a full plan and its date line fit on one card. */
export const MAX_PLAN = 4000;
/** The picture of a raid's guide, under data/raid-guides. */
export const guidePath = (raidKey: string, picture: string) => `${raidKey}/${picture}.jpg`;

export const PLAN_COLOR = 0x5aa469, EMPTY_COLOR = 0x565d6b, LIST_COLOR = 0xd4af37;

export interface StrategyCard { title: string; description: string; color: number; button?: string }

/** `guide`: the card carries the boss's picture, so what officers write is their notes on it. An empty description means the picture alone. */
export function bossCard(boss: StrategyBoss, plan: string, planAt: Date | null, lang: Lang, guide = false): StrategyCard {
  const fr = lang === "fr";
  if (!plan && guide) return { title: boss.name, description: "", color: LIST_COLOR, button: fr ? "Ajouter nos notes" : "Add our notes" };
  if (!plan) return { title: boss.name, description: fr ? "Pas encore de plan." : "No plan yet.", color: EMPTY_COLOR, button: fr ? "Écrire le plan" : "Write the plan" };
  const date = planAt ? `\n-# ${fr ? "Mis à jour le" : "Updated"} <t:${Math.floor(planAt.getTime() / 1000)}:D>` : "";
  return { title: boss.name, description: `${plan}${date}`, color: PLAN_COLOR, button: guide ? fr ? "Modifier nos notes" : "Edit our notes" : fr ? "Modifier le plan" : "Edit the plan" };
}

/** The pinned list on top. `link` gives a boss card's address once it is posted. */
export function strategyList(input: { raid: StrategyRaid | null; planned: ReadonlySet<string>; link: (key: string) => string | null; chatChannelId: string | null; raidSize: number | null; guide?: boolean; others?: readonly { name: string; link: string | null }[] }, lang: Lang): StrategyCard {
  const fr = lang === "fr", { raid: current, planned } = input;
  const about = [
    input.guide
      ? fr ? "Seul ce core lit ce salon. Une fiche par boss plus bas, avec les notes de ses officiers." : "Only this core reads this channel. One card per boss below, with its officers' notes."
      : fr ? "Seul ce core lit ce salon. Ses officiers écrivent les plans." : "Only this core reads this channel. Its officers write the plans.",
    ...(input.chatChannelId ? [fr ? `Questions et idées : <#${input.chatChannelId}>.` : `Questions and ideas: <#${input.chatChannelId}>.`] : [])
  ];
  const others = input.others?.length
    ? ["", `**${current ? fr ? "Aussi dans ce salon :" : "Also in this channel:" : fr ? "Dans ce salon :" : "In this channel:"}** ` + input.others.map((entry) => entry.link ? `[${entry.name}](${entry.link})` : entry.name).join(" · ")] : [];
  if (!current) {
    const next = input.raidSize === null
      ? others.length ? fr ? "Choisis la taille du core (`/core edit` > Taille et rôles) : son raid passe en premier." : "Set the core's size (`/core edit` > Size & roles) and its own raid comes first."
      : fr ? "Choisis la taille du core (`/core edit` > Taille et rôles) : une fiche par boss arrive ici." : "Set the core's size (`/core edit` > Size & roles) and a card per boss appears here."
      : fr ? "Aucune liste de boss pour cette taille : les officiers peuvent écrire leurs plans directement ici." : "There is no boss list for this size: officers can write their plans here directly.";
    return { title: fr ? "Stratégies" : "Strategies", description: [...about, "", next, ...others].join("\n"), color: LIST_COLOR };
  }
  return { title: `${current.name} · ${fr ? "stratégies" : "strategies"}`, color: LIST_COLOR, description: [...about, "", ...bossLines(current, planned, input.link, !!input.guide, lang), ...others].join("\n") };
}

/** Another raid's own list, above its cards. */
export const raidList = (raid: StrategyRaid, planned: ReadonlySet<string>, link: (key: string) => string | null, lang: Lang): StrategyCard =>
  ({ title: `${raid.name} · ${lang === "fr" ? "stratégies" : "strategies"}`, color: LIST_COLOR, description: bossLines(raid, planned, link, true, lang).join("\n") });

function bossLines(current: StrategyRaid, planned: ReadonlySet<string>, linkOf: (key: string) => string | null, guide: boolean, lang: Lang): string[] {
  const fr = lang === "fr";
  const lines = current.bosses.map((boss) => {
    const link = linkOf(boss.key);
    return `${planned.has(boss.key) ? guide ? "📝" : "✅" : "▫️"} ${link ? `[${boss.name}](${link})` : boss.name}`;
  });
  const done = current.bosses.filter((boss) => planned.has(boss.key)).length;
  return [...lines, "", guide ? fr ? `**📝 Notes de nos officiers : ${done} sur ${current.bosses.length}**` : `**📝 Notes from our officers: ${done} of ${current.bosses.length}**` : fr ? `**Plans écrits : ${done} sur ${current.bosses.length}**` : `**Plans written: ${done} of ${current.bosses.length}**`];
}
