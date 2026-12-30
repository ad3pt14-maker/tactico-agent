import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { createPlayerStore, playerStore as realStore } from '../../services/players.js';
import { describeTools, runTool } from '../../services/tools.js';

// Made-up players that have every field, including ages and market values.
const playerStore = createPlayerStore(
    JSON.parse(readFileSync(new URL('../fixtures/sample-players.json', import.meta.url), 'utf8')),
    new Date('2026-06-01')
);

/** A small store. Each player is { name, in: { competition: [minutes, stats] }, ...profile }. */
function storeOf(players, today) {
    const competition = (name, extra) => ({ name, sources: ['made-up'], ranking_minutes: 180, ...extra });
    return createPlayerStore({
        sources: { 'made-up': { name: 'Made up' } },
        competitions: [competition('League A', { league: true, ranking_minutes: 900 }), competition('League B', { league: true }), competition('Cup', { detail: 'without the final' })],
        players: players.map(({ in: played = { Cup: [90, {}] }, aliases = [], ...profile }) => ({
            aliases,
            ...profile,
            records: Object.entries(played).map(([name, [minutes, stats]]) => ({ competition: name, minutes, stats }))
        }))
    }, today);
}

const names = result => result.players.map(p => p.name);

for (const [typed, expected] of [
    ['Mo Salah', 'Mohamed Salah'],
    ['salah', 'Mohamed Salah'],
    ['Dembélé', 'Ousmane Dembélé'],
    ['dembele', 'Ousmane Dembélé'],
    ['Vinicius Junior', 'Vinícius Jr'],
    ['Güler', 'Arda Güler'],
    ['de bruyne', 'Kevin De Bruyne'],
    ['Belling', 'Jude Bellingham']
]) {
    test(`finds ${expected} from "${typed}"`, () => {
        assert.equal(playerStore.find(typed).player?.name, expected);
    });
}

test('suggests a player for a misspelt name rather than guessing', () => {
    assert.deepEqual(playerStore.find('Halaand').did_you_mean, ['Erling Haaland']);
});

test('says when a player is not in the data', () => {
    assert.match(playerStore.find('Mbappe').error, /not in the data/);
    for (const empty of ['', '  ', '!!', undefined]) assert.ok(playerStore.find(empty).error);
});

test('lists the options when a name fits several players', () => {
    const store = storeOf([{ name: 'Nico Williams' }, { name: 'Iñaki Williams' }]);
    assert.deepEqual(store.find('Williams').did_you_mean, ['Nico Williams', 'Iñaki Williams']);
    assert.equal(store.find('inaki williams').player.name, 'Iñaki Williams');
});

test('young strikers are only young strikers', () => {
    assert.deepEqual(names(playerStore.search({ position: 'strikers', max_age: 21 })), ['Endrick']);
});

test('combines every filter', () => {
    const found = playerStore.search({ position: 'winger', max_market_value_m: 60, nationality: 'spain' });
    assert.deepEqual(names(found), ['Nico Williams']);
    assert.deepEqual(names(playerStore.search({ club: 'real madrid', max_age: 20, position: 'attacking midfielder' })), ['Arda Güler']);
});

test('sorts, limits and reports the full count', () => {
    const found = playerStore.search({ sort_by: 'goals', limit: 2 });
    assert.deepEqual(names(found), ['Harry Kane', 'Erling Haaland']);
    assert.equal(found.total_found, playerStore.count);
    assert.equal(playerStore.search({ limit: 999 }).players.length, 10);
});

test('explains filters it cannot use', () => {
    assert.match(playerStore.search({ competition: 'Serie Z' }).error, /Competitions: Sample League/);
    assert.match(playerStore.search({ sort_by: 'tackles' }).error, /Available stats/);
    assert.match(playerStore.search({ max_age: 'young' }).error, /must be a number/);
    const noAges = storeOf([{ name: 'A' }]);
    assert.match(noAges.search({ max_age: 21 }).error, /no age/);
});

test('compares players and names the leader on each stat', () => {
    const result = playerStore.compare(['Mo Salah', 'Saka']);
    assert.deepEqual(names(result), ['Mohamed Salah', 'Bukayo Saka']);
    assert.deepEqual(result.leaders.goals, ['Mohamed Salah']);
    assert.deepEqual(result.leaders.assists, ['Bukayo Saka']);
});

test('shows ties and skips stats one player lacks', () => {
    const store = storeOf([{ name: 'A', in: { Cup: [90, { goals: 2, xg: 1 }] } }, { name: 'B', in: { Cup: [90, { goals: 2, xg: null }] } }]);
    assert.deepEqual(store.compare(['A', 'B']).leaders, { goals: ['A', 'B'] });
});

