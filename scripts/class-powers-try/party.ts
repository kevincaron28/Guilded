import { HEROES, stepParty, viewAs, type PartyInput } from "/home/claude/guilded/mobile/src/play/engine.ts";
import { DUNGEONS, partyRun, type Seat } from "/home/claude/guilded/mobile/src/coop/party.ts";
import { newHero } from "/home/claude/guilded/mobile/src/campaign/progress.ts";
import { kiter } from "/home/claude/guilded/scripts/trash-pull-bots.ts";
let picked = 0, down = 0, same = 0, max = 0, cards = 0, offeredHeld = 0; const secs: number[] = [], per: number[] = []; let ex = "";
for (const { stage } of DUNGEONS.slice(0, 6)) for (let r = 0; r < 4; r++) {
  const seats: Seat[] = [0, 1, 2].map((i) => { const h = newHero(HEROES[(r * 3 + i * 2) % 9]!.id); h.level = stage.level + 3; return { name: "P" + i, hero: HEROES[(r * 3 + i * 2) % 9]!.id, save: h }; });
  const p = partyRun(stage.id, seats, 1000 * r + stage.level * 17 + 7); let n = 0;
  while (p.run.phase !== "done") {
    const inputs = p.members.map((m, i): PartyInput => {
      if (!m.alive) return { stick: 0, pick: -1 };
      let pick = -1;
      if (m.offers.length) { cards++; n++; const f = m.offers.findIndex((o) => o.kind === "feat"); pick = f >= 0 ? f : 0; if (f >= 0) { const o = m.offers[f]!, had = (m as any).feats?.find((x: any) => x.id === o.id)?.level ?? 0; picked++; if (had) { offeredHeld++; if (o.level < had) { down++; ex ||= `${m.hero} ${o.id} ${had} -> ${o.level}`; } if (o.level === had) same++; } max = Math.max(max, o.level); } }
      return { stick: kiter(viewAs(p, i)), pick };
    });
    stepParty(p, inputs);
  }
  secs.push(p.run.tick / 30); per.push(n / 3);
}
console.log({ cards, picked, offeredHeld, down, same, max, ex, secs: secs.sort((a, b) => a - b)[secs.length >> 1], cardsEach: per.reduce((a, b) => a + b, 0) / per.length });
