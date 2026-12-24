import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
const root = process.argv[2], files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(root);
const texts = [];
for (const f of files) {
  const rel = relative(root, f);
  if (/\.(js|html|css|json)$/.test(f)) {
    const s = readFileSync(f, "utf8"), n = s.split("/tpbase").length - 1;
    let t = s.replaceAll("/tpbase/", "./").replaceAll("/tpbase", ".");
    if (rel === "index.html") t = t.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">');
    writeFileSync(f, t); texts.push([rel, t]);
    console.log(`REWROTE ${rel} ${n} ${t.length}`);
    for (const m of t.matchAll(/.{60}["'`]\/(?:_expo|assets)\/.{60}/g)) console.log("ABSOLUTE " + m[0]);
    for (const m of t.matchAll(/.{80}locateFile.{160}/g)) console.log("LOCATE " + m[0]);
  } else console.log(`ASSET ${createHash("md5").update(readFileSync(f)).digest("hex")} ${statSync(f).size} ${rel}`);
}
for (const [rel, t] of texts) {
  const b = gzipSync(t, { level: 9 }).toString("base64");
  console.log(`TEXT-BEGIN ${rel}`);
  for (let i = 0; i < b.length; i += 16000) console.log("T " + b.slice(i, i + 16000));
  console.log("TEXT-END");
}
