# Guilded 10.5.1 release notes

Prepared 1 January 2027. Protocol 2. Checks and ship steps: docs/V10_5_1_RELEASE_ACCEPTANCE.md.

## What's new

- **Guilded left your server?** The Windows companion now says so, with the server's name, and stops retrying. Your other servers keep syncing. It starts again by itself if the bot is invited back, and nothing is deleted.
- **Long dungeon runs without the companion:** a run another player carries to Discord for you now keeps up to 24 boss kills instead of 12, so a full Scholomance or Blackrock Depths clear counts as one.

## Les nouveautés

- **Guilded n'est plus dans ton serveur ?** Le compagnon Windows le dit maintenant, avec le nom du serveur, et arrête de réessayer. Tes autres serveurs continuent de se synchroniser. Il reprend tout seul si le bot est réinvité, et rien n'est supprimé.
- **Longs donjons sans le compagnon :** un donjon qu'un autre joueur transporte vers Discord pour toi garde maintenant jusqu'à 24 boss tués au lieu de 12, donc un Scholomance ou un Blackrock Depths complet compte comme complet.

## Details

Companion (new installer and Microsoft Store build):
- A server the bot was removed from is paused with one clear message, in English and French. The companion asks once every half hour, at game saves and on Sync now whether the bot is back (#2179). A Discord outage never shows this message.

Addons (Guilded, Guilded Dungeons, Guilded Duels):
- A run carried for a player without a companion holds up to 24 boss kills, and always the last one (#2182).

Bot and website, merged since 10.5.0. All of it is live since 2 January 2027, 03:25 UTC (bad76c7d):
- Companions of a server the bot left get a clear answer, and older ones a longer wait (#2179).
- Dungeon scores are fair to long clears, to runs reported as difficulty 1 and to two spellings of one realm. No run loses points (#2182).
- A run's picture shows the same target as its page (#2178), on the Discord dungeon card (#2176).
- Role grades say that the best grade in each dungeon counts (#2180).

Database: no change.

## Not in this release

GoldCandle, Trash Pull and the phone app ship on their own.
