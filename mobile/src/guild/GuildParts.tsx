import { RaidAnswer } from "./RaidAnswer";
import { ShareButton } from "../v1/quick/ShareButton";
import { raidShareMessage, raidShareUrl } from "../v1/quick/share";
import { ReserveForm } from "./ReserveForm";
import type { Session } from "../storage";
import { signable, type Choice, type MySignup, type RaidRoleName } from "../signups";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { discordEventLink, withMine, type CoreBoard, type HubView, type ManageView, type StandingsView } from "../api";
import { classLabel, formatPr, formatWhen, lootModeLabel, roleLabel, shownEdition, specClassLabel, t, type Lang } from "../i18n";
import { classesOf, filterCharacters, filterStandings, filtersActive, noFilters, type CharacterSort, type RosterFilters, type StandingSort } from "../rosterFilter";
import { EmptyState, colors, shownName } from "../ui";
import { common } from "../ui/common";
import { RosterControls } from "./RosterControls";
import { OfficerRaid } from "./OfficerRaid";
import { countPlayers, countSignups, countsLine } from "../raidCounts";
import { raidCalendarLink, type CalendarRaid } from "../calendar";

const CHARACTER_SORTS = [{ value: "name", label: "sortName" }, { value: "level", label: "sortLevel" }] as const;
const STANDING_SORTS = [{ value: "pr", label: "sortPr" }, { value: "ep", label: "sortEp" }, { value: "name", label: "sortName" }] as const;
/** Search and filters appear once a list is long enough to need them. */
const CONTROLS_FROM = 4;

// The roster (characters and reserves) and raids sections of the Guild tab. Moved from GuildScreen unchanged.

export function Characters({ lang, hub, error }: { lang: Lang; hub: HubView | null; error?: string }) {
  const [filters, setFilters] = useState<RosterFilters>(noFilters);
  const [sort, setSort] = useState<CharacterSort>("name");
  if (error) return <Text style={common.error}>{error}</Text>;
  if (!hub) return null;
  const shown = hub.characters.length >= CONTROLS_FROM ? filterCharacters(hub.characters, filters, sort) : hub.characters;
  return <>
    {hub.battleNet !== null ? <Text style={common.muted}>{t(lang, "battleNet")}: {hub.battleNet ? t(lang, "linked") : t(lang, "notLinked")}{hub.battleTag ? ` · ${hub.battleTag}` : ""}</Text> : null}
    {hub.characters.length >= CONTROLS_FROM ? <RosterControls lang={lang} search={filters.search} onSearch={(search) => setFilters({ ...filters, search })}
      classes={classesOf(hub.characters)} className={filters.className} onClass={(className) => setFilters({ ...filters, className })}
      role={filters.role} onRole={(role) => setFilters({ ...filters, role })} sorts={CHARACTER_SORTS} sort={sort} onSort={setSort} /> : null}
    {hub.characters.length === 0 ? <EmptyState art="guild" message={t(lang, "noCharacters")} /> : shown.length === 0 && filtersActive(filters) ? <Text style={common.muted}>{t(lang, "noMatches")}</Text> : shown.map((character) => <View key={character.id} style={common.hero} accessible accessibilityLabel={[shownName(character), classLabel(character.className, lang), character.level ? `${t(lang, "level")} ${character.level}` : null, character.realm].filter(Boolean).join(", ")}>
      <View style={common.titleRow}>
        <Text style={[common.heroTitle, { flexShrink: 1 }]}>{shownName(character)}</Text>
        <Text style={common.pill}>{character.isMain ? t(lang, "main") : classLabel(character.className, lang)}</Text>
      </View>
      {/* UX audit 6 Dec: three short lines instead of six (class and level, where and which rank, raid teams). */}
      <Text style={common.muted}>{[`${specClassLabel(character.spec, character.className, lang)}${character.level ? ` · ${t(lang, "level")} ${character.level}` : ""}`, character.realm, shownEdition(character.edition)].filter(Boolean).join(" · ")}</Text>
      <Text style={common.body}>{[character.rank ? `${t(lang, "rank")}: ${character.rank}` : t(lang, "noRank"), character.guildName ? `${character.guildName}${character.current ? "" : ` (${t(lang, "otherServer")})`}` : null].filter(Boolean).join(" · ")}</Text>
      {character.cores.length ? <Text style={common.body}>{character.cores.map((core) => [core.name, roleLabel(core.role, lang), core.bench ? t(lang, "bench") : null, core.trial ? t(lang, "trial") : null, core.backup ? t(lang, "backup") : null].filter(Boolean).join(" · ")).join("\n")}</Text> : null}
    </View>)}
  </>;
}

