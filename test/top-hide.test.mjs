// Regression: /api/top must keep wall / hidden EVM wallets off the homepage
// deck even when the scan log kept the wallet in checksummed (mixed) case
// while cards/top_hide store it lower-cased (or vice versa).
import assert from 'node:assert';
import { onRequestGet } from '../functions/api/top.js';

const CHECKSUMMED = '0xAbC00000000000000000000000000000000000dE';
const LOWER = CHECKSUMMED.toLowerCase();

function fakeDb({ scanWallets, wallWallets = [], hideWallets = [] }) {
  return {
    async exec() {},
    async batch() { return []; },
    prepare(sql) {
      const stmt = {
        bind() { return stmt; },
        async all() {
          if (sql.includes('FROM scan_log') && sql.includes('ORDER BY t DESC')) {
            return { results: [{ ts: 1, wallets: scanWallets, handle: '', t: 5000, coins: '[{"s":"SOL","u":5000,"i":"x"}]', plats: '{}', payouts: 3, flags: '' }] };
          }
          if (sql.includes('FROM wall')) return { results: wallWallets.map(w => ({ w, author: '' })) };
          if (sql.includes('FROM top_hide')) return { results: hideWallets.map(wallet => ({ wallet })) };
          return { results: [] };
        },
        async first() { return null; },
      };
      return stmt;
    },
  };
}

async function items(db) {
  const res = await onRequestGet({ env: { DB: db } });
  return (await res.json()).items;
}

// wallet already on the wall (stored lower-cased on the card), scan logged checksummed
assert.deepStrictEqual(await items(fakeDb({ scanWallets: CHECKSUMMED, wallWallets: [LOWER] })), [],
  'wall EVM wallet must not reappear on the deck in checksummed form');

// owner hid the wallet in checksummed form, scan logged lower-cased
assert.deepStrictEqual(await items(fakeDb({ scanWallets: LOWER, hideWallets: [CHECKSUMMED] })), [],
  'hidden EVM wallet must stay hidden whatever case was typed');

// a different EVM wallet still shows
const shown = await items(fakeDb({ scanWallets: CHECKSUMMED, wallWallets: ['0x1111111111111111111111111111111111111111'] }));
assert.strictEqual(shown.length, 1, 'unrelated wallet still shows');

console.log('top-hide: ok');
