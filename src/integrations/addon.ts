import { z } from "zod";
import { battlegroundReportSchema } from "../services/battleground-record-schema.js";
import { GAME_EDITIONS, editionMetadata } from "../../companion/game-edition.mjs";
import { mergeProfessionSkills, normalizeProfessionName } from "../services/profession-names.js";

export const addonTransactionSchema = z.object({
  createdAt: z.coerce.date().optional(),
  character: z.string().min(1),
  realm: z.string().default(""),
  amount: z.number().int().refine((amount) => amount !== 0, "must not be zero"),
  type: z.enum(["AWARD", "DEDUCTION", "ADJUSTMENT", "REFUND", "DECAY", "IMPORT"]),
  reason: z.string().min(3),
  sourceRef: z.string().min(1).optional()
});

// Separate from addonTransactionSchema because the addon's EPGP ledger tracks
// EP and GP independently per entry, not a single signed amount.
export const addonEpgpTransactionSchema = z.object({
  createdAt: z.coerce.date().optional(),
  coreId: z.string().min(1).max(100).optional(),
  character: z.string().min(1),
  realm: z.string().default(""),
  epAmount: z.number().int().default(0),
  gpAmount: z.number().int().default(0),
  type: z.enum(["EP_AWARD", "GP_AWARD", "ITEM_AWARD", "DEDUCTION", "ADJUSTMENT", "DECAY", "IMPORT", "REVERSAL"]),
  reason: z.string().min(3),
  sourceRef: z.string().min(1).optional(),
  // Voided in game (/guilded void): never imported, or reversed when it already was.
  voided: z.boolean().optional()
}).refine((transaction) => transaction.epAmount !== 0 || transaction.gpAmount !== 0, "must change EP or GP");

const addonItemSchema = z.object({
  slot: z.string().min(1),
  itemName: z.string().min(1),
  itemId: z.string().min(1).optional(),
  itemLevel: z.number().int().nonnegative().optional(),
  durability: z.number().int().min(0).max(100).optional(),
  enchants: z.array(z.object({
    slot: z.string().min(1),
    name: z.string().min(1),
    enchantId: z.string().min(1).optional()
  })).default([])
});

const addonConsumableSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().int().nonnegative(),
  category: z.string().min(1).optional()
});

const addonFindingSchema = z.object({
  code: z.string().min(1),
  severity: z.enum(["INFO", "WARNING", "ERROR"]),
  message: z.string().min(1)
});

const addonProfessionSchema = z.object({
  name: z.string().min(1),
  skillLevel: z.number().int().nonnegative()
});

const addonReadinessSchema = z.object({
  character: z.string().min(1),
  realm: z.string().default(""),
  itemLevel: z.number().nonnegative().optional(),
  items: z.array(addonItemSchema).default([]),
  consumables: z.array(addonConsumableSchema).default([]),
  professions: z.array(addonProfessionSchema).default([]),
  professionsComplete: z.boolean().optional(),
  professionsAt: z.coerce.date().optional(),
  findings: z.array(addonFindingSchema).default([]),
  inspectedAt: z.coerce.date().optional()
});

// Attunement completion is self- or officer-reported in the addon (there is
// no reliable, server-agnostic quest-completion API to auto-detect this), so
// it travels as its own array rather than inside a point-in-time readiness
// snapshot.
export const addonAttunementSchema = z.object({
  character: z.string().min(1),
  realm: z.string().default(""),
  name: z.string().min(1),
  completed: z.boolean().default(true)
});

// A raid the officer ran in game (/guilded start ... /guilded end): who was marked,
// and who was seen in the raid group at any point. Matched to a Discord raid
// by start time on import.
export const addonRaidSchema = z.object({
  ref: z.string().min(1),
  coreId: z.string().min(1).max(100).optional(),
  title: z.string().min(1),
  startedAt: z.coerce.date(),
  endedAt: z.coerce.date().optional(),
  players: z.array(z.object({
    character: z.string().min(1),
    realm: z.string().default(""),
    status: z.enum(["PRESENT", "LATE", "ABSENT"]).optional(),
    seen: z.boolean().default(false)
  })).default([])
});

