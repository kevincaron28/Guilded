// The shop (game/shop.ts): the raccoon's den, with the player's own hero on the pedestal wearing whatever is tapped. Prices are in
// Shinies (game/shinies.ts), with what they are worth in money under each; a piece can be tried in one fight a day before buying, two
// taps are needed to spend, and nothing moves on its own but the hero's slow breathing. The purse opens the coins' side: first how to
// earn them, then the packs, which are Google Play's own sheet.
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { HEROES, type HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { PORTRAITS } from "../play/art";
import { readable } from "../play/readable";
import { UPGRADE_ICON } from "../campaign/uiArt";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import { SHOP, colorsOf, setTrial, triedToday, type ShopItem, type ShopKind } from "./shop";
import { SHINY_PAY, shinies, worth } from "./shinies";
import { PACKS, PLAIN_PACK, buyPack, packsOffered, usePacks } from "../ads/packs";
import { aw } from "../ads/gameWords";
import { useRemoveAdsOffer } from "../ads/RewardOffers";
import { buyRemoveAds, restoreRemoveAds } from "../ads/removeAds";
import { supporterPack } from "../ads/supporterPack";
import { SupporterCard } from "./SupporterCard";
import { buyWithEmbers, buyWithShinies, frameDef, needsFirst, newCosmetics, ownsShopItem, shownFrame, shownLook, shownOutfit, shownTitle, titleName, wearShopItem, wearsShopItem } from "./cosmetics";
import { GameTabs, GoldButton, NIGHT, Panel, Purse, RoundBack, say, useBreath } from "./gameKit";
import { HeroFigure, OutfitFace } from "./HeroFigure";
import { Nameplate } from "./Nameplate";
import { SHOP_ART } from "./shopArt";
import { lockAccount } from "./seasonRun";
import { fitSize } from "./textFit";
import { gameDay } from "./unlocks";
import { sh } from "./shopWords";
import { g } from "./words";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ROOM = require("../../assets/game/shop/room.webp") as number;
const FALLEN = require("../../assets/game/bosses/old_grimjaw.webp") as number;
/* eslint-enable @typescript-eslint/no-require-imports */
const COIN = SHOP_ART["shinies"]!;
/** Where the pedestal's top is in the room's picture, and how tall the picture is, as shares of its width. */
const FLOOR = 800 / 720, ROOM_TALL = 1560 / 720;
type Tab = "set" | "extra" | "effect" | "name";
const KINDS: Record<Tab, readonly ShopKind[]> = { set: ["set"], extra: ["back", "pet"], effect: ["pull", "trail", "finish"], name: ["frame", "title"] };
const KIND_WORD = { back: "kindBack", pet: "kindPet", finish: "kindFinish", trail: "kindTrail", pull: "kindPull", title: "kindTitle", frame: "kindFrame" } as const;
/** The shelf of a tab: outfits without their other colours (the panel has them), the hero's own first. */
const shelf = (tab: Tab, hero: HeroId): ShopItem[] => {
  const list = SHOP.filter((i) => KINDS[tab].includes(i.kind) && !i.of);
  return tab === "set" ? [...list.filter((i) => i.hero === hero), ...list.filter((i) => i.hero !== hero)] : list;
};

export function ShopPage({ lang, hero, onExit, onTry }: { lang: Lang; /** The hero the player has on the home. */ hero: HeroId; onExit: () => void; /** Starts the next fight with this hero, the piece on. */ onTry: (hero: HeroId) => void }) {
  const pack = usePacks(), adFree = useRemoveAdsOffer();
  const insets = useSafeAreaInsets(), { width: screen } = useWindowDimensions(), width = Math.min(screen, 560);
  const [account, setAccount] = useState<Account | null>(null);
  const [tab, setTab] = useState<Tab>("set"), [picked, setPicked] = useState<string>(""), [purse, setPurse] = useState(false), [sure, setSure] = useState("");
  const breath = useBreath();
  // read again when a pack is settled: the server's answer is written into the account (GameApp)
  useEffect(() => { let live = true; void readAccount().then((a) => { if (live) setAccount(a); }); return () => { live = false; }; }, [pack.note, pack.busy]);
  const change = (fn: (a: Account) => void) => { setSure(""); void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); }); };
  if (!account) return <View style={st.page} />;

  const list = shelf(tab, hero), item = SHOP.find((i) => i.id === picked && KINDS[tab].includes(i.kind)) ?? list[0]!;
  const on: HeroId = item.hero ?? hero, def = HEROES.find((h) => h.id === on)!, colors = item.kind === "set" ? colorsOf(item) : [];
  const owned = ownsShopItem(account, item), coins = shinies(account), first = needsFirst(account, item);
  const frame = item.kind === "frame" ? frameDef(item.id) : shownFrame(account), title = item.kind === "title" ? item.id : shownTitle(account);
  const plate = item.kind === "frame" || item.kind === "title", day = gameDay(), tried = triedToday(account.cosmetics?.shop, item.id, day);
  const size = width * 0.6, floor = width * FLOOR, plain = pack.prices[PLAIN_PACK.id];
  const missing = item.shinies ? item.shinies - coins : (item.embers ?? 0) - account.embers;
  const money = item.shinies && plain ? worth(plain, PLAIN_PACK.n, item.shinies) : null;
  const kind = item.kind === "set" ? item.of ? sh(lang, "kindColor", { of: SHOP.find((i) => i.id === item.of)!.name[lang] }) : sh(lang, "kindSet", { hero: def.name[lang] }) : sh(lang, KIND_WORD[item.kind]);
  const pick = (id: string) => { setPicked(id); setSure(""); };
  const tryIt = () => {
    // saved first: the fight's page reads the account again
    void lockAccount(async () => { const a = await readAccount(), c = a.cosmetics ?? newCosmetics(); c.shop = { ...c.shop, tried: { ...c.shop?.tried, [item.id]: day } }; a.cosmetics = c; await writeAccount(a); }).then(() => { setTrial(item); onTry(on); });
  };
  const buy = item.embers ? <GoldButton label={missing > 0 ? sh(lang, "short", { n: missing }) : sh(lang, "buyEmbers", { n: item.embers })} disabled={missing > 0} onPress={() => change((a) => { buyWithEmbers(a, item.id); })} style={{ flex: 1.15 }} />
    : first ? <GoldButton quiet label={sh(lang, "needs", { of: first.name[lang] })} onPress={() => pick(first.id)} style={{ flex: 1.15 }} room={width * 0.42} />
    : missing > 0 ? <GoldButton label={sh(lang, "toGo", { n: missing })} onPress={() => setPurse(true)} style={{ flex: 1.15 }}><Coins n={sh(lang, "toGo", { n: missing })} /></GoldButton>
    : <GoldButton label={sh(lang, sure === item.id ? "sure" : "buy", { n: item.shinies! })} onPress={() => { if (sure === item.id) change((a) => { buyWithShinies(a, item.id); }); else setSure(item.id); }} style={{ flex: 1.15 }}><Coins n={sh(lang, sure === item.id ? "sure" : "buy", { n: item.shinies! })} /></GoldButton>;

  return <View style={st.page}>
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}>
      <Image source={ROOM} style={{ position: "absolute", top: 0, left: 0, width: screen, height: screen * ROOM_TALL }} resizeMode="cover" />
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <RoundBack label={g(lang, "back")} onPress={purse ? () => setPurse(false) : onExit} />
        <View style={{ flex: 1, alignItems: "center" }}><Outlined size={fitSize(sh(lang, "title").toUpperCase(), 30, width - 250)} color="#ffd23c" edge="#6a2a00">{sh(lang, "title").toUpperCase()}</Outlined></View>
        {item.embers && !purse ? <Purse icon={UPGRADE_ICON.heat!} n={account.embers} label={g(lang, "embers")} /> : <Pressable onPress={() => setPurse(!purse)} accessibilityRole="button" accessibilityLabel={`${sh(lang, "coins")}: ${coins}`} hitSlop={8} style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <Purse icon={COIN} n={coins} label={sh(lang, "coins")} />
          {purse ? null : <View style={st.plus}><Text style={st.plusText}>+</Text></View>}
        </Pressable>}
      </View>
      {purse ? <View style={[st.body, { paddingTop: 14 }]}>
        <Image source={COIN} style={{ width: 96, height: 96, alignSelf: "center" }} />
        {coins < 0 ? <Panel color="#a8782c"><Text style={say.body}>{sh(lang, "below")}</Text></Panel> : null}
        <Panel color="#a8782c" style={{ gap: 6 }}>
          <Text style={st.name} accessibilityRole="header">{sh(lang, "earnTitle")}</Text>
          {([["earnBounty", SHINY_PAY.bounty], ["earnAll", SHINY_PAY.allBounties], ["earnWeekly", SHINY_PAY.weekly], ["earnCalendar", SHINY_PAY.calendarWeek], ["earnZone", SHINY_PAY.zone]] as const).map(([k, n]) =>
            <View key={k} style={st.earn}><Text style={[say.body, { flex: 1, textAlign: "left" }]}>{sh(lang, k)}</Text><Image source={COIN} style={st.coin} /><Text style={st.earnText}>+{n}</Text></View>)}
        </Panel>
        <Panel color="#a8782c" style={{ gap: 8 }}>
          <Text style={st.name} accessibilityRole="header">{sh(lang, "packsTitle")}</Text>
          {packsOffered() ? <>
            <View style={st.packs}>{PACKS.filter((p) => pack.prices[p.id]).map((p) =>
              <Pressable key={p.id} disabled={pack.busy} onPress={() => void buyPack(p.id)} accessibilityRole="button" accessibilityLabel={`${p.n} ${sh(lang, "coins")}, ${pack.prices[p.id]}`} style={({ pressed }) => [st.pack, pack.busy && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
                <View style={st.packTop}><Image source={COIN} style={{ width: 26, height: 26 }} /><Text style={st.packN}>{p.n.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA")}</Text></View>
                <Text style={[say.small, { minHeight: 18 }]}>{p.extra ? sh(lang, "packExtra", { n: p.extra }) : ""}</Text>
                <Text style={st.packPrice}>{pack.prices[p.id]}</Text>
              </Pressable>)}</View>
            {pack.note !== "none" ? <Text style={say.body} accessibilityLiveRegion="polite">{sh(lang, pack.note)}</Text> : null}
            <Text style={[say.small, { opacity: 0.85 }]}>{sh(lang, "packsNote")}</Text>
          </> : <Text style={say.body}>{sh(lang, "packsLater")}</Text>}
        </Panel>
        {/* the game's other two purchases, so everything sold is in one place (they stay in Settings too) */}
        {adFree.sell ? <Panel color="#a8782c" style={{ gap: 8 }}>
          <Text style={st.name}>{aw(lang, "removeAdsTitle")}</Text>
          <Text style={say.body}>{aw(lang, adFree.ads.owned ? "removeAdsOwned" : "removeAdsIntro")}</Text>
          {adFree.ads.owned ? null : <GoldButton quiet label={aw(lang, "removeAdsBuy", { price: adFree.ads.price ?? "" })} disabled={adFree.ads.busy} onPress={() => void buyRemoveAds()} />}
          {adFree.note ? <Text style={say.small} accessibilityLiveRegion="polite">{aw(lang, adFree.note)}</Text> : null}
        </Panel> : null}
        <SupporterCard lang={lang} account={account} portrait={PORTRAITS[hero]} change={change} inShop />
        <Pressable onPress={() => void (async () => { await supporterPack.restore(); await restoreRemoveAds(); })()} accessibilityRole="button" style={st.restore}><Text style={say.link}>{sh(lang, "restore")}</Text></Pressable>
        <GoldButton quiet label={sh(lang, "back")} onPress={() => setPurse(false)} />
      </View> : <>
      {/* the pedestal */}
      <View style={{ height: floor - insets.top - 50 + 38 }}>
        {plate ? <Nameplate frame={frame} style={st.plate}>
          <Text style={st.plateText} numberOfLines={1}>{titleName(lang, title) ?? def.name[lang]}</Text>
        </Nameplate> : null}
        <Animated.View key={`${on}-${item.id}`} entering={FadeIn.duration(220)} style={[st.stand, { bottom: 30 }]}>
          {item.kind === "finish" ? <View style={{ width: size * 1.1, height: size * 1.1 }}>
            <Image source={FALLEN} style={{ position: "absolute", width: size * 0.9, height: size * 0.9, left: size * 0.12, bottom: size * 0.12, opacity: 0.85, transform: [{ rotate: "-16deg" }] }} resizeMode="contain" />
            <Image source={SHOP_ART[item.id]!} style={{ width: size * 1.1, height: size * 1.1 }} resizeMode="contain" />
          </View> : <View>
            {/* a blast stands behind the hero, a trail lies before its feet */}
            {item.kind === "pull" ? <Image source={SHOP_ART[item.id]!} style={{ position: "absolute", width: size * 1.5, height: size * 1.5, left: -size * 0.25, bottom: -size * 0.2 }} resizeMode="contain" /> : null}
            <Animated.View style={breath}><HeroFigure hero={on} size={item.kind === "pull" ? size * 0.8 : size} outfit={shownOutfit(account, on, item)} look={shownLook(account)} /></Animated.View>
            {item.kind === "trail" ? <Image source={SHOP_ART[item.id]!} style={{ position: "absolute", width: size * 1.5, height: size * 0.66, left: -size * 0.3, bottom: -size * 0.24 }} resizeMode="contain" /> : null}
          </View>}
        </Animated.View>
      </View>
      <View style={st.body}>
        <GameTabs value={tab} onChange={(t) => { setTab(t); pick(""); }} options={[{ value: "set", label: sh(lang, "tabSet") }, { value: "extra", label: sh(lang, "tabExtra") }, { value: "effect", label: sh(lang, "tabEffect") }, { value: "name", label: sh(lang, "tabName") }]} />
        <ScrollView key={tab} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {list.map((i) => <Tile key={i.id} item={i} lang={lang} lit={i.id === (item.of ?? item.id)} worn={colorsOf(i).some((x) => ownsShopItem(account, x) && wearsShopItem(account, x))} owned={ownsShopItem(account, i)} onPress={() => pick(i.id)} />)}
        </ScrollView>
        <Panel color="#a8782c" style={{ gap: 8 }}>
          <View>
            <Text style={st.kind}>{kind.toUpperCase()}</Text>
            <Text style={[st.name, item.kind === "set" ? { color: readable(def.color) } : null]} accessibilityRole="header">{item.name[lang]}</Text>
            <Text style={say.body}>{item.text[lang]}</Text>
          </View>
          {colors.length > 1 ? <View style={st.colors}>{colors.map((c) => <Pressable key={c.id} onPress={() => pick(c.id)} accessibilityRole="button" accessibilityLabel={c.name[lang]} accessibilityState={{ selected: c === item }} hitSlop={4} style={[st.color, c === item && st.colorLit]}>
            <OutfitFace set={c.id} size={50} />
            {ownsShopItem(account, c) ? null : <View style={st.veil} />}
          </Pressable>)}</View> : null}
          {owned ? <GoldButton label={sh(lang, wearsShopItem(account, item) ? "takeOff" : "wear")} quiet={wearsShopItem(account, item)} onPress={() => change((a) => { wearShopItem(a, item); })} />
            : <View style={st.buttons}>{buy}
              {plate ? null : <GoldButton quiet label={sh(lang, "tryIt")} disabled={tried} onPress={tryIt} style={{ flex: 1 }} room={width * 0.36} />}
            </View>}
          {owned ? null : sure === item.id ? <Text style={say.small} accessibilityLiveRegion="polite">{sh(lang, "sureNote")}</Text> : money ? <Text style={say.small}>{sh(lang, "worth", { n: item.shinies!, price: money })}</Text> : null}
          {!owned && tried ? <Text style={say.small}>{sh(lang, "tried")}</Text> : null}
          <Text style={[say.small, { opacity: 0.85 }]}>{sh(lang, item.embers ? "fairEmbers" : "fair")}</Text>
        </Panel>
      </View></>}
    </ScrollView>
  </View>;
}

/** A gold button's words with the coin beside them. */
const Coins = ({ n }: { n: string }) => <View style={st.packTop}><Image source={COIN} style={{ width: 22, height: 22 }} /><Text style={st.buyText} numberOfLines={1} adjustsFontSizeToFit>{n}</Text></View>;

/** One piece on the shelf: its picture and its price, or a mark when it is owned or worn. */
function Tile({ item, lang, lit, owned, worn, onPress }: { item: ShopItem; lang: Lang; lit: boolean; owned: boolean; worn: boolean; onPress: () => void }) {
  const art = SHOP_ART[item.id], tag = worn ? sh(lang, "worn") : owned ? sh(lang, "owned") : String(item.shinies ?? item.embers);
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.name[lang]}. ${tag}`} accessibilityState={{ selected: lit }} style={[st.tile, lit && st.tileLit]}>
    {/* an outfit's tile shows the hero from the waist up */}
    {art !== undefined ? <Image source={art} style={item.kind === "set" ? st.bust : item.kind === "trail" ? st.long : st.thing} resizeMode="contain" />
      : <Nameplate frame={item.kind === "frame" ? frameDef(item.id) : null} radius={8} style={st.sample}><Text style={st.sampleText} numberOfLines={2}>{item.kind === "title" ? item.name[lang] : "Aa"}</Text></Nameplate>}
    <View style={st.tag}>{owned || worn ? null : <Image source={item.embers ? UPGRADE_ICON.heat! : COIN} style={{ width: 14, height: 14 }} />}<Text style={st.tagText}>{tag}</Text></View>
  </Pressable>;
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: NIGHT, overflow: "hidden" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6 },
  stand: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  plate: { alignSelf: "center", marginTop: 26, backgroundColor: "rgba(28,14,38,0.94)", borderRadius: 14, paddingHorizontal: 22, paddingVertical: 10, zIndex: 2 },
  plateText: { color: "#fff3d0", fontSize: 20, fontWeight: "800", ...TITLE },
  body: { paddingHorizontal: 14, gap: 10, width: "100%", maxWidth: 560, alignSelf: "center" },
  buttons: { flexDirection: "row", gap: 8 },
  kind: { color: "#ffb52e", fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  name: { color: "#fff3d0", fontSize: 24, lineHeight: 29, fontWeight: "800", ...TITLE },
  colors: { flexDirection: "row", gap: 10 },
  color: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: "#5a4070", overflow: "hidden", backgroundColor: "rgba(12,6,20,0.9)" },
  colorLit: { borderColor: "#ffc94a" },
  veil: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(12,6,20,0.32)" },
  earn: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 30 },
  coin: { width: 20, height: 20 },
  earnText: { color: "#ffd98a", fontSize: 17, fontWeight: "800", minWidth: 38, textAlign: "right", fontVariant: ["tabular-nums"] },
  packs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pack: { flexGrow: 1, flexBasis: "46%", minHeight: 92, borderRadius: 14, borderWidth: 2, borderColor: "#a8782c", backgroundColor: "rgba(28,14,38,0.94)", alignItems: "center", justifyContent: "center", paddingVertical: 8 },
  packTop: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  packN: { color: "#fff3d0", fontSize: 22, fontWeight: "800", ...TITLE },
  packPrice: { color: "#ffd98a", fontSize: 17, fontWeight: "800" },
  buyText: { color: "#4a1802", fontSize: 18, fontWeight: "800", flexShrink: 1, ...TITLE },
  restore: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  tile: { width: 84, height: 100, borderRadius: 14, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(28,14,38,0.94)", overflow: "hidden", alignItems: "center" },
  tileLit: { borderColor: "#ffc94a", backgroundColor: "#4a2410" },
  bust: { width: 128, height: 128, marginTop: -4 },
  thing: { width: 72, height: 70, marginTop: 3 },
  long: { width: 124, height: 62, marginTop: 8 },
  plus: { position: "absolute", right: -4, bottom: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: "#ffb52e", alignItems: "center", justifyContent: "center" },
  plusText: { color: "#4a1802", fontSize: 14, lineHeight: 17, fontWeight: "900" },
  sample: { width: 62, minHeight: 34, marginTop: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,6,20,0.9)" },
  sampleText: { color: "#fff3d0", fontSize: 13, lineHeight: 15, textAlign: "center", fontWeight: "800", ...TITLE },
  tag: { position: "absolute", left: 0, right: 0, bottom: 0, height: 22, flexDirection: "row", gap: 3, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,6,20,0.88)" },
  tagText: { color: "#ffd98a", fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }
});
