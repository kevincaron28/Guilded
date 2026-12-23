import { errorText } from "../errors";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { classLabel, specClassLabel, t } from "../i18n";
import type { GuildState } from "../useGuild";
import { Card, ClassName, EmptyState, Glyph, Screen, SegmentedTabs, SignInCard, colors, shownName } from "../ui";
import { common } from "../ui/common";
import { useBack } from "../useBack";

import { Language } from "../guild/SignIn";
import { AlbumScreen, BadgeSummary } from "./AlbumScreen";
import type { BadgeCategory } from "../album";
import { CharacterPage } from "./CharacterPage";
import { MyCharacters } from "./MyCharacters";
import type { MeCharacter } from "./meData";
import { PromotionCard } from "./PromotionCard";
import { Wishlist } from "./Wishlist";
import { requestIntro } from "../introSeen";
import { mw, wishlistLabel } from "./meView";
import Constants from "expo-constants";
import { clearAllCaches } from "../cache";
import { START_TABS, setClock, setStartTab, usePrefs } from "../prefs";
import { clearSavedLists } from "../storage";
import { whatsNew } from "../whatsNew";
import { START_LABEL, sw, versionLine } from "./settingsView";
import { pushCount } from "../alerts/alertsView";
import { DEFAULT_WEB_ORIGIN, DELETE_INFO_URL } from "../links";
import { openRating, shareApp } from "../review";
import { adPrivacyOptionsRequired, showAdPrivacyOptions } from "../ads/consent";
import { supporterActive } from "../ads/policy";
import { buyRemoveAds, restoreRemoveAds, useRemoveAds } from "../ads/removeAds";
import { useAdFreeDay, watchForAdFreeDay } from "../ads/useAdFreeDay";
import { adFreeLine, adw } from "../ads/adsView";
import { readSupporter } from "../storage";
import { FeedbackScreen, HelpScreen, PrivacyScreen } from "./InfoScreens";
import * as clashEntry from "../clash/entry";
import { AlertsTab } from "../alerts/AlertsTab";
import { RaidRecordScreen } from "../v1/record/RaidRecordScreen";
import { AbsencesScreen } from "../v1/absences/AbsencesScreen";

const linkRow = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const settingRow = { alignSelf: "stretch", justifyContent: "space-between", borderBottomWidth: 1, borderColor: colors.line } as const;

// Guilded Clash is on hold (owner, 14 November 2026): hidden, not deleted. metro.config.js resolves this module
// to an empty one unless the build sets EXPO_PUBLIC_GUILDED_CLASH=1, so a store bundle carries neither the game
// nor its card art; the flag is checked here as well. tests/mobile-release.test.ts guards both.
const clashParts: typeof clashEntry | null = process.env.EXPO_PUBLIC_GUILDED_CLASH === "1" && typeof clashEntry.ClashHome === "function" ? clashEntry : null;

