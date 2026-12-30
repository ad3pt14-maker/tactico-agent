import { playerStore } from './players.js';

const tool = (name, description, properties, required = []) => ({
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, required } }
});
const number = description => ({ type: 'number', description });
const string = description => ({ type: 'string', description });

export const TOOLS = [
    tool('get_player', 'Get everything known about one player.', {
        name: string("The player's name, e.g. 'Lamine Yamal'")
    }, ['name']),
    tool('search_players', 'Find players who meet every condition given. Leave out conditions the user did not ask for.', {
        position: string("e.g. 'striker', 'left winger', 'midfielder', or 'forward' for strikers and wingers"),
        min_age: number('Youngest age'),
        max_age: number('Oldest age'),
        min_market_value_m: number('Lowest market value in millions of euros'),
        max_market_value_m: number('Highest market value in millions of euros'),
        club: string('Club name'),
        nationality: string("Country, e.g. 'Spain'"),
        styles: {
            type: 'array',
            description: 'Playing styles the player must all have',
            items: { type: 'string', enum: playerStore.styles }
        },
        sort_by: { type: 'string', enum: playerStore.statNames, description: 'Put the highest first for this stat' },
        limit: number('How many players to return, 1 to 10. Default 5')
    }),
    tool('compare_players', 'Compare two to four players side by side, with who leads each stat.', {
        names: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 }
    }, ['names'])
];

const HANDLERS = {
    get_player: args => playerStore.find(args.name),
    search_players: args => playerStore.search(args),
    compare_players: args => playerStore.compare(args.names)
};

/** Runs one tool call. Bad input comes back as an error the model can read, never as a crash. */
export function runTool(name, rawArgs) {
    if (!Object.hasOwn(HANDLERS, name)) return { error: `Unknown tool "${name}".` };
    let args;
    try {
        args = JSON.parse(rawArgs || '{}');
    } catch {
        return { error: 'Arguments were not valid JSON.' };
    }
    if (typeof args !== 'object' || args === null) return { error: 'Arguments must be an object.' };
    return HANDLERS[name](args);
}
