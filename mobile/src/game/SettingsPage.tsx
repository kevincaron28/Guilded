// The settings on a painted page: language, the Guilded guild, the online account, sound, how the fight plays, the hero's style,
// reminders, the play counts, the credits, and what is for sale at the end.
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { RemoveAdsSection } from "../ads/RewardOffers";
import { TRASH_PULL_PRIVACY_URL } from "../links";
import { OnlineCard } from "../online/OnlineCard";
import { ow } from "../online/words";
import { loadPrefs, playPrefs, readSoundOn, savePrefs, writeSoundOn, type PlayPrefs } from "../play/save";
import { music } from "../play/sound";
import { w } from "../play/words";
import { openRating, shareApp } from "../review";
import type { useGuild } from "../useGuild";
import { readReminderChoice, setReminderChoice, type ReminderChoice } from "./cryptNotify";
import { REMINDER_HOURS, type ReminderHour } from "./cryptReminders";
import { PAGE_SCENE } from "./eventScenes";
import { GamePage, GameTabs, GoldButton, Panel, SectionTitle, say } from "./gameKit";
import { counterOn, setCounterOn } from "./playCounter";
import { PlayGamesCard } from "./PlayGamesCard";
import { StyleSetting } from "./StylePicker";
import { sw } from "./seasonWords";
import { g } from "./words";
import { PRESS } from "./motion";

const HOUR_WORD: Record<ReminderHour, "hourNoon" | "hour18" | "hour20"> = { 12: "hourNoon", 18: "hour18", 20: "hour20" };

/** Crypt reminder off or at one of three hours. */
function ReminderSetting({ lang }: { lang: Lang }) {
  const [choice, setChoice] = useState<ReminderChoice>(undefined);
  const [denied, setDenied] = useState(false);
  useEffect(() => { void readReminderChoice().then(setChoice); }, []);
  if (Platform.OS === "web") return null;
  const pick = (value: string) => {
    const next: ReminderHour | null = value === "off" ? null : (Number(value) as ReminderHour);
    setChoice(next);
    void setReminderChoice(next, lang).then((on) => setDenied(next !== null && !on));
  };
  return <>
    <SectionTitle sub={denied ? g(lang, "remindersDenied") : g(lang, "remindersSub")}>{g(lang, "reminders")}</SectionTitle>
    <GameTabs value={typeof choice === "number" ? String(choice) : "off"} onChange={pick}
      options={[{ value: "off", label: g(lang, "off") }, ...REMINDER_HOURS.map((h) => ({ value: String(h), label: g(lang, HOUR_WORD[h]) }))]} />
  </>;
}

const ON_OFF = (lang: Lang) => [{ value: "on", label: g(lang, "on") }, { value: "off", label: g(lang, "off") }];

/** The anonymous play counts, on unless the player turns them off. */
function CounterSetting({ lang }: { lang: Lang }) {
  const [on, setOn] = useState(true);
  useEffect(() => { void counterOn().then(setOn); }, []);
  const pick = (value: string) => { const next = value === "on"; setOn(next); void setCounterOn(next); };
  return <>
    <SectionTitle sub={g(lang, "counterSub")}>{g(lang, "counter")}</SectionTitle>
    <GameTabs value={on ? "on" : "off"} onChange={pick} options={ON_OFF(lang)} />
  </>;
}

/** How the one-minute fight plays on this phone (the same switches as in its pause menu). */
function FightSetting({ lang }: { lang: Lang }) {
  const [prefs, setPrefs] = useState<PlayPrefs>(playPrefs());
  useEffect(() => { void loadPrefs().then((p) => setPrefs({ ...p })); }, []);
  const change = (c: Partial<PlayPrefs>) => { void savePrefs(c); setPrefs({ ...playPrefs() }); };
  const row = (label: string, onPress: () => void) => <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.switch, pressed && { transform: [{ scale: PRESS }] }]}>
    <Text style={st.switchText}>{label}</Text><Text style={st.turn}>⇄</Text>
  </Pressable>;
  return <>
    <SectionTitle sub={g(lang, "crowdSub")}>{g(lang, "fightPrefs")}</SectionTitle>
    {row(w(lang, prefs.crowd === "full" ? "crowdFull" : prefs.crowd === "light" ? "crowdLight" : "crowdAuto"), () => change({ crowd: prefs.crowd === "auto" ? "light" : prefs.crowd === "light" ? "full" : "auto" }))}
    {row(w(lang, prefs.calm ? "calmOn" : "calmOff"), () => change({ calm: !prefs.calm }))}
    {row(w(lang, prefs.cardTime ? "cardsSlow" : "cardsFast"), () => change({ cardTime: !prefs.cardTime }))}
  </>;
}