/** Me tab: my characters, badges (album), wishlist, notifications, settings and sign-out. Sign-out lives only here. */
export function MeTab({ guild, onSignIn, notifications = 0 }: { guild: GuildState; onSignIn: () => void; notifications?: number }) {
  const { lang, session, preview, snapshot } = guild;
  const [clash, setClash] = useState(false);
  // 0.6.0: one of my characters' page (ranks, runs, duels) shown in place of the Me list; Android Back and its link return.
  const [page, setPage] = useState<MeCharacter | null>(null);
  // 0.7.0: Help & FAQ, the privacy policy and Report a problem open over the Me tab (Settings).
  const [info, setInfo] = useState<Info | null>(null);
  // 7 Dec 2026 (owner: less scrolling): the badge album is its own page, opened from the summary on Me, on one category or all.
  const [albumCategory, setAlbumCategory] = useState<BadgeCategory | null>(null);
  // Notifications opens from Me and from Settings; Back returns to whichever opened it.
  const [notificationsFrom, setNotificationsFrom] = useState<Info | null>(null);
  // A link or push for the alerts (App.tsx counts them) opens Notifications.
  useEffect(() => { if (notifications > 0) { setNotificationsFrom(null); setInfo("notifications"); } }, [notifications]);
  const openInfo = (next: Info) => { if (next === "notifications") setNotificationsFrom(info); setInfo(next); };
  if (info === "notifications") return <NotificationsPage guild={guild} onSignIn={onSignIn} onBack={() => setInfo(notificationsFrom)} />;
  if (info === "album") return <AlbumPage guild={guild} initial={albumCategory} onBack={() => setInfo(null)} />;
  // UX audit 6 Dec (finding 9): Settings is its own page behind one row, and its pages go back to it.
  if (info === "privacy") return <PrivacyScreen lang={lang} onBack={() => setInfo("settings")} />;
  if (info === "help") return <HelpScreen lang={lang} onBack={() => setInfo("settings")} />;
  if (info === "feedback") return <FeedbackScreen lang={lang} origin={session?.apiOrigin ?? DEFAULT_WEB_ORIGIN} onBack={() => setInfo("settings")} />;
  if (info === "raidRecord" || info === "awayDates") return <MyRaidsPage guild={guild} page={info} onBack={() => setInfo(null)} />;
  if (info === "settings") return <Screen><SettingsPage guild={guild} onOpen={openInfo} onBack={() => setInfo(null)} /></Screen>;
  const hub = snapshot?.hub ?? null;
  // Guilded Clash opens in place of the Me list (the bottom tabs stay). Sample guild and signed out: the local sample game.
  if (clash && clashParts) return <Screen><clashParts.ClashHome lang={lang} session={preview ? null : session} defaultClass={hub?.characters.find((c) => c.isMain)?.className ?? null} onBack={() => setClash(false)} /></Screen>;
  if (!guild.signedIn) return <Screen>
    <SignInCard lang={lang} onSignIn={onSignIn} />
    {clashParts ? <clashParts.ClashTeaser lang={lang} onOpen={() => setClash(true)} /> : null}
    <NotificationsRow lang={lang} onOpen={() => openInfo("notifications")} />
    <SettingsRow lang={lang} onOpen={() => setInfo("settings")} />
  </Screen>;
  if (page && session && !preview) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={session.apiOrigin} name={page.name} className={page.className} level={page.level} onBack={() => setPage(null)} /></Screen>;
  const characters = hub?.characters ?? [];
  const wishes = (snapshot?.manage?.characters ?? []).reduce((sum, c) => sum + c.wishlist.length, 0);
  // page review 26: Sign out asks first (closing the sample guild does not)
  const leave = () => {
    if (preview) { void guild.leave(); return; }
    Alert.alert(mw(lang, "signOutTitle"), mw(lang, "signOutBody"), [
      { text: mw(lang, "stay"), style: "cancel" },
      { text: mw(lang, "yesSignOut"), style: "destructive", onPress: () => void guild.leave() }
    ]);
  };
  const shortcut = (label: string, onOpen: () => void) => <Pressable key={label} onPress={onOpen} accessibilityRole="button" accessibilityLabel={label}
    style={({ pressed }) => [meStyles.shortcut, pressed && { opacity: 0.7 }]}><Text style={common.textButtonLabel} numberOfLines={2}>{label}</Text></Pressable>;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <Screen onRefresh={guild.refresh}>
      <View style={meStyles.shortcuts}>
        {guild.hasGuild ? shortcut(t(lang, "raidRecord"), () => setInfo("raidRecord")) : null}
        {guild.hasGuild ? shortcut(t(lang, "awayDates"), () => setInfo("awayDates")) : null}
        {shortcut((() => { const n = pushCount(guild.pushKinds, guild.remoteOn && !preview, lang); return n ? `${t(lang, "notifications")}\n${n}` : t(lang, "notifications"); })(), () => openInfo("notifications"))}
        {shortcut(t(lang, "settings"), () => setInfo("settings"))}
      </View>
      {session && !preview ? <>
        <MyCharacters lang={lang} session={session} onOpen={setPage} />
        <PromotionCard lang={lang} session={session} />
      </> : guild.hasGuild ? <>
        <Text style={common.label}>{t(lang, "profile").toUpperCase()}</Text>
        {characters.length === 0 ? <EmptyState art="guild" message={t(lang, "noCharacters")} /> : characters.map((character) =>
          <Card key={character.id} edge={null}>
            <View style={common.titleRow}>
              <ClassName name={shownName(character)} className={character.className} style={{ fontSize: 16, flex: 1 }} />
              <Text style={common.pill}>{character.isMain ? t(lang, "main") : classLabel(character.className, lang)}</Text>
            </View>
            <Text style={common.muted}>{specClassLabel(character.spec, character.className, lang)}{character.level ? ` · ${t(lang, "level")} ${character.level}` : ""}</Text>
          </Card>)}
      </> : null}
      <Text style={common.label}>{t(lang, "badges").toUpperCase()}</Text>
      <BadgeSummary lang={lang} session={preview ? null : session} onOpen={(category) => { setAlbumCategory(category); setInfo("album"); }} />
      {clashParts ? <clashParts.ClashTeaser lang={lang} onOpen={() => setClash(true)} /> : null}
      {guild.hasGuild ? <>
        <Text style={common.label}>{wishlistLabel(t(lang, "wishlist"), wishes, lang)}</Text>
        <Wishlist lang={lang} preview={preview} session={session} manage={snapshot?.manage ?? null}
          {...(snapshot?.errors.manage ? { error: snapshot.errors.manage } : {})}
          onChange={(next) => guild.setSnapshot((current) => current ? { ...current, manage: next } : current)} />
        <Text style={common.muted}>{t(lang, "mapShareHere")}</Text>
      </> : null}
      <Pressable onPress={leave} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{preview ? t(lang, "closeSample") : t(lang, "signOut")}</Text></Pressable>
    </Screen>
  </KeyboardAvoidingView>;
}

