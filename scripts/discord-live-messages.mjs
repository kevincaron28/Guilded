// READ-ONLY. Lists every server the bot is in, each text channel's topic, its pinned messages
// and the bot's own messages among the last 25, plus pinned forum threads' starter posts.
// Uses Discord's REST API only (no gateway login, so it never starts a second bot).
// Run on the bot server: sudo -u guilded node dump-live-messages.mjs > ~/live-messages.json
import { readFileSync } from "node:fs";
const env = readFileSync(process.env.ENV_FILE || "/opt/guilded/.env.local", "utf8");
const token = /^DISCORD_TOKEN=["']?([^"'\r\n]+)/m.exec(env)?.[1];
if (!token) { console.error("no DISCORD_TOKEN"); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(path) {
  for (let i = 0; i < 6; i++) {
    const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bot ${token}` } });
    if (res.status === 429) { const b = await res.json(); await sleep((b.retry_after ?? 1) * 1000 + 100); continue; }
    if (!res.ok) return { error: res.status };
    await sleep(120);
    return res.json();
  }
  return { error: 429 };
}
const slim = (m) => ({ id: m.id, author: m.author?.username, bot: !!m.author?.bot, pinned: m.pinned, at: m.timestamp, edited: m.edited_timestamp,
  content: m.content, embeds: (m.embeds || []).map((e) => ({ title: e.title, description: e.description, fields: e.fields, footer: e.footer?.text })),
  components: JSON.stringify(m.components || []).match(/"(label|content)":"[^"]*"/g) || [] });
const me = await get("/users/@me");
const out = { bot: me.username, botId: me.id, at: new Date().toISOString(), guilds: [] };
for (const g of await get("/users/@me/guilds")) {
  const channels = await get(`/guilds/${g.id}/channels`);
  if (channels.error) continue;
  const cats = Object.fromEntries(channels.filter((c) => c.type === 4).map((c) => [c.id, c.name]));
  const guild = { id: g.id, name: g.name, channels: [] };
  const active = await get(`/guilds/${g.id}/threads/active`);
  for (const c of channels.sort((a, b) => a.position - b.position)) {
    if (![0, 5, 15].includes(c.type)) continue;
    const ch = { id: c.id, name: c.name, category: cats[c.parent_id] ?? null, type: c.type, topic: c.topic ?? null };
    if (c.type === 15) {
      ch.pinnedPosts = [];
      for (const t of (active.threads || []).filter((t) => t.parent_id === c.id && (t.flags & 2))) {
        const m = await get(`/channels/${t.id}/messages/${t.id}`);
        if (!m.error) ch.pinnedPosts.push({ thread: t.name, ...slim(m) });
      }
    } else {
      const pins = await get(`/channels/${c.id}/pins`);
      ch.pins = pins.error ? { error: pins.error } : pins.map(slim);
      const recent = await get(`/channels/${c.id}/messages?limit=25`);
      ch.recentBot = recent.error ? { error: recent.error } : recent.filter((m) => m.author?.id === me.id && !m.pinned && (m.components?.length || m.embeds?.length)).map(slim);
    }
    guild.channels.push(ch);
  }
  out.guilds.push(guild);
}
process.stdout.write(JSON.stringify(out, null, 1));
