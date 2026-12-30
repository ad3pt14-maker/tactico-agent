import { readFileSync } from 'fs';
import { normalise } from './names.js';

const dataset = JSON.parse(readFileSync(new URL('../data/players.json', import.meta.url), 'utf8'));

const MAX_RESULTS = 10;
const POSITION_GROUPS = {
    forward: ['striker', 'winger'],
    attacker: ['striker', 'winger', 'attacking midfielder'],
    defender: ['back'],
    keeper: ['goalkeeper']
};
function editDistance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row[b.length];
}

const isTypoOf = (typed, word) =>
    typed.length >= 5 && editDistance(typed, word) <= (typed.length >= 7 ? 2 : 1);

/** Age in full years, or null when the birthday isn't known. */
function ageOn(born, today) {
    if (!born) return null;
    const [year, month, day] = born.split('-').map(Number);
    const hadBirthday = today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
    return today.getFullYear() - year - (hadBirthday ? 0 : 1);
}

/** A stat's name as people write it: xg_per_90 is "xG per 90". */
const statLabel = stat => stat.replaceAll('_', ' ').replace(/^x[ga]\b/, x => `x${x[1].toUpperCase()}`);

/**
 * The questions Tactico can answer about a set of players. Each player has one record
 * for every competition they played in, newest first.
 */
