import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../app.js';
import { AgentError } from '../../services/openrouter.js';

async function withApp(t, options) {
    const server = createApp({ agent: { chat: async q => ({ text: `echo ${q}`, sources: q === 'data' ? [{ name: 'Data' }] : [], compared: null, notes: [] }) }, ...options }).listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}`;
    return {
        base,
        ask: (body, headers = {}) => fetch(`${base}/api/agent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: typeof body === 'string' ? body : JSON.stringify(body)
        })
    };
}

test('answers a question', async t => {
    const { ask } = await withApp(t);
    const res = await ask({ query: ' hi ' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: 'echo hi', sources: [], compared: null, notes: [] });
});

test('rejects empty, non-text, oversized and malformed questions', async t => {
    const { ask } = await withApp(t);
    for (const body of [{}, { query: '  ' }, { query: { a: 1 } }, { query: 'x'.repeat(501) }, '{bad']) {
        const res = await ask(body);
        assert.equal(res.status, 400);
        assert.ok((await res.json()).error);
    }
});

test('says when the AI service is not set up', async t => {
    const { ask, base } = await withApp(t, { agent: null });
    assert.equal((await ask({ query: 'hi' })).status, 503);
    assert.equal((await (await fetch(`${base}/api/health`)).json()).services.openrouter, false);
});

test('shows friendly errors but hides internal ones', async t => {
    t.mock.method(console, 'error', () => {});
    const busy = await withApp(t, { agent: { chat: async () => { throw new AgentError('busy'); } } });
    const res = await busy.ask({ query: 'hi' });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'busy');

    const broken = await withApp(t, { agent: { chat: async () => { throw new Error('secret detail'); } } });
    const res2 = await broken.ask({ query: 'hi' });
    assert.equal(res2.status, 500);
    assert.doesNotMatch(await res2.text(), /secret/);
});

for (const header of ['CF-Connecting-IP', 'X-Forwarded-For']) {
    test(`limits questions per visitor, by ${header}`, async t => {
        const { ask } = await withApp(t, { perMinute: 2 });
        const from = ip => ({ [header]: ip });
        await ask({ query: 'a' }, from('1.1.1.1'));
        await ask({ query: 'b' }, from('1.1.1.1'));
        assert.equal((await ask({ query: 'c' }, from('1.1.1.1'))).status, 429);
        assert.equal((await ask({ query: 'd' }, from('2.2.2.2'))).status, 200);
    });
}

test('limits questions per day across everyone, without counting invalid ones', async t => {
    const { ask } = await withApp(t, { perDay: 1 });
    await ask({ query: '' });
    assert.equal((await ask({ query: 'a' }, { 'X-Forwarded-For': '1.1.1.1' })).status, 200);
    assert.equal((await ask({ query: 'b' }, { 'X-Forwarded-For': '2.2.2.2' })).status, 429);
});

test('only lets the project pages call it from another site', async t => {
    const { ask } = await withApp(t);
    const good = await ask({ query: 'a' }, { Origin: 'https://ad3pt14-maker.github.io' });
    const bad = await ask({ query: 'a' }, { Origin: 'https://evil.example' });
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://ad3pt14-maker.github.io');
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('names the source when an answer used the data', async t => {
    const { ask } = await withApp(t);
    assert.ok((await (await ask({ query: 'data' })).json()).sources[0].name);
});

test('describes the data for the landing page', async t => {
    const { base } = await withApp(t);
    const overview = await (await fetch(`${base}/api/overview`)).json();
    assert.ok(overview.playerCount > 0);
    assert.ok(overview.sources.length === 4);
    assert.equal(overview.spotlight.name, 'Lamine Yamal');
});

test('compares two players for the card', async t => {
    const { base } = await withApp(t);
    const get = query => fetch(`${base}/api/compare?${query}`);
    const good = await get('a=Yamal&b=Saka');
    assert.equal(good.status, 200);
    const body = await good.json();
    assert.deepEqual(body.players.map(p => p.name), ['Lamine Yamal', 'Bukayo Saka']);
    assert.equal(body.competition, 'Champions League 2025/26');
    assert.deepEqual(body.sources.map(s => s.name), ['Transfermarkt']);
    const euro = await (await get('a=Yamal&b=Saka&in=Euro+2024')).json();
    assert.deepEqual(euro.sources.map(s => s.name), ['StatsBomb']);
    assert.equal((await get('a=Yamal&b=Saka&in=Premier+League+2025/26')).status, 404);

    assert.equal((await get('a=Saka')).status, 400);
    assert.equal((await get('a=Saka&a=Yamal&b=Kane')).status, 400);
    const unknown = await get('a=Saka&b=Nobody');
    assert.equal(unknown.status, 404);
    assert.match((await unknown.json()).error, /not in the data/);
});
