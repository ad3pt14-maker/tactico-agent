import test from 'node:test';
import assert from 'node:assert/strict';
import { combine, matchExpected, matchTournamentPlayers, nameMatch } from '../../scripts/import-season.js';

const person = (name, extra = {}) => ({ name, born: '2000-01-01', nationality: 'Portugal', position: 'Striker', peak_value_m: 10, records: [], ...extra });
const cup = (name, aliases = [], extra = {}) => ({ name, aliases, team: 'Portugal', competition: 'Cup', position: 'Striker', matches: 1, minutes: 90, stats: {}, ...extra });

test('matches the same player under a shorter or fuller name', () => {
    const silva = cup('António Silva', ['António João Pereira Albuquerque Tavares Silva']);
    assert.equal(nameMatch(person('Antonio Silva'), silva), 2);
    assert.equal(nameMatch(person('João Silva'), silva), 0);
    assert.equal(nameMatch(person('Richard Ríos'), cup('Richard', ['Richard Ríos Montoya'])), 1);
    assert.equal(nameMatch(person('Randal Kolo Muani'), cup('Randal Kolo')), 1);
});

test('does not match another country, a goalkeeper or a namesake from another era', () => {
    const suarez = cup('Luis Suárez');
    assert.equal(nameMatch(person('Luis Suárez', { nationality: 'Colombia' }), suarez), 0);
    assert.equal(nameMatch(person('Luis Suárez', { position: 'Goalkeeper' }), suarez), 0);
    assert.equal(nameMatch(person('Luis Suárez', { born: '1961-01-01' }), suarez), 0);
});

test('gives a shared name to the closest, then best-known, player', () => {
    const [famous, other, longer] = [person('Vitinha', { peak_value_m: 140 }), person('Vitinha'), person('Kyle Walker-Peters')];
    const [vitinha, walker] = [cup('Vitinha'), cup('Kyle Walker')];
    const exact = person('Kyle Walker');
    const matches = matchTournamentPlayers([other, famous, longer, exact], [vitinha, walker]);
    assert.equal(matches.get(famous), vitinha);
    assert.equal(matches.get(exact), walker);
    assert.equal(matches.size, 2);
});

test('pairs xG only when the goals and minutes agree too', () => {
    const record = { club: 'LOSC Lille', minutes: 1000, stats: { goals: 5 } };
    const expected = (name, goals, minutes, club) => ({ names: name.split(' '), goals, minutes, club });
    const match = (name, others) => matchExpected(person(name), record, others);
    const right = expected('harry wilson', 5, 1010);
    assert.equal(match('Harry Wilson', [expected('callum wilson', 5, 1000), right]), right);
    assert.equal(match('Harry Wilson', [expected('harry wilson', 6, 1000)]), null);
    assert.equal(match('Harry Wilson', [expected('harry wilson', 5, 2000)]), null);
    assert.equal(match('Vitinha', [expected('vitinha', 5, 1060)]), null);
});

test('uses the club to pair xG when the name or the goals are less certain', () => {
    const record = { club: 'Olympique Lyon', minutes: 1000, stats: { goals: 5 } };
    const expected = (name, goals, minutes, club) => ({ names: name.split(' '), goals, minutes, club });
    const match = (name, others) => matchExpected(person(name), record, others);
    const lyon = expected('vitinha', 5, 1015, 'Olympique Lyonnais');
    assert.equal(match('Vitinha', [expected('vitinha', 5, 1000, 'Olympique de Marseille'), lyon]), lyon);
    const otherGoals = expected('harry wilson', 4, 1005, 'Olympique Lyonnais');
    assert.equal(match('Harry Wilson', [otherGoals]), otherGoals);
    assert.equal(match('Harry Wilson', [expected('harry wilson', 4, 1005, 'Paris FC')]), null);
    assert.equal(match('Harry Wilson', [expected('harry wilson', 4, 1050, 'Olympique Lyonnais')]), null);
    assert.equal(match('Harry Wilson', [expected('someone else', 5, 1000, 'Olympique Lyonnais')]), null);
});

test('joins the sources and keeps every name unique', () => {
    const league = club => [{ competition: 'League', club, minutes: 900, stats: {} }];
    const people = combine([
        person('Vitinha', { peak_value_m: 140, records: league('PSG') }),
        person('Vitinha', { records: league('Genoa') }),
        person('Not Playing')
    ], [cup('Vitinha'), cup('Pepe')]);
    assert.deepEqual(people.map(p => p.name), ['Pepe', 'Vitinha', 'Vitinha (Genoa)']);
    assert.deepEqual(people[1].records.map(r => r.competition), ['League', 'Cup']);
    assert.deepEqual(people[2].aliases, ['Vitinha']);
});
