// Private: tools/etchy-job.mjs keeps our index of Etchy holder payouts here. Needs the YIELD_KEY secret as a Bearer token.
// One row per payment to one holder: the wallet, the coin that paid it, the Solana transaction, the amount and when.
import { json } from '../../_lib/cache.js';
const same = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
let ready = false;
export async function etyInit(DB) {
  if (ready) return;
  await DB.batch([
    DB.prepare('CREATE TABLE IF NOT EXISTS ety_pay (owner TEXT NOT NULL, mint TEXT NOT NULL, sig TEXT NOT NULL, units INTEGER NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (owner, mint, sig)) WITHOUT ROWID'),
    DB.prepare('CREATE TABLE IF NOT EXISTS ety_coin (mint TEXT PRIMARY KEY, sym TEXT, name TEXT, img TEXT, quote TEXT, qdec INTEGER, last_round INTEGER NOT NULL DEFAULT 0, updated INTEGER)'),
  ]);
  ready = true;
}
async function auth(request, env) {
  if (!env.YIELD_KEY || !env.DB) return json({ error: 'not set up' }, 503);
  if (!same((request.headers.get('authorization') || '').replace(/^Bearer /, ''), env.YIELD_KEY)) { await new Promise(r => setTimeout(r, 600)); return json({ error: 'no' }, 403); }
  await etyInit(env.DB); return null;
}
// where the job left off: the last round it stored for each coin
export async function onRequestGet({ request, env }) {
  const bad = await auth(request, env); if (bad) return bad;
  const coins = (await env.DB.prepare('SELECT mint, last_round FROM ety_coin').all()).results || [];
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM ety_pay').first().catch(() => null);
  return json({ now: Date.now(), coins, rows: n?.n ?? null });
}
// one POST is one round of one coin: its payments and the coin's moved round counter land together or not at all,
// and a payment already stored is skipped, so a retried POST never counts anything twice
export async function onRequestPost({ request, env }) {
  const bad = await auth(request, env); if (bad) return bad;
  let b; try { b = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const DB = env.DB, st = [], now = Math.floor(Date.now() / 1000);
  for (const p of b.pays || []) {
    const [owner, mint, sig, units, t] = p || [];
    if (!B58.test(owner || '') || !B58.test(mint || '') || !SIG.test(sig || '') || !Number.isSafeInteger(units) || units <= 0 || !Number.isInteger(t)) continue;
    st.push(DB.prepare('INSERT OR IGNORE INTO ety_pay (owner, mint, sig, units, t) VALUES (?1, ?2, ?3, ?4, ?5)').bind(owner, mint, sig, units, t));
  }
  for (const c of b.coins || []) {
    if (!B58.test(c?.mint || '')) continue;
    const s = x => typeof x === 'string' ? x.slice(0, 300) : null;
    st.push(DB.prepare(`INSERT INTO ety_coin (mint, sym, name, img, quote, qdec, last_round, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
      ON CONFLICT(mint) DO UPDATE SET sym = excluded.sym, name = excluded.name, img = excluded.img, quote = excluded.quote, qdec = excluded.qdec,
      last_round = MAX(ety_coin.last_round, excluded.last_round), updated = excluded.updated`)
      .bind(c.mint, s(c.sym), s(c.name), s(c.img), B58.test(c.quote || '') ? c.quote : null, Number.isInteger(c.qdec) ? c.qdec : null, Number.isInteger(c.last_round) ? c.last_round : 0, now));
  }
  if (!st.length) return json({ ok: true, wrote: 0 });
  if (st.length > 900) return json({ error: 'too big, split it' }, 413);
  await DB.batch(st);
  return json({ ok: true, wrote: st.length });
}
