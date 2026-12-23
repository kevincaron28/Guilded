import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, ProgressBar, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { CLOSE_CHOICES, closesIn, isOpen, newPollBody, nextPicks, nightOptions, notVotedFirst, parsePoll, parsePolls, share, winners, type Poll } from "./pollData";

// Guild > More > Polls (phone app 1.0): the guild's open polls with bars, a vote that counts like a Discord vote, recently closed polls
// with their results, and, for officers, a "New poll" form. Counts only: the server never sends who voted.
// Props: `officer` shows the New poll form (the Guild tab knows it from the hub); the server checks it again.

const words = {
  intro: { en: "The guild's polls. Your vote counts like a vote in Discord, and nobody sees who voted for what.", fr: "Les sondages de la guilde. Ton vote compte comme un vote sur Discord, et personne ne voit qui a voté quoi." },
  open: { en: "OPEN", fr: "EN COURS" },
  closed: { en: "CLOSED", fr: "TERMINÉS" },
  empty: { en: "No polls right now.", fr: "Aucun sondage pour le moment." },
  failed: { en: "The polls are unavailable right now.", fr: "Les sondages sont indisponibles pour le moment." },
  votes: { en: "{n} voted", fr: "{n} votes" },
  pickOne: { en: "Pick one. You can change it.", fr: "Choisis-en un. Tu peux changer." },
  pickMany: { en: "Pick up to {n}. Tap again to remove.", fr: "Choisis-en jusqu'à {n}. Touche encore pour retirer." },
  limit: { en: "You can pick up to {n}. Remove one first.", fr: "Tu peux en choisir {n} au plus. Retires-en un d'abord." },
  until: { en: "Closes {when}", fr: "Se ferme {when}" },
  ended: { en: "Closed", fr: "Terminé" },
  yours: { en: "your pick", fr: "ton choix" },
  voted: { en: "Vote saved.", fr: "Vote enregistré." },
  failedVote: { en: "Your vote was not saved.", fr: "Ton vote n'a pas été enregistré." },
  sample: { en: "Sample guild: nothing was saved.", fr: "Guilde d'exemple : rien n'a été enregistré." },
  newPoll: { en: "New poll", fr: "Nouveau sondage" },
  question: { en: "Question", fr: "Question" },
  option: { en: "Option {n}", fr: "Option {n}" },
  addOption: { en: "Add an option", fr: "Ajouter une option" },
  hours: { en: "Closes in how many hours? (empty: stays open)", fr: "Se ferme dans combien d'heures ? (vide : reste ouvert)" },
  multi: { en: "Members can pick several", fr: "Les membres peuvent en choisir plusieurs" },
  post: { en: "Post the poll", fr: "Publier le sondage" },
  cancel: { en: "Cancel", fr: "Annuler" },
  posted: { en: "Poll posted.", fr: "Sondage publié." },
  savedOnly: { en: "Poll saved. It could not be posted in Discord, so only the app shows it.", fr: "Sondage enregistré. Il n'a pas pu être publié sur Discord, donc seule l'appli l'affiche." },
  failedPost: { en: "The poll was not posted.", fr: "Le sondage n'a pas été publié." },
  checkForm: { en: "Add a question and at least two different options.", fr: "Ajoute une question et au moins deux options différentes." },
  closeNow: { en: "Close the poll now", fr: "Fermer le sondage maintenant" }, closeSure: { en: "Yes, close it", fr: "Oui, le fermer" },
  closedNow: { en: "Poll closed.", fr: "Sondage fermé." }, failedClose: { en: "The poll was not closed.", fr: "Le sondage n'a pas été fermé." },
  notVoted: { en: "NOT VOTED", fr: "PAS VOTÉ" },
  tie: { en: "Tie", fr: "Égalité" },
  closesInMin: { en: "Closes in {n} min", fr: "Se ferme dans {n} min" }, closesInH: { en: "Closes in {n} h", fr: "Se ferme dans {n} h" }, closesInD: { en: "Closes in {n} days", fr: "Se ferme dans {n} jours" },
  closeAfter: { en: "Closes after", fr: "Se ferme après" },
  day1: { en: "1 day", fr: "1 jour" }, day3: { en: "3 days", fr: "3 jours" }, week1: { en: "1 week", fr: "1 semaine" }, noEnd: { en: "No end", fr: "Sans fin" },
  nightStarter: { en: "Which night?", fr: "Quel soir ?" },
  nightQuestion: { en: "Which nights can you raid?", fr: "Quels soirs peux-tu raider ?" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang, n?: string | number) => words[key][lang].replace(/\{(n|when)\}/g, String(n ?? ""));

const isList = (data: unknown): data is Poll[] => Array.isArray(data);
const SAMPLE = (lang: Lang): Poll[] => lang === "fr" ? [
  { id: "sample-1", question: "Quel soir pour le raid ?", options: ["Vendredi", "Samedi", "Dimanche"], maxChoices: 1, closed: false, closesAt: null, createdAt: new Date().toISOString(), counts: [6, 9, 3], total: 18, mine: [] },
  { id: "sample-2", question: "Idée d'activité de guilde", options: ["Soirée duels", "Marathon de donjons"], maxChoices: 1, closed: true, closesAt: null, createdAt: new Date().toISOString(), counts: [4, 11], total: 15, mine: [1] }
] : [
  { id: "sample-1", question: "Which night for the raid?", options: ["Friday", "Saturday", "Sunday"], maxChoices: 1, closed: false, closesAt: null, createdAt: new Date().toISOString(), counts: [6, 9, 3], total: 18, mine: [] },
  { id: "sample-2", question: "Guild event idea", options: ["Duel night", "Dungeon marathon"], maxChoices: 1, closed: true, closesAt: null, createdAt: new Date().toISOString(), counts: [4, 11], total: 15, mine: [1] }
];

export function PollsScreen({ lang, session, officer = false, startCreating = false }: { lang: Lang; session: Session | null; officer?: boolean; startCreating?: boolean }) {
  const feed = useCachedResource<Poll[]>(session ? guildCacheKey(session.guildDiscordId, "polls") : `sample.polls.${lang}`, async () => {
    if (!session) return SAMPLE(lang);
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/polls?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang) });
      const polls = parsePolls(body);
      if (!polls) throw new ApiError(w("failed", lang), 500);
      return polls;
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isList);
  useOnPull(feed.reload);
  const [local, setLocal] = useState<Record<string, Poll>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Page review 7: the officer shortcut "New poll" on the Tools grid opens the form straight away.
  const [creating, setCreating] = useState(startCreating);
  const sending = useRef(false);
  // Page review 13: officers close a poll early (asked twice: it cannot be opened again).
  const [closing, setClosing] = useState<string | null>(null);
  const closePoll = async (poll: Poll) => {
    if (sending.current) return;
    setNotice(null); setProblem(null);
    if (!session) { setLocal({ ...local, [poll.id]: { ...poll, closed: true } }); setClosing(null); setNotice(w("sample", lang)); return; }
    sending.current = true; setBusy(poll.id);
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/polls/close", { method: "POST", body: { guildDiscordId: session.guildDiscordId, pollId: poll.id }, fallback: w("failedClose", lang) });
      const saved = parsePoll((body as { poll?: unknown } | null)?.poll);
      setLocal((current) => ({ ...current, [poll.id]: saved ?? { ...poll, closed: true } }));
      setClosing(null); setNotice(w("closedNow", lang));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem({ id: poll.id, text: errorText(error, lang, w("failedClose", lang)) });
    } finally { sending.current = false; setBusy(null); }
  };
  const data = feed.data;

  const vote = async (poll: Poll, option: number) => {
    if (sending.current) return;
    const picks = (local[poll.id] ?? poll).mine;
    const next = nextPicks(poll, picks, option);
    setNotice(null);
    if (!next) { setProblem({ id: poll.id, text: w("limit", lang, poll.maxChoices) }); return; }
    setProblem(null);
    if (!session) { setLocal({ ...local, [poll.id]: { ...poll, mine: next } }); setNotice(w("sample", lang)); return; }
    sending.current = true; setBusy(poll.id);
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/polls/vote", { method: "POST", body: { guildDiscordId: session.guildDiscordId, pollId: poll.id, choices: next }, fallback: w("failedVote", lang) });
      const saved = parsePoll((body as { poll?: unknown } | null)?.poll);
      if (saved) setLocal((current) => ({ ...current, [poll.id]: saved }));
      setNotice(w("voted", lang));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem({ id: poll.id, text: errorText(error, lang, w("failedVote", lang)) });
      feed.reload();
    } finally { sending.current = false; setBusy(null); }
  };

  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  const polls = data.map((poll) => local[poll.id] ?? poll);
  // Page review 13: polls I have not voted in come first.
  const open = notVotedFirst(polls.filter((poll) => isOpen(poll))), done = polls.filter((poll) => !isOpen(poll));
  const card = (poll: Poll) => {
    const live = isOpen(poll);
    const left = live ? closesIn(poll.closesAt) : null;
    const top = live ? [] : winners(poll);
    return <Card key={poll.id}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {live && poll.mine.length === 0 ? <Text style={{ color: colors.bg, backgroundColor: colors.gold, fontSize: 11, fontWeight: "800", paddingHorizontal: 6, borderRadius: 4, overflow: "hidden" }}>{w("notVoted", lang)}</Text> : null}
        <Text style={[common.body, { fontWeight: "700", flex: 1 }]}>{poll.question}</Text>
      </View>
      <Text style={common.muted}>{[w("votes", lang, poll.total), live ? (poll.maxChoices > 1 ? w("pickMany", lang, poll.maxChoices) : w("pickOne", lang)) : w("ended", lang),
        !left && live && poll.closesAt ? w("until", lang, formatWhen(poll.closesAt, lang)) : "", top.length > 1 ? w("tie", lang) : ""].filter(Boolean).join(" · ")}</Text>
      {left ? <Text style={[common.muted, left.soon ? { color: colors.gold, fontWeight: "700" } : null]}>{w(left.unit === "min" ? "closesInMin" : left.unit === "h" ? "closesInH" : "closesInD", lang, left.n)}</Text> : null}
      {poll.options.map((option, index) => {
        const mine = poll.mine.includes(index);
        const best = top.length === 1 && top[0] === index;
        const row = <View style={{ gap: 4, paddingVertical: 6 }}>
          <View style={common.row}>
            <Text style={[common.body, { flex: 1 }, mine ? { color: colors.gold, fontWeight: "700" } : null, best ? { fontWeight: "800" } : null]}>{best ? "👑 " : ""}{option}{mine ? ` · ${w("yours", lang)}` : ""}</Text>
            <Text style={common.muted}>{share(poll.counts[index] ?? 0, poll.total)}% ({poll.counts[index] ?? 0})</Text>
          </View>
          <ProgressBar done={poll.counts[index] ?? 0} total={poll.total} color={mine ? colors.gold : colors.muted} />
        </View>;
        return live
          ? <Pressable key={index} disabled={busy === poll.id} onPress={() => void vote(poll, index)} accessibilityRole="button" accessibilityState={{ selected: mine }} accessibilityLabel={`${option}, ${share(poll.counts[index] ?? 0, poll.total)}%`}>{row}</Pressable>
          : <View key={index}>{row}</View>;
      })}
      {problem?.id === poll.id ? <Text style={common.error} accessibilityRole="alert">{problem.text}</Text> : null}
      {officer && live ? (closing === poll.id ? <View style={common.langRow}>
        <Pressable onPress={() => void closePoll(poll)} disabled={busy === poll.id} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("closeSure", lang)}</Text></Pressable>
        <Pressable onPress={() => setClosing(null)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
      </View> : <Pressable onPress={() => setClosing(poll.id)} accessibilityRole="button" accessibilityLabel={`${w("closeNow", lang)}: ${poll.question}`} style={common.secondary}><Text style={common.secondaryText}>{w("closeNow", lang)}</Text></Pressable>) : null}
    </Card>;
  };
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {officer && !creating ? <Pressable onPress={() => setCreating(true)} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("newPoll", lang)}</Text></Pressable> : null}
    {officer && creating ? <NewPollForm lang={lang} session={session} onClose={() => setCreating(false)} onDone={(text) => { setCreating(false); setNotice(text); if (session) feed.reload(); }} /> : null}
    {polls.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} /> : <>
      {open.length ? <Text style={common.label}>{w("open", lang)}</Text> : null}
      {open.map(card)}
      {done.length ? <Text style={common.label}>{w("closed", lang)}</Text> : null}
      {done.map(card)}
    </>}
  </>;
}