export type AddonRaid = z.infer<typeof addonRaidSchema>;

// An item an officer gave out in game (/guilded loot, GP bidding Award). The GP
// itself arrives as a normal EPGP ledger entry; this is the loot history row.
export const addonLootSchema = z.object({
  ref: z.string().min(1),
  character: z.string().min(1),
  realm: z.string().default(""),
  item: z.string().min(1),
  gp: z.number().int().nonnegative().default(0),
  awardedAt: z.coerce.date().optional(),
  raidRef: z.string().min(1).optional(),
  boss: z.string().min(1).optional(),
  // MS > OS rolls, +1 (sent by addons after 10.4.0): whether the item was won for main spec (it counts as a +1),
  // off-spec, or given to someone who did not ask for it (enchanter, bank). Absent elsewhere.
  response: z.enum(["main", "offspec", "other"]).optional().catch(undefined),
  // Taken back in game (/guilded void loot): never stored, and removed when it was.
  voided: z.boolean().optional().catch(undefined),
  pricing: z.object({
    preset: z.literal("december-flat-v1"), revision: z.number().int().min(0),
    edition: z.string().min(1).max(32), coreId: z.string().min(1).max(100),
    itemLink: z.string().max(2048), variant: z.string().max(100).optional(),
    baseGp: z.number().int().min(0).max(100000), finalGp: z.number().int().min(0).max(100000),
      response: z.enum(["main", "offspec"]), source: z.enum(["slot", "override", "officer"]), provisional: z.boolean()
    }).optional()
}).refine(row => !row.pricing || row.pricing.finalGp === row.gp, { message: "Quoted GP must match the awarded GP.", path: ["pricing", "finalGp"] });

export type AddonLoot = z.infer<typeof addonLootSchema>;

// The exporting player's own character (name, realm, class, level...). Used
// to refresh the matching linked character; never creates one on its own.
export const addonCharacterSchema = z.object({
  gameEdition: z.enum(GAME_EDITIONS).optional(),
  interface: z.number().int().positive().optional(),
  name: z.string().min(1),
  displayName: z.string().trim().min(1).max(80).refine(value => !value.includes("|") && Array.from(value).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)).optional(),
  realm: z.string().default(""),
  // Low part of the in-game GUID, lowercase hex (character-ref.ts parseWowId). Optional: older addons omit it; unreadable values are ignored, never rejected.
  id: z.unknown().optional(),
  class: z.string().default(""),
  race: z.string().default(""),
  level: z.number().int().min(0).max(100).default(0),
  spec: z.string().default(""),
  professions: z.array(z.object({ name: z.string().min(1), skillLevel: z.number().int().nonnegative() })).default([]),
  professionsComplete: z.boolean().optional(),
  professionsAt: z.coerce.date().optional(),
  // Rank in the character's own WoW guild (index 0 = guild master). Optional: older addons and companions omit it.
  guildRankName: z.string().trim().min(1).max(60).optional(),
  guildRankIndex: z.number().int().min(0).max(19).optional(),
  // The member's /guilded verify code this guildmate's digest carried (services/character-verify).
  verify: z.string().max(40).optional(),
  // 8.5: when the uploader's addon heard this guildmate's own digest (provenance for relayed data,
  // services/guildmate-relay). Absent for the uploader's own characters and from older companions.
  observedAt: z.coerce.date().optional()
});

// Result of the officer's last /guilded consumes group scan.
export const addonConsumeScanSchema = z.object({
  at: z.coerce.date(),
  by: z.string().default(""),
  players: z.array(z.object({
    character: z.string().min(1),
    realm: z.string().default(""),
    flask: z.string().min(1).optional(),
    elixirs: z.array(z.string().min(1)).default([]),
    food: z.string().min(1).optional(),
    weapon: z.string().min(1).optional()
  })).max(100).default([])
});

