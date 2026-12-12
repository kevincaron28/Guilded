import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { clampQuantity, MIN_SEARCH, parseCrafting, parseQuantity, professionLabel, professionsOf, requestAge, sampleCrafting, splitRequests, visibleItems, type CraftableItem, type CraftRequestRow, type Crafting } from "../crafting";
import { errorText } from "../errors";
import type { Lang } from "../i18n";
import { clearSession, type Session } from "../storage";
import { Card, EmptyState, colors, useOnPull } from "../ui";
import { common } from "../ui/common";

// Guild tab, Crafting part (phone app 0.6.0): search who in the guild can make an item, ask for it, see my open requests.
// The request is the same as /craft request in Discord and the addon's Request button: posted on the craft board,
// shown on every guild addon's Orders page, claimed and finished by a crafter in game or in Discord.

const words = {
  intro: { en: "Who in the guild can make it? From the recipes their addons scanned. A request goes to the craft board and the Orders page in game.", fr: "Qui dans la guilde peut le fabriquer ? D'après les recettes lues par leurs addons. Une demande va au tableau d'artisanat et à la page Commandes en jeu." },
  search: { en: "Search an item, e.g. Major Healing Potion", fr: "Cherche un objet, ex. Potion de soins majeure" },
  short: { en: "Type at least two letters.", fr: "Tape au moins deux lettres." },
  none: { en: "Nobody in the guild has this recipe yet (or their addon has not scanned it).", fr: "Personne dans la guilde n'a encore cette recette (ou son addon ne l'a pas lue)." },
  quantity: { en: "Quantity", fr: "Quantité" },
  ask: { en: "Ask for it", fr: "Le demander" },
  anyone: { en: "Anyone", fr: "N'importe qui" },
  note: { en: "Note for the crafter (optional)", fr: "Note pour l'artisan (facultatif)" },
  sent: { en: "Request sent. A crafter will claim it in game or in Discord.", fr: "Demande envoyée. Un artisan la prendra en jeu ou dans Discord." },
  sampleSent: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  mine: { en: "MY REQUESTS", fr: "MES DEMANDES" },
  noMine: { en: "No open request.", fr: "Aucune demande ouverte." },
  open: { en: "waiting for a crafter", fr: "en attente d'un artisan" },
  claimed: { en: "claimed by {name}", fr: "prise par {name}" },
  forYou: { en: "you are crafting it", fr: "tu la fabriques" },
  failed: { en: "Crafting is unavailable right now.", fr: "L'artisanat est indisponible pour le moment." },
  notSent: { en: "That request was not sent.", fr: "Cette demande n'a pas été envoyée." },
  cancelIt: { en: "Cancel request", fr: "Annuler la demande" },
  confirmCancel: { en: "Tap again to cancel", fr: "Touche encore pour annuler" },
  clear: { en: "Clear search", fr: "Effacer la recherche" },
  all: { en: "All", fr: "Tout" },
  idle: { en: "Search an item above to see who can make it.", fr: "Cherche un objet plus haut pour voir qui peut le fabriquer." },
  results: { en: "{n} found", fr: "{n} trouvé(s)" },
  noneFilter: { en: "Nothing for this profession. Pick All.", fr: "Rien pour ce métier. Choisis Tout." },
  retry: { en: "Try again", fr: "Réessayer" },
  crafters: { en: "Crafters", fr: "Artisans" },
  lessQty: { en: "Fewer", fr: "Moins" },
  moreQty: { en: "More", fr: "Plus" },
  asking: { en: "Sending...", fr: "Envoi..." },
  cancel: { en: "Cancel", fr: "Annuler" },
  craftingFor: { en: "I AM CRAFTING", fr: "JE FABRIQUE" },
  mineCount: { en: "MY REQUESTS ({n})", fr: "MES DEMANDES ({n})" },
  searching: { en: "Searching...", fr: "Recherche..." },
  cancelled: { en: "Request cancelled.", fr: "Demande annulée." },
  notCancelled: { en: "That request was not cancelled.", fr: "Cette demande n'a pas été annulée." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
/** (12 Dec 2026 polish) One-tap searches for what raiders ask crafters most, so the page is never a bare search box. */
const QUICK: Record<Lang, { icon: string; q: string }[]> = {
  en: [{ icon: "🧪", q: "Potion" }, { icon: "⚗️", q: "Flask" }, { icon: "🍷", q: "Elixir" }, { icon: "🩹", q: "Bandage" }, { icon: "🎒", q: "Bag" }, { icon: "🔫", q: "Shells" }, { icon: "🛡️", q: "Armor Kit" }, { icon: "🍖", q: "Feast" }],
  fr: [{ icon: "🧪", q: "Potion" }, { icon: "⚗️", q: "Flacon" }, { icon: "🍷", q: "Élixir" }, { icon: "🩹", q: "Bandage" }, { icon: "🎒", q: "Sac" }, { icon: "🔫", q: "Balles" }, { icon: "🛡️", q: "Nécessaire" }, { icon: "🍖", q: "Festin" }]
};

/** `session` null: the sample guild (made-up crafters, nothing is sent). */
export function CraftScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Crafting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<CraftableItem | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [profession, setProfession] = useState<string | null>(null);
  const latest = useRef(0);
  // Cancelling takes two taps: the first arms the button for that request.
  const [arming, setArming] = useState<string | null>(null);
  const cancelling = useRef(false);
  const cancelRequest = async (id: string) => {
    if (arming !== id) { setArming(id); setTimeout(() => setArming((now) => now === id ? null : now), 4000); return; }
    if (cancelling.current) return;
    cancelling.current = true; setDone(null); setError(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).cancelCraft(session.guildDiscordId, id);
      setDone(session ? w("cancelled", lang) : w("sampleSent", lang));
      setReload((n) => n + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      setError(errorText(e, lang, w("notCancelled", lang)));
    } finally { cancelling.current = false; setArming(null); }
  };
  // Searches 400 ms after the last key, and loads my requests on open; an older answer never replaces a newer one.
  useEffect(() => {
    const request = ++latest.current;
    const timer = setTimeout(() => {
      if (!session) { setData(sampleCrafting(query)); return; }
      setLoading(true);
      new GuildedClient(session.apiOrigin, session.companionCredential).crafting(session.guildDiscordId, query.trim())
        .then((body) => { if (request === latest.current) { setData(parseCrafting(body)); setError(null); } })
        .catch(async (e: unknown) => {
          if (e instanceof ApiError && e.status === 401) await clearSession();
          if (request === latest.current) setError(errorText(e, lang, w("failed", lang)));
        })
        .finally(() => { if (request === latest.current) setLoading(false); });
    }, query ? 400 : 0);
    return () => clearTimeout(timer);
  }, [session, query, lang, reload]);

  useOnPull(async () => {
    if (!session) return;
    const request = ++latest.current;
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).crafting(session.guildDiscordId, query.trim());
      if (request === latest.current) { setData(parseCrafting(body)); setError(null); }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      if (request === latest.current) setError(errorText(e, lang, w("failed", lang)));
    } finally { if (request === latest.current) setLoading(false); }
  });

  const typed = query.trim().length;
  const searching = typed >= MIN_SEARCH;
  const professions = searching && data ? professionsOf(data.items) : [];
  const activeProfession = profession && professions.includes(profession) ? profession : null;
  const shown = searching && data ? visibleItems(data.items, query, activeProfession) : [];
  const { asked, crafting } = splitRequests(data?.requests ?? []);
  const now = Date.now();
  const requestRow = (row: CraftRequestRow) => <View key={row.id} style={common.row} accessible accessibilityLabel={`${row.quantity > 1 ? `${row.quantity} × ` : ""}${row.item}`}>
    <View style={{ flex: 1 }}>
      <Text style={common.body}>{row.quantity > 1 ? `${row.quantity} × ` : ""}{row.item}</Text>
      <Text style={common.muted}>{[!row.mine ? w("forYou", lang) : row.status === "CLAIMED" ? w("claimed", lang).replace("{name}", row.crafter ?? "?") : w("open", lang), requestAge(row.createdAt, now, lang)].filter(Boolean).join(" · ")}</Text>
    </View>
    {row.mine ? <Pressable onPress={() => void cancelRequest(row.id)} accessibilityRole="button" accessibilityLabel={`${w(arming === row.id ? "confirmCancel" : "cancelIt", lang)}, ${row.item}`} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={[common.textButtonLabel, arming === row.id && { color: colors.red }]}>{w(arming === row.id ? "confirmCancel" : "cancelIt", lang)}</Text>
    </Pressable> : null}
  </View>;
  const requests = !data ? null : <>
    <Text style={common.label}>{w("mineCount", lang).replace("{n}", String(asked.length))}</Text>
    {asked.length === 0 ? <Text style={common.muted}>{w("noMine", lang)}</Text> : asked.map(requestRow)}
    {crafting.length > 0 ? <><Text style={common.label}>{w("craftingFor", lang)}</Text>{crafting.map(requestRow)}</> : null}
  </>;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    <View>
      <TextInput value={query} onChangeText={(text) => { setQuery(text); setPicked(null); setDone(null); setProfession(null); }} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
        accessibilityLabel={w("search", lang)} autoCorrect={false} returnKeyType="search" onSubmitEditing={() => Keyboard.dismiss()} maxLength={60} style={[common.input, { paddingRight: 48 }]} />
      {query ? <Pressable onPress={() => { setQuery(""); setPicked(null); setProfession(null); }} accessibilityRole="button" accessibilityLabel={w("clear", lang)} hitSlop={8}
        style={{ position: "absolute", right: 0, top: 8, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.muted, fontSize: 20 }}>×</Text>
      </Pressable> : null}
    </View>
    {error ? <View><Text accessibilityRole="alert" style={common.error}>{error}</Text>
      <Pressable onPress={() => setReload((n) => n + 1)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={common.textButtonLabel}>{w("retry", lang)}</Text></Pressable></View> : null}
    {done ? <Text accessibilityRole="alert" style={[common.body, { color: colors.green }]}>{done}</Text> : null}
    {typed === 0 ? <>
      <Text style={common.muted}>{w("idle", lang)}</Text>
      <View style={common.chips}>
        {QUICK[lang].map((quick) => <Pressable key={quick.q} onPress={() => { setQuery(quick.q); setPicked(null); setDone(null); setProfession(null); }} accessibilityRole="button" style={common.chip}>
          <Text style={common.chipText}>{quick.icon} {quick.q}</Text></Pressable>)}
      </View>
    </> : null}
    {typed > 0 && typed < MIN_SEARCH ? <Text style={common.muted}>{w("short", lang)}</Text> : null}
    {searching && loading ? <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><ActivityIndicator color={colors.gold} /><Text style={common.muted}>{w("searching", lang)}</Text></View> : null}
    {professions.length > 1 ? <View style={common.chips} accessibilityLabel={lang === "fr" ? "Métier" : "Profession"}>
      {[null, ...professions].map((name) => {
        const on = name === activeProfession;
        const label = name === null ? w("all", lang) : professionLabel(name, lang);
        return <Pressable key={name ?? "all"} onPress={() => setProfession(name)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[common.chip, on && common.chipOn]}>
          <Text style={[common.chipText, on && common.chipTextOn]}>{label}</Text></Pressable>;
      })}
    </View> : null}
    {searching && data && !loading && data.items.length === 0 ? <EmptyState art="search" boxed message={w("none", lang)} /> : null}
    {searching && data && data.items.length > 0 && shown.length === 0 ? <Text style={common.muted}>{w("noneFilter", lang)}</Text> : null}
    {shown.length > 0 ? <Text style={common.muted} accessibilityLiveRegion="polite">{w("results", lang).replace("{n}", String(shown.length))}</Text> : null}
    {shown.map((item) => picked?.itemKey === item.itemKey
      ? <AskCard key={item.itemKey} lang={lang} item={item} session={session} onCancel={() => setPicked(null)}
        onSent={() => { setPicked(null); setDone(session ? w("sent", lang) : w("sampleSent", lang)); setReload((n) => n + 1); }} />
      : <Pressable key={item.itemKey} onPress={() => { Keyboard.dismiss(); setPicked(item); setDone(null); }} accessibilityRole="button" accessibilityLabel={`${item.itemName}, ${professionLabel(item.profession, lang)}, ${w("crafters", lang)}: ${item.crafters.join(", ")}. ${w("ask", lang)}`} style={common.row}>
        <View style={{ flex: 1 }}>
          <Text style={common.body}>{item.itemName}</Text>
          <Text style={common.muted}>{[professionLabel(item.profession, lang), item.crafters.join(", ")].filter(Boolean).join(" · ")}</Text>
        </View>
        <Text style={common.textButtonLabel}>{w("ask", lang)}</Text>
      </Pressable>)}
    {requests}
  </>;
}

