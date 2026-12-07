// GoldCandle recaps in a server's own channel (7 December 2026, owner: "i also want this bot and channel included in the
// guilded setup as optional"). GoldCandle's collector writes a daily, weekly and monthly recap per auction house
// (kevincaron28/Trading-Wow collector/recaps.ts): recap/<house>/list.json lists them newest first, recap/<house>/<kind>-<key>.json
// holds one. A server that picked a channel in /setup's GoldCandle screen gets each new recap of its house there once,
// as a short embed with the GoldCandle name and icon. Read only, public files, no key; nothing is posted until an officer
// picks the channel. Recaps exist for the US houses only (GoldCandle builds no EU/KR/TW recaps yet). The owner's own server keeps its webhook post (Trading-Wow recap-post.yml) as well.
import type { PrismaClient } from "../generated/prisma/client.js";
import { GOLDCANDLE_APP, GOLDCANDLE_PLAY, REGIONS, houseLabel, type GoldCandleData, type Region } from "./goldcandle-prices.js";

export type RecapKind = "daily" | "weekly" | "monthly";
export const RECAP_KINDS: readonly RecapKind[] = ["daily", "weekly", "monthly"];
/** A recap older than this (hours after its end) is never posted: after an outage the channel gets no burst of old recaps. */
export const FRESH_HOURS: Record<RecapKind, number> = { daily: 12, weekly: 24, monthly: 48 };
export const GOLDCANDLE_ICON = "https://raw.githubusercontent.com/kevincaron28/Trading-Wow/main/public/icon-512.png";
const COLORS = { up: 0x3fb950, down: 0xf85149, flat: 0xd4a72c };

export interface RecapList { daily: [string, number, number][]; weekly: [string, number, number][]; monthly: [string, number, number][] }
type Move = [number, number, number, number, number];
export interface Recap {
  house: number; start: number; end: number; kind: RecapKind; key: string;
  indexes: [string, number, number, number][] | null;
  risers: Move[] | null;
  fallers: Move[] | null;
  raid?: { soldPerDay: number; change: number | null } | null;
  volume?: { perDay: number; change: number | null } | null;
}

const prefix = (region: Region) => (region === "us" ? "" : `${region}/`);
export const recapListPath = (region: Region, house: number) => `${prefix(region)}recap/${house}/list.json`;
export const recapPath = (region: Region, house: number, kind: RecapKind, key: string) => `${prefix(region)}recap/${house}/${kind}-${key}.json`;

/** The newest recap of each kind that is fresh and not posted yet. */
export function dueRecaps(list: Partial<RecapList> | null | undefined, posted: Partial<Record<RecapKind, string>>, nowS: number): { kind: RecapKind; key: string }[] {
  const out: { kind: RecapKind; key: string }[] = [];
  for (const kind of RECAP_KINDS) {
    const newest = Array.isArray(list?.[kind]) ? list![kind]![0] : undefined;
    if (!Array.isArray(newest) || typeof newest[0] !== "string" || typeof newest[2] !== "number") continue;
    const [key, , end] = newest;
    if (posted[kind] === key || nowS < end || nowS - end > FRESH_HOURS[kind] * 3_600) continue;
    out.push({ kind, key });
  }
  return out;
}

const TEXT = {
  en: {
    daily: "Daily recap", weekly: "Weekly recap", monthly: "Monthly recap", index: "GoldCandle 100", sector: "Biggest sector move",
    raid: "Raid consumables", volume: "Gold traded", perDay: "/day", risers: "Biggest risers", fallers: "Biggest fallers",
    open: "Open GoldCandle", android: "Android app", alerts: "Prices and alerts here: `/craft market`",
    footer: "GoldCandle · WoW Forever auction house prices · not financial advice",
  },
  fr: {
    daily: "Récap du jour", weekly: "Récap de la semaine", monthly: "Récap du mois", index: "GoldCandle 100", sector: "Secteur le plus actif",
    raid: "Consommables de raid", volume: "Or échangé", perDay: "/j", risers: "Plus fortes hausses", fallers: "Plus fortes baisses",
    open: "Ouvrir GoldCandle", android: "Appli Android", alerts: "Prix et alertes ici : `/craft market`",
    footer: "GoldCandle · Prix de l'hôtel des ventes de WoW Forever · pas un conseil financier",
  },
} as const;