// The soft-reserve list from the addon (/guilded reserve). It replaces the bot's copy
// when it is newer; a cleared list arrives with active = false and no entries.
export const addonReservesSchema = z.object({
  at: z.coerce.date(),
  by: z.string().default(""),
  title: z.string().default(""),
  limit: z.number().int().min(1).max(5).default(1),
  open: z.boolean().default(false),
  active: z.boolean().default(true),
  entries: z.array(z.object({
    character: z.string().min(1),
    realm: z.string().default(""),
    itemId: z.number().int().positive(),
    itemName: z.string().min(1).max(100)
  })).max(2000).default([])
});

export type AddonReserves = z.infer<typeof addonReservesSchema>;

// Who can craft what, from the addon's recipe scan (/guilded recipes). One entry per
// character and profession; keys are item ids, or minus a spell id for enchants.
export const addonRecipeSetSchema = z.object({
  character: z.string().min(1),
  realm: z.string().default(""),
  profession: z.string().min(1).max(40),
  at: z.coerce.date(),
  keys: z.array(z.number().int()).max(800)
});

export const addonCooldownSetSchema = z.object({
  character: z.string().min(1),
  realm: z.string().default(""),
  at: z.coerce.date(),
  entries: z.array(z.object({
    profession: z.string().min(1).max(40),
    name: z.string().min(1).max(60),
    readyAt: z.coerce.date()
  })).max(20)
});

export type AddonRecipeSet = z.infer<typeof addonRecipeSetSchema>;
export type AddonCooldownSet = z.infer<typeof addonCooldownSetSchema>;

// A guild event from the in-game calendar and how each member answered it (/guilded calendar sync).
export const addonCalendarEventSchema = z.object({
  botRaidId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  ref: z.string().min(1).max(80),
  title: z.string().min(1).max(100),
  startsAt: z.coerce.date(),
  // (14 Dec 2026, addons from 10.0.1) The hour the calendar shows, "2026-12-15T19:00": read in the server's time zone (calendar-time.ts).
  wall: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  invites: z.array(z.object({
    character: z.string().min(1),
    realm: z.string().default(""),
    status: z.enum(["ACCEPTED", "TENTATIVE", "DECLINED"]),
    // (11 Dec 2026) The character's class file name (WARRIOR...); older addons send none.
    class: z.string().max(20).optional()
  })).max(200).default([]),
  // (11 Dec 2026, all optional; older addons send none) What the bot needs to make the Discord raid by itself: the event type the
  // officer picked (RAID, DUNGEON, PVP, MEETING, OTHER), who made it, its description (Guilded's own tag removed), the raid the
  // officer picked in the event window and Guilded's Core / Loot / Leader choices from the panel beside it.
  kind: z.string().max(20).optional(),
  creator: z.string().max(60).optional(),
  creatorClass: z.string().max(20).optional(),
  description: z.string().max(500).optional(),
  instance: z.string().max(80).optional(),
  core: z.string().max(80).optional(),
  loot: z.string().max(30).optional(),
  lead: z.string().max(60).optional()
});

export type AddonCalendarEvent = z.infer<typeof addonCalendarEventSchema>;

// A raid answer the member gave in game (Sign up / Tentative / Can't on the Signups page, 9.0).
// `at` is when they clicked: the newer of this and the Discord signup wins (services/signup-answers).
export const addonSignupAnswerSchema = z.object({
  raidId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  character: z.string().min(1),
  realm: z.string().default(""),
  status: z.enum(["ACCEPTED", "TENTATIVE", "DECLINED"]),
  role: z.enum(["TANK", "HEALER", "DPS"]).optional(),
  at: z.coerce.date(),
  // Open raids (December 2026): the member pressed Lead in game. Optional; older addons never send it.
  lead: z.boolean().optional(),
  // (11 Dec 2026) The sign-up panel: melee (M) or ranged (R) for DPS, and a role guessed by the addon that the player did not confirm.
  kind: z.enum(["M", "R"]).optional(),
  roleGuessed: z.boolean().optional(),
  // (31 Dec 2026) "I'll be late" pressed on (true) or off (false); absent: not touched.
  late: z.boolean().optional()
});

export type AddonSignupAnswer = z.infer<typeof addonSignupAnswerSchema>;

