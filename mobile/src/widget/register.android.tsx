import Constants from "expo-constants";
import { registerWidgetTaskHandler } from "react-native-android-widget";
import { readWidgetText } from "../storage";
import { parseWidgetData, widgetView } from "./nextRaid";
import { NEXT_RAID_WIDGET, NEXT_RAIDS_WIDGET, widgetFor } from "./NextRaidWidget";

/** The widget's background task: it redraws from the saved copy when added, resized and every 30 minutes. */
export function registerRaidWidget(): void {
  // The standalone game (APP_VARIANT=game) ships without the widget library.
  if (Constants.expoConfig?.extra?.["variant"] === "game") return;
  registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    if ((widgetInfo.widgetName !== NEXT_RAID_WIDGET && widgetInfo.widgetName !== NEXT_RAIDS_WIDGET) || widgetAction === "WIDGET_DELETED" || widgetAction === "WIDGET_CLICK") return;
    const data = parseWidgetData(await readWidgetText());
    renderWidget(widgetFor(widgetInfo.widgetName, widgetView(data)));
  });
}
