// A stand-in for react-native-skia that draws nothing: it counts the native objects and calls a frame asks for, so the frame's own
// JavaScript can be timed without a graphics card (frame-bench.ts). With `trace.on` it also adds up everything it is told to draw
// (which picture, where, which colour, in which order), so two versions of the drawing code can be checked to draw the same.
export const count = { objects: 0, calls: 0, sprites: 0 };
export const trace = { on: false, hash: 0 };
export const reset = () => { count.objects = count.calls = count.sprites = 0; };
const bits = new Float64Array(1), words = new Uint32Array(bits.buffer);
const add = (n) => { bits[0] = Math.fround(n) + 0; trace.hash = Math.imul(trace.hash ^ words[0], 16777619); trace.hash = Math.imul(trace.hash ^ words[1], 16777619); };
const say = (v) => {
  if (typeof v === "number") add(v);
  else if (typeof v === "string") for (let i = 0; i < v.length; i++) add(v.charCodeAt(i));
  else if (v === null || v === undefined) add(-7);
  else if (Array.isArray(v) || ArrayBuffer.isView(v)) { add(v.length); for (const x of v) say(x); }
  else if (v.sum !== undefined) add(v.sum);
  else if (typeof v === "object") for (const x of Object.values(v)) say(x);
};
/** A native object standing for what it was made of. */
const made = (...from) => { count.objects++; if (!trace.on) return {}; const keep = trace.hash; trace.hash = 0; from.forEach(say); const sum = trace.hash; trace.hash = keep; return { sum }; };
const enumOf = () => new Proxy({}, { get: (_t, k) => String(k) });
export const BlendMode = enumOf(), FilterMode = enumOf(), MipmapMode = enumOf(), PaintStyle = enumOf(), StrokeCap = enumOf(), TileMode = enumOf();
class Paint {
  constructor() { this.s = ["", "", "", 1, null, null, 0]; }
  setAntiAlias() {} setBlendMode(m) { this.s[0] = m; } setStyle(m) { this.s[1] = m; } setStrokeCap(m) { this.s[2] = m; } setAlphaf(a) { this.s[3] = a; }
  setShader(x) { count.calls++; this.s[4] = x; } setColor(c) { count.calls++; if (trace.on) this.s[5] = Array.from(c, Math.fround); } setStrokeWidth(w) { count.calls++; this.s[6] = w; }
}
class RSXform { constructor(a, b, c, d) { this.set(a, b, c, d); } set(a, b, c, d) { this.a = a; this.b = b; this.c = c; this.d = d; } }
class PathBuilder { constructor() { this.p = []; } moveTo(x, y) { count.calls++; if (trace.on) this.p.push(0, x, y); } lineTo(x, y) { count.calls++; if (trace.on) this.p.push(1, x, y); } close() { if (trace.on) this.p.push(2); } detach() { return made(this.p); } }
const effect = { makeShader: (u) => made("dark", Array.from(u)) };
const box = (o) => { count.objects++; return o; };
export const Skia = {
  Paint: () => box(new Paint()), RSXform: (a, b, c, d) => box(new RSXform(a, b, c, d)),
  XYWHRect: (x, y, width, height) => box({ x, y, width, height }), RRectXY: (rect, rx, ry) => box({ rect, rx, ry }), Point: (x, y) => box({ x, y }),
  Color: (hex) => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return Float32Array.of(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1); },
  Matrix: () => { count.objects++; const m = { v: 1, scale: (x) => { m.v = x; return m; } }; return m; },
  Shader: { MakeRadialGradient: (...a) => made("radial", ...a), MakeLinearGradient: (...a) => made("linear", ...a) }, RuntimeEffect: { Make: () => effect },
  PathBuilder: { Make: () => box(new PathBuilder()) }, Path: { Make: () => box(new PathBuilder()) }
};
export const canvas = {
  drawAtlas(img, srcs, dsts, paint, mode, colors) {
    count.calls++; count.sprites += srcs.length;
    if (!trace.on) return;
    say(img.name); say(paint.s); say(mode);
    for (let i = 0; i < srcs.length; i++) { say(srcs[i]); say(dsts[i]); if (colors) say(colors[i]); }
  }
};
for (const n of ["clear", "save", "restore", "translate", "scale", "rotate", "drawRect", "drawCircle", "drawOval", "drawRRect", "drawLine", "drawPath"]) canvas[n] = (...a) => { count.calls++; if (trace.on) { say(n); for (const x of a) say(x instanceof Paint ? x.s : x); } };
export const image = (name) => ({ name, makeShaderOptions: (...a) => made(name, a[0], a[1], a[4]?.v) });
export default {};
