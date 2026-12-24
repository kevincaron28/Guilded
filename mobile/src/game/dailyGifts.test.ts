import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import { newAccount, parseAccount } from "../campaign/account";
import { EARNED_TITLES, FRAMES, LOOKS } from "./cosmetics";
import { SIGN_IN_STREAK, claimDaily, eventGift, giftsOpen, nextMilestone, nextSignIn, parseSignIn, streakNow } from "./dailyGifts";
import { EVENTS, countFestivals, festivalState } from "./events";
import { CALENDAR_EMBERS } from "./returnCalendar";

const PULL = EVENTS.find((e) => e.id === "great-pull-2027")!;
const day = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe("the sign-in streak", () => {
  it("counts days in a row and keeps the best", () => {
    let s = nextSignIn(undefined, "2027-03-01");
    for (let i = 1; i < 5; i++) s = nextSignIn(s, day("2027-03-01", i));
    expect(s).toMatchObject({ streak: 5, best: 5, last: "2027-03-05" });
    expect(nextSignIn(s, "2027-03-05")).toBe(s);
  });
  it("forgives one missed day a week, not two", () => {
    let s = nextSignIn(nextSignIn(undefined, "2027-03-01"), "2027-03-03");
    expect(s).toMatchObject({ streak: 2, rest: "2027-03-03" });
    expect(nextSignIn(s, "2027-03-05").streak).toBe(1);
    for (let i = 4; i <= 9; i++) s = nextSignIn(s, `2027-03-0${i}`);
    expect(nextSignIn(s, "2027-03-11")).toMatchObject({ streak: 9, rest: "2027-03-11" });
    expect(nextSignIn(s, "2027-03-12")).toMatchObject({ streak: 1, best: 8, paid: [] });
  });
  it("says where the streak stands before today's claim", () => {
    const s = { last: "2027-03-05", streak: 5, best: 5, paid: [3] };
    expect(streakNow(undefined, "2027-03-05")).toBe(0);
    expect(streakNow(s, "2027-03-05")).toBe(5);
    expect(streakNow(s, "2027-03-06")).toBe(5);
    expect(streakNow(s, "2027-03-07")).toBe(5);
    expect(streakNow(s, "2027-03-08")).toBe(0);
    expect(nextMilestone(5)?.days).toBe(7);
    expect(nextMilestone(100)).toBeNull();
  });
});

describe("claiming a day", () => {
  it("pays the calendar and each milestone once, and nothing twice on one day", () => {
    let a = newAccount(), embers = 0;
    for (let i = 0; i < 100; i++) {
      const today = day("2027-05-10", i), out = claimDaily(a, today);
      expect(out.given?.streak).toBe(i + 1);
      embers += CALENDAR_EMBERS[i % 7]! + out.given!.milestones.reduce((n, m) => n + (m.gift.k === "embers" ? m.gift.n : 0), 0);
      a = out.account;
      expect(a.embers).toBe(embers);
      expect(claimDaily(a, today)).toEqual({ account: a, given: null });
      expect(giftsOpen(a, today)).toBe(false);
    }
    expect(a.signIn?.paid).toEqual(SIGN_IN_STREAK.map((m) => m.days));
    expect(a.cosmetics).toMatchObject({ titles: ["early_bird", "old_faithful"], frames: ["hearth", "centennial"], looks: ["moonlit"] });
  });
  it("leaves the account it was given alone", () => {
    const a = { ...newAccount(), cosmetics: { titles: ["day_one"], frames: [], looks: [] }, signIn: { last: "2027-05-09", streak: 6, best: 6, paid: [3] } };
    const copy = JSON.parse(JSON.stringify(a));
    expect(claimDaily(a, "2027-05-10").account.cosmetics?.titles).toEqual(["day_one", "early_bird"]);
    expect(a).toEqual(copy);
  });
  it("a tester who already claimed days on the old calendar goes on from there", () => {
    const { account, given } = claimDaily({ ...newAccount(), calendar: { claimed: 3, last: "2027-05-09" } }, "2027-05-10");
    expect(given).toMatchObject({ calendar: CALENDAR_EMBERS[3], streak: 1 });
    expect(account.calendar?.claimed).toBe(4);
  });
});

describe("the launch gifts", () => {
  const start = PULL.start;
  afterEach(() => { PULL.start = start; });
  it("give one a day while The Great Pull runs, days apart or not, then stop", () => {
    let a = newAccount();
    const got: string[] = [];
    for (let i = 0; i < PULL.days; i += 2) { const out = claimDaily(a, day(PULL.start, i)); a = out.account; if (out.given?.event) got.push(out.given.event.gift.k); }
    expect(got).toEqual(PULL.gifts!.map((g) => g.k));
    expect(festivalState(a, PULL).gifts?.n).toBe(7);
    expect(eventGift(a, day(PULL.start, 17))).toMatchObject({ index: 7, open: false });
    expect(eventGift(a, day(PULL.start, PULL.days))).toBeNull();
    expect(eventGift(newAccount(), day(PULL.start, -1))).toBeNull();
  });
  it("move with the launch day", () => {
    PULL.start = "2026-12-28";
    expect(claimDaily(newAccount(), "2026-12-28").given?.event?.index).toBe(0);
    expect(eventGift(newAccount(), "2026-12-27")).toBeNull();
  });
  it("are kept when a fight counts toward the event, and through a save", () => {
    const { account: a } = claimDaily(newAccount(), PULL.start);
    countFestivals(a, { kills: 40 }, PULL.start);
    expect(festivalState(a, PULL)).toMatchObject({ gifts: { n: 1, last: PULL.start }, n: { kills: 40 } });
    const back = parseAccount(JSON.stringify(a));
    expect(back.signIn).toEqual(a.signIn);
    expect(festivalState(back, PULL).gifts).toEqual({ n: 1, last: PULL.start });
  });
});

it("every gift names something the game has", () => {
  for (const g of [...SIGN_IN_STREAK.map((m) => m.gift), ...EVENTS.flatMap((e) => e.gifts ?? [])]) {
    if (g.k === "embers") expect(g.n).toBeGreaterThan(0);
    else expect((g.k === "title" ? EARNED_TITLES : g.k === "frame" ? FRAMES : LOOKS).some((x) => x.id === g.id)).toBe(true);
  }
});
it("reads a broken save as none", () => {
  expect(parseSignIn(null)).toBeNull();
  expect(parseSignIn({ last: "yesterday", streak: 3 })).toBeNull();
  expect(parseSignIn({ last: "2027-01-01", streak: -2 })).toBeNull();
  expect(parseSignIn({ last: "2027-01-01", streak: 4, paid: [3, 99, "x"] })).toEqual({ last: "2027-01-01", streak: 4, best: 4, paid: [3] });
});
