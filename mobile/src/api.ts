// The phone talks to the same companion routes as the Windows app.
// Permissions stay on the bot: this file only reads and sends what those routes already allow.

import { parseGuildMap, type GuildMap } from "./guildMap";
import { parseAlbum, type Album } from "./album";
import { parseSignupRows, type RaidSignupRow } from "./raidCounts";
import { parseSupporterMark, type SupporterMark } from "./ads/policy";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** A refused Daily Dungeon Run submission: reason is the bot's (invalid, gone, version, closed, conflict) or "error". */
export class DailyRunRefused extends ApiError {
  constructor(message: string, status: number, readonly reason: string) { super(message, status); }
}

/** The raid's sign-up deadline has passed (the server's 409 with `closed`). */
export class SignupClosedError extends ApiError {
  constructor(readonly closesAt: string | null) { super("Signups are closed for this raid.", 409); }
}

export interface Summary {
  season: string;
  ratedRunsThisWeek: number;
  guilds: number;
  topRuns: { dungeon: string; levels: string; time: string; score: number }[];
}

export function parseSummary(body: unknown): Summary {
  const row = record(body);
  if (!row || !str(row.season) || num(row.ratedRunsThisWeek) === null || num(row.guilds) === null || !Array.isArray(row.topRuns)) {
    throw new ApiError("The live board returned an unexpected answer.", 502);
  }
  return {
    season: text(row.season, 100), ratedRunsThisWeek: Math.max(0, num(row.ratedRunsThisWeek)!), guilds: Math.max(0, num(row.guilds)!),
    topRuns: row.topRuns.flatMap((value) => {
      const run = record(value);
      return run && str(run.dungeon) && num(run.score) !== null ? [{ dungeon: text(run.dungeon, 100), levels: text(run.levels, 40), time: text(run.time, 40), score: num(run.score)! }] : [];
    }).slice(0, 20)
  };
}

/** Shared bounded transport: a stalled mobile connection must not trap a screen. */
export async function fetchBounded(url: string | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  catch (error) {
    if (controller.signal.aborted) throw new ApiError("The request timed out. Please try again.", 0);
    throw error;
  } finally { clearTimeout(timer); }
}

export async function readTextBounded(response: Response): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([response.text(), new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new ApiError("The response timed out. Please try again.", 0)), 15_000);
    })]);
  } finally { clearTimeout(timer); }
}

/** GET a public JSON answer with the 15 s bounds on both the request and the body, so no screen spins forever. */
export async function getJsonBounded(url: string | URL, init: RequestInit = {}): Promise<unknown> {
  const response = await fetchBounded(url, { ...init, headers: { accept: "application/json", ...(init.headers as Record<string, string> | undefined) } });
  if (!response.ok) throw new ApiError(response.status === 404 ? "Not found." : `The server answered ${response.status}.`, response.status);
  const text = await readTextBounded(response);
  try { return JSON.parse(text) as unknown; }
  catch { throw new ApiError("The server answer was not understood.", 502); }
}

export function apiOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new ApiError("Enter the Guilded server address.", 400);
  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new ApiError("That server address is not valid.", 400);
  }
  if (url.username || url.password) throw new ApiError("Do not put a password in the server address.", 400);
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new ApiError("Use https for the server address. http is only allowed on this device.", 400);
  }
  return url.origin;
}

export interface Grant {
  companionCredential: string;
  personal: boolean;
  guildDiscordId: string;
  guildName: string | null;
  gameEdition: string | null;
}

export interface CharacterCard {
  id: string;
  name: string;
  displayName: string | null;
  realm: string;
  className: string;
  spec: string | null;
  level: number | null;
  isMain: boolean;
  edition: string;
  rank: string | null;
  guildName: string;
  serverName: string | null;
  current: boolean;
  cores: { name: string; role: string; bench: boolean; trial: boolean; backup: boolean }[];
}

export interface ReserveView {
  list: { active: boolean; open: boolean; title: string | null; perPlayer: number | null; syncedAt: string | null } | null;
  items: { itemName: string; characters: string[]; mine: boolean }[];
  mineCount: number;
  cores: { name: string; lootMode: string | null; reservesPerPlayer: number | null }[];
  /** Present while the list is open and the server takes requests from the phone: mine that wait for the loot keeper's game. */
  remote: { pending: { itemName: string; character: string; remove: boolean }[] } | null;
}

export interface HubView {
  guildName: string;
  edition: string;
  officer: boolean;
  raidLeader: boolean;
  updatedAt: string | null;
  characters: CharacterCard[];
  reserves: ReserveView;
  battleNet: boolean | null;
  battleTag: string | null;
  /** The Discord server's icon (page review 16), null on an older server or one without an icon. */
  iconUrl?: string | null;
}

export interface WishCharacter {
  id: string;
  name: string;
  displayName: string | null;
  realm: string;
  className: string;
  isMain: boolean;
  wishlist: { itemName: string; priority: number }[];
}

export interface CoreBoard {
  id: string;
  name: string;
  lootMode: string | null;
  rows: { rank: number; name: string; character: string; role: string; ep: number; gp: number; pr: number; belowMin: boolean; me: boolean }[];
}

export interface ManageView {
  guildName: string;
  edition: string;
  raidLeader: boolean;
  characters: WishCharacter[];
  cores: CoreBoard[];
}

