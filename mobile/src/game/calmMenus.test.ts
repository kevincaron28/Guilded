// The menus and the words over a fight move calmly (motion.ts): no zoom, no spring, and outside a fight no loop that changes a size.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { COME_IN, FLOAT, POP_FROM, POP_MS, PRESS, RISE, pop, rise } from "./motion";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("react-native-reanimated", () => ({ Easing: {}, FadeIn: { duration: (ms: number) => ({ ms, delay: (wait: number) => ({ ms, wait }) }) }, FadeInDown: {}, Keyframe: class {} }));

const src = new URL("../", import.meta.url);
const pages = ["game", "campaign", "play", "ads"].flatMap((d) => readdirSync(new URL(`${d}/`, src)).filter((f) => f.endsWith(".tsx")).map((f) => `${d}/${f}`));
/** The PULL button beats when it is charged. */
const FIGHT = ["play/GameScreen.tsx", "play/BlitzHud.tsx"];
const read = (f: string) => readFileSync(new URL(f, src), "utf8");

describe("calm menus", () => {
  it("barely moves", () => {
    expect(PRESS).toBeGreaterThanOrEqual(0.98);
    expect(Math.max(FLOAT, RISE)).toBeLessThanOrEqual(8);
    expect(POP_FROM).toBeGreaterThanOrEqual(0.7);
  });
  it("only fades in a browser, where anything else would leave the page's flow", () => {
    expect(rise(80)).toEqual({ ms: COME_IN, wait: 80 });
    expect(pop()).toMatchObject({ ms: POP_MS });
  });
  it.each(pages)("%s has no zoom, spring or bounce", (f) => {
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
