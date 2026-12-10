// Read-only: why item levels and the character picture are missing (10 Dec). Prints statuses and public fields only.
import { readFileSync } from "node:fs";
const f = Object.fromEntries(readFileSync(process.argv[2], "utf8").split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
const tr = await fetch("https://oauth.battle.net/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${f.BATTLENET_CLIENT_ID}:${f.BATTLENET_CLIENT_SECRET}`).toString("base64")}` }, body: "grant_type=client_credentials" });
const token = (await tr.json()).access_token;
const get = async (p, ns) => { const r = await fetch(`https://us.api.blizzard.com${p}${p.includes("?") ? "&" : "?"}namespace=${ns}&locale=en_US`, { headers: { authorization: `Bearer ${token}` } }); let b = null; try { b = await r.json(); } catch { /* not json */ } return { s: r.status, b }; };
for (const id of [6461, 15450, 154]) for (const ns of ["static-forever-us", "static-classic1x-us", "static-classic-us"]) {
  const { s, b } = await get(`/data/wow/item/${id}`, ns);
  console.log("item", id, ns, s, s === 200 ? JSON.stringify({ level: b.level, req: b.required_level, prev: b.preview_item?.level }) : "");
}
const slug = encodeURIComponent("weskilé-leptitbum");
for (const path of [`/profile/wow/character//${slug}/character-media`, `/profile/wow/character/${slug}/character-media`]) {
  const { s, b } = await get(path, "profile-forever-us");
  console.log("media", path.includes("//") ? "empty-realm" : "no-realm", s, s === 200 ? JSON.stringify(b.assets) : "");
}
for (const kind of ["main-raw.png", "avatar.jpg", "inset.jpg", "main.jpg"]) {
  const url = `https://render.worldofwarcraft.com/forever-us/character/${102718762 % 256}/102718762-${kind}`;
  const r = await fetch(url); console.log("render", kind, r.status, r.headers.get("content-type"));
}
