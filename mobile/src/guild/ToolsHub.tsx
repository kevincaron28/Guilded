import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GuildedClient } from "../api";
import { t, type Lang } from "../i18n";
import { BAR_TOOLS, newPosts, openPollsToAnswer, parseToolsSeen, type BarTool } from "../toolsPrefs";
import { readToolsSeen, type Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";
import { parseAnnouncements } from "../v1/announcements/announcements";
import { parseApplications } from "../v1/applications/logic";
import { parsePolls } from "../v1/polls/pollData";

// Guild > Tools (12 Dec 2026, Kevin: "make the guilded app crafting and more tools easier to access, research best placement for
// navigation"). Before, eleven parts hid behind More as a second row of small tabs. Navigation guidance (Material 3: 3 to 5 bar
// destinations; NN/g: hidden menus lower discoverability) says keep the bar short and make the rest visible with labels: so Crafting
// joined the top bar and every other part is a labelled tile here, grouped by when a member needs it.
// Page review 7 (22 Dec 2026, Kevin: "All 6"): live counts on tiles, a Recent row, smaller tiles three to a row (the description moved
// into each tool's header), no tile for what is already in the top bar, one Raid pages tile, officer shortcuts that open the form,
// and the tool in the top bar is the member's choice.

// 28 Dec 2026 (Kevin: "the group tool ... hidden in back of a couple clicks, we should make it more obvious"): Groups left the grid for
// its own tab in the bar, always there, next to Raids.

export type ToolId = "crafting" | "map" | "roster" | "bank" | "polls" | "news" | "activity" | "raidPrep" | "away" | "raidRecord" | "applications" | "gankLog" | "guildHealth";
/** Tiles that are not a part of their own: Raid pages opens its three pages under it; the two officer shortcuts open a form. */
type Tile = ToolId | "raidPages" | "writeNews" | "newPoll";
type DescKey = "toolDescCrafting" | "toolDescMap" | "toolDescRoster" | "toolDescBank" | "toolDescPolls" | "toolDescNews" | "toolDescActivity"
  | "toolDescRaidPrep" | "toolDescAway" | "toolDescRaidRecord" | "toolDescApplications" | "toolDescRaidPages" | "toolDescWriteNews" | "toolDescNewPoll" | "toolDescGankLog" | "toolDescGuildHealth";
const TOOLS: Record<Tile, { icon: string; desc: DescKey }> = {
  crafting: { icon: "🔨", desc: "toolDescCrafting" }, map: { icon: "🗺️", desc: "toolDescMap" },
  roster: { icon: "💰", desc: "toolDescRoster" }, bank: { icon: "🏦", desc: "toolDescBank" }, polls: { icon: "🗳️", desc: "toolDescPolls" },
  news: { icon: "📣", desc: "toolDescNews" }, activity: { icon: "📜", desc: "toolDescActivity" }, raidPrep: { icon: "🧪", desc: "toolDescRaidPrep" },
  away: { icon: "🏖️", desc: "toolDescAway" }, raidRecord: { icon: "📊", desc: "toolDescRaidRecord" }, applications: { icon: "📝", desc: "toolDescApplications" },
  raidPages: { icon: "⚔️", desc: "toolDescRaidPages" }, writeNews: { icon: "✍️", desc: "toolDescWriteNews" }, newPoll: { icon: "➕", desc: "toolDescNewPoll" },
  gankLog: { icon: "🎯", desc: "toolDescGankLog" }, guildHealth: { icon: "🩺", desc: "toolDescGuildHealth" }
};
const RAID_PAGES: ToolId[] = ["raidPrep", "away", "raidRecord"];
export const TOOL_GROUPS: { label: "toolsRaidNight" | "toolsGuild" | "toolsOfficer"; tools: Tile[] }[] = [
  { label: "toolsRaidNight", tools: ["roster", "raidPages"] },
  { label: "toolsGuild", tools: ["crafting", "map", "bank", "news", "polls", "activity", "gankLog"] },
  { label: "toolsOfficer", tools: ["applications", "guildHealth", "writeNews", "newPoll"] }
];
/** Every tool a member can open (the Recent row keeps only these). */
export const TOOL_IDS: ToolId[] = ["crafting", "map", "roster", "bank", "polls", "news", "activity", "raidPrep", "away", "raidRecord", "applications", "gankLog", "guildHealth"];
const tileLabel = (lang: Lang, tile: Tile): string => tile === "raidPages" ? t(lang, "raidPages") : tile === "writeNews" ? t(lang, "writeNews") : tile === "newPoll" ? t(lang, "newPollTool") : t(lang, tile);

/** What waits behind a tile: open polls I have not answered, News posts since my last visit, applications to review (officers). */
function useToolCounts(session: Session | null, officer: boolean, lang: Lang): Partial<Record<ToolId, number>> {
  const [counts, setCounts] = useState<Partial<Record<ToolId, number>>>({});
  useEffect(() => {
    if (!session) { setCounts({ polls: 1, news: 2, applications: officer ? 1 : 0 }); return; }
    let live = true;
    const client = new GuildedClient(session.apiOrigin, session.companionCredential);
    const guild = encodeURIComponent(session.guildDiscordId);
    const quiet = <T,>(promise: Promise<T>) => promise.catch(() => null);
    void Promise.all([
      quiet(client.v1(`/api/v1/me/polls?guild=${guild}`, { fallback: "", missingIsNull: true })),
      quiet(client.v1(`/api/v1/me/announcements?guild=${guild}`, { fallback: "", missingIsNull: true })),
      officer ? quiet(client.v1(`/api/v1/me/applications?guild=${guild}`, { fallback: "", missingIsNull: true })) : Promise.resolve(null),
      readToolsSeen()
    ]).then(([polls, news, applications, seen]) => {
      if (!live) return;
      const next: Partial<Record<ToolId, number>> = {};
      const pollList = polls ? parsePolls(polls) : null;
      if (pollList) next.polls = openPollsToAnswer(pollList);
      if (news) { try { next.news = newPosts(parseAnnouncements(news).announcements, parseToolsSeen(seen)[session.guildDiscordId]?.news); } catch { /* no count */ } }
      if (applications) next.applications = parseApplications(applications).pending.length;
      setCounts(next);
    });
    return () => { live = false; };
  }, [session, officer, lang]);
  return counts;
}

export function ToolsHub({ lang, officer, session, barTool, recent, onOpen, onBarTool }: {
  lang: Lang; officer: boolean; session: Session | null; barTool: BarTool; recent: ToolId[];
  /** form: open News or Polls with its form already showing (the officer shortcuts). */
  onOpen: (tool: ToolId, form?: true) => void; onBarTool: (tool: BarTool) => void;
}) {
  const counts = useToolCounts(session, officer, lang);
  const [raidOpen, setRaidOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const press = (tile: Tile) => {
    if (tile === "raidPages") setRaidOpen(!raidOpen);
    else if (tile === "writeNews") onOpen("news", true);
    else if (tile === "newPoll") onOpen("polls", true);
    else onOpen(tile);
  };
  const countText = (tile: Tile): string | null => {
    const n = tile in counts ? counts[tile as ToolId] ?? 0 : 0;
    if (!n) return null;
    return t(lang, tile === "polls" ? "toolCountPolls" : tile === "news" ? "toolCountNews" : "toolCountApplications", { n: String(n) });
  };
  const recentShown = recent.filter((tool) => tool !== barTool);
  return <View>
    {recentShown.length ? <>
      <Text style={common.label}>{t(lang, "toolsRecent")}</Text>
      <View style={common.chips}>{recentShown.map((tool) => <Pressable key={tool} onPress={() => onOpen(tool)} accessibilityRole="button" style={[common.chip, { minHeight: 40, justifyContent: "center" }]}>
        <Text style={common.chipText}>{TOOLS[tool].icon} {t(lang, tool)}</Text>
      </Pressable>)}</View>
    </> : null}
    {TOOL_GROUPS.filter((group) => group.label !== "toolsOfficer" || officer).map((group) => <View key={group.label}>
      <Text style={common.label}>{t(lang, group.label)}</Text>
      <View style={styles.grid}>
        {group.tools.filter((tile) => tile !== barTool).map((tile) => {
          const count = countText(tile);
          const on = tile === "raidPages" && raidOpen;
          return <Pressable key={tile} onPress={() => press(tile)} accessibilityRole="button" accessibilityState={tile === "raidPages" ? { expanded: raidOpen } : undefined}
            accessibilityLabel={[tileLabel(lang, tile), count, t(lang, TOOLS[tile].desc)].filter(Boolean).join(". ")}
            style={({ pressed }) => [styles.tile, (pressed || on) && styles.pressed]}>
            <Text style={styles.icon}>{TOOLS[tile].icon}</Text>
            <Text style={styles.name} numberOfLines={2}>{tileLabel(lang, tile)}</Text>
            {count ? <Text style={styles.count} numberOfLines={1}>{count}</Text> : null}
          </Pressable>;
        })}
      </View>
      {group.label === "toolsRaidNight" && raidOpen ? <View style={[common.chips, { marginTop: 8 }]}>
        {RAID_PAGES.map((page) => <Pressable key={page} onPress={() => onOpen(page)} accessibilityRole="button" accessibilityLabel={`${t(lang, page)}. ${t(lang, TOOLS[page].desc)}`}
          style={[common.chip, { minHeight: 44, justifyContent: "center" }]}>
          <Text style={common.chipText}>{TOOLS[page].icon} {t(lang, page === "raidRecord" ? "myRecord" : page)}</Text>
        </Pressable>)}
      </View> : null}
    </View>)}
    <Pressable onPress={() => setChoosing(!choosing)} accessibilityRole="button" accessibilityState={{ expanded: choosing }} style={[common.textButton, { marginTop: 16 }]}>
      <Text style={common.textButtonLabel}>{t(lang, "toolsBarTab", { name: t(lang, barTool) })}</Text>
    </Pressable>
    {choosing ? <View style={common.chips}>{BAR_TOOLS.map((tool) => <Pressable key={tool} onPress={() => { onBarTool(tool); setChoosing(false); }} accessibilityRole="button"
      accessibilityState={{ selected: tool === barTool }} style={[common.chip, tool === barTool && common.chipOn]}>
      <Text style={[common.chipText, tool === barTool && common.chipTextOn]}>{TOOLS[tool].icon} {t(lang, tool)}</Text>
    </Pressable>)}</View> : null}
  </View>;
}

/** The icon of a tool, for the top bar and the header of an opened tool. */
export const toolIcon = (tool: ToolId): string => TOOLS[tool].icon;
/** The one-line description of a tool, shown under its header (it left the tiles in page review 7). */
export const toolDesc = (tool: ToolId): DescKey => TOOLS[tool].desc;

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  tile: { width: "31%", flexGrow: 1, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10, minHeight: 84, alignItems: "center", justifyContent: "center" },
  pressed: { borderColor: colors.gold, backgroundColor: "#1d1a12" },
  icon: { fontSize: 22 },
  name: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6, textAlign: "center" },
  count: { color: colors.gold, fontSize: 11, fontWeight: "700", marginTop: 2 }
});
