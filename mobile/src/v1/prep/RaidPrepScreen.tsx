import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import type { Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { SuppliesCard } from "./SuppliesCard";
import { SAMPLE_PREP, countdown, parseRaidPrep, timeToIso, type RaidPrep } from "./prep";

// Guild > Raids > "Raid prep" (December 2026): which raid attunements my characters have, with "mark done" (the same record as
// /attunement set), the guild's announced world-buff drops with a ticking countdown, "Announce a drop" (like /raid worldbuff add),
// and for officers and raid leaders the raid team's missing attunements. Props: lang, session (null = sample guild, nothing is sent).

const words = {
  intro: { en: "Check your attunements before raid night and see when the world buffs drop.", fr: "Vérifie tes accès avant la soirée de raid et vois quand les buffs mondiaux tombent." },
  mine: { en: "MY ATTUNEMENTS", fr: "MES ACCÈS" },
  noChars: { en: "You have no linked character yet.", fr: "Tu n'as pas encore de personnage lié." },
  done: { en: "done", fr: "fait" },
  missing: { en: "missing", fr: "manquant" },
  markDone: { en: "Mark done", fr: "Marquer fait" },
  markUndone: { en: "Mark not done", fr: "Marquer non fait" },
  buffs: { en: "WORLD BUFFS", fr: "BUFFS MONDIAUX" },
  noDrops: { en: "No drop announced yet.", fr: "Aucun drop annoncé pour l'instant." },
  announce: { en: "Announce a drop", fr: "Annoncer un drop" },
  time: { en: "Time today (20:15)", fr: "Heure aujourd'hui (20:15)" },
  where: { en: "Where (optional)", fr: "Où (facultatif)" },
  send: { en: "Announce", fr: "Annoncer" },
  cancel: { en: "Cancel", fr: "Annuler" },
  ready: { en: "Ready", fr: "Prêt" },
  missingList: { en: "Missing: {list}", fr: "Manquant : {list}" },
  in15: { en: "In 15 min", fr: "Dans 15 min" }, in30: { en: "In 30 min", fr: "Dans 30 min" }, in60: { en: "In 1 h", fr: "Dans 1 h" },
  otherTime: { en: "Other time", fr: "Autre heure" },
  badTime: { en: "Type a time like 20:15.", fr: "Écris une heure comme 20:15." },
  announced: { en: "Drop announced.", fr: "Drop annoncé." },
  saved: { en: "Saved.", fr: "Enregistré." },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failedSend: { en: "That was not saved.", fr: "Ça n'a pas été enregistré." },
  officer: { en: "MISSING ATTUNEMENTS (RAID TEAM)", fr: "ACCÈS MANQUANTS (ÉQUIPE DE RAID)" },
  allGood: { en: "Everyone on the raid team has every attunement.", fr: "Toute l'équipe de raid a tous les accès." },
  failed: { en: "Raid prep is unavailable right now.", fr: "La préparation de raid est indisponible pour le moment." },
  unavailable: { en: "This Guilded address does not offer raid prep yet.", fr: "Cette adresse Guilded n'offre pas encore la préparation de raid." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const isPrep = (data: unknown): data is RaidPrep => typeof data === "object" && data !== null && "characters" in data && "drops" in data;

/** A clock that ticks every second while something is counting down. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function RaidPrepScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<RaidPrep | { unavailable: true }>(session ? guildCacheKey(session.guildDiscordId, "raid-prep") : "sample.raid-prep", async () => {
    if (!session) return SAMPLE_PREP(Date.now());
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/raid-prep?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang), missingIsNull: true });
      if (body === null) return { unavailable: true as const };
      const parsed = parseRaidPrep(body);
      if (!parsed) throw new Error(w("failed", lang));
      return parsed;
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, (data): data is RaidPrep | { unavailable: true } => isPrep(data) || (typeof data === "object" && data !== null && "unavailable" in data));
  useOnPull(feed.reload);
  const data = feed.data;
  const prep = data && isPrep(data) ? data : null;
  const now = useNow(!!prep?.drops.length);
  const [announcing, setAnnouncing] = useState<string | null>(null);
  // Page review 3 (22 Dec 2026, Kevin picked all six): a drop in 15, 30 or 60 minutes is one tap; "Other time" opens the typed time.
  const [inMinutes, setInMinutes] = useState<number | null>(30);
  // One character's full attunement list opened under its summary line (missing first).
  const [openChar, setOpenChar] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [where, setWhere] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  const call = async (path: string, body: Record<string, unknown>, ok: string) => {
    if (busy.current) return false;
    busy.current = true; setProblem(null); setNotice(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).v1(path, { method: "POST", body: { guildDiscordId: session.guildDiscordId, ...body }, fallback: w("failedSend", lang) });
      setNotice(session ? ok : w("sample", lang));
      if (session) feed.reload();
      return true;
    } catch (error) { setProblem(errorText(error, lang, w("failedSend", lang))); return false; }
    finally { busy.current = false; }
  };
  const setDone = (character: string, attunement: string, done: boolean) => void call("/api/v1/me/attunement", { character, attunement, done }, w("saved", lang));
  const announce = async (buff: string) => {
    const at = inMinutes !== null ? new Date(Date.now() + inMinutes * 60_000).toISOString() : timeToIso(time, Date.now());
    if (!at) { setProblem(w("badTime", lang)); return; }
    if (await call("/api/v1/me/world-buff", { buff, at, ...(where.trim() ? { location: where.trim() } : {}) }, w("announced", lang))) { setAnnouncing(null); setTime(""); setWhere(""); setInMinutes(30); }
  };

  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  if (!prep) return <EmptyState art="guild" boxed message={w("unavailable", lang)} />;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}

    <Text style={common.label}>{w("mine", lang)}</Text>
    {/* Missing first (page review 3): one line per character says Ready or what is missing; a tap opens its full list to mark done. */}
    {prep.characters.length === 0 ? <Text style={common.muted}>{w("noChars", lang)}</Text> : <Card>{prep.characters.map((character, index) => {
      const missing = character.missing.length ? character.missing : prep.attunements.filter((attunement) => !character.done.includes(attunement));
      const isOpen = openChar === character.name;
      return <View key={character.name} style={index > 0 ? { borderTopWidth: 1, borderColor: colors.line } : null}>
        <Pressable onPress={() => setOpenChar(isOpen ? null : character.name)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 6 }}>
          <View style={{ flex: 1 }}>
            <Text style={common.heroTitle}>{character.name}{character.className ? ` · ${character.className}` : ""}</Text>
            <Text style={[common.body, { color: missing.length ? colors.gold : colors.green, fontWeight: "700" }]}>{missing.length ? w("missingList", lang).replace("{list}", missing.join(", ")) : `✓ ${w("ready", lang)}`}</Text>
          </View>
          <Text style={common.textButtonLabel}>{isOpen ? "▴" : "▾"}</Text>
        </Pressable>
        {isOpen ? prep.attunements.map((attunement) => {
          const isDone = character.done.includes(attunement);
          return <View key={attunement} style={common.row}>
            <Text style={[common.body, { flex: 1 }]}>{isDone ? "✓ " : "✗ "}{attunement}</Text>
            <Pressable onPress={() => setDone(character.name, attunement, !isDone)} accessibilityRole="button" accessibilityLabel={`${attunement}, ${character.name}: ${isDone ? w("markUndone", lang) : w("markDone", lang)}`} style={common.textButton}>
              <Text style={[common.textButtonLabel, { color: isDone ? colors.muted : colors.gold }]}>{isDone ? w("done", lang) : w("markDone", lang)}</Text>
            </Pressable>
          </View>;
        }) : null}
      </View>;
    })}</Card>}

    <SuppliesCard lang={lang} session={session} />

    <Text style={common.label}>{w("buffs", lang)}</Text>
    {prep.drops.length === 0 ? <Text style={common.muted}>{w("noDrops", lang)}</Text> : prep.drops.map((drop) => <View key={drop.id} style={common.row}>
      <View style={{ flex: 1 }}>
        <Text style={common.body}>{drop.label[lang]}</Text>
        <Text style={common.muted}>{[drop.location, drop.note].filter(Boolean).join(" · ")}</Text>
      </View>
      <Text style={[common.body, { color: colors.gold, fontWeight: "700" }]} accessibilityLiveRegion="none">{countdown(drop.at, now, lang)}</Text>
    </View>)}
    {prep.buffs.map((buff) => <View key={buff.id}>
      <Pressable onPress={() => { setAnnouncing(announcing === buff.id ? null : buff.id); setProblem(null); }} accessibilityRole="button" style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{buff.label[lang]}</Text>
        <Text style={common.textButtonLabel}>{w("announce", lang)}</Text>
      </Pressable>
      {announcing === buff.id ? <View style={[common.hero, { gap: 8 }]}>
        <View style={common.chips}>
          {([15, 30, 60, null] as const).map((minutes) => <Pressable key={String(minutes)} onPress={() => { setInMinutes(minutes); setProblem(null); }} accessibilityRole="radio"
            accessibilityState={{ selected: inMinutes === minutes }} style={[common.chip, inMinutes === minutes && { borderColor: colors.gold, backgroundColor: "#2a2416" }]}>
            <Text style={[common.chipText, inMinutes === minutes && { color: colors.gold }]}>{w(minutes === 15 ? "in15" : minutes === 30 ? "in30" : minutes === 60 ? "in60" : "otherTime", lang)}</Text>
          </Pressable>)}
        </View>
        {inMinutes === null ? <TextInput value={time} onChangeText={setTime} placeholder={w("time", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={5} accessibilityLabel={w("time", lang)} autoCorrect={false} /> : null}
        <TextInput value={where} onChangeText={setWhere} placeholder={w("where", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={60} accessibilityLabel={w("where", lang)} />
        <View style={common.langRow}>
          <Pressable onPress={() => void announce(buff.id)} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("send", lang)}</Text></Pressable>
          <Pressable onPress={() => setAnnouncing(null)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
        </View>
      </View> : null}
    </View>)}

    {prep.officerMissing ? <>
      <Text style={common.label}>{w("officer", lang)}</Text>
      {prep.officerMissing.length === 0 ? <Text style={common.muted}>{w("allGood", lang)}</Text> : prep.officerMissing.map((row) => <View key={row.name} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{row.name}</Text>
        <Text style={[common.muted, { flex: 2, textAlign: "right" }]}>{row.missing.join(", ")}</Text>
      </View>)}
    </> : null}
  </>;
}
