// CalmMotion.native.tsx leans on a part of reanimated that is not in its documentation: when an update of the library moves it,
// this says so, instead of results that stay invisible on phones with animations off.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const lib = "../../node_modules/react-native-reanimated/";

describe("animations turned off on the phone", () => {
  it("still finds the context that makes reanimated leave out entering animations", () => {
    expect(JSON.parse(read(`${lib}package.json`))["react-native"]).toBe("src/index"); // the app and CalmMotion load the same files
    expect(read(`${lib}src/component/LayoutAnimationConfig.tsx`)).toContain("export const SkipEnteringContext");
    const component = read(`${lib}src/createAnimatedComponent/AnimatedComponent.native.tsx`);
    expect(component).toContain("static contextType = SkipEnteringContext;");
    // without this id the view is mounted plain, with no entering animation to wait for
    expect(component.replace(/\s+/g, " ")).toContain("else if (!skipEntering) { nativeID = `${this.reanimatedID}`; }");
  });
  it("wraps the whole app", () => {
    expect(read("../../App.tsx")).toContain("<CalmMotion>");
  });
});
