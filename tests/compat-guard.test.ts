import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z, type ZodType } from "zod";
import { addonCharacterSchema, addonSnapshotSchema } from "../src/integrations/addon.js";
import { dungeonRunSchema, SUPPORTED_PROTOCOLS } from "../src/services/dungeon-rules.js";
import { deviceUploadSchema } from "../src/services/companion-device.js";
import { COMPANION_FEATURES } from "../src/services/standings-feed.js";
import { MIN_COMPANION, MIN_PROTOCOL, PROTOCOL_VERSION } from "../src/compat.js";

// The compatibility guard (docs/COMPAT_POLICY.md). Older addons and companions keep sending what they always sent, so:
//   - a COMPANION_FEATURES entry is never removed (a newer companion may still ask for it),
//   - a field an older client sends is never removed from, or made required in, these wire schemas
//     (the schema itself and, one level down, its object and array-of-object members).
//   - what an older client may send is never narrowed, at any depth: a lower size limit, a higher minimum, a removed enum
//     value, a new format or rule, a changed type, an older dungeon-run protocol or a smaller request-size limit.
// All are checked against tests/fixtures/compat/wire-shape.json. A deliberate change edits that file's "allow" lists
// (and is a policy decision: see the document), not the test.

const FILE = new URL("./fixtures/compat/wire-shape.json", import.meta.url);

const SCHEMAS: Record<string, ZodType> = {
  addonSnapshot: addonSnapshotSchema as never,
  addonCharacter: addonCharacterSchema as never,
  dungeonRun: dungeonRunSchema as never,
  deviceUpload: deviceUploadSchema as never
};

interface Def { type: string; innerType?: ZodType; element?: ZodType; shape?: Record<string, ZodType> }
const defOf = (field: ZodType): Def => (field as unknown as { _zod: { def: Def } })._zod.def;
const WRAPPERS = ["optional", "default", "prefault", "catch", "nullable", "nonoptional", "readonly"];
function unwrap(field: ZodType): ZodType {
  let current = field;
  while (WRAPPERS.includes(defOf(current).type) && defOf(current).innerType) current = defOf(current).innerType!;
  return current;
}

/** key -> true when a missing value is accepted (optional or defaulted). */
function shapeOf(shape: Record<string, ZodType>): Record<string, boolean> {
  return Object.fromEntries(Object.entries(shape).sort(([a], [b]) => a.localeCompare(b)).map(([key, field]) => [key, field.safeParse(undefined).success]));
}

/** Each schema's own fields and, one level down, the fields of object and array-of-object members ("schema.field" / "schema.field[]"). */
function flatten(schemas: Record<string, ZodType>): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  for (const [name, schema] of Object.entries(schemas)) {
    const top = defOf(unwrap(schema)).shape ?? {};
    out[name] = shapeOf(top);
    for (const [key, field] of Object.entries(top)) {
      const def = defOf(unwrap(field));
      if (def.type === "object" && def.shape) out[`${name}.${key}`] = shapeOf(def.shape);
      else if (def.type === "array" && def.element) {
        const element = defOf(unwrap(def.element));
        if (element.type === "object" && element.shape) out[`${name}.${key}[]`] = shapeOf(element.shape);
      }
    }
  }
  return out;
}

// Limits and enums: one rule per path, every depth ("addonSnapshot.characters[].name").
interface Rule { type: string; optional?: true; nullable?: true; catches?: true; strict?: true; min?: number; minOpen?: true; max?: number; maxOpen?: true; values?: string[]; formats?: string[]; refinements?: number }
type Limits = Record<string, Rule>;
interface Check { _zod: { def: { check?: string; format?: string; pattern?: RegExp; value?: number; inclusive?: boolean; minimum?: number; maximum?: number; length?: number } } }
interface AnyDef { type: string; innerType?: ZodType; element?: ZodType; shape?: Record<string, ZodType>; checks?: Check[]; check?: string; format?: string; pattern?: RegExp; entries?: Record<string, string | number>; values?: unknown[]; options?: ZodType[]; valueType?: ZodType; catchall?: ZodType; in?: ZodType; out?: ZodType }
const anyDefOf = (field: ZodType) => (field as unknown as { _zod: { def: AnyDef } })._zod.def;

