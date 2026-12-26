import { errorText } from "../errors";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputInstance } from "react-native";
import { GuildedClient, apiOrigin } from "../api";
import { t, type Lang } from "../i18n";
import { signInProof } from "../routes";
import { pollStep } from "../signInPoll";
import { saveOrigin, saveSession, type Session } from "../storage";
import { colors } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";
import { useKeyboardScroll } from "../useKeyboardScroll";
import { siw, timeLeft } from "./signInView";

// Discord sign-in (the companion flow), a pairing code, and the sample guild. Moved from GuildScreen.

// 0.12.0: on Android the sign-in page sends the browser back to this app (guilded://sign-in?proof=...) and the poll carries
// that proof, so there is no code to type. The web build and servers older than appReturn keep the typed code.
export const APP_RETURN = Platform.OS === "android";
type StepKey = "signInStep1" | "signInStep2" | "signInStep3" | "signInStep2App" | "signInStep3App";
export const SIGN_IN_STEPS: readonly StepKey[] = APP_RETURN ? ["signInStep1", "signInStep2App", "signInStep3App"] : ["signInStep1", "signInStep2", "signInStep3"];

export function Language({ lang, setLang }: { lang: Lang; setLang: (lang: Lang) => void }) {
  return <View style={common.langRow}>
    {(["en", "fr"] as const).map((code) => <Pressable key={code} onPress={() => setLang(code)} accessibilityRole="button" accessibilityLabel={code === "fr" ? "Français" : "English"} accessibilityState={{ selected: lang === code }} style={[common.lang, lang === code && common.langOn]}><Text style={[common.langText, lang === code && common.langTextOn]}>{code.toUpperCase()}</Text></Pressable>)}
  </View>;
}

export interface SignInProps {
  lang: Lang; originDraft: string; setOriginDraft: (value: string) => void; defaultOrigin: string;
  onSession: (session: Session) => void; onPreview: () => void;
}

/** The sign-in itself, whatever screen shows it (this one, or Trash Pull's painted page, game/GameSignIn.tsx). */
export function useSignIn({ lang, originDraft, defaultOrigin, onSession }: SignInProps) {
  const [pending, setPending] = useState<{ requestId: string; confirm: string; expiresAt: string; url: string; origin: string; appReturn: boolean } | null>(null);
  const [code, setCode] = useState("");
  const serverRef = useRef<TextInputInstance>(null);
  const [serverId, setServerId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The last polls failed: say so under the code while the phone keeps trying.
  const [unreachable, setUnreachable] = useState(false);
  // 0.7.0: the keyboard no longer covers the pairing code, server ID or server address fields (Testers Community report).
  const keyboard = useKeyboardScroll();
  // Page review 32: the code's time left, "Get a new code" after it runs out, and the common fixes.
  const [now, setNow] = useState(Date.now());
  const [expired, setExpired] = useState(false);
  useEffect(() => { if (!pending) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [pending]);

  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let polling = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The proof the page sent back through the app link (appReturn), once it has.
    let proof: string | undefined;
    setUnreachable(false);
    const end = (message: string) => { setPending(null); setError(message); };
    const tick = async () => {
      if (stopped || polling) return;
      polling = true;
      clearTimeout(timer);
      try {
        const step = await pollStep(() => new GuildedClient(pending.origin).pollSignIn(pending.requestId, proof), pending.expiresAt, failures);
        if (stopped) return;
        if (step.kind === "wait") {
          failures = step.failures;
          setUnreachable(failures > 1);
          timer = setTimeout(() => void tick(), step.delayMs);
          return;
        }
        if (step.kind === "expired") { setExpired(true); return end(t(lang, "expired")); }
        if (step.kind === "refused") return end(errorText(step.error, lang, t(lang, "signInTitle")));
        const session = { ...step.grant, apiOrigin: pending.origin };
        try { await saveSession(session); }
        catch (caught) { return end(errorText(caught, lang, t(lang, "signInTitle"))); }
        setPending(null);
        onSession(session);
      } finally { polling = false; }
    };
    timer = setTimeout(() => void tick(), 1500);
    // Back from the browser: ask at once instead of waiting for a delayed timer.
    const resume = AppState.addEventListener("change", (state) => { if (state === "active") void tick(); });
    const returned = pending.appReturn ? Linking.addEventListener("url", ({ url }) => {
      const got = signInProof(url);
      if (got) { proof = got; void tick(); }
    }) : null;
    return () => { stopped = true; clearTimeout(timer); resume.remove(); returned?.remove(); };
  }, [pending, lang, onSession]);

  const originOrError = (): string | null => {
    try { return apiOrigin(originDraft || defaultOrigin); }
    catch (caught) { setError(errorText(caught, lang, t(lang, "advanced"))); return null; }
  };

  const start = async () => {
    const origin = originOrError();
    if (!origin) return;
    setBusy(true);
    setExpired(false);
    setError(null);
    try {
      await saveOrigin(origin);
      const started = await new GuildedClient(origin).startSignIn({ appReturn: APP_RETURN });
      setPending({ ...started, origin });
      await Linking.openURL(started.url).catch(() => setError(t(lang, "openPageFailed")));
    } catch (caught) {
      setError(errorText(caught, lang, t(lang, "signInTitle")));
    } finally { setBusy(false); }
  };

  const pair = async () => {
    const origin = originOrError();
    if (!origin || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await saveOrigin(origin);
      const grant = await new GuildedClient(origin).pair(code, serverId);
      const session = { ...grant, apiOrigin: origin };
      await saveSession(session);
      onSession(session);
    } catch (caught) {
      setError(errorText(caught, lang, t(lang, "connect")));
    } finally { setBusy(false); }
  };

  // Android Back while the code is showing returns to the form instead of leaving the app.
  useBack(pending !== null, () => setPending(null));

  return { pending, setPending, code, setCode, serverRef, serverId, setServerId, error, setError, busy, unreachable, keyboard, now, expired, start, pair };
}

