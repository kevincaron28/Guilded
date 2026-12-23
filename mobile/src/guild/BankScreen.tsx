import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { guildCacheKey } from "../cache";
import { errorText } from "../errors";
import { formatWhen, type Lang } from "../i18n";
import { QUALITY_COLORS, goldText, parseGuildBank, searchBank, type BankItemRow, type GuildBank } from "../guildData";
import { clearSession, type Session } from "../storage";
import { Card, EmptyState, LastUpdated, RetryCard, colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";
import { bankTabs, inTab, quickAmounts, sortBank, staleDays, type BankSort } from "../bankView";

// Guild tab, Bank part (December 2026): what the guild bank held when someone last opened it with Guilded, with a search, and
// "Ask for it", the same request as /bank request in Discord (officers get the card, you get a DM when it is handled). Contents
// only: who put in or took out what stays on the officers' website page.

const words = {
  intro: { en: "What the guild bank held the last time someone opened it with Guilded. Ask for an item and the officers get your request.", fr: "Ce que la banque de guilde contenait la dernière fois que quelqu'un l'a ouverte avec Guilded. Demande un objet et les officiers reçoivent ta demande." },
  off: { en: "Your officers keep the guild bank's contents private. Ask an officer.", fr: "Tes officiers gardent le contenu de la banque privé. Demande à un officier." },
  search: { en: "Search the bank", fr: "Chercher dans la banque" },
  gold: { en: "Gold", fr: "Or" },
  items: { en: "{n} ITEMS", fr: "{n} OBJETS" },
  none: { en: "Nothing matches.", fr: "Rien ne correspond." },
  empty: { en: "Nobody has opened the guild bank with Guilded yet.", fr: "Personne n'a encore ouvert la banque de guilde avec Guilded." },
  ask: { en: "Ask for it", fr: "Le demander" },
  how: { en: "How many?", fr: "Combien ?" },
  note: { en: "Note for the officers (optional)", fr: "Note pour les officiers (facultatif)" },
  send: { en: "Send the request", fr: "Envoyer la demande" },
  cancel: { en: "Cancel", fr: "Annuler" },
  sent: { en: "Request sent. You get a Discord DM when an officer handles it.", fr: "Demande envoyée. Tu reçois un MP Discord quand un officier la traite." },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failedSend: { en: "That request was not sent.", fr: "Cette demande n'a pas été envoyée." },
  mine: { en: "MY REQUESTS", fr: "MES DEMANDES" },
  failed: { en: "The guild bank is unavailable right now.", fr: "La banque de guilde est indisponible pour le moment." },
  more: { en: "Show more", fr: "Afficher plus" },
  cancelRequest: { en: "Cancel request", fr: "Annuler la demande" },
  cancelled: { en: "Request cancelled.", fr: "Demande annulée." },
  failedCancel: { en: "That request was not cancelled.", fr: "Cette demande n'a pas été annulée." },
  allTabs: { en: "All tabs", fr: "Tous les onglets" },
  sortName: { en: "A to Z", fr: "A à Z" }, sortStock: { en: "Most in stock", fr: "Plus en stock" }, sortQuality: { en: "Best quality", fr: "Meilleure qualité" },
  stale: { en: "Last read {n} days ago, so the stock may have changed.", fr: "Lue il y a {n} jours, le stock a peut-être changé." },
  all: { en: "All ({n})", fr: "Tout ({n})" },
  tooMany: { en: "The bank only had {n} the last time it was read.", fr: "La banque n'en avait que {n} à la dernière lecture." },
  PENDING: { en: "waiting", fr: "en attente" }, APPROVED: { en: "approved", fr: "approuvée" }, FULFILLED: { en: "given", fr: "remise" },
  DENIED: { en: "refused", fr: "refusée" }, CANCELLED: { en: "cancelled", fr: "annulée" }
} as const;
type Word = keyof typeof words;
const w = (key: Word, lang: Lang) => words[key][lang];
const statusWord = (status: string, lang: Lang) => status in words ? w(status as Word, lang) : status.toLowerCase();

const isBank = (data: unknown): data is GuildBank => typeof data === "object" && data !== null && "off" in data;
const SAMPLE: GuildBank = { off: false, observedAt: new Date().toISOString(), money: 4_523_100, items: [
  { id: 2589, name: "Linen Cloth", count: 140, quality: 1, tabs: ["Mats"] },
  { id: 2453, name: "Bruiseweed", count: 22, quality: 1, tabs: ["Herbs"] },
  { id: 929, name: "Healing Potion", count: 35, quality: 1, tabs: ["Consumables"] },
  { id: 7909, name: "Aquamarine", count: 3, quality: 2, tabs: ["Gems"] }
], requests: [] };

export function BankScreen({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<GuildBank>(session ? guildCacheKey(session.guildDiscordId, "bank") : "sample.bank", async () => {
    if (!session) return SAMPLE;
    try { return parseGuildBank(await new GuildedClient(session.apiOrigin, session.companionCredential).guildBank(session.guildDiscordId)); }
    catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, isBank);
  useOnPull(feed.reload);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(60);
  const [tab, setTab] = useState<string | null>(null);
  const [sort, setSort] = useState<BankSort>("name");
  const [asking, setAsking] = useState<BankItemRow | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  const data = feed.data;
  const cancelling = useRef(false);
  const cancelRequest = async (id: string) => {
    if (!session || cancelling.current) return;
    cancelling.current = true; setProblem(null); setNotice(null);
    try { await new GuildedClient(session.apiOrigin, session.companionCredential).cancelBankRequest(session.guildDiscordId, id); setNotice(w("cancelled", lang)); feed.reload(); }
    catch (error) { setNotice(errorText(error, lang, w("failedCancel", lang))); }
    finally { cancelling.current = false; }
  };
  const send = async () => {
    if (!asking || sending.current) return;
    const count = Math.max(1, Math.min(1000, Math.floor(Number(quantity) || 1)));
    sending.current = true; setProblem(null); setNotice(null);
    try {
      if (session) await new GuildedClient(session.apiOrigin, session.companionCredential).bankRequest(session.guildDiscordId, asking.name, count, note.trim() || undefined);
      setNotice(session ? w("sent", lang) : w("sample", lang));
      setAsking(null); setQuantity("1"); setNote("");
      if (session) feed.reload();
    } catch (error) { setProblem(errorText(error, lang, w("failedSend", lang))); }
    finally { sending.current = false; }
  };
  if (!data && feed.failed) return <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} />;
  if (!data) return <ActivityIndicator color={colors.gold} style={{ marginVertical: 16 }} />;
  if (data.off) return <EmptyState art="guild" boxed message={w("off", lang)} />;
  const tabs = bankTabs(data.items);
  const items = sortBank(searchBank(inTab(data.items, tab && tabs.includes(tab) ? tab : null), query), sort);
  const oldDays = session ? staleDays(data.observedAt) : null;
  const wanted = Math.floor(Number(quantity) || 0);
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
    style={[common.chip, on && common.chipOn]}><Text style={[common.chipText, on && common.chipTextOn]}>{label}</Text></Pressable>;
  return <>
    <Text style={common.muted}>{w("intro", lang)}</Text>
    {session ? <LastUpdated lang={lang} savedAt={data.observedAt ? Date.parse(data.observedAt) : feed.savedAt} stale={feed.stale && feed.failed} /> : null}
    {oldDays !== null ? <Text style={[common.body, { color: colors.gold }]} accessibilityRole="alert">⚠️ {w("stale", lang).replace("{n}", String(oldDays))}</Text> : null}
    {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {data.money !== null ? <Card><Text style={common.label}>{w("gold", lang).toUpperCase()}</Text><Text style={[common.heroTitle, { color: colors.gold }]}>{goldText(data.money)}</Text></Card> : null}
    {data.requests.length ? <View style={common.hero}>
      <Text style={[common.label, { marginTop: 0 }]}>{w("mine", lang)}</Text>
      {data.requests.map((r) => <View key={r.id} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{r.quantity} × {r.item}</Text>
        <Text style={common.muted}>{statusWord(r.status, lang)} · {formatWhen(r.createdAt, lang)}</Text>
        {session && r.status === "PENDING" ? <Pressable onPress={() => void cancelRequest(r.id)} accessibilityRole="button" accessibilityLabel={`${w("cancelRequest", lang)}: ${r.item}`}
          style={[common.secondary, { minHeight: 36, paddingHorizontal: 10, marginLeft: 8 }]}><Text style={common.secondaryText}>✕</Text></Pressable> : null}
      </View>)}
    </View> : null}
    {data.items.length === 0 ? <EmptyState art="guild" boxed message={w("empty", lang)} /> : <>
      <TextInput value={query} onChangeText={(text) => { setQuery(text); setShown(60); }} placeholder={w("search", lang)} placeholderTextColor={colors.muted} style={common.input}
        autoCorrect={false} accessibilityLabel={w("search", lang)} />
      {tabs.length > 1 ? <View style={common.chips}>
        {chip(tab === null, w("allTabs", lang), () => { setTab(null); setShown(60); }, "all")}
        {tabs.map((t) => chip(tab === t, t, () => { setTab(tab === t ? null : t); setShown(60); }, t))}
      </View> : null}
      <View style={common.chips}>
        {(["name", "stock", "quality"] as const).map((by) => chip(sort === by, w(by === "name" ? "sortName" : by === "stock" ? "sortStock" : "sortQuality", lang), () => setSort(by), by))}
      </View>
      <Text style={common.label}>{w("items", lang).replace("{n}", String(items.length))}</Text>
      {items.length === 0 ? <Text style={common.muted}>{w("none", lang)}</Text> : items.slice(0, shown).map((item) => <View key={`${item.id}-${item.name}`}>
        <Pressable onPress={() => { setAsking(asking?.name === item.name ? null : item); setProblem(null); }} accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.count}. ${w("ask", lang)}`} style={common.row}>
          <View style={{ flex: 1 }}>
            <Text style={[common.body, { color: QUALITY_COLORS[item.quality ?? 1] ?? colors.text }]}>{item.name}</Text>
            {item.tabs.length ? <Text style={common.muted}>{item.tabs.join(", ")}</Text> : null}
          </View>
          <Text style={[common.body, { fontWeight: "700" }]}>{item.count}</Text>
        </Pressable>
        {asking?.name === item.name ? <View style={[common.hero, { gap: 8 }]}>
          <Text style={common.body}>{w("how", lang)}</Text>
          <View style={common.chips}>
            {quickAmounts(item.count).map((n, i, all) => chip(wanted === n, i === all.length - 1 && n === item.count && n > 1 ? w("all", lang).replace("{n}", String(n)) : String(n), () => setQuantity(String(n)), `q${n}`))}
          </View>
          <TextInput value={quantity} onChangeText={setQuantity} keyboardType="number-pad" style={common.input} accessibilityLabel={w("how", lang)} maxLength={4} />
          {wanted > item.count ? <Text style={[common.muted, { color: colors.gold }]}>{w("tooMany", lang).replace("{n}", String(item.count))}</Text> : null}
          <TextInput value={note} onChangeText={setNote} placeholder={w("note", lang)} placeholderTextColor={colors.muted} style={common.input} maxLength={200} accessibilityLabel={w("note", lang)} />
          <View style={common.langRow}>
            <Pressable onPress={() => void send()} accessibilityRole="button" style={[common.primary, { flex: 1 }]}><Text style={common.primaryText}>{w("send", lang)}</Text></Pressable>
            <Pressable onPress={() => setAsking(null)} accessibilityRole="button" style={[common.secondary, { flex: 1 }]}><Text style={common.secondaryText}>{w("cancel", lang)}</Text></Pressable>
          </View>
          {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
        </View> : null}
      </View>)}
      {items.length > shown ? <Pressable onPress={() => setShown(shown + 60)} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{w("more", lang)}</Text></Pressable> : null}
    </>}
  </>;
}
