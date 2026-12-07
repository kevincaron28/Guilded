import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { GuildedClient } from "../api";
import { errorText } from "../errors";
import { formatWhen, roleLabel, type Lang } from "../i18n";
import { ATTENDANCE_MARKS, parseAttendance, parseTemplates, type AttendanceMark, type AttendanceSheet, type RaidTemplateRow } from "../officerRaid";
import { parseRaidLoot } from "../guildData";
import type { Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";

// Raids part, officers and raid leaders only (December 2026): post a raid from one of the server's raid templates (the same as
// /raid-template use), start tonight's raid and take attendance (the same as /lead start and /lead attendance). Ending a raid stays in
// Discord, where the EP proposal is approved. The server checks the role again on every call.

const words = {
  title: { en: "OFFICER TOOLS", fr: "OUTILS D'OFFICIER" },
  open: { en: "Post a raid or take attendance", fr: "Publier un raid ou prendre les présences" },
  close: { en: "Hide officer tools", fr: "Masquer les outils d'officier" },
  post: { en: "Post a raid from a template", fr: "Publier un raid depuis un modèle" },
  noTemplates: { en: "No raid template yet. Save one in Discord with /raid-template save.", fr: "Aucun modèle de raid. Enregistres-en un dans Discord avec /raid-template save." },
  time: { en: "When (optional, e.g. friday 20:00)", fr: "Quand (facultatif, ex. vendredi 20:00)" },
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
  failed: { en: "That did not work. Try again.", fr: "Ça n'a pas marché. Réessaie." }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

export function OfficerTools({ lang, session, onChanged }: { lang: Lang; session: Session; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<RaidTemplateRow[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [sheet, setSheet] = useState<AttendanceSheet | null | "none">(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  const client = () => new GuildedClient(session.apiOrigin, session.companionCredential);
  const run = async (work: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await work(); } catch (error) { setProblem(errorText(error, lang, w("failed", lang))); } finally { sending.current = false; setBusy(false); }
  };
  const load = () => run(async () => {
    const [list, loot] = await Promise.all([client().raidTemplates(session.guildDiscordId), client().raidLoot(session.guildDiscordId)]);
    setTemplates(parseTemplates(list));
    const raid = loot ? parseRaidLoot(loot).raid : null;
    setSheet(raid ? parseAttendance(await client().attendance(session.guildDiscordId, raid.id)) ?? "none" : "none");
  });
  const toggle = () => { const next = !open; setOpen(next); setNotice(null); if (next) void load(); };
  const post = () => run(async () => {
    if (!picked) return;
    const raid = await client().createRaid(session.guildDiscordId, picked, time.trim() || undefined);
    setNotice(w("posted", lang).replace("{title}", raid.title).replace("{when}", raid.at ? formatWhen(raid.at, lang) : ""));
    setPicked(null); setTime("");
    onChanged?.();
  });
  const change = (body: { start: true } | { memberId: string; status: AttendanceMark }) => run(async () => {
    if (!sheet || sheet === "none") return;
    const next = parseAttendance(await client().manageRaid(session.guildDiscordId, sheet.raid.id, body));
    if (next) setSheet(next);
    if ("start" in body) onChanged?.();
  });
  return <View style={common.hero}>
    <Text style={[common.label, { marginTop: 0 }]}>{w("title", lang)}</Text>
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={common.textButton}>
      <Text style={common.textButtonLabel}>{w(open ? "close" : "open", lang)}</Text>
    </Pressable>
    {open ? <>
      {busy && templates === null ? <ActivityIndicator color={colors.gold} /> : null}
      {templates ? <>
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
            return <View style={{ gap: 8 }}>
              <Text style={common.muted}>{[tpl.title, tpl.time ? w("usual", lang).replace("{time}", tpl.time) : null, tpl.weekly ? w("weekly", lang) : null].filter(Boolean).join(" · ")}</Text>
              <TextInput value={time} onChangeText={setTime} placeholder={w("time", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={60} accessibilityLabel={w("time", lang)} />
              <Pressable onPress={() => void post()} disabled={busy} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("postIt", lang)}</Text></Pressable>
            </View>;
          })() : null}
        </>}
      </> : null}
      {sheet ? <>
        <Text style={common.label}>{w("tonight", lang)}</Text>
        {sheet === "none" ? <Text style={common.muted}>{w("noRaid", lang)}</Text> : <>
          <Text style={common.heroTitle}>{sheet.raid.title}</Text>
          <Text style={common.muted}>{sheet.raid.at ? formatWhen(sheet.raid.at, lang) : ""}</Text>
          {sheet.raid.status === "PLANNED" ? <>
            <Pressable onPress={() => void change({ start: true })} disabled={busy} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("start", lang)}</Text></Pressable>
            <Text style={common.muted}>{w("startNote", lang)}</Text>
          </> : sheet.players.length === 0 ? <Text style={common.muted}>{w("nobody", lang)}</Text> : sheet.players.map((p) => <View key={p.memberId} style={{ gap: 4, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.line }}>
            <Text style={common.body}>{p.name}{p.role ? ` · ${roleLabel(p.role, lang)}` : ""}{p.late ? " ⏱" : ""}</Text>
            <View style={[common.langRow, { flexWrap: "nowrap" }]}>
              {ATTENDANCE_MARKS.map((mark) => <Pressable key={mark} onPress={() => void change({ memberId: p.memberId, status: mark })} disabled={busy} accessibilityRole="radio"
                accessibilityState={{ selected: p.attendance === mark, disabled: busy }} accessibilityLabel={`${p.name}: ${w(mark, lang)}`} style={[common.lang, { flex: 1, paddingHorizontal: 2 }, p.attendance === mark && common.langOn]}>
                <Text style={[common.langText, p.attendance === mark && common.langTextOn]} numberOfLines={1}>{w(mark, lang)}</Text>
              </Pressable>)}
            </View>
          </View>)}
        </>}
      </> : null}
      {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </> : null}
  </View>;
}