// (23 Dec 2026) The group finder in game (addon Modules/GroupFinder.lua): Join as a role, or Leave, per group. Optional: older addons send none.
export const addonGroupAnswerSchema = z.object({
  groupId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  character: z.string().min(1),
  realm: z.string().default(""),
  action: z.enum(["JOIN", "LEAVE"]),
  role: z.enum(["TANK", "HEALER", "DPS"]).optional(),
  at: z.coerce.date()
});
export type AddonGroupAnswer = z.infer<typeof addonGroupAnswerSchema>;

// (24 Dec 2026) Raid supplies in game (addon Modules/RaidSupplies.lua): "I'll bring N of this item" for one raid; 0 takes it back. Optional.
export const addonSupplyAnswerSchema = z.object({
  raidId: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  itemId: z.number().int().positive().max(9_999_999),
  quantity: z.number().int().min(0).max(200),
  character: z.string().min(1),
  realm: z.string().default(""),
  at: z.coerce.date()
});
export type AddonSupplyAnswer = z.infer<typeof addonSupplyAnswerSchema>;

// (23 Dec 2026) A new group posted from the addon's Guild groups page (Modules/GroupFinder.lua "Post a group"). Optional: older addons send none.
// `dungeon` is a group-form.ts FINDER_DUNGEONS key ("other": the note names it); `role` is the poster's own seat, `roles` the roles wanted.
export const addonGroupPostSchema = z.object({
  id: z.string().min(4).max(40).regex(/^[a-zA-Z0-9_-]+$/),
  character: z.string().min(1),
  realm: z.string().default(""),
  dungeon: z.string().min(1).max(20),
  levels: z.string().max(9).optional(),
  when: z.string().max(20).optional(),
  roles: z.array(z.enum(["TANK", "HEALER", "DPS"])).max(3).default([]),
  role: z.enum(["TANK", "HEALER", "DPS"]).optional(),
  note: z.string().max(60).optional(),
  // (24 Dec 2026) A PvP group: `dungeon` names the battleground, arena or world PvP (finder-addon.ts PVP_PLACES), and this how many players.
  size: z.number().int().min(2).max(40).optional(),
  at: z.coerce.date()
});
export type AddonGroupPost = z.infer<typeof addonGroupPostSchema>;

export type AddonCharacter = z.infer<typeof addonCharacterSchema>;

// An item price an officer set in game (Modules/Loot.lua, when /guilded drop had none).
export const addonItemPriceSchema = z.object({
  name: z.string().min(2).max(100),
  id: z.number().int().positive().optional(),
  gp: z.number().int().min(0).max(100000),
  // The raid core it was set for ("" or missing = the guild-wide list).
  coreId: z.string().max(40).optional(),
  at: z.coerce.date()
});

const MAX_REJECTED = 200;

