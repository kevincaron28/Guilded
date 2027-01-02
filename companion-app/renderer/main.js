// The single companion window (redo C2). A thin view over the same engine and IPC as the old window:
// the model is companion/main-status.mjs (window.guildedMainStatus); every button calls an existing
// IPC channel. Nothing here changes what syncs.
const languageUI = window.companionLanguage;
const T = (key, ...values) => languageUI.t(key, ...values);
const M = (value) => languageUI.message(value);
const $ = (id) => document.getElementById(id);
const api = window.companion;

let snapshot = { config: {}, state: {}, problems: [], savedFile: null, addonAction: null, update: null, otherAccount: null };
let me = null, storePackage = false, version = '', logs = [];
let signIn = null;
// Streamer mode (SM7): the Guilded addon's switch (/guilded streamer), read from its saved file (companion/streamer-mode.mjs).
// While on, the window leaves out the Discord name and, unless "ids" is turned off in game, WoW account names and the folder.
const streaming = () => snapshot.savedFile?.streamerMode || { on: false, discord: false, ids: false };
const shownMe = () => (streaming().discord ? null : me);
const HIDDEN = '***';

function ago(iso) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return T('Not yet');
  const seconds = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (seconds < 60) return T('Just now');
  if (seconds < 3600) return T('{0} min ago', Math.floor(seconds / 60));
  if (seconds < 86400) return T('{0} hr ago', Math.floor(seconds / 3600));
  return T('{0} days ago', Math.floor(seconds / 86400));
}
// Model text is an English key plus values; a value { ago } is a time worded here.
const words = (entry) => {
  if (!entry) return '';
  const [key, ...values] = entry;
  if (key && typeof key === 'object' && key.ago) return ago(key.ago);
  return T(key, ...values);
};
let syncNote = null; // the "Syncing now." line is a progress note: it clears when the sync it announced ends
const endSyncNote = (now = Date.now()) => { if (!syncNote) return; const step = window.guildedSyncNote.syncNoteStep(syncNote, snapshot.state?.syncPhase, now); syncNote = step.note; if (step.clear) say(''); };
const startSyncNote = (message) => { say(message); syncNote = { startedAt: Date.now(), sawUploading: snapshot.state?.syncPhase === 'uploading' }; setTimeout(() => endSyncNote(), window.guildedSyncNote.SYNC_NOTE_GRACE_MS + 500); };
const say = (message, ok = true) => { syncNote = null; const notice = $('notice'); notice.textContent = message ? M(message) : ''; notice.hidden = !message; notice.dataset.ok = ok ? 'true' : 'false'; };

// The next account's question takes the place of the one just answered, so the second click of a double
// click would add an account nobody chose. A new question about accounts waits a moment before it listens.
const ACCOUNT_QUESTION_HOLD_MS = 1500;
let accountQuestion = '', accountQuestionAt = 0;
function holdAccountQuestion(needs) {
  const asked = needs && ['new-wow-account', 'choose-wow-account'].includes(needs.id) ? JSON.stringify([needs.id, needs.buttons.map((button) => button.value)]) : '';
  if (asked !== accountQuestion) {
    accountQuestion = asked; accountQuestionAt = Date.now();
    if (asked) setTimeout(render, ACCOUNT_QUESTION_HOLD_MS + 20);
  }
  return Boolean(asked) && Date.now() - accountQuestionAt < ACCOUNT_QUESTION_HOLD_MS;
}

