// A stand-in for react-native-skia that draws nothing: it counts the native objects and calls a frame asks for, so the frame's own
// JavaScript can be timed without a graphics card (frame-bench.ts).
export const count = { objects: 0, calls: 0, sprites: 0, pictures: 0 };
export const reset = () => { count.objects = count.calls = count.sprites = count.pictures = 0; };
const made = (o) => { count.objects++; return o; };
const enumOf = () => new Proxy({}, { get: (_t, k) => String(k) });
export const BlendMode = enumOf(), FilterMode = enumOf(), MipmapMode = enumOf(), PaintStyle = enumOf(), StrokeCap = enumOf(), TileMode = enumOf();
class Paint { setAntiAlias() {} setBlendMode() {} setStyle() {} setStrokeCap() {} setAlphaf() {} setShader() { count.calls++; } setColor() { count.calls++; } setStrokeWidth() { count.calls++; } }
class RSXform { constructor(a, b, c, d) { this.set(a, b, c, d); } set(a, b, c, d) { this.a = a; this.b = b; this.c = c; this.d = d; } }
class PathBuilder { moveTo() { count.calls++; } lineTo() { count.calls++; } close() {} detach() { return made({}); } }
const effect = { makeShader: () => made({}) };
export const Skia = {
  Paint: () => made(new Paint()), RSXform: (a, b, c, d) => made(new RSXform(a, b, c, d)),
  XYWHRect: (x, y, width, height) => made({ x, y, width, height }), RRectXY: (rect, rx, ry) => made({ rect, rx, ry }), Point: (x, y) => made({ x, y }),
  Color: () => Float32Array.of(1, 1, 1, 1), Matrix: () => { const m = made({ scale: () => m }); return m; },
  Shader: { MakeRadialGradient: () => made({}), MakeLinearGradient: () => made({}) }, RuntimeEffect: { Make: () => effect },
  PathBuilder: { Make: () => made(new PathBuilder()) }, Path: { Make: () => made(new PathBuilder()) }
};
const names = ["clear", "save", "restore", "translate", "scale", "rotate", "drawRect", "drawCircle", "drawOval", "drawRRect", "drawLine", "drawPath"];
export const canvas = { drawAtlas(_image, srcs) { count.calls++; count.sprites += srcs.length; } };
for (const n of names) canvas[n] = () => { count.calls++; };
export const image = { makeShaderOptions: () => made({}) };
export default {};
