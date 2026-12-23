// Phone-wide preferences (page review 30, 22 December 2026): the tab the app opens on and 12- or 24-hour times.
// A tiny store, so App re-renders every screen when the clock style changes. Kept on this phone only.
import { useSyncExternalStore } from "react";
import { setClockStyle, type ClockStyle } from "./i18n";
import { readClockStyle, readStartTab, saveClockStyle, saveStartTab } from "./storage";
import { parseClock, parseStartTab, type StartTab } from "./prefsView";
export { START_TABS, parseClock, parseStartTab, type StartTab } from "./prefsView";

export interface Prefs { startTab: StartTab; clock: ClockStyle; loaded: boolean }

let prefs: Prefs = { startTab: "auto", clock: "auto", loaded: false };
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };


let loading: Promise<void> | null = null;
export function loadPrefs(): Promise<void> {
  loading ??= Promise.all([readStartTab(), readClockStyle()]).then(([tab, clock]) => {
    prefs = { startTab: parseStartTab(tab), clock: parseClock(clock), loaded: true };
    setClockStyle(prefs.clock);
    emit();
  }).catch(() => { prefs = { ...prefs, loaded: true }; emit(); });
  return loading;
}

export function setStartTab(tab: StartTab): void {
  prefs = { ...prefs, startTab: tab }; emit(); void saveStartTab(tab);
}
export function setClock(clock: ClockStyle): void {
  prefs = { ...prefs, clock }; setClockStyle(clock); emit(); void saveClockStyle(clock);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => prefs, () => prefs);
}