type Info = "privacy" | "help" | "feedback" | "settings" | "notifications" | "album" | "raidRecord" | "awayDates";

/** The badge album over the Me tab, grouped by category; Android Back and its link return to Me. */
function AlbumPage({ guild, initial, onBack }: { guild: GuildState; initial: BadgeCategory | null; onBack: () => void }) {
  useBack(true, onBack);
  return <Screen><AlbumScreen lang={guild.lang} session={guild.preview ? null : guild.session} initial={initial} onBack={onBack} /></Screen>;
}

/** Phone 1.0: My raid record and My away dates, each its own page over Me; Android Back and its link return. */
function MyRaidsPage({ guild, page, onBack }: { guild: GuildState; page: "raidRecord" | "awayDates"; onBack: () => void }) {
  useBack(true, onBack);
  const session = guild.preview ? null : guild.session;
  return <Screen>
    <Pressable onPress={onBack} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>‹ {t(guild.lang, "back")}</Text></Pressable>
    {page === "raidRecord" ? <RaidRecordScreen lang={guild.lang} session={session} {...(guild.snapshot?.manage ? { cores: guild.snapshot.manage.cores } : {})} /> : <AbsencesScreen lang={guild.lang} session={session} {...(guild.snapshot?.standings ? { raids: guild.snapshot.standings.raids } : {})} />}
  </Screen>;
}

/** The one Settings row on the Me list. */
function SettingsRow({ lang, onOpen }: { lang: GuildState["lang"]; onOpen: () => void }) {
  return <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t(lang, "settings")} style={[common.textButton, linkRow, settingRow]}>
    <Text style={common.textButtonLabel}>{t(lang, "settings")}</Text><Glyph name="next" />
  </Pressable>;
}

/** Notifications (the Alerts tab until 6 December 2026, owner): raid reminders and push alerts, just above Settings. */
function NotificationsRow({ lang, onOpen }: { lang: GuildState["lang"]; onOpen: () => void }) {
  return <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t(lang, "notifications")} style={[common.textButton, linkRow, settingRow, { marginTop: 18 }]}>
    <Text style={common.textButtonLabel}>{t(lang, "notifications")}</Text><Glyph name="next" />
  </Pressable>;
}

/** The Notifications page over the Me tab; Android Back and its link return to Me. */
function NotificationsPage({ guild, onSignIn, onBack }: { guild: GuildState; onSignIn: () => void; onBack: () => void }) {
  useBack(true, onBack);
  return <AlertsTab guild={guild} onSignIn={onSignIn} header={<Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t(guild.lang, "back")} style={[common.textButton, linkRow]}>
    <Glyph name="back" /><Text style={common.textButtonLabel}>{t(guild.lang, "back")}</Text>
  </Pressable>} />;
}

/** Settings on its own page, in three groups: General (language, notifications), Help & feedback, Privacy & data. Android Back returns to Me. */
function SettingsPage({ guild, onOpen, onBack }: { guild: GuildState; onOpen: (info: Info) => void; onBack: () => void }) {
  useBack(true, onBack);
  return <>
    <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t(guild.lang, "back")} style={[common.textButton, linkRow]}>
      <Glyph name="back" /><Text style={common.textButtonLabel}>{t(guild.lang, "back")}</Text>
    </Pressable>
    <Settings guild={guild} onOpen={onOpen} />
  </>;
}

