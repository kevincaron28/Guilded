// Parses the WoW saved files on a worker thread, so a large file never freezes the companion window.
//
// PARSE_IN_WORKER is the switch. It stays off until after the 9 December raid night; off means every parse runs where it
// always did. When it is on and the worker itself cannot run (it does not start, or it dies), the parse runs here as before.
// An error the parser raises (a damaged file, a limit) comes back with its message, code and flags, and is not retried.
import { Worker } from "node:worker_threads";

export const PARSE_IN_WORKER = false;
export const WORKER_MARKER = "guilded-parse";

const defaults = () => ({ enabled: PARSE_IN_WORKER, entry: new URL("./parse-worker.mjs", import.meta.url), onFallback: null });
let settings = defaults();

/** Tests only: override the switch or the worker file; no argument restores the defaults. */
export function configureOffThread(overrides) {
  settings = overrides ? { ...settings, ...overrides } : defaults();
}

/** Runs the parser `task` on `args`: on a worker when the switch is on, else `inline()`. */
export async function parseOffThread(task, args, inline) {
  if (!settings.enabled) return inline();
  let answer;
  try { answer = await askWorker(task, args); }
  catch (error) {
    settings.onFallback?.(error);
    return inline();
  }
  if (answer.ok) return answer.value;
  throw Object.assign(new Error(answer.error.message), answer.error);
}

// Resolves with the worker's answer; rejects only when the worker gave none.
function askWorker(task, args) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(settings.entry, { workerData: { [WORKER_MARKER]: { task, args } } });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`The parser thread stopped without an answer (code ${code}).`)));
  });
}
