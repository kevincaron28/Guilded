// The navigation remains visible when JavaScript is unavailable.
for (const header of document.querySelectorAll('.site-header')) {
  const toggle = header.querySelector('.menu-toggle');
  const navigation = header.querySelector('nav');
  if (!toggle || !navigation) continue;
  const close = () => {
    toggle.setAttribute('aria-expanded', 'false');
    header.classList.remove('is-open');
  };
  toggle.hidden = false;
  header.classList.add('nav-ready');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    header.classList.toggle('is-open', open);
  });
  navigation.addEventListener('click', event => {
    if (event.target.closest('a')) close();
  });
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header.classList.contains('is-open')) {
      close();
      toggle.focus();
    }
  });
  document.defaultView.matchMedia('(min-width: 981px)').addEventListener('change', close);
}

// Copy that changes by itself at a set instant (Season 2 and the first raids, 9 December 2026): data-switch-at with
// data-after-en / data-after-fr. The data-en / data-fr pair is replaced too, so the language switch keeps the new copy.
for (const node of document.querySelectorAll('[data-switch-at]')) {
  const apply = () => {
    node.dataset.en = node.dataset.afterEn;
    node.dataset.fr = node.dataset.afterFr;
    node.textContent = document.documentElement.lang === 'fr' ? node.dataset.fr : node.dataset.en;
  };
  const wait = Date.parse(node.dataset.switchAt) - Date.now();
  if (wait <= 0) apply();
  else if (wait < 2 ** 31) document.defaultView.setTimeout(apply, wait);
}

// Standard tab keyboard behavior: arrows, Home and End move and select.
for (const tour of document.querySelectorAll('[data-tabs]')) {
  const tabs = [...tour.querySelectorAll('[role="tab"]')];
  const select = tab => {
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
  };
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[next]);
      tabs[next].focus();
    });
  }
}

for (const block of document.querySelectorAll('pre')) {
  const code = block.querySelector('code');
  if (!code) continue;
  const button = document.createElement('button'); button.type = 'button'; button.className = 'copy'; button.textContent = 'Copy';
  button.setAttribute('aria-label', document.documentElement.lang === 'fr' ? 'Copier ce bloc de commandes' : 'Copy this command block');
  if (document.documentElement.lang === 'fr') button.textContent = 'Copier';
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code.textContent); button.textContent = document.documentElement.lang === 'fr' ? 'Copié' : 'Copied'; }
    catch { button.textContent = document.documentElement.lang === 'fr' ? 'Sélectionnez et copiez le texte' : 'Select and copy the text'; }
  });
  block.before(button);
}

// Menu drop-downs (<details>, usable without this script): one open at a time; a click elsewhere
// or Escape closes them.
const navGroups = [...document.querySelectorAll('.nav-group')];
for (const group of navGroups) group.addEventListener('toggle', () => {
  if (group.open) for (const other of navGroups) if (other !== group) other.open = false;
});
document.addEventListener('click', event => {
  for (const group of navGroups) if (group.open && !group.contains(event.target)) group.open = false;
});
document.addEventListener('keydown', event => {
  const open = event.key === 'Escape' && navGroups.find(group => group.open);
  if (open) { open.open = false; open.querySelector('summary').focus(); }
});

// The header's version switcher outside an edition's pages: show the visitor's remembered WoW
// version (the guilded_edition cookie the website sets in /forever/).
const remembered = /(?:^|;\s*)guilded_edition=([a-z-]{1,20})/.exec(document.cookie)?.[1];
for (const menu of document.querySelectorAll('.edition-menu')) {
  const choice = remembered && menu.querySelector(`a[data-edition="${remembered}"]`);
  const playing = menu.querySelector('[data-edition-playing]');
  if (!choice || !playing) continue;
  playing.querySelector('strong').innerHTML = choice.innerHTML;
  playing.hidden = false;
  menu.querySelector('[data-edition-none]').hidden = true;
}

