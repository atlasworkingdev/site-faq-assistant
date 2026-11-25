// Finds the parts of a FAQ that answer a question, with BM25 scoring.
// No embeddings and no vector database: for a FAQ of a few dozen entries this is
// fast, free, and easy to debug.

const STOPWORDS = new Set(`
a an and are as at be by can do does for from how i if in is it me my of on or our so that the this to we what when where which who why will with you your
au aux avec ce ces comment dans de des du elle en est et il je la le les leur mais me mes mon ne nos notre nous on ou où par pas pour qu que quel quelle qui sa se ses son sur ta te tes ton tu un une vos votre vous y est-ce
`.trim().split(/\s+/));

export function tokenize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
}

// Very light stemming, enough to match "prices" with "price" or "livraisons" with "livraison".
function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && /[^s]s$/.test(word)) return word.slice(0, -1);
  if (word.length > 4 && word.endsWith('x')) return word.slice(0, -1);
  return word;
}

// Splits a markdown FAQ into one chunk per heading (## or ###).
export function chunkMarkdown(markdown) {
  const chunks = [];
  let current = null;
  for (const line of String(markdown).replace(/\r\n/g, '\n').split('\n')) {
    const h = line.match(/^#{2,3}\s+(.+?)\s*#*\s*$/);
    if (h) {
      if (current) chunks.push(current);
      current = { title: h[1].trim(), text: '' };
    } else if (current) {
      current.text += `${line}\n`;
    }
  }
  if (current) chunks.push(current);
  return chunks
    .map((c, i) => ({ id: i + 1, title: c.title, text: c.text.trim() }))
    .filter((c) => c.text.length > 0);
}

export function buildIndex(chunks) {
  const docs = chunks.map((c) => {
    // The title counts twice: it is usually the question itself.
    const tokens = [...tokenize(c.title), ...tokenize(c.title), ...tokenize(c.text)];
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { chunk: c, tf, length: tokens.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avgLength = docs.reduce((s, d) => s + d.length, 0) / (docs.length || 1);
  return { docs, df, avgLength };
}

export function search(index, query, { limit = 3, minScore = 1.2 } = {}) {
  const k1 = 1.2;
  const b = 0.75;
  const n = index.docs.length;
  const terms = [...new Set(tokenize(query))];
  const scored = index.docs.map((d) => {
    let score = 0;
    for (const t of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const idf = Math.log(1 + (n - index.df.get(t) + 0.5) / (index.df.get(t) + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / index.avgLength));
    }
    return { ...d.chunk, score: Math.round(score * 1000) / 1000 };
  });
  return scored
    .filter((c) => c.score >= minScore)
    .sort((a, c) => c.score - a.score || a.id - c.id)
    .slice(0, limit);
}
