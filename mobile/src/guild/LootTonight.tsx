import { Text, View } from "react-native";
import { GuildedClient } from "../api";
import { guildCacheKey } from "../cache";
import { formatWhen, type Lang } from "../i18n";
import { parseRaidLoot, type RaidLoot } from "../guildData";
import type { Session } from "../storage";
import { colors, useOnPull } from "../ui";
import { common } from "../ui/common";
import { useCachedResource } from "../useCachedResource";

// Loot part, top (December 2026): loot on raid night. The raid running now (or tonight's, or the one that just ended): what dropped
// and who got it, which guildmates had it on their wishlist, and my own wishlist with what dropped tonight. Nothing on a quiet night.

const words = {
  title: { en: "LOOT TONIGHT", fr: "BUTIN CE SOIR" },
  live: { en: "raid in progress", fr: "raid en cours" },
  ended: { en: "raid ended", fr: "raid terminé" },
  soon: { en: "starts {when}", fr: "commence {when}" },
  nothing: { en: "Nothing given yet. Drops show here as the loot master gives them.", fr: "Rien de donné pour l'instant. Les objets s'affichent ici à mesure que le maître du butin les donne." },
  wanted: { en: "on the wishlist of {names}", fr: "dans la liste de souhaits de {names}" },
  you: { en: "you", fr: "toi" },
  mine: { en: "MY WISHLIST", fr: "MA LISTE DE SOUHAITS" },
  dropped: { en: "dropped: {name}", fr: "tombé : {name}" },
  notYet: { en: "not seen tonight", fr: "pas vu ce soir" }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
const isLoot = (data: unknown): data is RaidLoot => typeof data === "object" && data !== null && Array.isArray((data as RaidLoot).given);

const SAMPLE: RaidLoot = { raid: { id: "sample", title: "Thursday raid", status: "ACTIVE", at: new Date().toISOString() },
  given: [{ item: "Ember Signet", to: "Aldric Stone", boss: "First boss", amount: 40, mine: false, wishlisted: ["Aldric Stone", "Mira Vale"] }],
  wishlist: [{ item: "Ember Signet", character: "Mira Vale", priority: 1, droppedTo: "Aldric Stone" }, { item: "Cinder Cloak", character: "Mira Vale", priority: 2, droppedTo: null }] };

export function LootTonight({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<RaidLoot>(session ? guildCacheKey(session.guildDiscordId, "raidloot") : "sample.raidloot", async () => {
    if (!session) return SAMPLE;
    const body = await new GuildedClient(session.apiOrigin, session.companionCredential).raidLoot(session.guildDiscordId);
    return body === null ? { raid: null, given: [], wishlist: [] } : parseRaidLoot(body);
  }, isLoot);
  useOnPull(feed.reload);
  const data = feed.data;
  if (!data?.raid) return null;
  const raid = data.raid;
  const state = raid.status === "ACTIVE" ? w("live", lang) : raid.status === "COMPLETED" ? w("ended", lang) : w("soon", lang).replace("{when}", formatWhen(raid.at, lang));
  return <View style={[common.hero, { borderColor: colors.gold }]}>
    <Text style={[common.label, { marginTop: 0 }]}>{w("title", lang)}</Text>
    <Text style={common.heroTitle}>{raid.title}</Text>
    <Text style={common.muted}>{state}</Text>
    {data.given.length === 0 ? <Text style={common.muted}>{w("nothing", lang)}</Text> : data.given.map((g, i) => <View key={`${g.item}-${i}`} style={common.row}>
      <View style={{ flex: 1 }}>
        <Text style={[common.body, g.mine ? { color: colors.gold, fontWeight: "700" } : null]}>{g.item}</Text>
        <Text style={common.muted}>{[g.mine ? w("you", lang) : g.to, g.boss].filter(Boolean).join(" · ")}</Text>
        {g.wishlisted.length ? <Text style={common.muted}>{w("wanted", lang).replace("{names}", g.wishlisted.join(", "))}</Text> : null}
      </View>
      {g.amount ? <Text style={common.muted}>{g.amount}</Text> : null}
    </View>)}
    {data.wishlist.length ? <>
      <Text style={common.label}>{w("mine", lang)}</Text>
      {data.wishlist.map((item) => <View key={`${item.character}-${item.item}`} style={common.row}>
        <Text style={[common.body, { flex: 1 }]}>{item.droppedTo ? "✓ " : ""}{item.item}</Text>
        <Text style={[common.muted, item.droppedTo ? { color: colors.green } : null]}>{item.droppedTo ? w("dropped", lang).replace("{name}", item.droppedTo) : w("notYet", lang)}</Text>
      </View>)}
    </> : null}
  </View>;
}
