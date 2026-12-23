import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, readNewsDrafts, readToolsSeen, saveNewsDrafts, saveToolsSeen, type Session } from "../../storage";
import { markNewsSeen, parseToolsSeen } from "../../toolsPrefs";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { BODY_MAX, TITLE_MAX, composerProblem, isAnnouncementList, isLongPost, linkPieces, newSince, parseAnnouncements, parseNewsDrafts, withNewsDraft, type AnnouncementList } from "./announcements";

// Guild > More > News (phone app 1.0): the last 30 officer announcements, read-only for members. Officers also get a composer
// (title, text, "Send a push") and can delete one. One-way: no replies. The same text is posted to the guild's announcements channel.

const words = {
  intro: { en: "Announcements from your officers. They are also posted in Discord.", fr: "Les annonces de tes officiers. Elles sont aussi publiées dans Discord." },
  empty: { en: "No announcements yet.", fr: "Aucune annonce pour le moment." },
  failed: { en: "The announcements are unavailable right now.", fr: "Les annonces sont indisponibles pour le moment." },
  write: { en: "Write an announcement", fr: "Écrire une annonce" },
  title: { en: "Title", fr: "Titre" },
  text: { en: "Announcement", fr: "Annonce" },
  push: { en: "Send a push to members with the app", fr: "Envoyer une notification aux membres avec l'app" },
  post: { en: "Post", fr: "Publier" },
  cancel: { en: "Cancel", fr: "Annuler" },
  posted: { en: "Posted.", fr: "Publiée." },
  postedPush: { en: "Posted. {n} phones will get a push.", fr: "Publiée. {n} téléphones recevront une notification." },
  sample: { en: "Sample guild: nothing was posted.", fr: "Guilde d'exemple : rien n'a été publié." },
  needTitle: { en: "Add a title.", fr: "Ajoute un titre." },
  needBody: { en: "Add the announcement text.", fr: "Ajoute le texte de l'annonce." },
  tooLong: { en: "That is too long.", fr: "C'est trop long." },
  failedPost: { en: "The announcement was not posted.", fr: "L'annonce n'a pas été publiée." },
  delete: { en: "Delete", fr: "Supprimer" },
  sure: { en: "Delete for everyone?", fr: "Supprimer pour tout le monde ?" },
  yes: { en: "Yes, delete", fr: "Oui, supprimer" },
  failedDelete: { en: "That announcement was not deleted.", fr: "Cette annonce n'a pas été supprimée." },
  by: { en: "by {name}", fr: "par {name}" },
  pushed: { en: "push sent", fr: "notification envoyée" },
  isNew: { en: "NEW", fr: "NOUVEAU" },
  readMore: { en: "Read more", fr: "Lire la suite" }, readLess: { en: "Show less", fr: "Réduire" },
  draft: { en: "Continue your draft", fr: "Reprendre ton brouillon" },
  draftKept: { en: "Your draft is kept on this phone if you leave.", fr: "Ton brouillon reste sur ce téléphone si tu quittes." },
  preview: { en: "Preview", fr: "Aperçu" }, edit: { en: "Back to writing", fr: "Retour à l'écriture" },
  previewPush: { en: "Push on members' phones: {title}", fr: "Notification sur les téléphones : {title}" },
  discard: { en: "Discard draft", fr: "Jeter le brouillon" },
  pin: { en: "Pin to top", fr: "Épingler en haut" }, unpin: { en: "Unpin", fr: "Désépingler" }, pinnedLabel: { en: "📌 PINNED", fr: "📌 ÉPINGLÉE" },
  editPost: { en: "Edit", fr: "Modifier" }, editing: { en: "Editing an announcement. Members get no new push; the Discord post changes too.", fr: "Modification d'une annonce. Pas de nouvelle notification ; le message Discord change aussi." },
  save: { en: "Save changes", fr: "Enregistrer" }, saved: { en: "Saved.", fr: "Enregistrée." }, edited: { en: "edited", fr: "modifiée" },
  failedPin: { en: "That did not change.", fr: "Ça n'a pas changé." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const SAMPLE = (lang: Lang): AnnouncementList => ({ officer: false, announcements: lang === "fr" ? [
  { id: "s1", title: "Soir de raid déplacé", body: "Le raid de jeudi commence à 20 h 30 cette semaine. Même endroit.", author: "Aelira", pushed: true, createdAt: new Date(Date.now() - 3_600_000).toISOString(), mine: false, pinned: false, edited: false },
  { id: "s2", title: "Bienvenue aux nouvelles recrues", body: "Dites bonjour sur Discord et liez vos personnages dans l'appli.", author: "Borin", pushed: false, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), mine: false, pinned: false, edited: false }
] : [
  { id: "s1", title: "Raid night moved", body: "Thursday's raid starts at 8:30 pm this week. Same place.", author: "Aelira", pushed: true, createdAt: new Date(Date.now() - 3_600_000).toISOString(), mine: false, pinned: false, edited: false },
  { id: "s2", title: "Welcome, new recruits", body: "Say hi in Discord and link your characters in the app.", author: "Borin", pushed: false, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), mine: false, pinned: false, edited: false }
] });

