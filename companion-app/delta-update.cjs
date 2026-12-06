// Delta download of the companion installer: fetch only the parts that differ from the installer kept from the running
// version (update-rollback.cjs), take the rest from that file, and check the whole result against the release's size and
// SHA-256 (the signed values). Anything unexpected falls back to the ordinary full download.
//
// Parts are content-defined chunks, listed by the release in /downloads/<installer>.chunks.json
// (scripts/installer-chunks.mjs). The list is not signed and need not be: a wrong list can only make the final check fail.
//
// DELTA_DOWNLOADS is the switch: off until after the 9 December raid night.
"use strict";
const { createHash } = require("node:crypto");

const DELTA_DOWNLOADS = false;
const FORMAT = 1;
const AVERAGE_BITS = 16; // 64 KB on average
const MIN_CHUNK = 1 << (AVERAGE_BITS - 2);
const MAX_CHUNK = 1 << (AVERAGE_BITS + 2);
const MASK = (((1 << AVERAGE_BITS) - 1) << (32 - AVERAGE_BITS)) >>> 0;
const MAX_LIST_BYTES = 2 * 1024 * 1024;
const MAX_RANGES = 400;
// Above this share of changed bytes one full download is simpler than many ranges.
const MAX_CHANGED_SHARE = 0.6;
const SLICE = 512 * 1024; // about 20 ms of hashing between yields

// The rolling hash's table: fixed, because the release and every companion must cut the same bytes the same way.
const GEAR = new Uint32Array(256);
for (let value = 0; value < 256; value++) GEAR[value] = createHash("sha256").update(`gear${value}`).digest().readUInt32LE(0);

const listName = (installerName) => `${installerName}.chunks.json`;
const sha = (data) => createHash("sha256").update(data).digest("hex");

