import 'dotenv/config';
import { createApp } from './app.js';
import { createAgent } from './services/openrouter.js';

const PORT = process.env.PORT || 3000;
const apiKey = process.env.OPENROUTER_API_KEY;

if (!apiKey) console.warn('OPENROUTER_API_KEY is not set, so the chat will not answer.');

const app = createApp({
    agent: apiKey ? createAgent({ apiKey }) : null,
    perDay: Number(process.env.AGENT_DAILY_LIMIT) || undefined
});

app.listen(PORT, () => console.log(`Tactico is running at http://localhost:${PORT}`));