export function createPlayerStore({ sources, competitions, players }, today = new Date()) {
    const index = players.map(player => {
        const { records, aliases, born, peak_value_m, ...profile } = player;
        const age = ageOn(born, today);
        return {
            name: player.name,
            names: [player.name, ...aliases].map(normalise),
            fame: born ? peak_value_m ?? 0 : null, // Highest market value ever, in millions.
            minutes: records.reduce((sum, r) => sum + r.minutes, 0),
            // What the chat and the card see: who the player is, plus their totals in one competition.
            records: records.map(record => ({ ...profile, ...(age !== null && { age }), ...record }))
        };
    });
    const allRecords = index.flatMap(p => p.records);
    const competitionNames = competitions.map(c => c.name);
    const statNames = [...new Set(allRecords.flatMap(r => Object.keys(r.stats)))];

    // The data decides which filters exist: not every source has ages or clubs, for example.
    const has = field => allRecords.some(r => r[field] != null);

    const describe = names => competitions
        .filter(c => names.includes(c.name))
        .map(c => (c.detail ? `${c.name} (${c.detail})` : c.name))
        .join(', ');

    /** Who to credit for figures from these competitions, and what each source covers. */
    function sourcesFor(names = competitionNames) {
        return Object.entries(sources)
            .map(([id, source]) => {
                const covered = competitions.filter(c => c.sources.includes(id) && names.includes(c.name));
                return { ...source, covers: describe(covered.map(c => c.name)) };
            })
            .filter(source => source.covers);
    }

    /** The competition meant by what was typed, such as "premier league". Returns { name } or { error }. */
    function findCompetition(typed) {
        const joined = text => normalise(text).replace(/ /g, ''); // "La Liga" is "LaLiga".
        const wanted = joined(typed ?? '');
        if (!wanted) return { name: null };
        const name = competitionNames.find(n => joined(n).startsWith(wanted));
        return name ? { name } : { error: `"${typed}" is not in the data. Competitions: ${competitionNames.join(', ')}.` };
    }

    /** Players for whom every typed word matches a word of one of their names, main names first. */
    function matching(query, sameWord) {
        const words = query.split(' ');
        const matches = nameList => nameList.some(name => {
            const nameWords = name.split(' ');
            return words.every(w => nameWords.some(n => sameWord(w, n)));
        });
        const byMainName = index.filter(({ names }) => matches(names.slice(0, 1)));
        return byMainName.length ? byMainName : index.filter(({ names }) => matches(names));
    }

    /** The one person meant when several share a name, if one of them is far better known. */
    function bestKnown(people) {
        if (people.length < 2) return people;
        if (people.some(p => p.fame === null)) return people;
        const [first, second] = [...people].sort((a, b) => b.fame - a.fame);
        return first.fame >= second.fame * 5 ? [first] : people;
    }

    /** Returns { person }, { did_you_mean: [names] } or { error }. */
    function findPerson(name) {
        const query = normalise(name ?? '');
        if (!query) return { error: 'A player name is required.' };

        const exact = index.filter(({ names }) => names.includes(query));
        const whole = exact.length ? exact : matching(query, (w, n) => w === n);
        const found = whole.length ? whole : matching(query, (w, n) => w.length >= 3 && n.startsWith(w));
        const surname = found.filter(p => p.names[0].endsWith(` ${query}`));
        const chosen = bestKnown(exact.length || !surname.length ? found : surname);
        if (chosen.length === 1) return { person: chosen[0] };

        const suggestions = found.length ? chosen : matching(query, (w, n) => w === n || isTypoOf(w, n));
        suggestions.sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0) || b.minutes - a.minutes); // Best known first.
        if (suggestions.length) return { did_you_mean: suggestions.slice(0, 5).map(p => p.name) };
        return { error: `"${name}" is not in the data.` };
    }

    const notIn = (person, competition) =>
        `${person.name} has no figures for ${competition}. Available: ${person.records.map(r => r.competition).join(', ')}.`;

    /** Returns { player, other_competitions }, { did_you_mean } or { error }. */
    function find(name, competition) {
        const wanted = findCompetition(competition);
        if (wanted.error) return wanted;
        const { person, ...unclear } = findPerson(name);
        if (!person) return unclear;
        const player = wanted.name ? person.records.find(r => r.competition === wanted.name) : person.records[0];
        if (!player) return { error: notIn(person, wanted.name) };
        const others = person.records.filter(r => r !== player);
        return {
            player,
            ...(others.length && {
                other_competitions: others.map(({ competition: name, club, team, matches, minutes, stats }) =>
                    ({ competition: name, club, team, matches, minutes, stats }))
            })
        };
    }

    /** Players meeting every condition given. */
    function search(filters = {}) {
        const tests = [];
        const problems = [];
        const fields = []; // Fields the filters need.

        const number = key => {
            if (filters[key] === undefined || filters[key] === null || filters[key] === '') return null;
            const value = Number(filters[key]);
            if (Number.isFinite(value)) return value;
            problems.push(`${key} must be a number.`);
            return null;
        };
        const missing = field => {
            problems.push(`The data has no ${field.replace(/_/g, ' ')}, so it can't be used as a filter.`);
        };
        const range = (field, minKey, maxKey) => {
            const min = number(minKey);
            const max = maxKey ? number(maxKey) : null;
            if (min === null && max === null) return;
            if (!has(field)) return missing(field);
            fields.push(field);
            tests.push(p => p[field] != null && (min === null || p[field] >= min) && (max === null || p[field] <= max));
        };
        const text = (key, matches) => {
            const wanted = normalise(filters[key] ?? '');
            if (!wanted) return;
            if (!has(key)) return missing(key);
            fields.push(key);
            tests.push(p => matches(normalise(p[key] ?? ''), wanted));
        };

        range('age', 'min_age', 'max_age');
        range('market_value_m', 'min_market_value_m', 'max_market_value_m');
        range('minutes', 'min_minutes');
        text('team', (value, wanted) => value === wanted);
        text('club', (value, wanted) => value.includes(wanted));
        text('nationality', (value, wanted) => value === wanted);
        text('position', (value, wanted) => {
            const singular = wanted.replace(/s$/, '').replace(/\bcenter\b/, 'centre');
            return (POSITION_GROUPS[singular] ?? [singular]).some(position => value.includes(position));
        });

        const sortBy = filters.sort_by || null;
        if (sortBy && !statNames.includes(sortBy)) {
            problems.push(`Can't sort by "${sortBy}". Available stats: ${statNames.join(', ')}.`);
        }
        const wanted = findCompetition(filters.competition);
        if (wanted.error) problems.push(wanted.error);
        const limit = number('limit');
        if (problems.length) return { error: problems.join(' ') };

        // Without a competition, look in the leagues. If they lack what was asked for, look everywhere.
        const usable = allRecords.filter(r => fields.every(f => r[f] != null) && (!sortBy || r.stats[sortBy] != null));
        const inLeagues = usable.filter(r => competitions.find(c => c.name === r.competition)?.league);
        const pool = wanted.name ? usable.filter(r => r.competition === wanted.name) : inLeagues.length ? inLeagues : usable;
        const searched = competitionNames.filter(name => pool.some(r => r.competition === name));

        // A substitute with a few good games shouldn't top a ranking.
        const rank = sortBy && !filters.min_minutes;
        const enough = new Map(competitions.map(c => [c.name, rank ? c.ranking_minutes ?? 0 : 0]));
        const fits = r => tests.every(passes => passes(r)) && r.minutes >= enough.get(r.competition);
        const found = pool.filter(fits);
        if (sortBy) found.sort((a, b) => b.stats[sortBy] - a.stats[sortBy]);
        const shown = Math.min(Math.max(Math.trunc(limit ?? 5), 1), MAX_RESULTS);
        const unranked = sortBy
            ? allRecords.filter(r => searched.includes(r.competition) && r.stats[sortBy] == null && fits(r)).length
            : 0;
        const minimums = [...new Set(searched.map(name => enough.get(name)))].filter(Boolean);
        const who = unranked === 1 ? '1 player who fits is' : `${unranked} players who fit are`;
        return {
            total_found: found.length,
            searched: describe(searched),
            ...(minimums.length && {
                note: `Only players with at least ${minimums.join(' or ')} minutes in the competition are ranked.`
            }),
            ...(unranked && { left_out: `${who} left out because the data has no ${statLabel(sortBy)} for them.` }),
            players: found.slice(0, shown)
        };
    }

    /**
     * Two to four players side by side, with who leads each stat. Uses the competition asked for,
     * or else the first one they all played in, or else each player's own first one.
     */
    function compare(names, competition) {
        if (!Array.isArray(names) || names.length < 2 || names.length > 4) {
            return { error: 'Give two to four player names.' };
        }
        const wanted = findCompetition(competition);
        if (wanted.error) return wanted;
        const results = names.map(name => ({ name, ...findPerson(name) }));
        const unclear = results.filter(r => !r.person);
        if (unclear.length) {
            return {
                error: unclear
                    .map(r => r.error ?? `"${r.name}" is unclear. Did you mean ${r.did_you_mean.join(' or ')}?`)
                    .join(' ')
            };
        }
        const people = results.map(r => r.person);
        if (new Set(people).size < people.length) return { error: 'Those names are the same player.' };

        const recordIn = (person, name) => person.records.find(r => r.competition === name);
        const shared = competitionNames.filter(name => people.every(p => recordIn(p, name)));
        if (wanted.name && !shared.includes(wanted.name)) {
            return { error: people.filter(p => !recordIn(p, wanted.name)).map(p => notIn(p, wanted.name)).join(' ') };
        }
        const chosen = wanted.name ?? shared[0] ?? null;
        const compared = people.map(p => (chosen ? recordIn(p, chosen) : p.records[0]));

        const leaders = {};
        for (const stat of statNames) {
            // A stat missing for one player can't be compared fairly.
            if (compared.some(p => p.stats[stat] == null)) continue;
            const best = Math.max(...compared.map(p => p.stats[stat]));
            leaders[stat] = compared.filter(p => p.stats[stat] === best).map(p => p.name);
        }
        return {
            competition: chosen,
            shared_competitions: shared,
            ...(!chosen && { note: 'These figures come from different competitions, so compare them with care.' }),
            players: compared,
            leaders
        };
    }

    const allNames = players.map(p => p.name).sort((a, b) => a.localeCompare(b));
    return {
        names: allNames,
        count: players.length,
        competitions: competitionNames,
        coverage: describe(competitionNames),
        statNames,
        has,
        find,
        search,
        compare,
        sourcesFor
    };
}

export const playerStore = createPlayerStore(dataset);