export function Reserves({ lang, hub, error, session, onChanged }: { lang: Lang; hub: HubView | null; error?: string; session?: Session | null; onChanged?: () => void }) {
  if (error) return <Text style={common.error}>{error}</Text>;
  if (!hub) return null;
  const reserves = hub.reserves;
  const soft = reserves.cores.filter((core) => core.lootMode === "RESERVE");
  return <>
    <View style={common.hero}>
      <Text style={[common.label, { marginTop: 0 }]}>{t(lang, "whereToReserve")}</Text>
      <Text style={common.muted}>{t(lang, "reservesIntro")}</Text>
      {soft.length ? <Text style={common.body}>{t(lang, "coresUsing")}: {soft.map((core) => `${core.name} (${t(lang, "perPlayer", { count: core.reservesPerPlayer ?? 0 })})`).join(", ")}</Text> : <Text style={common.muted}>{t(lang, "noSoftReserveCores")}</Text>}
    </View>
    {session && reserves.remote ? <ReserveForm lang={lang} hub={hub} session={session} onChanged={onChanged} /> : null}
    {!reserves.list?.active ? <EmptyState art="runs" boxed message={t(lang, "noReserveList")} /> : <View style={common.hero}>
      <View style={common.titleRow}>
        <Text style={[common.heroTitle, { flexShrink: 1 }]}>{reserves.list.title || t(lang, "reserves")}</Text>
        <Text style={common.pill}>{reserves.list.open ? t(lang, "reserveOpen") : t(lang, "reserveLocked")}</Text>
      </View>
      <Text style={common.body}>{t(lang, "yourReserves")}: {reserves.mineCount}</Text>
      {reserves.items.length === 0 ? <Text style={common.muted}>{t(lang, "nobodyReserved")}</Text> : reserves.items.slice(0, 40).map((item) => <View key={item.itemName} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{item.mine ? "★ " : ""}{item.itemName}</Text>
        <Text style={common.muted}>{item.characters.join(", ")}</Text>
      </View>)}
    </View>}
  </>;
}

