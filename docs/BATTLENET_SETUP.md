# Blizzard (Battle.net) application

The bot uses one Blizzard developer application for **item data**: item names, icons and tooltips for item
previews (`docs/ITEM_PREVIEWS.md`, `src/services/blizzard-items.ts`). It is optional: without it the previews
use the bot's own data and nothing else changes.

> **Battle.net character discovery was removed on 7 November 2026.** Guilded supports WoW Forever only, and
> Blizzard's profile API has no WoW Forever characters (it only answered for Retail and the Classic editions).
> Members link characters through the Guilded app and the addon. Old `/me/battlenet` links redirect to the
> "Your characters" block of `/me/`. Selections saved before then stay in the database (`BattleNetIdentity`,
> `BattleNetCharacter`) and are removed by **Delete my data**; nothing reads them any more.
> See `docs/plans/FOREVER_ONLY_REMOVAL.md` (stage 4a).

> **Update, 20 November 2026: the guild Armory answers for WoW Forever.** The Profile API now serves Forever with
> `namespace=profile-forever-us` and an **empty realm segment**, for example
> `GET https://us.api.blizzard.com/data/wow/guild//québec-gold/roster?namespace=profile-forever-us&locale=en_US`
> (the slug keeps its accent; `quebec-gold` is a different guild). The bot reads each server's guild roster with the same
> client-credentials app, see `docs/ARMORY_SYNC.md`. Member character discovery stays removed.

> **Update, 7 December 2026: Battle.net sign-in.** Members can sign in to their Guilded account with Battle.net
> (`BATTLENET_SIGNIN=on`, redirect URL `<site>/auth/battlenet/callback`). See `docs/LINKED_SIGN_INS.md`.

## Configuration

Set these two values in the bot service's protected environment (names are read in `src/config.ts`):

- `BATTLENET_CLIENT_ID`
- `BATTLENET_CLIENT_SECRET`

The bot uses them with Blizzard's client-credentials flow to read the Game Data API; no member signs in to
Blizzard. Missing either value turns the Blizzard item data off. Never put the secret in a committed file,
the website, the Windows companion or a chat message.

## Creating an application (only if none exists)

1. Sign in to the [Battle.net developer portal](https://develop.battle.net/access/clients) and create a
   client named **Guilded**.
2. Keep the generated client ID and secret in the bot's protected environment, then restart the bot.

The redirect URI `https://guilded.kcaron.top/me/battlenet/callback`, registered for the removed discovery
feature, is no longer used; it can stay on the application or be removed.
