// /api/price must only ask CoinGecko for the chains' native coins Kickback itself
// prices (the Coinbase fallback map), never for ids a caller picks.
// node tools/price-selftest.mjs
import assert from 'node:assert';

const store = new Map();
globalThis.caches = {
  default: {
    match: async key => store.get(key.url)?.clone(),
    put: async (key, res) => { store.set(key.url, res); },
  },
};
const upstream = [];
globalThis.fetch = async url => {
  upstream.push(String(url));
  return new Response(JSON.stringify({ ethereum: { usd: 1 }, binancecoin: { usd: 2 }, dogecoin: { usd: 3 } }),
    { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const { onRequestGet } = await import('../functions/api/price.js');
const call = async ids => {
  store.clear(); upstream.length = 0;
  const ctx = { request: new Request('https://getkickback.fun/api/price?ids=' + ids), data: {}, waitUntil() {} };
  const res = await onRequestGet(ctx);
  return { status: res.status, body: await res.text(), upstream: [...upstream] };
};

// a coin Kickback never prices: refused locally, no provider call spent on it
let r = await call('dogecoin');
assert.equal(r.status, 400, 'non-native id must be refused');
assert.deepEqual(r.upstream, [], 'non-native id must not reach CoinGecko');

// mixed: only the native coin is asked for
r = await call('ethereum,dogecoin');
assert.equal(r.status, 200);
assert.equal(r.upstream.length, 1);
assert.match(r.upstream[0], /ids=ethereum&/, 'only native ids go upstream');

// duplicates collapse to one id (one cache entry, one provider shape)
r = await call('ethereum,ethereum');
assert.equal(r.status, 200);
assert.match(r.upstream[0], /ids=ethereum&/);

// control: the ids the page actually sends still work, sorted as before
r = await call('ethereum,binancecoin');
assert.equal(r.status, 200);
assert.match(r.upstream[0], /ids=binancecoin,ethereum&/);

console.log('price-selftest: ok');
