# Full system audit and competitor research: plan (night of 2 to 3 December 2026)

The owner asked for this on 2 December: a complete audit of every project, giving a whole picture, plus research into what competitors do, ending in planned improvements. It starts when the owner is done playing WoW, so no worker touches the desktop or the game while he plays.

## How it runs

- The coordinator (master session) starts one worker session per track. Workers run on Sonnet, read only, and must not merge, deploy or publish.
- Each worker writes one report: `docs/plans/AUDIT_2026-12-03_<TRACK>.md` in the Guilded checkout, or the same folder in the project's own repo for the other projects. Every report has the same sections:
  1. What exists today: features, numbers and file pointers.
  2. Weaknesses, ranked by harm and effort, with `file:line` evidence.
  3. Competitors: who they are, what they do better, and what we do better, with links.
  4. Improvements proposed: small, medium and large, each with a one-line why.
- No reading of production member data. Live public pages, the code, the docs and public competitor sites are fine.
- Reuse earlier audits instead of redoing them: `AUDIT_2026-12-02_*` (Guilded, already partly fixed), and the Goblin Ledger audit of 2 December.
- At the end, the coordinator merges everything into `AUDIT_2026-12-03_SUMMARY.md`: one ranked improvement roadmap across all projects, split into "before 9 Dec", "December" and "Q1 2027", with the decisions that need the owner.

## Tracks

| # | Track | Scope | Competitors to study |
|---|---|---|---|
| 1 | Guilded bot and Discord | `src/`, commands, cards, roles, raids, seasons, promotions, onboarding | Raid-Helper, WoWAudit, Guildbot/Guild Hall-style bots, MEE6/Carl-bot (onboarding and roles), Sesh/Apollo (events) |
| 2 | Leaderboards and scoring | dungeon, duel, PvP, race to 60, raid boards, public pages, proof rules | Raider.IO, Warcraft Logs, WoWProgress, ironforge.pro and the Classic/Hardcore leaderboard sites, the Forever community's own sites |
| 3 | Addon (Guilded, Guilded Dungeons, Guilded Duels) | `addon/`, UI, sync, send budget, French | Guild Roster Manager, GreenWall, RCLootCouncil/CEPGP, Details!, AutoLayer and ForeverLayers, Questie-style UX polish |
| 4 | Companion and install path | `companion/`, `companion-app/`, installer, Store, self-update | WowUp, the CurseForge app, the Raider.IO client, the Warcraft Logs uploader, TSM Desktop App |
| 5 | Website, Worker, SEO, growth | `site/`, `worker/`, guides, ads, analytics, discoverability | Raider.IO and Warcraft Logs sites, Wowhead guild pages, addon landing pages, Discord bot listing sites (top.gg) |
| 6 | Phone app (Guild Sync) | `mobile/`, Play listing, ads, notifications | the WoW Companion app, the Raider.IO app, Discord-bot companion apps |
| 7 | Operations and security | deploy, backups, DB VM, uptime, CI, secrets, one-person risk | good practice for small self-hosted bots (no competitor needed); re-check the 2 Dec ops findings |
| 8 | Goblin Ledger (Trading-Wow) | collector, data branch, web app, Discord feed, phone app, ads | TSM, Undermine Exchange, Saddlebag Exchange, NexusHub, Auctionator, OribosExchange |
| 9 | Cardstead and the kcaron site | Cardstead app, drops checker, Discord, kcaron portfolio | the leading apps in Cardstead's niche (the worker finds them from the repo's own description) |
| 10 | Business and monetization | ads, Play trader status, costs (free tiers), paid tier idea | how comparable free tools fund themselves (Raider.IO premium, Warcraft Logs premium, TSM premium, Patreon) |

## Owner checks before starting

- Confirm WoW is closed, or at least that no worker needs it (this audit doesn't need the game).
- The 9.5.10 client release (#1334, #1336) is published first or in parallel. It doesn't depend on the audit.
