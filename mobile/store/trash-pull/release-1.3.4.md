# Trash Pull 1.3.4 (drafts)

Prepared 28 December 2026, from what Kevin found when he played 1.3.3 (build 30) on 27 December. **Not merged, not built and not sent.** Each waits
for his yes. It holds everything in [1.3.3](release-1.3.3.md), the sign-up reward included; the words for the public release are the ones there.

## What is in it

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
Trash Pull 1.3.4: a better team!
• AI allies spread out: the tank goes in front, the healer stays close
• The nearest one raises you, and all of them step into safe circles
• A new Fights page, with today's boss up front
• The bar at the bottom is on every main page
• Fixed: in co-op, a class card you own could come back weaker
Play a dungeon with AI allies and tell us how they fight.
```

### fr-FR, fr-CA

```
Trash Pull 1.3.4 : une meilleure équipe !
• Les alliés IA se dispersent : le tank devant, le soigneur tout près
• Le plus proche te relève, et tous vont dans les cercles sûrs
• Une nouvelle page Combats, avec le boss du jour bien en vue
• La barre du bas est sur chaque page principale
• Corrigé : en coop, une carte de classe déjà prise pouvait revenir plus faible
Fais un donjon avec des alliés IA et dis-nous comment ils se battent.
```
