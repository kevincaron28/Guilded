import React from "react";
import { FlexWidget, TextWidget } from "react-native-android-widget";
import type { WidgetView } from "./nextRaid";

export const NEXT_RAID_WIDGET = "NextRaid";
/** Page review 35 (23 Dec 2026): the taller widget with the next three raids. Needs a build whose app.json lists it. */
export const NEXT_RAIDS_WIDGET = "NextRaids";

const GOLD = "#d5ad57";
const TEXT = "#f2ead8";
const MUTED = "#a59b86";
const LINE = "#3a3324";

const box = (unanswered: boolean) => ({ height: "match_parent" as const, width: "match_parent" as const, flexDirection: "column" as const, justifyContent: "center" as const, padding: 14,
  backgroundColor: "#141512" as const, borderRadius: 18, borderWidth: unanswered ? 2 : 1, borderColor: (unanswered ? GOLD : LINE) as `#${string}` });

/** The home-screen card. A tap opens the raid's sign-up in the app (page review 35); a raid I haven't answered has a gold edge. */
export function NextRaidWidget({ view }: { view: WidgetView }) {
  const unanswered = view.rows.length > 0 && !view.answered;
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: view.link }} accessibilityLabel={`${view.heading}: ${view.title} ${view.when}`} style={box(unanswered)}>
      <TextWidget text={view.heading} style={{ fontSize: 11, color: GOLD, fontWeight: "bold", letterSpacing: 0.1 }} />
      <TextWidget text={view.title} maxLines={1} truncate="END" style={{ fontSize: 17, color: TEXT, fontWeight: "bold", marginTop: 4 }} />
      {view.when ? <TextWidget text={view.when} style={{ fontSize: 15, color: GOLD, marginTop: 2 }} /> : null}
      {view.status ? <TextWidget text={view.status} maxLines={1} truncate="END" style={{ fontSize: 12, color: view.answered ? TEXT : GOLD, marginTop: 4 }} /> : null}
      {view.who ? <TextWidget text={view.who} maxLines={1} truncate="END" style={{ fontSize: 11, color: MUTED, marginTop: 3 }} /> : null}
      {view.next ? <TextWidget text={view.next} maxLines={1} truncate="END" style={{ fontSize: 11, color: MUTED, marginTop: 4 }} /> : null}
      {view.old ? <TextWidget text={view.old} maxLines={1} truncate="END" style={{ fontSize: 10, color: MUTED, marginTop: 4 }} /> : null}
    </FlexWidget>
  );
}

/** The bigger widget: up to three raids, each with its time and my answer. */
export function NextRaidsWidget({ view }: { view: WidgetView }) {
  const unanswered = view.rows.some((row) => !row.answered);
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: view.link }} accessibilityLabel={`${view.heading}: ${view.rows.map((row) => `${row.title} ${row.when}`).join(", ") || view.title}`}
      style={{ ...box(unanswered), justifyContent: "flex-start" }}>
      <TextWidget text={view.rows.length > 1 ? view.heading.replace(/RAID$/, "RAIDS") : view.heading} style={{ fontSize: 11, color: GOLD, fontWeight: "bold", letterSpacing: 0.1 }} />
      {view.rows.length === 0 ? <TextWidget text={view.title} maxLines={1} truncate="END" style={{ fontSize: 16, color: TEXT, fontWeight: "bold", marginTop: 6 }} /> : null}
      {view.rows.length === 0 && view.status ? <TextWidget text={view.status} maxLines={2} truncate="END" style={{ fontSize: 12, color: MUTED, marginTop: 4 }} /> : null}
      {view.rows.map((row, index) => (
        <FlexWidget key={`${index}`} style={{ flexDirection: "column", marginTop: index === 0 ? 6 : 8, width: "match_parent" }}>
          <TextWidget text={row.title} maxLines={1} truncate="END" style={{ fontSize: index === 0 ? 16 : 14, color: TEXT, fontWeight: "bold" }} />
          <TextWidget text={`${row.when} · ${row.status}`} maxLines={1} truncate="END" style={{ fontSize: 12, color: row.answered ? MUTED : GOLD, marginTop: 1 }} />
        </FlexWidget>
      ))}
      {view.who ? <TextWidget text={view.who} maxLines={1} truncate="END" style={{ fontSize: 11, color: MUTED, marginTop: 6 }} /> : null}
      {view.old ? <TextWidget text={view.old} maxLines={1} truncate="END" style={{ fontSize: 10, color: MUTED, marginTop: 4 }} /> : null}
    </FlexWidget>
  );
}

/** Draws the right widget for its name. */
export function widgetFor(name: string, view: WidgetView) {
  return name === NEXT_RAIDS_WIDGET ? <NextRaidsWidget view={view} /> : <NextRaidWidget view={view} />;
}