export interface RaidEvent {
  id: string;
  title: string;
  at: string;
  /** The planned end, when somebody set one (bots since January 2027). */
  end?: string;
  core: string | null;
  note: string;
  /** Who answered, for the roster and role counts (raidCounts.ts). Optional: only the nearest bot raids carry it. */
  signups?: RaidSignupRow[];
  /** Open guild raids (bots since December 2026): the loot method's code and the leader's in-game name (an unlinked maker included). */
  open?: { loot: string | null; lead: string | null };
}

export interface NextRaidView {
  id: string;
  title: string;
  scheduledAt: string;
  plannedEndAt?: string;
  core: string | null;
  players: { name: string; role: string }[];
  maybe: string[];
}

export interface StandingRow {
  character: string;
  realm: string;
  main: boolean;
  ep: number;
  gp: number;
  pr: number;
  mine: boolean;
}

export interface StandingsView {
  guildName: string;
  edition: string;
  updatedAt: string | null;
  nextRaid: NextRaidView | null;
  raids: RaidEvent[];
  standings: StandingRow[];
}

export interface SignInStart {
  requestId: string;
  confirm: string;
  expiresAt: string;
  url: string;
  /** The server will send the browser back to this app with a proof (0.12.0): no code to type. False on older servers. */
  appReturn: boolean;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function bool(value: unknown): boolean {
  return value === true;
}
function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function messageOf(body: unknown, fallback: string): string {
  const message = str(record(body)?.error);
  return message && message.length < 400 ? message : fallback;
}

export function parseGrant(body: unknown): Grant | null {
  const row = record(body);
  const companionCredential = str(row?.companionCredential);
  if (!row || !companionCredential || companionCredential.length < 16 || companionCredential.length > 200) return null;
  const personal = row.personal === true;
  const guildDiscordId = str(row.guildDiscordId) ?? "";
  if (!personal && !/^\d{5,30}$/.test(guildDiscordId)) return null;
  return {
    companionCredential,
    personal,
    guildDiscordId: personal ? "" : guildDiscordId,
    guildName: str(row.wowGuildName) ?? str(row.guildName),
    gameEdition: str(row.gameEdition)
  };
}

function parseCharacter(value: unknown): CharacterCard | null {
  const row = record(value);
  const id = str(row?.id);
  const name = str(row?.name);
  if (!row || !id || !name) return null;
  const guild = record(row.guild);
  const cores = Array.isArray(row.cores) ? row.cores.flatMap((entry) => {
    const core = record(entry);
    const coreName = str(core?.name);
    if (!core || !coreName) return [];
    return [{ name: coreName, role: text(core.role, 20), bench: bool(core.bench), trial: bool(core.trial), backup: bool(core.backup) }];
  }) : [];
  return {
    id, name,
    displayName: str(row.displayName),
    realm: text(row.realm, 80),
    className: text(row.className, 40),
    spec: str(row.spec),
    level: num(row.level),
    isMain: bool(row.isMain),
    edition: text(row.edition, 40),
    rank: str(row.rank),
    guildName: text(guild?.name, 80),
    serverName: str(guild?.serverName),
    current: bool(guild?.current),
    cores
  };
}

function parseReserves(value: unknown): ReserveView {
  const row = record(value);
  const list = record(row?.list);
  const items = Array.isArray(row?.items) ? row.items.flatMap((entry) => {
    const item = record(entry);
    const itemName = str(item?.itemName);
    if (!item || !itemName) return [];
    const characters = Array.isArray(item.characters) ? item.characters.flatMap((name) => typeof name === "string" && name.trim() ? [name.trim().slice(0, 80)] : []) : [];
    return [{ itemName, characters, mine: bool(item.mine) }];
  }) : [];
  const cores = Array.isArray(row?.cores) ? row.cores.flatMap((entry) => {
    const core = record(entry);
    const name = str(core?.name);
    if (!core || !name) return [];
    return [{ name, lootMode: str(core.lootMode), reservesPerPlayer: num(core.reservesPerPlayer) }];
  }) : [];
  const remote = record(row?.remote);
  const pending = Array.isArray(remote?.pending) ? remote.pending.flatMap((entry) => {
    const wanted = record(entry);
    const itemName = str(wanted?.itemName);
    const character = str(wanted?.character);
    return itemName && character ? [{ itemName, character, remove: bool(wanted?.remove) }] : [];
  }) : [];
  return {
    remote: remote ? { pending } : null,
    list: list ? {
      active: bool(list.active),
      open: bool(list.open),
      title: str(list.title),
      perPlayer: num(list.perPlayer),
      syncedAt: str(list.syncedAt)
    } : null,
    items,
    mineCount: num(row?.mineCount) ?? items.filter((item) => item.mine).length,
    cores
  };
}

export interface ReserveAnswer { kind: "requested" | "removal" | "cancelled" | "kept"; itemName: string; known: boolean; replaced: boolean }

export function parseReserveAnswer(body: unknown): ReserveAnswer {
  const outcome = record(record(body)?.outcome);
  const kind = outcome?.kind;
  const itemName = str(outcome?.itemName);
  if (!outcome || !itemName || (kind !== "requested" && kind !== "removal" && kind !== "cancelled" && kind !== "kept")) throw new ApiError("The server answer was not understood.", 502);
  return { kind, itemName, known: num(outcome.itemId) !== null, replaced: bool(outcome.replaced) };
}

export function parseHub(body: unknown): HubView {
  const row = record(body);
  if (!row || !record(row.guild)) throw new ApiError("The guild hub answer was not usable.", 502);
  const guild = record(row.guild)!;
  const me = record(row.me);
  const link = record(row.link);
  return {
    guildName: text(guild.name, 80) || "Guild",
    edition: text(guild.edition, 40),
    officer: bool(me?.officer),
    raidLeader: bool(me?.raidLeader),
    updatedAt: str(row.updatedAt),
    characters: Array.isArray(row.characters) ? row.characters.flatMap((entry) => {
      const character = parseCharacter(entry);
      return character ? [character] : [];
    }) : [],
    reserves: parseReserves(row.reserves),
    battleNet: link ? bool(link.battleNet) : null,
    battleTag: link ? str(link.battleTag) : null,
    // Page review 16: the Discord server's icon, only from Discord's own image address (a newer server).
    iconUrl: typeof guild.iconUrl === "string" && guild.iconUrl.startsWith("https://cdn.discordapp.com/") && guild.iconUrl.length < 300 ? guild.iconUrl : null
  };
}

function parseWish(value: unknown): WishCharacter | null {
  const row = record(value);
  const id = str(row?.id);
  const name = str(row?.name);
  if (!row || !id || !name) return null;
  const wishlist = Array.isArray(row.wishlist) ? row.wishlist.flatMap((entry) => {
    const wish = record(entry);
    const itemName = str(wish?.itemName);
    const priority = num(wish?.priority);
    if (!wish || !itemName || priority === null || priority < 1 || priority > 3) return [];
    return [{ itemName, priority }];
  }) : [];
  return {
    id, name, wishlist,
    displayName: str(row.displayName),
    realm: text(row.realm, 80),
    className: text(row.className, 40),
    isMain: bool(row.isMain)
  };
}

export function parseManage(body: unknown): ManageView {
  const row = record(body);
  if (!row) throw new ApiError("The guild tools answer was not usable.", 502);
  const me = record(row.me);
  const cores = Array.isArray(row.cores) ? row.cores.flatMap((entry) => {
    const core = record(entry);
    const id = str(core?.id);
    const name = str(core?.name);
    if (!core || !id || !name) return [];
    const effective = record(core.effective);
    const rows = Array.isArray(core.leaderboard) ? core.leaderboard.flatMap((standing) => {
      const line = record(standing);
      const player = str(line?.name);
      if (!line || !player) return [];
      return [{
        rank: num(line.rank) ?? 0,
        name: player,
        character: text(line.character, 80),
        role: text(line.role, 20),
        ep: num(line.ep) ?? 0,
        gp: num(line.gp) ?? 0,
        pr: num(line.pr) ?? 0,
        belowMin: bool(line.belowMin),
        me: bool(line.me)
      }];
    }) : [];
    return [{ id, name, lootMode: str(effective?.lootMode), rows }];
  }) : [];
  return {
    guildName: text(row.guildName, 80),
    edition: text(row.edition, 40),
    raidLeader: bool(me?.raidLeader),
    characters: Array.isArray(row.characters) ? row.characters.flatMap((entry) => {
      const character = parseWish(entry);
      return character ? [character] : [];
    }) : [],
    cores
  };
}

/** A date text that can be read, or null. */
const moment = (value: unknown): string | null => { const text = str(value); return text && !Number.isNaN(Date.parse(text)) ? text : null; };

function parseRaid(value: unknown): RaidEvent | null {
  const row = record(value);
  const id = str(row?.id);
  const title = str(row?.title);
  const at = str(row?.at);
  if (!row || !id || !title || !at || Number.isNaN(Date.parse(at))) return null;
  const signups = parseSignupRows(row.signups);
  const open = row.open === true ? { loot: str(row.loot)?.slice(0, 40) ?? null, lead: str(row.lead)?.slice(0, 40) ?? null } : null;
  return { id, title: title.slice(0, 80), at, ...(moment(row.endAt) ? { end: moment(row.endAt)! } : {}), core: str(row.core), note: text(row.note, 400), ...(signups ? { signups } : {}), ...(open ? { open } : {}) };
}

export function parseStandings(body: unknown): StandingsView {
  const row = record(body);
  if (!row) throw new ApiError("The standings answer was not usable.", 502);
  const next = record(row.nextRaid);
  const players = Array.isArray(next?.players) ? next.players.flatMap((entry) => {
    const player = record(entry);
    const name = str(player?.name);
    if (!player || !name) return [];
    return [{ name, role: text(player.role, 20) }];
  }) : [];
  const standings = Array.isArray(row.standings) ? row.standings.flatMap((entry) => {
    const line = record(entry);
    const character = str(line?.character);
    if (!line || !character) return [];
    return [{
      character,
      realm: text(line.realm, 80),
      main: bool(line.main),
      ep: num(line.ep) ?? 0,
      gp: num(line.gp) ?? 0,
      pr: num(line.pr) ?? 0,
      mine: false
    }];
  }) : [];
  standings.sort((a, b) => b.pr - a.pr || a.character.localeCompare(b.character));
  return {
    guildName: text(row.wowGuildName, 80),
    edition: text(row.gameEdition, 40),
    updatedAt: str(row.updatedAt),
    nextRaid: next && str(next.id) && str(next.title) && str(next.scheduledAt) ? {
      id: str(next.id)!,
      title: str(next.title)!.slice(0, 80),
      scheduledAt: str(next.scheduledAt)!,
      ...(moment(next.plannedEndAt) ? { plannedEndAt: moment(next.plannedEndAt)! } : {}),
      core: str(next.core),
      players,
      maybe: Array.isArray(next.maybe) ? next.maybe.flatMap((name) => typeof name === "string" ? [name.slice(0, 80)] : []) : []
    } : null,
    raids: withCoreRaids(row.raids, row.coreRaids),
    standings
  };
}

/** The guild's raids and, apart since December 2026, the private raids of my own raid cores: one list on the phone, soonest first. */
function withCoreRaids(guild: unknown, core: unknown): RaidEvent[] {
  const read = (rows: unknown) => Array.isArray(rows) ? rows.flatMap((entry) => { const raid = parseRaid(entry); return raid ? [raid] : []; }) : [];
  const raids = read(guild), own = read(core).filter((raid) => !raids.some((other) => other.id === raid.id));
  return own.length ? [...raids, ...own].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : raids;
}

export function withMine(rows: StandingRow[], characters: { name: string; realm: string }[]): StandingRow[] {
  const keys = new Set<string>();
  for (const character of characters) {
    keys.add(`${character.name}-${character.realm}`.toLowerCase());
  }
  return rows.map((row) => ({ ...row, mine: keys.has((row.character.includes("-") ? row.character : `${row.character}-${row.realm}`).toLowerCase()) }));
}

/** A Discord event link the standings note already carried. Other links are left as text. */
export function discordEventLink(note: string): string | null {
  const match = /https:\/\/discord\.com\/events\/\d+\/\d+/.exec(note);
  return match ? match[0] : null;
}

/**
 * The pushes a phone can turn off one by one, all on by default: a guildmate's call for help and a raid spot opening up (0.6.0), a new raid
 * posted for my guild and the one "you have not answered" push a day before (raid alerts, December 2026).
 */
export interface PushKinds { helpCalls: boolean; raidSpots: boolean; newRaids: boolean; raidNudges: boolean;
  // Raid notification settings (1.3.1): reminders, and changes or cancellations, only for raids I signed up for (the bot decides who
  // is signed up; these switch each kind off). An older bot leaves them out: they read as on.
  raidReminders: boolean; raidChanges: boolean;
  // Live dungeon finder stage 1 (1.3.0): someone joined my group, a spot opened for me, my group is full, a new group fits my saved filter.
  groupJoins: boolean; groupAccepted: boolean; groupFull: boolean; groupMatches: boolean;
  // Crafting (review 5): someone took or finished my crafting request.
  craftUpdates: boolean;
  // Loot (review 9): an item on my wishlist dropped for a guildmate.
  wishlistDrops: boolean;
  // Bank (review 11): an officer approved, gave or refused my bank request.
  bankUpdates: boolean;
  // Polls (review 13): a new guild poll was posted.
  newPolls: boolean;
  // Applications (review 15): officers' push when a new application arrives (off until turned on).
  newApplications: boolean }

export class GuildedClient {
  constructor(readonly origin: string, private readonly credential: string | null = null) {}

