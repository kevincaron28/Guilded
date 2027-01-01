import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { getJsonBounded } from "../api";
import { firstRows, FIRST_ROWS, isFollowed, isMyGuild } from "../boardView";
import { cacheKey } from "../cache";
import { classLabel, type Lang } from "../i18n";
import { parseLevels, type LevelBoard } from "../players";
import { classColor } from "../publicApi";
import type { PickedCharacter } from "../PublicBoards";
import { Card, ClassIcon, EmptyState, Glyph, LastUpdated, RetryCard, Row, Screen, colors } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";
import { useFavourites } from "../useFavourites";
import { boardStyles } from "./Rankings";

// Stats > More > Race to 60 (/leaderboards/levels.json): who is at the highest level. It sat under Find a player before 31 December 2026.

const words = {
  race: { en: "RACE TO 60", fr: "COURSE AU NIVEAU 60" },
  at60: { en: "{n} AT LEVEL 60", fr: "{n} AU NIVEAU 60" },
  failed: { en: "The race to 60 is unavailable right now.", fr: "La course au niveau 60 est indisponible pour le moment." },
  none: { en: "No character reported yet.", fr: "Aucun personnage pour l'instant." },
  showAll: { en: "Show the first {n}", fr: "Afficher les {n} premiers" }, followed: { en: "followed", fr: "suivi" }, myGuild: { en: "your guild", fr: "ta guilde" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
const isLevels = (data: unknown): data is LevelBoard => typeof data === "object" && data !== null && Array.isArray((data as LevelBoard).characters);

export function RaceBoard({ origin, lang, myGuild, onPick }: { origin: string; lang: Lang; myGuild: string | null; onPick: (picked: PickedCharacter) => void }) {
  const [all, setAll] = useState(false);
  const followed = useFavourites().list;
  const feed = useCachedResource<LevelBoard>(cacheKey("levels", origin), async () => parseLevels(await getJsonBounded(`${origin}/leaderboards/levels.json`)), isLevels);
  const rows = (feed.data?.characters ?? []).slice(0, 100);
  return <Screen onRefresh={feed.reload}>
    {!feed.data && feed.failed ? <RetryCard lang={lang} message={w("failed", lang)} onRetry={feed.retry} /> : !feed.data ? <ActivityIndicator color={colors.gold} /> : <Card style={boardStyles.board}>
      <Text style={boardStyles.label}>{`${w("race", lang)} · ${w("at60", lang).replace("{n}", String(feed.data.at60))}`}</Text>
      {!rows.length ? <EmptyState art="season" message={w("none", lang)} /> : firstRows(rows, all).map((c) => { const star = isFollowed(c.name, followed), mine = isMyGuild(c.guild, myGuild);
        return <View key={c.name} style={star || mine ? boardStyles.mine : null}><Row leading={<ClassIcon className={c.className} size={22} />} name={star ? `★ ${c.name}` : c.name} nameColor={classColor(c.className)}
          sub={[classLabel(c.className, lang), c.guild, mine ? w("myGuild", lang) : null, star ? w("followed", lang) : null].filter(Boolean).join(" · ")} score={c.level}
          trailing={<Glyph name="next" />} onPress={() => onPick({ name: c.name, className: c.className, level: c.level })} /></View>; })}
      {!all && rows.length > FIRST_ROWS ? <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>{w("showAll", lang).replace("{n}", String(rows.length))}</Text></Pressable> : null}
    </Card>}
    <LastUpdated lang={lang} savedAt={feed.savedAt} stale={feed.stale && feed.failed} />
  </Screen>;
}
