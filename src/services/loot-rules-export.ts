import type { PrismaClient } from "../generated/prisma/client.js";
import { addonName } from "./addon-name.js";
import { asLootMode, effectiveRules, type LootMode } from "./core-rules.js";
import { createItemValueService, type ValueRow } from "./item-values.js";
import { pricingForAddon } from "./raid-pricing.js";

// What the addon needs to run loot the way each raid core has chosen: the loot system, the
// set item prices, and (for a core with its own point pool) that pool's standings. The
// companion writes it into Standings.lua next to the guild standings.

// Addons before 10.4.0 know the first four methods only, and fall back to the guild's default on any other word: a wrong
// second method. `mode` therefore stays one they know (council: officers hand items out, no GP), and `method` has the real one.
export type AddonLootMode = Exclude<LootMode, "MS_OS_PLUS1">;
const addonMode = (mode: LootMode): { mode: AddonLootMode; method?: LootMode } => mode === "MS_OS_PLUS1" ? { mode: "COUNCIL", method: mode } : { mode };

export interface LootRulesForAddon {
  default: AddonLootMode;
  /** The guild's default when it is a method older addons do not know (see addonMode). */
  defaultMethod?: LootMode;
  /** Every EP/GP entry needs a raid core (the guild pool is not used). */
  coreOnly: boolean;
  minimumBid: number;
  /** Prices for raids that belong to no core. */
  values: { key: string; id: number | null; gp: number }[];
  cores: {
    id: string;
    name: string;
    mode: AddonLootMode;
    method?: LootMode;
    separatePool: boolean;
    reserves: number;
    baseGp: number;
    offspecPercent: number;
    minEp: number;
    pricing: ReturnType<typeof pricingForAddon>;
    values: { key: string; id: number | null; gp: number }[];
    /** Only for a core with its own pool. */
    standings: { character: string; main: boolean; ep: number; gp: number }[];
    /** Who is in the core, by in-game character (see coreRosterRows). */
    roster: CoreRosterRow[];
  }[];
}

// One character of a core's roster: the one a player brings to the core (else their main), plus
// one row per backup character with its own role. `member` (their Discord name) ties a player's
// rows together; `spot` is "main", "bench" or "trial"; `backup` marks a backup character.
export interface CoreRosterRow { name: string; member: string; role: string; spot: "main" | "bench" | "trial"; backup: boolean }

type SpotForRoster = {
  role: string; bench: boolean; trial: boolean;
  member: { displayName: string; characters: { name: string; realm?: string }[] };
  character: { name: string; realm?: string } | null;
  backups: { role: string; character: { name: string; realm?: string } }[];
};

export function coreRosterRows(spots: SpotForRoster[]): CoreRosterRow[] {
  return spots.flatMap((spot) => {
    const spotKind = spot.trial ? "trial" : spot.bench ? "bench" : "main";
    const character = spot.character ?? spot.member.characters[0];
    const name = character ? addonName(character.name, character.realm) : null;
    const rows: CoreRosterRow[] = name ? [{ name, member: spot.member.displayName, role: spot.role, spot: spotKind, backup: false }] : [];
    for (const backup of spot.backups) {
      rows.push({ name: addonName(backup.character.name, backup.character.realm), member: spot.member.displayName, role: backup.role, spot: spotKind, backup: true });
    }
    return rows;
  });
}

// Never silently lose officer overrides. Flat slot policies stay compact; all
// explicitly configured exceptions must travel with them.
const slim = (rows: ValueRow[]) => rows.map((row) => ({ key: row.key, id: row.id, gp: row.gp }));

type Db = Pick<PrismaClient, "guildSettings" | "raidCore" | "coreItemValue">;

export async function lootRulesForAddon(
  database: Db, guildId: string,
  poolStandings: (coreId: string, baseGp: number) => Promise<{ character: string; main: boolean; ep: number; gp: number }[]>
): Promise<LootRulesForAddon> {
  const [settings, cores] = await Promise.all([
    database.guildSettings.findUnique({ where: { guildId } }),
    database.raidCore.findMany({
      where: { guildId }, orderBy: { name: "asc" },
      include: { members: { include: {
        member: { select: { displayName: true, characters: { select: { name: true, realm: true }, orderBy: { isMain: "desc" }, take: 1 } } },
        character: { select: { name: true, realm: true } },
        backups: { select: { role: true, character: { select: { name: true, realm: true } } } }
      } } }
    })
  ]);
  const values = createItemValueService(database);
  const guildMode = addonMode(asLootMode(settings?.lootMode));
  const out: LootRulesForAddon = {
    default: guildMode.mode,
    ...(guildMode.method ? { defaultMethod: guildMode.method } : {}),
    coreOnly: settings?.coreLootOnly === true,
    minimumBid: settings?.minimumBid ?? 10,
    values: slim(await values.effective(guildId, null)),
    cores: []
  };
  for (const core of cores) {
    const rules = effectiveRules(settings, core);
    out.cores.push({
      id: core.id, name: core.name, ...addonMode(rules.lootMode), separatePool: rules.separatePool, reserves: rules.reservesPerPlayer, baseGp: rules.baseGp,
      offspecPercent: rules.offspecPercent, minEp: rules.minEp,
      pricing: pricingForAddon(core.pricingPolicy, core.pricingRevision),
      values: rules.lootMode === "PRIORITY" ? slim(await values.list(guildId, core.id)) : [],
      standings: rules.separatePool ? await poolStandings(core.id, rules.baseGp) : [],
      roster: coreRosterRows(core.members)
    });
  }
  return out;
}
