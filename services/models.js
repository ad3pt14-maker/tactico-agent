/**
 * Chooses which free OpenRouter models to use.
 *
 * Free models are retired often, so the preferred list is checked against
 * OpenRouter's public model list instead of being trusted as written.
 */
const MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CACHE_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const MAX_MODELS = 5;

export const PREFERRED_MODELS = [
    'google/gemma-4-31b-it:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3.5-lightning:free',
    'google/gemma-4-26b-a4b-it:free'
];

// OpenRouter's own router across whatever is free right now.
export const LAST_RESORT_MODEL = 'openrouter/free';

/** Order: preferred models that still exist, then other free ones that can call tools. */
export function pickModels(available, preferred = PREFERRED_MODELS) {
    const usable = available
        .filter(m => m.id.endsWith(':free') && m.supported_parameters?.includes('tools'))
        .map(m => m.id);
    const kept = preferred.filter(id => usable.includes(id));
    const others = usable.filter(id => !kept.includes(id));
    return [...kept, ...others].slice(0, MAX_MODELS - 1).concat(LAST_RESORT_MODEL);
}

export function createModelSource({ fetchImpl = fetch, preferred = PREFERRED_MODELS, now = Date.now } = {}) {
    let cached = null;
    let expires = 0;

    return async function getModels() {
        if (cached && now() < expires) return cached;
        try {
            const res = await fetchImpl(MODELS_URL, { signal: AbortSignal.timeout(5000) });
            if (!res.ok) throw new Error(`status ${res.status}`);
            cached = pickModels((await res.json()).data, preferred);
            expires = now() + CACHE_MS;
        } catch (error) {
            console.warn(`Could not refresh the model list (${error.message}).`);
            cached = cached ?? [...preferred, LAST_RESORT_MODEL];
            expires = now() + RETRY_MS;
        }
        return cached;
    };
}
