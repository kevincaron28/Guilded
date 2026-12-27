// The fight's pictures, kept from one fight to the next. The two big sheets are 4096 pixels wide: a phone needs the better part of
// a second to unpack them, on the thread that draws the screen, the first time each is drawn. Loaded afresh for every fight (as
// they were), every fight opened on that freeze, and the sheets of the fights before stayed in memory until the next clean-up.
import { useEffect, useState } from "react";
import { Skia, loadData, type SkImage } from "@shopify/react-native-skia";

/** Kept at most: the two sheets every campaign fight uses, one more (a raid's, a named foe's), and the last few floors and walls. */
const KEEP = 9;
const ready = new Map<number, SkImage>();
const coming = new Map<number, Promise<SkImage | null>>();

function keep(asset: number, image: SkImage): void {
  ready.delete(asset);
  ready.set(asset, image);
  // the one used longest ago goes (a fight still drawing it holds it itself)
  while (ready.size > KEEP) ready.delete(ready.keys().next().value!);
}

/** Loads a picture once; asking again while it is on its way waits for the same one. */
export function loadGameImage(asset: number): Promise<SkImage | null> {
  const have = ready.get(asset);
  if (have) { keep(asset, have); return Promise.resolve(have); }
  let load = coming.get(asset);
  if (!load) {
    load = loadData(asset, (data) => Skia.Image.MakeImageFromEncoded(data)).catch(() => null).then((image) => {
      coming.delete(asset);
      if (image) keep(asset, image);
      return image;
    });
    coming.set(asset, load);
  }
  return load;
}

/** A picture for the screen: at once when an earlier fight loaded it, else null until it is here. */
export function useGameImage(asset: number | null): SkImage | null {
  const [image, setImage] = useState<{ asset: number; image: SkImage } | null>(() => { const have = asset === null ? undefined : ready.get(asset); return have ? { asset: asset!, image: have } : null; });
  useEffect(() => {
    if (asset === null) return;
    let live = true;
    void loadGameImage(asset).then((got) => { if (live && got) setImage((now) => (now?.image === got ? now : { asset, image: got })); });
    return () => { live = false; };
  }, [asset]);
  return image && image.asset === asset ? image.image : null;
}
