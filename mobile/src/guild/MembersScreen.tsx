import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { guildCacheKey } from "../cache";
import { classLabel, t, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { classesIn, filterMembers, lastSeenText, noMemberFilters, parseGuildRoster, type GuildMember, type GuildRoster, type MemberFilters, type MemberSort } from "../guildData";
import { classColor } from "../publicApi";
import { clearSession, type Session } from "../storage";
import { EmptyState, LastUpdated, RetryCard, SegmentedTabs, colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";

// Guild tab, Members part (December 2026): everyone in the guild as the game's roster shows it (an officer's or member's addon reads it),
// with class, level, rank, when the game last saw them, and whether they linked the character on Guilded (main or alt). Search, a
// class filter, "linked only" and "mains only", four sorts. Tap a member for their public numbers. Members of this guild only.

const words = {
  intro: { en: "Everyone in the guild, as the game's roster was last read by a member's addon. Tap someone for their dungeon and duel numbers.", fr: "Tout le monde dans la guilde, selon la dernière lecture de la liste de guilde par l'addon d'un membre. Touche quelqu'un pour voir ses chiffres de donjons et de duels." },
  search: { en: "Search a name or a rank", fr: "Cherche un nom ou un rang" },
  members: { en: "{n} members", fr: "{n} membres" },
  linked: { en: "Linked", fr: "Liés" },
  mains: { en: "Mains", fr: "Principaux" },
  all: { en: "All classes", fr: "Toutes les classes" },
  rank: { en: "Rank", fr: "Rang" }, name: { en: "Name", fr: "Nom" }, level: { en: "Level", fr: "Niveau" }, seen: { en: "Last seen", fr: "Vu" },
  main: { en: "main", fr: "principal" }, alt: { en: "alt of {name}", fr: "reroll de {name}" }, altBare: { en: "alt", fr: "reroll" },
  notLinked: { en: "not on Guilded", fr: "pas sur Guilded" },
  you: { en: "you", fr: "toi" },
  none: { en: "Nobody matches.", fr: "Personne ne correspond." },
  empty: { en: "No roster yet. It arrives when a member's addon reads the guild list in game and their companion uploads it.", fr: "Pas encore de liste. Elle arrive quand l'addon d'un membre lit la liste de guilde en jeu et que son compagnon l'envoie." },
  failed: { en: "The member list is unavailable right now.", fr: "La liste des membres est indisponible pour le moment." },
  back: { en: "Members", fr: "Membres" },
  more: { en: "Show {n} more", fr: "Afficher {n} de plus" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
const PAGE = 60;

const isRoster = (data: unknown): data is GuildRoster => typeof data === "object" && data !== null && Array.isArray((data as GuildRoster).members);

const SAMPLE: GuildRoster = { readAt: new Date().toISOString(), members: [
  { name: "Aldric Stone", level: 60, className: "Warrior", rank: "Guild Master", rankIndex: 0, lastOnlineAt: null, linked: "main", mainName: null, mine: false },
  { name: "Mira Vale", level: 60, className: "Priest", rank: "Officer", rankIndex: 1, lastOnlineAt: null, linked: "main", mainName: null, mine: true },
  { name: "Tobin Reed", level: 52, className: "Rogue", rank: "Member", rankIndex: 3, lastOnlineAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), linked: "alt", mainName: "Mira Vale", mine: true },
  { name: "Sela Moon", level: 38, className: "Druid", rank: "Initiate", rankIndex: 4, lastOnlineAt: new Date(Date.now() - 6 * 86_400_000).toISOString(), linked: null, mainName: null, mine: false }
] };

/** `session` null: the sample guild. `origin`: where the public character numbers come from. */
export function MembersScreen({ lang, session, origin }: { lang: Lang; session: Session | null; origin: string }) {
  const feed = useCachedResource<GuildRoster>(session ? guildCacheKey(session.guildDiscordId, "roster") : "sample.roster", async () => {
    if (!session) return SAMPLE;
    try { return parseGuildRoster(await new GuildedClient(session.apiOrigin, session.companionCredential).guildRoster(session.guildDiscordId)); }
    catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isRoster);
  useOnPull(feed.reload);
  const [filters, setFilters] = useState<MemberFilters>(noMemberFilters);
  const [sort, setSort] = useState<MemberSort>("rank");
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState<GuildMember | null>(null);
  const data = feed.data;
  if (picked) return <CharacterPage lang={lang} origin={origin} name={picked.name} className={picked.className} level={picked.level} onBack={() => setPicked(null)} backLabel={w("back", lang)} />;
  const rows = data ? filterMembers(data, filters, sort) : [];
  const classes = data ? classesIn(data) : [];
  const chip = (on: boolean, label: string, onPress: () => void) => <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[common.chip, on && common.chipOn]}>
    <Text style={[common.chipText, on && common.chipTextOn]}>{label}</Text>
  </Pressable>;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={data?.readAt ? Date.parse(data.readAt) : feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {!data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !data ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
      : data.members.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} />
      : <>
        <TextInput value={filters.search} onChangeText={(search) => { setFilters({ ...filters, search }); setShown(PAGE); }} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
          style={common.input} autoCorrect={false} autoCapitalize="none" accessibilityLabel={w("search", lang)} />
        <View style={common.chips}>
          {chip(filters.linkedOnly, w("linked", lang), () => setFilters({ ...filters, linkedOnly: !filters.linkedOnly }))}
          {chip(filters.mainsOnly, w("mains", lang), () => setFilters({ ...filters, mainsOnly: !filters.mainsOnly }))}
          {chip(filters.className === null, w("all", lang), () => setFilters({ ...filters, className: null }))}
          {classes.map((name) => chip(filters.className === name, classLabel(name, lang), () => setFilters({ ...filters, className: filters.className === name ? null : name })))}
        </View>
        <SegmentedTabs options={(["rank", "name", "level", "seen"] as const).map((value) => ({ value, label: w(value, lang) }))} value={sort} onChange={setSort} />
        <Text style={common.label}>{w("members", lang).replace("{n}", String(rows.length)).toUpperCase()}</Text>
        {rows.length === 0 ? <Text style={common.muted}>{w("none", lang)}</Text> : rows.slice(0, shown).map((m) => <Pressable key={m.name} onPress={() => setPicked(m)} accessibilityRole="button"
          accessibilityLabel={[m.name, classLabel(m.className, lang), m.level ? `${t(lang, "level")} ${m.level}` : null, m.rank, lastSeenText(m, lang)].filter(Boolean).join(", ")} style={common.row}>
          <View style={{ flex: 1 }}>
            <Text style={[common.body, { color: classColor(m.className), fontWeight: "600" }]}>{m.name}{m.mine ? <Text style={common.muted}> · {w("you", lang)}</Text> : null}</Text>
            <Text style={common.muted}>{[m.level ? `${t(lang, "level")} ${m.level}` : null, classLabel(m.className, lang), m.rank].filter(Boolean).join(" · ")}</Text>
            <Text style={common.muted}>{[lastSeenText(m, lang), m.linked === "main" ? w("main", lang) : m.linked === "alt" ? (m.mainName ? w("alt", lang).replace("{name}", m.mainName) : w("altBare", lang)) : w("notLinked", lang)].join(" · ")}</Text>
          </View>
          <Text style={common.muted}>›</Text>
        </Pressable>)}
        {rows.length > shown ? <Pressable onPress={() => setShown(shown + PAGE)} accessibilityRole="button" style={common.secondary}>
          <Text style={common.secondaryText}>{w("more", lang).replace("{n}", String(Math.min(PAGE, rows.length - shown)))}</Text>
        </Pressable> : null}
      </>}
  </>;
}
