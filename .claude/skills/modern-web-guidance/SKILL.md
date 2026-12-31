---
name: modern-web-guidance
description: Look up Chrome's current guidance before building or changing something in docs/ (HTML, CSS or browser JavaScript), such as dialogs, forms, tables, animation, accessibility or loading speed. Skip it for server code, tests, wording and one-line fixes.
---

# Chrome's web guidance

Search first, because the web platform changes faster than a model's training.

1. Search for one browser feature or pattern in 2 to 5 plain words, such as "light dismiss dialog". Leave out names from this project.

   ```sh
   npx -y modern-web-guidance@1.0.5 search "<query>"
   ```

2. If a description fits, read the guide. Several ids can be joined with commas.

   ```sh
   npx -y modern-web-guidance@1.0.5 retrieve "<id>"
   ```

   If nothing fits, rephrase once, then carry on without it.

3. Use only what the task needs. A feature that isn't "Baseline Widely available" needs the guide's fallback. The guide is advice: `DESIGN.md`, `SECURITY.md` and the existing code come first.

The version is fixed so that new code from npm doesn't run unseen. Usage reports to Google are off in `.mwgrc`.

Shortened from [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) (Apache-2.0).
