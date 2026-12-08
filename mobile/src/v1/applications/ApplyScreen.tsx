import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { errorText } from "../../errors";
import type { Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, EmptyState, RetryCard, colors } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { EMPTY_DRAFT, applyBody, draftProblem, parseApplyForm, type ApplyDraft, type ApplyForm, type Role } from "./logic";

// Apply to a guild from its public page (Stats). Needs the Discord sign-in only: the player does not have to be in the guild yet.
// The public page knows the guild's slug (publicApi.ts PublicGuild.slug), not its Discord id, so the server accepts either.

const words = {
  title: { en: "Apply to {guild}", fr: "Postuler à {guild}" },
  back: { en: "Back", fr: "Retour" },
  signIn: { en: "Sign in with Discord in the Guilded app to apply.", fr: "Connecte-toi avec Discord dans l'app Guilded pour postuler." },
  closed: { en: "This guild is not taking applications right now.", fr: "Cette guilde ne prend pas de candidatures pour le moment." },
  pending: { en: "You already have an application waiting in this guild. The officers will answer on Discord.", fr: "Tu as déjà une candidature en attente dans cette guilde. Les officiers te répondront sur Discord." },
  failed: { en: "The application form is unavailable right now.", fr: "Le formulaire de candidature est indisponible pour le moment." },
  character: { en: "Character name", fr: "Nom du personnage" },
  className: { en: "Class", fr: "Classe" },
  spec: { en: "Specialization", fr: "Spécialisation" },
  role: { en: "Role", fr: "Rôle" },
  core: { en: "Raid core", fr: "Groupe de raid" },
  general: { en: "General application", fr: "Candidature générale" },
  experience: { en: "Raid experience", fr: "Expérience de raid" },
  availability: { en: "Availability", fr: "Disponibilités" },
  notes: { en: "Notes (optional)", fr: "Notes (facultatif)" },
  send: { en: "Send my application", fr: "Envoyer ma candidature" },
  missing: { en: "Fill in this answer: {field}.", fr: "Remplis cette réponse : {field}." },
  sent: { en: "Application sent. The officers will answer on Discord.", fr: "Candidature envoyée. Les officiers te répondront sur Discord." },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failedSend: { en: "That application was not sent.", fr: "Cette candidature n'a pas été envoyée." },
  TANK: { en: "Tank", fr: "Tank" }, HEALER: { en: "Healer", fr: "Soigneur" }, DPS: { en: "DPS", fr: "DPS" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];

const SAMPLE: ApplyForm = { guildDiscordId: "sample", guildName: "Sample guild", open: true, note: null, general: true, pending: false,
  classes: ["Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid"], roles: ["TANK", "HEALER", "DPS"], cores: [] };

function Chips<T extends string>({ values, value, label, onPick }: { values: readonly T[]; value: T | null; label: (v: T) => string; onPick: (v: T | null) => void }) {
  return <View style={common.chips}>{values.map((v) => <Pressable key={v} onPress={() => onPick(value === v ? null : v)} accessibilityRole="button" accessibilityState={{ selected: value === v }} style={[common.chip, value === v && common.chipOn]}>
    <Text style={[common.chipText, value === v && common.chipTextOn]}>{label(v)}</Text></Pressable>)}</View>;
}

export function ApplyScreen({ lang, session, guildDiscordId, slug, guildName, onBack }: { lang: Lang; session: Session | null; guildDiscordId?: string; slug?: string; guildName: string; onBack: () => void }) {
  const target = { ...(guildDiscordId ? { guildDiscordId } : {}), ...(slug ? { slug } : {}) };
  const form = useCachedResource<ApplyForm>(`apply.form.${guildDiscordId ?? slug ?? ""}`, async () => {
    if (!session) return SAMPLE;
    try {
      const query = guildDiscordId ? `guild=${encodeURIComponent(guildDiscordId)}` : `slug=${encodeURIComponent(slug ?? "")}`;
      const parsed = parseApplyForm(await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/apply-form?${query}`, { fallback: w("failed", lang) }));
      if (!parsed) throw new ApiError(w("failed", lang), 502);
      return parsed;
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  });
  const [draft, setDraft] = useState<ApplyDraft>(EMPTY_DRAFT);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const set = (patch: Partial<ApplyDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const data = form.data;
  const send = async () => {
    if (sending.current) return;
    const missing = draftProblem(draft);
    if (missing) { setProblem(w("missing", lang).replace("{field}", w(missing, lang))); return; }
    sending.current = true; setProblem(null); setNotice(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/apply", { method: "POST", body: applyBody(target, draft), fallback: w("failedSend", lang) });
      setNotice(session ? w("sent", lang) : w("sample", lang)); setSent(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await clearSession();
      setProblem(errorText(error, lang, w("failedSend", lang)));
    } finally { sending.current = false; }
  };
  const title = w("title", lang).replace("{guild}", data?.guildName ?? guildName);
  return <ScrollView contentContainerStyle={common.content} keyboardShouldPersistTaps="handled">
    <Pressable onPress={onBack} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>{w("back", lang).toUpperCase()}</Text></Pressable>
    <Text style={common.title} accessibilityRole="header">{title}</Text>
    {!session ? <Text style={common.muted}>{w("signIn", lang)}</Text> : null}
    {!data && form.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={form.retry} />
      : !data ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />
      : sent ? <Card><Text style={common.body} accessibilityLiveRegion="polite">{notice}</Text></Card>
      : !data.open ? <EmptyState art="guild" boxed message={w("closed", lang)} />
      : data.pending ? <EmptyState art="guild" boxed message={w("pending", lang)} />
      : <>
        {data.note ? <Text style={common.intro}>{data.note}</Text> : null}
        <Text style={common.label}>{w("character", lang).toUpperCase()}</Text>
        <TextInput value={draft.character} onChangeText={(character) => set({ character })} style={common.input} maxLength={60} autoCorrect={false} accessibilityLabel={w("character", lang)} />
        <Text style={common.label}>{w("className", lang).toUpperCase()}</Text>
        <Chips values={data.classes} value={data.classes.find((c) => c === draft.className) ?? null} label={(c) => c} onPick={(c) => set({ className: c ?? "" })} />
        <Text style={common.label}>{w("spec", lang).toUpperCase()}</Text>
        <TextInput value={draft.spec} onChangeText={(spec) => set({ spec })} style={common.input} maxLength={40} accessibilityLabel={w("spec", lang)} />
        {data.roles.length ? <>
          <Text style={common.label}>{w("role", lang).toUpperCase()}</Text>
          <Chips<Role> values={data.roles} value={draft.role} label={(r) => w(r, lang)} onPick={(role) => set({ role })} />
        </> : null}
        {data.cores.length ? <>
          <Text style={common.label}>{w("core", lang).toUpperCase()}</Text>
          <View style={common.chips}>
            {data.general ? <Pressable onPress={() => set({ coreId: null })} accessibilityRole="button" accessibilityState={{ selected: draft.coreId === null }} style={[common.chip, draft.coreId === null && common.chipOn]}>
              <Text style={[common.chipText, draft.coreId === null && common.chipTextOn]}>{w("general", lang)}</Text></Pressable> : null}
            {data.cores.map((core) => <Pressable key={core.id} onPress={() => set({ coreId: core.id })} accessibilityRole="button" accessibilityState={{ selected: draft.coreId === core.id }} style={[common.chip, draft.coreId === core.id && common.chipOn]}>
              <Text style={[common.chipText, draft.coreId === core.id && common.chipTextOn]}>{core.name}</Text></Pressable>)}
          </View>
        </> : null}
        <Text style={common.label}>{w("experience", lang).toUpperCase()}</Text>
        <TextInput value={draft.experience} onChangeText={(experience) => set({ experience })} style={common.input} maxLength={500} multiline accessibilityLabel={w("experience", lang)} />
        <Text style={common.label}>{w("availability", lang).toUpperCase()}</Text>
        <TextInput value={draft.availability} onChangeText={(availability) => set({ availability })} style={common.input} maxLength={200} accessibilityLabel={w("availability", lang)} />
        <Text style={common.label}>{w("notes", lang).toUpperCase()}</Text>
        <TextInput value={draft.notes} onChangeText={(notes) => set({ notes })} style={common.input} maxLength={500} multiline accessibilityLabel={w("notes", lang)} />
        {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
        <Pressable onPress={() => void send()} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{w("send", lang)}</Text></Pressable>
      </>}
  </ScrollView>;
}
