/** Comparison card: one SVG, so the page and the saved image are always the same picture. */
const SVG_NS = 'http://www.w3.org/2000/svg';
const WIDTH = 480;
const MARGIN = 30;
const GAP = 10; // Between the centre line and each bar
const ROW_HEIGHT = 72;
const BAR_LENGTH = WIDTH / 2 - MARGIN - GAP;
const COLOURS = { a: '#22c55e', b: '#60a5fa', track: '#27272a', text: '#ffffff', muted: '#a1a1aa' };
const STAT_LABELS = {
    goals: 'Goals',
    assists: 'Assists',
    goals_per_90: 'Goals per 90',
    assists_per_90: 'Assists per 90',
    xg: 'xG',
    xa: 'xA',
    xg_per_90: 'xG per 90',
    xa_per_90: 'xA per 90',
    dribbles_per_90: 'Dribbles per 90'
};

let allCompetitions = [];
const byId = id => document.getElementById(id);
const COUNTS = ['goals', 'assists'];
const show = (stat, value) => COUNTS.includes(stat) ? String(value) : value.toFixed(2);
const labelFor = stat => STAT_LABELS[stat] ?? stat.replace(/_/g, ' ');

function svg(tag, attributes = {}, text) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
}

function drawCard({ players: [a, b], competition, leaders, sources }, logo) {
    const stats = Object.keys(leaders);
    const headerHeight = competition ? 200 : 225; // Room to name each player's own competition.
    const footerHeight = logo ? 110 : 60;
    const height = headerHeight + stats.length * ROW_HEIGHT + footerHeight;
    const summary = stats
        .map(stat => `${labelFor(stat)}: ${a.name} ${show(stat, a.stats[stat])}, ${b.name} ${show(stat, b.stats[stat])}`)
        .join('. ');
    const card = svg('svg', {
        xmlns: SVG_NS,
        viewBox: `0 0 ${WIDTH} ${height}`,
        width: WIDTH,
        height,
        role: 'img',
        'aria-label': `${a.name} compared with ${b.name}. ${summary}. Source: ${sources.map(s => s.name).join(', ')}.`,
        'font-family': 'Outfit, Arial, sans-serif'
    });
    const text = (value, x, y, size, attributes = {}) => {
        const element = svg('text', { x, y, 'font-size': size, fill: COLOURS.text, ...attributes }, value);
        card.append(element);
        return element;
    };

    card.append(svg('rect', { width: WIDTH, height, rx: 20, fill: '#111111' }));
    text('TACTICO.AI', WIDTH / 2, 40, 15, { fill: COLOURS.a, 'text-anchor': 'middle', 'font-weight': 700, 'letter-spacing': 2 });
    if (competition) text(competition, WIDTH / 2, 64, 15, { fill: COLOURS.muted, 'text-anchor': 'middle' });
    text('vs', WIDTH / 2, 102, 20, { fill: COLOURS.muted, 'text-anchor': 'middle' });

    for (const [player, x, anchor, colour] of [[a, MARGIN, 'start', COLOURS.a], [b, WIDTH - MARGIN, 'end', COLOURS.b]]) {
        // Long names shrink to fit their half of the card.
        const size = Math.min(23, Math.floor(300 / player.name.length));
        text(player.name, x, 102, size, { fill: colour, 'text-anchor': anchor, 'font-weight': 700 });
        const facts = [!competition && player.competition, player.club ?? player.team, player.position, `${player.minutes.toLocaleString('en-GB')} minutes`].filter(Boolean);
        facts.forEach((fact, i) => text(fact, x, 128 + i * 21, 15, { fill: COLOURS.muted, 'text-anchor': anchor }));
    }

    stats.forEach((stat, i) => {
        const top = headerHeight + i * ROW_HEIGHT;
        const biggest = Math.max(a.stats[stat], b.stats[stat], 0);
        text(labelFor(stat), WIDTH / 2, top + 20, 16, { fill: COLOURS.muted, 'text-anchor': 'middle' });

        for (const [player, colour, left] of [[a, COLOURS.a, true], [b, COLOURS.b, false]]) {
            const value = player.stats[stat];
            const leads = leaders[stat].includes(player.name) && leaders[stat].length === 1;
            const length = biggest > 0 ? Math.max(0, value / biggest) * BAR_LENGTH : 0;
            const middle = WIDTH / 2;
            const shown = show(stat, value);
            text(left ? `${shown}${leads ? ' ★' : ''}` : `${leads ? '★ ' : ''}${shown}`, left ? MARGIN : WIDTH - MARGIN, top + 22, 22, {
                'text-anchor': left ? 'start' : 'end',
                'font-weight': leads ? 700 : 400,
                fill: leads ? COLOURS.text : COLOURS.muted
            });
            const y = top + 34;
            card.append(svg('rect', { x: left ? MARGIN : middle + GAP, y, width: BAR_LENGTH, height: 10, rx: 5, fill: COLOURS.track }));
            card.append(svg('rect', { x: left ? middle - GAP - length : middle + GAP, y, width: length, height: 10, rx: 5, fill: colour, opacity: leads || leaders[stat].length > 1 ? 1 : 0.45 }));
        }
    });

    if (logo) {
        // The logo has its own colours, so it sits on white.
        const logoWidth = 130;
        const logoHeight = logoWidth * logo.height / logo.width;
        const top = height - 88;
        card.append(svg('rect', { x: (WIDTH - logoWidth) / 2 - 12, y: top - 8, width: logoWidth + 24, height: logoHeight + 16, rx: 6, fill: '#ffffff' }));
        card.append(svg('image', { href: logo.data, x: (WIDTH - logoWidth) / 2, y: top, width: logoWidth, height: logoHeight }));
    } else {
    }
    const credits = sources.filter(s => !(logo && s.logo)).map(s => s.name);
    if (credits.length) {
        text(`Source: ${credits.join(', ')}`, WIDTH / 2, height - 25, 13, { fill: COLOURS.muted, 'text-anchor': 'middle' });
    }
    return card;
}

