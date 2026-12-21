#!/usr/bin/env node
import { createAssistantServer, configFromEnv } from '../src/server.js';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: site-faq-assistant

Starts the FAQ assistant. Settings come from environment variables
(or a .env file loaded by your process manager):

  LLM_API_KEY            required, key for the chat completions API
  FAQ_FILE               markdown FAQ to answer from (default: faq.md)
  ALLOWED_ORIGINS        comma-separated sites allowed to call the API
  LLM_API_URL, LLM_MODEL API and model (default: OpenAI, gpt-4o-mini)
  RATE_LIMIT_PER_MINUTE  questions per visitor per minute (default: 10)
  DAILY_TOKEN_BUDGET     tokens per day before it stops calling the model (default: 200000)
  BUSINESS_NAME          name used in answers
  PORT                   default: 8787

See the README for the details.`);
  process.exit(0);
}

let config;
try {
  config = configFromEnv();
} catch (err) {
  console.error(err.code === 'ENOENT' ? `FAQ file not found: ${err.path}` : err.message);
  console.error('See the README: LLM_API_KEY, FAQ_FILE, ALLOWED_ORIGINS...');
  process.exit(2);
}
const port = Number(process.env.PORT || 8787);
config.log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
createAssistantServer(config).listen(port, () => {
  console.log(`FAQ assistant on http://localhost:${port}  (widget: /widget.js, API: POST /api/ask)`);
  if (!config.allowedOrigins.length) console.log('ALLOWED_ORIGINS is empty: only same-origin and server-to-server calls will work.');
});