// One version on the home page. Its date is printed by the build; the CurseForge lag note comes from /releases.json
// (site/release-line.mjs). The file ids themselves are updated separately.
const releaseNote = document.querySelector('[data-release-note]');
if (releaseNote) {
  fetch('/releases.json', { headers: { accept: 'application/json' } })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      const version = data?.guilded?.github?.version;
      const curseforge = data?.guilded?.curseforge?.version;
      if (typeof version !== 'string' || !version) return;
      const versionNode = releaseNote.querySelector('[data-release-version]');
      if (versionNode) versionNode.textContent = version;
      const lag = releaseNote.querySelector('[data-release-lag]');
      if (lag) lag.hidden = !(typeof curseforge === 'string' && curseforge !== '' && curseforge !== version);
    })
    .catch(() => { /* the printed version still stands */ });
}

// "This week on Guilded" and each edition hub's leaderboard: public numbers from the bot
// (summary.json, no player names). Those numbers stay hidden when they cannot load, e.g. in the
// static preview; the hub's links to the full leaderboard still work.
const live = document.querySelector('[data-live-summary]');
if (live) {
  const numbers = live.querySelector('[data-live="numbers"]') ?? live;
  fetch(`${live.dataset.liveSummary || '/leaderboards/summary.json'}?lang=${document.documentElement.lang === 'fr' ? 'fr' : 'en'}`, { headers: { accept: 'application/json' } })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!data || typeof data.ratedRunsThisWeek !== 'number' || data.ratedRunsThisWeek <= 0) return;
      live.hidden = false;
      live.querySelector('[data-live="runs"]').textContent = String(data.ratedRunsThisWeek);
      live.querySelector('[data-live="guilds"]').textContent = String(Number(data.guilds) || 0);
      const runs = Array.isArray(data.topRuns) ? data.topRuns.slice(0, 3) : [];
      const list = live.querySelector('[data-live="top"]');
      list.replaceChildren(...runs.map(run => {
        const item = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = String(run.dungeon);
        // "score 358": the number says what it is, and the line under the list says what it means.
        const points = document.createElement('b');
        points.textContent = `score\u00a0${run.score}`; // no line break between the word and its number
        item.append(name, ` · ${run.levels} · ${run.time} · `, points);
        return item;
      }));
      list.hidden = !runs.length;
      const note = live.querySelector('[data-live="score-note"]');
      if (note) note.hidden = !runs.length;
      live.querySelector('[data-live="empty"]').hidden = runs.length > 0;
      numbers.hidden = false;
    })
    .catch(() => { /* the rest of the page does not depend on it */ });
}

