import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { CRAFT_PREFIX } from "./craft-board.js";

// Plain-English views for /craft list, /craft mine and /craft who: the text plus
// one-press buttons that reuse the board's existing handlers (customId craft:<id>:<action>
// and craft:ask:<itemKey>), so nothing has to be copied from a reply.

type Row = { id: string; item: string; quantity: number; profession: string | null; materialsProvided: boolean; note: string | null };
type ListRow = Row & { createdAt: Date; requester: { displayName: string } };
type MineRow = ListRow & { requesterId: string; status: string; crafter: { displayName: string } | null };

export function describeRequest(request: Row): string {
  return `${request.quantity} × **${request.item}**${request.profession ? ` (${request.profession})` : ""}`
    + `${request.materialsProvided ? ", mats provided" : ""}${request.note ? ` — ${request.note}` : ""}`;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const button = (id: string, action: string, label: string, style: ButtonStyle) =>
  new ButtonBuilder().setCustomId(`${CRAFT_PREFIX}${id}:${action}`).setLabel(clip(label, 80)).setStyle(style);

// Lines joined under a character budget; says how many were cut instead of cutting mid-line.
export function fitLines(lines: string[], budget = 1700): { text: string; hidden: number } {
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    const next = size + line.length + 1;
    if (next > budget) break;
    kept.push(line);
    size = next;
  }
  return { text: kept.join("\n"), hidden: lines.length - kept.length };
}

export function listView(requests: ListRow[], profession?: string | null) {
  if (requests.length === 0) {
    return { content: profession
      ? `No open ${profession} requests. Try /craft list without a profession, or ask for something with /craft request.`
      : "No open craft requests right now. Need something made? Use /craft request (or /craft who to see who can make it).", components: [] };
  }
  const lines = requests.map((r) => `• ${describeRequest(r)} for ${r.requester.displayName} <t:${Math.floor(r.createdAt.getTime() / 1000)}:R>`);
  const { text, hidden } = fitLines(lines);
  const shown = requests.length - hidden;
  const more = hidden > 0 ? `\n-# +${hidden} more not shown: filter with the profession option.` : requests.length >= 25 ? "\n-# Showing the oldest 25: filter with the profession option for the rest." : "";
  // One "I'll craft it" button per request (Discord allows 25), in the order of the lines.
  const buttons = requests.slice(0, Math.min(shown, 25)).map((r) => button(r.id, "claim", `I'll craft ${r.quantity}× ${r.item}`, ButtonStyle.Success));
  return { content: `${text}${more}\n-# Press a button to take a request. You'll mark it done from /craft mine.`, components: rowsOf(buttons) };
}

export function mineView(requests: MineRow[], memberId: string) {
  if (requests.length === 0) return { content: "Nothing open. Ask for something with /craft request, or take one from /craft list.", components: [] };
  const lines = requests.map((r) => r.requesterId === memberId
    ? `📝 ${describeRequest(r)} — ${r.status === "CLAIMED" ? `being crafted by ${r.crafter?.displayName}` : "waiting for a crafter"}`
    : `🔨 ${describeRequest(r)} for ${r.requester.displayName} (you claimed it)`);
  const { text, hidden } = fitLines(lines);
  // Discord shows 5 button rows: one row per request, so the first five get their buttons.
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (const r of requests.slice(0, Math.min(5, requests.length - hidden))) {
    const name = clip(r.item, 30);
    const own = r.requesterId === memberId;
    const row = new ActionRowBuilder<ButtonBuilder>();
    if (!own) row.addComponents(button(r.id, "done", `Done: ${name}`, ButtonStyle.Success), button(r.id, "release", "Give back", ButtonStyle.Secondary));
    else row.addComponents(button(r.id, "cancel", `Cancel: ${name}`, ButtonStyle.Danger));
    rows.push(row);
  }
  const more = hidden > 0 ? `\n-# +${hidden} more not shown.` : requests.length > 5 ? "\n-# Buttons cover the first 5; use /craft done, release or cancel for the others." : "";
  return { content: `${text}${more}`, components: rows };
}

export function whoRequestRows(matches: { itemKey: number; itemName: string }[]) {
  const buttons = matches.slice(0, 5).map((m) => new ButtonBuilder().setCustomId(`${CRAFT_PREFIX}ask:${m.itemKey}`).setLabel(clip(`Request ${m.itemName}`, 80)).setStyle(ButtonStyle.Primary));
  return rowsOf(buttons);
}

function rowsOf(buttons: ButtonBuilder[]) {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + 5)));
  return rows;
}
