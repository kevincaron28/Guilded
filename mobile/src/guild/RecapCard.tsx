import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GuildedClient } from "../api";
import { timeAgo } from "../guildMap";
import type { Lang } from "../i18n";
import { cameCount, parseRaidRecap, recapFresh, sampleRecap, type AttendanceStatus, type RaidRecap } from "../recap";
import type { Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";

const words = {
  label: { en: "LAST RAID", fr: "DERNIER RAID" },
  bosses: { en: "Bosses", fr: "Boss" },
  came: { en: "{count} came", fr: "{count} présents" },
  you: { en: "You", fr: "Toi" },
  loot: { en: "Loot", fr: "Butin" },
  more: { en: "+{count} more", fr: "+{count} autres" },
  PRESENT: { en: "present", fr: "présent" },
  LATE: { en: "late", fr: "en retard" },
  BENCHED: { en: "on the bench", fr: "sur le banc" },
  ABSENT: { en: "absent", fr: "absent" }
} as const;
const LOOT_SHOWN = 5;

/** The last finished raid, read once; nothing shows when the bot has no recap route yet, no raid ended lately, or the read fails. */
function useRecap(session: Session | null, preview: boolean): RaidRecap | null {
  const [recap, setRecap] = useState<RaidRecap | null>(null);
  useEffect(() => {
    let live = true;
    if (preview) { setRecap(sampleRecap()); return; }
    if (!session || session.personal) return;
    new GuildedClient(session.apiOrigin, session.companionCredential).raidRecap(session.guildDiscordId)
      .then((body) => { if (live) setRecap(parseRaidRecap(body)); }, () => {});
    return () => { live = false; };
  }, [session, preview]);
  return recap;
}

/** "Last raid" on Guild > Raids for two days after a raid ends: bosses killed, how many came and my attendance, and the loot (mine first). */
export function RecapCard({ lang, session, preview }: { lang: Lang; session: Session | null; preview: boolean }) {
  const recap = useRecap(session, preview);
  const now = Date.now();
  if (!recapFresh(recap, now)) return null;
  const killed = recap.bosses.filter((boss) => boss.killed).length;
  const loot = [...recap.loot.filter((row) => row.mine), ...recap.loot.filter((row) => !row.mine)];
  const me = recap.me as AttendanceStatus | null;
  return <View style={[common.hero, styles.card]}>
    <Text style={[common.label, styles.label]}>{words.label[lang]}</Text>
    <View style={styles.head}>
      <Text style={styles.title} numberOfLines={1}>{recap.title}</Text>
      <Text style={styles.small}>{timeAgo(recap.endedAt, now, lang)}</Text>
    </View>
    {recap.bosses.length ? <View style={styles.row}>
      <Text style={styles.small}>{words.bosses[lang]} {killed}/{recap.bosses.length}</Text>
      <Text style={styles.body}>{recap.bosses.map((boss) => `${boss.killed ? "✓" : "·"} ${boss.name}`).join("   ")}</Text>
    </View> : null}
    <View style={styles.row}>
      <Text style={styles.body}>{words.came[lang].replace("{count}", String(cameCount(recap)))}{me ? ` · ${words.you[lang]}: ${words[me][lang]}` : ""}</Text>
    </View>
    {loot.length ? <View style={styles.row}>
      <Text style={styles.small}>{words.loot[lang]}</Text>
      {loot.slice(0, LOOT_SHOWN).map((row, index) => <View key={`${row.item}-${index}`} style={styles.lootRow}>
        <Text style={[styles.body, styles.item, row.mine ? styles.mine : null]} numberOfLines={1}>{row.item}</Text>
        <Text style={[styles.small, row.mine ? styles.mine : null]}>{row.mine ? words.you[lang] : row.to} · {row.amount} GP</Text>
      </View>)}
      {loot.length > LOOT_SHOWN ? <Text style={styles.small}>{words.more[lang].replace("{count}", String(loot.length - LOOT_SHOWN))}</Text> : null}
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: 0, marginBottom: 4 },
  label: { marginTop: 0, marginBottom: 4 },
  head: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingBottom: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700", flex: 1 },
  row: { paddingVertical: 9, borderTopWidth: 1, borderColor: colors.line, gap: 3 },
  lootRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 24 },
  item: { flex: 1 },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  mine: { color: colors.gold, fontWeight: "700" }
});
