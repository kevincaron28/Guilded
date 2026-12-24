// Trash Pull 1.3: the codex page, from the hub. Monsters, bosses and weapons, each with its name; a found entry shows its
// picture and a short line, one not found yet shows a dark shape. Finds come from finished runs (game/codex.ts).
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { colors, SegmentedTabs } from "../ui";
import { useBack } from "../useBack";
import { BOSSES, MONSTERS, WEAPONS, type MonsterDef } from "../play/engine";
import { ICONS } from "../play/art";
import { TITLE_FONT } from "../play/font";
import { PageBanner, PAGE_BANNER } from "../campaign/PageBanner";
import { portraitOf } from "../campaign/art";
import { RAIDS, ZONES, ensureCampaignContent } from "../campaign/content";
import { readAccount, type Account } from "../campaign/account";
import { CODEX_DAILY, codexHas, type CodexKind } from "./codex";
import { sw, type SeasonWord } from "./seasonWords";

interface Entry { id: string; name: string; line: string; art?: number }

const TIER_WORD: Record<MonsterDef["tier"], SeasonWord> = { 0: "codexTier0", 1: "codexTier1", 2: "codexTier2", 3: "codexTier3", 4: "codexTier4" };

function monsterLine(lang: Lang, m: MonsterDef): string {
  const zone = [...ZONES, ...RAIDS].find((z) => [...z.pool[1], ...z.pool[2], ...z.pool[3], ...z.pool.elite].includes(m.id));
  const bits = [sw(lang, TIER_WORD[m.tier])];
  if (m.range) bits.push(sw(lang, "codexRanged"));
  else if (m.speed >= 100) bits.push(sw(lang, "codexFast"));
  else if (m.speed <= 50) bits.push(sw(lang, "codexSlow"));
  return sw(lang, "codexMonsterLine", { tier: bits.join(", "), where: zone ? zone.name[lang] : sw(lang, "codexCrypt") });
}
function bossLine(lang: Lang, id: string): string {
  for (const z of [...ZONES, ...RAIDS]) { const s = z.stages.find((x) => x.boss === id); if (s) return `${z.name[lang]} · ${s.story[lang]}`; }
  return sw(lang, "codexCryptBoss");
}

export function codexEntries(lang: Lang, kind: CodexKind): Entry[] {
  ensureCampaignContent();
  if (kind === "m") return MONSTERS.map((m) => ({ id: m.id, name: m.name[lang], line: monsterLine(lang, m), art: portraitOf(m.id) }));
  if (kind === "b") return BOSSES.map((b) => ({ id: b.id, name: b.name[lang], line: bossLine(lang, b.id), art: portraitOf(b.id) }));
  return WEAPONS.map((w) => ({ id: w.id, name: w.name[lang], line: w.text[lang], art: ICONS[w.id] }));
}
/** Found and total over the three lists (the hub tile). */
export function codexCount(a: Account | null): { found: number; total: number } {
  ensureCampaignContent();
  const c = a?.codex;
  return { found: (c?.m.length ?? 0) + (c?.b.length ?? 0) + (c?.w.length ?? 0), total: MONSTERS.length + BOSSES.length + WEAPONS.length };
}

export function CodexPage({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [kind, setKind] = useState<CodexKind>("m");
  useBack(true, onExit);
  useEffect(() => { let live = true; void readAccount().then((a) => { if (live) setAccount(a); }); return () => { live = false; }; }, []);
  const entries = useMemo(() => codexEntries(lang, kind), [lang, kind]);
  if (!account) return <View style={st.center}><ActivityIndicator color={colors.gold} /></View>;
  const found = entries.filter((e) => codexHas(account.codex, kind, e.id)).length;
  // what is found is told in full, in the game's own order; the rest is a wall of faint faces still to find
  const known = entries.filter((e) => codexHas(account.codex, kind, e.id)), missing = entries.filter((e) => !codexHas(account.codex, kind, e.id));
  return <FlatList data={known} keyExtractor={(e) => e.id} contentContainerStyle={st.page}
    ListHeaderComponent={<View style={{ gap: 6, marginBottom: 8 }}>
      <PageBanner source={PAGE_BANNER.armory}>
        <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={st.back}>‹ {sw(lang, "back")}</Text></Pressable>
        <Text style={st.title}>{sw(lang, "codexTile")}</Text>
      </PageBanner>
      <Text style={st.muted}>{sw(lang, "codexAbout", { cap: CODEX_DAILY })}</Text>
      {account.codex?.owed ? <Text style={st.owed}>{sw(lang, "codexOwed", { n: account.codex.owed })}</Text> : null}
      <SegmentedTabs value={kind} onChange={setKind} options={[{ value: "m", label: sw(lang, "codexMonsters") }, { value: "b", label: sw(lang, "codexBosses") }, { value: "w", label: sw(lang, "codexWeapons") }]} />
      <View style={st.progress}>
        <View style={st.track}><View style={[st.fill, { width: `${Math.round((100 * found) / Math.max(1, entries.length))}%` }]} /></View>
        <Text style={st.count}>{sw(lang, "codexCount", { n: found, total: entries.length })}</Text>
      </View>
    </View>}
    renderItem={({ item }) => <View style={st.row}>
      <View style={st.pic}>{item.art ? <Image source={item.art} style={st.picImg} /> : <Text style={st.unknown}>?</Text>}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.name} numberOfLines={1}>{item.name}</Text>
        <Text style={st.line} numberOfLines={3}>{item.line}</Text>
      </View>
    </View>}
    ListFooterComponent={missing.length ? <View>
      <Text style={st.section}>{sw(lang, "codexMissing").toUpperCase()}</Text>
      <View style={st.wall}>
        {missing.map((e) => <View key={e.id} style={st.shape} accessibilityLabel={sw(lang, "codexUnknown")}>
          {e.art ? <Image source={e.art} style={st.shapeImg} /> : null}
          <Text style={st.unknown}>?</Text>
        </View>)}
      </View>
    </View> : undefined} />;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, paddingBottom: 48 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  muted: { color: colors.muted, fontSize: 13 },
  owed: { color: "#ffb36a", fontWeight: "700" },
  count: { color: colors.gold, fontWeight: "800", fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: "#2c2140" },
  pic: { width: 48, height: 48, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  picImg: { width: 46, height: 46 },
  unknown: { color: "#cfc4de", fontSize: 20, fontWeight: "900" },
  name: { color: "#fff6e0", fontWeight: "800", fontSize: 15 },
  progress: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" },
  fill: { height: 7, backgroundColor: colors.gold },
  section: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: 16, marginBottom: 8 },
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  shape: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: "#3a2c4c", backgroundColor: "#1c1428", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  shapeImg: { ...StyleSheet.absoluteFill, width: 54, height: 54, opacity: 0.16 },
  line: { color: colors.muted, fontSize: 12, marginTop: 2 }
});
