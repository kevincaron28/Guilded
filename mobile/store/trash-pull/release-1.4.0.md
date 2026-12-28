# Trash Pull 1.4.0: the shop opens, purchases on hold (drafts)

Kevin, 27 December 2026: "launch the store with purchases on hold". 28 December: "Plan it for then" (the first update after the January 7 launch).
Built on `claude/trash-pull-shop`. **Not merged, not built for Google Play and not sent**: each waits for his own yes. Plan and steps:
[TRASH_PULL_SHOP.md](../../../docs/plans/TRASH_PULL_SHOP.md). Everything in [1.3.4](release-1.3.4.md) is in it.

## What is in it

- The shop, open to everyone: 64 pieces for looks only. Each can be seen on a hero, tried in one fight a day (one piece a day), and got with Shinies earned by playing.
- No coins for sale (`SALE` is off in `mobile/src/game/shopOpen.ts`): the packs show their size and "Soon", with no price, no date and nothing to press.
  Nothing on the page says "buy", except Remove ads, which is a purchase of its own and shows only where Google Play sells it.
- A "What's new" card on the home, once, after the update.

## What's new for Google Play (500 characters per language)

### en-US

```
The shop is open!
• 64 new pieces: outfits, wings, companions, trails, PULL effects and boss finishers
• Earn Shinies with daily bounties, the weekly crypt and sign-in gifts
• See the whole look on your hero, and try one piece in a fight every day
• Friends see what you wear in co-op
• Looks only: nothing in the shop makes you stronger
```

### fr-FR, fr-CA

```
La boutique est ouverte !
• 64 nouvelles pièces : tenues, ailes, compagnons, sillages, effets de PULL et fins de boss
• Gagne des brillants avec les primes du jour, la crypte de la semaine et les cadeaux de connexion
• Vois l'ensemble sur ton héros et essaie une pièce en combat chaque jour
• Tes amis voient ce que tu portes en coop
• Du style seulement : rien dans la boutique ne te rend plus fort
```

## To see on a real phone before it goes public (about 5 minutes)

1. After the update: the save is the same, the "What's new" card shows once, and Shop is on the home.
2. In the shop: open an outfit, tap "See the whole look", and try it in a fight. It should run as smoothly as before.
3. Shinies: finish a daily bounty and see 4 come in. The packs say "Soon" and nothing happens when they are pressed.
4. Get a piece once there are enough coins, wear it, close the game, open it again: it is still worn.
