import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import { shownEdition, t } from "../i18n";
import type { GuildState } from "../useGuild";
import type { GuildPart } from "../routes";
import { useBack } from "../useBack";
import { LastUpdated, RetryCard, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { Characters, Raids, Reserves, Standings } from "./GuildParts";
import { ReminderOffer } from "./ReminderOffer";
import { CraftScreen } from "./CraftScreen";
import { FeedScreen } from "./FeedScreen";
import { MapScreen } from "./MapScreen";
import { SignIn } from "./SignIn";
import { SignInAgain } from "./SignInAgain";
import { guildLabel } from "../guilds";
import { isOldData, parseServerParts, partFor, rememberPart, type ServerParts } from "../guildHeader";
import { readServerParts, saveServerParts } from "../storage";
import { TodayCard } from "./TodayCard";
import { RecapCard } from "./RecapCard";
import { MembersScreen } from "./MembersScreen";
import { BankScreen } from "./BankScreen";
import { LootTonight } from "./LootTonight";
import { OfficerTools } from "./OfficerTools";
import { OpenRaidPost } from "../v1/openRaid/OpenRaidPost";
import { GroupsScreen } from "../v1/groups/GroupsScreen";
import { PollsScreen } from "../v1/polls/PollsScreen";
import { AnnouncementsScreen } from "../v1/announcements/AnnouncementsScreen";
import { ApplicationsScreen } from "../v1/applications/ApplicationsScreen";
import { GankLogScreen, GuildHealthScreen } from "../v1/reports/ReportScreens";
import { RaidPrepScreen } from "../v1/prep/RaidPrepScreen";
import { AbsencesScreen } from "../v1/absences/AbsencesScreen";
import { RaidRecordScreen } from "../v1/record/RaidRecordScreen";
import { TOOL_IDS, ToolsHub, toolDesc, toolIcon, type ToolId } from "./ToolsHub";
import { raidWhen } from "../today";
import { addRecentTool, DEFAULT_BAR_TOOL, parseBarTool, parseRecentTools, type BarTool } from "../toolsPrefs";
import { readBarTool, readRecentTools, saveBarTool, saveRecentTools } from "../storage";
import { suggestedRole } from "../answerRole";
import type { ManageView } from "../api";

/** My wishlist items, main first (page review 9: offered while typing a reserve). */
const wishlistNames = (manage: ManageView | null): string[] => [...(manage?.characters ?? [])].sort((a, b) => Number(b.isMain) - Number(a.isMain))
  .flatMap((character) => [...character.wishlist].sort((a, b) => a.priority - b.priority).map((wish) => wish.itemName));

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro needs a literal require() path for a bundled image
const HALL = require("../../assets/signin-hero.webp");

const styles = StyleSheet.create({
  banner: { borderRadius: 16, overflow: "hidden", marginTop: 4, borderWidth: 1, borderColor: "#3a3424" },
  bannerImage: { opacity: 0.55 },
  bannerShade: { backgroundColor: "rgba(11,12,11,0.6)", paddingHorizontal: 14, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  bannerTitle: { color: colors.text, fontSize: 20, lineHeight: 24, fontWeight: "800", letterSpacing: -0.3, textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 8 },
  bannerSub: { color: "#d8d2c0", fontSize: 12 },
  serverIcon: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "#3a3424" },
  oldLine: { color: colors.gold, fontSize: 12, fontWeight: "700", marginBottom: 4 },
  serverList: { borderRadius: 12, borderWidth: 1, borderColor: "#3a3424", backgroundColor: colors.panel, paddingHorizontal: 12, paddingVertical: 6 },
  serverRow: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 10 },
  serverName: { flex: 1, color: colors.text, fontSize: 15 },
  serverButton: { minHeight: 40, minWidth: 44, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: "#3a3424", backgroundColor: "rgba(11,12,11,0.6)", alignItems: "center", justifyContent: "center" },
  toolHead: { marginTop: 8 },
  toolTitle: { color: colors.text, fontSize: 22, fontWeight: "800", marginTop: 2 }
});

type Section = "roster" | "activity" | "crafting" | "map" | "raids" | "members" | "bank" | "groups" | "polls" | "news" | "applications" | "gankLog" | "guildHealth" | "tools" | RaidPage;
/** Pages opened from the Raids part (phone 1.0); Back returns to Raids, or to Tools when opened there. */
type RaidPage = "raidPrep" | "away" | "raidRecord";
const RAID_PAGES: Section[] = ["raidPrep", "away", "raidRecord"];
/** The parts that live in the Tools grid (12 Dec 2026: replaces the second row of tabs behind More; Crafting moved to the bar). Page review 7:
 * one tab of the bar is the member's choice (Crafting by default), and that tool leaves the grid. 28 Dec 2026: Groups has its own tab. */
