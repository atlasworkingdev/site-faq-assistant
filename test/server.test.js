import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createAssistantServer } from '../src/server.js';

const faq = readFileSync(new URL('../examples/faq.md', import.meta.url), 'utf8');
const KEY = 'test-key-' + 'not-real-123';

// A fake OpenAI-compatible API that records what it receives.
async function fakeModel(handler) {
  const calls = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      calls.push({ auth: req.headers.authorization, body: JSON.parse(body) });
      handler(req, res, calls.length);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`, calls, close: () => server.close() };
}

const reply = (text, tokens = 150) => (req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content: text } }], usage: { total_tokens: tokens } }));
};

async function start(model, extra = {}) {
  const server = createAssistantServer({
    faq,
    llm: { url: model.url, key: KEY, model: 'test-model' },
    allowedOrigins: ['https://plumber.example'],
    options: { business: 'Example Plumbing' },
    ...extra,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ask = (question, headers = {}) =>
    fetch(`${base}/api/ask`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ question }) });
  return { base, ask, close: () => server.close() };
}

test('answers from the matching FAQ entries and sends only those to the model', async () => {
  const model = await fakeModel(reply('Saturday from 9 am to 12 pm.'));
  const app = await start(model);
  try {
    const res = await app.ask('Are you open on Saturday?', { origin: 'https://plumber.example' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://plumber.example');
    const body = await res.json();
    assert.equal(body.answer, 'Saturday from 9 am to 12 pm.');
    assert.equal(body.sources[0], 'What are your opening hours?');

    assert.equal(model.calls.length, 1);
    const sent = model.calls[0];
    assert.equal(sent.auth, `Bearer ${KEY}`);
    assert.equal(sent.body.model, 'test-model');
    assert.ok(sent.body.max_tokens <= 300);
    assert.match(sent.body.messages[0].content, /opening hours/);
    assert.doesNotMatch(sent.body.messages[0].content, /heat pumps/);
    assert.doesNotMatch(JSON.stringify(body), new RegExp(KEY));
  } finally {
    app.close();
    model.close();
  }
});

test('no API call (and no cost) when the FAQ has nothing on the topic', async () => {
  const model = await fakeModel(reply('should not be called'));
  const app = await start(model);
  try {
    const body = await (await app.ask('Who won the football yesterday?')).json();
    assert.match(body.answer, /contact form/);
    assert.deepEqual(body.sources, []);
    assert.equal(model.calls.length, 0);
  } finally {
    app.close();
    model.close();
  }
});

test('rate limit per visitor returns 429 with Retry-After', async () => {
  const model = await fakeModel(reply('ok'));
  const app = await start(model, { rateLimit: 2 });
  try {
    assert.equal((await app.ask('opening hours')).status, 200);
    assert.equal((await app.ask('opening hours')).status, 200);
    const third = await app.ask('opening hours');
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
    assert.equal(model.calls.length, 2);
  } finally {
    app.close();
    model.close();
  }
});

test('stops calling the model once the daily budget is spent', async () => {
  const model = await fakeModel(reply('ok', 1200));
  const app = await start(model, { dailyTokens: 1500 });
  try {
    await app.ask('opening hours');
    const body = await (await app.ask('emergency leak')).json();
    assert.match(body.answer, /contact form/);
    assert.equal(model.calls.length, 1);
  } finally {
    app.close();
    model.close();
  }
});

test('refuses other origins and bad input', async () => {
  const model = await fakeModel(reply('ok'));
  const app = await start(model);
  try {
    assert.equal((await app.ask('opening hours', { origin: 'https://evil.example' })).status, 403);
    assert.equal((await app.ask('x'.repeat(600))).status, 400);
    const notJson = await fetch(`${app.base}/api/ask`, { method: 'POST', body: 'hello' });
    assert.equal(notJson.status, 400);
    assert.equal((await fetch(`${app.base}/api/ask`)).status, 405);
    assert.equal(model.calls.length, 0);
  } finally {
    app.close();
    model.close();
  }
});

test('a model outage gives the visitor a fallback message, not a stack trace', async () => {
  const model = await fakeModel((req, res) => {
    res.writeHead(500);
    res.end('boom');
  });
  const app = await start(model);
  try {
    const res = await app.ask('opening hours');
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.match(body.answer, /contact form/);
    assert.doesNotMatch(JSON.stringify(body), /boom|500/);
  } finally {
    app.close();
    model.close();
  }
});

test('serves the widget and a health check', async () => {
  const model = await fakeModel(reply('ok'));
  const app = await start(model);
  try {
    const widget = await fetch(`${app.base}/widget.js`);
    assert.match(widget.headers.get('content-type'), /javascript/);
    const code = await widget.text();
    assert.match(code, /textContent/);
    assert.doesNotMatch(code, /innerHTML\s*=\s*[^'"]*\b(text|answer|data)\b/);
    assert.deepEqual(await (await fetch(`${app.base}/health`)).json(), { ok: true, entries: 8 });
  } finally {
    app.close();
    model.close();
  }
});
