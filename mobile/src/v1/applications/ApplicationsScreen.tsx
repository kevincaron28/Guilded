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
import { coresIn, filterApplications, isApplications, isLongAnswer, parseApplications, rolesIn, waitingDays, type ApplicationRow, type ApplicationsAnswer, type Role } from "./logic";

// Guild > More > Applications. Officers (and a core's officers, for their core) see the waiting applications and accept or refuse them,
// with the same follow-ups as the Discord card. Everyone else sees only their own applications. The lead shows it to officers only.

const words = {
  intro: { en: "Applications to join your guild. Accept or refuse here: it does the same as the buttons on the Discord card.", fr: "Les candidatures pour rejoindre ta guilde. Accepte ou refuse ici : c'est la même chose que les boutons de la carte Discord." },
  waiting: { en: "WAITING", fr: "EN ATTENTE" },
  recent: { en: "RECENTLY DECIDED", fr: "DÉCIDÉES RÉCEMMENT" },
  mine: { en: "MY APPLICATIONS", fr: "MES CANDIDATURES" },
  none: { en: "No application is waiting.", fr: "Aucune candidature en attente." },
  noneMine: { en: "You have not applied here.", fr: "Tu n'as pas postulé ici." },
  accept: { en: "Accept", fr: "Accepter" },
  refuse: { en: "Refuse", fr: "Refuser" },
  done: { en: "Done.", fr: "C'est fait." },
  sample: { en: "Sample guild: nothing was changed.", fr: "Guilde d'exemple : rien n'a été modifié." },
  failed: { en: "The applications are unavailable right now.", fr: "Les candidatures sont indisponibles pour le moment." },
  failedDecide: { en: "That decision was not saved.", fr: "Cette décision n'a pas été enregistrée." },
  exp: { en: "Experience", fr: "Expérience" },
  avail: { en: "Availability", fr: "Disponibilités" },
  general: { en: "General", fr: "Général" },
  PENDING: { en: "waiting", fr: "en attente" }, TRIAL: { en: "on trial", fr: "à l'essai" }, APPROVED: { en: "accepted", fr: "acceptée" }, REJECTED: { en: "refused", fr: "refusée" },
  TANK: { en: "Tank", fr: "Tank" }, HEALER: { en: "Healer", fr: "Soigneur" }, DPS: { en: "DPS", fr: "DPS" },
  sure: { en: "Refuse {name}? This can't be undone.", fr: "Refuser {name} ? C'est définitif." }, yesRefuse: { en: "Yes, refuse", fr: "Oui, refuser" }, keep: { en: "Keep it", fr: "La garder" },
  waited: { en: "Waiting {n} days", fr: "En attente depuis {n} jours" }, waited1: { en: "Waiting 1 day", fr: "En attente depuis 1 jour" }, today: { en: "Applied today", fr: "Reçue aujourd'hui" },
  anyRole: { en: "All roles", fr: "Tous les rôles" }, anyCore: { en: "All cores", fr: "Tous les groupes" },
  readMore: { en: "Read more", fr: "Lire la suite" }, readLess: { en: "Show less", fr: "Réduire" }, noMatch: { en: "No waiting application matches.", fr: "Aucune candidature en attente ne correspond." },
  notePlaceholder: { en: "Note to the applicant (optional, sent by DM)", fr: "Note au candidat (facultatif, envoyée en MP)" }, officerNote: { en: "Note from the officer", fr: "Note de l'officier" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];
const statusWord = (status: string, lang: Lang) => status in words ? w(status as Word, lang) : status.toLowerCase();

const SAMPLE: ApplicationsAnswer = { officer: true, mine: [], recent: [], pending: [
  { id: "sample1", character: "Mira-Quebec", className: "Mage", spec: "Frost", role: "DPS", core: null, experience: "Cleared MC and BWL", availability: "Wed and Sun evenings", notes: null, reviewNote: null, status: "PENDING", createdAt: new Date().toISOString(), reviewedAt: null, mine: false }
] };

function Row({ row, lang, onDecide, busy }: { row: ApplicationRow; lang: Lang; onDecide?: (decision: "accept" | "refuse", note: string) => void; busy: boolean }) {
  // Page review 15: Refuse asks once more (it can't be undone), long answers fold, waiting applications say how long they waited,
  // and an optional note goes with the decision, sent to the applicant by DM.
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(false);
  const long = isLongAnswer(row.experience) || isLongAnswer(row.availability) || (row.notes ? isLongAnswer(row.notes) : false);
  const fold = long && !open ? 3 : undefined;
  const days = onDecide ? waitingDays(row.createdAt) : null;
  return <Card style={{ marginTop: 12 }}>
    <Text style={common.heroTitle}>{row.character}</Text>
    <Text style={common.muted}>{[row.className, row.spec, row.role ? w(row.role, lang) : null, row.core ? row.core.name : w("general", lang)].filter(Boolean).join(" · ")}</Text>
    {days !== null ? <Text style={[common.muted, days >= 2 ? { color: colors.gold, fontWeight: "700" } : null]}>{days === 0 ? w("today", lang) : days === 1 ? w("waited1", lang) : w("waited", lang).replace("{n}", String(days))}</Text> : null}
    <Text style={common.body} numberOfLines={fold}>{w("exp", lang)}: {row.experience}</Text>
    <Text style={common.body} numberOfLines={fold}>{w("avail", lang)}: {row.availability}</Text>
    {row.notes ? <Text style={common.body} numberOfLines={fold}>{row.notes}</Text> : null}
    {long ? <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" style={common.textButton}><Text style={{ color: colors.gold }}>{w(open ? "readLess" : "readMore", lang)}</Text></Pressable> : null}
    <Text style={common.muted}>{statusWord(row.status, lang)} · {formatWhen(row.reviewedAt ?? row.createdAt, lang)}</Text>
    {row.reviewNote ? <Text style={common.body}>{w("officerNote", lang)}: {row.reviewNote}</Text> : null}
    {onDecide ? <TextInput value={note} onChangeText={setNote} placeholder={w("notePlaceholder", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={300} accessibilityLabel={w("notePlaceholder", lang)} /> : null}
    {onDecide && confirming ? <View style={{ gap: 8 }}>
      <Text style={common.body}>{w("sure", lang).replace("{name}", row.character)}</Text>
      <View style={common.langRow}>
        <Pressable disabled={busy} onPress={() => { setConfirming(false); onDecide("refuse", note); }} accessibilityRole="button" style={[common.primary, { flex: 1 }, busy && common.disabled]}><Text style={common.primaryText}>{w("yesRefuse", lang)}</Text></Pressable>
        <Pressable onPress={() => setConfirming(false)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("keep", lang)}</Text></Pressable>
      </View>
    </View> : onDecide ? <View style={common.langRow}>
      <Pressable disabled={busy} onPress={() => onDecide("accept", note)} accessibilityRole="button" style={[common.primary, { flex: 1 }, busy && common.disabled]}><Text style={common.primaryText}>{w("accept", lang)}</Text></Pressable>
      <Pressable disabled={busy} onPress={() => setConfirming(true)} accessibilityRole="button" style={[common.secondary, { flex: 1 }, busy && common.disabled]}><Text style={common.secondaryText}>{w("refuse", lang)}</Text></Pressable>
    </View> : null}
  </Card>;
}

export function ApplicationsScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<ApplicationsAnswer>(session ? guildCacheKey(session.guildDiscordId, "applications") : "sample.applications", async () => {
    if (!session) return SAMPLE;
    try {
      return parseApplications(await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/applications?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang) }));
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isApplications);
  useOnPull(feed.reload);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deciding = useRef(false);
  // Page review 15: role and core filters on the waiting list.
  const [role, setRole] = useState<Role | null>(null);
  const [core, setCore] = useState<string | null>(null);
  const data = feed.data;
  const decide = async (row: ApplicationRow, decision: "accept" | "refuse", note = "") => {
    if (deciding.current) return;
    deciding.current = true; setBusy(true); setProblem(null); setNotice(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/applications/decide", { method: "POST", body: { guildDiscordId: session.guildDiscordId, applicationId: row.id, decision, ...(note.trim() ? { note: note.trim() } : {}) }, fallback: w("failedDecide", lang) });
      setNotice(session ? w("done", lang) : w("sample", lang));
      if (session) await feed.reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failedDecide", lang)));
    } finally { deciding.current = false; setBusy(false); }
  };
  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  return <>
    {data.officer ? <Text style={common.muted}>{w("intro", lang)}</Text> : null}
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    {data.officer ? <>
      <Text style={common.label}>{w("waiting", lang)}</Text>
      {data.pending.length === 0 ? <EmptyState art="guild" boxed message={w("none", lang)} /> : (() => {
        const roles = rolesIn(data.pending), cores = coresIn(data.pending);
        const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
          style={[common.chip, on && common.chipOn]}><Text style={[common.chipText, on && common.chipTextOn]}>{label}</Text></Pressable>;
        const shown = filterApplications(data.pending, role && roles.includes(role) ? role : null, core && cores.some((c) => c.id === core) ? core : null);
        return <>
          {roles.length > 1 ? <View style={common.chips}>{[chip(!role, w("anyRole", lang), () => setRole(null), "any"), ...roles.map((r) => chip(role === r, w(r, lang), () => setRole(role === r ? null : r), r))]}</View> : null}
          {cores.length > 1 ? <View style={common.chips}>{[chip(!core, w("anyCore", lang), () => setCore(null), "any"), ...cores.map((c) => chip(core === c.id, c.name ?? w("general", lang), () => setCore(core === c.id ? null : c.id), c.id))]}</View> : null}
          {shown.length === 0 ? <Text style={common.muted}>{w("noMatch", lang)}</Text> : shown.map((row) => <Row key={row.id} row={row} lang={lang} busy={busy} onDecide={(d, n) => void decide(row, d, n)} />)}
        </>;
      })()}
      {data.recent.length ? <>
        <Text style={common.label}>{w("recent", lang)}</Text>
        {data.recent.map((row) => <Row key={row.id} row={row} lang={lang} busy={busy} />)}
      </> : null}
    </> : null}
    {data.mine.length ? <>
      <Text style={common.label}>{w("mine", lang)}</Text>
      {data.mine.map((row) => <Row key={row.id} row={row} lang={lang} busy={busy} />)}
    </> : !data.officer ? <EmptyState art="guild" boxed message={w("noneMine", lang)} /> : null}
  </>;
}
