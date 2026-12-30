/**
 * Rebuilds data/players.json from StatsBomb's open data: `npm run import-data`.
 *
 * Licence: non-commercial use only, credited with the StatsBomb logo. Only our own
 * per-player totals are saved here; the match files themselves are never stored.
 * https://github.com/statsbomb/open-data/blob/master/LICENSE.pdf
 */
import { writeFileSync } from 'fs';
import { pathToFileURL } from 'url';

const BASE_URL = 'https://raw.githubusercontent.com/statsbomb/open-data/master/data';
const DOWNLOADS_AT_ONCE = 8;
const MIN_MINUTES_FOR_RATES = 90;
const SHOOTOUT = 5;

const TOURNAMENTS = [
    { competition: 55, season: 282, name: 'Euro 2024' },
    { competition: 223, season: 282, name: 'Copa América 2024' }
];
// Better-known spellings of StatsBomb's names.
const DISPLAY_NAMES = {
    Kvara: 'Khvicha Kvaratskhelia',
    'Daniel Olmo': 'Dani Olmo',
    'Alexis MacAllister': 'Alexis Mac Allister'
};
// Short names people type that aren't in StatsBomb's player names.
const EXTRA_ALIASES = {
    'Kevin De Bruyne': ['KDB'],
    'Vinícius Júnior': ['Vini', 'Vini Jr', 'Vinicius Jr'],
    'Khvicha Kvaratskhelia': ['Kvara']
};
const POSITIONS = [
    [/Forward|Striker/, 'Striker'],
    [/Goalkeeper/, 'Goalkeeper'],
    [/Center Back/, 'Centre Back'],
    [/Attacking Midfield/, 'Attacking Midfielder'],
    [/Defensive Midfield/, 'Defensive Midfielder'],
    [/Center Midfield/, 'Central Midfielder']
];

export function simplePosition(position) {
    const known = POSITIONS.find(([pattern]) => pattern.test(position));
    if (known) return known[1];
    return position.replace(/Wing$/, 'Winger').replace(/Midfield$/, 'Midfielder'); // "Left Wing", "Right Back"…
}

/** Match minute without stoppage time, so a full match is always 90 or 120 minutes. */
export function matchMinute(clock, period) {
    const periodEnd = { 1: 45, 2: 90, 3: 105, 4: 120 }[period];
    const [minutes, seconds] = clock.split(':').map(Number);
    return Math.min(minutes + seconds / 60, periodEnd);
}

/**
 * Minutes played by each player who appeared, as a map of player id to minutes.
 * Uses the match events because the line-up file's position spells sometimes overlap.
 */
export function minutesPlayed(events) {
    const fullTime = events.some(e => e.period === 3) ? 120 : 90;
    const spells = new Map();
    const start = (id, minute) => spells.set(id, [minute, fullTime]);
    const end = (id, minute) => { if (spells.has(id)) spells.get(id)[1] = minute; };

    for (const event of events) {
        if (event.period === SHOOTOUT) continue;
        if (event.type.name === 'Starting XI') {
            for (const { player } of event.tactics.lineup) start(player.id, 0);
            continue;
        }
        const minute = matchMinute(`${event.minute}:${event.second}`, event.period);
        if (event.type.name === 'Substitution') {
            end(event.player.id, minute);
            start(event.substitution.replacement.id, minute);
        }
        const card = event.foul_committed?.card ?? event.bad_behaviour?.card;
        if (card && ['Red Card', 'Second Yellow'].includes(card.name)) end(event.player.id, minute);
    }
    return new Map([...spells].map(([id, [from, to]]) => [id, to - from]));
}

