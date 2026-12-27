// TEMPORARY (never merged): times each frame of a fight and prints it to the phone's log.
interface P { name: string; mount: number; images: number; first: number; dts: number[]; works: number[]; steps: number[]; draws: number[]; long: string[]; at: number }
export const ON = process.env.EXPO_PUBLIC_PERF === "1";
let p: P | null = null;
export const begin = (name: string) => { p = { name, mount: performance.now(), images: 0, first: 0, dts: [], works: [], steps: [], draws: [], long: [], at: 0 }; };
export const images = () => { if (p && !p.images) p.images = performance.now(); };
export const frame = (now: number, dt: number, work: number, step: number, draw: number, tick: number) => {
  if (!p) return;
  if (!p.first) p.first = performance.now();
  p.dts.push(dt); p.works.push(work); p.steps.push(step); p.draws.push(draw);
  if (dt > 100 && p.long.length < 40) p.long.push(`${Math.round(performance.now() - p.mount)}:${Math.round(dt)}@${tick}`);
};
const q = (a: number[], x: number) => { const b = [...a].sort((m, n) => m - n); return +(b[Math.min(b.length - 1, Math.floor(b.length * x))] ?? 0).toFixed(1); };
export const end = () => {
  if (!p) return;
  const secs = p.dts.reduce((a, b) => a + b, 0) / 1000, mean = (a: number[]) => +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2);
  console.log(`PERF ${JSON.stringify({ name: p.name, imagesMs: Math.round(p.images - p.mount), firstMs: Math.round(p.first - p.mount), frames: p.dts.length, fps: +(p.dts.length / Math.max(0.1, secs)).toFixed(1),
    dt50: q(p.dts, 0.5), dt95: q(p.dts, 0.95), dt99: q(p.dts, 0.99), dtMax: q(p.dts, 1), firstDts: p.dts.slice(0, 8).map((x) => Math.round(x)), js: mean(p.works), js95: q(p.works, 0.95), js99: q(p.works, 0.99), jsMax: q(p.works, 1), step: mean(p.steps), draw: mean(p.draws), long: p.long })}`);
  p = null;
};
