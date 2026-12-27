// The shop (game/shop.ts): the raccoon's den, with the player's own hero on the pedestal wearing whatever is tapped. The price is
// real money with no coins in between, a piece can be tried in one fight a day before buying, and nothing moves on its own but the
// hero's slow breathing. Every purchase is Google Play's own sheet.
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
import { BUNDLE, FOR_EMBERS, PAID, SHOP, setTrial, triedToday, type ShopItem } from "./shop";
import { PRODUCTS, ownsBundle, shopProduct } from "../ads/shopStore";
import { useShop } from "../ads/useShop";
import { aw } from "../ads/gameWords";
import { useRemoveAdsOffer } from "../ads/RewardOffers";
import { buyRemoveAds, restoreRemoveAds } from "../ads/removeAds";
import { supporterPack } from "../ads/supporterPack";
import { SupporterCard } from "./SupporterCard";
import { buyWithEmbers, frameDef, newCosmetics, ownsShopItem, shownFrame, shownLook, shownOutfit, shownTitle, titleName, wearShopItem, wearsShopItem } from "./cosmetics";
import { GameTabs, GoldButton, NIGHT, Panel, Purse, RoundBack, say, useBreath } from "./gameKit";
import { HeroFigure, SHOP_ART } from "./HeroFigure";
import { Nameplate } from "./Nameplate";
import { lockAccount } from "./seasonRun";
import { fitSize } from "./textFit";
import { gameDay } from "./unlocks";
import { sh } from "./shopWords";
import { g } from "./words";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ROOM = require("../../assets/game/shop/room.webp") as number;
const FALLEN = require("../../assets/game/bosses/old_grimjaw.webp") as number;
/* eslint-enable @typescript-eslint/no-require-imports */
/** Where the pedestal's top is in the room's picture, and how tall the picture is, as shares of its width. */
const FLOOR = 800 / 720, ROOM_TALL = 1560 / 720;
type Tab = "paid" | "embers" | "mine";

