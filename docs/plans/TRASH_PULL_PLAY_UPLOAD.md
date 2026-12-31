# Trash Pull to Google Play, without picking a file

Kevin, 25 December 2026: "Automate next uploads". The store bundle is about 194 MB, too big for a session to upload through Chrome, so every
version needed him at his PC to pick the file. GitHub now sends the bundle to Google Play itself, through Google's own publishing API.
Free: no paid service, and GitHub's machines cost nothing for a public repository.

## Sending a version

1. Run **Trash Pull store build** on `main`. Its name ends with the version code: `trash-pull-1.3.3-30` is 30.
2. The testers' words are in `mobile/store/trash-pull/release-<version>.md`, under "What's new for closed testing", one text per language, 500
   characters at most. Kevin reads them.
3. In Play Console, open **Publishing overview**. If another change waits there (store text, pictures), stop and ask Kevin: Google sends every
   waiting change together with a release.
4. Run **Trash Pull to Google Play** with the version code:

| Mode | What happens |
| --- | --- |
| `status` | Only reads what Google says about that version: in review, out to the testers, or rejected. It opens no edit and changes nothing. The answer is on the run's page. |
| `check` | Uploads the bundle to a throwaway edit, asks Google to validate it with the notes, deletes the edit. Nothing changes on Google Play. |
| `draft` | Leaves a draft release in the closed test (Alpha). Someone sends it from Play Console. |
| `testers` | Sends it to the closed testers, after Google's review. **Only on Kevin's yes to that version.** |

A build never starts this by itself. It stops, and sends nothing, when Google is still reviewing an earlier change, when Play Console holds another
draft (an empty one left by opening "Create new release" counts: **Edit release > Discard draft release**) or a staged release on Alpha, when the version code is not above the last one, or when the file is not the one that was built.
If the final step gets no clear answer from Google, it is not repeated: look at Alpha in Play Console first.

There is no production mode. The public release stays a click in Play Console ("Promote release" on the version testers have), on Kevin's yes.

## The Guilded phone app, the same way (31 December 2026)

Kevin: "do it yourself". The same workflow sends the Guilded app when **app** is `guilded`. The upload account still has no right to publish to
players, so the workflow only gets the big file to Google, and the public release is finished in Play Console, on Kevin's yes to that version.

1. Run **Guilded mobile store build** on `main`. `guilded-1.3.1-43-production` is version code 43.
2. Write `mobile/store/guilded/release-<version>.md`: "What's new" in `en-CA` and `fr-CA`, the store page's two languages.
3. Look at **Publishing overview**, as in step 3 above, for the Guilded app.
4. Run the workflow with app `guilded`, the version code and mode `draft`. The bundle becomes a draft in the internal test, which nobody gets.
5. In Play Console, **Production > Create new release > Add from library**, pick that version, paste the notes, send it for review.
6. Discard the draft in **Internal testing**. While one is there, the workflow refuses the next version.

It needs one permission, once: Play Console > **Users and permissions** > the upload account > **App permissions** > **Add app** > Guild Sync Companion
for WoW, with only **View app information (read-only)** and **Release apps to testing tracks**. Nothing changes in Google Cloud: it is the same
workflow file.

## One-time setup (done 25 December 2026)

Kept for another app or a new account. Both parts give access, so each waits for Kevin's yes. A PC session can do both in his Chrome while he isn't playing. Only Kevin can accept
Google's terms or type his password, if Google asks for either.

1. **Google Cloud.** Open [Cloud Shell](https://shell.cloud.google.com) as the owner of the `trash-pull` project, paste this, and press
   **Authorize** if asked:

   ```
   curl -fsSL https://raw.githubusercontent.com/kevincaron28/Guilded/main/scripts/play-upload-setup.sh | bash
   ```

   It ends with an address. If that is not `trash-pull-upload@trash-pull.iam.gserviceaccount.com`, put it in
   `mobile/store/trash-pull/play-upload.json` (`serviceAccount`); it is not a secret.
2. **Play Console > Users and permissions > Invite new users.** Enter that address. Under **App permissions**, add Trash Pull with only
   **View app information (read-only)** and **Release apps to testing tracks**. Leave **Account permissions** empty. Invite.
3. Run the workflow in `check` mode with the newest version code. Google can take a day or two before a new permission works; until then it answers 403.

## Why it is safe

- **No key exists.** For each run GitHub signs a short note saying which workflow is running, and Google swaps it for a one-hour pass (workload
  identity federation). Nothing can leak from the repository, a log or a PC.
- **Google trusts one file:** `trash-pull-play-upload.yml` on `main` of this repository (by its number, not its name), started by hand. Another
  workflow, branch, fork or pull request is refused. Renaming the file or the repository means running the setup script again.
- **The account can only release to test tracks.** Google says of that permission: "Does not allow users to publish apps to production on Google
  Play" ([Play Console help](https://support.google.com/googleplay/android-developer/answer/9844686)). It has no rights in Google Cloud.
- To switch it off: remove the address in Play Console > Users and permissions.

Google's references: [getting started](https://developers.google.com/android-publisher/getting_started),
[edits.commit](https://developers.google.com/android-publisher/api-ref/rest/v3/edits/commit),
[resumable uploads](https://developers.google.com/android-publisher/upload),
[federation with GitHub](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines).