export const addonSnapshotSchema = z.object({
  gameEdition: z.enum(GAME_EDITIONS).optional(),
  interface: z.number().int().positive().optional(),
  source: z.string().min(1),
  exportedAt: z.coerce.date(),
  wowGuild: z.string().optional(),
  character: addonCharacterSchema.optional(),
  // Every guildmate whose addon told the guild who they are (peer digests).
  characters: z.array(addonCharacterSchema).max(500).default([]),
  // Every character that logged in on the exporter's PC (the same WoW account): a paired
  // companion links them all to its member, not just the one that exported.
  alts: z.array(addonCharacterSchema).max(50).default([]),
  itemPrices: z.array(addonItemPriceSchema).max(500).default([]),
  consumeScan: addonConsumeScanSchema.optional(),
  reserves: addonReservesSchema.optional(),
  calendarEvents: z.array(addonCalendarEventSchema).max(100).default([]),
  // (11 Dec 2026) When the addon last read the calendar. Sent even when it found no event, so the bot can tell an event deleted in
  // game from a calendar that was not read. Optional: older companions send none (and then no raid is cancelled from a scan).
  calendarScannedAt: z.coerce.date().optional(),
  signupAnswers: z.array(addonSignupAnswerSchema).max(100).default([]),
  // (31 Dec 2026) Guildmates' answers this PC's addon heard in game (Modules/SignupSync.lua); taken from an officer's upload only.
  relayedAnswers: z.array(addonSignupAnswerSchema).max(200).default([]),
  // Set by the bot itself on a member's own upload (services/companion-access.ts personalSnapshot), never by the companion.
  personal: z.literal(true).optional(),
  groupAnswers: z.array(addonGroupAnswerSchema).max(30).default([]),
  groupPosts: z.array(addonGroupPostSchema).max(10).default([]),
  // (31 Dec 2026) Guildmates' group finder clicks and posts this PC's addon heard in game (Modules/SignupSync.lua): from an officer's upload only.
  relayedGroupAnswers: z.array(addonGroupAnswerSchema).max(100).default([]),
  relayedGroupPosts: z.array(addonGroupPostSchema).max(30).default([]),
  supplyAnswers: z.array(addonSupplyAnswerSchema).max(60).default([]),
  recipes: z.array(addonRecipeSetSchema).max(800).default([]),
  recipeNames: z.record(z.string(), z.string().max(100)).default({}),
  cooldowns: z.array(addonCooldownSetSchema).max(300).default([]),
  transactions: z.array(addonTransactionSchema).default([]),
  epgpTransactions: z.array(addonEpgpTransactionSchema).default([]),
  readiness: z.array(addonReadinessSchema).default([]),
  attunements: z.array(addonAttunementSchema).default([]),
  raids: z.array(addonRaidSchema).default([]),
  loot: z.array(addonLootSchema).default([]),
  // Dungeon runs are validated one by one on apply (services/dungeon-rules),
  // so a single malformed run can't reject the whole import.
  dungeonRuns: z.array(z.unknown()).max(500).default([]),
  battlegroundReports: z.array(battlegroundReportSchema).max(100).default([]),
  // Guild duels and personal milestones (8.4.5). Each row is validated on apply (services/duels), so one
  // malformed row never rejects the upload.
  duelResults: z.array(z.unknown()).max(5000).default([]),
  // Duels against players outside the guild (global ladder; docs/DUEL_RATING_ADDON_SPEC.md section 8). Validated row by row on apply.
  externalDuels: z.array(z.unknown()).max(5000).default([]),
  milestones: z.array(z.unknown()).max(5000).default([]),
  // Records the addon kept for the player and offered to a carrier, and records it heard from others (9.3.2): applied by services/carried-records.
  carriedRecords: z.array(z.unknown()).max(200).default([]),
  // Client probes (/guilded probe ...), sanitized by the companion and again by services/client-probes.ts. Optional: older companions send none.
  probes: z.record(z.string(), z.unknown()).optional(),
  // 8.5 guild data (services/guild-data.ts): the game's guild roster, event log and info text.
  // Validated row by row on apply, so one odd row never rejects the upload.
  guildRoster: z.object({ at: z.number().int().positive(), complete: z.boolean().default(false), members: z.array(z.unknown()).max(1000).default([]) }).optional(),
  guildEvents: z.array(z.unknown()).max(500).default([]),
  guildInfo: z.object({ at: z.number().int().positive(), motd: z.string().max(255).optional(), info: z.string().max(1000).optional() }).optional(),
  // 9.0 guild bank ledger: validated piece by piece on apply (services/guild-bank.ts).
  guildBank: z.unknown().optional(),
  // 9.1 guild bank requests made in game (Modules/GuildBank.lua): the member's own, applied with
  // their pairing only. Validated row by row on apply (services/guild-bank-member.ts).
  bankRequests: z.array(z.unknown()).max(20).default([]),
  // 9.1 in-game guild board (Modules/GuildBoard.lua): the member's own votes, guildmates' votes their
  // addon heard in game, and officers' news written in game. Validated row by row (services/guild-board.ts).
  boardVotes: z.array(z.unknown()).max(50).default([]),
  boardRelayVotes: z.array(z.unknown()).max(200).default([]),
  boardPosts: z.array(z.unknown()).max(10).default([]),
  // Crafting orders in game (Modules/CraftOrders.lua): the member's own claims, finishes and give-backs, and
  // guildmates' heard on GUILD. Validated row by row on apply (services/craft-orders.ts).
  craftOrderActions: z.array(z.unknown()).max(60).default([]),
  craftOrderRelayActions: z.array(z.unknown()).max(200).default([]),
  // Craft requests made in game (services/craft-orders.ts applyOrderRequests): the member's own, and guildmates' heard
  // on GUILD. Absent from older companions; validated row by row on apply.
  craftOrderRequests: z.array(z.unknown()).max(20).default([]),
  craftOrderRelayRequests: z.array(z.unknown()).max(60).default([]),
  // 9.3.5 invite requests (Modules/InviteQueue.lua): an officer's invites sent per request, the game's answers and removed rows.
  // Validated row by row on apply (services/invite-expiry.ts); officers' uploads only.
  inviteReports: z.array(z.unknown()).max(60).default([]),
  // Track M phone map (services/guild-map.ts): the uploader's own last-seen positions and calls for help.
  // Validated row by row on apply, with their pairing only.
  mapSightings: z.array(z.unknown()).max(100).default([]),
  helpCalls: z.array(z.unknown()).max(20).default([]),
  // World PvP counters for the current raid week (services/world-pvp.ts): one block, validated on apply.
  worldPvp: z.array(z.unknown()).max(2).default([]),
  // Open-world kills and deaths with their place (services/world-pvp-events.ts), only from a companion the bot told about "pvp-events".
  pvpEvents: z.array(z.unknown()).max(500).default([]),
  // Raid boss kills (services/raid-progress.ts): validated row by row on apply, with a signed-in member's pairing only.
  raidKills: z.array(z.unknown()).max(60).default([]),
  // (10 Dec 2026) Raid pulls (wipes, longest pull, best boss health) and the uploader's characters' raid lockouts: validated on apply.
  raidPulls: z.array(z.unknown()).max(60).default([]),
  raidLockouts: z.array(z.unknown()).max(20).default([]),
  // 10.1 Hardcore death cards (services/hardcore.ts): the uploader's own Hardcore characters and deaths, validated row by row on apply,
  // with a signed-in member's pairing only. Absent from older companions and from members who turned it off.
  hardcore: z.array(z.unknown()).max(50).default([]),
  // Rows left out because they were malformed (see parseAddonSnapshot); the rest still imports.
  rejected: z.array(z.object({ section: z.string().max(40), label: z.string().max(120), reason: z.string().max(200) })).max(MAX_REJECTED).default([])
});

