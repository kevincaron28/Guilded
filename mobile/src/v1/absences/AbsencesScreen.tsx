import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import type { Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { addDays, dayLabel, isAbsences, parseAbsences, spanDays, stepEnd, stepStart, todayOf, type Absences } from "./absences";

// Absence planner (phone 1.0): "I'm away from A to B". Every raid of the server on those days shows you as Can't come, unless you
// answer that raid yourself afterwards. Officers and raid leaders also see who is away. Lives in Guild > Raids ("I'm away...") and Me.
// Props: { lang, session }. Without a session it shows a sample and sends nothing.

const words = {
  intro: { en: "Away for a while? Say it once. You show as Can't come on every raid in those days. Answer a raid yourself to override it.", fr: "Tu pars un moment ? Dis-le une fois. Tu apparais Absent à chaque raid de ces jours. Réponds toi-même à un raid pour changer ça." },
  mine: { en: "MY ABSENCES", fr: "MES ABSENCES" },
  none: { en: "You have no absence planned.", fr: "Tu n'as aucune absence prévue." },
  add: { en: "I'm away", fr: "Je suis absent" },
  from: { en: "From", fr: "Du" },
  to: { en: "To", fr: "Au" },
  days: { en: "{n} days", fr: "{n} jours" },
  day: { en: "1 day", fr: "1 jour" },
  max: { en: "Up to 90 days at a time.", fr: "Jusqu'à 90 jours à la fois." },
  note: { en: "Note (optional, officers can read it)", fr: "Note (facultative, les officiers peuvent la lire)" },
  save: { en: "Save my absence", fr: "Enregistrer mon absence" },
  saved: { en: "Saved. {n} raid(s) updated.", fr: "Enregistré. {n} raid(s) mis à jour." },
  remove: { en: "Delete", fr: "Supprimer" },
  removed: { en: "Absence deleted.", fr: "Absence supprimée." },
  away: { en: "WHO'S AWAY", fr: "QUI EST ABSENT" },
  awayNone: { en: "Nobody has planned an absence.", fr: "Personne n'a prévu d'absence." },
  you: { en: "you", fr: "toi" },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failed: { en: "Absences are unavailable right now.", fr: "Les absences sont indisponibles pour le moment." },
  failedSave: { en: "Your absence was not saved.", fr: "Ton absence n'a pas été enregistrée." },
  earlier: { en: "Earlier", fr: "Plus tôt" },
  later: { en: "Later", fr: "Plus tard" },
  week: { en: "+7", fr: "+7" },
  weekBack: { en: "-7", fr: "-7" },
  dayPlus: { en: "+1", fr: "+1" },
  dayMinus: { en: "-1", fr: "-1" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const sample = (): Absences => ({ officer: true, mine: [], away: [{ id: "sample", startsOn: addDays(todayOf(), 3), endsOn: addDays(todayOf(), 9), note: null, name: "Kaelen", mine: false }] });

function Stepper({ label, day, lang, onStep }: { label: string; day: string; lang: Lang; onStep: (n: number) => void }) {
  const button = (text: string, n: number, a11y: string) => (
    <Pressable onPress={() => onStep(n)} accessibilityRole="button" accessibilityLabel={`${label}, ${a11y}`} style={[common.chip, { minWidth: 48, alignItems: "center" }]}>
      <Text style={common.chipText}>{text}</Text>
    </Pressable>
  );
  return <View style={{ marginTop: 8 }}>
    <Text style={common.label}>{label.toUpperCase()}</Text>
    <Text style={[common.heroTitle, { marginTop: 6 }]} accessibilityLiveRegion="polite">{dayLabel(day, lang)}</Text>
    <View style={common.chips}>
      {button(w("weekBack", lang), -7, w("earlier", lang))}
      {button(w("dayMinus", lang), -1, w("earlier", lang))}
      {button(w("dayPlus", lang), 1, w("later", lang))}
      {button(w("week", lang), 7, w("later", lang))}
    </View>
  </View>;
}

export function AbsencesScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<Absences>(session ? guildCacheKey(session.guildDiscordId, "absences") : "sample.absences", async () => {
    if (!session) return sample();
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/absences?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang) });
      return parseAbsences(body);
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isAbsences);
  useOnPull(feed.reload);
  const today = todayOf();
  const [adding, setAdding] = useState(false);
  const [range, setRange] = useState({ startsOn: today, endsOn: addDays(today, 6) });
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const data = feed.data;

  const call = async (path: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
    if (!session) { setNotice(w("sample", lang)); return null; }
    const result = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(path, { method: "POST", body: { guildDiscordId: session.guildDiscordId, ...body }, fallback: w("failedSave", lang) });
    return typeof result === "object" && result !== null ? result as Record<string, unknown> : {};
  };
  const save = async () => {
    if (busy.current) return;
    busy.current = true; setProblem(null); setNotice(null);
    try {
      const result = await call("/api/v1/me/absences", { startsOn: range.startsOn, endsOn: range.endsOn, ...(note.trim() ? { note: note.trim() } : {}) });
      if (result) { setNotice(w("saved", lang).replace("{n}", String(typeof result["raids"] === "number" ? result["raids"] : 0))); setAdding(false); setNote(""); feed.reload(); }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failedSave", lang)));
    } finally { busy.current = false; }
  };
  const remove = async (id: string) => {
    if (busy.current) return;
    busy.current = true; setProblem(null); setNotice(null);
    try {
      const result = await call("/api/v1/me/absences/delete", { id });
      if (result) { setNotice(w("removed", lang)); feed.reload(); }
    } catch (error) { setProblem(errorText(error, lang, w("failedSave", lang))); }
    finally { busy.current = false; }
  };

  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  const length = spanDays(range.startsOn, range.endsOn);
  const lengthText = length === 1 ? w("day", lang) : w("days", lang).replace("{n}", String(length));
  const rangeText = (a: string, b: string) => a === b ? dayLabel(a, lang) : `${dayLabel(a, lang)} - ${dayLabel(b, lang)}`;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem && !adding ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    <Text style={common.label}>{w("mine", lang)}</Text>
    {data.mine.length === 0 ? <Text style={common.muted}>{w("none", lang)}</Text> : data.mine.map((a) => <View key={a.id} style={common.row}>
      <View style={{ flex: 1 }}>
        <Text style={common.body}>{rangeText(a.startsOn, a.endsOn)}</Text>
        {a.note ? <Text style={common.muted}>{a.note}</Text> : null}
      </View>
      <Pressable onPress={() => void remove(a.id)} accessibilityRole="button" accessibilityLabel={`${w("remove", lang)}, ${rangeText(a.startsOn, a.endsOn)}`} style={common.textButton}>
        <Text style={common.textButtonLabel}>{w("remove", lang)}</Text>
      </Pressable>
    </View>)}
    {adding ? <View style={[common.hero, { gap: 4 }]}>
      <Stepper label={w("from", lang)} day={range.startsOn} lang={lang} onStep={(n) => setRange((r) => stepStart(r, n, today))} />
      <Stepper label={w("to", lang)} day={range.endsOn} lang={lang} onStep={(n) => setRange((r) => stepEnd(r, n))} />
      <Text style={common.muted}>{lengthText}. {w("max", lang)}</Text>
      <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={200} accessibilityLabel={w("note", lang)} />
      <Pressable onPress={() => void save()} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("save", lang)}</Text></Pressable>
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View> : <Pressable onPress={() => { setAdding(true); setNotice(null); }} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("add", lang)}</Text></Pressable>}
    {data.officer ? <>
      <Text style={common.label}>{w("away", lang)}</Text>
      {!data.away || data.away.length === 0 ? <EmptyState art="guild" boxed message={w("awayNone", lang)} /> : data.away.map((a) => <View key={a.id} style={common.row}>
        <View style={{ flex: 1 }}>
          <Text style={common.body}>{a.name}{a.mine ? ` (${w("you", lang)})` : ""}</Text>
          <Text style={common.muted}>{rangeText(a.startsOn, a.endsOn)}{a.note ? ` · ${a.note}` : ""}</Text>
        </View>
      </View>)}
    </> : null}
  </>;
}
