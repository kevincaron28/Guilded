import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { GuildedClient, SignupClosedError } from "../api";
import { errorText } from "../errors";
import { t, roleLabel, type Lang } from "../i18n";
import { parseOfficerRoster, seats, type OfficerRoster, type RosterPlayer } from "../officerRaid";
import type { Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";

/**
 * Who's coming (raid alerts, December 2026): who signed up for one raid, by role, for every guild member (11 Dec 2026). Officers and raid
 * leaders also see who has not answered and "Send a reminder" (one push to each member who has not answered, at most one per member and
 * raid); the server sends that part only to them. Closed until tapped, so members' screens stay light.
 */
export function OfficerRaid({ lang, session, raidId }: { lang: Lang; session: Session; raidId: string }) {
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<OfficerRoster | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sending = useRef(false);
  const client = () => new GuildedClient(session.apiOrigin, session.companionCredential);
  const load = async () => {
    setLoading(true); setProblem(null);
    try {
      const parsed = parseOfficerRoster(await client().raidRoster(session.guildDiscordId, raidId));
      if (!parsed) throw new Error("bad answer");
      setRoster(parsed);
    } catch (error) { setProblem(errorText(error, lang, t(lang, "officerFailed"))); }
    finally { setLoading(false); }
  };
  const toggle = () => { const next = !open; setOpen(next); setNotice(null); if (next) void load(); };
  const remind = async () => {
    if (sending.current) return;
    sending.current = true; setLoading(true); setProblem(null); setNotice(null);
    try {
      const done = await client().raidReminder(session.guildDiscordId, raidId);
      setNotice(t(lang, "officerRemindSent", { sent: done.sent, already: done.alreadyReminded, without: done.withoutPhone }));
      await load();
    } catch (error) { setProblem(error instanceof SignupClosedError ? t(lang, "signupClosed") : errorText(error, lang, t(lang, "officerFailed"))); }
    finally { sending.current = false; setLoading(false); }
  };
  const names = (list: RosterPlayer[]) => list.length ? list.map((player) => `${player.name}${player.late ? " ⏱" : ""}`).join(", ") : t(lang, "officerNobody");
  return <View style={{ gap: 6, marginTop: 8 }}>
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={common.textButton}>
      <Text style={common.textButtonLabel}>{t(lang, open ? "officerClose" : "officerOpen")}</Text>
    </Pressable>
    {open ? <>
      {loading && !roster ? <ActivityIndicator color={colors.gold} /> : null}
      {roster ? <>
        <Text style={common.label}>{t(lang, "officerSignedUp")}</Text>
        {(["TANK", "HEALER", "DPS"] as const).map((role) => <Text key={role} style={common.body}>
          {roleLabel(role, lang)} {seats(roster.signedUp[role].length, roster.raid.limits[role])}: <Text style={common.muted}>{names(roster.signedUp[role])}</Text>
        </Text>)}
        <Text style={common.body}>{t(lang, "officerMaybe")}: <Text style={common.muted}>{names(roster.maybe)}</Text></Text>
        {roster.waitlist.length ? <Text style={common.body}>{t(lang, "officerWaitlist")}: <Text style={common.muted}>{names(roster.waitlist)}</Text></Text> : null}
        <Text style={common.body}>{t(lang, "officerCantCome")}: <Text style={common.muted}>{names(roster.cantCome)}</Text></Text>
        {roster.officer ? <>
        <Text style={common.label}>{t(lang, "officerUnanswered")} ({roster.unanswered.length})</Text>
        <Text style={common.muted}>{t(lang, roster.expected === "core" ? "officerFromCore" : roster.expected === "cores" ? "officerFromCores" : "officerFromRecent")}</Text>
        {roster.unanswered.length ? <Text style={common.body}>{roster.unanswered.map((row) => `${row.name}${row.reminded ? ` (${t(lang, "officerReminded")})` : !row.phone ? ` (${t(lang, "officerNoPhone")})` : ""}`).join(", ")}</Text>
          : <Text style={common.muted}>{t(lang, "officerNobody")}</Text>}
        {roster.reachable > 0 ? <>
          <Pressable onPress={() => void remind()} disabled={loading} accessibilityRole="button" accessibilityState={{ disabled: loading }} style={common.secondary}>
            <Text style={common.secondaryText}>{t(lang, "officerRemind", { count: roster.reachable })}</Text>
          </Pressable>
          <Text style={common.muted}>{t(lang, "officerRemindNote")}</Text>
        </> : null}
        </> : null}
      </> : null}
      {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
    </> : null}
  </View>;
}
