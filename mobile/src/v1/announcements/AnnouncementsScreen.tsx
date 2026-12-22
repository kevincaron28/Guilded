import { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { BODY_MAX, TITLE_MAX, composerProblem, isAnnouncementList, parseAnnouncements, type AnnouncementList } from "./announcements";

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
  pushed: { en: "push sent", fr: "notification envoyée" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const SAMPLE = (lang: Lang): AnnouncementList => ({ officer: false, announcements: lang === "fr" ? [
  { id: "s1", title: "Soir de raid déplacé", body: "Le raid de jeudi commence à 20 h 30 cette semaine. Même endroit.", author: "Aelira", pushed: true, createdAt: new Date(Date.now() - 3_600_000).toISOString(), mine: false },
  { id: "s2", title: "Bienvenue aux nouvelles recrues", body: "Dites bonjour sur Discord et liez vos personnages dans l'appli.", author: "Borin", pushed: false, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), mine: false }
] : [
  { id: "s1", title: "Raid night moved", body: "Thursday's raid starts at 8:30 pm this week. Same place.", author: "Aelira", pushed: true, createdAt: new Date(Date.now() - 3_600_000).toISOString(), mine: false },
  { id: "s2", title: "Welcome, new recruits", body: "Say hi in Discord and link your characters in the app.", author: "Borin", pushed: false, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), mine: false }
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

  const submit = async () => {
    if (busy.current) return;
    const issue = composerProblem(title, body);
    if (issue) { setProblem(issue === "title" ? w("needTitle", lang) : issue === "body" ? w("needBody", lang) : w("tooLong", lang)); return; }
    busy.current = true; setProblem(null); setNotice(null);
    try {
      if (!session) { setNotice(w("sample", lang)); setComposing(false); return; }
      const answer = await client().v1("/api/v1/me/announcements", { method: "POST", body: { guildDiscordId: session.guildDiscordId, title: title.trim(), body: body.trim(), push }, fallback: w("failedPost", lang) }) as { pushedTo?: number } | null;
      setNotice(push && answer?.pushedTo ? w("postedPush", lang).replace("{n}", String(answer.pushedTo)) : w("posted", lang));
      setTitle(""); setBody(""); setPush(false); setComposing(false);
      feed.reload();
    } catch (error) { setProblem(errorText(error, lang, w("failedPost", lang))); }
    finally { busy.current = false; }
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
  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {data.officer || !session ? (composing ? <View style={[common.hero, { gap: 8 }]}>
      <TextInput value={title} onChangeText={setTitle} placeholder={w("title", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={TITLE_MAX} accessibilityLabel={w("title", lang)} />
      <TextInput value={body} onChangeText={setBody} placeholder={w("text", lang)} placeholderTextColor={colors.muted} style={[common.input, { minHeight: 110, textAlignVertical: "top" }]} multiline maxLength={BODY_MAX} accessibilityLabel={w("text", lang)} />
      <Text style={common.muted}>{body.length}/{BODY_MAX}</Text>
      <Pressable onPress={() => setPush(!push)} accessibilityRole="switch" accessibilityState={{ checked: push }} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{w("push", lang)}</Text>
        <Text style={[common.body, { fontWeight: "700", color: push ? colors.gold : colors.muted }]}>{push ? "ON" : "OFF"}</Text>
      </Pressable>
      <View style={common.langRow}>
        <Pressable onPress={() => void submit()} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("post", lang)}</Text></Pressable>
        <Pressable onPress={() => { setComposing(false); setProblem(null); }} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
      </View>
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View> : <Pressable onPress={() => { setComposing(true); setNotice(null); }} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("write", lang)}</Text></Pressable>) : null}
    {!composing && problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    {data.announcements.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} /> : data.announcements.map((item) => <Card key={item.id}>
      <Text style={[common.body, { fontWeight: "700" }]}>{item.title}</Text>
      <Text style={common.body}>{item.body}</Text>
      <Text style={common.muted}>{[item.author ? w("by", lang).replace("{name}", item.author) : null, item.createdAt ? formatWhen(item.createdAt, lang) : null, item.pushed ? w("pushed", lang) : null].filter(Boolean).join(" · ")}</Text>
      {data.officer ? (confirming === item.id ? <View style={common.langRow}>
        <Pressable onPress={() => void remove(item.id)} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("yes", lang)}</Text></Pressable>
        <Pressable onPress={() => setConfirming(null)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
      </View> : <Pressable onPress={() => setConfirming(item.id)} accessibilityRole="button" accessibilityLabel={`${w("delete", lang)}: ${item.title}`} style={common.secondary}><Text style={common.secondaryText}>{w("delete", lang)}</Text></Pressable>) : null}
    </Card>)}
  </>;
}
