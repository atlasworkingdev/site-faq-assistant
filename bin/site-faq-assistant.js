#!/usr/bin/env node
import { createAssistantServer, configFromEnv } from '../src/server.js';

let config;
try {
  config = configFromEnv();
} catch (err) {
  console.error(err.message);
  console.error('See the README: LLM_API_KEY, FAQ_FILE, ALLOWED_ORIGINS...');
  process.exit(2);
}
const port = Number(process.env.PORT || 8787);
config.log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
createAssistantServer(config).listen(port, () => {
  console.log(`FAQ assistant on http://localhost:${port}  (widget: /widget.js, API: POST /api/ask)`);
  if (!config.allowedOrigins.length) console.log('ALLOWED_ORIGINS is empty: only same-origin and server-to-server calls will work.');
});