export function ShopPage({ lang, hero, onExit, onTry }: { lang: Lang; /** The hero the player has on the home. */ hero: HeroId; onExit: () => void; /** Starts the next fight with this hero, the piece on. */ onTry: (hero: HeroId) => void }) {
  useShop();
  const adFree = useRemoveAdsOffer();
  const insets = useSafeAreaInsets(), { width: screen } = useWindowDimensions(), width = Math.min(screen, 560);
  const [account, setAccount] = useState<Account | null>(null);
  const [tab, setTab] = useState<Tab>("paid"), [picked, setPicked] = useState<string>(PAID[0]!.id);
  const breath = useBreath();
  useEffect(() => { let live = true; void readAccount().then((a) => { if (live) setAccount(a); }); return () => { live = false; }; }, []);
  const change = (fn: (a: Account) => void) => { void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); }); };
  if (!account) return <View style={st.page} />;

  const mine = SHOP.filter((i) => ownsShopItem(account, i)), list = tab === "paid" ? PAID : tab === "embers" ? FOR_EMBERS : mine;
  const item = list.find((i) => i.id === picked) ?? list[0] ?? null;
  const on: HeroId = item?.hero ?? hero, def = HEROES.find((h) => h.id === on)!;
  const owned = !!item && ownsShopItem(account, item), store = item?.product ? shopProduct(item.product).state() : null, pack = shopProduct(BUNDLE.product).state();
  const frame = item?.kind === "frame" ? frameDef(item.id) : shownFrame(account), title = item?.kind === "title" ? item.id : shownTitle(account);
  const plate = item?.kind === "frame" || item?.kind === "title";
  const size = width * 0.6, floor = width * FLOOR, day = gameDay(), short = item?.embers ? item.embers - account.embers : 0;
  const kind = !item ? "" : item.kind === "set" ? sh(lang, "kindSet", { hero: def.name[lang] }) : sh(lang, { back: "kindBack", pet: "kindPet", finish: "kindFinish", title: "kindTitle", frame: "kindFrame" }[item.kind] as "kindBack");
  const tryIt = () => {
    if (!item) return;
    // saved first: the fight's page reads the account again
    void lockAccount(async () => { const a = await readAccount(), c = a.cosmetics ?? newCosmetics(); c.shop = { ...c.shop, tried: { ...c.shop?.tried, [item.id]: day } }; a.cosmetics = c; await writeAccount(a); }).then(() => { setTrial(item); onTry(on); });
  };

  return <View style={st.page}>
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}>
      <Image source={ROOM} style={{ position: "absolute", top: 0, left: 0, width: screen, height: screen * ROOM_TALL }} resizeMode="cover" />
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <RoundBack label={g(lang, "back")} onPress={onExit} />
        <View style={{ flex: 1, alignItems: "center" }}><Outlined size={fitSize(sh(lang, "title").toUpperCase(), 30, width - 190)} color="#ffd23c" edge="#6a2a00">{sh(lang, "title").toUpperCase()}</Outlined></View>
        <Purse icon={UPGRADE_ICON.heat!} n={account.embers} label={g(lang, "embers")} />
      </View>
      {/* the pedestal */}
      <View style={{ height: floor - insets.top - 50 + 38 }}>
        {plate ? <Nameplate frame={frame} style={st.plate}>
          <Text style={st.plateText} numberOfLines={1}>{titleName(lang, title) ?? def.name[lang]}</Text>
        </Nameplate> : null}
        <Animated.View key={`${on}-${item?.id ?? ""}`} entering={FadeIn.duration(220)} style={[st.stand, { bottom: 30 }]}>
          {item?.kind === "finish" ? <View style={{ width: size * 1.1, height: size * 1.1 }}>
            <Image source={FALLEN} style={{ position: "absolute", width: size * 0.9, height: size * 0.9, left: size * 0.12, bottom: size * 0.12, opacity: 0.85, transform: [{ rotate: "-16deg" }] }} resizeMode="contain" />
            <Image source={SHOP_ART[item.id]!} style={{ width: size * 1.1, height: size * 1.1 }} resizeMode="contain" />
          </View> : <Animated.View style={breath}>
            <HeroFigure hero={on} size={size} outfit={shownOutfit(account, on, item)} look={shownLook(account)} />
          </Animated.View>}
        </Animated.View>
      </View>
      <View style={st.body}>
        <GameTabs value={tab} onChange={(t) => { setTab(t); setPicked(""); }} options={[{ value: "paid", label: sh(lang, "tabPaid") }, { value: "embers", label: sh(lang, "tabEmbers") }, { value: "mine", label: sh(lang, "tabMine") }]} />
        {list.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {list.map((i) => <Tile key={i.id} item={i} lang={lang} lit={i === item} worn={wearsShopItem(account, i) && ownsShopItem(account, i)} owned={ownsShopItem(account, i)} price={i.product ? shopProduct(i.product).state().price : null} onPress={() => setPicked(i.id)} />)}
        </ScrollView> : <Text style={say.over}>{sh(lang, "mineNone")}</Text>}
        {item ? <Panel color="#a8782c" style={{ gap: 8 }}>
          <View>
            <Text style={st.kind}>{kind.toUpperCase()}</Text>
            <Text style={[st.name, item.kind === "set" ? { color: readable(def.color) } : null]} accessibilityRole="header">{item.name[lang]}</Text>
            <Text style={say.body}>{item.text[lang]}</Text>
          </View>
          {owned ? item.kind === "title" || item.kind === "frame" || item.product ? <GoldButton label={sh(lang, wearsShopItem(account, item) ? "takeOff" : "wear")} quiet={wearsShopItem(account, item)} onPress={() => change((a) => { wearShopItem(a, item); })} /> : null
            : item.embers ? <GoldButton label={short > 0 ? sh(lang, "short", { n: short }) : sh(lang, "buyEmbers", { n: item.embers })} disabled={short > 0} onPress={() => change((a) => { buyWithEmbers(a, item.id); })} />
              : <View style={st.buttons}>
                {store?.price ? <GoldButton label={sh(lang, "buy", { price: store.price })} disabled={store.busy} onPress={() => void shopProduct(item.product!).buy()} style={{ flex: 1.15 }} room={width * 0.42} /> : null}
                <GoldButton quiet label={sh(lang, "tryIt")} disabled={triedToday(account.cosmetics?.shop, item.id, day)} onPress={tryIt} style={{ flex: 1 }} room={width * 0.36} />
              </View>}
          {!owned && item.product && triedToday(account.cosmetics?.shop, item.id, day) ? <Text style={say.small}>{sh(lang, "tried")}</Text> : null}
          {store && store.note !== "none" && store.note !== "nothingToRestore" ? <Text style={say.small} accessibilityLiveRegion="polite">{sh(lang, store.note)}</Text> : null}
          <Text style={[say.small, { opacity: 0.85 }]}>{sh(lang, item.embers ? "fairEmbers" : "fair")}</Text>
        </Panel> : null}
        {tab === "paid" && pack.price && !ownsBundle() && !PAID.some((i) => ownsShopItem(account, i)) ? <Panel color="#a8782c" style={{ gap: 8 }}>
          <Text style={st.name}>{BUNDLE.name[lang]}</Text>
          <Text style={say.body}>{sh(lang, "bundleNote")}</Text>
          <GoldButton quiet label={sh(lang, "bundle", { n: PAID.length, price: pack.price })} disabled={pack.busy} onPress={() => void shopProduct(BUNDLE.product).buy()} />
        </Panel> : null}
        {/* the game's other two purchases, so everything sold is on one page (they stay in Settings too) */}
        {tab === "paid" ? <>
          {adFree.sell ? <Panel color="#a8782c" style={{ gap: 8 }}>
            <Text style={st.name}>{aw(lang, "removeAdsTitle")}</Text>
            <Text style={say.body}>{aw(lang, adFree.ads.owned ? "removeAdsOwned" : "removeAdsIntro")}</Text>
            {adFree.ads.owned ? null : <GoldButton quiet label={aw(lang, "removeAdsBuy", { price: adFree.ads.price ?? "" })} disabled={adFree.ads.busy} onPress={() => void buyRemoveAds()} />}
            {adFree.note ? <Text style={say.small} accessibilityLiveRegion="polite">{aw(lang, adFree.note)}</Text> : null}
          </Panel> : null}
          <SupporterCard lang={lang} account={account} portrait={PORTRAITS[hero]} change={change} inShop />
        </> : null}
        {tab !== "embers" ? <Pressable onPress={() => void (async () => { for (const p of [...PRODUCTS.values(), supporterPack]) await p.restore(); await restoreRemoveAds(); })()} accessibilityRole="button" style={st.restore}><Text style={say.link}>{sh(lang, "restore")}</Text></Pressable> : null}
      </View>
    </ScrollView>
  </View>;
}

