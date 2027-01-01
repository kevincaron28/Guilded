import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { GuildedClient } from "../api";
import { errorText } from "../errors";
import { formatWhen, roleLabel, type Lang } from "../i18n";
import { ATTENDANCE_MARKS, attendanceCounts, clockOf, dayChoices, everyoneHere, parseAttendance, parseEnded, parseTemplates, unmarkedFirst, type AttendanceMark, type AttendanceSheet, type RaidTemplateRow } from "../officerRaid";
import { parseRaidLoot } from "../guildData";
import type { Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";

// Raids part, officers and raid leaders only (December 2026): post a raid from one of the server's raid templates (the same as
// /raid-template use), start tonight's raid and take attendance (the same as /lead start and /lead attendance). Page review 4 (22 Dec
// 2026, Kevin: "All 6"): two buttons instead of a folded box, day chips, "Everyone here", a count with the unmarked first, the posted
// raid opened below, and End the raid (like /lead end: the EP proposal goes to the officer log channel to approve in Discord).
// The server checks the role again on every call.

const words = {
  title: { en: "OFFICER TOOLS", fr: "OUTILS D'OFFICIER" },
  post: { en: "Post a raid from a template", fr: "Publier un raid depuis un modèle" },
  noTemplates: { en: "No raid template yet. Save one in Discord with /raid-template save.", fr: "Aucun modèle de raid. Enregistres-en un dans Discord avec /raid-template save." },
  time: { en: "When (optional, e.g. friday 20:00 to 23:00)", fr: "Quand (facultatif, ex. vendredi 20:00 à 23:00)" },
  ends: { en: "Ends (optional), like 23:00", fr: "Fin (facultatif), ex. 23:00" },
  usual: { en: "usual time: {time}", fr: "heure habituelle : {time}" },
  weekly: { en: "weekly", fr: "hebdo" },
  postIt: { en: "Post it", fr: "Publier" },
  posted: { en: "Posted {title} for {when}. The Discord sign-up post is up.", fr: "{title} publié pour {when}. L'inscription Discord est en ligne." },
  tonight: { en: "TONIGHT'S RAID", fr: "LE RAID DE CE SOIR" },
  noRaid: { en: "No raid tonight.", fr: "Pas de raid ce soir." },
  start: { en: "Start the raid", fr: "Commencer le raid" },
  startNote: { en: "Attendance opens once the raid has started. End it in Discord (/lead end) to approve the EP.", fr: "Les présences s'ouvrent une fois le raid commencé. Termine-le dans Discord (/lead end) pour approuver les EP." },
  PRESENT: { en: "Here", fr: "Présent" }, LATE: { en: "Late", fr: "Retard" }, BENCHED: { en: "Bench", fr: "Banc" }, ABSENT: { en: "Absent", fr: "Absent" },
  nobody: { en: "Nobody signed up.", fr: "Personne d'inscrit." },
  failed: { en: "That did not work. Try again.", fr: "Ça n'a pas marché. Réessaie." },
  postButton: { en: "📋 Post a raid", fr: "📋 Publier un raid" },
  attendButton: { en: "✅ Take attendance · {title}", fr: "✅ Prendre les présences · {title}" },
  attendButtonPlain: { en: "✅ Take attendance", fr: "✅ Prendre les présences" },
  hide: { en: "Close", fr: "Fermer" },
  when: { en: "WHEN", fr: "QUAND" },
  usualChip: { en: "Usual time", fr: "Heure habituelle" },
  otherChip: { en: "Other", fr: "Autre" },
  postedOpen: { en: "It's open in Upcoming below.", fr: "Il est ouvert dans À venir, plus bas." },
  everyone: { en: "Everyone here", fr: "Tout le monde est là" },
  everyoneNote: { en: "Marks every signed-up player not marked yet as Here (Late if they said so).", fr: "Marque Présent chaque inscrit pas encore noté (Retard s'il l'a dit)." },
  counts: { en: "{here} here · {late} late · {bench} bench · {absent} absent · {left} not marked", fr: "{here} présents · {late} retard · {bench} banc · {absent} absents · {left} non notés" },
  end: { en: "End the raid", fr: "Terminer le raid" },
  endSure: { en: "Tap again to end it", fr: "Touche encore pour le terminer" },
  endNote: { en: "Ends it like /lead end. The EP proposal goes to Discord for an officer to approve.", fr: "Le termine comme /lead end. La proposition d'EP va dans Discord pour qu'un officier l'approuve." },
  endedPosted: { en: "Raid ended. The EP proposal is in your officer log channel to approve.", fr: "Raid terminé. La proposition d'EP est dans ton salon de journal des officiers, à approuver." },
  endedNoChannel: { en: "Raid ended. No officer log channel is set, so approve the EP in Discord with /lead award-ep.", fr: "Raid terminé. Aucun salon de journal des officiers : approuve les EP dans Discord avec /lead award-ep." },
  endedNothing: { en: "Raid ended. Nobody was marked, so there is no EP to approve.", fr: "Raid terminé. Personne n'est noté, donc aucun EP à approuver." },
  endedOld: { en: "Raid ended.", fr: "Raid terminé." },
  ended: { en: "This raid has ended.", fr: "Ce raid est terminé." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

/**
 * tonight: tonight's raid from the guild feed, to name the attendance button (it shows only on raid day).
 * onPosted: the raid just posted, so Guild > Raids can open it in Upcoming.
 */
export function OfficerTools({ lang, session, onChanged, tonight = null, onPosted }: { lang: Lang; session: Session; onChanged?: () => void; tonight?: { title: string } | null; onPosted?: (raidId: string) => void }) {
  const [mode, setMode] = useState<"post" | "attend" | null>(null);
  const [templates, setTemplates] = useState<RaidTemplateRow[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // The day chip picked: "usual" (the template's own time), a chip's key, or "other" (typed).
  const [day, setDay] = useState<string>("usual");
  const [time, setTime] = useState("");
  // The end for a day chip (roadmap FR2); "Other" types it in the same line, and the usual time keeps the template's own.
  const [endsAt, setEndsAt] = useState("");
  const [sheet, setSheet] = useState<AttendanceSheet | null | "none">(null);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  const client = () => new GuildedClient(session.apiOrigin, session.companionCredential);
  const run = async (work: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await work(); } catch (error) { setProblem(errorText(error, lang, w("failed", lang))); } finally { sending.current = false; setBusy(false); }
  };
  const loadTemplates = () => run(async () => { setTemplates(parseTemplates(await client().raidTemplates(session.guildDiscordId))); });
  const loadSheet = () => run(async () => {
    const loot = await client().raidLoot(session.guildDiscordId);
    const raid = loot ? parseRaidLoot(loot).raid : null;
    setSheet(raid ? parseAttendance(await client().attendance(session.guildDiscordId, raid.id)) ?? "none" : "none");
  });
  const openMode = (next: "post" | "attend") => {
    const closing = mode === next;
    setMode(closing ? null : next); setNotice(null); setProblem(null); setConfirmEnd(false);
    if (closing) return;
    if (next === "post" && templates === null) void loadTemplates();
    if (next === "attend") void loadSheet();
  };
  const post = () => run(async () => {
    if (!picked || !templates) return;
    const tpl = templates.find((x) => x.id === picked);
    const chosen = day === "other" ? time.trim() : day === "usual" ? "" : dayChoices(new Date(), clockOf(tpl?.time ?? null)).find((choice) => choice.key === day)?.time.concat(endsAt.trim() ? ` to ${endsAt.trim()}` : "") ?? "";
    const raid = await client().createRaid(session.guildDiscordId, picked, chosen || undefined);
    setNotice(`${w("posted", lang).replace("{title}", raid.title).replace("{when}", raid.at ? formatWhen(raid.at, lang) : "")}${onPosted && raid.id ? ` ${w("postedOpen", lang)}` : ""}`);
    setPicked(null); setTime(""); setEndsAt(""); setDay("usual");
    onChanged?.();
    if (raid.id) onPosted?.(raid.id);
  });
  const change = (body: { start: true } | { memberId: string; status: AttendanceMark }) => run(async () => {
    if (!sheet || sheet === "none") return;
    const next = parseAttendance(await client().manageRaid(session.guildDiscordId, sheet.raid.id, body));
    if (next) setSheet(next);
    if ("start" in body) onChanged?.();
  });
  // One change per player (the bot's own limit allows a full raid at once); the last answer is the fresh sheet.
  const markEveryone = () => run(async () => {
    if (!sheet || sheet === "none") return;
    let latest: AttendanceSheet | null = null;
    for (const mark of everyoneHere(sheet.players)) latest = parseAttendance(await client().manageRaid(session.guildDiscordId, sheet.raid.id, mark)) ?? latest;
    if (latest) setSheet(latest);
  });
  const end = () => {
    if (!confirmEnd) { setConfirmEnd(true); return; }
    setConfirmEnd(false);
    void run(async () => {
      if (!sheet || sheet === "none") return;
      const answer = await client().manageRaid(session.guildDiscordId, sheet.raid.id, { end: true });
      const next = parseAttendance(answer);
      if (next) setSheet(next);
      const ended = parseEnded(answer);
      setNotice(w(ended === "posted" ? "endedPosted" : ended === "no-channel" ? "endedNoChannel" : ended === "nothing" ? "endedNothing" : "endedOld", lang));
      onChanged?.();
    });
  };
  const counts = sheet && sheet !== "none" ? attendanceCounts(sheet.players) : null;
  const toMark = sheet && sheet !== "none" ? everyoneHere(sheet.players).length : 0;
  return <View style={common.hero}>
    <Text style={[common.label, { marginTop: 0 }]}>{w("title", lang)}</Text>
    <View style={{ gap: 8, marginTop: 8 }}>
      <Pressable onPress={() => openMode("post")} accessibilityRole="button" accessibilityState={{ expanded: mode === "post" }} style={[common.secondary, { marginTop: 0 }, mode === "post" && { borderColor: colors.gold }]}>
        <Text style={common.secondaryText}>{mode === "post" ? w("hide", lang) : w("postButton", lang)}</Text>
      </Pressable>
      {tonight || mode === "attend" ? <Pressable onPress={() => openMode("attend")} accessibilityRole="button" accessibilityState={{ expanded: mode === "attend" }} style={[common.secondary, { marginTop: 0 }, mode === "attend" && { borderColor: colors.gold }]}>
        <Text style={common.secondaryText} numberOfLines={1}>{mode === "attend" ? w("hide", lang) : tonight ? w("attendButton", lang).replace("{title}", tonight.title) : w("attendButtonPlain", lang)}</Text>
      </Pressable> : null}
    </View>
    {busy && ((mode === "post" && templates === null) || (mode === "attend" && sheet === null)) ? <ActivityIndicator color={colors.gold} style={{ marginTop: 10 }} /> : null}
    {mode === "post" && templates ? <>
      <Text style={common.label}>{w("post", lang).toUpperCase()}</Text>
      {templates.length === 0 ? <Text style={common.muted}>{w("noTemplates", lang)}</Text> : <>
        <View style={common.chips}>
          {templates.map((tpl) => <Pressable key={tpl.id} onPress={() => setPicked(picked === tpl.id ? null : tpl.id)} accessibilityRole="radio" accessibilityState={{ selected: picked === tpl.id }}
            style={[common.chip, picked === tpl.id && common.chipOn]}>
            <Text style={[common.chipText, picked === tpl.id && common.chipTextOn]}>{tpl.name}</Text>
          </Pressable>)}
        </View>
        {picked ? (() => {
          const tpl = templates.find((x) => x.id === picked)!;
          const chips = [{ key: "usual", label: w("usualChip", lang) }, ...dayChoices(new Date(), clockOf(tpl.time)).map((choice) => ({ key: choice.key, label: `${choice.label[lang]} ${clockOf(tpl.time)}` })), { key: "other", label: w("otherChip", lang) }];
          return <View style={{ gap: 8 }}>
            <Text style={common.muted}>{[tpl.title, tpl.time ? w("usual", lang).replace("{time}", tpl.time) : null, tpl.weekly ? w("weekly", lang) : null].filter(Boolean).join(" · ")}</Text>
            <Text style={[common.label, { marginTop: 4 }]}>{w("when", lang)}</Text>
            <View style={[common.chips, { paddingVertical: 0 }]}>
              {chips.map((chip) => <Pressable key={chip.key} onPress={() => setDay(chip.key)} accessibilityRole="radio" accessibilityState={{ selected: day === chip.key }}
                style={[common.chip, day === chip.key && common.chipOn]}>
                <Text style={[common.chipText, day === chip.key && common.chipTextOn]}>{chip.label}</Text>
              </Pressable>)}
            </View>
            {day === "other" ? <TextInput value={time} onChangeText={setTime} placeholder={w("time", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={60} accessibilityLabel={w("time", lang)} />
              : day !== "usual" ? <TextInput value={endsAt} onChangeText={setEndsAt} placeholder={w("ends", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={12} accessibilityLabel={w("ends", lang)} /> : null}
            <Pressable onPress={() => void post()} disabled={busy} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("postIt", lang)}</Text></Pressable>
          </View>;
        })() : null}
      </>}
    </> : null}
    {mode === "attend" && sheet ? <>
      <Text style={common.label}>{w("tonight", lang)}</Text>
      {sheet === "none" ? <Text style={common.muted}>{w("noRaid", lang)}</Text> : <>
        <Text style={common.heroTitle}>{sheet.raid.title}</Text>
        <Text style={common.muted}>{sheet.raid.at ? formatWhen(sheet.raid.at, lang) : ""}</Text>
        {sheet.raid.status === "PLANNED" ? <>
          <Pressable onPress={() => void change({ start: true })} disabled={busy} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("start", lang)}</Text></Pressable>
          <Text style={common.muted}>{w("startNote", lang)}</Text>
        </> : <>
          {counts ? <Text style={[common.body, { color: colors.gold, fontWeight: "700", marginTop: 8 }]} accessibilityLiveRegion="polite">
            {w("counts", lang).replace("{here}", String(counts.PRESENT)).replace("{late}", String(counts.LATE)).replace("{bench}", String(counts.BENCHED)).replace("{absent}", String(counts.ABSENT)).replace("{left}", String(counts.unmarked))}
          </Text> : null}
          {toMark > 0 ? <>
            <Pressable onPress={() => void markEveryone()} disabled={busy} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>✅ {w("everyone", lang)} ({toMark})</Text></Pressable>
            <Text style={common.muted}>{w("everyoneNote", lang)}</Text>
          </> : null}
          {sheet.players.length === 0 ? <Text style={common.muted}>{w("nobody", lang)}</Text> : unmarkedFirst(sheet.players).map((p) => <View key={p.memberId} style={{ gap: 4, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}>
            <Text style={[common.body, !p.attendance && { color: colors.gold }]}>{p.name}{p.role ? ` · ${roleLabel(p.role, lang)}` : ""}{p.late ? " ⏱" : ""}</Text>
            <View style={[common.langRow, { flexWrap: "nowrap" }]}>
              {ATTENDANCE_MARKS.map((mark) => <Pressable key={mark} onPress={() => void change({ memberId: p.memberId, status: mark })} disabled={busy} accessibilityRole="radio"
                accessibilityState={{ selected: p.attendance === mark, disabled: busy }} accessibilityLabel={`${p.name}: ${w(mark, lang)}`} style={[common.lang, { flex: 1, paddingHorizontal: 2 }, p.attendance === mark && common.langOn]}>
                <Text style={[common.langText, p.attendance === mark && common.langTextOn]} numberOfLines={1}>{w(mark, lang)}</Text>
              </Pressable>)}
            </View>
          </View>)}
          {sheet.raid.status === "ACTIVE" ? <>
            <Pressable onPress={end} disabled={busy} accessibilityRole="button" style={[common.secondary, confirmEnd && { borderColor: colors.red }]}>
              <Text style={[common.secondaryText, confirmEnd && { color: colors.red }]}>{w(confirmEnd ? "endSure" : "end", lang)}</Text>
            </Pressable>
            <Text style={common.muted}>{w("endNote", lang)}</Text>
          </> : sheet.raid.status === "COMPLETED" ? <Text style={common.muted}>{w("ended", lang)}</Text> : null}
        </>}
      </>}
    </> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
  </View>;
}