let channelReady = false;
/** The Android channel the news push arrives on ("news"). Called on first use of this screen; the app's alert setup may call it too. */
export async function ensureNewsChannel(): Promise<void> {
  if (channelReady || Platform.OS !== "android") return;
  try {
    const Notifications = await import("expo-notifications");
    await Notifications.setNotificationChannelAsync("news", { name: "Guild news", importance: Notifications.AndroidImportance.DEFAULT });
    channelReady = true;
  } catch { /* notifications unavailable: the push falls back to the default channel */ }
}

export function AnnouncementsScreen({ lang, session, startComposing = false }: { lang: Lang; session: Session | null; startComposing?: boolean }) {
  const client = () => new GuildedClient(session!.apiOrigin, session!.companionCredential);
  const feed = useCachedResource<AnnouncementList>(session ? guildCacheKey(session.guildDiscordId, "announcements") : `sample.announcements.${lang}`, async () => {
    if (!session) return SAMPLE(lang);
    void ensureNewsChannel();
    try { return parseAnnouncements(await client().v1(`/api/v1/me/announcements?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang) })); }
    catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isAnnouncementList);
  useOnPull(feed.reload);
  // Page review 7: the officer shortcut "Write news" on the Tools grid opens the composer straight away.
  const [composing, setComposing] = useState(startComposing);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [push, setPush] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const busy = useRef(false);
  // Page review 12: when I last opened News (read once, then moved to now), long posts I opened, the composer's preview.
  const [lastSeen, setLastSeen] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [previewing, setPreviewing] = useState(false);
  // Page review 12: the announcement being edited (null: writing a new one). Editing does not touch the kept draft.
  const [editing, setEditing] = useState<string | null>(null);
  const draftLoaded = useRef(false);
  const guildId = session?.guildDiscordId ?? null;
  useEffect(() => {
    if (!guildId) return;
    void readToolsSeen().then((raw) => {
      const seen = parseToolsSeen(raw);
      setLastSeen(seen[guildId]?.news);
      void saveToolsSeen(JSON.stringify(markNewsSeen(seen, guildId, new Date())));
    });
    void readNewsDrafts().then((raw) => {
      const draft = parseNewsDrafts(raw)[guildId];
      if (draft) { setTitle((now) => now || draft.title); setBody((now) => now || draft.body); setPush((now) => now || draft.push); }
      draftLoaded.current = true;
    });
  }, [guildId]);
  // The officer's unfinished announcement stays on this phone until it is posted or thrown away.
  useEffect(() => {
    if (!guildId || !draftLoaded.current || editing) return;
    const timer = setTimeout(() => void readNewsDrafts().then((raw) => saveNewsDrafts(JSON.stringify(withNewsDraft(parseNewsDrafts(raw), guildId, { title, body, push })))), 400);
    return () => clearTimeout(timer);
  }, [guildId, title, body, push, editing]);
  const discardDraft = () => {
    setTitle(""); setBody(""); setPush(false); setComposing(false); setPreviewing(false); setProblem(null);
    if (guildId) void readNewsDrafts().then((raw) => saveNewsDrafts(JSON.stringify(withNewsDraft(parseNewsDrafts(raw), guildId, null))));
  };

  const submit = async () => {
    if (busy.current) return;
    const issue = composerProblem(title, body);
    if (issue) { setProblem(issue === "title" ? w("needTitle", lang) : issue === "body" ? w("needBody", lang) : w("tooLong", lang)); return; }
    busy.current = true; setProblem(null); setNotice(null);
    try {
      if (!session) { setNotice(w("sample", lang)); setComposing(false); setEditing(null); return; }
      if (editing) {
        await client().v1("/api/v1/me/announcements/edit", { method: "POST", body: { guildDiscordId: session.guildDiscordId, id: editing, title: title.trim(), body: body.trim() }, fallback: w("failedPost", lang) });
        setNotice(w("saved", lang)); setEditing(null); setTitle(""); setBody(""); setPush(false); setComposing(false); setPreviewing(false);
        feed.reload();
        return;
      }
      const answer = await client().v1("/api/v1/me/announcements", { method: "POST", body: { guildDiscordId: session.guildDiscordId, title: title.trim(), body: body.trim(), push }, fallback: w("failedPost", lang) }) as { pushedTo?: number } | null;
      setNotice(push && answer?.pushedTo ? w("postedPush", lang).replace("{n}", String(answer.pushedTo)) : w("posted", lang));
      setTitle(""); setBody(""); setPush(false); setComposing(false); setPreviewing(false);
      if (guildId) void readNewsDrafts().then((raw) => saveNewsDrafts(JSON.stringify(withNewsDraft(parseNewsDrafts(raw), guildId, null))));
      feed.reload();
    } catch (error) { setProblem(errorText(error, lang, w("failedPost", lang))); }
    finally { busy.current = false; }
  };
  const setPinned = async (id: string, pinned: boolean) => {
    if (busy.current || !session) return;
    busy.current = true; setProblem(null);
    try { await client().v1("/api/v1/me/announcements/pin", { method: "POST", body: { guildDiscordId: session.guildDiscordId, id, pinned }, fallback: w("failedPin", lang) }); feed.reload(); }
    catch (error) { setProblem(errorText(error, lang, w("failedPin", lang))); }
    finally { busy.current = false; }
  };
  const startEdit = (item: { id: string; title: string; body: string }) => {
    setEditing(item.id); setTitle(item.title); setBody(item.body); setPush(false); setPreviewing(false); setComposing(true); setNotice(null); setProblem(null);
  };
  const stopEdit = () => {
    setEditing(null); setComposing(false); setPreviewing(false); setProblem(null);
    // Back to the kept draft, if there is one.
    if (guildId) void readNewsDrafts().then((raw) => { const draft = parseNewsDrafts(raw)[guildId]; setTitle(draft?.title ?? ""); setBody(draft?.body ?? ""); setPush(draft?.push ?? false); });
  };
  const remove = async (id: string) => {
    if (busy.current || !session) return;
    busy.current = true; setProblem(null);
    try {
      await client().v1("/api/v1/me/announcements/delete", { method: "POST", body: { guildDiscordId: session.guildDiscordId, id }, fallback: w("failedDelete", lang) });
      setConfirming(null);
      feed.reload();
    } catch (error) { setProblem(errorText(error, lang, w("failedDelete", lang))); }
    finally { busy.current = false; }
  };

  const data = feed.data;
  const fresh = data ? newSince(data.announcements, lastSeen) : new Set<string>();
  const hasDraft = !editing && Boolean(title.trim() || body.trim());
  const linked = (text: string) => linkPieces(text).map((piece, i) => piece.url
    ? <Text key={i} accessibilityRole="link" onPress={() => void Linking.openURL(piece.url!).catch(() => {})} style={{ color: colors.gold, textDecorationLine: "underline" }}>{piece.text}</Text>
    : <Text key={i}>{piece.text}</Text>);
  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {data.officer || !session ? (composing ? (previewing ? <View style={[common.hero, { gap: 8 }]}>
      <Text style={common.label}>{w("preview", lang).toUpperCase()}</Text>
      <Card>
        <Text style={[common.body, { fontWeight: "700" }]}>{title.trim()}</Text>
        <Text style={common.body}>{linked(body.trim())}</Text>
      </Card>
      {push && !editing ? <Text style={common.muted}>{w("previewPush", lang).replace("{title}", title.trim())}</Text> : null}
      <View style={common.langRow}>
        <Pressable onPress={() => void submit()} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w(editing ? "save" : "post", lang)}</Text></Pressable>
        <Pressable onPress={() => setPreviewing(false)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("edit", lang)}</Text></Pressable>
      </View>
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View> : <View style={[common.hero, { gap: 8 }]}>
      <TextInput value={title} onChangeText={setTitle} placeholder={w("title", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={TITLE_MAX} accessibilityLabel={w("title", lang)} />
      <TextInput value={body} onChangeText={setBody} placeholder={w("text", lang)} placeholderTextColor={colors.muted} style={[common.input, { minHeight: 110, textAlignVertical: "top" }]} multiline maxLength={BODY_MAX} accessibilityLabel={w("text", lang)} />
      <Text style={common.muted}>{body.length}/{BODY_MAX}</Text>
      {editing ? <Text style={common.muted}>{w("editing", lang)}</Text> : null}
      {editing ? null : <Pressable onPress={() => setPush(!push)} accessibilityRole="switch" accessibilityState={{ checked: push }} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{w("push", lang)}</Text>
        <Text style={[common.body, { fontWeight: "700", color: push ? colors.gold : colors.muted }]}>{push ? "ON" : "OFF"}</Text>
      </Pressable>}
      <View style={common.langRow}>
        <Pressable onPress={() => { const issue = composerProblem(title, body); if (issue) { setProblem(issue === "title" ? w("needTitle", lang) : issue === "body" ? w("needBody", lang) : w("tooLong", lang)); return; } setProblem(null); setPreviewing(true); }}
          accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("preview", lang)}</Text></Pressable>
        <Pressable onPress={() => { if (editing) stopEdit(); else { setComposing(false); setProblem(null); } }} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
      </View>
      {session && !editing ? <Text style={common.muted}>{w("draftKept", lang)}</Text> : null}
      {hasDraft ? <Pressable onPress={discardDraft} accessibilityRole="button" style={common.textButton}><Text style={common.muted}>{w("discard", lang)}</Text></Pressable> : null}
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View>) : <Pressable onPress={() => { setComposing(true); setNotice(null); }} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w(hasDraft ? "draft" : "write", lang)}</Text></Pressable>) : null}
    {!composing && problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    {data.announcements.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} /> : data.announcements.map((item) => <Card key={item.id}>
      {item.pinned ? <Text style={[common.label, { marginTop: 0, color: colors.gold }]}>{w("pinnedLabel", lang)}</Text> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {fresh.has(item.id) ? <Text style={{ color: colors.bg, backgroundColor: colors.gold, fontSize: 11, fontWeight: "800", paddingHorizontal: 6, borderRadius: 4, overflow: "hidden" }}>{w("isNew", lang)}</Text> : null}
        <Text style={[common.body, { fontWeight: "700", flex: 1 }]}>{item.title}</Text>
      </View>
      <Text style={common.body} numberOfLines={isLongPost(item.body) && !open.has(item.id) ? 4 : undefined}>{linked(item.body)}</Text>
      {isLongPost(item.body) ? <Pressable onPress={() => setOpen((now) => { const next = new Set(now); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}
        accessibilityRole="button" style={common.textButton}><Text style={{ color: colors.gold }}>{w(open.has(item.id) ? "readLess" : "readMore", lang)}</Text></Pressable> : null}
      <Text style={common.muted}>{[item.author ? w("by", lang).replace("{name}", item.author) : null, item.createdAt ? formatWhen(item.createdAt, lang) : null, item.pushed ? w("pushed", lang) : null, item.edited ? w("edited", lang) : null].filter(Boolean).join(" · ")}</Text>
      {data.officer && confirming !== item.id ? <View style={common.langRow}>
        <Pressable onPress={() => void setPinned(item.id, !item.pinned)} accessibilityRole="button" accessibilityLabel={`${w(item.pinned ? "unpin" : "pin", lang)}: ${item.title}`} style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w(item.pinned ? "unpin" : "pin", lang)}</Text></Pressable>
        <Pressable onPress={() => startEdit(item)} accessibilityRole="button" accessibilityLabel={`${w("editPost", lang)}: ${item.title}`} style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("editPost", lang)}</Text></Pressable>
      </View> : null}
      {data.officer ? (confirming === item.id ? <View style={common.langRow}>
        <Pressable onPress={() => void remove(item.id)} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("yes", lang)}</Text></Pressable>
        <Pressable onPress={() => setConfirming(null)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
      </View> : <Pressable onPress={() => setConfirming(item.id)} accessibilityRole="button" accessibilityLabel={`${w("delete", lang)}: ${item.title}`} style={common.secondary}><Text style={common.secondaryText}>{w("delete", lang)}</Text></Pressable>) : null}
    </Card>)}
  </>;
}
