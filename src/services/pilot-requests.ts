import { mkdir, readFile, rename, rm, stat, writeFile, chown } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, type ButtonInteraction, type Client, type Guild, MessageFlags } from "discord.js";
import { editPilotApprovals, pilotFilePolicy, pilotInvite } from "./pilot-admin.js";

export const PILOT_REQUEST_PREFIX = "pilot-request:";
// pending: waiting with no access; lite: waiting with the Lite command set (both await a decision).
// activeAt/warnedAt (ms): last command use on a Lite server, and when it was told it is idle.
// since (ms): when the server got Lite, for automatic approval.
// removed: the bot left after the owner took the approval away. held: the owner took it away, so
// only the owner gives it back; no automatic approval applies, also after a restart or a new invite.
type Request = { nonce: string; name: string; status: "pending" | "lite" | "blocked" | "approved" | "removed"; messageId?: string; activeAt?: number; warnedAt?: number; since?: number; held?: true };
const DAY = 24 * 60 * 60 * 1000;
export const LITE_IDLE_WARN_MS = 30 * DAY, LITE_IDLE_LEAVE_MS = 7 * DAY;
// Automatic approval needs a command used this recently: a set-up but abandoned server waits.
export const AUTO_APPROVE_ACTIVE_MS = 7 * DAY;
// Command use is saved at most this often per server, so busy Lite servers don't rewrite the file.
const TOUCH_SAVE_MS = 6 * 60 * 60 * 1000;
type State = Record<string, Request>;
type Options = { enabled: boolean; allows: (id: string) => boolean; replace: (ids: string[]) => void;
  // Every approved server, so restore() can note them: one missing from the env file later was revoked.
  approved?: () => readonly string[];
  // How many waiting servers get Guilded Lite (default 0: none), and where the running bot keeps that list.
  liteLimit?: number; replaceLite?: (ids: string[]) => void;
  activate: (guild: Guild) => Promise<void>;
  // Re-registers a demoted server's commands as Guilded Lite's (owner console). Must not throw.
  demote?: (guild: Guild) => Promise<void>;
  // Tells the approved server's owner (true when the message was delivered). Must not throw.
  welcome?: (guild: Guild) => Promise<boolean>;
  // Tells an idle Lite server it will be left (true when delivered). Must not throw.
  warnIdle?: (guild: Guild) => Promise<boolean>;
  // Approves a Lite server by itself after `days` on Lite, once it has `members` Discord members,
  // ran /setup start (`ready`) and used a command in the last 7 days. The owner's Block button
  // stays the veto until then. days 0 (the default) keeps every approval manual.
  // instant (owner, 12 December 2026: "auto approve automatically, no days to wait"): every new or
  // waiting server is approved at once, with no wait, member count or /setup condition; only
  // HOSTED_GUILD_LIMIT and the owner's Block still apply.
  autoApprove?: { days: number; members: number; instant?: boolean; ready: (guildId: string) => Promise<boolean> };
  envPath?: string; statePath?: string; now?: () => number };

