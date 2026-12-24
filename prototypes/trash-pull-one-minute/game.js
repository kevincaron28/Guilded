// Trash Pull redesign prototype: one minute, one thumb. Pure canvas 2D; runs in a phone browser and headless in Node.
// Not the real game's code: a feel test to approve before the real engine is touched.
export const T = {
  en: { play: "PULL!", min: "1 MINUTE", again: "AGAIN", next: "NEXT PULL", home: "Home", win: "CLEARED!", lose: "SO CLOSE", kills: "kills", combo: "best combo", pulls: "big pulls", drag: "Drag to run", tap: "TAP: PULL!", pick: "Pick one!", heroes: "Heroes", road: "Road", hall: "Hall", friends: "Friends", fights: "Fights", evo: "EVOLVED", mage: "MAGE", lv: "Level 12", left: "Boss had {n}% left", ot: "OVERTIME!", frenzy: "FRENZY!", best: "NEW BEST!", event: "Great Pull", crypt: "Today's crypt", gift: "Gift", elite: "ELITE", mode: "Cards", slow: "slow motion", live: "no slowdown", pause: "full pause",
    c: { bolt: ["Ember Bolt", "+1 fireball"], chain: ["Chain Spark", "hits 6 more"], orbit: ["Frost Orbit", "ice shield"], nova: ["Winter's Breath", "freeze all"], haste: ["Hourglass", "cast faster"], evo: ["Phoenix Volley", "FIRE STORM"] } },
  fr: { play: "PULL !", min: "1 MINUTE", again: "ENCORE", next: "PULL SUIVANT", home: "Accueil", win: "NETTOYÉ !", lose: "SI PROCHE", kills: "victimes", combo: "meilleur combo", pulls: "gros pulls", drag: "Glisse pour courir", tap: "TOUCHE : PULL !", pick: "Choisis !", heroes: "Héros", road: "Route", hall: "Hall", friends: "Amis", fights: "Combats", evo: "ÉVOLUÉ", mage: "MAGE", lv: "Niveau 12", left: "Il restait {n} % au boss", ot: "PROLONGATION !", frenzy: "FRÉNÉSIE !", best: "RECORD !", event: "Grand Ménage", crypt: "Crypte du jour", gift: "Cadeau", elite: "ÉLITE", mode: "Cartes", slow: "au ralenti", live: "sans ralenti", pause: "pause complète",
    c: { bolt: ["Trait de braise", "+1 boule de feu"], chain: ["Étincelle", "6 de plus"], orbit: ["Orbite de givre", "bouclier de glace"], nova: ["Souffle d'hiver", "gèle tout"], haste: ["Sablier", "sorts plus vite"], evo: ["Salve du phénix", "TEMPÊTE DE FEU"] } }
};
const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3), back = (t) => { t = clamp(t, 0, 1) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };
const FONT = "Skranji";
const KIND = {
  meadow_wolf: { hp: 9, sp: 84, r: 11, dmg: 6, s: 1.15, c: "#c9c2b8" }, candle_digger: { hp: 11, sp: 66, r: 11, dmg: 6, s: 1.15, c: "#ff9a4a" },
  bristle_boar: { hp: 24, sp: 100, r: 13, dmg: 9, s: 1.15, c: "#c08058" }, thicket_bear: { hp: 70, sp: 54, r: 19, dmg: 13, s: 1.15, c: "#a5683c" },
  digger_overseer: { hp: 420, sp: 50, r: 26, dmg: 14, s: 1.25, c: "#ff8a3a", elite: true }, gnashfang: { hp: 3700, sp: 66, r: 34, dmg: 18, s: 1.35, c: "#ffd27a", boss: true }
};
export const LEVEL_AT = [14, 58, 125, 220, 345, 500]; // kills for each card
const PULL_AT = [45, 80, 100, 115, 130, 140];
export const RUN = 60, BOSS_AT = 42, OVER = 12;
/** Monsters wanted around the hero at each second: never empty, and no quiet spot while the boss stands. */
export const crowd = (t) => t < 10 ? 30 + t * 2.2 : t < 30 ? 52 + (t - 10) * 2.6 : t < BOSS_AT ? 104 + (t - 30) * 1.2 : 84 + (t - BOSS_AT) * 1.6;
/** Monsters toughen as the minute burns, a little slower than your cards do. */
const tough = (t) => 1 + t / 11 + (t > 22 ? (t - 22) / 9 : 0);

