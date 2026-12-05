// Trims Guilded's Locale.lua for a standalone addon (Guilded Dungeons, Guilded Duels), which carries a few of Guilded's
// files and needs only their translations. scripts/standalone-addon.mjs uses it for the Shared/Locale.lua copy.
//
// An entry is dropped only when its English key is a string of some Guilded file and of none of the standalone addon's
// files. A key that no file spells out (built at run time, or sent by the companion) is kept, as nobody can tell who
// asks for it.
import luaparse from "luaparse";

const parse = (source) => luaparse.parse(source, { luaVersion: "5.1", ranges: true, comments: false });

function walk(node, visit) {
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return; }
  if (!node || typeof node !== "object") return;
  if (node.type) visit(node);
  for (const value of Object.values(node)) if (value && typeof value === "object") walk(value, visit);
}

// luaparse can decode strings itself, but then it takes the string "end" for the keyword and fails, so the raw text is read.
const ESCAPES = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
const decode = (raw) => raw.startsWith("[")
  ? raw.replace(/^\[=*\[\n?|\]=*\]$/g, "")
  : raw.slice(1, -1).replace(/\\(\d{1,3}|[\s\S])/g, (_, code) => /^\d/.test(code) ? String.fromCharCode(Number(code)) : ESCAPES[code] ?? code);

/** A string literal, or literals joined with "..": its text, otherwise null. */
function constant(node) {
  if (node.type === "StringLiteral") return decode(node.raw);
  if (node.type !== "BinaryExpression" || node.operator !== "..") return null;
  const left = constant(node.left), right = constant(node.right);
  return left === null || right === null ? null : left + right;
}

/** Every constant string these Lua sources spell out. */
export function luaStrings(sources) {
  const strings = new Set();
  for (const source of sources) walk(parse(source), (node) => {
    const text = constant(node);
    if (text !== null) strings.add(text);
  });
  return strings;
}

const TABLES = new Set(["FR", "DE", "ES"]);

/** The key of a `{ ["k"] = v }` or `{ k = v }` table field. */
const fieldKey = (field) => field.type === "TableKey" ? constant(field.key) : field.type === "TableKeyString" ? field.key.name : null;

/** Locale.lua (LF line ends) without the translations `drop(englishKey)` says yes to. */
export function trimLocale(source, drop) {
  const cuts = [];
  for (const statement of parse(source).body) {
    const target = statement.variables?.[0];
    if (!target || !statement.init?.[0]) continue;
    const table = statement.init[0];
    if (statement.type === "LocalStatement" && TABLES.has(target.name) && table.type === "TableConstructorExpression") {
      for (const field of table.fields) if (drop(fieldKey(field))) {
        // The field and the comma after it.
        const comma = /^[ \t]*[,;]/.exec(source.slice(field.range[1], field.range[1] + 20));
        cuts.push([field.range[0], field.range[1] + (comma ? comma[0].length : 0)]);
      }
    } else if (statement.type === "AssignmentStatement" && target.type === "IndexExpression" && TABLES.has(target.base.name) && drop(constant(target.index))) {
      cuts.push(statement.range);
    }
  }
  let out = "", from = 0;
  // A cut is marked so that only the lines it empties are removed, not the file's own blank lines.
  for (const [start, end] of cuts) { out += source.slice(from, start) + "\0"; from = end; }
  out += source.slice(from);
  return out.split("\n").filter((line) => !(line.includes("\0") && !line.replace(/[\0 \t]/g, ""))).join("\n").replace(/\0[ \t]*/g, "");
}
