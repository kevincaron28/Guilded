import React from "react";
import { FlexWidget, TextWidget } from "react-native-android-widget";
import type { WidgetView } from "./nextRaid";

export const NEXT_RAID_WIDGET = "NextRaid";

const GOLD = "#d5ad57";
const TEXT = "#f2ead8";
const MUTED = "#a59b86";

/** The home-screen card: tap anywhere opens the app (on the Guild tab when signed in). */
export function NextRaidWidget({ view }: { view: WidgetView }) {
  return (
    <FlexWidget clickAction="OPEN_APP" accessibilityLabel={`${view.heading}: ${view.title} ${view.when}`}
      style={{ height: "match_parent", width: "match_parent", flexDirection: "column", justifyContent: "center", padding: 14, backgroundColor: "#141512", borderRadius: 18, borderWidth: 1, borderColor: "#3a3324" }}>
      <TextWidget text={view.heading} style={{ fontSize: 11, color: GOLD, fontWeight: "bold", letterSpacing: 0.1 }} />
      <TextWidget text={view.title} maxLines={1} truncate="END" style={{ fontSize: 17, color: TEXT, fontWeight: "bold", marginTop: 4 }} />
      {view.when ? <TextWidget text={view.when} style={{ fontSize: 15, color: GOLD, marginTop: 2 }} /> : null}
      {view.status ? <TextWidget text={view.status} maxLines={1} truncate="END" style={{ fontSize: 12, color: view.answered ? TEXT : GOLD, marginTop: 4 }} /> : null}
      {view.next ? <TextWidget text={view.next} maxLines={1} truncate="END" style={{ fontSize: 11, color: MUTED, marginTop: 4 }} /> : null}
    </FlexWidget>
  );
}
