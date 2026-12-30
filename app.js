import express from 'express';
import cors from 'cors';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { AgentError } from './services/openrouter.js';
import { playerStore } from './services/players.js';

const DOCS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs');
const MAX_QUERY_LENGTH = 500;
const SPOTLIGHT_PLAYER = 'Lamine Yamal';
const DEFAULT_ORIGINS = ['https://ad3pt14-maker.github.io'];

/** Builds the web app. `agent` is null when the AI service isn't configured. */
export function createApp({
    agent,
    allowedOrigins = DEFAULT_ORIGINS,
    perMinute = 10,
    perDay = 500
}) {
    const app = express();
    app.set('trust proxy', 3); // Proxies in front of the app on Render.
    app.use(cors({ origin: allowedOrigins }));
    app.use(express.json({ limit: '10kb' }));
    app.use(express.static(DOCS_DIR));

    app.get('/api/health', (req, res) => {
        res.json({ status: 'ok', services: { openrouter: !!agent } });
    });

    // What the landing page says about the data, so it always matches the chat.
    app.get('/api/overview', (req, res) => {
        res.json({
            sources: playerStore.sourcesFor(),
            playerCount: playerStore.count,
            spotlight: playerStore.find(SPOTLIGHT_PLAYER).player ?? null
        });
    });

    app.get('/api/players', (req, res) => {
        res.json({ names: playerStore.names, competitions: playerStore.competitions });
    });

    app.get('/api/compare', (req, res) => {
        const names = [req.query.a, req.query.b];
        if (!names.every(name => typeof name === 'string' && name.length <= 100)) {
            return res.status(400).json({ error: 'Pick two players to compare.' });
        }
        const competition = typeof req.query.in === 'string' ? req.query.in.slice(0, 100) : '';
        const result = playerStore.compare(names, competition);
        if (result.error) return res.status(404).json(result);
        res.json({ ...result, sources: playerStore.sourcesFor(result.players.map(p => p.competition)) });
    });

    const visitorLimit = rateLimit({
        windowMs: 60_000,
        limit: perMinute,
        // Render sits behind Cloudflare, which sets this header itself to the visitor's address.
        keyGenerator: req => ipKeyGenerator(req.get('cf-connecting-ip') ?? req.ip),
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many questions. Please wait a minute and try again.' }
    });
    // Shared by everyone, so nobody can use up the AI allowance by switching address.
    const dailyLimit = rateLimit({
        windowMs: 24 * 60 * 60_000,
        limit: perDay,
        keyGenerator: () => 'everyone',
        standardHeaders: false,
        legacyHeaders: false,
        message: { error: "Tactico has reached today's question limit. Please come back tomorrow." }
    });

    function validateQuery(req, res, next) {
        const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
        if (!query) return res.status(400).json({ error: 'Please type a question.' });
        if (query.length > MAX_QUERY_LENGTH) {
            return res.status(400).json({ error: `Please keep questions under ${MAX_QUERY_LENGTH} characters.` });
        }
        if (!agent) return res.status(503).json({ error: 'The AI service is not set up yet.' });
        res.locals.query = query;
        next();
    }

    app.post('/api/agent', visitorLimit, validateQuery, dailyLimit, async (req, res) => {
        try {
            const { text, sources, compared, notes } = await agent.chat(res.locals.query);
            res.json({ response: text, sources, compared, notes });
        } catch (error) {
            if (error instanceof AgentError) return res.status(error.status).json({ error: error.message });
            console.error('Agent error:', error);
            res.status(500).json({ error: 'Something went wrong. Please try again.' });
        }
    });

    // Malformed or oversized request bodies.
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        const status = error.status >= 400 && error.status < 500 ? error.status : 500;
        if (status === 500) console.error(error);
        res.status(status).json({ error: status === 500 ? 'Something went wrong.' : 'That request could not be read.' });
    });

    return app;
}
