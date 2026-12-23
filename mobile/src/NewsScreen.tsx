import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { getJsonBounded } from "./api";
import { cacheKey } from "./cache";
import { BLIZZARD_NEWS_URL, ago, parseNews, type Headline, type News } from "./news";
import { EMPTY_NEWS_STATE, TOPICS, byDay, hasTopic, isNew, isSaved, markRead, newsShareText, parseNewsState, toggleSaved, type DayKey, type NewsState, type Topic } from "./newsView";
import { readNewsState, saveNewsState } from "./storage";
import { useCachedResource } from "./useCachedResource";
import type { Lang } from "./i18n";
import { Card, EmptyState, Glyph, LastUpdated, RetryCard, colors, usePullToRefresh } from "./ui";

const words = {
  kicker: { en: "WOW NEWS", fr: "NOUVELLES WOW" },
  title: { en: "Headlines", fr: "Manchettes" },
  intro: { en: "Headlines only. Tap one to read it on the publisher's site.", fr: "Seulement les manchettes. Touches-en une pour la lire sur le site de l'éditeur." },
  via: { en: "Headlines from Wowhead", fr: "Manchettes de Wowhead" },
  blizzard: { en: "Open Blizzard news", fr: "Ouvrir les nouvelles de Blizzard" },
  empty: { en: "No headlines right now.", fr: "Aucune manchette pour le moment." },
  off: { en: "Headlines are switched off on this server.", fr: "Les manchettes sont désactivées sur ce serveur." },
  failed: { en: "The headlines are unavailable right now.", fr: "Les manchettes sont indisponibles pour le moment." },
  fresh: { en: "New", fr: "Nouveau" },
  saved: { en: "Saved", fr: "Gardées" },
  save: { en: "Save for later", fr: "Garder pour plus tard" },
  unsave: { en: "Remove from saved", fr: "Retirer des gardées" },
  share: { en: "Share", fr: "Partager" },
  all: { en: "All", fr: "Toutes" },
  noTopic: { en: "No headlines on this topic right now.", fr: "Aucune manchette sur ce sujet pour le moment." },
  today: { en: "Today", fr: "Aujourd'hui" },
  yesterday: { en: "Yesterday", fr: "Hier" },
  earlier: { en: "Earlier", fr: "Plus tôt" },
  hotfix: { en: "Hotfixes", fr: "Correctifs" },
  patch: { en: "Patch notes", fr: "Notes de mise à jour" },
  raid: { en: "Raids", fr: "Raids" },
  pvp: { en: "PvP", fr: "JcJ" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const isNews = (data: unknown): data is News => typeof data === "object" && data !== null && Array.isArray((data as News).items);

/** The News tab: Wowhead headlines (title, link, date) fetched through the bot, plus a plain link to Blizzard's news page. The last good list is kept for offline. */
export function NewsScreen({ origin, lang }: { origin: string; lang: Lang }) {
  const feed = useCachedResource<News>(cacheKey("news", origin), async () => parseNews(await getJsonBounded(`${origin}/news/headlines.json`)), isNews);
  const news = feed.data;
  const now = Date.now();
  const refreshControl = usePullToRefresh(feed.reload);
  // page review 25: new since my last visit, read ones dimmed, topics, saved headlines and share (this phone only)
  const [state, setState] = useState<NewsState>(EMPTY_NEWS_STATE);
  const [since, setSince] = useState(0);
  const [topic, setTopic] = useState<Topic | null>(null);
  useEffect(() => {
    let live = true;
    void readNewsState().then((raw) => {
      if (!live) return;
      const stored = parseNewsState(raw);
      setSince(stored.lastVisit);
      const next = { ...stored, lastVisit: Date.now() };
      setState(next);
      void saveNewsState(JSON.stringify(next));
    });
    return () => { live = false; };
  }, []);
  const change = (next: NewsState) => { setState(next); void saveNewsState(JSON.stringify(next)); };
  const open = (item: Headline) => { change(markRead(state, item.url)); void Linking.openURL(item.url).catch(() => {}); };
  const share = (item: Headline) => { void Share.share({ message: newsShareText(item) }).catch(() => {}); };
  const row = (item: Headline, key: string) => {
    const read = state.read.includes(item.url), saved = isSaved(state, item.url), fresh = isNew(item, since) && !read;
    return <View key={key} style={styles.row}>
      <Pressable onPress={() => open(item)} accessibilityRole="link" accessibilityLabel={fresh ? `${w("fresh", lang)}: ${item.title}` : item.title} style={{ flex: 1 }}>
        <Text style={[styles.headline, read && styles.read]}>{fresh ? <Text style={styles.fresh}>{w("fresh", lang).toUpperCase()} </Text> : null}{item.title}</Text>
        <Text style={styles.sub}>{ago(item.publishedAt, now, lang)}</Text>
      </Pressable>
      <Pressable onPress={() => change(toggleSaved(state, item))} accessibilityRole="button" accessibilityLabel={w(saved ? "unsave" : "save", lang)} accessibilityState={{ selected: saved }} hitSlop={6} style={styles.icon}>
        <Text style={[styles.iconText, saved && { color: colors.gold }]}>{saved ? "★" : "☆"}</Text>
      </Pressable>
      <Pressable onPress={() => share(item)} accessibilityRole="button" accessibilityLabel={`${w("share", lang)}: ${item.title}`} hitSlop={6} style={styles.icon}>
        <Text style={styles.iconText}>↗</Text>
      </Pressable>
    </View>;
  };
  const items = news?.items ?? [];
  const topics = TOPICS.filter((t) => items.some((i) => hasTopic(i.title, t)));
  const shown = topic ? items.filter((i) => hasTopic(i.title, topic)) : items;
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
    style={[styles.chip, on && styles.chipOn]}><Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text></Pressable>;
  return <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl}>
    <Text style={styles.kicker}>{w("kicker", lang)}</Text>
    <Text style={styles.title}>{w("title", lang)}</Text>
    <Text style={styles.intro}>{w("intro", lang)}</Text>
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
    {!news && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !news ? <ActivityIndicator color={colors.gold} />
      : !news.enabled ? <EmptyState message={w("off", lang)} />
      : news.items.length === 0 ? <EmptyState art="search" message={w("empty", lang)} />
      : <>
        {state.saved.length ? <Card style={[styles.card, { marginBottom: 14 }]}>
          <Text style={styles.label}>{w("saved", lang).toUpperCase()}</Text>
          {state.saved.map((item) => row(item, `saved-${item.url}`))}
        </Card> : null}
        {topics.length ? <View style={styles.tabs}>{[chip(!topic, w("all", lang), () => setTopic(null), "all"), ...topics.map((t) => chip(topic === t, w(t, lang), () => setTopic(topic === t ? null : t), t))]}</View> : null}
        <Card style={styles.card}>
          <Text style={styles.label}>{w("via", lang).toUpperCase()}</Text>
          {shown.length ? byDay(shown, now).map((group) => <View key={group.day}>
            <Text style={styles.day}>{w(group.day as DayKey, lang)}</Text>
            {group.items.map((item) => row(item, item.url))}
          </View>) : <Text style={styles.sub}>{w("noTopic", lang)}</Text>}
        </Card>
      </>}
    <Pressable onPress={() => void Linking.openURL(BLIZZARD_NEWS_URL).catch(() => {})} accessibilityRole="link" accessibilityLabel={w("blizzard", lang)} style={styles.action}><Text style={styles.actionText}>{w("blizzard", lang)}</Text><Glyph name="external" /></Pressable>
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 30 }, kicker: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "700", marginTop: 12 },
  title: { color: colors.text, fontSize: 30, fontWeight: "700", marginTop: 10, letterSpacing: -1 }, intro: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 18 },
  card: { gap: 0 },
  read: { color: colors.muted },
  fresh: { color: colors.gold, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  day: { color: colors.muted, fontSize: 11, letterSpacing: 1.5, fontWeight: "800", textTransform: "uppercase", marginTop: 10, marginBottom: 2 },
  icon: { minWidth: 36, minHeight: 44, alignItems: "center", justifyContent: "center" },
  iconText: { color: colors.muted, fontSize: 18 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" }, chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.muted, fontSize: 12 }, chipTextOn: { color: colors.ink, fontWeight: "700" },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", marginBottom: 6 },
  row: { paddingVertical: 12, borderTopWidth: 1, borderColor: colors.line, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }, headline: { color: colors.text, fontSize: 14, lineHeight: 20 }, sub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  action: { borderTopWidth: 1, borderColor: colors.line, paddingVertical: 17, flexDirection: "row", alignItems: "center", marginTop: 18 }, actionText: { color: colors.text, fontSize: 14, flex: 1 }
});