export function SignIn(props: SignInProps & { setLang: (lang: Lang) => void }) {
  const { lang, setLang, originDraft, setOriginDraft, defaultOrigin, onPreview } = props;
  const { pending, setPending, code, setCode, serverRef, serverId, setServerId, error, setError, busy, unreachable, keyboard, now, expired, start, pair } = useSignIn(props);
  const [advanced, setAdvanced] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [trouble, setTrouble] = useState(false);

  return <ScrollView ref={keyboard.scroll} contentContainerStyle={[common.content, { paddingBottom: 24 + keyboard.height }]} keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag" onScroll={keyboard.onScroll} scrollEventThrottle={16}>
    <Language lang={lang} setLang={setLang} />
    <Text style={common.kicker}>{t(lang, "guildKicker")}</Text>
    <Text style={common.title} accessibilityRole="header">{t(lang, "signInTitle")}</Text>
    <Text style={common.intro}>{t(lang, APP_RETURN ? "signInIntroApp" : "signInIntro")}</Text>
    {error ? <Text style={common.error} accessibilityRole="alert">{error}</Text> : null}
    {pending ? null : <View style={common.hero} accessible accessibilityLabel={`${t(lang, "signInSteps")}. ${SIGN_IN_STEPS.map((key, i) => `${i + 1}. ${t(lang, key)}`).join(" ")}`}>
      <Text style={common.heroTitle}>{t(lang, "signInSteps")}</Text>
      {SIGN_IN_STEPS.map((key, i) => <Text key={key} style={common.body}>{`${i + 1}. ${t(lang, key)}`}</Text>)}
    </View>}
    {pending ? <View style={common.hero}>
      {pending.appReturn ? <>
        <Text style={common.body}>{t(lang, "appReturnHelp")}</Text>
        <Text style={common.muted}>{t(lang, "appReturnStuck")}</Text>
      </> : <>
        <Text style={common.code} accessibilityLabel={pending.confirm.split("").join(" ")} maxFontSizeMultiplier={1.3}>{pending.confirm}</Text>
        <Text style={common.muted}>{t(lang, "codeHelp")}</Text>
        {(() => { const left = timeLeft(pending.expiresAt, now); return left ? <Text style={[common.muted, { fontVariant: ["tabular-nums"] }]}>{siw(lang, "expiresIn", { time: left })}</Text> : null; })()}
      </>}
      <View style={styles.waiting} accessibilityLiveRegion="polite"><ActivityIndicator color={colors.gold} size="small" /><Text style={[common.muted, styles.waitingText]}>{t(lang, unreachable ? "signInRetrying" : "waiting")}</Text></View>
      <Pressable onPress={() => void Linking.openURL(pending.url).catch(() => setError(t(lang, "openPageFailed")))} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{t(lang, "openPage")}</Text></Pressable>
      <Pressable onPress={() => setPending(null)} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{t(lang, "cancel")}</Text></Pressable>
    </View> : <Pressable onPress={() => void start()} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }} style={[common.primary, busy && common.disabled]}>
      {busy ? <ActivityIndicator color={colors.ink} /> : <Text style={common.primaryText}>{expired ? siw(lang, "newCode") : t(lang, "signInButton")}</Text>}
    </Pressable>}
    <Pressable onPress={() => setTrouble(!trouble)} accessibilityRole="button" accessibilityState={{ expanded: trouble }} style={common.textButton}>
      <Text style={common.textButtonLabel}>{siw(lang, "trouble")} {trouble ? "−" : "+"}</Text>
    </Pressable>
    {trouble ? <View style={{ gap: 6 }}>{(["fix1", "fix2", "fix3"] as const).map((key, i) => <Text key={key} style={common.body}>{`${i + 1}. ${siw(lang, key)}`}</Text>)}</View> : null}
    <View style={common.hero}>
      <Text style={common.heroTitle}>{t(lang, "preview")}</Text>
      <Text style={common.muted}>{t(lang, "previewNote")}</Text>
      <Pressable onPress={onPreview} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{t(lang, "preview")}</Text></Pressable>
    </View>
    <Pressable onPress={() => setPairOpen((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: pairOpen }} style={common.textButton}>
      <Text style={common.textButtonLabel}>{t(lang, pairOpen ? "pairingHide" : "pairingLabel")}</Text>
    </Pressable>
    {pairOpen ? <>
      <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder={t(lang, "pairingPlaceholder")} accessibilityLabel={t(lang, "pairingPlaceholder")} placeholderTextColor={colors.muted} style={common.input}
        onFocus={keyboard.reveal} returnKeyType="next" onSubmitEditing={() => serverRef.current?.focus()} blurOnSubmit={false} />
      <TextInput ref={serverRef} value={serverId} onChangeText={setServerId} onFocus={keyboard.reveal} returnKeyType="done" onSubmitEditing={keyboard.dismiss} autoCorrect={false} placeholder={t(lang, "serverIdPlaceholder")} accessibilityLabel={t(lang, "serverIdPlaceholder")} placeholderTextColor={colors.muted} style={common.input} keyboardType="number-pad" />
      <Pressable onPress={() => void pair()} disabled={busy || !code.trim()} accessibilityRole="button" accessibilityState={{ disabled: busy || !code.trim() }} style={[common.secondary, (busy || !code.trim()) && common.disabled]}><Text style={common.secondaryText}>{t(lang, "connect")}</Text></Pressable>
      {keyboard.height ? <Pressable onPress={keyboard.dismiss} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>{t(lang, "hideKeyboard")}</Text></Pressable> : null}
    </> : null}
    <Pressable onPress={() => setAdvanced((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: advanced }} style={common.textButton}><Text style={common.textButtonLabel}>{t(lang, "advanced")}</Text></Pressable>
    {advanced ? <>
      <Text style={common.muted}>{t(lang, "serverAddressHelp")}</Text>
      <TextInput value={originDraft} onChangeText={setOriginDraft} autoCapitalize="none" autoCorrect={false} keyboardType="url" onFocus={keyboard.reveal} returnKeyType="done" onSubmitEditing={keyboard.dismiss} placeholder={defaultOrigin} accessibilityLabel={t(lang, "advanced")} placeholderTextColor={colors.muted} style={common.input} />
    </> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  waiting: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  waitingText: { flex: 1, marginTop: 0 }
});