  private async call(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; body: unknown }> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (this.credential) headers["x-companion-credential"] = this.credential;
    let response: Response;
    try {
      response = await fetchBounded(new URL(path, this.origin), {
        method: init.method ?? "GET",
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined
      });
    } catch {
      throw new ApiError("Guilded could not be reached. Check the connection and the server address.", 0);
    }
    const text = await readTextBounded(response);
    let body: unknown = null;
    if (text) {
      try { body = JSON.parse(text) as unknown; } catch { body = null; }
    }
    return { status: response.status, body };
  }

  /** appReturn: ask the server to send the browser back to this app with a proof instead of asking for the code (Android). */
  async startSignIn(options: { appReturn?: boolean } = {}): Promise<SignInStart> {
    const { status, body } = await this.call("/api/v1/companion/sign-in", { method: "POST", body: options.appReturn ? { appReturn: true } : {} });
    if (status !== 200) throw new ApiError(messageOf(body, "Discord sign-in could not start."), status);
    const row = record(body);
    const requestId = str(row?.requestId);
    const confirm = str(row?.confirm);
    const expiresAt = str(row?.expiresAt);
    const url = str(row?.url);
    if (!requestId || !confirm || !expiresAt || !url || !Number.isFinite(Date.parse(expiresAt))) throw new ApiError("Discord sign-in returned an unexpected answer.", status);
    const page = new URL(url);
    if (page.origin !== this.origin || page.pathname !== "/me/companion") {
      throw new ApiError("The sign-in page was not on the configured Guilded server.", status);
    }
    return { requestId, confirm, expiresAt, url: page.href, appReturn: options.appReturn === true && row?.appReturnAccepted === true };
  }

