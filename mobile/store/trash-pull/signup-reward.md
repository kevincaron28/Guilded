# Trash Pull sign-up reward: the Dragonfire set

Kevin picked the reward on 26 December 2026 and its Dragonfire look and name on 27 December (it was the Vanguard set for a day; nothing
was created or released under that name). Looks only, free, for players who sign up on Google Play before the launch. Carried by
**1.3.3**. Creating the product and the reward in Play Console waits for Kevin's yes: a reward can't be edited or deleted once made.

## In Play Console

- One-time product `dragonfire_set`, new and only for this. Active before sign-ups open. Google asks for a price even though the
  reward is free: CA$3.99, the same as `remove_ads`, so the price range on the store page stays what it is. The game never sells it.
- Pre-registration > Rewards: the reward's Terms of Service are Kevin's to accept, then this product and the terms pages:
  https://guildedwow.com/trash-pull-signup-reward/ and, for French, https://guildedwow.com/fr/trash-pull-signup-reward/
  (`site/pages/trash-pull-signup-reward*.md`, live only after the merge and a bot update).

| Language | Name | Description |
|---|---|---|
| en-US | Dragonfire set | Dragon armor for all nine heroes, a dragon nameplate and a title, only for players who signed up before launch. Looks only: it doesn't make you stronger. |
| fr-CA, fr-FR | Ensemble Feu de dragon | Une armure de dragon pour les neuf héros, un cadre de nom et un titre, réservés aux joueurs inscrits avant la sortie. Du style, jamais de puissance. |

## How the game gives it

- Google Play adds the product to the Google account that signed up. The game asks Play at every start, and each time it comes
  back to the front (`mobile/src/ads/signupReward.ts`, `useSignupReward.ts`). A reinstall or a second phone with the same Google
  account asks the same question and gets the same answer.
- Nothing is written in the save, so a copied save or a cloud save gives it to nobody. No screen sells it, and a test checks that.
- The home says once that it arrived, with a button to wear it. Google's terms ask for that within 24 hours of the delivery.
- A reward can come without an order number. The game reads only the product and its state.

## The pictures

Painted with ChatGPT from the game's own tier 3 heroes, standing and striking. The cut-outs are in `mobile/assets/play/painted/skins/`;
`mobile/scripts/gen-skin-art.py dragonfire` makes the hub, win screen and fight pictures from them. A fight reads only the sheet of the
hero who plays (about 120 KB), and only when the set is worn.

## Before the launch

1. A promo code for `dragonfire_set`, redeemed on a real phone with 1.3.3 from Google Play: the message, the three looks, then the
   same after a reinstall. Google says this is how to test a reward.
2. Sign-ups can open before 1.3.3 is out: Google allows finishing the in-game part between the start of sign-ups and the launch.
   The version that launches must be 1.3.3 or later. A game that doesn't deliver its reward can be suspended.