function render() {
  const status = window.guildedMainStatus({
    config: snapshot.config, state: snapshot.state || {}, problems: snapshot.problems || [], savedFile: snapshot.savedFile,
    addonAction: snapshot.addonAction, wowRunning: snapshot.addonAction?.blocked === 'wow-running', update: snapshot.update, updateNotice: snapshot.updateNotice,
    otherAccount: snapshot.otherAccount && streaming().ids ? { file: snapshot.otherAccount.file, account: HIDDEN } : snapshot.otherAccount, me: shownMe(),
    setupAccounts: snapshot.setupAccounts || [],
    accounts: (snapshot.accountRows || []).map((row) => (streaming().ids ? { ...row, account: HIDDEN, characters: [] } : row))
  });
  const stream = streaming();
  $('streamerNote').hidden = !stream.on;
  $('streamerNote').textContent = stream.on ? T('Streamer mode is on in the Guilded addon: your Discord name and account details are hidden here.') : '';
  $('line-accounts').hidden = !status.lines.some((entry) => entry.id === 'accounts');
  for (const entry of status.lines) {
    const row = $('line-' + entry.id);
    row.dataset.tone = entry.tone;
    row.querySelector('.text').textContent = words(entry.text);
    row.querySelector('.detail').textContent = words(entry.detail);
    const button = row.querySelector('button');
    button.hidden = !entry.button;
    if (entry.button) { button.textContent = T(entry.button.label); button.onclick = () => run(entry.button.action); }
  }
  const needs = status.needsYou, held = holdAccountQuestion(needs);
  $('needs').hidden = !needs;
  if (needs) {
    $('needs').dataset.tone = needs.tone;
    $('needsText').textContent = words(needs.text);
    $('needsDetail').textContent = words(needs.detail);
    $('needsButtons').replaceChildren(...needs.buttons.map((button) => { const el = document.createElement('button'); el.type = 'button'; el.className = 'small'; el.textContent = T(button.label); el.disabled = held; el.onclick = () => run(button.action, button.value); return el; }));
  }
  $('btnSync').disabled = !status.syncNow.enabled;
  $('btnSync').textContent = status.syncNow.busy ? T('Sending your data…') : T('Sync now');
  $('version').textContent = version ? T('Version {0}', version) : '';
  renderAdvanced();
}