/** One piece on the shelf: its picture and its price, or a mark when it is owned or worn. */
function Tile({ item, lang, lit, owned, worn, price, onPress }: { item: ShopItem; lang: Lang; lit: boolean; owned: boolean; worn: boolean; price: string | null; onPress: () => void }) {
  const art = SHOP_ART[item.id], tag = worn ? sh(lang, "worn") : owned ? sh(lang, "owned") : item.embers ? String(item.embers) : price ?? "";
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.name[lang]}. ${tag}`} accessibilityState={{ selected: lit }} style={[st.tile, lit && st.tileLit]}>
    {/* an outfit's tile shows the hero from the waist up */}
    {art !== undefined ? <Image source={art} style={item.kind === "set" ? st.bust : st.thing} resizeMode="contain" />
      : <Nameplate frame={item.kind === "frame" ? frameDef(item.id) : null} radius={8} style={st.sample}><Text style={st.sampleText} numberOfLines={2}>{item.kind === "title" ? item.name[lang] : "Aa"}</Text></Nameplate>}
    <View style={st.tag}>{item.embers && !owned ? <Image source={UPGRADE_ICON.heat!} style={{ width: 14, height: 14 }} /> : null}<Text style={st.tagText}>{tag}</Text></View>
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
  restore: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  tile: { width: 84, height: 100, borderRadius: 14, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(28,14,38,0.94)", overflow: "hidden", alignItems: "center" },
  tileLit: { borderColor: "#ffc94a", backgroundColor: "#4a2410" },
  bust: { width: 128, height: 128, marginTop: -4 },
  thing: { width: 72, height: 70, marginTop: 3 },
  sample: { width: 62, minHeight: 34, marginTop: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,6,20,0.9)" },
  sampleText: { color: "#fff3d0", fontSize: 13, lineHeight: 15, textAlign: "center", fontWeight: "800", ...TITLE },
  tag: { position: "absolute", left: 0, right: 0, bottom: 0, height: 22, flexDirection: "row", gap: 3, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,6,20,0.88)" },
  tagText: { color: "#ffd98a", fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }
});
