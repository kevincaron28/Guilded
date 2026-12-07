import { describe, expect, it } from "vitest";
import { CoopRelay, decodeStep, type RelayConn } from "../src/services/coop-relay.js";
import { acceptKey, decodeFrames, encodeFrame } from "../src/services/ws-lite.js";

const save = { level: 12, gear: {}, talents: {} };
interface Msg { t: string; code?: string; e?: string; s?: number[][]; k?: number; seat?: number; token?: string; members?: unknown[]; seed?: number; dungeon?: string; seats?: { hero: string }[] }

function harness() {
  let t = 1_000_000;
  const relay = new CoopRelay({ now: () => t, random: () => 0.5 });
  const phone = () => {
    const got: Msg[] = [];
    let closed: string | null = null;
    const conn: RelayConn = { send: (text) => got.push(JSON.parse(text) as Msg), close: (_c, r) => { closed = r ?? "closed"; } };
    const io = relay.connect(conn);
    return { got, io, say: (m: unknown) => io.message(JSON.stringify(m)), last: (k: string) => [...got].reverse().find((m) => m.t === k), closed: () => closed };
  };
  return { relay, phone, advance: (ms: number) => { t += ms; relay.tick(); } };
}

describe("Trash Pull co-op relay", () => {
  it("makes a room, seats a second phone by code and starts on the host's word", () => {
    const h = harness();
    const a = h.phone(), b = h.phone();
    a.say({ t: "create", name: "Ana", hero: "warrior", save, dungeon: "brightvale-9" });
    const room = a.last("room")!;
    expect(room.code).toMatch(/^[A-Z]{5}$/);
    b.say({ t: "join", code: String(room.code).toLowerCase(), name: "Bo", hero: "mage", save });
    expect((b.last("room")!.members as unknown[]).length).toBe(2);
    expect(b.last("room")!.seat).toBe(1);
    a.say({ t: "start" });
    expect(a.last("err")!.e).toBe("not-ready");
    b.say({ t: "ready" });
    a.say({ t: "start" });
    const start = b.last("start")!;
    expect(start.dungeon).toBe("brightvale-9");
    expect((start.seats as { hero: string }[]).map((s) => s.hero)).toEqual(["warrior", "mage"]);
    expect(a.last("start")!.seed).toBe(start.seed);
  });

  it("stamps every seat's stick and picks into the same frames for everyone", () => {
    const h = harness();
    const a = h.phone(), b = h.phone();
    a.say({ t: "create", name: "Ana", hero: "warrior", save, dungeon: "brightvale-9" });
    b.say({ t: "join", code: a.last("room")!.code, name: "Bo", hero: "mage", save });
    b.say({ t: "ready" }); a.say({ t: "start" });
    h.advance(3_000); // the countdown
    a.say({ t: "in", s: 5, p: -1 });
    b.say({ t: "in", s: 9, p: 1 });
    h.advance(100);
    const fa = a.got.filter((m) => m.t === "f"), fb = b.got.filter((m) => m.t === "f");
    expect(fa).toEqual(fb);
    const steps = fa.flatMap((f) => f.s as number[][]);
    expect(steps.length).toBe(3);
    expect(decodeStep(steps[0]!)).toEqual([{ stick: 5, pick: -1 }, { stick: 9, pick: 1 }]);
    expect(decodeStep(steps[1]!)).toEqual([{ stick: 5, pick: -1 }, { stick: 9, pick: -1 }]); // a pick is used once
  });

  it("lets a dropped phone come back to its seat and catch up", () => {
    const h = harness();
    const a = h.phone(), b = h.phone();
    a.say({ t: "create", name: "Ana", hero: "warrior", save, dungeon: "brightvale-9" });
    const code = a.last("room")!.code;
    b.say({ t: "join", code, name: "Bo", hero: "mage", save });
    const token = b.last("room")!.token;
    b.say({ t: "ready" }); a.say({ t: "start" });
    h.advance(3_000);
    b.io.closed();
    h.advance(500);
    const c = h.phone();
    c.say({ t: "join", code, token });
    expect(c.last("start")!.seed).toBe(a.last("start")!.seed);
    const caught = c.last("f")!;
    expect(caught.k).toBe(0);
    expect((caught.s as unknown[]).length).toBe(a.got.filter((m) => m.t === "f").reduce((n, f) => n + (f.s as unknown[]).length, 0));
  });

  it("refuses strangers mid-run, full rooms and bad heroes", () => {
    const h = harness();
    const host = h.phone();
    host.say({ t: "create", name: "Ana", hero: "warrior", save, dungeon: "brightvale-9" });
    const code = host.last("room")!.code;
    const bad = h.phone();
    bad.say({ t: "join", code, name: "X", hero: "dragon", save });
    expect(bad.last("err")!.e).toBe("bad");
    for (let i = 0; i < 4; i++) h.phone().say({ t: "join", code, name: `P${i}`, hero: "rogue", save });
    const sixth = h.phone();
    sixth.say({ t: "join", code, name: "Six", hero: "rogue", save });
    expect(sixth.last("err")!.e).toBe("full");
    const nope = h.phone();
    nope.say({ t: "join", code: "ZZZZZ", name: "N", hero: "rogue", save });
    expect(nope.last("err")!.e).toBe("no-room");
  });

  it("drops rooms nobody is in, and closes a phone that floods it", () => {
    const h = harness();
    const a = h.phone();
    a.say({ t: "create", name: "Ana", hero: "warrior", save });
    expect(h.relay.roomCount).toBe(1);
    a.io.closed();
    h.advance(61_000);
    expect(h.relay.roomCount).toBe(0);
    const f = h.phone();
    for (let i = 0; i < 70; i++) f.say({ t: "in", s: 1 });
    expect(f.closed()).toBe("too many messages");
  });
});