function renderAdvanced() {
  const config = snapshot.config || {};
  $('advFolder').textContent = config.watchFile ? (streaming().ids ? T('Hidden for streaming') : config.watchFile) : T('Not found yet');
  const name = shownMe()?.account?.displayName || shownMe()?.account?.username;
  $('advDiscord').textContent = config.companionCredential ? (name ? T('{0} (Discord)', name) : T('Signed in with Discord')) : T('This PC, not signed in');
  $('btnSwitch').hidden = !config.companionCredential;
  $('btnSignIn').hidden = Boolean(config.companionCredential);
  const servers = Array.isArray(snapshot.state?.device?.servers) ? snapshot.state.device.servers : [];
  const wanted = ['', ...servers.map((server) => server.discordId)].join('|');
  $('serverRow').hidden = !servers.length;
  if ($('serverList').dataset.servers !== wanted) {
    $('serverList').dataset.servers = wanted;
    $('serverList').replaceChildren(new Option(T('Automatic (from your guild)'), ''), ...servers.map((server) => new Option(server.name || server.discordId, server.discordId)));
  }
  $('storeUpdate').hidden = !storePackage;
  $('btnStore').hidden = !storePackage;
  $('autoUpdateRow').hidden = storePackage;
  // Store build too (9.6.2): it asks the Store at once and says when the Store has not released the newest version yet.
  $('btnCheckUpdates').hidden = false;
  renderAccounts();
  const problems = snapshot.problems || [];
  $('noProblems').hidden = problems.length > 0;
  $('problemList').replaceChildren(...problems.map(problemItem));
  $('activity').replaceChildren(...logs.slice(-30).reverse().map((entry) => { const item = document.createElement('li'); item.textContent = `${new Date(entry.time).toLocaleTimeString(languageUI.language)} ${M(entry.message)}`; return item; }));
}
const element = (tag, text, className) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; };
// All problems: what is wrong, the server's reason when it gave one, and what to do.
function problemItem(problem) {
  const help = window.guildedProblemHelp(problem);
  const item = element('li');
  item.append(element('strong', words(help.title)));
  if (help.reason) item.append(element('span', T('Reason: {0}', M(help.reason)), 'note'));
  if (help.fix) item.append(element('span', words(help.fix), 'note'));
  return item;
}
// Advanced > WoW accounts: one switch per account (the first one is changed with Choose folder).
function renderAccounts() {
  const rows = snapshot.accountRows || [];
  $('accountsSection').hidden = !rows.length;
  const items = rows.map((row) => {
    const [key, ...values] = row.text;
    // "{0}: {1}" is an account and its error: the error is the part to translate.
    const shown = values.map((value, index) => (value && typeof value === 'object' && value.ago ? ago(value.ago) : key === '{0}: {1}' && index === 1 ? M(value) : index === 0 && streaming().ids ? HIDDEN : value));
    return { file: row.file, on: row.on, first: row.first, waiting: row.waiting, offered: row.offered, text: T(key, ...shown), names: streaming().ids ? '' : (row.characters || []).join(', ') };
  });
  const wanted = items.length ? JSON.stringify(items) : '';
  // Redrawn only when something changed, so a state update never takes the focus from a switch.
  if (($('accountList').dataset.rows || '') === wanted) return;
  $('accountList').dataset.rows = wanted;
  $('accountList').replaceChildren(...items.map((row) => {
    const item = element('li'), label = element('label', undefined, 'check'), box = element('input');
    if (row.names) item.append(element('strong', row.names));
    // Nothing to switch yet: it can be added once Guilded has saved on it.
    if (row.waiting) { item.append(element('span', row.text, 'note')); return item; }
    if (row.offered) {
      const add = element('button', T('Add'), 'small'), no = element('button', T('Not mine'), 'small'), buttons = element('div', undefined, 'row');
      add.type = no.type = 'button';
      add.onclick = () => run('account-add', row.file);
      no.onclick = () => run('account-not-mine', row.file);
      buttons.append(add, no);
      item.append(element('span', row.text, 'note'), buttons);
      return item;
    }
    box.type = 'checkbox'; box.checked = row.on; box.disabled = row.first;
    box.onchange = async () => {
      box.disabled = true;
      try { await api.setAccount(row.file, box.checked); } catch (error) { $('accountsResult').textContent = M(error?.message) || T('This action could not be completed.'); }
      $('accountList').dataset.rows = 'stale';
      await reload();
    };
    label.append(box, ' ', row.text);
    item.append(label);
    return item;
  }));
}
// Choose folder: the saved answer, and (with several accounts) one button per account to pick another.
function showFolderAnswer(answer) {
  $('folderResult').textContent = answer?.message ? M(answer.message) : '';
  $('folderChoices').replaceChildren(...(answer?.accounts || []).map((entry) => {
    const item = element('li'), button = element('button', entry.chosen ? T('Watching') : T('Use this account'), 'small');
    button.type = 'button'; button.disabled = entry.chosen === true;
    button.onclick = () => run('use-wow-account', entry.path);
    item.append(button, ' ', `${streaming().ids ? HIDDEN : entry.account} · ${entry.game} · ${entry.exists ? T('Saved {0}', ago(entry.savedAt)) : T('Nothing saved yet')}`);
    return item;
  }));
}
// Repair lists what each step did, under the button that was pressed.
const REPAIR_STATUS = { ok: 'OK', fixed: 'Fixed', 'needs-you': 'Needs you', failed: 'Failed' };
const TRANSLATED_VALUES = new Set(['The Guilded addon could not be installed: {0}', 'Settings not saved since {0}: {1}', 'Settings not saved since this start: {1}']);
function repairItem(result) {
  const [key, ...values] = result.text;
  const item = element('li'); item.dataset.status = result.status;
  item.append(element('strong', T(REPAIR_STATUS[result.status] || result.status)), ' · ', T(key, ...(TRANSLATED_VALUES.has(key) ? values.map((value) => (typeof value === 'string' ? M(value) : value)) : values)));
  return item;
}
async function runRepair(summary, list) {
  const buttons = [$('btnFind'), $('btnRepair')];
  for (const button of buttons) button.disabled = true;
  for (const id of ['findResult', 'repairResult']) $(id).textContent = '';
  for (const id of ['findList', 'repairList']) $(id).replaceChildren();
  summary.textContent = T('Checking…');
  try {
    const answer = await api.repair();
    summary.textContent = T('Repair: {0} fixed, {1} need you, {2} failed.', answer.summary.fixed, answer.summary.needsYou, answer.summary.failed);
    list.replaceChildren(...answer.results.map(repairItem));
  } catch (error) { summary.textContent = M(error?.message) || T('This action could not be completed.'); }
  for (const button of buttons) button.disabled = false;
  await reload();
}

