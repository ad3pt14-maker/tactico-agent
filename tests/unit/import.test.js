import test from 'node:test';
import assert from 'node:assert/strict';
import { addMatch, matchMinute, minutesPlayed, simplePosition, toPlayers } from '../../scripts/import-statsbomb.js';

const event = (type, period, minute, extra = {}) => ({ id: `${type}${minute}`, type: { name: type }, period, minute, second: 0, ...extra });
const by = id => ({ player: { id } });
const startingXI = (...ids) => event('Starting XI', 1, 0, { tactics: { lineup: ids.map(id => ({ player: { id } })) } });

test('ignores stoppage time', () => {
    assert.equal(matchMinute('47:30', 1), 45);
    assert.equal(matchMinute('60:30', 2), 60.5);
    assert.equal(matchMinute('94:00', 2), 90);
});

test('counts minutes for starters, substitutes and players sent off', () => {
    const minutes = minutesPlayed([
        startingXI(1, 2, 3),
        event('Substitution', 2, 60, { ...by(1), substitution: { replacement: { id: 4 } } }),
        event('Foul Committed', 2, 70, { ...by(2), foul_committed: { card: { name: 'Second Yellow' } } }),
        event('Foul Committed', 2, 75, { ...by(3), foul_committed: { card: { name: 'Yellow Card' } } })
    ]);
    assert.deepEqual([...minutes], [[1, 60], [2, 70], [3, 90], [4, 30]]);
});

test('counts extra time', () => {
    assert.equal(minutesPlayed([startingXI(1), event('Pass', 3, 91, by(1))]).get(1), 120);
});

test('simplifies positions', () => {
    for (const [from, to] of [
        ['Left Center Forward', 'Striker'], ['Right Wing', 'Right Winger'], ['Left Wing Back', 'Left Wing Back'],
        ['Right Center Back', 'Centre Back'], ['Center Attacking Midfield', 'Attacking Midfielder'], ['Left Midfield', 'Left Midfielder']
    ]) assert.equal(simplePosition(from), to);
});

test('adds up shots, assists and dribbles, but not penalty shootouts', () => {
    const player = (id, name) => ({
        player_id: id,
        player_name: name,
        positions: [{ position: 'Center Forward', from: '00:00', to: null, from_period: 1, to_period: null }]
    });
    const totals = new Map();
    addMatch(totals, [{ team_name: 'Spain', lineup: [player(1, 'A'), player(2, 'B'), { player_id: 3, player_name: 'Unused', positions: [] }] }], [
        startingXI(1, 2),
        { ...event('Pass', 1, 10, by(2)), id: 'pass', pass: { goal_assist: true } },
        event('Shot', 1, 10, { ...by(1), shot: { statsbomb_xg: 0.4, key_pass_id: 'pass', outcome: { name: 'Goal' } } }),
        event('Shot', 2, 80, { ...by(1), shot: { statsbomb_xg: 0.2, outcome: { name: 'Saved' } } }),
        event('Dribble', 2, 81, { ...by(1), dribble: { outcome: { name: 'Complete' } } }),
        event('Shot', 5, 120, { ...by(1), shot: { statsbomb_xg: 0.78, outcome: { name: 'Goal' } } })
    ], 'Test Cup');

    const [a, b, ...rest] = toPlayers(totals);
    assert.equal(rest.length, 0);
    assert.equal(a.minutes, 90);
    assert.deepEqual(a.stats, { goals: 1, assists: 0, xg: 0.6, xa: 0, goals_per_90: 1, assists_per_90: 0, xg_per_90: 0.6, xa_per_90: 0, dribbles_per_90: 1 });
    assert.equal(b.stats.assists, 1);
    assert.equal(b.stats.xa, 0.4);
});
