---
name: verify
description: Check that a Tactico change works before saying it is done. Use after changing code, pages or data in this repository, and before opening a pull request.
---

# Verify a change

1. **Run the tests for what you changed.**
   - Server, tools or data: `npm run test:unit` (a few seconds)
   - Anything in `docs/`: `npx playwright test tests/e2e/<file>.spec.js --trace off`
   - Before a pull request, once: `npm test`

   If a browser is missing, run `npx playwright install chromium`. If that is blocked, say that the browser tests didn't run. GitHub runs them on the pull request.

2. **Use it like a visitor.** The tests need no key: `PORT=3100 node tests/e2e/server.js` starts the real site with a scripted AI (in PowerShell: `$env:PORT=3100; node tests/e2e/server.js`). Open the changed page, do what the change is for, then try one thing that should fail.

3. **Look at it,** if a page changed. Take screenshots at 375 and 1440 pixels wide, and look at them against `DESIGN.md`. Check the browser console for errors.

4. **Check these by hand,** because no test does:
   - Real AI answers need `OPENROUTER_API_KEY`. Without one, say that you tested with the scripted AI.
   - If `data/` changed, compare three players with the source, including one who changed league.

5. **Report** what you ran, what happened and what you couldn't check. A failure you can't explain means that the change isn't done.
