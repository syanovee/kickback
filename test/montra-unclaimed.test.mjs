// A Montra coin the wallet still holds can have rewards waiting to claim before
// anything was ever pushed or claimed. The route must not drop that coin just
// because pushed + claimed is still zero: the page shows the waiting amount
// from the row's `unclaimed`, which is only read for rows the route keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/montra/[wallet].js';

const W = '0x' + '1'.repeat(40);
const tok = (n, pushed, claimed, balance) => ({
  address: '0x' + n.repeat(40), symbol: 'C' + n, pushed, claimed, pushes: 0, claims: 0, balance,
  quote: { address: '0x' + '0'.repeat(40), symbol: 'HYPE', decimals: 18, usd: 40 },
});

test('held coin with only unclaimed rewards is kept, sold-out zero coin is not', async () => {
  const tokens = [
    tok('a', '100', '0', '5'),   // paid before, still held
    tok('b', '0', '0', '7'),     // never paid yet, still held, rewards waiting
    tok('c', '0', '0', '0'),     // sold out, nothing paid, nothing waiting
  ];
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async u => {
    const url = String(u);
    const body = url.includes('/earned?') ? { tokens, pages: 1, block: 1 }
      : url.endsWith('/api/stats') ? { byQuote: [] }
      : url.includes('/rewards/') ? { earned: url.includes('b'.repeat(40)) ? '500' : '0' }
      : null;
    return { ok: body !== null, status: body === null ? 404 : 200, json: async () => body };
  };
  const res = await onRequestGet({
    params: { wallet: W },
    request: new Request('https://getkickback.fun/api/montra/' + W),
    waitUntil: () => {},
    data: {},
    env: {},
  });
  assert.equal(res.status, 200);
  const { rows } = await res.json();
  const bySym = Object.fromEntries(rows.map(r => [r.sym, r]));
  assert.equal(bySym.Ca?.raw, '100');
  assert.equal(bySym.Cb?.raw, '0', 'unclaimed-only coin row is present');
  assert.equal(bySym.Cb?.unclaimed, '500', 'waiting amount is read and returned');
  assert.equal(bySym.Cc, undefined, 'sold-out coin with nothing waiting stays out');
});
