import { useContext, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SignupClosedError } from "../api";
import { errorText } from "../errors";
import { t, roleLabel, type Lang } from "../i18n";
import { closed, type Choice, type MySignup, type RaidRoleName } from "../signups";
import { colors } from "../ui";
import { common } from "../ui/common";
import { RaidRoomContext } from "./raidRoom";

// UX audit 6 Dec: each row of three is one line of equal buttons (they wrapped to a third line on a 375 px phone).
const chip = { paddingHorizontal: 4, flex: 1 } as const;
const wrap = { flexWrap: "nowrap" } as const;
const ROLES: RaidRoleName[] = ["TANK", "HEALER", "DPS"];
// Page review 2 (22 Dec 2026, Kevin: "All 6"): the three answers in their own colours, a little taller than the role chips.
const CHOICES: { choice: Choice; label: "signupYes" | "signupMaybe" | "signupNo"; color: string }[] = [
  { choice: "YES", label: "signupYes", color: colors.green }, { choice: "MAYBE", label: "signupMaybe", color: colors.gold }, { choice: "NO", label: "signupNo", color: colors.red }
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
  const { room, suggested } = useContext(RaidRoomContext);
  // Before I answer, the role of my main (or my usual one), not DPS for everyone (page review 2); the server still decides without one.
  const startRole = mine?.role ?? suggested?.role ?? null;
  const shownRole = role ?? startRole;
  const shut = closed(mine);
  const send = async (choice: Choice, pickedRole: RaidRoleName | null = role) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setProblem(null);
    // Can't come needs no role; any other answer goes with the role shown (picked, or the one it started on).
    const sentRole = choice === "NO" ? pickedRole : pickedRole ?? startRole;
    try { await onAnswer(raidId, choice, sentRole ?? undefined); }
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
  // My answer at a glance (page review 2): a pill above the buttons; the waitlist keeps its line on how to move up.
  const pill = mine?.status === "SIGNED_UP" ? t(lang, "answerPillIn", { role: roleLabel(mine.role ?? "DPS", lang) })
    : mine?.status === "WAITLISTED" ? t(lang, "answerPillWait", { role: roleLabel(mine.role ?? "DPS", lang) })
    : mine?.status === "MAYBE" ? t(lang, "answerPillMaybe") : mine?.status === "CANCELLED" ? t(lang, "answerPillOut") : t(lang, "answerPillNone");
  const status = mine?.status === "WAITLISTED" ? t(lang, "signupWaitlisted", { role: roleLabel(mine.role ?? "DPS", lang) }) : null;
  // Seats left in the role I'd answer with, once the full list says (no line when the raid has no caps).
  const myRole = shownRole;
  const seats = myRole ? room(myRole) : null;
  const alreadyThere = Boolean(myRole && mine?.role === myRole && (mine.status === "SIGNED_UP" || mine.status === "WAITLISTED"));
  const roomLine = myRole && seats !== null && !alreadyThere
    ? seats > 0 ? t(lang, seats === 1 ? "roleRoomOne" : "roleRoomLeft", { count: seats, role: roleLabel(myRole, lang) }) : t(lang, "roleRoomFull", { role: roleLabel(myRole, lang) })
    : null;
  const roleNote = !mine?.role && !role && suggested ? t(lang, suggested.from === "main" ? "roleFromMain" : "roleFromAnswers", { role: roleLabel(suggested.role, lang), name: suggested.name ?? "" }) : null;
  // Already in (or maybe): a role tap saves at once (page review 2: it took a second tap and a red warning).
  const pickRole = (value: RaidRoleName) => {
    setRole(value);
    if ((current === "YES" || current === "MAYBE") && value !== mine?.role) void send(current, value);
  };
  return <View style={{ gap: 8, marginTop: 8 }}>
    <View style={styles.pillRow}>
      <Text style={[styles.pill, !mine?.status && styles.pillTodo, (mine?.status === "SIGNED_UP" || mine?.status === "WAITLISTED") && styles.pillIn, mine?.status === "CANCELLED" && styles.pillOut]}
        accessibilityLiveRegion="polite">{pill}</Text>
      {roomLine && !shut ? <Text style={[styles.room, seats === 0 && styles.roomFull]}>{roomLine}</Text> : null}
    </View>
    {open && !hideOpenInfo ? <Text style={common.muted}>{[open.loot ? t(lang, "openRaidLoot", { loot: open.loot }) : null,
      open.leading ? t(lang, "openRaidYouLead") : open.leader ? t(lang, "openRaidLeader", { name: open.leader }) : t(lang, "openRaidWanted")].filter(Boolean).join("\n")}</Text> : null}
    {shut ? <Text style={common.muted}>{t(lang, "signupClosed")}</Text> : <>
      <View style={[common.langRow, wrap]} accessibilityRole="radiogroup" accessibilityLabel={t(lang, "signupRole")}>
        {ROLES.map((value) => <Pressable key={value} onPress={() => pickRole(value)} disabled={busy} accessibilityRole="radio" accessibilityState={{ selected: shownRole === value, disabled: busy }}
          accessibilityLabel={roleLabel(value, lang)} style={[common.lang, chip, shownRole === value && common.langOn]}>
          <Text style={[common.langText, shownRole === value && common.langTextOn]}>{roleLabel(value, lang)}</Text>
        </Pressable>)}
      </View>
      {roleNote ? <Text style={styles.note}>{roleNote}</Text> : null}
      <View style={[common.langRow, wrap]}>
        {CHOICES.map(({ choice, label, color }) => <Pressable key={choice} onPress={() => void send(choice)} disabled={busy} accessibilityRole="button" accessibilityLabel={t(lang, label)}
          accessibilityState={{ selected: current === choice, disabled: busy }} style={[styles.answer, { borderColor: color }, current === choice && { backgroundColor: color }]}>
          <Text style={[styles.answerText, { color: current === choice ? colors.ink : color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(lang, label)}</Text>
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
    {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  pillRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 },
  pill: { color: colors.text, fontSize: 13, fontWeight: "700", borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, overflow: "hidden" },
  pillTodo: { color: colors.gold, borderColor: colors.gold },
  pillIn: { color: colors.green, borderColor: colors.green },
  pillOut: { color: colors.muted },
  room: { color: colors.green, fontSize: 12, flexShrink: 1 },
  roomFull: { color: colors.gold },
  note: { color: colors.muted, fontSize: 12, marginTop: -4 },
  answer: { flex: 1, minHeight: 44, borderWidth: 2, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  answerText: { fontSize: 14, fontWeight: "800" }
});
