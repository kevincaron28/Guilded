import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { errorText } from "../../errors";
import { formatWhen, type Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { colors } from "../../ui";
import { common } from "../../ui/common";
import { openRaidBody, parseOpenRaidAnswer, parseOpenRaidForm, type Half, type OpenRaidForm } from "./openRaid";

// Guild > Raids: any member posts an open raid (roadmap FR1), the same as Post a group > Raid in Discord: the raid, the day, the hours,
// the loot and a note. It goes to the raid signup channel, led by whoever posts it. Raids of a core are planned in Discord, never here.

const words = {
  button: { en: "🐉 Post an open raid", fr: "🐉 Publier un raid ouvert" },
  close: { en: "Close", fr: "Fermer" },
  title: { en: "OPEN RAID", fr: "RAID OUVERT" },
  intro: { en: "Everyone in the guild can sign up. You lead it, and your sign-up post goes to Discord.", fr: "Toute la guilde peut s'inscrire. Tu le mènes, et l'inscription est publiée dans Discord." },
  seats: { en: "{t} tanks · {h} healers · {d} DPS", fr: "{t} tanks · {h} heals · {d} DPS" },
  day: { en: "DAY", fr: "JOUR" },
  start: { en: "Starts, like 8pm", fr: "Début, ex. 20h" },
  end: { en: "Ends (optional)", fr: "Fin (facultatif)" },
  zone: { en: "Hours are your server's ({zone}).", fr: "Les heures sont celles de ton serveur ({zone})." },
  loot: { en: "LOOT", fr: "BUTIN" },
  note: { en: "Note (optional), like: alts welcome", fr: "Note (facultatif), ex. rerolls bienvenus" },
  post: { en: "Post the raid", fr: "Publier le raid" },
  ask: { en: "Morning or evening?", fr: "Le matin ou le soir ?" },
  posted: { en: "Posted {title} for {when}. Pick your own role on it below.", fr: "{title} publié pour {when}. Choisis ton rôle dessus, plus bas." },
  unavailable: { en: "Your Guilded server does not offer this on the phone yet. In Discord: Post a group > Raid.", fr: "Ton serveur Guilded n'offre pas encore ceci sur le téléphone. Dans Discord : Publier un groupe > Raid." },
  failed: { en: "The raid was not posted. Try again.", fr: "Le raid n'a pas été publié. Réessaie." }
} as const;
const w = (key: keyof typeof words, lang: Lang, vars: Record<string, string> = {}) => words[key][lang].replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? "");

