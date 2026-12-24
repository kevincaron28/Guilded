import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import rule from "../scripts/eslint/hooks-first.mjs";

const linter = new Linter();
const problems = (code: string) => linter.verify(code, [{ plugins: { app: { rules: { "hooks-first": rule as never } } }, rules: { "app/hooks-first": "error" } }]).map((m) => m.messageId);

describe("the hooks-first lint rule", () => {
  it("finds a hook after an early return (the co-op page's crash of 24 December 2026)", () => {
    expect(problems("function Page() { const a = useState(0); if (!a) return null; const r = useRef(1); return r; }")).toEqual(["late"]);
    expect(problems("const Page = memo(() => { if (x) { return null; } React.useEffect(f); return 1; });")).toEqual(["late"]);
  });
  it("finds a hook in a condition, a loop or a callback", () => {
    expect(problems("function Page() { if (x) useEffect(f); return 1; }")).toEqual(["branch"]);
    expect(problems("function Page() { const a = x && useRef(1); for (const y of z) useMemo(y); return a; }")).toEqual(["branch", "branch"]);
    expect(problems("function Page() { list.map(() => useRef(1)); return 1; }")).toEqual(["nested"]);
  });
  it("lets the right order pass, with returns inside callbacks and functions that are no components", () => {
    expect(problems("function Page() { useEffect(() => { if (x) return; return () => g(); }, []); const a = useStore((s) => { return s; }); if (!a) return null; return a; }")).toEqual([]);
    expect(problems("function helper() { if (x) return 1; return useful; } function useThing() { const a = useRef(1); return a; }")).toEqual([]);
  });
});
