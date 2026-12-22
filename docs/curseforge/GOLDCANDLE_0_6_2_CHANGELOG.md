# GoldCandle 0.6.2 beta

GoldCandle is still in beta: it works today, and more testing and planned features come before it is complete.
This file covers what changed since 0.6.1.

## Mailbox fixes

- The alt list beside Send Mail now writes names the way the mail box takes them: "Lebowski Holyroller", not "Lebowski-Holyroller". Clicking a character puts that name in the To box, ready to send.
- The same character is no longer listed twice, and a name typed with a dash in a command (`/gc banker Lebowski-Holyroller`) finds the right character.
- The To box shows the whole name: GoldCandle widens it up to the Postage label, and uses a smaller font only when the name still does not fit. Before, the start of a long name was cut off.
- **Open all** stays on the inbox page; it no longer shows half hidden behind the money boxes on the Send Mail page.
- The alt list is wider, so a long name and its professions fit on one line.

Nothing in GoldCandle posts, buys or sends mail by itself: every step waits for your click.
