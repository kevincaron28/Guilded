# Linked sign-ins: one Guilded account, several ways in (7 December 2026)

Owner request (7 Dec 2026): sign in with Discord, Battle.net or email, link the others, one general account,
as frictionless as possible.

## The account

The account is the website account (`WebAccount`). It stays anchored on **one Discord user**: guild membership,
raids, points, member rows and about a thousand queries are keyed on the Discord id, so Discord is linked for good.
Battle.net and verified emails are extra keys to the same account:

| Method | Stored in | Notes |
| --- | --- | --- |
| Discord | `WebAccount.discordUserId` | Always linked; cannot be removed, so the last way in is never removed. |
| Battle.net | `BattleNetIdentity` (one per account, `subject` unique) | The retained table from the removed 2026 discovery feature: Battle.net accounts linked back then sign in with no new step. |
| Email | `WebEmailLogin` (up to 3 per account, address unique) | Verified by a one-time link before it counts. |

Every client signs in through the website (`/auth/login`): the Windows companion and the phone app open
`/me/companion`, which sends a signed-out browser to `/auth/login`. So the new methods work on the website, the
phone and the companion with no app update.

## Pages

- `/auth/login`: the chooser (Discord, Battle.net, email link). The last method used on this browser is remembered
  (`__Host-guilded_last`): Discord and Battle.net users go straight through, as before. `?with=discord` goes to
  Discord, `?choose=1` always shows the chooser. With Battle.net and email both off, `/auth/login` goes straight
  to Discord exactly as before.
- `/auth/battlenet` and `/auth/battlenet/callback`: OAuth code flow, scope `openid wow.profile`. Signed in: links.
  Signed out: signs in, or (unknown Battle.net account) asks for one Discord sign-in.
- `/auth/email`: POST an address, a one-time link is mailed (Resend). 3 links per address per 15 minutes, 300 per
  hour for the site. The answer is the same whether or not the address has an account.
- `/auth/email/verify`: the link shows a Continue button; only the press (POST) uses it, because mail scanners open
  links. 20 minutes, one use.
- `/me/accounts`: Linked sign-ins. Add Battle.net, add an email (a link confirms it), remove either.

## Safety rules

- Linking needs proof of both sides in the same browser: a signed-in session plus the new method's sign-in, or a
  new method's sign-in followed by a Discord sign-in within 15 minutes (the signed `__Host-guilded_pending` cookie).
- A Battle.net account or an email belongs to one Guilded account; linking one that is taken is refused.
- An email "add" link only works in the browser of the account that asked for it.
- Signed-out POSTs (`/auth/email`, `/auth/email/verify`) need the site's own Origin; signed-in ones also need the
  session's CSRF token.
- Delete my data removes the account (cascade: sessions, Battle.net, emails) and the email links for its addresses.

## WoW Forever characters from Battle.net

Blizzard's guild routes answer for WoW Forever (`profile-forever-us`, docs/BATTLENET_SETUP.md), but whether the
account profile (`/profile/user/wow?namespace=profile-forever-us`) lists Forever characters is only known with a real
member's token. Every Battle.net sign-in or link reads it and, when Blizzard answers, stores the list in
`BattleNetCharacter` (edition `forever`) and shows it on `/me/accounts`.

**Auto-confirm (16 December 2026, `src/services/battlenet-confirm.ts`).** A listed character that the same person
already has linked in a server (any of their members, matched by full name, a first name plus realm read as
"First Last"; since the 17 December review a bare first name confirms only a pre-8.5 row stored under that first name, never a
full-name character, because on Forever only the full name is unique) is raised to the `battlenet` proof: it shows as confirmed, and in the proof order
(`character-move.ts`) it ranks above `game` and below `officer`. Nothing is linked, moved or taken from another member
by this step, and an officer's proof is never lowered. When Blizzard lists nothing (404 or an empty list), nothing
changes: the roster, an officer and the game link confirm characters exactly as before. Linking Battle.net from
`/me/accounts` says how many characters it confirmed, or that Blizzard lists none yet.

**First real sign-in (18 December 2026).** Blizzard does list Forever characters: Kevin's account came back with 12 (one
name on eleven realms) and 1 was confirmed. Since then the realm is also tried as the first name ("Lebowski" on realm
"Maude" matches "Maude Lebowski"), and `/me/accounts` lists each character with its realm and whether it is confirmed,
linked but not confirmed, or not linked in a server yet.

Log line, one per sign-in: `bnet-forever-profile status=<code> characters=<n> matched=<m> confirmed=<c>`
(`characters=none` when the profile did not answer). The first real sign-in's line settles whether Blizzard lists
Forever characters at all.

## Turning it on

1. Battle.net (done 7 Dec 2026): the "Guilded Companion" client (5f17ee31…) on https://develop.battle.net/access/clients
   lists `https://guildedwow.com/auth/battlenet/callback` and `https://guilded.kcaron.top/auth/battlenet/callback`.
   Check that the bot's `BATTLENET_CLIENT_ID` is that client, then set `BATTLENET_SIGNIN=on` in `/opt/guilded/.env.local`.
2. Email (domain added 7 Dec 2026): Resend, free plan, domain `mail.guildedwow.com` in the "kevincaron28" team (GitHub
   sign-in), DNS records (DKIM TXT `resend._domainkey.mail`, CNAMEs `rsend.mail` and `send.mail`) in Cloudflare.
   Make a sending-only API key for that domain when deploying, then set `RESEND_API_KEY` and
   `SIGNIN_EMAIL_FROM="Guilded <signin@mail.guildedwow.com>"`.
3. Deploy the bot (migration `20270414100000_linked_signins`, additive) and the Worker (auto on merge).

Either method can be on alone. Unset means off.