// "Recent activity" (beta, 16 December 2026): a carousel of the newest public dungeon runs, duels
// and raid boss kills (recent.json from the bot). Only what the leaderboards already show: guilds
// that keep runs private, hidden profiles and test servers never reach the feed. The section stays
// hidden until the feed answers with at least one card, e.g. it stays hidden in the static preview.
{
  const box = document.querySelector('[data-recent-feed]');
  if (box) {
    const part = name => box.querySelector(`[data-recent="${name}"]`);
    const image = part('image'), link = part('link');
    const kinds = {
      en: { dungeon: 'Dungeon run', duel: 'Duel', raid: 'Raid boss kill', of: 'of', paused: 'Paused', play: 'Play', pause: 'Pause' },
      fr: { dungeon: 'Donjon', duel: 'Duel', raid: 'Boss de raid', of: 'sur', paused: 'En pause', play: 'Lecture', pause: 'Pause' }
    };
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let items = [], index = 0, timer = 0, refresh = 0, held = calm, hovering = false, generation = 0;
    const lang = () => (document.documentElement.lang === 'fr' ? 'fr' : 'en');
    const sameSite = url => typeof url === 'string' && url.startsWith('/') && !url.startsWith('//');
    const ago = at => {
      const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
      if (!Number.isFinite(minutes)) return '';
      const fr = lang() === 'fr';
      if (minutes < 60) return fr ? `il y a ${minutes} min` : `${minutes} min ago`;
      const hours = Math.round(minutes / 60);
      if (hours < 48) return fr ? `il y a ${hours} h` : `${hours} h ago`;
      const days = Math.round(hours / 24);
      return fr ? `il y a ${days} j` : `${days} days ago`;
    };
    const show = (next) => {
      if (!items.length) return;
      index = (next + items.length) % items.length;
      const item = items[index], copy = kinds[lang()];
      image.src = item.card;
      image.alt = `${item.title}. ${item.detail}`;
      link.href = item.url;
      part('kind').textContent = [copy[item.kind] ?? item.kind, ago(item.at)].filter(Boolean).join(' · ');
      part('title').textContent = item.title;
      part('detail').textContent = item.detail;
      part('count').textContent = items.length > 1 ? `${index + 1} ${copy.of} ${items.length}` : '';
      const ahead = items[(index + 1) % items.length];
      if (ahead && ahead !== item) document.createElement('img').src = ahead.card;
    };
    const stop = () => { clearInterval(timer); timer = 0; };
    const play = () => {
      stop();
      if (held || hovering || document.hidden || items.length < 2) return;
      timer = setInterval(() => show(index + 1), 6000);
    };
    const pauseButton = part('pause');
    const paint = () => {
      const copy = kinds[lang()];
      pauseButton.setAttribute('aria-pressed', String(held));
      pauseButton.textContent = held ? '▶' : '❚❚';
      const label = held ? copy.play : copy.pause;
      pauseButton.dataset.labelEn = held ? kinds.en.play : kinds.en.pause;
      pauseButton.dataset.labelFr = held ? kinds.fr.play : kinds.fr.pause;
      pauseButton.setAttribute('aria-label', label);
    };
    const load = () => {
      const mine = ++generation;
      fetch(`${box.dataset.recentFeed}?lang=${lang()}`, { headers: { accept: 'application/json' } })
        .then(response => (response.ok ? response.json() : null))
        .then(data => {
          if (mine !== generation) return;
          const fresh = Array.isArray(data?.items)
            ? data.items.filter(item => item && sameSite(item.card) && sameSite(item.url) && typeof item.title === 'string')
            : [];
          clearTimeout(refresh);
          refresh = setTimeout(load, Math.max(60, Number(data?.refreshSeconds) || 120) * 1000);
          if (!fresh.length) { box.hidden = true; stop(); return; }
          const current = items[index]?.card;
          items = fresh;
          const keep = items.findIndex(item => item.card === current);
          box.hidden = false;
          show(keep >= 0 ? keep : 0);
          paint();
          play();
        })
        .catch(() => { /* the rest of the page does not depend on it */ });
    };
    // A card picture that fails (the renderer can be busy) is skipped, not shown broken.
    image.addEventListener('error', () => {
      if (items.length < 2) { box.hidden = true; return; }
      items.splice(index, 1);
      show(index);
    });
    part('prev').addEventListener('click', () => { show(index - 1); play(); });
    part('next').addEventListener('click', () => { show(index + 1); play(); });
    pauseButton.addEventListener('click', () => { held = !held; paint(); play(); });
    const stage = part('stage');
    stage.addEventListener('mouseenter', () => { hovering = true; stop(); });
    stage.addEventListener('mouseleave', () => { hovering = false; play(); });
    stage.addEventListener('focusin', () => { hovering = true; stop(); });
    stage.addEventListener('focusout', () => { hovering = false; play(); });
    document.addEventListener('visibilitychange', play);
    // language.js runs after this deferred script and sets the page language, so the first load waits for it.
    document.addEventListener('kc-language', () => { if (items.length || generation) load(); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load, { once: true });
    else load();
  }
}

// Status page: probe the public health and leaderboard routes from the visitor's browser.
{
  // A bilingual page holds one board per language; each is filled in its own language.
  const boards = [...document.querySelectorAll('[data-status-board]')];
  if (boards.length) {
    const texts = {
      en: { site: 'You are reading this page, so it is up.', up: 'Up', version: 'version', down: 'Not answering right now. See the steps below.', checked: 'Checked' },
      fr: { site: 'Vous lisez cette page, donc il est en ligne.', up: 'En ligne', version: 'version', down: 'Ne répond pas en ce moment. Voyez les étapes ci-dessous.', checked: 'Vérifié à' }
    };
    const copy = (board) => (board.closest('[lang="fr"]') ? texts.fr : texts.en);
    const show = (key, ok, pick) => {
      for (const board of boards) {
        const row = board.querySelector(`[data-status="${key}"]`);
        row.dataset.state = ok ? 'up' : 'down';
        row.querySelector('[data-status-text]').textContent = pick(copy(board));
      }
    };
    const probe = async (url) => {
      const started = Date.now();
      const response = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
      return { response, ms: Math.round(Date.now() - started) };
    };
    show('site', true, t => t.site);
    Promise.all([
      probe('/health').then(async ({ response, ms }) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json().catch(() => ({}));
        show('bot', true, t => `${t.up}${data.version ? ` · ${t.version} ${data.version}` : ''} · ${ms} ms`);
      }).catch(() => show('bot', false, t => t.down)),
      probe('/leaderboards/summary.json').then(({ response, ms }) => {
        if (!response.ok) throw new Error(String(response.status));
        show('boards', true, t => `${t.up} · ${ms} ms`);
      }).catch(() => show('boards', false, t => t.down))
    ]).then(() => {
      for (const board of boards) board.parentElement.querySelector('[data-status-meta]').textContent = `${copy(board).checked} ${new Date().toLocaleTimeString(copy(board) === texts.fr ? 'fr-CA' : 'en-CA', { hour: 'numeric', minute: '2-digit' })}`;
    });
  }
}

