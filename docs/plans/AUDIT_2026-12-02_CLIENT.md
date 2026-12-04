# Client audit, 2 December 2026 (addon, companion, wire protocol)

Read-only audit of 9.5.9 (`main` at 8b65edd7). No code changed, nothing committed, the game was not run, no production access.

**How sure:** *Reproduced* = shown by a script. *Confirmed* = the mechanism is visible in the code. *Likely* = the code allows it and the sizes or timing seen so far make it realistic. *Suspected* = needs a real client or real data.

**Checks run:** `node addon/Guilded/validate-addon.mjs` passed (both addons). `companion-send-parts`, `companion-data-loss-split`, `companion-update-rollback`, `compat-guard`: 27/27 passed. The full suite and the Lua tests were not run.

**Not covered:** the bot side beyond the upload limits (sibling audit), inbound addon-message authorization in depth, `companion-app` renderer and IPC, PoE2 tracking, translations, a real-client taint or performance check.

## Top 10

| # | Finding | Impact | How sure | Effort | Fix |
|---|---|---|---|---|---|
| 1 | A refused part of a split upload still shows "synced", and its full runs are marked as sent | Data loss, hidden from the member | Reproduced | S | Return per-part results; mark only accepted rows; show "needs attention" |
| 2 | A backup code can be built that restore then refuses (4,000,000 character limit) | The backup is useless when needed | Confirmed mechanism, trigger likely | S | Leave `dungeonBoard` out; check the size at build time |
| 3 | The silent self-update has no signature: the checksum comes from the same release channel as the file | A taken-over site or GitHub account reaches every direct-download PC | Confirmed | M | Sign the releases file with an offline key (or sign the installer) |
| 4 | Rollback does not protect a first update and needs four failed starts | A broken release can strand members (as 9.3.7 did) | Confirmed | S–M | Keep the current installer from the start; roll back sooner; "healthy" = engine started |
| 5 | A refused addon message is dropped silently; a call for help still says "sent" | Lost calls for help, receipts, sync messages | Confirmed code, frequency unknown | S | Retry lockdown for interactive messages; report the real result |
| 6 | All dungeon traffic counts as "high value" and spends the reserve kept for SOS; some chat bypasses the budget | Feeds throttling; the 9.5.9 flood cause is still unproven | Confirmed | S | Mark only receipts as high value; route chat through `comm.chat` |
| 7 | The companion parses the saved file on the app's main thread, up to twice per save | Window and tray freeze about 0.6 s per 4 MB, more with parked guilds | Parse time measured, freeze inferred | M | Parse in a worker thread; read once |
| 8 | The compatibility guard misses tightened limits, and some upload lists reject the whole upload when too long | An older client could stop syncing after a bot change | Confirmed | S–M | Guard `max`/enum values; trim and report instead of rejecting |
| 9 | Saved data and addon backups grow without bounds in several places | Larger files, slower logins, disk use | Confirmed | S–M | Cap or archive; keep the last 3 addon backups |
| 10 | Very large files and three near-copies of the upload path; the failure branches are untested | Where bug 1 hid; slows every change | Confirmed | L | Split `engine.mjs` first, with failure-path tests |

## Details

### 1. Split uploads: failed parts are treated as success (Reproduced)