function walk(schema: ZodType, path: string, out: Limits): void {
  const rule: Rule = { type: "" };
  if (schema.safeParse(undefined).success) rule.optional = true;
  let current = schema;
  let def = anyDefOf(current);
  for (;;) {
    if (def.type === "nullable") rule.nullable = true;
    if (def.type === "catch") rule.catches = true;
    if (WRAPPERS.includes(def.type) && def.innerType) current = def.innerType;
    // A transform keeps what its input accepts; a preprocess keeps what its target accepts.
    else if (def.type === "pipe" && def.in && def.out) current = anyDefOf(def.in).type === "transform" ? def.out : def.in;
    else break;
    def = anyDefOf(current);
  }
  rule.type = def.type;
  const formats: string[] = [];
  const low = (value: number, open: boolean) => { if (rule.min === undefined || value > rule.min) { rule.min = value; if (open) rule.minOpen = true; else delete rule.minOpen; } };
  const high = (value: number, open: boolean) => { if (rule.max === undefined || value < rule.max) { rule.max = value; if (open) rule.maxOpen = true; else delete rule.maxOpen; } };
  // A format schema (z.url(), z.int()) is its own check.
  for (const check of [...(def.check ? [{ _zod: { def } } as unknown as Check] : []), ...(def.checks ?? [])]) {
    const c = check._zod.def;
    if (c.check === "min_length") low(c.minimum!, false);
    else if (c.check === "max_length") high(c.maximum!, false);
    else if (c.check === "length_equals") { low(c.length!, false); high(c.length!, false); }
    else if (c.check === "greater_than") low(Number(c.value), !c.inclusive);
    else if (c.check === "less_than") high(Number(c.value), !c.inclusive);
    else if (c.check === "string_format" || c.check === "number_format") formats.push(`${c.format}${c.pattern ? ` ${c.pattern.source}` : ""}`);
    else if (c.check !== "overwrite") rule.refinements = (rule.refinements ?? 0) + 1; // .refine and the like
  }
  if (formats.length) rule.formats = formats.sort();
  if (def.type === "enum") rule.values = Object.values(def.entries ?? {}).map(String).sort();
  if (def.type === "literal") rule.values = (def.values ?? []).map(String).sort();
  if (def.type === "object" && def.catchall && anyDefOf(def.catchall).type === "never") rule.strict = true;
  out[path] = rule;
  for (const [key, field] of Object.entries(def.shape ?? {})) walk(field, `${path}.${key}`, out);
  if (def.element) walk(def.element, `${path}[]`, out);
  if (def.valueType) walk(def.valueType, `${path}{}`, out);
  (def.options ?? []).forEach((option, index) => walk(option, `${path}|${index}`, out));
}

const byteLimit = (name: string): Rule => {
  const found = new RegExp(`const ${name} = ([0-9_]+);`).exec(readFileSync(new URL("../src/companion-api-guard.ts", import.meta.url), "utf8"));
  if (!found) throw new Error(`${name} is no longer a constant in src/companion-api-guard.ts: point this guard at its new place.`);
  return { type: "bytes", max: Number(found[1]!.replace(/_/g, "")) };
};

