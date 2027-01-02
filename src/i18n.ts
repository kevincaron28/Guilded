// Member-facing text in English and French (GuildSettings.language).
// Officer/admin replies stay in English. Placeholders look like {name}.

import { FR_TEXT } from "./i18n-fr.js";
import { frenchTypography } from "./fr-typography.js";

export type Lang = "en" | "fr";

export function asLang(value: string | null | undefined): Lang {
  return value === "fr" ? "fr" : "en";
}

const STRINGS = {
  // Raid signup post
  "signup.status": { en: "Status", fr: "Statut" },
  "signup.start": { en: "Start", fr: "Début" },
  "signup.total": { en: "Total signed up", fr: "Inscrits" },
  "signup.roles": { en: "Roles", fr: "Rôles" },
  "signup.maybe": { en: "Maybe", fr: "Peut-être" },
  "signup.full": { en: "FULL", fr: "COMPLET" },
  "signup.core": { en: "Raid core", fr: "Core de raid" },
  "signup.coreLegend": { en: "⭐ core member (signup priority) · 🪑 bench (replacement)", fr: "⭐ membre du core (priorité) · 🪑 remplaçant" },
  "signup.coreMissing": { en: "Core members not signed up yet ({count})", fr: "Membres du core pas encore inscrits ({count})" },
  "signup.benchFree": { en: "Bench available ({count})", fr: "Remplaçants disponibles ({count})" },
  "signup.openSpots": { en: "Open spots: anyone in the guild can sign up to fill", fr: "Places libres : tout membre de la guilde peut s'inscrire pour compléter" },
  "signup.openSpotsCore": { en: "Open spots: for the core's members", fr: "Places libres : pour les membres du core" },
  "signup.waitlist": { en: "Waitlist (in order)", fr: "Liste d'attente (en ordre)" },
  "signup.footer.open": { en: "Click a button below to sign up.", fr: "Clique un bouton ci-dessous pour t'inscrire." },
  "signup.footer.closed": { en: "Raid ID: {id}", fr: "ID du raid : {id}" },
  "signup.localTime": { en: "Local time", fr: "Heure locale" },
  "signup.eventLink": { en: "Discord event", fr: "Événement Discord" },
  "signup.lock": { en: "Signups lock {hours} h before the start ({when}).", fr: "Les inscriptions ferment {hours} h avant le début ({when})." },
  "signup.attendees": { en: "Attendees", fr: "Participants" },
  "signup.itemLevel": { en: "Avg item level", fr: "Niveau d'objet moyen" },
  "signup.itemLevelValue": { en: "{value} ({count} checked)", fr: "{value} ({count} vérifiés)" },
  "signup.column.TANK": { en: "TANKS", fr: "TANKS" },
  "signup.column.HEALER": { en: "HEALERS", fr: "HEALS" },
  "signup.column.DPS": { en: "DPS", fr: "DPS" },
  "signup.column.MELEE": { en: "MELEE", fr: "MELEE" },
  "signup.column.RANGED": { en: "RANGED", fr: "RANGE" },
  "signup.column.DPS_UNKNOWN": { en: "DPS · SPEC UNKNOWN", fr: "DPS · SPÉ INCONNUE" },
  "role.MELEE": { en: "Melee DPS", fr: "DPS melee" },
  "role.RANGED": { en: "Ranged DPS", fr: "DPS range" },
  "signup.dpsSplit": { en: "{melee} melee · {ranged} ranged", fr: "{melee} melee · {ranged} range" },
  "signup.specPrompt": { en: "Playing a different spec for this raid?", fr: "Tu joues une autre spé pour ce raid?" },
  "signup.specCurrent": { en: "Current spec ({spec})", fr: "Spé actuelle ({spec})" },
  "signup.specNone": { en: "No spec chosen", fr: "Aucune spé choisie" },
  "signup.classPrompt": { en: "Which class do you play?", fr: "Tu joues quelle classe?" },
  "reply.pickClass": { en: "Pick your class below so the raid leader sees it.", fr: "Choisis ta classe ci-dessous pour que le chef de raid la voie." },
  "reply.classSaved": { en: "Class saved: **{className}**. It is used until you link a character (/character link).", fr: "Classe enregistrée : **{className}**. Elle sert jusqu'à ce que tu lies un personnage (/character link)." },
  "reply.classWaitlisted": { en: "{kind} spots are full for this raid, so you are on the waitlist.", fr: "Les places {kind} sont pleines pour ce raid : tu es sur la liste d'attente." },
  "reply.hasCharacter": { en: "You have a saved character now, so its class is used.", fr: "Tu as maintenant un personnage enregistré : sa classe est utilisée." },
  "reply.specSaved": { en: "Spec for this raid: **{spec}** ({kind}).", fr: "Spé pour ce raid : **{spec}** ({kind})." },
  "reply.specCleared": { en: "Back to your character's current spec.", fr: "Retour à la spé actuelle de ton personnage." },
  "reply.kindFull": { en: "{kind} spots are full for this raid, so your spec was not changed.", fr: "Les places {kind} sont pleines pour ce raid : ton spé n’a pas changé." },
  "signup.section.late": { en: "LATE", fr: "EN RETARD" },
  "signup.section.tentative": { en: "TENTATIVE", fr: "PEUT-ÊTRE" },
  "signup.section.waitlist": { en: "WAITLIST", fr: "LISTE D'ATTENTE" },
  "signup.section.bench": { en: "BENCH", fr: "BANC" },
  "signup.section.declined": { en: "DECLINED", fr: "ABSENTS" },
  "signup.section.pending": { en: "PENDING", fr: "SANS RÉPONSE" },
  "signup.section.gameOnly": { en: "ANSWERED IN GAME", fr: "RÉPONSE EN JEU" },
  "signup.section.saved": { en: "ALREADY SAVED THIS WEEK", fr: "DÉJÀ SAUVEGARDÉ CETTE SEMAINE" },
  "signup.savedNote": { en: "raid lockout reported by their addon: bosses already killed this reset", fr: "verrouillage de raid lu par leur addon : boss déjà tués depuis la réinitialisation" },
  "signup.gameOnlyNote": { en: "not linked to Discord yet: link the character to count (? = tentative)", fr: "pas encore lié à Discord : lie le personnage pour compter (? = peut-être)" },
  "signup.section.openSpots": { en: "OPEN SPOTS", fr: "PLACES LIBRES" },
  "signup.waitlistOrder": { en: "first in line gets the next free spot", fr: "le premier de la file prend la prochaine place" },
  "signup.openSpotsNote": { en: "anyone in the guild can sign up to fill", fr: "tout membre de la guilde peut s'inscrire pour compléter" },
  "signup.openSpotsCoreNote": { en: "for the core's members", fr: "pour les membres du core" },
  "signup.more": { en: "+{count} more", fr: "+{count} de plus" },
  "signup.issuesLegend": { en: "⚠️ N: open warnings from the addon's gear check (last 24 h, /lead readiness-raid)", fr: "⚠️ N : alertes de la vérification d'équipement de l'addon (dernières 24 h, /lead readiness-raid)" },
  "signup.fullRoster": { en: "Full roster: /raid roster", fr: "Liste complète : /raid roster" },
  "status.PLANNED": { en: "Planned", fr: "Prévu" },
  "status.ACTIVE": { en: "In progress", fr: "En cours" },
  "status.COMPLETED": { en: "Completed", fr: "Terminé" },
  "status.CANCELLED": { en: "Cancelled", fr: "Annulé" },
  "role.TANK": { en: "Tank", fr: "Tank" },
  "role.HEALER": { en: "Healer", fr: "Heal" },
  "role.DPS": { en: "DPS", fr: "DPS" },
  "button.tank": { en: "🛡️ Tank", fr: "🛡️ Tank" },
  "button.healer": { en: "💚 Healer", fr: "💚 Heal" },
  "button.dps": { en: "⚔️ DPS", fr: "⚔️ DPS" },
  "button.maybe": { en: "❔ Maybe", fr: "❔ Peut-être" },
  "button.cancel": { en: "✖ Can't come", fr: "✖ Absent" },
  "reply.signedUp": { en: "You're signed up as **{role}**. Click another role to switch, or Can't come to drop out.", fr: "Tu es inscrit comme **{role}**. Clique un autre rôle pour changer, ou Absent pour te retirer." },
  "reply.maybe": { en: "You're marked as **maybe** ({role}). Click a role when you're sure.", fr: "Tu es noté **peut-être** ({role}). Clique un rôle quand tu seras certain." },
  "fill.title": { en: "📣 **Players wanted: {raid}**{core}, {time} ({relative})", fr: "📣 **Joueurs recherchés : {raid}**{core}, {time} ({relative})" },
  "fill.spots": { en: "Open spots: {spots}", fr: "Places libres : {spots}" },
  "fill.any": { en: "any role", fr: "tous les rôles" },
  "fill.missing": { en: "{count} core member(s) have not signed up yet: anyone in the guild can fill in.", fr: "{count} membre(s) du core ne sont pas encore inscrits : tout membre de la guilde peut compléter." },
  "fill.missingCore": { en: "{count} core member(s) have not signed up yet.", fr: "{count} membre(s) du core ne sont pas encore inscrits." },
  "fill.link": { en: "Sign up here: {link}", fr: "Inscris-toi ici : {link}" },
  "fill.command": { en: "Sign up with the buttons on the raid post.", fr: "Inscris-toi avec les boutons de l'annonce du raid." },
  "fill.bench": { en: "Bench, you're up:", fr: "Remplaçants, c'est ton tour :" },
  "reply.clash": { en: "⚠️ You are also signed up for **{raid}** at {time}, close to this one. Cancel one if you can't do both.", fr: "⚠️ Tu es aussi inscrit à **{raid}** à {time}, proche de celui-ci. Annules-en un si tu ne peux pas faire les deux." },
  "reply.waitlisted": { en: "{role} is full, so you're on the **waitlist**. You'll get a DM if a spot opens.", fr: "{role} est complet : tu es sur la **liste d'attente**. Tu recevras un message privé si une place se libère." },
  "reply.notSignedUp": { en: "You weren't signed up, so there's nothing to cancel.", fr: "Tu n'étais pas inscrit, rien à annuler." },
  "reply.withdrawn": { en: "Your \"can't come\" answer is removed: you have no answer on this raid now. Pick a role to sign up, or press Can't come again.", fr: "Ta réponse « je ne peux pas venir » est retirée : tu n'as plus de réponse pour ce raid. Choisis un rôle pour t'inscrire, ou appuie encore sur Absent." },
  "signup.closes": { en: "Signups close", fr: "Fin des inscriptions" },
  "signup.lateLegend": { en: "⏰ arriving late", fr: "⏰ arrivera en retard" },
  "button.late": { en: "⏰ Late", fr: "⏰ En retard" },
  // Open raids (services/open-raid.ts)
  "button.lead": { en: "👑 Lead", fr: "👑 Mener" },
  "signup.loot": { en: "Loot", fr: "Butin" },
  "signup.gameLegend": { en: "🎮 signed up in game, not linked to Discord · ❔ role guessed", fr: "🎮 inscrit en jeu, pas lié à Discord · ❔ rôle deviné" },
  "signup.gameLegendAsk": { en: "🎮 signed up in game, not linked to Discord (is one of them you? press Class & role) · ❔ role guessed", fr: "🎮 inscrit en jeu, pas lié à Discord (l'un d'eux, c'est toi ? appuie sur Classe et rôle) · ❔ rôle deviné" },
  "signup.levelLegend": { en: "⬆️ N: level N, and this raid needs level {min}", fr: "⬆️ N : niveau N, et ce raid demande le niveau {min}" },
  // A character under the raid's level (services/raid-level.ts).
  "level.refused": { en: "⬆️ **{name}** is level {level}, and {raid} needs level {min}, so this sign-up wasn't saved.", fr: "⬆️ **{name}** est niveau {level}, et {raid} demande le niveau {min} : cette inscription n'a pas été enregistrée." },
  "level.kept": { en: "⬆️ **{name}** is level {level}, and {raid} needs level {min}. You keep your place, and the post shows the level.", fr: "⬆️ **{name}** est niveau {level}, et {raid} demande le niveau {min}. Tu gardes ta place, et le message montre le niveau." },
  "level.pickOther": { en: "You can bring another of your characters: pick it below.", fr: "Tu peux amener un autre de tes personnages : choisis-le ci-dessous." },
  "level.noOther": { en: "None of your other linked characters is level {min} yet.", fr: "Aucun de tes autres personnages liés n'est encore niveau {min}." },
  "level.maybe": { en: "Will it be level {min} by raid night? Press **Maybe** to stay on the list without taking a spot.", fr: "Il sera niveau {min} d'ici le raid ? Appuie sur **Peut-être** pour rester sur la liste sans prendre de place." },
  "level.prompt": { en: "Sign up with another character", fr: "T'inscrire avec un autre personnage" },
  "level.phoneOther": { en: "{name} is level {level}, and {raid} needs {min}. Sign up with {other} on the Discord post, or answer Maybe.", fr: "{name} est niveau {level}, et {raid} demande {min}. Inscris-toi avec {other} sur le message Discord, ou réponds Peut-être." },
  "level.phoneNone": { en: "{name} is level {level}, and {raid} needs {min}. Answer Maybe if it will be ready by then.", fr: "{name} est niveau {level}, et {raid} demande {min}. Réponds Peut-être s'il sera prêt d'ici là." },
  // "Is one of these characters you?" in a private raid answer (services/raid-mine.ts).
  "mine.ask": { en: "🎮 These characters answered this raid in game and aren't linked to anyone. If one of them is you, pick it below so you're counted once.", fr: "🎮 Ces personnages ont répondu à ce raid en jeu et ne sont liés à personne. Si l'un d'eux, c'est toi, choisis-le ci-dessous pour être compté une seule fois." },
  "mine.officerLog": { en: "🎮 {user} said **{name}** is their character, on a raid sign-up. If it isn't: /character unlink, or /character move to its player.", fr: "🎮 {user} a indiqué que **{name}** est son personnage, sur une inscription de raid. Si ce n'est pas le cas : /character unlink, ou /character move vers son joueur." },
  "mine.askOne": { en: "🎮 **{name}** answered this raid in game and isn't linked to anyone. If that's you, say so below so you're counted once.", fr: "🎮 **{name}** a répondu à ce raid en jeu et n'est lié à personne. Si c'est toi, dis-le ci-dessous pour être compté une seule fois." },
  "mine.prompt": { en: "Is one of these characters you?", fr: "L'un de ces personnages est-il à toi ?" },
  "mine.yes": { en: "Yes, {name} is mine", fr: "Oui, {name} est à moi" },
  "mine.none": { en: "None of these is mine", fr: "Aucun n'est à moi" },
  "mine.noneHow": { en: "I won't ask you about them again", fr: "Je ne te le demanderai plus pour eux" },
  "mine.linked": { en: "✅ Linked **{name}** to you. You're counted once on this raid and the next ones. Picked the wrong one? Press **Not mine**.", fr: "✅ **{name}** est maintenant lié à toi. Tu es compté une seule fois sur ce raid et les prochains. Mauvais choix ? Appuie sur **Pas à moi**." },
  "mine.noted": { en: "Got it, none of them is yours. I won't ask about them again. Nothing changed on the raid.", fr: "Compris, aucun n'est à toi. Je ne te le demanderai plus pour eux. Rien n'a changé sur le raid." },
  "signup.roleUnknown": { en: "role ❔", fr: "rôle ❔" },
  "openRaid.lootDefaultNote": { en: "(default: check with the raid leader)", fr: "(par défaut : vérifie avec le meneur)" },
  "signup.leader": { en: "Leader", fr: "Meneur" },
  "signup.leaderWanted": { en: "wanted: press 👑 Lead", fr: "recherché : appuie sur 👑 Mener" },
  "signup.openRaid": { en: "Open guild raid", fr: "Raid de guilde ouvert" },
  "openRaid.loot.MS_OS_PLUS1": { en: "Need roll MS > OS, +1 (one MS item each first)", fr: "Jet Besoin MS > OS, +1 (un objet MS chacun d'abord)" },
  "openRaid.loot.MS_OS": { en: "Need roll, main spec > off spec", fr: "Jet Besoin, spé principale > spé secondaire" },
  "openRaid.loot.SOFT_RES": { en: "Soft reserve (/loot reserve)", fr: "Réservation (soft res, /loot reserve)" },
  "openRaid.loot.GROUP_LOOT": { en: "Group loot (need before greed)", fr: "Butin de groupe (besoin avant cupidité)" },
  "openRaid.loot.MASTER_LOOT": { en: "Master looter", fr: "Maître du butin" },
  "openRaid.loot.LOOT_COUNCIL": { en: "Loot council", fr: "Conseil du butin" },
  "openRaid.lead.leading": { en: "👑 You lead this raid. You send the invites and fill the missing seats with pugs. Two hours before the start you get the missing roles and the invite lines. Press 👑 Lead again for your Leader panel.", fr: "👑 Tu mènes ce raid. Tu envoies les invitations et tu complètes les places libres avec des joueurs hors guilde. Deux heures avant le début, tu reçois les rôles manquants et les lignes d'invitation. Appuie encore sur 👑 Mener pour ton panneau de meneur." },
  "openRaid.lead.already": { en: "You already lead this raid.", fr: "Tu mènes déjà ce raid." },
  "openRaid.lead.taken": { en: "{leader} already leads this raid.", fr: "{leader} mène déjà ce raid." },
  "openRaid.lead.signUpFirst": { en: "Sign up with a role first: the leader comes to the raid.", fr: "Inscris-toi d'abord avec un rôle : le meneur vient au raid." },
  "openRaid.lead.notOpen": { en: "This raid is run by its raid leaders: only open raids take a volunteer leader.", fr: "Ce raid est mené par ses chefs de raid : seuls les raids ouverts prennent un meneur volontaire." },
  "openRaid.lead.closed": { en: "This raid is over or cancelled.", fr: "Ce raid est terminé ou annulé." },
  "openRaid.lead.stepped": { en: "You no longer lead this raid. The post asks for a new leader.", fr: "Tu ne mènes plus ce raid. La publication demande un nouveau meneur." },
  "openRaid.brief.title": { en: "👑 **{raid}** starts {when}. You lead it.", fr: "👑 **{raid}** commence {when}. Tu le mènes." },
  "openRaid.brief.missing": { en: "Still missing: **{roles}**. Fill them with guildmates or pugs.", fr: "Il manque encore : **{roles}**. Complète avec des membres ou des joueurs hors guilde." },
  "openRaid.brief.full": { en: "Every role is filled.", fr: "Tous les rôles sont remplis." },
  "openRaid.brief.late": { en: "Arriving late: {names}", fr: "En retard : {names}" },
  "openRaid.brief.loot": { en: "Loot: {loot}", fr: "Butin : {loot}" },
  "openRaid.brief.invites": { en: "Invite lines (paste in game):", fr: "Lignes d'invitation (à coller en jeu) :" },
  "openRaid.brief.noInvites": { en: "Nobody signed up with a character yet.", fr: "Personne ne s'est encore inscrit avec un personnage." },
  "openRaid.brief.tips": { en: "Leader panel: press 👑 Lead on the post (Start, Voice attendance, Call for players, End). Everyone who shows up gets community points, you get a leader bonus.", fr: "Panneau du meneur : appuie sur 👑 Mener sur la publication (Commencer, Présences vocales, Appel aux joueurs, Terminer). Chaque participant reçoit des points communautaires, toi un bonus de meneur." },
  "openRaid.panel.start": { en: "▶️ Start", fr: "▶️ Commencer" },
  "openRaid.panel.voice": { en: "🔊 Voice attendance", fr: "🔊 Présences vocales" },
  "openRaid.panel.invites": { en: "📋 Invite lines", fr: "📋 Lignes d'invitation" },
  "openRaid.panel.fill": { en: "📣 Call for players", fr: "📣 Appel aux joueurs" },
  "openRaid.panel.end": { en: "🏁 End", fr: "🏁 Terminer" },
  "openRaid.panel.stepDown": { en: "Step down", fr: "Se retirer" },
  "openRaid.panel.cancel": { en: "Cancel raid", fr: "Annuler le raid" },
  "openRaid.panel.cancelled": { en: "Raid cancelled. The post says so.", fr: "Raid annulé. La publication l'indique." },
  "openRaid.panel.notPlanned": { en: "This raid has already started or ended.", fr: "Ce raid a déjà commencé ou est terminé." },
  "openRaid.panel.notActive": { en: "Start the raid first.", fr: "Commence d'abord le raid." },
  "openRaid.created": { en: "Posted the open raid **{raid}** for {when}. Loot: {loot}.{lead}", fr: "Raid ouvert **{raid}** publié pour {when}. Butin : {loot}.{lead}" },
  "openRaid.createdLead": { en: " You lead it: pick your role on the post, then press 👑 Lead for your Leader panel.", fr: " Tu le mènes : choisis ton rôle sur la publication, puis appuie sur 👑 Mener pour ton panneau de meneur." },
  "openRaid.createdNoLead": { en: " Nobody leads it yet: a signed-up member presses 👑 Lead on the post.", fr: " Personne ne le mène encore : un membre inscrit appuie sur 👑 Mener sur la publication." },
  "openRaid.tooMany": { en: "You already have {count} open raids planned. Run or cancel one first.", fr: "Tu as déjà {count} raids ouverts prévus. Fais-en un ou annule-le d'abord." },
  "openRaid.leadersOnly": { en: "On this server, only Raid Leaders and officers post raids. Ask one of them.", fr: "Sur ce serveur, seuls les chefs de raid et les officiers publient des raids. Demande à l'un d'eux." },
  "openRaid.panel.edit": { en: "✏️ Edit", fr: "✏️ Modifier" },
  "when.expired": { en: "Nothing was saved: the question about the date expired. Try again when you are ready.", fr: "Rien n'a été enregistré : la question sur la date a expiré. Réessaie quand tu veux." },
  "openRaid.leaderLeft": { en: "👑 {name} left the server. **{raid}** ({when}) stays planned and now needs a leader: a signed-up member presses 👑 Lead on the post, or an officer cancels it.", fr: "👑 {name} a quitté le serveur. **{raid}** ({when}) reste prévu et n'a plus de meneur : un membre inscrit appuie sur 👑 Mener sur la publication, ou un officier l'annule." },
  "openRaid.panel.title": { en: "👑 Leader panel for **{raid}**.", fr: "👑 Panneau du meneur pour **{raid}**." },
  "openRaid.panel.notLeader": { en: "Only this raid's leader (or a Raid Leader) can do that.", fr: "Seul le meneur de ce raid (ou un chef de raid) peut faire ça." },
  "openRaid.panel.started": { en: "Raid started. Mark who is here with 🔊 Voice attendance.", fr: "Raid commencé. Note les présents avec 🔊 Présences vocales." },
  "openRaid.panel.ended": { en: "Raid ended. Community points: {count} player(s){leader}. At least 5 players must show up; open raids count only voice attendance and boss-kill rosters; up to 45 raid points a week each.", fr: "Raid terminé. Points communautaires : {count} joueur(s){leader}. Il faut au moins 5 joueurs présents; les raids ouverts ne comptent que les présences vocales et les listes de boss vaincus; jusqu'à 45 points de raid par semaine chacun." },
  "openRaid.panel.endedLeader": { en: ", plus your leader bonus", fr: ", plus ton bonus de meneur" },
  "openRaid.panel.endedShort": { en: "Raid ended. It ran less than {minutes} minutes, so it gives no community points.", fr: "Raid terminé. Il a duré moins de {minutes} minutes, donc il ne donne aucun point communautaire." },
  "openRaid.panel.endedNoSeason": { en: "Raid ended. No community season is running on this server, so no points were given.", fr: "Raid terminé. Aucune saison communautaire n'est en cours sur ce serveur, donc aucun point n'a été donné." },
  "openRaid.panel.noVoice": { en: "Join the raid's voice channel first, then press 🔊 again.", fr: "Rejoins d'abord le salon vocal du raid, puis appuie encore sur 🔊." },
  "openRaid.panel.voiceDone": { en: "Marked {count} player(s) present from 🔊 {channel}.{missing}", fr: "{count} joueur(s) noté(s) présent(s) depuis 🔊 {channel}.{missing}" },
  "openRaid.panel.voiceMissing": { en: " Signed up but not in the channel: {names}.", fr: " Inscrits mais absents du salon : {names}." },
  "openRaid.panel.fillDone": { en: "Posted the open seats for the guild.", fr: "Places libres publiées pour la guilde." },
  "openRaid.panel.fillNone": { en: "No seat is open: every capped role is full.", fr: "Aucune place libre : tous les rôles limités sont pleins." },
  "openRaid.fill": { en: "📣 **{raid}** ({when}) needs **{roles}**. Sign up on the post{leader}.", fr: "📣 **{raid}** ({when}) cherche **{roles}**. Inscris-toi sur la publication{leader}." },
  "openRaid.fillLeader": { en: ", or whisper {leader} in game", fr: ", ou chuchote à {leader} en jeu" },
  "openRaid.noLeaderYet": { en: "📣 **{raid}** starts {when} and nobody leads it yet. Sign up and press 👑 Lead on the post to send the invites, or cancel it from the same panel.", fr: "📣 **{raid}** commence {when} et personne ne le mène encore. Inscris-toi et appuie sur 👑 Mener sur la publication pour envoyer les invitations, ou annule-le depuis le même panneau." },
  "button.classRole": { en: "🎭 Class & role", fr: "🎭 Classe et rôle" },
  "button.remindMe": { en: "🔔 Remind me", fr: "🔔 Me rappeler" },
  "button.supplies": { en: "🧺 Supplies", fr: "🧺 Provisions" },
  "supplies.pick": { en: "I'll bring...", fr: "J'apporte..." },
  "supplies.option": { en: "{left} still to find", fr: "encore {left} à trouver" },
  "supplies.optionMine": { en: "You bring {count} · {left} still to find", fr: "Tu en apportes {count} · encore {left} à trouver" },
  "supplies.howMany": { en: "How many do you bring? (0 to cancel)", fr: "Combien en apportes-tu ? (0 pour annuler)" },
  "supplies.badNumber": { en: "Type a number from 0 to {max}.", fr: "Écris un nombre de 0 à {max}." },
  "supplies.saved": { en: "Thanks, noted. Your guild sees it here and in game.", fr: "Merci, c'est noté. Ta guilde le voit ici et en jeu." },
  "supplies.removed": { en: "Taken off the list.", fr: "Retiré de la liste." },
  "supplies.same": { en: "Nothing changed.", fr: "Rien n'a changé." },
  "supplies.closed": { en: "This raid is over or cancelled.", fr: "Ce raid est terminé ou annulé." },
  "supplies.none": { en: "No supplies list for this raid yet: nobody has signed up, or it is over.", fr: "Pas encore de liste de provisions pour ce raid : personne n'est inscrit, ou il est terminé." },
  "signup.rolePrompt": { en: "Your raid role", fr: "Ton rôle en raid" },
  "reply.classRoleIntro": { en: "Pick your class and raid role. Guilded remembers them for your next raids.", fr: "Choisis ta classe et ton rôle en raid. Guilded s'en souvient pour tes prochains raids." },
  "reply.roleIntro": { en: "Your class comes from **{character}** ({className}). Pick your raid role: Guilded remembers it for your next raids.", fr: "Ta classe vient de **{character}** ({className}). Choisis ton rôle en raid : Guilded s'en souvient pour tes prochains raids." },
  "reply.roleSaved": { en: "Raid role saved: **{role}**. It is your default for the next raids.", fr: "Rôle en raid enregistré : **{role}**. C'est ton choix par défaut pour les prochains raids." },
  "reply.roleMoved": { en: "Your sign-up for this raid is now **{role}**.", fr: "Ton inscription à ce raid est maintenant **{role}**." },
  "reply.roleWaitlisted": { en: "**{role}** spots are full for this raid, so you are on the waitlist.", fr: "Les places **{role}** sont pleines pour ce raid : tu es sur la liste d'attente." },
  "reply.roleClosed": { en: "Sign-ups are locked for this raid: your sign-up keeps its role.", fr: "Les inscriptions à ce raid sont verrouillées : ton inscription garde son rôle." },
  "reply.classOnlySaved": { en: "Class saved: **{className}**.", fr: "Classe enregistrée : **{className}**." },
  "button.tempRoleOn": { en: "Raid role: on", fr: "Rôle de raid : activé" },
  "button.tempRoleOff": { en: "Raid role: off", fr: "Rôle de raid : désactivé" },
  "reply.tempRoleOn": { en: "You will get a temporary Discord role for the raids you sign up to. It is removed when the raid ends.", fr: "Tu recevras un rôle Discord temporaire pour les raids où tu t'inscris. Il est retiré à la fin du raid." },
  "reply.tempRoleOff": { en: "No temporary raid roles for you. Your sign-ups stay as they are.", fr: "Plus de rôles de raid temporaires pour toi. Tes inscriptions ne changent pas." },
  "reply.buttonOff": { en: "Officers turned this button off on this server.", fr: "Les officiers ont désactivé ce bouton sur ce serveur." },
  "reply.remindOn": { en: "🔔 I'll send you a private message {minutes} minutes before **{raid}** starts. Click Remind me again to cancel.", fr: "🔔 Je t'enverrai un message privé {minutes} minutes avant le début de **{raid}**. Clique encore sur Me rappeler pour annuler." },
  "reply.remindOff": { en: "🔕 Reminder cancelled for **{raid}**.", fr: "🔕 Rappel annulé pour **{raid}**." },
  "reply.remindSent": { en: "Your reminder for **{raid}** was already sent.", fr: "Ton rappel pour **{raid}** a déjà été envoyé." },
  "reply.remindClosed": { en: "This raid has started or is no longer planned: no reminder needed.", fr: "Ce raid a commencé ou n'est plus prévu : pas besoin de rappel." },
  "dm.raidReminder": { en: "⏰ **{raid}** starts {when} on **{guild}**.", fr: "⏰ **{raid}** commence {when} sur **{guild}**." },
  "dm.raidReminderLink": { en: "Sign-up post: {link}", fr: "Message d'inscription : {link}" },
  "dm.raidReminderNotSigned": { en: "You have not signed up yet.", fr: "Tu n'es pas encore inscrit." },
  "reply.late": { en: "Marked as **late**. Click Late again to undo.", fr: "Noté **en retard**. Clique En retard de nouveau pour annuler." },
  "reply.notLate": { en: "You're no longer marked late.", fr: "Tu n'es plus noté en retard." },
  "reply.lateNeedsSignup": { en: "Pick a role first, then click Late.", fr: "Choisis d'abord un rôle, puis clique En retard." },
  "reply.signupsClosed": { en: "Signups closed {when}. Ask a raid leader if you still need a spot; Can't come and Late still work.", fr: "Inscriptions fermées {when}. Demande à un chef de raid s'il te faut une place; Absent et En retard fonctionnent encore." },
  "dm.outbid": { en: "You were outbid on **{item}**: the top bid is now {amount} GP. Bid again with `/loot bid` before it closes {when}.", fr: "Ton offre sur **{item}** a été dépassée : la meilleure offre est maintenant de {amount} GP. Enchéris de nouveau avec `/loot bid` avant la fermeture {when}." },
  "nudge.title": { en: "📋 **{raid}** starts {when}.", fr: "📋 **{raid}** commence {when}." },
  "nudge.unanswered": { en: "No answer yet:", fr: "Pas encore de réponse :" },
  "nudge.maybe": { en: "Still **Maybe**:", fr: "Toujours **Peut-être** :" },
  "nudge.answer": { en: "Please answer on the signup post.", fr: "Réponds sur le message d'inscription." },
  "nudge.answerLink": { en: "Please answer on the signup post: {link}", fr: "Réponds sur le message d'inscription : {link}" },
  "worldbuff.unsupported": { en: "World-buff drops are for WoW Forever guilds.", fr: "Les buffs mondiaux concernent les guildes WoW Forever." },
  "worldbuff.announced": { en: "World-buff drop announced:", fr: "Buff mondial annoncé :" },
  "worldbuff.title": { en: "Upcoming world-buff drops (shown in your time zone)", fr: "Prochains buffs mondiaux (dans ton fuseau horaire)" },
  "worldbuff.none": { en: "No drops announced. Add one with /raid worldbuff.", fr: "Aucune annonce. Ajoutes-en une avec /raid worldbuff." },
  "worldbuff.removed": { en: "Removed:", fr: "Retiré :" },
  "reply.cancelled": { en: "Got it, you're marked as not coming.", fr: "C'est noté, tu ne viens pas." },
  "dm.bumped": { en: "A core member took your {role} slot in **{raid}**. You're now first on the waitlist and will move up if a slot opens.", fr: "Un membre du noyau a pris ta place de {role} pour **{raid}**. Tu es maintenant premier sur la liste d'attente et passeras en tête si une place se libère." },
  "dm.promoted": { en: "A {role} slot opened in **{raid}** ({when}). You're off the waitlist and signed up.", fr: "Une place de {role} s'est libérée pour **{raid}** ({when}). Tu n'es plus en attente : tu es inscrit." },

  // Reminders
  "reminder": { en: "⏰ **{raid}** starts {when}. See you there: {mentions}", fr: "⏰ **{raid}** commence {when}. On vous attend : {mentions}" },

  // Notifications
  "notify.raidStarted": { en: "⚔️ Raid started: **{raid}**", fr: "⚔️ Raid commencé : **{raid}**" },
  "notify.raidEnded": { en: "🏁 Raid ended: **{raid}**", fr: "🏁 Raid terminé : **{raid}**" },
  "notify.bossKilled": { en: "💀 **{boss}** killed ({raid})", fr: "💀 **{boss}** vaincu ({raid})" },
  "notify.loot": { en: "🎁 **{item}** → {winner} for **{gp} GP**", fr: "🎁 **{item}** → {winner} pour **{gp} GP**" },
  "notify.epgp": { en: "💰 {who}: {change} ({reason})", fr: "💰 {who} : {change} ({reason})" },
  "notify.decay": { en: "📉 EPGP decay of {percent}% applied to {count} member(s)", fr: "📉 Dépréciation EPGP de {percent} % appliquée à {count} membre(s)" },
  "notify.import": { en: "📥 Addon import applied: {count} EPGP entries{raids}", fr: "📥 Import de l'addon appliqué : {count} entrée(s) EPGP{raids}" },
  "notify.importRaids": { en: ", attendance for {count} raid(s)", fr: ", présences pour {count} raid(s)" },
  "notify.epAwarded": { en: "💰 EP awarded for **{raid}**: {count} raider(s), {total} EP total", fr: "💰 EP attribués pour **{raid}** : {count} raideur(s), {total} EP au total" },

  // Raid report
  "report.title": { en: "⚜️ Guilded — {raid}", fr: "⚜️ Guilded — {raid}" },
  "report.completed": { en: "Raid completed", fr: "Raid terminé" },
  "report.inProgress": { en: "Raid in progress", fr: "Raid en cours" },
  "report.duration": { en: "🕐 Duration", fr: "🕐 Durée" },
  "report.raiders": { en: "👥 Raiders", fr: "👥 Raideurs" },
  "report.late": { en: "{count} late", fr: "{count} en retard" },
  "report.bosses": { en: "🏆 Bosses killed", fr: "🏆 Boss vaincus" },
  "report.noneRecorded": { en: "none recorded", fr: "aucun" },
  "report.epgp": { en: "💰 EPGP", fr: "💰 EPGP" },
  "report.epValue": { en: "+{ep} EP to {count} raider(s)", fr: "+{ep} EP à {count} raideur(s)" },
  "report.epPending": { en: "EP not approved yet", fr: "EP pas encore approuvés" },
  "report.loot": { en: "🎁 Loot", fr: "🎁 Butin" },
  "report.lootValue": { en: "{count} item(s), {gp} GP spent", fr: "{count} objet(s), {gp} GP dépensés" },
  "report.topItems": { en: "Top items", fr: "Meilleurs objets" },

  // Weekly stats
  "stats.titleDays": { en: "⚜️ Guilded — last {days} day(s)", fr: "⚜️ Guilded — {days} dernier(s) jour(s)" },
  "stats.titleWeekly": { en: "⚔️ Guilded — WoW weekly report", fr: "⚔️ Guilded — bilan hebdo WoW" },
  "stats.since": { en: "Since {date}", fr: "Depuis le {date}" },
  "stats.raids": { en: "⚔️ Raids", fr: "⚔️ Raids" },
  "stats.raidsValue": { en: "{count} (avg {avg} raiders)", fr: "{count} (moy. {avg} raideurs)" },
  "stats.kills": { en: "💀 Boss kills", fr: "💀 Boss vaincus" },
  "stats.ep": { en: "💰 EP awarded", fr: "💰 EP attribués" },
  "stats.loot": { en: "🎁 Loot", fr: "🎁 Butin" },
  "stats.newMembers": { en: "👋 New members", fr: "👋 Nouveaux membres" },
  "stats.applications": { en: "📝 Applications", fr: "📝 Candidatures" },
  "stats.mostRaids": { en: "Most raids attended", fr: "Plus de raids" },
  "stats.mostLoot": { en: "Most loot", fr: "Plus de butin" },
  "weekly.week": { en: "Week {start} → {end}", fr: "Semaine {start} → {end}" },
  "weekly.players": { en: "🏆 Players of the week", fr: "🏆 Joueurs de la semaine" },
  "weekly.raider": { en: "**Raider of the week:** {name}, +{ep} EP ({raids} raid(s))", fr: "**Raideur de la semaine :** {name}, +{ep} EP ({raids} raid(s))" },
  "weekly.hero": { en: "**Dungeon hero:** {name}, {points} community point(s) from dungeons", fr: "**Héros des donjons :** {name}, {points} point(s) de communauté (donjons)" },
  "weekly.cores": { en: "⚔️ Raid cores", fr: "⚔️ Groupes de raid" },
  "weekly.perfect": { en: "Every raid: {names}", fr: "Tous les raids : {names}" },
  "weekly.dungeons": { en: "🗝️ Dungeon week", fr: "🗝️ Semaine des donjons" },
  "weekly.dungeonRuns": { en: "{completed} run(s) completed ({runs} recorded)", fr: "{completed} donjon(s) terminé(s) ({runs} enregistré(s))" },
  "weekly.fastest": { en: "Fastest", fr: "Plus rapides" },
  "weekly.topPoints": { en: "Most community points from dungeons", fr: "Plus de points de communauté (donjons)" },
  "weekly.leaderboard": { en: "🏆 Full rankings on the public leaderboards: {url}", fr: "🏆 Classement complet sur les classements publics : {url}" },
  "weekly.nothing": { en: "A quiet week: nothing recorded.", fr: "Semaine calme : rien d'enregistré." },

  // Welcome
  "welcome.default": {
    en: "Welcome to {guild}, {mention}! Use the buttons below to get started: they answer privately, only you see the replies.",
    fr: "Bienvenue dans la gang de {guild}, {mention} ! Sers-toi des boutons ci-dessous pour bien commencer : les réponses sont privées, toi seul les vois."
  },
  // Owner, 15 December 2026: the welcome says the three first steps in plain words, numbered (housekeeping.ts welcomeSteps).
  "welcome.steps.title": { en: "**Get started in {count} steps:**", fr: "**Pour bien commencer, {count} étapes :**" },
  "welcome.steps.games": {
    en: "🎮 **Pick your games:** press **🎮 Pick my games** below. Each game you pick opens its channels.",
    fr: "🎮 **Choisis tes jeux :** appuie sur **🎮 Choisir mes jeux** ci-dessous. Chaque jeu choisi ouvre ses salons."
  },
  "welcome.steps.rules": {
    en: "📜 **Read the rules:** read {channel}, then press **📜 Rules** below to accept them.",
    fr: "📜 **Lis les règles :** lis {channel}, puis appuie sur **📜 Règles** ci-dessous pour les accepter."
  },
  "welcome.steps.link": {
    en: "🔗 **Link your character:** type your full character name (first and last, for example `Lebowski Holyroller`) in {channel}, or send it to me in a private message. That's all: an officer invites you in game if needed, and the character is linked to you.",
    fr: "🔗 **Lie ton personnage :** écris le nom complet de ton personnage (prénom et nom, par exemple `Lebowski Holyroller`) dans {channel}, ou envoie-le-moi en message privé. C'est tout : un officier t'invite en jeu au besoin, et le personnage est lié à toi."
  },
  "welcome.steps.linkWow": {
    en: "🔗 **Play World of Warcraft? Link your character:** once you have picked World of Warcraft, type your full character name (first and last, for example `Lebowski Holyroller`) in {channel}, or send it to me in a private message. An officer invites you in game if needed, and the character is linked to you.",
    fr: "🔗 **Tu joues à World of Warcraft ? Lie ton personnage :** une fois World of Warcraft choisi, écris le nom complet de ton personnage (prénom et nom, par exemple `Lebowski Holyroller`) dans {channel}, ou envoie-le-moi en message privé. Un officier t'invite en jeu au besoin, et le personnage est lié à toi."
  },
  "link.wowOnly": {
    en: "Linking a character is for World of Warcraft players. Pick **World of Warcraft** in the server's games first, then send your full character name again.",
    fr: "Lier un personnage, c'est pour les joueurs de World of Warcraft. Choisis d'abord **World of Warcraft** dans les jeux du serveur, puis renvoie le nom complet de ton personnage."
  },
  "welcome.steps.linkButton": {
    en: "🔗 **Link your character:** press **🔗 Link my WoW character** below.",
    fr: "🔗 **Lie ton personnage :** appuie sur **🔗 Lier mon personnage WoW** ci-dessous."
  },
  "welcome.steps.private": { en: "The buttons answer privately: only you see the replies.", fr: "Les boutons répondent en privé : toi seul vois les réponses." },
  "welcome.added": { en: "Added **{role}**. You can pick more, or click again to remove it.", fr: "**{role}** ajouté. Tu peux en choisir d'autres, ou recliquer pour le retirer." },
  "welcome.removed": { en: "Removed **{role}**. Click again to get it back.", fr: "**{role}** retiré. Reclique pour le récupérer." },

  // Onboarding (services/onboarding.ts): the welcome buttons, the pinned panel and their private answers.
  "onboard.button.rules": { en: "📜 Rules", fr: "📜 Règles" },
  "onboard.button.games": { en: "🎮 Pick my games", fr: "🎮 Choisir mes jeux" },
  "onboard.button.pair": { en: "🔗 Link my WoW character", fr: "🔗 Lier mon personnage WoW" },
  "onboard.button.steps": { en: "✅ First steps", fr: "✅ Premiers pas" },
  "onboard.button.accept": { en: "I have read and accept the rules", fr: "J'ai lu et j'accepte les règles" },
  "onboard.button.chat": { en: "💬 WoW chat ↔ Discord", fr: "💬 Clavardage WoW ↔ Discord" },
  "onboard.panel.chat": { en: "💬 **WoW chat ↔ Discord** — how guild chat reaches Discord, and how to link your character.", fr: "💬 **Clavardage WoW ↔ Discord** — comment le clavardage de guilde arrive sur Discord, et comment lier ton personnage." },
  "onboard.chat.guide": {
    en: "**Guild chat and Discord**\n• Blizzard's own Discord link, if your guild leader set it up, shows guild chat in a channel (ask an officer). It does not know who you are here.\n• To link your character: press **Request a guild invite** (or type your full character name in <#{channel}>). Already in the guild? DM me the full name, or use `/character link`. It is confirmed at the next sync.",
    fr: "**Clavardage de guilde et Discord**\n• Le lien Discord de Blizzard, si le chef de guilde l'a activé, affiche le clavardage de guilde dans un salon (demande à un officier). Il ne sait pas qui tu es ici.\n• Pour lier ton personnage : appuie sur **Demander une invitation de guilde** (ou écris son nom complet dans <#{channel}>). Déjà dans la guilde ? Envoie-moi le nom complet en MP, ou utilise `/character link`. Le lien est confirmé à la prochaine synchronisation."
  },
  "onboard.chat.guideNoChannel": {
    en: "**Guild chat and Discord**\n• Blizzard's own Discord link, if your guild leader set it up, shows guild chat in a channel (ask an officer). It does not know who you are here.\n• To link your character: DM me its full name, or use `/character link`. It is confirmed at the next sync.",
    fr: "**Clavardage de guilde et Discord**\n• Le lien Discord de Blizzard, si le chef de guilde l'a activé, affiche le clavardage de guilde dans un salon (demande à un officier). Il ne sait pas qui tu es ici.\n• Pour lier ton personnage : envoie-moi son nom complet en MP, ou utilise `/character link`. Le lien est confirmé à la prochaine synchronisation."
  },
  "onboard.panel.title": { en: "👋 Start here", fr: "👋 Commence ici" },
  "onboard.panel.intro": {
    en: "Welcome to **{guild}**! These buttons answer privately: only you see the replies.",
    fr: "Bienvenue sur **{guild}** ! Ces boutons répondent en privé : tu es le seul à voir les réponses."
  },
  "onboard.panel.rules": { en: "📜 **Rules** — read {channel}, then confirm.", fr: "📜 **Règles** — lis {channel}, puis confirme." },
  "onboard.panel.games": { en: "🎮 **Pick my games** — each game you pick opens its channels.", fr: "🎮 **Choisir mes jeux** — chaque jeu choisi ouvre ses salons." },
  "onboard.panel.pair": { en: "🔗 **Link my WoW character** — optional: link your main/alts to Discord with the addon. The companion is optional too.", fr: "🔗 **Lier mon personnage WoW** — facultatif : lie ton principal et tes alts à Discord avec l'addon. Le compagnon est aussi facultatif." },
  "onboard.panel.steps": { en: "✅ **First steps** — your personal checklist.", fr: "✅ **Premiers pas** — ta liste personnelle." },
  "onboard.steps.title": { en: "**Your first steps on {guild}**", fr: "**Tes premiers pas sur {guild}**" },
  "onboard.steps.rules": { en: "Read and accept the rules", fr: "Lire et accepter les règles" },
  "onboard.steps.games": { en: "Pick your games", fr: "Choisir tes jeux" },
  "onboard.steps.character": { en: "Link your WoW character", fr: "Lier ton personnage WoW" },
  "onboard.steps.characterOptional": { en: "Link your WoW character (optional; the addon works on its own)", fr: "Lier ton personnage WoW (facultatif; l'addon fonctionne seul)" },
  "onboard.steps.professionsOptional": { en: "Share your professions (optional): `/character profession set` or sync your addon", fr: "Partager tes métiers (facultatif) : `/character profession set` ou synchroniser ton addon" },
  "onboard.steps.firstRaidOptional": { en: "Confirm your first raid signup (optional): open your guild's signup post and choose a role", fr: "Confirmer ta première inscription à un raid (facultatif) : ouvre l'annonce de ta guilde et choisis un rôle" },
  "onboard.steps.next": { en: "Use the buttons below for what is left.", fr: "Sers-toi des boutons ci-dessous pour ce qu'il reste." },
  "onboard.steps.done": { en: "Your Discord access is ready! WoW character linking and the companion are optional. `/help` lists your commands.", fr: "Ton accès Discord est prêt ! Le lien du personnage WoW et le compagnon sont facultatifs. `/help` montre tes commandes." },
  "onboard.rules.prompt": {
    en: "Read the rules in {channel}, then press the button below.",
    fr: "Lis les règles dans {channel}, puis appuie sur le bouton ci-dessous."
  },
  "onboard.rules.first": { en: "One thing first: the rules.", fr: "Une chose d'abord : les règles." },
  "onboard.rules.thanks": { en: "Thanks, your acceptance of the rules is recorded.", fr: "Merci, ton acceptation des règles est enregistrée." },
  "onboard.rules.already": { en: "You already accepted the rules. They stay in {channel}.", fr: "Tu as déjà accepté les règles. Elles restent dans {channel}." },
  "onboard.roleFailed": {
    en: "I couldn't give you your role: an officer needs to move my role above it (Server Settings > Roles).",
    fr: "Je n'ai pas pu te donner ton rôle : un officier doit placer mon rôle au-dessus (Paramètres du serveur > Rôles)."
  },
  "onboard.games.prompt": {
    en: "Pick what you play (several choices are fine). Untick a game to leave its channels.",
    fr: "Choisis ce à quoi tu joues (plusieurs choix possibles). Décoche un jeu pour quitter ses salons."
  },
  "onboard.games.placeholder": { en: "Your games", fr: "Tes jeux" },
  "onboard.games.saved": { en: "Saved: {roles}.", fr: "Enregistré : {roles}." },
  "onboard.games.none": { en: "You have no game selected.", fr: "Tu n'as aucun jeu sélectionné." },
  "onboard.games.failed": {
    en: "I couldn't change {roles}: an officer needs to move my role above them (Server Settings > Roles).",
    fr: "Je n'ai pas pu modifier {roles} : un officier doit placer mon rôle au-dessus (Paramètres du serveur > Rôles)."
  },
  "onboard.gone": { en: "That isn't offered here anymore. Ask an officer.", fr: "Ce n'est plus offert ici. Demande à un officier." },
  "pair.statusTitle": { en: "Where you stand", fr: "Où tu en es" },
  // Commands restructure (November 2026): /character link, and the answer of a subcommand that moved.
  "command.moved": { en: "This moved to {target}.", fr: "Ceci a été déplacé vers {target}." },
  "link.title": { en: "🔗 Link your WoW characters", fr: "🔗 Lier tes personnages WoW" },
  "link.waysTitle": { en: "Two simple ways (pick one)", fr: "Deux façons simples (choisis-en une)" },
  "link.ways": {
    en: "1. **DM me** your character's full name (First Last).\n2. **Type it** in the guild-invite channel.\nEither way, the link is confirmed at the next sync (an officer's or your companion's).",
    fr: "1. **Envoie-moi en MP** le nom complet de ton personnage (Prénom Nom).\n2. **Écris-le** dans le salon d'invitation de la guilde.\nDans les deux cas, le lien est confirmé à la prochaine synchronisation (celle d'un officier ou de ton compagnon)."
  },
  "link.pasteTitle": { en: "Have a line or a code?", fr: "Tu as une ligne ou un code ?" },
  "link.paste": {
    en: "Paste the line from `/guilded character` (or the code from `/guilded share`) into `/character link line_or_code:`. The Windows companion links every character on your PC by itself. A character that isn't yours? `/character unlink`.",
    fr: "Colle la ligne de `/guilded character` (ou le code de `/guilded share`) dans `/character link line_or_code:`. Le compagnon Windows lie tout seul tous les personnages de ton PC. Un personnage qui n'est pas à toi ? `/character unlink`."
  },
  "ask.intro": { en: "🔗 Is this your character? Your Discord name looks like:", fr: "🔗 Est-ce ton personnage? Ton nom Discord ressemble à :" },
  "ask.how": { en: "Nothing is linked unless you press Yes. Proof from the Guilded addon or companion links your characters without asking.", fr: "Rien n'est lié sans que tu appuies sur Oui. La preuve de l'addon ou du compagnon Guilded lie tes personnages sans te demander." },
  "namelink.dm": {
    en: "🔗 I linked {names} to you on **{server}**, because it's your Discord name.\nIf that's right, there's nothing to do. If it isn't yours, press **Not mine**: I'll unlink it and won't link it to you again.",
    fr: "🔗 J'ai lié {names} à toi sur **{server}**, parce que c'est ton nom Discord.\nSi c'est bien ça, tu n'as rien à faire. Si ce n'est pas à toi, appuie sur **Pas à moi** : je le délie et je ne te le lierai plus."
  },
  "ask.yes": { en: "Yes, {name} is mine", fr: "Oui, {name} est à moi" },
  "ask.no": { en: "Not mine", fr: "Pas à moi" },
  "ask.linked": { en: "Linked **{name}** to you.", fr: "**{name}** est maintenant lié à toi." },
  "ask.declined": { en: "Got it: **{name}** is not yours. I won't ask again.", fr: "Compris : **{name}** n'est pas à toi. Je ne le demanderai plus." },
  "ask.gone": { en: "That character was already linked or is gone. /character list shows yours.", fr: "Ce personnage est déjà lié ou n'existe plus. /character list montre les tiens." },
  "pair.title": { en: "🔗 Your WoW characters", fr: "🔗 Tes personnages WoW" },
  "pair.linked": { en: "✅ **Already linked to your Discord account on this server:**", fr: "✅ **Déjà liés à ton compte Discord sur ce serveur :**" },
  "pair.main": { en: "⭐ Main: **{name}** — {realm}", fr: "⭐ Personnage principal : **{name}** — {realm}" },
  "pair.alt": { en: "• Alt: **{name}** — {realm}", fr: "• Alt : **{name}** — {realm}" },
  "pair.more": { en: "`/character list` shows the rest.", fr: "`/character list` montre les autres." },
  "pair.none": { en: "No WoW character is linked to your Discord account on this server yet.", fr: "Aucun personnage WoW n'est encore lié à ton compte Discord sur ce serveur." },
  "pair.addonDefault": {
    en: "**Install the [Guilded addon](https://www.curseforge.com/wow/addons/guilded)** (or your officers' matching download) for the WoW version you play, then link your characters below. The addon works in game even if you never link.",
    fr: "**Installe l'[addon Guilded](https://www.curseforge.com/wow/addons/guilded)** (ou la version de tes officiers) pour la version de WoW que tu joues, puis lie tes personnages ci-dessous. L'addon fonctionne en jeu même si tu ne lies jamais."
  },
  "pair.nameTitle": { en: "🎮 No Windows PC? Send the name instead", fr: "🎮 Pas de PC Windows ? Envoie le nom à la place" },
  "pair.name": {
    en: "DM me your character's full name (First Last), or type it in the guild-invite channel. It is confirmed at the next sync of an officer's or your own companion.",
    fr: "Envoie-moi en MP le nom complet de ton personnage (Prénom Nom), ou écris-le dans le salon d'invitation. Le lien est confirmé à la prochaine synchronisation du compagnon d'un officier ou du tien."
  },
  "verify.linked": {
    en: "✅ **{name}** is now linked to your Discord account on **{server}** as {kind} (from the code you pasted in game). Not your character? Use `/character unlink` there.",
    fr: "✅ **{name}** est maintenant lié à ton compte Discord sur **{server}** comme {kind} (d'après le code collé en jeu). Ce n'est pas ton personnage ? Utilise `/character unlink` là-bas."
  },
  // 8.5 track F / ROADMAP 5: the linked-characters DM and its button (companion-link-dm.ts).
  "invite.prelinked": {
    en: "✅ **{name}** joined **{server}** and is now linked to your Discord account as {kind}, because you asked for that invite. Not your character? Use `/character unlink` there.",
    fr: "✅ **{name}** a rejoint **{server}** et est maintenant lié à ton compte Discord comme {kind}, parce que tu as demandé cette invitation. Ce n'est pas ton personnage ? Utilise `/character unlink` là-bas."
  },
  "invite.notify.people": {
    en: "{mentions} — **{name}** is asking for a guild invite and you look online in game (any guild member can invite).",
    fr: "{mentions} — **{name}** demande une invitation de guilde et vous semblez en ligne dans le jeu (tout membre de la guilde peut inviter)."
  },
  "invite.notify.wrongFaction": {
    en: "**{name}** seems to be on the other faction: this guild is **{faction}**, and a guild can only invite characters of its own faction. Please ask again with a **{faction}** character.",
    fr: "**{name}** semble être de l'autre faction : cette guilde est **{faction}**, et une guilde ne peut inviter que des personnages de sa propre faction. Redemande avec un personnage **{faction}**."
  },
  "invite.notify.role": {
    en: "{role} — **{name}** is asking for a guild invite. Nobody who can invite is known to be online in game right now.",
    fr: "{role} — **{name}** demande une invitation de guilde. Personne pouvant inviter n'est connu en ligne dans le jeu pour le moment."
  },
  "linked.first": {
    en: "✅ You're linked on **{server}**. Your Guilded companion proved these characters are yours, so there is nothing more to do:",
    fr: "✅ Tu es lié sur **{server}**. Ton compagnon Guilded a prouvé que ces personnages sont à toi, il n'y a donc plus rien à faire :"
  },
  "linked.added": {
    en: "✅ New on **{server}**: {names} now linked to you. All your linked characters:",
    fr: "✅ Nouveau sur **{server}** : {names} maintenant lié(s) à toi. Tous tes personnages liés :"
  },
  "linked.hint": {
    en: "Not yours? Press **This isn't my character** below (or `/character unlink` on the server). You confirm first, and you can always link it back. `/character list` shows this list any time.",
    fr: "Pas à toi ? Appuie sur **Ce n'est pas mon personnage** ci-dessous (ou `/character unlink` sur le serveur). Tu confirmes d'abord, et tu peux toujours le relier à nouveau. `/character list` affiche cette liste en tout temps."
  },
  "dmlink.linked": { en: "✅ Linked **{name}** to you on **{server}**.", fr: "✅ **{name}** est maintenant lié à toi sur **{server}**." },
  "dmlink.mine": { en: "**{name}** is already linked to you on **{server}**.", fr: "**{name}** est déjà lié à toi sur **{server}**." },
  "dmlink.other": { en: "**{name}** on **{server}** is already linked to another member, so I did not move it.", fr: "**{name}** sur **{server}** est déjà lié à un autre membre, je ne l'ai donc pas déplacé." },
  "dmlink.otherQueued": { en: "**{name}** on **{server}** is already linked to another member, so I did not move it. I asked the officers to confirm whose it is.", fr: "**{name}** sur **{server}** est déjà lié à un autre membre, je ne l'ai donc pas déplacé. J'ai demandé aux officiers de confirmer à qui il est." },
  "dmlink.otherHow": { en: "If it is really yours, install the Guilded companion and sign in with Discord: that proves it and takes it over.", fr: "Si c'est vraiment le tien, installe le compagnon Guilded et connecte-toi avec Discord : cela le prouve et le reprend." },
  "dmlink.none": { en: "I don't know **{name}** yet. Send me the full name again (first AND last), or type it in the guild-invite channel on the server.", fr: "Je ne connais pas encore **{name}**. Renvoie-moi le nom complet (prénom ET nom), ou écris-le dans le salon d'invitation de guilde du serveur." },
  "dmlink.requested": { en: "Once you are in the guild, the character is linked to you by itself.", fr: "Une fois dans la guilde, le personnage est lié à toi automatiquement." },
  "dmlink.hint": { en: "Not yours? Press **This isn't my character** below. You confirm first, and you can always link it back.", fr: "Pas à toi ? Appuie sur **Ce n'est pas mon personnage** ci-dessous. Tu confirmes d'abord, et tu peux toujours le relier à nouveau." },
  "dmlink.offer": { en: "**{name}** is also known on **{server}**: type its full name in the guild-invite channel there to link it.", fr: "**{name}** est aussi connu sur **{server}** : écris son nom complet dans le salon d'invitation de guilde là-bas pour le lier." },
  "linked.notMine": { en: "This isn't my character: {name}", fr: "Ce n'est pas mon personnage : {name}" },
  "linked.notMineMenu": { en: "This isn't my character… pick one", fr: "Ce n'est pas mon personnage… choisis-en un" },
  "linked.confirm": { en: "Unlink **{name}**? Its history is kept and you can link it back any time.", fr: "Délier **{name}** ? Son historique est conservé et tu peux le relier à nouveau en tout temps." },
  "linked.yes": { en: "Yes, unlink", fr: "Oui, délier" },
  "linked.keep": { en: "Keep it", fr: "Le garder" },
  "linked.kept": { en: "👍 Kept. Nothing changed.", fr: "👍 Gardé. Rien n'a changé." },
  "linked.back": { en: "Link it back", fr: "Le relier à nouveau" },
  "linked.relinked": { en: "✅ **{name}** is linked to you again.", fr: "✅ **{name}** est de nouveau lié à toi." },
  "linked.backOld": {
    en: "That button is more than 7 days old. Use `/character list`, then **Link a character**: it is in the list, or type its name.",
    fr: "Ce bouton a plus de 7 jours. Utilise `/character list`, puis **Lier un personnage** : il est dans la liste, ou écris son nom."
  },
  "linked.backRemoved": { en: "An officer removed that character from you, so only an officer can link it again.", fr: "Un officier t'a retiré ce personnage : seul un officier peut le relier." },
  "linked.backGone": { en: "That character is not waiting to be linked back any more (already linked, or someone else has it). `/character list` shows what is linked.", fr: "Ce personnage n'attend plus d'être relié (déjà lié, ou à quelqu'un d'autre). `/character list` affiche ce qui est lié." },
  "linked.wrongServer": { en: "Wrong server", fr: "Mauvais serveur" },
  "claim.ask": { en: "Your Guilded companion on a PC also reported **{count}** other character(s) on **{server}**:\n{list}\n\nLink them to you?", fr: "Ton compagnon Guilded sur un PC a aussi signalé **{count}** autre(s) personnage(s) sur **{server}** :\n{list}\n\nLes lier à toi ?" },
  "claim.taken": { en: "Already linked to someone else (use **This isn't my character** or ask an officer): {names}", fr: "Déjà lié à quelqu'un d'autre (utilise **Ce n'est pas mon personnage** ou demande à un officier) : {names}" },
  "claim.link": { en: "Link them", fr: "Les lier" },
  "claim.later": { en: "Not now", fr: "Pas maintenant" },
  "claim.off": { en: "Don't send these", fr: "Ne plus m'envoyer ça" },
  "claim.offDone": { en: "👍 OK, no more of these messages. You can still link characters with /character list.", fr: "👍 D'accord, plus de ces messages. Tu peux toujours lier des personnages avec /character list." },
  "claim.done": { en: "✅ Linked to you on **{server}**: {names}", fr: "✅ Lié(s) à toi sur **{server}** : {names}" },
  "claim.nothing": { en: "Nothing left to link: those characters are already linked, or were unlinked on purpose.", fr: "Rien à lier : ces personnages sont déjà liés, ou ont été déliés volontairement." },
  "claim.snoozed": { en: "👍 OK. I will not ask again for 7 days.", fr: "👍 D'accord. Je ne redemande pas avant 7 jours." },
  "claim.gone": { en: "That offer is not available any more.", fr: "Cette offre n'est plus disponible." },
  "linked.unlinked": {
    en: "✅ **{name}** is unlinked from you on **{server}**. Pressed by mistake? **Link it back** below works for 7 days, and **Link a character** in `/character list` always does.",
    fr: "✅ **{name}** n'est plus lié à toi sur **{server}**. Appuyé par erreur ? **Le relier à nouveau** ci-dessous marche 7 jours, et **Lier un personnage** dans `/character list` marche toujours."
  },
  "linked.gone": {
    en: "That character is already unlinked. `/character list` shows what is linked.",
    fr: "Ce personnage est déjà délié. `/character list` affiche ce qui est lié."
  },
  "linked.notYours": { en: "Only the member this message was sent to can use it.", fr: "Seul le membre à qui ce message est adressé peut l'utiliser." },
  "panel.title": { en: "**Your characters on {server}**", fr: "**Tes personnages sur {server}**" },
  "panel.empty": { en: "Nothing is linked to you yet. Press **Link a character**, or log in with the Guilded Companion once and they link by themselves.", fr: "Aucun personnage n'est encore lié à toi. Appuie sur **Lier un personnage**, ou ouvre le jeu une fois avec le compagnon Guilded : ils se lient tout seuls." },
  "panel.link": { en: "Link a character", fr: "Lier un personnage" },
  "panel.refresh": { en: "Refresh", fr: "Actualiser" },
  "panel.mainMenu": { en: "Set as main…", fr: "Définir comme principal…" },
  "panel.mainGuess": { en: "⭐ **{name}** is only our guess for your main. Pick it in **Set as main…** to confirm it, or pick another one.", fr: "⭐ **{name}** est seulement notre supposition pour ton principal. Choisis-le dans **Définir comme principal…** pour le confirmer, ou choisis-en un autre." },
  "panel.mainConfirm": { en: "Our guess for your main: pick it to confirm", fr: "Notre supposition : choisis-le pour confirmer" },
  "panel.unlinkMenu": { en: "Unlink…", fr: "Délier…" },
  "panel.mainDone": { en: "✅ **{name}** is now your main.", fr: "✅ **{name}** est maintenant ton principal." },
  "panel.unlinkAsk": { en: "Unlink **{name}**? Its history is kept and you can link it back any time.", fr: "Délier **{name}** ? Son historique est conservé et tu peux le relier à nouveau en tout temps." },
  "panel.unlinkYes": { en: "Yes, unlink", fr: "Oui, délier" },
  "panel.cancel": { en: "Cancel", fr: "Annuler" },
  "panel.pick": { en: "Pick the character to link. Not in the list? Log in with it once and sync, then Refresh.", fr: "Choisis le personnage à lier. Pas dans la liste ? Ouvre le jeu avec lui une fois et synchronise, puis Actualise." },
  "panel.pickNone": { en: "No unlinked character is waiting yet. Log in with it once with the Guilded Companion; it shows up here within a minute. Or type its name.", fr: "Aucun personnage non lié n'attend pour l'instant. Ouvre le jeu avec lui une fois avec le compagnon Guilded : il apparaît ici en une minute. Ou écris son nom." },
  "panel.pickMenu": { en: "Pick a character…", fr: "Choisis un personnage…" },
  "panel.typeName": { en: "Type the name", fr: "Écrire le nom" },
  "panel.modalTitle": { en: "Link a character", fr: "Lier un personnage" },
  "panel.modalLabel": { en: "Character name", fr: "Nom du personnage" },
  "panel.linkedOne": { en: "✅ Linked **{name}** as {kind}. A message follows with a button in case it is not yours.", fr: "✅ **{name}** lié comme {kind}. Un message suit avec un bouton au cas où il ne serait pas à toi." },
  "panel.kindMain": { en: "your main", fr: "ton principal" },
  "panel.kindAlt": { en: "an alt", fr: "un alt" },
  "panel.claimFailed": { en: "That character is not available to link. If it is yours, ask an officer.", fr: "Ce personnage n'est pas disponible à lier. S'il est à toi, demande à un officier." },
  "panel.tooMany": { en: "Too many tries. Wait a few minutes, or ask an officer.", fr: "Trop d'essais. Attends quelques minutes, ou demande à un officier." },
  "panel.page": { en: "Page {page} of {pages} ({hidden} more character(s) on the other pages)", fr: "Page {page} sur {pages} ({hidden} autre(s) personnage(s) sur les autres pages)" },
  "panel.prev": { en: "◀ Previous", fr: "◀ Précédent" },
  "panel.next": { en: "Next ▶", fr: "Suivant ▶" },
  "linked.officerLogWeb": {
    en: "{user} unlinked {name} from the website (they can link it back).",
    fr: "{user} a délié {name} depuis le site (il peut le relier à nouveau)."
  },
  "linked.officerLogPanel": {
    en: "{user} unlinked {name} from the character panel (they can link it back).",
    fr: "{user} a délié {name} depuis le panneau des personnages (il peut le relier à nouveau)."
  },

  "panel.hint": { en: "Tip: `/character list` opens your panel: link, set your main and unlink with buttons.", fr: "Astuce : `/character list` ouvre ton panneau : lier, définir ton principal et délier avec des boutons." },
  "panel.noServer": { en: "You are not a member of that server any more.", fr: "Tu n'es plus membre de ce serveur." },
  "linked.wrongServerHelp": {
    en: "Linked to the wrong server? Open the **Guilded Companion** on your PC, go to Advanced, select that server under *Active connection*, then press **Remove this server**. It only forgets the connection on your PC and stops uploading there; nothing is deleted on the server. For a single character, use **This isn't my character** instead.",
    fr: "Lié au mauvais serveur ? Ouvre le **compagnon Guilded** sur ton PC, va dans Avancé, choisis ce serveur sous *Active connection*, puis appuie sur **Remove this server**. Cela oublie seulement la connexion sur ton PC et arrête les envois là-bas ; rien n'est supprimé sur le serveur. Pour un seul personnage, utilise plutôt **Ce n'est pas mon personnage**."
  },
  "linked.officerLog": {
    en: "{user} unlinked {name} themselves (confirmed; automation won't link it back, they can).",
    fr: "{user} a délié {name} lui-même (confirmé; l'automatisme ne le reliera pas, lui oui)."
  },
  "linked.button": { en: "My characters", fr: "Mes personnages" },
  "linked.add": { en: "Add another", fr: "Ajouter un autre" },
  "panel.moreServers": { en: "You are in more servers than shown. Use /character in the server you want.", fr: "Tu es dans plus de serveurs que ceux affichés. Utilise /character dans le serveur voulu." },
  "panel.whichServer": { en: "Which server?", fr: "Quel serveur ?" },
  "linked.level": { en: "level {level}", fr: "niveau {level}" },
  "linked.main": { en: "main", fr: "principal" },
  "linked.more": { en: "… and {count} more", fr: "… et {count} de plus" },
  // Linking audit T3: two members and one character (link-conflict-dm.ts). {proof} is one of linkmove.proof.*.
  "linkmove.proof.named": { en: "a name (typed, claimed or matched)", fr: "un nom (tapé, réclamé ou reconnu)" },
  "linkmove.proof.companion": { en: "their own Guilded app", fr: "sa propre application Guilded" },
  "linkmove.proof.heard": { en: "a code heard in game by a guildmate's addon", fr: "un code entendu en jeu par l'addon d'un coéquipier" },
  "linkmove.proof.game": { en: "the game itself (WoW's Discord link)", fr: "le jeu lui-même (lien Discord de WoW)" },
  "linkmove.proof.battlenet": { en: "their own Battle.net account", fr: "son propre compte Battle.net" },
  "linkmove.proof.officer": { en: "an officer", fr: "un officier" },
  "linkmove.gained": {
    en: "🔁 **{name}** is now linked to you on **{server}**. It was linked to another member; your proof ({proof}) is stronger than theirs ({other}), so it moved with its history. Not your character? Press the button and it goes back.",
    fr: "🔁 **{name}** est maintenant lié à toi sur **{server}**. Il était lié à un autre membre; ta preuve ({proof}) est plus forte que la sienne ({other}), il a donc été transféré avec son historique. Ce n'est pas ton personnage ? Appuie sur le bouton et il retourne d'où il vient."
  },
  "linkmove.lost": {
    en: "🔁 **{name}** was moved from you to another member on **{server}**: their proof ({proof}) is stronger than yours ({other}). Nothing was deleted. If it is yours, press the button: you get it back and an officer decides.",
    fr: "🔁 **{name}** a été transféré de toi à un autre membre sur **{server}** : sa preuve ({proof}) est plus forte que la tienne ({other}). Rien n'a été supprimé. S'il est à toi, appuie sur le bouton : tu le récupères et un officier tranche."
  },
  "linkmove.queued": {
    en: "⚖️ **{name}** is already linked to another member on **{server}**, with the same kind of proof as yours ({proof}). Nothing changed. The officers were told and will decide.",
    fr: "⚖️ **{name}** est déjà lié à un autre membre sur **{server}**, avec le même genre de preuve que la tienne ({proof}). Rien n'a changé. Les officiers ont été avisés et vont trancher."
  },
  "linkmove.claimed": {
    en: "⚖️ **{name}** is already linked to another member on **{server}**, so I did not move it. The officers were told and will confirm whose it is.",
    fr: "⚖️ **{name}** est déjà lié à un autre membre sur **{server}**, je ne l'ai donc pas déplacé. Les officiers ont été avisés et vont confirmer à qui il est."
  },
  "linkmove.logClaimed": { en: "⚖️ <@{to}> says {name} is theirs (named it to the bot); it is linked to <@{from}> ({other}). Nothing changed: confirm with `/officer character move` if it is really theirs.", fr: "⚖️ <@{to}> dit que {name} est à lui (nommé au bot); il est lié à <@{from}> ({other}). Rien n'a changé : confirme avec `/officer character move` si c'est vraiment le sien." },
  "linkmove.weaker": {
    en: "**{name}** is already linked to another member on **{server}** with stronger proof ({other}) than yours ({proof}), so it stays there. If it is yours, sign in with Discord in the Guilded companion, or ask an officer.",
    fr: "**{name}** est déjà lié à un autre membre sur **{server}** avec une preuve plus forte ({other}) que la tienne ({proof}), il reste donc là. S'il est à toi, connecte-toi avec Discord dans le compagnon Guilded, ou demande à un officier."
  },
  "linkmove.notMine": { en: "Not mine, undo", fr: "Pas à moi, annuler" },
  "linkmove.mine": { en: "It is mine, undo", fr: "Il est à moi, annuler" },
  "linkmove.undone": { en: "Done: **{name}** went back to the member who had it. It will not be linked to you again by itself.", fr: "C'est fait : **{name}** est retourné au membre qui l'avait. Il ne sera plus lié à toi automatiquement." },
  "linkmove.contested": { en: "Done: **{name}** is linked to you again. The officers were told and will decide who keeps it.", fr: "C'est fait : **{name}** est de nouveau lié à toi. Les officiers ont été avisés et vont décider qui le garde." },
  "linkmove.tooLate": { en: "This can no longer be undone here (it was already undone, unlinked or decided by an officer). Ask an officer.", fr: "Ça ne peut plus être annulé ici (déjà annulé, délié ou décidé par un officier). Demande à un officier." },
  "linkmove.logMoved": { en: "🔁 {name} moved from <@{from}> to <@{to}>: stronger proof ({proof} over {other}). History kept; both were told and can undo.", fr: "🔁 {name} transféré de <@{from}> à <@{to}> : preuve plus forte ({proof} contre {other}). Historique conservé; les deux ont été avisés et peuvent annuler." },
  "linkmove.logQueued": { en: "⚖️ {name} is linked to <@{from}> and <@{to}> claims it with the same proof ({proof}). Nothing changed: decide with `/officer character move`.", fr: "⚖️ {name} est lié à <@{from}> et <@{to}> le réclame avec la même preuve ({proof}). Rien n'a changé : tranche avec `/officer character move`." },
  "linkmove.logUndone": { en: "↩️ <@{to}> said {name} is not theirs: it went back to <@{from}>.", fr: "↩️ <@{to}> a dit que {name} n'est pas à lui : il est retourné à <@{from}>." },
  "linkmove.logContested": { en: "⚖️ <@{from}> took {name} back after it moved to <@{to}> on stronger proof. It stays with <@{from}> until an officer decides with `/officer character move`.", fr: "⚖️ <@{from}> a repris {name} après son transfert à <@{to}> sur une preuve plus forte. Il reste à <@{from}> jusqu'à ce qu'un officier tranche avec `/officer character move`." },
  "linked.none": {
    en: "You have no linked characters yet. Open the Guilded companion, or use `/character link` on the server.",
    fr: "Tu n'as pas encore de personnage lié. Ouvre le compagnon Guilded, ou utilise `/character link` sur le serveur."
  },
  // 8.5 batch 3 (#13/#14): the guild-invite channel (invite-channel.ts).
  "invite.hint": {
    en: "I could not read a full character name. Write it as **First Last** (WoW Forever names have both), for example `Lebowski Holyroller`. This message disappears in a moment.",
    fr: "Je n'ai pas pu lire un nom de personnage complet. Écris-le comme **Prénom Nom** (les noms de WoW Forever ont les deux), par exemple `Lebowski Holyroller`. Ce message disparaît dans un instant."
  },
  "invite.dm": {
    en: "Welcome to **{server}**! To join the guild and link your character:\n1. Type your **full character name** (first and last), for example `Lebowski Holyroller`, in <#{channel}>, or just reply to this message with it.\n2. That's all: an officer invites you in game if needed, a ✅ appears on your name in the channel, and the character is linked to you.",
    fr: "Bienvenue sur **{server}** ! Pour rejoindre la guilde et lier ton personnage :\n1. Écris le **nom complet de ton personnage** (prénom et nom), par exemple `Lebowski Holyroller`, dans <#{channel}>, ou réponds simplement à ce message avec ce nom.\n2. C'est tout : un officier t'invite en jeu au besoin, un ✅ apparaît sur ton nom dans le salon, et le personnage est lié à toi."
  },
  "invite.button": { en: "Request a guild invite", fr: "Demander une invitation de guilde" },
  "invite.modalTitle": { en: "Guild invite", fr: "Invitation de guilde" },
  "invite.modalLabel": { en: "Full character name (First Last)", fr: "Nom complet du personnage (Prénom Nom)" },
  "invite.invalid": {
    en: "That does not look like a full character name. Write it as **First Last**, for example `Lebowski Holyroller`.",
    fr: "Ça ne ressemble pas à un nom de personnage complet. Écris-le comme **Prénom Nom**, par exemple `Lebowski Holyroller`."
  },
  "invite.confirmed": {
    en: "✅ Your request is in <#{channel}>. An officer will invite you in game, and a ✅ will appear on it when it is done.",
    fr: "✅ Ta demande est dans <#{channel}>. Un officier t'invitera en jeu, et un ✅ apparaîtra dessus quand ce sera fait."
  },
  "invite.duplicate": { en: "You already asked for this character, so nothing was added. An officer will get to it.", fr: "Tu as déjà demandé pour ce personnage, rien n'a été ajouté. Un officier s'en occupera." },
  "invite.stillWant": {
    en: "Still want to join **{server}**? You asked for a guild invite for **{name}** and we have not seen the character join yet. If we hear nothing in {days} days, the request is closed (you can ask again any time).",
    fr: "Tu veux toujours rejoindre **{server}** ? Tu as demandé une invitation de guilde pour **{name}** et on n'a pas encore vu le personnage la rejoindre. Sans nouvelles dans {days} jours, la demande sera fermée (tu peux en refaire une quand tu veux)."
  },
  "invite.keepButton": { en: "Yes, keep me on the list", fr: "Oui, garde-moi sur la liste" },
  "invite.dropButton": { en: "No, cancel", fr: "Non, annuler" },
  "invite.kept": { en: "✅ Thanks, you stay on the list. An officer will try again.", fr: "✅ Merci, tu restes sur la liste. Un officier va réessayer." },
  "invite.dropped": { en: "Done, your request is cancelled. Ask again whenever you like.", fr: "C'est fait, ta demande est annulée. Redemande quand tu veux." },
  "invite.alreadyClosed": { en: "This request is already closed or handled.", fr: "Cette demande est déjà fermée ou traitée." },
  "invite.notYours": { en: "This question is for the member who asked.", fr: "Cette question s'adresse au membre qui a fait la demande." },
  "invite.confirmName": { en: "I'll invite **{name}**, is that right?", fr: "J'invite **{name}**, c'est bien ça ?" },
  "invite.yesButton": { en: "Yes", fr: "Oui" },
  "invite.fixButton": { en: "No, let me fix it", fr: "Non, je corrige" },
  "invite.fixPrompt": { en: "No problem. Type just your full character name, first and last, for example `Lebowski Holyroller`.", fr: "Pas de problème. Écris seulement le nom complet de ton personnage, prénom et nom, par exemple `Lebowski Holyroller`." },
  "invite.needLast": {
    en: "I found the first name **{first}**, but WoW Forever names have a last name too. Type your full character name, first and last.",
    fr: "J'ai trouvé le prénom **{first}**, mais les noms de WoW Forever ont aussi un nom de famille. Écris le nom complet de ton personnage, prénom et nom."
  },
  "invite.recorded": { en: "✅ Got it, **{name}** is on the list. An officer will invite you in game.", fr: "✅ C'est noté, **{name}** est sur la liste. Un officier t'invitera en jeu." },
  // Owner, 18 Nov 2026: tell requesters they can find a member online themselves and whisper them.
  "invite.whoTip": {
    en: "Faster: in game, type `/who g-\"{guild}\"` to see who is online in **{guild}**, then whisper one of them, for example `/w First Last Can I have a guild invite?`",
    fr: "Plus rapide : en jeu, tape `/who g-\"{guild}\"` pour voir qui est en ligne dans **{guild}**, puis chuchote à l'un d'eux, par exemple `/w Prénom Nom Je peux avoir une invitation de guilde ?`"
  },
  "invite.questionExpired": { en: "That question timed out. Type your full character name again.", fr: "Cette question a expiré. Écris de nouveau le nom complet de ton personnage." },
  "invite.doneButton": { en: "✅ Invited / joined", fr: "✅ Invité / a joint la guilde" },
  // Already in another guild (owner, 20 Dec 2026; services/invite-in-guild.ts).
  "invite.inGuildDm": {
    en: "We tried to invite **{name}** to **{server}**, but the game says the character is already in a guild. Leave that guild in game, then press **I left my guild** and we will invite you. With no answer in {days} days, the request is closed (you can ask again any time).",
    fr: "On a essayé d'inviter **{name}** dans **{server}**, mais le jeu dit que le personnage est déjà dans une guilde. Quitte cette guilde en jeu, puis appuie sur **J'ai quitté ma guilde** et on t'invitera. Sans réponse dans {days} jours, la demande sera fermée (tu peux en refaire une quand tu veux)."
  },
  "invite.inGuildChannel": {
    en: "**{name}** is already in a guild. Leave it in game, then press **I left my guild** and we will invite you. With no answer in {days} days, the request is closed.",
    fr: "**{name}** est déjà dans une guilde. Quitte-la en jeu, puis appuie sur **J'ai quitté ma guilde** et on t'invitera. Sans réponse dans {days} jours, la demande sera fermée."
  },
  "invite.inGuildNote": { en: "**{name}** is in another guild. We asked them to leave it first.", fr: "**{name}** est dans une autre guilde. On lui a demandé de la quitter d'abord." },
  "invite.inGuildMark": { en: "in another guild", fr: "dans une autre guilde" },
  "invite.leftButton": { en: "I left my guild", fr: "J'ai quitté ma guilde" },
  "invite.requeued": { en: "✅ Thanks! **{name}** is back on the list. An officer will invite you in game.", fr: "✅ Merci ! **{name}** est de retour sur la liste. Un officier t'invitera en jeu." },
  "invite.dismissButton": { en: "Dismiss", fr: "Rejeter" },
  "invite.dismissed": { en: "The request for **{name}** is closed. Its messages go away shortly.", fr: "La demande pour **{name}** est fermée. Ses messages seront bientôt retirés." },
  "invite.dismissOfficers": { en: "Only officers can dismiss a request.", fr: "Seuls les officiers peuvent rejeter une demande." },
  "invite.doneOfficers": { en: "Only officers can mark an invite as done.", fr: "Seuls les officiers peuvent marquer une invitation comme faite." },
  "invite.unavailable": { en: "Guild invites are not open on this server right now. Ask an officer.", fr: "Les invitations de guilde ne sont pas ouvertes sur ce serveur pour le moment. Demande à un officier." },
  "verify.taken": {
    en: "**{name}** sent your Discord link code, but it is already linked to someone else on **{server}**. Ask an officer to move it to you.",
    fr: "**{name}** a envoyé ton code de lien Discord, mais il est déjà lié à quelqu'un d'autre sur **{server}**. Demande à un officier de te le transférer."
  },
  "pair.optionalTitle": { en: "Optional: sync with the Windows companion", fr: "Facultatif : synchroniser avec le compagnon Windows" },
  "pair.optional": {
    en: "Optional: the free Windows companion syncs your saved data. Press **Connect optional companion**, install it (Microsoft Store, or https://guildedwow.com/companion/), choose **Sign in with Discord**, then **Connect**. Your linked characters stay linked.",
    fr: "Facultatif : le compagnon Windows gratuit synchronise tes données. Appuie sur **Connecter le compagnon (facultatif)**, installe-le (Microsoft Store, ou https://guildedwow.com/companion/?lang=fr), choisis **Connexion avec Discord**, puis **Relier**. Tes personnages liés restent liés."
  },
  "pair.connectOptional": { en: "Connect optional companion", fr: "Connecter le compagnon (facultatif)" },
  "pair.addAlts": {
    en: "Your main is already linked. Alts link by themselves at the next sync, or with your companion's **Sync now** (every character that logged in on this PC). Nothing to do per alt.",
    fr: "Ton principal est déjà lié. Tes alts se lient tout seuls à la prochaine synchronisation, ou avec la **Sync now** de ton compagnon (chaque personnage connecté sur ce PC). Rien à faire par alt."
  },
  "pair.codeTitle": { en: "🔑 Code for companions older than 7.2", fr: "🔑 Code pour les compagnons plus anciens que 7.2" },
  "pair.code": {
    en: "```\n{code}\n```Only for a companion older than 7.2 that has a field for it (the current companion has nothing to paste: press **Sign in with Discord** in its window, or just update it). Expires {expires} · one use · keep it private. Your other companions stay connected.",
    fr: "```\n{code}\n```Seulement pour un compagnon plus ancien que 7.2 qui a un champ pour cela (le compagnon actuel n'a rien à coller : appuie sur **Se connecter avec Discord** dans sa fenêtre, ou mets-le simplement à jour). Expire {expires} · usage unique · garde-le privé. Tes autres compagnons restent reliés."
  },
  "pair.codeButton": { en: "Older companion? Get a code", fr: "Ancien compagnon ? Obtenir un code" },
  "pair.online": { en: "Get the Windows companion", fr: "Obtenir le compagnon Windows" },
  "pair.openOnline": { en: "Get the Windows companion with a button below (direct download, or the companion page with the Microsoft Store), then open it.", fr: "Obtiens le compagnon Windows avec un bouton ci-dessous (téléchargement direct, ou la page du compagnon avec le Microsoft Store), puis ouvre-le." },
  "pair.askLink": { en: "Ask an officer where to download your guild's companion.", fr: "Demande à un officier où télécharger le compagnon de ta guilde." },
  "pair.syncTitle": { en: "🔗 Link all your characters: 2 steps (Windows)", fr: "🔗 Lier tous tes personnages : 2 étapes (Windows)" },
  "pair.sync": {
    en: "1. {companion} Open it and press **Sign in with Discord**, then **Connect** on the page that opens. Nothing to type; it finds your WoW folder by itself.\n2. In WoW, log in and type `/reload` once. The app shows a green **✓** when you are linked: your main and every alt that logged in on this PC link at once.",
    fr: "1. {companion} Ouvre-le et appuie sur **Sign in with Discord**, puis **Relier** sur la page qui s'ouvre. Rien à taper; il trouve tout seul ton dossier WoW.\n2. Dans WoW, connecte-toi et tape `/reload` une fois. L'application affiche un **✓** vert quand tu es lié : ton principal et chaque alt connecté sur ce PC se lient d'un coup."
  },
  "pair.checkTitle": { en: "Check the result", fr: "Vérifier le résultat" },
  "pair.check": {
    en: "After a sync, `/character list` shows your main and alts.",
    fr: "Après une synchro, `/character list` montre ton principal et tes alts."
  },
  "character.created": { en: "Linked", fr: "Lié" },
  "character.updated": { en: "Updated", fr: "Mis à jour" },
  "character.mainKind": { en: "your main", fr: "ton principal" },
  "character.altKind": { en: "an alt", fr: "un alt" },
  "character.linkResult": { en: "✅ {action} **{name}** as {kind}.", fr: "✅ {action} **{name}** comme {kind}." },
  "character.mainNext": {
    en: "Check `/character list`. To add an alt, repeat `/guilded character` → `/character link` on that alt and leave **main** unset. The companion is optional.",
    fr: "Vérifie `/character list`. Pour ajouter un alt, répète `/guilded character` → `/character link` sur l'alt et laisse **main** vide. Le compagnon est facultatif."
  },
  "character.altNext": {
    en: "Your existing main stays the same. Check `/character list`. No companion is required for this link.",
    fr: "Ton principal existant reste le même. Vérifie `/character list`. Aucun compagnon n'est requis pour ce lien."
  },
  "gamerem.dm": {
    en: "Hi! You are in **{guild}** but have not picked a game yet. Pick yours to open its channels. It takes a few seconds.",
    fr: "Salut ! Tu es dans **{guild}**, mais tu n'as pas encore choisi de jeu. Choisis le tien pour ouvrir ses salons. Ça prend quelques secondes."
  },
  "gamerem.dm.again": {
    en: "Hi again! You still have no game picked in **{guild}**. Pick yours to open its channels, or press Stop reminders and we will not write again.",
    fr: "Re-salut ! Tu n'as toujours pas choisi de jeu dans **{guild}**. Choisis le tien pour ouvrir ses salons, ou appuie sur Arrêter les rappels et on ne t'écrira plus."
  },
  "gamerem.button.channel": { en: "Open the server", fr: "Ouvrir le serveur" },
  "linkrem.dm": { en: "You picked **World of Warcraft** in **{guild}**, but no character is linked to you yet. Reply here with your full character name (first and last, for example `Lebowski Holyroller`) and I'll link it.", fr: "Tu as choisi **World of Warcraft** sur **{guild}**, mais aucun personnage n'est encore lié à toi. Réponds ici avec le nom complet de ton personnage (prénom et nom, par exemple `Lebowski Holyroller`) et je le lie." },
  "linkrem.dm.channel": { en: "You can also type it in {channel}.", fr: "Tu peux aussi l'écrire dans {channel}." },
  // Owner, 15 December 2026: the companion's direct download link in the welcome, the link reminder and every guide.
  "companion.download": {
    en: "💻 **Windows companion (optional):** [direct download](<{url}>) · [Microsoft Store](<{store}>). It links your WoW characters by itself.",
    fr: "💻 **Compagnon Windows (facultatif) :** [téléchargement direct](<{url}>) · [Microsoft Store](<{store}>). Il lie tout seul tes personnages WoW."
  },
  // Owner, 16 December 2026: the welcome points World of Warcraft players to the addon download.
  "addon.download": {
    en: "🧩 **Guilded addon (for WoW):** if you play World of Warcraft, download it on [CurseForge](<{url}>). It brings the guild's tools into the game. New here? [Step-by-step guide](<https://guildedwow.com/guide/start/>).",
    fr: "🧩 **Addon Guilded (pour WoW) :** si tu joues à World of Warcraft, télécharge-le sur [CurseForge](<{url}>). Il apporte les outils de la guilde en jeu. Nouveau ? [Guide pas à pas](<https://guildedwow.com/guide/start/?lang=fr>)."
  },
  "companion.directButton": { en: "Direct download (Windows)", fr: "Téléchargement direct (Windows)" },
  "linkrem.button.channel": { en: "Open the invite channel", fr: "Ouvrir le salon d'invitation" },
  "linkrem.auto.on": { en: "Character link reminder **on**: a member with the World of Warcraft role and no linked character gets one private message three days after joining. Never more.", fr: "Rappel de liaison **activé** : un membre avec le rôle World of Warcraft et aucun personnage lié reçoit un seul message privé trois jours après son arrivée. Jamais plus." },
  "linkrem.auto.onNoDm": { en: "Character link reminder **on**, but nothing is sent while the welcome is set to post in the channel. Pick DM or both in `/setup` step 5 to send it.", fr: "Rappel de liaison **activé**, mais rien n'est envoyé tant que l'accueil est publié dans le salon. Choisis MP ou les deux à l'étape 5 de `/setup` pour l'envoyer." },
  "linkrem.auto.off": { en: "Character link reminder **off**.", fr: "Rappel de liaison **désactivé**." },
  "gamerem.button.stop": { en: "Stop reminders", fr: "Arrêter les rappels" },
  "gamerem.stopped": { en: "Done: no more reminders from this server. You can still pick your games any time.", fr: "C'est fait : plus aucun rappel de ce serveur. Tu peux toujours choisir tes jeux en tout temps." },
  "gamerem.title": { en: "**Members with no game yet:** {count} (page {page}/{pages})", fr: "**Membres sans jeu choisi :** {count} (page {page}/{pages})" },
  "gamerem.empty": { en: "Everyone has picked a game. 🎉", fr: "Tout le monde a choisi un jeu. 🎉" },
  "gamerem.notConfigured": { en: "This server has no game roles yet: pick them in `/setup start` (games step).", fr: "Ce serveur n'a pas encore de rôles de jeu : choisis-les dans `/setup start` (étape des jeux)." },
  "gamerem.unreadable": { en: "I could not read the member list right now. Try again in a minute.", fr: "Je n'ai pas pu lire la liste des membres. Réessaie dans une minute." },
  "gamerem.rules": { en: "rules", fr: "règles" },
  "gamerem.joined": { en: "joined {when}", fr: "arrivé {when}" },
  "gamerem.joinedUnknown": { en: "join date unknown", fr: "date d'arrivée inconnue" },
  "gamerem.state.none": { en: "no reminder", fr: "aucun rappel" },
  "gamerem.state.queued": { en: "reminder queued", fr: "rappel en attente" },
  "gamerem.state.sent": { en: "reminder sent ×{n} (last {when})", fr: "rappel envoyé ×{n} (dernier {when})" },
  "gamerem.state.closed": { en: "DMs closed", fr: "MP fermés" },
  "gamerem.state.stopped": { en: "stopped reminders", fr: "a arrêté les rappels" },
  "gamerem.button.these": { en: "Remind this page", fr: "Rappeler cette page" },
  "gamerem.button.all": { en: "Remind all ({count})", fr: "Rappeler tous ({count})" },
  "gamerem.button.confirm": { en: "Yes, remind {count}", fr: "Oui, rappeler {count}" },
  "gamerem.button.cancel": { en: "Cancel", fr: "Annuler" },
  "gamerem.confirm": { en: "Send a private reminder to up to {count} members? Those who stopped reminders, closed their DMs or were reminded in the last 24 hours are skipped.", fr: "Envoyer un rappel privé à {count} membres au plus? Ceux qui ont arrêté les rappels, fermé leurs MP ou reçu un rappel dans les dernières 24 h sont ignorés." },
  "gamerem.result.queued": { en: "Reminders queued: {count} (sent a few at a time).", fr: "Rappels en file : {count} (envoyés quelques-uns à la fois)." },
  "gamerem.result.stopped": { en: "Skipped, asked to stop: {count}.", fr: "Ignorés, ont demandé d'arrêter : {count}." },
  "gamerem.result.closed": { en: "Skipped, DMs closed: {count}.", fr: "Ignorés, MP fermés : {count}." },
  "gamerem.result.capped": { en: "Skipped, already reminded {max} times: {count}.", fr: "Ignorés, déjà rappelés {max} fois : {count}." },
  "gamerem.cooldown": { en: "\"Remind all\" was already used this week. You can use it again {when}. You can still remind a page or one member.", fr: "« Rappeler tous » a déjà été utilisé cette semaine. Tu pourras le refaire {when}. Tu peux encore rappeler une page ou un membre." },
  "gamerem.result.recent": { en: "Skipped, reminded in the last 24 hours: {count}.", fr: "Ignorés, rappelés depuis moins de 24 h : {count}." },
  "gamerem.result.gone": { en: "Skipped, already picked a game, left or a bot: {count}.", fr: "Ignorés, jeu déjà choisi, parti ou robot : {count}." },
  "gamerem.auto.on": { en: "Automatic reminder **on**: a member with no game gets one private message a day after joining, and one more a week later at most. Never more.", fr: "Rappel automatique **activé** : un membre sans jeu reçoit un message privé un jour après son arrivée, puis un seul autre une semaine plus tard au plus. Jamais plus." },
  "gamerem.auto.off": { en: "Automatic reminder **off**. Officers can still send reminders from `/officer reports games`.", fr: "Rappel automatique **désactivé**. Les officiers peuvent toujours envoyer des rappels depuis `/officer reports games`." },
  "onboard.nudge": {
    en: "Hi! You joined **{guild}** yesterday and a step or two is still open. This is the only reminder you will get.",
    fr: "Salut ! Tu as rejoint **{guild}** hier et il te reste une étape ou deux. C'est le seul rappel que tu recevras."
  },

  // Getting started guide
  "guide.title": { en: "⚜️ Getting started with Guilded", fr: "⚜️ Bien commencer avec Guilded" },
  // The automatic answer to "how do I install the addon/companion?" (answers.ts installationAnswer); the companion line follows it.
  // Rewritten 17 December 2026: no pairing codes, folder picking or guild/edition choice any more (the companion finds them).
  "guide.installShort": {
    en: "**Install Guilded**\n1. **Addon:** get it on [CurseForge](<https://www.curseforge.com/wow/addons/guilded>) or let the Windows companion install it. By hand: close WoW, extract it so you have `_forever_\\Interface\\AddOns\\Guilded\\Guilded.toc`, start WoW and type `/guilded`.\n2. **Companion (Windows, optional):** open it once. It finds WoW, installs and updates the addon and picks this server by itself. In game type `/reload`: your characters and runs sync.\n3. **Link your character:** press **Sign in with Discord** in the companion, or send me your character's full name (First Last) in a private message. `/character link` shows every way.\nStep by step: <https://guildedwow.com/guide/start/>",
    fr: "**Installer Guilded**\n1. **Addon :** prends-le sur [CurseForge](<https://www.curseforge.com/wow/addons/guilded>) ou laisse le compagnon Windows l'installer. À la main : ferme WoW, décompresse-le pour avoir `_forever_\\Interface\\AddOns\\Guilded\\Guilded.toc`, lance WoW et tape `/guilded`.\n2. **Compagnon (Windows, facultatif) :** ouvre-le une fois. Il trouve WoW, installe et met à jour l'addon et choisit ce serveur tout seul. En jeu, tape `/reload` : tes personnages et tes donjons se synchronisent.\n3. **Lie ton personnage :** appuie sur **Se connecter avec Discord** dans le compagnon, ou envoie-moi le nom complet de ton personnage (Prénom Nom) en message privé. `/character link` montre toutes les façons.\nPas à pas : <https://guildedwow.com/guide/start/?lang=fr>"
  },
  "guide.body": {
    en: "**Guilded** links your WoW Forever guild to Discord.\n\n**Start**\n1. Install the addon, and on Windows the companion app (buttons below).\n2. Link your character: type its full name (First Last) in the guild-invite channel, or send it to the bot in a private message.\n\n**Discord**\n`/help` all commands · `/character link` link a character · `/character profile` your profile · `/raid status` a raid · `/dungeon leaderboard` dungeon times · `/craft request` ask for a craft · `/report bug` report a problem\n\n**In game**\nMinimap coin or `/guilded menu` tools window · `/guilded help` commands · `/guilded inspect` gear check · `/guilded standings` EPGP · `/guilded score` dungeon score · `/guilded diag` for a bug report",
    fr: "**Guilded** relie ta guilde WoW Forever à Discord.\n\n**Commencer**\n1. Installe l'addon, et sur Windows l'application compagnon (boutons ci-dessous).\n2. Lie ton perso : écris son nom complet (Prénom Nom) dans le salon d'invitation de guilde, ou envoie-le au bot en MP.\n\n**Discord**\n`/help` toutes les commandes · `/character link` lier un perso · `/character profile` ton profil · `/raid status` un raid · `/dungeon leaderboard` temps des donjons · `/craft request` demander un craft · `/report bug` signaler un problème\n\n**En jeu**\nPièce sur la minicarte ou `/guilded menu` fenêtre des outils · `/guilded help` commandes · `/guilded inspect` vérif. d'équipement · `/guilded standings` EPGP · `/guilded score` score de donjon · `/guilded diag` pour un rapport de bug"
  },


  // Help
  "help.title": { en: "⚜️ Guilded — commands", fr: "⚜️ Guilded — commandes" },
  "help.everyone": { en: "Everyone", fr: "Tout le monde" },
  "help.raidLeaders": { en: "Raid Leaders", fr: "Chefs de raid" },
  "help.epgpOfficers": { en: "EPGP Officers", fr: "Officiers EPGP" },
  "help.officers": { en: "Officers", fr: "Officiers" },
  "help.support": { en: "Guilded is free. A coffee helps pay for the bot's hosting and new features: [ko-fi.com/wowguilded](https://ko-fi.com/wowguilded)", fr: "Guilded est gratuit. Un café aide à payer l'hébergement du bot et les nouveautés : [ko-fi.com/wowguilded](https://ko-fi.com/wowguilded)" },
  "help.footer": { en: "In game: click the gold coin on the minimap, or type /guilded help. Get the addon: curseforge.com/wow/addons/guilded", fr: "En jeu : clique la pièce d'or près de la minicarte, ou tape /guilded help. Obtiens l'addon : curseforge.com/wow/addons/guilded" },

  // Dungeon challenge
  "dungeon.board.week": { en: "🏰 Dungeon points — this week", fr: "🏰 Points de donjon — cette semaine" },
  "dungeon.board.season": { en: "🏰 Dungeon points — {season}", fr: "🏰 Points de donjon — {season}" },
  "dungeon.board.all": { en: "🏰 Dungeon points — all time", fr: "🏰 Points de donjon — depuis le début" },
  "dungeon.board.dungeon": { en: "Only {dungeon}", fr: "Seulement {dungeon}" },
  "dungeon.board.empty": { en: "No points yet. Run a dungeon with the addon installed, then an officer imports it.", fr: "Aucun point pour l'instant. Fais un donjon avec l'addon installé, puis un officier l'importe." },
  "dungeon.records.title": { en: "⏱️ Guild records", fr: "⏱️ Records de la guilde" },
  "dungeon.records.one": { en: "⏱️ Fastest {dungeon} clears", fr: "⏱️ {dungeon} les plus rapides" },
  "dungeon.records.empty": { en: "No completed runs yet.", fr: "Aucun donjon terminé pour l'instant." },
  "dungeon.player.title": { en: "🏰 {name} — dungeons", fr: "🏰 {name} — donjons" },
  "dungeon.player.points": { en: "Community points", fr: "Points de communauté" },
  "dungeon.player.pointsValue": { en: "This week: {week} from dungeons · Season: {total} ({season} from dungeons)", fr: "Cette semaine : {week} de donjons · Saison : {total} ({season} de donjons)" },
  "dungeon.player.pointsWeekOnly": { en: "This week: {week} community point(s) from dungeons. Full ranking: /community leaderboard", fr: "Cette semaine : {week} point(s) de communauté de donjons. Classement complet : /community leaderboard" },
  "dungeon.player.runs": { en: "Runs", fr: "Donjons" },
  "dungeon.player.runsValue": { en: "{count} completed, {deathless} without dying", fr: "{count} terminés, {deathless} sans mourir" },
  "dungeon.player.bests": { en: "Best times", fr: "Meilleurs temps" },
  "dungeon.player.recent": { en: "Recent runs", fr: "Donjons récents" },
  "dungeon.player.none": { en: "{name} has no dungeon runs yet.", fr: "{name} n'a aucun donjon pour l'instant." },
  "dungeon.history.title": { en: "📜 Recent dungeon runs", fr: "📜 Donjons récents" },
  "dungeon.history.empty": { en: "No runs recorded yet.", fr: "Aucun donjon enregistré pour l'instant." },
  "dungeon.state.COMPLETED": { en: "completed", fr: "terminé" },
  "dungeon.state.ABANDONED": { en: "abandoned", fr: "abandonné" },
  "dungeon.state.INVALID": { en: "invalid", fr: "invalide" },
  "dungeon.notCounted": { en: "not counted", fr: "non compté" },
  "dungeon.deaths": { en: "{count} death(s)", fr: "{count} mort(s)" },
  "dungeon.season.title": { en: "🏆 {season}", fr: "🏆 {season}" },
  "dungeon.season.since": { en: "Started {date}. {runs} completed run(s) so far.", fr: "Commencée le {date}. {runs} donjon(s) terminé(s) jusqu'ici." },
  "dungeon.season.none": { en: "No season has started yet. It starts by itself with the first imported run.", fr: "Aucune saison n'a commencé. Elle démarre toute seule avec le premier donjon importé." },
  "dungeon.season.top": { en: "Top players", fr: "Meilleurs joueurs" },
  "dungeon.post.title": { en: "🏰 Dungeon runs", fr: "🏰 Donjons terminés" },
  "dungeon.post.flawless": { en: "no deaths", fr: "aucune mort" },
  "dungeon.post.more": { en: "…and {count} more", fr: "…et {count} de plus" },
  "dungeon.post.records": { en: "Records", fr: "Records" },
  "dungeon.post.achievements": { en: "🎖️ Achievements", fr: "🎖️ Hauts faits" },
  "dungeon.player.achievements": { en: "Achievements", fr: "Hauts faits" },
  "dungeon.post.footer": { en: "/dungeon leaderboard · /dungeon records", fr: "/dungeon leaderboard · /dungeon records" }
} satisfies Record<string, Record<Lang, string>>;

export type StringKey = keyof typeof STRINGS;

export function t(lang: Lang, key: StringKey, vars: Record<string, string | number> = {}): string {
  const raw = STRINGS[key][lang] ?? STRINGS[key].en;
  const template = lang === "fr" ? frenchTypography(raw) : raw;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

// English-first text for screens with many long sentences (the /setup guide and similar):
// the English wording stays in the code, and French is looked up by that exact English text
// in i18n-fr.ts. Text without a French entry is shown in English. {name} placeholders work as in t().
export function tx(lang: Lang, english: string, vars: Record<string, string | number> = {}): string {
  const translated = lang === "fr" ? FR_TEXT[english] : undefined;
  const template = translated !== undefined ? frenchTypography(translated) : english;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}