- `companion/engine.mjs:462-485`: `sendParts` returns only the first part (roster and ledger). A later part that fails is only logged (`:473`).
- `:833` sets `runsFullAt` and `:835` adds every full run to `fullRunsSent` when `response.ok`, which is the first part's answer. The runs travel in their own part as soon as there are more than 400 runs or more than 100 KB of them (`companion/upload-split.mjs:53`), so this is the normal case for an active player.
- `:850` then shows `synced`.
- Reproduction (stubbed bot: roster accepted, all three run parts refused with 413, bot lists the ids as held, as it would after a guildmate's thinner copy): first upload `0,400,400,200` runs, state `synced`; second upload `0` runs, "1000 entries the bot already has were not sent again", state `synced`.
- Consequences: the rich fields (death map, affixes, trace, diagnostic) are not retried until the weekly full resend or a companion restart; the addon deletes synced runs after 30 days (`addon/Guilded/Modules/Dungeon.lua:37`). A part that fails permanently (400/413) for milestones, duels, characters or recipes never turns the status away from `synced`. The log line promises "sent again at the next upload".
- A 429/5xx part does schedule a retry in 60 s (`:474`, `:483`), but the runs are already marked, so the retry can omit them.
- `tests/companion-send-parts.test.ts` covers the 413 and 503 cases but checks neither the state nor the next upload.
- Fix: have `sendParts` return `{first, failed:[sections]}`; update `runsFullAt`/`fullRunsSent` only for rows in accepted parts; set `needs-attention` after a permanent part failure.

### 2. Backups can be too large to restore

- `addon/Guilded/Modules/Backup.lua:237` refuses a code over `MAX_CHARS = 4000000` (`:20`).
- `module.build` (`:215-230`) never checks the size. At 200,000 characters or more it only says the code is large (`:400-401`).
- `SKIP` (`:27-31`) leaves out `standings` and `recipeBook` but not `dungeonBoard` or `dungeon`. `Core.lua:154-156` notes the board alone was 1.5 MB of the owner's 4.3 MB file; base64 adds a third.
- Not tested: `tests/lua/backup.test.ts` has no size case. Not tried with real data.
- Fix: skip `dungeonBoard` (it is rebuilt), refuse or warn clearly at build time, and add a round-trip test at the limit.

### 3. Self-update trust

- `companion-app/update-check.cjs:11,64-76,147-168`: version, URL and SHA-256 come from `releases.json` on the website; GitHub's digest is the fallback. The installer is unsigned (`companion-app/package.json:126`, `signExecutable: false`) and runs silently.
- The checksum catches corruption and a tampered download server, not whoever can publish `releases.json` (a merge to `main` or the Cloudflare account) or a GitHub release. The addon auto-install (`addon-installer.cjs`) has the same trust root.
- Microsoft Store installs are not affected.
- Fix: sign `releases.json` offline and verify it with a public key built into the app. This is much cheaper than code signing.

### 4. Rollback gaps

- `companion-app/update-rollback.cjs:65`: a rollback installer exists only if the running version itself arrived through this updater and stayed healthy. A fresh install, or an install run by hand, has none, so its next update cannot roll back (`:103` "no-previous-installer").
- `:23,103`: rollback happens on the fourth launch. A tray app that crashes at start is only relaunched at login, so that is days for most members.
- `:24` and `main.cjs` `startupUpdateStep`: healthy means the process lived 10 minutes, even if the engine failed to start or every upload fails.
- The guard protects only crashes after `entry.cjs` and `update-rollback.cjs` load. A package missing either one is not recoverable; the CI self-test is the real protection.
- Minor: `entry.cjs:18` uses `[\/]`, which matches only `/`; `process.windowsStore` covers it today.

### 5. Refused sends are dropped (`addon/Guilded/Util.lua`)

- `:1333-1337`: addon lockdown (code 11) is retried only for items with `retryLockdown`. Interactive items (call for help, all clear) are not. They fall to `:1355` and are removed. Any other `refused` result is removed the same way, with no `onAbandon` and no diagnostic.
- `comm.send` returns `true` once queued (`:1399-1401`), so `CallForHelp.lua` prints "Call for help sent to the guild." even if the game refused it.
- Fix: give interactive items the lockdown retry with a short expiry, count and log refusals, and let urgent senders pass a failure callback.

### 6. Throttling

- `Util.lua:1035` and `:1264`: `HIGH_VALUE` contains the whole `GuildedDgn` prefix, so multi-chunk run summaries may spend the two reserved tokens. The comment says receipts only.
- Chat sent outside the budget: `CallForHelp.lua:378` (whisper "inv"), `:1017` and `:1035` (guild lines), `Milestones.lua:264-267` (Share button). All are click-driven, so the risk is small.
- The cause of the November flood is still not proven. `/guilded diag` records the 10 s before a refusal, but only for the first strike (`:1174`), and counts other addons only through `C_ChatInfo.SendAddonMessage` (`:1095`). Ask the affected member for that line before changing rates again.
- *Suspected:* `Reserve.lua:213` and `:515-560` can write to GUILD chat when not in a group. Milestone work showed WoW Forever refuses guild chat that does not come from a click (`Milestones.lua:168-173`). Result lines that wait in `comm.chat`'s queue are sent from a timer (`Util.lua:1423-1442`). Check in game.

Taint otherwise: the earlier guards are in place (validator, `SlashCmdList` guard test, guild-map taint test, party invite remembered per build). No new protected-call risk was found by reading. `UISpecialFrames` and `StaticPopupDialogs` writes are normal addon practice.

### 7. Companion performance

- `companion-app/main.cjs:194-195` imports the engine into the main process; no worker or utility process.
- Synthetic file: 1.0 MB parsed in 217 ms, 3.9 MB in 624 ms (resident memory 160 MB). Real files may differ.
- `companion/addon-files.mjs:132-139` parses the file again when it holds `otherGuilds`. `standings.mjs:27-38` already caches identity by file stamp, which is good.
- Login/reload in the addon: no clear hot spot by reading (heavy readiness work is deferred, `Core.lua:2929`). Load time with a 1.5 MB board was not measured. *Suspected* only.

### 8. Protocol traps

- `tests/compat-guard.test.ts:36-52` records only whether each field is optional. Lowering a `.max`, removing an enum value, tightening a string length or changing a type to a narrower one passes.
- `src/integrations/addon.ts:261,281,321,326` and others: an array over its `.max` fails the whole parse. The companion's split covers characters, recipes, duels, milestones and runs (`upload-split.mjs:9-15`), not `pvpEvents` (500), `mapSightings` (100) or the other small lists. It relies on every exporter slicing correctly.
- The main part is not split further: `epgpTransactions`, `loot`, `raids`, `readiness` have no chunking. A first-ever upload of a long ledger can exceed 1 MB compressed (`companion-api.ts:261`) with no way through. *Suspected*, depends on guild size.
- `src/compat.ts:13`: `MIN_COMPANION` is `9.1.0`, but the N-2 rule at 9.5 would be 9.3. This is lenient, not broken; either move it or update `docs/COMPAT_POLICY.md`.

### 9. Unbounded growth

- No pruning found for `db.loot`, `db.bosses`, `db.presence`, `db.attendance` or the EPGP ledger (`Core.lua:186-229`). Much of this is deliberate record keeping; very old raid presence is the safest to cap.
- `companion-app/addon-installer.cjs:190`: every addon update moves the old folder to `Interface\Guilded backups`; nothing ever deletes them.
- Existing pruning works as designed: runs (300 cap, tombstones), parked guilds, peer digests (45 days), events.

### 10. Size, duplication and test gaps

- `Minimap.lua` 3235 lines, `Core.lua` 3158, `Dungeon.lua` 2197, `CraftOrders.lua` 1845, `Duels.lua` 1841, `companion-app/main.cjs` 1598, `companion/engine.mjs` 1160.
- `engine.mjs` has three upload functions (`personalUpload`, `deviceUpload`, `upload`) that repeat the retry, state and finally logic.
- `addon/GuildedDungeons/Shared/` is a generated copy with a `--check` build script, so it is not a maintenance risk.
- Missing tests, in order:
  1. a failed split part: state, `fullRunsSent`, and what the next upload carries;
  2. backup build and restore at the size limit;
  3. refused and lockdown results for interactive messages;
  4. rollback from a fresh install (no kept installer);
  5. compat guard for limits and enums.

## Earlier data-loss audit

`DATA_LOSS_AUDIT_2026-11-19.md` findings were addressed in 9.4.2 according to the changelog notes. I spot-checked only the split, run pruning and milestone caps, not every item. Finding 1 above is a gap in the fix for its findings 2 and 3.
