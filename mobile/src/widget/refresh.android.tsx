import React from "react";
import Constants from "expo-constants";
import { requestWidgetUpdate } from "react-native-android-widget";
import { saveWidgetText } from "../storage";
import { widgetView, type WidgetData } from "./nextRaid";
import { NEXT_RAID_WIDGET, NextRaidWidget } from "./NextRaidWidget";

/** Saves the copy the widget redraws from, then redraws any widget on the home screen now. */
export async function refreshRaidWidget(data: WidgetData | null): Promise<void> {
  if (Constants.expoConfig?.extra?.["variant"] === "game") return;
  await saveWidgetText(data ? JSON.stringify(data) : null);
  await requestWidgetUpdate({ widgetName: NEXT_RAID_WIDGET, renderWidget: () => <NextRaidWidget view={widgetView(data)} /> }).catch(() => {});
}
