// react-native for frame-bench.ts: only what the drawing code reads.
export const Platform = { OS: "android", select: (o) => o.android ?? o.default };
export default { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
