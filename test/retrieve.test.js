import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chunkMarkdown, buildIndex, search, tokenize } from '../src/retrieve.js';

const faq = readFileSync(new URL('../examples/faq.md', import.meta.url), 'utf8');
const index = buildIndex(chunkMarkdown(faq));
const top = (q) => (search(index, q)[0] || {}).title;

test('splits the FAQ by heading and skips the page title', () => {
  const chunks = chunkMarkdown(faq);
  assert.equal(chunks.length, 8);
  assert.equal(chunks[0].title, 'What are your opening hours?');
  assert.match(chunks[0].text, /Monday to Friday/);
});

test('tokenizer drops stopwords, accents and plurals', () => {
  assert.deepEqual(tokenize("What are the prices for heaters?"), ['price', 'heater']);
  assert.deepEqual(tokenize("Quels sont vos délais d'intervention ?"), ['quel', 'sont', 'delai', 'intervention']);
});

test('finds the right entry for differently worded questions', () => {
  assert.equal(top('when are you open on saturday'), 'What are your opening hours?');
  assert.equal(top('do you come to Bron?'), 'Which area do you cover?');
  assert.equal(top('how much for a call-out'), 'How much does a standard call-out cost?');
  assert.equal(top('is there a guarantee on the boiler'), 'Is your work guaranteed?');
  assert.equal(top('can I pay by cheque'), 'How can I pay?');
});

test('vaguer questions still bring the right entry into the 3 sent to the model', () => {
  const titles = search(index, 'I have a leak, water everywhere').map((c) => c.title);
  assert.ok(titles.includes('Do you handle emergencies?'), titles.join(' | '));
  assert.ok(titles.length <= 3);
});

test('returns nothing for questions the FAQ does not cover', () => {
  assert.deepEqual(search(index, 'what is the capital of Peru'), []);
  assert.deepEqual(search(index, 'hello'), []);
});

test('respects the limit and sorts by score', () => {
  const r = search(index, 'price cost euros quote deposit', { limit: 2, minScore: 0 });
  assert.equal(r.length, 2);
  assert.ok(r[0].score >= r[1].score);
});