/** The chunks of `file`: [{ sha256, offset, size }]. Yields between slices, so the window stays live. */
async function chunkFile(file, { fs = require("node:fs") } = {}) {
  const handle = await fs.promises.open(file, "r");
  const chunks = [];
  try {
    const slice = Buffer.alloc(SLICE);
    const pending = Buffer.alloc(MAX_CHUNK);
    let held = 0, rolling = 0, offset = 0;
    const cut = () => {
      chunks.push({ sha256: sha(pending.subarray(0, held)), offset, size: held });
      offset += held; held = 0; rolling = 0;
    };
    for (;;) {
      const { bytesRead } = await handle.read(slice, 0, SLICE, null);
      if (!bytesRead) break;
      for (let index = 0; index < bytesRead; index++) {
        const byte = slice[index];
        pending[held++] = byte;
        rolling = ((rolling << 1) + GEAR[byte]) >>> 0;
        if ((held >= MIN_CHUNK && (rolling & MASK) === 0) || held === MAX_CHUNK) cut();
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    if (held) cut();
  } finally { await handle.close(); }
  return chunks;
}

/** The list a release publishes for its installer. */
async function chunkList(file, { fs = require("node:fs") } = {}) {
  const chunks = await chunkFile(file, { fs });
  const hash = createHash("sha256");
  for await (const part of fs.createReadStream(file)) hash.update(part);
  return { format: FORMAT, size: chunks.reduce((sum, chunk) => sum + chunk.size, 0), sha256: hash.digest("hex"), chunks: chunks.map((chunk) => [chunk.sha256, chunk.size]) };
}

/** The published list as chunks with offsets, or null when it does not describe exactly this installer. */
function readList(list, installer) {
  if (list?.format !== FORMAT || list.sha256 !== installer.sha256 || !Array.isArray(list.chunks)) return null;
  if (installer.size && list.size !== installer.size) return null;
  const chunks = [];
  let offset = 0;
  for (const entry of list.chunks) {
    const [digest, size] = Array.isArray(entry) ? entry : [];
    if (!/^[0-9a-f]{64}$/.test(String(digest)) || !Number.isInteger(size) || size < 1 || size > MAX_CHUNK) return null;
    chunks.push({ sha256: digest, offset, size });
    offset += size;
  }
  return offset === list.size && chunks.length ? chunks : null;
}

/** Which chunks come from the old file, and the byte ranges (adjacent ones joined) to download. */
function plan(chunks, previous) {
  const have = new Map(previous.map((chunk) => [chunk.sha256, chunk]));
  const ranges = [];
  let changed = 0;
  const steps = chunks.map((chunk) => {
    const old = have.get(chunk.sha256);
    if (old && old.size === chunk.size) return { chunk, from: old.offset };
    changed += chunk.size;
    const last = ranges[ranges.length - 1];
    if (last && last.end === chunk.offset) { last.end += chunk.size; last.chunks.push(chunk); }
    else ranges.push({ start: chunk.offset, end: chunk.offset + chunk.size, chunks: [chunk] });
    return { chunk, from: null };
  });
  return { steps, ranges, changed };
}

async function fetchList(url, fetchImpl) {
  const response = await fetchImpl(url, { headers: { "user-agent": "Guilded-Companion" }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`no chunk list (HTTP ${response.status})`);
  const declared = Number(response.headers?.get?.("content-length") ?? 0);
  if (declared > MAX_LIST_BYTES) throw new Error("the chunk list is too large");
  const text = await response.text();
  if (text.length > MAX_LIST_BYTES) throw new Error("the chunk list is too large");
  return JSON.parse(text);
}

async function fetchRange(url, range, fetchImpl) {
  const response = await fetchImpl(url, {
    headers: { "user-agent": "Guilded-Companion", range: `bytes=${range.start}-${range.end - 1}` },
    signal: AbortSignal.timeout(5 * 60_000)
  });
  // 200 would be the whole file: not worth reading, and the server does not do ranges.
  if (response.status !== 206) { await response.body?.cancel?.().catch?.(() => {}); throw new Error(`the server did not send a part (HTTP ${response.status})`); }
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length !== range.end - range.start) throw new Error("a part had the wrong length");
  for (const chunk of range.chunks) {
    const at = chunk.offset - range.start;
    if (sha(data.subarray(at, at + chunk.size)) !== chunk.sha256) throw new Error("a part did not match the chunk list");
  }
  return data;
}

/**
 * Builds `target` from `previous` (the kept installer) plus downloaded parts of `url`.
 * Resolves to { target, downloaded, size }; throws when a full download should be used instead.
 */
async function deltaDownload({ installer, previous, url, listUrl, target, fetchImpl = globalThis.fetch, fs = require("node:fs"), onProgress = () => {} }) {
  const chunks = readList(await fetchList(listUrl, fetchImpl), installer);
  if (!chunks) throw new Error("the chunk list does not describe this installer");
  const size = chunks[chunks.length - 1].offset + chunks[chunks.length - 1].size;
  const { steps, ranges, changed } = plan(chunks, await chunkFile(previous, { fs }));
  if (changed > size * MAX_CHANGED_SHARE) throw new Error(`too much changed (${Math.round((100 * changed) / size)}%)`);
  if (ranges.length > MAX_RANGES) throw new Error(`too many parts (${ranges.length})`);
  const partial = `${target}.part`;
  const source = await fs.promises.open(previous, "r");
  let output = null;
  try {
    output = await fs.promises.open(partial, "w");
    const hash = createHash("sha256");
    let next = 0, data = null, fetched = 0, written = 0;
    for (const { chunk, from } of steps) {
      let bytes;
      if (from === null) {
        const range = ranges[next];
        if (chunk.offset === range.start) data = await fetchRange(url, range, fetchImpl);
        const at = chunk.offset - range.start;
        bytes = data.subarray(at, at + chunk.size);
        fetched += chunk.size;
        if (chunk.offset + chunk.size === range.end) next++;
      } else {
        bytes = Buffer.alloc(chunk.size);
        const { bytesRead } = await source.read(bytes, 0, chunk.size, from);
        if (bytesRead !== chunk.size) throw new Error("the kept installer changed while it was read");
      }
      hash.update(bytes);
      await output.write(bytes);
      written += bytes.length;
      onProgress(written / size);
    }
    await output.close();
    output = null;
    // The same check a full download passes: this is what keeps the signature meaningful.
    if (hash.digest("hex") !== installer.sha256) throw new Error("the rebuilt installer did not match the release checksum");
    fs.renameSync(partial, target);
    return { target, downloaded: fetched, size };
  } catch (error) {
    await output?.close().catch(() => {});
    fs.rmSync(partial, { force: true });
    throw error;
  } finally { await source.close(); }
}

module.exports = { DELTA_DOWNLOADS, AVERAGE_BITS, MAX_CHANGED_SHARE, listName, chunkFile, chunkList, readList, plan, deltaDownload };
