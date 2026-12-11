# GoldCandle

A compact auction helper for WoW Forever 1.60.1. Open the window with `/gc` or `/goldcandle`. Existing `/gmarket` and `/gmk` commands still work.

## Auction house

- **Post** searches your grouped bag items, applies the rule floor, and matches a competing price when eligible.
- **Cancel** finds auctions that may benefit from reposting. Review the reason and any known deposit cost.
- **Buy** searches grouped items within the rule's ceiling. Review the final commodity quote before the second click.
- **Vendor** uses a full-house scan to find listings priced under confirmed merchant value.
- Currency actions require a player click. Start with a small budget and check the quantity and total on the review panel.

The price view distinguishes the currently observed minimum and exponential historical estimates. Old or external-only history is shown for reference. A full-house scan refreshes history and warms the data for normal use.

## Rules and ledger

Open **Groups** to review a rule before applying changes. Enter money as copper or as values such as `1g 50s`. Explicit percentages use a percent sign, as in `85%`. Group assignments come from items you add or a previewed TradeSkillMaster import.

The ledger separates cash movement from realized resale profit. Older sales without exact invoices can have estimated proceeds. Items without verified acquisition cost contribute to an unmatched total.

## Upgrade and import

Install both ZIP folders on a fresh upgrade from Guilded Market. With the migration stub enabled, a fresh GoldCandle database can copy the old data. Keep a backup of the old addon folder and SavedVariables. When GoldCandle already has data, run `/gc legacy` to review the old record counts, then `/gc legacy apply` to copy missing values. Existing values win. The original file remains available.

Keep TSM loaded for the import, open **Groups**, select **Import from TSM**, and review the preview before applying it. TSM can be disabled afterward.

If the client supplies a blank realm, GoldCandle uses a previously verified mapping for that character. Use `/gc realm` to display the selected realm. Enter `/gc realm <name>` only if you have verified that character's realm.

Report problems with the GoldCandle version, WoW build, exact action, and redacted `/gc debug` output. English and French are supported.
