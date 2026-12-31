import { activityGameChoices } from "../services/community-rules.js";
import { editionChoices } from "./wow.js";
import { guildWhere } from "../services/guild-scope.js";
import { WITH_DETACHED } from "../services/character-move.js";
import type { AutocompleteInteraction, GuildMember } from "discord.js";
import { currentEdition } from "../services/edition-context.js";
import { addonName } from "../services/addon-name.js";
import { characterName } from "../services/character-display.js";
import { prisma } from "../database.js";
import { hasPermission } from "../permissions.js";
import {
  applicationChoices, auctionChoices, bankChoices, coreChoices, craftChoices, epgpEntryChoices, importChoices,
  raidChoices, raidStatusesFor, type Choice
} from "../services/autocomplete.js";
import {
  attunementSuggestions, availabilitySuggestions, durationSuggestions, itemSuggestions, ownCharacterChoices, raceSuggestions,
  raidTitleSuggestions, reasonSuggestions, specSuggestions, tagSuggestions, timeSuggestions
} from "../services/option-suggestions.js";
import { dungeonChoices } from "../services/dungeon-stats.js";
import { Prisma } from "../generated/prisma/client.js";
import { validBracketedRules } from "../services/dungeon-november-rules.js";
import { recipeNameSuggestions } from "../services/recipes.js";
import { createCraftOfferService, offerChoices } from "../services/craft-offers.js";
import { createPoeMappingService } from "../services/poe-mapping.js";
import { runChoices } from "../services/dungeon-admin.js";
import { routeChoices } from "../services/dungeon-bracket-season.js";
import { guildService } from "./context.js";
import { faqChoices } from "./faq.js";
import { commands } from "./index.js";
import { resolveCommand } from "./router.js";
import { communityChoices } from "../services/community-choices.js";
import { worldBuffDropChoices } from "./world-buffs.js";
import { dniChoices } from "./do-not-invite.js";
import { raidPresetChoices } from "../services/raid-presets.js";
import { bossListChoices, raidBosses } from "../services/group-form.js";
import { listTemplates } from "../services/raid-templates.js";
import { allianceLootChoices, alliancePlayerChoices } from "../services/raid-alliance.js";
import { reserveItemSuggestions } from "../services/reserve-requests.js";
import { bankDonorOptionChoices, bankItemChoices } from "./bank.js";
import { goldCandleChoices } from "./goldcandle.js";
import { enemyChoices } from "../services/enemy-list.js";

