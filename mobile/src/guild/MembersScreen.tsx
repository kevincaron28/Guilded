import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { guildCacheKey } from "../cache";
import { classLabel, t, type Lang } from "../i18n";
import { CharacterPage } from "../me/CharacterPage";
import { classesIn, lastSeenText, parseGuildRoster, type GuildMember, type GuildRoster, type MemberSort } from "../guildData";
import { filterPeople, memberRole, noPeopleFilters, panelCount, ROLE_ICON, rosterSummary, type PeopleFilters, type Person } from "../members";
import { professionLabel } from "../crafting";
import { classColor } from "../publicApi";
import { clearSession, type Session } from "../storage";
import { Card, EmptyState, LastUpdated, RetryCard, SegmentedTabs, colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";

// Guild tab, Members part (December 2026): everyone in the guild as the game's roster shows it (an officer's or member's addon reads it),
// with class, level, rank, when the game last saw them, and whether they linked the character on Guilded (main or alt). Tap a member
// for their public numbers. Members of this guild only. Page review 6 (22 Dec 2026): one row per person with their alts folded under
// the main, a summary line whose parts filter the list, the filters behind one button, "away 30+ days" for officers, and the guild
// info (rank, last seen, alts) at the top of the page a tap opens.

const words = {
  summary: { en: "{n} members", fr: "{n} membres" },
  today: { en: "{n} seen today", fr: "{n} vus aujourd'hui" },
  notOn: { en: "{n} not on Guilded", fr: "{n} pas sur Guilded" },
  away: { en: "{n} away 30+ days", fr: "{n} absents 30+ jours" },
  filters: { en: "Filters", fr: "Filtres" },
  filtersOn: { en: "Filters ({n})", fr: "Filtres ({n})" },
  onGuilded: { en: "On Guilded", fr: "Sur Guilded" },
  offGuilded: { en: "Not on Guilded", fr: "Pas sur Guilded" },
  awayChip: { en: "Away 30+ days", fr: "Absents 30+ jours" },
  clearAll: { en: "Clear filters", fr: "Effacer les filtres" },
  alts: { en: "+{n} alts", fr: "+{n} rerolls" }, alts1: { en: "+1 alt", fr: "+1 reroll" },
  hideAlts: { en: "Hide alts", fr: "Masquer les rerolls" },
  guildInfo: { en: "IN THE GUILD", fr: "DANS LA GUILDE" },
  altsOf: { en: "Alts", fr: "Rerolls" },
  intro: { en: "Everyone in the guild, as the game's roster was last read by a member's addon. Tap someone for their dungeon and duel numbers.", fr: "Tout le monde dans la guilde, selon la dernière lecture de la liste de guilde par l'addon d'un membre. Touche quelqu'un pour voir ses chiffres de donjons et de duels." },
  search: { en: "Search a name or a rank", fr: "Cherche un nom ou un rang" },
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
  { name: "Aldric Stone", level: 60, className: "Warrior", rank: "Guild Master", rankIndex: 0, lastOnlineAt: null, linked: "main", mainName: null, mine: false, raidRole: "TANK", professions: ["Blacksmithing", "Mining"] },
  { name: "Mira Vale", level: 60, className: "Priest", rank: "Officer", rankIndex: 1, lastOnlineAt: null, linked: "main", mainName: null, mine: true, spec: "Holy", professions: ["Tailoring", "Enchanting"] },
  { name: "Tobin Reed", level: 52, className: "Rogue", rank: "Member", rankIndex: 3, lastOnlineAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), linked: "alt", mainName: "Mira Vale", mine: true },
  { name: "Sela Moon", level: 38, className: "Druid", rank: "Initiate", rankIndex: 4, lastOnlineAt: new Date(Date.now() - 6 * 86_400_000).toISOString(), linked: null, mainName: null, mine: false },
  { name: "Brann Ash", level: 44, className: "Hunter", rank: "Member", rankIndex: 3, lastOnlineAt: new Date(Date.now() - 41 * 86_400_000).toISOString(), linked: "main", mainName: null, mine: false }
] };

