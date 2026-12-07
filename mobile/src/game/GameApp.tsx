import { View, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayTab } from "../play/PlayTab";
import { useGuild } from "../useGuild";
import { colors } from "../ui";

// The standalone Daily Dungeon Run app (APP_VARIANT=game in app.config.js, docs/plans/DAILY_DUNGEON_RUN.md section 9).
// Phase 1 shell: the same Play screen as Guilded's Play tab, full screen, with the same sign-in, so a run made here lands
// on the same daily board. The game's own menus, campaign and co-op come in the next phases.
export function GameApp({ origin }: { origin: string }) {
  const guild = useGuild(origin);
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.frame, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      <PlayTab lang={guild.lang} guild={guild} />
    </View>
  );
}

const styles = StyleSheet.create({ frame: { flex: 1, backgroundColor: colors.bg } });
