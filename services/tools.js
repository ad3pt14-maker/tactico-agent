import { searchPlayerByName, searchPlayersByTags } from './mock_database.js';

export const TOOLS = [
    {
        type: 'function',
        function: {
            name: 'get_player_stats',
            description: 'Get stats, market value and contract info for one football player. Call it once per player when comparing.',
            parameters: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: "The player's name, e.g. 'Lamine Yamal'" }
                },
                required: ['name']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'scout_players',
            description: 'Find players matching criteria or tags.',
            parameters: {
                type: 'object',
                properties: {
                    tags: { type: 'string', description: "Comma-separated tags, positions or clubs, e.g. 'striker, wonderkid'" }
                },
                required: ['tags']
            }
        }
    }
];

/** Runs one tool call. Bad input comes back as an error the model can read, never as a crash. */
export function runTool(name, rawArgs) {
    let args;
    try {
        args = JSON.parse(rawArgs || '{}');
    } catch {
        return { error: 'Arguments were not valid JSON.' };
    }

    if (name === 'get_player_stats') {
        if (typeof args?.name !== 'string' || !args.name.trim()) return { error: 'name is required.' };
        return searchPlayerByName(args.name) ?? { error: `No player called "${args.name}" in the database.` };
    }
    if (name === 'scout_players') {
        if (typeof args?.tags !== 'string' || !args.tags.trim()) return { error: 'tags is required.' };
        return { players: searchPlayersByTags(args.tags).slice(0, 5) };
    }
    return { error: `Unknown tool "${name}".` };
}
