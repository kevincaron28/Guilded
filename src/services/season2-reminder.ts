import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { currentEdition } from "./edition-context.js";
import { PLANNED_SEASONS, SEASON2_DATE } from "./dungeon-season2.js";
import { zonedTime } from "./raid-time.js";

// Owner reminder (owner decision, 16 November 2026): everything seasonal changes season together at the official Season 2 start, and that
// only happens once the owner has scheduled it (`/guilded-season season2-review`, then `season2-activate`). From 7 days before the planned
// date (and on and after it, as an overdue notice) the bot warns in the log and sends the bot owner ONE direct message a day until a
// season after the current one is scheduled. Never a message to a member or a guild channel.

export const REMINDER_DAYS = 7;
export const REMINDER_PREFIX = "📅 Season 2 reminder";

/** A planned start as an instant. */
const plannedStart = (p: { date: string; hour: number; timeZone: string }): Date => {
  const [year, month, day] = p.date.split("-").map(Number) as [number, number, number];
  return zonedTime(year, month, day, p.hour, 0, p.timeZone);
};
/** The planned start of Season 2 as an instant (9 December 2026, 15:00 Pacific). */
export const plannedSeason2Start = (): Date => plannedStart(SEASON2_DATE);
/** Every planned season start (Season 2 on 9 December 2026, Season 3 on 27 January 2027), in order. */
export const plannedSeasonStarts = (): { number: number; at: Date }[] => PLANNED_SEASONS.map(p => ({ number: p.number, at: plannedStart(p) }));

/** Pure: should the reminder be sent now? Only while no later season is scheduled or running, from 7 days before the planned start on. */
export function reminderDue(now: Date, planned: Date, scheduled: boolean, alreadyStarted: boolean): boolean {
  if (scheduled || alreadyStarted) return false;
  return planned.getTime() - now.getTime() <= REMINDER_DAYS * 86_400_000;
}

export function reminderText(now: Date, planned: Date, number = 2): string {
  const name = `Season ${number}`;
  const days = Math.ceil((planned.getTime() - now.getTime()) / 86_400_000);
  const when = `<t:${Math.floor(planned.getTime() / 1000)}:F>`;
  const state = planned <= now ? `The planned start (${when}) has passed.` : days <= 0 ? `${name} is planned for today (${when}).` : `${name} is planned in ${days} day${days === 1 ? "" : "s"} (${when}).`;
  const date = planned.toISOString().slice(0, 10);
  const run = number === 2 ? "Run `/guilded-season season2-review`, then `/guilded-season season2-activate`."
    : `Run \`/guilded-season season2-review\`, then \`/guilded-season season2-activate date:${date}\` (it computes ${name}'s targets from the running season's times).`;
  return `${REMINDER_PREFIX.replace("Season 2", name)}\n${state} It is not scheduled yet, so duels, battlegrounds, Clash, raid attendance and dungeons will not change season together. ${run} This reminder repeats once a day until it is scheduled.`;
}

let lastDay = "", loggedDay = "";
export const resetSeason2ReminderDay = () => { lastDay = ""; loggedDay = ""; };

/**
 * One tick (the rotation tick calls it every few minutes; it sends at most once a day). `ownerId` is how the bot finds its owner.
 * Returns true when a message was sent. Never throws: a failed DM is tried again on the next tick.
 */
export async function remindSeason2(client: Client | null, db: Pick<PrismaClient, "officialSeason">, ownerId: (client: Client) => Promise<string | null>, now = new Date(),
  log: (message: string) => void = message => console.warn(message)): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  if (lastDay === day) return false;
  try {
    // The planned seasons within the reminder window (or overdue); none: nothing to read.
    const due = plannedSeasonStarts().filter(p => p.at.getTime() - now.getTime() <= REMINDER_DAYS * 86_400_000);
    if (!due.length) return false;
    const edition = currentEdition();
    const [next, latest] = await Promise.all([
      db.officialSeason.findFirst({ where: { gameEdition: edition, startsAt: { gt: now } }, select: { number: true } }),
      db.officialSeason.findFirst({ where: { gameEdition: edition, startsAt: { lte: now } }, orderBy: { number: "desc" }, select: { number: true } })
    ]);
    // The first planned season that has not started yet (Season 1 is always running or over).
    const target = due.find(p => p.number > (latest?.number ?? 1));
    if (!target || !reminderDue(now, target.at, Boolean(next), false)) { lastDay = day; return false; }
    const planned = target.at;
    if (loggedDay !== day) log(`Season ${target.number} is planned for ${planned.toISOString()} and is not scheduled: run /guilded-season season2-review then season2-activate.`);
    loggedDay = day;
    if (!client) { lastDay = day; return false; }
    const id = await ownerId(client);
    if (!id) return false;
    const user = await client.users.fetch(id);
    const dm = await user.createDM();
    // A restart the same day must not send it twice: look for the bot's own reminder from today.
    const startOfDay = Date.parse(`${day}T00:00:00Z`);
    const recent = await dm.messages.fetch({ limit: 15 }).catch(() => null);
    if (recent?.some(message => message.author.id === client.user?.id && message.createdTimestamp >= startOfDay && /^📅 Season \d+ reminder/.test(message.content))) { lastDay = day; return false; }
    await dm.send({ content: reminderText(now, planned, target.number), allowedMentions: { parse: [] } });
    lastDay = day;
    return true;
  } catch (error) {
    // A closed DM (or any failure) is not retried every tick all day: one try and one log line per day.
    lastDay = day;
    console.error("Season 2 reminder failed", error);
    return false;
  }
}