const TOOL_PARTS: Section[] = ["crafting", "map", "roster", "bank", "polls", "news", "activity", "applications", "gankLog", "guildHealth"];
type BarTab = "raids" | "groups" | BarTool | "members" | "tools";
const ALL_SECTIONS: Section[] = ["roster", "activity", "crafting", "map", "raids", "members", "bank", "groups", "polls", "news", "applications", "gankLog", "guildHealth", "tools", "raidPrep", "away", "raidRecord"];
const BAR_ICON: Record<"raids" | "groups" | "members" | "tools", string> = { raids: "⚔️", groups: "🧭", members: "👥", tools: "🧰" };

/**
 * Guild tab: Raids | Groups | the member's tool (Crafting by default) | Members | Tools. Signed out, it is the sign-in screen.
 * UX audit (6 December 2026, docs/plans/PHONE_APP_UX_AUDIT_2026-12-06.md): it opens on Raids, the part a raider needs on raid night;
 * my characters alone duplicated the Me tab, so they moved under the reserves. The five parts sit on one line.
 */
export function GuildTab({ guild, defaultOrigin, focus }: { guild: GuildState; defaultOrigin: string; focus?: { part: GuildPart; n: number; raidId?: string; late?: true; servers?: true; groupId?: string } | null }) {
  const [section, setSection] = useState<Section>(focus?.part ?? "raids");
  // A raid page opened from the Tools grid goes back there, not to Raids.
  const [fromTools, setFromTools] = useState(false);
  // The raid a tapped push named: shown first on the Raids part until another part is opened.
  const [focusRaid, setFocusRaid] = useState<string | null>(focus?.raidId ?? null);
  // An app link or a tapped reminder opens a given part (Raids for a raid reminder).
  useEffect(() => { if (focus) { setSection(focus.part); setFocusRaid(focus.raidId ?? null); } }, [focus]);
  // Page review 7: the tool in the top bar, the Recent row of the Tools grid, and a form to open with News or Polls (officer shortcuts).
  const [barTool, setBarTool] = useState<BarTool>(DEFAULT_BAR_TOOL);
  const [recent, setRecent] = useState<ToolId[]>([]);
  const [startForm, setStartForm] = useState<"news" | "polls" | null>(null);
  useEffect(() => {
    void readBarTool().then((raw) => setBarTool(parseBarTool(raw)));
    void readRecentTools().then((raw) => setRecent(parseRecentTools(raw, TOOL_IDS) as ToolId[]));
  }, []);
  const chooseBarTool = (tool: BarTool) => { setBarTool(tool); void saveBarTool(tool); };
  // Page review 16: the part last open on each server, so switching back opens it again.
  const serverParts = useRef<ServerParts>({});
  const serverId = guild.preview ? null : guild.session?.guildDiscordId ?? null;
  const shownFor = useRef<string | null>(serverId);
  const pick = (next: Section, viaTools = false) => {
    setSection(next); setFromTools(viaTools); if (next !== "raids") setFocusRaid(null);
    if (serverId) { serverParts.current = rememberPart(serverParts.current, serverId, next); void saveServerParts(JSON.stringify(serverParts.current)); }
    if (next !== "news" && next !== "polls") setStartForm(null);
    if (viaTools && (TOOL_IDS as string[]).includes(next)) setRecent((now) => { const list = addRecentTool(now, next) as ToolId[]; void saveRecentTools(JSON.stringify(list)); return list; });
    // Opening News clears its "new" count on the Tools grid: AnnouncementsScreen moves the date, after reading it for its NEW marks.
  };
  useEffect(() => { void readServerParts().then((raw) => { serverParts.current = { ...parseServerParts(raw), ...serverParts.current }; }); }, []);
  // Another server on screen: open the part it was left on (a tapped push or link still wins).
  useEffect(() => {
    if (!serverId || shownFor.current === serverId) return;
    shownFor.current = serverId;
    if (focus) return;
    setSection(partFor(serverParts.current, serverId, ALL_SECTIONS, "raids")); setFromTools(false); setFocusRaid(null);
  }, [serverId]);
  const officerHere = Boolean(guild.snapshot?.hub?.officer);
  // The other servers and Add a server, behind the small button on the banner (page review 1: they had a row of their own).
  const [showServers, setShowServers] = useState(false);
  // Page review 33: the server name in the app header opens this list.
  useEffect(() => { if (focus?.servers) setShowServers(true); }, [focus]);
  // The raid an officer just posted from Officer tools, opened in Upcoming (page review 4).
  const [postedRaid, setPostedRaid] = useState<string | null>(null);
  const inTools = (TOOL_PARTS.includes(section) && section !== barTool) || (fromTools && RAID_PAGES.includes(section));
  const backTarget: Section = inTools ? "tools" : "raids";
  // Android Back from an opened tool returns to the Tools grid, from any other part to Raids, before it leaves the tab.
  useBack(section !== "raids", () => pick(section === "tools" ? "raids" : backTarget));
  const { lang, session, preview, snapshot } = guild;
  // "Running late" pressed on a reminder: mark me late on that raid once my answer is known (once per press).
  const lateDone = useRef<number | null>(null);
  const [lateProblem, setLateProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!focus?.late || !focus.raidId || lateDone.current === focus.n) return;
    const mine = guild.answers[focus.raidId];
    if (!mine) return;
    lateDone.current = focus.n;
    if (mine.late || !(mine.status === "SIGNED_UP" || mine.status === "WAITLISTED" || mine.status === "MAYBE")) return;
    setLateProblem(null);
    void guild.markLate(focus.raidId, true).catch(() => setLateProblem(t(lang, "signupLateFailed")));
  }, [focus, guild.answers]);

  if (!session && !preview) {
    const signIn = <SignIn lang={lang} setLang={guild.setLang} originDraft={guild.originDraft} setOriginDraft={guild.setOriginDraft} defaultOrigin={defaultOrigin}
      onSession={guild.acceptSession} onPreview={guild.startPreview} />;
    // Adding a server (or signed out of one): the servers still signed in are one tap away.
    if (guild.others.length === 0) return signIn;
    return <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {guild.others.map((other) => <Pressable key={other.guildDiscordId} onPress={() => void guild.switchGuild(other.guildDiscordId)} accessibilityRole="button" style={common.textButton}>
          <Text style={common.textButtonLabel}>‹ {t(lang, "backToServer", { name: guildLabel(other) })}</Text>
        </Pressable>)}
      </View>
      {signIn}
    </View>;
  }
  if (session?.personal && !preview) {
    return <Screen>
      <Text style={common.title}>{t(lang, "personalTitle")}</Text>
      <Text style={common.intro}>{t(lang, "personalBody")}</Text>
      <SignInAgain guild={guild} />
    </Screen>;
  }

  const confirmSignOut = (name: string, yes: () => void) => Alert.alert(t(lang, "signOutServerTitle", { name }), t(lang, "signOutServerBody"), [
    { text: t(lang, "keepServer"), style: "cancel" }, { text: t(lang, "signOutServerYes"), style: "destructive", onPress: yes }]);
  const hub = snapshot?.hub ?? null;
  const manage = snapshot?.manage ?? null;
  const standings = snapshot?.standings ?? null;
  return <Screen onRefresh={guild.refresh}>
    {preview ? <Text style={common.banner}>{t(lang, "sampleBanner")}</Text> : null}
    {/* The guild hall banner (12 Dec 2026 polish: the plain title read "too basic"). Page review 1 (22 Dec 2026, Kevin: "build all 6"):
        a slim strip, so the next raid shows higher; the server switch sits on it. */}
    <ImageBackground source={HALL} style={styles.banner} imageStyle={styles.bannerImage} resizeMode="cover" accessibilityRole="header">
      <View style={styles.bannerShade}>
        {hub?.iconUrl ? <Image source={{ uri: hub.iconUrl }} style={styles.serverIcon} accessibilityIgnoresInvertColors /> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle} numberOfLines={1}>{guild.guildName || "Guild"}</Text>
          <Text style={styles.bannerSub} numberOfLines={1}>{[shownEdition(hub?.edition || standings?.edition), hub?.battleTag].filter(Boolean).join(" · ") || " "}</Text>
          {!preview ? <LastUpdated lang={lang} savedAt={snapshot?.savedAt ?? null} stale={Boolean(snapshot?.stale)} /> : null}
          {!preview && isOldData(snapshot?.savedAt ?? null, Date.now()) ? <Text style={styles.oldLine}>{t(lang, "pullToRefresh")}</Text> : null}
        </View>
        {preview ? <Pressable onPress={() => void guild.leave()} accessibilityRole="button" hitSlop={6} style={styles.serverButton}>
          <Text style={common.textButtonLabel}>{t(lang, "signInYourGuild")}</Text>
        </Pressable> : null}
        {!preview && session ? <Pressable onPress={() => void guild.refresh()} disabled={guild.loading} accessibilityRole="button" accessibilityLabel={t(lang, "refreshGuild")}
          accessibilityState={{ busy: guild.loading }} hitSlop={6} style={styles.serverButton}>
          {guild.loading ? <ActivityIndicator color={colors.gold} /> : <Text style={common.textButtonLabel}>↻</Text>}
        </Pressable> : null}
        {!preview && session ? <Pressable onPress={() => setShowServers(!showServers)} accessibilityRole="button" accessibilityState={{ expanded: showServers }}
          accessibilityLabel={t(lang, "servers")} hitSlop={6} style={styles.serverButton}>
          <Text style={common.textButtonLabel}>⇄</Text>
        </Pressable> : null}
      </View>
    </ImageBackground>
    {/* Two guild servers (guilds.ts). Page review 16: a list of the servers on this phone, the one open ticked, each with its sign-out. */}
    {!preview && session && showServers ? <View style={styles.serverList} accessibilityLabel={t(lang, "serversOnPhone")}>
      <Text style={common.label}>{t(lang, "serversOnPhone").toUpperCase()}</Text>
      <View style={styles.serverRow}>
        <Text style={styles.serverName} numberOfLines={1}>✓ {t(lang, "serverHere", { name: guild.guildName || guildLabel(session) })}</Text>
        <Pressable onPress={() => confirmSignOut(guild.guildName || guildLabel(session), () => { setShowServers(false); void guild.leave(); })} accessibilityRole="button"
          accessibilityLabel={t(lang, "signOutServerOf", { name: guild.guildName || guildLabel(session) })} style={common.textButton}>
          <Text style={common.textButtonLabel}>{t(lang, "signOutServer")}</Text>
        </Pressable>
      </View>
      {guild.others.map((other) => <View key={other.guildDiscordId} style={styles.serverRow}>
        <Pressable onPress={() => { setShowServers(false); void guild.switchGuild(other.guildDiscordId); }} disabled={guild.loading} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
          accessibilityRole="button" accessibilityLabel={t(lang, "switchServer", { name: guildLabel(other) })}>
          <Text style={styles.serverName} numberOfLines={1}>⇄ {guildLabel(other)}</Text>
        </Pressable>
        <Pressable onPress={() => confirmSignOut(guildLabel(other), () => void guild.forgetGuild(other.guildDiscordId))} accessibilityRole="button"
          accessibilityLabel={t(lang, "signOutServerOf", { name: guildLabel(other) })} style={common.textButton}>
          <Text style={common.textButtonLabel}>{t(lang, "signOutServerYes")}</Text>
        </Pressable>
      </View>)}
      <Pressable onPress={() => { setShowServers(false); void guild.addGuild(); }} accessibilityRole="button" style={[common.textButton, { minHeight: 44, justifyContent: "center" }]}>
        <Text style={common.textButtonLabel}>+ {t(lang, "addServer")}</Text>
      </Pressable>
    </View> : null}
    <SegmentedTabs<BarTab> fill options={(["raids", "groups", barTool, "members", "tools"] as BarTab[]).map((value) => ({ value, label: t(lang, value),
      icon: value === "raids" || value === "groups" || value === "members" || value === "tools" ? BAR_ICON[value] : toolIcon(value) }))}
      value={section === "tools" || inTools ? "tools" : RAID_PAGES.includes(section) ? "raids" : section as BarTab} onChange={(next) => pick(next)} />
    {section === "tools" ? <ToolsHub lang={lang} officer={officerHere} session={preview ? null : session} barTool={barTool} recent={recent} onBarTool={chooseBarTool}
      onOpen={(tool, form) => { pick(tool, true); if (form && (tool === "news" || tool === "polls")) setStartForm(tool); }} /> : null}
    {inTools ? <View style={styles.toolHead}>
      <Pressable onPress={() => pick("tools")} accessibilityRole="button" style={common.textButton} hitSlop={6}>
        <Text style={common.textButtonLabel}>‹ {t(lang, "backToTools")}</Text>
      </Pressable>
      <Text style={styles.toolTitle} accessibilityRole="header">{toolIcon(section as ToolId)} {t(lang, section as ToolId)}</Text>
      <Text style={common.muted}>{t(lang, toolDesc(section as ToolId))}</Text>
    </View> : null}
    {guild.loading && !snapshot ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 24 }} /> : null}
    {section === "roster" ? <>
      {snapshot?.errors.hub && !hub ? <RetryCard lang={lang} message={snapshot.errors.hub} onRetry={() => void guild.refresh()} /> : <>
        <LootTonight lang={lang} session={preview ? null : session} />
        <Reserves lang={lang} hub={hub} session={preview ? null : session} onChanged={() => void guild.refresh()} wishlist={wishlistNames(manage)} />
        <Standings lang={lang} hub={hub} manage={manage} standings={standings} />
        <Text style={common.label}>{t(lang, "yourCharacters").toUpperCase()}</Text>
        <Characters lang={lang} hub={hub} />
      </>}
    </> : null}
    {section === "members" ? <MembersScreen lang={lang} session={preview ? null : session} origin={session?.apiOrigin ?? defaultOrigin} officer={preview || Boolean(hub?.officer)} /> : null}
    {section === "bank" ? <BankScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "activity" ? <FeedScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "groups" ? <GroupsScreen lang={lang} session={preview ? null : session} focusGroup={focus?.groupId ? { id: focus.groupId, n: focus.n } : null} /> : null}
    {section === "polls" ? <PollsScreen lang={lang} session={preview ? null : session} officer={preview || Boolean(hub?.officer)} startCreating={startForm === "polls"} /> : null}
    {section === "news" ? <AnnouncementsScreen lang={lang} session={preview ? null : session} startComposing={startForm === "news"} /> : null}
    {section === "applications" ? <ApplicationsScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "gankLog" ? <GankLogScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "guildHealth" ? <GuildHealthScreen lang={lang} session={preview ? null : session} /> : null}
    {RAID_PAGES.includes(section) && !inTools ? <>
      <Pressable onPress={() => pick("raids")} accessibilityRole="button" style={common.textButton}>
        <Text style={common.textButtonLabel}>‹ {t(lang, "backToRaids")}</Text>
      </Pressable>
      <SegmentedTabs options={(["raidPrep", "away", "raidRecord"] as const).map((value) => ({ value, label: t(lang, value) }))} value={section} onChange={(next) => pick(next)} />
    </> : null}
    {section === "raidPrep" ? <RaidPrepScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "away" ? <AbsencesScreen lang={lang} session={preview ? null : session} {...(standings ? { raids: standings.raids } : {})} /> : null}
    {section === "raidRecord" ? <RaidRecordScreen lang={lang} session={preview ? null : session} {...(manage ? { cores: manage.cores } : {})} /> : null}
    {section === "crafting" ? <CraftScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "map" ? <MapScreen lang={lang} session={preview ? null : session} reloadKey={focus?.n ?? 0} /> : null}
    {section === "raids" ? (snapshot?.errors.standings && !standings ? <RetryCard lang={lang} message={snapshot.errors.standings} onRetry={() => void guild.refresh()} />
      : <>{lateProblem ? <Text style={common.error} accessibilityRole="alert">{lateProblem}</Text> : null}
      <Raids openRaidId={postedRaid} belowNext={<>
          <TodayCard lang={lang} session={preview ? null : session} preview={preview} onOpenMap={() => pick("map")} />
          <RecapCard lang={lang} session={preview ? null : session} preview={preview} />
          {!preview && session && !session.personal && (hub?.officer || hub?.raidLeader || manage?.raidLeader) ? <OfficerTools lang={lang} session={session} onChanged={() => void guild.refresh()}
            tonight={standings?.nextRaid && raidWhen(standings.nextRaid.scheduledAt, Date.now()) === "tonight" ? { title: standings.nextRaid.title } : null} onPosted={setPostedRaid} /> : null}
          {!preview && session && !session.personal ? <OpenRaidPost lang={lang} session={session} onPosted={(id) => { void guild.refresh(); setPostedRaid(id); }} /> : null}
        </>}
        shortcuts={(["raidPrep", "away", "raidRecord"] as const).map((page) => <Pressable key={page} onPress={() => pick(page)} accessibilityRole="button" style={common.textButton} hitSlop={4}>
          <Text style={common.textButtonLabel}>{toolIcon(page)} {t(lang, page === "raidRecord" ? "myRecord" : page)}</Text>
        </Pressable>)} shareGuild={session?.guildDiscordId ?? ""} lang={lang} standings={standings} answers={guild.answers} suggested={suggestedRole(hub?.characters ?? [], guild.answers)} preview={preview} focusRaidId={focusRaid}
        {...(!preview && session && !session.personal ? { rosterSession: session } : {})}
        offerRaidId={guild.reminderOffer} offer={<ReminderOffer lang={lang} on={guild.remindersOn} sync={guild.reminderSync} onAnswer={guild.answerReminderOffer} />} {...(preview || (session && !session.personal) ? { onAnswer: guild.answerRaid, onLate: guild.markLate, onLead: guild.markLead } : {})} /></>) : null}
    {(manage?.raidLeader || hub?.raidLeader) ? <Text style={common.note}>{t(lang, "leaderNote")}</Text> : null}
  </Screen>;
}