function AskCard({ lang, item, session, onSent, onCancel }: { lang: Lang; item: CraftableItem; session: Session | null; onSent: () => void; onCancel: () => void }) {
  const [quantity, setQuantity] = useState(1);
  const [crafter, setCrafter] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const send = async () => {
    if (busy) return;
    if (!session) { onSent(); return; }
    setBusy(true); setProblem(null);
    try {
      await new GuildedClient(session.apiOrigin, session.companionCredential).requestCraft(session.guildDiscordId, item.itemKey, quantity, note.trim() || undefined, crafter ?? undefined);
      onSent();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      setProblem(errorText(e, lang, w("notSent", lang)));
    } finally { setBusy(false); }
  };
  const chip = (label: string, on: boolean, press: () => void) => <Pressable key={label} onPress={press} accessibilityRole="button" accessibilityState={{ selected: on }}
    style={[common.chip, on && common.chipOn]}><Text style={[common.chipText, on && common.chipTextOn]}>{label}</Text></Pressable>;
  const step = (label: string, glyph: string, to: number) => <Pressable onPress={() => setQuantity(clampQuantity(to))} accessibilityRole="button" accessibilityLabel={label} style={[common.chip, { width: 48, alignItems: "center" }]}>
    <Text style={common.chipTextOn}>{glyph}</Text></Pressable>;
  return <Card>
    <Text style={common.heroTitle}>{item.itemName}</Text>
    <Text style={common.muted}>{w("quantity", lang)}</Text>
    <View style={[common.chips, { alignItems: "center" }]}>
      {step(w("lessQty", lang), "−", quantity - 1)}
      <TextInput value={String(quantity)} onChangeText={(t) => setQuantity(parseQuantity(t))} keyboardType="number-pad" maxLength={3} accessibilityLabel={w("quantity", lang)}
        style={[common.input, { marginTop: 0, width: 64, textAlign: "center" }]} />
      {step(w("moreQty", lang), "+", quantity + 1)}
      {[5, 10, 20].map((n) => chip(String(n), quantity === n, () => setQuantity(n)))}
    </View>
    <Text style={common.muted}>{w("crafters", lang)}</Text>
    <View style={common.chips}>{[chip(w("anyone", lang), crafter === null, () => setCrafter(null)), ...item.crafters.map((name) => chip(name, crafter === name, () => setCrafter(name)))]}</View>
    <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} accessibilityLabel={w("note", lang)} maxLength={300} style={common.input} />
    {problem ? <Text accessibilityRole="alert" style={common.error}>{problem}</Text> : null}
    <Pressable onPress={() => void send()} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }} style={[common.primary, busy && common.disabled]}>
      <Text style={common.primaryText}>{busy ? w("asking", lang) : `${w("ask", lang)}${quantity > 1 ? ` (${quantity})` : ""}`}</Text>
    </Pressable>
    <Pressable onPress={onCancel} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
  </Card>;
}
