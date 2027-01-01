import { ActivityIndicator, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { classLabel, formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { SAMPLE_GANK, SAMPLE_HEALTH, gankText, parseGankLog, parseGuildHealth, seenText, stillHerePercent, type GankLog, type GuildHealth } from "./reports";

// Guild > Tools > "Gank log" (every member) and "Guild health" (officers): the pages Discord and the website already had (app audit,
// items 6 and 7). Read-only. Props: lang, session (null = sample guild with made-up names).

const words = {
  failed: { en: "This page is unavailable right now.", fr: "Cette page est indisponible pour le moment." },
  unavailable: { en: "This Guilded address does not offer this page yet.", fr: "Cette adresse Guilded n'offre pas encore cette page." },
  gankOff: { en: "Your officers turned the gank log off.", fr: "Tes officiers ont désactivé le journal des embuscades." },
  gankNone: { en: "Nobody called for help or was killed by another player this week.", fr: "Personne n'a appelé à l'aide ni été tué par un autre joueur cette semaine." },
  enemies: { en: "ENEMY LIST", fr: "LISTE D'ENNEMIS" },
  noEnemies: { en: "Nobody yet.", fr: "Personne pour l'instant." },
  suggest: { en: "Suggest a name with /bg enemy in Discord; an officer adds it.", fr: "Suggère un nom avec /bg enemy dans Discord; un officier l'ajoute." },
  waiting: { en: "{n} waiting for an officer.", fr: "{n} en attente d'un officier." },
  overview: { en: "{m} members, {c} characters", fr: "{m} membres, {c} personnages" },
  levels: { en: "Levels", fr: "Niveaux" }, classes: { en: "Classes", fr: "Classes" },
  kept: { en: "Joined {d}+ days ago and still here", fr: "Arrivés il y a {d} jours et plus, toujours là" },
  noCharacter: { en: "{n} members have no linked character.", fr: "{n} membres n'ont aucun personnage lié." },
  applications: { en: "{n} applications wait for a decision.", fr: "{n} candidatures attendent une décision." },
  inactive: { en: "NOT SEEN FOR {d} DAYS ({n})", fr: "PAS VUS DEPUIS {d} JOURS ({n})" },
  inactiveNone: { en: "Everyone was seen in the last {d} days.", fr: "Tout le monde a été vu dans les {d} derniers jours." },
  inactiveNote: { en: "Seen means seen by somebody's addon. Ask before you remove anyone.", fr: "Vu veut dire vu par l'addon de quelqu'un. Demande avant de retirer qui que ce soit." }
} as const;
const w = (key: keyof typeof words, lang: Lang, values: Record<string, string | number> = {}) =>
  Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), words[key][lang] as string);

type Answer<T> = { page: T | null };
function usePage<T>(name: string, lang: Lang, session: Session | null, sample: unknown, parse: (body: unknown) => T | null) {
  const feed = useCachedResource<Answer<T>>(session ? guildCacheKey(session.guildDiscordId, name) : `sample.${name}`, async () => {
    if (!session) return { page: parse(sample) };
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/${name}?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang), missingIsNull: true });
      if (body === null) return { page: null };
      const page = parse(body);
      if (!page) throw new Error(w("failed", lang));
      return { page };
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, (data): data is Answer<T> => typeof data === "object" && data !== null && "page" in data);
  useOnPull(feed.reload);
  const waiting = !feed.data ? feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
    : !feed.data.page ? <EmptyState art="guild" boxed message={w("unavailable", lang)} /> : null;
  return { page: feed.data?.page ?? null, waiting, updated: session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null };
}

export function GankLogScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const { page, waiting, updated } = usePage<GankLog>("gank-log", lang, session, SAMPLE_GANK, parseGankLog);
  if (!page) return waiting;
  return <>
    {updated}
    {!page.on.gankLog ? <Text style={common.muted}>{w("gankOff", lang)}</Text> : !page.lines.length ? <EmptyState art="guild" boxed message={w("gankNone", lang)} /> : <Card>{page.lines.map((line, i) =>
      <View key={`${line.at}-${i}`} style={common.row}><View style={{ flex: 1 }}>
        <Text style={common.body}>{line.character} · {line.zone}</Text>
        <Text style={[common.muted, line.kind === "death" && { color: colors.red }]}>{gankText(line, lang)}</Text>
        <Text style={common.muted}>{formatWhen(line.at, lang)}</Text>
      </View></View>)}</Card>}
    {page.on.enemies ? <>
      <Text style={common.label}>{w("enemies", lang)}</Text>
      {page.enemies.length ? <Card>{page.enemies.map((row) => <View key={row.name} style={common.row}><View style={{ flex: 1 }}>
        <Text style={common.body}>🎯 {row.name}</Text>{row.note ? <Text style={common.muted}>{row.note}</Text> : null}
      </View></View>)}</Card> : <Text style={common.muted}>{w("noEnemies", lang)}</Text>}
      <Text style={common.muted}>{[page.waiting ? w("waiting", lang, { n: page.waiting }) : "", w("suggest", lang)].filter(Boolean).join(" ")}</Text>
    </> : null}
  </>;
}

export function GuildHealthScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const { page, waiting, updated } = usePage<GuildHealth>("guild-health", lang, session, SAMPLE_HEALTH, parseGuildHealth);
  if (!page) return waiting;
  const list = (rows: [string, number][]) => rows.filter(([, n]) => n > 0).map(([name, n]) => `${name} ${n}`).join(" · ");
  const now = Date.now(), colon = lang === "fr" ? " :" : ":";
  return <>
    {updated}
    <Card>
      <Text style={common.heroTitle}>{w("overview", lang, { m: page.members, c: page.characters })}</Text>
      {page.openApplications ? <Text style={[common.body, { color: colors.gold }]}>{w("applications", lang, { n: page.openApplications })}</Text> : null}
      {page.withoutCharacter ? <Text style={common.body}>{w("noCharacter", lang, { n: page.withoutCharacter })}</Text> : null}
      <Text style={common.muted}>{w("classes", lang)}{colon} {list(page.classes.map(([name, n]) => [classLabel(name, lang), n]))}</Text>
      <Text style={common.muted}>{w("levels", lang)}{colon} {list(page.levels.map((row) => [row.label, row.count]))}</Text>
      {page.retention.map((row) => <Text key={row.days} style={common.muted}>{w("kept", lang, { d: row.days })}{colon} {stillHerePercent(row)}{lang === "fr" ? " %" : "%"} ({row.stillHere}/{row.joined})</Text>)}
    </Card>
    <Text style={common.label}>{w("inactive", lang, { d: page.inactiveDays, n: page.inactiveTotal })}</Text>
    {page.inactive.length ? <Card>{page.inactive.map((row) => <View key={`${row.member}-${row.name}`} style={common.row}>
      <Text style={[common.body, { flex: 1 }]}>{row.name}{row.member && row.member.toLowerCase() !== row.name.toLowerCase() ? ` (${row.member})` : ""}</Text>
      <Text style={common.muted}>{seenText(row.lastSeen, now, lang)}</Text>
    </View>)}</Card> : <Text style={common.muted}>{w("inactiveNone", lang, { d: page.inactiveDays })}</Text>}
    <Text style={common.muted}>{w("inactiveNote", lang)}</Text>
  </>;
}
