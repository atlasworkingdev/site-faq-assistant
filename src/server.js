import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chunkMarkdown, buildIndex } from './retrieve.js';
import { answer, cleanQuestion } from './assistant.js';
import { RateLimiter, DailyBudget } from './guard.js';

const WIDGET = new URL('../public/widget.js', import.meta.url);

// config: { faq (markdown text), llm: { url, key, model }, allowedOrigins: [], rateLimit, dailyTokens,
//           trustProxy, options (business, noAnswer...), fetchImpl, now, log }
export function createAssistantServer(config) {
  const chunks = chunkMarkdown(config.faq);
  if (chunks.length === 0) throw new Error('the FAQ has no "## Question" sections');
  const index = buildIndex(chunks);
  const limiter = new RateLimiter({ limit: config.rateLimit ?? 10, windowMs: 60_000, now: config.now });
  const budget = new DailyBudget({ tokens: config.dailyTokens ?? 200_000, now: config.now });
  const allowed = new Set(config.allowedOrigins || []);
  const widget = readFileSync(WIDGET, 'utf8');
  const log = config.log || (() => {});

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const cors = origin && allowed.has(origin)
      ? { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' }
      : {};
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, entries: chunks.length });
    if (req.method === 'GET' && url.pathname === '/widget.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600' });
      return res.end(widget);
    }
    if (url.pathname !== '/api/ask') return send(res, 404, { error: 'not found' });
    if (origin && !allowed.has(origin)) return send(res, 403, { error: 'origin not allowed' });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'use POST' }, cors);

    const ip = (config.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;
    const rate = limiter.check(ip);
    if (!rate.allowed) return send(res, 429, { error: 'too many questions, try again in a minute' }, { ...cors, 'retry-after': String(rate.retryAfter) });

    let body;
    try {
      body = JSON.parse(await readBody(req, 4096));
    } catch {
      return send(res, 400, { error: 'send JSON: {"question": "..."}' }, cors);
    }
    const q = cleanQuestion(body && body.question);
    if (q.error) return send(res, 400, { error: q.error }, cors);

    try {
      const result = await answer(q.question, { index, llm: config.llm, options: config.options, budget, fetchImpl: config.fetchImpl });
      log({ question: q.question.length, usedModel: result.usedModel, sources: result.sources.length, budgetExceeded: Boolean(result.budgetExceeded) });
      return send(res, 200, { answer: result.answer, sources: result.sources }, cors);
    } catch (err) {
      log({ error: err.message });
      const fallback = (config.options && config.options.noAnswer) || "Sorry, I can't answer right now. Please use the contact form.";
      return send(res, 502, { error: 'assistant unavailable', answer: fallback }, cors);
    }
  });
  return server;
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error('body too large'));
        req.destroy();
      } else parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

export function configFromEnv(env = process.env) {
  const missing = ['LLM_API_KEY'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing environment variable: ${missing.join(', ')}`);
  return {
    faq: readFileSync(env.FAQ_FILE || 'faq.md', 'utf8'),
    llm: {
      url: env.LLM_API_URL || 'https://api.openai.com/v1/chat/completions',
      key: env.LLM_API_KEY,
      model: env.LLM_MODEL || 'gpt-4o-mini',
    },
    allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimit: Number(env.RATE_LIMIT_PER_MINUTE || 10),
    dailyTokens: Number(env.DAILY_TOKEN_BUDGET || 200000),
    trustProxy: env.TRUST_PROXY === '1',
    options: {
      business: env.BUSINESS_NAME || 'our company',
      ...(env.NO_ANSWER_TEXT ? { noAnswer: env.NO_ANSWER_TEXT } : {}),
    },
  };
}
