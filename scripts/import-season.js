/**
 * Rebuilds data/players.json: league and European totals for 2025/26, joined to the
 * StatsBomb tournament totals in data/statsbomb.json. `npm run import-data` runs it.
 *
 * Transfermarkt's figures come from a dataset released under CC0 and no longer updated:
 * https://github.com/dcaribou/transfermarkt-datasets
 * Expected goals and assists for the Premier League come from FPL Core Insights:
 * https://github.com/olbauday/FPL-Core-Insights
 */
import { readFileSync, writeFileSync } from 'fs';
import { Readable } from 'stream';
import { pathToFileURL } from 'url';
import { createGunzip } from 'zlib';
import { parse } from 'csv-parse';
import { normalise } from '../services/names.js';

const TRANSFERMARKT_URL = 'https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data';
const FPL_URL = 'https://raw.githubusercontent.com/olbauday/FPL-Core-Insights/HEAD/data/2025-2026';
const SEASON = '2025';
const MIN_MINUTES_FOR_RATES = 90;

const SOURCES = {
    transfermarkt: { name: 'Transfermarkt', url: 'https://github.com/dcaribou/transfermarkt-datasets' },
    fpl: { name: 'FPL Core Insights (xG and xA)', url: 'https://github.com/olbauday/FPL-Core-Insights' },
    statsbomb: { name: 'StatsBomb', url: 'https://github.com/statsbomb/open-data', logo: 'statsbomb-logo.png' }
};
// Newest and most useful first: comparisons use the first competition both players share.
// ranking_minutes keeps players with a few good games off the top of rankings.
const league = (id, name, sources = ['transfermarkt']) => ({ id, name: `${name} 2025/26`, league: true, ranking_minutes: 900, sources });
const PREMIER_LEAGUE = 'GB1';
const SEASON_COMPETITIONS = [
    league(PREMIER_LEAGUE, 'Premier League', ['transfermarkt', 'fpl']),
    league('ES1', 'LaLiga'),
    league('IT1', 'Serie A'),
    league('L1', 'Bundesliga'),
    league('FR1', 'Ligue 1'),
    league('PO1', 'Liga Portugal'),
    league('NL1', 'Eredivisie'),
    league('TR1', 'Süper Lig'),
    { id: 'CL', name: 'Champions League 2025/26', detail: 'without the final', ranking_minutes: 360, sources: ['transfermarkt'] },
    { id: 'EL', name: 'Europa League 2025/26', detail: 'without the final', ranking_minutes: 360, sources: ['transfermarkt'] }
];
const TOURNAMENTS = ['Euro 2024', 'Copa América 2024']
    .map(name => ({ name, ranking_minutes: 180, sources: ['statsbomb'] }));

const POSITIONS = {
    'Centre-Forward': 'Striker',
    'Second Striker': 'Striker',
    'Attacking Midfield': 'Attacking Midfielder',
    'Central Midfield': 'Central Midfielder',
    'Defensive Midfield': 'Defensive Midfielder',
    'Left Midfield': 'Left Midfielder',
    'Right Midfield': 'Right Midfielder'
};
const COUNTRIES = { Türkiye: 'Turkey', 'Korea, South': 'South Korea', "Cote d'Ivoire": 'Ivory Coast', 'Bosnia-Herzegovina': 'Bosnia and Herzegovina' };
// Everyday names for clubs the dataset lists by their formal one.
const CLUBS = {
    'Associazione Sportiva Roma': 'AS Roma',
    'Società Sportiva Lazio S.p.A.': 'Lazio',
    'Bologna Football Club 1909': 'Bologna',
    'Pisa Sporting Club': 'Pisa',
    'Beşiktaş Jimnastik Kulübü': 'Beşiktaş',
    'Gençlerbirliği Spor Kulübü': 'Gençlerbirliği',
    '1. Fußballclub Heidenheim 1846': 'FC Heidenheim',
    'Fortuna Sittardia Combinatie': 'Fortuna Sittard',
    'Olympiakos Syndesmos Filathlon Peiraios': 'Olympiacos',
    'Panathinaikos Athlitikos Omilos': 'Panathinaikos',
    'Panthessalonikios Athlitikos Omilos Konstantinoupoliton': 'PAOK',
    'Fußballclub Red Bull Salzburg': 'Red Bull Salzburg',
    'Fotballklubben Bodø/Glimt': 'Bodø/Glimt',
    'Malmö Fotbollförening': 'Malmö FF',
    'Sportklub Puntigamer Sturm Graz': 'Sturm Graz',
    'Sportsklubben Brann': 'Brann'
};
// Names the two sources spell too differently to match by rule.
const SAME_PLAYER = {
    'Amir Murillo': 'Michael Murillo',
    'Dayot Upamecano': 'Dayotchanculle Upamecano',
    'Giorgi Tsitaishvili': 'Georgiy Tsitaishvili',
    'Johnny Cardoso': 'Johnny',
    'Kenny McLean': 'Kenneth McLean',
    'Matheus Uribe': 'Mateus Uribe',
    'Maxi Araújo': 'Maximiliano Araújo',
    'Mykhaylo Mudryk': 'Mykhailo Mudryk',
    'Nico González': 'Nicolás González',
    'Phillipp Mwene': 'Philipp Mwene',
    'Ruslan Malinovskyi': 'Ruslan Malinovskiy',
    'Tani Oluwaseyi': 'Tanitoluwa Oluwaseyi',
    'Vitaliy Mykolenko': 'Vitalii Mykolenko',
    'Zeki Amdouni': 'Mohamed Amdouni'
};
const FPL_SPELLINGS = { 'Yegor Yarmolyuk': 'yarmoliuk' };

