import { useState, type ReactNode } from "react";
import { Linking, Pressable, Switch, Text, View } from "react-native";
import { t, type CopyKey } from "../i18n";
import { SignInAgain } from "../guild/SignInAgain";
import type { GuildState } from "../useGuild";
import { Card, Screen, SignInCard, colors } from "../ui";
import { common } from "../ui/common";
import { Alerts } from "./AlertsList";
import type { PushKinds } from "../api";

// Me > Notifications (the Alerts tab until 6 December 2026): on-device raid reminders, then push from the guild server (src/services/mobile-alerts.ts, mobile-notices.ts).
// 0.6.0: help calls and raid spots are sent, each with its own switch. Raid alerts (December 2026): a new raid, and the one
// "not answered" push a day before (which also covers an officer's reminder from the app). All on by default.
const PUSH_KINDS: { key: keyof PushKinds; label: CopyKey }[] = [
  // Raid notification settings (1.3.1): reminders and changes only for raids I signed up for, each with its own switch, after "new raid".
  { key: "newRaids", label: "pushNewRaid" }, { key: "raidReminders", label: "pushRaidReminders" }, { key: "raidChanges", label: "pushRaidChanges" },
  { key: "raidNudges", label: "pushNudge" }, { key: "helpCalls", label: "pushHelp" }, { key: "raidSpots", label: "pushRaid" },
  // Live dungeon finder stage 1 (1.3.0): the group finder pushes, under the raid and help-call switches.
  { key: "groupJoins", label: "pushGroupJoins" }, { key: "groupAccepted", label: "pushGroupAccepted" }, { key: "groupFull", label: "pushGroupFull" }, { key: "groupMatches", label: "pushGroupMatches" },
  // Crafting (review 5): my request was taken or finished.
  { key: "craftUpdates", label: "pushCraft" },
  // Loot (review 9): an item on my wishlist dropped for a guildmate.
  { key: "wishlistDrops", label: "pushWishlistDrop" },
  // Bank (review 11): an officer handled my bank request.
  { key: "bankUpdates", label: "pushBank" },
  // Polls (review 13): a new guild poll was posted.
  { key: "newPolls", label: "pushPoll" },
  // Applications (review 15): officers only; the server checks the officer role before it sends.
  { key: "newApplications", label: "pushApplication" }
];

export function AlertsTab({ guild, onSignIn, header = null }: { guild: GuildState; onSignIn: () => void; header?: ReactNode }) {
  const { lang } = guild;
  // A personal sign-in (public leaderboards and badges only) has no guild, so no raids to remind about.
  if (guild.session?.personal && !guild.preview) return <Screen>
    {header}
    <Text style={common.title}>{t(lang, "personalTitle")}</Text>
    <Text style={common.intro}>{t(lang, "personalBody")}</Text>
    <SignInAgain guild={guild} onDone={onSignIn} />
  </Screen>;
  if (!guild.hasGuild) return <Screen>{header}<SignInCard lang={lang} onSignIn={onSignIn} /></Screen>;
  return <AlertsBody guild={guild} header={header} />;
}

/**
 * UX audit 6 Dec (finding 10): one decision first. "Turn on alerts" switches push on (and the on-device reminders, its
 * fallback); the reminder card and the push switches sit under "Choose which", open by default only once something is on.
 */
function AlertsBody({ guild, header }: { guild: GuildState; header: ReactNode }) {
  const { lang } = guild;
  const canPush = !guild.preview && Boolean(guild.session) && !guild.session?.personal;
  const allOn = guild.remindersOn && (guild.remoteOn || !canPush);
  const [open, setOpen] = useState<boolean | null>(null);
  const showDetails = open ?? (guild.remindersOn || guild.remoteOn);
  const turnOn = () => {
    if (!guild.remindersOn) guild.setRemindersOn(true);
    if (canPush && !guild.remoteOn) void guild.togglePush();
  };
  return <Screen onRefresh={guild.refresh}>
    {header}
    <Card>
      <Text style={common.heroTitle}>{t(lang, "alertsOneTitle")}</Text>
      {allOn ? <Text style={[common.body, { color: colors.green }]}>✓ {t(lang, "alertsOn")}</Text> : <>
        <Text style={common.muted}>{t(lang, "alertsOneBody")}</Text>
        <Pressable onPress={turnOn} disabled={guild.pushBusy} accessibilityRole="button" accessibilityState={{ disabled: guild.pushBusy }} style={common.primary}>
          <Text style={common.primaryText}>{t(lang, "alertsTurnOn")}</Text>
        </Pressable>
      </>}
    </Card>
    <Pressable onPress={() => setOpen(!showDetails)} accessibilityRole="button" accessibilityState={{ expanded: showDetails }} style={[common.textButton, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch", marginTop: 12 }]}>
      <Text style={common.textButtonLabel}>{t(lang, "alertsChoose")}</Text><Text style={common.textButtonLabel}>{showDetails ? "−" : "+"}</Text>
    </Pressable>
    {showDetails ? <>
    <Alerts lang={lang} preview={guild.preview} remindersOn={guild.remindersOn} remoteOn={guild.remoteOn} setRemindersOn={guild.setRemindersOn}
      planned={guild.planned} imminent={guild.imminent} sync={guild.reminderSync} />
    <Card>
      <Text style={common.heroTitle}>{t(lang, "pushTitle")}</Text>
      <Text style={common.muted}>{t(lang, "pushBody")}</Text>
      <View style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{t(lang, "pushRemote")}</Text>
        <Switch value={guild.remoteOn} disabled={guild.preview || guild.pushBusy || !guild.session || guild.session.personal} onValueChange={() => void guild.togglePush()}
          trackColor={{ true: colors.green, false: colors.line }} accessibilityLabel={t(lang, "pushRemote")} />
      </View>
      {PUSH_KINDS.map((kind) => <View key={kind.key} style={common.row}>
        <Text style={[common.body, { flex: 1 }, !guild.remoteOn && { color: colors.muted }]}>{t(lang, kind.label)}</Text>
        <Switch value={guild.remoteOn && guild.pushKinds[kind.key]} disabled={!guild.remoteOn || guild.pushBusy || guild.preview} onValueChange={(on) => void guild.setPushKind(kind.key, on)}
          trackColor={{ true: colors.green, false: colors.line }} accessibilityLabel={t(lang, kind.label)} />
      </View>)}
      {!guild.remoteOn ? <Text style={common.muted}>{t(lang, "pushKindsNote")}</Text> : null}
      {guild.pushNotice ? <Text accessibilityRole="alert" style={common.muted}>{guild.pushNotice}</Text> : null}
      {guild.pushNeedsSettings ? <Pressable onPress={() => void Linking.openSettings().catch(() => {})} accessibilityRole="button" accessibilityLabel={t(lang, "openSettings")} style={common.secondary}>
        <Text style={common.secondaryText}>{t(lang, "openSettings")}</Text>
      </Pressable> : null}
    </Card>
    </> : null}
  </Screen>;
}
