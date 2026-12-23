import { errorText } from "../errors";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { groupCategories, isNew, latestEarned, nextSteps, parseAlbum, type Album, type AlbumCard, type BadgeCategory } from "../album";
import type { Lang } from "../i18n";
import { clearSession, type Session } from "../storage";
import { EmptyState, Glyph, Medal as MedalRing, ProgressBar, RetryCard, SegmentedTabs, colors, useOnPull } from "../ui";
import { aw, badgeShareText, nextUp, recentUnlocked, searchCards, sortCards, tierCounts, type AlbumSort } from "./albumView";

const words = {
  title: { en: "Badge album", fr: "Album de badges" },
  intro: { en: "One card for every achievement. A card unlocks when you really earn it: no packs, no luck, nothing to buy.", fr: "Une carte pour chaque succès. Une carte se débloque quand tu le mérites vraiment : pas de paquets, pas de chance, rien à acheter." },
  all: { en: "All cards", fr: "Toutes les cartes" },
  mine: { en: "Unlocked", fr: "Débloquées" },
  of: { en: "unlocked", fr: "débloquées" },
  fresh: { en: "NEW", fr: "NOUVEAU" },
  secret: { en: "secret", fr: "secret" },
  secrets: { en: "secrets", fr: "secrets" },
  locked: { en: "Locked", fr: "Verrouillée" },
  how: { en: "How to earn", fr: "Comment l'obtenir" },
  unlockedOn: { en: "Unlocked", fr: "Débloquée le" },
  empty: { en: "Nothing unlocked yet. Play, and your first card will appear here.", fr: "Rien de débloqué pour l'instant. Joue, et ta première carte apparaîtra ici." },
  failed: { en: "The album is unavailable right now.", fr: "L'album est indisponible pour le moment." },
  sample: { en: "Sample cards. Sign in to see your own.", fr: "Cartes d'exemple. Connecte-toi pour voir les tiennes." },
  open: { en: "Open the album", fr: "Ouvrir l'album" },
  latest: { en: "Latest", fr: "Derniers" },
  expandAll: { en: "Open all", fr: "Tout ouvrir" },
  collapseAll: { en: "Close all", fr: "Tout fermer" },
  back: { en: "Back", fr: "Retour" },
  moreSteps: { en: "Show {n} later steps", fr: "Voir {n} étapes suivantes" },
  fewerSteps: { en: "Hide later steps", fr: "Masquer les étapes suivantes" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

/** Category names (album.ts categoryOf). */
const CATEGORY_NAME: Record<BadgeCategory, { en: string; fr: string }> = {
  dungeons: { en: "Dungeons", fr: "Donjons" },
  raids: { en: "Raids", fr: "Raids" },
  pvp: { en: "PvP & duels", fr: "PvP et duels" },
  levels: { en: "Levels", fr: "Niveaux" },
  professions: { en: "Professions & crafting", fr: "Métiers et artisanat" },
  gold: { en: "Gold & auctions", fr: "Or et enchères" },
  community: { en: "Community", fr: "Communauté" },
  secrets: { en: "Secrets", fr: "Secrets" },
  other: { en: "Other", fr: "Autres" }
};
export const categoryName = (category: BadgeCategory, lang: Lang) => CATEGORY_NAME[category][lang];

/** The sample album, in the member's language (a signed-in album is translated by the server). Real catalogue ids, so the categories show. */
const sampleBody = (lang: Lang) => {
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const set = say("Sample set", "Série d'exemple");
  const day = 86400000;
  return { cards: [
    { id: "dungeon-runs-10", name: say("Dungeon Regular", "Habitué des donjons"), description: say("Complete 10 dungeons.", "Termine 10 donjons."), tier: "bronze", tierLabel: "Bronze", tierColor: "#cd7f32", set, rank: 1, threshold: 10, earnedAt: new Date(Date.now() - day).toISOString() },
    { id: "dungeon-runs-50", name: say("Dungeon Veteran", "Vétéran des donjons"), description: say("Complete 50 dungeons.", "Termine 50 donjons."), tier: "silver", tierLabel: say("Silver", "Argent"), tierColor: "#c9d1d9", set, rank: 2, threshold: 50, earnedAt: null },
    { id: "raids-5", name: say("Raid Regular", "Habitué des raids"), description: say("Attend 5 raids.", "Participe à 5 raids."), tier: "gold", tierColor: "#ffd100", tierLabel: say("Gold", "Or"), set, rank: null, threshold: 5, earnedAt: null },
    { id: "duel-wins-1", name: say("First Duel Won", "Premier duel gagné"), description: say("Win a duel against a guild member.", "Gagne un duel contre un membre de la guilde."), tier: "bronze", tierLabel: "Bronze", tierColor: "#cd7f32", set, rank: 1, threshold: 1, earnedAt: new Date(Date.now() - 9 * day).toISOString() },
    { id: "messages-100", name: say("First Words", "Premiers mots"), description: say("Send 100 messages in the guild's Discord.", "Envoie 100 messages sur le Discord de la guilde."), tier: "bronze", tierLabel: "Bronze", tierColor: "#cd7f32", set, rank: 1, threshold: 100, earnedAt: null }
  ] };
};

/** The member's album (or the sample one when `session` is null): loads, retries and follows pull-to-refresh. */
export function useAlbum(lang: Lang, session: Session | null) {
  const [album, setAlbum] = useState<Album | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(null);
    if (!session) { setAlbum(parseAlbum(sampleBody(lang))); return () => { active = false; }; }
    new GuildedClient(session.apiOrigin, session.companionCredential).album(lang)
      .then((data) => { if (active) setAlbum(data); })
      .catch(async (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) await clearSession();
        if (active) setError(errorText(e, lang, w("failed", lang)));
      });
    return () => { active = false; };
  }, [session, lang, attempt]);
  useOnPull(async () => {
    if (!session) return;
    try { setAlbum(await new GuildedClient(session.apiOrigin, session.companionCredential).album(lang)); setError(null); }
    catch (e) {
      // A failed pull keeps the cards on screen.
      if (e instanceof ApiError && e.status === 401) await clearSession();
    }
  });
  return { album, error, retry: () => setAttempt((n) => n + 1) };
}

