/**
 * Tactico AI - browser side of the chat.
 * Sends questions to the server and turns the answers into safe HTML.
 */

// GitHub Pages only hosts the page, so it calls the server on Render.
const API_BASE_URL = window.location.hostname.endsWith('github.io')
    ? 'https://tactico-agent.onrender.com'
    : '';

function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

class TacticoAgent {
    /** Resolves to HTML that is safe to insert into the page. */
    async process(query) {
        let response;
        try {
            response = await fetch(`${API_BASE_URL}/api/agent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query })
            });
        } catch (error) {
            console.error('Agent error:', error);
            return "⚠️ Couldn't reach Tactico. Check your connection and try again.";
        }

        const data = await response.json().catch(() => ({}));
        if (!response.ok || typeof data.response !== 'string') {
            return `⚠️ ${escapeHtml(data.error || 'Something went wrong. Please try again.')}`;
        }
        return [
            this.formatResponse(data.response),
            this.formatCardLink(data.compared),
            this.formatNotes(data.notes),
            this.formatSources(data.sources)
        ].join('');
    }

    formatResponse(text) {
        const html = escapeHtml(text)
            .replace(/^\s*[-*] /gm, '• ')
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*([^*\s][^*\n]*?)\*/g, '$1<em>$2</em>')
            .replace(/\n/g, '<br>');
        return `<strong>🤖 AI ANALYSIS</strong><br>${html}`;
    }

    formatCardLink(compared) {
        if (!compared) return '';
        const { names: [a, b], competition } = compared;
        const link = `compare.html?${new URLSearchParams({ a, b, ...(competition && { in: competition }) })}`;
        return `<br><a class="answer-card-link" href="${escapeHtml(link)}">See the comparison card</a>`;
    }

    /** What a ranking leaves out, stated by the server rather than the AI. */
    formatNotes(notes) {
        return (notes ?? []).map(note => `<div class="answer-note">Note: ${escapeHtml(note)}</div>`).join('');
    }

    /** Where the figures came from, stated by the server rather than the AI. */
    formatSources(sources) {
        if (!sources?.length) return '';
        const credits = sources.map(({ name, covers }) => `${name}: ${covers}`).join('. ');
        return `<div class="answer-source">Source: ${escapeHtml(credits)}.</div>`;
    }
}

window.TacticoAgent = TacticoAgent;
window.API_BASE_URL = API_BASE_URL;
