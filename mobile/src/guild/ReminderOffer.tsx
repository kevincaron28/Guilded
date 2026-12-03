import { Linking, Pressable, Text, View } from "react-native";
import { t, type Lang } from "../i18n";
import type { ReminderSync } from "../notify";
import { common } from "../ui/common";

/**
 * Under the raid just answered "I'm in", once: turn on the on-phone reminders without finding the Alerts tab. Android asks
 * for the notification permission only after the member says yes here.
 */
export function ReminderOffer({ lang, on, sync, onAnswer }: { lang: Lang; on: boolean; sync: ReminderSync | null; onAnswer: (yes: boolean) => void }) {
  if (!on) return <View style={common.hero}>
    <Text style={common.heroTitle}>{t(lang, "remindMe")}</Text>
    <Text style={common.muted}>{t(lang, "remindOfferBody")}</Text>
    <Pressable onPress={() => onAnswer(true)} accessibilityRole="button" style={common.primary}><Text style={common.primaryText}>{t(lang, "remindOfferYes")}</Text></Pressable>
    <Pressable onPress={() => onAnswer(false)} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{t(lang, "remindOfferNo")}</Text></Pressable>
  </View>;
  if (!sync) return null;
  if (sync.error) return <Text accessibilityRole="alert" style={common.error}>{t(lang, "alertsFailed")}</Text>;
  if (!sync.granted) return <View style={{ gap: 8 }}>
    <Text accessibilityRole="alert" style={common.error}>{t(lang, "alertsDenied")}</Text>
    <Pressable onPress={() => void Linking.openSettings().catch(() => {})} accessibilityRole="button" style={common.secondary}><Text style={common.secondaryText}>{t(lang, "openSettings")}</Text></Pressable>
  </View>;
  return <Text style={common.muted} accessibilityLiveRegion="polite">{t(lang, "remindOfferOn")}</Text>;
}
