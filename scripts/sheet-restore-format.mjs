// One-off: adds the Raid Cores template's colour rules, bands, filters and charts to a sheet made by "Create my sheet"
// while Google still refused them (before #1490 the bot fell back to a plain copy). Only fills what the sheet lacks:
// a tab that already has its own rules, bands, filter or charts keeps them. Values and formulas are never touched.
//
//   node scripts/sheet-restore-format.mjs <spreadsheetId>            show what would be added
//   node scripts/sheet-restore-format.mjs <spreadsheetId> --apply    add it
//
// Uses the bot's service account (GOOGLE_SERVICE_ACCOUNT_FILE), which must be an editor of the sheet.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const TEMPLATE_ID = "1AFfdBTrmZbgiiNTS6_EQ8z0xsNb8KzjT0y8qWzT2MeE";
const API = "https://sheets.googleapis.com/v4/spreadsheets";
const FIELDS = "sheets(properties(sheetId,title),conditionalFormats,bandedRanges,basicFilter,charts)";

const [target, flag] = process.argv.slice(2);
if (!target || !/^[A-Za-z0-9_-]{20,}$/.test(target)) { console.error("usage: node scripts/sheet-restore-format.mjs <spreadsheetId> [--apply]"); process.exit(2); }
const apply = flag === "--apply";

const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_FILE;
if (!keyFile) { console.error("GOOGLE_SERVICE_ACCOUNT_FILE is not set"); process.exit(2); }
const account = JSON.parse(readFileSync(keyFile, "utf8"));
const b64 = (text) => Buffer.from(text).toString("base64url");
const iat = Math.floor(Date.now() / 1000);
const unsigned = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }))}`;
const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url")}`;
const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
if (!tokenResponse.ok) { console.error(`token refused (${tokenResponse.status})`); process.exit(1); }
const { access_token: token } = await tokenResponse.json();

async function call(url, body) {
  const response = await fetch(url, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

// Same rule fix as creatableRules in src/services/sheet-create.ts.
const TEXT_TWIN = { NUMBER_EQ: "TEXT_EQ", NUMBER_NOT_EQ: "TEXT_NOT_EQ" };
const isNumberText = (v) => typeof v === "string" && v.trim() !== "" && !v.trim().startsWith("=") && !Number.isFinite(Number(v));
function fixRule(rule) {
  const condition = rule.booleanRule?.condition;
  const type = condition?.type ?? "";
  if (!condition || !type.startsWith("NUMBER_") || !(condition.values ?? []).some((v) => isNumberText(v.userEnteredValue))) return rule;
  return TEXT_TWIN[type] ? { ...rule, booleanRule: { ...rule.booleanRule, condition: { ...condition, type: TEXT_TWIN[type] } } } : null;
}

const template = await call(`${API}/${TEMPLATE_ID}?fields=${encodeURIComponent(FIELDS)}`);
const sheet = await call(`${API}/${target}?fields=${encodeURIComponent(FIELDS)}`);
const byTitle = new Map(sheet.sheets.map((s) => [s.properties.title, s]));
const idMap = new Map();
for (const s of template.sheets) { const mine = byTitle.get(s.properties.title); if (mine) idMap.set(s.properties.sheetId, mine.properties.sheetId); }
// Every sheetId inside a copied object points at the same tab in the target.
const remap = (value) => JSON.parse(JSON.stringify(value), (key, v) => (key === "sheetId" && idMap.has(v) ? idMap.get(v) : v));
const strip = (value, keys) => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));

const requests = [];
const plan = [];
for (const source of template.sheets) {
  const mine = byTitle.get(source.properties.title);
  if (!mine) { plan.push(`skip "${source.properties.title}": no tab of that name`); continue; }
  const name = source.properties.title;
  if (!(mine.conditionalFormats ?? []).length) {
    const rules = (source.conditionalFormats ?? []).map(fixRule).filter(Boolean);
    rules.forEach((rule, index) => requests.push({ addConditionalFormatRule: { rule: remap(rule), index } }));
    if (rules.length) plan.push(`${name}: ${rules.length} colour rule(s)`);
  }
  if (!(mine.bandedRanges ?? []).length) {
    for (const band of source.bandedRanges ?? []) requests.push({ addBanding: { bandedRange: remap(strip(band, ["bandedRangeId"])) } });
    if ((source.bandedRanges ?? []).length) plan.push(`${name}: ${source.bandedRanges.length} band(s)`);
  }
  if (!mine.basicFilter && source.basicFilter) { requests.push({ setBasicFilter: { filter: remap(source.basicFilter) } }); plan.push(`${name}: filter`); }
  if (!(mine.charts ?? []).length) {
    for (const chart of source.charts ?? []) requests.push({ addChart: { chart: remap(strip(chart, ["chartId"])) } });
    if ((source.charts ?? []).length) plan.push(`${name}: ${source.charts.length} chart(s)`);
  }
}

console.log(plan.length ? plan.join("\n") : "nothing to add");
if (!requests.length || !apply) { if (requests.length) console.log("dry run: add --apply to write"); process.exit(0); }
// One request at a time, so one refused rule or chart is reported and the rest still land.
let added = 0;
for (const request of requests) {
  try { await call(`${API}/${target}:batchUpdate`, { requests: [request] }); added += 1; }
  catch (error) { console.warn(`refused ${Object.keys(request)[0]}: ${error.message}`); }
}
console.log(`added ${added} of ${requests.length}`);
