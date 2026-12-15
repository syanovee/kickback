// Montra (Elysium) holder rewards for one EVM wallet, from Montra's own public API (no key).
// Every coin that paid this wallet as a holder, with what it got (pushed by keepers + claimed by itself), in the coin's quote asset,
// plus what is still waiting to be claimed on coins it still holds. Cached 5 min per wallet.
import { charge } from '../../_lib/budget.js';
const B = 'https://api.montramarkets.xyz';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJ(u, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'kickback (getkickback.fun)' } });
      if (r.ok) return await r.json();
      if (r.status === 400 || r.status === 404) return null;
    } catch (e) {}
    if (i < tries - 1) await sleep(600 * (i + 1));
  }
  throw new Error('montra unreachable');
}
const json = (o, s = 200, cc = 'no-store') => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': cc } });
export async function onRequestGet(ctx) {
  const { params, request, waitUntil } = ctx;
  const w = String(params.wallet || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(w)) return json({ error: 'not an EVM wallet' }, 400);
  const cache = caches.default, key = new Request(new URL('/api/montra/' + w, request.url));
  const hit = await cache.match(key); if (hit) return hit;
  const over = await charge(ctx, 1); if (over) return over;
  let tokens = [], block = null;
  try {
    for (let p = 1; p <= 5; p++) {
      const j = await getJ(`${B}/api/wallets/${w}/earned?page=${p}&limit=100`);
      if (!j) break;
      tokens = tokens.concat(j.tokens || []); block = j.block ?? block;
      if (!j.pages || p >= j.pages) break;
    }
  } catch (e) { return json({ error: 'Montra is not answering right now' }, 502); }
  const prices = {};
  try { const s = await getJ(B + '/api/stats', 2); for (const q of s?.byQuote || []) if (q.quote && q.usd != null) prices[String(q.quote).toLowerCase()] = { usd: +q.usd, sym: q.symbol }; } catch (e) {}
  const rows = [];
  for (const t of tokens) {
    let raw = 0n; try { raw = BigInt(t.pushed || '0') + BigInt(t.claimed || '0'); } catch (e) {}
    // a coin still held may have rewards waiting before anything was pushed or claimed: keep it for the unclaimed read below
    if (raw <= 0n && String(t.balance || '0') === '0') continue;
    const q = t.quote || {}, qa = String(q.address || '0x0000000000000000000000000000000000000000').toLowerCase();
    const usd = q.usd != null ? +q.usd : (prices[qa]?.usd ?? null);
    rows.push({ token: String(t.address || '').toLowerCase(), sym: t.symbol || null, quote: qa, qsym: q.symbol || prices[qa]?.sym || null, dec: +(q.decimals ?? 18),
      raw: raw.toString(), pushes: +t.pushes || 0, claims: +t.claims || 0, balance: String(t.balance || '0'), usd });
  }
  // still waiting to be claimed, on coins the wallet still holds (live read, at most 15)
  const held = rows.filter(r => r.balance !== '0').slice(0, 15);
  await Promise.all(held.map(async r => { try { const j = await getJ(`${B}/api/tokens/${r.token}/rewards/${w}`, 1); if (j?.earned && j.earned !== '0') r.unclaimed = String(j.earned); } catch (e) {} }));
  const res = json({ wallet: w, block, rows: rows.filter(r => r.raw !== '0' || r.unclaimed) }, 200, 'public, max-age=300');
  waitUntil(cache.put(key, res.clone()));
  return res;
}
