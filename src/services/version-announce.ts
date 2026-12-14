import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
export const CURRENT_VERSION = pkg.version;

// The website has no changelog page of its own: the release notes live on the releases page the website menu links to.
export const releaseNotesUrl = (version: string) => `https://github.com/kevincaron28/Guilded/releases/tag/v${version}`;
export const NOTICE = {
  en: (v: string) => `🔔 Guilded **${v}** is live. What's new: <${releaseNotesUrl(v)}>.`,
  fr: (v: string) => `🔔 Guilded **${v}** est en ligne. Nouveautés : <${releaseNotesUrl(v)}>.`
};
// The post itself (announcements channel, highlights, off switch) is in release-feed.ts.