  /** proof: what the sign-in page sent back through the app link (appReturn); the server answers "pending" until it has it. */
  async pollSignIn(requestId: string, proof?: string): Promise<Grant | "pending"> {
    const { status, body } = await this.call("/api/v1/companion/sign-in/poll", { method: "POST", body: proof ? { requestId, proof } : { requestId } });
    if (status === 202) return "pending";
    if (status !== 200) throw new ApiError(messageOf(body, "This sign-in expired. Start again."), status);
    const grant = parseGrant(body);
    if (!grant) throw new ApiError("Discord sign-in returned an unexpected answer.", status);
    return grant;
  }

  async pair(code: string, guildDiscordId?: string): Promise<Grant> {
    const payload: { code: string; guildDiscordId?: string } = { code: code.trim() };
    if (guildDiscordId?.trim()) payload.guildDiscordId = guildDiscordId.trim();
    const { status, body } = await this.call("/api/v1/addon-pairings", { method: "POST", body: payload });
    if (status !== 200) throw new ApiError(messageOf(body, "That pairing code was not accepted."), status);
    const grant = parseGrant(body);
    if (!grant) throw new ApiError("Pairing returned an unexpected answer.", status);
    return grant;
  }

  async logout(guildDiscordId: string): Promise<void> {
    try {
      await this.call("/api/v1/companion/logout", { method: "POST", body: guildDiscordId ? { guildDiscordId } : {} });
    } catch {
      // The phone still forgets the credential if the server cannot be reached.
    }
  }

