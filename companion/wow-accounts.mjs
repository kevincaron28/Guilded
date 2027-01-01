// Several WoW accounts on one PC (docs/plans/MULTI_ACCOUNT.md): every account folder of the watched
// WoW install that holds Guilded's data syncs. Since 1 January 2027 (owner) a further one is added by
// itself, and the window says so once with a "Not mine" button (partners can share a PC); an account
// switched off or "not mine" is never added again.
//
// config.watchFile    the first account, as before (older code and the Copy report read it).
// config.watchFiles   further accounts.
// config.accountsNew  further accounts just added, until the member presses OK or Not mine.
// config.accountsDeclined  accounts the member said are not theirs: never asked again.
//
// Plain ESM with no imports, so the desktop app, the window bundle and the tests share it.

/** At most this many accounts sync per connection (the WoW1 to WoW8 style logins fit easily). */
export const MAX_ACCOUNTS = 8;

const key = (file) => String(file ?? "").replaceAll("\\", "/").toLowerCase();
const parts = (file) => String(file ?? "").split(/[\\/]/);

/** The account folder's name (WOW1, 12345678#1) of …\WTF\Account\<name>\SavedVariables\Guilded.lua. */
export function accountName(file) {
  const list = parts(file);
  return list.length >= 3 ? list.at(-3) : "";
}

/** …\WTF\Account of a saved file, lower case with forward slashes, or "" when it is not inside one. */
export function accountsFolder(file) {
  const list = parts(file);
  const index = list.findLastIndex((part, at) => part.toLowerCase() === "account" && at > 0 && list[at - 1].toLowerCase() === "wtf");
  return index > 0 ? key(list.slice(0, index + 1).join("/")) : "";
}

/**
 * Every saved file this connection syncs: the first account, then the others, without repeats.
 * Another account counts only inside the watched install's WTF\Account folder, so choosing a
 * different WoW folder leaves the old install's accounts out by itself.
 */
export function accountFiles(config = {}) {
  const seen = new Set();
  const files = [];
  const folder = config.watchFile ? accountsFolder(config.watchFile) : null;
  for (const file of [config.watchFile, ...(Array.isArray(config.watchFiles) ? config.watchFiles : [])]) {
    if (typeof file !== "string" || !file || seen.has(key(file))) continue;
    if (folder !== null && file !== config.watchFile && accountsFolder(file) !== folder) continue;
    seen.add(key(file));
    files.push(file);
  }
  return files.slice(0, MAX_ACCOUNTS);
}

/**
 * Accounts to add: saved files that hold Guilded's data, in the same WoW install and game
 * folder as the watched one, that are neither synced already nor declined.
 * @param {{ watchFile?: string, watchFiles?: string[], accountsDeclined?: string[], wowEnabled?: boolean }} config
 * @param {{ path: string, exists?: boolean, hasDatabase?: boolean }[]} entries  detect-wow.cjs's entries
 * @returns {{ path: string, account: string }[]}
 */
export function newAccounts(config = {}, entries = []) {
  if (config.wowEnabled === false || !config.watchFile) return [];
  const folder = accountsFolder(config.watchFile);
  if (!folder) return [];
  const known = new Set([...accountFiles(config), ...(Array.isArray(config.accountsDeclined) ? config.accountsDeclined : [])].map(key));
  if (accountFiles(config).length >= MAX_ACCOUNTS) return [];
  const seen = new Set();
  return entries
    .filter((entry) => entry?.exists && entry.hasDatabase === true && accountsFolder(entry.path) === folder && !known.has(key(entry.path)))
    .filter((entry) => !seen.has(key(entry.path)) && seen.add(key(entry.path)))
    .map((entry) => ({ path: entry.path, account: accountName(entry.path) }));
}

/**
 * Yes adds an account to the synced ones; no remembers it so it is never added by itself.
 * An answer about a file already synced changes nothing.
 * @returns {Record<string, any>} the new config
 */
export function answerAccount(config = {}, file, yes) {
  if (typeof file !== "string" || !file || accountFiles(config).some((known) => key(known) === key(file))) return config;
  const declined = (Array.isArray(config.accountsDeclined) ? config.accountsDeclined : []).filter((known) => key(known) !== key(file));
  if (!yes) return { ...config, accountsDeclined: [...declined, file].slice(-20) };
  if (accountFiles(config).length >= MAX_ACCOUNTS) return config;
  return { ...config, watchFiles: [...accountFiles(config).slice(1), file], accountsDeclined: declined };
}

/**
 * Adds every account newAccounts finds and remembers it as new, so the window can say so.
 * @returns {{ config: Record<string, any>, added: { path: string, account: string }[] }}
 */
export function addFoundAccounts(config = {}, entries = []) {
  let next = config;
  const added = [];
  for (const entry of newAccounts(config, entries)) {
    const answered = answerAccount(next, entry.path, true);
    if (answered === next) break; // the limit
    next = { ...answered, accountsNew: [...(Array.isArray(answered.accountsNew) ? answered.accountsNew : []), entry.path].slice(-MAX_ACCOUNTS) };
    added.push(entry);
  }
  return { config: next, added };
}