export function createGame({ W, H, img, meta, makeCanvas, rnd = Math.random, sfx = () => {}, buzz = () => {}, lang = "en", low = false }) {
  const tint = (fn) => { const c = makeCanvas(img.atlas.width, img.atlas.height), x = c.getContext("2d"); x.drawImage(img.atlas, 0, 0); x.globalCompositeOperation = "source-atop"; fn(x); x.fillRect(0, 0, c.width, c.height); return c; };
  const white = tint((x) => { x.fillStyle = "#fffbe8"; }), dark = tint((x) => { x.fillStyle = "rgba(26,8,34,0.86)"; }), ice = tint((x) => { x.fillStyle = "rgba(120,200,255,0.6)"; });
  const G = { state: "home", lang, mode: "slow", rt: 0, stats: null, best: 0, bestKills: 0, plays: 0, win: false };
  const L = () => T[G.lang];
  let g = null; // the run
  const input = { stick: null };
  const rr = (a, b) => a + rnd() * (b - a);

  function start() {
    G.state = "fight"; G.plays++;
    g = { t: 0, at: G.rt, hero: { x: 0, y: 0, vx: 0, vy: 0, hp: 100, max: 100, face: 1, moving: false, cast: 0, inv: 0, hurt: 0 }, cam: { x: 0, y: 0, z: 1.12 }, ts: 1, hold: 0, mons: [], shots: [], parts: [], nums: [], decals: [], coins: [], bolts: [], rings: [], tele: [], bodies: [],
      w: { bolt: 1, chain: 0, orbit: 0, nova: 0, haste: 0, evo: 0 }, cd: { bolt: 0.12, chain: 0.4, nova: 0.8 }, kills: 0, lvl: 0, cards: null, meter: 0, pullN: 0, pull: null, pulls: 0, combo: 0, comboAt: 0, bestCombo: 0, comboPop: 0,
      shake: 0, flash: 0, flashC: "#fff", red: 0, boss: null, banner: null, spawnAt: 0, dead: 0, won: 0, gold: 0, elite: false, frenzy: false, id: 1, orbA: 0, dmgTaken: 0, slowTime: 0, said: {}, moved: false, pickLog: [], waveA: rr(0, TAU) };
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU + rr(-0.1, 0.1), d = rr(125, 215); spawn(i % 3 ? "meadow_wolf" : "candle_digger", Math.cos(a) * d, Math.sin(a) * d * 1.15); }
    for (let i = 0; i < 26; i++) g.decals.push({ k: ["decal:grass", "decal:stones", "decal:flowers", "decal:grass"][i % 4], x: rr(-420, 420), y: rr(-620, 620), s: rr(0.8, 1.2), life: 1e9 });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + rr(-0.3, 0.3), d = rr(290, 640); g.decals.push({ k: i % 3 === 0 ? "env:pillar:vale" : "env:grave:vale", x: Math.cos(a) * d, y: Math.sin(a) * d, s: 1.15, life: 1e9, tall: true }); }
    banner(L().play, "#ffd34d", 0.75); sfx("horn", 0.5, 1.25); sfx("go", 0.5); buzz(25);
  }
  const banner = (text, color, life = 1.1, sub) => { g.banner = { text, color, life, at: G.rt, sub }; };
  function spawn(k, x, y, extra = {}) { const d = KIND[k]; const hp = d.boss ? d.hp : d.elite ? d.hp : d.hp * tough(g.t); const m = { id: g.id++, k, x, y, vx: 0, vy: 0, hp, max: hp, r: d.r, face: x < g.hero.x ? 1 : -1, hit: 0, sq: 0, froz: 0, orb: 0, ph: rr(0, 9), born: g.t, sp: d.sp * rr(0.88, 1.15), ...extra }; g.mons.push(m); return m; }
  function spawnBurst(n) {
    // crowds come from a side that turns, so there is always a gap to run through
    g.waveA += rr(1.2, 2.4);
    const t = g.t, vw = W / g.cam.z / 2 + 34, vh = H / g.cam.z / 2 + 34;
    for (let i = 0; i < n; i++) {
      const a = g.waveA + rr(-1.05, 1.05), c = Math.cos(a), s = Math.sin(a), k = Math.min(vw / Math.max(0.01, Math.abs(c)), vh / Math.max(0.01, Math.abs(s)));
      const q = rnd(), kind = t > 26 && q < 0.07 ? "thicket_bear" : t > 12 && q < 0.26 ? "bristle_boar" : q < 0.62 ? "meadow_wolf" : "candle_digger";
      spawn(kind, g.cam.x + c * k + rr(-26, 26), g.cam.y + s * k + rr(-26, 26));
    }
  }
  const part = (p) => { if (g.parts.length < (low ? 220 : 520)) g.parts.push({ vx: 0, vy: 0, g: 0, drag: 2.5, life: 0.4, max: p.life || 0.4, s: 6, grow: 0, rot: rr(0, TAU), spin: 0, add: true, key: "fx:dot", ...p }); };
  function burst(x, y, n, o) { for (let i = 0; i < n; i++) { const a = rr(0, TAU), v = rr(o.v[0], o.v[1]); part({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: Array.isArray(o.c) ? o.c[(rnd() * o.c.length) | 0] : o.c, life: rr(o.life[0], o.life[1]), s: rr(o.s[0], o.s[1]), ...o.x }); } }
  const ring = (x, y, r, c, life = 0.4, w = 10) => g.rings.push({ x, y, r, c, life, max: life, w });
  function hurtMon(m, dmg, fx, fy, force = 90, crit = false) {
    if (m.dead) return;
    m.hp -= dmg; if (m.hit <= 0) m.hit = 0.1; m.sq = 1;
    const dx = m.x - fx, dy = m.y - fy, d = Math.hypot(dx, dy) || 1, mass = m.k === "gnashfang" ? 0.04 : m.k === "digger_overseer" ? 0.12 : m.k === "thicket_bear" ? 0.4 : 1;
    m.vx += (dx / d) * force * mass; m.vy += (dy / d) * force * mass;
    burst(m.x, m.y - 6, crit ? 5 : 2, { c: ["#fff2b0", "#ffb648", "#fff"], v: [90, 260], life: [0.12, 0.26], s: [3, 6], x: { key: "fx:spark", align: true } });
    if (KIND[m.k].boss || KIND[m.k].elite || (crit && m.k === "thicket_bear")) { if (g.nums.length < 9 && (crit || m.hitN === undefined || g.t - m.hitN > 0.18)) { m.hitN = g.t;  g.nums.push({ x: m.x + rr(-14, 14), y: m.y - 26, v: Math.round(dmg * 7), at: g.t, big: crit }); } }
    sfx("hit", 0.16, rr(0.85, 1.2));
    if (m.hp <= 0) killMon(m, dx / d, dy / d, force);
  }
  function killMon(m, dx, dy, force) {
    m.dead = true; g.kills++; g.combo++; g.comboAt = g.t; g.comboPop = 1; g.bestCombo = Math.max(g.bestCombo, g.combo); if (!g.pull) g.meter++;
    const def = KIND[m.k], big = def.boss ? 5 : def.elite ? 2.6 : m.k === "thicket_bear" ? 1.7 : 1, v = (120 + Math.min(420, force * 1.5)) * rr(0.8, 1.3);
    if (g.bodies.length < 46) g.bodies.push({ k: m.k, x: m.x, y: m.y, vx: dx * v, vy: dy * v, z: 0, vz: rr(120, 230), rot: 0, spin: rr(7, 14) * (dx < 0 ? -1 : 1), life: def.boss ? 1.6 : 0.62, max: def.boss ? 1.6 : 0.62, face: m.face, s: def.s });
    burst(m.x, m.y - 4, Math.round(5 * big), { c: [def.c, "#fff0c0", "#ff9b3d"], v: [70, 240 * Math.sqrt(big)], life: [0.25, 0.5], s: [3, 7], x: { key: "fx:spark", align: true } });
    burst(m.x, m.y, Math.round(2 * big), { c: "rgba(40,22,30,0.55)", v: [10, 50], life: [0.35, 0.6], s: [14 * Math.sqrt(big), 24 * Math.sqrt(big)], x: { key: "fx:puff", add: false, grow: 22 } });
    const n = def.boss ? 40 : def.elite ? 16 : m.k === "thicket_bear" ? 4 : 1;
    for (let i = 0; i < n; i++) if (g.coins.length < 140) g.coins.push({ x: m.x, y: m.y, vx: rr(-1, 1) * 90 * big, vy: rr(-1, 1) * 90 * big, at: g.t, d: rr(0.22, 0.5) + (def.boss ? 0.5 : 0), gem: rnd() < 0.5 });
    if (rnd() < 0.3) g.decals.push({ k: "splat", x: m.x + rr(-6, 6), y: m.y + 6, s: rr(0.7, 1.2) * Math.sqrt(big), life: 14 });
    sfx("kill", 0.26, rr(0.9, 1.25)); sfx("chop", 0.3, rr(0.9, 1.2));
    if (def.elite) { hitstop(0.09); g.shake = Math.max(g.shake, 0.7); ring(m.x, m.y, 150, "#ffc24a", 0.5, 16); sfx("chest", 0.7); buzz(40); g.hero.hp = Math.min(100, g.hero.hp + 25); }
    if (def.boss) { g.won = G.rt; g.boss = null; hitstop(0.16); g.shake = 1; flash("#fff4cf", 0.9); ring(m.x, m.y, 320, "#ffe08a", 0.8, 26); ring(m.x, m.y, 220, "#ff8a3a", 0.6, 20); sfx("chest", 1); sfx("fanfare", 0.9); buzz([60, 40, 140]); banner(L().win, "#ffd34d", 1.6); for (const o of g.mons) if (!o.dead && o !== m) o.doom = rr(0.1, 0.9); }
    const tiers = { 25: 1, 50: 1, 100: 1, 200: 1, 300: 1 }; if (tiers[g.combo]) { sfx("shard2", 0.7, 0.9 + g.combo / 300); buzz(15); }
  }
  const hitstop = (s) => { g.hold = Math.max(g.hold, s); };
  const flash = (c, a) => { g.flashC = c; g.flash = Math.max(g.flash, a); };
  function hurtHero(d) {
    const h = g.hero; if (h.inv > 0 || g.won || g.dead || (g.cards && !G.noShield) || g.pull) return;
    h.hp -= d; g.dmgTaken += d; h.inv = 0.5; h.hurt = 1; g.red = 1; g.shake = Math.max(g.shake, 0.45); g.combo = Math.floor(g.combo / 2); sfx("hurt", 0.8); buzz(35);
    burst(h.x, h.y - 8, 8, { c: ["#ff5a4a", "#ffb0a0"], v: [80, 220], life: [0.15, 0.35], s: [4, 7], x: { key: "fx:spark", align: true } });
    if (h.hp <= 0) { h.hp = 0; g.dead = G.rt; g.hold = 0.12; g.shake = 1; sfx("defeat", 0.7); buzz([80, 60, 80]); }
  }
  // ---- cards ----
  function offer() {
    const w = g.w, pool = [];
    if (g.lvl === 3 && !w.evo) pool.push("evo");
    else if (w.bolt < 4) pool.push("bolt");
    for (const k of ["chain", "orbit", "nova", "haste"]) if ((w[k] || 0) < 3) pool.push(k);
    const first = pool[0] === "evo" || pool[0] === "bolt" ? pool.shift() : null, order = [["bolt", "chain", "orbit"], ["orbit", "chain", "nova"], ["nova", "chain", "haste"]][g.lvl];
    pool.sort((a, b) => (w[a] || 0) - (w[b] || 0) || rnd() - 0.5);
    let three = order && order.every((k) => (w[k] || 0) < 3) ? order.slice() : [pool[0], first, pool[1]].filter(Boolean);
    if (g.lvl === 3) three = [pool[0], "evo", pool[1]];
    const pickI = three.indexOf("evo") >= 0 ? three.indexOf("evo") : 1; // the middle one is the pick if you never choose
    g.cards = { list: three, at: G.rt, left: 3, auto: pickI, chosen: -1, chosenAt: 0 };
    sfx("levelup", 0.6); sfx("flip", 0.6, 1.1); ring(g.hero.x, g.hero.y, 120, "#ffd86a", 0.5, 12); buzz(20);
  }
  function choose(i) {
    const c = g.cards; if (!c || c.chosen >= 0) return;
    c.chosen = i; c.chosenAt = G.rt; const k = c.list[i]; g.lvl++; g.pickLog.push(G.rt - c.at);
    g.w[k] = (g.w[k] || 0) + 1; if (k === "evo") { g.w.bolt = Math.max(3, g.w.bolt); }
    if (k === "nova") g.cd.nova = 0.15; if (k === "chain") g.cd.chain = 0.1;
    // a burst clears space as the world snaps back to full speed
    const h = g.hero, R = k === "evo" ? 170 : 115;
    ring(h.x, h.y, R * 1.25, k === "evo" ? "#ff8a2a" : "#ffe08a", 0.45, 18); flash(k === "evo" ? "#ffb347" : "#fff2c0", k === "evo" ? 0.7 : 0.35); g.shake = Math.max(g.shake, k === "evo" ? 0.95 : 0.55); hitstop(0.06);
    burst(h.x, h.y, k === "evo" ? 60 : 30, { c: ["#ffd86a", "#fff", "#ff9b3d"], v: [120, 420], life: [0.3, 0.7], s: [4, 10], x: { key: "fx:star", spin: 6 } });
    for (const m of g.mons) if (!m.dead && Math.hypot(m.x - h.x, m.y - h.y) < R) hurtMon(m, k === "evo" ? 40 : 14, h.x, h.y, 320);
    h.inv = 0.8; sfx("pick", 0.7); sfx("whoosh", 0.7, k === "evo" ? 0.8 : 1.1); buzz(k === "evo" ? [30, 20, 70] : 30);
    if (k === "evo") { banner(L().c.evo[0].toUpperCase(), "#ff9a2e", 1.3, L().evo); sfx("horn", 0.6, 1.4); }
  }
  // ---- the PULL ----
  const pullReady = () => g && !g.pull && !g.cards && !g.won && !g.dead && g.meter >= PULL_AT[Math.min(g.pullN, PULL_AT.length - 1)];
  function doPull() { if (!pullReady()) return false; g.pull = { at: G.rt, t: 0, n: 0 }; g.meter = 0; g.pullN++; g.pulls++; sfx("whoosh", 1, 0.55); buzz([15, 15, 15, 15, 15]); return true; }
  function pullBoom() {
    const h = g.hero; let n = 0; g.boomAt = G.rt;
    hitstop(0.13); g.shake = 1; flash("#fff6d8", 0.95);
    for (const m of g.mons) if (!m.dead) { const d = Math.hypot(m.x - h.x, m.y - h.y); if (d < 190) { const e = KIND[m.k]; if (e.boss || e.elite) hurtMon(m, 260, h.x, h.y, 500, true); else { m.hp = 0; m.hit = 0.1; killMon(m, (m.x - h.x) / (d || 1), (m.y - h.y) / (d || 1), 300); n++; } } }
    ring(h.x, h.y, 260, "#ffe9a8", 0.55, 34); ring(h.x, h.y, 190, "#ff7a1a", 0.5, 26); ring(h.x, h.y, 120, "#b35cff", 0.4, 20);
    burst(h.x, h.y, 80, { c: ["#ffd86a", "#ff7a1a", "#fff", "#c77bff"], v: [160, 620], life: [0.35, 0.9], s: [5, 13], x: { key: "fx:spark", align: true } });
    burst(h.x, h.y, 16, { c: "rgba(60,30,40,0.7)", v: [40, 180], life: [0.5, 1], s: [26, 48], x: { key: "fx:puff", add: false, grow: 50 } });
    g.decals.push({ k: "scorch", x: h.x, y: h.y + 6, s: 1.5, life: 20 });
    h.hp = Math.min(100, h.hp + 8); h.inv = 0.6;
    banner(`×${n}`, "#ffd34d", 1.0, "PULL!"); sfx("kill", 1, 0.5); sfx("chest", 0.6, 0.8); sfx("boom", 1); buzz([90, 30, 40]); g.lastPull = n;
  }
  // ---- update ----
  function update(dtReal) {
    if (G.paused) return; G.rt += dtReal; if (!g || G.state === "home") return;
    if (G.state === "result" && G.rt - (g.won || g.dead) > 6) { /* the field stays alive behind the result */ }
    if (g.hold > 0) { g.hold -= dtReal; stepFx(dtReal * 0.15); return; }
    let want = 1;
    if (g.cards && g.cards.chosen < 0) { want = G.mode === "slow" ? 0.22 : G.mode === "live" ? 1 : 0; g.cards.left -= G.mode === "pause" ? 0 : dtReal; g.slowTime += dtReal; if (g.cards.left <= 0) choose(g.cards.auto); }
    else if (g.cards && G.rt - g.cards.chosenAt > 0.28) g.cards = null;
    if (g.pull) want = 0.55;
    if (g.won) want = G.rt - g.won < 0.9 ? 0.18 : 1;
    if (g.dead) want = G.rt - g.dead < 0.8 ? 0.15 : 0.35;
    g.ts = want < g.ts ? lerp(g.ts, want, 1 - Math.exp(-dtReal * 26)) : lerp(g.ts, want, 1 - Math.exp(-dtReal * 14));
    const dt = dtReal * g.ts; step(dt, dtReal); stepFx(dt);
    if (G.state === "fight" && ((g.won && G.rt - g.won > 1.9) || (g.dead && G.rt - g.dead > 1.0))) finish();
  }
  function finish() {
    G.state = "result"; G.win = !!g.won; G.resAt = G.rt; const kills = g.kills; G.newBest = kills > G.bestKills; G.bestKills = Math.max(G.bestKills, kills);
    G.stats = { kills, combo: g.bestCombo, pulls: g.pulls, t: g.t, left: g.boss ? Math.ceil((100 * g.boss.hp) / g.boss.max) : 100, gold: g.gold, stars: g.won ? (g.t < 56 ? 3 : g.hero.hp > 50 ? 2 : 1) : 0 };
    if (G.win) sfx("coins", 0.8);
  }
  function step(dt, dtReal) {
    const h = g.hero; g.t += dt;
    if (g.comboAt && g.t - g.comboAt > 1.6) g.combo = 0;
    g.comboPop = Math.max(0, g.comboPop - dtReal * 6);
    // hero
    const st = g.dead || G.state === "result" ? null : input.stick, sp = 132 + (g.pull ? -110 : 0);
    const tx = st ? st.x * sp : 0, ty = st ? st.y * sp : 0, k = 1 - Math.exp(-dt * 16);
    h.vx = lerp(h.vx, tx, k); h.vy = lerp(h.vy, ty, k); h.x += h.vx * dt; h.y += h.vy * dt; h.moving = Math.hypot(h.vx, h.vy) > 20; if (st) g.moved = true;
    if (Math.abs(h.vx) > 14) h.face = h.vx > 0 ? 1 : -1; h.inv = Math.max(0, h.inv - dtReal); h.cast = Math.max(0, h.cast - dt);
    // camera
    const lead = 0.18, cz = 1.14 - 0.17 * clamp((g.mons.length - 30) / 60, 0, 1) + (g.pull ? 0.16 : 0) + (g.won && G.rt - g.won < 1.2 ? 0.22 : 0);
    g.cam.x = lerp(g.cam.x, h.x + h.vx * lead, 1 - Math.exp(-dt * 7)); g.cam.y = lerp(g.cam.y, h.y + h.vy * lead, 1 - Math.exp(-dt * 7)); g.cam.z = lerp(g.cam.z, cz, 1 - Math.exp(-dtReal * (g.pull ? 9 : 2.6)));
    // the director
    if (!g.won && !g.dead) {
      if (g.t > g.spawnAt) { g.spawnAt = g.t + 0.3; const live = g.mons.length, need = crowd(g.t) * (low ? 0.8 : 1) - live; if (need > 0) spawnBurst(Math.min(22, Math.ceil(need * 0.7))); }
      if (!g.elite && g.t > 21) { g.elite = true; const m = spawn("digger_overseer", h.x + (rnd() < 0.5 ? -1 : 1) * 190, h.y - 210); m.sp = 58; banner(L().elite, "#c77bff", 1.0); sfx("horn", 0.6, 1.1); }
      if (!g.boss && !g.said.boss && g.t > BOSS_AT) { g.said.boss = true; const m = spawn("gnashfang", h.x + 40, h.y - 250); m.land = 0.7; m.act = 1.5; g.boss = m; banner("GNASHFANG", "#ff5a3c", 1.5, "BOSS"); sfx("horn", 1, 0.8); sfx("music:boss", 1); buzz([50, 40, 50]); }
      if (!g.frenzy && g.t > 50) { g.frenzy = true; g.w.haste += 1; banner(L().frenzy, "#ff7a1a", 1.1); sfx("horn", 0.7, 1.5); }
      if (!g.said.ot && g.t > RUN) { g.said.ot = true; banner(L().ot, "#ff3c3c", 1.1); sfx("beep", 0.8, 1.4); }
      if (g.t > RUN + OVER) { h.inv = 0; hurtHero(999); }
      if (!g.cards && !g.pull && G.rt - (g.boomAt || -9) > 0.7 && g.kills >= LEVEL_AT[Math.min(g.lvl, LEVEL_AT.length - 1)] && g.lvl < LEVEL_AT.length) offer();
      fire(dt);
    }
    // the pull: every monster in reach is dragged in
    if (g.pull) {
      g.pull.t += dtReal; const p = g.pull.t / 0.62;
      for (const m of g.mons) { if (m.dead || KIND[m.k].boss) continue; const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy) || 1; if (d < 330) { const f = 520 * (0.35 + p) * dtReal, keep = 16 + (m.id % 7) * 4; if (d > keep) { m.x += (dx / d) * Math.min(f, d - keep) + (-dy / d) * f * 0.35; m.y += (dy / d) * Math.min(f, d - keep) + (dx / d) * f * 0.35; } m.pulled = 1; } }
      for (let i = 0; i < 3; i++) { const a = rr(0, TAU), d = rr(120, 230); part({ x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, vx: -Math.cos(a) * 420 - Math.sin(a) * 160, vy: -Math.sin(a) * 420 + Math.cos(a) * 160, c: ["#c77bff", "#ffd86a", "#8a5cff"][i], life: 0.32, s: 6, key: "fx:spark", align: true, drag: 0 }); }
      g.shake = Math.max(g.shake, 0.18 + 0.3 * p);
      if (g.pull.t > 0.62) { g.pull = null; pullBoom(); }
    }
    // monsters
    const grid = new Map(), key = (x, y) => ((x / 26) | 0) * 4099 + ((y / 26) | 0);
    for (const m of g.mons) { const q = key(m.x + 1e4, m.y + 1e4); const a = grid.get(q); if (a) a.push(m); else grid.set(q, [m]); }
    for (const m of g.mons) {
      if (m.dead) continue;
      m.hit = Math.max(0, m.hit - dt); m.sq = Math.max(0, m.sq - dt * 7); m.froz = Math.max(0, m.froz - dt); m.orb = Math.max(0, m.orb - dt);
      if (m.doom !== undefined) { m.doom -= dt; if (m.doom <= 0) { killMon(m, rr(-1, 1), rr(-1, 1), 200); continue; } }
      const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy) || 1, def = KIND[m.k];
      if (m === g.boss) { bossStep(m, dt, dx, dy, d); } else {
        let v = m.sp * (m.froz > 0 ? 0.12 : 1) * (1 + g.t / 130) * (g.frenzy ? 1.1 : 1) * (g.dead ? 0.3 : 1); if (d < 26) v *= 0.35;
        const wob = Math.sin(g.t * 2.2 + m.ph) * 0.35; m.x += ((dx / d) * v + (-dy / d) * v * wob) * dt; m.y += ((dy / d) * v + (dx / d) * v * wob) * dt;
      }
      m.x += m.vx * dt; m.y += m.vy * dt; const f = Math.exp(-dt * 7); m.vx *= f; m.vy *= f; if (Math.abs(dx) > 6) m.face = dx > 0 ? 1 : -1;
      if (d < m.r + 11 && !(m.land > 0)) hurtHero(def.dmg);
      if (d > 640 && !def.boss && !def.elite) { const a = rr(0, TAU); m.x = h.x + Math.cos(a) * 330; m.y = h.y + Math.sin(a) * 460; }
    }
    if (!g.pull) for (const m of g.mons) { // keep bodies apart
      if (m.dead) continue; const cx = ((m.x + 1e4) / 26) | 0, cy = ((m.y + 1e4) / 26) | 0; let seen = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get((cx + i) * 4099 + cy + j); if (!a) continue; for (const o of a) { if (o === m || o.dead || o.id < m.id || seen > 8) continue; const dx = o.x - m.x, dy = o.y - m.y, need = (m.r + o.r) * 0.86, d2 = dx * dx + dy * dy; if (d2 < need * need && d2 > 0.01) { seen++; const d = Math.sqrt(d2), p = (need - d) * 0.35, wa = o.r / (m.r + o.r); m.x -= (dx / d) * p * 2 * wa; m.y -= (dy / d) * p * 2 * wa; o.x += (dx / d) * p * 2 * (1 - wa); o.y += (dy / d) * p * 2 * (1 - wa); } } }
    }
    // shots
    for (const s of g.shots) {
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.tr = (s.tr || 0) + dt; if (s.tr > 0.022) { s.tr = 0; part({ x: s.x, y: s.y, vx: rr(-14, 14), vy: rr(-14, 14), c: s.evo ? "#ffb030" : "#ff7a1a", life: 0.22, s: s.evo ? 12 : 8, grow: -20 }); }
      for (const m of g.mons) { if (m.dead || m.land > 0) continue; const dx = m.x - s.x, dy = m.y - s.y, r = m.r + 7; if (dx * dx + dy * dy < r * r) { boom(s, m); break; } }
    }
    g.shots = g.shots.filter((s) => s.life > 0); g.mons = g.mons.filter((m) => !m.dead);
  }
  function boom(s, m) {
    s.life = 0; const R = s.evo ? 50 : 30;
    ring(s.x, s.y, R, s.evo ? "#ffb030" : "#ff8a2a", 0.22, 9); part({ x: s.x, y: s.y, c: "#ffe2a0", life: 0.13, s: R * 1.1 }); burst(s.x, s.y, s.evo ? 7 : 4, { c: ["#ffb030", "#ff6a1a", "#fff0b0"], v: [80, 240], life: [0.18, 0.4], s: [3, 7], x: { key: "fx:spark", align: true } });
    hurtMon(m, s.dmg, s.x - s.vx, s.y - s.vy, 170, s.evo || rnd() < 0.12);
    for (const o of g.mons) if (!o.dead && o !== m) { const d = Math.hypot(o.x - s.x, o.y - s.y); if (d < R + o.r) hurtMon(o, s.dmg * 0.6, s.x, s.y, 150); }
    g.shake = Math.max(g.shake, s.evo ? 0.26 : 0.14);
  }
  function near(n, R) { const h = g.hero, a = []; for (const m of g.mons) { if (m.dead || m.land > 0) continue; const d = Math.hypot(m.x - h.x, m.y - h.y); if (d < R) a.push([d - (KIND[m.k].boss ? 40 : 0), m]); } a.sort((p, q) => p[0] - q[0]); return a.slice(0, n).map((x) => x[1]); }
  function fire(dt) {
    const h = g.hero, w = g.w, hs = Math.pow(0.82, w.haste) * dt; void hs; const rate = dt * Math.pow(1.24, w.haste);
    g.cd.bolt -= rate; g.cd.chain -= rate; g.cd.nova -= rate;
    if (g.cd.bolt <= 0) {
      const n = w.evo ? 6 : w.bolt, ts = near(w.evo ? 3 : n, 240); g.cd.bolt = ts.length ? (w.evo ? 0.3 : 0.31) : 0.05;
      for (let i = 0; i < n && ts.length; i++) { const m = ts[i % ts.length], a = Math.atan2(m.y - h.y, m.x - h.x) + (i >= ts.length ? (i - ts.length + 1) * 0.24 * (i % 2 ? 1 : -1) : 0), v = 430; g.shots.push({ x: h.x + Math.cos(a) * 14, y: h.y - 8 + Math.sin(a) * 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.75, dmg: 9 + 2 * w.bolt + (w.evo ? 7 : 0), evo: w.evo }); if (!i) { h.cast = 0.14; if (!h.moving) h.face = Math.cos(a) > 0 ? 1 : -1; part({ x: h.x + Math.cos(a) * 20, y: h.y - 10 + Math.sin(a) * 20, c: "#fff0b0", life: 0.07, s: 24 }); } }
      if (ts.length) sfx("draw", 0.12, rr(1.2, 1.5));
    }
    if (w.chain && g.cd.chain <= 0) {
      const t0 = near(1, 230); g.cd.chain = 0.95; if (t0.length) {
        let from = { x: h.x, y: h.y - 14 }, cur = t0[0]; const hit = new Set(), pts = [from]; for (let i = 0; i < 4 + 4 * w.chain && cur; i++) { hit.add(cur); pts.push({ x: cur.x, y: cur.y - 6 }); let b = null, bd = 105; for (const m of g.mons) { if (m.dead || hit.has(m) || m.land > 0) continue; const d = Math.hypot(m.x - cur.x, m.y - cur.y); if (d < bd) { bd = d; b = m; } } from = cur; cur = b; }
        g.bolts.push({ pts, life: 0.2, max: 0.2, s: rnd() }); for (const m of hit) { hurtMon(m, 13 + 4 * w.chain, h.x, h.y, 60); part({ x: m.x, y: m.y - 6, c: "#9fd8ff", life: 0.14, s: 26 }); } sfx("spark", 0.45, rr(0.9, 1.2));
      } }
    if (w.orbit) { g.orbA += dt * 4.2; const n = 2 + w.orbit, R = 58 + 6 * w.orbit; for (let i = 0; i < n; i++) { const a = g.orbA + (i / n) * TAU, x = h.x + Math.cos(a) * R, y = h.y + Math.sin(a) * R; for (const m of g.mons) if (!m.dead && m.orb <= 0 && Math.hypot(m.x - x, m.y - y) < m.r + 13) { m.orb = 0.32; hurtMon(m, 12 + 3 * w.orbit, h.x, h.y, 230); } } }
    if (w.nova && g.cd.nova <= 0) { g.cd.nova = 3.1; const R = 135 + 15 * w.nova; ring(h.x, h.y, R, "#9fe0ff", 0.45, 22); flash("#bfe8ff", 0.18); burst(h.x, h.y, 34, { c: ["#dff6ff", "#7fd0ff"], v: [160, 420], life: [0.25, 0.5], s: [4, 9], x: { key: "fx:star", spin: 5 } }); for (const m of g.mons) if (!m.dead && Math.hypot(m.x - h.x, m.y - h.y) < R) { m.froz = 1.3; hurtMon(m, 10 + 3 * w.nova, h.x, h.y, 190); } g.shake = Math.max(g.shake, 0.3); sfx("whoosh", 0.7, 1.4); }
  }
  function bossStep(m, dt, dx, dy, d) {
    if (m.land > 0) { m.land -= dt; if (m.land <= 0) { g.shake = 1; hitstop(0.08); ring(m.x, m.y, 200, "#ff8a3a", 0.5, 24); g.decals.push({ k: "scorch", x: m.x, y: m.y + 10, s: 1.6, life: 20 }); burst(m.x, m.y, 26, { c: "rgba(90,70,50,0.7)", v: [60, 240], life: [0.4, 0.9], s: [20, 40], x: { key: "fx:puff", add: false, grow: 40 } }); sfx("boom", 0.9); buzz(90); for (const o of g.mons) if (o !== m && !o.dead && Math.hypot(o.x - m.x, o.y - m.y) < 130) hurtMon(o, 30, m.x, m.y, 420); } return; }
    m.act -= dt;
    if (m.leap) { const L0 = m.leap; L0.t += dt; const p = L0.t / 0.32; m.x = lerp(L0.x0, L0.x, p); m.y = lerp(L0.y0, L0.y, p); m.z = Math.sin(Math.min(1, p) * Math.PI) * 60; if (p >= 1) { m.z = 0; m.leap = null; m.pose = "a"; m.poseT = 0.25; g.shake = Math.max(g.shake, 0.6); ring(m.x, m.y, 85, "#ff5a3c", 0.35, 16); g.decals.push({ k: "scorch", x: m.x, y: m.y + 8, s: 0.9, life: 16 }); sfx("boom", 0.6, 1.2); if (Math.hypot(g.hero.x - m.x, g.hero.y - m.y) < 66) hurtHero(20); } return; }
    if (m.tel) { m.tel -= dt; m.pose = "w"; if (m.tel <= 0) { m.tel = 0; m.leap = { x0: m.x, y0: m.y, x: m.aim.x, y: m.aim.y, t: 0 }; } return; }
    m.poseT = Math.max(0, (m.poseT || 0) - dt); if (!m.poseT) m.pose = null;
    if (m.act <= 0 && !g.won) { m.act = g.frenzy ? 1.7 : 2.3; m.tel = 0.62; m.aim = { x: g.hero.x + g.hero.vx * 0.3, y: g.hero.y + g.hero.vy * 0.3 }; g.tele.push({ x: m.aim.x, y: m.aim.y, r: 64, life: 0.94, max: 0.94 }); return; }
    const v = d > 60 ? KIND.gnashfang.sp : 10; m.x += (dx / d) * v * dt; m.y += (dy / d) * v * dt;
  }
  function stepFx(dt) {
    const real = Math.max(dt, 0);
    g.shake = Math.max(0, g.shake - real * 2.4); g.flash = Math.max(0, g.flash - real * 4.6); g.red = Math.max(0, g.red - real * 2); g.hero.hurt = Math.max(0, g.hero.hurt - real * 5);
    for (const p of g.parts) { p.life -= dt; const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy = p.vy * f + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.s = Math.max(0.5, p.s + p.grow * dt); p.rot += p.spin * dt; } g.parts = g.parts.filter((p) => p.life > 0);
    for (const r of g.rings) r.life -= dt; g.rings = g.rings.filter((r) => r.life > 0);
    for (const b of g.bolts) b.life -= dt; g.bolts = g.bolts.filter((r) => r.life > 0);
    for (const b of g.tele) b.life -= dt; g.tele = g.tele.filter((r) => r.life > 0);
    for (const b of g.bodies) { b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 620 * dt; if (b.z < 0) { b.z = 0; b.vz *= -0.35; b.vx *= 0.6; b.vy *= 0.6; } b.rot += b.spin * dt; } g.bodies = g.bodies.filter((r) => r.life > 0);
    for (const d of g.decals) if (d.life < 1e8) d.life -= dt; g.decals = g.decals.filter((r) => r.life > 0); { let extra = g.decals.filter((d) => d.k === "splat").length - 50; if (extra > 0) g.decals = g.decals.filter((d) => d.k !== "splat" || extra-- <= 0); }
    g.nums = g.nums.filter((n) => g.t - n.at < 0.6);
    const h = g.hero; for (const c of g.coins) { const age = g.t - c.at; if (age < c.d) { c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= Math.exp(-4 * dt); c.vy *= Math.exp(-4 * dt); } else { const dx = h.x - c.x, dy = h.y - c.y, d = Math.hypot(dx, dy) || 1, v = 260 + (age - c.d) * 900; c.x += (dx / d) * v * dt; c.y += (dy / d) * v * dt; if (d < 16) { c.got = true; g.gold += 1; g.shardN = g.t - (g.shardAt || 0) < 0.5 ? Math.min(16, (g.shardN || 0) + 1) : 0; g.shardAt = g.t; sfx("shard" + (g.gold % 3), 0.16, 1 + g.shardN * 0.05); } } } g.coins = g.coins.filter((c) => !c.got);
  }
  // ---- drawing ----
  function spr(c, key, x, y, s = 1, o = {}) {
    const b = meta[key]; if (!b) return; const w = b[2] / b[4] * s, hh = b[3] / b[4] * s; c.save(); c.translate(x, y); if (o.rot) c.rotate(o.rot); c.scale((o.flip ? -1 : 1) * (o.sx || 1), o.sy || 1); if (o.a !== undefined) c.globalAlpha *= o.a; if (o.add) c.globalCompositeOperation = "lighter"; c.drawImage(o.sheet || img.atlas, b[0], b[1], b[2], b[3], -w / 2, -hh * (o.ay ?? 0.5), w, hh); c.restore();
  }
  const glowCache = new Map();
  function glow(c, x, y, r, color, a = 1) { let k = glowCache.get(color); if (!k) { k = makeCanvas(64, 64); const q = k.getContext("2d"), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, color); gr.addColorStop(0.35, color); gr.addColorStop(1, "rgba(0,0,0,0)"); q.globalAlpha = 1; q.fillStyle = gr; q.fillRect(0, 0, 64, 64); glowCache.set(color, k); } c.save(); c.globalAlpha *= a; c.globalCompositeOperation = "lighter"; c.drawImage(k, x - r, y - r, r * 2, r * 2); c.restore(); }
  function txt(c, s, x, y, size, o = {}) {
    c.save(); c.font = `700 ${size}px ${FONT}`; c.textAlign = o.align || "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.translate(x, y); if (o.rot) c.rotate(o.rot); if (o.s) c.scale(o.s, o.s); if (o.a !== undefined) c.globalAlpha *= o.a;
    if (o.max) { const m = c.measureText(s).width; if (m > o.max) c.scale(o.max / m, o.max / m); }
    const lw = o.lw ?? Math.max(3, size * 0.2); c.strokeStyle = o.stroke || "#1c0b14"; c.lineWidth = lw; c.strokeText(s, 0, size * 0.05); c.lineWidth = lw * 0.8; c.strokeText(s, 0, size * 0.05 + size * 0.09);
    if (o.grad) { const gr = c.createLinearGradient(0, -size * 0.45, 0, size * 0.45); gr.addColorStop(0, o.grad[0]); gr.addColorStop(0.5, o.grad[1]); gr.addColorStop(1, o.grad[2]); c.fillStyle = gr; } else c.fillStyle = o.fill || "#fff"; c.fillText(s, 0, 0); c.restore();
  }
  const GOLDT = ["#fff6c8", "#ffd34d", "#f08a1c"];
  function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  /** A hewn plate, not a rounded card: cut corners, thick dark rim, lit top edge, drop side. */
  function plate(c, x, y, w, h, cut, cols, o = {}) {
    const p = (dx, dy, g0) => { const X = x + dx - g0, Y = y + dy - g0, W0 = w + g0 * 2, H0 = h + g0 * 2, k = cut + g0 * 0.4; c.beginPath(); c.moveTo(X + k, Y); c.lineTo(X + W0 - k * 0.8, Y + 1); c.lineTo(X + W0, Y + k); c.lineTo(X + W0 - 1, Y + H0 - k * 0.9); c.lineTo(X + W0 - k, Y + H0); c.lineTo(X + k * 0.9, Y + H0 - 1); c.lineTo(X, Y + H0 - k); c.lineTo(X + 1, Y + k * 0.8); c.closePath(); };
    c.save(); c.fillStyle = "rgba(0,0,0,0.45)"; p(0, 9, 3); c.fill(); c.fillStyle = o.rim || "#1c0b14"; p(0, 4, 4); c.fill(); p(0, 0, 4); c.fill(); c.fillStyle = cols[2]; p(0, 5, 0); c.fill();
    const gr = c.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, cols[0]); gr.addColorStop(1, cols[1]); c.fillStyle = gr; p(0, 0, 0); c.fill(); c.save(); p(0, 0, 0); c.clip(); c.fillStyle = "rgba(255,255,255,0.28)"; c.fillRect(x, y, w, h * 0.09 + 1); c.fillStyle = "rgba(255,255,255,0.10)"; c.fillRect(x, y, w, h * 0.45); if (o.shine !== undefined) { c.fillStyle = "rgba(255,255,255,0.45)"; const sx = x - 60 + (w + 120) * o.shine; c.beginPath(); c.moveTo(sx, y); c.lineTo(sx + 26, y); c.lineTo(sx - 4, y + h); c.lineTo(sx - 30, y + h); c.fill(); } c.restore(); c.restore();
  }
  const GOLD = ["#ffe07a", "#f39a22", "#a34a0c"], STONE = ["#5a4664", "#33243f", "#1b1024"], RED = ["#ff8a5a", "#d8321f", "#7a120c"];
  function icon(c, im, x, y, s, o = {}) { c.save(); c.translate(x, y); if (o.rot) c.rotate(o.rot); c.fillStyle = "rgba(0,0,0,0.5)"; c.beginPath(); c.arc(0, 4, s / 2 + 4, 0, TAU); c.fill(); c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(0, 0, s / 2 + 4.5, 0, TAU); c.fill(); c.fillStyle = o.ring || "#e9a93a"; c.beginPath(); c.arc(0, 0, s / 2 + 2.5, 0, TAU); c.fill(); c.beginPath(); c.arc(0, 0, s / 2, 0, TAU); c.clip(); if (im) c.drawImage(im, -s / 2, -s / 2, s, s); c.restore(); }

  function draw(c) { c.save(); if (G.state === "home") home(c); else { field(c); if (G.state === "fight") hud(c); else result(c); } if (G.paused) { c.fillStyle = "rgba(16,4,26,0.7)"; c.fillRect(0, 0, W, H); c.save(); c.translate(W / 2, H / 2); c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(0, 0, 58, 0, TAU); c.fill(); c.fillStyle = "#ffd34d"; c.beginPath(); c.moveTo(-17, -28); c.lineTo(32, 0); c.lineTo(-17, 28); c.fill(); c.restore(); } c.restore(); }

  function field(c) {
    const h = g.hero, z = g.cam.z, sh = g.shake * g.shake, a = G.rt * 61, ox = (Math.sin(a) + Math.sin(a * 2.3) * 0.5) * 13 * sh, oy = (Math.cos(a * 1.27) + Math.sin(a * 1.9) * 0.5) * 13 * sh;
    c.save(); c.fillStyle = "#12210f"; c.fillRect(0, 0, W, H); c.translate(W / 2 + ox, H * 0.47 + oy); c.rotate(Math.sin(a * 0.9) * 0.016 * sh); c.scale(z, z); c.translate(-g.cam.x, -g.cam.y);
    const vw = W / z / 2 + 40, vh = H / z / 2 + 70, S = 190;
    for (let i = Math.floor((g.cam.x - vw) / S); i <= (g.cam.x + vw) / S; i++) for (let j = Math.floor((g.cam.y - vh) / S); j <= (g.cam.y + vh) / S; j++) c.drawImage(img.floor, i * S, j * S, S + 0.6, S + 0.6);
    // the light: dusk over the field, turning red in the frenzy, so the hero and the magic are the brightest things on screen
    const hot = g.frenzy ? 1 : clamp((g.t - BOSS_AT) / 8, 0, 1); c.save(); c.globalCompositeOperation = "multiply"; c.fillStyle = hot > 0 ? `rgb(${Math.round(lerp(92, 128, hot))},${Math.round(lerp(96, 60, hot))},${Math.round(lerp(140, 128, hot))})` : "rgb(92,96,140)"; c.fillRect(g.cam.x - vw - 40, g.cam.y - vh - 40, vw * 2 + 80, vh * 2 + 80); c.restore();
    if (hot > 0) { c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 0.34 * hot; c.fillStyle = "#5c0a2c"; c.fillRect(g.cam.x - vw - 40, g.cam.y - vh - 40, vw * 2 + 80, vh * 2 + 80); c.restore(); }
    glow(c, h.x, h.y, 175, "rgba(255,170,80,0.55)", 0.5 + 0.05 * Math.sin(G.rt * 9));
    for (const d of g.decals) { const al = clamp(d.life / 3, 0, 1); if (Math.abs(d.x - g.cam.x) > vw + 60 || Math.abs(d.y - g.cam.y) > vh + 60) continue; if (d.k === "splat") { c.save(); c.globalAlpha = 0.42 * al; c.fillStyle = "#2a0d12"; c.beginPath(); c.ellipse(d.x, d.y, 13 * d.s, 7 * d.s, 0.3, 0, TAU); c.ellipse(d.x + 11 * d.s, d.y + 4, 5 * d.s, 3 * d.s, 0, 0, TAU); c.fill(); c.restore(); } else if (d.k === "scorch") { c.save(); c.globalAlpha = 0.55 * al; c.fillStyle = "#120807"; c.beginPath(); c.ellipse(d.x, d.y, 70 * d.s, 44 * d.s, 0, 0, TAU); c.fill(); c.restore(); spr(c, "decal:crack", d.x, d.y, 2.1 * d.s, { a: al }); } else if (!d.tall) spr(c, d.k, d.x, d.y, d.s, { sheet: undefined, a: 0.8 }); }
    for (const t of g.tele) { const p = 1 - t.life / t.max; c.save(); c.globalAlpha = 0.35 + 0.35 * p; c.fillStyle = "#ff2a1a"; c.beginPath(); c.ellipse(t.x, t.y, t.r * Math.min(1, p * 1.5), t.r * 0.72 * Math.min(1, p * 1.5), 0, 0, TAU); c.fill(); c.globalAlpha = 1; c.lineWidth = 4; c.strokeStyle = "#ffb09a"; c.beginPath(); c.ellipse(t.x, t.y, t.r, t.r * 0.72, 0, 0, TAU); c.stroke(); c.restore(); }
    for (const co of g.coins) spr(c, co.gem ? "shard:medium" : "shard:small", co.x, co.y, 0.62);
    if (g.pull) { const p = clamp(g.pull.t / 0.62, 0, 1); c.save(); c.globalCompositeOperation = "lighter"; for (let i = 0; i < 5; i++) { const q = 1 - ((p * 1.6 + i / 5) % 1); c.globalAlpha = 0.5 * (1 - q) + 0.2; c.lineWidth = 7; c.strokeStyle = i % 2 ? "#ffcf5a" : "#a45cff"; c.beginPath(); c.arc(h.x, h.y, 30 + q * 210, i + G.rt * 7, i + G.rt * 7 + 3.8); c.stroke(); } c.restore(); glow(c, h.x, h.y, 130 * p + 50, "rgba(190,110,255,0.9)", 0.7); }
    // bodies, monsters and the hero, back to front
    const list = []; for (const m of g.mons) if (Math.abs(m.x - g.cam.x) < vw + 50 && Math.abs(m.y - g.cam.y) < vh + 60) list.push([m.y, 0, m]); for (const d of g.decals) if (d.tall && Math.abs(d.x - g.cam.x) < vw + 90 && Math.abs(d.y - g.cam.y) < vh + 120) list.push([d.y + 26, 1, d]); for (const b of g.bodies) list.push([b.y - 4, 2, b]); list.push([h.y, 3, h]); list.sort((p, q) => p[0] - q[0]);
    for (const it of list) if (it[1] === 0 || it[1] === 3) { const m = it[2], r = it[1] === 3 ? 15 : m.r; spr(c, "fx:shadow", m.x, m.y + r * 0.95, r / 11, { a: 0.85, sy: 0.5 }); }
    for (const [, k, m] of list) {
      if (k === 0) monster(c, m); else if (k === 1) spr(c, m.k, m.x, m.y, m.s, { a: Math.abs(m.x - h.x) < 70 && Math.abs(m.y - 20 - h.y) < 90 ? 0.35 : 1 });
      else if (k === 2) { const a2 = clamp(m.life / 0.25, 0, 1), key = m.k === "gnashfang" ? `boss:gnashfang:${m.face > 0 ? "r" : "l"}d` : `m:${m.k}:${m.face > 0 ? "r" : "l"}0`; spr(c, key, m.x, m.y - m.z * 0.55, m.s, { rot: m.k === "gnashfang" ? 0 : m.rot, a: a2, sheet: m.max - m.life < 0.035 ? white : undefined }); }
      else if (G.state !== "result") heroDraw(c);
    }
    if (g.w.orbit && !g.dead && G.state !== "result") { const n = 2 + g.w.orbit, R = 58 + 6 * g.w.orbit; for (let i = 0; i < n; i++) { const a2 = g.orbA + (i / n) * TAU, x = h.x + Math.cos(a2) * R, y = h.y + Math.sin(a2) * R; glow(c, x, y, 26, "rgba(90,180,255,0.8)", 0.6); spr(c, "shot:frost_orbit", x, y, 0.82, { rot: a2 + Math.PI / 2 }); } }
    for (const s of g.shots) { glow(c, s.x, s.y, s.evo ? 40 : 28, "rgba(255,130,40,0.9)", 0.75); spr(c, "shot:ember_bolt", s.x, s.y, s.evo ? 1.15 : 0.8, { rot: Math.atan2(s.vy, s.vx) }); }
    for (const b of g.bolts) { c.save(); c.globalCompositeOperation = "lighter"; c.lineJoin = "round"; const al = b.life / b.max; for (const [w0, col] of [[11, "rgba(60,130,255,0.55)"], [4.5, "rgba(170,225,255,0.95)"], [1.8, "#fff"]]) { c.strokeStyle = col; c.lineWidth = w0 * al; c.beginPath(); b.pts.forEach((p, i) => { if (!i) { c.moveTo(p.x, p.y); return; } const q = b.pts[i - 1]; for (let k2 = 1; k2 <= 3; k2++) { const f = k2 / 4, j = Math.sin((i * 7 + k2 * 13 + b.s * 40 + Math.floor(b.life * 40)) * 12.9) * 11; c.lineTo(lerp(q.x, p.x, f) + j, lerp(q.y, p.y, f) - j); } c.lineTo(p.x, p.y); }); c.stroke(); } c.restore(); }
    for (const p of g.parts) { const al = clamp(p.life / p.max, 0, 1); if (p.key === "fx:puff") { c.save(); c.globalAlpha = al * 0.7; c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.s * 0.6, 0, TAU); c.fill(); c.restore(); } else if (p.key === "fx:spark") { const v = Math.hypot(p.vx, p.vy) || 1, len = Math.min(26, 5 + v * 0.045); c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = al; c.strokeStyle = p.c; c.lineWidth = p.s * 0.55; c.lineCap = "round"; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - (p.vx / v) * len, p.y - (p.vy / v) * len); c.stroke(); c.restore(); } else if (p.key === "fx:star") { c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = al; c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c; c.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? p.s * 0.28 : p.s, a2 = (i / 8) * TAU; c.lineTo(Math.cos(a2) * r, Math.sin(a2) * r); } c.fill(); c.restore(); } else glow(c, p.x, p.y, p.s, p.c, al); }
    for (const r of g.rings) { const p = 1 - r.life / r.max, e = easeOut(p); c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 1 - p; c.strokeStyle = r.c; c.lineWidth = r.w * (1 - p) + 1; c.beginPath(); c.arc(r.x, r.y, r.r * e, 0, TAU); c.stroke(); c.restore(); }
    for (const n of g.nums) { const p = (g.t - n.at) / 0.6; txt(c, String(n.v), n.x, n.y - 26 * easeOut(p), n.big ? 21 : 14, { fill: n.big ? "#ffd34d" : "#fff", a: 1 - p * p, s: n.big ? 1 + 0.5 * (1 - easeOut(p * 3)) : 1 }); }
    c.restore();
    // vignette
    if (!field.v) { field.v = makeCanvas(W >> 2, H >> 2); const q = field.v.getContext("2d"), gr = q.createRadialGradient(W / 8, H * 0.47 / 4, H / 4 * 0.24, W / 8, H * 0.47 / 4, H / 4 * 0.66); gr.addColorStop(0, "rgba(10,2,20,0)"); gr.addColorStop(1, "rgba(10,2,20,0.82)"); q.fillStyle = gr; q.fillRect(0, 0, W >> 2, H >> 2); } c.drawImage(field.v, 0, 0, W, H);
    if (g.red > 0 || h.hp < 30) { const k = Math.max(g.red, h.hp < 30 && !g.dead ? 0.45 + 0.25 * Math.sin(G.rt * 9) : 0); const gr = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.62); gr.addColorStop(0, "rgba(255,20,10,0)"); gr.addColorStop(1, `rgba(255,20,10,${0.65 * k})`); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
    if (g.flash > 0.01) { // light bursts from the hero, never a full white screen
      const k = Math.min(1, g.flash), x = W / 2 + (h.x - g.cam.x) * z, y = H * 0.47 + (h.y - g.cam.y) * z; glow(c, x, y, 240 + 260 * k, g.flashC === "#bfe8ff" ? "rgba(90,170,255,0.7)" : "rgba(255,150,50,0.75)", 0.6 * k); }
    if (g.cards && g.cards.chosen < 0) { c.fillStyle = `rgba(20,6,40,${0.34 * easeOut((G.rt - g.cards.at) * 5)})`; c.fillRect(0, 0, W, H); }
  }
  function monster(c, m) {
    const def = KIND[m.k], f = Math.floor(g.t * (def.boss ? 5 : 8) + m.ph) % 2, side = m.face > 0 ? "r" : "l", boss = def.boss; let z = m.z || 0; if (m.land > 0) z = Math.pow(m.land / 0.7, 1) * 420;
    const key = boss ? `boss:gnashfang:${side}${m.pose || (m.land > 0 ? "a" : f)}` : `m:${m.k}:${side}${f}`, hop = boss ? 0 : Math.abs(Math.sin(g.t * 11 + m.ph)) * 3.2 * (m.froz > 0 ? 0 : 1), born = easeOut((g.t - m.born) * 5), sq = m.sq;
    const o = { sx: (1 + 0.22 * sq) * lerp(0.6, 1, born), sy: (1 - 0.2 * sq) * lerp(0.6, 1, born), rot: m.pulled && g.pull ? Math.sin(m.id + G.rt * 20) * 0.5 : 0 };
    spr(c, key, m.x, m.y - hop - z, def.s, o); if (m.hit > 0.03 && (!boss || Math.floor(G.rt * 16) % 3 === 0)) spr(c, key, m.x, m.y - hop - z, def.s, { ...o, sheet: white, a: boss ? 0.4 : 0.6 }); else if (m.froz > 0) spr(c, key, m.x, m.y - hop - z, def.s, { ...o, sheet: ice });
    if (def.elite) { const w = 46, y = m.y - 52; c.fillStyle = "#1c0b14"; c.fillRect(m.x - w / 2 - 2, y - 2, w + 4, 9); c.fillStyle = "#b35cff"; c.fillRect(m.x - w / 2, y, w * clamp(m.hp / m.max, 0, 1), 5); }
  }
  function heroDraw(c) {
    const h = g.hero, side = h.face > 0 ? "r" : "l", fr = h.moving ? Math.floor(g.t * 11) % 4 : 0, key = `hero:mage_t2:${side}${h.cast > 0.05 ? "a" : fr}`, bob = h.moving ? Math.abs(Math.sin(g.t * 17)) * 3 : Math.sin(G.rt * 3) * 1, tilt = clamp(h.vx / 132, -1, 1) * 0.1;
    if (g.dead) { spr(c, key, h.x, h.y + 6, 1.2, { rot: 1.45 * easeOut((G.rt - g.dead) * 3), sheet: G.rt - g.dead < 0.12 ? white : undefined }); return; }
    const lift = g.pull ? 14 * easeOut(g.pull.t * 5) : 0; spr(c, key, h.x, h.y - bob - 6 - lift, 1.22, { rot: tilt, a: h.inv > 0 && !g.pull && Math.floor(G.rt * 22) % 2 ? 0.6 : 1 }); if (h.hurt > 0.5) spr(c, key, h.x, h.y - bob - 6, 1.22, { rot: tilt, sheet: white, a: 0.85 });
    if (g.cards && g.cards.chosen < 0) { c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = "#ffe08a"; c.lineWidth = 3; c.globalAlpha = 0.7; c.beginPath(); c.arc(h.x, h.y - 6, 36 + Math.sin(G.rt * 12) * 1.5, 0, TAU); c.stroke(); c.restore(); glow(c, h.x, h.y - 6, 52, "rgba(255,210,110,0.6)", 0.5); }
    // life and pull meter ride with the hero: the eyes never leave the fight
    const w = 46, y = h.y + 27; c.fillStyle = "#1c0b14"; c.fillRect(h.x - w / 2 - 2.5, y - 2.5, w + 5, 11); c.fillStyle = "#4a1410"; c.fillRect(h.x - w / 2, y, w, 6); c.fillStyle = h.hp > 50 ? "#69e04a" : h.hp > 28 ? "#ffc23a" : "#ff4a32"; c.fillRect(h.x - w / 2, y, (w * h.hp) / 100, 6);
  }
  function fuse(c) {
    // the minute is a fuse burning toward the boss
    const x0 = 58, x1 = W - 66, y = 36, w = x1 - x0, p = clamp(g.t / RUN, 0, 1), bx = x0 + w * (BOSS_AT / RUN);
    c.save(); c.lineCap = "round"; c.strokeStyle = "#1c0b14"; c.lineWidth = 15; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.strokeStyle = "#7a5a3c"; c.lineWidth = 8; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.setLineDash([5, 7]); c.strokeStyle = "#c79a62"; c.lineWidth = 6; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.setLineDash([]); const gr = c.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, "#ffd34d"); gr.addColorStop(1, "#ff4a1a"); c.strokeStyle = gr; c.lineWidth = 8; if (p > 0) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w * p, y); c.stroke(); } c.restore();
    icon(c, img.p_gnashfang, bx, y, g.boss ? 40 : 34, { ring: g.boss ? "#ff4a32" : "#b9482e" }); const fx = x0 + w * p; glow(c, fx, y, 24 + 5 * Math.sin(G.rt * 40), "rgba(255,170,50,0.95)"); glow(c, fx, y, 10, "#fff"); for (let i = 0; i < 4; i++) { const a = Math.random() * TAU, r = 6 + Math.random() * 14; c.save(); c.globalCompositeOperation = "lighter"; c.strokeStyle = "#ffe6a0"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(fx + Math.cos(a) * 4, y + Math.sin(a) * 4); c.lineTo(fx + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke(); c.restore(); }
    const s = Math.max(0, Math.ceil(RUN - g.t)); txt(c, String(s), W - 34, y, s <= 10 ? 30 : 25, { fill: s <= 10 ? "#ff6a4a" : "#fff", s: s <= 10 ? 1 + 0.18 * (1 - ((RUN - g.t) % 1 < 0 ? 0 : 1 - ((RUN - g.t) % 1))) : 1 });
  }
  function hud(c) {
    fuse(c);
    c.save(); c.globalAlpha = 0.75; c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(26, 36, 16, 0, TAU); c.fill(); c.fillStyle = "#f3e2b8"; c.fillRect(20, 29, 4.5, 14); c.fillRect(28, 29, 4.5, 14); c.restore();
    if (g.boss && !(g.boss.land > 0)) { const w = W - 90, x = 45, y = 68; c.fillStyle = "#1c0b14"; c.fillRect(x - 3, y - 3, w + 6, 18); c.fillStyle = "#4a0f0a"; c.fillRect(x, y, w, 12); const gr = c.createLinearGradient(0, y, 0, y + 12); gr.addColorStop(0, "#ff8a5a"); gr.addColorStop(1, "#d8261a"); c.fillStyle = gr; c.fillRect(x, y, w * clamp(g.boss.hp / g.boss.max, 0, 1), 12); txt(c, "GNASHFANG", W / 2, y + 6, 13, { lw: 3 }); }
    if (g.combo >= 8) { const k = g.combo, col = k >= 200 ? "#ff5ad0" : k >= 100 ? "#ff5a32" : k >= 50 ? "#ff9a2e" : "#ffd34d", s = clamp(30 + k * 0.12, 30, 58), y = 118 + (g.boss ? 12 : 0); txt(c, `${k}`, W - 18, y, s, { align: "right", fill: col, s: 1 + 0.22 * g.comboPop, rot: -0.05 }); txt(c, "COMBO", W - 18, y + s * 0.62, 13, { align: "right", lw: 3, rot: -0.05 }); const left = clamp(1 - (g.t - g.comboAt) / 1.6, 0, 1); c.fillStyle = "#1c0b14"; c.fillRect(W - 86, y + s * 0.62 + 11, 70, 7); c.fillStyle = col; c.fillRect(W - 84 + 66 * (1 - left), y + s * 0.62 + 13, 66 * left, 3); }
    if (g.banner) { const b = g.banner, t = G.rt - b.at; if (t > b.life) g.banner = null; else { const inn = back(t * 6), out = clamp((b.life - t) * 6, 0, 1), y = H * 0.27, big = b.text.length <= 5; txt(c, b.text, W / 2, y, big ? 92 : 50, { fill: b.color, grad: b.color === "#ffd34d" ? GOLDT : null, s: lerp(big ? 1.45 : 1.9, 1, inn) * (0.85 + 0.15 * out), a: out, rot: -0.05, max: W - 40 }); if (b.sub) txt(c, b.sub, W / 2, y - (big ? 62 : 42), 22, { a: out, rot: -0.05 }); } }
    if (!g.moved && g.t > 0.6) txt(c, L().drag, W / 2, H * 0.7, 22, { a: 0.75 + 0.25 * Math.sin(G.rt * 6) });
    if (g.cards) cards(c); else pullBtn(c);
    if (input.stick && !g.cards && input.at) { c.save(); c.globalAlpha = 0.3; c.strokeStyle = "#fff"; c.lineWidth = 3; c.beginPath(); c.arc(input.at.bx, input.at.by, 44, 0, TAU); c.stroke(); c.fillStyle = "#fff"; c.beginPath(); c.arc(input.at.x, input.at.y, 20, 0, TAU); c.fill(); c.restore(); }
  }
  const PB = () => ({ x: W - 62, y: H - 96, r: 42 });
  function pullBtn(c) {
    if (g.won || g.dead) return; const b = PB(), need = PULL_AT[Math.min(g.pullN, PULL_AT.length - 1)], p = clamp(g.meter / need, 0, 1), ready = pullReady(), pulse = ready ? 1 + 0.08 * Math.sin(G.rt * 14) : 1;
    if (ready) glow(c, b.x, b.y, 92 * pulse, "rgba(190,100,255,0.9)", 0.8);
    c.save(); c.translate(b.x, b.y); c.scale(pulse, pulse); c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(0, 3, b.r + 6, 0, TAU); c.fill(); c.fillStyle = "#3a2a4c"; c.beginPath(); c.arc(0, 0, b.r + 1, 0, TAU); c.fill(); c.strokeStyle = ready ? "#ffe08a" : "#b35cff"; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, b.r - 3, -Math.PI / 2, -Math.PI / 2 + TAU * p); c.stroke(); c.beginPath(); c.arc(0, 0, b.r - 9, 0, TAU); c.clip(); c.globalAlpha = ready ? 1 : 0.4; c.drawImage(img.hordes, -b.r + 7, -b.r + 7, (b.r - 7) * 2, (b.r - 7) * 2); c.restore();
    if (ready) { txt(c, "PULL!", b.x, b.y + 2, 25, { grad: GOLDT, rot: -0.08, s: pulse }); if (g.pulls === 0) txt(c, L().tap, W / 2 - 40, b.y - 66, 21, { a: 0.8 + 0.2 * Math.sin(G.rt * 10) }); }
  }
  const cardRect = (i) => { const w = (W - 44) / 3, up = i === 1 ? 16 : 0; return { x: 14 + i * (w + 8), y: H - 238 - up, w, h: 176 }; };
  function cards(c) {
    const cs = g.cards, t = G.rt - cs.at, done = cs.chosen >= 0, dt = G.rt - cs.chosenAt;
    if (!done) { txt(c, L().pick, W / 2, H - 292, 30, { grad: GOLDT, s: back(t * 5) }); if (G.mode !== "pause") { const p = clamp(cs.left / 3, 0, 1); c.fillStyle = "#1c0b14"; c.fillRect(W / 2 - 84, H - 271, 168, 9); c.fillStyle = p < 0.34 ? "#ff6a3a" : "#ffd34d"; c.fillRect(W / 2 - 82, H - 269, 164 * p, 5); } }
    cs.list.forEach((k, i) => {
      const r = cardRect(i), inn = back((t - i * 0.05) * 5.5), pickd = cs.chosen === i, evo = k === "evo"; let y = r.y + (1 - inn) * 260, a = 1, s = 1; if (done) { if (pickd) { s = 1 + easeOut(dt * 4) * 0.35; a = 1 - clamp(dt / 0.28, 0, 1); } else { y += easeOut(dt * 5) * 260; } }
      c.save(); c.globalAlpha = a; c.translate(r.x + r.w / 2, y + r.h / 2); c.scale(s, s); c.rotate((i - 1) * 0.035); const x0 = -r.w / 2, y0 = -r.h / 2, col = { bolt: ["#8a3a1c", "#4a160c", "#260a06"], evo: ["#ffb83a", "#d84a10", "#7a1a06"], chain: ["#2c5aa8", "#17285e", "#0a1230"], orbit: ["#2a86b8", "#154266", "#0a1f33"], nova: ["#3a7cc8", "#1a3a72", "#0b1c3a"], haste: ["#8a6a24", "#4c340e", "#261906"] }[k];
      if (evo) glow(c, 0, 0, 120, "rgba(255,150,40,0.9)", 0.7 + 0.2 * Math.sin(G.rt * 9)); plate(c, x0, y0, r.w, r.h, 12, col, { rim: evo || cs.auto === i ? "#ffd34d" : "#1c0b14", shine: evo ? (G.rt * 0.8) % 1.6 : undefined });
      const im = img[{ bolt: "ember_bolt", evo: "kindled_mind", chain: "chain_spark", orbit: "frost_orbit", nova: "winters_breath", haste: "hourglass" }[k]], sz = r.w - 26; c.drawImage(im, -sz / 2, y0 + 12, sz, sz); const w = L().c[k]; txt(c, w[0], 0, y0 + sz + 30, 17, { max: r.w - 12, lw: 4 }); txt(c, w[1], 0, y0 + sz + 52, 14, { max: r.w - 12, lw: 3, fill: evo ? "#fff3b0" : "#ffd98a" }); const lv = evo ? 0 : g.w[k] || 0; if (!evo) for (let j = 0; j < 3; j++) { c.fillStyle = j < lv ? "#ffd34d" : "rgba(0,0,0,0.5)"; c.beginPath(); c.arc((j - 1) * 13, y0 + r.h - 12, 4, 0, TAU); c.fill(); }
      c.restore();
    });
  }
  const BTN = { big: () => ({ x: 34, y: H - 166, w: W - 68, h: 84 }), homeB: () => ({ x: 34, y: H - 66, w: (W - 80) / 2, h: 44 }), alt: () => ({ x: 46 + (W - 80) / 2, y: H - 66, w: (W - 80) / 2, h: 44 }) };
  function result(c) {
    const t = G.rt - G.resAt, s = G.stats; c.fillStyle = `rgba(16,4,26,${0.5 * easeOut(t * 4)})`; c.fillRect(0, 0, W, H);
    txt(c, G.win ? L().win : L().lose, W / 2, 128, 62, { grad: G.win ? GOLDT : ["#ffd0c0", "#ff6a4a", "#a81c14"], s: lerp(2, 1, back(t * 5)), rot: -0.05, max: W - 36 });
    if (G.win) for (let i = 0; i < 3; i++) { const q = (t - 0.12 - i * 0.13) * 5, on = i < s.stars; if (q > 0) star(c, W / 2 + (i - 1) * 78, 212 - (i === 1 ? 12 : 0), 34 * lerp(2.4, 1, back(q)), on); } else { txt(c, L().left.replace("{n}", s.left), W / 2, 196, 24, { fill: "#ffe0b0" }); c.fillStyle = "#1c0b14"; c.fillRect(60, 220, W - 120, 20); c.fillStyle = "#d8261a"; c.fillRect(63, 223, (W - 126) * s.left / 100, 14); }
    const k = Math.round(s.kills * easeOut((t - 0.25) * 2.2)); txt(c, String(Math.max(0, k)), W / 2, 316, 92, { grad: ["#fff", "#ffe08a", "#ff9a2e"], s: 1 + 0.08 * Math.max(0, 1 - Math.abs(t - 0.7) * 6) }); txt(c, L().kills.toUpperCase(), W / 2, 368, 20, {}); if (G.newBest && t > 0.75) txt(c, L().best, W / 2 + 104, 268, 20, { fill: "#7dff6a", rot: 0.16, s: back((t - 0.75) * 5) });
    const a = back((t - 0.4) * 4), hh = 250, hw = hh * img.heromage.width / img.heromage.height, hy = 668;
    glow(c, W / 2, 540, 190, G.win ? "rgba(255,160,60,0.8)" : "rgba(120,70,190,0.8)", 0.5);
    c.save(); c.translate(W / 2 - 34, hy); c.scale(1, 1 + 0.012 * Math.sin(G.rt * 2.4)); if (!G.win) c.globalAlpha = 0.85; c.drawImage(img.heromage, -hw / 2, -hh, hw, hh); c.restore();
    if (t > 0.4) { txt(c, `${s.combo}`, 62, 446, 40, { fill: "#ff9a2e", s: a }); txt(c, L().combo, 62, 475, 14, { lw: 3, max: 104 }); txt(c, `${s.pulls}`, W - 62, 446, 40, { fill: "#c77bff", s: a }); txt(c, L().pulls, W - 62, 475, 14, { lw: 3, max: 104 }); }
    if (t > 0.55) { const q = back((t - 0.55) * 4); if (G.win) { glow(c, W - 86, 572, 96, "rgba(80,140,255,0.8)", 0.7 * q); c.save(); c.translate(W - 86, 572); c.scale(q, q); c.rotate(0.06); plate(c, -46, -46, 92, 92, 12, ["#3a6ac8", "#1a2a62", "#0c1434"], { rim: "#6aa8ff" }); c.drawImage(img.loot, -39, -39, 78, 78); c.restore(); } icon(c, img.greed, W - 122, 652, 26); txt(c, `+${s.gold}`, W - 100, 652, 24, { fill: "#ffd34d", align: "left" }); }
    const b = BTN.big(), up = 1 + 0.025 * Math.sin(G.rt * 6); c.save(); c.translate(b.x + b.w / 2, b.y + b.h / 2); c.scale(up, up); plate(c, -b.w / 2, -b.h / 2, b.w, b.h, 16, GOLD, { shine: (G.rt * 0.55) % 1.8 }); txt(c, G.win ? L().next : L().again, 0, 0, 46, { fill: "#fff", stroke: "#6a2406", max: b.w - 40 }); c.restore();
    const h1 = BTN.homeB(), h2 = BTN.alt(); plate(c, h1.x, h1.y, h1.w, h1.h, 9, STONE); txt(c, L().home, h1.x + h1.w / 2, h1.y + h1.h / 2, 19, { lw: 4 }); plate(c, h2.x, h2.y, h2.w, h2.h, 9, STONE); txt(c, G.win ? L().again : L().heroes, h2.x + h2.w / 2, h2.y + h2.h / 2, 19, { lw: 4 });
  }
  function star(c, x, y, r, on) { c.save(); c.translate(x, y); c.rotate(-0.06); if (on) glow(c, 0, 0, r * 1.9, "rgba(255,180,50,0.8)", 0.6); for (const [k, col] of [[1.22, "#1c0b14"], [1, on ? "#ffc53a" : "#46344f"], [0.62, on ? "#ffe794" : "#57435f"]]) { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 10; i++) { const q = (i % 2 ? 0.48 : 1) * r * k, a = -Math.PI / 2 + (i / 10) * TAU; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); } c.restore(); }
  // ---- home: one scene, one button ----
  const NAV = ["heroes", "road", "fights", "hall", "friends"], NAVIMG = { heroes: "heroes", road: "hunt", fights: "gate", hall: "embers", friends: "hold" };
  const embers = Array.from({ length: 34 }, () => ({ x: rnd(), y: rnd(), v: 0.03 + rnd() * 0.07, s: 1 + rnd() * 2.4, p: rnd() * 9 }));
  function home(c) {
    const t = G.rt; { const im = img.backdrop, k = (H * 0.86) / im.height, w = im.width * k, pan = Math.sin(t * 0.15) * 12; c.fillStyle = "#1a0a26"; c.fillRect(0, 0, W, H); c.drawImage(im, W / 2 - w * 0.47 + pan, -H * 0.03, w, H * 0.86); }
    { const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "rgba(18,6,32,0.75)"); gr.addColorStop(0.22, "rgba(18,6,32,0.12)"); gr.addColorStop(0.5, "rgba(18,6,32,0.1)"); gr.addColorStop(0.74, "rgba(18,6,32,0.85)"); gr.addColorStop(1, "#12061e"); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
    // the horde waits behind the hero
    const rows = [[372, 0.72, 10, 0.75], [408, 1.0, 9, 0.9], [462, 1.4, 7, 1]]; rows.forEach(([y, s, n, al], r) => { for (let i = 0; i < n; i++) { const x = (i + (r % 2 ? 0.5 : 0) + 0.2) * (W / (n - 0.6)) + Math.sin(t * 1.3 + i * 2 + r) * 5; if (Math.abs(x - W / 2) < 60 && r === 2) continue; const k = ["meadow_wolf", "candle_digger", "bristle_boar", "thicket_bear"][(i * 3 + r) % 4], f = x < W / 2 ? "r" : "l", yy = y - Math.abs(Math.sin(t * 2.4 + i + r)) * 6; spr(c, `m:${k}:${f}${Math.floor(t * 3 + i) % 2}`, x, yy, s * 1.5, { a: al }); spr(c, `m:${k}:${f}${Math.floor(t * 3 + i) % 2}`, x, yy, s * 1.5, { a: al * (0.5 - r * 0.2), sheet: dark }); } });
    glow(c, W / 2, 470, 210, "rgba(255,140,50,0.7)", 0.42 + 0.05 * Math.sin(t * 7));
    c.save(); c.globalAlpha = 0.6; c.fillStyle = "#08030e"; c.beginPath(); c.ellipse(W / 2, 594, 118, 20, 0, 0, TAU); c.fill(); c.restore();
    { const b = Math.sin(t * 2.2), hh = 330, w = hh * img.heromage.width / img.heromage.height; c.save(); c.translate(W / 2, 606); c.scale(1 - 0.008 * b, 1 + 0.014 * b); c.drawImage(img.heromage, -w / 2, -hh, w, hh); c.restore(); glow(c, W / 2 - 108, 300, 66 + 6 * Math.sin(t * 17), "rgba(255,150,40,0.95)", 0.55); }
    for (const e of embers) { const y = ((e.y - t * e.v) % 1 + 1) % 1; glow(c, (e.x + Math.sin(t + e.p) * 0.03) * W, y * H * 0.85, e.s * 2.6, "rgba(255,160,60,1)", 0.8 * Math.sin(y * Math.PI)); }
    // top: level, purse
    icon(c, img.p_mage || img.heroes, 34, 40, 40); txt(c, "25", 52, 58, 17, { lw: 4, fill: "#ffd34d" }); const pill = (x, w, im, s) => { c.save(); c.globalAlpha = 0.8; c.fillStyle = "#1c0b14"; rrect(c, x, 28, w, 26, 6); c.fill(); c.restore(); icon(c, im, x + 6, 41, 26); txt(c, s, x + w - 10, 41, 17, { align: "right", lw: 3 }); }; pill(W - 214, 84, img.greed, "1 240"); pill(W - 112, 64, img.embers, "420"); c.save(); c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(W - 24, 41, 15, 0, TAU); c.fill(); c.fillStyle = "#f3e2b8"; for (let i = 0; i < 3; i++) c.fillRect(W - 31, 34 + i * 6, 14, 3); c.restore();
    const lo = G.lang === "fr" ? img.logofr : img.logo; c.drawImage(lo, W / 2 - 128, 66, 256, 256 * lo.height / lo.width);
    // three live things, as medallions beside the hero: nothing to scroll
    const med = (x, y, im, label, sub, ringc, badge) => { const s = 1 + 0.03 * Math.sin(t * 3 + y); icon(c, im, x, y, 62 * s, { ring: ringc }); txt(c, label, x, y + 45, 14, { lw: 4, max: 96 }); if (sub) txt(c, sub, x, y + 62, 13, { lw: 3, fill: "#ffd98a" }); if (badge) { c.fillStyle = "#1c0b14"; c.beginPath(); c.arc(x + 25, y - 25, 12, 0, TAU); c.fill(); c.fillStyle = "#ff3b2a"; c.beginPath(); c.arc(x + 25, y - 25, 9.5, 0, TAU); c.fill(); txt(c, "!", x + 25, y - 25, 14, { lw: 2 }); } };
    med(52, 274, img.hordes, L().event, "18 d", "#ff7a3a", true); med(W - 54, 274, img.p_old_grimjaw, L().crypt, "x5", "#52c8ff", false); med(W - 54, 384, img.greed, L().gift, "", "#ffd34d", true);
    txt(c, L().mage, W / 2, 604, 30, { fill: "#7fd4ff" }); txt(c, L().lv, W / 2, 629, 15, { lw: 3 }); for (const [x, d] of [[30, -1], [W - 30, 1]]) { c.save(); c.translate(x, 540); c.scale(d, 1); c.fillStyle = "#1c0b14"; c.beginPath(); c.moveTo(-14, -21); c.lineTo(16, 0); c.lineTo(-14, 21); c.fill(); c.fillStyle = "#ffd34d"; c.beginPath(); c.moveTo(-9, -13); c.lineTo(9, 0); c.lineTo(-9, 13); c.fill(); c.restore(); }
    // the button
    const b = HB(), up = 1 + 0.022 * Math.sin(t * 5); glow(c, W / 2, b.y + b.h / 2, 210, "rgba(255,150,40,0.8)", 0.35 + 0.12 * Math.sin(t * 5)); c.save(); c.translate(b.x + b.w / 2, b.y + b.h / 2); c.scale(up, up); plate(c, -b.w / 2, -b.h / 2, b.w, b.h, 18, GOLD, { shine: (t * 0.5) % 1.9 }); txt(c, L().play, 22, -11, 56, { fill: "#fff", stroke: "#6a2406" }); txt(c, `Gnashfang · ${L().min}`, 22, 30, 16, { fill: "#fff3c4", stroke: "#6a2406", lw: 4 }); icon(c, img.p_gnashfang, -b.w / 2 + 40, 0, 62, { ring: "#ff5a32" }); c.restore();
    // bottom bar: five places
    const nh = 64; c.fillStyle = "#0d0416"; c.fillRect(0, H - nh, W, nh); c.fillStyle = "#e9a93a"; c.fillRect(0, H - nh, W, 2.5); NAV.forEach((k, i) => { const x = (i + 0.5) * W / 5; icon(c, img[NAVIMG[k]], x, H - nh + 20, 38); txt(c, L()[k], x, H - 13, 12.5, { lw: 3, max: W / 5 - 6 }); });
  }
  const HB = () => ({ x: 26, y: H - 184, w: W - 52, h: 96 });
  const inR = (p, r) => p.x >= r.x - 6 && p.x <= r.x + r.w + 6 && p.y >= r.y - 6 && p.y <= r.y + r.h + 6;
  /** A finger went down. Returns true when it pressed something (so it must not steer). */
  function press(p) {
    if (G.paused) { G.paused = false; return true; }
    if (G.state === "home") { if (inR(p, HB())) { start(); return true; } return true; }
    if (G.state === "result") { if (G.rt - G.resAt < 0.25) return true; if (inR(p, BTN.big()) || (G.win && inR(p, BTN.alt()))) start(); else if (inR(p, BTN.homeB())) G.state = "home"; return true; }
    if (g.cards) { if (g.cards.chosen < 0 && G.rt - g.cards.at > 0.18) for (let i = 0; i < 3; i++) if (inR(p, cardRect(i))) { choose(i); return true; } return false; }
    if (Math.hypot(p.x - 26, p.y - 36) < 28) { G.paused = true; return true; }
    const b = PB(); if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + 14) { doPull(); return true; } return false;
  }
  /** A quick tap anywhere (no drag) also fires the pull: one thumb is enough. */
  const tap = () => { if (G.state === "fight" && !g.cards) doPull(); };
  return { G, get g() { return g; }, input, start, update, draw, press, tap, choose, doPull, pullReady, crowd };
}
