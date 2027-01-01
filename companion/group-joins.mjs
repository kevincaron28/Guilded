import { linkedMapKey } from "./standings-format.mjs";

// Party invite helper (app audit, live dungeon finder stage 3): somebody took a seat in a group this PC's player leads. Only the
// leader's game can invite, and an addon reads new data only after a /reload, so the companion says it in Windows and puts the
// "/invite Name" line on the clipboard: paste it in the game's chat and press Enter. Nothing is typed or sent for the player.

const ROLES = { T: "tank", H: "healer", D: "damage" };
// What the game accepts after /invite: letters of any alphabet, spaces, apostrophes, hyphens. Anything else is never put on the clipboard.
const CHARACTER = /^[\p{L}][\p{L}' -]{0,38}[\p{L}]$/u;

export const inviteLine = (name) => CHARACTER.test(String(name ?? "")) ? `/invite ${name}` : null;

/**
 * Compares each standings answer with the one before. The first answer after a start is only a baseline; a group first seen later
 * tells everybody in it but the leader. Returns [{ groupId, title, name, role, character }] for the groups led by one of this
 * PC's characters (namesKey: linkedMapKey names, one a line, as standings.mjs returns them).
 */
export function createGroupJoinWatch() {
  let seats = null;
  return {
    observe(groups, namesKey) {
      if (!Array.isArray(groups)) return []; // an older bot, or an answer without groups: keep what was known
      const mine = new Set(String(namesKey ?? "").split("\n").filter(Boolean));
      const next = new Map(), joined = [];
      for (const group of groups) {
        if (!group || typeof group.id !== "string" || !Array.isArray(group.members)) continue;
        const seated = group.members.filter((member) => member && typeof member.name === "string" && member.name && member.waiting !== true);
        next.set(group.id, new Set(seated.map((member) => linkedMapKey(member.name))));
        const leader = linkedMapKey(group.leader);
        if (!seats || !leader || !mine.has(leader)) continue;
        const before = seats.get(group.id) ?? new Set();
        for (const member of seated) {
          const key = linkedMapKey(member.name);
          if (key === leader || mine.has(key) || before.has(key)) continue;
          // Without a class the name is the player's Discord name, not a character the game could invite.
          joined.push({ groupId: group.id, title: String(group.title ?? "").slice(0, 80), name: member.name, role: ROLES[member.role] ?? null, character: !!member.class });
        }
      }
      seats = next;
      return joined;
    }
  };
}

/** What the companion does with those joins: one Windows notification each, the last one's invite line on the clipboard. */
export function createInviteHelper({ enabled, gameOpen, streaming, copy, notify, text, now = Date.now }) {
  const told = new Map(); // two connections of one guild both report the same join
  return (joins) => {
    if (!Array.isArray(joins) || !joins.length || !enabled() || !gameOpen()) return 0;
    const at = now();
    for (const [key, when] of told) if (at - when > 120_000) told.delete(key);
    let shown = 0;
    for (const join of joins) {
      const key = `${join.groupId}:${linkedMapKey(join.name)}`;
      if (told.has(key)) continue;
      told.set(key, at);
      const line = join.character ? inviteLine(join.name) : null;
      if (line) copy(line);
      const title = streaming() ? text("A player joined your group") : join.role ? text(`{0} joined your group as ${join.role}`, join.name) : text("{0} joined your group", join.name);
      notify({ title, body: line ? text("The invite line is copied: paste it in the game's chat and press Enter.") : text("Ask which character to invite: only their Discord name is known."), line });
      shown += 1;
    }
    return shown;
  };
}
