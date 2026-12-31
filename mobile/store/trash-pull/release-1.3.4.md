# Trash Pull 1.3.4 (drafts)

Prepared 28 December 2026, from what Kevin found when he played 1.3.3 (build 30) on 27 December, with the class powers he asked for the next morning.
All of it is merged. He said yes on 28 December to sending it to the closed testers; the public release waits for its own yes. It holds everything in [1.3.3](release-1.3.3.md), the sign-up reward included; the words for the public release are the ones there.

## What is in it

- A power and a PULL ending of its own for each of the nine classes, a class card in every hand, and 3.5 seconds to read the cards instead of 2.2
  ([design and numbers](../../../docs/plans/TRASH_PULL_CLASS_POWERS.md)). The website's calendar can switch the powers off without a new upload.
- AI allies spread out. Each one takes its own place: the tank stands between you and the horde, the healer stays close, the others hold the
  sides. One of them raises a fallen hero, and they walk into the safe circle of a breath (`mobile/src/coop/allies.ts`). In simulated dungeons two allies
  stood on each other 78% of the time before, and under 1% now (`scripts/trash-pull-allies-sim.ts`). Raids with AI allies are won more often.
- The Fights page in the home's look: today's crypt with its boss over the big button, then co-op and Endless as wide paintings. Friends and the
  daily gifts are no longer repeated there.
- The bar at the bottom is on all five main pages, so the shortcuts to the same pages are gone from The road and Your characters. Today's bounties
  are on The road only.
- In a party, a class card you already hold no longer comes back at the same or a lower level. With friends this needs the new version on every
  phone; until then the party plays by the old cards, so nobody falls out of step.

## What's new for closed testing (Play allows 500 characters per language)

### en-US

```
Trash Pull 1.3.4: every class plays its own way!
• Nine new powers: a wolf for the hunter, totems for the shaman, a falling star for the mage
• Each class ends its PULL differently
• A class card in every hand, and more time to read
• AI allies spread out, raise you and step into safe circles
• A new Fights page, and the bottom bar on every main page
• Fixed: in co-op, a class card could come back weaker
Try two classes and tell us which power feels best.
```

### fr-FR, fr-CA

```
Trash Pull 1.3.4 : chaque classe joue à sa façon !
• Neuf nouveaux pouvoirs : un loup pour le chasseur, des totems pour le chaman, une étoile filante pour le mage
• Chaque classe a sa propre fin de PULL
• Une carte de classe à chaque choix, et plus de temps pour lire
• Les alliés IA se dispersent et te relèvent
• Une nouvelle page Combats, et la barre du bas partout
• Corrigé : en coop, une carte de classe pouvait revenir plus faible
Essaie deux classes et dis-nous ton pouvoir préféré.
```
