/** A release date as people read it: "December 23, 2026" and "23 décembre 2026". Empty when it is not a real day.
 * @param {unknown} day "2026-12-23"
 * @param {"en" | "fr"} lang */
export function releaseDay(day, lang) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/** One version visitors can trust. CurseForge file ids stay with CF1.
 * When the two published versions still differ, say so instead of printing both numbers.
 * @param {{ github?: string, curseforge?: string, publishedAt?: string }} release
 */
export function releaseLine(release) {
  const version = typeof release.github === "string" ? release.github : "";
  const date = releaseDay(release.publishedAt, "en") ? release.publishedAt : "";
  const curseforge = typeof release.curseforge === "string" ? release.curseforge : "";
  return { version, date, lag: version !== "" && curseforge !== "" && curseforge !== version };
}
