import { shopItem } from "./shop"; // the shop's frames have their own sign (shopArt.ts) or the plain studs
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { TITLES } from "../campaign/account";
import { TREES } from "../campaign/talents";
import { EARNED_TITLES, FRAMES, LOOKS } from "./cosmetics";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), "utf8");
const pictures = (source: string, folder: string) => [...source.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]!).filter((p) => p.includes(`/${folder}/`));

describe("the pictures of the free cosmetics", () => {
  const source = read("freeArt.ts");
  it("has a crest and a stud for every free frame and something behind the hero for every free look, all on disk", () => {
    const frames = pictures(source, "frames"), looks = pictures(source, "looks");
    for (const f of FRAMES.filter((x) => !x.painted && !shopItem(x.id) && x.id !== "supporter")) for (const part of ["crest", "gem"]) expect(frames.some((p) => p.endsWith(`/${f.id}-${part}.webp`)), f.id).toBe(true);
    for (const l of LOOKS.filter((x) => !x.skin)) expect(looks.some((p) => p.endsWith(`/${l.id}.webp`)), l.id).toBe(true);
    for (const p of [...frames, ...looks]) expect(existsSync(join(here, p)), p).toBe(true);
  });
  it("puts a mark on every title's scroll", () => {
    const marks = source.slice(source.indexOf("TITLE_MARK"));
    for (const id of [...EARNED_TITLES.map((x) => x.id), ...TITLES.map(([, id]) => id)]) expect(marks, id).toMatch(new RegExp(`\\b${id}: "`));
  });
});

describe("the talents' pictures", () => {
  it("name only talents and painted cards that exist", () => {
    const ids = new Set(Object.values(TREES).flatMap((trees) => trees.flatMap((x) => x.talents.map((y) => y.id)))), icons = read("../play/art.ts") + read("../campaign/featArt.ts");
    const named = [...read("../campaign/talentArt.ts").matchAll(/"(\w+\.\w+\.\w+)": "(\w+)"/g)];
    expect(named.length).toBeGreaterThan(40);
    for (const [, id, card] of named) { expect(ids.has(id!), id).toBe(true); expect(icons, card).toContain(`${card}: require(`); }
  });
});
