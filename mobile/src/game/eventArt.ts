// Every event's own painted picture, by event id (game/events.ts, winterEvent.ts, springEvents.ts).
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const EVENT_ART = {
  "great-pull-2027": require("../../assets/play/banners/event-great-pull-2027.jpg") as number,
  "horde-weeks-2027": require("../../assets/play/banners/event-horde-weeks-2027.jpg") as number,
  "ember-night-2027": require("../../assets/play/banners/event-ember-night-2027.jpg") as number,
  "frostfall-2027": require("../../assets/play/banners/event-frostfall-2027.jpg") as number,
  "frostcrypt-2027": require("../../assets/play/banners/event-frostcrypt-2027.jpg") as number,
  "tidebreak-2027": require("../../assets/play/banners/event-tidebreak-2027.jpg") as number,
  "keycup-2027": require("../../assets/play/banners/event-keycup-2027.jpg") as number
};
/** The pictures of the seasons (game/season.ts), by the zone each one is set in. */
export const SEASON_ART: Record<string, number | undefined> = {
  frosthollow: require("../../assets/play/banners/season-frost.jpg"),
  cinderdeep: require("../../assets/play/banners/season-embers.jpg")
};
/* eslint-enable @typescript-eslint/no-require-imports */
export type EventArtId = keyof typeof EVENT_ART;
/** An event's picture; one without its own yet borrows Horde Weeks'. */
export const eventArt = (id: string): number => EVENT_ART[id as EventArtId] ?? EVENT_ART["horde-weeks-2027"];