// Quick reference: search and role chips filter the command tables. The full list stays in the HTML.
const refTools = document.querySelector('[data-ref-tools]');
if (refTools) {
  const search = refTools.querySelector('[data-ref-search]');
  const rows = [...document.querySelectorAll('main table tbody tr')];
  const applyRefFilter = () => {
    const query = search.value.trim().toLowerCase();
    const role = refTools.querySelector('[data-role][aria-pressed="true"]')?.dataset.role ?? '';
    for (const row of rows) {
      const text = row.textContent.toLowerCase();
      const who = (row.lastElementChild?.textContent ?? '').toLowerCase();
      row.hidden = (query !== '' && !text.includes(query)) || (role !== '' && !who.includes(role.toLowerCase()));
    }
  };
  search.addEventListener('input', applyRefFilter);
  for (const button of refTools.querySelectorAll('[data-role]')) {
    button.addEventListener('click', () => {
      for (const other of refTools.querySelectorAll('[data-role]')) other.setAttribute('aria-pressed', String(other === button));
      applyRefFilter();
    });
  }
}

// Guide hub search. The full list stays in the HTML; this only hides rows that miss the query.
function guideMatches(text, query) {
  const needle = query.trim().toLowerCase();
  return needle === "" || text.toLowerCase().includes(needle);
}
for (const input of document.querySelectorAll("[data-guide-search]")) {
  const list = document.querySelector("[data-guide-list]");
  const empty = document.querySelector("[data-guide-empty]");
  if (!list) continue;
  const apply = () => {
    let shown = 0;
    for (const item of list.querySelectorAll("[data-guide]")) {
      const hit = guideMatches(item.textContent, input.value);
      item.hidden = !hit;
      if (hit) shown += 1;
    }
    if (empty) empty.hidden = shown > 0;
  };
  input.addEventListener("input", apply);
}

// Guide screenshots that are not captured yet (docs/SCREENSHOT_SHOTLIST.md): show the marked placeholder, never a broken image.
for (const image of document.querySelectorAll('img.guide-shot-img')) {
  const figure = image.closest('figure.guide-shot');
  const missing = () => figure?.classList.add('shot-missing');
  const present = () => figure?.classList.remove('shot-missing');
  image.addEventListener('error', missing);
  image.addEventListener('load', present);
  if (image.complete && image.naturalWidth === 0 && image.currentSrc) missing();
}

// Trash Pull friend links (/trash-pull-friend/?c=CODE, 10 December 2026): show the code and hand it to the game with an
// Android intent link (Chrome opens the app, or Google Play when it is not installed).
for (const box of document.querySelectorAll('[data-trashpull-friend]')) {
  const code = (new URLSearchParams(document.location.search).get('c') || '').toUpperCase();
  if (!/^[A-Z]{6}$/.test(code)) continue;
  for (const node of box.querySelectorAll('[data-friend-code]')) node.textContent = code;
  for (const node of box.querySelectorAll('[data-friend-line]')) node.hidden = false;
  for (const node of box.querySelectorAll('[data-friend-none]')) node.hidden = true;
  const play = 'https://play.google.com/store/apps/details?id=top.kcaron.trashpull';
  const open = box.querySelector('[data-friend-open]');
  if (open && /android/i.test(navigator.userAgent)) open.href = `intent://f/${code}#Intent;scheme=trashpull;package=top.kcaron.trashpull;S.browser_fallback_url=${encodeURIComponent(play)};end`;
}