function NewPollForm({ lang, session, onClose, onDone }: { lang: Lang; session: Session | null; onClose: () => void; onDone: (notice: string) => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [hours, setHours] = useState("");
  const [multi, setMulti] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const submit = async () => {
    if (sending) return;
    const body = newPollBody(session?.guildDiscordId ?? "sample", { question, options, hours, multi });
    if (!body) { setProblem(w("checkForm", lang)); return; }
    if (!session) { onDone(w("sample", lang)); return; }
    setSending(true); setProblem(null);
    try {
      const answer = await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/polls/create", { method: "POST", body, fallback: w("failedPost", lang) });
      onDone((answer as { posted?: unknown } | null)?.posted === true ? w("posted", lang) : w("savedOnly", lang));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failedPost", lang)));
    } finally { setSending(false); }
  };
  return <View style={[common.hero, { gap: 8 }]}>
    <Text style={common.label}>{w("newPoll", lang).toUpperCase()}</Text>
    <Pressable onPress={() => { setQuestion(w("nightQuestion", lang)); setOptions(nightOptions(lang)); setMulti(true); setProblem(null); }} accessibilityRole="button" style={common.secondary}>
      <Text style={common.secondaryText}>🗓️ {w("nightStarter", lang)}</Text></Pressable>
    <TextInput value={question} onChangeText={setQuestion} placeholder={w("question", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={250} accessibilityLabel={w("question", lang)} />
    {options.map((value, index) => <TextInput key={index} value={value} onChangeText={(text) => setOptions(options.map((o, i) => i === index ? text : o))}
      placeholder={w("option", lang, index + 1)} placeholderTextColor={colors.muted} style={common.input} maxLength={80} accessibilityLabel={w("option", lang, index + 1)} />)}
    {options.length < 10 ? <Pressable onPress={() => setOptions([...options, ""])} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("addOption", lang)}</Text></Pressable> : null}
    {/* Page review 13: close-time chips instead of typing hours. */}
    <Text style={common.body}>{w("closeAfter", lang)}</Text>
    <View style={common.chips}>
      {CLOSE_CHOICES.map((choice) => { const on = hours === (choice ? String(choice) : ""); return <Pressable key={choice} onPress={() => setHours(choice ? String(choice) : "")} accessibilityRole="button" accessibilityState={{ selected: on }}
        style={[common.chip, on && common.chipOn]}><Text style={[common.chipText, on && common.chipTextOn]}>{w(choice === 24 ? "day1" : choice === 72 ? "day3" : choice === 168 ? "week1" : "noEnd", lang)}</Text></Pressable>; })}
    </View>
    <View style={common.row}>
      <Text style={[common.body, { flex: 1 }]}>{w("multi", lang)}</Text>
      <Switch accessibilityLabel={w("multi", lang)} value={multi} onValueChange={setMulti} trackColor={{ true: colors.green, false: colors.line }} thumbColor={colors.text} />
    </View>
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    <View style={common.langRow}>
      <Pressable onPress={() => void submit()} disabled={sending} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("post", lang)}</Text></Pressable>
      <Pressable onPress={onClose} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
    </View>
  </View>;
}
