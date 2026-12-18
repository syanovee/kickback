/* Pure payout attribution rules shared by the page and the fixture tests.
   Classic script (no imports, no build step): exposes globalThis.KBPayout. */
(function (root) {
  'use strict';

  function toBigInt(v) {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number' && Number.isSafeInteger(v)) return BigInt(v);
    if (typeof v === 'string' && /^\d+$/.test(v)) return BigInt(v);
    throw new TypeError('not a non-negative integer amount: ' + String(v));
  }

  // Montra (/api/montra/<wallet>) returns one row per coin: raw is the paid amount
  // (pushed + claimed already summed by the API), pushes/claims are the counts, and
  // unclaimed is still waiting. Paid rows go into payouts; unclaimed goes only into
  // waiting and is never added to the paid total.
  function normalizeMontra(j) {
    const payouts = [], waiting = [];
    for (const r of (j && j.rows) || []) {
      const asset = r.quote, sym = r.qsym || '?';
      const raw = toBigInt(r.raw);
      if (raw > 0n) {
        payouts.push({
          chain: 'elysium', platform: 'Montra', asset, sym, raw, dec: r.dec, t: 0,
          sig: 'montra:' + r.token, link: 'https://montramarkets.xyz/',
          coin: r.token, coinSym: r.sym, n: Math.max(1, (+r.pushes || 0) + (+r.claims || 0)),
        });
      }
      const unclaimed = r.unclaimed ? toBigInt(r.unclaimed) : 0n;
      if (unclaimed > 0n) waiting.push({ asset, sym, raw: unclaimed, dec: r.dec, coinSym: r.sym });
    }
    return { payouts, waiting };
  }

  // Etchy (/api/etchy/<wallet>) returns indexed holder rounds only:
  // coins[].hours = [hour, units, payments, transaction signature].
  // Each hour is one real holder payout; creator/fee transfers are filtered upstream
  // by tools/etchy-job.mjs and never appear in this response.
  function normalizeEtchy(j) {
    const payouts = [];
    const coins = (j && j.coins) || [];
    for (const c of coins) {
      for (const [t, u, n, sig] of c.hours || []) {
        const raw = toBigInt(u);
        if (raw <= 0n) continue;
        payouts.push({
          chain: 'solana', platform: 'Etchy', asset: c.quote, raw, dec: c.qdec, t, sig,
          link: 'https://solscan.io/tx/' + sig, coin: c.mint, coinSym: c.sym, n,
        });
      }
    }
    return { payouts, coins };
  }

  root.KBPayout = { normalizeMontra, normalizeEtchy };
})(typeof globalThis !== 'undefined' ? globalThis : this);
