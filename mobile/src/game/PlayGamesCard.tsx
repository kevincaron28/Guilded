// Google Play Games in Trash Pull's menus: Settings shows whether the player is signed in (with a button when not) and
// opens the achievements and leaderboards; the world board opens Google's boards. Hidden wherever Play Games is not
// available (the web preview, iPhone, a build without a Play Games project).
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Lang } from "../i18n";
import { GoldButton, Panel, SectionTitle, say } from "./gameKit";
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
    <SectionTitle>{w(lang, "title")}</SectionTitle>
    <Panel style={{ gap: 10 }}>
      <Text style={say.body}>{w(lang, signedIn ? "signedIn" : "signedOut")}</Text>
      {signedIn ? <View style={{ flexDirection: "row", gap: 8 }}>
        <GoldButton quiet label={w(lang, "achievements")} room={130} onPress={() => void showAchievements()} style={{ flex: 1 }} />
        <GoldButton quiet label={w(lang, "leaderboards")} room={130} onPress={() => void showLeaderboards()} style={{ flex: 1 }} />
      </View> : <GoldButton label={w(lang, "signIn")} disabled={busy} onPress={() => void signIn()} />}
    </Panel>
  </>;
}

/** On the world board: Google's own leaderboards, for players signed in to Play Games. */
export function PlayGamesBoardsButton({ lang }: { lang: Lang }) {
  const signedIn = useSignedIn();
  if (!playGamesAvailable() || !signedIn) return null;
  return <GoldButton quiet label={w(lang, "boards")} onPress={() => void showLeaderboards()} />;
}
