import { useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View, useWindowDimensions } from "react-native";
import { cacheKey } from "../cache";
import type { Lang } from "../i18n";
import { fetchCharacterSheet, siteUrl, type CharacterSheet, type SheetItem, type SheetSlot, type SheetStatKey } from "../publicApi";
import { Card, colors } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";

// The WoW Forever armory "character sheet" (gear, talents, stats, professions, PvP) from the public sheet.json, under the numbers of CharacterPage.

const QUALITY: Record<string, string> = { POOR: "#9d9d9d", COMMON: "#ffffff", UNCOMMON: "#1eff00", RARE: "#3d9bff", EPIC: "#b565ff", LEGENDARY: "#ff8000" };
const LEFT: SheetSlot[] = ["HEAD", "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "TABARD", "WRIST"];
const RIGHT: SheetSlot[] = ["HANDS", "WAIST", "LEGS", "FEET", "FINGER_1", "FINGER_2", "TRINKET_1", "TRINKET_2"];
const WEAPONS: SheetSlot[] = ["MAIN_HAND", "OFF_HAND", "RANGED"];
const PERCENT = new Set<SheetStatKey>(["melee_crit", "ranged_crit", "spell_crit", "dodge", "parry", "block"]);

const words = {
  title: { en: "ARMORY", fr: "ARMURERIE" },
  itemLevel: { en: "Item level {n}", fr: "Niveau d'objet {n}" },
  talents: { en: "TALENTS", fr: "TALENTS" },
  showTalents: { en: "Show talents", fr: "Voir les talents" },
  hideTalents: { en: "Hide talents", fr: "Masquer les talents" },
  stats: { en: "STATS", fr: "STATISTIQUES" },
  professions: { en: "PROFESSIONS", fr: "MÉTIERS" },
  pvp: { en: "PVP", fr: "JCJ" },
  kills: { en: "honorable kills", fr: "victoires honorables" },
  rank: { en: "rank", fr: "rang" },
  footer: { en: "From the WoW Forever armory · © Blizzard Entertainment", fr: "Tiré de l'armurerie de WoW Forever · © Blizzard Entertainment" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

const STAT_NAMES: Record<SheetStatKey, { en: string; fr: string }> = {
  health: { en: "Health", fr: "Vie" }, power: { en: "Mana / energy", fr: "Mana / énergie" }, strength: { en: "Strength", fr: "Force" }, agility: { en: "Agility", fr: "Agilité" },
  stamina: { en: "Stamina", fr: "Endurance" }, intellect: { en: "Intellect", fr: "Intelligence" }, spirit: { en: "Spirit", fr: "Esprit" }, armor: { en: "Armor", fr: "Armure" },
  attack_power: { en: "Attack power", fr: "Puissance d'attaque" }, melee_crit: { en: "Melee crit", fr: "Critique mêlée" }, ranged_crit: { en: "Ranged crit", fr: "Critique à distance" },
  spell_crit: { en: "Spell crit", fr: "Critique sorts" }, dodge: { en: "Dodge", fr: "Esquive" }, parry: { en: "Parry", fr: "Parade" }, block: { en: "Block", fr: "Blocage" },
  spell_power: { en: "Spell power", fr: "Puissance des sorts" }, mana_regen: { en: "Mana regen", fr: "Régén. mana" }
};
const statValue = (key: SheetStatKey, value: number) => PERCENT.has(key) ? `${Math.round(value * 100) / 100}%` : String(Math.round(value));

function Slot({ item, origin, lang }: { item: SheetItem; origin: string; lang: Lang }) {
  const color = QUALITY[item.quality] ?? QUALITY.COMMON!;
  const icon = siteUrl(origin, item.iconUrl);
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessible accessibilityLabel={[item.name, item.level ? w("itemLevel", lang).replace("{n}", String(item.level)) : null].filter(Boolean).join(", ")}>
    <View style={{ width: 36, height: 36, borderWidth: 2, borderColor: color, borderRadius: 4, backgroundColor: colors.bg, overflow: "hidden" }}>
      {icon ? <Image source={{ uri: icon }} style={{ width: 32, height: 32 }} accessible={false} /> : null}
    </View>
    <View style={{ flex: 1 }}>
      <Text numberOfLines={2} style={{ color, fontSize: 12, fontWeight: "700" }}>{item.name}</Text>
      {item.level ? <Text style={{ color: colors.muted, fontSize: 11 }}>{w("itemLevel", lang).replace("{n}", String(item.level))}</Text> : null}
    </View>
  </View>;
}

function SheetBody({ sheet, origin, lang }: { sheet: CharacterSheet; origin: string; lang: Lang }) {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const wide = width >= 640;
  const bySlot = new Map(sheet.gear.map((g) => [g.slot, g]));
  const column = (slots: SheetSlot[]) => <View style={{ flex: 1, gap: 8 }}>{slots.flatMap((s) => { const item = bySlot.get(s); return item ? [<Slot key={s} item={item} origin={origin} lang={lang} />] : []; })}</View>;
  const figure = siteUrl(origin, sheet.figure);
  const picture = figure ? <Image source={{ uri: figure }} style={{ width: wide ? 160 : "100%", height: wide ? 300 : 240 }} resizeMode="contain" accessibilityLabel={sheet.name} /> : null;
  const weapons = WEAPONS.flatMap((s) => bySlot.get(s) ? [bySlot.get(s)!] : []);
  return <>
    {wide ? <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>{column(LEFT)}{picture}{column(RIGHT)}</View>
      : <>{picture}<View style={{ flexDirection: "row", gap: 12 }}>{column(LEFT)}{column(RIGHT)}</View></>}
    {weapons.length ? <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap", marginTop: 4 }}>{weapons.map((item) => <View key={item.slot} style={{ flex: 1, minWidth: 140 }}><Slot item={item} origin={origin} lang={lang} /></View>)}</View> : null}
    {sheet.specs.length ? <>
      <Text style={common.label}>{w("talents", lang)}</Text>
      <Text style={common.body}>{sheet.specs.map((s) => `${s.name} ${s.points}`).join(" / ")}</Text>
      {sheet.specs.some((s) => s.talents.length) ? <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8}>
        <Text style={{ color: colors.gold, fontSize: 13, fontWeight: "700" }}>{w(open ? "hideTalents" : "showTalents", lang)}</Text>
      </Pressable> : null}
      {open ? sheet.specs.map((s) => <View key={s.name} style={{ marginTop: 4 }}>
        <Text style={{ color: colors.gold, fontSize: 12, fontWeight: "700" }}>{`${s.name} (${s.points})`}</Text>
        {s.talents.map((t) => <Text key={t.name} style={common.muted}>{`${t.name} ${t.rank}`}</Text>)}
      </View>) : null}
    </> : null}
    {sheet.stats.length ? <>
      <Text style={common.label}>{w("stats", lang)}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>{sheet.stats.map((s) => <View key={s.key} style={{ width: "48%", flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={common.muted}>{STAT_NAMES[s.key][lang]}</Text><Text style={[common.body, { fontWeight: "700" }]}>{statValue(s.key, s.value)}</Text>
      </View>)}</View>
    </> : null}
    {sheet.professions.length ? <>
      <Text style={common.label}>{w("professions", lang)}</Text>
      {sheet.professions.map((p) => <View key={p.name} style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={common.body}>{p.name}</Text><Text style={common.muted}>{p.max ? `${p.skill} / ${p.max}` : p.skill}</Text>
      </View>)}
    </> : null}
    {sheet.pvp ? <>
      <Text style={common.label}>{w("pvp", lang)}</Text>
      <Text style={common.body}>{[`${sheet.pvp.honorableKills} ${w("kills", lang)}`, sheet.pvp.rank ? `${w("rank", lang)} ${sheet.pvp.rank}` : null].filter(Boolean).join(" · ")}</Text>
    </> : null}
    <Text style={[common.muted, { fontSize: 11, marginTop: 8 }]}>{w("footer", lang)}</Text>
  </>;
}

/** Hidden when the character has no sheet or it cannot be fetched; a small spinner while loading. */
export function CharacterSheetCard({ lang, origin, name }: { lang: Lang; origin: string; name: string }) {
  const feed = useCachedResource<{ sheet: CharacterSheet | null }>(cacheKey("character-sheet", origin, name.toLowerCase()), async () => ({ sheet: await fetchCharacterSheet(origin, name) }),
    (d): d is { sheet: CharacterSheet | null } => typeof d === "object" && d !== null && "sheet" in d);
  const sheet = feed.data?.sheet ?? null;
  if (!feed.data) return feed.failed ? null : <ActivityIndicator color={colors.gold} size="small" style={{ marginVertical: 8 }} />;
  if (!sheet) return null;
  return <>
    <Text style={common.label}>{w("title", lang)}</Text>
    <Card><SheetBody sheet={sheet} origin={origin} lang={lang} /></Card>
  </>;
}
