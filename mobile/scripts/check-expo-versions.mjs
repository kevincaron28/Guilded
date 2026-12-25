// The mobile check's Expo version test (quality.yml), without its false red: `expo install --check` compares with Expo's
// live list, so every patch Expo publishes turned every branch red until someone updated (16 runs, 19 to 25 December 2026).
//   - a package only behind Expo's newest patch (58.1.4 when ~58.1.5 is out): a warning on the run, and it passes;
//   - anything else (another minor or major, an exact pin like react, a version ahead, an unreadable answer): it fails, as before.
// The store and update builds still run the strict `expo install --check`.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const parts = (version) => /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? "")?.slice(1).map(Number);

/** True when the installed version only lacks the newest patch of the same minor. */
export function onlyPatchBehind({ expectedVersionOrRange, actualVersion }) {
  if (!/^[~^]/.test(expectedVersionOrRange ?? "")) return false;
  const want = parts(expectedVersionOrRange.slice(1));
  const have = parts(actualVersion);
  return Boolean(want && have) && want[0] === have[0] && want[1] === have[1] && have[2] < want[2];
}

/** What the check should say about `expo install --check --json`: { ok, behind, wrong }. */
export function judge(status, stdout) {
  let answer;
  try { answer = JSON.parse(stdout.slice(stdout.indexOf("{"))); } catch { return { ok: false, behind: [], wrong: [] }; }
  if (!Array.isArray(answer?.dependencies) || (status !== 0 && !answer.dependencies.length)) return { ok: false, behind: [], wrong: [] };
  const behind = answer.dependencies.filter(onlyPatchBehind);
  const wrong = answer.dependencies.filter((d) => !onlyPatchBehind(d));
  return { ok: !wrong.length, behind, wrong };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = spawnSync("npx", ["--no-install", "expo", "install", "--check", "--json"], { encoding: "utf8", shell: process.platform === "win32" });
  const { ok, behind, wrong } = judge(r.status, r.stdout ?? "");
  const line = (d) => `${d.packageName}@${d.actualVersion}, Expo expects ${d.expectedVersionOrRange}`;
  if (behind.length) console.log(`::warning title=Expo has newer patches::${behind.map(line).join("; ")}. Run "npx expo install --fix" in mobile/ before the next store build.`);
  for (const d of wrong) console.log(`::error title=Expo version doesn't fit::${line(d)}`);
  if (!ok && !wrong.length) console.log(`::error::Could not check the Expo versions.\n${r.stderr ?? ""}${r.stdout ?? ""}`);
  if (ok && !behind.length) console.log("Expo versions are up to date.");
  process.exit(ok ? 0 : 1);
}
