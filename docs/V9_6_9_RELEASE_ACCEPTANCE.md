# 9.6.9 release acceptance

Status: published 12 December 2026 (GitHub, installer, CurseForge).

| Provider | State |
| --- | --- |
| GitHub | v9.6.9 published (tag cb72efcd); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.6.8) and R2 mirror, 122966688 bytes, sha256 b4a1cb08. |
| CurseForge | uploaded, in review: Guilded 10233244, Guilded Dungeons 10233245, Guilded Duels 10233246; site pointer follows approval. |
| Microsoft Store | newest package once 9.6.6.0 has passed certification |
| Bot | main head (d7a524a4 deployed by the raid sync thread); redeploy only for the version line |

## Checks owed

- A whisper to an offline player from Guilded leaves no "No player named" line.
- An in-game sign-up shows in its role column with a class icon on the raid post.
