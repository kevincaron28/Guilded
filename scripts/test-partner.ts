// Temporary (never merged): the real co-op server on this machine, with a scripted second player, for a test phone. Nothing online.
// The partner runs the same party as the phone, so it knows what the phone's hero is doing: http://127.0.0.1:8778/state
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
import { CoopRelay } from "../src/services/coop-relay.js";
import { TrashPullHub } from "../src/services/trash-pull-hub.js";
import { MemoryStore } from "../src/services/trash-pull-store.js";
import { acceptWebSocket } from "../src/services/ws-lite.js";
import { CoopSession } from "../mobile/src/coop/session.js";
import type { Seat } from "../mobile/src/coop/party.js";
import { COOP_RULES } from "../mobile/src/coop/rules.js";
import { seatAccountOf } from "../mobile/src/campaign/account.js";
import { heroSave, newHero, parseSave } from "../mobile/src/campaign/progress.js";
import type { CoopLink } from "../mobile/src/coop/relay.js";

const log = (line: string) => { console.log(line); appendFileSync(process.env["PARTNER_LOG"] ?? "/tmp/partner.log", line + "\n"); };
const relay = new CoopRelay(), hub = new TrashPullHub(new MemoryStore(), { relay, recall: null });
setInterval(() => hub.tick(), 66);
const server = createServer((_q, r) => { r.writeHead(404); r.end(); });
server.on("upgrade", (request, socket, head) => {
  const peer = acceptWebSocket(request, socket, head, 262_144); if (!peer) return;
  log("phone connected");
  const io = hub.connect({ send: (t: string) => peer.send(t), close: (c?: number, why?: string) => peer.close(c, why) });
  peer.onMessage = io.message; peer.onClose = () => { log("phone gone"); io.closed(); };
});
server.listen(8777, "127.0.0.1");

const rooms = () => [...(relay as unknown as { rooms: Map<string, { code: string; phase: string; seats: { name: string }[] }> }).rooms.values()];
let session: CoopSession | null = null, joined = "", me = 1, startAt = 0, wall = 0;
const link = { frames: [] as number[][], start: null as Record<string, unknown> | null, input: (st: number, pick = -1) => say(pick >= 0 ? { t: "in", s: st, p: pick } : { t: "in", s: st }), done: () => say({ t: "done" }) };
const io = relay.connect({ close: () => undefined, send: (text) => {
  const m = JSON.parse(text);
  if (m.t === "room") me = m.seat;
  else if (m.t === "err") log(`partner refused: ${text}`);
  else if (m.t === "start") {
    if (link.start && (link.start as { seed: number }).seed === m.seed) return;
    link.frames = []; link.start = m; startAt = Date.now() + m.in; wall = startAt;
    const seats: Seat[] = m.seats.map((s: { name: string; hero: never; save: Record<string, unknown> }) => ({ name: s.name, hero: s.hero,
      save: heroSave(parseSave(JSON.stringify({ v: 1, gold: 0, bag: [], hero: s.hero, heroes: { [s.hero]: s.save } })), s.hero), account: seatAccountOf(s.save["account"]) }));
    session = new CoopSession(link as unknown as CoopLink, seats, me);
    log(`start ${m.dungeon} with ${seats.map((s) => `${s.name} (${s.hero})`).join(" and ")}; everyone knows the shield: ${session.party.shield === true}`);
  } else if (m.t === "f") for (let i = link.frames.length - m.k; i < m.s.length; i++) link.frames.push(m.s[i]);
} });
function say(m: object) { io.message(JSON.stringify(m)); }

let hand: { from: number; at: number; hp: number; low: number; guard: number; other: number } | null = null, mineAt = 0, hands = 0, last = Date.now();
setInterval(() => {
  const now = Date.now(), ms = now - last; last = now;
  const room = rooms().find((r) => r.phase === "lobby" && r.seats.length === 1 && r.code !== joined);
  if (room) { joined = room.code; const save = { ...newHero("priest"), level: Number(process.env["PARTNER_LEVEL"] ?? 12), account: { hall: {}, renown: 0, shield: true }, rules: COOP_RULES };
    log(`partner joins ${room.seats[0]!.name}`); say({ t: "join", code: room.code, name: "Partner", hero: "priest", save }); setTimeout(() => say({ t: "ready", on: true }), 800); }
  if (!session?.playing || now < startAt) return;
  const party = session.party, phone = party.members[1 - me]!, mine = party.members[me]!;
  // it follows the phone's hero at a small distance, in a slow circle
  const a = now / 1500, dx = phone.x + Math.cos(a) * 40000 - mine.x, dy = phone.y + Math.sin(a) * 40000 - mine.y;
  const stick = Math.abs(dx) + Math.abs(dy) < 8000 ? 0 : (Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 16 + 16) % 16) + 1;
  session.advance(ms, stick);
  // it reads its cards for 1.2 seconds
  if (session.offers.length) { mineAt ||= now; if (now - mineAt > 1200) { session.choose(1); mineAt = 0; } } else mineAt = 0;
  const tick = party.run.tick;
  if (phone.offers.length && !hand) hand = { from: tick, at: now, hp: phone.hp, low: phone.hp, guard: phone.guard ?? 0, other: Math.hypot(mine.x, mine.y) };
  if (hand) {
    hand.low = Math.min(hand.low, phone.hp); hand.guard = Math.max(hand.guard, phone.guard ?? 0);
    if (!phone.offers.length || tick - hand.from > 80) {
      const steps = tick - hand.from, took = now - hand.at;
      log(`cards ${++hands} for the phone: ${steps} steps in ${took} ms (${(steps / took * 1000).toFixed(1)} a second, full speed is 30), shield up to ${hand.guard} of ${phone.maxHp} Health, Health ${hand.hp} at the start, ${hand.low} at the lowest`);
      hand = null;
    }
  }
}, 16);
createServer((_q, r) => {
  const p = session?.party, phone = p?.members[1 - me], mine = p?.members[me];
  r.setHeader("content-type", "application/json");
  r.end(JSON.stringify({ room: rooms().map((x) => `${x.phase}:${x.seats.length}`), phase: p?.run.phase ?? null, tick: p?.run.tick ?? 0, perSecond: p ? p.run.tick / Math.max(1, (Date.now() - wall) / 1000) : 0, boss: p?.run.bossDown ?? false,
    phone: phone && { offers: phone.offers.length, guard: phone.guard ?? 0, hp: phone.hp, max: phone.maxHp, alive: phone.alive, level: phone.level }, partner: mine && { offers: mine.offers.length, guard: mine.guard ?? 0, hp: mine.hp, alive: mine.alive } }));
}).listen(8778, "127.0.0.1", () => log("ready"));