export type AddonSnapshot = z.infer<typeof addonSnapshotSchema>;

// Every export carries the whole ledger and every guildmate's digest, so one malformed row
// (a zero amount, a nameless profession a peer broadcast) must not reject the upload for good.
// Each row of these lists is checked by itself; a bad one is left out and noted in `rejected`.
const ROW_SCHEMAS = {
  transactions: addonTransactionSchema, epgpTransactions: addonEpgpTransactionSchema, readiness: addonReadinessSchema,
  attunements: addonAttunementSchema, raids: addonRaidSchema, loot: addonLootSchema, characters: addonCharacterSchema,
  alts: addonCharacterSchema, itemPrices: addonItemPriceSchema, calendarEvents: addonCalendarEventSchema, signupAnswers: addonSignupAnswerSchema, relayedAnswers: addonSignupAnswerSchema, groupAnswers: addonGroupAnswerSchema, groupPosts: addonGroupPostSchema, relayedGroupAnswers: addonGroupAnswerSchema, relayedGroupPosts: addonGroupPostSchema, supplyAnswers: addonSupplyAnswerSchema,
  recipes: addonRecipeSetSchema, cooldowns: addonCooldownSetSchema, battlegroundReports: battlegroundReportSchema
} as const;

function rowLabel(row: unknown, index: number): string {
  const fields = row && typeof row === "object" ? row as Record<string, unknown> : {};
  const name = [fields["character"], fields["name"], fields["ref"], fields["title"]].find((value) => typeof value === "string" && value !== "");
  return String(name ?? `#${index + 1}`).slice(0, 120);
}

