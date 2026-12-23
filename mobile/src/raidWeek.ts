/**
 * The compact "Upcoming" list on Guild > Raids (page review 1, 22 Dec 2026, Kevin: "build all 6"): one line per raid with its day,
 * time, how many signed and my answer, and how many raids I can still answer. Tapping a line opens its full post. No React here.
 */
import type { RaidEvent } from "./api";
import { postFromRows } from "./raidPost";
import type { MySignup } from "./signups";
import { myAnswer, type MyAnswer } from "./today";

export interface WeekLine {
  id: string;
  title: string;
  at: string;
  core: string | null;
  /** Signed up (not maybe, waitlist or can't come), from the feed's rows; null when the feed sent no rows for this raid. */
  signed: number | null;
  answer: MyAnswer;
  /** False for raids the phone cannot answer (not made by the bot, or a personal sign-in): they never count as "not answered". */
  answerable: boolean;
}

export function weekLines(raids: readonly RaidEvent[], answers: Readonly<Record<string, MySignup>>, answerable: (id: string) => boolean): WeekLine[] {
  return raids
    .map((raid) => ({
      id: raid.id, title: raid.title, at: raid.at, core: raid.core,
      signed: raid.signups ? postFromRows(raid.signups).total : null,
      answer: myAnswer(answers[raid.id]),
      answerable: answerable(raid.id)
    }))
    .sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));
}

/** Raids I could answer and have not. */
export const notAnswered = (lines: readonly WeekLine[]): number => lines.filter((line) => line.answerable && line.answer === "none").length;
