# Promotion ladder and Mute rank (8 December 2026)

Owner decisions, 8 Dec 2026 (project thread "Improve the Ready to promote panel"):

- Ranks, top to bottom: **Guild Master, Co-GM, Officer, Raider, Veteran, Member, Alt, Mute, Initiate**. Initiate is the lowest rank
  so that WoW puts every new member straight into it (the game always uses the lowest rank for a new member).
- Steps:
  - Initiate -> Member: the first rule (`/officer promotion rule`) as it is: 7 days, a linked character and 3 hours of voice a week.
  - Member -> Veteran: 30 days as Member and level 60.
  - Veteran -> Raider: level 60 and on a raid core's roster (not on trial, core not archived).
  - Officer, Co-GM and Guild Master: never suggested.
  - Alt and Mute: never promoted, never suggested. Officers move people in and out of Mute by hand.

## How it works

- Bot (`src/services/promotion.ts`): `DEFAULT_PROMOTION_STEPS` holds the two later steps; `planSteps` builds each step's ready and
  waiting lists (reason codes `level:<have>:<need>`, `raids:<have>:<need>`, `core`). The ladder is for the in-game panel only (owner,
  8 Dec 2026: "only in game WoW ranks, not Discord"): the officers' Discord list, the weekly post and Discord roles are unchanged. There is no command to change the steps yet (the `/officer` command is at Discord's 4000-character limit); `stepsFrom` already
  reads a stored list for when one is added.
- Feed (`promotion-feed.ts`) and companion (`standings-format.mjs`): an optional `steps` table, ignored by older addons.
- Addon (`Promotion.lua`): a step is offered only when the guild has a rank with the step's `toRank` name above the member, below the
  officer ranks, and not Alt or Mute. Rows read "Name -> Veteran". `RosterTools.isMuteRank` and `promoteTarget` skip Alt and Mute on
  the way up, so an Initiate's promotion to Member is three `/gpromote` pastes (Initiate -> Mute -> Alt -> Member), walked through
  by the panel's "continue" rows.
- `src/services/alt-rank.ts` has `MUTE_RANK_NAMES` (Mute, Muted, Muet, Muette, Silenced); the addon keeps a copy.
