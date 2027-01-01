# Guilded Android release preparation

Working draft for `top.kcaron.guilded`. Review the signed build and deployment evidence before submitting these claims. The mobile version is independent of the bot/addon/desktop version.

## Play listing draft

**Name** · Guilded

**Short description** · Check raid rosters, loot wishlists and guild standings for World of Warcraft.

**Full description**

See who is signed up for your next raid, check the latest reserve list and update your character's loot wishlist from your phone. Guilded connects members of World of Warcraft guilds that use the Guilded Discord bot, addon and companion.

Browse public dungeon and guild rankings without signing in. Connect a participating guild through Discord to see your linked characters, guild rank, raid roster and EP/GP standings. Reserves reflect the latest officer upload. Use the linked signup destination to respond to a raid.

Choose whether to receive raid alerts. You can explore the screens with a sample guild before connecting your own. Guilded is an independent community tool.

**Screenshot order** · Capture the actual preview build, using the sample guild or an authorized test guild with fictional names. Match screenshot language to the listing. Remove codes, device identifiers, real member names and private notifications.

1. Home showing the weekly summary and a public rankings destination.
2. Characters with a sample main, guild rank and role.
3. Next raid and roster with the signup handoff visible.
4. Wishlist after adding a fictional item at a selected priority.
5. Reserves and standings with enough rows to demonstrate navigation.
6. Alerts preference and its permission state. Describe remote delivery only after a verified push.

## Play Data safety worksheet

Use the final signed release build, SDK configuration, production server behavior and actual provider agreements to complete the Play form. These are proposed answers, with the remaining checks called out.

| Play question or category | Proposed answer | What to verify before submission |
|---|---|---|
| Does the app collect user data? | Yes. The signed-in features associate requests with a Guilded member or account. Public browsing and sample data are available without connecting a guild. | Account IDs and authentication requests transmitted to the selected Guilded service |
| Personal info → User IDs | Collected for account management and app functionality when connecting a guild | Discord/account IDs and any user-linked names actually transmitted by the app. Character names received only for display should be distinguished from submitted content |
| App activity → Other user-generated content | Collected for app functionality when a member edits a wishlist | Character selection, submitted or removed item and priority. Verify the exact payload and retention |
| Device or other IDs | Collected for opted-in push delivery. Review required installation identifiers from Expo Updates separately | Expo push token, FCM and update SDK behavior, deletion on logout/revoke, production provider retention |
| App activity, app information and performance | Review network/server diagnostic records. Declare retained app interactions, diagnostics or crash data if collected | Identify retained event fields, purposes and whether they identify users. A local render fallback alone does not send crash telemetry |
| Data shared | Determine per category and recipient | Classify Expo, FCM, hosting and self-hosted guild servers under the actual terms. Assess member-initiated browser/Discord handoffs. Apply a service-provider exemption only where the agreement and use qualify |
| Data encrypted in transit | Answer Yes only after release verification | HTTPS for hosted and remote custom servers, push and updates endpoints, release network policy and behavior of the development loopback exception |
| Can users request deletion? | Existing policy offers a verified access/deletion request to Guilded support | Test a discoverable in-app path and a public out-of-app URL. Verify deletion of credentials, device registrations and related data, plus disclosed retention exceptions |
| Account creation | Verify whether the browser approval/sign-in creates a Guilded account for new users | If it does, complete the Play account-deletion questions and exercise both paths end to end |
| Other categories | No mobile feature identified that needs advertising IDs, contacts, location, microphone, photos, payments or health data | Verify merged manifest, final bundled SDKs, permissions and actual network behavior |

**Privacy policy checklist.** Verify the policy URL is public, accessible without sign-in and linked in the app. Name the Android app and publisher, data categories, purposes, selected guild operator and service providers. Explain local credentials, notification preferences and device registration, update requests, retention, withdrawal, deletion and a monitored contact. Test opt-out, sign-out and revocation against the production-equivalent service. Reconcile the bilingual notice and Console answers with the same build.

