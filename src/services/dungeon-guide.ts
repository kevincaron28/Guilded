import { pinnedMessages } from "./pins.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type GuildTextBasedChannel, type Message } from "discord.js";
import { tx, type Lang } from "../i18n.js";
import { type GroupKind } from "./dungeon-group.js";

// Pinned dungeon signup guide. Old multi-kind menus are detected and replaced.
export const DUNGEON_GUIDE_PREFIX = "dguide:";
export const DUNGEON_GUIDE_CREATE_ID = `${DUNGEON_GUIDE_PREFIX}create`;
export const DUNGEON_GUIDE_KIND_ID = `${DUNGEON_GUIDE_PREFIX}kind`;
/** The raid part of the menu (commands/finder-raid.ts): who the raid is for, then its form. */
export const FINDER_RAID_PREFIX = `${DUNGEON_GUIDE_PREFIX}raid`;
export const DUNGEON_GUIDE_ALERTS_ID = `${DUNGEON_GUIDE_PREFIX}alerts`;
// 3 (5.0): the "My group alerts" button under the menu.
export const GUIDE_VERSION = 4;

// The role pinged when a group of that kind is posted: a role with exactly this name (members
// opt in, e.g. with the welcome role buttons). /setup can create them.
export const LFG_ROLE_NAMES: Record<GroupKind, string> = {
  DUNGEON: "LFG Dungeon", LEVELING: "LFG Leveling", PVP: "LFG PvP", WORLDPVP: "LFG World PvP", WORLD: "LFG World", OTHER: "LFG Other"
};

export function dungeonSignupGuideText(lang: Lang): string {
  return (lang === "fr" ? [
    "**Recherche de groupe : donjons, raids et PvP**",
    "• **Créer un groupe** : choisis l'activité (donjon, raid, champ de bataille, arène, PvP en monde ouvert) et l'heure.",
    "• Donjon : 1 tank, 1 heal, 3 DPS. PvP : 2 à 40 joueurs. Les autres vont en file d'attente.",
    "• Raid : choisis le raid, le jour et l'heure. Il est publié dans le salon d'inscription aux raids.",
    "• Donjons et PvP : un vocal privé s'ouvre au départ, et le groupe expire après 24 h.",
    "• 🔔 **Mes alertes de groupe** : sois averti des groupes qui te conviennent."
  ] : [
    "**Group finder: dungeons, raids and PvP**",
    "• **Post a group**: pick the activity (dungeon, raid, battleground, arena, world PvP) and the time.",
    "• Dungeon: 1 tank, 1 healer, 3 DPS. PvP: 2 to 40 players. Extra players wait in the queue.",
    "• Raid: pick the raid, the day and the time. It is posted in the raid signup channel.",
    "• Dungeons and PvP: a private voice channel opens at the start, and the group expires after 24 hours.",
    "• 🔔 **My group alerts**: get told about groups that fit you."
  ]).join("\n");

}

export function dungeonSignupGuideComponents(lang: Lang) {
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
    .setCustomId(DUNGEON_GUIDE_CREATE_ID).setLabel(lang === "fr" ? "Créer un groupe" : "Post a group").setEmoji("⚔️").setStyle(ButtonStyle.Primary)),
  new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
    .setCustomId(DUNGEON_GUIDE_ALERTS_ID).setLabel(tx(lang, "My group alerts")).setEmoji("🔔").setStyle(ButtonStyle.Secondary))];
}

function componentIds(message: Message): string[] {
  const ids: string[] = [];
  for (const row of message.components) {
    if (!("components" in row)) continue;
    for (const component of row.components) {
      if ("customId" in component && typeof component.customId === "string") ids.push(component.customId);
    }
  }
  return ids;
}

function isDungeonGuide(message: Message): boolean {
  const ids = componentIds(message);
  return ids.includes(DUNGEON_GUIDE_CREATE_ID) || ids.includes(DUNGEON_GUIDE_KIND_ID);
}

// True when the pinned message is the current version (the menu and the alerts button).
export function isCurrentGuide(message: Message): boolean {
  const ids = componentIds(message);
  // The text must be today's (either language), so an older wording shows as outdated in /setup.
  const text = message.content ?? "";
  return ids.includes(DUNGEON_GUIDE_CREATE_ID) && ids.includes(DUNGEON_GUIDE_ALERTS_ID) && !ids.includes(DUNGEON_GUIDE_KIND_ID)
    && (text === dungeonSignupGuideText("en") || text === dungeonSignupGuideText("fr"));
}

export async function hasDungeonSignupGuide(channel: GuildTextBasedChannel): Promise<boolean> {
  const pins = await pinnedMessages(channel);
  return pins.some(isDungeonGuide);
}

// "missing", "outdated" (the pre-4.6 button) or "current".
export async function dungeonGuideState(channel: GuildTextBasedChannel): Promise<"missing" | "outdated" | "current"> {
  const pins = await pinnedMessages(channel);
  const guide = pins.find(isDungeonGuide);
  if (!guide) return "missing";
  return isCurrentGuide(guide) ? "current" : "outdated";
}

export async function ensureDungeonSignupGuide(channel: GuildTextBasedChannel, lang: Lang): Promise<void> {
  const pins = await pinnedMessages(channel);
  let message = pins.find(isDungeonGuide);
  if (!message) {
    const recent = await channel.messages.fetch({ limit: 100 });
    message = recent.find((candidate) => candidate.author.id === channel.client.user?.id && isDungeonGuide(candidate));
  }
  if (message) {
    await message.edit({ content: dungeonSignupGuideText(lang), components: dungeonSignupGuideComponents(lang), allowedMentions: { parse: [] } });
    if (!message.pinned) await message.pin();
    return;
  }

  const posted = await channel.send({
    content: dungeonSignupGuideText(lang),
    components: dungeonSignupGuideComponents(lang),
    allowedMentions: { parse: [] }
  });
  await posted.pin();
}