/** Adds one match to `totals`, a map of player id to running totals. */
export function addMatch(totals, lineups, events, tournament) {
    const played = minutesPlayed(events);
    const statsOf = id => totals.get(id)?.stats;

    for (const { team_name: team, lineup } of lineups) {
        for (const player of lineup) {
            if (!played.has(player.player_id)) continue;

            if (!totals.has(player.player_id)) {
                const name = player.player_nickname || player.player_name;
                totals.set(player.player_id, {
                    name: DISPLAY_NAMES[name] ?? name,
                    fullName: player.player_name,
                    team,
                    tournament,
                    matches: 0,
                    minutes: 0,
                    timeByPosition: {},
                    stats: { goals: 0, assists: 0, xg: 0, xa: 0, dribbles: 0 }
                });
            }
            const total = totals.get(player.player_id);
            total.matches++;
            total.minutes += played.get(player.player_id);

            // Only used to pick the usual position, so rough spell lengths are fine.
            for (const { position, from, to, from_period, to_period } of player.positions) {
                if (from_period >= SHOOTOUT) continue;
                const until = to && to_period < SHOOTOUT ? matchMinute(to, to_period) : 120;
                const name = simplePosition(position);
                total.timeByPosition[name] = (total.timeByPosition[name] ?? 0) + until - matchMinute(from, from_period);
            }
        }
    }

    const passers = new Map(events.filter(e => e.pass).map(e => [e.id, e.player.id]));
    for (const event of events) {
        if (event.period === SHOOTOUT) continue;
        if (event.shot) {
            const shooter = statsOf(event.player.id);
            shooter.xg += event.shot.statsbomb_xg;
            if (event.shot.outcome.name === 'Goal') shooter.goals++;
            const creator = statsOf(passers.get(event.shot.key_pass_id));
            if (creator) creator.xa += event.shot.statsbomb_xg;
        }
        if (event.pass?.goal_assist) statsOf(event.player.id).assists++;
        if (event.dribble?.outcome.name === 'Complete') statsOf(event.player.id).dribbles++;
    }
}

const round = value => Math.round(value * 100) / 100;

export function toPlayers(totals) {
    const nameCounts = {};
    for (const { name } of totals.values()) nameCounts[name] = (nameCounts[name] ?? 0) + 1;

    return [...totals.values()].map(t => {
        // Rates from a few minutes on the pitch mean nothing, so they are left out.
        const per90 = value => (t.minutes >= MIN_MINUTES_FOR_RATES ? round(value / t.minutes * 90) : null);
        const { goals, assists, xg, xa, dribbles } = t.stats;
        return {
            name: nameCounts[t.name] > 1 ? `${t.name} (${t.team})` : t.name,
            aliases: [...new Set([t.name, t.fullName, ...(EXTRA_ALIASES[t.name] ?? [])])],
            team: t.team,
            tournament: t.tournament,
            position: Object.entries(t.timeByPosition).sort((a, b) => b[1] - a[1])[0][0],
            matches: t.matches,
            minutes: Math.round(t.minutes),
            stats: {
                goals,
                assists,
                xg: round(xg),
                xa: round(xa),
                xg_per_90: per90(xg),
                xa_per_90: per90(xa),
                dribbles_per_90: per90(dribbles)
            }
        };
    }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

async function download(path) {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(`${BASE_URL}/${path}.json`, { signal: AbortSignal.timeout(60_000) });
            if (!res.ok) throw new Error(`status ${res.status}`);
            return await res.json();
        } catch (error) {
            if (attempt === 3) throw new Error(`Could not download ${path}: ${error.message}`);
        }
    }
}

async function main() {
    const totals = new Map();
    for (const { competition, season, name } of TOURNAMENTS) {
        const queue = (await download(`matches/${competition}/${season}`)).map(m => m.match_id);
        console.log(`${name}: ${queue.length} matches`);
        await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, async () => {
            while (queue.length) {
                const id = queue.pop();
                const [lineups, events] = await Promise.all([download(`lineups/${id}`), download(`events/${id}`)]);
                addMatch(totals, lineups, events, name);
            }
        }));
    }
    const players = toPlayers(totals);
    const source = {
        name: 'StatsBomb',
        note: `${TOURNAMENTS.map(t => t.name).join(' and ')} only.`,
        url: 'https://github.com/statsbomb/open-data',
        logo: 'statsbomb-logo.png'
    };
    // One player per line keeps the file small and its changes readable.
    const lines = players.map(p => `    ${JSON.stringify(p)}`).join(',\n');
    writeFileSync(
        new URL('../data/players.json', import.meta.url),
        `{\n  "source": ${JSON.stringify(source)},\n  "players": [\n${lines}\n  ]\n}\n`
    );
    console.log(`Saved ${players.length} players.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
