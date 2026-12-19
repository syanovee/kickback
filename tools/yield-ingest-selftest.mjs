// Hourly payout totals are raw token units kept as decimal text (y_hour.raw):
// the ingest accepts up to 30 digits and yView reads them back with BigInt,
// so an 'add' must stay exact past SQLite's 64-bit INTEGER. At 18 decimals
// that ceiling is only ~9.22 tokens paid in one hour.
// Run: node tools/yield-ingest-selftest.mjs
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost } from '../functions/api/yield/ingest.js';

// the smallest D1-shaped wrapper over a real SQLite database
const sqlite = new DatabaseSync(':memory:');
const DB = {
  prepare(sql) {
    // D1 prepares lazily (yInit creates the tables in the same batch), so do the same
    const bound = { args: [], bind(...args) { bound.args = args; return bound; },
      async run() { sqlite.prepare(sql).run(...bound.args); return { success: true }; },
      async all() { return { results: sqlite.prepare(sql).all(...bound.args) }; },
      async first() { return sqlite.prepare(sql).get(...bound.args) ?? null; } };
    return bound;
  },
  async batch(stmts) { for (const s of stmts) await s.run(); },
  async exec(sql) { sqlite.exec(sql); },
};
const env = { DB, YIELD_KEY: 'test-key' };
const post = hours => onRequestPost({
  request: new Request('https://getkickback.fun/api/yield/ingest', {
    method: 'POST',
    headers: { authorization: 'Bearer test-key', 'content-type': 'application/json' },
    body: JSON.stringify({ hours }),
  }),
  env,
});
const rawOf = (mint, h) => sqlite.prepare('SELECT raw FROM y_hour WHERE mint = ? AND h = ?').get(mint, h)?.raw;

let failed = 0;
const check = (name, got, want) => {
  if (got !== want) { console.error(`FAIL ${name}: got ${got}, want ${want}`); failed++; }
  else console.log(`ok ${name}: ${got}`);
};

// a stored hour past int64, topped up by the next run's difference
await post([['MintA', 100, '10000000000000000000', 'set']]);
await post([['MintA', 100, '5', 'add']]);
check('add past int64', rawOf('MintA', 100), '10000000000000000005');

// adds with no stored row yet, and two adds for one hour in a single post
await post([['MintB', 100, '999999999999999999999999999999', 'add'], ['MintB', 100, '1', 'add']]);
check('add creates and accumulates', rawOf('MintB', 100), '1000000000000000000000000000000');

// ordinary sizes and set-overwrite keep working
await post([['MintC', 100, '40', 'add']]);
await post([['MintC', 100, '2', 'add']]);
check('small add', rawOf('MintC', 100), '42');
await post([['MintC', 100, '7', 'set'], ['MintC', 100, '1', 'add']]);
check('set then add in one post', rawOf('MintC', 100), '8');

if (failed) process.exit(1);
console.log('PASS: yield ingest hour adds stay exact past int64');
