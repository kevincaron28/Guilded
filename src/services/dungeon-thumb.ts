import { paintedKey } from "./dungeon-card.js";

// The painted dungeon pictures on the website: site/dungeon-art/<key>.jpg is published by the site build (scripts/dungeon-thumbs.mjs)
// as /images/dungeons/<key>-480.webp (480 x 252) and <key>-1200.webp (1200 x 630). `paintedKey` maps an English or French
// dungeon name to <key>; a dungeon without a painting gets a quiet placeholder of the same size, so rows never shift.

/** The picture key of a dungeon name (or of the first of several names that has one), or null. */
export const dungeonArtKey = (...names: (string | null | undefined)[]): string | null => {
  for (const name of names) { const key = name ? paintedKey(name) : undefined; if (key) return key; }
  return null;
};

/** A 64 x 34 rounded thumbnail for table rows and strips. Decorative (empty alt), lazy, sized, so nothing moves while it loads. */
export const dungeonThumb = (...names: (string | null | undefined)[]): string => {
  const key = dungeonArtKey(...names);
  return key
    ? `<img class="dthumb" src="/images/dungeons/${key}-480.webp" alt="" width="64" height="34" loading="lazy" decoding="async">`
    : `<span class="dthumb ph" aria-hidden="true"></span>`;
};

/** The slim header of one dungeon's page (BOARD_CSS): its painting quiet behind the way back, its name and a line of facts. */
export const dungeonHeader = (eyebrow: string, title: string, facts: string[], ...names: (string | null | undefined)[]): string => {
  const key = dungeonArtKey(...names);
  const text = `<p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${facts.length ? `<p class="facts">${facts.join(" · ")}</p>` : ""}`;
  if (!key) return `<header class="board-head">${text}</header>`;
  return `<header class="board-head"><img class="bh-art" src="/images/dungeons/${key}-480.webp" srcset="/images/dungeons/${key}-480.webp 480w, /images/dungeons/${key}-1200.webp 1200w" sizes="(max-width:1100px) 100vw, 1100px" alt="" width="1200" height="630" loading="eager" fetchpriority="high"><span class="bh-shade"></span>${text}</header>`;
};

/** Left-border class colour for rank rows: `.rk-c-<class>` (class names are the site's `c-<class>` slugs). */
export const classBorder = (slug: string | null | undefined): string => slug ? ` rk-c-${slug}` : "";
