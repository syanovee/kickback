// Regression: eth_getCode at 'latest' must not be cached for a day.
// An EOA can gain or revoke an EIP-7702 delegation (code 0xef0100...) at any
// time, and isFomoEvm / the sender contract check read exactly that code at
// 'latest'. A day-old cached '0x' hides a new delegation (and a cached
// delegation outlives a revoke). Code at an explicit block is immutable, so
// that shape may still be cached.
import assert from 'node:assert';
import { onRequestPost } from '../functions/api/alchemy/[net].js';

const store = new Map();
globalThis.caches = {
  default: {
    async match(req) { const t = store.get(req.url); return t === undefined ? undefined : new Response(t); },
    async put(req, res) { store.set(req.url, await res.text()); },
  },
};

let code = '0x', fetches = 0;
globalThis.fetch = async () => {
  fetches++;
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: code }), { status: 200 });
};

const ADDR = '0x00000000000000000000000000000000000000aa';
async function getCode(blockTag) {
  const waits = [];
  const ctx = {
    request: new Request('https://getkickback.fun/api/alchemy/base-mainnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [ADDR, blockTag] }),
    }),
    env: { ALCHEMY_KEY: 'test' },
    params: { net: 'base-mainnet' },
    data: {},
    waitUntil: p => waits.push(p),
  };
  const res = await onRequestPost(ctx);
  await Promise.all(waits);
  return (await res.json()).result;
}

// 'latest': the wallet delegates between the two reads, the second read must see it
assert.strictEqual(await getCode('latest'), '0x');
code = '0xef0100e6cae83bde06e4c305530e199d7217f42808555b';
assert.strictEqual(await getCode('latest'), code,
  "eth_getCode 'latest' served a stale cached result after an EIP-7702 delegation");
assert.strictEqual(fetches, 2, "eth_getCode 'latest' should go upstream every time");

// explicit block: immutable, still cached
code = '0x6000';
assert.strictEqual(await getCode('0x123'), '0x6000');
code = '0x6001';
assert.strictEqual(await getCode('0x123'), '0x6000',
  'eth_getCode at an explicit block should stay cached');
assert.strictEqual(fetches, 3);

console.log('ok - eth_getCode latest is not cached, explicit block is');
