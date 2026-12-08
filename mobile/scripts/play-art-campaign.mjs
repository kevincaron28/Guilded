// Trash Pull's campaign art (docs/plans/TRASH_PULL_CAMPAIGN.md): the zones' monsters, the eleven named foes with their own
// picture, and each zone's ground, edge, props and decals. Original designs drawn as SVG in code like gen-play-art.mjs, which
// imports this file and packs the result into a second sheet (assets/play/atlas-campaign.png), loaded only in a campaign stage.
// Every sprite faces right in a 100 x 100 box (props: 100 x 140); frames 0 and 1 are the two steps of the walk.

export function campaignArt({ lin, rad, ol, eye, INK }) {
  const legPair = (x, y, len, k, color, w = 6) =>
    `<path d="M${x} ${y} l${-3 + k} ${len} M${x + 10} ${y} l${3 - k} ${len}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/><path d="M${x} ${y} l${-3 + k} ${len} M${x + 10} ${y} l${3 - k} ${len}" stroke="${color}" stroke-width="${w - 2.8}" stroke-linecap="round"/>`;

  // ---------- four-legged beasts: wolves, boars, bears, hounds, snappers ----------
  function quad(f, o) {
    const [d, fur] = lin([[0, o.body[0]], [1, o.body[1]]]);
    const k = f ? 5 : -5;
    const lo = o.low ? 6 : 0;
    const legs = `<path d="M28 ${62 + lo} l${-4 + k} ${16 - lo} M38 ${64 + lo} l${2 - k} ${14 - lo} M60 ${64 + lo} l${-2 + k} ${14 - lo} M70 ${62 + lo} l${4 - k} ${14 - lo}" stroke="${INK}" stroke-width="${o.thick ? 8 : 6}" stroke-linecap="round"/>
<path d="M28 ${62 + lo} l${-4 + k} ${16 - lo} M38 ${64 + lo} l${2 - k} ${14 - lo} M60 ${64 + lo} l${-2 + k} ${14 - lo} M70 ${62 + lo} l${4 - k} ${14 - lo}" stroke="${o.body[1]}" stroke-width="${o.thick ? 5 : 3.2}" stroke-linecap="round"/>`;
    const tail = o.tail === "none" ? "" : o.tail === "bushy"
      ? `<path d="M20 52 Q6 ${46 + k} 6 ${34 + k} Q14 ${42 + k} 22 48 Z" fill="${o.body[0]}" ${ol(2)}/>`
      : `<path d="M20 54 Q10 ${50 + k} 8 ${44 + k}" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M20 54 Q10 ${50 + k} 8 ${44 + k}" stroke="${o.body[1]}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    const shell = o.shell ? `<path d="M22 ${56 + lo} Q30 ${30 + lo} 52 ${32 + lo} Q72 ${32 + lo} 74 ${54 + lo} Z" fill="${o.shell[0]}" ${ol()}/><path d="M32 ${50 + lo} l10 -10 l12 0 l10 10 M42 ${40 + lo} v14 M54 ${40 + lo} v14" stroke="${o.shell[1]}" stroke-width="2.4" fill="none"/>` : "";
    const back = o.spikes ? `<path d="M26 ${46 + lo} l4 -9 4 8 4 -10 4 9 4 -10 4 9 4 -9 4 8 4 -7" fill="${o.spikes}" ${ol(1.6)}/>` : o.mane ? `<path d="M50 ${40 + lo} Q58 ${28 + lo} 72 ${34 + lo} Q78 ${44 + lo} 72 ${54 + lo} Q60 ${50 + lo} 50 ${40 + lo} Z" fill="${o.mane}" ${ol(2)}/>` : "";
    const cracks = o.cracks ? `<path d="M30 ${52 + lo} l8 4 6 -4 8 6 M56 ${50 + lo} l6 6 8 -2" stroke="${o.cracks}" stroke-width="2.4" fill="none"/>` : "";
    const ears = o.ears === "round" ? `<circle cx="74" cy="${36 + lo}" r="5" fill="${o.body[1]}" ${ol(1.8)}/><circle cx="84" cy="${34 + lo}" r="5" fill="${o.body[1]}" ${ol(1.8)}/>`
      : o.ears === "none" ? "" : `<path d="M73 ${40 + lo} l-1 -12 7 8 M81 ${37 + lo} l2 -11 4 10" fill="${o.body[1]}" ${ol(1.6)}/>`;
    const tusk = o.tusks ? `<path d="M90 ${54 + lo} q4 -2 4 -8" stroke="${INK}" stroke-width="4.4" fill="none" stroke-linecap="round"/><path d="M90 ${54 + lo} q4 -2 4 -8" stroke="#f4ecd6" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : "";
    const scar = o.scar ? `<path d="M76 ${40 + lo} l6 10" stroke="#e8c0b0" stroke-width="2"/>` : "";
    const glow = o.glow ? (() => { const [d2, g] = rad([[0, o.glow, 0.5], [1, o.glow, 0]]); return [d2, `<ellipse cx="50" cy="60" rx="46" ry="30" fill="${g}"/>`]; })() : ["", ""];
    return [d + glow[0], `${glow[1]}${tail}${legs}
<path d="M18 ${54 + lo} Q22 ${38 + lo} 46 ${40 + lo} Q66 ${38 + lo} 76 ${46 + lo} L74 ${64 + lo} Q50 ${70 + lo} 24 ${66 + lo} Z" fill="${fur}" ${ol()}/>
${shell}${back}${cracks}
<path d="M68 ${46 + lo} Q76 ${32 + lo} 88 ${36 + lo} Q98 ${44 + lo} 94 ${54 + lo} Q86 ${60 + lo} 74 ${58 + lo} Z" fill="${fur}" ${ol()}/>
${ears}${scar}
<path d="M86 ${50 + lo} Q94 ${50 + lo} 96 ${54 + lo}" stroke="${INK}" stroke-width="1.6" fill="none"/>
<circle cx="95" cy="${49 + lo}" r="2.2" fill="${INK}"/>${tusk}
${eye(84, 44 + lo, 2.4, o.eye)}${o.teeth ? `<path d="M86 ${56 + lo} l2 3 2 -3 2 3" stroke="#f0e8d8" stroke-width="1.6" fill="none"/>` : ""}`];
  }

  // ---------- two-legged folk: bandits, diggers, zealots, hexers, trappers ----------
  const HEADS = {
    mole: (o) => `<ellipse cx="54" cy="30" rx="14" ry="12" fill="${o.skin}" ${ol()}/><path d="M64 32 Q74 32 74 36 Q70 40 62 38 Z" fill="#e7a3a3" ${ol(1.6)}/><path d="M42 22 Q54 12 66 22 L64 26 Q54 20 44 26 Z" fill="#8a7a5a" ${ol(1.8)}/>${eye(58, 28, 1.8, o.eye)}`,
    kerchief: (o) => `<circle cx="52" cy="28" r="12" fill="${o.skin}" ${ol()}/><path d="M40 30 Q52 36 64 30 L64 40 Q52 46 40 40 Z" fill="${o.cloth}" ${ol(1.8)}/><path d="M40 24 Q52 12 64 22 L64 26 Q52 18 40 28 Z" fill="#3a2a20" ${ol(1.6)}/>${eye(56, 27, 1.9, o.eye)}`,
    straw: () => `<circle cx="52" cy="30" r="12" fill="#e0b458" ${ol()}/><path d="M30 22 Q52 4 74 22 Q52 18 30 22 Z" fill="#c89a3a" ${ol(2)}/><path d="M36 22 h32" stroke="#7a4a2a" stroke-width="3"/><path d="M46 28 l4 0 M56 28 l4 0" stroke="${INK}" stroke-width="2.4"/><path d="M46 36 l3 -2 3 2 3 -2 3 2 3 -2" stroke="${INK}" stroke-width="1.6" fill="none"/>`,
    ghoul: (o) => `<path d="M42 34 Q40 16 54 16 Q68 18 66 34 Q60 42 50 40 Z" fill="${o.skin}" ${ol()}/><path d="M56 34 l2 4 2 -4 2 4" stroke="#e8e0cc" stroke-width="1.6" fill="none"/>${eye(52, 26, 2.2, o.eye)}${eye(60, 26, 2, o.eye)}`,
    frog: (o) => `<ellipse cx="54" cy="30" rx="15" ry="11" fill="${o.skin}" ${ol()}/><circle cx="48" cy="20" r="5" fill="${o.skin}" ${ol(1.6)}/><circle cx="60" cy="20" r="5" fill="${o.skin}" ${ol(1.6)}/>${eye(48, 20, 2, o.eye)}${eye(60, 20, 2, o.eye)}<path d="M44 34 Q56 40 68 32" stroke="${INK}" stroke-width="2" fill="none"/>`,
    turban: (o) => `<circle cx="52" cy="30" r="12" fill="${o.skin}" ${ol()}/><path d="M38 26 Q52 8 66 26 Q52 20 38 26 Z" fill="${o.cloth}" ${ol(2)}/><path d="M40 32 Q52 38 64 32 L64 38 Q52 44 40 38 Z" fill="${o.cloth}" opacity="0.9" ${ol(1.4)}/>${eye(56, 29, 1.9, o.eye)}`,
    hood: (o) => `<path d="M36 40 Q34 14 52 12 Q70 14 68 40 Q52 34 36 40 Z" fill="${o.cloth}" ${ol()}/><ellipse cx="54" cy="30" rx="9" ry="8" fill="#140c10"/>${eye(52, 29, 2, o.eye)}${eye(59, 29, 2, o.eye)}`,
    fur: (o) => `<path d="M36 38 Q34 14 52 12 Q70 14 68 38 Q52 32 36 38 Z" fill="#e8e4dc" ${ol()}/><circle cx="54" cy="30" r="9" fill="${o.skin}" ${ol(1.6)}/>${eye(57, 29, 1.9, o.eye)}<path d="M36 36 Q52 44 68 36" stroke="#b8b0a0" stroke-width="3" fill="none"/>`,
    sack: (o) => `<path d="M38 36 Q36 14 52 14 Q68 14 66 36 Q52 42 38 36 Z" fill="${o.cloth}" ${ol()}/><path d="M44 30 l14 0" stroke="${INK}" stroke-width="1.4"/><path d="M46 20 v14 M50 18 v16 M54 18 v16" stroke="#3a3020" stroke-width="1" opacity="0.6"/>${eye(48, 26, 2.4, o.eye)}${eye(58, 26, 2.4, o.eye)}`
  };
  const WEAPONS = {
    club: (s) => `<g transform="rotate(${-30 + s} 70 52)"><path d="M70 56 L70 22" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M70 56 L70 22" stroke="#8a5a32" stroke-width="5" stroke-linecap="round"/><circle cx="70" cy="22" r="7" fill="#7a4a2a" ${ol(2)}/></g>`,
    pick: (s) => `<g transform="rotate(${-30 + s} 70 52)"><path d="M70 60 L70 20" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M70 60 L70 20" stroke="#8a5a32" stroke-width="3.4" stroke-linecap="round"/><path d="M56 24 Q70 14 86 24 Q70 20 56 24 Z" fill="#aab4c0" ${ol(2)}/></g>`,
    candle: (s) => `<g transform="translate(${s / 3} 0)"><rect x="66" y="30" width="8" height="18" rx="2" fill="#efe4c8" ${ol(1.8)}/><path d="M70 30 q-4 -8 0 -12 q4 4 0 12" fill="#ffd24a" stroke="#ff8a2a" stroke-width="1"/></g>`,
    sling: (s) => `<path d="M64 46 Q78 ${30 + s} 82 ${18 + s}" stroke="#7a5a3a" stroke-width="2.4" fill="none"/><circle cx="82" cy="${18 + s}" r="4" fill="#8a8a8a" ${ol(1.6)}/>`,
    spear: (s) => `<path d="M60 70 L86 ${20 + s / 2}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M60 70 L86 ${20 + s / 2}" stroke="#9a7a52" stroke-width="3" stroke-linecap="round"/><path d="M86 ${20 + s / 2} l-2 -10 8 6 z" fill="#d8e4f0" ${ol(1.6)}/>`,
    staff: (s, o) => `<path d="M70 82 L70 ${18 + s / 4}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M70 82 L70 ${18 + s / 4}" stroke="#6a4a32" stroke-width="3.2" stroke-linecap="round"/><circle cx="70" cy="${16 + s / 4}" r="6" fill="${o.orb}" ${ol(1.8)}/><circle cx="70" cy="${16 + s / 4}" r="10" fill="${o.orb}" opacity="0.3"/>`,
    scimitar: (s) => `<g transform="rotate(${-20 + s} 66 54)"><path d="M66 56 Q90 40 80 14 Q84 36 66 50 Z" fill="#dfe7ef" ${ol(2)}/><path d="M62 56 h10" stroke="#c9a24c" stroke-width="4" stroke-linecap="round"/></g>`,
    censer: (s) => `<path d="M66 44 L72 ${60 + s / 3}" stroke="#5a4a32" stroke-width="2"/><circle cx="72" cy="${64 + s / 3}" r="6" fill="#6a7a3a" ${ol(1.8)}/><circle cx="76" cy="${56 + s / 3}" r="5" fill="#9aca4a" opacity="0.45"/><circle cx="80" cy="${50 + s / 3}" r="4" fill="#9aca4a" opacity="0.3"/>`,
    claws: () => `<path d="M64 52 l10 -2 M64 56 l10 2 M64 54 l12 0" stroke="#e8e0cc" stroke-width="2" stroke-linecap="round"/>`,
    cutlass: (s) => `<g transform="rotate(${-25 + s} 66 54)"><path d="M66 54 Q80 30 78 12 Q86 32 70 54 Z" fill="#e6eef6" ${ol(2)}/><path d="M60 56 Q66 50 74 56" stroke="#c9a24c" stroke-width="3" fill="none"/></g>`,
    hammer: (s) => `<g transform="rotate(${-35 + s} 68 54)"><path d="M68 58 L68 18" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M68 58 L68 18" stroke="#6a4a32" stroke-width="4" stroke-linecap="round"/><rect x="54" y="8" width="28" height="16" rx="3" fill="#5a5a66" ${ol(2.2)}/><path d="M58 12 h20" stroke="#a0a4b0" stroke-width="2"/></g>`
  };
  function folk(f, o) {
    const k = f ? 2 : -2, s = f ? 8 : 0;
    const [d, robe] = lin([[0, o.body[0]], [1, o.body[1]]]);
    const torso = o.robe
      ? `<path d="M38 40 Q52 34 64 40 L70 80 Q52 86 32 80 Z" fill="${robe}" ${ol()}/><path d="M36 80 Q52 ${84 + k} 68 80" stroke="${o.body[1]}" stroke-width="2" fill="none"/>`
      : `${legPair(42, 64, 16, k, o.pants ?? "#4a3a2a")}<path d="M38 40 Q52 34 64 40 L62 66 Q52 70 40 66 Z" fill="${robe}" ${ol()}/><path d="M40 58 h22" stroke="${o.belt ?? "#3a2a1a"}" stroke-width="3.4"/>`;
    const fat = o.fat ? `<ellipse cx="52" cy="58" rx="18" ry="14" fill="${robe}" ${ol()}/><circle cx="46" cy="56" r="3" fill="#9aca4a" opacity="0.7"/><circle cx="58" cy="62" r="2.4" fill="#9aca4a" opacity="0.7"/>` : "";
    const arm = `<path d="M58 46 Q66 50 68 54" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M58 46 Q66 50 68 54" stroke="${o.skin}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    const lump = o.hunch ? `<path d="M36 44 Q34 32 46 32" stroke="${o.body[0]}" stroke-width="8" fill="none" stroke-linecap="round"/>` : "";
    return [d, `${o.robe ? "" : ""}${torso}${fat}${lump}${HEADS[o.head](o)}${o.extraHead ?? ""}${WEAPONS[o.weapon](s, o)}${arm}${o.extra ?? ""}`];
  }

  // ---------- fliers: crows, gnats, gargoyles ----------
  function flier(f, o) {
    const w = f ? -14 : 8;
    const [d, body] = lin([[0, o.body[0]], [1, o.body[1]]]);
    const wing = (dir) => `<path d="M50 48 Q${50 + dir * 30} ${30 + w} ${50 + dir * 44} ${44 + w} Q${50 + dir * 30} ${50 + w / 2} 50 58 Z" fill="${o.wing}" ${ol(2)}/>`;
    if (o.swarm) {
      const bug = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${o.body[1]}" ${ol(1.4)}/><path d="M${x - r} ${y - r} q-4 ${-4 - w / 4} -8 0 M${x + r} ${y - r} q4 ${-4 - w / 4} 8 0" stroke="#d8e8f0" stroke-width="1.6" fill="none" opacity="0.8"/><circle cx="${x + r * 0.5}" cy="${y}" r="1.2" fill="#ff3a3a"/>`;
      return ["", `${bug(30, 40 + (f ? 4 : 0), 6)}${bug(56, 34, 7)}${bug(70, 56 - (f ? 4 : 0), 6)}${bug(42, 62, 5)}${bug(60, 70 + (f ? 3 : 0), 4)}`];
    }
    return [d, `${wing(-1)}
<ellipse cx="50" cy="54" rx="${o.wide ? 16 : 13}" ry="16" fill="${body}" ${ol()}/>
${o.horns ? `<path d="M56 30 l-4 -12 8 8 M66 32 l4 -12 2 12" fill="${o.body[1]}" ${ol(1.6)}/>` : ""}
<circle cx="62" cy="38" r="10" fill="${body}" ${ol()}/>
${o.beak ? `<path d="M70 36 L84 40 L70 44 Z" fill="${o.beak}" ${ol(1.6)}/>` : `<path d="M66 44 l2 3 2 -3 2 3" stroke="#e8e0cc" stroke-width="1.4" fill="none"/>`}
${eye(65, 36, 2.2, o.eye)}
<path d="M44 70 l-4 8 M54 70 l2 8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
${wing(1)}`];
  }

  // ---------- drakes: the roost's whelps and its two dragons (long neck, snout, horns, a tail and bat wings) ----------
  function drake(f, o) {
    const w = f ? -10 : 6;
    const [d, body] = lin([[0, o.body[0]], [1, o.body[1]]]);
    const wing = (back) => {
      const dx = back ? -8 : 0, tone = back ? o.wing[1] : o.wing[0];
      return `<path d="M${52 + dx} 48 L${30 + dx} ${8 + w} L${40 + dx} ${26 + w} L${50 + dx} ${12 + w} L${56 + dx} ${30 + w} L${70 + dx} ${18 + w} L${62 + dx} 50 Z" fill="${tone}" ${ol(2)}/>
<path d="M${52 + dx} 48 L${30 + dx} ${8 + w} M${52 + dx} 48 L${50 + dx} ${12 + w} M${54 + dx} 48 L${70 + dx} ${18 + w}" stroke="${INK}" stroke-width="1.6" fill="none" opacity="0.7"/>`;
    };
    return [d, `${wing(true)}
<path d="M30 58 Q14 ${60 + w / 3} 6 ${72 + w / 3} Q18 ${66 + w / 3} 32 66 Z" fill="${o.body[1]}" ${ol(2)}/>
<path d="M38 66 l-3 12 M54 68 l3 11" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M38 66 l-3 12 M54 68 l3 11" stroke="${o.body[1]}" stroke-width="2.6" stroke-linecap="round"/>
<ellipse cx="46" cy="58" rx="22" ry="13" fill="${body}" ${ol()}/>
<path d="M32 64 Q46 72 62 62" stroke="${o.belly}" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M58 54 Q64 40 72 32 L78 36 Q70 46 66 58 Z" fill="${body}" ${ol(2)}/>
<path d="M66 30 Q76 22 94 30 L92 37 Q80 40 70 40 Z" fill="${o.body[0]}" ${ol(2)}/>
<path d="M70 28 l-10 -12 13 7 M76 26 l-4 -13 9 10" fill="${o.horns}" ${ol(1.6)}/>
<path d="M28 50 l4 -6 3 6 4 -7 3 7 4 -6 3 6" fill="${o.horns}" ${ol(1.4)}/>
<path d="M82 37 l2 3 2 -3 2 3" stroke="#e8e0cc" stroke-width="1.3" fill="none"/>
${eye(80, 30, 2.4, o.eye)}
${o.breath ? `<circle cx="96" cy="34" r="3" fill="${o.breath}" opacity="0.8"/>` : ""}
${wing(false)}`];
  }

  // ---------- big ones: golems, giants, hulks ----------
  function hulk(f, o) {
    const k = f ? 3 : -3;
    const [d, body] = lin([[0, o.body[0]], [1, o.body[1]]]);
    const leg = `${legPair(36, 64, 18, k, o.body[1], 11)}`;
    const arms = `<path d="M24 40 Q${12 + k} 56 ${18 + k} 72" stroke="${INK}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M24 40 Q${12 + k} 56 ${18 + k} 72" stroke="${o.body[1]}" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M76 40 Q${88 - k} 56 ${82 - k} 72" stroke="${INK}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M76 40 Q${88 - k} 56 ${82 - k} 72" stroke="${o.body[0]}" stroke-width="10" fill="none" stroke-linecap="round"/>`;
    const fists = `<circle cx="${18 + k}" cy="74" r="7" fill="${o.body[1]}" ${ol(2)}/><circle cx="${82 - k}" cy="74" r="7" fill="${o.body[0]}" ${ol(2)}/>`;
    const mark = o.mark ?? "";
    const glow = o.glow ? `<circle cx="50" cy="52" r="10" fill="${o.glow}" opacity="0.8"/><circle cx="50" cy="52" r="5" fill="#fff" opacity="0.7"/>` : "";
    const head = o.head === "beard"
      ? `<circle cx="54" cy="24" r="11" fill="${o.skin}" ${ol()}/><path d="M44 28 Q54 48 64 28 Q54 34 44 28 Z" fill="${o.beard}" ${ol(1.8)}/>${eye(50, 22, 2, o.eye)}${eye(58, 22, 2, o.eye)}`
      : o.head === "furry" ? `<path d="M38 30 Q40 10 54 10 Q68 10 70 30 Q54 38 38 30 Z" fill="${o.body[0]}" ${ol()}/><ellipse cx="56" cy="24" rx="8" ry="6" fill="${o.skin}"/>${eye(53, 23, 2, o.eye)}${eye(60, 23, 2, o.eye)}`
        : `<path d="M42 30 Q42 14 54 14 Q66 14 66 30 Q54 34 42 30 Z" fill="${o.body[0]}" ${ol()}/>${eye(50, 24, 2.4, o.eye)}${eye(60, 24, 2.4, o.eye)}`;
    return [d, `${leg}${arms}<path d="M26 34 Q50 22 74 34 L72 66 Q50 76 28 66 Z" fill="${body}" ${ol()}/>${mark}${glow}${head}${fists}${o.extra ?? ""}`];
  }

  // ---------- crawlers: scorpions, spiders ----------
  function bug(f, o) {
    const k = f ? 4 : -4;
    const [d, shell] = lin([[0, o.body[0]], [1, o.body[1]]]);
    let legs = "";
    for (let i = 0; i < (o.legs ?? 6) / 2; i++) {
      const x = 36 + i * 10, dk = i % 2 ? k : -k;
      legs += `<path d="M${x} 58 Q${x - 6} ${66 + dk} ${x - 10} 78 M${x + 4} 58 Q${x + 10} ${66 - dk} ${x + 14} 76" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M${x} 58 Q${x - 6} ${66 + dk} ${x - 10} 78 M${x + 4} 58 Q${x + 10} ${66 - dk} ${x + 14} 76" stroke="${o.body[1]}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    }
    const tail = o.stinger ? `<path d="M30 56 Q10 50 14 ${30 + k} Q20 ${18 + k} 34 ${20 + k}" stroke="${INK}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M30 56 Q10 50 14 ${30 + k} Q20 ${18 + k} 34 ${20 + k}" stroke="${o.body[0]}" stroke-width="5.6" fill="none" stroke-linecap="round"/><path d="M34 ${20 + k} l8 2 -6 6 z" fill="${o.sting ?? "#e8d07a"}" ${ol(1.6)}/>` : "";
    const claws = o.pincers ? `<path d="M76 54 Q90 ${44 - k} 92 ${36 - k}" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M76 54 Q90 ${44 - k} 92 ${36 - k}" stroke="${o.body[0]}" stroke-width="3.4" fill="none"/><path d="M88 ${34 - k} l8 -4 -2 6 z M90 ${40 - k} l8 2 -6 4 z" fill="${o.body[0]}" ${ol(1.4)}/>` : "";
    const abdomen = o.legs === 8 ? `<ellipse cx="34" cy="52" rx="18" ry="15" fill="${shell}" ${ol()}/>${o.mark ?? ""}` : "";
    return [d, `${tail}${legs}${abdomen}<ellipse cx="56" cy="56" rx="${o.legs === 8 ? 14 : 22}" ry="12" fill="${shell}" ${ol()}/>
${o.legs === 8 ? "" : `<path d="M40 52 Q56 46 72 52 M42 58 Q56 54 70 58" stroke="${o.body[1]}" stroke-width="1.8" fill="none" opacity="0.6"/>`}
<circle cx="74" cy="54" r="8" fill="${o.body[0]}" ${ol(2)}/>${claws}${eye(76, 51, 1.8, o.eye)}${eye(80, 54, 1.6, o.eye)}${o.extra ?? ""}`];
  }

  // ---------- spirits: wraiths, wisps, whirlwinds ----------
  function spirit(f, o) {
    const sw = f ? 6 : -6;
    const [d, g] = lin([[0, o.body[0], 0.95], [1, o.body[1], 0.15]]);
    const [d2, aura] = rad([[0, o.glow, 0.55], [1, o.glow, 0]]);
    if (o.whirl) {
      let rings = "";
      for (let i = 0; i < 5; i++) rings += `<ellipse cx="${50 + (i % 2 ? sw : -sw) / 2}" cy="${24 + i * 12}" rx="${30 - i * 5}" ry="${6 - i * 0.6}" fill="none" stroke="${i % 2 ? o.body[0] : o.body[1]}" stroke-width="${5 - i * 0.5}" opacity="0.9"/>`;
      return [d2, `<circle cx="50" cy="50" r="46" fill="${aura}"/>${rings}<circle cx="${40 + sw}" cy="30" r="2" fill="${o.body[1]}"/><circle cx="${62 - sw}" cy="44" r="1.6" fill="${o.body[1]}"/>${eye(46, 30, 2, o.eye)}${eye(56, 30, 2, o.eye)}`];
    }
    if (o.wisp) {
      return [d + d2, `<circle cx="50" cy="50" r="44" fill="${aura}"/><path d="M50 ${18 + sw / 2} Q${70 + sw} 40 64 58 Q56 72 50 70 Q36 72 34 56 Q${30 - sw} 38 50 ${18 + sw / 2} Z" fill="${g}" ${ol(1.6)}/><circle cx="50" cy="52" r="9" fill="#fff" opacity="0.8"/>${eye(46, 50, 1.8, o.eye)}${eye(54, 50, 1.8, o.eye)}`];
    }
    return [d + d2, `<circle cx="50" cy="50" r="46" fill="${aura}"/>
<path d="M30 40 Q30 14 52 14 Q74 14 72 40 L74 66 Q${64 + sw} 74 ${60 + sw} 88 Q54 76 50 90 Q44 76 ${38 - sw} 88 Q${34 - sw} 74 28 66 Z" fill="${g}" ${ol(2)}/>
<ellipse cx="54" cy="34" rx="12" ry="11" fill="#0a0610"/>${eye(50, 33, 2.4, o.eye)}${eye(60, 33, 2.4, o.eye)}
<path d="M66 50 Q${82 + sw} 46 ${86 + sw} 38" stroke="${o.body[0]}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.85"/>${o.extra ?? ""}`];
  }

  const crown = (x, y, w, c = "#e8c04a") => `<path d="M${x} ${y} l0 -${w * 0.6} l${w * 0.25} ${w * 0.35} l${w * 0.25} -${w * 0.5} l${w * 0.25} ${w * 0.5} l${w * 0.25} -${w * 0.35} l0 ${w * 0.6} z" fill="${c}" ${ol(1.8)}/><circle cx="${x + w / 2}" cy="${y - w * 0.2}" r="${w * 0.09}" fill="#e0304a"/>`;

  const MONSTERS = {
    meadow_wolf: (f) => quad(f, { body: ["#a8987e", "#5e5040"], tail: "bushy", eye: "#ffd24a", teeth: true }),
    candle_digger: (f) => folk(f, { body: ["#8a6a4a", "#4a3828"], skin: "#7a6250", head: "mole", eye: "#ffe08a", weapon: "pick", extraHead: `<rect x="50" y="10" width="6" height="8" rx="1" fill="#efe4c8" ${ol(1.4)}/><path d="M53 10 q-3 -6 0 -9 q3 3 0 9" fill="#ffd24a"/>` }),
    candle_tosser: (f) => folk(f, { body: ["#7a5a3a", "#3a2a1a"], skin: "#7a6250", head: "mole", eye: "#ffe08a", weapon: "candle" }),
    bristle_boar: (f) => quad(f, { body: ["#7a5a48", "#3e2a20"], tail: "thin", ears: "pointy", spikes: "#2a1a12", tusks: true, eye: "#ff6a3a", thick: true }),
    thicket_bear: (f) => quad(f, { body: ["#8a5e3a", "#4a3020"], tail: "none", ears: "round", eye: "#1a0e08", thick: true }),
    digger_overseer: (f) => hulk(f, { body: ["#8a6a4a", "#4a3828"], skin: "#7a6250", eye: "#ffe08a", extra: `<path d="M44 14 Q54 4 64 14 L62 18 Q54 12 46 18 Z" fill="#c8a24a" ${ol(1.8)}/><rect x="51" y="2" width="6" height="8" fill="#efe4c8" ${ol(1.4)}/><path d="M54 2 q-3 -6 0 -9 q3 3 0 9" fill="#ffd24a"/>` }),
    harvest_crow: (f) => flier(f, { body: ["#3a3440", "#141018"], wing: "#24202a", beak: "#e8b43a", eye: "#ff4a3a" }),
    kerchief_thug: (f) => folk(f, { body: ["#8a6a3a", "#4a3a1a"], skin: "#d8a07a", head: "kerchief", cloth: "#c0302a", eye: "#2a1a10", weapon: "club" }),
    kerchief_slinger: (f) => folk(f, { body: ["#6a7a4a", "#3a4a2a"], skin: "#c8906a", head: "kerchief", cloth: "#c0302a", eye: "#2a1a10", weapon: "sling" }),
    straw_sentry: (f) => folk(f, { body: ["#6a5a8a", "#3a2a4a"], skin: "#e0b458", head: "straw", eye: "#000", weapon: "spear", pants: "#d8b458", extra: `<path d="M38 62 l-4 6 M62 62 l4 6 M44 40 l-6 -4" stroke="#e0b458" stroke-width="2"/>` }),
    harvest_golem: (f) => hulk(f, { body: ["#a07a4a", "#5a3e22"], eye: "#7dff9a", mark: `<path d="M32 40 h36 M32 50 h36 M32 60 h36" stroke="#3a2a14" stroke-width="2" opacity="0.6"/><circle cx="34" cy="38" r="2" fill="#c8c8c8"/><circle cx="66" cy="38" r="2" fill="#c8c8c8"/>` }),
    reaper_construct: (f) => hulk(f, { body: ["#8a8e98", "#4a4e58"], eye: "#ff4a3a", glow: "#ff6a3a", extra: `<path d="M84 70 L86 16 Q66 10 56 22 Q70 18 82 24" fill="#d8e0e8" ${ol(2)}/>` }),
    gloam_ghoul: (f) => folk(f, { body: ["#5a6a5a", "#2a3a2a"], skin: "#8a9a7a", head: "ghoul", eye: "#c8ff5a", weapon: "claws", hunch: true, pants: "#3a3a2a" }),
    night_howler: (f) => quad(f, { body: ["#3a3448", "#14101e"], tail: "bushy", mane: "#24202e", eye: "#ff3a5a", teeth: true, glow: "#6a3aaa" }),
    gloam_widow: (f) => bug(f, { body: ["#5a3a7a", "#24142e"], legs: 8, eye: "#ff3a5a", mark: `<path d="M30 48 l4 6 -4 6 -4 -6 z" fill="#ff4a6a"/>` }),
    hollow_wraith: (f) => spirit(f, { body: ["#6a7aa8", "#2a2a4a"], glow: "#6a7aff", eye: "#cfe0ff" }),
    bloodgnat: (f) => flier(f, { body: ["#8a2a2a", "#4a1414"], swarm: true }),
    mirejaw: (f) => quad(f, { body: ["#5a7a4a", "#2a3a22"], tail: "thin", ears: "none", shell: ["#4a5a32", "#2a3418"], low: true, teeth: true, eye: "#e8d04a", thick: true }),
    fen_hexer: (f) => folk(f, { body: ["#4a6a5a", "#22342a"], skin: "#6a9a5a", head: "frog", eye: "#ffe04a", weapon: "staff", orb: "#7aff8a", robe: true }),
    moss_hulk: (f) => hulk(f, { body: ["#4a7a3a", "#223a1a"], eye: "#e8ff8a", mark: `<path d="M30 44 q6 -6 12 0 q6 -6 12 0 q6 -6 12 0" stroke="#7aaa4a" stroke-width="4" fill="none"/><circle cx="40" cy="58" r="3" fill="#c8e86a"/><circle cx="60" cy="54" r="2.4" fill="#e86a8a"/>` }),
    dune_stinger: (f) => bug(f, { body: ["#c89a5a", "#7a5428"], stinger: true, pincers: true, eye: "#1a0e08" }),
    sand_reaver: (f) => folk(f, { body: ["#c8a46a", "#7a5a30"], skin: "#b07a52", head: "turban", cloth: "#e8dcc0", eye: "#1a0e08", weapon: "scimitar", pants: "#6a4a2a" }),
    dust_devil: (f) => spirit(f, { body: ["#e8c88a", "#a07a4a"], glow: "#e8b46a", eye: "#fff3a0", whirl: true }),
    sun_zealot: (f) => folk(f, { body: ["#e88a2a", "#8a3a1a"], skin: "#b07a52", head: "hood", cloth: "#c85a1a", eye: "#ffe04a", weapon: "staff", orb: "#ffd24a", robe: true }),
    sandstone_colossus: (f) => hulk(f, { body: ["#d8b47a", "#8a6a3a"], eye: "#3ad8ff", glow: "#3ad8ff", mark: `<path d="M30 44 l10 4 6 -6 10 6 M34 60 l12 -4 8 6" stroke="#6a4a22" stroke-width="2" fill="none"/>` }),
    rime_wolf: (f) => quad(f, { body: ["#e8eef6", "#8a9ab0"], tail: "bushy", eye: "#3ad8ff", teeth: true }),
    frost_wisp: (f) => spirit(f, { body: ["#cff0ff", "#5aa8e8"], glow: "#8ad8ff", eye: "#1a3a6a", wisp: true }),
    rime_trapper: (f) => folk(f, { body: ["#8a7a6a", "#4a3a2a"], skin: "#e0b49a", head: "fur", eye: "#1a2a3a", weapon: "spear", pants: "#5a4a3a" }),
    rime_brute: (f) => hulk(f, { body: ["#eef4fa", "#9aa8ba"], skin: "#8ab0d0", head: "furry", eye: "#1a3a6a" }),
    frost_giant: (f) => hulk(f, { body: ["#8ab4e0", "#3a5a8a"], skin: "#a8c8ea", head: "beard", beard: "#eef4fa", eye: "#cfefff", mark: `<path d="M30 46 h40" stroke="#5a4a3a" stroke-width="6"/>` }),
    magma_hound: (f) => quad(f, { body: ["#3a2a2a", "#140a0a"], tail: "thin", eye: "#ffd24a", cracks: "#ff7a1a", teeth: true, glow: "#ff5a1a" }),
    ember_wraith: (f) => spirit(f, { body: ["#ff9a3a", "#8a1a0a"], glow: "#ff6a1a", eye: "#fff3a0" }),
    molten_giant: (f) => hulk(f, { body: ["#4a3a3a", "#1a1010"], eye: "#ffd24a", glow: "#ff7a1a", mark: `<path d="M30 42 l10 6 6 -4 10 8 8 -4 M34 60 l10 -6 10 6" stroke="#ff8a2a" stroke-width="3" fill="none"/>` }),
    blight_gargoyle: (f) => flier(f, { body: ["#6a7a5a", "#2a3424"], wing: "#3a4a32", eye: "#c8ff4a", horns: true, wide: true }),
    roost_whelp: (f) => drake(f, { body: ["#5a3a34", "#1e1214"], wing: ["#a0402a", "#5a2014"], belly: "#c8885a", horns: "#e8d8b8", eye: "#ffd24a" }),
    plaguebearer: (f) => folk(f, { body: ["#6a6a4a", "#2a2a1a"], skin: "#a8b48a", head: "sack", cloth: "#8a7a5a", eye: "#c8ff4a", weapon: "censer", fat: true, robe: true }),
    ward_crystal: () => ["", `<path d="M50 8 L70 50 L50 94 L30 50 Z" fill="#9a5ae0" stroke="#e8d0ff" stroke-width="3"/>`],
    stitched_brute: (f) => hulk(f, { body: ["#b4b8a8", "#6a7064"], eye: "#c8ff4a", mark: `<path d="M34 40 l30 20 M36 46 l4 -4 M44 52 l4 -4 M52 58 l4 -4" stroke="#3a2a2a" stroke-width="2" fill="none"/><path d="M60 40 v24" stroke="#3a2a2a" stroke-width="2" stroke-dasharray="3 3"/>` })
  };
  const RADIUS = {
    meadow_wolf: 11, candle_digger: 10, candle_tosser: 10, bristle_boar: 13, thicket_bear: 18, digger_overseer: 24, harvest_crow: 8, kerchief_thug: 11, kerchief_slinger: 11,
    straw_sentry: 13, harvest_golem: 20, reaper_construct: 26, gloam_ghoul: 11, night_howler: 15, gloam_widow: 13, hollow_wraith: 24, bloodgnat: 8, mirejaw: 14, fen_hexer: 11,
    moss_hulk: 28, dune_stinger: 11, sand_reaver: 12, dust_devil: 12, sun_zealot: 11, sandstone_colossus: 29, rime_wolf: 11, frost_wisp: 9, rime_trapper: 12, rime_brute: 19,
    frost_giant: 30, magma_hound: 12, ember_wraith: 13, molten_giant: 30, blight_gargoyle: 13, plaguebearer: 12, stitched_brute: 30, roost_whelp: 10, ward_crystal: 18
  };

  // ---------- the eleven named foes with their own picture ----------
  const BOSSES = {
    // the roost's two dragons (raid, co-op only)
    obsidra: [(f) => drake(f, { body: ["#34303e", "#0c0a12"], wing: ["#6a1e18", "#3a0e0c"], belly: "#8a5a4a", horns: "#d8ccb4", eye: "#ff7a1a", breath: "#ff7a1a" }), 52],
    chromara: [(f) => drake(f, { body: ["#a04a9a", "#2a4a9a"], wing: ["#2a9a5a", "#c8a02a"], belly: "#e8d0f0", horns: "#f0e8d8", eye: "#ffe04a", breath: "#7aff8a" }), 44],
    old_bristleback: [(f) => quad(f, { body: ["#6a4a3a", "#2e1e16"], tail: "thin", spikes: "#e8dcc0", tusks: true, scar: true, eye: "#ff3a1a", thick: true, teeth: true, glow: "#ff6a3a" }), 40],
    foreman_grisk: [(f) => folk(f, { body: ["#6a4a2a", "#2a1a0a"], skin: "#7a6250", head: "mole", eye: "#ffe08a", weapon: "pick", belt: "#c9a24c",
      extraHead: `<path d="M38 22 Q54 6 70 22" fill="#c9a24c" ${ol(2)}/>${[44, 54, 64].map((x) => `<rect x="${x - 3}" y="4" width="6" height="10" rx="1" fill="#efe4c8" ${ol(1.2)}/><path d="M${x} 4 q-3 -6 0 -9 q3 3 0 9" fill="#ffd24a"/>`).join("")}` }), 38],
    harvest_reaper: [(f) => hulk(f, { body: ["#9a7a4a", "#4a3418"], eye: "#ff3a1a", glow: "#ffb43a", mark: `<path d="M30 40 h40 M30 52 h40" stroke="#3a2a14" stroke-width="2"/><circle cx="32" cy="38" r="2.4" fill="#d8d8d8"/><circle cx="68" cy="38" r="2.4" fill="#d8d8d8"/>`,
      extra: `<path d="M86 76 L88 6 Q60 0 48 14 Q66 8 84 16" fill="#e8eef4" ${ol(2.2)}/><path d="M12 76 L10 22 Q30 16 38 28 Q26 24 14 30" fill="#d8e0e8" ${ol(2)}/>` }), 42],
    captain_saltbeard: [(f) => folk(f, { body: ["#2a3a6a", "#141c3a"], skin: "#d8a07a", head: "kerchief", cloth: "#d8a07a", eye: "#1a0e08", weapon: "cutlass", belt: "#c9a24c", pants: "#e8e0d0",
      extraHead: `<path d="M34 22 Q52 2 72 20 Q52 14 34 22 Z" fill="#1a1a24" ${ol(2)}/><circle cx="52" cy="14" r="3" fill="#e8e0d0"/><path d="M40 34 Q50 52 62 34 Q52 40 40 34 Z" fill="#e8e4dc" ${ol(1.6)}/>`, extra: `<path d="M38 70 l-2 10" stroke="#6a4a2a" stroke-width="5" stroke-linecap="round"/>` }), 38],
    queen_sekhra: [(f) => bug(f, { body: ["#8a4ac8", "#3a1a5a"], stinger: true, pincers: true, eye: "#ffd24a", sting: "#ff4a8a", extra: crown(66, 44, 16) }), 40],
    the_sand_king: [(f) => folk(f, { body: ["#d8c8a0", "#8a7a5a"], skin: "#c8b48a", head: "hood", cloth: "#e8dcb8", eye: "#3ad8ff", weapon: "staff", orb: "#3ad8ff", robe: true,
      extraHead: `${crown(40, 14, 24)}<path d="M38 46 l28 4 M36 56 l32 4 M34 66 l36 4" stroke="#a89a78" stroke-width="2"/>` }), 44],
    hrimgar: [(f) => hulk(f, { body: ["#7aa4d8", "#2a4a7a"], skin: "#a8c8ea", head: "beard", beard: "#f4f8fc", eye: "#e0f8ff", mark: `<path d="M28 46 h44" stroke="#5a4a3a" stroke-width="7"/><circle cx="50" cy="46" r="5" fill="#c9a24c" ${ol(1.6)}/>`,
      extra: `<path d="M86 78 L84 30" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M86 78 L84 30" stroke="#cfe8ff" stroke-width="6" stroke-linecap="round"/><path d="M76 30 l8 -18 8 18 z" fill="#e8f6ff" ${ol(1.8)}/>` }), 44],
    ilsabet: [(f) => folk(f, { body: ["#8ac8f0", "#2a5a9a"], skin: "#e8eef8", head: "hood", cloth: "#4a8ad0", eye: "#e0f8ff", weapon: "staff", orb: "#cfefff", robe: true,
      extraHead: `<path d="M40 14 l4 -10 4 8 4 -12 4 12 4 -8 4 10" fill="#e8f6ff" ${ol(1.4)}/>`, extra: `<circle cx="30" cy="40" r="3" fill="#cfefff" opacity="0.8"/><circle cx="24" cy="60" r="2" fill="#cfefff" opacity="0.7"/>` }), 38],
    forgemaster_kragg: [(f) => hulk(f, { body: ["#6a4a3a", "#2a1a14"], skin: "#c88a6a", head: "beard", beard: "#2a1a14", eye: "#ffd24a", glow: "#ff8a2a",
      mark: `<path d="M34 38 L66 38 L64 70 L36 70 Z" fill="#4a3a2a" ${ol(1.8)}/>`, extra: `<g transform="translate(14 22)">${WEAPONS.hammer(f ? 10 : 0)}</g>` }), 40],
    stitched_colossus: [(f) => hulk(f, { body: ["#c4c8b8", "#6a7064"], eye: "#c8ff4a", glow: "#8aff3a", mark: `<path d="M30 38 l40 26 M70 38 l-40 26" stroke="#3a2a2a" stroke-width="2.4" stroke-dasharray="4 3"/>`,
      extra: `<path d="M82 74 q8 4 6 12 q-4 6 -10 2" stroke="#9aa0aa" stroke-width="4" fill="none"/>` }), 46],
    archlich_morvane: [(f) => folk(f, { body: ["#4a2a6a", "#140a24"], skin: "#d8d0c0", head: "hood", cloth: "#3a1a5a", eye: "#c88aff", weapon: "staff", orb: "#c88aff", robe: true,
      extraHead: `${crown(42, 14, 22, "#a89ac0")}<path d="M46 30 l2 -2 2 2 M56 30 l2 -2 2 2" stroke="#efe6d0" stroke-width="1.2"/>`, extra: `<circle cx="50" cy="60" r="34" fill="#8a4aff" opacity="0.12"/>` }), 38]
  };

  // ---------- the zones' ground ----------
  const ARENAS = {
    vale: { ground: ["#4f7a36", "#5a8a3c", "#456c2e", "#6a9a48"], edge: ["#2e5a24", "#1a3a16"], prop: "tree", small: "bush", pillar: ["#6a4a2a", "#3a7a2a", "#5a9a3a"] },
    fields: { ground: ["#8a7040", "#9a8048", "#7a6236", "#b09858"], edge: ["#7a5a32", "#4a341c"], prop: "haystack", small: "bale", pillar: ["#c8a24a", "#9a7a2a", "#6a4a1a"] },
    gloam: { ground: ["#2a2a24", "#32302a", "#22221e", "#3e3a30"], edge: ["#1a2018", "#0c100c"], prop: "deadtree", small: "stone", pillar: ["#3a3028", "#2a3a2a", "#1a2a1a"] },
    fen: { ground: ["#3a4a2e", "#445434", "#323e28", "#506640"], edge: ["#2a3a22", "#141e10"], prop: "willow", small: "reeds", pillar: ["#4a3a2a", "#4a6a3a", "#2a4a2a"] },
    dunes: { ground: ["#d8b47a", "#e0be86", "#c8a46a", "#ecd09a"], edge: ["#a87a4a", "#6a4a2a"], prop: "rock", small: "cactus", pillar: ["#c89a5a", "#9a6a3a", "#6a4a2a"] },
    frost: { ground: ["#dfe8f2", "#eaf0f8", "#cfdcea", "#f6faff"], edge: ["#9ab0c8", "#5a7090"], prop: "spire", small: "snowrock", pillar: ["#cfefff", "#8ac0e8", "#4a80b8"] },
    cinder: { ground: ["#2a2222", "#322828", "#221a1a", "#3e3030"], edge: ["#1a1212", "#0a0606"], prop: "basalt", small: "lavarock", pillar: ["#3a3232", "#221a1a", "#ff7a1a"] },
    blight: { ground: ["#4a4a3a", "#545440", "#3e3e30", "#6a6a4a"], edge: ["#2e2e22", "#16160e"], prop: "deadtree", small: "tomb", pillar: ["#4a4038", "#3a4a2a", "#2a3a1a"] }
  };

  function rngOf(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /** A seamless 256 x 256 ground tile: soft patches, then the zone's small details, every shape drawn three times across the seam. */
  function floorTile(id) {
    const a = ARENAS[id], g = a.ground;
    const rnd = rngOf(id.length * 104729 + id.charCodeAt(0) * 31 + id.charCodeAt(1));
    const wrap = (fn) => { let out = ""; for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) out += fn(dx, dy); return out; };
    let body = `<rect width="256" height="256" fill="${g[0]}"/>`;
    for (let i = 0; i < 26; i++) { const x = rnd() * 256, y = rnd() * 256, rx = 18 + rnd() * 34, ry = 12 + rnd() * 24, c = g[1 + Math.floor(rnd() * 3)]; body += wrap((dx, dy) => `<ellipse cx="${x + dx}" cy="${y + dy}" rx="${rx}" ry="${ry}" fill="${c}" opacity="0.55"/>`); }
    const detail = (x, y, r) => {
      switch (id) {
        case "vale": return r < 0.6 ? `<path d="M${x} ${y} l-2 -7 M${x + 3} ${y} l1 -8 M${x + 6} ${y} l3 -6" stroke="#7ab04a" stroke-width="1.6" stroke-linecap="round"/>` : r < 0.75 ? `<circle cx="${x}" cy="${y}" r="2" fill="${r < 0.68 ? "#f4f0e0" : "#f4d04a"}"/>` : `<ellipse cx="${x}" cy="${y}" rx="4" ry="2.6" fill="#7a7a6a" opacity="0.6"/>`;
        case "fields": return r < 0.55 ? `<path d="M${x} ${y} l-3 -8 M${x + 3} ${y} l0 -9 M${x + 6} ${y} l3 -8" stroke="#d8b858" stroke-width="1.4" stroke-linecap="round"/>` : `<path d="M${x - 8} ${y} q8 -3 16 0" stroke="#6a5028" stroke-width="2" fill="none" opacity="0.5"/>`;
        case "gloam": return r < 0.5 ? `<path d="M${x} ${y} q4 -5 8 0 q-4 4 -8 0 z" fill="${r < 0.25 ? "#5a3a22" : "#4a4a2a"}" opacity="0.8"/>` : `<circle cx="${x}" cy="${y}" r="1.4" fill="#1a1a14"/>`;
        case "fen": return r < 0.35 ? `<ellipse cx="${x}" cy="${y}" rx="${10 + r * 20}" ry="${6 + r * 10}" fill="#2a4a4a" opacity="0.55"/>` : r < 0.6 ? `<path d="M${x} ${y} l-1 -10 M${x + 3} ${y} l1 -12" stroke="#6a8a3a" stroke-width="1.6"/>` : `<circle cx="${x}" cy="${y}" r="2" fill="#6a7a3a" opacity="0.7"/>`;
        case "dunes": return r < 0.6 ? `<path d="M${x - 14} ${y} q14 -5 28 0" stroke="#b8925a" stroke-width="2" fill="none" opacity="0.6"/>` : `<circle cx="${x}" cy="${y}" r="1.6" fill="#a8824a" opacity="0.6"/>`;
        case "frost": return r < 0.5 ? `<path d="M${x - 12} ${y} q12 -4 24 0" stroke="#b8cce0" stroke-width="2" fill="none" opacity="0.6"/>` : `<path d="M${x} ${y - 3} v6 M${x - 3} ${y} h6" stroke="#ffffff" stroke-width="1.2" opacity="0.8"/>`;
        case "cinder": return r < 0.3 ? `<path d="M${x} ${y} l8 4 6 -4 8 6" stroke="#ff6a1a" stroke-width="2" fill="none" opacity="0.8"/>` : r < 0.6 ? `<circle cx="${x}" cy="${y}" r="1.8" fill="#ff9a3a" opacity="0.8"/>` : `<path d="M${x} ${y} l6 2" stroke="#120c0c" stroke-width="2"/>`;
        default: return r < 0.4 ? `<path d="M${x} ${y} l4 -6 4 6" stroke="#6a6a4a" stroke-width="1.6" fill="none"/>` : r < 0.55 ? `<circle cx="${x}" cy="${y}" r="3" fill="#7a9a3a" opacity="0.5"/>` : `<circle cx="${x}" cy="${y}" r="1.2" fill="#2a2a1e"/>`;
      }
    };
    for (let i = 0; i < 90; i++) { const x = 8 + rnd() * 240, y = 8 + rnd() * 240, r = rnd(); body += detail(x, y, r); }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`;
  }
  /** The arena's edge: a hedge, a fence, dark trees, dunes, snowbanks, rock. */
  function wallTile(id) {
    const [c1, c2] = ARENAS[id].edge;
    const rnd = rngOf(id.length * 7 + 3);
    let body = `<rect width="128" height="128" fill="${c2}"/>`;
    for (let i = 0; i < 18; i++) {
      const x = rnd() * 128, y = rnd() * 128, r = 12 + rnd() * 16;
      for (const dx of [-128, 0, 128]) for (const dy of [-128, 0, 128]) body += `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="${c1}" stroke="#000" stroke-opacity="0.35" stroke-width="2"/><circle cx="${x + dx - r * 0.3}" cy="${y + dy - r * 0.3}" r="${r * 0.4}" fill="#fff" opacity="0.08"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${body}</svg>`;
  }

  /** The zone's big obstacle in a 100 x 140 box (the footprint is the bottom 100 x 100). */
  function pillar(id) {
    const [c1, c2, c3] = ARENAS[id].pillar;
    const shadow = `<ellipse cx="50" cy="118" rx="44" ry="16" fill="#000" opacity="0.4"/>`;
    switch (ARENAS[id].prop) {
      case "tree": case "willow": {
        const [d, leaf] = rad([[0, c3], [1, c2]], 0.4, 0.35, 0.7);
        const droop = ARENAS[id].prop === "willow" ? `<path d="M14 60 q4 30 0 44 M26 64 q4 26 0 38 M74 64 q-4 26 0 38 M86 60 q-4 30 0 44" stroke="${c2}" stroke-width="5" fill="none" stroke-linecap="round"/>` : "";
        return [d, `${shadow}<path d="M42 118 L44 70 L56 70 L58 118 Q50 124 42 118 Z" fill="${c1}" ${ol(2.4)}/><circle cx="30" cy="50" r="24" fill="${leaf}" ${ol(2.4)}/><circle cx="70" cy="50" r="24" fill="${leaf}" ${ol(2.4)}/><circle cx="50" cy="32" r="28" fill="${leaf}" ${ol(2.4)}/><circle cx="42" cy="24" r="8" fill="#fff" opacity="0.12"/>${droop}`];
      }
      case "deadtree": return ["", `${shadow}<path d="M42 118 L46 60 Q30 40 22 30 M46 60 Q52 40 50 14 M52 58 Q66 44 80 38 M50 34 Q60 26 66 20" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M42 118 L46 60 Q30 40 22 30 M46 60 Q52 40 50 14 M52 58 Q66 44 80 38 M50 34 Q60 26 66 20" stroke="${c1}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M38 118 Q50 104 62 118 Z" fill="${c1}" ${ol(2)}/>`];
      case "haystack": { const [d, g] = lin([[0, c1], [1, c3]]); return [d, `${shadow}<path d="M12 116 Q14 50 50 30 Q86 50 88 116 Q50 126 12 116 Z" fill="${g}" ${ol(2.4)}/><path d="M24 70 q10 -6 20 0 M54 60 q10 -6 20 0 M30 94 q12 -6 24 0 M60 90 q10 -6 18 0" stroke="${c3}" stroke-width="2" fill="none"/><path d="M48 30 l2 -12 4 12" stroke="${c2}" stroke-width="2"/>`]; }
      case "rock": case "basalt": case "spire": {
        const [d, g] = lin([[0, c1], [1, c2]], 0, 0, 1, 0);
        const shape = ARENAS[id].prop === "spire" ? `M30 118 L40 20 L50 40 L58 8 L70 118 Z` : ARENAS[id].prop === "basalt" ? `M16 118 L18 40 L36 30 L54 36 L72 26 L84 38 L84 118 Z` : `M10 118 Q8 70 30 50 Q50 30 74 46 Q94 62 90 118 Z`;
        const lava = ARENAS[id].prop === "basalt" ? `<path d="M36 30 V118 M54 36 V118 M72 26 V118" stroke="#000" stroke-width="2" opacity="0.5"/><path d="M20 108 q16 -8 30 2 q14 8 32 -2" stroke="${c3}" stroke-width="3" fill="none"/>` : "";
        return [d, `${shadow}<path d="${shape}" fill="${g}" ${ol(2.6)}/>${lava}<path d="M34 58 Q40 50 50 48" stroke="#fff" stroke-width="3" opacity="0.2" fill="none"/>`];
      }
      default: throw new Error(id);
    }
  }
  /** The zone's small obstacle in a 100 x 140 box. */
  function grave(id) {
    const [c1, c2, c3] = ARENAS[id].pillar;
    const shadow = `<ellipse cx="50" cy="118" rx="40" ry="12" fill="#000" opacity="0.4"/>`;
    switch (ARENAS[id].small) {
      case "bush": return ["", `${shadow}<circle cx="34" cy="96" r="20" fill="${c2}" ${ol(2.2)}/><circle cx="66" cy="96" r="20" fill="${c2}" ${ol(2.2)}/><circle cx="50" cy="82" r="22" fill="${c3}" ${ol(2.2)}/><circle cx="44" cy="80" r="3" fill="#e84a5a"/><circle cx="60" cy="90" r="3" fill="#e84a5a"/>`];
      case "bale": return ["", `${shadow}<rect x="16" y="70" width="68" height="44" rx="6" fill="${c1}" ${ol(2.4)}/><path d="M34 70 v44 M66 70 v44" stroke="${c3}" stroke-width="3"/><path d="M20 80 h60 M20 92 h60 M20 104 h60" stroke="${c2}" stroke-width="1.4" opacity="0.7"/>`];
      case "stone": case "snowrock": case "lavarock": {
        const top = ARENAS[id].small === "snowrock" ? `<path d="M22 80 Q50 58 80 80 Q50 72 22 80 Z" fill="#f6faff" ${ol(1.6)}/>` : ARENAS[id].small === "lavarock" ? `<path d="M30 100 l10 -6 8 6 10 -4" stroke="#ff7a1a" stroke-width="3" fill="none"/>` : `<path d="M30 96 q8 -4 14 2" stroke="#4a6a3a" stroke-width="4" fill="none"/>`;
        return ["", `${shadow}<path d="M14 116 Q12 84 34 72 Q54 62 74 74 Q90 86 86 116 Z" fill="${ARENAS[id].small === "snowrock" ? "#8a9ab0" : ARENAS[id].small === "lavarock" ? "#2a2222" : "#6a6a62"}" ${ol(2.4)}/>${top}`];
      }
      case "reeds": return ["", `${shadow}${[24, 34, 44, 54, 64, 74].map((x, i) => `<path d="M${x} 116 Q${x + (i % 2 ? 6 : -6)} 80 ${x + (i % 2 ? 2 : -2)} ${54 + (i % 3) * 8}" stroke="${INK}" stroke-width="5" fill="none"/><path d="M${x} 116 Q${x + (i % 2 ? 6 : -6)} 80 ${x + (i % 2 ? 2 : -2)} ${54 + (i % 3) * 8}" stroke="#6a8a3a" stroke-width="2.6" fill="none"/><ellipse cx="${x + (i % 2 ? 2 : -2)}" cy="${58 + (i % 3) * 8}" rx="3" ry="8" fill="#6a4a2a" ${ol(1.4)}/>`).join("")}`];
      case "cactus": return ["", `${shadow}<path d="M42 118 V44 Q42 34 50 34 Q58 34 58 44 V118 Z" fill="#5a8a3a" ${ol(2.4)}/><path d="M42 80 H30 V60 Q30 54 36 54" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M42 80 H30 V60" stroke="#5a8a3a" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M58 90 H70 V68" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M58 90 H70 V68" stroke="#5a8a3a" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="50" cy="32" r="4" fill="#e84a8a"/>`];
      case "tomb": return ["", `${shadow}<path d="M26 116 V58 Q26 34 50 34 Q74 34 74 58 V116 Z" fill="#6a6a5a" ${ol(2.6)}/><path d="M34 46 l10 14 -6 10 10 12" stroke="${INK}" stroke-width="2" fill="none" opacity="0.6"/><path d="M60 40 l6 -10 6 4" fill="#6a6a5a" ${ol(2)}/><path d="M30 110 q10 -10 20 0" stroke="#7a9a3a" stroke-width="4" fill="none"/>`];
      default: throw new Error(id);
    }
  }

  /** Ground decals (the zones' own; the crypt's bones, skull, crack, moss, puddle and rubble are in the first sheet). */
  const DECALS = {
    grass: () => ["", `<path d="M30 70 l-6 -22 M36 70 l0 -26 M42 70 l6 -20 M58 72 l-4 -18 M64 72 l2 -22 M70 72 l8 -16" stroke="#5a8a3a" stroke-width="3" stroke-linecap="round"/><path d="M36 70 l0 -26 M64 72 l2 -22" stroke="#8ac05a" stroke-width="1.4"/>`],
    flowers: () => ["", [[30, 50, "#f4f0e0"], [52, 40, "#f4d04a"], [66, 60, "#e86a8a"], [42, 66, "#8ab4f0"]].map(([x, y, c]) => `<path d="M${x} ${y + 4} v12" stroke="#4a7a2a" stroke-width="2"/>${[0, 72, 144, 216, 288].map((a) => `<circle cx="${x + 4 * Math.cos((a * Math.PI) / 180)}" cy="${y + 4 * Math.sin((a * Math.PI) / 180)}" r="3" fill="${c}"/>`).join("")}<circle cx="${x}" cy="${y}" r="2" fill="#e8a43a"/>`).join("")],
    stones: () => ["", `<ellipse cx="34" cy="60" rx="10" ry="7" fill="#8a8a80" ${ol(1.8)}/><ellipse cx="58" cy="52" rx="7" ry="5" fill="#9a9a90" ${ol(1.6)}/><ellipse cx="62" cy="70" rx="5" ry="4" fill="#7a7a70" ${ol(1.4)}/>`],
    wheat: () => ["", [30, 42, 54, 66].map((x, i) => `<path d="M${x} 80 Q${x + 4} 54 ${x + (i % 2 ? 6 : 2)} 30" stroke="#b8923a" stroke-width="2" fill="none"/><ellipse cx="${x + (i % 2 ? 6 : 2)}" cy="32" rx="3.4" ry="9" fill="#e8c45a" ${ol(1.2)}/>`).join("")],
    hay: () => ["", `<path d="M20 62 l30 -6 M24 70 l34 -10 M30 60 l26 8 M44 72 l30 -14 M50 58 l28 6" stroke="#d8b458" stroke-width="2.4" stroke-linecap="round"/>`],
    leaves: () => ["", [[34, 50, "#8a4a1a", 20], [58, 60, "#6a6a2a", -30], [46, 70, "#a85a22", 60]].map(([x, y, c, a]) => `<path d="M${x} ${y} q8 -8 16 0 q-8 8 -16 0 z" fill="${c}" ${ol(1.2)} transform="rotate(${a} ${x + 8} ${y})"/>`).join("")],
    mushrooms: () => ["", [[36, 64, 9, "#c83a2a"], [56, 58, 7, "#d8c8a0"], [64, 70, 5, "#c83a2a"]].map(([x, y, r, c]) => `<path d="M${x} ${y} v${r}" stroke="#efe6d0" stroke-width="${r / 2}"/><path d="M${x - r} ${y} Q${x} ${y - r * 1.4} ${x + r} ${y} Z" fill="${c}" ${ol(1.4)}/><circle cx="${x - r / 3}" cy="${y - r / 3}" r="1.4" fill="#fff"/>`).join("")],
    roots: () => ["", `<path d="M10 60 Q30 50 50 58 Q70 66 92 52 M40 56 Q44 70 36 80 M64 62 Q70 74 80 78" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M10 60 Q30 50 50 58 Q70 66 92 52 M40 56 Q44 70 36 80 M64 62 Q70 74 80 78" stroke="#4a3a2a" stroke-width="4" fill="none" stroke-linecap="round"/>`],
    reeds: () => ["", [36, 46, 56, 64].map((x, i) => `<path d="M${x} 80 Q${x + 2} 50 ${x + (i % 2 ? 5 : -3)} 30" stroke="#6a8a3a" stroke-width="2.4" fill="none"/>`).join("") + `<ellipse cx="51" cy="40" rx="2.6" ry="7" fill="#6a4a2a"/>`],
    lilies: () => { const [d, g] = rad([[0, "#2a5a5a", 0.6], [1, "#1a3a3a", 0]]); return [d, `<ellipse cx="50" cy="56" rx="44" ry="28" fill="${g}"/><path d="M36 54 a10 8 0 1 0 8 -6 l-8 6 z" fill="#4a8a3a" ${ol(1.4)}/><path d="M60 62 a8 6 0 1 0 6 -5 l-6 5 z" fill="#5a9a4a" ${ol(1.2)}/><circle cx="40" cy="52" r="3" fill="#f4c0d0"/>`]; },
    ripples: () => ["", `<path d="M14 50 q18 -8 36 0 t36 0 M20 64 q16 -6 32 0 t32 0" stroke="#b8925a" stroke-width="2.4" fill="none" opacity="0.7"/>`],
    cactus: () => ["", `<path d="M50 74 V44 M50 60 H40 V50 M50 54 H60 V46" stroke="${INK}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M50 74 V44 M50 60 H40 V50 M50 54 H60 V46" stroke="#5a8a3a" stroke-width="5.6" fill="none" stroke-linecap="round"/>`],
    snow: () => { const [d, g] = rad([[0, "#ffffff", 0.9], [1, "#e0ecf8", 0]]); return [d, `<ellipse cx="50" cy="54" rx="44" ry="24" fill="${g}"/>`]; },
    ice: () => ["", `<path d="M20 56 L40 44 L64 48 L82 60 L60 70 L34 68 Z" fill="#bfe4fa" opacity="0.75" ${ol(1.4)}/><path d="M36 54 L52 50 M54 60 L68 58" stroke="#fff" stroke-width="2" opacity="0.8"/>`],
    embers: () => { const [d, g] = rad([[0, "#ff8a2a", 0.7], [1, "#ff3a0a", 0]]); return [d, `<ellipse cx="50" cy="54" rx="34" ry="20" fill="${g}"/><circle cx="40" cy="52" r="2.4" fill="#ffd24a"/><circle cx="58" cy="58" r="2" fill="#ffd24a"/><circle cx="52" cy="46" r="1.6" fill="#fff3a0"/>`]; },
    ash: () => { const [d, g] = rad([[0, "#6a6060", 0.7], [1, "#3a3030", 0]]); return [d, `<ellipse cx="50" cy="54" rx="40" ry="22" fill="${g}"/>`]; },
    blight: () => { const [d, g] = rad([[0, "#7aaa2a", 0.55], [1, "#3a5a1a", 0]]); return [d, `<ellipse cx="50" cy="54" rx="44" ry="26" fill="${g}"/><circle cx="40" cy="52" r="4" fill="#a8d84a" opacity="0.6"/><circle cx="60" cy="60" r="3" fill="#a8d84a" opacity="0.5"/>`]; }
  };
  const BIG_DECALS = ["lilies", "snow", "embers", "ash", "blight", "roots", "ripples"];

  return { MONSTERS, RADIUS, BOSSES, ARENA_IDS: Object.keys(ARENAS), floorTile, wallTile, pillar, grave, DECALS, BIG_DECALS };
}
