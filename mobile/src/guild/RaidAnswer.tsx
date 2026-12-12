import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SignupClosedError } from "../api";
import { errorText } from "../errors";
import { t, roleLabel, type Lang } from "../i18n";
import { closed, type Choice, type MySignup, type RaidRoleName } from "../signups";
import { common } from "../ui/common";

// UX audit 6 Dec: each row of three is one line of equal buttons (they wrapped to a third line on a 375 px phone).
const chip = { paddingHorizontal: 4, flex: 1 } as const;
const wrap = { flexWrap: "nowrap" } as const;
const ROLES: RaidRoleName[] = ["TANK", "HEALER", "DPS"];
const CHOICES: { choice: Choice; label: "signupYes" | "signupMaybe" | "signupNo" }[] = [
  { choice: "YES", label: "signupYes" }, { choice: "MAYBE", label: "signupMaybe" }, { choice: "NO", label: "signupNo" }
];
const chosen = (signup: MySignup | undefined): Choice | null =>
  signup?.status === "SIGNED_UP" || signup?.status === "WAITLISTED" ? "YES" : signup?.status === "MAYBE" ? "MAYBE" : signup?.status === "CANCELLED" ? "NO" : null;

/**
 * My answer on one raid: a role, then I'm in / Maybe / Can't come. The server applies the Discord post's own rules, so the
 * answer can come back as "waitlisted" or be refused (deadline, full role); the line under the buttons says which.
 */