test('explains comparisons it cannot make', () => {
    assert.match(playerStore.compare(['Saka']).error, /two to four/);
    assert.match(playerStore.compare(['Salah', 'Mo Salah']).error, /same player/);
    assert.match(playerStore.compare(['Saka', 'Mbappe']).error, /not in the data/);
    assert.match(playerStore.compare(['Saka', 'Halaand']).error, /Did you mean Erling Haaland/);
});

test('tools never crash on odd input', () => {
    for (const args of ['null', '[]', '5', '{bad', '', '{"names":"Saka"}', '{"competition":5}', '{"name":5}']) {
        for (const name of ['get_player', 'search_players', 'compare_players', 'toString']) {
            assert.equal(typeof runTool(name, args), 'object');
        }
    }
});

test('ranks only players with enough minutes, and says so', () => {
    const store = storeOf([
        { name: 'Sub', in: { Cup: [95, { xg: 2 }] } },
        { name: 'Starter', in: { Cup: [400, { xg: 1 }] } }
    ]);
    const ranked = store.search({ sort_by: 'xg' });
    assert.deepEqual(names(ranked), ['Starter']);
    assert.match(ranked.note, /180 minutes/);
    assert.deepEqual(names(store.search({ sort_by: 'xg', min_minutes: 90 })), ['Sub', 'Starter']);
    assert.equal(store.search({}).total_found, 2);
});

test('offers the AI only the filters the data supports', () => {
    const filters = store => Object.keys(
        describeTools(store).find(t => t.function.name === 'search_players').function.parameters.properties
    );
    assert.ok(filters(playerStore).includes('max_age'));
    for (const absent of ['max_age', 'max_market_value_m', 'club', 'team']) {
        assert.ok(!filters(storeOf([{ name: 'A' }])).includes(absent));
    }
    for (const present of ['max_age', 'max_market_value_m', 'club', 'team', 'competition']) {
        assert.ok(filters(realStore).includes(present));
    }
});

test('real data: finds players by the names people type', () => {
    for (const [typed, expected] of [
        ['Yamal', 'Lamine Yamal'], ['kane', 'Harry Kane'], ['Mbappe', 'Kylian Mbappé'], ['Messi', 'Lionel Messi'],
        ['Vini Jr', 'Vinicius Junior'], ['Rodri', 'Rodri'], ['Pedri', 'Pedri'], ['Ronaldo', 'Cristiano Ronaldo'],
        ['KDB', 'Kevin De Bruyne'], ['Kvaratskhelia', 'Khvicha Kvaratskhelia'], ['Dani Olmo', 'Dani Olmo'],
        ['Mac Allister', 'Alexis Mac Allister']
    ]) {
        assert.equal(realStore.find(typed).player?.name, expected, typed);
    }
});

test('real data: asks when a name fits several well-known players', () => {
    assert.ok(realStore.find('Martinez').did_you_mean.includes('Lautaro Martínez'));
    assert.deepEqual(realStore.find('Luis Suarez').did_you_mean, ['Luis Suárez', 'Luis Suárez (Sporting CP)']);
    assert.equal(realStore.find('Vitinha').player.club, 'Paris Saint-Germain');
});

const recordsIn = competition => JSON.parse(readFileSync(new URL('../../data/players.json', import.meta.url), 'utf8'))
    .players.flatMap(p => p.records.filter(r => r.competition === competition));
const total = (competition, stat) => recordsIn(competition).reduce((sum, r) => sum + r.stats[stat], 0);

// Published: Euro 2024 had 117 goals, 10 of them own goals. Copa América 2024 had 70, one an own goal.
test('real data: tournament goals and assists match the published totals', () => {
    assert.equal(total('Euro 2024', 'goals'), 107);
    assert.equal(total('Copa América 2024', 'goals'), 69);
    assert.equal(realStore.find('Lautaro Martínez', 'Copa América 2024').player.stats.goals, 5);
    assert.equal(realStore.find('James Rodríguez', 'Copa América 2024').player.stats.assists, 6);
    assert.equal(realStore.find('Harry Kane', 'Euro 2024').player.minutes, 603);
});

// Published: 1,045 Premier League goals in 2025/26, 40 of them own goals.
// https://www.si.com/soccer/2025-26-premier-league-top-scorers-most-assists-golden-glove-winner
test('real data: Premier League 2025/26 matches the published totals', () => {
    const league = 'Premier League 2025/26';
    assert.equal(total(league, 'goals'), 1005);
    for (const [name, goals] of [['Erling Haaland', 27], ['Igor Thiago', 22], ['Antoine Semenyo', 17], ['Ollie Watkins', 16]]) {
        assert.equal(realStore.find(name, league).player.stats.goals, goals, name);
    }
    for (const [name, assists] of [['Bruno Fernandes', 21], ['Rayan Cherki', 12], ['Jarrod Bowen', 11], ['Erling Haaland', 8]]) {
        assert.equal(realStore.find(name, league).player.stats.assists, assists, name);
    }
    assert.ok(recordsIn(league).every(r => r.stats.xg != null && r.minutes <= 38 * 90));
});

