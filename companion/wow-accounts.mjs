// Several WoW accounts on one PC (docs/plans/MULTI_ACCOUNT.md): every account folder of the watched
// WoW install that holds Guilded's data can sync. A further one is found by itself and listed with its
// characters, but nothing from it is read or sent until the member presses Add (owner, 1 January 2027:
// partners share PCs, and nobody's characters may be claimed by mistake). Not mine is remembered.
//
// config.watchFile    the first account, as before (older code and the Copy report read it).
// config.watchFiles   further accounts the member added.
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
 * Accounts to offer: saved files that hold Guilded's data, in the same WoW install and game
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
 * Yes adds an account to the synced ones; no remembers it so it is never offered again.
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
 * Add, Not mine or a switch in the list: one answer about one account. An account that is neither known
 * nor found by newAccounts changes nothing, so the window can never name a path of its own.
 * @returns {Record<string, any>} the new config (the same object when nothing changes)
 */
export function chooseAccount(config = {}, file, on, entries = []) {
  const offered = newAccounts(config, entries).find((entry) => key(entry.path) === key(file));
  return offered ? answerAccount(config, offered.path, on) : switchAccount(config, file, on);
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
 * (from the profile engine's state.accounts), the ones found and
 * not answered yet (offered), the ones switched off, and the ones that cannot be added now (waiting: no
 * Guilded data yet, or the limit is reached). The first account leads, the others go by name. Text is an English key with {0} slots;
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
    return { file, account, on: true, first: index === 0, offered: false, waiting: false, error: Boolean(state?.error), characters: names(file), text };
  });
  // At the limit nothing can be added: every other account with data says so instead of vanishing or ignoring a tick.
  const full = rows.length >= MAX_ACCOUNTS;
  const fullRow = (file) => ({ file, account: accountName(file), on: false, first: false, offered: false, waiting: true, error: false, characters: names(file), text: ["{0}: not synced. At most {1} accounts sync here; untick one first.", accountName(file), MAX_ACCOUNTS] });
  const off = (Array.isArray(config.accountsDeclined) ? config.accountsDeclined : [])
    .filter((file) => accountsFolder(file) === folder && !rows.some((row) => key(row.file) === key(file)))
    .map((file) => full ? fullRow(file) : ({ file, account: accountName(file), on: false, first: false, offered: false, waiting: false, error: false, characters: names(file), text: ["{0}: off", accountName(file)] }));
  const offered = newAccounts(config, found)
    .map(({ path, account }) => ({ file: path, account, on: false, first: false, offered: true, waiting: false, error: false, characters: names(path), text: ["{0}: found, not synced", account] }));
  const listed = new Set([...rows, ...offered, ...off].map((row) => key(row.file)));
  // An account folder without characters (a login that never played) would only be noise.
  const waiting = found
    .filter((entry) => folder && accountsFolder(entry.path) === folder && (entry.hasDatabase === true ? full : names(entry.path).length > 0) && !listed.has(key(entry.path)))
    .map((entry) => entry.hasDatabase === true ? fullRow(entry.path) : ({ file: entry.path, account: accountName(entry.path), on: false, first: false, offered: false, waiting: true, error: false, characters: names(entry.path), text: ["{0}: no Guilded data yet. Log in on that account with Guilded enabled and type /reload once; you can then add it here.", accountName(entry.path)] }));
  // A fixed order after the first account: unticking one must not move another account's Add under the pointer.
  const all = [...rows, ...offered, ...off, ...waiting];
  return [...all.slice(0, 1), ...all.slice(1).sort((a, b) => a.account.localeCompare(b.account, "en", { numeric: true }))];
}

/** What the member recognises an account by: its last played character ("Guldal Foecrusher", "Lebowski Banker +11"), else the folder name. */
export function accountLabel(row) {
  const names = Array.isArray(row?.characters) ? row.characters : [];
  if (!names.length) return row?.account ?? "";
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];
}
