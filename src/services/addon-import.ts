import { calendarEventInstant } from "./calendar-time.js";
import { creditHeldRunPlayers } from "./dungeon-held-credit.js";
import { withEdition } from "./edition-context.js";
import { assertAddonGuildScope } from "./addon-scope.js";
import { createHash } from "node:crypto";
import { DkpTransactionType, type DkpTransaction, type EpgpTransaction, type EpgpTransactionType, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { normalizeAddonSnapshot, parseAddonSnapshot, type AddonSnapshot } from "../integrations/addon.js";
import { deriveReadinessStatus } from "./readiness.js";
import { applyAddonLoot, applyRaidAttendance, touchLastSeen } from "./raid-import.js";
import type { AutoApplyMark } from "./import-resume.js";
import { importDungeonRuns } from "./dungeon-import.js";
import { importBattlegroundReports } from "./battleground-records.js";
import { importDuelResults, importMilestones } from "./duels.js";
import { mirrorGuildDuels, recordGlobalDuels } from "./duel-global.js";
import { queueDuelCards } from "./duel-card.js";
import { reportedDuelRows } from "./device-member.js";
import { buildClassBook } from "./ladder-classes.js";
import { fullNameBook } from "./character-display.js";
import { asLang } from "../i18n.js";
import { applyDiscoveredCharacters } from "./roster-discovery.js";
import { findCharacter, ledgerOwner } from "./character-match.js";
import { applyReserves } from "./reserves.js";
import { applyAddonItemPrices } from "./item-values.js";
import { syncProfessionSnapshot } from "./profession-snapshot.js";
import { applyRecipeData } from "./recipes.js";
import { planCalendarSync } from "./calendar-sync.js";
import { createSelfCharacter } from "./character-pairing.js";
import { excludeHistoryBeforeReset } from "./import-reset.js";
import { enqueueDiscordJob } from "./discord-jobs.js";
import { mergeSignupJobs, planSignupAnswers } from "./signup-answers.js";
import { planSupplyAnswers } from "./raid-supplies.js";
import { enqueueGroupPosts, planGroupAnswers, planGroupPosts } from "./finder-addon.js";
import { queueCharacterDisplayRefresh } from "./character-display-refresh.js";
import { assertSnapshotEdition, gameEditionOf } from "./game-edition.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { adoptWowId, parseWowId, indexCharacters, addToIndex, resolveCharacter } from "./character-ref.js";

// Why a row is waiting (see AddonHeldEntry). Every reason clears by itself once the cause is
// fixed, because each upload carries the whole ledger again; a dismissed row is never imported.
export type HeldReason = "UNLINKED" | "NO_CORE" | "UNKNOWN_POOL" | "NO_CORE_RAID" | "SHARED_FIRST_NAME";
export interface HeldRow { kind: "EPGP" | "DKP" | "LOOT"; sourceRef: string; character: string; reason: HeldReason; detail: string }
const signed = (value: number) => `${value >= 0 ? "+" : ""}${value}`;
// The linked-character shape the dungeon import matches run players against.
const runCharacter = (character: { name: string; realm: string; memberId: string; spec?: string | null; member?: { discordUserId?: string | null } | null }) => ({
  name: character.name, realm: character.realm, memberId: character.memberId, spec: character.spec ?? null,
  discordId: character.member?.discordUserId ?? null, displayName: (character as { displayName?: string | null }).displayName ?? null
});

// Parts of an upload that only describe the present (gear digests, attunements, recipes, who is
// who) are applied again only when they changed. An officer's upload repeats every guildmate's
// digest each time, and re-applying an identical one costs hundreds of queries for nothing.
// The key includes who is linked to whom, so a newly linked character is picked up at once;
// after SECTION_MEMORY_MS everything is applied again anyway. Ledger, loot and raids are never
// skipped: they are re-checked on every upload (held rows clear themselves that way).
const SECTION_MEMORY_MS = 6 * 60 * 60_000;
const MAX_SECTION_MEMORY = 2_000;
const sectionMemory = new Map<string, { hash: string; at: number }>();
const sectionHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function forgetAppliedSections(): void { sectionMemory.clear(); }

// What stays of an applied upload: who sent it and when, plus how many rows each part held.
// retention.ts writes the same shape for older rows in SQL (without counts).
export function compactPayload(payload: unknown): Prisma.InputJsonValue {
  const source = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const counts: Record<string, number> = {};
  for (const [key, value] of Object.entries(source)) if (Array.isArray(value) && value.length) counts[key] = value.length;
  const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? value : null;
  return { compacted: true, source: text(source["source"]), exportedAt: text(source["exportedAt"]) ?? (source["exportedAt"] instanceof Date ? source["exportedAt"].toISOString() : null), gameEdition: text(source["gameEdition"]), ...(text(source["autoApply"]) ? { autoApply: text(source["autoApply"]) } : {}), counts };
}

// Prisma's createManyAndReturn, or one create per row where it is not available (test doubles).
async function createRows<Row, Out>(store: { create: (args: { data: Row }) => Promise<Out>; createManyAndReturn?: (args: { data: Row[] }) => Promise<Out[]> }, rows: Row[]): Promise<Out[]> {
  if (rows.length === 0) return [];
  if (typeof store.createManyAndReturn === "function") return store.createManyAndReturn({ data: rows });
  const created = [];
  for (const data of rows) created.push(await store.create({ data }));
  return created;
}

/**
 * The fingerprint that decides "this export was already received". What the import itself does not use is left out, so an
 * unchanged saved file dedupes: the export stamp, and the guild roster, event log and MOTD (applied straight away by
 * guild-data.ts, whose `lastOnline` is "now minus age" and moves on every save). Everything else counts.
 */
export function snapshotChecksum(snapshot: AddonSnapshot): string {
  const rest: Record<string, unknown> = { ...snapshot };
  for (const volatile of ["exportedAt", "guildRoster", "guildEvents", "guildInfo"]) delete rest[volatile];
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

export function createAddonImportService(database: PrismaClient) {
  return {
    parse(payload: unknown): AddonSnapshot {
      return normalizeAddonSnapshot(parseAddonSnapshot(payload));
    },

    async preview(guildId: string, payload: unknown, createdBy: string) {
      return this.previewSnapshot(guildId, this.parse(payload), createdBy);
    },

    // The same for a snapshot already parsed (a member's upload narrowed to their own characters).
    async previewSnapshot(guildId: string, snapshot: AddonSnapshot, createdBy: string) {
      const guild = await database.guild.findUnique({ where: { id: guildId }, select: { gameEdition: true, wowSpace: { select: { name: true, realm: true } } } });
      assertSnapshotEdition(snapshot, gameEditionOf(guild ?? {}));
      assertAddonGuildScope(snapshot, guild);
      const checksum = snapshotChecksum(snapshot);
      const existing = await database.addonImport.findFirst({ where: { guildId, checksum } });
      return {
        snapshot,
        checksum,
        duplicate: existing !== null,
        existingImport: existing ? { id: existing.id, status: existing.status } : null,
        transactionCount: snapshot.transactions.length + snapshot.epgpTransactions.length,
        createdBy
      };
    },

    async record(guildId: string, snapshot: AddonSnapshot, checksum: string, createdBy: string, pairedMemberId?: string, autoApply?: AutoApplyMark) {
      // Keep only the authenticated reporter's own battleground reports (their paired member and characters).
      const persist = async (tx: Pick<Prisma.TransactionClient, "addonImport" | "character" | "member">) => {
        let battlegroundReports: AddonSnapshot["battlegroundReports"] = [];
        if (pairedMemberId && snapshot.battlegroundReports.length) {
          const member = await tx.member.findFirst({ where: { id: pairedMemberId, guildId, status: "ACTIVE" }, select: { id: true } });
          if (member) {
            const own = await tx.character.findMany({ where: { guildId, memberId: pairedMemberId } });
            battlegroundReports = snapshot.battlegroundReports.filter(row => own.some(c => c.gameEdition === row.edition && findCharacter([c], row.character, row.realm, row.edition)));
          }
        }
        return tx.addonImport.create({
        data: {
          guildId,
          source: snapshot.source,
          checksum,
          status: "PREVIEWED",
          // Parsed from a JSON upload, so it is JSON (dungeonRuns stay unvalidated until apply).
          // `autoApply`: the bot applies this one by itself, so a restart in between may pick it up again (import-resume.ts).
          payload: { ...snapshot, battlegroundReports, ...(autoApply ? { autoApply } : {}) } as unknown as Prisma.InputJsonValue,
          createdBy,
          ...(pairedMemberId ? { pairedMemberId } : {})
        }
        });
      };
      if (pairedMemberId && snapshot.battlegroundReports.length) return database.$transaction(async tx => {
        // Consent changes and staging use the same guild lock; a revoke cannot
        // commit between checking permission and persisting this sensitive payload.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guildId}, 0))`;
        return persist(tx);
      });
      return persist(database);
    },

    async apply(guildId: string, importId: string, appliedBy: string) {
      // Sections remembered as applied once the transaction has committed.
      const applied: [string, string][] = [];
      // (9.3) Dungeon runs first, in their own short transaction. They used to wait behind the rest of a long officer import
      // (a 65 s transaction timeout on 12 Nov, P2028 in the dungeon calendar lock) and were lost with it. Stored here, they are
      // kept even when the rest of the import is slow; if this step fails for any reason the runs are imported inside the main
      // transaction as before. When the MAIN transaction fails after this one committed, the runs, points and receipts stay
      // (acknowledged), the retry finds every run known, so what the Discord announcements need (the per-run results) is saved on
      // the import row (payload.earlyDungeonResults) here and merged back in on the retry; the final compaction drops it.
      // Characters are read here before the main transaction links the ones this same upload discovers: a player linked only by
      // this upload is stored with memberId null, and creditHeldRunPlayers (main transaction, before the summary is used) gives
      // them their member and credit in the same import.
      let earlyDungeons: Awaited<ReturnType<typeof importDungeonRuns>> | null = null;
      try {
        earlyDungeons = await database.$transaction(async (tx) => {
          const imported = await tx.addonImport.findFirst({ where: { id: importId, guildId } });
          if (!imported || imported.status === "APPLIED" || imported.status === "SUPERSEDED") return null;
          const settings = await tx.guildSettings.findUnique({ where: { guildId }, select: { dataResetAt: true } });
          const snapshot = excludeHistoryBeforeReset(parseAddonSnapshot(imported.payload), settings?.dataResetAt ?? null);
          if (!snapshot.dungeonRuns.length) return null;
          const guild = await tx.guild.findUnique({ where: { id: guildId }, select: { gameEdition: true, wowSpace: { select: { name: true, realm: true } } } });
          assertSnapshotEdition(snapshot, gameEditionOf(guild ?? {}));
          assertAddonGuildScope(snapshot, guild);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guildId}, 0))`;
          return withEdition(gameEditionOf(guild ?? {}), async () => {
            const characters = await tx.character.findMany({ where: { member: { guildId } }, include: { member: true } });
            const summary = await importDungeonRuns(tx, guildId, snapshot.dungeonRuns, characters.map(runCharacter), appliedBy, importId, undefined, { guildPlayersOnly: true });
            const payload = (imported.payload && typeof imported.payload === "object" ? imported.payload : {}) as Record<string, unknown>;
            const earlier = Array.isArray(payload["earlyDungeonResults"]) ? payload["earlyDungeonResults"] as typeof summary.results : [];
            if (summary.results.length) {
              const fresh = new Set(summary.results.map((row) => row.runRef));
              const merged = [...earlier.filter((row) => !fresh.has(row.runRef)), ...summary.results];
              await tx.addonImport.update({ where: { id: importId }, data: { payload: { ...payload, earlyDungeonResults: JSON.parse(JSON.stringify(merged)) } as Prisma.InputJsonValue } });
              return { ...summary, results: merged };
            }
            return earlier.length ? { ...summary, results: earlier } : summary;
          });
        }, { timeout: 30_000, maxWait: 15_000 });
      } catch (error) {
        earlyDungeons = null;
        console.warn(`import-dungeons-early-failed import=${importId.slice(-8)} reason=${error instanceof Error ? error.message.slice(0, 120) : "unknown"}`);
      }
      const result = await database.$transaction(async (tx) => {
        // All imports for one guild serialize, including different snapshots of the same
        // ledger. Transaction-scoped lock releases automatically on rollback/crash.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${guildId}, 0))`;
        const imported = await tx.addonImport.findFirst({ where: { id: importId, guildId } });
        if (!imported) throw new Error("Addon import not found.");
        if (imported.status === "APPLIED") throw new Error("Addon import has already been applied.");
        if (imported.status === "SUPERSEDED") throw new Error("This import was superseded by a newer upload from the same member; apply the newer one, or send this file again.");
        const applyStarted = Date.now();
        let lastSection = applyStarted;
        const sections: string[] = [];
        // Where a slow apply spends its time: one journal line (sections over 300 ms) when the whole apply takes over 3 s.
        const sec = (name: string) => { const now = Date.now(); if (now - lastSection > 300) sections.push(`${name}:${now - lastSection}`); lastSection = now; };
        const settings = await tx.guildSettings.findUnique({ where: { guildId }, select: { dataResetAt: true, dungeonLeaderboardChannelId: true, duelBoardEnabled: true, duelBoardChannelId: true, language: true, duelCardsEnabled: true, craftChannelId: true, coreLootOnly: true, characterSignups: true, timezone: true } });
        const resetAt = settings?.dataResetAt ?? null;
        const snapshot = excludeHistoryBeforeReset(parseAddonSnapshot(imported.payload), resetAt);
        const guild = await tx.guild.findUnique({ where: { id: guildId }, select: { gameEdition: true, wowSpace: { select: { name: true, realm: true } } } });
        assertSnapshotEdition(snapshot, gameEditionOf(guild ?? {}));
        assertAddonGuildScope(snapshot, guild);
        return withEdition(gameEditionOf(guild ?? {}), async () => {
        const characters = await tx.character.findMany({
          where: { member: { guildId } },
          include: { member: true }
        });

        // A paired companion attests only to the exporter's own character;
        // guildmate characters in the same digest still use the normal claim flow.
        // (Ordinarily already linked at upload time by linkPairedCharacter; this
        // is a safety net for e.g. a name that was owned by someone else then,
        // freed since, and only now being applied.)
        const self = snapshot.character;
        // Not for a character this member unlinked or an officer took from them: an unlink sticks.
        const declined = imported.pairedMemberId && self ? await tx.characterVerifyClaim.findFirst({
          where: { guildId, memberId: imported.pairedMemberId, nameKey: characterKey(self.name, self.realm, gameEditionOf(self)), status: { in: ["BLOCKED", "REMOVED"] } }, select: { id: true }
        }) : null;
        if (imported.pairedMemberId && self?.class && !declined && !findCharacter(characters, self.name, self.realm)) {
          const linked = await createSelfCharacter(tx, guildId, imported.pairedMemberId, self, true);
          characters.push({ ...linked, member: await tx.member.findUniqueOrThrow({ where: { id: linked.memberId } }) });
        }

        // Exact ids (character-ref.ts): a character whose upload carries its GUID id and has none stored yet adopts it when exactly one
        // row of this edition holds that full name on that realm; a row that already has an id is never touched.
        {
          const editionRows = characters.filter((character) => character.gameEdition === gameEditionOf(guild ?? {}));
          const idIndex = indexCharacters(editionRows);
          for (const entry of [...(snapshot.character ? [snapshot.character] : []), ...snapshot.alts]) {
            const id = parseWowId(entry.id);
            if (id === null) continue;
            const found = resolveCharacter(idIndex, { id, name: entry.name });
            if (found.kind !== "match" || !found.adopt || found.row.realm !== entry.realm) continue;
            if (!await adoptWowId(tx, "character", found.row.id, id)) continue;
            found.row.wowId = id;
            addToIndex(idIndex, found.row);
          }
        }

        // Who uploaded and who is linked to whom: an unchanged section is skipped only while both hold.
        const uploader = imported.pairedMemberId ?? imported.createdBy;
        const links = sectionHash([resetAt?.toISOString() ?? null, ...characters.map((character) => `${character.id}:${character.memberId}:${character.name}:${character.realm}`).sort()]);
        const unchangedSections: string[] = [];
        const changed = (section: string, value: unknown) => {
          const key = `${guildId}|${uploader}|${section}`;
          const hash = sectionHash([links, value]);
          const last = sectionMemory.get(key);
          if (last && last.hash === hash && Date.now() - last.at < SECTION_MEMORY_MS) { unchangedSections.push(section); return false; }
          applied.push([key, hash]);
          return true;
        };

        // Each addon export carries the officer's WHOLE ledger, not just new
        // entries. Entries are keyed `addon:<ref>` and skipped when already
        // imported, so re-importing next week doesn't double everyone's EP/GP.
        // (5 Dec 2026, audit 2 Dec) An entry without a ref is refused and counted (`noRef`): its old per-import key credited it
        // again on every import and dropped a second one for the same character. Current companions always send a ref; a ref
        // derived now would credit old ref-less entries once more.
        const ledgerRef = (item: { sourceRef?: string | undefined }) => `addon:${item.sourceRef}`;
        const dkpLines = snapshot.transactions.filter((item) => item.sourceRef);
        const epgpLines = snapshot.epgpTransactions.filter((item) => item.sourceRef);
        const noRef = snapshot.transactions.length - dkpLines.length + snapshot.epgpTransactions.length - epgpLines.length;
        const candidateRefs = [...dkpLines, ...epgpLines].map(ledgerRef);
        const [existingDkp, existingEpgp] = await Promise.all([
          tx.dkpTransaction.findMany({ where: { guildId, sourceRef: { in: candidateRefs } }, select: { sourceRef: true } }),
          tx.epgpTransaction.findMany({ where: { guildId, sourceRef: { in: candidateRefs } }, select: { sourceRef: true } })
        ]);
        const alreadyImported = new Set([...existingDkp, ...existingEpgp].map((row) => row.sourceRef));
        let skipped = 0;
        const held: HeldRow[] = [];
        const importedRefs: string[] = [];
        const heldStore = (tx as Partial<Pick<typeof tx, "addonHeldEntry">>).addonHeldEntry;
        const knownHeld = heldStore ? await heldStore.findMany({ where: { guildId }, select: { kind: true, sourceRef: true, dismissedAt: true } }) : [];
        const dismissed = (kind: HeldRow["kind"]) => new Set(knownHeld.filter((row) => row.kind === kind && row.dismissedAt).map((row) => row.sourceRef));
        const dismissedDkp = dismissed("DKP"), dismissedEpgp = dismissed("EPGP");

        const dkpRows: Prisma.DkpTransactionCreateManyInput[] = [];
        for (const item of dkpLines) {
          const sourceRef = ledgerRef(item);
          if (alreadyImported.has(sourceRef) || dismissedDkp.has(sourceRef)) { skipped++; continue; }
          const character = ledgerOwner(characters, item.character, item.realm);
          if (character === "shared") { held.push({ kind: "DKP", sourceRef, character: item.character, reason: "SHARED_FIRST_NAME", detail: `${signed(item.amount)} DKP - ${item.reason}` }); continue; }
          if (!character) { held.push({ kind: "DKP", sourceRef, character: item.character, reason: "UNLINKED", detail: `${signed(item.amount)} DKP - ${item.reason}` }); continue; }
          alreadyImported.add(sourceRef);
          importedRefs.push(sourceRef);
          dkpRows.push({
            guildId,
            memberId: character.memberId,
            amount: item.amount,
            type: DkpTransactionType.IMPORT,
            reason: item.reason,
            sourceRef,
            createdBy: appliedBy
          });
        }
        // One insert for all new rows, not one per row.
        const transactions = await createRows<Prisma.DkpTransactionCreateManyInput, DkpTransaction>(tx.dkpTransaction as never, dkpRows);
        const epgpTransactions = [];
        const poolIds = [...new Set(snapshot.epgpTransactions.flatMap((item) => item.coreId ? [item.coreId] : []))];
        const validPools = poolIds.length ? await tx.raidCore.findMany({ where: { guildId, id: { in: poolIds }, separatePool: true }, select: { id: true } }) : [];
        const validPoolIds = new Set(validPools.map((pool) => pool.id));
        // Entries voided in game (/guilded void): one not imported yet never is; one already in
        // the ledger gets a reversal, once (the same guard /lead epgp reverse uses).
        const voidedRefs = epgpLines.filter((item) => item.voided).map(ledgerRef);
        let voided = 0;
        if (voidedRefs.length) {
          const originals = await tx.epgpTransaction.findMany({ where: { guildId, sourceRef: { in: voidedRefs } } });
          const reversed = new Set((originals.length ? await tx.epgpTransaction.findMany({
            where: { guildId, sourceRef: { in: originals.map((row) => `reversal:${row.id}`) } }, select: { sourceRef: true }
          }) : []).map((row) => row.sourceRef));
          for (const original of originals) {
            if (reversed.has(`reversal:${original.id}`)) continue;
            await tx.epgpTransaction.create({
              data: {
                guildId, memberId: original.memberId, coreId: original.coreId ?? null,
                epAmount: -original.epAmount || 0, gpAmount: -original.gpAmount || 0,
                type: "REVERSAL", reason: `Voided in game: ${original.reason}`.slice(0, 200),
                sourceRef: `reversal:${original.id}`, createdBy: appliedBy
              }
            });
            voided++;
          }
        }
        const epgpRows: Prisma.EpgpTransactionCreateManyInput[] = [];
        for (const item of epgpLines) {
          const sourceRef = ledgerRef(item);
          if (item.voided) { importedRefs.push(sourceRef); continue; }
          if (alreadyImported.has(sourceRef) || dismissedEpgp.has(sourceRef)) { skipped++; continue; }
          const detail = `${[item.epAmount ? `${signed(item.epAmount)} EP` : "", item.gpAmount ? `${signed(item.gpAmount)} GP` : ""].filter(Boolean).join(", ")} - ${item.reason}`;
          const hold = (reason: HeldReason) => held.push({ kind: "EPGP", sourceRef, character: item.character, reason, detail });
          if (item.coreId && !validPoolIds.has(item.coreId)) { hold("UNKNOWN_POOL"); continue; }
          if (settings?.coreLootOnly && !item.coreId) { hold("NO_CORE"); continue; }
          // WoW Forever, 8.5: a pre-8.5 first name goes to the member when all its characters are theirs.
          const character = ledgerOwner(characters, item.character, item.realm);
          if (character === "shared") { hold("SHARED_FIRST_NAME"); continue; }
          if (!character) { hold("UNLINKED"); continue; }
          alreadyImported.add(sourceRef);
          importedRefs.push(sourceRef);
          epgpRows.push({
            guildId,
            memberId: character.memberId,
            coreId: item.coreId ?? null,
            epAmount: item.epAmount,
            gpAmount: item.gpAmount,
            type: item.type as EpgpTransactionType,
            reason: item.reason,
            sourceRef,
            createdBy: appliedBy
          });
        }
        epgpTransactions.push(...await createRows<Prisma.EpgpTransactionCreateManyInput, EpgpTransaction>(tx.epgpTransaction as never, epgpRows));

        // Everyone the addons have revealed (the exporter and every guildmate
        // whose digest reached them): linked characters are refreshed (class,
        // race, level, spec, professions), the rest are remembered as
        // unclaimed until they are linked. Never creates a linked character.
        const discoveredEntries = [...(snapshot.character ? [snapshot.character] : []), ...snapshot.alts, ...snapshot.characters];
        const discovery = changed("characters", discoveredEntries)
          ? await applyDiscoveredCharacters(tx, guildId, discoveredEntries, characters)
          : { refreshed: 0, discovered: 0 };

        // Readiness is best-effort: an unlinked character shouldn't block the
        // DKP/EPGP transactions in the same import from being applied.
        sec("ledger-discovery");
        const readinessSnapshots = [];
        const readiness = changed("readiness", snapshot.readiness) ? snapshot.readiness : [];
        // Which of these checks are stored already, in one query instead of one per entry.
        const readinessIds = [...new Set(readiness.flatMap((entry) => { const character = findCharacter(characters, entry.character, entry.realm); return character && entry.inspectedAt ? [character.id] : []; }))];
        const storedChecks = readinessIds.length && typeof tx.inspectedCharacterSnapshot.findMany === "function"
          ? new Set((await tx.inspectedCharacterSnapshot.findMany({ where: { characterId: { in: readinessIds }, source: snapshot.source }, select: { characterId: true, inspectedAt: true } }) ?? [])
            .map((row) => `${row.characterId}|${row.inspectedAt.toISOString()}`))
          : null;
        for (const entry of readiness) {
          const character = findCharacter(characters, entry.character, entry.realm);
          if (!character) continue;
          await touchLastSeen(tx, character.id, entry.inspectedAt ?? new Date(snapshot.exportedAt));

          await syncProfessionSnapshot(tx, guildId, character, entry.professions, entry.professionsComplete === true, entry.professionsAt ?? entry.inspectedAt ?? new Date(snapshot.exportedAt));

          // An officer's export repeats every guildmate's last digest on each upload: the same
          // check (same character, same moment) is stored once, not once per upload.
          if (entry.inspectedAt && storedChecks?.has(`${character.id}|${entry.inspectedAt.toISOString()}`)) continue;
          if (entry.inspectedAt && !storedChecks && typeof tx.inspectedCharacterSnapshot.findFirst === "function"
            && await tx.inspectedCharacterSnapshot.findFirst({ where: { characterId: character.id, inspectedAt: entry.inspectedAt, source: snapshot.source }, select: { id: true } })) continue;

          readinessSnapshots.push(await tx.inspectedCharacterSnapshot.create({
            data: {
              characterId: character.id,
              memberId: character.memberId,
              source: snapshot.source,
              inspectedAt: entry.inspectedAt ?? new Date(snapshot.exportedAt),
              status: deriveReadinessStatus(entry.findings),
              itemLevel: entry.itemLevel ?? null,
              rawPayload: JSON.parse(JSON.stringify(entry)),
              items: {
                create: entry.items.map((item) => ({
                  slot: item.slot,
                  itemName: item.itemName,
                  itemId: item.itemId ?? null,
                  itemLevel: item.itemLevel ?? null,
                  durability: item.durability ?? null,
                  enchants: {
                    create: item.enchants.map((enchant) => ({
                      slot: enchant.slot,
                      name: enchant.name,
                      enchantId: enchant.enchantId ?? null
                    }))
                  }
                }))
              },
              consumables: {
                create: entry.consumables.map((consumable) => ({
                  name: consumable.name,
                  quantity: consumable.quantity,
                  category: consumable.category ?? null
                }))
              },
              findings: {
                create: entry.findings.map((finding) => ({
                  code: finding.code,
                  severity: finding.severity,
                  message: finding.message
                }))
              }
            }
          }));
        }

        sec("readiness");
        // Attunements are self- or officer-reported, not financial — same
        // best-effort matching as readiness.
        const attunements = [];
        for (const entry of changed("attunements", snapshot.attunements) ? snapshot.attunements : []) {
          const character = findCharacter(characters, entry.character, entry.realm);
          if (!character) continue;
          attunements.push(await tx.characterAttunement.upsert({
            where: { characterId_name: { characterId: character.id, name: entry.name } },
            create: { characterId: character.id, name: entry.name, completed: entry.completed, source: snapshot.source, completedAt: new Date() },
            update: { completed: entry.completed, source: snapshot.source, completedAt: new Date() }
          }));
        }

        sec("attunements");
        // The officer's last /guilded consumes scan: newest result per character wins.
        let consumables = 0;
        if (snapshot.consumeScan) {
          const scan = snapshot.consumeScan;
          for (const scanned of scan.players) {
            // (Forever 1.60.1) A scan without a realm lands on the row this character already has, whatever its old realm was.
            const known = scanned.realm === "" ? await tx.consumableCheck.findFirst({ where: { guildId, character: scanned.character }, select: { realm: true } }) : null;
            const player = known ? { ...scanned, realm: known.realm } : scanned;
            const existing = await tx.consumableCheck.findUnique({
              where: { guildId_character_realm: { guildId, character: player.character, realm: player.realm } }
            });
            if (existing && existing.scannedAt >= scan.at) continue;
            const data = {
              flask: player.flask ?? null, elixirs: player.elixirs, food: player.food ?? null,
              weapon: player.weapon ?? null, scannedAt: scan.at, scannedBy: scan.by
            };
            await tx.consumableCheck.upsert({
              where: { guildId_character_realm: { guildId, character: player.character, realm: player.realm } },
              create: { guildId, character: player.character, realm: player.realm, ...data },
              update: data
            });
            consumables++;
          }
        }

        sec("consumables");
        // The soft-reserve list from the addon replaces the bot's copy when it is newer.
        const reserves = await applyReserves(tx, guildId, snapshot.reserves);

        // Prices officers set in game: kept unless Discord changed that price more recently.
        const itemPrices = await applyAddonItemPrices(tx, guildId, snapshot.itemPrices, settings?.coreLootOnly ?? false);

        // Who can craft what, and profession cooldowns.
        const recipeInput = { recipes: snapshot.recipes, recipeNames: snapshot.recipeNames, cooldowns: snapshot.cooldowns };
        const crafting = changed("recipes", recipeInput)
          ? await applyRecipeData(tx, guildId, recipeInput)
          : { recipeSets: 0, recipes: 0, cooldownSets: 0 };

        sec("reserves-prices-recipes");
        // In-game calendar events -> which Discord raid, who answered (the signups are made after this commits).
        // (11 Dec 2026) Events with no Discord raid get one made by the bot (a core's when the event names one, else an open raid).
        const calendarScan = snapshot.calendarEvents.length > 0 || snapshot.calendarScannedAt ? {
          scanAt: snapshot.calendarScannedAt ?? new Date(snapshot.exportedAt), confirmed: !!snapshot.calendarScannedAt,
          cores: await tx.raidCore.findMany({ where: { guildId, archivedAt: null }, select: { id: true, name: true } })
        } : undefined;
        // (14 Dec 2026) An in-game hour means that hour in the server's time zone, not realm time (calendar-time.ts).
        const calendarEvents = snapshot.calendarEvents.map((event) => ({ ...event, startsAt: calendarEventInstant(event, settings?.timezone) }));
        const calendarPlan = await planCalendarSync(tx, guildId, calendarEvents,
          characters.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId })), new Date(), calendarScan);

        // Raid answers given in game (Signups page): only for the exporter's own characters, applied after
        // this commits. The latest change wins per member (services/signup-answers).
        const own = [...(snapshot.character ? [snapshot.character] : []), ...snapshot.alts].map(character => ({ name: character.name, realm: character.realm }));
        // (31 Dec 2026) And the answers guildmates gave in game that an officer's addon heard (Modules/SignupSync.lua): a member's own upload
        // never carries them (personalSnapshot). The sender is the one the game named, and the latest change still wins.
        const linkedNames = characters.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId }));
        const signupJobs = mergeSignupJobs(
          planSignupAnswers(snapshot.signupAnswers.filter(answer => findCharacter(own, answer.character, answer.realm)), linkedNames, snapshot.personal === true),
          snapshot.personal ? [] : planSignupAnswers(snapshot.relayedAnswers ?? [], linkedNames, true));
        // (23 Dec 2026) Group finder answers given in game (Groups page), same rule: own characters only, applied after this commits.
        const groupJobs = planGroupAnswers((snapshot.groupAnswers ?? []).filter(answer => findCharacter(own, answer.character, answer.realm)),
          characters.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId })));
        // (23 Dec 2026) New groups posted in game (Guild groups page "Post a group"): own characters only, one job per request, posted after this commits.
        const groupPostJobs = planGroupPosts((snapshot.groupPosts ?? []).filter(post => findCharacter(own, post.character, post.realm)),
          characters.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId })));

        // (24 Dec 2026) Raid supplies promised in game (Modules/RaidSupplies.lua): own characters only, applied after this commits.
        const supplyJobs = planSupplyAnswers((snapshot.supplyAnswers ?? []).filter(answer => findCharacter(own, answer.character, answer.realm)),
          characters.map((character) => ({ name: character.name, realm: character.realm, memberId: character.memberId })));

        // In-game raid presence -> Discord raid attendance (best effort, like
        // readiness: an unmatched raid or character doesn't block the import).
        const raids = await applyRaidAttendance(tx, guildId, snapshot.raids, characters, appliedBy);
        const raidIds = new Map(raids.filter((raid) => raid.matchedRaidId).map((raid) => [raid.ref, raid.matchedRaidId as string]));
        const loot = await applyAddonLoot(tx, guildId, snapshot.loot, characters, raidIds, appliedBy, settings?.coreLootOnly ?? false, dismissed("LOOT"));
        for (const row of loot.held) held.push({ kind: "LOOT", sourceRef: row.ref, character: row.character, reason: "NO_CORE_RAID", detail: `${row.item}${row.gp ? ` (${row.gp} GP)` : ""}`.slice(0, 200) });

        sec("calendar-raids-loot");
        // What is waiting is remembered (and shown with /setup import held); what went through, or was
        // voided, leaves the list.
        const known = new Set(knownHeld.map((row) => `${row.kind}:${row.sourceRef}`));
        const newlyHeld = held.filter((row) => !known.has(`${row.kind}:${row.sourceRef}`));
        if (heldStore) {
          const now = new Date();
          for (const row of held) {
            const data = { character: row.character.slice(0, 100), reason: row.reason, detail: row.detail.slice(0, 200), lastSeenAt: now };
            await heldStore.upsert({
              where: { guildId_kind_sourceRef: { guildId, kind: row.kind, sourceRef: row.sourceRef } },
              create: { guildId, kind: row.kind, sourceRef: row.sourceRef, ...data }, update: data
            });
          }
          const cleared = [...importedRefs, ...loot.recordedRefs].filter((ref) => knownHeld.some((row) => row.sourceRef === ref && !row.dismissedAt));
          if (cleared.length) await heldStore.deleteMany({ where: { guildId, dismissedAt: null, sourceRef: { in: cleared } } });
        }
        // Guildmates who linked since their run was stored get their credit now (held credit).
        await creditHeldRunPlayers(tx, guildId, characters, appliedBy);
        const dungeons = earlyDungeons ?? await importDungeonRuns(tx, guildId, snapshot.dungeonRuns, characters.map(runCharacter), appliedBy, importId, undefined, { guildPlayersOnly: true });
        const battlegrounds = await importBattlegroundReports(tx, guildId, imported.pairedMemberId, snapshot.battlegroundReports);
        // Duels and milestones come only from a paired member's own companion (never an officer's whole-guild upload).
        const guildEdition = gameEditionOf(guild ?? {});
        // (9.5.12) An unsigned companion's reported characters (device-member.ts) are duel opponents too, so a duel against one counts from this side.
        const duelists = [...characters.map((character) => ({ id: character.id, name: character.name, realm: character.realm, memberId: character.memberId, level: character.level, wowId: character.wowId ?? null })),
          ...(snapshot.duelResults.length && (tx as { deviceCharacter?: unknown }).deviceCharacter ? await reportedDuelRows(tx, guildId, characters) : [])];
        const duels = await importDuelResults(tx, guildId, guildEdition, imported.pairedMemberId, duelists, snapshot.duelResults);
        // Duels against players outside the guild (an addon that records them): the paired member's own reports only.
        if (snapshot.externalDuels.length && imported.pairedMemberId && (tx as { publicDuel?: unknown }).publicDuel) {
          await recordGlobalDuels(tx, { reporterKey: `member:${imported.pairedMemberId}`, guildId, guildName: guild?.wowSpace?.name ?? null, guildRealm: guild?.wowSpace?.realm ?? null }, snapshot.externalDuels);
        }
        // The same counted duels also feed the global duel ladder (public from 1 December 2026; nothing reads it before). Hidden and test members are left out.
        if (duels.fresh.length && imported.pairedMemberId && (tx as { publicDuel?: unknown }).publicDuel) {
          const hidden = new Set(characters.filter((character) => character.member && (character.member.raceHidden || character.member.isTest)).map((character) => character.memberId));
          await mirrorGuildDuels(tx, { guildId, guildName: guild?.wowSpace?.name ?? null, realm: guild?.wowSpace?.realm ?? "", reporterMemberId: imported.pairedMemberId, hidden,
            classOf: (memberId, name) => characters.find((character) => character.memberId === memberId && character.name.toLowerCase() === name.toLowerCase())?.className ?? null }, duels.fresh);
        }
        const milestones = await importMilestones(tx, guildId, guildEdition, imported.pairedMemberId, characters.filter((character) => character.memberId === imported.pairedMemberId), snapshot.milestones);

        sec("held-dungeons-duels");
        await tx.addonImport.update({
          where: { id: imported.id },
          // Everything in the payload is now in the ledger tables; only a summary stays (checksum and source
          // remain on the row for duplicate detection). Raw payloads were ~97% of the database JSON (9 Nov 2026).
          data: { status: "APPLIED", payload: compactPayload(imported.payload) }
        });
        // The import and its public refresh requests commit together. A process crash
        // between commit and followUpImport cannot leave the display stale forever.
        if (settings?.dungeonLeaderboardChannelId) await enqueueDiscordJob(tx, guildId, "dungeon-board", "DUNGEON_BOARD");
        if (duels.recorded && settings?.duelBoardEnabled && settings.duelBoardChannelId) await enqueueDiscordJob(tx, guildId, "duel-board", "DUEL_BOARD");
        if (settings?.craftChannelId) await enqueueDiscordJob(tx, guildId, "professions", "PROFESSIONS");
        if (settings?.characterSignups && (readinessSnapshots.length || discovery.refreshed)) {
          const ids = new Set(readinessSnapshots.map(row => row.characterId));
          for (const entry of [...(snapshot.character ? [snapshot.character] : []), ...snapshot.alts, ...snapshot.characters]) {
            const character = findCharacter(characters, entry.name, entry.realm);
            if (character) ids.add(character.id);
          }
          await queueCharacterDisplayRefresh(tx, guildId, [...ids]);
        }
        if (signupJobs.length) await enqueueDiscordJob(tx, guildId, `signup-answers:${imported.id}`, "SIGNUP_ANSWERS", { answers: JSON.parse(JSON.stringify(signupJobs)) });
        if (groupJobs.length) await enqueueDiscordJob(tx, guildId, `group-answers:${imported.id}`, "GROUP_ANSWERS", { answers: JSON.parse(JSON.stringify(groupJobs)) });
        if (supplyJobs.length) await enqueueDiscordJob(tx, guildId, `supply-answers:${imported.id}`, "SUPPLY_ANSWERS", { answers: JSON.parse(JSON.stringify(supplyJobs)) });
        if (groupPostJobs.length) await enqueueGroupPosts(tx, guildId, groupPostJobs);
        if (calendarPlan.matches.length) await enqueueDiscordJob(tx, guildId, `calendar:${imported.id}`, "CALENDAR", { plan: JSON.parse(JSON.stringify(calendarPlan)) });
        if (Date.now() - applyStarted > 3_000) { sec("enqueue"); console.info(`import-apply-sections import=${imported.id.slice(-8)} total=${Date.now() - applyStarted} ${sections.join(",") || "-"}`); }
        return {
          import: imported, transactions, epgpTransactions, readinessSnapshots, attunements, consumables, reserves, itemPrices, crafting, calendarPlan, discovery, raids, loot, dungeons, battlegrounds, duels, milestones, skipped,
          duelCards: duels.fresh.length && settings?.duelCardsEnabled && settings.duelBoardChannelId ? { edition: guildEdition, lang: asLang(settings.language), fresh: duels.fresh, classRows: characters.map((character) => ({ name: character.name, displayName: (character as { displayName?: string | null }).displayName ?? null, className: (character as { className?: string | null }).className ?? null })) } : null,
          voided, held: { rows: held, fresh: newlyHeld.length }, noRef, unchangedSections,
          rejected: noRef ? [...snapshot.rejected, { section: "ledger", label: `${noRef} ledger line(s)`, reason: "no ledger ref: refused, so a later import cannot credit it twice" }] : snapshot.rejected
        };
        });
      }, { timeout: 60_000, maxWait: 15_000 });
      // 9.3: the duel cards are prepared after the import committed (they read the duel history), never under its lock.
      if (result.duelCards) {
        const plan = result.duelCards;
        // Tried twice: the import is already committed, so one failed attempt must not lose the cards.
        for (let attempt = 1; attempt <= 2; attempt++) {
          try { await queueDuelCards(database, guildId, plan.edition, plan.lang, plan.fresh, buildClassBook(plan.classRows), fullNameBook(plan.classRows)); break; }
          catch (error) { console.error(`Could not queue duel cards (attempt ${attempt})`, error); if (attempt === 1) await new Promise(resolve => setTimeout(resolve, 2_000)); }
        }
      }
      const now = Date.now();
      for (const [key, hash] of applied) {
        sectionMemory.delete(key);
        sectionMemory.set(key, { hash, at: now });
      }
      while (sectionMemory.size > MAX_SECTION_MEMORY) {
        const oldest = sectionMemory.keys().next().value;
        if (oldest === undefined) break;
        sectionMemory.delete(oldest);
      }
      return result;
    }
  };
}
