import type { CharacterSheet, SheetGear } from "./armory-profile.js";

// The character sheet on a website character page (10 Dec 2026), laid out like the in-game character window: the character's
// picture in the middle, the left and right gear columns around it, the weapons below, then talents, stats, professions and PvP.

type T = (en: string, fr: string) => string;
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const LEFT = ["HEAD", "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "TABARD", "WRIST"];
const RIGHT = ["HANDS", "WAIST", "LEGS", "FEET", "FINGER_1", "FINGER_2", "TRINKET_1", "TRINKET_2"];
const BOTTOM = ["MAIN_HAND", "OFF_HAND", "RANGED"];
const SLOT_NAMES: Record<string, [string, string]> = {
  HEAD: ["Head", "Tête"], NECK: ["Neck", "Cou"], SHOULDER: ["Shoulder", "Épaules"], BACK: ["Back", "Dos"], CHEST: ["Chest", "Torse"], SHIRT: ["Shirt", "Chemise"],
  TABARD: ["Tabard", "Tabard"], WRIST: ["Wrist", "Poignets"], HANDS: ["Hands", "Mains"], WAIST: ["Waist", "Taille"], LEGS: ["Legs", "Jambes"], FEET: ["Feet", "Pieds"],
  FINGER_1: ["Finger", "Doigt"], FINGER_2: ["Finger", "Doigt"], TRINKET_1: ["Trinket", "Bijou"], TRINKET_2: ["Trinket", "Bijou"],
  MAIN_HAND: ["Main hand", "Main droite"], OFF_HAND: ["Off hand", "Main gauche"], RANGED: ["Ranged", "À distance"]
};
const STAT_NAMES: Record<string, [string, string]> = {
  health: ["Health", "Vie"], power: ["Mana / power", "Mana / énergie"], strength: ["Strength", "Force"], agility: ["Agility", "Agilité"], stamina: ["Stamina", "Endurance"],
  intellect: ["Intellect", "Intelligence"], spirit: ["Spirit", "Esprit"], armor: ["Armor", "Armure"], attack_power: ["Attack power", "Puissance d'attaque"],
  melee_crit: ["Melee crit", "Critique en mêlée"], ranged_crit: ["Ranged crit", "Critique à distance"], spell_crit: ["Spell crit", "Critique des sorts"],
  dodge: ["Dodge", "Esquive"], parry: ["Parry", "Parade"], block: ["Block", "Blocage"], spell_power: ["Spell power", "Puissance des sorts"], mana_regen: ["Mana regen", "Régén. de mana"]
};
const PERCENT = new Set(["melee_crit", "ranged_crit", "spell_crit", "dodge", "parry", "block"]);

export const SHEET_CSS = `.sheet{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,260px) minmax(0,1fr);gap:10px;align-items:start;margin:12px 0 6px}
.sheet .col{display:flex;flex-direction:column;gap:6px}.sheet .col.right .slot{flex-direction:row-reverse;text-align:right}
.sheet .mid{text-align:center;align-self:stretch;background:radial-gradient(ellipse at 50% 60%,#2d2a20 0%,transparent 72%);border:1px solid var(--line);border-radius:8px;padding:8px;display:flex;flex-direction:column;justify-content:center}
.sheet .mid img{max-width:100%;height:auto;max-height:420px;margin:0 auto}.sheet .bottom{grid-column:1/-1;display:flex;justify-content:center;gap:8px;flex-wrap:wrap}.sheet .bottom .slot{flex:0 1 240px}
.slot{display:flex;gap:8px;align-items:center;min-height:46px;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 8px;min-width:0}
.slot img,.slot .noicon{width:36px;height:36px;border-radius:4px;flex:0 0 36px;border:1px solid #000;background:#222}.slot .what{min-width:0;line-height:1.25}
.slot .iname{display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.slot .ilvl{display:block;font-size:11px;color:var(--muted)}
.slot.empty{opacity:.45}.q-poor{color:#9d9d9d}.q-common{color:#fff}.q-uncommon{color:#1eff00}.q-rare{color:#3d9bff}.q-epic{color:#b565ff}.q-legendary{color:#ff8000}.q-artifact{color:#e6cc80}.q-heirloom{color:#00ccff}
.slot.q-uncommon img{border-color:#1eff00}.slot.q-rare img{border-color:#0070dd}.slot.q-epic img{border-color:#a335ee}.slot.q-legendary img{border-color:#ff8000}
.sheet-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:12px 0}.sheet-meta .box{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 14px}
.sheet-meta h3{margin:0 0 6px;font-size:15px;color:var(--gold)}.sheet-meta dl{display:grid;grid-template-columns:1fr auto;gap:2px 10px;margin:0;font-size:14px}.sheet-meta dt{color:var(--muted)}.sheet-meta dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.trees{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 6px}.trees span{background:#26261f;border:1px solid var(--line);border-radius:4px;padding:2px 8px;font-size:13px}.trees b{color:var(--gold)}
.talents{font-size:13px;margin:0;padding-left:18px;columns:2;column-gap:18px}
@media(max-width:640px){.sheet{grid-template-columns:1fr 1fr}.sheet .mid{grid-column:1/-1;grid-row:1}.slot .iname{white-space:normal}.talents{columns:1}}`;

function slotHtml(slot: string, item: SheetGear | undefined, t: T, iconHref: (key: string) => string): string {
  const label = SLOT_NAMES[slot] ? t(SLOT_NAMES[slot][0], SLOT_NAMES[slot][1]) : slot;
  if (!item) return `<div class="slot empty"><span class="noicon"></span><span class="what"><span class="iname">${esc(label)}</span></span></div>`;
  const q = `q-${item.quality.toLowerCase()}`;
  const extra = [item.level ? t(`Item level ${item.level}`, `Niveau d'objet ${item.level}`) : esc(label), ...item.enchants.slice(0, 1).map(esc)].join(" · ");
  const title = esc([item.name, label, ...item.enchants].join(" · "));
  return `<div class="slot ${q}" title="${title}">${item.icon ? `<img src="${esc(iconHref(item.icon))}" alt="" width="36" height="36" loading="lazy" decoding="async">` : `<span class="noicon"></span>`}`
    + `<span class="what"><span class="iname ${q}">${esc(item.name)}</span><span class="ilvl">${extra}</span></span></div>`;
}

/** Average item level of the gear that has one (shirt and tabard left out), or null. */
export function averageItemLevel(gear: SheetGear[]): number | null {
  const levels = gear.filter((g) => g.slot !== "SHIRT" && g.slot !== "TABARD" && g.level).map((g) => g.level!);
  return levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : null;
}

export interface SheetHtmlOptions { t: T; figureSrc: string | null; figureAlt: string; iconHref: (key: string) => string; armoryUrl: string | null; date: (d: Date) => string }

export function characterSheetHtml(sheet: CharacterSheet, o: SheetHtmlOptions): string {
  const { t } = o;
  const bySlot = new Map(sheet.gear.map((g) => [g.slot, g]));
  const col = (slots: string[], side: string) => `<div class="col ${side}">${slots.map((s) => slotHtml(s, bySlot.get(s), t, o.iconHref)).join("")}</div>`;
  const avg = averageItemLevel(sheet.gear);
  const mid = `<div class="mid">${o.figureSrc ? `<img src="${esc(o.figureSrc)}" alt="${esc(o.figureAlt)}" loading="lazy" decoding="async">` : ""}`
    + `<p class="muted" style="margin:6px 0 0">${esc([sheet.level ? t(`Level ${sheet.level}`, `Niveau ${sheet.level}`) : null, sheet.race, sheet.className].filter(Boolean).join(" "))}${avg ? `<br>${t(`Average item level ${avg}`, `Niveau d'objet moyen ${avg}`)}` : ""}</p></div>`;
  const grid = `<div class="sheet">${col(LEFT, "left")}${mid}${col(RIGHT, "right")}<div class="bottom">${BOTTOM.map((s) => slotHtml(s, bySlot.get(s), t, o.iconHref)).join("")}</div></div>`;
  const boxes: string[] = [];
  if (sheet.specs.length) {
    const trees = `<div class="trees">${sheet.specs.map((s) => `<span>${esc(s.name)} <b>${s.points}</b></span>`).join("")}</div>`;
    const list = sheet.specs.filter((s) => s.talents.length).map((s) => `<p style="margin:6px 0 2px"><strong>${esc(s.name)}</strong></p><ul class="talents">${s.talents.map((x) => `<li>${esc(x.name)}${x.rank > 1 ? ` <span class="muted">${x.rank}</span>` : ""}</li>`).join("")}</ul>`).join("");
    boxes.push(`<div class="box" style="grid-column:1/-1"><h3>${t("Talents", "Talents")} · ${sheet.specs.map((s) => s.points).join(" / ")}</h3>${trees}${list}</div>`);
  }
  if (sheet.stats.length) {
    boxes.push(`<div class="box"><h3>${t("Stats", "Statistiques")}</h3><dl>${sheet.stats.map((s) => `<dt>${esc(STAT_NAMES[s.key] ? t(STAT_NAMES[s.key]![0], STAT_NAMES[s.key]![1]) : s.key)}</dt><dd>${PERCENT.has(s.key) ? `${s.value.toFixed(2)} %` : Math.round(s.value).toLocaleString("en-US")}</dd>`).join("")}</dl></div>`);
  }
  if (sheet.professions.length) {
    boxes.push(`<div class="box"><h3>${t("Professions", "Métiers")}</h3><dl>${sheet.professions.map((p) => `<dt>${esc(p.name)}</dt><dd>${p.skill ?? "?"}${p.max ? ` / ${p.max}` : ""}</dd>`).join("")}</dl></div>`);
  }
  if (sheet.pvp && (sheet.pvp.honorableKills || sheet.pvp.rank)) {
    boxes.push(`<div class="box"><h3>${t("PvP", "JcJ")}</h3><dl>${sheet.pvp.honorableKills !== null ? `<dt>${t("Honorable kills", "Victoires honorables")}</dt><dd>${sheet.pvp.honorableKills.toLocaleString("en-US")}</dd>` : ""}${sheet.pvp.rank ? `<dt>${t("PvP rank", "Rang JcJ")}</dt><dd>${sheet.pvp.rank}</dd>` : ""}</dl></div>`);
  }
  const fetched = new Date(sheet.fetchedAt);
  const credit = `<p class="muted" style="font-size:12px">${t("Gear, talents and picture from the WoW Forever armory", "Équipement, talents et image tirés de l'armurerie WoW Forever")}${Number.isNaN(fetched.getTime()) ? "" : `, ${t("read", "lus le")} ${o.date(fetched)}`} · © Blizzard Entertainment${o.armoryUrl ? ` · <a href="${esc(o.armoryUrl)}" target="_blank" rel="noopener noreferrer">${t("Open the armory ↗", "Ouvrir l'armurerie ↗")}</a>` : ""}</p>`;
  return `<style>${SHEET_CSS}</style><h2>${t("Character sheet", "Fiche du personnage")}</h2>${grid}${boxes.length ? `<div class="sheet-meta">${boxes.join("")}</div>` : ""}${credit}`;
}
