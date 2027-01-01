import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, Switch, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, readGroupDrafts, readGroupFilters, saveGroupDrafts, saveGroupFilters, type Session } from "../../storage";
import { addDraft, draftOf, dungeonChoices, myGroups, neededRoles, parseDrafts, parseSavedFilters, ROLE_COLOR, ROLE_MARK, type PostDraft, type SavedFilter } from "./groupsExtras";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { groupShareMessage, groupShareUrl } from "../quick/share";
import { ShareButton } from "../quick/ShareButton";
import { useCachedResource } from "../../useCachedResource";
import { LIVE_WAIT_S, NO_FILTER, RULESETS, SAMPLE_GROUPS, defaultCharacter, finderList, isGroupsData, isUnchanged, levelText, memberDetail, openRoles, parseGroups, ROLES,
  type Activity, type FinderFilter, type Filter, type GroupRow, type GroupsData, type PugRow, type Role, type Ruleset } from "./groups";

// Guild tab > Groups (phone 1.0; a tab of its own since 28 Dec 2026): the open dungeon and PvP groups of the guild (the same posts as the Discord group finder),
// the cross-guild PUG board when the guild takes part, join or leave with one of my characters and a role, and post a group.
// Routes: GET /api/v1/me/groups, POST /api/v1/me/groups/join | leave | create.
// Live dungeon finder stage 1 (1.3.0): "Playing as" picks the character; only the groups it could join show (the server decides, the
// same rules for Discord), with each player's timing rating (⏱) and role grade (★). While the screen is open it long-polls the list
// (?since=etag&wait=10), so joins and new groups show within seconds. A character whose realm does not say its ruleset is asked once
// (POST /api/v1/me/groups/ruleset). "Notify me" saves the filter for the "a group fits me" push (POST /api/v1/me/groups/filter).

