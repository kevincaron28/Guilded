import { useState, type ReactNode } from "react";
import { Linking, Pressable, Switch, Text, View } from "react-native";
import { t } from "../i18n";
import { SignInAgain } from "../guild/SignInAgain";
import type { GuildState } from "../useGuild";
import { Card, Screen, SignInCard, colors } from "../ui";
import { common } from "../ui/common";
import { Alerts } from "./AlertsList";
import { PUSH_GROUPS, alw, toFlip } from "./alertsView";
import { sendTestNotification } from "../notify";

// Me > Notifications (the Alerts tab until 6 December 2026): on-device raid reminders, then push from the guild server (src/services/mobile-alerts.ts, mobile-notices.ts).
// 0.6.0: help calls and raid spots are sent, each with its own switch. Raid alerts (December 2026): a new raid, and the one
// "not answered" push a day before (which also covers an officer's reminder from the app). All on by default.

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
  const [test, setTest] = useState<"sent" | "failed" | null>(null);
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
      planned={guild.planned} imminent={guild.imminent} sync={guild.reminderSync} leads={guild.reminderLeads} setLeads={guild.setReminderLeads} />
    <Card>
      <Text style={common.heroTitle}>{t(lang, "pushTitle")}</Text>
      <Text style={common.muted}>{t(lang, "pushBody")}</Text>
      <View style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{t(lang, "pushRemote")}</Text>
        <Switch value={guild.remoteOn} disabled={guild.preview || guild.pushBusy || !guild.session || guild.session.personal} onValueChange={() => void guild.togglePush()}
          trackColor={{ true: colors.green, false: colors.line }} accessibilityLabel={t(lang, "pushRemote")} />
      </View>
      {PUSH_GROUPS.map((group) => <View key={group.key} style={{ marginTop: 12 }}>
        <View style={[common.titleRow, { alignItems: "center" }]}>
          <Text style={[common.label, { flex: 1 }]}>{group.title[lang].toUpperCase()}</Text>
          {(["on", "off"] as const).map((mode) => { const flip = toFlip(group, guild.pushKinds, mode === "on"); const off = !guild.remoteOn || guild.pushBusy || guild.preview || flip.length === 0;
            return <Pressable key={mode} disabled={off} onPress={() => void guild.setPushKindsMany(Object.fromEntries(flip.map((key) => [key, mode === "on"])))} accessibilityRole="button" accessibilityState={{ disabled: off }}
              accessibilityLabel={`${group.title[lang]}: ${alw(lang, mode === "on" ? "allOn" : "allOff")}`} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
              <Text style={[common.textButtonLabel, off && { color: colors.muted }]}>{alw(lang, mode === "on" ? "allOn" : "allOff")}</Text>
            </Pressable>; })}
        </View>
        {group.kinds.map((kind) => <View key={kind.key} style={common.row}>
          <View style={{ flex: 1 }}>
            <Text style={[common.body, !guild.remoteOn && { color: colors.muted }]}>{kind.title[lang]}</Text>
            <Text style={common.muted}>{t(lang, kind.when)}</Text>
          </View>
          <Switch value={guild.remoteOn && guild.pushKinds[kind.key]} disabled={!guild.remoteOn || guild.pushBusy || guild.preview} onValueChange={(on) => void guild.setPushKind(kind.key, on)}
            trackColor={{ true: colors.green, false: colors.line }} accessibilityLabel={kind.title[lang]} accessibilityHint={t(lang, kind.when)} />
        </View>)}
      </View>)}
      {!guild.remoteOn ? <Text style={common.muted}>{t(lang, "pushKindsNote")}</Text> : null}
      {guild.pushNotice ? <Text accessibilityRole="alert" style={common.muted}>{guild.pushNotice}</Text> : null}
      {guild.pushNeedsSettings ? <Pressable onPress={() => void Linking.openSettings().catch(() => {})} accessibilityRole="button" accessibilityLabel={t(lang, "openSettings")} style={common.secondary}>
        <Text style={common.secondaryText}>{t(lang, "openSettings")}</Text>
      </Pressable> : null}
    </Card>
    {!guild.preview ? <Pressable onPress={() => void sendTestNotification(alw(lang, "testTitle"), alw(lang, "testBody")).then((ok) => setTest(ok ? "sent" : "failed"))} accessibilityRole="button" style={common.secondary}>
      <Text style={common.secondaryText}>{alw(lang, "test")}</Text>
    </Pressable> : null}
    {test ? <Text accessibilityRole="alert" style={[common.muted, { textAlign: "center" }]}>{alw(lang, test === "sent" ? "testSent" : "testFailed")}</Text> : null}
    </> : null}
  </Screen>;
}