  /**
   * Delete my data: the same erasure as the website's, proven by this device's sign-in. The server asks for the
   * confirm word; the app sends it only after the member confirmed on the screen. "unavailable" means the server
   * (or the website in front of it) does not offer the route yet: the caller then points at the public page.
   * "gone" means the server no longer knows this sign-in (401): the data was already deleted (a lost answer, a
   * second request) or the sign-in was revoked. Either way nothing is left to delete with it.
   */
  async deleteMyData(): Promise<"deleted" | "gone" | "unavailable"> {
    const { status, body } = await this.call("/api/v1/companion/delete-my-data", { method: "POST", body: { confirm: "DELETE" } });
    if (status === 200) return "deleted";
    if (status === 401) return "gone";
    if (status === 404 || status === 405 || (status === 403 && !record(body)?.error)) return "unavailable";
    throw new ApiError(messageOf(body, "Your data could not be deleted. Try again in a minute."), status);
  }

  async renew(nextCredential: string): Promise<void> {
    const { status } = await this.call("/api/v1/companion/renew", { method: "POST", body: { nextCredential } });
    if (status !== 200) throw new ApiError("The session could not be renewed. Please try again.", status);
  }

  async device(guildDiscordId: string, enabled: boolean, locale: "en" | "fr", expoPushToken?: string, kinds?: Partial<PushKinds>): Promise<void> {
    const { status, body } = await this.call("/api/v1/mobile/device", { method: "POST", body: { guildDiscordId, enabled, locale, ...(expoPushToken ? { expoPushToken } : {}), ...(kinds ?? {}),
      // The app made its "help" channel before asking for the token (notify.ts), so calls for help may be sent there.
      ...(enabled ? { helpChannel: true } : {}) } });
    if (status === 404 || status === 405) throw new ApiError("Push alerts are not available on this server yet. Device reminders still work.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "Raid alerts could not be updated."), status);
  }

  /** Push on or off plus the optional kinds. An older bot sends only `enabled` (or fewer kinds): a missing kind reads as on. */
  async deviceState(guildDiscordId: string): Promise<{ enabled: boolean; needsHelpChannel: boolean } & PushKinds> {
    const { status, body } = await this.call(`/api/v1/mobile/device?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "Raid alerts could not be checked."), status);
    const row = record(body);
    return { enabled: row?.enabled === true, helpCalls: row?.helpCalls !== false, raidSpots: row?.raidSpots !== false, newRaids: row?.newRaids !== false, raidNudges: row?.raidNudges !== false,
      raidReminders: row?.raidReminders !== false, raidChanges: row?.raidChanges !== false,
      groupJoins: row?.groupJoins !== false, groupAccepted: row?.groupAccepted !== false, groupFull: row?.groupFull !== false, groupMatches: row?.groupMatches !== false,
      craftUpdates: row?.craftUpdates !== false, wishlistDrops: row?.wishlistDrops !== false, bankUpdates: row?.bankUpdates !== false, newPolls: row?.newPolls !== false, newApplications: row?.newApplications === true,
      // True only when the bot knows about the channel and this phone enrolled before it had one.
      needsHelpChannel: row?.enabled === true && row.helpChannel === false };
  }

  /** Whether this member is a supporter (no ads). null: the server does not offer the route yet, so nothing changes. */
  async supporter(): Promise<SupporterMark | null> {
    const { status, body } = await this.call("/api/v1/me/supporter");
    if (status === 404 || status === 405) return null;
    if (status !== 200) throw new ApiError(messageOf(body, "The supporter mark could not be checked."), status);
    return parseSupporterMark(body);
  }

  async deviceStatus(guildDiscordId: string): Promise<boolean> {
    const { status, body } = await this.call(`/api/v1/mobile/device?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "Raid alerts could not be checked."), status);
    return record(body)?.enabled === true;
  }

