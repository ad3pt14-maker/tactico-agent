# Tactico

Tactico answers football scouting questions in plain English, such as "Compare Yamal and Saka".

It covers eight European leagues, the Champions League and the Europa League in 2025/26, plus Euro 2024 and Copa América 2024. The European competitions are missing their finals.

| Source | What it gives | Terms |
| --- | --- | --- |
| [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets) | 2025/26 goals, assists and minutes; ages, clubs, positions and market values (June 2026) | Released as CC0; the figures come from Transfermarkt |
| [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights) | Premier League 2025/26 xG and xA | Free to reuse with a link back; the figures come from the Premier League, whose [terms](https://www.premierleague.com/terms-and-conditions) don't allow republishing without approval |
| [top5-football-dataset](https://github.com/m-mahadi/top5-football-dataset) | 2025/26 xG, xA and dribbles for LaLiga, Serie A, the Bundesliga and Ligue 1. About one player in 45 has none, mostly those who changed league mid-season | A public copy of Sofascore's figures. Sofascore hasn't licensed them for reuse |
| [StatsBomb open data](https://github.com/statsbomb/open-data) | Euro 2024 and Copa América 2024 | [Non-commercial](https://github.com/statsbomb/open-data/blob/master/LICENSE.pdf), with their logo wherever the analysis is published |

**Non-commercial only.** Change the data sources before making money from Tactico.

## Run it

You need Node 22 and a free [OpenRouter key](https://openrouter.ai/keys).

```sh
npm install
cp .env.example .env   # then add your key
npm start              # http://localhost:3000
```

## Update the data

```sh
npm run import-data   # rebuilds data/players.json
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
| `services/names.js` | Compares names whatever their accents |
| `services/players.js` | Name matching, filters and comparisons |
| `data/players.json` | The players and where their numbers come from |
| `data/statsbomb.json` | StatsBomb's tournament totals, before they are joined to the rest |
| `scripts/import-statsbomb.js` | Works out tournament totals from the match events |
| `scripts/import-season.js` | Adds up 2025/26 and joins every source into `data/players.json` |
| `index.js` | Tactico in the terminal: `node index.js "compare Yamal and Saka"` |
| `docs/` | The web pages, also served by GitHub Pages. `compare.html` is the shareable comparison card |
