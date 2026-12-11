// Google Play Games in Trash Pull's menus: Settings shows whether the player is signed in (with a button when not) and
// opens the achievements and leaderboards; the world board opens Google's boards. Hidden wherever Play Games is not
// available (the web preview, iPhone, a build without a Play Games project).
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { Card, colors } from "../ui";
import { common } from "../ui/common";
import { checkPlayGames, playGamesAvailable, playGamesSignIn, playGamesSignedIn, showAchievements, showLeaderboards, watchPlayGames } from "./playGames";

const W = {
  title: { en: "Google Play Games", fr: "Google Play Jeux" },
  signedIn: { en: "Signed in. Your achievements and scores are saved to your Play Games profile, and your online account comes back by itself on a new phone.", fr: "Connecté. Tes succès et tes scores vont dans ton profil Play Jeux, et ton compte en ligne revient tout seul sur un nouveau téléphone." },
  signedOut: { en: "Sign in to earn achievements, climb Google's leaderboards and get your online account back on a new phone.", fr: "Connecte-toi pour gagner des succès, grimper dans les classements Google et retrouver ton compte en ligne sur un nouveau téléphone." },
  signIn: { en: "Sign in to Play Games", fr: "Me connecter à Play Jeux" },
  achievements: { en: "Achievements", fr: "Succès" },
  leaderboards: { en: "Leaderboards", fr: "Classements" },
  boards: { en: "Google Play leaderboards", fr: "Classements Google Play" }
} satisfies Record<string, Record<Lang, string>>;
const w = (lang: Lang, k: keyof typeof W) => W[k][lang];

function useSignedIn(): boolean | null {
  const [v, setV] = useState(playGamesSignedIn());
  useEffect(() => { checkPlayGames(); return watchPlayGames(setV); }, []);
  return v;
}

export function PlayGamesCard({ lang }: { lang: Lang }) {
  const signedIn = useSignedIn();
  const [busy, setBusy] = useState(false);
  if (!playGamesAvailable()) return null;
  const signIn = async () => { setBusy(true); await playGamesSignIn(); setBusy(false); };
  return <>
    <Text style={[common.label, { marginTop: 18 }]}>{w(lang, "title").toUpperCase()}</Text>
    <Card>
      <Text style={common.muted}>{w(lang, signedIn ? "signedIn" : "signedOut")}</Text>
      {signedIn
        ? <View style={st.row}>
          <Pressable onPress={() => void showAchievements()} accessibilityRole="button" style={st.button}><Text style={st.buttonText}>{w(lang, "achievements")}</Text></Pressable>
          <Pressable onPress={() => void showLeaderboards()} accessibilityRole="button" style={st.button}><Text style={st.buttonText}>{w(lang, "leaderboards")}</Text></Pressable>
        </View>
        : <Pressable onPress={() => void signIn()} disabled={busy} accessibilityRole="button" style={[st.cta, busy && { opacity: 0.6 }]}><Text style={st.ctaText}>{w(lang, "signIn")}</Text></Pressable>}
    </Card>
  </>;
}

/** On the world board: Google's own leaderboards, for players signed in to Play Games. */
export function PlayGamesBoardsButton({ lang }: { lang: Lang }) {
  const signedIn = useSignedIn();
  if (!playGamesAvailable() || !signedIn) return null;
  return <Pressable onPress={() => void showLeaderboards()} accessibilityRole="button" style={[common.textButton, { marginTop: 8 }]}>
    <Text style={st.link}>{w(lang, "boards")} ›</Text>
  </Pressable>;
}

const st = StyleSheet.create({
  row: { flexDirection: "row", gap: 10, marginTop: 12 },
  button: { flex: 1, borderWidth: 1, borderColor: colors.gold, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  buttonText: { color: colors.gold, fontWeight: "800" },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 12 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  link: { color: colors.gold, fontWeight: "700" }
});
