// Friends: my name and friend code, add by code, requests, friends sorted by who can play now (in a party with a free seat,
// online, in a fight, then offline by last seen, as Discord's friends list does), people I played with, and blocks.
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { styles as cs } from "../campaign/CampaignPage";
import { stageById } from "../campaign/content";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import type { CoopLink, Friend } from "../coop/relay";
import { useLink } from "./shared";
import { QrCode } from "./QrCode";
import { friendLinkUrl } from "./friendLink";
import { ago, ow, type OnlineWord } from "./words";

const RANK = { lobby: 0, on: 1, run: 2, off: 3 } as const;
export function sortFriends(list: Friend[]): Friend[] {
  return [...list].sort((a, b) => {
    const ra = a.st === "lobby" && !a.room ? 1 : RANK[a.st ?? "off"], rb = b.st === "lobby" && !b.room ? 1 : RANK[b.st ?? "off"];
    return ra - rb || (b.at ?? 0) - (a.at ?? 0) || a.name.localeCompare(b.name);
  });
}

export function fightName(lang: Lang, id: string | undefined): string {
  return (id && stageById(id)?.stage.name[lang]) || "?";
}

export function statusLine(lang: Lang, f: Friend): string {
  if (f.st === "lobby") return ow(lang, "inLobby", { fight: fightName(lang, f.fight), n: f.seats ?? 1 });
  if (f.st === "run") return ow(lang, "inRun", { fight: fightName(lang, f.fight) });
  if (f.st === "on") return ow(lang, "online");
  return f.at ? ow(lang, "seen", { when: ago(lang, f.at) }) : ow(lang, "offline");
}
const dot = (f: Friend) => (f.st === "lobby" || f.st === "on" ? "#5fd45f" : f.st === "run" ? "#e0a040" : "#5b5068");