/** The four tracks from Jonathan Shaw's "RPG Orchestral Essentials" (CC-BY 3.0: the credit must name each one). */
const MUSIC_CREDITS = ["A Dream of First Flight", "Heated Lands", "Showdown of Misdeeds", "Can't Stop Winning"];

export function SettingsPage({ guild, openSignIn, onExit }: { guild: ReturnType<typeof useGuild>; openSignIn: () => void; onExit: () => void }) {
  const { lang } = guild;
  const linked = guild.session && !guild.preview ? (guild.guildName ?? guild.session.guildName ?? "") : null;
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => { void readSoundOn().then(setSoundOn); }, []);
  const setSound = (value: string) => {
    const on = value === "on";
    setSoundOn(on); void writeSoundOn(on);
    music.play(on ? "menu" : null);
  };
  return <GamePage scene={PAGE_SCENE.settings} title={g(lang, "settings")} back={g(lang, "back")} onBack={onExit} hold={0.2}>
    <GameTabs value={lang} onChange={guild.setLang} options={[{ value: "en", label: "English" }, { value: "fr", label: "Français" }]} />
    <SectionTitle>{g(lang, "sound")}</SectionTitle>
    <GameTabs value={soundOn ? "on" : "off"} onChange={setSound} options={ON_OFF(lang)} />
    <SectionTitle>{g(lang, "guild")}</SectionTitle>
    <Panel style={{ gap: 10 }}>
      <Text style={say.body}>{linked !== null ? g(lang, "guildIn", { guild: linked || "Guilded" }) : g(lang, "guildOut")}</Text>
      {linked !== null ? <GoldButton quiet label={g(lang, "signOut")} onPress={() => void guild.leave()} /> : <GoldButton label={g(lang, "signIn")} onPress={openSignIn} />}
    </Panel>
    <SectionTitle sub={ow(lang, "accountNote")}>{ow(lang, "account")}</SectionTitle>
    <OnlineCard lang={lang} />
    <PlayGamesCard lang={lang} />
    <FightSetting lang={lang} />
    <StyleSetting lang={lang} heading={<SectionTitle>{sw(lang, "styleTitle")}</SectionTitle>} />
    <ReminderSetting lang={lang} />
    <CounterSetting lang={lang} />
    <SectionTitle>{g(lang, "support")}</SectionTitle>
    <Panel style={{ gap: 10 }}>
      <Text style={say.body}>{g(lang, "rateSub")}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <GoldButton label={`★ ${g(lang, "rate")}`} room={130} onPress={() => void openRating("game")} style={{ flex: 1 }} />
        <GoldButton quiet label={g(lang, "share")} room={130} onPress={() => void shareApp(lang, "game")} style={{ flex: 1 }} />
      </View>
    </Panel>
    <SectionTitle>{g(lang, "credits")}</SectionTitle>
    <Panel style={{ gap: 6 }}>
      <Text style={say.name}>{g(lang, "creditsMusic")}</Text>
      {MUSIC_CREDITS.map((title) => <Text key={title} style={say.small}>"{title}" Composed by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0</Text>)}
      <Text style={say.small}>{g(lang, "creditsSfx")}</Text>
      <Text style={say.small}>{g(lang, "creditsArt")}</Text>
      <Text style={say.small}>{g(lang, "creditsFont")}</Text>
    </Panel>
    <Pressable onPress={() => void Linking.openURL(TRASH_PULL_PRIVACY_URL).catch(() => {})} accessibilityRole="link" style={st.link}>
      <Text style={say.link}>{g(lang, "privacy")}</Text>
    </Pressable>
    <RemoveAdsSection lang={lang} />
  </GamePage>;
}

const st = StyleSheet.create({
  switch: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 50, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 2, borderColor: "#7a5a24", borderBottomWidth: 4, borderBottomColor: "#4a3210", backgroundColor: "rgba(28,14,38,0.94)" },
  switchText: { color: "#fff3d0", fontSize: 15, fontWeight: "700", flexShrink: 1 },
  turn: { color: "#ffa62a", fontSize: 20, fontWeight: "900" },
  link: { minHeight: 44, justifyContent: "center" }
});