// Routes every autocomplete request (see setAutocomplete(true) on ID
// options) to the right list. Must answer within 3 seconds, so any error
// just returns an empty list rather than failing the interaction.
export async function handleAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
  let choices: Choice[] = [];
  let numeric: { name: string; value: number }[] | null = null;
  try {
    if (!interaction.guildId || !interaction.guild) return;
    // Autocomplete fires on every keystroke: read the guild and member first and write only when one is missing (ensureGuild and
    // ensureMember upsert, and ensureMember used to overwrite a nickname-derived displayName with the Discord username each time).
    const guild = await prisma.guild.findUnique({ where: guildWhere(interaction.guildId) }) ?? await guildService.ensureGuild(interaction.guildId, interaction.guild.name);
    const settings = await guildService.getSettings(guild.id);
    const focused = interaction.options.getFocused(true);
    const query = String(focused.value ?? "");
    const { legacy: command, sub: legacySub } = resolveCommand(commands, interaction);
    const subcommand = legacySub;
    const member = await prisma.member.findUnique({ where: { guildId_discordUserId: { guildId: guild.id, discordUserId: interaction.user.id } } })
      ?? await guildService.ensureMember(guild.id, interaction.user.id, interaction.user.username);
    const timeZone = settings?.timezone ?? "America/Toronto";
    const language = settings?.language ?? "en";

    if (command === "wow" && focused.name === "edition") {
      choices = editionChoices(query);
    } else if (command === "goldcandle") {
      choices = await goldCandleChoices(interaction.user.id, focused.name, query, language === "fr" ? "fr" : "en");
    } else if (["community", "lottery", "gaming", "challenge", "participation"].includes(command) && (focused.name === "season" || focused.name === "id" && command !== "participation")) {
      choices = await communityChoices(prisma, interaction.guild, guild.id, interaction.user.id, command, subcommand, focused.name, query, language === "fr" ? "fr" : "en");
    } else if ((command === "gaming" || command === "challenge") && focused.name === "game") {
      choices = activityGameChoices(query, language === "fr" ? "fr" : "en");
    } else if (command === "poe" && focused.name === "league") {
      choices = await createPoeMappingService(prisma).leagueChoices(guild.id, query);
    } else if (command === "dungeon" && focused.name === "season") {
      const seasons = await prisma.dungeonSeason.findMany({ where: { guildId: guild.id, name: { contains: query, mode: "insensitive" } }, orderBy: { startsAt: "desc" }, take: 25 });
      choices = seasons.map((season) => ({ name: `${season.name} (${season.status === "ACTIVE" ? "current" : "past"})`.slice(0, 100), value: season.id }));
    } else if (command === "dungeon" && focused.name === "bracket") {
      const seasonId = interaction.options.getString("season");
      const season = await prisma.dungeonSeason.findFirst({ where: { guildId: guild.id, ...(seasonId ? { id: seasonId } : { status: "ACTIVE" }) }, orderBy: { startsAt: "desc" } });
      choices = validBracketedRules(season?.ratingRules) ? season.ratingRules.brackets.filter(b => b.key.includes(query.toLowerCase()))
        .map(b => ({ name: b.min === b.max ? `${language === "fr" ? "Niveau" : "Level"} ${b.min}` : `${language === "fr" ? "Niveaux" : "Levels"} ${b.min}-${b.max}`, value: b.key })) : [];
    } else if (command === "raid" && focused.name === "season") {
      const seasons = await prisma.raidSeason.findMany({ where: { guildId: guild.id, name: { contains: query, mode: "insensitive" } }, orderBy: { startsAt: "desc" }, take: 25 });
      choices = seasons.map((season) => ({ name: `${season.name} (${season.endsAt ? "past" : "current"})`.slice(0, 100), value: season.id }));
    } else if (command === "raidtemplate") {
      // Raid Leaders only (the command checks again); a member who was shown it sees no list.
      if (interaction.member && hasPermission(interaction.member as GuildMember, "raidLeader")) {
        if (focused.name === "name") choices = (await listTemplates(prisma, guild.id)).filter((row) => row.nameKey.includes(query.toLowerCase()))
          .map((row) => ({ name: `${row.name} · ${row.title}`.slice(0, 100), value: row.name }));
        else if (focused.name === "time") choices = timeSuggestions(query, timeZone, language, new Date(), true);
        else if (focused.name === "preset") choices = raidPresetChoices(query);
        else if (focused.name === "core") choices = await coreChoices(prisma, guild.id, query);
        else if (focused.name === "raid") choices = await raidChoices(prisma, { guildId: guild.id, query, statuses: ["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"], timeZone, language });
      }
    } else if (command === "raidalliance") {
      // Alliance raids (10.1): the guild's own raids, who signed up from every guild, and the ledger's entries.
      if (focused.name === "raid") choices = await raidChoices(prisma, { guildId: guild.id, query, statuses: subcommand === "share" ? ["PLANNED"] : ["PLANNED", "ACTIVE", "COMPLETED"], viewerId: raidViewerId(interaction, member.id), timeZone, language });
      else if (focused.name === "player") choices = await alliancePlayerChoices(prisma, guild.id, interaction.options.getString("raid"), query);
      else if (focused.name === "entry") choices = await allianceLootChoices(prisma, guild.id, query);
    } else if (command === "poll" && focused.name === "poll") {
      // Officers pick from the open polls instead of typing an id.
      const polls = interaction.member && hasPermission(interaction.member as GuildMember, "officer")
        ? await prisma.poll.findMany({ where: { guildId: guild.id, closed: false, question: { contains: query, mode: "insensitive" } }, orderBy: { createdAt: "desc" }, take: 25 })
        : [];
      choices = polls.map(poll => ({ name: `${poll.question} (${poll.options.length})`.slice(0, 100), value: poll.id }));
    } else if (command === "faq" && focused.name === "entry") {
      choices = await faqChoices(guild.id, query);
    } else if (focused.name === "race") {
      choices = raceSuggestions(query);
    } else if (focused.name === "spec") {
      choices = specSuggestions(interaction.options.getString("class"), query, currentEdition());
    } else if (focused.name === "availability") {
      choices = availabilitySuggestions(query);
    } else if (focused.name === "character" && command === "apply") {
      const characters = await prisma.character.findMany({ where: { memberId: member.id, name: { contains: query, mode: "insensitive" } }, orderBy: { name: "asc" }, take: 25 });
      choices = characters.map(character => ({ name: `${characterName(character)} — ${character.realm}`.slice(0, 100), value: settings?.characterSignups ? character.id : addonName(character.name, character.realm) }));
    } else if (command === "loot" && focused.name === "item" && (subcommand === "reserve" || subcommand === "unreserve")) {
      choices = (await reserveItemSuggestions(prisma, guild.id, query, member.id, subcommand === "unreserve"))
        .map((name) => ({ name: name.slice(0, 100), value: name.slice(0, 100) }));
    } else if (focused.name === "character" && ["profession", "attunement", "wishlist", "loot"].includes(command)) {
      choices = await ownCharacterChoices(prisma, member.id, query);
    } else if (command === "core" && focused.name === "character") {
      // The characters of the player picked in the same command (or your own).
      const userId = interaction.options.get("player")?.value;
      const player = typeof userId === "string" && userId !== interaction.user.id
        ? await prisma.member.findFirst({ where: { guildId: guild.id, discordUserId: userId }, select: { id: true } })
        : member;
      choices = player ? await ownCharacterChoices(prisma, player.id, query, settings?.characterSignups ?? false) : [];
    } else if (command === "attunement" && focused.name === "name") {
      choices = await attunementSuggestions(prisma, guild.id, query);
    } else if ((command === "wishlist" || command === "loot") && focused.name === "item") {
      choices = await itemSuggestions(prisma, guild.id, query);
    } else if (command === "tag" && focused.name === "name") {
      choices = await tagSuggestions(prisma, guild.id, query);
    } else if (command === "raid" && subcommand === "boss" && focused.name === "name") {
      // The picked raid's bosses, the ones still to kill first. A new name can be typed.
      const raidId = interaction.options.getString("raid");
      const bosses = raidId
        ? await prisma.raidBoss.findMany({ where: { raidId, raid: { guildId: guild.id }, name: { contains: query.trim(), mode: "insensitive" } }, orderBy: { sortOrder: "asc" }, take: 40 })
        : [];
      choices = [...bosses].sort((a, b) => Number(a.status === "KILLED") - Number(b.status === "KILLED")).slice(0, 25)
        .map((boss) => ({ name: `${boss.status === "KILLED" ? "✔ " : ""}${boss.name}`.slice(0, 100), value: boss.name.slice(0, 100) }));
    } else if (command === "raid" && subcommand === "create" && focused.name === "bosses") {
      // The raid's bosses from the picked preset or the title, added one at a time after the ones already typed.
      choices = bossListChoices(raidBosses(interaction.options.getString("preset"), interaction.options.getString("title")), query, language === "fr" ? "fr" : "en");
    } else if (command === "raid" && focused.name === "title") {
      choices = await raidTitleSuggestions(prisma, guild.id, query);
    } else if (command === "raid" && focused.name === "preset") {
      choices = raidPresetChoices(query);
    } else if ((command === "raid" || command === "worldbuff") && focused.name === "time") {
      choices = timeSuggestions(query, timeZone, language, new Date(), command === "raid");
    } else if (command === "bg" && focused.name === "player") {
      // /bg enemy: add offers suggestions, Most wanted and the gank log's attackers; remove offers the list (ROADMAP E4).
      const action = interaction.options.getString("action") ?? "suggest";
      choices = (await enemyChoices(prisma, guild.id, action, query)).map((name) => ({ name, value: name }));
    } else if (command === "bg" && focused.name === "session") {
      // Upcoming battleground sessions the member can see (one bounded query; private channels are skipped).
      const sessions = await prisma.activitySession.findMany({ where: {
        core: { guildId: guild.id, archived: false, battlegroundPlan: { not: Prisma.DbNull } },
        status: { in: ["PLANNED", "ACTIVE"] }, endsAt: { gt: new Date() }
      }, select: { id: true, scheduledAt: true, core: { select: { name: true, channelId: true } } }, orderBy: { scheduledAt: "asc" }, take: 50 });
      choices = sessions
        .filter((session) => interaction.guild!.channels.cache.get(session.core.channelId)?.permissionsFor(interaction.user.id)?.has("ViewChannel"))
        .map((session) => ({ name: `${session.core.name} · ${session.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} UTC`.slice(0, 100), value: session.id }))
        .filter((choice) => !query || choice.name.toLowerCase().includes(query.toLowerCase()) || choice.value.startsWith(query))
        .slice(0, 25);
    } else if (command === "dungeon" && focused.name === "character") {
      // The guild's linked characters (bounded; the name is what /dungeon player looks up).
      const rows = await prisma.character.findMany({ where: { member: { guildId: guild.id }, name: { contains: query.trim(), mode: "insensitive" } }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 25 });
      choices = rows.map((row) => ({ name: `${characterName(row)}${row.isMain ? " (main)" : ""}`.slice(0, 100), value: characterName(row).slice(0, 100) }));
    } else if (command === "dni" && focused.name === "entry") {
      // Officer-only data: never list it for anyone else.
      choices = interaction.member && hasPermission(interaction.member as GuildMember, "officer") ? await dniChoices(guild.id, query) : [];
    } else if (command === "worldbuff" && focused.name === "drop") {
      choices = await worldBuffDropChoices(guild.id, query, language === "fr" ? "fr" : "en");
    } else if (command === "epgp" && focused.name === "reason") {
      choices = reasonSuggestions(subcommand, query);
    } else if (command === "loot" && focused.name === "duration") {
      numeric = durationSuggestions(query);
    } else if (focused.name === "core") {
      // Only cores with their own point pool make sense for /epgp.
      choices = await coreChoices(prisma, guild.id, query, command === "epgp");
    } else if (focused.name === "raid") {
      choices = await raidChoices(prisma, {
        guildId: guild.id,
        query,
        statuses: command === "testraid" ? ["PLANNED", "ACTIVE"] : raidStatusesFor(command === "raid" ? subcommand : null),
        testOnly: command === "testraid",
        viewerId: raidViewerId(interaction, member.id),
        timeZone,
        language
      });
    } else if (focused.name === "auction") {
      choices = await auctionChoices(prisma, guild.id, query);
    } else if (command === "bank" && focused.name === "item") {
      choices = await bankItemChoices(guild.id, query, !!interaction.member && hasPermission(interaction.member as GuildMember, "officer"));
    } else if (command === "bank" && focused.name === "character") {
      choices = await bankDonorOptionChoices(guild.id, query, subcommand, !!interaction.member && hasPermission(interaction.member as GuildMember, "officer"));
    } else if (command === "bank" && focused.name === "id") {
      // Officers handling requests see everyone's; members see their own.
      const officer = subcommand === "handle" && !!interaction.member && hasPermission(interaction.member as GuildMember, "officer");
      choices = await bankChoices(prisma, guild.id, query, officer ? null : member.id);
    } else if (command === "craft" && focused.name === "item" && (subcommand === "who" || subcommand === "request")) {
      choices = await recipeNameSuggestions(prisma, guild.id, query);
    } else if (command === "craft" && focused.name === "item" && subcommand === "offer") {
      const own = await createCraftOfferService(prisma).ownRecipes(guild.id, member.id, query, 50);
      choices = [...new Map(own.map((r) => [r.itemName, { name: r.itemName.slice(0, 100), value: r.itemName.slice(0, 100) }])).values()].slice(0, 25);
    } else if (command === "craft" && focused.name === "id" && subcommand === "withdraw") {
      choices = await offerChoices(prisma, guild.id, query, member.id, !!interaction.member && hasPermission(interaction.member as GuildMember, "officer"));
    } else if (command === "craft" && focused.name === "id" && subcommand) {
      choices = await craftChoices(prisma, guild.id, query, subcommand, member.id);
    } else if (command === "epgp" && focused.name === "entry") {
      choices = await epgpEntryChoices(prisma, guild.id, query);
    } else if (command === "application" && focused.name === "id") {
      choices = await applicationChoices(prisma, guild.id, query);
    } else if (command === "dungeon-admin" && focused.name === "run") {
      choices = await runChoices(prisma, guild.id, query);
    } else if (command === "dungeon-admin" && focused.name === "route") {
      choices = await routeChoices(prisma, guild.id, query);
    } else if ((command === "dungeon" || command === "dungeon-admin") && focused.name === "dungeon") {
      choices = await dungeonChoices(prisma, guild.id, query);
    } else if (command === "character" && focused.name === "name" && (subcommand === "claim" || subcommand === "link")) {
      const rows = await prisma.unclaimedCharacter.findMany({ where: { guildId: guild.id, name: { contains: query, mode: "insensitive" } }, orderBy: { name: "asc" }, take: 25 });
      choices = rows.map((row) => ({ name: `${characterName(row)} — ${row.realm} - ${row.className}${row.level ? ` ${row.level}` : ""}`.slice(0, 100), value: currentEdition() === "forever" ? row.name : row.id }));
    } else if (command === "character" && focused.name === "name" && (subcommand === "unlink")) {
      const rows = await prisma.character.findMany({
        where: { member: { guildId: guild.id }, name: { contains: query, mode: "insensitive" } },
        include: { member: true }, orderBy: { name: "asc" }, take: 25
      });
      choices = rows.map((row) => ({ name: `${characterName(row)} — ${row.realm} - ${row.className}${row.isMain ? " (main)" : ""} · ${row.member.displayName}`.slice(0, 100), value: row.id }));
    } else if (command === "character" && focused.name === "name" && subcommand === "move") {
      // Linked characters and unlinked ones whose history is kept (character-move.ts).
      const rows = await prisma.character.findMany({
        where: { member: { guildId: guild.id }, name: { contains: query, mode: "insensitive" }, ...WITH_DETACHED },
        include: { member: true }, orderBy: { name: "asc" }, take: 25
      });
      choices = rows.map((row) => ({ name: `${characterName(row)} — ${row.className} · ${row.detachedAt ? "unlinked" : row.member.displayName}`.slice(0, 100), value: row.id }));
    } else if (command === "import-apply" && focused.name === "id") {
      choices = await importChoices(prisma, guild.id, query);
    }
  } catch (error) {
    console.warn(`Autocomplete failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  // Discord allows 25 choices, names and string values up to 100 characters; a violation would silently show no suggestions.
  await interaction.respond(numeric ? numeric.slice(0, 25).map(item => ({ ...item, name: item.name.slice(0, 100) })) : choices.slice(0, 25).map(item => ({ ...item, name: item.name.slice(0, 100), value: typeof item.value === "string" ? item.value.slice(0, 100) : item.value }))).catch(() => undefined);
}

/** Raid leaders and officers pick from every raid; a member is offered only the raids they may see. */
const raidViewerId = (interaction: AutocompleteInteraction, memberId: string): string | undefined =>
  interaction.member && hasPermission(interaction.member as GuildMember, "raidLeader") ? undefined : memberId;
