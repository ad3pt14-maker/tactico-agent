// Simulate live data updates to show "performance insight" capabilities

const totalMatchesElement = document.getElementById('total-matches');
const currentMatchElement = document.getElementById('current-match');

let totalMatches = 12450;
const potentialMatches = [
    "Man City vs Liverpool (2024-02-04)",
    "Real Madrid vs Barcelona (2023-10-28)",
    "Bayern vs Dortmund (2023-11-04)",
    "Inter vs Milan (2023-09-16)",
    "Chelsea vs Arsenal (2023-10-21)",
    "PSG vs Marseille (2023-09-24)"
];

function simulateEngine() {
    // 1. Simulate finding a new match
    const randomMatch = potentialMatches[Math.floor(Math.random() * potentialMatches.length)];
    currentMatchElement.innerText = `Analyzing: ${randomMatch}...`;

    // 2. Simulate processing completion after a short delay
    setTimeout(() => {
        totalMatches++;
        totalMatchesElement.innerText = totalMatches.toLocaleString();

        // Flash effect
        totalMatchesElement.style.color = '#fff';
        setTimeout(() => totalMatchesElement.style.color = '', 300);

    }, 1500); // Process finishes 1.5s after starting
}

// Run every 4 seconds
setInterval(simulateEngine, 4000);

console.log("Tactico AI Engine: Enhanced Mode Online");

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
