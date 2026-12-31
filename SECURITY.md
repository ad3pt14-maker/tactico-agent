# Security

What matters here, what protects it and what is accepted. Update it when a change moves one of these lines.

## What to protect

1. **The OpenRouter key.** It is on the server only, in `.env` or Render's settings.
2. **The daily AI allowance.** Anyone can ask questions, so someone could use it up.
3. **Visitors' browsers.** The pages show text written by an AI and names from web addresses.

There are no accounts, no database and no stored questions. Questions do go to OpenRouter and the model it picks.

## What protects it

| Risk | Protection |
| --- | --- |
| Using up the allowance | 10 questions a minute per visitor and 500 a day in total (`app.js`) |
| Faking an address to dodge the limit | The visitor's address comes from Cloudflare's header, with `trust proxy` set for Render. The daily limit doesn't depend on it |
| Scripts in answers or names | `escapeHtml` in `docs/agent-web.js`, and `textContent` everywhere else |
| Huge or broken requests | 10 KB body, 500-character question, 100-character names |
| Tricking the AI with a clever question | Its tools only read public player data, take checked input and return errors instead of crashing |
| Leaking details in errors | Visitors see only `AgentError` messages. The rest goes to the log |
| Other sites using the server from a browser | CORS allows only the project's GitHub Pages address |

## Accepted

- The AI can still write something odd or wrong. It can't do anything beyond answering.
- CORS doesn't stop scripts outside a browser. The limits do.
- The limits are kept in memory, so a restart resets them.
- If the server were reached without Cloudflare, a caller could set the address header. The daily limit still holds.

## When you change something

- A new route that writes, costs money or calls another service needs a limit and an input check.
- Never build a file path from a request.
- Use `innerHTML` only with text that went through `escapeHtml`.
- A new tool for the AI must be read-only, or needs Yaro's approval first.

Found a problem? Tell Yaro privately. Don't open a public issue.
