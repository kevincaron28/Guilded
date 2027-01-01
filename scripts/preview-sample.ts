// Preview only: writes the made-up season both versions draw.
import { writeFileSync } from "node:fs";
import { sampleRuns } from "./role-grade-class-check.js";
const first = ["Amber", "Borin", "Cedric", "Dara", "Elwyn", "Fenna", "Garrick", "Hilde", "Ivor", "Juna", "Kellan", "Lysa", "Maren", "Nils", "Orla", "Perrin", "Quill", "Rosk", "Selka", "Torvin", "Una", "Varek", "Wilda", "Yorick"], last = ["Sample", "Example", "Demo", "Test"];
const DUNGEONS = [[289, 48], [230, 44], [109, 40], [209, 36]] as const;
const number = new Map<string, number>(); let n = 0;
/** Six sample players per class and role, taking turns. */
const nameOf = (role: string, cls: string, i: number) => { const id = `${role}|${cls}|${i % 6}`; if (!number.has(id)) number.set(id, n++); const k = number.get(id)!; return `${first[k % first.length]} ${last[Math.floor(k / first.length) % last.length]}${k >= 96 ? " II" : ""}`; };
const turn = new Map<string, number>();
const out = DUNGEONS.flatMap(([instanceId, count], d) => sampleRuns(count, 11 + d, String(instanceId)).map((run, i) => ({ ...run, instanceId, endedAt: new Date(Date.UTC(2026, 11, 12 + Math.floor(i / 4), 10 + (i % 4) * 2, d * 12)).toISOString(),
  players: run.players.map((p) => { const t = `${p.role}|${p.class}`; turn.set(t, (turn.get(t) ?? 0) + 1); return { ...p, class: p.class!.toUpperCase(), character: nameOf(p.role!, p.class!, turn.get(t)!) }; }) })));
writeFileSync(process.argv[2]!, JSON.stringify(out));
