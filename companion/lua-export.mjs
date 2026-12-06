import { readSavedText } from "./saved-file.mjs";
import { parseAddonExportText } from "./lua-export-content.mjs";
import { parseOffThread } from "./off-thread.mjs";
export { parseAddonExportText } from "./lua-export-content.mjs";
export async function readAddonExport(path, realm) {
  const text = await readSavedText(path);
  return parseOffThread("addonExport", [text, realm], () => parseAddonExportText(text, realm));
}
