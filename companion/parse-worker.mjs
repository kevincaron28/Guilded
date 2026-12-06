// The worker side of off-thread.mjs: one task per thread. Imported on the main thread (the packaged self-test imports every
// engine module) it does nothing.
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { parseSavedFiles, savedIdentityFrom } from "./addon-files.mjs";
import { parseAddonExportText } from "./lua-export-content.mjs";
import { personalPayloadFrom } from "./personal-runs-content.mjs";
import { sheetFiles } from "./sheet-export.mjs";
import { WORKER_MARKER } from "./off-thread.mjs";

export const TASKS = { savedFiles: parseSavedFiles, identity: savedIdentityFrom, addonExport: parseAddonExportText, personal: personalPayloadFrom, sheets: sheetFiles };

const job = isMainThread ? null : workerData?.[WORKER_MARKER];
if (job) {
  let answer;
  try { answer = { ok: true, value: TASKS[job.task](...job.args) }; }
  catch (error) {
    // Only plain fields cross the thread: the message, and the flags the engine reads.
    const fields = Object.fromEntries(Object.entries(error).filter(([, value]) => ["string", "number", "boolean"].includes(typeof value)));
    answer = { ok: false, error: { ...fields, name: error.name, message: error.message } };
  }
  parentPort.postMessage(answer);
}
