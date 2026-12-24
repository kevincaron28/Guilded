import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// React stops a page whose later renders call more hooks than its first one. A page that shows a loading screen while the save
// is read must therefore call every hook above that early return. The co-op page broke this rule on 22 December 2026 and closed
// on "Something went wrong" each time it was opened.
const early = /^ {2}if \(.*\) return\b/;
const hook = /^ {2}(?:const [^=]+= )?use[A-Z]\w*(?:<[^(]*>)?\(/;

function hooksAfterReturn(source: string): string[] {
  const found: string[] = [];
  let returned = false, name = "";
  for (const line of source.split("\n")) {
    const fn = /^(?:export )?(?:default )?function (\w+)/.exec(line);
    if (fn) { returned = false; name = fn[1]!; } else if (early.test(line)) returned = true;
    else if (returned && hook.test(line)) found.push(`${name}: ${line.trim()}`);
  }
  return found;
}

describe("pages call their hooks before any early return", () => {
  const src = join(__dirname, "..");
  for (const file of ["coop/CoopPage.tsx", "campaign/CampaignPage.tsx", "campaign/CharacterSheet.tsx", "campaign/HallPage.tsx", "game/GameApp.tsx", "game/Hub.tsx", "game/EventPage.tsx", "game/WinterEventPage.tsx",
    "game/EndlessPage.tsx", "game/SeasonPage.tsx", "game/CodexPage.tsx", "game/StylePicker.tsx", "play/PlayTab.tsx", "play/GameScreen.tsx", "play/ResultView.tsx", "online/FriendsPage.tsx", "online/OnlineCard.tsx"]) {
    it(file, () => expect(hooksAfterReturn(readFileSync(join(src, file), "utf8"))).toEqual([]));
  }
  it("sees one when there is one", () => expect(hooksAfterReturn("function A() {\n  if (!x) return null;\n  const r = useRef(1);\n}")).toHaveLength(1));
});