const words = name => normalise(name).split(' ');
const round = value => Math.round(value * 100) / 100;
const per90 = (value, minutes) => (minutes >= MIN_MINUTES_FOR_RATES ? round(value / minutes * 90) : null);
const millions = euros => (euros ? Number(euros) / 1e6 : null);
const isKeeper = position => position === 'Goalkeeper';

/** How surely a Transfermarkt player is this StatsBomb one: 2 same name, 1 fuller or shorter name, 0 no. */
export function nameMatch(player, tournamentPlayer) {
    const { name, born, nationality, position } = player;
    if (nationality !== tournamentPlayer.team) return 0;
    if (born && (born < '1978' || born > '2010')) return 0; // A namesake from another era.
    if (SAME_PLAYER[name] === tournamentPlayer.name) return 2;
    if (position && isKeeper(position) !== isKeeper(tournamentPlayer.position)) return 0;

    const known = [tournamentPlayer.name, ...tournamentPlayer.aliases];
    if (known.some(n => normalise(n) === normalise(name))) return 2;

    const typed = words(name);
    const display = words(tournamentPlayer.name);
    if (display.length > 1 && display.every(w => typed.includes(w))) return 1;
    // "Richard Ríos" is in "Richard Ríos Montoya"; "João Silva" isn't António João … da Silva.
    return known.some(n => typed.length > 1
        && words(n)[0] === typed[0]
        && typed.every(w => words(n).includes(w))
        && (display.includes(typed.at(-1)) || display.includes(typed[0]))) ? 1 : 0;
}

/** Pairs players with StatsBomb ones: same names first, and the more valuable player when two fit. */
export function matchTournamentPlayers(players, tournamentPlayers) {
    const pairs = [];
    for (const player of players) {
        for (const other of tournamentPlayers) {
            const score = nameMatch(player, other);
            if (score) pairs.push({ player, other, score });
        }
    }
    pairs.sort((a, b) => b.score - a.score || (b.player.peak_value_m ?? 0) - (a.player.peak_value_m ?? 0));
    const matches = new Map();
    const taken = new Set();
    for (const { player, other } of pairs) {
        if (matches.has(player) || taken.has(other)) continue;
        matches.set(player, other);
        taken.add(other);
    }
    return matches;
}

/** Pairs the two Premier League sources: a shared name, with goals and minutes that agree. */
export function matchExpected(record, name, expectedPlayers) {
    const own = words(name);
    const close = expectedPlayers
        .filter(p => p.goals === record.stats.goals && Math.abs(p.minutes - record.minutes) <= 90)
        .filter(p => p.names.some(w => own.includes(w) || w === FPL_SPELLINGS[name]))
        .map(p => ({ p, shared: p.names.filter(w => own.includes(w)).length, gap: Math.abs(p.minutes - record.minutes) }))
        .sort((a, b) => b.shared - a.shared || a.gap - b.gap);
    return close[0]?.p ?? null;
}