export function parseAddonSnapshot(payload: unknown): AddonSnapshot {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return addonSnapshotSchema.parse(payload);
  const source = payload as Record<string, unknown>;
  const cleaned: Record<string, unknown> = { ...source };
  const rejected: { section: string; label: string; reason: string }[] = Array.isArray(source["rejected"]) ? [...source["rejected"]] as never : [];
  for (const [section, schema] of Object.entries(ROW_SCHEMAS)) {
    const rows = source[section];
    if (!Array.isArray(rows)) continue;
    cleaned[section] = rows.filter((row, index) => {
      const result = schema.safeParse(row);
      if (result.success) return true;
      const issue = result.error.issues[0];
      if (rejected.length < MAX_REJECTED) {
        rejected.push({ section, label: rowLabel(row, index), reason: `${issue?.path.join(".") || "row"}: ${issue?.message ?? "invalid"}`.slice(0, 200) });
      }
      return false;
    });
  }
  // Guild data (8.5) is extra: a malformed block is left out, never the whole upload.
  for (const section of ["guildRoster", "guildInfo"] as const) {
    if (cleaned[section] !== undefined && !addonSnapshotSchema.shape[section].safeParse(cleaned[section]).success) {
      delete cleaned[section];
      if (rejected.length < MAX_REJECTED) rejected.push({ section, label: section, reason: "malformed, left out" });
    }
  }
  if (rejected.length) cleaned["rejected"] = rejected;
  const parsed = addonSnapshotSchema.parse(cleaned);
  const edition = editionMetadata(parsed);
  // One profession, one name: a French client's "Cuisine" and an English client's "Cooking" are the same row (9 Nov 2026).
  const inherit = (character: AddonCharacter) => {
    const edition_ = character.gameEdition !== undefined || character.interface !== undefined ? character : { ...character, ...edition };
    return { ...edition_, professions: mergeProfessionSkills(edition_.professions) };
  };
  return {
    ...parsed,
    ...(parsed.character ? { character: inherit(parsed.character) } : {}),
    alts: parsed.alts.map(inherit),
    characters: parsed.characters.map(inherit),
    readiness: parsed.readiness.map((entry) => ({ ...entry, professions: mergeProfessionSkills(entry.professions) })),
    recipes: parsed.recipes.map((set) => ({ ...set, profession: normalizeProfessionName(set.profession) })),
    cooldowns: parsed.cooldowns.map((set) => ({ ...set, entries: set.entries.map((entry) => ({ ...entry, profession: normalizeProfessionName(entry.profession) })) }))
  };
}

export function normalizeAddonSnapshot(snapshot: AddonSnapshot): AddonSnapshot {
  return {
    ...snapshot,
    source: snapshot.source.trim(),
    transactions: snapshot.transactions.map((transaction) => ({
      ...transaction,
      character: transaction.character.trim(),
      realm: transaction.realm.trim(),
      reason: transaction.reason.trim(),
      sourceRef: transaction.sourceRef?.trim()
    })),
    epgpTransactions: snapshot.epgpTransactions.map((transaction) => ({
      ...transaction,
      character: transaction.character.trim(),
      realm: transaction.realm.trim(),
      reason: transaction.reason.trim(),
      sourceRef: transaction.sourceRef?.trim()
    })),
    readiness: snapshot.readiness.map((entry) => ({
      ...entry,
      character: entry.character.trim(),
      realm: entry.realm.trim(),
      items: entry.items.map((item) => ({
        ...item,
        slot: item.slot.trim(),
        itemName: item.itemName.trim(),
        enchants: item.enchants.map((enchant) => ({ ...enchant, slot: enchant.slot.trim(), name: enchant.name.trim() }))
      })),
      consumables: entry.consumables.map((consumable) => ({ ...consumable, name: consumable.name.trim() })),
      professions: entry.professions.map((profession) => ({ ...profession, name: profession.name.trim() })),
      findings: entry.findings.map((finding) => ({ ...finding, code: finding.code.trim(), message: finding.message.trim() }))
    })),
    attunements: snapshot.attunements.map((attunement) => ({
      ...attunement,
      character: attunement.character.trim(),
      realm: attunement.realm.trim(),
      name: attunement.name.trim()
    })),
    raids: snapshot.raids.map((raid) => ({
      ...raid,
      title: raid.title.trim(),
      players: raid.players.map((player) => ({ ...player, character: player.character.trim(), realm: player.realm.trim() }))
    }))
  };
}