export function FriendsPage({ lang, onExit, onJoin, initialCode }: { lang: Lang; onExit: () => void; onJoin: (room: string) => void; initialCode?: string }) {
  const link = useLink();
  const [code, setCode] = useState(initialCode ?? "");
  const [qr, setQr] = useState(false);
  const me = link.me;
  const friends = sortFriends(link.friends.filter((f) => f.state === "friend"));
  const incoming = link.friends.filter((f) => f.state === "in");
  const outgoing = link.friends.filter((f) => f.state === "out");
  const played = link.friends.filter((f) => f.state === "played");
  const blocked = link.friends.filter((f) => f.state === "blocked");
  const inLobby = link.room?.phase === "lobby";
  const add = () => { if (code.trim().length >= 6) { link.addFriend(code); setCode(""); } };
  return <ScrollView contentContainerStyle={cs.page} keyboardShouldPersistTaps="handled">
    <PageBanner source={PAGE_BANNER.friends}>
      <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={[cs.back, { marginBottom: 0 }]}>‹ Trash Pull</Text></Pressable>
      <Text style={[cs.title, { textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } }]}>{ow(lang, "friends")}</Text>
    </PageBanner>
    {!me ? <NotOnline lang={lang} link={link} /> : <>
      <View style={st.meBox}>
        <View style={{ flex: 1 }}>
          <Text style={cs.small}>{ow(lang, "you").toUpperCase()}</Text>
          <Text style={st.meName}>{me.name}<Text style={st.tag}> #{me.tag}</Text></Text>
          <Text style={[cs.small, { marginTop: 6 }]}>{ow(lang, "yourCode").toUpperCase()}</Text>
          <Text style={st.code} selectable>{me.code}</Text>
        </View>
        <View style={{ gap: 8 }}>
          <Pressable onPress={() => void Share.share({ message: ow(lang, "shareText", { code: me.code, link: friendLinkUrl(me.code) }) }).catch(() => {})} style={st.small} accessibilityRole="button">
            <Text style={cs.ghostText}>{ow(lang, "shareCode")}</Text>
          </Pressable>
          <Pressable onPress={() => setQr(!qr)} style={st.small} accessibilityRole="button" accessibilityState={{ expanded: qr }}>
            <Text style={cs.ghostText}>{ow(lang, "showQr")}</Text>
          </Pressable>
        </View>
      </View>
      {qr ? <View style={{ alignItems: "center", marginTop: 12, gap: 8 }}>
        <QrCode text={friendLinkUrl(me.code)} size={200} label={ow(lang, "qrLabel")} />
        <Text style={[cs.muted, { textAlign: "center" }]}>{ow(lang, "qrHint")}</Text>
      </View> : null}
      <Text style={cs.section}>{ow(lang, "addTitle").toUpperCase()}</Text>
      <View style={st.row}>
        <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6))} placeholder={ow(lang, "addHint")} placeholderTextColor="#6d6380"
          autoCapitalize="characters" autoCorrect={false} style={st.input} maxLength={6} onSubmitEditing={add} />
        <Pressable onPress={add} disabled={code.length < 6} style={[cs.ghostBtn, st.btn, code.length < 6 && { opacity: 0.4 }]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "add")}</Text></Pressable>
      </View>
      {initialCode && code === initialCode ? <Text style={[cs.muted, { marginTop: 4 }]}>{ow(lang, "linkCode")}</Text> : null}
      <HubError lang={lang} link={link} />
      {incoming.length ? <>
        <Text style={cs.section}>{ow(lang, "requests").toUpperCase()} · {incoming.length}</Text>
        {incoming.map((f) => <Row key={f.id} f={f} sub={null}>
          <Pressable onPress={() => link.accept(f.id)} style={[cs.startBtn, st.rowBtn]} accessibilityRole="button"><Text style={[cs.startText, st.rowText]}>{ow(lang, "accept")}</Text></Pressable>
          <Pressable onPress={() => link.unfriend(f.id)} style={[cs.ghostBtn, st.rowBtn]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "decline")}</Text></Pressable>
        </Row>)}
      </> : null}
      <Text style={cs.section}>{ow(lang, "list").toUpperCase()} · {friends.filter((f) => f.st && f.st !== "off").length}/{friends.length}</Text>
      {!friends.length ? <Text style={cs.muted}>{ow(lang, "none")}</Text> : friends.map((f, i) => <Animated.View key={f.id} entering={FadeInDown.delay(Math.min(i, 8) * 40)}>
        <Row f={f} sub={statusLine(lang, f)}>
          {f.st === "lobby" && f.room && !link.room ? <Pressable onPress={() => onJoin(f.room!)} style={[cs.startBtn, st.rowBtn]} accessibilityRole="button"><Text style={[cs.startText, st.rowText]}>{ow(lang, "joinParty")}</Text></Pressable> : null}
          {inLobby && (f.st === "on" || f.st === "lobby") ? <InviteBtn lang={lang} link={link} id={f.id} /> : null}
          <Confirm lang={lang} label={ow(lang, "remove")} onYes={() => link.unfriend(f.id)} />
        </Row>
      </Animated.View>)}
      {outgoing.length ? <>
        <Text style={cs.section}>{ow(lang, "pending").toUpperCase()}</Text>
        {outgoing.map((f) => <Row key={f.id} f={f} sub={null}>
          <Pressable onPress={() => link.unfriend(f.id)} style={[cs.ghostBtn, st.rowBtn]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "cancel")}</Text></Pressable>
        </Row>)}
      </> : null}
      {played.length ? <>
        <Text style={cs.section}>{ow(lang, "played").toUpperCase()}</Text>
        {played.map((f) => <Row key={f.id} f={f} sub={null}>
          <Pressable onPress={() => link.ask(f.id)} style={[cs.ghostBtn, st.rowBtn]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "add")}</Text></Pressable>
          <Confirm lang={lang} label={ow(lang, "block")} onYes={() => link.block(f.id)} />
        </Row>)}
      </> : null}
      {blocked.length ? <>
        <Text style={cs.section}>{ow(lang, "blocked").toUpperCase()}</Text>
        {blocked.map((f) => <Row key={f.id} f={f} sub={null}>
          <Pressable onPress={() => link.unblock(f.id)} style={[cs.ghostBtn, st.rowBtn]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "unblock")}</Text></Pressable>
        </Row>)}
      </> : null}
    </>}
  </ScrollView>;
}

