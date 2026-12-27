// How evenly a co-op fight moves on each phone, by connection: the real relay (coop-relay.ts) and the real phone side
// (mobile/src/coop/session.ts) with made-up delays between them. A phone draws 60 frames a second; the fight should move the same
// amount in each. Reported per minute: how long the fight stood still waiting for the relay, how many times, how uneven the speed
// was, and how long after the thumb moves the hero does.
// Usage: npx tsx scripts/trash-pull-net-sim.ts [--seconds 60] [--sizes 2,5]
import { CoopRelay } from "../src/services/coop-relay.js";
import { CoopSession } from "../mobile/src/coop/session.js";
import { DUNGEONS, type Seat } from "../mobile/src/coop/party.js";
import { seatAccountOf } from "../mobile/src/campaign/account.js";
import { newHero } from "../mobile/src/campaign/progress.js";
import { HEROES } from "../mobile/src/play/engine.js";
import type { CoopLink } from "../mobile/src/coop/relay.js";

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]!; };
const seconds = Number(arg("--seconds", "60")), sizes = arg("--sizes", "2,5").split(",").map(Number);
/** One way: the usual delay, how much it wanders, and a stall of `spike` ms about every `every` seconds. Messages stay in order. */
const NETS: Record<string, { ms: number; jitter: number; spike: number; every: number }> = {
  "home wi-fi": { ms: 20, jitter: 6, spike: 0, every: 1e9 }, "good 4G": { ms: 45, jitter: 20, spike: 120, every: 8 }, "poor 4G": { ms: 90, jitter: 50, spike: 350, every: 6 }
};
const realNow = Date.now;
function play(size: number, net: { ms: number; jitter: number; spike: number; every: number }) {
  let s = 99; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  let now = 1_000_000; Date.now = () => now;
  const relay = new CoopRelay({ now: () => now, random: rnd });
  type Wire = { at: number; text: string }[];
  const phones = Array.from({ length: size }, (_, i) => {
    const down: Wire = [], up: Wire = []; let lastDown = 0, lastUp = 0, stallUntil = 0, nextStall = now + net.every * 1000 * rnd();
    const delay = () => { if (now > nextStall) { stallUntil = now + net.spike; nextStall = now + net.every * 1000 * (0.5 + rnd()); } return Math.max(0, stallUntil - now) + net.ms + net.jitter * (rnd() + rnd() + rnd() - 1.5) * 1.2; };
    const conn = relay.connect({ send: (text) => { lastDown = Math.max(lastDown, now + delay()); down.push({ at: lastDown, text }); }, close: () => undefined });
    const link = { frames: [] as number[][], start: null as { seed: number } | null, input: (st: number, pick = -1) => say(pick >= 0 ? { t: "in", s: st, p: pick } : { t: "in", s: st }), done: () => undefined };
    const say = (m: object) => { lastUp = Math.max(lastUp, now + delay()); up.push({ at: lastUp, text: JSON.stringify(m) }); };
    const hero = HEROES[(i * 2) % HEROES.length]!.id, save = { ...newHero(hero), level: 12 };
    return { i, down, up, conn, link, say, hero, save, session: null as CoopSession | null, code: "", moved: [] as number[], lag: [] as number[], stick: 1, turned: 0, startAt: 0 };
  });
  const seats: Seat[] = phones.map((p) => ({ name: `P${p.i}`, hero: p.hero, save: p.save, account: seatAccountOf({ hall: {}, renown: 0 }) }));
  phones[0]!.say({ t: "create", name: "P0", hero: phones[0]!.hero, save: phones[0]!.save, dungeon: DUNGEONS[0]!.stage.id });
  let joined = false, readied = false, begun = false, nextTick = now, nextFrame = now, end = Infinity;
  while (now < end) {
    now += 1;
    for (const p of phones) {
      while (p.up.length && p.up[0]!.at <= now) p.conn.message(p.up.shift()!.text);
      while (p.down.length && p.down[0]!.at <= now) {
        const m = JSON.parse(p.down.shift()!.text);
        if (m.t === "room") p.code = m.code;
        else if (m.t === "start") { p.link.start = m; p.startAt = now + m.in; p.session = new CoopSession(p.link as unknown as CoopLink, seats, p.i); if (end === Infinity) end = now + (seconds + 5) * 1000; }
        else if (m.t === "f") for (let i = p.link.frames.length - m.k; i < m.s.length; i++) p.link.frames.push(m.s[i]);
      }
    }
    if (!joined && phones[0]!.code) { joined = true; for (const p of phones.slice(1)) p.say({ t: "join", code: phones[0]!.code, name: `P${p.i}`, hero: p.hero, save: p.save }); }
    if (joined && !readied && phones.every((p) => p.code)) { readied = true; for (const p of phones.slice(1)) p.say({ t: "ready", on: true }); }
    if (readied && !begun && relay.where && phones.every((p) => p.code) && now > 1_002_000) { begun = true; phones[0]!.say({ t: "start" }); }
    // the bot's timer: every 66 ms, late by a few when the bot is busy
    if (now >= nextTick) { relay.tick(); nextTick = now + 66 + (rnd() < 0.05 ? 25 * rnd() : 2 * rnd()); }
    if (now >= nextFrame) {
      nextFrame += 1000 / 60;
      for (const p of phones) {
        if (!p.session || now < p.startAt) continue;
        const run = p.session.party;
        for (const m of run.members) { m.hp = m.maxHp; }
        if (now - p.turned > 900) { p.stick = (p.stick % 16) + 1; p.turned = now; }
        const pos = (x: CoopSession) => x.party.run.tick - 1 + x.alpha;
        const was = pos(p.session);
        p.session.advance(1000 / 60, p.stick);
        if (p.session.offers.length) p.session.choose(0);
        p.moved.push((pos(p.session) - was) * 2); // 1: the right speed (30 steps a second, 60 frames)
        if (p.turned && p.session.party.members[p.i]!.moving && p.link.frames.length) { const f = p.link.frames[Math.max(0, p.link.frames.length - 1 - p.session.behind)]; if (f && f[p.i]! >> 2 === p.stick && p.turned > 0) { p.lag.push(now - p.turned); p.turned = -p.turned; } }
        if (p.turned < 0 && now + p.turned > 900) { p.stick = (p.stick % 16) + 1; p.turned = now; }
      }
    }
  }
  Date.now = realNow;
  return phones.map((p) => { const m = p.moved.slice(120); let still = 0, times = 0, run = 0; for (const x of m) { if (x < 0.1) { still++; if (++run === 2) times++; } else run = 0; }
    const mean = m.reduce((a, b) => a + b, 0) / m.length, uneven = Math.sqrt(m.reduce((a, b) => a + (b - mean) ** 2, 0) / m.length);
    return { still: (still / 60) * 1000 * (3600 / m.length), times: times * (3600 / m.length), uneven, lag: p.lag.reduce((a, b) => a + b, 0) / Math.max(1, p.lag.length) }; });
}
for (const [name, net] of Object.entries(NETS)) for (const size of sizes) {
  const r = play(size, net), avg = (k: keyof (typeof r)[number]) => r.reduce((n, x) => n + x[k], 0) / r.length;
  console.log(`${name.padEnd(11)} ${size} players  stood still ${avg("still").toFixed(0).padStart(5)} ms a minute, ${avg("times").toFixed(1).padStart(5)} hitches a minute  uneven ${(100 * avg("uneven")).toFixed(0).padStart(3)}%  thumb to hero ${avg("lag").toFixed(0)} ms`);
}
