// Trash Pull 1.3: the codex page, from the hub. Monsters, bosses and weapons, each with its name; a found entry shows its
// picture and a short line, one not found yet shows a dark shape. Finds come from finished runs (game/codex.ts).
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { BOSSES, MONSTERS, WEAPONS, type MonsterDef } from "../play/engine";
import { ICONS } from "../play/art";
import { TITLE } from "../play/font";
import { PAGE_SCENE } from "./eventScenes";
import { Bar, GamePage, GameTabs, NIGHT, Panel, Ring, SectionTitle, say } from "./gameKit";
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
  // what is found is told in full, in the game's own order; the rest is a wall of faint faces still to find
  const known = entries.filter((e) => codexHas(account.codex, kind, e.id)), missing = entries.filter((e) => !codexHas(account.codex, kind, e.id));
  return <GamePage scene={PAGE_SCENE.armory} title={sw(lang, "codexTile")} back={sw(lang, "back")} onBack={onExit} hold={0.16}>
    <Text style={[say.over, say.glass]}>{sw(lang, "codexAbout", { cap: CODEX_DAILY })}</Text>
    {account.codex?.owed ? <Text style={st.owed}>{sw(lang, "codexOwed", { n: account.codex.owed })}</Text> : null}
    <GameTabs value={kind} onChange={setKind} options={[{ value: "m", label: sw(lang, "codexMonsters") }, { value: "b", label: sw(lang, "codexBosses") }, { value: "w", label: sw(lang, "codexWeapons") }]} />
    <Bar part={known.length / Math.max(1, entries.length)} color="#ffa62a" text={sw(lang, "codexCount", { n: known.length, total: entries.length })} />
    {known.map((e) => <Panel key={e.id} style={st.row}>
      <Ring art={e.art} size={62} color={KIND_COLOR[kind]} icon={kind === "w"} />
      <View style={{ flex: 1 }}>
        <Text style={say.name} numberOfLines={1} adjustsFontSizeToFit>{e.name}</Text>
        <Text style={say.small} numberOfLines={3}>{e.line}</Text>
      </View>
    </Panel>)}
    {missing.length ? <>
      <SectionTitle>{sw(lang, "codexMissing")}</SectionTitle>
      <View style={st.wall}>
        {missing.map((e) => <View key={e.id} style={st.shape} accessibilityLabel={sw(lang, "codexUnknown")}>
          {e.art ? <Image source={e.art} style={st.shapeImg} /> : null}
          <Text style={st.unknown}>?</Text>
        </View>)}
      </View>
    </> : null}
  </GamePage>;
}

const KIND_COLOR: Record<CodexKind, string> = { m: "#ffc94a", b: "#ff6a3a", w: "#8fd0ee" };

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT },
  owed: { ...TITLE, color: "#ffb36a", fontSize: 15, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  wall: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  shape: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, borderColor: "#4a3a62", backgroundColor: "#160c1e", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  shapeImg: { ...StyleSheet.absoluteFill, width: 56, height: 56, opacity: 0.2 },
  unknown: { ...TITLE, color: "#cbbfd8", fontSize: 24, fontWeight: "900" }
});