References: [Guilded privacy policy](https://guilded.kcaron.top/docs/PRIVACY.html), [Google Play Data safety instructions](https://support.google.com/googleplay/android-developer/answer/10787469), [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111).

## Candidate release notes

Check your guild's linked characters, raid roster, reserves, wishlist and standings on Android. Browse public rankings or explore a sample guild before signing in. Choose your raid reminder settings in Alerts.

## Android acceptance sheet

Record the APK build ID and SHA-256, app version/code, device and OS, test account scope, network mode and actual result. Mark each case passed, failed or blocked. Keep codes, grants, Expo tokens and private guild screenshots out of the repository.

| Screen or flow | Actions | Acceptance |
|---|---|---|
| Install / Home | Fresh install, cold start, resume, refresh; test empty, offline and malformed responses | App starts, reports data freshness, explains failures and recovers |
| Ranks | Select an edition, open dungeon and guild rankings, return with Android Back | Correct edition and destination, useful error if browser is unavailable |
| Profile | Open public directory, account, linking and privacy controls | Browser handoff is clear, no grant in URL, browser Back returns to app |
| Guild login | Sample, valid and expired pairing, browser approval with app backgrounded, interrupted network, personal grant, sign-out and restart | Correct guild/account and visible recovery; no previous member data or notifications after logout |
| Characters | Linked and empty guild, long names, large font, French | Ranks and roles stay readable; screen is accessible via TalkBack |
| Reserves | Empty, locked and long imported list including an item beyond row 40 | Status, ownership and all entries are reachable |
| Wishlist | Add, change priority, remove, double-tap, fail then reconnect | Correct character and persisted result, clear failure/outcome, no duplicate or lost change |
| Raids | No next raid, populated roster, long standings and core boards, signup with/without Discord event URL | All rows reachable and member can find the correct signup instructions |
| Alerts | Deny and grant permission; enable, disable, revoke; simulate a failed refresh, raid reschedule/cancel and different account | Delivery only when authorized, no duplicate, preservation on transient error, tap opens the correct guild context |
| Links | Open allowlisted link on cold and warm app, unrelated host, auth browser callback and missing app | Intended screen; unrelated URLs and approval remain usable in browser |
| Updates | Compatible test update, already-current, airplane mode and native runtime mismatch | Release check succeeds or app opens bundled/cached content; incompatible update does not load |
| Accessibility / recovery | Screen reader, 200% font, display cutout, Android Back, a controlled render error, then retry | Announced labels/states, recoverable fallback, controls remain reachable |

## Build and maintenance

From `mobile/`, after selecting the correct Expo project and checking credentials:

```sh
eas build -p android --profile preview
eas build -p android --profile production
```

Use the preview APK for installation. Save the production AAB for Play. Check the binary's merged permissions, signing fingerprint and actual versionCode before submission. Keep deployment, store submission and update publication separate from building.

**When the Expo plan has no cloud builds left** (the free plan's Android builds reset on the 1st of each month), build the store bundle on GitHub instead: Actions → "Guilded mobile store build (GitHub runner)" → Run workflow, profile `production`. `.github/workflows/mobile-store-build.yml` runs `eas build --local` on an Ubuntu runner (Java 17, the runner's Android SDK), so it uses no Expo build credit; EAS still signs it with the same upload key and raises the versionCode. The job checks the bundle's versionName against `mobile/app.json`, that its versionCode is above the last store bundle on EAS, and that its signing certificate matches that bundle's, then keeps it 30 days as a run artifact (`guilded-<version>-<versionCode>-<profile>`). It never uploads to Play. It needs the repository secrets `EXPO_TOKEN` and `GOOGLE_SERVICES_JSON` (the contents of the Firebase `google-services.json`: EAS keeps its copy as a secret only its own builders can read). A Maven Central 429 is retried up to twice; each retry takes the next versionCode.

For a future approved JS-only fix, use the same project, channel and compatible runtime as the installed build:

```sh
eas update --platform android --channel preview --message "Describe the tested fix"
eas update --platform android --channel production --message "Describe the tested fix"
```

Test preview first. Native or dependency changes require a new build. With appVersion runtime policy, bump the mobile app version for native runtime changes so incompatible updates cannot reach older binaries.

## Sending an update from GitHub

`.github/workflows/app-update.yml` (Actions → "Guilded app update without the store" → Run workflow) sends an over-the-air update to Android phones that
already have the store version. It runs on Linux because Windows mixes up files whose names differ only in capitals: on 31 December 2026 that stopped
the first try from the PC. It uses the `EXPO_TOKEN` secret the store build and Trash Pull's update already use.

It sends **the store version's own code plus one change**, never simply the newest main. It stops by itself when a commit is not on main, the change touches
anything but `mobile/src`, the number of files differs, one of the files also carries other work, a type check or an app test fails, the app version differs,
or that version already had an update (tick "replace" when that is meant).

Run it three times, in this order, and read each run before the next: `check` (nothing leaves GitHub), `rehearsal` (a channel no phone reads), `live`.
`live` and `back` reach every phone with that version, so they wait for the owner's yes. A phone gets the update when the app opens, or the time after.

**The way back:** the same form with `back`. It sends the store version's own code again. Do not use `eas update:roll-back-to-embedded`: the app ignores it.

**Leaderboards in 1.3.1 (#2094):** store_version `1.3.1`, store_commit `e4ce96ce40d7d518bf3093ab67226c5462c0d6e0`, change_from `698a51637203b2e6d3814420eb8d99356c4fc020`,
change_to `811f56251d6174c12bb54254b68a9fbf11c6f9ef`, files `25`.

## How a sideloaded preview APK updates itself

Two paths, depending on what changed.

**JavaScript-only changes (automatic, over the air).** The preview APK is built on the `preview` channel with `runtimeVersion` policy `appVersion`. On every launch it asks EAS Update for a newer bundle for its runtime (8-second limit; offline launches use the installed bundle), downloads it and restarts once, so the new code is running before any screen shows. Publish one with:

```sh
npm run mobile:update          # from the repository root; runs `eas update --channel preview`
```

`.github/workflows/mobile-update.yml` runs the same command when someone starts it by hand (Actions → Run workflow); running it on every push to `main` that touches `mobile/**` waits for the owner's approval. It skips cleanly until the repository secret `EXPO_TOKEN` exists (an Expo access token for the account that owns the project; create it at expo.dev, Account settings, Access tokens, and add it under GitHub, Settings, Secrets and variables, Actions). It needs no other secret and never builds an APK.

**Native or dependency changes (new APK).** A change to native code, a native dependency, `app.json` native settings or permissions cannot reach an installed app over the air. Bump the mobile `version` (and `versionCode`) so the runtime changes and older installs ignore the incompatible update, build a new APK, and publish it as a GitHub release tagged `mobile-vX.Y.Z[-preview]` with the `.apk` attached. On launch the preview app reads the public releases list (cached six hours; offline, rate limits and malformed answers show nothing), and when it finds a higher `mobile-v*` version than the installed one it shows a "New version available - Download" banner that opens the APK. The app never downloads or installs anything itself; Android asks the person to approve the install. The check only runs on the `preview` channel, so a store build never shows it.
