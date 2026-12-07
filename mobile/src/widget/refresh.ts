// Web and iPhone: no home-screen widget (the Android build uses refresh.android.tsx).
import type { WidgetData } from "./nextRaid";

export async function refreshRaidWidget(data: WidgetData | null): Promise<void> {
  void data;
}
