import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../public/payout-map.js', import.meta.url), 'utf8');
const sandbox = {};
sandbox.globalThis = sandbox;
vm.runInNewContext(src, sandbox, { filename: 'payout-map.js' });
const { normalizeMontra, normalizeEtchy } = sandbox.KBPayout;

const MONTRA_WALLET = '0x0c175c6a0065ee05f871a68783d2de432a1e6cbe';
const ETCHY_WALLET = '9eeQ2gtHWJesWRbQWpiQM43RQny46TBC6qJrJFDL73BD';
const WBTC_MINT = '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh';

const results = [];
const test = (name, fn) => {
  try { fn(); results.push(['ok', name]); console.log('ok - ' + name); }
  catch (e) { results.push(['fail', name, e]); console.log('not ok - ' + name + '\n  ' + (e.stack || e)); }
};

test('Montra real wallet: paid rows counted once, unclaimed stays in waiting', () => {
  const f = read('./fixtures/montra-wallet-0x0c175c6a0065ee05f871a68783d2de432a1e6cbe.json');
  assert.equal(f.wallet, MONTRA_WALLET);
  assert.equal(f.rows.length, 4);

  const { payouts, waiting } = normalizeMontra(f);
  assert.equal(payouts.length, 4);
  assert.equal(payouts.reduce((s, p) => s + p.raw, 0n).toString(), '4405817875533057151711');
  assert.equal(
    payouts.reduce((s, p) => s + p.raw, 0n),
    f.rows.reduce((s, r) => s + BigInt(r.raw), 0n),
  );

  for (const r of f.rows) {
    const p = payouts.find(x => x.coin === r.token);
    assert.ok(p, 'missing payout for ' + r.token);
    assert.equal(p.platform, 'Montra');
    assert.equal(p.chain, 'elysium');
    assert.equal(p.raw, BigInt(r.raw));
    assert.equal(p.asset, r.quote);
    assert.equal(p.sym, r.qsym);
    assert.equal(p.dec, r.dec);
    assert.equal(p.n, Math.max(1, (r.pushes || 0) + (r.claims || 0)));
    assert.equal(p.sig, 'montra:' + r.token);
    assert.equal(p.link, 'https://montramarkets.xyz/');
  }

  assert.equal(waiting.length, 2);
  assert.equal(waiting.reduce((s, w) => s + w.raw, 0n).toString(), '665464126098563447');
  const blob = waiting.find(w => w.sym === 'KNTQ');
  assert.equal(blob.raw.toString(), '657435560012544175');
  const chameleon = waiting.find(w => w.sym === 'HYPE');
  assert.equal(chameleon.raw.toString(), '8028566086019272');
  const paid = payouts.reduce((s, p) => s + p.raw, 0n);
  assert.notEqual(paid + waiting.reduce((s, w) => s + w.raw, 0n), paid);
});

test('Etchy real wallet: every indexed holder round counted, totals match coins', () => {
  const f = read('./fixtures/etchy-wallet-9eeQ2gtHWJesWRbQWpiQM43RQny46TBC6qJrJFDL73BD.json');
  assert.equal(f.wallet, ETCHY_WALLET);
  assert.equal(f.coins.length, 6);

  const { payouts, coins } = normalizeEtchy(f);
  assert.deepEqual(coins, f.coins);
  assert.equal(payouts.length, 326);
  assert.equal(payouts.reduce((s, p) => s + p.raw, 0n).toString(), '5332074');
  assert.equal(
    payouts.reduce((s, p) => s + p.raw, 0n),
    f.coins.reduce((s, c) => s + BigInt(c.units), 0n),
  );

  for (const c of f.coins) {
    const own = payouts.filter(p => p.coin === c.mint);
    assert.equal(own.length, c.n);
    assert.equal(own.reduce((s, p) => s + p.raw, 0n), BigInt(c.units));
    assert.equal(own.reduce((s, p) => s + p.n, 0), c.n);
  }

  for (const p of payouts) {
    assert.equal(p.chain, 'solana');
    assert.equal(p.platform, 'Etchy');
    assert.equal(p.asset, WBTC_MINT);
    assert.equal(p.dec, 8);
    assert.ok(p.sig && p.sig.length > 40);
    assert.equal(p.link, 'https://solscan.io/tx/' + p.sig);
  }
  assert.equal(new Set(payouts.map(p => p.sig)).size, 326);

  const etchy = f.coins.find(c => c.sym === 'ETCHY');
  assert.deepEqual(etchy.hours[etchy.hours.length - 1], [
    1797598800,
    '47433',
    1,
    '2eMC6bPV5zwPfMBGs4pzrR3GEHdptcL5iD3KsZSq4AwYMJFKE3Gm1NxGGmPSrQWGVYo5TZM92QyEcKgffeFjFV6n',
  ]);
});

test('Etchy round 114 real transaction matches holder payout record and on-chain transfer', () => {
  const tx = read('./fixtures/etchy-tx-round114-holder1.json').result;
  const round = read('./fixtures/etchy-round114.json');

  assert.equal(tx.meta.err, null);
  assert.equal(tx.blockTime, 1797613171);
  const sig = tx.transaction.signatures[0];
  assert.equal(sig, '3qnXjD47WE9TKK2wMTE1EgcFYZ5Wrs1sJ4DQc5yxwSJ3m48FWZPaPi5C4Zvp8bZ92AgaqqusKLa4vaQ2hipXS3Fh');

  const holder = round.holdersList.find(h => h.owner === ETCHY_WALLET);
  assert.ok(holder);
  assert.equal(holder.rank, 1);
  assert.equal(holder.units, '20708');
  assert.equal(holder.paidUnits, '20708');
  assert.equal(holder.paySignature, sig);

  const ix = tx.transaction.message.instructions;
  const ata = ix
    .filter(i => i.program === 'spl-associated-token-account' && i.parsed?.type === 'createIdempotent')
    .map(i => i.parsed.info)
    .find(info => info.wallet === ETCHY_WALLET && info.mint === WBTC_MINT);
  assert.ok(ata, 'no WBTC token account created for holder');
  assert.equal(ata.account, '7UL6ymER5yMgsm3dijc7hZ4RUehUfDQaZvCBFXduUF7F');

  const transfer = ix
    .filter(i => i.program === 'spl-token' && i.parsed?.type === 'transferChecked')
    .map(i => i.parsed.info)
    .find(info => info.destination === ata.account && info.mint === WBTC_MINT);
  assert.ok(transfer, 'no WBTC transfer to holder token account');
  assert.equal(transfer.tokenAmount.amount, holder.paidUnits);
  assert.equal(transfer.tokenAmount.decimals, 8);

  const pre = tx.meta.preTokenBalances.find(b => b.owner === ETCHY_WALLET && b.mint === WBTC_MINT);
  const post = tx.meta.postTokenBalances.find(b => b.owner === ETCHY_WALLET && b.mint === WBTC_MINT);
  assert.ok(pre && post);
  assert.equal(BigInt(post.uiTokenAmount.amount) - BigInt(pre.uiTokenAmount.amount), BigInt(holder.paidUnits));
});

const failed = results.filter(r => r[0] === 'fail');
console.log(`\n${results.length - failed.length}/${results.length} tests ok`);
if (failed.length) process.exit(1);
