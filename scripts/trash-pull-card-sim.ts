// Trash Pull: what a party's level-up cards cost in time and in health, by party size (docs/plans/TRASH_PULL_COOP.md).
// Scripted heroes play each dungeon (or raid); while its cards are up a player's thumb keeps its last direction, as a reading
// player's does, and the card is tapped after a reading time drawn for each player and each deal.
// Ways to deal the cards: "game" (what a party of real players gets: the engine's own shield, CARD_SHIELD), "party" (coop/cardPace.ts,
// beside AI allies: the world slows for everyone until all have chosen), "none" (full speed); and the ones tried on the way there:
// "shield" (full speed; a hero takes no harm while their player reads, for at most the 2.2 seconds), "beat" (everyone slows for
// at most 0.8 s, then "shield") and "half" (the world slows until half the party has chosen, then "shield").
// Usage: npx tsx scripts/trash-pull-card-sim.ts [--runs 6] [--raid] [--read 1.4] [--away] [--ways game,party,none]
//   --cap 15: the shield takes at most this much of a full health bar per hand of cards; --rest 10: seconds before it can come again.
//   --hush: the hero's weapons wait while the shield is up; --auto: the game itself takes the middle card after 2 seconds, so neither
//   a player nor a slow line can hold it longer; --trip 5: steps a tap takes to come back (30: a second of lag).
//   --abuse hold: nobody reads, everyone plays on and lets the time run out; --abuse timed: the shield waits for the next blow (the
//   best a party could do by leaving the last shard until a blow lands; nobody can do it this well).
//   --read: the median reading time in seconds (an assumption, no player was measured); --away: one player never chooses.
import { HEROES, stepParty, viewAs, type HeroId, type PartyInput } from "../mobile/src/play/engine.js";
import { DUNGEONS, RAID_BOSSES, partyRun, type Seat } from "../mobile/src/coop/party.js";
import { CardPace } from "../mobile/src/coop/cardPace.js";
import { newHero, type HeroSave } from "../mobile/src/campaign/progress.js";
import { SLOTS, lootRng, makeItem } from "../mobile/src/campaign/gear.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1] ?? fallback; };
const runs = Number(arg("--runs", "6")), raid = process.argv.includes("--raid"), away = process.argv.includes("--away"), read = Number(arg("--read", "1.4"));
const ways = arg("--ways", "game,party,none").split(",");
const cap = Number(arg("--cap", "0")), rest = Number(arg("--rest", "0")) * 30, abuse = arg("--abuse", "");
/** A tap goes to the relay and comes back with the steps: about this many of them. */
const ROUND_TRIP = Number(arg("--trip", "5")), hush = process.argv.includes("--hush"), auto = process.argv.includes("--auto");
/** With --auto: the shield and the choice end together after this many steps. */
const WINDOW = 60;
/** The middle card is taken after this many steps on screen (2.2 seconds), and never before the guard (0.35 s). */
const TIME_OUT = 66, GUARD = 11;