// Local state avoids waking Postgres for admission checks and survives normal deploys.
// Only this single bot process handles decisions; the CLI remains an emergency override.
export function createPilotRequests(client: Client, options: Options) {
  const envPath = options.envPath ?? ".env.local", statePath = options.statePath ?? "backups/pilot-requests.json";
  const now = options.now ?? Date.now;
  const touched = new Map<string, number>();
  let ownerId: string | undefined, queue = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const task = queue.then(fn); queue = task.then(() => undefined, () => undefined); return task;
  };
  const owner = async () => {
    if (!ownerId) {
      const app = await client.application!.fetch();
      ownerId = app.owner && ("ownerId" in app.owner ? app.owner.ownerId : app.owner.id) || undefined;
      if (!ownerId) throw new Error("Cannot resolve the Discord application owner for pilot approvals.");
    }
    return ownerId;
  };
  const load = async (): Promise<State> => {
    try { return JSON.parse(await readFile(statePath, "utf8")) as State; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}; throw error; }
  };
  const open = (request?: Request) => request?.status === "pending" || request?.status === "lite";
  const syncLite = (state: State) => options.replaceLite?.(Object.entries(state).filter(([, row]) => row.status === "lite").map(([id]) => id));
  // Forgets a server the bot left, unless the owner had taken its approval away.
  const drop = (state: State, id: string) => {
    const row = state[id]!;
    if (row.held) state[id] = { nonce: randomUUID(), name: row.name, status: "removed" }; else delete state[id];
  };
  const save = async (state: State) => {
    await mkdir(dirname(statePath), { recursive: true, mode: 0o700 });
    const temp = `${statePath}.${randomUUID()}.tmp`;
    try { await writeFile(temp, JSON.stringify(state), { flag: "wx", mode: 0o600 }); await rename(temp, statePath); }
    finally { await rm(temp, { force: true }); }
    syncLite(state);
  };
  // Saves an edited env file, keeping its mode and owner, and applies its approvals. Run inside serial().
  const writeApprovals = async (source: string, next: string) => {
    const info = await stat(envPath), temp = `${envPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, next, { flag: "wx", mode: info.mode & 0o777 });
      if (process.platform !== "win32") await chown(temp, info.uid, info.gid);
      if (await readFile(envPath, "utf8") !== source) throw new Error("Configuration changed; try again.");
      await rename(temp, envPath);
    } finally { await rm(temp, { force: true }); }
    options.replace(pilotFilePolicy(next).guildIds);
  };
  // Takes an approval away (throws for the owner's primary server). Run inside serial().
  const revoke = async (id: string) => {
    const source = await readFile(envPath, "utf8");
    await writeApprovals(source, editPilotApprovals(source, "revoke", id));
  };
  // Writes the approval to the env file and activates the server. Run inside serial().
  // "full": HOSTED_GUILD_LIMIT reached, nothing changed. The request is saved as approved.
  const approve = async (id: string, state: State, request: Request): Promise<"full" | { guild?: Guild; activated: boolean; welcomed: boolean | null; source: string }> => {
    const source = await readFile(envPath, "utf8");
    let next: string;
    try { next = editPilotApprovals(source, "approve", id); }
    catch (error) {
      if (error instanceof Error && error.message.includes("HOSTED_GUILD_LIMIT")) return "full";
      throw error;
    }
    await writeApprovals(source, next);
    // Its request message is settled (new nonce): only the automatic approval's own message can still block.
    request.status = "approved"; request.nonce = randomUUID(); delete request.held; delete request.messageId; await save(state);
    const guild = client.guilds.cache.get(id);
    if (!guild) return { activated: false, welcomed: null, source: next };
    try { await options.activate(guild); }
    catch { return { guild, activated: false, welcomed: null, source: next }; }
    const welcomed = options.welcome ? await options.welcome(guild).catch(() => false) : null;
    return { guild, activated: true, welcomed, source: next };
  };
  const blockButton = (id: string, request: Request) => new ButtonBuilder().setCustomId(`${PILOT_REQUEST_PREFIX}block:${id}:${request.nonce}`).setLabel("Bloquer / Block").setStyle(ButtonStyle.Danger);
  // Tells the owner a server was approved by itself, with a Block button. Must not throw.
  const notifyAuto = async (state: State, request: Request, guild: Guild, activated: boolean) => {
    try {
      const user = await client.users.fetch(await owner());
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(blockButton(guild.id, request));
      const message = await user.send({ content: `**Guilded — approbation automatique / automatic approval**\nServeur / Server: **${escapeMarkdown(request.name).slice(0, 200)}**\nID: \`${guild.id}\`\nMembres / Members: ${guild.memberCount}\n${activated ? "Activé. / Activated." : "Configuration Discord à réessayer au redémarrage. / Discord setup will retry on restart."}\nBloquer retire l’accès, fait quitter le serveur et empêche les nouvelles demandes. / Block takes access away, leaves the server and suppresses repeat requests.\nRetirer sans bloquer / Take away without blocking: \`npm run pilot -- revoke ${guild.id}\``, components: [row], allowedMentions: { parse: [] } });
      request.messageId = message.id; await save(state);
    } catch { /* closed DMs: /guilded-console can still move or remove the server */ }
  };
  const autoDate = (request: Request) => !request.held && options.autoApprove && options.autoApprove.days > 0 && request.status === "lite"
    ? new Date((request.since ?? now()) + options.autoApprove.days * DAY).toISOString().slice(0, 10) : null;
  return {
    /** Loads the Lite list at startup, before commands are registered, and notes who is approved. */
    restore() { return serial(async () => {
      if (!options.enabled) return;
      const state = await load();
      let changed = false;
      for (const id of options.approved?.() ?? []) {
        const known = state[id];
        // A block stays on file under a command line approval, for the day that approval is revoked.
        if (known?.status === "approved" || known?.status === "blocked") continue;
        state[id] = { nonce: randomUUID(), name: known?.name ?? client.guilds.cache.get(id)?.name ?? id, status: "approved" }; changed = true;
      }
      syncLite(state);
      if (changed) await save(state);
    }); },
    /** The bot left (or was removed from) a waiting server: free its slot; a rejoin asks again (and waits for the owner if they had taken its approval away). */
    forget(guildId: string) { return serial(async () => {
      if (!options.enabled) return;
      const state = await load();
      if (!open(state[guildId])) return;
      drop(state, guildId); await save(state);
    }); },
    /** Owner console, after leaving a server: takes its approval away, so a new invite waits for the owner. */
    remove(guildId: string, name: string) { return serial(async () => {
      if (!options.enabled) return;
      if (options.allows(guildId)) await revoke(guildId);
      const state = await load();
      if (state[guildId]?.status === "blocked") return;
      state[guildId] = { nonce: randomUUID(), name, status: "removed" }; await save(state);
    }); },
    /** A command was used on a Lite server: it is not idle. Cheap to call on every interaction. */
    touch(guildId: string) {
      const at = now();
      if (!options.enabled || at - (touched.get(guildId) ?? 0) < TOUCH_SAVE_MS) return Promise.resolve();
      touched.set(guildId, at);
      return serial(async () => {
        const state = await load(), request = state[guildId];
        if (request?.status !== "lite") return;
        request.activeAt = at; delete request.warnedAt; await save(state);
      });
    },
    /** Hourly: warn Lite servers idle for 30 days, and leave those still idle 7 days after the warning. */
    sweepIdle() { return serial(async () => {
      if (!options.enabled) return;
      const state = await load(), at = now();
      let changed = false;
      for (const [id, request] of Object.entries(state)) {
        if (request.status !== "lite" || options.allows(id)) continue;
        const guild = client.guilds.cache.get(id);
        if (!guild) continue;
        // Entries from before idle tracking start their 30 days now.
        if (request.activeAt === undefined) { request.activeAt = at; changed = true; continue; }
        if (request.warnedAt !== undefined && at - request.warnedAt >= LITE_IDLE_LEAVE_MS) {
          // Dropped (not blocked) first, so GuildDelete has nothing to do and a later invite asks again.
          drop(state, id); await save(state); changed = false;
          await guild.leave();
        } else if (request.warnedAt === undefined && at - request.activeAt >= LITE_IDLE_WARN_MS) {
          await options.warnIdle?.(guild).catch(() => false);
          request.warnedAt = at; changed = true;
        }
      }
      if (changed) await save(state);
    }); },
    /** Hourly: approves Lite servers that meet autoApprove's conditions and tells the owner. */
    sweepAutoApprove() { return serial(async () => {
      const auto = options.autoApprove;
      if (!options.enabled || !auto || (auto.days <= 0 && !auto.instant)) return;
      const state = await load(), at = now();
      let changed = false;
      for (const [id, request] of Object.entries(state)) {
        if (!(request.status === "lite" || (auto.instant && request.status === "pending")) || request.held || options.allows(id)) continue;
        const guild0 = client.guilds.cache.get(id);
        if (auto.instant && guild0) {
          const result = await approve(id, state, request);
          if (result === "full") break;
          changed = false;
          await notifyAuto(state, request, guild0, result.activated);
          continue;
        }
        // Entries from before automatic approval start their wait now.
        if (request.since === undefined) { request.since = at; changed = true; continue; }
        const guild = client.guilds.cache.get(id);
        if (!guild || at - request.since < auto.days * DAY || guild.memberCount < auto.members) continue;
        if (at - (request.activeAt ?? 0) > AUTO_APPROVE_ACTIVE_MS || !await auto.ready(id)) continue;
        const result = await approve(id, state, request);
        // No room left: the others wait as well, until the owner raises HOSTED_GUILD_LIMIT.
        if (result === "full") break;
        changed = false;
        await notifyAuto(state, request, guild, result.activated);
      }
      if (changed) await save(state);
    }); },
    /** Owner console: moves a server between full approval and Guilded Lite; returns a one-line result. */
    setTier(id: string, tier: "approved" | "lite") { return serial(async (): Promise<string> => {
      if (!options.enabled) return "The hosted pilot is off, so there are no tiers.";
      const state = await load(), request = state[id] ?? { nonce: randomUUID(), name: client.guilds.cache.get(id)?.name ?? id, status: "lite" as const, since: now(), activeAt: now() };
      if (tier === "approved") {
        if (options.allows(id)) return "Already approved.";
        state[id] = request;
        const result = await approve(id, state, request);
        if (result === "full") return "The hosting limit (HOSTED_GUILD_LIMIT) is reached; nothing changed.";
        return result.activated ? "Approved. Full commands are registered." : "Approved; Discord setup will retry on restart.";
      }
      if (!options.allows(id)) return "Already on Lite (or waiting).";
      const lite = Object.entries(state).filter(([key, row]) => row.status === "lite" && !options.allows(key)).length;
      if (lite >= (options.liteLimit ?? 0)) return "No Guilded Lite slot is free (HOSTED_LITE_LIMIT); nothing changed.";
      await revoke(id);
      state[id] = { ...request, status: "lite", since: now(), activeAt: now(), held: true }; delete state[id]!.warnedAt; await save(state);
      const guild = client.guilds.cache.get(id);
      if (guild) await options.demote?.(guild);
      return "Moved to Guilded Lite; the Lite command set is registered.";
    }); },
    request(guild: Guild) { return serial(async () => {
      if (!options.enabled || options.allows(guild.id)) return;
      const state = await load();
      if (state[guild.id]?.status === "blocked") { await guild.leave(); return; }
      let request = state[guild.id];
      if (open(request) && request?.messageId) return;
      if (!request || !open(request)) {
        // On file but no longer waiting or approved: the owner took the approval away (console or command line).
        const held = Boolean(request);
        const waiting = Object.values(state).filter(open);
        if (waiting.length >= 100) { await guild.leave(); return; }
        // Lite is granted (and saved) before the owner DM, so a closed DM never holds it back.
        // A server approved from the CLI while on Lite no longer takes a Lite slot.
        const lite = Object.entries(state).filter(([id, row]) => row.status === "lite" && !options.allows(id)).length < (options.liteLimit ?? 0);
        request = { nonce: randomUUID(), name: guild.name, status: lite ? "lite" : "pending", ...(lite ? { activeAt: now(), since: now() } : {}), ...(held ? { held: true as const } : {}) }; state[guild.id] = request;
        await save(state);
      }
      if (options.autoApprove?.instant && !request.held) {
        const result = await approve(guild.id, state, request);
        // "full": the hosting limit is reached; the owner gets the usual request DM below.
        if (result !== "full") { await notifyAuto(state, request, guild, result.activated); return; }
      }
      const full = (options.liteLimit ?? 0) > 0;
      const auto = autoDate(request);
      const autoNote = auto ? `\n\nApprobation automatique le ${auto} si le serveur a lancé /setup start, compte au moins ${options.autoApprove!.members} membres et a servi dans les 7 derniers jours. Bloque avant pour refuser.\nApproved automatically on ${auto} if the server ran /setup start, has at least ${options.autoApprove!.members} members and was used in the last 7 days. Block before then to refuse.` : "";
      const heldNote = request.held ? "\n\nTu avais retiré l’approbation de ce serveur : il attend ta décision et ne sera pas approuvé automatiquement.\nYou had taken this server’s approval away: it waits for your decision and is never approved by itself." : "";
      const user = await client.users.fetch(await owner());
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`${PILOT_REQUEST_PREFIX}approve:${guild.id}:${request.nonce}`).setLabel("Approuver / Approve").setStyle(ButtonStyle.Success),
        blockButton(guild.id, request));
      const message = await user.send({ content: `**Guilded — demande d’accès / access request**\nServeur / Server: **${escapeMarkdown(guild.name).slice(0,200)}**\nID: \`${guild.id}\`\nMembres / Members: ${guild.memberCount}\nPropriétaire / Owner ID: \`${guild.ownerId}\`\n\n${request.status === "lite"
        ? "Accès Lite accordé automatiquement (configuration, aide, FAQ, rapports de bugs, groupes de donjon, inscriptions simples). Approuver débloque tout. Bloquer fait quitter le serveur et empêche les nouvelles demandes.\nLite access granted automatically (setup, help, FAQ, bug reports, dungeon groups, basic signups). Approve unlocks everything. Block leaves the server and suppresses repeat requests."
        : `Aucun accès avant ton approbation${full ? " (places Lite complètes)" : ""}. Bloquer fait quitter le serveur et empêche les nouvelles demandes.\nNo access until you approve${full ? " (Lite slots full)" : ""}. Block leaves the server and suppresses repeat requests.`}${autoNote}${heldNote}`, components: [row], allowedMentions: { parse: [] } });
      request.messageId = message.id; await save(state);
    }); },
    async handle(interaction: ButtonInteraction) {
      if (!interaction.customId.startsWith(PILOT_REQUEST_PREFIX)) return false;
      if (!options.enabled || interaction.guildId || interaction.user.id !== await owner()) {
        await interaction.reply({ content: "Owner only / Réservé au propriétaire.", flags: MessageFlags.Ephemeral }); return true;
      }
      await interaction.deferReply();
      await serial(async () => {
        const [, action, id, nonce] = interaction.customId.split(":");
        const state = await load(), request = id ? state[id] : undefined;
        // The automatic approval's message can still block; a request message is settled once answered.
        const live = open(request) || (action === "block" && request?.status === "approved");
        if (!id || !["approve", "block"].includes(action ?? "") || !request || !live || request.nonce !== nonce || request.messageId !== interaction.message.id) {
          await interaction.editReply("Cette demande a déjà été traitée ou a expiré. / This request was already handled or is stale."); return;
        }
        if (action === "approve") {
          const result = await approve(id, state, request);
          if (result === "full") {
            await interaction.editReply(request.status === "lite"
              ? "La limite d’hébergement est atteinte. Ce serveur reste en Lite. / The hosting limit is reached. This server stays on Lite."
              : "La limite d’hébergement est atteinte. Cette demande reste en attente. / The hosting limit is reached. This request stays pending."); return;
          }
          if (!result.guild) {
            await interaction.editReply(`Approuvé / Approved. Réinviter / Reinvite: ${pilotInvite(result.source, id)}`);
          } else if (!result.activated) {
            await interaction.editReply("Approuvé. Configuration Discord à réessayer au redémarrage. / Approved; Discord setup will retry on restart."); return;
          } else {
            const note = result.welcomed === null ? ""
              : result.welcomed ? "\nLe propriétaire du serveur a reçu un message de bienvenue. / The server owner was sent a welcome message."
              : "\nMessage privé au propriétaire impossible (MP fermés ?). / Could not DM the server owner (DMs closed?).";
            await interaction.editReply(`Approuvé ! Le serveur peut utiliser /setup start. / Approved! The server can use /setup start.${note}`);
          }
        } else {
          // Never let an old pending message revoke an explicit CLI approval.
          if (request.status === "approved") { if (options.allows(id)) await revoke(id); }
          else if (pilotFilePolicy(await readFile(envPath, "utf8")).allows(id)) {
            await interaction.editReply("Déjà approuvé par le propriétaire. / Already approved by the owner."); return;
          }
          request.status = "blocked"; await save(state);
          await client.guilds.cache.get(id)?.leave();
          await interaction.editReply("Bloqué. Guilded quitte ce serveur. / Blocked. Guilded leaves this server.");
        }
        await interaction.message.edit({ components: [] }).catch(() => undefined);
      });
      return true;
    }
  };
}