describe("the relay's WebSocket frames", () => {
  it("answers the handshake key as RFC 6455 shows", () => {
    expect(acceptKey("dGhlIHNhbXBsZSBub25jZQ==")).toBe("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
  });
  it("reads masked client frames, split across reads", () => {
    const text = Buffer.from(JSON.stringify({ t: "in", s: 3 }));
    const mask = Buffer.from([1, 2, 3, 4]);
    const body = Buffer.from(text.map((b, i) => b ^ mask[i & 3]!));
    const frame = Buffer.concat([Buffer.from([0x81, 0x80 | text.length]), mask, body]);
    const first = decodeFrames(frame.subarray(0, 5), 1000);
    expect("frames" in first && first.frames.length).toBe(0);
    const all = decodeFrames(frame, 1000);
    expect("frames" in all && all.frames[0]!.payload.toString()).toBe(text.toString());
    expect(decodeFrames(Buffer.from([0x81, 0x05, 1, 2, 3, 4, 5]), 1000)).toEqual({ error: "unmasked frame" });
  });
  it("writes long server frames with a 16-bit length", () => {
    const f = encodeFrame(1, Buffer.alloc(300));
    expect(f[1]).toBe(126);
    expect(f.readUInt16BE(2)).toBe(300);
  });
});

describe("the relay over a real WebSocket", () => {
  it("creates a room through Node's own WebSocket client", async () => {
    const { createServer } = await import("node:http");
    const { acceptWebSocket } = await import("../src/services/ws-lite.js");
    const relay = new CoopRelay();
    const server = createServer((_q, r) => { r.writeHead(404); r.end(); });
    server.on("upgrade", (request, socket, head) => {
      const peer = acceptWebSocket(request, socket, head);
      if (!peer) return;
      const io = relay.connect({ send: (t) => peer.send(t), close: (c, r) => peer.close(c, r) });
      peer.onMessage = io.message; peer.onClose = io.closed;
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const port = (server.address() as { port: number }).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/coop/ws`);
    const answer = await new Promise<Msg>((ok, fail) => {
      ws.onopen = () => ws.send(JSON.stringify({ t: "create", name: "Ana".repeat(1), hero: "priest", save: { pad: "x".repeat(400) } }));
      ws.onmessage = (e) => ok(JSON.parse(String(e.data)) as Msg);
      ws.onerror = () => fail(new Error("socket error"));
    });
    expect(answer.t).toBe("room");
    expect(answer.code).toMatch(/^[A-Z]{5}$/);
    ws.close();
    await new Promise<void>((ok) => server.close(() => ok()));
  });
});

describe("after a run", () => {
  it("brings the party back to its lobby for another dungeon", () => {
    const h = harness();
    const a = h.phone(), b = h.phone();
    a.say({ t: "create", name: "Ana", hero: "warrior", save, dungeon: "brightvale-9" });
    b.say({ t: "join", code: a.last("room")!.code, name: "Bo", hero: "mage", save });
    b.say({ t: "ready" }); a.say({ t: "start" });
    h.advance(3_500);
    a.say({ t: "done" }); b.say({ t: "done" });
    h.advance(70);
    expect(a.last("over")).toBeTruthy();
    const room = b.last("room") as Msg & { phase?: string };
    expect(room.phase).toBe("lobby");
    b.say({ t: "ready" }); a.say({ t: "start" });
    expect(b.got.filter((m) => m.t === "start")).toHaveLength(2);
  });
});
