/**
 * The Today card on Guild > Raids (audit 3 Dec, docs/plans/AUDIT_2026-12-03_MOBILE.md): one glance at
 * tonight's raid and my answer, the next weekly reset, and guildmates calling for help right now.
 */
import type { HelpPin } from "./guildMap";
import type { MySignup } from "./signups";

export type MyAnswer = "in" | "waitlist" | "maybe" | "out" | "none";

export function myAnswer(signup: MySignup | undefined): MyAnswer {
  switch (signup?.status) {
    case "SIGNED_UP": return "in";
    case "WAITLISTED": return "waitlist";
    case "MAYBE": return "maybe";
    case "CANCELLED": return "out";
    default: return "none";
  }
}

/** "tonight" while the raid starts within the next 18 hours (or started under 4 hours ago), "later" otherwise. */
export function raidWhen(scheduledAt: string, now: number): "tonight" | "later" | "past" {
  const at = Date.parse(scheduledAt);
  if (!Number.isFinite(at)) return "later";
  if (at < now - 4 * 3_600_000) return "past";
  return at - now <= 18 * 3_600_000 ? "tonight" : "later";
}

/** Calls for help still open, newest first. */
export function openCalls(calls: HelpPin[]): HelpPin[] {
  return calls.filter((call) => call.active && !call.cleared).sort((a, b) => Date.parse(b.calledAt) - Date.parse(a.calledAt));
}
