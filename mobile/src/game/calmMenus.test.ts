<<<<<<< HEAD
// The menus move calmly (motion.ts): no zoom, no spring and no loop that changes a size outside a fight.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FLOAT, PRESS, RISE } from "./motion";

vi.mock("react-native-reanimated", () => ({ Easing: {}, FadeIn: {}, FadeInDown: {} }));

const src = new URL("../", import.meta.url);
const pages = ["game", "campaign", "play", "ads"].flatMap((d) => readdirSync(new URL(`${d}/`, src)).filter((f) => f.endsWith(".tsx")).map((f) => `${d}/${f}`));
/** What shows over a running fight keeps its hits, counts and shouts. */
=======
// The menus and the words over a fight move calmly (motion.ts): no zoom, no spring, and outside a fight no loop that changes a size.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FLOAT, POP_FROM, PRESS, RISE } from "./motion";

vi.mock("react-native-reanimated", () => ({ Easing: {}, FadeIn: {}, FadeInDown: {}, Keyframe: class {} }));

const src = new URL("../", import.meta.url);
const pages = ["game", "campaign", "play", "ads"].flatMap((d) => readdirSync(new URL(`${d}/`, src)).filter((f) => f.endsWith(".tsx")).map((f) => `${d}/${f}`));
/** The PULL button beats when it is charged. */
>>>>>>> trash-pull-calm-menus
const FIGHT = ["play/GameScreen.tsx", "play/BlitzHud.tsx"];
const read = (f: string) => readFileSync(new URL(f, src), "utf8");

describe("calm menus", () => {
  it("barely moves", () => {
    expect(PRESS).toBeGreaterThanOrEqual(0.98);
    expect(Math.max(FLOAT, RISE)).toBeLessThanOrEqual(8);
<<<<<<< HEAD
  });
  it.each(pages.filter((f) => !FIGHT.includes(f)))("%s has no zoom, spring or bounce", (f) => {
=======
    expect(POP_FROM).toBeGreaterThanOrEqual(0.7);
  });
  it.each(pages)("%s has no zoom, spring or bounce", (f) => {
>>>>>>> trash-pull-calm-menus
    expect(read(f)).not.toMatch(/ZoomIn|ZoomOut|BounceIn|springify|withSpring|Easing\.(back|elastic|bounce)/);
  });
  it.each(pages.filter((f) => !FIGHT.includes(f)))("%s changes no size in a loop", (f) => {
    // an animated style that scales is fine for a thing thrown once (the coins of a won fight), never with a value that repeats
    const text = read(f), loops = [...text.matchAll(/(\w+)\.value = [^\n]*withRepeat/g)].map((m) => m[1]);
    for (const v of loops) expect(text).not.toMatch(new RegExp(`scale[XY]?: [^}\\n]*\\b${v}\\.value`));
  });
  it.each(pages)("%s: a pressed button gives only a little", (f) => {
    for (const m of read(f).matchAll(/pressed && \{ transform: \[\{ scale: ([^ }]+)/g)) expect(m[1]).toBe("PRESS");
  });
});