// "Check for updates now", from Advanced or the tray: the answer stays under the button.
async function checkUpdates() {
  const button = $('btnCheckUpdates'), result = $('updateResult');
  if (button.disabled) return;
  button.disabled = true;
  $('btnUpdateNow').hidden = true;
  result.textContent = storePackage ? T('Asking Microsoft Store…') : T('Checking, and downloading a new version if there is one…');
  try {
    const answer = await api.checkUpdates();
    result.textContent = M(answer.message);
    $('btnUpdateNow').hidden = !answer.install;
  } catch (error) { result.textContent = M(error?.message) || T('This action could not be completed.'); }
  button.disabled = false;
}
$('btnCheckUpdates').onclick = () => checkUpdates();
$('btnUpdateNow').onclick = async () => {
  $('btnUpdateNow').disabled = true;
  try { const answer = await api.installUpdate(); $('updateResult').textContent = M(answer?.message); } catch (error) { $('updateResult').textContent = M(error?.message) || T('This action could not be completed.'); }
  $('btnUpdateNow').disabled = false;
};
api.onCheckUpdatesRequested?.(() => { showAdvanced(true, 'updateResult'); void checkUpdates(); });

// Backups of the member's saved data (Advanced, 9.5.12): the list with date and size, and one click to restore.
const backupReasons = { daily: 'Daily copy', 'addon-update': 'Before an addon update', standings: 'Before scores were written', 'before-restore': 'Before a restore', manual: 'Made by you' };
function backupSize(bytes) {
  if (bytes >= 1024 * 1024) return T('{0} MB', (bytes / (1024 * 1024)).toFixed(1));
  return T('{0} KB', Math.max(1, Math.round(bytes / 1024)));
}
function backupDate(iso) {
  const date = new Date(iso);
  return date.toLocaleString(languageUI.language === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeStyle: 'short' });
}
async function loadBackups(message) {
  const list = $('backupList'), result = $('backupResult');
  result.textContent = message ? M(message) : T('Checking…');
  let answer;
  try { answer = await api.listBackups(); } catch (error) { result.textContent = M(error?.message) || T('This action could not be completed.'); return; }
  const accounts = answer?.accounts || [];
  const several = accounts.length > 1;
  const items = [];
  for (const account of accounts) {
    for (const backup of account.backups) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = `${backupDate(backup.at)} · ${backupSize(backup.size)} · ${T(backupReasons[backup.reason] || 'Backup')}${several ? ` · ${account.account}` : ''}`;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'small'; button.textContent = T('Restore');
      button.disabled = answer.wowRunning === true;
      button.onclick = () => restoreBackup(account.key, backup);
      row.append(label, ' ', button);
      items.push(row);
    }
  }
  list.replaceChildren(...items);
  if (message) result.textContent = M(message);
  else if (!items.length) result.textContent = accounts.length ? T('No backups yet. The first one is made today while WoW is closed, or press Back up now.') : T('Choose your WoW folder first (Advanced).');
  else result.textContent = answer.wowRunning ? T('Close World of Warcraft to restore a backup.') : '';
}
async function restoreBackup(key, backup) {
  if (!window.confirm(T('Restore your Guilded addon data from {0}? Your current data is backed up first, so you can undo this.', backupDate(backup.at)))) return;
  for (const button of $('backupList').querySelectorAll('button')) button.disabled = true;
  $('backupResult').textContent = T('Restoring…');
  let answer;
  try { answer = await api.restoreBackup(key, backup.id); } catch (error) { answer = { ok: false, message: error?.message }; }
  await loadBackups(answer?.message || T('This action could not be completed.'));
}
$('btnBackups').onclick = () => loadBackups();
$('btnBackupNow').onclick = async () => {
  $('btnBackupNow').disabled = true;
  $('backupResult').textContent = T('Checking…');
  let answer;
  try { answer = await api.backupNow(); } catch (error) { answer = { ok: false, message: error?.message }; }
  $('btnBackupNow').disabled = false;
  await loadBackups(answer?.message || T('This action could not be completed.'));
};