/** The painted badge (tier frame + emblem, served by the site) when the card has an emblem; the plain code-drawn medal when it has none or a picture cannot load. */
function Medal({ card, earned, origin, size = 56 }: { card: AlbumCard; earned: boolean; origin: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!card.emblem || !origin || broken) return <MedalRing tier={card.tier} color={card.tierColor} rank={card.rank} earned={earned} />;
  const box = Math.round(size * 0.6), offset = Math.round((size - box) / 2);
  return <View style={{ width: size, height: size, opacity: earned ? 1 : 0.35 }} accessibilityIgnoresInvertColors>
    <Image source={{ uri: `${origin}/badge-art/frames/${card.tier}-128.webp` }} style={{ width: size, height: size, position: "absolute" }} onError={() => setBroken(true)} accessible={false} />
    <Image source={{ uri: `${origin}/badge-art/emblems/${card.emblem}-128.webp` }} style={{ width: box, height: box, position: "absolute", left: offset, top: offset }} onError={() => setBroken(true)} accessibilityLabel={`${card.name}, ${card.tierLabel}`} />
  </View>;
}

const totalLine = (album: Album, lang: Lang) => `${album.earned} / ${album.total} ${w("of", lang)}${album.hiddenSecrets ? `  +${album.hiddenSecrets} ${w(album.hiddenSecrets === 1 ? "secret" : "secrets", lang)}` : ""}`;

/**
 * The Me tab's badge summary (owner, 7 December 2026: less scrolling): the count, the bar, the latest unlocked cards and
 * one row per category with its count. A tap opens the album on its own page, on that category.
 */
