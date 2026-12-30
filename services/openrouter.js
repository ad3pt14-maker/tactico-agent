import { createModelSource } from './models.js';
import { playerStore } from './players.js';
import { TOOLS, runTool } from './tools.js';

const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_TOOL_ROUNDS = 4;
const CALL_TIMEOUT_MS = 20_000;
const TOTAL_TIMEOUT_MS = 60_000;

const SYSTEM_PROMPT = [
    'You are Tactico, a football scouting assistant.',
    'Use the tools for every fact about a player, and compare_players for comparisons.',
    'Only state figures the tools returned, never figures from memory.',
    'If the tools return an error or nothing, say plainly what the data cannot answer.',
    'If they return did_you_mean, ask which player was meant.',
    `The data covers only: ${playerStore.coverage}. Say so when a question is about anything else.`,
    '"Last season" means 2025/26, the latest season in the data.',
    'Say which competition and season the figures are from, and never add figures from different competitions together.',
    'Market values are in millions of euros as of June 2026. xG and xA exist only where the tools return them, and visitors already see any left_out message, so do not repeat it.',
    'Stats ending in _per_90 are per 90 minutes. All other stats are totals, so never call them per 90.',
    ...(playerStore.has('age') ? ['Treat "young" as 21 or under unless told otherwise, and say so.'] : []),
    'Be concise. Use short sentences or "- " bullets, never tables or headings.'
].join(' ');

/** The competitions a tool result has figures from. */
const competitionsIn = ({ player, players = [], other_competitions: others = [] }) =>
    [player, ...players, ...others].filter(Boolean).map(record => record.competition);

/** An error whose message is safe to show to visitors. */
export class AgentError extends Error {
    constructor(message, status = 503) {
        super(message);
        this.name = 'AgentError';
        this.status = status;
    }
}

export function createAgent({
    apiKey,
    fetchImpl = fetch,
    getModels = createModelSource({ fetchImpl }),
    totalTimeoutMs = TOTAL_TIMEOUT_MS
}) {
    if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set.');

    async function complete(model, messages, deadline, allowTools) {
        const res = await fetchImpl(CHAT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'X-Title': 'Tactico AI'
            },
            // On the last round the tools stay declared but can't be called, so the model has to answer.
            body: JSON.stringify({ model, messages, tools: TOOLS, tool_choice: allowTools ? 'auto' : 'none' }),
            signal: AbortSignal.timeout(Math.max(1, Math.min(CALL_TIMEOUT_MS, deadline - Date.now())))
        });

        if (res.status === 401) {
            console.error('OpenRouter rejected the API key.');
            throw new AgentError('The AI service is not set up correctly. Please try again later.');
        }
        if (!res.ok) throw new Error(`status ${res.status}: ${(await res.text()).slice(0, 200)}`);

        // OpenRouter can also report a provider failure inside a 200 response.
        const data = await res.json();
        const message = data.choices?.[0]?.message;
        if (!message) throw new Error(data.error?.message ?? 'no message in the response');
        return message;
    }

    async function answerWith(model, query, deadline) {
        const messages = [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: query }
        ];
        const used = new Set();
        const notes = new Set();
        let compared = null;
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
            const allowTools = round < MAX_TOOL_ROUNDS;
            const message = await complete(model, messages, deadline, allowTools);
            if (!allowTools || !message.tool_calls?.length) {
                if (!message.content?.trim()) throw new Error('empty answer');
                return {
                    text: message.content.trim(),
                    sources: used.size ? playerStore.sourcesFor([...used]) : [],
                    compared,
                    notes: [...notes]
                };
            }
            messages.push(message);
            for (const call of message.tool_calls) {
                const result = runTool(call.function?.name, call.function?.arguments);
                for (const competition of competitionsIn(result)) used.add(competition);
                if (result.left_out) notes.add(result.left_out);
                // Two players compared: the page can link to their card.
                if (result.leaders && result.players.length === 2) {
                    compared = { names: result.players.map(p => p.name), competition: result.competition };
                }
                messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
            }
        }
    }

    return {
        /** Answers with { text, sources, compared, notes }, moving to the next model whenever one fails. */
        async chat(query) {
            const deadline = Date.now() + totalTimeoutMs;
            for (const model of await getModels()) {
                if (Date.now() >= deadline) break;
                try {
                    return await answerWith(model, query, deadline);
                } catch (error) {
                    if (error instanceof AgentError) throw error;
                    console.warn(`Model ${model} failed: ${error.message}`);
                }
            }
            throw new AgentError('The AI is busy right now. Please try again in a minute.');
        }
    };
}