function limitsOf(schemas: Record<string, ZodType>): Limits {
  const out: Limits = {};
  for (const [name, schema] of Object.entries(schemas)) walk(schema, name, out);
  out["dungeonRun.protocols"] = { type: "enum", values: SUPPORTED_PROTOCOLS.map(String).sort() };
  out["request.bodyBytes"] = byteLimit("MAX_BODY_BYTES");
  out["request.unpackedBytes"] = byteLimit("MAX_UNPACKED_BYTES");
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** What a payload an older client sends could now be refused for ("path:rule"), minus allow.limits. */
function narrowed(saved: Limits, now: Limits, allow: Allow, covered: Set<string>): string[] {
  const problems: string[] = [];
  const add = (id: string, text: string) => { if (!(allow.limits ?? []).includes(id)) problems.push(`${id.slice(0, id.lastIndexOf(":"))} ${text} (allow.limits "${id}")`); };
  const parentOf = (path: string) => path.replace(/(\.[^.[\]{}|]+|\[\]|\{\}|\|\d+)$/, "");
  const tighter = (limit: number, open: boolean | undefined, old: number | undefined, oldOpen: boolean | undefined, sign: 1 | -1) =>
    old === undefined || (limit - old) * sign > 0 || (limit === old && !!open && !oldOpen);
  for (const [path, was] of Object.entries(saved)) {
    const is = now[path];
    // The fields themselves (schema and one level down) are checked above, with their own allow lists.
    if (!is) { if (!covered.has(path) && !allow.removedFields.includes(path)) add(`${path}:removed`, "was removed"); continue; }
    if (is.type !== was.type) { add(`${path}:type`, `changed from ${was.type} to ${is.type}`); continue; }
    if (was.optional && !is.optional && !covered.has(path)) add(`${path}:required`, "is now required");
    if (is.max !== undefined && tighter(is.max, is.maxOpen, was.max, was.maxOpen, -1)) add(`${path}:max`, `has a lower maximum (${was.max ?? "none"} to ${is.max})`);
    if (is.min !== undefined && tighter(is.min, is.minOpen, was.min, was.minOpen, 1)) add(`${path}:min`, `has a higher minimum (${was.min ?? "none"} to ${is.min})`);
    const gone = (was.values ?? []).filter((value) => !is.values?.includes(value));
    if (gone.length) add(`${path}:values`, `no longer accepts ${gone.join(", ")}`);
    if ((is.formats ?? []).some((format) => !was.formats?.includes(format))) add(`${path}:format`, "has a new or changed format");
    if ((is.refinements ?? 0) > (was.refinements ?? 0)) add(`${path}:refine`, "has a new rule");
    if (was.nullable && !is.nullable) add(`${path}:nullable`, "no longer accepts null");
    if (was.catches && !is.catches) add(`${path}:catch`, "no longer replaces a bad value");
    if (!was.strict && is.strict) add(`${path}:strict`, "now refuses unknown keys");
  }
  for (const [path, is] of Object.entries(now)) {
    const parent = parentOf(path);
    if (!(path in saved) && parent !== path && parent in saved && !is.optional && !covered.has(path) && /\.[^.[\]{}|]+$/.test(path)) add(`${path}:required`, "is new and required");
  }
  return problems;
}

interface Allow { removedFeatures: string[]; removedFields: string[]; nowRequired: string[]; newRequired: string[]; limits?: string[] }
interface Snapshot { features: string[]; schemas: Record<string, Record<string, boolean>>; limits?: Limits; allow: Allow }

const current = (): Omit<Snapshot, "allow"> => ({ features: [...COMPANION_FEATURES].sort(), schemas: flatten(SCHEMAS), limits: limitsOf(SCHEMAS) });

/** What would break an older client, minus what the allow lists name. */
function breakages(saved: Snapshot, now: Omit<Snapshot, "allow">): string[] {
  const problems: string[] = [];
  for (const feature of saved.features) {
    if (!now.features.includes(feature) && !saved.allow.removedFeatures.includes(feature)) problems.push(`feature ${feature} was removed (allow.removedFeatures)`);
  }
  for (const [name, fields] of Object.entries(saved.schemas)) {
    const live = now.schemas[name] ?? {};
    for (const [key, optional] of Object.entries(fields)) {
      const id = `${name}.${key}`;
      if (!(key in live)) { if (!saved.allow.removedFields.includes(id)) problems.push(`${id} was removed (allow.removedFields)`); continue; }
      if (optional && !live[key] && !saved.allow.nowRequired.includes(id)) problems.push(`${id} is now required, older clients omit it (allow.nowRequired)`);
    }
    for (const [key, optional] of Object.entries(live)) {
      const id = `${name}.${key}`;
      if (!(key in fields) && !optional && !saved.allow.newRequired.includes(id)) problems.push(`${id} is new and required, older clients never send it (allow.newRequired)`);
    }
  }
  const covered = new Set([saved.schemas, now.schemas].flatMap((schemas) => Object.entries(schemas).flatMap(([name, fields]) => Object.keys(fields).map((key) => `${name}.${key}`))));
  return [...problems, ...narrowed(saved.limits ?? {}, now.limits ?? {}, saved.allow, covered)];
}

// COMPAT_WRITE=1 refreshes the baseline but never silently accepts a breakage: list it in "allow" first.
if (process.env["COMPAT_WRITE"] === "1") {
  const previous: Snapshot | null = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : null;
  const next = current();
  const refused = previous ? breakages(previous, next) : [];
  if (refused.length) throw new Error(`Refusing to rewrite wire-shape.json: these changes break older clients and are not in its "allow" lists:\n  ${refused.join("\n  ")}`);
  writeFileSync(FILE, JSON.stringify({ ...next, allow: previous?.allow ?? { removedFeatures: [], removedFields: [], nowRequired: [], newRequired: [], limits: [] } }, null, 2) + "\n");
}

describe("compatibility guard", () => {
  const saved: Snapshot = JSON.parse(readFileSync(FILE, "utf8"));
  const now = current();

  it("never removes a feature or field, or makes one required, without an allowlist edit", () => {
    expect(breakages(saved, now), "an older addon or companion would break").toEqual([]);
  });

  it("looks one level into characters, runs and players", () => {
    expect(Object.keys(now.schemas)).toEqual(expect.arrayContaining(["addonSnapshot.characters[]", "dungeonRun.players[]", "deviceUpload.characters[]"]));
  });

  it("catches a removed, newly required and newly required-and-new field", () => {
    const base = { features: ["a"], schemas: { s: { x: true, y: true } }, allow: { removedFeatures: [], removedFields: [], nowRequired: [], newRequired: [] } };
    expect(breakages(base, { features: [], schemas: { s: { x: false, z: false } } }).length).toBe(4);
  });

  it("has a baseline for limits and enums, at every depth", () => {
    expect(Object.keys(saved.limits ?? {}).length).toBeGreaterThan(100);
    expect(saved.limits?.["dungeonRun.protocols"]?.values).toContain("1");
    expect(saved.limits?.["request.bodyBytes"]?.max).toBe(1_000_000);
  });

  it("catches a lower limit, a removed value, a new format or rule and a deeper required field", () => {
    const wide = z.object({ list: z.array(z.object({ deep: z.object({ name: z.string().max(40), kind: z.enum(["a", "b"]), at: z.number().min(0).optional(), note: z.string().nullable() }) })).max(100) });
    const slim = z.object({ list: z.array(z.object({ deep: z.object({ name: z.string().min(2).max(30).regex(/^a/), kind: z.enum(["a"]), at: z.number().min(0), note: z.string().refine(Boolean), extra: z.string() }) })).max(50) });
    const allow: Allow = { removedFeatures: [], removedFields: [], nowRequired: [], newRequired: [] };
    const found = narrowed(limitsOf({ s: wide }), limitsOf({ s: slim }), allow, new Set(["s.list"])).map((line) => /allow\.limits "(.+)"/.exec(line)![1]);
    const at = "s.list[].deep";
    expect(found.sort()).toEqual(["s.list:max", `${at}.at:required`, `${at}.extra:required`, `${at}.kind:values`, `${at}.name:format`, `${at}.name:max`, `${at}.name:min`, `${at}.note:nullable`, `${at}.note:refine`].sort());
    expect(narrowed(limitsOf({ s: slim }), limitsOf({ s: slim }), allow, new Set())).toEqual([]);
    // Widening is always allowed; an allow entry silences a deliberate narrowing.
    const widened = z.object({ list: z.array(z.object({ deep: z.object({ name: z.string().max(80), kind: z.enum(["a", "b", "c"]), at: z.number().optional(), note: z.string().nullable() }) })) });
    expect(narrowed(limitsOf({ s: wide }), limitsOf({ s: widened }), allow, new Set())).toEqual([]);
    expect(narrowed(limitsOf({ s: wide }), limitsOf({ s: slim }), { ...allow, limits: found as string[] }, new Set(["s.list"]))).toEqual([]);
  });

  it("keeps the protocol range consistent", () => {
    expect(MIN_PROTOCOL).toBeLessThanOrEqual(PROTOCOL_VERSION);
    expect(MIN_COMPANION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