test('works out ages from birthdays', () => {
    const age = today => storeOf([{ name: 'A', born: '2000-06-15' }], new Date(`${today}T12:00:00`)).find('A').player.age;
    assert.equal(age('2026-06-14'), 25);
    assert.equal(age('2026-06-15'), 26);
});

test('prefers a far better-known player, and asks when it is close', () => {
    const known = (name, peak_value_m) => ({ name, born: '2000-01-01', peak_value_m });
    assert.equal(storeOf([known('Bukayo Saka', 150), known('Mathis Saka', 1)]).find('Saka').player.name, 'Bukayo Saka');
    assert.ok(storeOf([known('Dean Henderson', 30), known('Jordan Henderson', 50)]).find('Henderson').did_you_mean);
    assert.ok(storeOf([known('Al Ronaldo', 2), { name: 'Cris Ronaldo' }]).find('Ronaldo').did_you_mean);
});

const seasons = storeOf([
    { name: 'Ann', in: { 'League A': [2000, { goals: 9 }], Cup: [300, { goals: 1, xg: 2 }] } },
    { name: 'Bea', in: { 'League B': [2000, { goals: 5 }], Cup: [300, { goals: 3, xg: 1 }] } },
    { name: 'Cat', in: { 'League B': [2000, { goals: 7 }] } }
]);

test('shows the newest competition first and keeps the others', () => {
    const { player, other_competitions: others } = seasons.find('Ann');
    assert.equal(player.competition, 'League A');
    assert.deepEqual(others.map(r => r.competition), ['Cup']);
    assert.equal(seasons.find('Ann', 'cup').player.stats.goals, 1);
    assert.match(seasons.find('Cat', 'Cup').error, /Available: League B/);
    assert.match(seasons.find('Ann', 'League Z').error, /not in the data/);
});

test('searches the leagues unless told otherwise or they lack the stat', () => {
    const goals = seasons.search({ sort_by: 'goals' });
    assert.deepEqual(names(goals), ['Ann', 'Cat', 'Bea']);
    assert.equal(goals.searched, 'League A, League B');
    assert.deepEqual(names(seasons.search({ sort_by: 'goals', competition: 'Cup' })), ['Bea', 'Ann']);
    const xg = seasons.search({ sort_by: 'xg' });
    assert.deepEqual(names(xg), ['Ann', 'Bea']);
    assert.equal(xg.searched, 'Cup (without the final)');
});

test('compares in a competition both played in, or warns', () => {
    const shared = seasons.compare(['Ann', 'Bea']);
    assert.equal(shared.competition, 'Cup');
    assert.deepEqual(shared.leaders.goals, ['Bea']);
    const apart = seasons.compare(['Ann', 'Cat']);
    assert.equal(apart.competition, null);
    assert.match(apart.note, /different competitions/);
    assert.match(seasons.compare(['Ann', 'Cat'], 'Cup').error, /Cat has no figures for Cup/);
});

test('says how many players a ranking had to leave out', () => {
    const store = storeOf([
        { name: 'A', in: { 'League A': [2000, { xg: 5 }] } },
        { name: 'B', in: { 'League A': [2000, { xg: null }] } },
        { name: 'C', in: { 'League A': [100, { xg: null }] } }
    ]);
    const ranked = store.search({ sort_by: 'xg' });
    assert.deepEqual(names(ranked), ['A']);
    assert.match(ranked.left_out, /^1 player who fits is left out because the data has no /);
});

// Sofascore's xG and goals should be close over a whole league.
test('real data: xG in every big league adds up to about the goals scored', () => {
    for (const league of ['Premier League', 'LaLiga', 'Serie A', 'Bundesliga', 'Ligue 1']) {
        const known = recordsIn(`${league} 2025/26`).filter(r => r.stats.xg != null);
        const sum = stat => known.reduce((total, r) => total + r.stats[stat], 0);
        assert.ok(known.length >= 450, league);
        assert.ok(Math.abs(sum('xg') / sum('goals') - 1) < 0.1, league);
    }
    assert.equal(realStore.find('Harry Kane', 'Bundesliga 2025/26').player.stats.xg, 26.87);
});

test('credits only the sources behind the figures', () => {
    const credited = competition => realStore.sourcesFor([competition]).map(s => s.name);
    assert.deepEqual(credited('Euro 2024'), ['StatsBomb']);
    assert.deepEqual(credited('Eredivisie 2025/26'), ['Transfermarkt']);
    assert.match(credited('LaLiga 2025/26').join(), /Sofascore/);
    assert.equal(credited('Premier League 2025/26').length, 2);
    assert.match(realStore.sourcesFor(['Champions League 2025/26'])[0].covers, /without the final/);
});