function Settings({ guild, onOpen }: { guild: GuildState; onOpen: (info: Info) => void }) {
  const lang = guild.lang;
  // 0.8.0: Google asks for a way back to the ad consent choices where its consent form applies (EEA, UK and similar).
  const [adChoices, setAdChoices] = useState(false);
  useEffect(() => { let active = true; void adPrivacyOptionsRequired().then((required) => { if (active) setAdChoices(required); }); return () => { active = false; }; }, []);
  // 0.7.0 (Testers Community feedback): Help & FAQ, the privacy policy inside the app, Report a problem, Rate and Share.
  const row = (label: string, onPress: () => void, external = false) => <Pressable key={label} onPress={onPress} accessibilityRole={external ? "link" : "button"} accessibilityLabel={label} style={[common.textButton, linkRow, settingRow]}>
    <Text style={common.textButtonLabel}>{label}</Text>{external ? <Glyph name="external" /> : <Glyph name="next" />}
  </Pressable>;
  // 7 Dec 2026 (owner): settings in three groups. Later the same day (owner: still a lot of scrolling) the groups
  // became tabs, like the website's My Guilded page: one group on screen at a time, General first.
  const [tab, setTab] = useState<SettingsTab>("settingsGeneral");
  const tabs = SETTINGS_TABS.map((key) => ({ value: key, label: t(lang, TAB_LABEL[key]) }));
  // Page review 30: start tab, clock style, signed-in line, what's new, clear saved data, version.
  const prefs = usePrefs();
  const [newOpen, setNewOpen] = useState(false);
  const [cleared, setCleared] = useState(false);
  const pick = (on: boolean, label: string, onPress: () => void) => <Pressable key={label} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}
    style={[settingsStyles.chip, on && settingsStyles.chipOn]}><Text style={[settingsStyles.chipText, on && settingsStyles.chipTextOn]}>{label}</Text></Pressable>;
  const clearData = () => Alert.alert(sw(lang, "clearTitle"), sw(lang, "clearBody"), [
    { text: sw(lang, "clearKeep"), style: "cancel" },
    { text: sw(lang, "clearYes"), style: "destructive", onPress: () => void Promise.all([clearAllCaches(), clearSavedLists()]).then(() => setCleared(true)) }
  ]);
  const build = (Constants.platform?.android as { versionCode?: number } | undefined)?.versionCode ?? null;
  const signedIn = guild.session && !guild.preview ? (guild.session.personal ? sw(lang, "personal") : guild.session.guildName ?? guild.session.guildDiscordId) : null;
  return <>
    <Text style={common.title}>{t(lang, "settings")}</Text>
    <View style={{ marginTop: 12, marginBottom: 8 }}><SegmentedTabs fill options={tabs} value={tab} onChange={setTab} /></View>
    {tab === "settingsGeneral" ? <>
      <Text style={[common.muted, { marginTop: 8 }]}>{t(lang, "language")}</Text>
      <Language lang={lang} setLang={guild.setLang} />
      {signedIn ? <>
        <Text style={[common.body, { marginTop: 12 }]}>{sw(lang, "signedInTo")}: <Text style={{ fontWeight: "700" }}>{signedIn}</Text></Text>
        <Pressable onPress={() => Alert.alert(mw(lang, "signOutTitle"), mw(lang, "signOutBody"), [
          { text: mw(lang, "stay"), style: "cancel" },
          { text: mw(lang, "yesSignOut"), style: "destructive", onPress: () => void guild.leave() }
        ])} accessibilityRole="button" style={[common.textButton, { alignSelf: "flex-start" }]}>
          <Text style={common.textButtonLabel}>{t(lang, "signOut")}</Text>
        </Pressable>
      </> : null}
      <Text style={[common.muted, { marginTop: 12 }]}>{sw(lang, "startOn")}</Text>
      <View style={settingsStyles.chips}>{START_TABS.map((tab) => pick(prefs.startTab === tab, START_LABEL[tab][lang], () => setStartTab(tab)))}</View>
      <Text style={[common.muted, { marginTop: 12 }]}>{sw(lang, "clock")}</Text>
      <View style={settingsStyles.chips}>{(["auto", "12", "24"] as const).map((style) => pick(prefs.clock === style, sw(lang, style === "auto" ? "clockAuto" : style === "12" ? "clock12" : "clock24"), () => setClock(style)))}</View>
      {row(t(lang, "notifications"), () => onOpen("notifications"))}
      <RemoveAds lang={lang} signedIn={Boolean(guild.session) && !guild.preview} />
    </> : tab === "settingsHelp" ? <>
      {row(t(lang, "helpFaq"), () => onOpen("help"))}
      {row(t(lang, "reportProblem"), () => onOpen("feedback"))}
      {row(t(lang, "rateApp"), () => void openRating(), true)}
      {row(t(lang, "shareApp"), () => void shareApp(lang))}
      {row(lang === "fr" ? "Revoir l'introduction" : "Show the intro again", requestIntro)}
      <Pressable onPress={() => setNewOpen(!newOpen)} accessibilityRole="button" accessibilityState={{ expanded: newOpen }} style={[common.textButton, linkRow, settingRow]}>
        <Text style={common.textButtonLabel}>{sw(lang, "whatsNew")}</Text><Text style={common.textButtonLabel}>{newOpen ? "−" : "+"}</Text>
      </Pressable>
      {newOpen ? <View style={{ gap: 6, marginTop: 8 }}>{whatsNew(lang).map((line) => <Text key={line} style={common.body}>• {line}</Text>)}</View> : null}
    </> : <>
      {row(t(lang, "privacyPolicy"), () => onOpen("privacy"))}
      {adChoices ? row(t(lang, "adPrivacy"), () => void showAdPrivacyOptions()) : null}
      {row(sw(lang, "clearData"), clearData)}
      {cleared ? <Text accessibilityRole="alert" style={common.muted}>{sw(lang, "cleared")}</Text> : null}
      <DeleteMyData guild={guild} />
    </>}
    <Text style={[common.muted, { marginTop: 24, textAlign: "center" }]}>{versionLine(lang, Constants.expoConfig?.version, build)}</Text>
  </>;
}

