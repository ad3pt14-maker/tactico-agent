# Design

Taken from `docs/styles.css` and `docs/compare.js`. If this page and the code disagree, the code is right: fix this page.

## Look

Dark and quiet, so that the figures stand out. Green means Tactico, or the first player.

| Use | Value |
| --- | --- |
| Page, card, border | `#050505`, `#111111`, `#27272a` |
| Text, quieter text | `#ffffff`, `#a1a1aa` |
| Accent, and the first player | `#22c55e` (`--accent`) |
| Second accent | `#3b82f6` (`--accent-secondary`) |
| Second player on the card | `#60a5fa`, lighter so that it reads on black |
| Font | Outfit 300, 500 and 700. The saved picture may fall back to Arial |
| Corners | 12px on cards, 6px on buttons |

Use the CSS variables, not new hex values.

## Rules

- One main action on each page: ask, or compare.
- Main buttons are white with dark text. Green is only for the send arrow and for hover.
- The comparison card is one SVG, so the page and the saved image always match. Don't add HTML on top of it.
- A leading figure has a star and bold text as well as colour. Never use colour alone.
- Long names shrink to fit. Check with a long one, such as "Trent Alexander-Arnold".
- Every state needs words: loading, nothing found, unclear name, busy, offline.
- Text from the server goes in with `textContent`. See [SECURITY.md](SECURITY.md).

Check at 375, 768 and 1440 pixels wide, and with the keyboard only.
