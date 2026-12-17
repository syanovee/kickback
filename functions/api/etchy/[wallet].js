// Etchy (Bitcoin Runes traded on Solana) holder rewards for one Solana wallet.
// Coins set to pay their holders send WBTC (or their own pair) every hour from Etchy's fee router. The same router also pays
// creators and fee recipients, so we never count the router's transfers on their own: these rows come from our index of
// Etchy's holder rounds (tools/etchy-job.mjs), where each payment is listed with the coin that paid it and its transaction.
// Answer: per coin, the total and hourly buckets [hour, amount, payments, one real transaction]. Cached 5 min per wallet.
import { etyInit } from './ingest.js';
const json = (o, s = 200, cc = 'no-store') => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': cc } });
export async function onRequestGet(ctx) {
  const { params, request, env } = ctx;
  const w = String(params.wallet || '');
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)) return json({ error: 'not a Solana wallet' }, 400);
  if (!env.DB) return json({ error: 'not set up' }, 503);
  const cache = caches.default, key = new Request(new URL('/api/etchy/' + w, request.url));
  const hit = await cache.match(key); if (hit) return hit;
  try {
    await etyInit(env.DB);
    const rows = (await env.DB.prepare('SELECT mint, sig, units, t FROM ety_pay WHERE owner = ?1 ORDER BY t LIMIT 50000').bind(w).all()).results || [];
    const by = new Map();
    for (const r of rows) {
      let c = by.get(r.mint); if (!c) by.set(r.mint, c = { mint: r.mint, units: 0n, n: 0, first: r.t, last: r.t, hours: new Map() });
      c.units += BigInt(r.units); c.n++; c.last = Math.max(c.last, r.t); c.first = Math.min(c.first, r.t);
      const h = r.t - (r.t % 3600), b = c.hours.get(h) || [h, 0n, 0, r.sig]; b[1] += BigInt(r.units); b[2]++; b[3] = r.sig; c.hours.set(h, b);
    }
    const mints = [...by.keys()], meta = {};
    for (let i = 0; i < mints.length; i += 50) {
      const part = mints.slice(i, i + 50);
      const res = (await env.DB.prepare(`SELECT mint, sym, name, img, quote, qdec FROM ety_coin WHERE mint IN (${part.map((_, k) => '?' + (k + 1)).join(',')})`).bind(...part).all()).results || [];
      for (const m of res) meta[m.mint] = m;
    }
    const coins = [...by.values()].filter(c => meta[c.mint]?.quote && Number.isInteger(meta[c.mint]?.qdec)).map(c => ({
      mint: c.mint, sym: meta[c.mint].sym, name: meta[c.mint].name, img: meta[c.mint].img, quote: meta[c.mint].quote, qdec: meta[c.mint].qdec,
      units: String(c.units), n: c.n, first: c.first, last: c.last, hours: [...c.hours.values()].map(b => [b[0], String(b[1]), b[2], b[3]]),
    }));
    const run = await env.DB.prepare('SELECT MAX(updated) AS u FROM ety_coin').first().catch(() => null);
    // which Etchy coins it holds right now (for "still holding" on the hold receipt); Etchy's own API, best effort, 2.5 s at most
    let held = null;
    if (coins.length) try {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 2500);
      const r = await fetch('https://api.etchy.fun/api/portfolio?wallet=' + w, { signal: ac.signal, headers: { accept: 'application/json', 'user-agent': 'kickback (getkickback.fun)' } }); clearTimeout(tm);
      const j = r.ok ? await r.json() : null; if (j && Array.isArray(j.holdings)) held = j.holdings.map(h => h?.coin?.mint || h?.mint).filter(Boolean);
    } catch (e) {}
    const out = json({ wallet: w, coins, held, indexedAt: run?.u || null }, 200, 'public, max-age=300');
    ctx.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) { return json({ error: 'Etchy rewards are not available right now' }, 502); }
}
