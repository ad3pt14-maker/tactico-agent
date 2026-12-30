import { readFileSync } from 'fs';

const dataset = JSON.parse(readFileSync(new URL('../data/players.json', import.meta.url), 'utf8'));

const MAX_RESULTS = 10;
// Fewest minutes for a player to appear in a ranking, unless the question sets its own.
const RANKING_MINUTES = 180;
const POSITION_GROUPS = {
    forward: ['striker', 'winger'],
    attacker: ['striker', 'winger', 'attacking midfielder'],
    defender: ['back'],
    keeper: ['goalkeeper']
};
// Letters that don't split into a base letter plus an accent.
const SPECIAL_LETTERS = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' };

export function normalise(text) {
    return String(text)
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[øłđðıßæœþ]/g, c => SPECIAL_LETTERS[c])
        .replace(/['’.]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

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

/** The questions Tactico can answer about a set of players. */
export function createPlayerStore({ source, players }) {
    const index = players.map(player => ({
        player,
        names: [player.name, ...(player.aliases ?? [])].map(normalise)
    }));
    const statNames = [...new Set(players.flatMap(p => Object.keys(p.stats)))];
    const styles = [...new Set(players.flatMap(p => p.styles ?? []))].sort();

    // The data decides which filters exist: not every source has ages or clubs, for example.
    const has = field => players.some(p => p[field] != null);

    const publicView = ({ aliases, ...player }) => player;

    /** Players for whom every typed word matches a word of one of their names, main names first. */
    function matching(query, sameWord) {
        const words = query.split(' ');
        const matches = nameList => nameList.some(name => {
            const nameWords = name.split(' ');
            return words.every(w => nameWords.some(n => sameWord(w, n)));
        });
        const byMainName = index.filter(({ names }) => matches(names.slice(0, 1)));
        return (byMainName.length ? byMainName : index.filter(({ names }) => matches(names)))
            .map(entry => entry.player);
    }

    /** Returns { player }, { did_you_mean: [names] } or { error }. */
    function find(name) {
        const query = normalise(name ?? '');
        if (!query) return { error: 'A player name is required.' };

        const exact = index.filter(({ names }) => names.includes(query)).map(e => e.player);
        const whole = exact.length ? exact : matching(query, (w, n) => w === n);
        const found = whole.length ? whole : matching(query, (w, n) => w.length >= 3 && n.startsWith(w));
        if (found.length === 1) return { player: publicView(found[0]) };

        const suggestions = found.length ? found : matching(query, (w, n) => w === n || isTypoOf(w, n));
        suggestions.sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0)); // Regulars first.
        if (suggestions.length) return { did_you_mean: suggestions.slice(0, 5).map(p => p.name) };
        return { error: `"${name}" is not in the data.` };
    }

    /** Players meeting every condition given. */
    function search(filters = {}) {
        const tests = [];
        const problems = [];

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
            tests.push(p => p[field] != null && (min === null || p[field] >= min) && (max === null || p[field] <= max));
        };
        const text = (key, matches) => {
            const wanted = normalise(filters[key] ?? '');
            if (!wanted) return;
            if (!has(key)) return missing(key);
            tests.push(p => matches(normalise(p[key] ?? ''), wanted));
        };

        range('age', 'min_age', 'max_age');
        range('market_value_m', 'min_market_value_m', 'max_market_value_m');
        range('minutes', 'min_minutes');
        text('team', (value, wanted) => value === wanted);
        text('tournament', (value, wanted) => value.includes(wanted));
        text('club', (value, wanted) => value.includes(wanted));
        text('nationality', (value, wanted) => value === wanted);
        text('position', (value, wanted) => {
            const singular = wanted.replace(/s$/, '').replace(/\bcenter\b/, 'centre');
            return (POSITION_GROUPS[singular] ?? [singular]).some(position => value.includes(position));
        });

        for (const style of [filters.styles ?? []].flat()) {
            const wanted = String(style).toLowerCase().trim();
            if (styles.includes(wanted)) tests.push(p => p.styles.includes(wanted));
            else problems.push(`"${style}" is not a known style. Known styles: ${styles.join(', ') || 'none'}.`);
        }

        const sortBy = filters.sort_by || null;
        if (sortBy && !statNames.includes(sortBy)) {
            problems.push(`Can't sort by "${sortBy}". Available stats: ${statNames.join(', ')}.`);
        }
        // A substitute with one good game shouldn't top a ranking.
        const rankingMinutes = sortBy && has('minutes') && !filters.min_minutes ? RANKING_MINUTES : null;
        if (rankingMinutes) tests.push(p => p.minutes >= rankingMinutes);
        const limit = number('limit');
        if (problems.length) return { error: problems.join(' ') };

        const found = players.filter(p => tests.every(passes => passes(p)));
        if (sortBy) found.sort((a, b) => (b.stats[sortBy] ?? -Infinity) - (a.stats[sortBy] ?? -Infinity));
        const shown = Math.min(Math.max(Math.trunc(limit ?? 5), 1), MAX_RESULTS);
        return {
            total_found: found.length,
            ...(rankingMinutes && { note: `Only players with at least ${rankingMinutes} minutes are ranked.` }),
            players: found.slice(0, shown).map(publicView)
        };
    }

    /** Two to four players side by side, with who leads each stat. */
    function compare(names) {
        if (!Array.isArray(names) || names.length < 2 || names.length > 4) {
            return { error: 'Give two to four player names.' };
        }
        const results = names.map(name => ({ name, ...find(name) }));
        const unclear = results.filter(r => !r.player);
        if (unclear.length) {
            return {
                error: unclear
                    .map(r => r.error ?? `"${r.name}" is unclear. Did you mean ${r.did_you_mean.join(' or ')}?`)
                    .join(' ')
            };
        }
        const compared = results.map(r => r.player);
        if (new Set(compared.map(p => p.name)).size < compared.length) {
            return { error: 'Those names are the same player.' };
        }

        const leaders = {};
        for (const stat of statNames) {
            // A stat missing for one player can't be compared fairly.
            if (compared.some(p => p.stats[stat] == null)) continue;
            const best = Math.max(...compared.map(p => p.stats[stat]));
            leaders[stat] = compared.filter(p => p.stats[stat] === best).map(p => p.name);
        }
        return { players: compared, leaders };
    }

    const allNames = players.map(p => p.name).sort((a, b) => a.localeCompare(b));
    return { source, names: allNames, count: players.length, statNames, styles, has, find, search, compare };
}

export const playerStore = createPlayerStore(dataset);