export function BadgeSummary({ lang, session, onOpen }: { lang: Lang; session: Session | null; onOpen: (category: BadgeCategory | null) => void }) {
  const { album, error, retry } = useAlbum(lang, session);
  const groups = useMemo(() => album ? groupCategories(album.cards) : [], [album]);
  if (error) return <RetryCard lang={lang} message={error} onRetry={retry} style={{ marginTop: 14 }} />;
  if (!album) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 24 }} />;
  const latest = latestEarned(album.cards);
  const now = Date.now();
  return <View style={styles.summary}>
    <Pressable onPress={() => onOpen(null)} accessibilityRole="button" accessibilityLabel={`${w("open", lang)}, ${totalLine(album, lang)}`} style={styles.summaryHead}>
      <View style={{ flex: 1 }}>
        <Text style={styles.summaryTitle}>{w("title", lang)}</Text>
        <Text style={styles.totalTight}>{totalLine(album, lang)}</Text>
      </View>
      <Glyph name="next" size={12} />
    </Pressable>
    <ProgressBar done={album.earned} total={album.total} />
    <TierLine album={album} />
    {!session ? <Text style={styles.muted}>{w("sample", lang)}</Text> : null}
    {latest.length ? <View style={styles.latestRow} accessibilityLabel={`${w("latest", lang)}: ${latest.map((card) => card.name).join(", ")}`}>
      {latest.map((card) => <View key={card.id} style={styles.latestItem}>
        <Medal card={card} earned origin={session?.apiOrigin ?? null} size={44} />
        <Text style={styles.latestName} numberOfLines={2}>{card.name}</Text>
        {isNew(card, now) ? <Text style={styles.fresh}>{w("fresh", lang)}</Text> : null}
      </View>)}
    </View> : null}
    {(() => { const next = nextUp(album.cards); return next.length ? <View style={{ gap: 4 }}>
      <Text style={styles.label}>{aw(lang, "nextUp").toUpperCase()}</Text>
      {next.map(({ category, card: item }) => <Pressable key={item.id} onPress={() => onOpen(category)} accessibilityRole="button" accessibilityLabel={`${aw(lang, "nextUp")}: ${item.name}, ${item.description}`} style={styles.nextRow}>
        <Text style={styles.nextName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.nextHow} numberOfLines={1}>{item.description}</Text>
      </Pressable>)}
    </View> : null; })()}
    <View style={styles.chipGrid}>
      {groups.map((group) => <Pressable key={group.category} onPress={() => onOpen(group.category)} accessibilityRole="button"
        accessibilityLabel={`${categoryName(group.category, lang)}, ${group.earned} / ${group.total}`} style={styles.categoryChip}>
        <Text style={styles.chipName} numberOfLines={1}>{categoryName(group.category, lang)}</Text>
        <Text style={[styles.chipCount, group.total > 0 && group.earned === group.total && { color: colors.green }]}>{group.earned}/{group.total}</Text>
      </Pressable>)}
    </View>
  </View>;
}

/**
 * The badge album on its own page: the cards grouped by category, each one a section that opens and closes, so the
 * page starts one screen tall instead of a 116-card scroll. `initial` opens that category first. `session` null shows sample cards.
 */