// ---- actions: each one is an existing IPC call ----
async function run(action, value) {
  say('');
  try {
    switch (action) {
      case 'sign-in': return await runSignIn(false);
      case 'sign-in-switch': return await runSignIn(true);
      case 'pick-wow-folder': case 'use-wow-account': {
        const answer = action === 'pick-wow-folder' ? await api.pickWowFolder() : await api.useWowAccount(value);
        if (answer?.canceled) return;
        showFolderAnswer(answer);
        say(answer?.message, answer?.ok !== false);
        // Several accounts: the list to choose from is in Advanced.
        if (answer?.accounts?.length) showAdvanced(true, 'folderResult');
        await reload();
        return;
      }
      case 'install-addon': { const answer = await api.installAddon(); say(answer.message, answer.ok); return; }
      case 'retry': startSyncNote(T('Trying again.')); await api.recoverSync(); await api.uploadNow(); return;
      // The bot was removed from this server: ask now whether it is back (one small request).
      case 'check-server': startSyncNote(T('Checking…')); await api.uploadNow(); return;
      // Automatic setup (no sign-in): try now instead of at the planned time.
      case 'retry-setup': say(T('Trying again.')); await api.recoverSync(); return;
      case 'sync-now': startSyncNote(T('Syncing now.')); await api.uploadNow(); return;
      case 'toggle-tracking': await api.toggleTracking(); return;
      case 'problems': showAdvanced(true, 'problemsSection'); return;
      case 'accounts': showAdvanced(true, 'accountsSection'); return;
      case 'choose-server': showAdvanced(true, 'serverRow'); return;
      case 'storage': await api.openStorageSettings(); return;
      case 'switch-folder': { const answer = await api.switchLiveFolder(); if (answer?.path) say(T('Switched. Now watching {0}', answer.path)); return; }
      case 'account-add': case 'account-not-mine': {
        const answer = await api.setAccount(value, action === 'account-add');
        if (answer?.ok === false) say(T('This action could not be completed.'), false);
        else say(action === 'account-add' ? T('Added. It syncs from now on.') : T('OK. Nothing from it is sent. You can change this under Advanced > WoW accounts.'));
        await reload();
        return;
      }
      case 'copy-officer-message': {
        const guild = snapshot.state?.device?.guild?.name || snapshot.config.wowGuildName || snapshot.config.wowGuild || '';
        const text = "Hello! Could you run /setup in our guild's Discord server so the Guilded companion can sync our guild " + guild + '? Thank you!\nBonjour ! Pourriez-vous lancer /setup sur le serveur Discord de notre guilde pour que le compagnon Guilded puisse synchroniser notre guilde ' + guild + ' ? Merci !';
        try { await navigator.clipboard.writeText(text); say(T('Copied. Paste it to an officer of your guild.')); } catch { say(T('Could not copy. Ask an officer of your guild to run /setup on its Discord server.'), false); }
        return;
      }
      case 'open-store': await api.openUpdate(); return;
      case 'install-update': { const answer = await api.installUpdate(); say(answer?.message, answer?.ok !== false); return; }
      default: return;
    }
  } catch (error) { say(error?.message || T('This action could not be completed.'), false); }
}

async function runSignIn(switchAccount) {
  // The progress and the answer show on the main window.
  if (!$('advanced').hidden) showAdvanced(false);
  say(T('Opening Discord sign-in…'));
  const started = switchAccount ? await api.signInSwitch() : await api.signInStart({});
  if (!started.ok) { say(started.message || T('The sign-in could not start. Check your internet connection, then try again.'), false); return; }
  $('signInWait').hidden = false;
  $('signInLine').textContent = started.automatic ? T('Your browser opened. Choose your server there and press Connect.') : T('Your browser opened. Type {0} on the sign-in page.', started.confirm);
  signIn = started;
  let result;
  try { result = await api.signInWait(); } catch (error) { result = { ok: false, message: error?.message }; }
  $('signInWait').hidden = true;
  signIn = null;
  const outcome = window.guildedSignIn.signInOutcome(result);
  say(outcome.message, outcome.ok);
  if (result?.ok) { await reload(); await loadMe(); }
}
api.onSignInRestarted?.((started) => { if (signIn) { signIn = started; $('signInLine').textContent = T('That sign-in expired, so a new one opened in your browser (it may be behind this window).'); } });
$('btnSignInCancel').onclick = async () => { await api.signInCancel(); $('signInWait').hidden = true; signIn = null; say(T('Sign-in cancelled.'), false); };

async function loadMe() {
  me = null;
  if (!snapshot.config.companionCredential) { render(); return; }
  try { const answer = await api.companionMe(); me = answer?.ok ? answer : null; } catch { me = null; }
  render();
  void loadClaimOffers();
}

