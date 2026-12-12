import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, type Lang } from "../i18n";
import { colors } from "../ui";
import { common } from "../ui/common";

// Guild > Tools (12 Dec 2026, Kevin: "make the guilded app crafting and more tools easier to access, research best placement for
// navigation"). Before, eleven parts hid behind More as a second row of small tabs. Navigation guidance (Material 3: 3 to 5 bar
// destinations; NN/g: hidden menus lower discoverability) says keep the bar short and make the rest visible with labels: so Crafting
// joined the top bar and every other part is a labelled tile here, grouped by when a member needs it.

export type ToolId = "groups" | "crafting" | "map" | "roster" | "bank" | "polls" | "news" | "activity" | "raidPrep" | "away" | "raidRecord" | "applications";
type DescKey = "toolDescGroups" | "toolDescCrafting" | "toolDescMap" | "toolDescRoster" | "toolDescBank" | "toolDescPolls" | "toolDescNews" | "toolDescActivity"
  | "toolDescRaidPrep" | "toolDescAway" | "toolDescRaidRecord" | "toolDescApplications";
const TOOLS: Record<ToolId, { icon: string; desc: DescKey }> = {
  groups: { icon: "🧭", desc: "toolDescGroups" }, crafting: { icon: "🔨", desc: "toolDescCrafting" }, map: { icon: "🗺️", desc: "toolDescMap" },
  roster: { icon: "💰", desc: "toolDescRoster" }, bank: { icon: "🏦", desc: "toolDescBank" }, polls: { icon: "🗳️", desc: "toolDescPolls" },
  news: { icon: "📣", desc: "toolDescNews" }, activity: { icon: "📜", desc: "toolDescActivity" }, raidPrep: { icon: "🧪", desc: "toolDescRaidPrep" },
  away: { icon: "🏖️", desc: "toolDescAway" }, raidRecord: { icon: "📊", desc: "toolDescRaidRecord" }, applications: { icon: "📝", desc: "toolDescApplications" }
};
export const TOOL_GROUPS: { label: "toolsRaidNight" | "toolsGuild" | "toolsOfficer"; tools: ToolId[] }[] = [
  { label: "toolsRaidNight", tools: ["roster", "raidPrep", "away", "raidRecord"] },
  { label: "toolsGuild", tools: ["groups", "crafting", "map", "bank", "news", "polls", "activity"] },
  { label: "toolsOfficer", tools: ["applications"] }
];

export function ToolsHub({ lang, officer, onOpen }: { lang: Lang; officer: boolean; onOpen: (tool: ToolId) => void }) {
  return <View>
    <Text style={common.intro}>{t(lang, "toolsIntro")}</Text>
    {TOOL_GROUPS.filter((group) => group.label !== "toolsOfficer" || officer).map((group) => <View key={group.label}>
      <Text style={common.label}>{t(lang, group.label)}</Text>
      <View style={styles.grid}>
        {group.tools.map((tool) => <Pressable key={tool} onPress={() => onOpen(tool)} accessibilityRole="button" accessibilityLabel={`${t(lang, tool)}. ${t(lang, TOOLS[tool].desc)}`}
          style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
          <View style={styles.iconWrap}><Text style={styles.icon}>{TOOLS[tool].icon}</Text></View>
          <Text style={styles.name} numberOfLines={1}>{t(lang, tool)}</Text>
          <Text style={styles.desc} numberOfLines={2}>{t(lang, TOOLS[tool].desc)}</Text>
        </Pressable>)}
      </View>
    </View>)}
  </View>;
}

/** The icon of a tool, for the header of an opened tool. */
export const toolIcon = (tool: ToolId): string => TOOLS[tool].icon;

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  tile: { width: "48%", flexGrow: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, minHeight: 116 },
  pressed: { borderColor: colors.gold, backgroundColor: "#1d1a12" },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#2a2416", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#3a3424" },
  icon: { fontSize: 20 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 10 },
  desc: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 3 }
});
