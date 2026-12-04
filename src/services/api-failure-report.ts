// Companion API 5xx answers reach the error log (bot audit of 2 December 2026, 5c). Every report is a
// database row and a Discord post, so they are limited here before the error report service is called:
// one per route and kind of error in 15 minutes, and 10 in an hour whatever their kind.
import { automaticDiagnostic } from "./diagnostic-privacy.js";

export const API_FAILURE_REPEAT_MS = 15 * 60_000;
export const API_FAILURE_HOURLY_MAX = 10;
const HOUR_MS = 3_600_000;

/** The route without anything a caller chose: API paths are fixed, page paths carry names and ids. */
export function apiRoute(method: string | undefined, url: string | undefined): string {
  const path = (url ?? "/").split("?")[0]!;
  const parts = path.split("/");
  const shown = path.startsWith("/api/") ? path.slice(0, 80) : parts.length > 2 ? `/${parts[1]!.slice(0, 40)}/…` : path.slice(0, 40);
  return `${method ?? "?"} ${shown}`;
}

export function createApiFailureReporter(report: (error: unknown, route: string) => unknown, now: () => number = Date.now): (error: unknown, route: string) => boolean {
  const seen = new Map<string, number>();
  let sent: number[] = [];
  return (error, route) => {
    const at = now();
    for (const [key, when] of seen) if (at - when >= API_FAILURE_REPEAT_MS) seen.delete(key);
    sent = sent.filter((when) => at - when < HOUR_MS);
    const key = `${route} ${automaticDiagnostic(error).message}`;
    if (seen.has(key) || sent.length >= API_FAILURE_HOURLY_MAX) return false;
    seen.set(key, at);
    sent.push(at);
    void report(error, route);
    return true;
  };
}
