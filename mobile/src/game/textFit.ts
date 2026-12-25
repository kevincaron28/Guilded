// How big a title can be on this phone, and where a long name breaks.

/** Phones under this many points tall get the smaller pictures and buttons, so a page's big button is on its first screen (a 1080 x 1920 phone is 731 tall, less its bars). */
export const SHORT_PHONE = 760;
/** The biggest size up to `base` at which these capitals fit in this many points (the title face is about 0.7 of its size wide, an M or W more). */
export const fitSize = (text: string, base: number, room: number): number => Math.min(base, Math.floor(room / (0.7 * (Math.max(1, text.length) + 0.5 * (text.match(/[MW]/g)?.length ?? 0)))));
/** The same for words in upper and lower case, never under 11. */
export const fitWords = (text: string, base: number, room: number): number => Math.max(11, Math.min(base, Math.floor(room / (0.6 * Math.max(1, text.length)))));
/** A long name on two lines, cut at the space nearest its middle; a short one as it is. */
export function twoLines(name: string, max: number): string[] {
  if (name.length <= max) return [name];
  const spaces = [...name].flatMap((ch, i) => (ch === " " ? [i] : []));
  if (!spaces.length) return [name];
  const cut = spaces.reduce((best, i) => (Math.abs(i - name.length / 2) < Math.abs(best - name.length / 2) ? i : best));
  return [name.slice(0, cut), name.slice(cut + 1)];
}