  async hub(guildDiscordId: string): Promise<HubView> {
    const { status, body } = await this.call(`/api/v1/hub?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 404) throw new ApiError("This Guilded address does not publish the guild hub yet. Characters and reserves show up after /api/v1/hub is forwarded.", 404);
    if (status !== 200) throw new ApiError(messageOf(body, "Characters could not be loaded."), status);
    return parseHub(body);
  }

  async manage(guildDiscordId: string): Promise<ManageView> {
    const { status, body } = await this.call(`/api/v1/manage?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "The wishlist could not be loaded."), status);
    return parseManage(body);
  }

  async standings(guildDiscordId: string): Promise<StandingsView> {
    const { status, body } = await this.call(`/api/v1/standings?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "Raids and standings could not be loaded."), status);
    return parseStandings(body);
  }

  async album(lang: "en" | "fr"): Promise<Album> {
    const { status, body } = await this.call(`/api/v1/companion/achievements?lang=${lang}`);
    if (status === 404) throw new ApiError("This Guilded address does not publish the badge album yet.", 404);
    if (status !== 200) throw new ApiError(messageOf(body, "The album could not be loaded."), status);
    return parseAlbum(body);
  }

  /** My characters across my servers (0.5.0). 404/405: this server does not offer the route yet. */
  async meCharacters(): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/characters");
    if (status === 404 || status === 405) throw new ApiError("This Guilded address does not publish your characters list yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "Your characters could not be loaded."), status);
    return body;
  }

  /** Make main / Unlink: the server re-checks that the character is the signed-in member's own. Answers the refreshed list. */
  async changeCharacter(action: "main" | "unlink", characterId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/characters/${action}`, { method: "POST", body: { character: characterId } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return body;
  }

  /** My own answer on each upcoming raid of one server (0.5.1). 404/405: this server does not offer sign-up from the phone yet. */
  async mySignups(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/raid-signups?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "Your raid answers could not be loaded."), status);
    return body;
  }

  /** The last finished raid of one server, for the recap card (parseRaidRecap). Null when this server does not offer it yet (404/405). */
  async raidRecap(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/raid-recap?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 404 || status === 405) return null;
    if (status !== 200) throw new ApiError(messageOf(body, "The raid recap could not be loaded."), status);
    return body;
  }

  /** Officers and raid leaders: one raid's sign-ups by role and who has not answered (parseOfficerRoster). 403 for everyone else. */
  async raidRoster(guildDiscordId: string, raidId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/mobile/raid-roster?guild=${encodeURIComponent(guildDiscordId)}&raid=${encodeURIComponent(raidId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "The sign-ups could not be loaded."), status);
    return body;
  }

  /** Officers and raid leaders: one push to each member who has not answered (once per member and raid). */
  async raidReminder(guildDiscordId: string, raidId: string): Promise<{ sent: number; alreadyReminded: number; withoutPhone: number }> {
    const { status, body } = await this.call("/api/v1/mobile/raid-reminder", { method: "POST", body: { guildDiscordId, raidId } });
    if (status === 409 && record(body)?.closed === true) throw new SignupClosedError(null);
    if (status !== 200) throw new ApiError(messageOf(body, "The reminder was not sent."), status);
    const row = record(body);
    return { sent: num(row?.sent) ?? 0, alreadyReminded: num(row?.alreadyReminded) ?? 0, withoutPhone: num(row?.withoutPhone) ?? 0 };
  }

  /** I'm in / Maybe / Can't come for one raid. The server applies the post's own rules (role caps, waitlist, deadline). */
  async signUp(guildDiscordId: string, raidId: string, choice: "YES" | "MAYBE" | "NO" | "CLEAR", role?: "TANK" | "HEALER" | "DPS"): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/raid-signup", { method: "POST", body: { guildDiscordId, raidId, choice, ...(role ? { role } : {}) } });
    if (status === 409 && record(body)?.closed === true) throw new SignupClosedError(str(record(body)?.closesAt));
    // A bot older than "Remove my reply" answers 400 to CLEAR: say what it is, not "not valid".
    if (status === 400 && choice === "CLEAR") throw new ApiError("Your server's Guilded does not offer this yet. Answer Can't come instead.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "That answer was not saved."), status);
    return body;
  }

  /** "Running late" on a raid I signed up for (also after the deadline). 409 "sign up first" without an active sign-up. */
  async setLate(guildDiscordId: string, raidId: string, late: boolean): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/raid-signup", { method: "POST", body: { guildDiscordId, raidId, late } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return body;
  }

  /** Open guild raids (December 2026): lead (true) or step down (false). 409 with the reason when the seat is taken or I'm not signed up. */
  async setLead(guildDiscordId: string, raidId: string, lead: boolean): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/raid-signup", { method: "POST", body: { guildDiscordId, raidId, lead } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return body;
  }

  /**
   * Phone app 1.0 features (src/v1/*): one signed-in call. Returns the JSON body on 200; null on 404/405 when `missingIsNull`
   * (an older server that does not have the route yet); otherwise throws an ApiError with the server's message or `fallback`.
   */
  async v1(path: string, options: { method?: "GET" | "POST"; body?: unknown; fallback: string; missingIsNull?: boolean }): Promise<unknown> {
    const { status, body } = await this.call(path, { method: options.method ?? "GET", body: options.body });
    if (options.missingIsNull && (status === 405 || (status === 404 && ["", "Not found"].includes(messageOf(body, ""))))) return null;
    if (status !== 200) throw new ApiError(messageOf(body, options.fallback), status);
    return body;
  }

  /** The guild's member list (December 2026). 404/405 from an older server: not offered yet. */
  async guildRoster(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/guild-roster?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 405) throw new ApiError("This Guilded address does not publish the member list yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "The member list could not be loaded."), status);
    return body;
  }

  /** The guild bank, read-only (contents and my requests); `{ off: true }` when officers turned member search off. */
  async guildBank(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/guild-bank?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 405) throw new ApiError("This Guilded address does not publish the guild bank yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "The guild bank could not be loaded."), status);
    return body;
  }

  /** Ask the officers for an item from the guild bank (as /bank request). */
  async bankRequest(guildDiscordId: string, item: string, quantity: number, note?: string): Promise<void> {
    const { status, body } = await this.call("/api/v1/me/bank-request", { method: "POST", body: { guildDiscordId, item, quantity, ...(note ? { note } : {}) } });
    if (status !== 200) throw new ApiError(messageOf(body, "That request was not sent."), status);
  }

  /** Loot on raid night: tonight's drops, who wishlisted them, and my wishlist. Null from an older server. */
  async raidLoot(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/raid-loot?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 405) return null;
    if (status !== 200) throw new ApiError(messageOf(body, "Tonight's loot could not be loaded."), status);
    return body;
  }

  /** Officers and raid leaders: the server's raid templates. */
  async raidTemplates(guildDiscordId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/mobile/raid-templates?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "The raid templates could not be loaded."), status);
    return body;
  }

  /** Officers and raid leaders: post a raid from a template (time typed as in Discord, or the template's own). */
  async createRaid(guildDiscordId: string, template: string, time?: string): Promise<{ id: string; title: string; at: string }> {
    const { status, body } = await this.call("/api/v1/mobile/raid-create", { method: "POST", body: { guildDiscordId, template, ...(time ? { time } : {}) } });
    if (status !== 200) throw new ApiError(messageOf(body, "The raid was not posted."), status);
    const raid = record(record(body)?.raid);
    return { id: str(raid?.id) ?? "", title: str(raid?.title) ?? template, at: str(raid?.at) ?? "" };
  }

  /** Officers and raid leaders: one raid's sign-ups with their attendance. */
  async attendance(guildDiscordId: string, raidId: string): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/mobile/raid-attendance?guild=${encodeURIComponent(guildDiscordId)}&raid=${encodeURIComponent(raidId)}`);
    if (status !== 200) throw new ApiError(messageOf(body, "The attendance could not be loaded."), status);
    return body;
  }

  /** Officers and raid leaders: start a planned raid, or mark one player's attendance. Answers the refreshed sheet. */
  async manageRaid(guildDiscordId: string, raidId: string, change: { start: true } | { end: true } | { memberId: string; status: string }): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/mobile/raid-attendance", { method: "POST", body: { guildDiscordId, raidId, ...change } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return body;
  }

  /** Ask for a soft reserve on the open list, or take one back. The loot keeper's game applies it at the next /reload. */
  async reserve(guildDiscordId: string, characterId: string, item: string, remove: boolean): Promise<ReserveAnswer> {
    const { status, body } = await this.call("/api/v1/me/reserve", { method: "POST", body: { guildDiscordId, characterId, item, remove } });
    if (status !== 200) throw new ApiError(messageOf(body, "That reserve was not sent."), status);
    return parseReserveAnswer(body);
  }

  /** Who in my guild can make items matching `query`, and my open requests (0.6.0). */
  async crafting(guildDiscordId: string, query: string, options: { category?: string | null; all?: boolean; tree?: boolean } = {}): Promise<unknown> {
    // 12 Dec 2026: cat (a category of the recipe catalogue), all=1 (recipes nobody shared yet), tree=1 (the category counts).
    const extra = `${options.category ? `&cat=${encodeURIComponent(options.category)}` : ""}${options.all ? "&all=1" : ""}${options.tree ? "&tree=1" : ""}`;
    const { status, body } = await this.call(`/api/v1/me/crafting?guild=${encodeURIComponent(guildDiscordId)}&q=${encodeURIComponent(query)}${extra}`);
    if (status === 404 || status === 405) throw new ApiError("This Guilded address does not offer crafting from the phone yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "Crafting could not be loaded."), status);
    return body;
  }

  /** A craft request for a recipe somebody in the guild knows; the server posts it on the craft board. */
  async requestCraft(guildDiscordId: string, itemKey: number, quantity: number, note?: string, character?: string, materials?: boolean): Promise<void> {
    const { status, body } = await this.call("/api/v1/me/craft-request", { method: "POST", body: { guildDiscordId, itemKey, quantity, ...(note ? { note } : {}), ...(character ? { character } : {}), ...(materials ? { materials: true } : {}) } });
    if (status !== 200) throw new ApiError(messageOf(body, "That request was not sent."), status);
  }

  /** Cancels one of my own craft requests. 404/405 from an older server reads as "not offered". */
  async cancelCraft(guildDiscordId: string, id: string): Promise<void> {
    const { status, body } = await this.call("/api/v1/me/craft-request/cancel", { method: "POST", body: { guildDiscordId, id } });
    if (status !== 200) throw new ApiError(messageOf(body, "That request was not cancelled."), status);
  }

  /** Open requests from guildmates that one of my characters can make (review 5). 404/405: an older server, so the section stays hidden. */
  async craftOrders(guildDiscordId: string): Promise<unknown | null> {
    const { status, body } = await this.call(`/api/v1/me/craft-orders?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 404 || status === 405) return null;
    if (status !== 200) throw new ApiError(messageOf(body, "Orders could not be loaded."), status);
    return body;
  }

  /** Takes one of those orders for the character that knows the recipe; the craft board post and the requester hear about it. */
  async claimCraftOrder(guildDiscordId: string, id: string): Promise<{ character: string | null }> {
    const { status, body } = await this.call("/api/v1/me/craft-orders/claim", { method: "POST", body: { guildDiscordId, id } });
    if (status !== 200) throw new ApiError(messageOf(body, "That order was not claimed."), status);
    const row = record(body);
    return { character: typeof row?.character === "string" ? row.character : null };
  }

  /** The guild activity feed of one server (0.6.0). 404/405: this server does not offer it yet. */
  /** days 30: "Show older" (page review 14); an older server answers with its usual 14 days. */
  async guildFeed(guildDiscordId: string, days?: 30): Promise<unknown> {
    const { status, body } = await this.call(`/api/v1/me/guild-feed?guild=${encodeURIComponent(guildDiscordId)}${days ? `&days=${days}` : ""}`);
    if (status === 404 || status === 405) throw new ApiError("This Guilded address does not publish the guild activity yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "The guild activity could not be loaded."), status);
    return body;
  }

  /** The Daily Dungeon Run (src/play/daily.ts parses it): today's seed, my run, the streak and the guild boards. */
  async dailyRun(guildDiscordId: string, engineVersion?: number): Promise<unknown> {
    // engine 4 names its crypt version (?v=): a bot scoring two versions answers with that version's boards
    const { status, body } = await this.call(`/api/v1/me/daily-run?guild=${encodeURIComponent(guildDiscordId)}${engineVersion ? `&v=${engineVersion}` : ""}`);
    if (status === 404 || status === 405) throw new ApiError("This Guilded address does not run the Daily Dungeon Run yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "Today's run could not be loaded."), status);
    return body;
  }

  /** Start, checkpoint or finish today's run. The answer is the same shape as dailyRun's; a refusal carries its reason. */
  async submitDailyRun(payload: { guild: string; day: string; engineVersion: number; hero: string; log?: string; final?: boolean }): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/daily-run", { method: "POST", body: payload });
    if (status === 200) return body;
    const reason = str(record(body)?.reason) ?? (status === 404 || status === 405 ? "gone" : "error");
    throw new DailyRunRefused(messageOf(body, "Today's run could not be saved."), status, reason);
  }

  /** What I still need to be promoted, per server. */
  async mePromotion(): Promise<unknown> {
    const { status, body } = await this.call("/api/v1/me/promotion");
    if (status === 404 || status === 405) throw new ApiError("This Guilded address does not publish promotion status yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "Promotion status could not be loaded."), status);
    return body;
  }

  /** The guildmate map: signed-in members of this guild only (Track M). */
  /** Cancel one of my open bank requests (page review 11). 404/405 from an older server reads as not offered. */
  async cancelBankRequest(guildDiscordId: string, id: string): Promise<void> {
    const { status, body } = await this.call("/api/v1/me/bank-request/cancel", { method: "POST", body: { guildDiscordId, id } });
    if (status === 405) throw new ApiError("This Guilded server does not offer this yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "That request was not cancelled."), status);
  }

  /** "I'm coming" on a guildmate's call for help (page review 10): one push to the caller. 404/405 from an older server reads as not offered. */
  async helpComing(guildDiscordId: string, id: string): Promise<void> {
    const { status, body } = await this.call("/api/v1/me/map/coming", { method: "POST", body: { guildDiscordId, id } });
    if (status === 405) throw new ApiError("This Guilded server does not offer this yet.", status);
    if (status !== 200) throw new ApiError(messageOf(body, "That did not reach them."), status);
  }

  async guildMap(guildDiscordId: string): Promise<GuildMap> {
    const { status, body } = await this.call(`/api/v1/companion/guild-map?guild=${encodeURIComponent(guildDiscordId)}`);
    if (status === 404) throw new ApiError("This Guilded address does not publish the guild map yet.", 404);
    if (status !== 200) throw new ApiError(messageOf(body, "The guild map could not be loaded."), status);
    return parseGuildMap(body);
  }

  /** The member's own switch. Off deletes every stored position of theirs on the bot. Returns the refreshed map. */
  async setMapSharing(guildDiscordId: string, share: boolean): Promise<GuildMap> {
    const { status, body } = await this.call("/api/v1/companion/guild-map", { method: "POST", body: { guildDiscordId, share } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return parseGuildMap(record(body)?.map);
  }

  async setWishlist(guildDiscordId: string, characterId: string, item: string, priority: number): Promise<string> {
    return this.change(guildDiscordId, { action: "wishlist.set", characterId, item, priority });
  }

  async removeWishlist(guildDiscordId: string, characterId: string, item: string): Promise<string> {
    return this.change(guildDiscordId, { action: "wishlist.remove", characterId, item });
  }

  private async change(guildDiscordId: string, change: unknown): Promise<string> {
    const { status, body } = await this.call("/api/v1/manage", { method: "POST", body: { guildDiscordId, change } });
    if (status !== 200) throw new ApiError(messageOf(body, "That change was not saved."), status);
    return str(record(body)?.message) ?? "Saved.";
  }
}
