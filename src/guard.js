// Limits that keep a public AI endpoint from turning into a bill.

// Fixed window per key (usually the visitor IP): `limit` requests per `windowMs`.
export class RateLimiter {
  constructor({ limit = 10, windowMs = 60_000, now = () => Date.now() } = {}) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.hits = new Map();
  }

  check(key) {
    const t = this.now();
    let entry = this.hits.get(key);
    if (!entry || t - entry.start >= this.windowMs) {
      entry = { start: t, count: 0 };
      this.hits.set(key, entry);
    }
    entry.count += 1;
    if (this.hits.size > 10_000) this.sweep(t);
    const retryAfter = Math.ceil((entry.start + this.windowMs - t) / 1000);
    return { allowed: entry.count <= this.limit, retryAfter };
  }

  sweep(t) {
    for (const [key, e] of this.hits) if (t - e.start >= this.windowMs) this.hits.delete(key);
  }
}

// Total tokens allowed per UTC day, across all visitors.
export class DailyBudget {
  constructor({ tokens = 200_000, now = () => Date.now() } = {}) {
    this.max = tokens;
    this.now = now;
    this.day = this.today();
    this.used = 0;
  }

  today() {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  roll() {
    const d = this.today();
    if (d !== this.day) {
      this.day = d;
      this.used = 0;
    }
  }

  canSpend(tokens) {
    this.roll();
    return this.used + tokens <= this.max;
  }

  spend(tokens) {
    this.roll();
    this.used += tokens;
  }
}
