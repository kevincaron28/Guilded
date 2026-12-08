import { Pressable, Text } from "react-native";
import type { Lang } from "../../i18n";
import { common } from "../../ui/common";
import { shareLabel, shareLink } from "./share";

/** A small "Share" text button: `message` is the line above the link in the share sheet. */
export function ShareButton({ lang, message, url }: { lang: Lang; message: string; url: string }) {
  return <Pressable onPress={() => void shareLink(message, url)} accessibilityRole="button" accessibilityLabel={`${shareLabel(lang)}: ${message.split("\n")[0]}`} hitSlop={8}>
    <Text style={common.textButtonLabel}>{shareLabel(lang)}</Text>
  </Pressable>;
}
