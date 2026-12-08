import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { shownEdition, t } from "../i18n";
import type { GuildState } from "../useGuild";
import type { GuildPart } from "../routes";
import { useBack } from "../useBack";
import { LastUpdated, RetryCard, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { Characters, Raids, Reserves } from "./GuildParts";
import { ReminderOffer } from "./ReminderOffer";
import { CraftScreen } from "./CraftScreen";
import { FeedScreen } from "./FeedScreen";
import { MapScreen } from "./MapScreen";
import { SignIn } from "./SignIn";
import { SignInAgain } from "./SignInAgain";
import { guildLabel } from "../guilds";
import { TodayCard } from "./TodayCard";
import { RecapCard } from "./RecapCard";
import { MembersScreen } from "./MembersScreen";
import { BankScreen } from "./BankScreen";
import { LootTonight } from "./LootTonight";
import { OfficerTools } from "./OfficerTools";
import { GroupsScreen } from "../v1/groups/GroupsScreen";
import { PollsScreen } from "../v1/polls/PollsScreen";
import { AnnouncementsScreen } from "../v1/announcements/AnnouncementsScreen";
import { ApplicationsScreen } from "../v1/applications/ApplicationsScreen";
import { RaidPrepScreen } from "../v1/prep/RaidPrepScreen";
import { AbsencesScreen } from "../v1/absences/AbsencesScreen";
import { RaidRecordScreen } from "../v1/record/RaidRecordScreen";

type Section = "roster" | "activity" | "crafting" | "map" | "raids" | "members" | "bank" | "groups" | "polls" | "news" | "applications" | RaidPage;
/** Pages opened from the Raids part (phone 1.0); Back returns to Raids. */
type RaidPage = "raidPrep" | "away" | "raidRecord";
const RAID_PAGES: Section[] = ["raidPrep", "away", "raidRecord"];
/** The parts behind "More" (December 2026: Members and Bank joined, so the bar keeps five equal segments; 1.0 adds groups, polls, news). */
const MORE_ALL: Section[] = ["groups", "news", "polls", "crafting", "bank", "activity", "applications"];

/**
 * Guild tab: Raids | Loot (reserves, then my characters and raid teams) | Map | Crafting | Activity. Signed out, it is the sign-in screen.
 * UX audit (6 December 2026, docs/plans/PHONE_APP_UX_AUDIT_2026-12-06.md): it opens on Raids, the part a raider needs on raid night;
 * my characters alone duplicated the Me tab, so they moved under the reserves. The five parts sit on one line.
 */
export function GuildTab({ guild, defaultOrigin, focus }: { guild: GuildState; defaultOrigin: string; focus?: { part: GuildPart; n: number; raidId?: string; late?: true } | null }) {
  const [section, setSection] = useState<Section>(focus?.part ?? "raids");
  // The raid a tapped push named: shown first on the Raids part until another part is opened.
  const [focusRaid, setFocusRaid] = useState<string | null>(focus?.raidId ?? null);
  // An app link or a tapped reminder opens a given part (Raids for a raid reminder).
  useEffect(() => { if (focus) { setSection(focus.part); setFocusRaid(focus.raidId ?? null); } }, [focus]);
  const pick = (next: Section) => { setSection(next); if (next !== "raids") setFocusRaid(null); };
  const officerHere = Boolean(guild.snapshot?.hub?.officer);
  // Applications: officers only (the server checks again).
  const MORE = MORE_ALL.filter((part) => part !== "applications" || officerHere);
  // Android Back from another part returns to Raids before it leaves the tab.
  useBack(section !== "raids", () => pick("raids"));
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

  const hub = snapshot?.hub ?? null;
  const manage = snapshot?.manage ?? null;
  const standings = snapshot?.standings ?? null;
  return <Screen onRefresh={guild.refresh}>
    {preview ? <Text style={common.banner}>{t(lang, "sampleBanner")}</Text> : null}
    <View>
      <Text style={common.kicker}>{t(lang, "guildKicker")}</Text>
      <Text style={common.title}>{guild.guildName || "Guild"}</Text>
      <Text style={common.muted}>{[shownEdition(hub?.edition || standings?.edition), hub?.battleTag].filter(Boolean).join(" · ")}</Text>
      {/* Two guild servers (guilds.ts): switch to another one signed in on this phone, or add one. */}
      {!preview && session ? <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
        {guild.others.map((other) => <Pressable key={other.guildDiscordId} onPress={() => void guild.switchGuild(other.guildDiscordId)} disabled={guild.loading}
          accessibilityRole="button" accessibilityLabel={t(lang, "switchServer", { name: guildLabel(other) })} style={common.textButton}>
          <Text style={common.textButtonLabel}>⇄ {guildLabel(other)}</Text>
        </Pressable>)}
        <Pressable onPress={() => void guild.addGuild()} accessibilityRole="button" style={common.textButton}>
          <Text style={common.textButtonLabel}>+ {t(lang, "addServer")}</Text>
        </Pressable>
      </View> : null}
    </View>
    {!preview ? <LastUpdated lang={lang} savedAt={snapshot?.savedAt ?? null} stale={Boolean(snapshot?.stale)} /> : null}
    <SegmentedTabs fill options={(["raids", "members", "roster", "map", "more"] as const).map((value) => ({ value, label: t(lang, value) }))}
      value={MORE.includes(section) ? "more" : RAID_PAGES.includes(section) ? "raids" : section as "raids" | "members" | "roster" | "map"} onChange={(next) => pick(next === "more" ? (MORE.includes(section) ? section : "groups") : next)} />
    {MORE.includes(section) ? <SegmentedTabs options={MORE.map((value) => ({ value, label: t(lang, value) }))} value={section} onChange={pick} /> : null}
    {guild.loading && !snapshot ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 24 }} /> : null}
    {section === "roster" ? <>
      {snapshot?.errors.hub && !hub ? <RetryCard lang={lang} message={snapshot.errors.hub} onRetry={() => void guild.refresh()} /> : <>
        <LootTonight lang={lang} session={preview ? null : session} />
        <Reserves lang={lang} hub={hub} session={preview ? null : session} onChanged={() => void guild.refresh()} />
        <Text style={common.label}>{t(lang, "yourCharacters").toUpperCase()}</Text>
        <Characters lang={lang} hub={hub} />
      </>}
    </> : null}
    {section === "members" ? <MembersScreen lang={lang} session={preview ? null : session} origin={session?.apiOrigin ?? defaultOrigin} /> : null}
    {section === "bank" ? <BankScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "activity" ? <FeedScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "groups" ? <GroupsScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "polls" ? <PollsScreen lang={lang} session={preview ? null : session} officer={Boolean(hub?.officer)} /> : null}
    {section === "news" ? <AnnouncementsScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "applications" ? <ApplicationsScreen lang={lang} session={preview ? null : session} /> : null}
    {RAID_PAGES.includes(section) ? <>
      <Pressable onPress={() => pick("raids")} accessibilityRole="button" style={common.textButton}>
        <Text style={common.textButtonLabel}>‹ {t(lang, "backToRaids")}</Text>
      </Pressable>
      <SegmentedTabs options={(["raidPrep", "away", "raidRecord"] as const).map((value) => ({ value, label: t(lang, value) }))} value={section} onChange={pick} />
    </> : null}
    {section === "raidPrep" ? <RaidPrepScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "away" ? <AbsencesScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "raidRecord" ? <RaidRecordScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "crafting" ? <CraftScreen lang={lang} session={preview ? null : session} /> : null}
    {section === "map" ? <MapScreen lang={lang} session={preview ? null : session} reloadKey={focus?.n ?? 0} /> : null}
    {section === "raids" ? (snapshot?.errors.standings && !standings ? <RetryCard lang={lang} message={snapshot.errors.standings} onRetry={() => void guild.refresh()} />
      : <>{lateProblem ? <Text style={common.error} accessibilityRole="alert">{lateProblem}</Text> : null}<SegmentedTabs options={(["raidPrep", "away", "raidRecord"] as const).map((value) => ({ value, label: t(lang, value) }))} value={section} onChange={pick} />
      <TodayCard lang={lang} standings={standings} answers={guild.answers} session={preview ? null : session} preview={preview} onOpenMap={() => pick("map")} />
      <RecapCard lang={lang} session={preview ? null : session} preview={preview} />
      {!preview && session && !session.personal && (hub?.officer || hub?.raidLeader || manage?.raidLeader) ? <OfficerTools lang={lang} session={session} onChanged={() => void guild.refresh()} /> : null}
      <Raids shareGuild={session?.guildDiscordId ?? ""} lang={lang} hub={hub} manage={manage} standings={standings} answers={guild.answers} preview={preview} focusRaidId={focusRaid}
        {...(!preview && session && !session.personal && (hub?.officer || hub?.raidLeader || manage?.raidLeader) ? { officerSession: session } : {})}
        offerRaidId={guild.reminderOffer} offer={<ReminderOffer lang={lang} on={guild.remindersOn} sync={guild.reminderSync} onAnswer={guild.answerReminderOffer} />} {...(preview || (session && !session.personal) ? { onAnswer: guild.answerRaid, onLate: guild.markLate, onLead: guild.markLead } : {})} /></>) : null}
    {(manage?.raidLeader || hub?.raidLeader) ? <Text style={common.note}>{t(lang, "leaderNote")}</Text> : null}
  </Screen>;
}