/** onPosted: the new raid's id, so Guild > Raids reloads and opens it. */
export function OpenRaidPost({ lang, session, onPosted }: { lang: Lang; session: Session; onPosted: (raidId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<OpenRaidForm | "none" | null>(null);
  const [raid, setRaid] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [loot, setLoot] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState<{ half: Half; label: string }[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const run = async (work: (client: GuildedClient) => Promise<void>) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await work(new GuildedClient(session.apiOrigin, session.companionCredential)); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failed", lang)));
    } finally { sending.current = false; setBusy(false); }
  };
  const load = () => run(async (client) => {
    const body = await client.v1(`/api/v1/me/open-raid?guild=${encodeURIComponent(session.guildDiscordId)}&lang=${lang}`, { fallback: w("failed", lang), missingIsNull: true });
    const next = parseOpenRaidForm(body);
    setForm(next ?? "none");
    if (next) { setRaid((now) => now ?? next.raids[0]!.id); setDay(next.days[0]!.value); setLoot((now) => now ?? next.defaultLoot); }
  });
  const toggle = () => { setOpen(!open); setProblem(null); setNotice(null); setAsk(null); if (!open) void load(); };
  const post = (half?: Half) => run(async (client) => {
    if (!raid || !day || !start.trim()) return;
    const answer = parseOpenRaidAnswer(await client.v1("/api/v1/me/open-raid", { method: "POST", fallback: w("failed", lang),
      body: { guildDiscordId: session.guildDiscordId, lang, ...openRaidBody({ raid, day, start, end, loot: loot ?? "", note, ...(half ? { half } : {}) }) } }));
    if (!answer) { setProblem(w("failed", lang)); return; }
    if (answer.kind === "ask") { setAsk(answer.choices); return; }
    setNotice(w("posted", lang, { title: answer.raid.title, when: formatWhen(answer.raid.at, lang) }));
    setOpen(false); setAsk(null); setStart(""); setEnd(""); setNote("");
    onPosted(answer.raid.id);
  });
  // Any change after the question makes its answer stale.
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setAsk(null); setProblem(null); };
  const chips = (items: { id: string; label: string }[], value: string | null, set: (id: string) => void) => <View style={common.chips}>
    {items.map((item) => <Pressable key={item.id} onPress={() => set(item.id)} accessibilityRole="radio" accessibilityState={{ selected: item.id === value }} style={[common.chip, item.id === value && common.chipOn]}>
      <Text style={[common.chipText, item.id === value && common.chipTextOn]}>{item.label}</Text>
    </Pressable>)}
  </View>;
  const ready = form && form !== "none" ? form : null;
  const picked = ready?.raids.find((row) => row.id === raid);

  return <View style={{ gap: 6 }}>
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[common.secondary, { marginTop: 0 }, open && { borderColor: colors.gold }]}>
      <Text style={common.secondaryText}>{w(open ? "close" : "button", lang)}</Text>
    </Pressable>
    {open ? <View style={common.hero}>
      <Text style={[common.label, { marginTop: 0 }]}>{w("title", lang)}</Text>
      {busy && !form ? <ActivityIndicator color={colors.gold} style={{ marginTop: 10 }} /> : null}
      {form === "none" ? <Text style={common.muted}>{w("unavailable", lang)}</Text> : null}
      {ready?.refusal ? <Text style={common.body}>{ready.refusal}</Text> : ready ? <View style={{ gap: 4 }}>
        <Text style={common.muted}>{w("intro", lang)}</Text>
        {chips(ready.raids.map((row) => ({ id: row.id, label: row.name })), raid, change(setRaid))}
        {picked ? <Text style={common.muted}>{w("seats", lang, { t: String(picked.tanks), h: String(picked.healers), d: String(picked.dps) })}</Text> : null}
        <Text style={common.label}>{w("day", lang)}</Text>
        {chips(ready.days.map((row) => ({ id: row.value, label: row.label })), day, change(setDay))}
        <View style={common.langRow}>
          <TextInput value={start} onChangeText={change(setStart)} placeholder={w("start", lang)} placeholderTextColor={colors.muted} style={[common.input, { flex: 1 }]} maxLength={12} accessibilityLabel={w("start", lang)} />
          <TextInput value={end} onChangeText={change(setEnd)} placeholder={w("end", lang)} placeholderTextColor={colors.muted} style={[common.input, { flex: 1 }]} maxLength={12} accessibilityLabel={w("end", lang)} />
        </View>
        {ready.timeZone ? <Text style={common.muted}>{w("zone", lang, { zone: ready.timeZone.replace(/_/g, " ") })}</Text> : null}
        <Text style={common.label}>{w("loot", lang)}</Text>
        {chips(ready.loot.map((row) => ({ id: row.id, label: row.name })), loot, change(setLoot))}
        <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={200} accessibilityLabel={w("note", lang)} />
        {ask ? <>
          <Text style={common.body} accessibilityLiveRegion="polite">{w("ask", lang)}</Text>
          {ask.map((choice) => <Pressable key={choice.half} onPress={() => void post(choice.half)} disabled={busy} accessibilityRole="button" style={common.secondary}>
            <Text style={common.secondaryText}>{choice.half === "pm" ? "🌙" : "☀️"} {choice.label}</Text></Pressable>)}
        </> : <Pressable onPress={() => void post()} disabled={busy || !start.trim()} accessibilityRole="button" accessibilityState={{ disabled: busy || !start.trim() }} style={[common.primary, (busy || !start.trim()) && common.disabled]}>
          <Text style={common.primaryText}>{w("post", lang)}</Text></Pressable>}
      </View> : null}
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </View> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
  </View>;
}