/** `session` null: the sample guild. `origin`: where the public character numbers come from. `officer`: shows "away 30+ days". */
export function MembersScreen({ lang, session, origin, officer = false }: { lang: Lang; session: Session | null; origin: string; officer?: boolean }) {
  const feed = useCachedResource<GuildRoster>(session ? guildCacheKey(session.guildDiscordId, "roster") : "sample.roster", async () => {
    if (!session) return SAMPLE;
    try { return parseGuildRoster(await new GuildedClient(session.apiOrigin, session.companionCredential).guildRoster(session.guildDiscordId)); }
    catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isRoster);
  useOnPull(feed.reload);
  const [filters, setFilters] = useState<PeopleFilters>(noPeopleFilters);
  const [panel, setPanel] = useState(false);
  const [sort, setSort] = useState<MemberSort>("rank");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ member: GuildMember; person: Person } | null>(null);
  const data = feed.data;
  const now = Date.now();
  const set = (next: Partial<PeopleFilters>) => { setFilters({ ...filters, ...next }); setShown(PAGE); };
  if (picked) {
    const { member, person } = picked;
    const others = [person.lead, ...person.alts].filter((m) => m.name !== member.name);
    const header = <Card>
      <Text style={common.label}>{w("guildInfo", lang)}</Text>
      <Text style={common.body}>{[member.rank, lastSeenText(member, lang, now), status(member, lang)].filter(Boolean).join(" · ")}</Text>
      {others.length ? <>
        <Text style={[common.muted, { marginTop: 8 }]}>{w("altsOf", lang)}</Text>
        <View style={common.chips}>{others.map((m) => <Pressable key={m.name} onPress={() => setPicked({ member: m, person })} accessibilityRole="button" style={common.chip}>
          <Text style={[common.chipText, { color: classColor(m.className) }]}>{m.name}{m.level ? ` · ${m.level}` : ""}</Text>
        </Pressable>)}</View>
      </> : null}
    </Card>;
    return <CharacterPage key={member.name} lang={lang} origin={origin} name={member.name} className={member.className} level={member.level} onBack={() => setPicked(null)} backLabel={w("back", lang)} header={header} />;
  }
  const people = data ? filterPeople(data, officer ? filters : { ...filters, seen: filters.seen === "away" ? null : filters.seen }, sort, now) : [];
  const summary = data ? rosterSummary(data, now) : null;
  const classes = data ? classesIn(data) : [];
  const inPanel = panelCount(officer ? filters : { ...filters, seen: null });
  const chip = (on: boolean, label: string, onPress: () => void, color?: string) => <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[common.chip, on && common.chipOn]}>
    <Text style={[common.chipText, color && !on ? { color } : null, on && common.chipTextOn]}>{label}</Text>
  </Pressable>;
  // The summary line: each part filters the list, and the count of members clears those taps.
  const part = (on: boolean, label: string, onPress: () => void) => <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={6} style={{ minHeight: 32, justifyContent: "center" }}>
    <Text style={[common.muted, on && { color: colors.gold, fontWeight: "700" }]}>{label}</Text>
  </Pressable>;
  const dot = (key: string) => <Text key={key} style={common.muted}>·</Text>;
  const row = (m: GuildMember, person: Person, alt = false) => <Pressable key={m.name} onPress={() => setPicked({ member: m, person })} accessibilityRole="button"
    accessibilityLabel={[m.name, classLabel(m.className, lang), m.level ? `${t(lang, "level")} ${m.level}` : null, m.rank, lastSeenText(m, lang, now)].filter(Boolean).join(", ")}
    style={[common.row, alt && { paddingLeft: 16, borderTopWidth: 0, paddingVertical: 8 }]}>
    <View style={{ flex: 1 }}>
      <Text style={[common.body, { color: classColor(m.className), fontWeight: "600" }]}>{m.name}{m.mine ? <Text style={common.muted}> · {w("you", lang)}</Text> : null}</Text>
      <Text style={common.muted}>{[roleText(m), m.level ? `${t(lang, "level")} ${m.level}` : null, classLabel(m.className, lang), alt ? null : m.rank].filter(Boolean).join(" · ")}</Text>
      {m.professions?.length ? <Text style={common.muted} numberOfLines={1}>🔨 {m.professions.map((p) => professionLabel(p, lang)).join(", ")}</Text> : null}
      {alt ? null : <Text style={common.muted}>{[lastSeenText(m, lang, now), status(m, lang)].join(" · ")}</Text>}
    </View>
    <Text style={common.muted}>›</Text>
  </Pressable>;
  return <>
    {summary && summary.people > 0 ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {part(!filters.seen && !filters.linked, w("summary", lang).replace("{n}", String(summary.people)), () => set({ seen: null, linked: null }))}
      {dot("d1")}{part(filters.seen === "today", w("today", lang).replace("{n}", String(summary.today)), () => set({ seen: filters.seen === "today" ? null : "today" }))}
      {dot("d2")}{part(filters.linked === "no", w("notOn", lang).replace("{n}", String(summary.notLinked)), () => set({ linked: filters.linked === "no" ? null : "no" }))}
      {officer ? <>{dot("d3")}{part(filters.seen === "away", w("away", lang).replace("{n}", String(summary.away)), () => { set({ seen: filters.seen === "away" ? null : "away" }); if (filters.seen !== "away") setSort("seen"); })}</> : null}
    </View> : <Text style={common.muted}>{w("intro", lang)}</Text>}
    {session ? <LastUpdated lang={lang} savedAt={data?.readAt ? Date.parse(data.readAt) : feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {!data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />
      : !data ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
      : data.members.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} />
      : <>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput value={filters.search} onChangeText={(search) => set({ search })} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
            style={[common.input, { flex: 1 }]} autoCorrect={false} autoCapitalize="none" accessibilityLabel={w("search", lang)} />
          <Pressable onPress={() => setPanel(!panel)} accessibilityRole="button" accessibilityState={{ expanded: panel }} style={[common.chip, (panel || inPanel > 0) && common.chipOn, { minHeight: 44, justifyContent: "center" }]}>
            <Text style={[common.chipText, (panel || inPanel > 0) && common.chipTextOn]}>{inPanel ? w("filtersOn", lang).replace("{n}", String(inPanel)) : w("filters", lang)}</Text>
          </Pressable>
        </View>
        {panel ? <View>
          <View style={common.chips}>
            {chip(filters.linked === "yes", w("onGuilded", lang), () => set({ linked: filters.linked === "yes" ? null : "yes" }))}
            {chip(filters.linked === "no", w("offGuilded", lang), () => set({ linked: filters.linked === "no" ? null : "no" }))}
            {officer ? chip(filters.seen === "away", w("awayChip", lang), () => set({ seen: filters.seen === "away" ? null : "away" })) : null}
          </View>
          <View style={common.chips}>
            {chip(filters.className === null, w("all", lang), () => set({ className: null }))}
            {classes.map((name) => chip(filters.className === name, classLabel(name, lang), () => set({ className: filters.className === name ? null : name }), classColor(name)))}
          </View>
          {inPanel || filters.seen ? <Pressable onPress={() => set({ className: null, linked: null, seen: null })} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={common.textButtonLabel}>{w("clearAll", lang)}</Text>
          </Pressable> : null}
        </View> : null}
        <SegmentedTabs options={(["rank", "name", "level", "seen"] as const).map((value) => ({ value, label: w(value, lang) }))} value={sort} onChange={setSort} />
        {people.length === 0 ? <Text style={common.muted}>{w("none", lang)}</Text> : people.slice(0, shown).map((person) => <View key={person.lead.name}>
          {row(person.lead, person)}
          {person.alts.length ? <Pressable onPress={() => setOpen(open === person.lead.name ? null : person.lead.name)} accessibilityRole="button" accessibilityState={{ expanded: open === person.lead.name }}
            hitSlop={4} style={{ minHeight: 36, justifyContent: "center", paddingLeft: 16 }}>
            <Text style={common.textButtonLabel}>{open === person.lead.name ? w("hideAlts", lang) : person.alts.length === 1 ? w("alts1", lang) : w("alts", lang).replace("{n}", String(person.alts.length))}</Text>
          </Pressable> : null}
          {open === person.lead.name ? person.alts.map((alt) => row(alt, person, true)) : null}
        </View>)}
        {people.length > shown ? <Pressable onPress={() => setShown(shown + PAGE)} accessibilityRole="button" style={common.secondary}>
          <Text style={common.secondaryText}>{w("more", lang).replace("{n}", String(Math.min(PAGE, people.length - shown)))}</Text>
        </Pressable> : null}
      </>}
  </>;
}

/** The role icon (item 4), or nothing when the bot did not send one. */
function roleText(m: GuildMember): string | null {
  const role = memberRole(m);
  return role ? ROLE_ICON[role] : null;
}

/** Main, alt of someone, or not on Guilded. */
function status(m: GuildMember, lang: Lang): string {
  return m.linked === "main" ? w("main", lang) : m.linked === "alt" ? (m.mainName ? w("alt", lang).replace("{name}", m.mainName) : w("altBare", lang)) : w("notLinked", lang);
}
