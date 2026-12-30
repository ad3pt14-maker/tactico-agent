import { createApp } from '../../app.js';
import { AgentError } from '../../services/openrouter.js';

const agent = {
    async chat(query) {
        if (query === 'busy') throw new AgentError('The AI is busy right now. Please try again in a minute.');
        if (query === 'inject') return '<img src=x onerror="window.hacked=true"> **done**';
        return `**Answer** to: ${query}`;
    }
};

createApp({ agent, perMinute: 1000 }).listen(process.env.PORT);
