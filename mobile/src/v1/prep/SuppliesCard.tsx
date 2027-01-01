import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../../api";
import { guildCacheKey } from "../../cache";
import { errorText } from "../../errors";
import type { Lang } from "../../i18n";
import { clearSession, type Session } from "../../storage";
import { Card, colors, useOnPull } from "../../ui";
import { common } from "../../ui/common";
import { useCachedResource } from "../../useCachedResource";
import { SAMPLE_SUPPLIES, goldText, nextOffer, parseSupplies, supplyFacts, supplyPeople, type Supplies, type SupplyRow } from "./supplies";

// Raid prep > "Raid supplies": the flasks and food the next raid still needs, with "I'll bring it" (the Supplies button on Discord and
// the addon's list, same offers). Shows nothing when no raid is planned, officers turned it off, or the bot is older.

const words = {
  title: { en: "RAID SUPPLIES", fr: "PROVISIONS DU RAID" },
  bring: { en: "I'll bring {n}", fr: "J'en apporte {n}" },
  undo: { en: "Take back", fr: "Retirer" },
  covered: { en: "Everything is covered.", fr: "Tout est couvert." },
  cost: { en: "Buying the rest: about {gold}.", fr: "Acheter le reste : environ {gold}." },
  sample: { en: "Sample guild: nothing was sent.", fr: "Guilde d'exemple : rien n'a été envoyé." },
  failed: { en: "That was not saved.", fr: "Ça n'a pas été enregistré." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];
type Answer = { list: Supplies | null };

export function SuppliesCard({ lang, session }: { lang: Lang; session: Session | null }) {
  const feed = useCachedResource<Answer>(session ? guildCacheKey(session.guildDiscordId, "raid-supplies") : "sample.raid-supplies", async () => {
    if (!session) return { list: parseSupplies(SAMPLE_SUPPLIES) };
    try {
      return { list: parseSupplies(await new GuildedClient(session.apiOrigin, session.companionCredential).v1(`/api/v1/me/raid-supplies?guild=${encodeURIComponent(session.guildDiscordId)}`, { fallback: w("failed", lang), missingIsNull: true })) };
    } catch (error) { if (error instanceof ApiError && error.status === 401) await clearSession(); throw error; }
  }, (data): data is Answer => typeof data === "object" && data !== null && "list" in data);
  useOnPull(feed.reload);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const list = feed.data?.list;
  if (!list) return null;
  const offer = async (row: SupplyRow, quantity: number) => {
    if (busy.current) return;
    if (!session) { setProblem(w("sample", lang)); return; }
    busy.current = true; setProblem(null);
    try {
      await new GuildedClient(session.apiOrigin, session.companionCredential).v1("/api/v1/me/raid-supplies", { method: "POST", body: { guildDiscordId: session.guildDiscordId, raidId: list.id, itemId: row.id, quantity }, fallback: w("failed", lang) });
      feed.reload();
    } catch (error) { setProblem(errorText(error, lang, w("failed", lang))); }
    finally { busy.current = false; }
  };
  const open = list.items.some((row) => row.left > 0);
  return <>
    <Text style={common.label}>{w("title", lang)}</Text>
    <Card>
      <Text style={common.heroTitle}>{list.title}</Text>
      {list.items.map((row) => {
        const people = supplyPeople(row, lang), next = nextOffer(row), share = next - row.mine;
        return <View key={row.id} style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8, gap: 4 }}>
          <Text style={[common.body, { fontWeight: "700", color: row.left ? colors.gold : colors.green }]}>{row.left ? "" : "✓ "}{row.name}</Text>
          <Text style={common.muted}>{supplyFacts(row, lang)}</Text>
          {people ? <Text style={common.muted}>{people}</Text> : null}
          <View style={{ flexDirection: "row", gap: 16 }}>
            {row.left ? <Pressable onPress={() => void offer(row, next)} accessibilityRole="button" accessibilityLabel={`${row.name}: ${w("bring", lang).replace("{n}", String(share))}`} style={common.textButton}>
              <Text style={common.textButtonLabel}>{w("bring", lang).replace("{n}", String(share))}</Text></Pressable> : null}
            {row.mine ? <Pressable onPress={() => void offer(row, 0)} accessibilityRole="button" accessibilityLabel={`${row.name}: ${w("undo", lang)}`} style={common.textButton}>
              <Text style={[common.textButtonLabel, { color: colors.muted }]}>{w("undo", lang)}</Text></Pressable> : null}
          </View>
        </View>;
      })}
      {!open ? <Text style={common.muted}>{w("covered", lang)}</Text> : list.cost ? <Text style={common.muted}>{w("cost", lang).replace("{gold}", goldText(list.cost))}</Text> : null}
      {problem ? <Text style={common.muted} accessibilityRole="alert">{problem}</Text> : null}
    </Card>
  </>;
}
