// On a phone whose animations are turned off, everything simply appears: no view gets an entering animation (FadeIn, ZoomIn...).
//
// reanimated 4.7.1 mounts a view with an entering animation at opacity 0 and leaves it to the animation's frames to show it. With
// animations off there is one frame, and on Android it can come before the view is on the screen: it is dropped, nothing shows the
// view again, and it stays invisible. That was a lost fight without its result (24 December 2026): the fight stood still behind an
// invisible "REVENGE!". The makers' fix (their pull request 10811) is in 4.7.2; this keeps us clear of it and of its later cousins.
//
// The context is the one behind reanimated's own <LayoutAnimationConfig skipEntering>, which only covers what mounts together with
// it. CalmMotion.test.ts checks that reanimated still reads it this way.
import { useRef, type Context, type ReactNode, type RefObject } from "react";
import { useReducedMotion } from "react-native-reanimated";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- not exported by name; this is the file reanimated itself loads
const { SkipEnteringContext } = require("react-native-reanimated/src/component/LayoutAnimationConfig") as { SkipEnteringContext: Context<RefObject<boolean> | null> };

export function CalmMotion({ children }: { children: ReactNode }) {
  const skip = useRef(useReducedMotion());
  return <SkipEnteringContext value={skip}>{children}</SkipEnteringContext>;
}
