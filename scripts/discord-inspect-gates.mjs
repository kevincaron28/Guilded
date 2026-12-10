// READ-ONLY. For one server: roles, the bot's buttons in a channel (with custom ids), and every
// channel's permission overwrites (by role name), to see what gates a game's channels.
// Run on the bot server: sudo -u guilded node discord-inspect-gates.mjs <guildId> <channelName>
import { readFileSync } from "node:fs";
const [guildId, channelName] = process.argv.slice(2);
const env = readFileSync(process.env.ENV_FILE || "/opt/guilded/.env.local", "utf8");
const token = /^DISCORD_TOKEN=["']?([^"'\r\n]+)/m.exec(env)?.[1];
const get = async (p) => { for (;;) { const r = await fetch(`https://discord.com/api/v10${p}`, { headers: { Authorization: `Bot ${token}` } }); if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; } return r.json(); } };
const roles = await get(`/guilds/${guildId}/roles`);
const roleName = Object.fromEntries(roles.map((r) => [r.id, r.name]));
console.log("ROLES:", roles.map((r) => `${r.name}=${r.id}`).join(" | "));
const channels = await get(`/guilds/${guildId}/channels`);
const VIEW = 1n << 10n, SEND = 1n << 11n;
const bits = (v) => [(BigInt(v) & VIEW) ? "view" : "", (BigInt(v) & SEND) ? "send" : ""].filter(Boolean).join("+") || "-";
const cat = Object.fromEntries(channels.filter((c) => c.type === 4).map((c) => [c.id, c.name]));
for (const c of channels.sort((a, b) => a.position - b.position)) {
  const ow = (c.permission_overwrites || []).map((o) => `${o.type === 0 ? (roleName[o.id] ?? o.id) : "user:" + o.id} allow:${bits(o.allow)} deny:${bits(o.deny)}`).join("; ");
  console.log(`${c.type === 4 ? "CATEGORY" : "  #"} ${c.name}${c.parent_id ? ` [${cat[c.parent_id]}]` : ""}: ${ow}`);
}
const target = channels.find((c) => c.name === channelName);
if (target) {
  const msgs = await get(`/channels/${target.id}/messages?limit=30`);
  for (const m of msgs) {
    const ids = JSON.stringify(m.components || []).match(/"(custom_id|label)":"[^"]*"/g) || [];
    if (ids.length || m.author?.bot) console.log(`MSG ${m.id} by ${m.author?.username}: ${(m.content || m.embeds?.[0]?.description || "").slice(0, 160).replace(/\n/g, " / ")} :: ${ids.join(" ")}`);
  }
}