export function pctText(value: number, lang: "en" | "fr"): string {
  const abs = Math.abs(value);
  const n = abs >= 10 ? Math.round(abs).toString() : abs.toFixed(1);
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return lang === "fr" ? `${sign}${n.replace(".", ",")} %` : `${sign}${n}%`;
}

/** "12,500g", "3.25g", "45s", "12c": short money for one line. */
export function shortMoney(copper: number, lang: "en" | "fr"): string {
  const c = Math.round(Math.abs(copper));
  const local = (n: number, digits = 0) => n.toLocaleString(lang === "fr" ? "fr-CA" : "en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 }).replace(/[\u202f\u00a0]/g, " ");
  if (c >= 10_000_000) return `${local(Math.round(c / 10_000))}${lang === "fr" ? " po" : "g"}`;
  if (c >= 10_000) return `${local(c / 10_000, 2)}${lang === "fr" ? " po" : "g"}`;
  if (c >= 100) return `${local(c / 100, 1)}${lang === "fr" ? " pa" : "s"}`;
  return `${c}${lang === "fr" ? " pc" : "c"}`;
}

function periodLabel(r: Recap, lang: "en" | "fr"): string {
  const locale = lang === "fr" ? "fr-CA" : "en-GB";
  const day = (s: number) => new Date(s * 1000).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  if (r.kind === "monthly") return new Date(r.start * 1000 + 86_400_000).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  if (r.kind === "weekly") return `${day(r.start + 3_600)} – ${day(r.end - 3_600)}`;
  return day(r.end - 3_600);
}

/** The embed for one recap: title with the period and the house, the key numbers, the top movers and the app link. */
export function recapEmbed(r: Recap, region: Region, lang: "en" | "fr", itemName: (id: number) => string, indexName: (id: string) => string): Record<string, unknown> {
  const T = TEXT[lang];
  const gl = r.indexes?.find(([id]) => id === "gl100");
  const sector = r.indexes?.filter(([id]) => id !== "gl100").sort((a, b) => Math.abs(b[3]) - Math.abs(a[3]))[0];
  const pct = (v: number | null | undefined) => (v == null ? "" : ` (${pctText(v, lang)})`);
  const points = (v: number) => (lang === "fr" ? v.toFixed(2).replace(".", ",") : v.toFixed(2));
  const fields: { name: string; value: string; inline: boolean }[] = [];
  if (gl) fields.push({ name: T.index, value: `**${points(gl[2])}**${pct(gl[3])}`, inline: true });
  if (sector) fields.push({ name: T.sector, value: `**${indexName(sector[0])}**${pct(sector[3])}`, inline: true });
  if (r.volume) fields.push({ name: T.volume, value: `**${shortMoney(r.volume.perDay, lang)}**${T.perDay}${pct(r.volume.change)}`, inline: true });
  if (r.raid) fields.push({ name: T.raid, value: `**${Math.round(r.raid.soldPerDay).toLocaleString(lang === "fr" ? "fr-CA" : "en-US").replace(/[\u202f\u00a0]/g, " ")}**${T.perDay}${pct(r.raid.change)}`, inline: true });
  const moves = (rows: Move[] | null | undefined) => (rows ?? []).slice(0, 3).map((m) => `${itemName(m[0])} · ${shortMoney(m[2], lang)} (${pctText(m[3], lang)})`).join("\n");
  const up = moves(r.risers), down = moves(r.fallers);
  if (up) fields.push({ name: `📈 ${T.risers}`, value: up.slice(0, 1024), inline: false });
  if (down) fields.push({ name: `📉 ${T.fallers}`, value: down.slice(0, 1024), inline: false });
  const app = lang === "fr" ? GOLDCANDLE_APP.replace("/goldcandle/", "/fr/goldcandle/") : GOLDCANDLE_APP;
  const color = gl == null ? COLORS.flat : gl[3] >= 0.5 ? COLORS.up : gl[3] <= -0.5 ? COLORS.down : COLORS.flat;
  return {
    author: { name: "GoldCandle", icon_url: GOLDCANDLE_ICON, url: app },
    title: `${T[r.kind]} · ${periodLabel(r, lang)} · ${houseLabel(region, r.house, lang)}`.slice(0, 256),
    url: app,
    description: `[${T.open}](${app}) · [${T.android}](${GOLDCANDLE_PLAY}) · ${T.alerts}`,
    color,
    fields: fields.slice(0, 25),
    footer: { text: T.footer, icon_url: GOLDCANDLE_ICON },
    timestamp: new Date(r.end * 1000).toISOString(),
  };
}

export type PostRecap = (channelId: string, embed: Record<string, unknown>) => Promise<"sent" | "gone" | "failed">;

const asPosted = (value: unknown): Partial<Record<RecapKind, string>> => {
  const out: Partial<Record<RecapKind, string>> = {};
  if (value && typeof value === "object") for (const kind of RECAP_KINDS) { const v = (value as Record<string, unknown>)[kind]; if (typeof v === "string") out[kind] = v; }
  return out;
};

/**
 * Posts every due recap to every server with a GoldCandle channel. A missing file skips that server until the next run;
 * a deleted channel clears the setting; a refused post is retried next run.
 */
export async function postGoldCandleRecaps(db: PrismaClient, data: GoldCandleData, post: PostRecap, nowMs = Date.now()): Promise<number> {
  const rows = await db.guildSettings.findMany({
    where: { goldCandleChannelId: { not: null } },
    select: { guildId: true, language: true, goldCandleChannelId: true, goldCandleRegion: true, goldCandleHouse: true, goldCandlePosted: true },
  });
  if (!rows.length) return 0;
  let names: Map<number, [string, string]> | null = null;
  let sent = 0;
  for (const row of rows) {
    const region = (REGIONS as readonly string[]).includes(row.goldCandleRegion) ? (row.goldCandleRegion as Region) : "us";
    const house = row.goldCandleHouse;
    const lang = row.language === "fr" ? "fr" : "en";
    const posted = asPosted(row.goldCandlePosted);
    let list: RecapList;
    try { list = (await data.json(recapListPath(region, house))) as RecapList; } catch { continue; }
    const due = dueRecaps(list, posted, Math.floor(nowMs / 1000));
    if (!due.length) continue;
    names ??= await data.names().catch(() => new Map<number, [string, string]>());
    const meta = (await data.json("index/meta.json", 6 * 3_600_000).catch(() => null)) as { indexes?: { id: string; name?: Record<string, string> }[] } | null;
    const itemName = (id: number) => names!.get(id)?.[lang === "fr" ? 1 : 0] ?? `#${id}`;
    const indexName = (id: string) => meta?.indexes?.find((d) => d.id === id)?.name?.[lang] ?? id;
    let gone = false;
    for (const { kind, key } of due) {
      let recap: Recap;
      try { recap = (await data.json(recapPath(region, house, kind, key), 60 * 60_000)) as Recap; } catch { continue; }
      const result = await post(row.goldCandleChannelId!, recapEmbed({ ...recap, kind, key }, region, lang, itemName, indexName));
      if (result === "gone") { gone = true; break; }
      if (result !== "sent") break;
      posted[kind] = key;
      sent++;
    }
    await db.guildSettings.update({ where: { guildId: row.guildId }, data: gone ? { goldCandleChannelId: null } : { goldCandlePosted: posted } });
  }
  return sent;
}
