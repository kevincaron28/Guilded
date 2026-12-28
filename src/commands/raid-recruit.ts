import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { officerId } from "../services/officer-buttons.js";
import { PUG_PREFIX } from "../services/pug-discord.js";
import type { RecruitState } from "../services/raid-recruit.js";

// The "Recruit" screen of a core raid: who sees the raid now, and one button per audience. Opened from the raid's Officer
// menu and from /officer panel. Everything is said before the press: the channel, who reads it, and that nobody is pinged.

type Lang = "en" | "fr";
const pick = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);
const button = (customId: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(customId).setLabel(label.slice(0, 80)).setStyle(style);

export function recruitScreen(state: RecruitState, lang: Lang, note = "") {
  const { raid, board } = state;
  const open = !!raid.recruitingAt;
  const at = Math.floor(raid.scheduledAt.getTime() / 1000);
  const guilds = pick(lang, `${board.guilds} other guild${board.guilds === 1 ? "" : "s"}`, `${board.guilds} autre${board.guilds === 1 ? "" : "s"} guilde${board.guilds === 1 ? "" : "s"}`);
  const lines = [note, `**${raid.title}** · <t:${at}:f> · ${state.coreName}`];
  if (raid.status !== "PLANNED" || raid.scheduledAt.getTime() <= Date.now()) {
    lines.push(pick(lang, "Only an upcoming raid can recruit.", "Seul un raid à venir peut recruter."));
    return { content: lines.filter(Boolean).join("\n"), components: [], allowedMentions: { parse: [] as never[] } };
  }
  if (open) {
    lines.push(state.publicChannelId
      ? pick(lang, `📣 **Recruiting.** Everyone who can read <#${state.publicChannelId}> sees this raid.`, `📣 **Recrutement ouvert.** Tous ceux qui lisent <#${state.publicChannelId}> voient ce raid.`)
      : pick(lang, "📣 **Recruiting.**", "📣 **Recrutement ouvert.**"));
    lines.push(state.openRequestId ? pick(lang, `🌍 The PUG board shows it to ${guilds} too.`, `🌍 Le tableau PUG le montre aussi à ${guilds}.`)
      : pick(lang, "Other guilds do not see it.", "Les autres guildes ne le voient pas."));
    lines.push(pick(lang, "**Stop recruiting** deletes the public post and the PUG request. Players already signed up stay signed up.",
      "**Arrêter** supprime le message public et la demande PUG. Les joueurs déjà inscrits restent inscrits."));
  } else {
    lines.push(state.homeChannelId ? pick(lang, `🔒 **Private.** Only the core sees it, in <#${state.homeChannelId}>.`, `🔒 **Privé.** Seul le core le voit, dans <#${state.homeChannelId}>.`)
      : pick(lang, "🔒 **Private.** It is posted nowhere: this core has no channel of its own.", "🔒 **Privé.** Il n'est publié nulle part : ce core n'a pas de salon à lui."));
    lines.push("", pick(lang, "Who should see it?", "Qui doit le voir ?"));
    lines.push(state.publicChannelId
      ? pick(lang, `• **Only our Discord:** the sign-up post goes up in <#${state.publicChannelId}>, for everyone who can read that channel. Nobody is pinged.`,
        `• **Notre Discord seulement :** le message d'inscription est publié dans <#${state.publicChannelId}>, pour tous ceux qui lisent ce salon. Personne n'est mentionné.`)
      : pick(lang, "• **Only our Discord:** pick a raid sign-up channel in `/setup` first.", "• **Notre Discord seulement :** choisis d'abord un salon d'inscription dans `/setup`."));
  }
  if (!state.openRequestId) {
    lines.push(board.joined
      ? pick(lang, `• **Also outside (PUG):** the same, plus a request to ${guilds} on the PUG board with the raid's name, its date and the spots you ask for. A short form opens first.`,
        `• **Aussi à l'extérieur (PUG) :** la même chose, plus une demande à ${guilds} sur le tableau PUG avec le nom du raid, sa date et les places demandées. Un petit formulaire s'ouvre d'abord.`)
      : pick(lang, "• **Also outside (PUG):** join the PUG board first with `/raid pugs join`.", "• **Aussi à l'extérieur (PUG) :** rejoins d'abord le tableau PUG avec `/raid pugs join`."));
  }
  const buttons = [
    ...(open ? [button(officerId("raid", raid.id, "rec-stop"), pick(lang, "Stop recruiting", "Arrêter le recrutement"), ButtonStyle.Danger)]
      : [button(officerId("raid", raid.id, "rec-in"), pick(lang, "Only our Discord", "Notre Discord seulement"), ButtonStyle.Success).setDisabled(!state.publicChannelId)]),
    ...(state.openRequestId ? [] : [button(`${PUG_PREFIX}ask:${raid.id}`, pick(lang, "Also outside (PUG)", "Aussi à l'extérieur (PUG)"), ButtonStyle.Primary).setDisabled(!board.joined || !state.publicChannelId)])
  ];
  return { content: lines.filter((line, index) => line || index > 0).join("\n"), components: [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)], allowedMentions: { parse: [] as never[] } };
}

export function stoppedNote(outsiders: number, lang: Lang, unshared = false): string {
  const stay = outsiders ? pick(lang, ` ${outsiders} player${outsiders === 1 ? "" : "s"} from outside the core stay${outsiders === 1 ? "s" : ""} signed up: remove them with **Signups** if needed.`,
    ` ${outsiders} joueur${outsiders === 1 ? "" : "s"} hors du core reste${outsiders === 1 ? "" : "nt"} inscrit${outsiders === 1 ? "" : "s"} : retire-les avec **Inscrits** au besoin.`) : "";
  const alliance = unshared ? pick(lang, " The alliance's other guilds no longer have it: their posts and sign-ups are removed.", " Les autres guildes de l'alliance ne l'ont plus : leurs annonces et inscriptions sont retirées.") : "";
  // The bot can't remove an in-game event: every addon may already have put the public raid in the guild calendar (docs/CORE_PRIVACY.md).
  const inGame = pick(lang, "If this raid is already in the game's guild calendar, delete it there by hand.", "Si ce raid est déjà dans le calendrier de guilde en jeu, supprime-le là-bas à la main.");
  return `${pick(lang, "✅ Recruiting stopped: the public post is gone.", "✅ Recrutement arrêté : le message public est retiré.")}${stay}${alliance}\n${inGame}`;
}
