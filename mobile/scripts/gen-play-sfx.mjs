// The Daily Dungeon Run's sounds (docs/plans/DAILY_DUNGEON_RUN.md, section 7): short original effects synthesized here, written
// as 16-bit mono WAV files at 22,050 Hz. Played with expo-audio by mobile/src/play/sound.ts.
// Run from the repo root after a change: node mobile/scripts/gen-play-sfx.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "play", "sfx");

let seed = 1234567;
const noise = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed / 4294967296) * 2 - 1; };
const TAU = Math.PI * 2;

/** Render `seconds` of audio from f(t, i) into a Float32Array. */
function render(seconds, f) {
  const n = Math.round(seconds * RATE), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f(i / RATE, i, n);
  return out;
}
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
/** A one-pole low-pass over a buffer. */
function lowpass(buf, cutoff) {
  const k = 1 - Math.exp((-TAU * cutoff) / RATE);
  let y = 0;
  for (let i = 0; i < buf.length; i++) { y += k * (buf[i] - y); buf[i] = y; }
  return buf;
}
function highpass(buf, cutoff) {
  const k = Math.exp((-TAU * cutoff) / RATE);
  let x0 = 0, y = 0;
  for (let i = 0; i < buf.length; i++) { const x = buf[i]; y = k * (y + x - x0); x0 = x; buf[i] = y; }
  return buf;
}
const mix = (...bufs) => { const n = Math.max(...bufs.map((b) => b.length)), out = new Float32Array(n); for (const b of bufs) for (let i = 0; i < b.length; i++) out[i] += b[i]; return out; };
const gain = (buf, g) => { for (let i = 0; i < buf.length; i++) buf[i] *= g; return buf; };
const delay = (buf, seconds, n = 1) => { const d = Math.round(seconds * RATE), out = new Float32Array(buf.length + d * n); out.set(buf, d * n); return out; };
/** A small room: a few decaying echoes. */
function room(buf, size = 0.06, fb = 0.35, taps = 5) {
  const d = Math.round(size * RATE), out = new Float32Array(buf.length + d * taps);
  out.set(buf);
  for (let k = 1; k <= taps; k++) { const g = Math.pow(fb, k); for (let i = 0; i < buf.length; i++) out[i + d * k] += buf[i] * g * (k % 2 ? 0.9 : 1); }
  return lowpass(out, 6000);
}
function normalize(buf, peak = 0.9, fades = true) {
  let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v));
  if (m > 0) gain(buf, peak / m);
  // 4 ms fades so nothing clicks
  const f = fades ? Math.round(0.004 * RATE) : 0;
  for (let i = 0; i < f && i < buf.length; i++) { buf[i] *= i / f; buf[buf.length - 1 - i] *= i / f; }
  return buf;
}
function wav(buf) {
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(buf[i] * 32767))), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8); head.write("fmt ", 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
const tone = (freq, seconds, shape = "sine", a = 0.005, d = 0.2, glide = 0) => {
  let ph = 0;
  return render(seconds, (t) => {
    const f = freq * Math.pow(2, (glide * t) / seconds);
    ph += (TAU * f) / RATE;
    const s = shape === "sine" ? Math.sin(ph) : shape === "saw" ? ((ph / TAU) % 1) * 2 - 1 : shape === "square" ? (Math.sin(ph) >= 0 ? 0.6 : -0.6) : Math.asin(Math.sin(ph)) * (2 / Math.PI);
    return s * env(t, a, d);
  });
};
const noiseBurst = (seconds, a, d) => render(seconds, (t) => noise() * env(t, a, d));

const SOUNDS = {
  // a blade swing landing: a filtered noise swish with a low thump
  hit: () => mix(highpass(lowpass(noiseBurst(0.12, 0.002, 0.03), 4200), 600), gain(tone(140, 0.1, "sine", 0.001, 0.03, -1), 0.8)),
  // a monster falls: a soft pop and a downward chirp
  kill: () => mix(gain(tone(520, 0.16, "triangle", 0.002, 0.05, -1.6), 0.7), gain(lowpass(noiseBurst(0.08, 0.001, 0.02), 2500), 0.5)),
  // shard pick-ups: bright bell pings, three pitches so a stream of them sounds like a little melody
  shard0: () => room(mix(tone(1568, 0.22, "sine", 0.001, 0.07), gain(tone(3136, 0.12, "sine", 0.001, 0.03), 0.3)), 0.03, 0.25, 3),
  shard1: () => room(mix(tone(1760, 0.22, "sine", 0.001, 0.07), gain(tone(3520, 0.12, "sine", 0.001, 0.03), 0.3)), 0.03, 0.25, 3),
  shard2: () => room(mix(tone(2093, 0.22, "sine", 0.001, 0.07), gain(tone(4186, 0.12, "sine", 0.001, 0.03), 0.3)), 0.03, 0.25, 3),
  // the hero is hurt: a heavy low thud with grit
  hurt: () => mix(tone(90, 0.3, "sine", 0.002, 0.09, -1), gain(lowpass(noiseBurst(0.18, 0.001, 0.05), 900), 0.9), gain(tone(180, 0.2, "square", 0.001, 0.04, -1), 0.25)),
  // level up: a rising arpeggio with shimmer
  levelup: () => room(mix(...[523, 659, 784, 1047, 1319].map((f, i) => delay(gain(tone(f, 0.5, "triangle", 0.004, 0.18), 0.6), i * 0.06)), delay(gain(tone(2093, 0.6, "sine", 0.01, 0.25), 0.25), 0.3)), 0.07, 0.35, 4),
  // a card is chosen
  pick: () => room(mix(tone(880, 0.25, "triangle", 0.002, 0.08), delay(tone(1320, 0.25, "triangle", 0.002, 0.1), 0.05)), 0.05, 0.3, 3),
  // a soft UI tick
  tap: () => gain(tone(1200, 0.05, "sine", 0.001, 0.012), 0.6),
  // whoosh of the cards sliding in
  whoosh: () => highpass(lowpass(render(0.35, (t) => noise() * Math.sin((Math.PI * t) / 0.35) ** 2), 3000), 300),
  // the boss arrives: a low brass horn with vibrato and a drum
  horn: () => {
    let ph = 0;
    const brass = render(2.0, (t) => { const f = 73.4 * (1 + 0.01 * Math.sin(TAU * 5.5 * t)) * (t < 0.15 ? 0.94 + 0.4 * t : 1); ph += (TAU * f) / RATE; let s = 0; for (let h = 1; h <= 8; h++) s += Math.sin(ph * h) / h; return s * env(t, 0.18, 0.9) * (t > 1.6 ? (2 - t) / 0.4 : 1); });
    const drum = mix(tone(55, 1.0, "sine", 0.002, 0.25, -0.5), gain(lowpass(noiseBurst(0.6, 0.001, 0.12), 400), 0.8));
    return room(mix(lowpass(brass, 1400), drum), 0.11, 0.45, 6);
  },
  // an elite's chest opens
  chest: () => room(mix(...[784, 988, 1175, 1568, 1976].map((f, i) => delay(gain(tone(f, 0.3, "sine", 0.002, 0.1), 0.5), i * 0.04)), gain(highpass(noiseBurst(0.4, 0.01, 0.12), 5000), 0.3)), 0.05, 0.3, 4),
  // the run is won
  victory: () => room(mix(
    ...[[523, 0], [659, 0.12], [784, 0.24], [1047, 0.42]].map(([f, at]) => delay(gain(tone(f, 0.9, "saw", 0.01, 0.35), 0.35), at)),
    delay(gain(lowpass(tone(1047, 1.4, "saw", 0.02, 0.7), 2400), 0.4), 0.42),
    delay(gain(tone(130.8, 1.6, "triangle", 0.02, 0.6), 0.6), 0.42)
  ), 0.09, 0.4, 6),
  // the hero falls
  defeat: () => room(mix(...[[392, 0], [349, 0.25], [311, 0.5], [262, 0.8]].map(([f, at]) => delay(gain(lowpass(tone(f, 1.0, "saw", 0.02, 0.4), 1200), 0.4), at)), delay(gain(tone(65, 1.6, "sine", 0.01, 0.6), 0.6), 0.8)), 0.1, 0.45, 6),
  // Trash Pull's PULL: the crowd is dragged in (a rising suck of air), then the heap blows up (a deep blast with grit)
  suck: () => mix(highpass(lowpass(render(0.5, (t) => noise() * (t / 0.5) ** 2), 2600), 260), gain(tone(90, 0.5, "saw", 0.3, 0.3, 2), 0.35)),
  boom: () => room(mix(tone(62, 0.9, "sine", 0.002, 0.26, -1), gain(lowpass(noiseBurst(0.7, 0.001, 0.16), 1400), 1.1), gain(highpass(noiseBurst(0.12, 0.001, 0.03), 2500), 0.5), gain(tone(124, 0.35, "square", 0.001, 0.07, -1.2), 0.3)), 0.08, 0.35, 4),
  // the PULL is charged: two quick bright notes
  ready: () => room(mix(tone(784, 0.2, "triangle", 0.002, 0.07), delay(tone(1175, 0.35, "triangle", 0.002, 0.14), 0.08)), 0.05, 0.3, 3),
  // the 3-2-1 before play resumes
  beep: () => gain(tone(660, 0.14, "square", 0.002, 0.05), 0.5),
  go: () => room(gain(tone(990, 0.3, "square", 0.002, 0.12), 0.5), 0.05, 0.3, 3),
  // a dark loop under the run: a low drone with a slow pulse and a few faint bells, 8 seconds, seamless
  ambient: () => {
    const seconds = 8, n = seconds * RATE;
    const drone = render(seconds, (t) => {
      const a = Math.sin(TAU * 55 * t) * 0.5 + Math.sin(TAU * 82.5 * t) * 0.25 + Math.sin(TAU * 110.25 * t) * 0.12;
      return a * (0.6 + 0.4 * Math.sin(TAU * (t / seconds) * 2));
    });
    const wind = lowpass(render(seconds, (t) => noise() * (0.5 + 0.5 * Math.sin(TAU * (t / seconds)))), 500);
    const pulse = render(seconds, (t) => { const beat = t % 2; return Math.sin(TAU * 49 * beat) * Math.exp(-beat / 0.18) * 0.8; });
    const bells = new Float32Array(n);
    for (const [f, at] of [[622, 1.0], [466, 3.1], [698, 5.2], [523, 6.6]]) {
      const b = tone(f, 1.2, "sine", 0.005, 0.5);
      const s = Math.round(at * RATE);
      for (let i = 0; i < b.length; i++) bells[(s + i) % n] += b[i] * 0.12;
    }
    return mix(gain(drone, 0.5), gain(wind, 0.5), gain(pulse, 0.6), bells);
  },
  // ---- each hero's own weapon (Trash Pull, heft.ts): the heavy ones low and long, the light ones short and high ----
  // a two-handed cut: a slow swish that ends in a deep, gritty blow
  cast_warrior: () => mix(highpass(lowpass(render(0.16, (t) => noise() * Math.sin((Math.PI * t) / 0.16) ** 2), 1900), 220),
    delay(mix(tone(78, 0.34, "sine", 0.002, 0.1, -1), gain(lowpass(noiseBurst(0.16, 0.001, 0.04), 1100), 0.9), gain(tone(210, 0.12, "square", 0.001, 0.025, -1), 0.3)), 0.07)),
  // a hammer of light: a dull blow with a bell in it
  cast_paladin: () => room(mix(gain(tone(110, 0.24, "sine", 0.002, 0.07, -0.8), 0.9), gain(tone(659, 0.42, "sine", 0.003, 0.14), 0.4), gain(tone(988, 0.36, "sine", 0.003, 0.1), 0.22)), 0.05, 0.3, 3),
  // a big bow: the string's snap, the wood's knock, the shaft leaving
  cast_hunter: () => mix(gain(tone(196, 0.2, "saw", 0.001, 0.045, -0.4), 0.55), gain(tone(98, 0.16, "sine", 0.001, 0.05), 0.8), delay(gain(highpass(lowpass(noiseBurst(0.14, 0.004, 0.04), 5200), 1200), 0.5), 0.02)),
  // two quick thin cuts
  cast_rogue: () => { const cut = () => highpass(lowpass(render(0.06, (t) => noise() * Math.sin((Math.PI * t) / 0.06) ** 2), 7500), 2200); return mix(cut(), delay(gain(cut(), 0.8), 0.06)); },
  // a soft high chime
  cast_priest: () => room(mix(gain(tone(1047, 0.3, "sine", 0.012, 0.1), 0.6), delay(gain(tone(1319, 0.28, "sine", 0.01, 0.1), 0.4), 0.04)), 0.05, 0.3, 3),
  // a crack of lightning with a rumble under it
  cast_shaman: () => mix(render(0.2, (t) => noise() * env(t, 0.001, 0.05) * (Math.sin(TAU * 57 * t + 3 * Math.sin(TAU * 23 * t)) > 0 ? 1 : 0.2)), gain(tone(70, 0.3, "sine", 0.004, 0.1, -0.5), 0.8)),
  // a puff of fire: air catching light
  cast_mage: () => mix(lowpass(render(0.24, (t) => noise() * env(t, 0.03, 0.06)), 1500), gain(tone(330, 0.16, "sine", 0.01, 0.05, 0.8), 0.35)),
  // a curse: a low breath that sinks
  cast_warlock: () => room(mix(gain(tone(165, 0.36, "triangle", 0.05, 0.12, -0.7), 0.7), gain(tone(174, 0.36, "triangle", 0.05, 0.12, -0.7), 0.5), gain(lowpass(render(0.3, (t) => noise() * env(t, 0.08, 0.08)), 700), 0.5)), 0.06, 0.35, 3),
  // claws: three quick rips over a thump
  cast_druid: () => mix(gain(tone(92, 0.2, "sine", 0.002, 0.06, -0.8), 0.9), ...[0, 0.028, 0.056].map((at) => delay(gain(highpass(lowpass(noiseBurst(0.07, 0.002, 0.018), 3600), 900), 0.6), at)))
};

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2); // names to write (all of them when none is given)
for (const [name, make] of Object.entries(SOUNDS)) {
  if (only.length && !only.includes(name)) continue;
  const buf = normalize(make(), name === "ambient" ? 0.5 : 0.85, name !== "ambient");
  // the ambient loop keeps its exact length so it loops without a gap
  writeFileSync(join(OUT, `${name}.wav`), wav(name === "ambient" ? buf.subarray(0, 8 * RATE) : buf));
}
console.log(`wrote ${Object.keys(SOUNDS).length} sounds`);
