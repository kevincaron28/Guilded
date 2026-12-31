// A hero as large as life with what the shop gave it: the outfit, the wings behind the shoulders and the companion at its feet.
// The home, the shop and the win screen all draw it from here, so a piece looks the same everywhere. It holds still by itself: a
// page that wants the slow breathing wraps it (gameKit.tsx useBreath).
import { Image, View } from "react-native";
import type { HeroId } from "../play/engine";
import { PET_MOVES } from "../play/looks";
import { HERO_ART } from "./gameKit";
import { rgb, type LookDef } from "./cosmetics";
import { shopItem, type Outfit } from "./shop";
import { SHOP_ART } from "./shopArt";
import { CrownOn } from "./CrownArt";


/** A set's picture is this much larger than the plain hero's (scripts/gen-shop-art.py BOX): the body stays the same size. */
export const SET_BOX = 1.2;
const WINGS = 1.62, WINGS_TALL = 0.72, PET = 0.46, PET_TALL = 0.76;

export function HeroFigure({ hero, size, outfit, look, strike, plain, plainName }: { hero: HeroId; size: number; outfit: Outfit; look?: LookDef | null; /** The striking pose (the win screen). */ strike?: boolean; /** The hero's own picture when it wears no outfit, if not the usual one. */ plain?: number; /** The name of that picture in crownSpots.ts, for the crown. */ plainName?: string }) {
  const set = outfit.set ? SHOP_ART[strike ? `${outfit.set}-atk` : outfit.set] : undefined;
  const wings = outfit.back ? SHOP_ART[outfit.back] : undefined, pet = outfit.pet ? SHOP_ART[outfit.pet] : undefined;
  const big = size * SET_BOX, wide = size * (strike ? 1.42 : WINGS), small = size * PET;
  return <View style={{ width: size, height: size }} pointerEvents="none">
    {wings ? <Image source={wings} style={{ position: "absolute", width: wide, height: wide * WINGS_TALL, left: (size - wide) / 2, top: size * (strike ? 0.03 : -0.16) }} resizeMode="contain" /> : null}
    {set ? <Image source={set} style={{ position: "absolute", width: big, height: big, left: (size - big) / 2, bottom: 0 }} resizeMode="contain" /> : <>
      <Image source={plain ?? HERO_ART[hero]} style={{ width: size, height: size }} resizeMode="contain" />
      {look ? <Image source={HERO_ART[hero]} style={{ position: "absolute", width: size, height: size, tintColor: rgb(look.tint), opacity: look.strength }} resizeMode="contain" /> : null}
    </>}
    {outfit.crown ? set ? <View style={{ position: "absolute", width: big, height: big, left: (size - big) / 2, bottom: 0 }}><CrownOn on={`${outfit.set}${strike ? "!" : ""}`} box={big} body={1 / SET_BOX} /></View>
      : <View style={{ position: "absolute", width: size, height: size, left: 0, top: 0 }}><CrownOn on={plainName ?? hero} box={size} /></View> : null}
    {pet ? <Image source={pet} style={{ position: "absolute", width: small, height: small * PET_TALL, left: size * 0.72, bottom: size * (outfit.pet && PET_MOVES[outfit.pet]?.flaps ? 0.16 : -0.07) }} resizeMode="contain" /> : null}
  </View>;
}

/** Where each outfit's face is in its picture, as shares of its side (a colour has its outfit's). */
const FACE: Record<string, readonly [number, number]> = { bandit_king: [0.6, 0.31], gravekeeper: [0.565, 0.27], snowy_owl: [0.535, 0.4],
  bell_ringer: [0.49, 0.3], moth_hunter: [0.56, 0.28], candle_keeper: [0.56, 0.33], toad_caller: [0.53, 0.34], crow_doctor: [0.6, 0.4], autumn_stag: [0.56, 0.28] };
/** An outfit's face for a round frame of this size (the party's list). */
export function OutfitFace({ set, size }: { set: string; size: number }) {
  const [x, y] = FACE[shopItem(set)?.of ?? set] ?? [0.55, 0.32], big = size / 0.34;
  return <View style={{ width: size, height: size, overflow: "hidden" }}><Image source={SHOP_ART[set]!} style={{ position: "absolute", width: big, height: big, left: size / 2 - x * big, top: size / 2 - y * big }} /></View>;
}
