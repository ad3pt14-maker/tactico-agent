/** Tactico in the terminal: `node index.js "compare Yamal and Saka"`, or no question for a chat. */
import 'dotenv/config';
import readline from 'readline/promises';
import { createAgent, AgentError } from './services/openrouter.js';

const agent = createAgent({ apiKey: process.env.OPENROUTER_API_KEY });

async function answer(question) {
    try {
        const { text, sources, notes } = await agent.chat(question);
        console.log(`\n${text}`);
        for (const note of notes) console.log(`\nNote: ${note}`);
        if (sources.length) console.log(`\nSource: ${sources.map(s => `${s.name}: ${s.covers}`).join('. ')}`);
        console.log();
    } catch (error) {
        if (!(error instanceof AgentError)) throw error;
        console.error(`\n${error.message}\n`);
        process.exitCode = 1;
    }
}

const question = process.argv.slice(2).join(' ').trim();
if (question) {
    await answer(question);
} else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log("Ask Tactico about players. Type 'exit' to quit.\n");
    rl.setPrompt('you> ');
    rl.prompt();
    for await (const line of rl) {
        const text = line.trim();
        if (text.toLowerCase() === 'exit') break;
        if (text) await answer(text);
        rl.prompt();
    }
    rl.close();
}
