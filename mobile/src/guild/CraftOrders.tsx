import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import { parseCraftOrders, sampleOrders, withoutOrder, type CraftOrder } from "../craftOrders";
import { professionLabel, requestAge } from "../crafting";
import { errorText } from "../errors";
import type { Lang } from "../i18n";
import { clearSession, type Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";

// Guild > Crafting, "Orders I can make" (phone page review 5, 22 Dec 2026): guildmates' open requests for recipes one of my characters
// knows, each with a Claim button. Hidden when there are none, or when the server is older and does not offer it.

const words = {
  title: { en: "ORDERS I CAN MAKE ({n})", fr: "COMMANDES QUE JE PEUX FAIRE ({n})" },
  claim: { en: "Claim", fr: "Prendre" },
  forWho: { en: "for {name}", fr: "pour {name}" },
  byChar: { en: "{name} knows it", fr: "{name} la connaît" },
  mats: { en: "they bring the materials", fr: "on fournit les matériaux" },
  claimed: { en: "Claimed for {name}. The requester was told.", fr: "Prise pour {name}. Le demandeur a été prévenu." },
  sample: { en: "Sample guild: nothing was claimed.", fr: "Guilde d'exemple : rien n'a été pris." },
  failed: { en: "That order was not claimed.", fr: "Cette commande n'a pas été prise." }
} as const;
const w = (key: keyof typeof words, lang: Lang) => words[key][lang];

export function CraftOrders({ lang, session, reloadKey, onClaimed }: { lang: Lang; session: Session | null; reloadKey: number; onClaimed?: () => void }) {
  const [orders, setOrders] = useState<CraftOrder[] | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const busy = useRef(false);
  const latest = useRef(0);
  useEffect(() => {
    const request = ++latest.current;
    if (!session) { setOrders(sampleOrders); return; }
    new GuildedClient(session.apiOrigin, session.companionCredential).craftOrders(session.guildDiscordId)
      .then((body) => { if (request === latest.current) setOrders(body === null ? null : parseCraftOrders(body)); })
      .catch(async (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) await clearSession();
        // A failed read keeps whatever was shown; this section is extra, so it never shows its own load error.
      });
  }, [session, reloadKey]);

  const claim = async (order: CraftOrder) => {
    if (busy.current) return;
    busy.current = true; setNotice(null);
    try {
      if (!session) { setNotice({ text: w("sample", lang), ok: true }); return; }
      const answer = await new GuildedClient(session.apiOrigin, session.companionCredential).claimCraftOrder(session.guildDiscordId, order.id);
      setOrders((now) => now ? withoutOrder(now, order.id) : now);
      setNotice({ text: w("claimed", lang).replace("{name}", answer.character ?? order.character), ok: true });
      onClaimed?.();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) await clearSession();
      // Someone else took it or it was cancelled: drop it and say why.
      if (e instanceof ApiError && (e.status === 404 || e.status === 409)) setOrders((now) => now ? withoutOrder(now, order.id) : now);
      setNotice({ text: errorText(e, lang, w("failed", lang)), ok: false });
    } finally { busy.current = false; }
  };

  if (!orders || (orders.length === 0 && !notice)) return null;
  const now = Date.now();
  return <View>
    <Text style={common.label}>{w("title", lang).replace("{n}", String(orders.length))}</Text>
    {notice ? <Text accessibilityRole="alert" style={notice.ok ? [common.body, { color: colors.green }] : common.error}>{notice.text}</Text> : null}
    {orders.map((order) => {
      const title = `${order.quantity > 1 ? `${order.quantity} × ` : ""}${order.item}`;
      const meta = [w("forWho", lang).replace("{name}", order.requester), w("byChar", lang).replace("{name}", order.character),
        order.profession ? professionLabel(order.profession, lang) : "", order.materials ? w("mats", lang) : "", requestAge(order.createdAt, now, lang)].filter(Boolean).join(" · ");
      return <View key={order.id} style={common.row}>
        <View style={{ flex: 1 }}>
          <Text style={common.body}>{title}</Text>
          <Text style={common.muted}>{meta}</Text>
          {order.note ? <Text style={common.muted} numberOfLines={2}>“{order.note}”</Text> : null}
        </View>
        <Pressable onPress={() => void claim(order)} accessibilityRole="button" accessibilityLabel={`${w("claim", lang)}, ${title}`} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={common.textButtonLabel}>{w("claim", lang)}</Text>
        </Pressable>
      </View>;
    })}
  </View>;
}
