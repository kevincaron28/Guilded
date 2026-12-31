// What a hero look (cosmetics.ts LOOKS) puts behind the hero: flames, ice or starlight in the look's colours, still, a little
// wider than the hero. Its colour over the hero stays light, so the painting shows through.
import { Image, View } from "react-native";
import { LOOK_AURA } from "./freeArt";

/** How much of a look's strength the colour over the hero keeps, now that the look also has a picture. */
export const WASH = 0.55;

export function LookAura({ look, size }: { look: { id: string; skin?: string } | null | undefined; size: number }) {
  const art = look && !look.skin ? LOOK_AURA[look.id] : undefined, big = Math.round(size * 1.18);
  if (!art) return null;
  return <View pointerEvents="none" style={{ position: "absolute", left: (size - big) / 2, top: (size - big) / 2 }}><Image source={art} style={{ width: big, height: big }} /></View>;
}