/** Before the server answers: a spinner for a few seconds, then what is wrong and a button (the link keeps trying by itself). */
function NotOnline({ lang, link }: { lang: Lang; link: CoopLink }) {
  const [tries, setTries] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(t); }, [tries]);
  return <View style={st.wait}>
    {slow ? null : <ActivityIndicator color={colors.gold} />}
    <Text style={[cs.muted, { textAlign: "center" }]}>{ow(lang, slow ? "noServer" : "notOnline")}</Text>
    {slow ? <Pressable onPress={() => { setSlow(false); setTries((n) => n + 1); link.wake(); }} style={[cs.ghostBtn, { alignSelf: "stretch" }]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "tryAgain")}</Text></Pressable> : null}
  </View>;
}

function Row({ f, sub, children }: { f: Friend; sub: string | null; children: React.ReactNode }) {
  return <View style={st.friend}>
    <View style={[st.dot, { backgroundColor: dot(f) }]} />
    <View style={{ flex: 1 }}>
      <Text style={st.name} numberOfLines={1}>{f.name}<Text style={st.tag}> #{f.tag}</Text></Text>
      {sub ? <Text style={cs.small} numberOfLines={1}>{sub}</Text> : null}
    </View>
    {children}
  </View>;
}

export function InviteBtn({ lang, link, id }: { lang: Lang; link: CoopLink; id: string }) {
  const [sent, setSent] = useState(false);
  return <Pressable onPress={() => { link.inviteFriend(id); setSent(true); setTimeout(() => setSent(false), 10_000); }} disabled={sent}
    style={[cs.ghostBtn, st.rowBtn, sent && { opacity: 0.5 }]} accessibilityRole="button">
    <Text style={cs.ghostText}>{sent ? ow(lang, "invited") : ow(lang, "invite")}</Text>
  </Pressable>;
}

function Confirm({ lang, label, onYes }: { lang: Lang; label: string; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  return <Pressable onPress={() => { if (asking) { setAsking(false); onYes(); } else { setAsking(true); setTimeout(() => setAsking(false), 4000); } }} hitSlop={6} accessibilityRole="button" style={st.confirm}>
    <Text style={[cs.small, { color: asking ? "#e0624f" : colors.muted }]}>{asking ? ow(lang, "sure") : label}</Text>
  </Pressable>;
}

export function HubError({ lang, link }: { lang: Lang; link: CoopLink }) {
  if (!link.hubError) return null;
  return <Text style={st.error}>{ow(lang, `err_${link.hubError}` as OnlineWord)}</Text>;
}

const st = StyleSheet.create({
  wait: { marginTop: 24, gap: 12, alignItems: "center" },
  meBox: { flexDirection: "row", alignItems: "center", backgroundColor: "#170f20", borderRadius: 16, borderWidth: 1.5, borderColor: colors.gold, padding: 14, marginTop: 8 },
  meName: { color: "#fff6e0", fontSize: 20, fontWeight: "800" },
  tag: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  code: { color: "#ffd36a", fontSize: 26, fontWeight: "900", letterSpacing: 6 },
  small: { borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minWidth: 0, marginTop: 4, backgroundColor: "#170f20", borderWidth: 1, borderColor: "#3a2c4c", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#fff6e0", fontSize: 18, letterSpacing: 4, fontWeight: "800", textAlign: "center" },
  btn: { paddingHorizontal: 18, marginTop: 4 },
  friend: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#33284a", paddingVertical: 8, paddingHorizontal: 10, marginTop: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { color: "#fff6e0", fontWeight: "800", fontSize: 15 },
  rowText: { fontSize: 14, fontFamily: undefined },
  rowBtn: { paddingHorizontal: 10, paddingVertical: 6, marginTop: 0 },
  confirm: { paddingHorizontal: 4, paddingVertical: 6 },
  error: { color: "#e0624f", marginTop: 8, fontSize: 13 }
});
