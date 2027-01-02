// The web preview draws with CanvasKit (Skia in WebAssembly). react-native-skia reads it when its module is first imported, so
// CanvasKit loads first and the game screen (which imports Skia) is imported after. The file is served from the preview's
// public folder: copy node_modules/canvaskit-wasm/bin/full/canvaskit.wasm to mobile/public/ (gitignored) first.
// The iPhone web app lives under a base path (/webapp), which Expo exposes as EXPO_BASE_URL.
import { LoadSkiaWeb } from "@shopify/react-native-skia/lib/module/web";
import type { GameScreen } from "./GameScreen";
import type { Wear } from "./looks";

let loading: Promise<typeof GameScreen> | null = null;
export const loadGame = (): Promise<typeof GameScreen> =>
  (loading ??= LoadSkiaWeb({ locateFile: (file: string) => `${process.env.EXPO_BASE_URL ?? ""}/${file}` }).then(async () => (await import("./GameScreen")).GameScreen));

/** The browser preview loads Skia itself first: nothing to get ready ahead. */
export const warmGame = async (): Promise<void> => undefined;
export const warmShop: (wear: Wear) => Promise<void> = async () => undefined;
