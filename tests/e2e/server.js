import { createApp } from '../../app.js';
import { AgentError } from '../../services/openrouter.js';

const sources = [{ name: 'StatsBomb', covers: 'Euro 2024' }];
const agent = {
    async chat(query) {
        if (query === 'busy') throw new AgentError('The AI is busy right now. Please try again in a minute.');
        if (query === 'inject') return { text: '<img src=x onerror="window.hacked=true"> **done**', sources: [], compared: null };
        if (query.startsWith('Compare')) {
            return { text: 'Yamal creates more', sources, compared: { names: ['Lamine Yamal', 'Bukayo Saka'], competition: 'Euro 2024' } };
        }
        return { text: `**Answer** to: ${query}`, sources, compared: null };
    }
};

createApp({ agent, perMinute: 1000 }).listen(process.env.PORT);