// One-click claim: characters an earlier zero-setup install of this PC reported, offered once per install (Link them / Not now).
let claimOffers = [];
async function loadClaimOffers() {
  claimOffers = [];
  // Not while the bot is out of this server: the engine's own rare check is enough.
  if (snapshot.config.companionCredential && !snapshot.config.personal && !snapshot.state?.leftServer) {
    try { const answer = await api.claimOffers(); claimOffers = answer?.ok ? answer.offers || [] : []; } catch { claimOffers = []; }
  }
  renderClaim();
}
function renderClaim() {
  const offer = claimOffers[0];
  $('claim').hidden = !offer;
  if (!offer) return;
  const name = shownMe()?.account?.displayName || shownMe()?.account?.username || '';
  $('claimText').textContent = T('Link these {0} characters to {1}?', offer.characters.length, name || T('your Discord account'));
  $('claimList').replaceChildren(...offer.characters.map((c) => { const item = document.createElement('li'); item.textContent = c.className ? `${c.name} · ${c.className}${c.level ? ' ' + c.level : ''}` : c.name; return item; }));
  $('claimTaken').textContent = offer.taken?.length ? T('Already linked to someone else: {0}. Ask an officer, or use "This isn\'t my character" in Discord.', offer.taken.join(', ')) : '';
}
async function answerClaim(action) {
  const offer = claimOffers[0];
  if (!offer) return;
  $('btnClaimLink').disabled = $('btnClaimLater').disabled = true;
  try {
    const answer = await api.claimOfferAnswer(offer.deviceId, action);
    if (answer?.ok) say(action === 'link' ? (answer.linked > 0 ? T('Linked to you.') : T('Nothing left to link: those characters are already linked, or were unlinked on purpose.')) : T('OK. We will not ask again for 7 days.'));
    else say(answer?.message || T('This action could not be completed.'), false);
    claimOffers = claimOffers.slice(answer?.ok ? 1 : 0);
  } catch (error) { say(error?.message || T('This action could not be completed.'), false); }
  $('btnClaimLink').disabled = $('btnClaimLater').disabled = false;
  renderClaim();
}
$('btnClaimLink').onclick = () => void answerClaim('link');
$('btnClaimLater').onclick = () => void answerClaim('later');
setInterval(() => void loadClaimOffers(), 10 * 60_000);
async function reload() {
  const all = await api.getAll();
  snapshot = { ...snapshot, accountRows: all.accountRows || [], otherAccount: all.otherAccount ?? null, setupAccounts: all.setupAccounts || [], config: all.config, state: all.state, problems: all.problems, savedFile: all.savedFile, addonAction: all.addonAction, update: all.update, updateNotice: all.updateNotice };
  storePackage = all.storePackage === true; version = all.version || '';
  logs = all.logs || logs;
  $('autostart').checked = all.autostart === true;
  $('autoUpdate').checked = all.config.autoUpdate !== false;
  render();
}

