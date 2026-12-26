# GoldCandle list format (GC1)

One line of text that carries a shopping list from the GoldCandle app (or anything else) to the GoldCandle addon: which
items, how many, and the most to pay for each. The app copies it; the player pastes it in the addon with `/gc paste` or
Craft > Shopping > **Paste a list**. Written on 26 December 2026 for the profession leveling calculator (item 51 in
Trading-Wow `media/ROADMAP.md`, GL1 in this repo's `ROADMAP.md`).

```
GC1;Tailoring 1 to 75;2589x120@35;2320x40@12;30001x1@5000;#3
```

That is a list named "Tailoring 1 to 75" with 3 items: 120 of item 2589 at up to 35 copper each, 40 of item 2320 at up to
12 copper each, and 1 of item 30001 at up to 50 silver.

| Part | Meaning | Limits |
| --- | --- | --- |
| `GC1` | The format and its version. Always first | Exactly `GC1` |
| name | The list's name, shown in the addon. Any language, UTF-8 | 1 to 40 characters, no `;`, no `\|`, no line break, doesn't start with `#` |
| `<item>x<amount>@<price>` | Item ID, how many units (not crafts, not stacks), the most to pay for **one unit in copper** | Whole numbers only, no separators. Amount 1 to 10,000. Price 1 to 100,000,000,000. Each item once. 1 to 200 items |
| `#<count>` | How many items the line holds. Always last, so a line cut short is refused and never bought from by mistake | Must match |

Parts are joined with `;`. The whole line is at most 8,000 bytes. Phones and browsers add things when they copy, so the
addon accepts them: spaces and line breaks before and after the line or any part (a trailing newline too), non-breaking
spaces, invisible characters, and one `;` after the last part. The app writes none of them.

Rules for whoever writes the line:

- Only what is bought at the auction house. Merchant goods and trainer costs stay out of it (the app lists them apart).
- A recipe to buy is an ordinary item: its recipe item's ID ("Pattern: ..."), amount 1.
- The amounts are the whole need. The addon takes off what the player's characters already hold when the line is pasted,
  and a recipe that this character already knows.
- Round the price up to a whole copper. It is a limit, not an estimate: nothing dearer is bought.

The addon refuses the whole line, with the reason, when any part doesn't fit. It never guesses and never keeps half a
list. A new version of the format gets a new first part (`GC2`), so an older addon says that it can't read it.

Reader and writer: `ns.readList` and `ns.writeList` in `addon/GoldCandle/Lists.lua`; tests in
`tests/lua/goldcandle.test.ts` ("GC1 lists"), whose example lines the app's own tests can copy.
