import test from 'node:test';
import assert from 'node:assert/strict';
import { createModelSource, pickModels, LAST_RESORT_MODEL } from '../../services/models.js';

const model = (id, tools = true) => ({ id, supported_parameters: tools ? ['tools'] : [] });
const reply = data => async () => ({ ok: true, json: async () => ({ data }) });

test('keeps preferred models that exist, in order, then other free ones with tools', () => {
    const available = [model('x/other:free'), model('b/two:free'), model('a/one:free'), model('c/paid'), model('d/no-tools:free', false)];
    assert.deepEqual(
        pickModels(available, ['a/one:free', 'gone/model:free', 'b/two:free']),
        ['a/one:free', 'b/two:free', 'x/other:free', LAST_RESORT_MODEL]
    );
});

test('limits how many models are tried', () => {
    const available = Array.from({ length: 20 }, (_, i) => model(`m/${i}:free`));
    assert.equal(pickModels(available, []).length, 5);
});

test('caches the list', async () => {
    let calls = 0;
    const getModels = createModelSource({ fetchImpl: async () => { calls++; return reply([model('a/one:free')])(); } });
    await getModels();
    await getModels();
    assert.equal(calls, 1);
});

test('uses the preferred list when OpenRouter is unreachable, then tries again', async () => {
    let time = 0;
    let up = false;
    const getModels = createModelSource({
        preferred: ['a/one:free'],
        now: () => time,
        fetchImpl: async () => { if (!up) throw new Error('offline'); return reply([model('b/two:free')])(); }
    });
    assert.deepEqual(await getModels(), ['a/one:free', LAST_RESORT_MODEL]);
    up = true;
    time = 61_000;
    assert.deepEqual(await getModels(), ['b/two:free', LAST_RESORT_MODEL]);
});