const SETTINGS_TABS = ["settingsGeneral", "settingsHelp", "settingsPrivacy"] as const;
type SettingsTab = typeof SETTINGS_TABS[number];
const TAB_LABEL = { settingsGeneral: "settingsTabGeneral", settingsHelp: "settingsTabHelp", settingsPrivacy: "settingsTabPrivacy" } as const;

/**
 * "Remove ads" (7 December 2026): a one-time Google Play purchase (ads/removeAds.ts). Shown only once Google Play offers
 * the product or this account owns it, so iOS, the web app and a phone without Play Billing see nothing. A member who
 * still has a supporter mark from before (Ko-fi or a gift code) is thanked instead of offered the purchase.
 */
function RemoveAds({ lang, signedIn }: { lang: GuildState["lang"]; signedIn: boolean }) {
  const ads = useRemoveAds();
  // Page review 34: the 24 h video can be watched here too (once a video is loaded, which needs ad consent), and its time left shows.
  const adFree = useAdFreeDay();
  const [supporter, setSupporter] = useState(false);
  useEffect(() => {
    let active = true;
    if (!signedIn) { setSupporter(false); return; }
    void readSupporter().then((mark) => { if (active) setSupporter(supporterActive(mark, Date.now())); });
    return () => { active = false; };
  }, [signedIn]);
  const freeLine = adFree.active ? adFreeLine(adFree.until, Date.now(), lang) : null;
  if (!ads.owned && !ads.price && !freeLine && !adFree.ready) return null;
  const note = ads.note === "pending" ? "removeAdsPending" : ads.note === "failed" ? "removeAdsFailed" : ads.note === "nothingToRestore" ? "removeAdsNothing" : null;
  return <>
    <Text style={[common.label, { marginTop: 26 }]} accessibilityRole="header">{t(lang, "removeAdsTitle").toUpperCase()}</Text>
    {ads.owned ? <Text style={[common.muted, { marginTop: 8 }]}>{t(lang, "removeAdsOwned")}</Text>
      : supporter ? <Text style={[common.muted, { marginTop: 8 }]}>{t(lang, "removeAdsSupporter")}</Text>
      : <>
        <Text style={[common.muted, { marginTop: 8 }]}>{adw(lang, "why")}</Text>
        {freeLine ? <Text style={[common.muted, { marginTop: 8, color: colors.gold }]} accessibilityLiveRegion="polite">{freeLine}</Text> : null}
        {adFree.ready && !freeLine ? <Pressable onPress={() => void watchForAdFreeDay()} disabled={adFree.busy} accessibilityRole="button" accessibilityState={{ busy: adFree.busy }}
          accessibilityLabel={adw(lang, "watch")} style={[common.textButton, linkRow, settingRow]}>
          <Text style={common.textButtonLabel}>{adw(lang, "watch")}</Text><Glyph name="next" />
        </Pressable> : null}
        {ads.price ? <Text style={[common.muted, { marginTop: 8 }]}>{t(lang, "removeAdsIntro")}</Text> : null}
        {ads.price ? <><Pressable onPress={() => void buyRemoveAds()} disabled={ads.busy} accessibilityRole="button" accessibilityState={{ disabled: ads.busy, busy: ads.busy }}
          accessibilityLabel={t(lang, "removeAdsBuy", { price: ads.price ?? "" })} style={[common.primary, { marginTop: 12 }, ads.busy && common.disabled]}>
          <Text style={common.primaryText}>{t(lang, "removeAdsBuy", { price: ads.price ?? "" })}</Text>
        </Pressable>
        <Pressable onPress={() => void restoreRemoveAds()} disabled={ads.busy} accessibilityRole="button" accessibilityLabel={t(lang, "removeAdsRestore")} style={[common.textButton, linkRow, settingRow]}>
          <Text style={common.textButtonLabel}>{t(lang, "removeAdsRestore")}</Text><Glyph name="next" />
        </Pressable></> : null}
      </>}
    {note && !ads.owned ? <Text style={[common.muted, { marginTop: 8 }]} accessibilityLiveRegion="polite">{t(lang, note)}</Text> : null}
  </>;
}

