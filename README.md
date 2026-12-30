# Tactico

Tactico answers football scouting questions in plain English, such as "Compare Salah and Saka".

The player data is currently a small made-up sample, so don't rely on the numbers.

## Run it

You need Node 22 and a free [OpenRouter key](https://openrouter.ai/keys).

```sh
npm install
cp .env.example .env   # then add your key
npm start              # http://localhost:3000
```

## Test it

The tests use a scripted AI, so they need no key.

```sh
npx playwright install chromium   # first time only
npm test
```

## How it works

| File | Job |
| --- | --- |
| `server.js` | Starts the site using the settings in `.env` |
| `app.js` | Web routes, usage limits and input checks |
| `services/openrouter.js` | Talks to the AI and falls back when a model fails |
| `services/models.js` | Picks free models that still exist |
| `services/tools.js` | The player lookups the AI can make |
| `services/players.js` | Name matching, filters and comparisons |
| `data/players.json` | The players and where their numbers come from |
| `index.js` | Tactico in the terminal: `node index.js "compare Salah and Saka"` |
| `docs/` | The web pages, also served by GitHub Pages. `compare.html` is the shareable comparison card |
