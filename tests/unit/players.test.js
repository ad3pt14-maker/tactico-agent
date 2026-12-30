import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayerStore, playerStore } from '../../services/players.js';
import { runTool } from '../../services/tools.js';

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
