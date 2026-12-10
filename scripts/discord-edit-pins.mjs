// Edits the bot's own old pinned posts and channel topics in place, from a plan file.
// Dry run by default (prints before/after); --apply sends the edits. REST only (no gateway login,
// so it never starts a second bot). Edits never ping: allowed_mentions is empty.
// Plan: { guilds: { "<name>": "<guildId>" }, messages: [{ guild, channel, id, expect, set: { content?, description? (null removes), title?, footer?, fields? } }],
//         topics: [{ guild, channel, topic }] }  channel = channel name. `expect` must appear in the current text, or the edit is skipped.
// Run on the bot server: sudo -u guilded node discord-edit-pins.mjs plan.json [--apply]
import { readFileSync } from "node:fs";
const [planPath, flag] = process.argv.slice(2);
const apply = flag === "--apply";
const plan = JSON.parse(readFileSync(planPath, "utf8"));
const env = readFileSync(process.env.ENV_FILE || "/opt/guilded/.env.local", "utf8");
const token = /^DISCORD_TOKEN=["']?([^"'\r\n]+)/m.exec(env)?.[1];
if (!token) { console.error("no DISCORD_TOKEN"); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
  for (let i = 0; i < 6; i++) {
    const res = await fetch(`https://discord.com/api/v10${path}`, { method, headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 429) { const b = await res.json(); await sleep((b.retry_after ?? 1) * 1000 + 200); continue; }
    const json = await res.json().catch(() => ({}));
    await sleep(300);
    return res.ok ? json : { error: res.status, detail: json };
  }
  return { error: 429 };
}
const me = await call("GET", "/users/@me");
const channelCache = {};
async function channelId(guild, name) {
  const gid = plan.guilds[guild];
  channelCache[gid] ??= await call("GET", `/guilds/${gid}/channels`);
  const found = channelCache[gid].find?.((c) => c.name === name);
  if (!found) throw new Error(`no channel ${name} in ${guild}`);
  return found;
}
let done = 0, skipped = 0;
for (const edit of plan.messages ?? []) {
  const label = `${edit.guild} #${edit.channel} ${edit.id}`;
  try {
    const channel = await channelId(edit.guild, edit.channel);
    const message = await call("GET", `/channels/${channel.id}/messages/${edit.id}`);
    if (message.error) { console.log(`SKIP ${label}: fetch ${message.error}`); skipped++; continue; }
    if (message.author?.id !== me.id) { console.log(`SKIP ${label}: not the bot's message`); skipped++; continue; }
    const embed = message.embeds?.[0];
    const fieldText = (e) => (e?.fields ?? []).map((f) => `${f.name}: ${f.value}`).join("\n");
    const now = [message.content, embed?.title, embed?.description, fieldText(embed), embed?.footer?.text].filter(Boolean).join("\n");
    if (edit.expect && !now.includes(edit.expect)) { console.log(`SKIP ${label}: expected text not found (already edited?)`); skipped++; continue; }
    const body = { allowed_mentions: { parse: [] } };
    if (edit.set.content !== undefined) body.content = edit.set.content;
    if (["description", "title", "footer", "fields"].some((k) => edit.set[k] !== undefined)) {
      if (!embed) { console.log(`SKIP ${label}: no embed`); skipped++; continue; }
      const next = { ...embed };
      for (const k of ["type", "video", "provider"]) delete next[k];
      if (edit.set.description === null) delete next.description;
      else if (edit.set.description !== undefined) next.description = edit.set.description;
      if (edit.set.fields !== undefined) next.fields = edit.set.fields;
      if (edit.set.title !== undefined) next.title = edit.set.title;
      if (edit.set.footer !== undefined) next.footer = { ...(embed.footer ?? {}), text: edit.set.footer };
      if (next.footer) { delete next.footer.proxy_icon_url; }
      if (next.image) next.image = { url: next.image.url };
      if (next.thumbnail) next.thumbnail = { url: next.thumbnail.url };
      body.embeds = [next, ...message.embeds.slice(1).map((e) => { const c = { ...e }; delete c.type; return c; })];
    }
    console.log(`\n=== ${label}\n--- before\n${now}\n--- after\n${[body.content ?? message.content, body.embeds?.[0]?.title, body.embeds?.[0]?.description, fieldText(body.embeds?.[0]), body.embeds?.[0]?.footer?.text].filter(Boolean).join("\n")}`);
    if (apply) { const r = await call("PATCH", `/channels/${channel.id}/messages/${edit.id}`, body); console.log(r.error ? `FAILED ${r.error} ${JSON.stringify(r.detail)}` : "EDITED"); if (!r.error) done++; }
  } catch (e) { console.log(`SKIP ${label}: ${e.message}`); skipped++; }
}
for (const t of plan.topics ?? []) {
  try {
    const channel = await channelId(t.guild, t.channel);
    console.log(`\n=== topic ${t.guild} #${t.channel}\n--- before\n${channel.topic ?? "(none)"}\n--- after\n${t.topic}`);
    if (apply) { const r = await call("PATCH", `/channels/${channel.id}`, { topic: t.topic }); console.log(r.error ? `FAILED ${r.error}` : "EDITED"); if (!r.error) done++; }
  } catch (e) { console.log(`SKIP topic ${t.channel}: ${e.message}`); skipped++; }
}
console.log(`\n${apply ? "Edited" : "Would edit"}: ${apply ? done : (plan.messages?.length ?? 0) + (plan.topics?.length ?? 0) - skipped} · skipped ${skipped}`);
