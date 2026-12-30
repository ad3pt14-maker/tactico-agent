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
        calls(['get_player', { name: 'Salah' }], ['get_player', { name: 'Saka' }]),
        says('Salah scores more')
    ]);
    assert.equal((await agent.chat('Salah vs Saka')).text, 'Salah scores more');
    const results = requests[1].messages.filter(m => m.role === 'tool');
    assert.deepEqual(results.map(r => r.tool_call_id), ['call_0', 'call_1']);
    assert.match(results[0].content, /Mohamed Salah/);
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

test('says whether the answer used the player data', async () => {
    const usedData = async replies => (await scripted(replies).agent.chat('hi')).usedData;
    assert.equal(await usedData([says('Hello')]), false);
    assert.equal(await usedData([calls(['get_player', { name: 'Nobody' }]), says('Not found')]), false);
    assert.equal(await usedData([calls(['get_player', { name: 'Saka' }]), says('ok')]), true);
});

test('names the two players when an answer compared them', async () => {
    const compared = async names =>
        (await scripted([calls(['compare_players', { names }]), says('ok')]).agent.chat('hi')).compared;
    assert.deepEqual(await compared(['Mo Salah', 'Saka']), ['Mohamed Salah', 'Bukayo Saka']);
    assert.equal(await compared(['Salah', 'Saka', 'Kane']), null);
    assert.equal(await compared(['Salah', 'Nobody']), null);
});
