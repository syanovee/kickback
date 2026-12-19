// The tip log is a database write like every other /api/log kind, so it
// counts against the same per-address log budget (600/hour). It used to be
// exempt: a script could insert tip_log rows at the global api rate
// (60,000/day per address) instead of the log budget.
// node tools/log-selftest.mjs
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/log.js';

let inserts = 0;
let counted = 0;
const DB = {
  exec: async () => {},
  // ratelimit flush: report the running total for the key being flushed
  batch: async stmts => stmts.map(s => ({ results: [{ n: s.sql.includes('INSERT INTO rl') ? counted += s.args[1] : counted }] })),
  prepare: sql => ({
    bind: (...args) => ({
      sql, args,
      first: async () => null,
      run: async () => { if (sql.includes('tip_log')) inserts++; return { meta: { changes: 1 } }; },
    }),
  }),
};

async function tip() {
  const request = new Request('https://getkickback.fun/api/log', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'tip', act: 'copy', src: 'footer', mobile: 0 }),
  });
  return (await onRequestPost({ request, env: { DB } })).status;
}

for (let i = 1; i <= 600; i++) assert.equal(await tip(), 200, `tip ${i} within the log budget`);
assert.equal(await tip(), 429, 'tip 601 in an hour is over the log budget');
assert.equal(inserts, 600, 'the refused tip wrote no row');

console.log('log-selftest: all cases passed');
