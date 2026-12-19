import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/fomo/[wallet].js';

const W = '0x' + '1'.repeat(40);
async function run(upstreamStatus) {
  const puts = [];
  globalThis.caches = { default: { match: async () => null, put: async (k, r) => puts.push(r) } };
  globalThis.fetch = async () => new Response('{"error":"upstream"}', { status: upstreamStatus, headers: { 'Content-Type': 'application/json' } });
  const ctx = { params: { wallet: W }, env: {}, request: new Request('https://getkickback.fun/api/fomo/' + W), waitUntil: p => p };
  const res = await onRequestGet(ctx);
  return { res, puts };
}

test('upstream error is not publicly cacheable for a day', async () => {
  for (const status of [429, 500, 503]) {
    const { res, puts } = await run(status);
    assert.equal(res.status, status);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(puts.length, 0);
  }
});

test('successful lookup keeps its day-long public cache', async () => {
  const { res, puts } = await run(200);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=86400');
  assert.equal(puts.length, 1);
});