function geared(hero: HeroId, level: number, seed: number): HeroSave {
  const h = newHero(hero);
  h.level = level;
  const rng = lootRng(seed);
  SLOTS.forEach((slot, i) => { h.gear[slot] = raid ? makeItem(slot, i % 2 ? 4 : 3, level + 4, 7, rng) : makeItem(slot, i % 2 ? 3 : 2, level, 0, rng); });
  return h;
}
function rngOf(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
for (const way of ways) {
  console.log(`\n${way}: reading ${read} s (median)${away ? ", one player away" : ""}, ${raid ? "raids" : "dungeons"}, ${runs} runs each`);
  for (let size = Number(arg("--from", raid ? "3" : "1")); size <= Number(arg("--to", "5")); size++) {
    const secs: number[] = [], slowPct: number[] = [], deals: number[] = [], stretch: number[] = [], waits: number[] = [], hurt: number[] = [], downs: number[] = [], held: number[] = [], perRun: number[] = [], bigs: number[] = [], bigsHeld: number[] = [];
    let wins = 0, n = 0;
    for (const { stage } of raid ? RAID_BOSSES : DUNGEONS) for (let r = 0; r < runs; r++) {
      const seed = 1000 * r + stage.level * 17 + 7, rnd = rngOf(seed);
      const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
      const seats: Seat[] = Array.from({ length: size }, (_, i) => { const hero = HEROES[(r * 3 + i * 2 + size) % HEROES.length]!.id; return { name: `P${i + 1}`, hero, save: geared(hero, stage.level, seed + i), ...(way === "game" ? { account: { hall: {}, renown: 0, shield: true } } : {}) }; });
      const party = partyRun(stage.id, seats, seed), pace = new CardPace(party, way === "party");
      const guard = way !== "party" && way !== "none" && way !== "game";
      let left = 0, step = 0, lastLevels = seats.length;
      const kept = seats.map(() => -1);
      let shields = 0, blocked = 0, taken = 0, big = 0, bigHeld = 0;
      const state = seats.map(() => ({ key: "", from: 0, tapAt: 0, stick: 0, sent: false, on: -1e9, left: 0, armed: false }));
      let t = 0, slow = 0, dealt = 0, cardHurt = 0, wait = 0;
      while (party.run.phase !== "done") {
        t++;
        const inputs = party.members.map((m, i): PartyInput => {
          const s = state[i]!;
          if (!m.alive) return { stick: 0, pick: -1 };
          const key = m.offers.length ? `${m.level - m.pending}:${m.picks}` : "", gone = away && i === size - 1 && size > 1;
          if (key !== s.key) {
            s.key = key; s.sent = false; s.from = t;
            if (key && t - s.on >= rest) { s.left = cap ? (cap * m.maxHp) / 100 : Infinity; s.armed = abuse === "timed"; s.on = s.armed ? s.on : t; if (!s.armed) shields++; }
            if (key && abuse) s.tapAt = t + ROUND_TRIP + (abuse === "hold" ? TIME_OUT : GUARD);
            else if (key) s.tapAt = gone ? Infinity : t + ROUND_TRIP + Math.min(TIME_OUT, Math.max(GUARD, Math.round(30 * read * Math.exp(0.4 * gauss()))));
          }
          if (key && auto) { s.tapAt = Math.min(s.tapAt, s.from + WINDOW); }
          if (gone) return { stick: 0, pick: auto && key && t === s.tapAt ? 0 : -1 };
          const reading = key && t < s.tapAt && !abuse;
          if (!reading) s.stick = kiter(viewAs(party, i));
          let pick = -1;
          if (key && !s.sent && t >= s.tapAt) { s.sent = true; pick = greedyPick(viewAs(party, i)); }
          return { stick: s.stick, pick };
        });
        const before = party.members.map((m) => m.hp), levels = party.members.reduce((a, m) => a + m.level, 0), reading = state.map((s) => s.key !== "" && t < s.tapAt);
        let now = pace.next(party, inputs), slowed = pace.alpha(0.5) !== 0.5;
        if (way === "beat" || way === "half") {
          // the world's slow stretch, ended early: the inputs of the held steps are kept, as in CardPace
          if (levels > lastLevels) { left = way === "beat" ? 24 : TIME_OUT; step = 3; }
          const open = state.filter((s, i) => party.members[i]!.alive && s.key), done = open.filter((s) => s.sent).length;
          if (left > 0 && done * (way === "half" ? 2 : 1) >= open.length) left = 0;
          inputs.forEach((x, i) => { if (x.pick >= 0) kept[i] = x.pick; });
          slowed = left > 0;
          if (left > 0) { left--; if (++step < 4) now = null; else step = 0; }
          if (now) { now = inputs.map((x, i) => ({ stick: x.stick, pick: kept[i]! })); kept.fill(-1); }
        }
        lastLevels = levels;
        if (slowed) { slow++; wait += state.filter((s, i) => party.members[i]!.alive && !reading[i]).length / size; }
        const isUp = (s: (typeof state)[number]) => t - s.on <= (auto ? WINDOW : TIME_OUT + ROUND_TRIP) && (abuse === "timed" || (s.key !== "" && t <= s.tapAt + (auto ? 0 : ROUND_TRIP)));
        const quiet = hush && now ? party.members.map((m, i) => { if (!isUp(state[i]!)) return null; const cds = m.weapons.map((w) => w.cd); for (const w of m.weapons) w.cd = 1000; return cds; }) : [];
        if (now) stepParty(party, now);
        quiet.forEach((cds, i) => cds?.forEach((cd, k) => { const w = party.members[i]!.weapons[k]; if (w) w.cd = cd; }));
        if (party.members.reduce((a, m) => a + m.level, 0) > levels) dealt++;
        if (guard && now) party.members.forEach((m, i) => {
          const s = state[i]!, lost = before[i]! - m.hp;
          if (lost <= 0 || before[i]! <= 0) return;
          taken += lost / m.maxHp; if (lost * 100 >= 15 * m.maxHp) big++;
          if (s.armed) { s.armed = false; s.on = t; shields++; }
          const held = isUp(s) ? Math.min(lost, s.left) : 0;
          if (held <= 0) return;
          s.left -= held; blocked += held / m.maxHp; if (lost * 100 >= 15 * m.maxHp && held >= lost) bigHeld++;
          m.hp += held; if (m.hp > 0) m.alive = true;
        });
        party.members.forEach((m, i) => { if (reading[i] && m.hp < before[i]!) cardHurt += (before[i]! - m.hp) / m.maxHp; });
      }
      held.push((100 * blocked) / Math.max(0.01, taken)); perRun.push(shields / size); bigs.push(big / size); bigsHeld.push(bigHeld / size);
      n++; secs.push(t / 30); slowPct.push((100 * slow) / t); deals.push(dealt); if (dealt) stretch.push(slow / 30 / dealt); waits.push(wait / 30);
      hurt.push((100 * cardHurt) / size); downs.push(party.members.filter((m) => !m.alive).length / size); if (party.run.won) wins++;
    }
    console.log(`${size} players  ${mean(secs).toFixed(0).padStart(4)} s  level-ups ${mean(deals).toFixed(1)}  slowed ${mean(slowPct).toFixed(1)}% (${mean(secs.map((x, i) => (x * slowPct[i]!) / 100)).toFixed(0)} s, ${mean(stretch).toFixed(2)} s each)`
      + `  waiting after own pick ${mean(waits).toFixed(0)} s  health lost while reading ${mean(hurt).toFixed(0)}%  won ${Math.round((100 * wins) / n)}%  down at the end ${(100 * mean(downs)).toFixed(0)}%`
      + (way === "shield" ? `  shields each ${mean(perRun).toFixed(1)}, stopped ${mean(held).toFixed(0)}% of all harm, blows over 15%: ${mean(bigs).toFixed(1)}, stopped whole ${mean(bigsHeld).toFixed(1)}` : ""));
  }
}
