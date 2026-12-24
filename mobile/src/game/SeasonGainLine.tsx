// A run's season points line with the season's painted mark ("Season of Frost: +40 points"), for inside a Text.
import type { Lang } from "../i18n";
import { Glyph } from "../play/Glyph";
import { gameDay } from "./unlocks";
import { currentSeason, SEASON_OF_EMBERS, SEASON_OF_FROST } from "./season";
import { sw } from "./seasonWords";

export function SeasonGainLine({ lang, n }: { lang: Lang; n: number }) {
  const def = currentSeason(gameDay())?.def ?? SEASON_OF_FROST;
  return <><Glyph k={def.id === SEASON_OF_EMBERS.id ? "season_embers" : "season_frost"} size={15} /> {sw(lang, "gainSeason", { name: def.name[lang], n })}</>;
}
