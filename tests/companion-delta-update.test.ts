import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Delta download of the companion installer (companion-app/delta-update.cjs): off by default, checked against the same
// size and SHA-256 as a full download, and any problem falls back to the full download.
const require = createRequire(import.meta.url);
const delta = require("../companion-app/delta-update.cjs");
const updates = require("../companion-app/update-check.cjs");

const dir = mkdtempSync(join(tmpdir(), "guilded-delta-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");

// An "old" installer of 4 MB and a "new" one that keeps most of it: 100 KB replaced in the middle, 200 KB added at the end.
// 16 Dec 2026: the bytes are seeded, not random. With random bytes the content-defined chunk cuts land differently each
// run, and about 1 run in 130 cut chunks large enough around the change to break the 20% bound (930,149 of 4,394,304
// bytes in run 49788093939). Seeded, the cuts are the same every run (16% changed, 2 ranges).
const seeded = (size: number, seed: string) => {
  const out = Buffer.alloc(size);
  for (let at = 0, n = 0; at < size; n++) at += createHash("sha256").update(`${seed}:${n}`).digest().copy(out, at);
  return out;
};
const old = seeded(4 * 1024 * 1024, "guilded-delta-old");
const fresh = Buffer.concat([old.subarray(0, 1_500_000), seeded(100_000, "guilded-delta-mid"), old.subarray(1_600_000), seeded(200_000, "guilded-delta-end")]);
const oldFile = join(dir, "old.exe");
writeFileSync(oldFile, old);
const NAME = "Guilded.Companion.Setup.9.9.9.exe";
const SITE = "https://guilded.kcaron.top/downloads/";
const installer = { name: NAME, url: `${SITE}${NAME}`, size: fresh.length, sha256: sha(fresh) };

function server(options: { ranges?: boolean; list?: unknown; body?: Buffer } = {}) {
  const body = options.body ?? fresh;
  const log: string[] = [];
  const fetchImpl = async (url: string, init: { headers?: Record<string, string> } = {}) => {
    const range = init.headers?.["range"];
    log.push(range ? `${String(url).split("/").pop()} ${range}` : String(url).split("/").pop()!);
    if (String(url).endsWith(".chunks.json")) {
      const text = JSON.stringify(options.list ?? (await delta.chunkList(freshFile)));
      return { ok: true, status: 200, headers: { get: (name: string) => (name === "content-length" ? String(text.length) : null) }, text: async () => text };
    }
    if (range && options.ranges !== false) {
      const [start, end] = /bytes=(\d+)-(\d+)/.exec(range)!.slice(1).map(Number) as [number, number];
      const part = body.subarray(start, end + 1);
      return { ok: true, status: 206, headers: { get: () => null }, arrayBuffer: async () => part };
    }
    return { ok: true, status: 200, headers: { get: (name: string) => (name === "content-length" ? String(body.length) : null) }, body: (async function* () { yield body; })(), arrayBuffer: async () => body };
  };
  return { fetchImpl, log };
}
const freshFile = join(dir, "fresh.exe");
writeFileSync(freshFile, fresh);

describe("delta download", () => {
  it("is switched off", () => {
    expect(delta.DELTA_DOWNLOADS).toBe(false);
  });

  it("cuts the same chunks from the same bytes, and joins adjacent changed ones into ranges", async () => {
    const a = await delta.chunkFile(oldFile), b = await delta.chunkFile(oldFile);
    expect(a).toEqual(b);
    expect(a.reduce((sum: number, chunk: { size: number }) => sum + chunk.size, 0)).toBe(old.length);
    const list = await delta.chunkList(freshFile);
    const { changed, ranges } = delta.plan(delta.readList(list, installer), a);
    expect(changed).toBeLessThan(fresh.length * 0.2);
    expect(ranges.length).toBeLessThanOrEqual(2);
  });

  it("downloads only what changed and rebuilds the exact installer", async () => {
    const { fetchImpl, log } = server();
    const target = join(dir, "out1.exe");
    const result = await delta.deltaDownload({ installer, previous: oldFile, url: `${SITE}${NAME}`, listUrl: `${SITE}${NAME}.chunks.json`, target, fetchImpl });
    expect(sha(readFileSync(target))).toBe(installer.sha256);
    expect(result.downloaded).toBeLessThan(fresh.length * 0.2);
    expect(log.filter((line) => line.includes("range") || line.includes("bytes="))).not.toHaveLength(0);
    expect(existsSync(`${target}.part`)).toBe(false);
  });

  it("refuses a list for another installer, a server without ranges, and a wrong part", async () => {
    const base = { installer, previous: oldFile, url: `${SITE}${NAME}`, listUrl: `${SITE}${NAME}.chunks.json` };
    const list = await delta.chunkList(freshFile);
    const target = join(dir, "out2.exe");
    await expect(delta.deltaDownload({ ...base, target, fetchImpl: server({ list: { ...list, sha256: "0".repeat(64) } }).fetchImpl })).rejects.toThrow(/does not describe/);
    await expect(delta.deltaDownload({ ...base, target, fetchImpl: server({ ranges: false }).fetchImpl })).rejects.toThrow(/did not send a part/);
    const forged = Buffer.from(fresh); forged[1_550_000] = (forged[1_550_000] ?? 0) ^ 1;
    await expect(delta.deltaDownload({ ...base, target, fetchImpl: server({ body: forged }).fetchImpl })).rejects.toThrow(/chunk list/);
    expect(existsSync(target)).toBe(false);
    expect(existsSync(`${target}.part`)).toBe(false);
  });

  it("gives up when too much changed", async () => {
    const other = seeded(2 * 1024 * 1024, "guilded-delta-other");
    const otherFile = join(dir, "other.exe");
    writeFileSync(otherFile, other);
    await expect(delta.deltaDownload({ installer, previous: otherFile, url: `${SITE}${NAME}`, listUrl: `${SITE}${NAME}.chunks.json`, target: join(dir, "out3.exe"), fetchImpl: server().fetchImpl })).rejects.toThrow(/too much changed/);
  });
});

describe("downloadInstaller with a kept installer", () => {
  it("uses the delta when it is on, and the whole file when it is off or fails", async () => {
    const reports: string[] = [];
    const on = server();
    const a = join(dir, "a.exe");
    await updates.downloadInstaller(installer, a, { fetchImpl: on.fetchImpl, previous: oldFile, delta: true, report: (text: string) => reports.push(text) });
    expect(sha(readFileSync(a))).toBe(installer.sha256);
    expect(reports[0]).toContain("delta download:");

    const off = server();
    await updates.downloadInstaller(installer, join(dir, "b.exe"), { fetchImpl: off.fetchImpl, previous: oldFile });
    expect(off.log).toEqual([NAME]);

    const failing = server({ ranges: false });
    const c = join(dir, "c.exe");
    await updates.downloadInstaller(installer, c, { fetchImpl: failing.fetchImpl, previous: oldFile, delta: true, report: (text: string) => reports.push(text) });
    expect(sha(readFileSync(c))).toBe(installer.sha256);
    expect(reports.at(-1)).toContain("delta download not used");
  });

  it("still refuses a wrong installer: the checksum is the signed one", async () => {
    const wrong = { ...installer, sha256: "1".repeat(64) };
    await expect(updates.downloadInstaller(wrong, join(dir, "d.exe"), { fetchImpl: server().fetchImpl, previous: oldFile, delta: true })).rejects.toThrow();
    expect(existsSync(join(dir, "d.exe"))).toBe(false);
  });
});