// ---- Advanced view ----
function showAdvanced(on, target) {
  $('home').hidden = on; $('advanced').hidden = !on;
  document.title = on ? T('Advanced') + ' · ' + T('Guilded Companion') : T('Guilded Companion');
  if (on) $('btnBack').focus(); else $('btnAdvanced').focus();
  if (on) void loadBackups().catch(() => {});
  if (on) void loadDiscordStatus().catch(() => {});
  if (on) void loadInviteHelper().catch(() => {});
  // "See why" and friends land on their section, not at the top.
  if (on && target) $(target).scrollIntoView({ block: 'start' });
}
$('btnAdvanced').onclick = () => showAdvanced(true);
$('btnBack').onclick = () => showAdvanced(false);
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !$('advanced').hidden) showAdvanced(false); });
$('btnSync').onclick = () => run('sync-now');
$('btnFolder').onclick = () => run('pick-wow-folder');
$('btnFind').onclick = () => runRepair($('findResult'), $('findList'));
$('btnRepair').onclick = () => runRepair($('repairResult'), $('repairList'));
$('btnReinstall').onclick = async () => { $('repairList').replaceChildren(); $('repairResult').textContent = T('Checking…'); const answer = await api.reinstallAddon(); $('repairResult').textContent = M(answer?.message) || ''; };
$('btnSignIn').onclick = () => run('sign-in');
$('btnSwitch').onclick = () => run('sign-in-switch');
$('btnServer').onclick = async () => { const answer = await api.deviceChooseServer($('serverList').value); say(answer?.message, answer?.ok !== false); };
$('linkConnections').onclick = (event) => { event.preventDefault(); void api.openConnections(); };
$('autostart').onchange = async (event) => { event.target.checked = await api.setAutostart(event.target.checked); };
$('autoUpdate').onchange = async (event) => { event.target.checked = await api.setAutoUpdate(event.target.checked); };
// Discord status (10.1): the member's next raid on their Discord profile; officers can turn it off for the server.
function showDiscordStatus(status) {
  if (!status) return;
  $('discordStatus').checked = status.on !== false;
  $('serverStatusRow').hidden = status.officer !== true;
  $('serverStatus').checked = status.serverOn !== false;
  let line = '';
  if (status.on === false) line = T('Off. Your Discord status shows nothing from Guilded.');
  else if (!status.signedIn) line = T('Sign in with Discord to show your raids.');
  else if (status.serverOn === false) line = T('Your officers turned this off for the server.');
  else if (status.raid && status.discord) line = T('Showing {0} on your Discord status.', status.raid.title);
  else if (status.raid) line = T('Open Discord on this PC to show {0}.', status.raid.title);
  else line = T('No raid in the next day. Your Discord status shows nothing from Guilded.');
  $('discordStatusResult').textContent = line;
}
async function loadDiscordStatus() { showDiscordStatus(await api.discordStatusGet()); }
$('discordStatus').onchange = async (event) => { showDiscordStatus(await api.setDiscordStatus(event.target.checked)); };
// Party invite helper: on unless the member turns it off.
async function loadInviteHelper() { $('inviteHelper').checked = (await api.inviteHelperGet()) !== false; }
$('inviteHelper').onchange = async (event) => { event.target.checked = await api.setInviteHelper(event.target.checked); };
$('serverStatus').onchange = async (event) => {
  const answer = await api.setServerRaidStatus(event.target.checked);
  if (answer?.ok === false) { event.target.checked = !event.target.checked; $('discordStatusResult').textContent = T('Could not change the server setting: {0}', answer.error || ''); return; }
  await loadDiscordStatus();
};
$('btnStore').onclick = () => api.openStoreListing();
$('btnReport').onclick = async () => { const report = await api.copyProblemReport(); $('reportNote').textContent = T('Support summary {0} is copied. Paste it in Discord with /report bug, or send it to an officer. It holds no file paths, names or passwords.', report.reference); };
$('btnReset').onclick = () => api.removeData();
$('btnExport').onclick = async () => { $('exportResult').textContent = ''; const result = await api.exportSheets(undefined); if (!result.canceled) $('exportResult').textContent = M(result.message); };
$('btnGRM').onclick = async () => { const result = await api.convertGRM({ guild: $('grmGuild').value, realm: $('grmRealm').value, edition: 'forever', includePrivate: $('grmPrivate').checked }); if (!result.canceled) $('grmResult').textContent = M(result.message); };
for (const id of ['language', 'advLanguage']) $(id).addEventListener('change', async (event) => { languageUI.set(event.target.value); await api.setLanguage?.(event.target.value); $('language').value = $('advLanguage').value = languageUI.language; render(); });
document.addEventListener('companion-language', () => { $('language').value = $('advLanguage').value = languageUI.language; });
// The companion process cannot see the network card: tell it, so "This PC is offline" is accurate.
const reportOnline = () => { void api.setOnline?.(navigator.onLine).catch(() => {}); };
window.addEventListener('online', () => { reportOnline(); void api.recoverSync?.().catch(() => {}); });
window.addEventListener('offline', reportOnline);
if (!navigator.onLine) reportOnline();

api.onState((next) => { snapshot = { ...snapshot, state: next.state, problems: next.problems, savedFile: next.savedFile, addonAction: next.addonAction, update: next.update, updateNotice: next.updateNotice, otherAccount: next.otherAccount, setupAccounts: next.setupAccounts || [], accountRows: next.accountRows || [] }; render(); endSyncNote(); });
api.onUpdateProgress?.((percent) => say(T('Downloading and checking the update: {0}%', percent)));
api.onLog((entry) => { logs = [...logs, entry].slice(-100); renderAdvanced(); });
$('language').value = $('advLanguage').value = languageUI.language;
reload().then(loadMe).catch((error) => say(error?.message || T('This action could not be completed.'), false));
// "Just now / 3 min ago" stays true while the window is open.
setInterval(render, 60_000);