/** The account to tell the member about (added by itself, not answered yet, still synced), or null. */
export function announcedAccount(config = {}) {
  if (config.wowEnabled === false) return null;
  const further = new Set(accountFiles(config).slice(1).map(key));
  const file = (Array.isArray(config.accountsNew) ? config.accountsNew : []).find((known) => typeof known === "string" && further.has(key(known)));
  return file ? { path: file, account: accountName(file) } : null;
}

/** The member saw that an account was added: it stays (mine) or stops syncing for good (not mine). */
export function settleAccount(config = {}, file, mine) {
  const accountsNew = (Array.isArray(config.accountsNew) ? config.accountsNew : []).filter((known) => key(known) !== key(file));
  return { ...(mine ? config : switchAccount(config, file, false)), accountsNew };
}

/** The connections the profile engine runs: one per synced account. The first keeps its id. */
export function expandAccounts(entries) {
  const out = [];
  for (const [id, profile] of entries) {
    const files = profile.wowEnabled === false ? [] : accountFiles(profile);
    out.push([id, { ...profile, watchFile: files[0] ?? profile.watchFile, watchFiles: [] }, null]);
    files.slice(1).forEach((file, index) => {
      // Only the first account tracks PoE2 and owns the connection's own files.
      out.push([`${id}~${index + 2}`, { ...profile, watchFile: file, watchFiles: [], poeEnabled: false }, id]);
    });
  }
  return out;
}

/**
 * The switch beside an account in Settings (plan step 2). On: it syncs (and is no longer "not
 * mine"); off: it stops syncing and is not asked about again. The first account has no switch
 * (turning WoW off does that), and only accounts the companion already knows can be switched.
 * @returns {Record<string, any>} the new config (unchanged when the file is not switchable)
 */
export function switchAccount(config = {}, file, on) {
  if (typeof file !== "string" || !file || !config.watchFile || key(file) === key(config.watchFile)) return config;
  const synced = accountFiles(config).slice(1);
  const declined = Array.isArray(config.accountsDeclined) ? config.accountsDeclined : [];
  const isSynced = synced.some((known) => key(known) === key(file));
  const isDeclined = declined.some((known) => key(known) === key(file)) && accountsFolder(file) === accountsFolder(config.watchFile);
  if (on) return isDeclined ? answerAccount(config, file, true) : config;
  if (!isSynced) return config;
  return { ...config, watchFiles: synced.filter((known) => key(known) !== key(file)), accountsDeclined: [...declined.filter((known) => key(known) !== key(file)), file].slice(-20) };
}

/**
 * One row per account for Settings and the Sync page: the synced ones with what each is doing
 * (from the profile engine's state.accounts), then the ones switched off, then the ones
 * with characters where Guilded has not saved anything yet. Text is an English key with {0} slots;
 * an { ago } value is a time the window words ("2 min ago").
 * @param {Record<string, any>} config
 * @param {{ file: string, running?: boolean, lastUpload?: { at: string } | null, syncPhase?: string | null, error?: string | null }[]} [accounts]
 * @param {{ path: string, hasDatabase?: boolean, characters?: string[] }[]} [found]  detect-wow.cjs's entries
 */
export function accountRows(config = {}, accounts = [], found = []) {
  if (config.wowEnabled === false || !config.watchFile) return [];
  const live = new Map(accounts.map((entry) => [key(entry.file), entry]));
  const folder = accountsFolder(config.watchFile);
  const characters = new Map(found.map((entry) => [key(entry.path), entry.characters ?? []]));
  const names = (file) => characters.get(key(file)) ?? [];
  const rows = accountFiles(config).map((file, index) => {
    const state = live.get(key(file));
    const account = accountName(file);
    const text = state?.error ? ["{0}: {1}", account, state.error]
      : state?.lastUpload?.at ? ["{0}: synced {1}", account, { ago: state.lastUpload.at }]
      : state?.running ? ["{0}: waiting for WoW to save Guilded's data. Log in on that account and type /reload once.", account]
      : ["{0}: not syncing yet", account];
    return { file, account, on: true, first: index === 0, waiting: false, error: Boolean(state?.error), characters: names(file), text };
  });
  const off = (Array.isArray(config.accountsDeclined) ? config.accountsDeclined : [])
    .filter((file) => accountsFolder(file) === folder && !rows.some((row) => key(row.file) === key(file)))
    .map((file) => ({ file, account: accountName(file), on: false, first: false, waiting: false, error: false, characters: names(file), text: ["{0}: off", accountName(file)] }));
  const listed = new Set([...rows, ...off].map((row) => key(row.file)));
  // An account folder without characters (a login that never played) would only be noise.
  const waiting = found
    .filter((entry) => folder && accountsFolder(entry.path) === folder && entry.hasDatabase !== true && names(entry.path).length > 0 && !listed.has(key(entry.path)))
    .map((entry) => ({ file: entry.path, account: accountName(entry.path), on: false, first: false, waiting: true, error: false, characters: names(entry.path), text: ["{0}: no Guilded data yet. Log in on that account with Guilded enabled and type /reload once; it is then added by itself.", accountName(entry.path)] }));
  return [...rows, ...off, ...waiting];
}

/** What the member recognises an account by: its last played character ("Guldal Foecrusher", "Lebowski Banker +11"), else the folder name. */
export function accountLabel(row) {
  const names = Array.isArray(row?.characters) ? row.characters : [];
  if (!names.length) return row?.account ?? "";
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];
}