export function Raids({ shareGuild, lang, hub, manage, standings, error, answers, onAnswer, onLate, onLead, offerRaidId, offer, preview = false, focusRaidId = null, officerSession = null }: {
  lang: Lang; hub: HubView | null; manage: ManageView | null; standings: StandingsView | null; error?: string;
  /** My answer per raid id and the way to give one (not given: the buttons stay off, e.g. a personal sign-in). */
  answers?: Record<string, MySignup>; onAnswer?: (raidId: string, choice: Choice, role?: RaidRoleName) => Promise<MySignup>; preview?: boolean;
  /** "Running late" on a raid I answered. */
  onLate?: (raidId: string, late: boolean) => Promise<MySignup>;
  onLead?: (raidId: string, lead: boolean) => Promise<MySignup>;
  /** The reminder offer, shown under the raid just answered "I'm in". */
  offerRaidId?: string | null; offer?: ReactNode;
  /** The raid a tapped push named (new raid, reminder, "not answered"): shown first, with its answer buttons. */
  focusRaidId?: string | null;
  /** Officers and raid leaders: the sign-in that loads each raid's sign-ups and sends a reminder (the server checks the role again). */
  officerSession?: Session | null;
  /** The server's Discord id: each raid then gets a Share button (a guildedwow.com/app link that opens it). */
  shareGuild?: string;
}) {
  // Only bot-made raids have a sign-up list; the sample guild answers on the phone itself.
  const answerable = (id: string) => Boolean(onAnswer) && (preview || signable(id));
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<StandingSort>("pr");
  if (error && !standings) return <Text style={common.error}>{error}</Text>;
  if (!standings) return error ? <Text style={common.error}>{error}</Text> : null;
  const mine = withMine(standings.standings, (hub?.characters ?? []).filter((character) => character.current));
  const searching = mine.length >= CONTROLS_FROM;
  // Your own characters come first when nobody is searching or sorting; a search shows every match.
  const rows = searching && (search.trim() || sort !== "pr") ? filterStandings(mine, search, sort).slice(0, 50) : [...mine.filter((row) => row.mine), ...mine.filter((row) => !row.mine)].slice(0, 20);
  const next = standings.nextRaid;
  const focused = focusRaidId ? standings.raids.find((raid) => raid.id === focusRaidId) ?? null : null;
  const shareRaid = (id: string, title: string) => {
    const link = shareGuild ? raidShareUrl(shareGuild, id) : null;
    return link ? <ShareButton lang={lang} message={raidShareMessage(title, link, lang)} url={link} /> : null;
  };
  const officerTools = (id: string) => officerSession && signable(id) ? <OfficerRaid lang={lang} session={officerSession} raidId={id} /> : null;
  // The next raid is drawn in full above; the Upcoming list holds the others only (UX audit 6 Dec: it was listed twice).
  const later = standings.raids.filter((raid) => raid.id !== next?.id);
  // "Add to calendar" opens a filled-in event the member saves themselves (audit 3 Dec: raid night view).
  const whenLine = (raid: Omit<CalendarRaid, "guildName" | "discordLink">, note: string | undefined) => {
    const url = raidCalendarLink({ ...raid, guildName: standings.guildName, discordLink: note ? discordEventLink(note) : null }, lang);
    return <View style={common.titleRow}>
      <Text style={[common.muted, { flex: 1 }]}>{formatWhen(raid.at, lang)}{raid.core ? ` · ${raid.core}` : ""}</Text>
      {url ? <Pressable onPress={() => void Linking.openURL(url).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${t(lang, "addCalendar")}: ${raid.title}`} hitSlop={8}><Text style={common.textButtonLabel}>{t(lang, "addCalendar")}</Text></Pressable> : null}
    </View>;
  };
  return <>
    {focusRaidId ? <View style={[common.hero, { borderColor: colors.gold }]} accessibilityLiveRegion="polite">
      <Text style={common.label}>{t(lang, "raidFromAlert")}</Text>
      {!focused ? <Text style={common.muted}>{t(lang, "raidGone")}</Text> : <>
        <Text style={common.heroTitle}>{focused.title}</Text>
        {whenLine(focused, focused.note)}
        {focused.signups ? <Text style={common.muted}>{countsLine(countSignups(focused.signups), lang)}</Text> : null}
        {shareRaid(focused.id, focused.title)}
        {onAnswer && answerable(focused.id) ? <RaidAnswer lang={lang} raidId={focused.id} mine={answers?.[focused.id]} onAnswer={onAnswer} {...(onLate ? { onLate } : {})} {...(onLead ? { onLead } : {})} /> : null}
        {offerRaidId === focused.id ? offer : null}
        {officerTools(focused.id)}
      </>}
    </View> : null}
    <Text style={common.intro}>{t(lang, "raidIntro")}</Text>
    <View style={common.hero}>
      <Text style={common.label}>{t(lang, "nextRaid")}</Text>
      {!next ? <Text style={common.muted}>{t(lang, "noNextRaid")}</Text> : <>
        <Text style={common.heroTitle}>{next.title}</Text>
        {whenLine({ title: next.title, at: next.scheduledAt, core: next.core }, standings.raids.find((raid) => raid.id === next.id)?.note)}
        <Text style={common.body}>{countsLine(countPlayers(next.players, next.maybe), lang)}</Text>
        {shareRaid(next.id, next.title)}
        {next.players.map((player) => <Text key={`${player.name}-${player.role}`} style={common.muted}>{player.name} · {roleLabel(player.role, lang)}</Text>)}
        {next.maybe.length ? <Text style={common.muted}>{t(lang, "maybe")}: {next.maybe.join(", ")}</Text> : null}
        {onAnswer && answerable(next.id) && next.id !== focused?.id ? <RaidAnswer lang={lang} raidId={next.id} mine={answers?.[next.id]} onAnswer={onAnswer} {...(onLate ? { onLate } : {})} {...(onLead ? { onLead } : {})} /> : null}
        {offerRaidId === next.id && next.id !== focused?.id ? offer : null}
        {next.id !== focused?.id ? officerTools(next.id) : null}
      </>}
    </View>
    <Text style={common.label}>{t(lang, "upcoming")}</Text>
    {later.length === 0 ? <Text style={common.muted}>{t(lang, "noUpcoming")}</Text> : later.map((raid) => {
      const link = discordEventLink(raid.note);
      return <View key={raid.id} style={common.row}>
        <View style={{ flex: 1 }}>
          <View style={common.titleRow}>
            <Text style={[common.body, { flex: 1 }]}>{raid.title}</Text>
            {link ? <Pressable onPress={() => void Linking.openURL(link).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${t(lang, "openDiscord")}: ${raid.title}`} hitSlop={8}><Text style={common.textButtonLabel}>{t(lang, "openDiscord")}</Text></Pressable> : null}
          </View>
          {whenLine(raid, raid.note)}
          {raid.signups ? <Text style={common.muted}>{countsLine(countSignups(raid.signups), lang)}</Text> : null}
          {shareRaid(raid.id, raid.title)}
          {onAnswer && answerable(raid.id) && raid.id !== focused?.id ? <RaidAnswer lang={lang} raidId={raid.id} mine={answers?.[raid.id]} onAnswer={onAnswer} {...(onLate ? { onLate } : {})} {...(onLead ? { onLead } : {})} /> : null}
          {offerRaidId === raid.id && raid.id !== focused?.id ? offer : null}
          {raid.id !== focused?.id ? officerTools(raid.id) : null}
        </View>
      </View>;
    })}
    <Text style={common.label}>{t(lang, "standings")}</Text>
    {searching ? <RosterControls lang={lang} search={search} onSearch={setSearch} sorts={STANDING_SORTS} sort={sort} onSort={setSort} /> : null}
    {rows.length ? <View style={[common.row, { borderTopWidth: 0, paddingVertical: 4 }]} accessible={false}>
      <Text style={[common.muted, { flex: 1 }]}>{t(lang, "character")}</Text>
      <Text style={common.muted}>EP / GP · PR</Text>
    </View> : null}
    {rows.length === 0 ? (search.trim() ? <Text style={common.muted}>{t(lang, "noMatches")}</Text> : <EmptyState art="runs" boxed message={t(lang, "noStandings")} />) : rows.map((row) => <View key={row.character} style={common.row} accessible accessibilityLabel={`${row.mine ? `${t(lang, "you")}, ` : ""}${row.character}, EP ${row.ep}, GP ${row.gp}, ${formatPr(row.pr)}`}>
      <Text style={[common.body, { flex: 1 }]}>{row.mine ? `${t(lang, "you")} · ` : ""}{row.character}</Text>
      <Text style={common.muted}>{row.ep} / {row.gp} · {formatPr(row.pr)}</Text>
    </View>)}
    {(manage?.cores ?? []).filter((core) => core.rows.length > 0).map((core) => <CoreList key={core.id} lang={lang} core={core} />)}
  </>;
}

function CoreList({ lang, core }: { lang: Lang; core: CoreBoard }) {
  return <View style={common.hero}>
    <Text style={common.heroTitle}>{core.name}</Text>
    <Text style={common.muted}>{lootModeLabel(core.lootMode, lang)}</Text>
    {core.rows.slice(0, 12).map((row) => <View key={`${core.id}-${row.name}`} style={common.row}>
      <Text style={[common.body, { flex: 1 }]}>{row.rank}. {row.me ? `${t(lang, "you")} · ` : ""}{row.name}</Text>
      <Text style={common.muted}>{formatPr(row.pr)}</Text>
    </View>)}
  </View>;
}
