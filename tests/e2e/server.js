import { createApp } from '../../app.js';
import { AgentError } from '../../services/openrouter.js';

const agent = {
    async chat(query) {
        if (query === 'busy') throw new AgentError('The AI is busy right now. Please try again in a minute.');
        if (query === 'inject') return { text: '<img src=x onerror="window.hacked=true"> **done**', usedData: false, compared: null };
        if (query.startsWith('Compare')) {
            return { text: 'Salah scores more', usedData: true, compared: ['Mohamed Salah', 'Bukayo Saka'] };
        }
        return { text: `**Answer** to: ${query}`, usedData: true, compared: null };
    }
};

createApp({ agent, perMinute: 1000 }).listen(process.env.PORT);
