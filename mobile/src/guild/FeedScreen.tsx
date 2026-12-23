import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { guildCacheKey } from "../cache";
import { byDay, feedLine, money, parseFeed, type Feed, type FeedItem } from "../feed";
import { FEED_FILTERS, filterFeed, foldGifts, rowCharacter, weekSummary, type FeedFilter, type FeedRow } from "../feedView";
import { clockOption, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { sampleFeed } from "../sample";
import { clearSession, type Session } from "../storage";
import { EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";

// Guild tab, Activity part (phone app 0.6.0): joins, departures, rank changes, guild bank gifts and raid kills of the last two weeks.
// Page review 14 (22 Dec 2026, Kevin: "All 6"): a one-line intro with the rest behind ⓘ, a week summary, filter chips, several
// gifts from one person on one day folded into one row, and a tap on a character opening their sheet.

const words = {
  short: { en: "What happened in the guild in the last {days} days.", fr: "Ce qui s'est passé dans la guilde ces {days} derniers jours." },
  intro: { en: "Who joined or left, rank changes, gifts to the guild bank and raid kills. Officers' addons report the guild log; only members of this guild see it.", fr: "Qui a rejoint ou quitté, les changements de rang, les dons à la banque de guilde et les victoires en raid. Les addons des officiers envoient le journal de la guilde ; seuls les membres de cette guilde le voient." },
  empty: { en: "Nothing yet. The guild log arrives when an officer's companion uploads.", fr: "Rien pour l'instant. Le journal de la guilde arrive quand le compagnon d'un officier fait un envoi." },
  none: { en: "Nothing of this kind in these days.", fr: "Rien de ce genre ces jours-ci." },
  failed: { en: "The guild activity is unavailable right now.", fr: "L'activité de la guilde est indisponible pour le moment." },
  week: { en: "This week: {joined} joined, {left} left, {gifts} gifts, {kills} kills", fr: "Cette semaine : {joined} arrivées, {left} départs, {gifts} dons, {kills} victoires" },
  all: { en: "All", fr: "Tout" }, members: { en: "Members", fr: "Membres" }, ranks: { en: "Ranks", fr: "Rangs" }, gifts: { en: "Bank gifts", fr: "Dons" }, kills: { en: "Raid kills", fr: "Victoires" },
  gave: { en: "{name} gave {n} gifts to the guild bank", fr: "{name} a fait {n} dons à la banque de guilde" },
  back: { en: "Back", fr: "Retour" },
  older: { en: "Show older (30 days)", fr: "Voir plus ancien (30 jours)" }, failedOlder: { en: "The older activity did not load.", fr: "L'activité plus ancienne n'a pas pu être chargée." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const isFeed = (data: unknown): data is Feed => typeof data === "object" && data !== null && Array.isArray((data as Feed).items);
const DOT: Record<FeedItem["kind"], string> = { join: colors.green, leave: colors.muted, removed: colors.error, promote: colors.gold, demote: colors.muted, donation: colors.gold, raidKill: colors.green };

/** `session` null: the sample guild's made-up feed. */
export function FeedScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<Feed>(session ? guildCacheKey(session.guildDiscordId, "feed") : "sample.feed", async () => {
    if (!session) return sampleFeed();
    try { return parseFeed(await new GuildedClient(session.apiOrigin, session.companionCredential).guildFeed(session.guildDiscordId)); }
    catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isFeed);
  const [about, setAbout] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [character, setCharacter] = useState<string | null>(null);
  // Page review 14: "Show older" loads 30 days for this visit (a newer server; an older one answers with 14 and the button goes).
  const [older, setOlder] = useState<Feed | null>(null);
  const [olderState, setOlderState] = useState<"idle" | "loading" | "failed">("idle");
  const loadOlder = async () => {
    if (!session || olderState === "loading") return;
    setOlderState("loading");
    try { setOlder(parseFeed(await new GuildedClient(session.apiOrigin, session.companionCredential).guildFeed(session.guildDiscordId, 30))); setOlderState("idle"); }
    catch { setOlderState("failed"); }
  };
  useOnPull(() => { setOlder(null); setOlderState("idle"); feed.reload(); });
  const data = older ?? feed.data;
  if (character && session) return <CharacterPage lang={lang} origin={session.apiOrigin} name={character} className={null} level={null} onBack={() => setCharacter(null)} backLabel={w("back", lang)} />;
  const time = (at: string) => new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit", ...clockOption() }).format(new Date(at));
  const line = (dot: string, text: string, at: string, who: string | null, key: string) => <Pressable key={key} disabled={!who || !session} onPress={() => who && setCharacter(who)}
    accessibilityRole={who && session ? "button" : undefined} accessibilityLabel={text} style={[common.row, { alignItems: "flex-start" }]}>
    <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, marginRight: 10, backgroundColor: dot }} />
    <View style={{ flex: 1 }}>
      <Text style={[common.body, who && session ? { textDecorationLine: "underline", textDecorationColor: colors.line } : null]}>{text}</Text>
      <Text style={common.muted}>{time(at)}</Text>
    </View>
  </Pressable>;
  const row = (r: FeedRow, day: string, i: number) => {
    if (r.kind === "one") return line(DOT[r.item.kind], feedLine(r.item, lang), r.item.at, rowCharacter(r.item), `${r.item.at}-${r.item.kind}-${i}`);
    const key = `${day}-${r.actor}`;
    const shown = open.has(key);
    return <View key={key}>
      <Pressable onPress={() => setOpen((now) => { const next = new Set(now); if (next.has(key)) next.delete(key); else next.add(key); return next; })} accessibilityRole="button" accessibilityState={{ expanded: shown }} style={[common.row, { alignItems: "flex-start" }]}>
        <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, marginRight: 10, backgroundColor: colors.gold }} />
        <View style={{ flex: 1 }}>
          <Text style={common.body}>{w("gave", lang).replace("{name}", r.actor).replace("{n}", String(r.gifts.length))} <Text style={{ color: colors.gold }}>{shown ? "▴" : "▾"}</Text></Text>
          <Text style={common.muted}>{time(r.at)}</Text>
        </View>
      </Pressable>
      {shown ? <View style={{ paddingLeft: 18 }}>{r.gifts.map((gift, j) => <Text key={j} style={common.muted}>· {gift.copper !== undefined ? money(gift.copper) : `${gift.count && gift.count > 1 ? `${gift.count} × ` : ""}${gift.item ?? "?"}`}</Text>)}</View> : null}
    </View>;
  };
  const summary = data ? weekSummary(data.items) : null;
  const shown = data ? filterFeed(data.items, filter) : [];
  return <>
    <Pressable onPress={() => setAbout(!about)} accessibilityRole="button" accessibilityState={{ expanded: about }}>
      <Text style={common.muted}>{w("short", lang).replace("{days}", String(data?.days ?? 14))} <Text style={{ color: colors.gold }}>{about ? "▴" : "ⓘ"}</Text></Text>
    </Pressable>
    {about ? <Text style={common.muted}>{w("intro", lang)}</Text> : null}
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {!data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !data ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
      : data.items.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} />
      : <>
        {summary ? <Text style={[common.body, { fontWeight: "700" }]}>{w("week", lang).replace("{joined}", String(summary.joined)).replace("{left}", String(summary.left)).replace("{gifts}", String(summary.gifts)).replace("{kills}", String(summary.kills))}</Text> : null}
        <View style={common.chips}>
          {FEED_FILTERS.map((value) => <Pressable key={value} onPress={() => setFilter(value)} accessibilityRole="button" accessibilityState={{ selected: filter === value }}
            style={[common.chip, filter === value && common.chipOn]}><Text style={[common.chipText, filter === value && common.chipTextOn]}>{w(value, lang)}</Text></Pressable>)}
        </View>
        {shown.length === 0 ? <Text style={common.muted}>{w("none", lang)}</Text> : byDay(shown, lang).map((group) => <View key={group.day} style={common.hero}>
          <Text style={common.label}>{group.day.toUpperCase()}</Text>
          {foldGifts(group.items).map((r, i) => row(r, group.day, i))}
        </View>)}
        {session && data.days < 30 && !older ? <Pressable onPress={() => void loadOlder()} disabled={olderState === "loading"} accessibilityRole="button" style={common.secondary}>
          <Text style={common.secondaryText}>{w("older", lang)}</Text></Pressable> : null}
        {olderState === "loading" ? <ActivityIndicator color={colors.gold} /> : olderState === "failed" ? <Text style={common.error}>{w("failedOlder", lang)}</Text> : null}
      </>}
  </>;
}
