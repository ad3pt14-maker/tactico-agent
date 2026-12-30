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
    const filters = {
        position: string("e.g. 'striker', 'left winger', 'midfielder', 'defender', or 'forward' for strikers and wingers")
    };
    if (store.has('team')) filters.team = string("National team, e.g. 'Spain'");
    if (store.has('tournament')) filters.tournament = string("e.g. 'Euro 2024'");
    if (store.has('club')) filters.club = string('Club name');
    if (store.has('nationality')) filters.nationality = string("Country, e.g. 'Spain'");
    if (store.has('minutes')) filters.min_minutes = number('Fewest minutes played. Rankings use 180 if left out');
    for (const [field, [min, max, meaning]] of Object.entries(RANGES)) {
        if (!store.has(field)) continue;
        filters[min] = number(`Lowest ${meaning}`);
        filters[max] = number(`Highest ${meaning}`);
    }
    if (store.styles.length) {
        filters.styles = {
            type: 'array',
            description: 'Playing styles the player must all have',
            items: { type: 'string', enum: store.styles }
        };
    }

    return [
        tool('get_player', 'Get everything known about one player.', {
            name: string("The player's name, e.g. 'Lamine Yamal'")
        }, ['name']),
        tool('search_players', 'Find players who meet every condition given. Leave out conditions the user did not ask for.', {
            ...filters,
            sort_by: { type: 'string', enum: store.statNames, description: 'Put the highest first for this stat' },
            limit: number('How many players to return, 1 to 10. Default 5')
        }),
        tool('compare_players', 'Compare two to four players side by side, with who leads each stat.', {
            names: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 }
        }, ['names'])
    ];
}

export const TOOLS = describeTools(playerStore);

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