/**
 * Delete my data, inside the app (Google Play asks for an in-app way). Signed in: a button, then a confirmation that
 * says what is erased and what stays, then the erasure through the API. Signed out or in the sample guild there is
 * no account on this phone to delete, so the public page that explains the other ways is offered instead.
 */
function DeleteMyData({ guild }: { guild: GuildState }) {
  const { lang } = guild;
  const [step, setStep] = useState<"idle" | "confirm" | "working">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  // A second tap can land before the disabled state is drawn; a ref closes that gap, so only one request leaves.
  const sending = useRef(false);
  const info = <Pressable onPress={() => void Linking.openURL(DELETE_INFO_URL).catch(() => {})} accessibilityRole="link" accessibilityLabel={t(lang, "deleteMyDataHow")} style={[common.textButton, linkRow]}>
    <Text style={common.textButtonLabel}>{t(lang, "deleteMyDataHow")}</Text><Glyph name="external" />
  </Pressable>;
  if (!guild.session || guild.preview) return <>
    <Text style={common.muted}>{t(lang, "deleteMyDataSignedOut")}</Text>
    {info}
  </>;
  const run = async () => {
    if (sending.current) return;
    sending.current = true;
    setStep("working");
    setProblem(null);
    try {
      if (await guild.deleteMyData() === "unavailable") setProblem(t(lang, "deleteUnavailable"));
    } catch (error) {
      setProblem(errorText(error, lang, t(lang, "deleteUnavailable")));
    } finally {
      sending.current = false;
    }
    setStep("idle");
  };
  return <>
    {step === "idle" ? <>
      <Pressable onPress={() => { setProblem(null); setStep("confirm"); }} accessibilityRole="button" style={common.textButton}>
        <Text style={common.textButtonLabel}>{t(lang, "deleteMyData")}</Text>
      </Pressable>
      <Text style={common.muted}>{t(lang, "deleteMyDataHelp")}</Text>
    </> : <Card edge={null}>
      <Text style={common.heroTitle}>{t(lang, "deleteConfirmTitle")}</Text>
      <Text style={common.muted}>{t(lang, "deleteConfirmBody")}</Text>
      <Pressable onPress={() => void run()} disabled={step === "working"} accessibilityRole="button" accessibilityState={{ disabled: step === "working" }} style={[common.secondary, step === "working" && common.disabled]}>
        <Text style={[common.secondaryText, { color: colors.error }]}>{step === "working" ? t(lang, "deleteWorking") : t(lang, "deleteConfirmYes")}</Text>
      </Pressable>
      <Pressable onPress={() => setStep("idle")} disabled={step === "working"} accessibilityRole="button" style={[common.secondary, step === "working" && common.disabled]}>
        <Text style={common.secondaryText}>{t(lang, "deleteConfirmNo")}</Text>
      </Pressable>
    </Card>}
    {problem ? <>
      <Text accessibilityRole="alert" style={common.error}>{problem}</Text>
      {info}
    </> : null}
  </>;
}

const meStyles = StyleSheet.create({
  shortcuts: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  shortcut: { flexGrow: 1, flexBasis: "45%", minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }
});

const settingsStyles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.muted, fontSize: 13 },
  chipTextOn: { color: colors.ink, fontWeight: "700" }
});
