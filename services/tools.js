import { playerStore } from './players.js';

const tool = (name, description, properties, required = []) => ({
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, required } }
});
const number = description => ({ type: 'number', description });
const string = description => ({ type: 'string', description });

const RANGES = {
    age: ['min_age', 'max_age', 'age in years'],
    market_value_m: ['min_market_value_m', 'max_market_value_m', 'market value in millions of euros']
};

/** The tools for a set of players, offering only the filters its data supports. */
export function describeTools(store) {
    const competition = {
        type: 'string',
        enum: store.competitions,
        description: 'Only when the user names a competition or season'
    };
    const filters = {
        competition,
        position: string("e.g. 'striker', 'left winger', 'midfielder', 'defender', or 'forward' for strikers and wingers")
    };
    if (store.has('team')) filters.team = string("National team at Euro 2024 or Copa América 2024, e.g. 'Spain'")
    if (store.has('club')) filters.club = string("Club, e.g. 'Manchester United' or 'Bayern Munich'");
    if (store.has('nationality')) filters.nationality = string("Country, e.g. 'Spain'");
    if (store.has('minutes')) filters.min_minutes = number('Fewest minutes played. Rankings use a sensible minimum if left out');
    for (const [field, [min, max, meaning]] of Object.entries(RANGES)) {
        if (!store.has(field)) continue;
        filters[min] = number(`Lowest ${meaning}`);
        filters[max] = number(`Highest ${meaning}`);
    }
    return [
        tool('get_player', 'Get everything known about one player, in every competition they played in.', {
            name: string("The player's name, e.g. 'Lamine Yamal'"),
            competition
        }, ['name']),
        tool('search_players', 'Find players who meet every condition given. Leave out conditions the user did not ask for. Without a competition it searches the 2025/26 leagues.', {
            ...filters,
            sort_by: { type: 'string', enum: store.statNames, description: 'Put the highest first for this stat' },
            limit: number('How many players to return, 1 to 10. Default 5')
        }),
        tool('compare_players', 'Compare two to four players side by side, with who leads each stat.', {
            names: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 },
            competition
        }, ['names'])
    ];
}

export const TOOLS = describeTools(playerStore);

const HANDLERS = {
    get_player: args => playerStore.find(args.name, args.competition),
    search_players: args => playerStore.search(args),
    compare_players: args => playerStore.compare(args.names, args.competition)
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