const words = {
  intro: { en: "Open groups in your guild, the same as the group finder in Discord.", fr: "Les groupes ouverts de ta guilde, les mêmes que dans le groupe de recherche Discord." },
  all: { en: "All", fr: "Tous" }, dungeon: { en: "Dungeons", fr: "Donjons" }, pvp: { en: "PvP", fr: "PvP" },
  none: { en: "No open groups. Post one!", fr: "Aucun groupe ouvert. Publie-en un !" },
  failed: { en: "The groups are unavailable right now.", fr: "Les groupes sont indisponibles pour le moment." },
  unavailable: { en: "This Guilded server does not offer groups on the phone yet.", fr: "Ce serveur Guilded n'offre pas encore les groupes sur le téléphone." },
  waiting: { en: "waiting", fr: "en attente" }, started: { en: "started", fr: "commencé" },
  you: { en: "You are in as {role}.", fr: "Tu es inscrit comme {role}." }, youWait: { en: "You are on the waitlist as {role}.", fr: "Tu es sur la liste d'attente comme {role}." },
  mine: { en: "Yours", fr: "À toi" },
  join: { en: "Join", fr: "Rejoindre" }, change: { en: "Change role", fr: "Changer de rôle" }, leave: { en: "Leave", fr: "Quitter" }, cancel: { en: "Cancel", fr: "Annuler" },
  character: { en: "CHARACTER", fr: "PERSONNAGE" }, role: { en: "ROLE", fr: "RÔLE" },
  noChars: { en: "Link a character first to join a group.", fr: "Lie d'abord un personnage pour rejoindre un groupe." },
  joined: { en: "You joined the group.", fr: "Tu as rejoint le groupe." }, joinedWait: { en: "The role is full. You are on the waitlist.", fr: "Le rôle est plein. Tu es sur la liste d'attente." },
  left: { en: "You left the group.", fr: "Tu as quitté le groupe." }, posted: { en: "Group posted in Discord.", fr: "Groupe publié dans Discord." },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failedSend: { en: "That did not work.", fr: "Ça n'a pas fonctionné." },
  post: { en: "Post a group", fr: "Publier un groupe" }, type: { en: "TYPE", fr: "TYPE" },
  what: { en: "Dungeon", fr: "Donjon" }, whatPvp: { en: "Name (optional)", fr: "Nom (facultatif)" },
  when: { en: "When (default: now)", fr: "Quand (par défaut : maintenant)" }, note: { en: "Note, like what you need", fr: "Note, par exemple ce qu'il te faut" },
  size: { en: "Group size", fr: "Taille du groupe" }, myRole: { en: "MY ROLE", fr: "MON RÔLE" }, send: { en: "Post", fr: "Publier" },
  DUNGEON: { en: "Dungeon", fr: "Donjon" }, BATTLEGROUND: { en: "Battleground", fr: "Champ de bataille" }, ARENA: { en: "Arena", fr: "Arène" }, WORLDPVP: { en: "World PvP", fr: "PvP en monde ouvert" },
  TANK: { en: "Tank", fr: "Tank" }, HEALER: { en: "Healer", fr: "Soigneur" }, DPS: { en: "DPS", fr: "DPS" },
  pugs: { en: "PUGS FROM OTHER GUILDS", fr: "JOUEURS EXTERNES RECHERCHÉS" }, pugHost: { en: "Raid of {guild}", fr: "Raid de {guild}" },
  pugSpots: { en: "Open spots", fr: "Places ouvertes" }, pugSent: { en: "Sign-up sent. Their officers decide.", fr: "Inscription envoyée. Leurs officiers décident." },
  pugPending: { en: "Sign-up sent as {role}, waiting for their officers.", fr: "Inscription envoyée comme {role}, en attente de leurs officiers." },
  pugAccepted: { en: "Accepted as {role}.", fr: "Accepté comme {role}." }, pugDeclined: { en: "Declined.", fr: "Refusé." },
  pugSign: { en: "Sign up", fr: "S'inscrire" }, pugWithdraw: { en: "Withdraw", fr: "Retirer" },
  playingAs: { en: "PLAYING AS", fr: "JE JOUE" }, yourGuild: { en: "YOUR GUILD", fr: "TA GUILDE" }, guildBadge: { en: "Guild", fr: "Guilde" },
  live: { en: "Live: updates by itself.", fr: "En direct : se met à jour tout seul." },
  noneFit: { en: "No open group fits {name} right now. Post one!", fr: "Aucun groupe ouvert ne convient à {name} pour l'instant. Publie-en un !" },
  rulesetAsk: { en: "Which ruleset is {name} on?", fr: "Sur quel type de royaume joue {name} ?" },
  rulesetWhy: { en: "The game doesn't say any more. Asked once, so you only see groups you can join.", fr: "Le jeu ne le dit plus. Demandé une seule fois, pour ne voir que les groupes que tu peux rejoindre." },
  normal: { en: "Normal", fr: "Normal" }, rp: { en: "RP", fr: "RP" }, rppvp: { en: "RP-PvP", fr: "RP-PvP" },
  rulesetSaved: { en: "Saved.", fr: "Enregistré." },
  filters: { en: "Filters", fr: "Filtres" }, needRole: { en: "NEEDS", fr: "CHERCHE" }, anyRole: { en: "Any", fr: "Tous" },
  dungeonWord: { en: "Dungeon (any)", fr: "Donjon (tous)" }, minRating: { en: "Min. rating", fr: "Score min." }, minGrade: { en: "Min. role grade", fr: "Note de rôle min." },
  notify: { en: "Notify me of new groups like these", fr: "M'avertir des nouveaux groupes comme ceux-ci" },
  notifyOn: { en: "You'll get a push when a group like these is posted.", fr: "Tu recevras une notification quand un groupe comme ceux-ci sera publié." },
  notifyOff: { en: "Stop these pushes", fr: "Arrêter ces notifications" }, notifyStopped: { en: "Pushes for new groups stopped.", fr: "Notifications des nouveaux groupes arrêtées." },
  wants: { en: "Leader asks", fr: "Le chef demande" }, wantsRating: { en: "rating {n}+", fr: "score {n}+" }, wantsGrade: { en: "role grade {n}+", fr: "note de rôle {n}+" },
  voiceOptional: { en: "voice optional", fr: "vocal facultatif" }, hardcore: { en: "Hardcore", fr: "Hardcore" }, leader: { en: "leader", fr: "chef" },
  scores: { en: "⏱ timing rating · ★ role grade", fr: "⏱ score de temps · ★ note de rôle" },
  askRating: { en: "Minimum rating (optional)", fr: "Score minimum (facultatif)" }, askGrade: { en: "Minimum role grade, 1-100 (optional)", fr: "Note de rôle minimum, 1-100 (facultatif)" },
  askVoice: { en: "Voice is optional", fr: "Le vocal est facultatif" },
  // Page review 8 (22 Dec 2026).
  myGroups: { en: "MY GROUPS", fr: "MES GROUPES" }, needs: { en: "Needs", fr: "Cherche" }, full: { en: "Full", fr: "Complet" },
  again: { en: "POST AGAIN", fr: "REPUBLIER" }, pickDungeon: { en: "Pick a dungeon", fr: "Choisis un donjon" },
  watching: { en: "Notifying you: {what}", fr: "Notifications pour : {what}" }, anyGroup: { en: "any new group", fr: "tout nouveau groupe" },
  changeFilter: { en: "Change", fr: "Changer" }, stopFilter: { en: "Stop", fr: "Arrêter" },
  // Page review 36: a link or push for a group that has closed since.
  groupGone: { en: "That group has closed or filled up.", fr: "Ce groupe est fermé ou complet." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];
const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");

const PVP_ACTIVITIES: Activity[] = ["BATTLEGROUND", "ARENA", "WORLDPVP"];

export function GroupsScreen({ lang, session, focusGroup = null }: { lang: Lang; session: Session | null; focusGroup?: { id: string; n: number } | null }) {
  const [unavailable, setUnavailable] = useState(false);
  // The long poll hands a changed list to the cached resource through this ref, so reload() shows it without asking again.
  const pushed = useRef<GroupsData | null>(null);
  const feed = useCachedResource<GroupsData>(session ? guildCacheKey(session.guildDiscordId, "groups") : "sample.groups", async () => {
    if (!session) return SAMPLE_GROUPS;
    if (pushed.current) { const next = pushed.current; pushed.current = null; return next; }
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/groups?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang), missingIsNull: true });
      if (body === null) { setUnavailable(true); return { groups: [], pugs: [], pugBoard: false, characters: [] }; }
      return parseGroups(body);
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isGroupsData);
  useOnPull(feed.reload);
  const etag = feed.data?.etag ?? null;
  const reloadRef = useRef(feed.reload);
  reloadRef.current = feed.reload;
  useEffect(() => {
    // Live: while this screen is open and the app is in front, wait for the next change (the server answers within ~10 s either way).
    if (!session || !etag || unavailable) return;
    let active = true;
    let foreground = AppState.currentState === "active";
    const listener = AppState.addEventListener("change", (state) => { foreground = state === "active"; });
    void (async () => {
      const client = new GuildedClient(session.apiOrigin, session.companionCredential);
      let since = etag;
      let failures = 0;
      while (active) {
        if (!foreground) { await new Promise(resolve => setTimeout(resolve, 3_000)); continue; }
        try {
          const body = await client.v1(`/api/v1/me/groups?guild=${encodeURIComponent(session.guildDiscordId)}&since=${encodeURIComponent(since)}&wait=${LIVE_WAIT_S}`, { fallback: w("failed", lang) });
          failures = 0;
          if (!active) return;
          if (isUnchanged(body)) continue;
          const next = parseGroups(body);
          if (!next.etag) return; // an older server: no live list, pull to refresh still works
          since = next.etag;
          pushed.current = next;
          await reloadRef.current();
          return; // the new etag restarts this effect
        } catch {
          failures++;
          await new Promise(resolve => setTimeout(resolve, Math.min(60_000, 5_000 * failures)));
        }
      }
    })();
    return () => { active = false; listener.remove(); };
  }, [session, etag, unavailable, lang]);
  const [filter, setFilter] = useState<Filter>("all");
  const [finder, setFinder] = useState<FinderFilter>(NO_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [playingAs, setPlayingAs] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [character, setCharacter] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("DPS");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  // Page review 8: Post again (my last three posts) and what Notify me watches on this server, both kept on the phone.
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [draft, setDraft] = useState<PostDraft | null>(null);
  const [watching, setWatching] = useState<SavedFilter | null>(null);
  useEffect(() => {
    void readGroupDrafts().then((raw) => setDrafts(parseDrafts(raw)));
    if (session) void readGroupFilters().then((raw) => setWatching(parseSavedFilters(raw)[session.guildDiscordId] ?? null));
  }, [session]);
  const rememberFilter = (filter: SavedFilter | null) => {
    setWatching(filter);
    if (!session) return;
    void readGroupFilters().then((raw) => {
      const all = parseSavedFilters(raw);
      if (filter) all[session.guildDiscordId] = filter; else delete all[session.guildDiscordId];
      return saveGroupFilters(JSON.stringify(all));
    });
  };
  const busy = useRef(false);
  const data = feed.data;
  // Page review 36: a group finder push or a shared link opens that group (once per link, after the list loads).
  const focusDone = useRef<number | null>(null);
  useEffect(() => {
    if (!focusGroup || focusDone.current === focusGroup.n || !data) return;
    focusDone.current = focusGroup.n;
    if (data.groups.some((group) => group.id === focusGroup.id)) { setOpen(focusGroup.id); setFilter("all"); }
    else setNotice(w("groupGone", lang));
  }, [focusGroup, data]);

  const call = async (path: string, body: Record<string, unknown>, done: (answer: Record<string, unknown>) => string) => {
    if (busy.current) return;
    busy.current = true; setProblem(null); setNotice(null);
    try {
      if (!session) { setNotice(w("sample", lang)); return; }
      const answer = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(path, { method: "POST", body: { guildDiscordId: session.guildDiscordId, ...body }, fallback: w("failedSend", lang) });
      setNotice(done(typeof answer === "object" && answer !== null ? answer as Record<string, unknown> : {}));
      setOpen(null); setPosting(false);
      void feed.reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failedSend", lang)));
    } finally { busy.current = false; }
  };

  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  if (unavailable) return <EmptyState art="guild" boxed message={w("unavailable", lang)} />;

  const chosen = character ?? defaultCharacter(data.characters, role);
  const me = playingAs && data.characters.some(c => c.name === playingAs) ? playingAs : defaultCharacter(data.characters, null);
  const meRow = data.characters.find(c => c.name === me) ?? null;
  const openGroup = (group: GroupRow) => {
    setProblem(null); setNotice(null);
    if (open === group.id) { setOpen(null); return; }
    setOpen(group.id);
    const roles = openRoles(group);
    const next = group.joined?.role ?? roles[0] ?? "DPS";
    setRole(next);
    setCharacter(me ?? defaultCharacter(data.characters, next));
  };
  const chips = <T extends string>(items: readonly T[], value: T | null, set: (v: T) => void, label: (v: T) => string) => (
    <View style={common.chips}>{items.map(item => <Pressable key={item} onPress={() => set(item)} accessibilityRole="button" accessibilityState={{ selected: item === value }} style={[common.chip, item === value && common.chipOn]}>
      <Text style={[common.chipText, item === value && common.chipTextOn]}>{label(item)}</Text></Pressable>)}</View>
  );
  const picker = (roles: readonly Role[]) => <>
    {data.characters.length === 0 ? <Text style={common.muted}>{w("noChars", lang)}</Text> : <>
      <Text style={common.label}>{w("character", lang)}</Text>
      {chips(data.characters.map(c => c.name), chosen, setCharacter, name => { const c = data.characters.find(x => x.name === name); return c ? `${c.name}${c.level ? ` ${c.level}` : ""}` : name; })}
      <Text style={common.label}>{w("role", lang)}</Text>
      {chips(roles, role, setRole, r => w(r, lang))}
    </>}
  </>;
  const list = finderList(data.groups, me, { ...finder, kind: filter });
  const mineList = myGroups(list);
  const mineIds = new Set(mineList.map((g) => g.id));
  const ownGuild = list.filter(group => group.guild?.mine !== false && !mineIds.has(group.id));
  const otherGuilds = list.filter(group => group.guild?.mine === false && !mineIds.has(group.id));
  const watched: SavedFilter = { ...(filter !== "all" ? { kinds: [filter] } : {}), ...(finder.role ? { roles: [finder.role] } : {}), ...(finder.dungeon.trim() ? { dungeon: finder.dungeon.trim() } : {}) };
  const saveFilter = (on: boolean) => void call("/api/v1/me/groups/filter", on ? { filter: watched } : { filter: null },
    () => { rememberFilter(on ? watched : null); return w(on ? "notifyOn" : "notifyStopped", lang); });
  const watchText = (f: SavedFilter) => [...(f.kinds ?? []).map((k) => w(k, lang)), f.dungeon ?? null, ...(f.roles ?? []).map((r) => `${ROLE_MARK[r]} ${w(r, lang)}`)].filter(Boolean).join(" · ") || w("anyGroup", lang);

  const groupCard = (group: GroupRow) => {
    const level = levelText(group);
    const roles = openRoles(group);
    const needs = neededRoles(group);
    const wants = [group.minRating ? fill(w("wantsRating", lang), { n: String(group.minRating) }) : null, group.minGrade ? fill(w("wantsGrade", lang), { n: String(group.minGrade) }) : null, group.voiceOptional ? w("voiceOptional", lang) : null].filter(Boolean);
    return <Card key={group.id}>
        <Pressable onPress={() => openGroup(group)} accessibilityRole="button" accessibilityLabel={group.title}>
          <Text style={common.heroTitle}>{group.title}</Text>
          <Text style={common.muted}>{[group.guild?.mine ? `▌${w("guildBadge", lang)}` : group.guild?.name ?? null, w(group.activity, lang), `${group.filled}/${group.size}`, level ? `Lv ${level}` : null, group.hardcore ? w("hardcore", lang) : null, group.waiting ? `${group.waiting} ${w("waiting", lang)}` : null, group.started ? w("started", lang) : null, group.mine ? w("mine", lang) : null].filter(Boolean).join(" · ")}</Text>
          {needs ? <Text style={common.body}>{needs.length === 0 ? <Text style={{ color: colors.muted }}>{w("full", lang)}</Text> : <>
            <Text style={{ color: colors.muted }}>{w("needs", lang)}: </Text>
            {needs.map((r, i) => <Text key={r} style={{ color: ROLE_COLOR[r], fontWeight: "700" }}>{i ? ", " : ""}{ROLE_MARK[r]} {w(r, lang)}</Text>)}
          </>}</Text> : null}
          {wants.length ? <Text style={common.muted}>{w("wants", lang)}: {wants.join(", ")}</Text> : null}
          {group.members.length ? <Text style={common.body}>{group.members.map(m => { const score = memberDetail(m, lang); return `${m.name}${group.slots ? ` (${w(m.role, lang)})` : ""}${score ? ` · ${score}` : ""}${m.leader ? ` · ${w("leader", lang)}` : ""}${m.waitlisted ? ` · ${w("waiting", lang)}` : ""}`; }).join(", ")}</Text> : null}
          {group.joined ? <Text style={[common.body, { color: colors.gold }]}>{fill(w(group.joined.waitlisted ? "youWait" : "you", lang), { role: w(group.joined.role, lang) })}</Text> : null}
        </Pressable>
        {(() => { const link = session ? groupShareUrl(session.guildDiscordId, group.id) : null;
          return link ? <View style={{ alignSelf: "flex-start", marginTop: 6 }}><ShareButton lang={lang} message={groupShareMessage(group.title, link, lang)} url={link} /></View> : null; })()}
        {group.joined && open !== group.id ? <Pressable onPress={() => void call("/api/v1/me/groups/leave", { kind: group.kind, groupId: group.id }, () => w("left", lang))} accessibilityRole="button"
          accessibilityLabel={`${w("leave", lang)}, ${group.title}`} style={[common.secondary, { marginTop: 8 }]}><Text style={common.secondaryText}>{w("leave", lang)}</Text></Pressable> : null}
        {open === group.id ? <View style={{ gap: 4 }}>
          {picker(group.joined ? ROLES : roles.length ? roles : ROLES)}
          <View style={common.langRow}>
            <Pressable disabled={!chosen} onPress={() => void call("/api/v1/me/groups/join", { kind: group.kind, groupId: group.id, character: chosen, role }, a => w(a.waitlisted === true ? "joinedWait" : "joined", lang))}
              accessibilityRole="button" style={[common.primary, { flex: 1 }, !chosen && common.disabled]}><Text style={common.primaryText}>{w(group.joined ? "change" : "join", lang)}</Text></Pressable>
            {group.joined ? <Pressable onPress={() => void call("/api/v1/me/groups/leave", { kind: group.kind, groupId: group.id }, () => w("left", lang))} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}>
              <Text style={common.secondaryText}>{w("leave", lang)}</Text></Pressable> : null}
          </View>
          {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
        </View> : null}
      </Card>;
  };

  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {/* Page review 8: Post a group sits at the top, with my last posts one tap from a filled form. */}
    {posting ? <PostForm key={draft ? JSON.stringify(draft) : "new"} lang={lang} data={data} busy={busy} problem={problem} draft={draft} level={meRow?.level ?? null}
      onCancel={() => { setPosting(false); setDraft(null); setProblem(null); }}
      onSend={(body) => void call("/api/v1/me/groups/create", body, () => {
        const made = draftOf(body);
        if (made) setDrafts((now) => { const next = addDraft(now, made); void saveGroupDrafts(JSON.stringify(next)); return next; });
        setDraft(null);
        return w("posted", lang);
      })} />
      : <>
        <Pressable onPress={() => { setDraft(null); setPosting(true); setOpen(null); setProblem(null); setNotice(null); }} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("post", lang)}</Text></Pressable>
        {drafts.length ? <>
          <Text style={common.label}>{w("again", lang)}</Text>
          <View style={common.chips}>{drafts.map((d, i) => <Pressable key={i} onPress={() => { setDraft(d); setPosting(true); setOpen(null); setProblem(null); setNotice(null); }} accessibilityRole="button" style={common.chip}>
            <Text style={common.chipText}>↻ {[d.dungeon || (d.activity ? w(d.activity as Activity, lang) : w(d.kind, lang)), d.role ? `${ROLE_MARK[d.role]} ${w(d.role, lang)}` : null].filter(Boolean).join(" · ")}</Text>
          </Pressable>)}</View>
        </> : null}
      </>}
    <View style={common.chips}>
      {(["all", "dungeon", "pvp"] as Filter[]).map(f => <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: filter === f }} style={[common.chip, filter === f && common.chipOn]}>
        <Text style={[common.chipText, filter === f && common.chipTextOn]}>{w(f, lang)}</Text></Pressable>)}
    </View>
    {data.characters.length > 1 ? <>
      <Text style={common.label}>{w("playingAs", lang)}</Text>
      {chips(data.characters.map(c => c.name), me, setPlayingAs, name => { const c = data.characters.find(x => x.name === name); return c ? `${c.name}${c.level ? ` ${c.level}` : ""}${c.rating !== null ? ` ⏱${c.rating}` : ""}` : name; })}
    </> : null}
    <Pressable onPress={() => setShowFilters(!showFilters)} accessibilityRole="button" accessibilityState={{ expanded: showFilters }}><Text style={[common.body, { color: colors.gold }]}>{w("filters", lang)} {showFilters ? "▴" : "▾"}</Text></Pressable>
    {watching && session ? <View style={[common.langRow, { alignItems: "center" }]}>
      <Text style={[common.muted, { flex: 1 }]}>🔔 {fill(w("watching", lang), { what: watchText(watching) })}</Text>
      <Pressable onPress={() => setShowFilters(true)} accessibilityRole="button" hitSlop={6}><Text style={common.textButtonLabel}>{w("changeFilter", lang)}</Text></Pressable>
      <Pressable onPress={() => saveFilter(false)} accessibilityRole="button" hitSlop={6}><Text style={common.textButtonLabel}>{w("stopFilter", lang)}</Text></Pressable>
    </View> : null}
    {showFilters ? <View style={{ gap: 4 }}>
      <TextInput value={finder.dungeon} onChangeText={(dungeon) => setFinder({ ...finder, dungeon })} placeholder={w("dungeonWord", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={40} accessibilityLabel={w("dungeonWord", lang)} />
      <View style={common.chips}>{dungeonChoices(finder.dungeon, meRow?.level ?? null, 6).filter((d) => d.name !== finder.dungeon).map((d) => <Pressable key={d.name} onPress={() => setFinder({ ...finder, dungeon: d.name })}
        accessibilityRole="button" style={common.chip}><Text style={[common.chipText, d.fits && { color: colors.green }]}>{d.name} {d.min}-{d.max}</Text></Pressable>)}</View>
      <Text style={common.label}>{w("needRole", lang)}</Text>
      {chips(["ANY", ...ROLES] as const, finder.role ?? "ANY", (value) => setFinder({ ...finder, role: value === "ANY" ? null : value }), r => r === "ANY" ? w("anyRole", lang) : w(r, lang))}
      <View style={common.langRow}>
        <TextInput value={finder.minRating === null ? "" : String(finder.minRating)} onChangeText={(text) => setFinder({ ...finder, minRating: Number(text) > 0 ? Math.round(Number(text)) : null })} placeholder={w("minRating", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={[common.input, { flex: 1 }]} maxLength={4} accessibilityLabel={w("minRating", lang)} />
        <TextInput value={finder.minGrade === null ? "" : String(finder.minGrade)} onChangeText={(text) => setFinder({ ...finder, minGrade: Number(text) > 0 ? Math.min(100, Math.round(Number(text))) : null })} placeholder={w("minGrade", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={[common.input, { flex: 1 }]} maxLength={3} accessibilityLabel={w("minGrade", lang)} />
      </View>
      {session ? <View style={common.langRow}>
        <Pressable onPress={() => saveFilter(true)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("notify", lang)}</Text></Pressable>
        <Pressable onPress={() => saveFilter(false)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("notifyOff", lang)}</Text></Pressable>
      </View> : null}
    </View> : null}
    {etag ? <Text style={common.muted}>{w("live", lang)}</Text> : null}
    {notice ? <Text style={common.body} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem && !open && !posting ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}

    {meRow?.needsRuleset && session ? <Card>
      <Text style={common.heroTitle}>{fill(w("rulesetAsk", lang), { name: meRow.name })}</Text>
      <Text style={common.muted}>{w("rulesetWhy", lang)}</Text>
      {chips(RULESETS, null as Ruleset | null, (value) => void call("/api/v1/me/groups/ruleset", { character: meRow.name, ruleset: value }, () => w("rulesetSaved", lang)), r => r === "pvp" ? "PvP" : w(r, lang))}
    </Card> : null}

    {mineList.length ? <>
      <Text style={common.label}>{w("myGroups", lang)}</Text>
      {mineList.map(groupCard)}
    </> : null}
    {list.length === 0 ? <EmptyState art="guild" boxed message={me && data.groups.length ? fill(w("noneFit", lang), { name: me }) : w("none", lang)} /> : <>
      {ownGuild.length ? <Text style={common.label}>{w("yourGuild", lang)}</Text> : null}
      {ownGuild.map(groupCard)}
      {otherGuilds.map(groupCard)}
      {list.some(group => group.members.some(m => m.rating !== null || m.grade !== null)) ? <Text style={common.muted}>{w("scores", lang)}</Text> : null}
    </>}

    {data.pugBoard && data.pugs.length ? <>
      <Text style={common.label}>{w("pugs", lang)}</Text>
      {data.pugs.map(pug => <PugCard key={pug.id} pug={pug} lang={lang} open={open === pug.id} onToggle={() => { setProblem(null); setOpen(open === pug.id ? null : pug.id); setCharacter(defaultCharacter(data.characters, null)); setRole(ROLES.find(r => pug.open[r] > 0) ?? "DPS"); }}
        picker={picker(ROLES.filter(r => pug.open[r] > 0))} problem={problem}
        onSign={() => void call("/api/v1/me/groups/join", { kind: "pug", groupId: pug.id, character: chosen, role }, () => w("pugSent", lang))}
        onWithdraw={() => void call("/api/v1/me/groups/leave", { kind: "pug", groupId: pug.id }, () => w("left", lang))} canSign={Boolean(chosen)} />)}
    </> : null}

  </>;
}

function PugCard({ pug, lang, open, onToggle, picker, problem, onSign, onWithdraw, canSign }: { pug: PugRow; lang: Lang; open: boolean; onToggle: () => void; picker: React.ReactNode; problem: string | null; onSign: () => void; onWithdraw: () => void; canSign: boolean }) {
  const spots = ROLES.filter(r => pug.open[r] > 0).map(r => `${w(r, lang)} ${pug.open[r]}`).join(", ");
  const status = pug.joined ? fill(w(pug.joined.status === "ACCEPTED" ? "pugAccepted" : pug.joined.status === "DECLINED" ? "pugDeclined" : "pugPending", lang), { role: w((pug.joined.role as Role) in words ? pug.joined.role as Word : "DPS", lang) }) : null;
  return <Card>
    <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={pug.raidTitle}>
      <Text style={common.heroTitle}>{pug.raidTitle}</Text>
      <Text style={common.muted}>{fill(w("pugHost", lang), { guild: pug.guildName })} · {formatWhen(pug.scheduledAt, lang)}</Text>
      <Text style={common.body}>{w("pugSpots", lang)}: {spots || "-"}</Text>
      {pug.note ? <Text style={common.muted}>{pug.note}</Text> : null}
      {status ? <Text style={[common.body, { color: colors.gold }]}>{status}</Text> : null}
    </Pressable>
    {open ? <View>
      {pug.joined ? (pug.joined.status === "PENDING" ? <Pressable onPress={onWithdraw} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("pugWithdraw", lang)}</Text></Pressable> : null) : <>
        {picker}
        <Pressable disabled={!canSign} onPress={onSign} accessibilityRole="button" style={[common.primary, !canSign && common.disabled]}><Text style={common.primaryText}>{w("pugSign", lang)}</Text></Pressable>
      </>}
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View> : null}
  </Card>;
}

function PostForm({ lang, data, busy, problem, onCancel, onSend, draft = null, level = null }: { lang: Lang; data: GroupsData; busy: { current: boolean }; problem: string | null; onCancel: () => void;
  onSend: (body: Record<string, unknown>) => void; draft?: PostDraft | null; level?: number | null }) {
  // Page review 8: Post again opens this form filled with one of my last posts (the time starts empty, so it means now).
  const [kind, setKind] = useState<"dungeon" | "pvp">(draft?.kind ?? "dungeon");
  const [activity, setActivity] = useState<Activity>(PVP_ACTIVITIES.find((a) => a === draft?.activity) ?? "BATTLEGROUND");
  const [what, setWhat] = useState(draft?.dungeon ?? "");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState(draft?.note ?? "");
  const [size, setSize] = useState(draft?.size ? String(draft.size) : "");
  const [role, setRole] = useState<Role | null>(draft?.role ?? null);
  const [character, setCharacter] = useState<string | null>(draft?.character && data.characters.some((c) => c.name === draft.character) ? draft.character : null);
  const [minRating, setMinRating] = useState(draft?.minRating ? String(draft.minRating) : "");
  const [minGrade, setMinGrade] = useState(draft?.minGrade ? String(draft.minGrade) : "");
  const [voiceOptional, setVoiceOptional] = useState(draft?.voiceOptional === true);
  const picked = character ?? defaultCharacter(data.characters, role);
  const ready = (kind === "pvp" || what.trim().length >= 2) && (!role || Boolean(picked));
  const chips = <T extends string>(items: readonly T[], value: T | null, set: (v: T | null) => void, label: (v: T) => string, clearable = false) => (
    <View style={common.chips}>{items.map(item => <Pressable key={item} onPress={() => set(clearable && item === value ? null : item)} accessibilityRole="button" accessibilityState={{ selected: item === value }} style={[common.chip, item === value && common.chipOn]}>
      <Text style={[common.chipText, item === value && common.chipTextOn]}>{label(item)}</Text></Pressable>)}</View>
  );
  return <View style={common.hero}>
    <Text style={[common.heroTitle]}>{w("post", lang)}</Text>
    <Text style={common.label}>{w("type", lang)}</Text>
    {chips(["dungeon", "pvp"] as const, kind, v => setKind(v ?? "dungeon"), v => w(v === "dungeon" ? "DUNGEON" : "pvp", lang))}
    {kind === "pvp" ? chips(PVP_ACTIVITIES, activity, v => setActivity(v ?? "BATTLEGROUND"), v => w(v, lang)) : null}
    <TextInput value={what} onChangeText={setWhat} placeholder={w(kind === "dungeon" ? "what" : "whatPvp", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={40} accessibilityLabel={w(kind === "dungeon" ? "what" : "whatPvp", lang)} />
    {kind === "dungeon" ? <View style={common.chips} accessibilityLabel={w("pickDungeon", lang)}>
      {dungeonChoices(what, level, 6).filter((d) => d.name !== what).map((d) => <Pressable key={d.name} onPress={() => setWhat(d.name)} accessibilityRole="button" style={common.chip}>
        <Text style={[common.chipText, d.fits && { color: colors.green }]}>{d.name} {d.min}-{d.max}</Text></Pressable>)}
    </View> : null}
    <TextInput value={when} onChangeText={setWhen} placeholder={w("when", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={30} accessibilityLabel={w("when", lang)} />
    <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={60} accessibilityLabel={w("note", lang)} />
    {kind === "pvp" ? <TextInput value={size} onChangeText={setSize} placeholder={w("size", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={common.input} maxLength={2} accessibilityLabel={w("size", lang)} /> : null}
    <TextInput value={minRating} onChangeText={setMinRating} placeholder={w("askRating", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={common.input} maxLength={4} accessibilityLabel={w("askRating", lang)} />
    {kind === "dungeon" ? <TextInput value={minGrade} onChangeText={setMinGrade} placeholder={w("askGrade", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={common.input} maxLength={3} accessibilityLabel={w("askGrade", lang)} /> : null}
    <View style={common.langRow}><Text style={[common.body, { flex: 1 }]}>{w("askVoice", lang)}</Text><Switch value={voiceOptional} onValueChange={setVoiceOptional} accessibilityLabel={w("askVoice", lang)} /></View>
    {data.characters.length ? <>
      <Text style={common.label}>{w("myRole", lang)}</Text>
      {chips(ROLES, role, setRole, r => w(r, lang), true)}
      {role ? <>
        <Text style={common.label}>{w("character", lang)}</Text>
        {chips(data.characters.map(c => c.name), picked, setCharacter, n => n)}
      </> : null}
    </> : null}
    <View style={common.langRow}>
      <Pressable disabled={!ready} onPress={() => { if (busy.current) return; const asked = Number(size); const rating = Math.round(Number(minRating)), grade = Math.round(Number(minGrade));
        onSend({ kind, ...(kind === "pvp" ? { activity, ...(asked >= 2 ? { size: asked } : {}) } : {}), dungeon: what.trim(), when: when.trim() || "now", note: note.trim(), ...(role ? { role, character: picked } : {}),
          ...(rating >= 1 && rating <= 9_999 ? { minRating: rating } : {}), ...(kind === "dungeon" && grade >= 1 && grade <= 100 ? { minGrade: grade } : {}), ...(voiceOptional ? { voiceOptional: true } : {}) }); }}
        accessibilityRole="button" style={[common.primary, { flex: 1 }, !ready && common.disabled]}><Text style={common.primaryText}>{w("send", lang)}</Text></Pressable>
      <Pressable onPress={onCancel} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
    </View>
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
  </View>;
}