/** Reads the source's logo into the page, because a saved image can't load other files. */
async function loadLogo(path) {
    if (!path) return null;
    const blob = await (await fetch(path)).blob();
    const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
    const image = new Image();
    image.src = data;
    await image.decode();
    return { data, width: image.width, height: image.height };
}

function showMessage(message) {
    byId('compare-message').textContent = message;
}

let latest = 0;

const addressFor = (a, b, competition) => new URLSearchParams({ a, b, ...(competition && { in: competition }) });

/** Offers these competitions, keeping the current choice on the list. */
function showCompetitions(names, chosen) {
    const options = [...new Set([...names, chosen].filter(Boolean))].map(name => new Option(name, name));
    byId('competition').replaceChildren(new Option('Latest they share', ''), ...options);
    byId('competition').value = chosen;
}

async function compare(a, b, competition) {
    const request = ++latest;
    byId('compare-result').hidden = true;
    showMessage('Loading…');
    try {
        const response = await fetch(`${window.API_BASE_URL}/api/compare?${addressFor(a, b, competition)}`);
        const data = await response.json();
        if (request !== latest) return;
        if (!response.ok) return showMessage(data.error);
        const logo = await loadLogo(data.sources.find(s => s.logo)?.logo);
        if (request !== latest) return;

        const [first, second] = data.players.map(p => p.name);
        byId('player-a').value = first;
        byId('player-b').value = second;
        showCompetitions(data.shared_competitions, competition);
        document.title = `${first} vs ${second} - Tactico AI`;
        byId('compare-card').replaceChildren(drawCard(data, logo));
        byId('compare-result').hidden = false;
        showMessage(data.note ?? '');
    } catch (error) {
        console.error('Compare error:', error);
        if (request === latest) showMessage("Couldn't load the comparison. Please try again.");
    }
}

function compareFromAddress() {
    const params = new URLSearchParams(location.search);
    const [a, b] = [params.get('a') ?? '', params.get('b') ?? ''];
    byId('player-a').value = a;
    byId('player-b').value = b;
    const competition = params.get('in') ?? '';
    showCompetitions(allCompetitions, competition);
    if (a && b) return compare(a, b, competition);
    latest++;
    byId('compare-result').hidden = true;
    showMessage('Pick two players to see their card.');
}

function submit() {
    const [a, b] = [byId('player-a').value.trim(), byId('player-b').value.trim()];
    const competition = byId('competition').value;
    history.pushState(null, '', `?${addressFor(a, b, competition)}`);
    compare(a, b, competition);
}

byId('compare-form').addEventListener('submit', event => {
    event.preventDefault();
    submit();
});
byId('competition').addEventListener('change', () => {
    if (byId('compare-form').checkValidity()) submit();
});
// New players may not share the old competition.
for (const id of ['player-a', 'player-b']) {
    byId(id).addEventListener('input', () => showCompetitions(allCompetitions, ''));
}
window.addEventListener('popstate', compareFromAddress);

byId('copy-link').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(location.href);
        showMessage('Link copied.');
    } catch {
        showMessage(`Copy this link: ${location.href}`);
    }
});

byId('save-image').addEventListener('click', async () => {
    const card = byId('compare-card').querySelector('svg');
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(card))}`;
    try {
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width * 2;
        canvas.height = image.height * 2;
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const link = document.createElement('a');
        link.download = `${byId('player-a').value} vs ${byId('player-b').value}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    } catch (error) {
        console.error('Save error:', error);
        showMessage("Couldn't save the image. Try a screenshot instead.");
    }
});

fetch(`${window.API_BASE_URL}/api/players`)
    .then(response => response.json())
    .then(({ names, competitions }) => {
        allCompetitions = competitions;
        if (!byId('player-a').value) showCompetitions(competitions, '');
        byId('player-names').append(...names.map(name => new Option(name, name)));
    })
    .catch(error => console.error('Player list error:', error)); // The boxes still work without suggestions.

compareFromAddress();
