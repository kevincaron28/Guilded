// The web preview draws with CanvasKit (Skia in WebAssembly). react-native-skia reads it when its module is first imported, so
// CanvasKit loads first and the game screen (which imports Skia) is imported after. The file is served from the preview's
// public folder: copy node_modules/canvaskit-wasm/bin/full/canvaskit.wasm to mobile/public/ (gitignored) first.
import { LoadSkiaWeb } from "@shopify/react-native-skia/lib/module/web";
import type { GameScreen } from "./GameScreen";

let loading: Promise<typeof GameScreen> | null = null;
export const loadGame = (): Promise<typeof GameScreen> =>
  (loading ??= LoadSkiaWeb({ locateFile: (file: string) => `/${file}` }).then(async () => (await import("./GameScreen")).GameScreen));
