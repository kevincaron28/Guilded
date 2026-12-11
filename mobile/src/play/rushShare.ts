// The crypt rush's share card (engine 4): a spoiler-free strip of the minute, Wordle style. Six cells of 10 seconds each tell
// how it went without telling the crypt's secrets: clean, a scratch, a close call, the Crypt Lord down, fallen, or not reached.
import type { Lang } from "../i18n";
import { TRASH_PULL_PLAY_URL } from "../links";
import { STEPS_PER_SECOND, comboMult, omenDef, type RunState } from "./engine";

const SEG = 10 * STEPS_PER_SECOND;
export type Cell = "clean" | "scratch" | "close" | "boss" | "fallen" | "none";
export const CELL_EMOJI: Record<Cell, string> = { clean: "🟩", scratch: "🟨", close: "🟥", boss: "👑", fallen: "💀", none: "⬛" };

/** The six cells of a finished (or given up) rush. */
export function rushCells(run: Pick<RunState, "rush" | "tick" | "alive" | "bossDown" | "bossTick" | "maxHp">): Cell[] {
  const lost = run.rush?.lost ?? [0, 0, 0, 0, 0, 0];
  return lost.map((hp, i): Cell => {
    const from = i * SEG, to = from + SEG;
    if (run.tick <= from) return "none";
    if (!run.alive && run.tick > from && run.tick <= to) return "fallen";
    if (run.bossDown && run.bossTick >= from && run.bossTick < to) return "boss";
    if (hp <= 0) return "clean";
    return hp * 4 < run.maxHp ? "scratch" : "close";
  });
}

/** The text a player shares: the game, the day and its omen, the strip, the score, the best combo and the link. */
export function rushShareText(lang: Lang, run: RunState, score: number, day: string | null): string {
  const omen = run.rush ? omenDef(run.rush.omen) : undefined;
  const fr = lang === "fr";
  const best = run.rush?.best ?? 0;
  const mult = (comboMult(best) / 10).toLocaleString(fr ? "fr-CA" : "en-CA");
  const head = `Trash Pull · ${fr ? "Crypte du jour" : "Daily Crypt"}${day ? ` ${day}` : ` (${fr ? "entraînement" : "practice"})`}`;
  const lines = [
    head,
    omen ? `${fr ? "Présage" : "Omen"}: ${omen.name[lang]}` : "",
    rushCells(run).map((c) => CELL_EMOJI[c]).join(""),
    `${score.toLocaleString(fr ? "fr-CA" : "en-CA")} ${fr ? "pts" : "pts"} · ${fr ? "combo" : "combo"} ${best} (x${mult})${run.bossDown ? ` · ${fr ? "Seigneur vaincu" : "Crypt Lord down"}` : ""}`,
    TRASH_PULL_PLAY_URL
  ];
  return lines.filter(Boolean).join("\n");
}
