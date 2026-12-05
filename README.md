# site-faq-assistant

[![test](https://github.com/atlasworkingdev/site-faq-assistant/actions/workflows/test.yml/badge.svg)](https://github.com/atlasworkingdev/site-faq-assistant/actions/workflows/test.yml)
![node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![dependencies](https://img.shields.io/badge/dependencies-0-blue)
[![license](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

A small assistant for a business website. Visitors ask a question, it answers from your FAQ and shows which entries it used. You write the FAQ in a markdown file, add one script tag to your site, and that's it.

![widget on a demo page](docs/widget.png)

Most "AI chatbots" on small sites have two problems: they make things up (a price, a service you don't offer), and anyone can use them to run up your API bill. This one is built around those two problems.

## How it keeps answers honest

- The FAQ is split by heading and searched with BM25, a classic ranking method. No embeddings, no vector database: for a FAQ of a few dozen entries it is instant and free.
- Only the 3 best matching entries are sent to the model, with the instruction to answer from them only and never invent prices, dates or services.
- **If nothing in the FAQ matches, the model is not called at all.** The visitor gets your "please use the contact form" text. Off-topic questions cost nothing.
- The visitor's question is wrapped in tags and stripped of `<` and `>`, so it cannot pose as a FAQ entry or close its own tag.

## How it keeps the bill under control

| Protection | Default | Setting |
| --- | --- | --- |
| Questions per visitor per minute | 10 | `RATE_LIMIT_PER_MINUTE` |
| Tokens per day, all visitors together | 200,000 | `DAILY_TOKEN_BUDGET` |
| Max answer length | 300 tokens | |
| Max question length | 500 characters | |
| Timeout on the model call | 20 s | |
| Sites allowed to call the API | none | `ALLOWED_ORIGINS` |

When the daily budget is spent, the assistant falls back to the contact form text until midnight UTC. The API key stays on the server and is never sent to the browser. Logs only record the question length and whether the model was used, not what visitors typed.

## Run it

```bash
git clone https://github.com/atlasworkingdev/site-faq-assistant.git
cd site-faq-assistant
cp .env.example .env    # then set LLM_API_KEY, FAQ_FILE, ALLOWED_ORIGINS
node --env-file=.env bin/site-faq-assistant.js
```

(`--env-file` needs Node 20.6 or newer. On Node 18, export the variables in your shell.)

Any OpenAI-compatible API works: set `LLM_API_URL` and `LLM_MODEL` for Mistral, Groq, OpenRouter or a local Ollama.

Then add this to your site:

```html
<script src="https://assistant.your-site.com/widget.js" data-title="Questions?" defer></script>
```

Optional attributes: `data-placeholder`, `data-color`. The widget lives in a shadow DOM so your site's CSS can't break it, and it inserts answers as text, never as HTML.

The API can also be called directly:

```bash
curl -s localhost:8787/api/ask -H 'content-type: application/json' -d '{"question":"Do you come to Bron?"}'
# {"answer":"Yes, Bron is in our area...","sources":["Which area do you cover?", ...]}
```

## Writing the FAQ

One `##` heading per question, the answer below it. See `examples/faq.md`. Write the heading the way a customer would ask; it counts double in the search. Put every price, area and hour you want the assistant to give: if it's not in the file, the assistant says it doesn't know.

## Development

```bash
npm test
```

The tests start the server against a fake OpenAI-compatible API and check what is actually sent: that only matching entries go to the model, that nothing is sent for off-topic questions, that the rate limit and budget stop calls, that other origins get a 403, and that a model outage gives the visitor a clean message.

## Limits

- Rate limit and budget are kept in memory, per process. If you run several instances, put a shared limit in front (your proxy or Redis).
- Behind a reverse proxy, set `TRUST_PROXY=1` so the limit uses the visitor's IP and not the proxy's.
- The search matches words, not meaning. "Leak" will not match "flood" unless both appear in the FAQ, so write entries with the words customers use.

## Contact

If you want an assistant like this on your own site, I'm on X: [@rivesandev](https://x.com/rivesandev).

## License

[MIT](LICENSE)
