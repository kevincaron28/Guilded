// The Stats tab's parts, in the order the website's leaderboard tabs show them.
export const TABS = ["overview", "dungeons", "players", "guilds", "more"] as const;
export const MORE = ["raids", "pvp", "duels", "race", "roles"] as const;
export type Tab = typeof TABS[number];
export type Section = Exclude<Tab, "more"> | typeof MORE[number];
/** The tab a section stands under. */
export const sectionTab = (section: Section): Tab => (MORE as readonly string[]).includes(section) ? "more" : section as Tab;
