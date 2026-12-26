// The Guilded guild's sign-in on a painted page of the game: the same steps as Guilded's own screen (guild/SignIn.tsx holds the
// logic), in the game's letters and buttons. The language is picked in the settings, one page back.
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { t } from "../i18n";
import { colors } from "../ui";
import { TITLE } from "../play/font";
import { APP_RETURN, SIGN_IN_STEPS, useSignIn, type SignInProps } from "../guild/SignIn";
import { siw, timeLeft } from "../guild/signInView";
import { GamePage, GoldButton, Panel, SectionTitle, say } from "./gameKit";
import { PAGE_SCENE } from "./eventScenes";
import { g } from "./words";

export function GameSignIn({ onExit, ...props }: SignInProps & { onExit: () => void }) {
  const { lang, originDraft, setOriginDraft, defaultOrigin, onPreview } = props;
  const s = useSignIn(props);
  const [open, setOpen] = useState<"trouble" | "code" | "server" | null>(null);
  const fold = (key: NonNullable<typeof open>, label: string) => <Pressable onPress={() => setOpen(open === key ? null : key)} accessibilityRole="button" accessibilityState={{ expanded: open === key }} style={st.fold}>
    <Text style={say.link}>{label} {open === key ? "−" : "+"}</Text>
  </Pressable>;
  const left = s.pending ? timeLeft(s.pending.expiresAt, s.now) : null;
  return <GamePage scene={PAGE_SCENE.settings} title={g(lang, "guild")} back={g(lang, "back")} onBack={onExit} hold={0.2} keyboard={s.keyboard}>
    <Text style={[say.over, say.glass]}>{t(lang, APP_RETURN ? "signInIntroApp" : "signInIntro")}</Text>
    {s.error ? <Panel color="#e0624f"><Text style={[say.body, { color: "#ffb0a4" }]} accessibilityRole="alert">{s.error}</Text></Panel> : null}
    {s.pending ? <Panel color="#ffb52e" style={{ gap: 10 }}>
      {s.pending.appReturn ? <>
        <Text style={say.body}>{t(lang, "appReturnHelp")}</Text>
        <Text style={say.small}>{t(lang, "appReturnStuck")}</Text>
      </> : <>
        <Text style={st.code} accessibilityLabel={s.pending.confirm.split("").join(" ")} maxFontSizeMultiplier={1.3}>{s.pending.confirm}</Text>
        <Text style={[say.body, { textAlign: "center" }]}>{t(lang, "codeHelp")}</Text>
        {left ? <Text style={[say.small, { textAlign: "center", fontVariant: ["tabular-nums"] }]}>{siw(lang, "expiresIn", { time: left })}</Text> : null}
      </>}
      <View style={st.waiting} accessibilityLiveRegion="polite"><ActivityIndicator color={colors.gold} size="small" /><Text style={[say.small, { flexShrink: 1 }]}>{t(lang, s.unreachable ? "signInRetrying" : "waiting")}</Text></View>
      <GoldButton label={t(lang, "openPage")} onPress={() => void Linking.openURL(s.pending!.url).catch(() => s.setError(t(lang, "openPageFailed")))} />
      <GoldButton quiet label={t(lang, "cancel")} onPress={() => s.setPending(null)} />
    </Panel> : <Panel color="#ffb52e" style={{ gap: 10 }}>
      {SIGN_IN_STEPS.map((key, i) => <View key={key} style={st.step}>
        <View style={st.num}><Text style={st.numText}>{i + 1}</Text></View>
        <Text style={[say.body, { flex: 1 }]}>{t(lang, key)}</Text>
      </View>)}
      <GoldButton label={s.expired ? siw(lang, "newCode") : t(lang, "signInButton")} disabled={s.busy} onPress={() => void s.start()} />
    </Panel>}
    {fold("trouble", siw(lang, "trouble"))}
    {open === "trouble" ? <Panel style={{ gap: 6 }}>{(["fix1", "fix2", "fix3"] as const).map((key, i) => <Text key={key} style={say.body}>{`${i + 1}. ${siw(lang, key)}`}</Text>)}</Panel> : null}
    <SectionTitle>{t(lang, "preview")}</SectionTitle>
    <Panel style={{ gap: 10 }}>
      <Text style={say.body}>{t(lang, "previewNote")}</Text>
      <GoldButton quiet label={t(lang, "preview")} onPress={onPreview} />
    </Panel>
    {fold("code", t(lang, "pairingLabel"))}
    {open === "code" ? <Panel style={{ gap: 8 }}>
      <TextInput value={s.code} onChangeText={s.setCode} autoCapitalize="characters" autoCorrect={false} placeholder={t(lang, "pairingPlaceholder")} accessibilityLabel={t(lang, "pairingPlaceholder")} placeholderTextColor="#8d8298" onFocus={s.keyboard.reveal} style={say.input}
        returnKeyType="next" onSubmitEditing={() => s.serverRef.current?.focus()} blurOnSubmit={false} />
      <TextInput ref={s.serverRef} value={s.serverId} onChangeText={s.setServerId} returnKeyType="done" onSubmitEditing={s.keyboard.dismiss} autoCorrect={false} placeholder={t(lang, "serverIdPlaceholder")} accessibilityLabel={t(lang, "serverIdPlaceholder")} placeholderTextColor="#8d8298" onFocus={s.keyboard.reveal} style={say.input} />
      <GoldButton label={t(lang, "connect")} disabled={s.busy || !s.code.trim()} onPress={() => void s.pair()} />
    </Panel> : null}
    {fold("server", t(lang, "advanced"))}
    {open === "server" ? <Panel style={{ gap: 8 }}>
      <Text style={say.small}>{t(lang, "serverAddressHelp")}</Text>
      <TextInput value={originDraft} onChangeText={setOriginDraft} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="done" onSubmitEditing={s.keyboard.dismiss} placeholder={defaultOrigin} accessibilityLabel={t(lang, "advanced")} placeholderTextColor="#8d8298" onFocus={s.keyboard.reveal} style={say.input} />
    </Panel> : null}
  </GamePage>;
}

const st = StyleSheet.create({
  fold: { minHeight: 44, justifyContent: "center" },
  code: { ...TITLE, color: "#ffd23c", fontSize: 40, lineHeight: 48, fontWeight: "900", letterSpacing: 6, marginRight: -6, textAlign: "center" },
  waiting: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  num: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: "#ffe08a", backgroundColor: "#ffa62a", alignItems: "center", justifyContent: "center" },
  numText: { ...TITLE, color: "#4a1802", fontSize: 16, fontWeight: "900" }
});
