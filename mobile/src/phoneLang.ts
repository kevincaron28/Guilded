import { I18nManager, Platform } from "react-native";
import type { Lang } from "./i18n";

// The phone's own language, read without a native module (so it can ship as an over-the-air update).

/** French for any French locale ("fr", "fr-CA", "fr_FR"); English for everything else. */
export const langOfTag = (tag: unknown): Lang => typeof tag === "string" && /^fr($|[-_])/i.test(tag) ? "fr" : "en";

function phoneTag(): unknown {
  // Android says it through React Native's own I18nManager; Intl covers iOS and the web preview.
  try {
    const native = Platform.OS === "android" ? (I18nManager.getConstants() as { localeIdentifier?: unknown }).localeIdentifier : null;
    if (typeof native === "string" && native) return native;
  } catch { /* fall through to Intl */ }
  try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return null; }
}

export const phoneLang = (): Lang => langOfTag(phoneTag());
