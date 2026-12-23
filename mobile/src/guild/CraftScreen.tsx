import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { addRecent, craftersByToday, parseRecent, categoryIcon, categoryLabel, categoryPath, childCategories, clampQuantity, MIN_SEARCH, noteWithTip, parentCategory, parseCrafting, parseQuantity, professionLabel, professionsOf, qualityColor, requestAge, sampleCrafting, seenToday, seenTodayCount, splitRequests, visibleItems, type CraftableItem, type CraftRequestRow, type Crafting } from "../crafting";
import { errorText } from "../errors";
import type { Lang } from "../i18n";
import { clearSession, readCraftRecent, saveCraftRecent, type Session } from "../storage";
import { CraftOrders } from "./CraftOrders";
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
  notCancelled: { en: "That request was not cancelled.", fr: "Cette demande n'a pas été annulée." },
  // 12 Dec 2026: Dragonflight-style browsing.
  browse: { en: "BROWSE BY CATEGORY", fr: "PARCOURIR PAR CATÉGORIE" },
  popular: { en: "POPULAR", fr: "POPULAIRE" },
  guildOnly: { en: "👥 Guild can craft", fr: "👥 La guilde sait le faire" },
  everything: { en: "📜 Every recipe", fr: "📜 Toutes les recettes" },
  back: { en: "‹ Back", fr: "‹ Retour" },
  seenToday: { en: "{n} seen today", fr: "{n} vu(s) aujourd'hui" },
  nobodyYet: { en: "Nobody has shared it yet: ask by name", fr: "Personne ne l'a encore partagée : demande-la par son nom" },
  level: { en: "Lvl {n}", fr: "Niv. {n}" },
  emptyCategory: { en: "Nothing here the guild can craft yet. Tap Every recipe to ask for anything.", fr: "Rien ici que la guilde sait faire pour l'instant. Touche Toutes les recettes pour demander n'importe quoi." },
  materials: { en: "Materials", fr: "Composants" },
  iBring: { en: "📦 I bring them", fr: "📦 Je les fournis" },
  crafterBrings: { en: "🔨 Crafter provides", fr: "🔨 L'artisan les fournit" },
  tip: { en: "Tip for the crafter", fr: "Pourboire pour l'artisan" },
  noTip: { en: "No tip", fr: "Sans pourboire" },
  howOnline: { en: "🟢 A crafter was on today: whisper them in game, meet and trade.", fr: "🟢 Un artisan était là aujourd'hui : chuchote-lui en jeu, rejoins-le et fais l'échange." },
  howMail: { en: "📬 A crafter claims it later and mails you the item.", fr: "📬 Un artisan la prendra plus tard et t'enverra l'objet par courrier." },
  howNobody: { en: "⏳ It waits on Discord for a crafter who knows it.", fr: "⏳ La demande attend sur Discord un artisan qui la connaît." },
  howMats: { en: "Trade the materials, or mail them once someone claims it.", fr: "Échange les composants, ou envoie-les par courrier quand quelqu'un la prend." },
  recent: { en: "RECENT", fr: "RÉCENT" },
  moreOptions: { en: "More options ▾", fr: "Plus d'options ▾" },
  lessOptions: { en: "Fewer options ▴", fr: "Moins d'options ▴" }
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
  // 12 Dec 2026: the category being browsed ("" = the top) and Every recipe (recipes nobody in the guild shared yet).
  const [category, setCategory] = useState("");
  const [all, setAll] = useState(false);
  const latest = useRef(0);
  // Page review 5 (22 Dec 2026, Kevin: "All 6"): my last searches as chips, kept on this phone.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { let live = true; void readCraftRecent().then((raw) => { if (live) setRecent(parseRecent(raw)); }); return () => { live = false; }; }, []);
  const remember = (q: string) => setRecent((list) => { const next = addRecent(list, q); void saveCraftRecent(next.join("\n")); return next; });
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
      if (!session) { setData(sampleCrafting(query, category, all)); return; }
      setLoading(true);
      const browsing = query.trim().length === 0;
      new GuildedClient(session.apiOrigin, session.companionCredential).crafting(session.guildDiscordId, query.trim(), browsing ? { tree: true, category: category || null, all } : { all })
        .then((body) => { if (request === latest.current) { setData(parseCrafting(body)); setError(null); } })
        .catch(async (e: unknown) => {
          if (e instanceof ApiError && e.status === 401) await clearSession();
          if (request === latest.current) setError(errorText(e, lang, w("failed", lang)));
        })
        .finally(() => { if (request === latest.current) setLoading(false); });
    }, query ? 400 : 0);
    return () => clearTimeout(timer);
  }, [session, query, lang, reload, category, all]);

  useOnPull(async () => {
    if (!session) return;
    const request = ++latest.current;
    try {
      const body = await new GuildedClient(session.apiOrigin, session.companionCredential).crafting(session.guildDiscordId, query.trim(), query.trim() ? { all } : { tree: true, category: category || null, all });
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
  const browsingItems = typed === 0 && category && data ? data.items : [];
  const shown = searching && data ? visibleItems(data.items, query, activeProfession) : browsingItems;
  const tops = childCategories(data?.categories ?? [], "");
  const children = childCategories(data?.categories ?? [], category);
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
  // My open requests first (page review 5): what I come back to check sits above the search, and only when there is one.
  const requests = !data || (asked.length === 0 && crafting.length === 0) ? null : <Card>
    {asked.length > 0 ? <><Text style={[common.label, { marginTop: 0 }]}>{w("mineCount", lang).replace("{n}", String(asked.length))}</Text>{asked.map(requestRow)}</> : null}
    {crafting.length > 0 ? <><Text style={[common.label, asked.length === 0 && { marginTop: 0 }]}>{w("craftingFor", lang)}</Text>{crafting.map(requestRow)}</> : null}
  </Card>;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {requests}
    <View>
      <TextInput value={query} onChangeText={(text) => { setQuery(text); setPicked(null); setDone(null); setProfession(null); }} placeholder={w("search", lang)} placeholderTextColor={colors.muted}
        accessibilityLabel={w("search", lang)} autoCorrect={false} returnKeyType="search" onSubmitEditing={() => { Keyboard.dismiss(); remember(query); }} maxLength={60} style={[common.input, { paddingRight: 48 }]} />
      {query ? <Pressable onPress={() => { setQuery(""); setPicked(null); setProfession(null); }} accessibilityRole="button" accessibilityLabel={w("clear", lang)} hitSlop={8}
        style={{ position: "absolute", right: 0, top: 8, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.muted, fontSize: 20 }}>×</Text>
      </Pressable> : null}
    </View>
    {error ? <View><Text accessibilityRole="alert" style={common.error}>{error}</Text>
      <Pressable onPress={() => setReload((n) => n + 1)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}><Text style={common.textButtonLabel}>{w("retry", lang)}</Text></Pressable></View> : null}
    {done ? <Text accessibilityRole="alert" style={[common.body, { color: colors.green }]}>{done}</Text> : null}
    <View style={common.chips} accessibilityLabel={w("guildOnly", lang)}>
      {[false, true].map((every) => <Pressable key={String(every)} onPress={() => { setAll(every); setPicked(null); }} accessibilityRole="button" accessibilityState={{ selected: all === every }}
        style={[common.chip, all === every && common.chipOn]}><Text style={[common.chipText, all === every && common.chipTextOn]}>{w(every ? "everything" : "guildOnly", lang)}</Text></Pressable>)}
    </View>
    {typed === 0 && tops.length > 0 ? <>
      <Text style={common.label}>{w("browse", lang)}</Text>
      {category ? <Pressable onPress={() => { setCategory(parentCategory(category)); setPicked(null); }} accessibilityRole="button" accessibilityLabel={`${w("back", lang)}, ${categoryPath(category, lang)}`}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={common.textButtonLabel}>{w("back", lang)}</Text>
        <Text style={[common.body, { flex: 1 }]} numberOfLines={1}>{categoryIcon(category)} {categoryPath(category, lang)}</Text>
      </Pressable> : null}
      {children.length > 0 ? <View style={common.chips}>
        {children.map((node) => <Pressable key={node.id} onPress={() => { setCategory(node.id); setPicked(null); setDone(null); }} accessibilityRole="button"
          accessibilityLabel={`${categoryLabel(node.id, lang)}, ${node.count}`} style={[common.chip, { minHeight: 44, justifyContent: "center" }]}>
          <Text style={common.chipText}>{category ? "" : `${categoryIcon(node.id)} `}{categoryLabel(node.id, lang)} <Text style={{ color: colors.muted }}>{node.count}</Text></Text>
        </Pressable>)}
      </View> : null}
      {category && data && !loading && data.items.length === 0 ? <Text style={common.muted}>{w("emptyCategory", lang)}</Text> : null}
    </> : null}
    {typed === 0 && recent.length > 0 ? <>
      <Text style={common.label}>{w("recent", lang)}</Text>
      <View style={common.chips}>
        {recent.map((q) => <Pressable key={q} onPress={() => { setQuery(q); setPicked(null); setDone(null); setProfession(null); }} accessibilityRole="button" style={common.chip}>
          <Text style={common.chipText}>🕘 {q}</Text></Pressable>)}
      </View>
    </> : null}
    {typed === 0 && !category ? <>
      {tops.length > 0 ? <Text style={common.label}>{w("popular", lang)}</Text> : <Text style={common.muted}>{w("idle", lang)}</Text>}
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
      : <ItemRow key={item.itemKey} item={item} lang={lang} now={now} onPress={() => { Keyboard.dismiss(); setPicked(item); setDone(null); if (searching) remember(query); }} />)}
    {typed === 0 ? <CraftOrders lang={lang} session={session} reloadKey={reload} onClaimed={() => setReload((n) => n + 1)} /> : null}
  </>;
}

/** One result: the name in its quality colour, then profession, level and who can make it (green when seen today). */
function ItemRow({ item, lang, now, onPress }: { item: CraftableItem; lang: Lang; now: number; onPress: () => void }) {
  const today = seenTodayCount(item, now);
  const colour = qualityColor(item.quality);
  const who = item.known === false ? w("nobodyYet", lang)
    : today > 0 ? `🟢 ${w("seenToday", lang).replace("{n}", String(today))} · ${craftersByToday(item, now).map((c) => c.name).join(", ")}` : item.crafters.join(", ");
  const meta = [professionLabel(item.profession, lang), item.level ? w("level", lang).replace("{n}", String(item.level)) : ""].filter(Boolean).join(" · ");
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.itemName}, ${meta}. ${who}. ${w("ask", lang)}`} style={common.row}>
    <View style={{ flex: 1 }}>
      <Text style={[common.body, colour ? { color: colour } : null]}>{item.itemName}</Text>
      <Text style={common.muted}>{meta}</Text>
      <Text style={[common.muted, today > 0 && { color: colors.green }]} numberOfLines={1}>{who}</Text>
    </View>
    <Text style={common.textButtonLabel}>{w("ask", lang)}</Text>
  </Pressable>;
}

/** How the item changes hands: face to face when a crafter was on today, by mail otherwise. */
function deliveryHint(item: CraftableItem, crafter: string | null, lang: Lang): string {
  if (item.crafters.length === 0) return w("howNobody", lang);
  const now = Date.now();
  const on = crafter ? seenToday(item.crafterSeen?.find((c) => c.name === crafter)?.seen, now) : seenTodayCount(item, now) > 0;
  return w(on ? "howOnline" : "howMail", lang);
}

function AskCard({ lang, item, session, onSent, onCancel }: { lang: Lang; item: CraftableItem; session: Session | null; onSent: () => void; onCancel: () => void }) {
  const [quantity, setQuantity] = useState(1);
  const [crafter, setCrafter] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [mats, setMats] = useState(false);
  const [tip, setTip] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Materials, tip and note behind "More options" (page review 5): a quick request is quantity, crafter, Ask.
  const [more, setMore] = useState(false);
  const send = async () => {
    if (busy) return;
    if (!session) { onSent(); return; }
    setBusy(true); setProblem(null);
    try {
      await new GuildedClient(session.apiOrigin, session.companionCredential).requestCraft(session.guildDiscordId, item.itemKey, quantity, noteWithTip(note, tip, lang) || undefined, crafter ?? undefined, mats);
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
    {item.crafters.length > 0 ? <>
      <Text style={common.muted}>{w("crafters", lang)}</Text>
      <View style={common.chips}>{[chip(w("anyone", lang), crafter === null, () => setCrafter(null)),
        ...craftersByToday(item, Date.now()).map((row) => chip(`${row.today ? "🟢 " : ""}${row.name}`, crafter === row.name, () => setCrafter(row.name)))]}</View>
    </> : null}
    <Text style={[common.muted, { color: colors.text }]}>{deliveryHint(item, crafter, lang)}{mats ? `\n${w("howMats", lang)}` : ""}</Text>
    <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityState={{ expanded: more }} style={common.textButton}>
      <Text style={common.textButtonLabel}>{w(more ? "lessOptions" : "moreOptions", lang)}</Text>
    </Pressable>
    {more ? <>
      <Text style={common.muted}>{w("materials", lang)}</Text>
      <View style={common.chips}>{[chip(w("crafterBrings", lang), !mats, () => setMats(false)), chip(w("iBring", lang), mats, () => setMats(true))]}</View>
      <Text style={common.muted}>{w("tip", lang)}</Text>
      <View style={common.chips}>{[0, 1, 5, 10, 25].map((gold) => chip(gold ? `${gold}g` : w("noTip", lang), tip === gold, () => setTip(gold)))}</View>
      <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} accessibilityLabel={w("note", lang)} maxLength={300} style={common.input} />
    </> : null}
    {problem ? <Text accessibilityRole="alert" style={common.error}>{problem}</Text> : null}
    <Pressable onPress={() => void send()} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }} style={[common.primary, busy && common.disabled]}>
      <Text style={common.primaryText}>{busy ? w("asking", lang) : `${w("ask", lang)}${quantity > 1 ? ` (${quantity})` : ""}`}</Text>
    </Pressable>
    <Pressable onPress={onCancel} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
  </Card>;
}
