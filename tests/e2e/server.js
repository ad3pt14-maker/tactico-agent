import { createApp } from '../../app.js';
import { AgentError } from '../../services/openrouter.js';

const sources = [{ name: 'StatsBomb', covers: 'Euro 2024' }];
const agent = {
    async chat(query) {
        if (query === 'busy') throw new AgentError('The AI is busy right now. Please try again in a minute.');
        if (query === 'inject') return { text: '<img src=x onerror="window.hacked=true"> **done**', sources: [], compared: null, notes: [] };
        if (query.startsWith('Compare')) {
            return { text: 'Yamal creates more', sources, compared: { names: ['Lamine Yamal', 'Bukayo Saka'], competition: 'Euro 2024' }, notes: [] };
        }
        if (query === 'rank') {
            return { text: 'Kane leads', sources, compared: null, notes: ['2 players who fit are left out because the data has no xG for them.'] };
        }
        return { text: `**Answer** to: ${query}`, sources, compared: null, notes: [] };
    }
};

createApp({ agent, perMinute: 1000 }).listen(process.env.PORT);
