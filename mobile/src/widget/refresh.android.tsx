import Constants from "expo-constants";
import { requestWidgetUpdate } from "react-native-android-widget";
import { saveWidgetText } from "../storage";
import { widgetView, type WidgetData } from "./nextRaid";
import { NEXT_RAID_WIDGET, NEXT_RAIDS_WIDGET, widgetFor } from "./NextRaidWidget";

/** Saves the copy the widget redraws from, then redraws any widget on the home screen now. */
export async function refreshRaidWidget(data: WidgetData | null): Promise<void> {
  if (Constants.expoConfig?.extra?.["variant"] === "game") return;
  await saveWidgetText(data ? JSON.stringify(data) : null);
  const view = widgetView(data);
  // Both sizes; a build without the bigger one in app.json just has none of it to redraw.
  for (const widgetName of [NEXT_RAID_WIDGET, NEXT_RAIDS_WIDGET]) {
    await requestWidgetUpdate({ widgetName, renderWidget: () => widgetFor(widgetName, view) }).catch(() => {});
  }
}