export function RaidAnswer({ lang, raidId, mine, onAnswer, onLate, onLead, hideOpenInfo = false }: {
  lang: Lang; raidId: string; mine: MySignup | undefined; onAnswer: (raidId: string, choice: Choice, role?: RaidRoleName) => Promise<MySignup>;
  /** "Running late" (December 2026): flips my own late mark, also after the deadline. Not given: the button stays hidden. */
  onLate?: (raidId: string, late: boolean) => Promise<MySignup>;
  /** Open guild raids (December 2026): lead it or step down. Not given: no button, the leader line still shows. */
  onLead?: (raidId: string, lead: boolean) => Promise<MySignup>;
  /** The raid post above already shows the loot and the leader (12 Dec 2026). */
  hideOpenInfo?: boolean;
}) {
  const [role, setRole] = useState<RaidRoleName | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  const current = chosen(mine);
  const shownRole = role ?? mine?.role ?? "DPS";
  const shut = closed(mine);
  const send = async (choice: Choice) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await onAnswer(raidId, choice, role ?? undefined); }
    catch (error) { setProblem(error instanceof SignupClosedError ? t(lang, "signupClosed") : errorText(error, lang, t(lang, "signupFailed"))); }
    finally { sending.current = false; setBusy(false); }
  };
  const coming = mine?.status === "SIGNED_UP" || mine?.status === "WAITLISTED" || mine?.status === "MAYBE";
  const late = async () => {
    if (sending.current || !onLate || !mine) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await onLate(raidId, !mine.late); }
    catch (error) { setProblem(errorText(error, lang, t(lang, "signupLateFailed"))); }
    finally { sending.current = false; setBusy(false); }
  };
  const open = mine?.open;
  const lead = async () => {
    if (sending.current || !onLead || !open) return;
    sending.current = true; setBusy(true); setProblem(null);
    try { await onLead(raidId, !open.leading); }
    catch (error) { setProblem(errorText(error, lang, t(lang, "openRaidLeadFailed"))); }
    finally { sending.current = false; setBusy(false); }
  };
  const status = mine?.status === "WAITLISTED" ? t(lang, "signupWaitlisted", { role: roleLabel(mine.role ?? "DPS", lang) })
    : mine?.status === "SIGNED_UP" ? t(lang, "signupDone", { role: roleLabel(mine.role ?? "DPS", lang) })
    : mine?.status === "MAYBE" ? t(lang, "signupMaybeDone") : mine?.status === "CANCELLED" ? t(lang, "signupNoDone") : null;
  return <View style={{ gap: 8, marginTop: 8 }}>
    {open && !hideOpenInfo ? <Text style={common.muted}>{[open.loot ? t(lang, "openRaidLoot", { loot: open.loot }) : null,
      open.leading ? t(lang, "openRaidYouLead") : open.leader ? t(lang, "openRaidLeader", { name: open.leader }) : t(lang, "openRaidWanted")].filter(Boolean).join("\n")}</Text> : null}
    {shut ? <Text style={common.muted}>{t(lang, "signupClosed")}</Text> : <>
      <View style={[common.langRow, wrap]} accessibilityRole="radiogroup" accessibilityLabel={t(lang, "signupRole")}>
        {ROLES.map((value) => <Pressable key={value} onPress={() => setRole(value)} disabled={busy} accessibilityRole="radio" accessibilityState={{ selected: shownRole === value, disabled: busy }}
          accessibilityLabel={roleLabel(value, lang)} style={[common.lang, chip, shownRole === value && common.langOn]}>
          <Text style={[common.langText, shownRole === value && common.langTextOn]}>{roleLabel(value, lang)}</Text>
        </Pressable>)}
      </View>
      <View style={[common.langRow, wrap]}>
        {CHOICES.map(({ choice, label }) => <Pressable key={choice} onPress={() => void send(choice)} disabled={busy} accessibilityRole="button" accessibilityLabel={t(lang, label)}
          accessibilityState={{ selected: current === choice, disabled: busy }} style={[common.lang, chip, current === choice && common.langOn]}>
          <Text style={[common.langText, current === choice && common.langTextOn]}>{t(lang, label)}</Text>
        </Pressable>)}
      </View>
    </>}
    {status ? <Text style={common.muted} accessibilityLiveRegion="polite">{status}</Text> : null}
    {/* A mistaken tap (Kevin, 7 Dec 2026): take the answer back entirely, not only switch it to Can't come. */}
    {current && !shut ? <Pressable onPress={() => void send("CLEAR")} disabled={busy} accessibilityRole="button" accessibilityLabel={t(lang, "signupClear")}
      accessibilityHint={t(lang, "signupClearHelp")} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
      <Text style={[common.muted, { textDecorationLine: "underline" }]}>{t(lang, "signupClear")}</Text>
    </Pressable> : null}
    {onLate && coming ? <View style={{ gap: 4 }}>
      <Pressable onPress={() => void late()} disabled={busy} accessibilityRole="button" accessibilityState={{ selected: mine?.late === true, disabled: busy }}
        style={[common.lang, mine?.late && common.langOn]}>
        <Text style={[common.langText, mine?.late && common.langTextOn]}>{t(lang, mine?.late ? "signupOnTime" : "signupLate")}</Text>
      </Pressable>
      {mine?.late ? <Text style={common.muted} accessibilityLiveRegion="polite">{t(lang, "signupLateDone")}</Text> : null}
    </View> : null}
    {onLead && open && !shut && (open.leading || (!open.leader && (mine?.status === "SIGNED_UP" || mine?.status === "WAITLISTED"))) ? <Pressable onPress={() => void lead()} disabled={busy}
      accessibilityRole="button" accessibilityState={{ selected: open.leading, disabled: busy }} style={[common.lang, open.leading && common.langOn]}>
      <Text style={[common.langText, open.leading && common.langTextOn]}>{t(lang, open.leading ? "openRaidStepDown" : "openRaidLead")}</Text>
    </Pressable> : null}
    {/* A role tap alone changes nothing on the server: say how to save it, so nobody thinks they switched. */}
    {!shut && role && mine?.role && role !== mine.role && (current === "YES" || current === "MAYBE")
      ? <Text style={common.error} accessibilityRole="alert">{t(lang, "signupRoleChanged", { choice: t(lang, current === "YES" ? "signupYes" : "signupMaybe") })}</Text> : null}
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
  </View>;
}
