/* --- Data cards: filled from the same data the chat uses --- */
async function loadOverview() {
    const show = (id, text) => { document.getElementById(id).textContent = text; };
    try {
        const response = await fetch(`${window.API_BASE_URL}/api/overview`);
        if (!response.ok) throw new Error(`status ${response.status}`);
        const { source, playerCount, spotlight } = await response.json();

        show('player-count', playerCount.toLocaleString());
        show('data-source', `${source.name}. ${source.note}`);
        if (source.logo) {
            const logo = document.getElementById('source-logo');
            logo.src = source.logo;
            logo.alt = source.name;
            const link = document.getElementById('source-link');
            link.href = source.url;
            link.hidden = false;
        }

        if (spotlight) {
            show('spotlight-name', spotlight.name);
            const facts = [spotlight.team, spotlight.position, spotlight.tournament].filter(Boolean);
            document.getElementById('spotlight-meta').replaceChildren(...facts.map(fact => {
                const pill = document.createElement('span');
                pill.className = 'pill';
                pill.textContent = fact;
                return pill;
            }));
            show('spotlight-xg', spotlight.stats.xg_per_90 ?? '–');
            show('spotlight-xa', spotlight.stats.xa_per_90 ?? '–');
            document.getElementById('spotlight-card').hidden = false;
        }
    } catch (error) {
        console.error('Overview error:', error);
        show('data-source', "Couldn't load the data details.");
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
