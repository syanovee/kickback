// Kickback's index of Etchy holder payouts on Solana (Etchy = Bitcoin Runes traded on Solana, etchy.fun).
// Etchy coins set "To holders" pay their top 100 Solana holders every hour, and $ETCHY pays its holders every 4 hours, from Etchy's
// own wallets. Those wallets also pay creators and fee recipients, so a transfer alone doesn't say it was a holder reward.
// Etchy's public API lists every holder round with who got what and the transaction that paid it: this job copies the paid
// Solana rounds into our database (POST /api/etchy/ingest, one round per POST), and the site reads them per wallet.
// Runs from where it stopped: each coin remembers its last stored round. No keys besides YIELD_KEY, Etchy's API is open.
//   node tools/etchy-job.mjs           (SITE, YIELD_KEY from the environment; tools/etchy-local.sh sets them on the Mac)
//   ONLY=<mint,mint> node tools/etchy-job.mjs    only these coins, for testing
const SITE = process.env.SITE || 'https://kickback-test.pages.dev', KEY = process.env.YIELD_KEY;
const E = 'https://api.etchy.fun/api', WBTC = '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', ETCHY = 'GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH';
const MAX_MIN = +(process.env.MAX_MIN || 25), ONLY = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const T0 = Date.now(), timeUp = () => Date.now() - T0 > MAX_MIN * 60e3;
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!KEY) { console.error('YIELD_KEY is not set'); process.exit(1); }

// Etchy allows 600 reads a minute per address: stay near 5 a second
let last = 0, calls = 0;
async function get(path) {
  for (let i = 0; i < 6; i++) {
    const wait = last + 200 - Date.now(); if (wait > 0) await sleep(wait); last = Date.now(); calls++;
    try {
      const r = await fetch(E + path, { headers: { accept: 'application/json', 'user-agent': 'kickback-index (getkickback.fun)' } });
      if (r.status === 429) { await sleep(1000 * Math.min(60, +(r.headers.get('retry-after') || 10))); continue; }
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
    } catch (e) {}
    await sleep(1500 * (i + 1));
  }
  throw new Error('Etchy is not answering: ' + path);
}
async function site(body) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(SITE + '/api/etchy/ingest', { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => null);
      if (r.ok && j) return j;
      if (r.status === 403 || r.status === 400 || r.status === 413) throw new Error('ingest refused: ' + r.status + ' ' + JSON.stringify(j));
    } catch (e) { if (/refused/.test(e.message)) throw e; }
    await sleep(2000 * (i + 1));
  }
  throw new Error('our site is not answering');
}
const ts = s => Math.floor(Date.parse(s) / 1000);

// the paid Solana rounds after `after`, oldest first. Rounds list newest first, 10 a page.
async function newRounds(listPath, after, numOf) {
  const out = [];
  for (let p = 0; p < 500; p++) {
    const j = await get(listPath + (listPath.includes('?') ? '&' : '?') + 'page=' + p);
    const items = j?.items || [];
    for (const it of items) if (numOf(it) > after) out.push(it);
    if (!items.length || items.some(it => numOf(it) <= after) || p >= (j.pages || 1) - 1) break;
  }
  out.sort((a, b) => numOf(a) - numOf(b));
  // never step past a round that isn't fully paid yet: it is picked up next run
  const k = out.findIndex(it => !it.paid || (it.batches != null && it.batchesPaid !== it.batches));
  return k < 0 ? out : out.slice(0, k);
}

async function storeRound(coin, num, detailPath) {
  const d = await get(detailPath);
  if (!d || !Array.isArray(d.holdersList)) throw new Error('round has no holders list: ' + detailPath);
  if (d.paidIn && d.paidIn !== 'SOL') return 0;   // the Bitcoin side is paid in BTC to Bitcoin addresses: not ours to count
  const t = ts(d.createdAt);
  const pays = d.holdersList.filter(h => h.paySignature && BigInt(h.paidUnits || '0') > 0n)
    .map(h => [h.owner, coin.mint, h.paySignature, Number(h.paidUnits), t]);
  for (let i = 0; i < pays.length; i += 400) {
    const last = i + 400 >= pays.length;
    await site({ pays: pays.slice(i, i + 400), coins: last ? [{ ...coin, last_round: num }] : [] });
  }
  if (!pays.length) await site({ pays: [], coins: [{ ...coin, last_round: num }] });
  return pays.length;
}

const state = await site(null);
const lastOf = Object.fromEntries((state.coins || []).map(c => [c.mint, c.last_round]));
console.log(`index has ${state.rows ?? '?'} payments, ${Object.keys(lastOf).length} coins`);

// every coin on Etchy, keep the ones that pay their holders
let all = [];
for (let o = 0; o < 20000; o += 100) { const j = await get(`/coins?sort=new&limit=100&offset=${o}`); all = all.concat(j?.coins || []); if (!j || (j.coins || []).length < 100) break; }
// Solana coins only: Etchy also has a few EVM coins (0x… addresses), whose holders are not paid on Solana
let coins = all.filter(c => c.feeRoute?.holders && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.mint || ''));
if (ONLY.length) coins = coins.filter(c => ONLY.includes(c.mint));
console.log(`${all.length} Etchy coins, ${coins.length} pay their holders`);

let stored = 0, rounds = 0, skipped = 0;
// $ETCHY first: its holders are paid every 4 hours from its own rounds
if (!ONLY.length || ONLY.includes(ETCHY)) {
  const coin = { mint: ETCHY, sym: 'ETCHY', name: 'Etchy', img: 'https://etchy.fun/brand/etchy-stone-96.png', quote: WBTC, qdec: 8 };
  const rs = await newRounds('/etchy-token/rewards', lastOf[ETCHY] || 0, it => it.id);
  for (const r of rs) { if (timeUp()) break; stored += await storeRound(coin, r.id, `/etchy-token/rewards/${r.id}`); rounds++; }
}
// then the coins whose newest round we don't have yet, busiest first
let failed = 0;
for (const c of coins) {
  if (timeUp()) { skipped++; continue; }
  try { await doCoin(c); } catch (e) { failed++; console.log(`skip ${c.ticker} (${c.mint}) this run: ${e.message}`); }
}
async function doCoin(c) {
  const rw = await get(`/coins/${c.mint}/rewards`);
  if (!rw || !rw.rounds || !rw.lastRoundAt) return;
  const quote = rw.quoteMint, qdec = quote === WBTC ? 8 : (c.pair?.mint === quote ? c.pair.decimals : null);
  if (!quote || !Number.isInteger(qdec)) { console.log(`skip ${c.ticker}: unknown pair ${quote}`); return; }
  const coin = { mint: c.mint, sym: c.ticker, name: c.name, img: c.launchId ? `${E}/launch/${c.launchId}/image?view=square` : (c.imageUrl || null), quote, qdec };
  const rs = await newRounds(`/coins/${c.mint}/rewards/rounds?side=SOL`, lastOf[c.mint] || 0, it => it.roundNo);
  for (const r of rs) { if (timeUp()) break; stored += await storeRound(coin, r.roundNo, `/coins/${c.mint}/rewards/rounds/${r.roundNo}`); rounds++; }
  if (rs.length) console.log(`${c.ticker} (${c.mint.slice(0, 4)}): ${rs.length} new round(s)`);
}
console.log(`done in ${Math.round((Date.now() - T0) / 1000)}s: ${rounds} rounds, ${stored} payments stored, ${calls} Etchy calls${skipped ? `, ${skipped} coins left for the next run` : ''}${failed ? `, ${failed} coins failed (retried next run)` : ''}`);
