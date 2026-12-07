// A small WebSocket server side (RFC 6455) for Trash Pull's co-op relay (services/coop-relay.ts): text frames only, no
// extensions, masked client frames, ping/pong and close. Kept in-house because the relay needs only this much and the
// `ws` package is not one of the bot's own dependencies.
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export interface WsPeer {
  /** Send one text message (ignored once closed). */
  send(text: string): void;
  close(code?: number, reason?: string): void;
  readonly open: boolean;
  onMessage: (text: string) => void;
  onClose: () => void;
}

export const acceptKey = (key: string): string => createHash("sha1").update(key + GUID).digest("base64");

/** One server frame: FIN set, unmasked. */
export function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length;
  const head = n < 126 ? Buffer.alloc(2) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) { head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, payload]);
}

export interface Frame { fin: boolean; opcode: number; payload: Buffer }

/**
 * Reads frames from a growing buffer. Returns the frames found and the bytes left over, or an error string for a frame the
 * server refuses (unmasked, too large, reserved bits).
 */
export function decodeFrames(buf: Buffer, maxPayload: number): { frames: Frame[]; rest: Buffer } | { error: string } {
  const frames: Frame[] = [];
  let at = 0;
  while (buf.length - at >= 2) {
    const b0 = buf[at]!, b1 = buf[at + 1]!;
    if (b0 & 0x70) return { error: "reserved bits" };
    if (!(b1 & 0x80)) return { error: "unmasked frame" };
    let len = b1 & 0x7f, off = at + 2;
    if (len === 126) { if (buf.length - off < 2) break; len = buf.readUInt16BE(off); off += 2; }
    else if (len === 127) {
      if (buf.length - off < 8) break;
      const big = buf.readBigUInt64BE(off);
      if (big > BigInt(maxPayload)) return { error: "too large" };
      len = Number(big); off += 8;
    }
    if (len > maxPayload) return { error: "too large" };
    if (buf.length - off < 4 + len) break;
    const mask = buf.subarray(off, off + 4);
    off += 4;
    const payload = Buffer.from(buf.subarray(off, off + len));
    for (let i = 0; i < len; i++) payload[i]! ^= mask[i & 3]!;
    frames.push({ fin: !!(b0 & 0x80), opcode: b0 & 0x0f, payload });
    at = off + len;
  }
  return { frames, rest: buf.subarray(at) };
}

/**
 * Completes the upgrade handshake on `socket` and returns the peer, or answers 400 and returns null. Messages over
 * `maxMessage` bytes close the connection (1009).
 */
export function acceptWebSocket(request: IncomingMessage, socket: Duplex, head: Buffer, maxMessage = 16_384): WsPeer | null {
  const key = request.headers["sec-websocket-key"];
  const upgrade = String(request.headers.upgrade ?? "").toLowerCase();
  if (request.method !== "GET" || upgrade !== "websocket" || typeof key !== "string" || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
    socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    return null;
  }
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  let open = true, buffered: Buffer = Buffer.alloc(0), parts: Buffer[] = [], partSize = 0;
  const peer: WsPeer = {
    get open() { return open; },
    send(text) { if (open) socket.write(encodeFrame(0x1, Buffer.from(text, "utf8"))); },
    close(code = 1000, reason = "") {
      if (!open) return;
      open = false;
      const body = Buffer.alloc(2 + Buffer.byteLength(reason));
      body.writeUInt16BE(code, 0); body.write(reason, 2);
      socket.end(encodeFrame(0x8, body));
      peer.onClose();
    },
    onMessage: () => {},
    onClose: () => {}
  };
  const lost = () => { if (open) { open = false; peer.onClose(); } };
  const take = (chunk: Buffer) => {
    buffered = buffered.length ? Buffer.concat([buffered, chunk]) : chunk;
    const read = decodeFrames(buffered, maxMessage);
    if ("error" in read) { peer.close(read.error === "too large" ? 1009 : 1002, read.error); return; }
    buffered = read.rest;
    for (const f of read.frames) {
      if (!open) return;
      if (f.opcode === 0x8) { peer.close(); return; }
      if (f.opcode === 0x9) { socket.write(encodeFrame(0xa, f.payload)); continue; }
      if (f.opcode === 0xa) continue;
      if (f.opcode === 0x2) { peer.close(1003, "text only"); return; }
      if (f.opcode === 0x1 || f.opcode === 0x0) {
        parts.push(f.payload); partSize += f.payload.length;
        if (partSize > maxMessage) { peer.close(1009, "too large"); return; }
        if (f.fin) { const text = Buffer.concat(parts).toString("utf8"); parts = []; partSize = 0; peer.onMessage(text); }
      }
    }
  };
  socket.on("data", (chunk: Buffer) => { try { take(chunk); } catch { lost(); socket.destroy(); } });
  socket.on("close", lost);
  socket.on("error", lost);
  if (head.length) { const early = Buffer.from(head); setImmediate(() => take(early)); }
  return peer;
}
