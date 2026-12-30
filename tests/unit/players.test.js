import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { createPlayerStore, playerStore as realStore } from '../../services/players.js';
import { describeTools, runTool } from '../../services/tools.js';

// Made-up players that have every field, including ages and market values.
const playerStore = createPlayerStore(
    JSON.parse(readFileSync(new URL('../fixtures/sample-players.json', import.meta.url), 'utf8'))
);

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
    const store = createPlayerStore({
        source: {},
        players: [{ name: 'Nico Williams', stats: {} }, { name: 'Iñaki Williams', stats: {} }]
    });
    assert.deepEqual(store.find('Williams').did_you_mean, ['Nico Williams', 'Iñaki Williams']);
    assert.equal(store.find('inaki williams').player.name, 'Iñaki Williams');
});

test('young strikers are only young strikers', () => {
    assert.deepEqual(names(playerStore.search({ position: 'strikers', max_age: 21 })), ['Endrick']);
});

test('combines every filter', () => {
    const found = playerStore.search({ position: 'winger', max_market_value_m: 60, nationality: 'spain' });
    assert.deepEqual(names(found), ['Nico Williams']);
    assert.deepEqual(names(playerStore.search({ club: 'real madrid', styles: ['wonderkid', 'creative'] })), ['Arda Güler']);
});

test('sorts, limits and reports the full count', () => {
    const found = playerStore.search({ sort_by: 'goals', limit: 2 });
    assert.deepEqual(names(found), ['Harry Kane', 'Erling Haaland']);
    assert.equal(found.total_found, playerStore.count);
    assert.equal(playerStore.search({ limit: 999 }).players.length, 10);
});

test('explains filters it cannot use', () => {
    assert.match(playerStore.search({ styles: ['fast'] }).error, /Known styles: .*speed/);
    assert.match(playerStore.search({ sort_by: 'tackles' }).error, /Available stats/);
    assert.match(playerStore.search({ max_age: 'young' }).error, /must be a number/);
    const noAges = createPlayerStore({ source: {}, players: [{ name: 'A', stats: {} }] });
    assert.match(noAges.search({ max_age: 21 }).error, /no age/);
});

test('compares players and names the leader on each stat', () => {
    const result = playerStore.compare(['Mo Salah', 'Saka']);
    assert.deepEqual(names(result), ['Mohamed Salah', 'Bukayo Saka']);
    assert.deepEqual(result.leaders.goals, ['Mohamed Salah']);
    assert.deepEqual(result.leaders.assists, ['Bukayo Saka']);
});

test('shows ties and skips stats one player lacks', () => {
    const store = createPlayerStore({
        source: {},
        players: [{ name: 'A', stats: { goals: 2, xg: 1 } }, { name: 'B', stats: { goals: 2 } }]
    });
    assert.deepEqual(store.compare(['A', 'B']).leaders, { goals: ['A', 'B'] });
});

test('explains comparisons it cannot make', () => {
    assert.match(playerStore.compare(['Saka']).error, /two to four/);
    assert.match(playerStore.compare(['Salah', 'Mo Salah']).error, /same player/);
    assert.match(playerStore.compare(['Saka', 'Mbappe']).error, /not in the data/);
    assert.match(playerStore.compare(['Saka', 'Halaand']).error, /Did you mean Erling Haaland/);
});

test('tools never crash on odd input', () => {
    for (const args of ['null', '[]', '5', '{bad', '', '{"names":"Saka"}', '{"styles":"creative"}', '{"name":5}']) {
        for (const name of ['get_player', 'search_players', 'compare_players', 'toString']) {
            assert.equal(typeof runTool(name, args), 'object');
        }
    }
});

test('ranks only players with enough minutes, and says so', () => {
    const store = createPlayerStore({
        source: {},
        players: [
            { name: 'Sub', minutes: 95, stats: { xg: 2 } },
            { name: 'Starter', minutes: 400, stats: { xg: 1 } }
        ]
    });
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
    assert.ok(filters(playerStore).includes('styles'));
    for (const absent of ['max_age', 'max_market_value_m', 'styles', 'club']) {
        assert.ok(!filters(realStore).includes(absent));
    }
    assert.ok(filters(realStore).includes('team'));
});

test('real data: finds players by the names people type', () => {
    for (const [typed, expected] of [
        ['Yamal', 'Lamine Yamal'], ['kane', 'Harry Kane'], ['Mbappe', 'Kylian Mbappé'], ['Messi', 'Lionel Messi'],
        ['Vini Jr', 'Vinícius Júnior'], ['Rodri', 'Rodri'], ['Pedri', 'Pedri'], ['Ronaldo', 'Cristiano Ronaldo'],
        ['KDB', 'Kevin De Bruyne'], ['Kvaratskhelia', 'Khvicha Kvaratskhelia'], ['Dani Olmo', 'Dani Olmo'],
        ['Mac Allister', 'Alexis Mac Allister']
    ]) {
        assert.equal(realStore.find(typed).player?.name, expected, typed);
    }
});

// Published: Euro 2024 had 117 goals, 10 of them own goals. Copa América 2024 had 70, one an own goal.
test('real data: goals and assists match the published totals', () => {
    const { players } = JSON.parse(readFileSync(new URL('../../data/players.json', import.meta.url), 'utf8'));
    const goals = name => players.filter(p => p.tournament === name).reduce((sum, p) => sum + p.stats.goals, 0);
    assert.equal(goals('Euro 2024'), 107);
    assert.equal(goals('Copa América 2024'), 69);
    assert.equal(realStore.find('Lautaro Martínez').player.stats.goals, 5);
    assert.equal(realStore.find('James Rodríguez').player.stats.assists, 6);
    assert.equal(realStore.find('Harry Kane').player.minutes, 603);
});