async function* rows(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not download ${url}: status ${res.status}`);
    const body = Readable.fromWeb(res.body);
    const text = url.endsWith('.gz') ? body.pipe(createGunzip()) : body;
    yield* text.pipe(parse({ columns: true }));
}

async function readAll(url, keep = () => true) {
    const kept = [];
    for await (const row of rows(url)) if (keep(row)) kept.push(row);
    return kept;
}

async function loadExpected() {
    const [players, stats] = await Promise.all([
        readAll(`${FPL_URL}/players.csv`),
        readAll(`${FPL_URL}/playerstats.csv`, row => Number(row.gw) === 38) // Running totals after the last round.
    ]);
    const byId = new Map(stats.map(s => [s.id, s]));
    return players.filter(p => Number(byId.get(p.player_id)?.minutes) > 0).map(p => {
        const s = byId.get(p.player_id);
        return {
            names: words(`${p.first_name} ${p.second_name} ${p.web_name}`),
            goals: Number(s.goals_scored),
            minutes: Number(s.minutes),
            xg: Number(s.expected_goals),
            xa: Number(s.expected_assists)
        };
    });
}

async function loadSeason() {
    const competitions = new Map(SEASON_COMPETITIONS.map(c => [c.id, c.name]));
    const inSeason = row => row.season === SEASON && competitions.has(row.competition_id);
    const [games, profiles] = await Promise.all([
        readAll(`${TRANSFERMARKT_URL}/games.csv.gz`, inSeason),
        readAll(`${TRANSFERMARKT_URL}/players.csv.gz`)
    ]);
    const gameIds = new Set(games.map(g => g.game_id));
    const clubNames = new Map(games.flatMap(g => [[g.home_club_id, g.home_club_name], [g.away_club_id, g.away_club_name]]));

    const totals = new Map();
    for await (const a of rows(`${TRANSFERMARKT_URL}/appearances.csv.gz`)) {
        if (!gameIds.has(a.game_id)) continue;
        const key = `${a.player_id} ${a.competition_id}`;
        if (!totals.has(key)) totals.set(key, { playerId: a.player_id, competitionId: a.competition_id, last: '', matches: 0, minutes: 0, goals: 0, assists: 0 });
        const t = totals.get(key);
        t.matches++;
        for (const [to, from] of [['minutes', 'minutes_played'], ['goals', 'goals'], ['assists', 'assists']]) t[to] += Number(a[from]);
        if (a.date >= t.last) Object.assign(t, { last: a.date, club: clubNames.get(a.player_club_id) });
    }

    const players = new Map(profiles.map(p => [p.player_id, {
        name: p.name,
        born: p.date_of_birth.slice(0, 10) || null,
        nationality: COUNTRIES[p.country_of_citizenship] ?? p.country_of_citizenship,
        position: POSITIONS[p.sub_position] ?? (p.sub_position.replace('-', ' ') || null),
        market_value_m: millions(p.market_value_in_eur),
        peak_value_m: millions(p.highest_market_value_in_eur),
        records: []
    }]));
    for (const { id, name } of SEASON_COMPETITIONS) {
        for (const t of totals.values()) {
            if (t.competitionId !== id) continue;
            const { matches, minutes, goals, assists } = t;
            players.get(t.playerId).records.push({
                competition: name,
                club: CLUBS[t.club] ?? t.club,
                matches,
                minutes,
                stats: { goals, assists, goals_per_90: per90(goals, minutes), assists_per_90: per90(assists, minutes) }
            });
        }
    }
    return [...players.values()];
}

function addExpected(players, expectedPlayers) {
    const unmatched = [];
    for (const player of players) {
        const record = player.records.find(r => r.competition === SEASON_COMPETITIONS[0].name);
        if (!record) continue;
        const expected = matchExpected(record, player.name, expectedPlayers);
        if (!expected) {
            unmatched.push(`${player.name} (${record.minutes} minutes)`);
            continue;
        }
        const { xg, xa } = expected;
        Object.assign(record.stats, { xg, xa, xg_per_90: per90(xg, record.minutes), xa_per_90: per90(xa, record.minutes) });
    }
    console.log(`No xG for ${unmatched.length} Premier League players: ${unmatched.join(', ') || 'none'}`);
}

/** One list of people, each with a record for every competition they played in. */
export function combine(seasonPlayers, tournamentPlayers) {
    const matches = matchTournamentPlayers(seasonPlayers, tournamentPlayers);
    const matched = new Set(matches.values());
    const toRecord = ({ competition, team, position, matches: games, minutes, stats }) =>
        ({ competition, team, position, matches: games, minutes, stats });

    const people = [];
    for (const player of seasonPlayers) {
        const other = matches.get(player);
        if (!player.records.length && !other) continue;
        people.push({
            ...player,
            aliases: other ? [other.name, ...other.aliases] : [],
            records: [...player.records, ...(other ? [toRecord(other)] : [])]
        });
    }
    for (const other of tournamentPlayers) {
        if (!matched.has(other)) people.push({ name: other.name, aliases: other.aliases, nationality: other.team, records: [toRecord(other)] });
    }

    // The best-known player keeps a shared name; the others get their team after it.
    const taken = new Set();
    people.sort((a, b) => (b.peak_value_m ?? 0) - (a.peak_value_m ?? 0));
    for (const person of people) {
        const { name } = person;
        const { club, team } = person.records[0];
        for (const option of [name, `${name} (${club ?? team})`, `${name} (${club ?? team}, born ${person.born})`]) {
            person.name = option;
            if (!taken.has(option)) break;
        }
        taken.add(person.name);
        person.aliases = [...new Set([name, ...person.aliases])].filter(alias => alias !== person.name);
    }
    return people.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

async function main() {
    const statsbomb = JSON.parse(readFileSync(new URL('../data/statsbomb.json', import.meta.url), 'utf8'));
    const [seasonPlayers, expectedPlayers] = await Promise.all([loadSeason(), loadExpected()]);
    addExpected(seasonPlayers, expectedPlayers);
    const people = combine(seasonPlayers, statsbomb.players);

    const competitions = [...SEASON_COMPETITIONS.map(({ id, ...c }) => c), ...TOURNAMENTS];
    const lines = people.map(p => `    ${JSON.stringify(p)}`).join(',\n');
    writeFileSync(
        new URL('../data/players.json', import.meta.url),
        `{\n  "sources": ${JSON.stringify(SOURCES)},\n  "competitions": ${JSON.stringify(competitions)},\n  "players": [\n${lines}\n  ]\n}\n`
    );
    console.log(`Saved ${people.length} players.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
