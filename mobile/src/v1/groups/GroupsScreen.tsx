import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { SAMPLE_GROUPS, defaultCharacter, filterGroups, isGroupsData, levelText, openRoles, parseGroups, ROLES, type Activity, type Filter, type GroupRow, type GroupsData, type PugRow, type Role } from "./groups";

// Guild tab > More > Groups (phone 1.0): the open dungeon and PvP groups of the guild (the same posts as the Discord group finder),
// the cross-guild PUG board when the guild takes part, join or leave with one of my characters and a role, and post a group.
// Routes: GET /api/v1/me/groups, POST /api/v1/me/groups/join | leave | create.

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
  pugSign: { en: "Sign up", fr: "S'inscrire" }, pugWithdraw: { en: "Withdraw", fr: "Retirer" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];
const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");

const PVP_ACTIVITIES: Activity[] = ["BATTLEGROUND", "ARENA", "WORLDPVP"];

export function GroupsScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const [unavailable, setUnavailable] = useState(false);
  const feed = useCachedResource<GroupsData>(session ? guildCacheKey(session.guildDiscordId, "groups") : "sample.groups", async () => {
    if (!session) return SAMPLE_GROUPS;
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/groups?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang), missingIsNull: true });
      if (body === null) { setUnavailable(true); return { groups: [], pugs: [], pugBoard: false, characters: [] }; }
      return parseGroups(body);
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isGroupsData);
  useOnPull(feed.reload);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [character, setCharacter] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("DPS");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const busy = useRef(false);
  const data = feed.data;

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
  const openGroup = (group: GroupRow) => {
    setProblem(null); setNotice(null);
    if (open === group.id) { setOpen(null); return; }
    setOpen(group.id);
    const roles = openRoles(group);
    const next = group.joined?.role ?? roles[0] ?? "DPS";
    setRole(next);
    setCharacter(defaultCharacter(data.characters, next));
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
  const list = filterGroups(data.groups, filter);

  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    <View style={common.chips}>
      {(["all", "dungeon", "pvp"] as Filter[]).map(f => <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: filter === f }} style={[common.chip, filter === f && common.chipOn]}>
        <Text style={[common.chipText, filter === f && common.chipTextOn]}>{w(f, lang)}</Text></Pressable>)}
    </View>
    {notice ? <Text style={common.body} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem && !open && !posting ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}

    {list.length === 0 ? <EmptyState art="guild" boxed message={w("none", lang)} /> : list.map(group => {
      const level = levelText(group);
      const roles = openRoles(group);
      return <Card key={group.id}>
        <Pressable onPress={() => openGroup(group)} accessibilityRole="button" accessibilityLabel={group.title}>
          <Text style={common.heroTitle}>{group.title}</Text>
          <Text style={common.muted}>{[w(group.activity, lang), `${group.filled}/${group.size}`, level ? `Lv ${level}` : null, group.waiting ? `${group.waiting} ${w("waiting", lang)}` : null, group.started ? w("started", lang) : null, group.mine ? w("mine", lang) : null].filter(Boolean).join(" · ")}</Text>
          {group.slots ? <Text style={common.muted}>{ROLES.map(r => `${w(r, lang)} ${group.slots![r].filled}/${group.slots![r].wanted}`).join("  ")}</Text> : null}
          {group.members.length ? <Text style={common.body}>{group.members.map(m => `${m.name}${group.slots ? ` (${w(m.role, lang)})` : ""}${m.waitlisted ? ` · ${w("waiting", lang)}` : ""}`).join(", ")}</Text> : null}
          {group.joined ? <Text style={[common.body, { color: colors.gold }]}>{fill(w(group.joined.waitlisted ? "youWait" : "you", lang), { role: w(group.joined.role, lang) })}</Text> : null}
        </Pressable>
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
    })}

    {data.pugBoard && data.pugs.length ? <>
      <Text style={common.label}>{w("pugs", lang)}</Text>
      {data.pugs.map(pug => <PugCard key={pug.id} pug={pug} lang={lang} open={open === pug.id} onToggle={() => { setProblem(null); setOpen(open === pug.id ? null : pug.id); setCharacter(defaultCharacter(data.characters, null)); setRole(ROLES.find(r => pug.open[r] > 0) ?? "DPS"); }}
        picker={picker(ROLES.filter(r => pug.open[r] > 0))} problem={problem}
        onSign={() => void call("/api/v1/me/groups/join", { kind: "pug", groupId: pug.id, character: chosen, role }, () => w("pugSent", lang))}
        onWithdraw={() => void call("/api/v1/me/groups/leave", { kind: "pug", groupId: pug.id }, () => w("left", lang))} canSign={Boolean(chosen)} />)}
    </> : null}

    {posting ? <PostForm lang={lang} data={data} busy={busy} problem={problem} onCancel={() => { setPosting(false); setProblem(null); }}
      onSend={(body) => void call("/api/v1/me/groups/create", body, () => w("posted", lang))} />
      : <Pressable onPress={() => { setPosting(true); setOpen(null); setProblem(null); setNotice(null); }} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("post", lang)}</Text></Pressable>}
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

function PostForm({ lang, data, busy, problem, onCancel, onSend }: { lang: Lang; data: GroupsData; busy: { current: boolean }; problem: string | null; onCancel: () => void; onSend: (body: Record<string, unknown>) => void }) {
  const [kind, setKind] = useState<"dungeon" | "pvp">("dungeon");
  const [activity, setActivity] = useState<Activity>("BATTLEGROUND");
  const [what, setWhat] = useState("");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [size, setSize] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [character, setCharacter] = useState<string | null>(null);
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
    <TextInput value={when} onChangeText={setWhen} placeholder={w("when", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={30} accessibilityLabel={w("when", lang)} />
    <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={60} accessibilityLabel={w("note", lang)} />
    {kind === "pvp" ? <TextInput value={size} onChangeText={setSize} placeholder={w("size", lang)} placeholderTextColor={colors.muted} keyboardType="number-pad" style={common.input} maxLength={2} accessibilityLabel={w("size", lang)} /> : null}
    {data.characters.length ? <>
      <Text style={common.label}>{w("myRole", lang)}</Text>
      {chips(ROLES, role, setRole, r => w(r, lang), true)}
      {role ? <>
        <Text style={common.label}>{w("character", lang)}</Text>
        {chips(data.characters.map(c => c.name), picked, setCharacter, n => n)}
      </> : null}
    </> : null}
    <View style={common.langRow}>
      <Pressable disabled={!ready} onPress={() => { if (busy.current) return; const asked = Number(size); onSend({ kind, ...(kind === "pvp" ? { activity, ...(asked >= 2 ? { size: asked } : {}) } : {}), dungeon: what.trim(), when: when.trim() || "now", note: note.trim(), ...(role ? { role, character: picked } : {}) }); }}
        accessibilityRole="button" style={[common.primary, { flex: 1 }, !ready && common.disabled]}><Text style={common.primaryText}>{w("send", lang)}</Text></Pressable>
      <Pressable onPress={onCancel} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
    </View>
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
  </View>;
}
