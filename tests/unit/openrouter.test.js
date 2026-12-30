import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgent, AgentError } from '../../services/openrouter.js';

const says = content => ({ status: 200, body: { choices: [{ message: { role: 'assistant', content } }] } });
const calls = (...toolCalls) => ({
    status: 200,
    body: {
        choices: [{
            message: {
                role: 'assistant',
                content: null,
                tool_calls: toolCalls.map(([name, args], i) => ({
                    id: `call_${i}`,
                    type: 'function',
                    function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }
                }))
            }
        }]
    }
});

/** An agent whose AI gives the scripted replies in order, recording each request. */
function scripted(replies, options = {}) {
    const requests = [];
    const fetchImpl = async (url, { body }) => {
        requests.push(JSON.parse(body));
        const next = replies[Math.min(requests.length, replies.length) - 1];
        if (next instanceof Error) throw next;
        return {
            ok: next.status === 200,
            status: next.status,
            json: async () => next.body,
            text: async () => JSON.stringify(next.body ?? '')
        };
    };
    const agent = createAgent({ apiKey: 'test', fetchImpl, getModels: async () => ['one', 'two', 'three'], ...options });
    return { agent, requests };
}

test('needs an API key', () => {
    assert.throws(() => createAgent({ apiKey: '' }), /OPENROUTER_API_KEY/);
});

test('returns a plain answer', async () => {
    const { agent } = scripted([says(' Hello ')]);
    assert.equal((await agent.chat('hi')).text, 'Hello');
});

for (const [label, failure] of [
    ['is missing', { status: 404 }],
    ['is rejected', { status: 400 }],
    ['is busy', { status: 429 }],
    ['is down', { status: 500 }],
    ['times out', new Error('timeout')],
    ['returns an error inside a 200', { status: 200, body: { error: { message: 'provider failed' } } }],
    ['returns nothing', says('')]
]) {
    test(`moves to the next model when one ${label}`, async () => {
        const { agent, requests } = scripted([failure, says('ok')]);
        assert.equal((await agent.chat('hi')).text, 'ok');
        assert.deepEqual(requests.map(r => r.model), ['one', 'two']);
    });
}

test('starts from the first model again for the next question', async () => {
    const { agent, requests } = scripted([{ status: 429 }, says('ok')]);
    await agent.chat('a');
    await agent.chat('b');
    assert.equal(requests[2].model, 'one');
});

test('stops straight away when the API key is wrong', async () => {
    const { agent, requests } = scripted([{ status: 401 }]);
    await assert.rejects(agent.chat('hi'), AgentError);
    assert.equal(requests.length, 1);
});

test('reports a clear error when every model fails', async () => {
    const { agent, requests } = scripted([{ status: 429 }]);
    await assert.rejects(agent.chat('hi'), /busy right now/);
    assert.equal(requests.length, 3);
});

test('answers every lookup when the AI asks for two players at once', async () => {
    const { agent, requests } = scripted([
        calls(['get_player', { name: 'Yamal' }], ['get_player', { name: 'Saka' }]),
        says('Yamal creates more')
    ]);
    assert.equal((await agent.chat('Yamal vs Saka')).text, 'Yamal creates more');
    const results = requests[1].messages.filter(m => m.role === 'tool');
    assert.deepEqual(results.map(r => r.tool_call_id), ['call_0', 'call_1']);
    assert.match(results[0].content, /Lamine Yamal/);
    assert.match(results[1].content, /Bukayo Saka/);
});

test('hands bad lookups back to the AI instead of failing', async () => {
    const { agent, requests } = scripted([
        calls(['get_player', '{bad'], ['nope', {}], ['get_player', { name: 'Nobody' }]),
        says('ok')
    ]);
    await agent.chat('hi');
    for (const m of requests[1].messages.filter(m => m.role === 'tool')) {
        assert.ok(JSON.parse(m.content).error);
    }
});

test('stops looking things up after four rounds and asks for an answer', async () => {
    const lookup = calls(['get_player', { name: 'Saka' }]);
    const { agent, requests } = scripted([lookup, lookup, lookup, lookup, says('done')]);
    assert.equal((await agent.chat('hi')).text, 'done');
    assert.deepEqual(requests.map(r => r.tool_choice), ['auto', 'auto', 'auto', 'auto', 'none']);
});

test('gives up at the overall time limit', async () => {
    const { agent, requests } = scripted([says('late')], { totalTimeoutMs: 0 });
    await assert.rejects(agent.chat('hi'), AgentError);
    assert.equal(requests.length, 0);
});

test('credits the sources an answer used', async () => {
    const credited = async replies => (await scripted(replies).agent.chat('hi')).sources.map(s => s.name);
    assert.deepEqual(await credited([says('Hello')]), []);
    assert.deepEqual(await credited([calls(['get_player', { name: 'Nobody' }]), says('Not found')]), []);
    assert.equal((await credited([calls(['get_player', { name: 'Saka' }]), says('ok')])).length, 3);
    const cup = { competition: 'Euro 2024', sort_by: 'goals' };
    assert.deepEqual(await credited([calls(['search_players', cup]), says('ok')]), ['StatsBomb']);
});

test('names the two players when an answer compared them', async () => {
    const compared = async names =>
        (await scripted([calls(['compare_players', { names }]), says('ok')]).agent.chat('hi')).compared;
    assert.deepEqual(await compared(['Yamal', 'Saka']), {
        names: ['Lamine Yamal', 'Bukayo Saka'],
        competition: 'Champions League 2025/26'
    });
    assert.equal(await compared(['Yamal', 'Saka', 'Kane']), null);
    assert.equal(await compared(['Yamal', 'Nobody']), null);
});

test('passes on who a ranking left out, once', async () => {
    const ranking = calls(['search_players', { sort_by: 'xg', competition: 'Ligue 1 2025/26' }]);
    const { notes } = await scripted([ranking, ranking, says('ok')]).agent.chat('hi');
    assert.equal(notes.length, 1);
    assert.match(notes[0], /left out because the data has no xG for them/);
    assert.deepEqual((await scripted([says('ok')]).agent.chat('hi')).notes, []);
});