export function AlbumScreen({ lang, session, initial = null, onBack }: { lang: Lang; session: Session | null; initial?: BadgeCategory | null; onBack?: () => void }) {
  const { album, error, retry } = useAlbum(lang, session);
  const [onlyMine, setOnlyMine] = useState(false);
  const [card, setCard] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<BadgeCategory>>(() => new Set(initial ? [initial] : []));
  // Categories whose later locked steps are shown too (by default only the next step of each ladder shows).
  const [full, setFull] = useState<ReadonlySet<BadgeCategory>>(() => new Set());
  // page review 28: search, sort and the recently unlocked row
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<AlbumSort>("usual");
  const groups = useMemo(() => album ? groupCategories(album.cards, onlyMine) : [], [album, onlyMine]);
  const now = Date.now();
  const toggle = (category: BadgeCategory) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(category)) next.delete(category); else next.add(category);
    return next;
  });
  const tile = (item: AlbumCard) => {
    const earned = Boolean(item.earnedAt);
    const big = card === item.id;
    return <Pressable key={item.id} onPress={() => setCard(big ? null : item.id)} accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.tierLabel}, ${earned ? w("mine", lang) : w("locked", lang)}`}
      style={[styles.tile, { borderTopColor: earned ? item.tierColor : colors.line }, !earned && styles.tileLocked, big && styles.tileOpen]}>
      <Medal card={item} earned={earned} origin={session?.apiOrigin ?? null} />
      <Text style={styles.cardName} numberOfLines={big ? undefined : 2}>{item.name}</Text>
      <Text style={styles.sub} numberOfLines={1}>{item.tierLabel}{isNew(item, now) ? `  ·  ${w("fresh", lang)}` : ""}</Text>
      {big ? <View style={styles.more}>
        <Text style={styles.sub}>{w("how", lang)}: {item.description}</Text>
        <Text style={[styles.sub, { color: earned ? colors.green : colors.muted }]}>{earned ? `${w("unlockedOn", lang)} ${item.earnedAt!.slice(0, 10)}` : w("locked", lang)}</Text>
        {earned ? <Pressable onPress={() => void Share.share({ message: badgeShareText(item, lang) }).catch(() => {})} accessibilityRole="button" accessibilityLabel={`${aw(lang, "share")}: ${item.name}`} style={styles.shareBtn}>
          <Text style={styles.backText}>{aw(lang, "share")}</Text>
        </Pressable> : null}
      </View> : null}
    </Pressable>;
  };
  const allOpen = groups.length > 0 && groups.every((group) => open.has(group.category));

  const back = onBack ? <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={w("back", lang)} style={styles.backRow}>
    <Glyph name="back" /><Text style={styles.backText}>{w("back", lang)}</Text>
  </Pressable> : null;
  if (error) return <>{back}<RetryCard lang={lang} message={error} onRetry={retry} style={{ marginTop: 14 }} /></>;
  if (!album) return <>{back}<ActivityIndicator color={colors.gold} style={{ marginVertical: 24 }} /></>;
  return <View>
    {back}
    <Text style={styles.heading}>{w("title", lang)}</Text>
    <Text style={styles.muted}>{session ? w("intro", lang) : w("sample", lang)}</Text>
    <Text style={styles.total}>{totalLine(album, lang)}</Text>
    <ProgressBar done={album.earned} total={album.total} />
    <TierLine album={album} />
    <TextInput value={query} onChangeText={setQuery} placeholder={aw(lang, "search")} placeholderTextColor={colors.muted} accessibilityLabel={aw(lang, "search")} returnKeyType="search" style={styles.search} />
    {query.trim() ? (() => { const found = searchCards(album.cards, query); return found.length ? <View style={[styles.grid, { marginTop: 10 }]}>{found.map(tile)}</View> : <Text style={[styles.muted, { marginTop: 10 }]}>{aw(lang, "noMatch")}</Text>; })() : <>
    {(() => { const recent = recentUnlocked(album.cards); return recent.length ? <View style={{ marginTop: 12 }}>
      <Text style={styles.label}>{aw(lang, "recent")}</Text>
      {recent.map((item) => <View key={item.id} accessible accessibilityLabel={`${item.name}, ${item.earnedAt!.slice(0, 10)}`} style={styles.recentRow}>
        <Medal card={item} earned origin={session?.apiOrigin ?? null} size={32} />
        <Text style={styles.nextName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.nextHow}>{item.earnedAt!.slice(0, 10)}</Text>
      </View>)}
    </View> : null; })()}
    <View style={styles.chips}>
      <SegmentedTabs options={[{ value: "all", label: w("all", lang) }, { value: "mine", label: w("mine", lang) }]} value={onlyMine ? "mine" : "all"} onChange={(next) => setOnlyMine(next === "mine")} />
    </View>
    <View style={styles.chips}>
      <SegmentedTabs options={[{ value: "usual", label: aw(lang, "usual") }, { value: "newest", label: aw(lang, "newest") }, { value: "tier", label: aw(lang, "tier") }]} value={sort} onChange={setSort} />
    </View>
    {onlyMine && album.earned === 0 ? <EmptyState art="season" message={w("empty", lang)} /> : groups.length > 1 ? <Pressable
      onPress={() => setOpen(allOpen ? new Set() : new Set(groups.map((group) => group.category)))} accessibilityRole="button" style={styles.allToggle}>
      <Text style={styles.backText}>{allOpen ? w("collapseAll", lang) : w("expandAll", lang)}</Text>
    </Pressable> : null}
    {groups.map((group) => {
      const expanded = open.has(group.category);
      const fresh = group.cards.some((item) => isNew(item, now));
      const steps = nextSteps(group.cards);
      const showAll = full.has(group.category);
      const shown = showAll ? group.cards : steps.now;
      return <View key={group.category} style={styles.section}>
        <Pressable onPress={() => toggle(group.category)} accessibilityRole="button" accessibilityState={{ expanded }}
          accessibilityLabel={`${categoryName(group.category, lang)}, ${group.earned} / ${group.total}`} style={styles.sectionHead}>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.label}>{categoryName(group.category, lang).toUpperCase()}</Text>
              {fresh ? <Text style={styles.fresh}>{w("fresh", lang)}</Text> : null}
              <Text style={[styles.count, group.total > 0 && group.earned === group.total && { color: colors.green }]}>{group.earned}/{group.total}</Text>
            </View>
            <ProgressBar done={group.earned} total={group.total} />
          </View>
          <Text style={styles.plus}>{expanded ? "−" : "+"}</Text>
        </Pressable>
        {expanded ? <View style={styles.grid}>{sortCards(shown, sort).map(tile)}</View> : null}
        {expanded && steps.later.length ? <Pressable onPress={() => setFull((current) => { const next = new Set(current); if (showAll) next.delete(group.category); else next.add(group.category); return next; })}
          accessibilityRole="button" accessibilityState={{ expanded: showAll }} style={styles.moreSteps}>
          <Text style={styles.backText}>{showAll ? w("fewerSteps", lang) : w("moreSteps", lang).replace("{n}", String(steps.later.length))}</Text>
        </Pressable> : null}
      </View>;
    })}
    </>}
  </View>;
}

/** "Gold 3 · Silver 8 · Bronze 20": the unlocked cards by tier, in each tier's own colour. */
function TierLine({ album }: { album: Album }) {
  const tiers = tierCounts(album.cards);
  if (!tiers.length) return null;
  return <Text style={styles.tiers}>{tiers.map((t, i) => <Text key={t.tier} style={{ color: t.color }}>{i ? "  ·  " : ""}{t.label} {t.n}</Text>)}</Text>;
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 22, fontWeight: "700", marginTop: 18, marginBottom: 6 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  total: { color: colors.gold, fontSize: 13, fontWeight: "700", marginTop: 14, marginBottom: 6 },
  totalTight: { color: colors.gold, fontSize: 13, fontWeight: "700", marginTop: 2 },
  chips: { marginTop: 14 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  backText: { color: colors.gold, fontSize: 15, fontWeight: "600" },
  moreSteps: { minHeight: 44, justifyContent: "center", alignSelf: "center", marginTop: -6, marginBottom: 6 },
  allToggle: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center", marginTop: 6 },
  section: { borderBottomWidth: 1, borderColor: colors.line },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { color: colors.gold, fontSize: 12, letterSpacing: 1.7, fontWeight: "700", flex: 1 },
  count: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  plus: { color: colors.gold, fontSize: 22, width: 20, textAlign: "center" },
  fresh: { color: colors.green, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 14 },
  tile: { width: "31%", flexGrow: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderTopWidth: 3, borderRadius: 10, padding: 8, alignItems: "center", minHeight: 44 },
  tileLocked: { opacity: 0.7 }, tileOpen: { width: "100%" },
  cardName: { color: colors.text, fontSize: 12, fontWeight: "600", textAlign: "center" }, sub: { color: colors.muted, fontSize: 11, marginTop: 3, textAlign: "center" },
  more: { marginTop: 8, borderTopWidth: 1, borderColor: colors.line, paddingTop: 8, alignSelf: "stretch" },
  summary: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 10, marginTop: 10 },
  summaryHead: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  summaryTitle: { color: colors.text, fontSize: 18, fontWeight: "700" },
  latestRow: { flexDirection: "row", gap: 8 },
  latestItem: { flex: 1, alignItems: "center", gap: 2 },
  latestName: { color: colors.text, fontSize: 11, textAlign: "center" },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  categoryChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, minHeight: 44, flexGrow: 1, justifyContent: "space-between" },
  chipName: { color: colors.text, fontSize: 12 },
  chipCount: { color: colors.gold, fontSize: 12, fontWeight: "700" },
  tiers: { fontSize: 12, fontWeight: "700", marginTop: 6 },
  nextRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 },
  nextName: { color: colors.text, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  nextHow: { color: colors.muted, fontSize: 12, flex: 1, textAlign: "right" },
  recentRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, borderTopWidth: 1, borderColor: colors.line },
  search: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, color: colors.text, paddingHorizontal: 12, minHeight: 44, marginTop: 12, backgroundColor: colors.panel },
  shareBtn: { minHeight: 44, justifyContent: "center", alignSelf: "center", marginTop: 4 }
});
