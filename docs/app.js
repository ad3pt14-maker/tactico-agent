/* --- Data cards: filled from the same data the chat uses --- */
function creditFor({ name, url, logo, covers }) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = url;
    if (logo) {
        const image = document.createElement('img');
        image.src = logo;
        image.alt = name;
        link.className = 'source-link';
        link.append(image);
    } else {
        link.textContent = name;
    }
    item.append(link, ` ${covers}`);
    return item;
}

async function loadOverview() {
    const show = (id, text) => { document.getElementById(id).textContent = text; };
    try {
        const response = await fetch(`${window.API_BASE_URL}/api/overview`);
        if (!response.ok) throw new Error(`status ${response.status}`);
        const { sources, playerCount, spotlight } = await response.json();

        show('player-count', playerCount.toLocaleString());
        document.getElementById('data-sources').replaceChildren(...sources.map(creditFor));

        if (spotlight) {
            show('spotlight-name', spotlight.name);
            const facts = [spotlight.club ?? spotlight.team, spotlight.position, spotlight.competition].filter(Boolean);
            document.getElementById('spotlight-meta').replaceChildren(...facts.map(fact => {
                const pill = document.createElement('span');
                pill.className = 'pill';
                pill.textContent = fact;
                return pill;
            }));
            show('spotlight-goals', spotlight.stats.goals);
            show('spotlight-assists', spotlight.stats.assists);
            document.getElementById('spotlight-card').hidden = false;
        }
    } catch (error) {
        console.error('Overview error:', error);
        show('data-sources', "Couldn't load the data details.");
    }
}
loadOverview();

/* --- Chat Demo Logic --- */
const inputField = document.getElementById('agent-input');
const outputDiv = document.getElementById('chat-output');
const sendBtn = document.getElementById('send-btn');

const agent = new TacticoAgent();
let waiting = false;

async function handleSend() {
    const query = inputField.value.trim();
    if (!query || waiting) return;

    waiting = true;
    sendBtn.disabled = true;
    inputField.value = '';
    addMessage(query, 'user');
    const reply = addMessage('Thinking…', 'agent');

    reply.innerHTML = await agent.process(query); // process() returns escaped HTML
    outputDiv.scrollTop = outputDiv.scrollHeight;
    waiting = false;
    sendBtn.disabled = false;
}

// Quick prompt handler (called from the HTML onclick)
function sendQuick(text) {
    if (waiting) return;
    inputField.value = text;
    handleSend();
}

inputField.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSend(); });
sendBtn.addEventListener('click', handleSend);

/** Adds a plain-text message and returns its bubble. */
function addMessage(text, type) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message', type);

    const bubble = document.createElement('div');
    bubble.classList.add('bubble');
    bubble.textContent = text;

    msgDiv.appendChild(bubble);
    outputDiv.appendChild(msgDiv);
    outputDiv.scrollTop = outputDiv.scrollHeight;
    return bubble;
}
