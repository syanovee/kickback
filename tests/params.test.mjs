// Unit tests for functions/_lib/params.js — the allowlist builders that rebuild
// paid-RPC proxy params from what the page actually sends. Each builder must
// return the clean params for a call Kickback makes, and null for anything else.
// Run: node --test tests/params.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOL_PARAMS, EVM_PARAMS } from '../functions/_lib/params.js';

const PK = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'; // a valid base58 pubkey shape
const PK2 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const SIG = '5'.repeat(88); // base58 signature shape (64-90 chars)
const EADDR = '0x' + 'a'.repeat(40);
const HASH = '0x' + 'b'.repeat(64);

test('getTokenAccountsByOwner accepts programId and mint filters, rejects extras', () => {
  assert.deepEqual(
    SOL_PARAMS.getTokenAccountsByOwner([PK, { programId: PK }]),
    [PK, { programId: PK }, {}]);
  assert.deepEqual(
    SOL_PARAMS.getTokenAccountsByOwner([PK, { mint: PK2 }, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
    [PK, { mint: PK2 }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  // both filter keys at once, unknown program, bad owner, unknown option
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner([PK, { programId: PK, mint: PK2 }]), null);
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner([PK, { programId: PK2.slice(0, 40) }]), null);
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner(['not-a-key', { programId: PK }]), null);
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner([PK, { programId: PK }, { encoding: 'base58' }]), null);
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner([PK]), null);
  assert.equal(SOL_PARAMS.getTokenAccountsByOwner('nope'), null);
});

test('getTransactionsForAddress enforces detail/limit pairing and known keys only', () => {
  assert.deepEqual(
    SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'signatures', limit: 1000 }]),
    [PK, { transactionDetails: 'signatures', limit: 1000 }]);
  assert.deepEqual(
    SOL_PARAMS.getTransactionsForAddress([PK, {
      transactionDetails: 'full', limit: 100, sortOrder: 'desc', encoding: 'jsonParsed',
      maxSupportedTransactionVersion: 0, paginationToken: 'abc~123',
      filters: { status: 'succeeded', tokenAccounts: 'balanceChanged', blockTime: { gte: 1, lt: 2 }, slot: { gte: 3 } },
    }]),
    [PK, {
      transactionDetails: 'full', limit: 100, sortOrder: 'desc', encoding: 'jsonParsed',
      maxSupportedTransactionVersion: 0, paginationToken: 'abc~123',
      filters: { status: 'succeeded', tokenAccounts: 'balanceChanged', blockTime: { gte: 1, lt: 2 }, slot: { gte: 3 } },
    }]);
  // filters.tokenAccounts is allowlisted verbatim (params.js: balanceChanged|none|all,
  // copied as-is, never rewritten) — input and expected values are identical by design
  for (const v of ['balanceChanged', 'none', 'all']) {
    assert.deepEqual(
      SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'signatures', limit: 10, filters: { tokenAccounts: v } }]),
      [PK, { transactionDetails: 'signatures', limit: 10, filters: { tokenAccounts: v } }]);
  }
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'signatures', limit: 10, filters: { tokenAccounts: 'bogus' } }]), null);
  // full detail caps at 100, signatures at 1000
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'full', limit: 101 }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'signatures', limit: 1001 }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'signatures', limit: 0 }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { limit: 10 }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'full', limit: 10, extra: 1 }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'full', limit: 10, filters: { status: 'pending' } }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'full', limit: 10, filters: { blockTime: { gte: -1 } } }]), null);
  assert.equal(SOL_PARAMS.getTransactionsForAddress([PK, { transactionDetails: 'full', limit: 10 }, {}]), null);
});

test('getTransaction / getSignaturesForAddress validate signature shape and options', () => {
  assert.deepEqual(SOL_PARAMS.getTransaction([SIG]), [SIG, {}]);
  assert.deepEqual(
    SOL_PARAMS.getTransaction([SIG, { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 1 }]),
    [SIG, { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 1 }]);
  assert.equal(SOL_PARAMS.getTransaction(['short']), null);
  assert.equal(SOL_PARAMS.getTransaction([SIG, { encoding: 'base64' }]), null);
  assert.equal(SOL_PARAMS.getTransaction([SIG, {}, {}]), null);

  assert.deepEqual(SOL_PARAMS.getSignaturesForAddress([PK]), [PK, {}]);
  assert.deepEqual(
    SOL_PARAMS.getSignaturesForAddress([PK, { limit: 1000, before: SIG, commitment: 'processed' }]),
    [PK, { limit: 1000, before: SIG, commitment: 'processed' }]);
  assert.equal(SOL_PARAMS.getSignaturesForAddress([PK, { limit: 1001 }]), null);
  assert.equal(SOL_PARAMS.getSignaturesForAddress([PK, { until: 'nope' }]), null);
});

test('account reads: getAccountInfo, getMultipleAccounts, getBalance', () => {
  assert.deepEqual(SOL_PARAMS.getAccountInfo([PK]), [PK, {}]);
  assert.deepEqual(
    SOL_PARAMS.getAccountInfo([PK, { dataSlice: { offset: 0, length: 165 } }]),
    [PK, { dataSlice: { offset: 0, length: 165 } }]);
  assert.equal(SOL_PARAMS.getAccountInfo([PK, { dataSlice: { offset: 0, length: 10241 } }]), null);
  assert.equal(SOL_PARAMS.getAccountInfo([PK, { minContextSlot: 5 }]), null);

  assert.deepEqual(SOL_PARAMS.getMultipleAccounts([[PK, PK2]]), [[PK, PK2], {}]);
  assert.equal(SOL_PARAMS.getMultipleAccounts([[]]), null);
  assert.equal(SOL_PARAMS.getMultipleAccounts([Array(101).fill(PK)]), null);
  assert.equal(SOL_PARAMS.getMultipleAccounts([[PK, 'bad']]), null);

  assert.deepEqual(SOL_PARAMS.getBalance([PK, { commitment: 'confirmed' }]), [PK, { commitment: 'confirmed' }]);
  // balance takes no encoding/dataSlice
  assert.equal(SOL_PARAMS.getBalance([PK, { encoding: 'base64' }]), null);
  assert.equal(SOL_PARAMS.getBalance([PK, { dataSlice: { offset: 0, length: 1 } }]), null);
});

test('getAssetBatch bounds ids to 1..500 pubkeys', () => {
  assert.deepEqual(SOL_PARAMS.getAssetBatch({ ids: [PK] }), { ids: [PK] });
  assert.equal(SOL_PARAMS.getAssetBatch({ ids: [] }), null);
  assert.equal(SOL_PARAMS.getAssetBatch({ ids: Array(501).fill(PK) }), null);
  assert.equal(SOL_PARAMS.getAssetBatch({ ids: [PK], extra: 1 }), null);
  assert.equal(SOL_PARAMS.getAssetBatch([PK]), null);
});

test('rent/blockhash/signature-status builders', () => {
  assert.deepEqual(SOL_PARAMS.getMinimumBalanceForRentExemption([165]), [165]);
  assert.equal(SOL_PARAMS.getMinimumBalanceForRentExemption([10241]), null);
  assert.equal(SOL_PARAMS.getMinimumBalanceForRentExemption([-1]), null);
  assert.equal(SOL_PARAMS.getMinimumBalanceForRentExemption([1.5]), null);

  assert.deepEqual(SOL_PARAMS.getLatestBlockhash(undefined), []);
  assert.deepEqual(SOL_PARAMS.getLatestBlockhash([]), []);
  assert.deepEqual(SOL_PARAMS.getLatestBlockhash([{ commitment: 'confirmed' }]), [{ commitment: 'confirmed' }]);
  assert.equal(SOL_PARAMS.getLatestBlockhash([{ commitment: 'confirmed', extra: 1 }]), null);
  assert.equal(SOL_PARAMS.getLatestBlockhash([{ commitment: 'root' }]), null);

  assert.deepEqual(SOL_PARAMS.getSignatureStatuses([[SIG]]), [[SIG], {}]);
  assert.deepEqual(
    SOL_PARAMS.getSignatureStatuses([[SIG], { searchTransactionHistory: true }]),
    [[SIG], { searchTransactionHistory: true }]);
  assert.equal(SOL_PARAMS.getSignatureStatuses([Array(51).fill(SIG)]), null);
  assert.equal(SOL_PARAMS.getSignatureStatuses([[SIG], { searchTransactionHistory: 'yes' }]), null);
});

test('simulate/send transaction require base64 encoding and bounded payloads', () => {
  const tx = 'A'.repeat(100) + '==';
  assert.deepEqual(
    SOL_PARAMS.simulateTransaction([tx, { encoding: 'base64', sigVerify: false }]),
    [tx, { encoding: 'base64', sigVerify: false }]);
  assert.deepEqual(
    SOL_PARAMS.simulateTransaction([tx, { encoding: 'base64', accounts: { encoding: 'base64', addresses: [PK] } }]),
    [tx, { encoding: 'base64', accounts: { encoding: 'base64', addresses: [PK] } }]);
  assert.equal(SOL_PARAMS.simulateTransaction([tx, {}]), null); // encoding required
  assert.equal(SOL_PARAMS.simulateTransaction(['!!!not-base64!!!', { encoding: 'base64' }]), null);
  assert.equal(SOL_PARAMS.simulateTransaction(['A'.repeat(1645), { encoding: 'base64' }]), null);
  assert.equal(SOL_PARAMS.simulateTransaction([tx, { encoding: 'base64', accounts: { encoding: 'base64', addresses: Array(5).fill(PK) } }]), null);

  assert.deepEqual(
    SOL_PARAMS.sendTransaction([tx, { encoding: 'base64', skipPreflight: true, maxRetries: 3 }]),
    [tx, { encoding: 'base64', skipPreflight: true, maxRetries: 3 }]);
  assert.equal(SOL_PARAMS.sendTransaction([tx, { encoding: 'base64', maxRetries: 11 }]), null);
  assert.equal(SOL_PARAMS.sendTransaction([tx, { encoding: 'base58' }]), null);
});

test('EVM simple reads validate address/hash/tag shapes', () => {
  assert.deepEqual(EVM_PARAMS.eth_blockNumber(undefined), []);
  assert.deepEqual(EVM_PARAMS.eth_blockNumber([]), []);
  assert.equal(EVM_PARAMS.eth_blockNumber(['latest']), null);
  assert.deepEqual(EVM_PARAMS.getSlot([]), []);

  assert.deepEqual(EVM_PARAMS.eth_getCode([EADDR, 'latest']), [EADDR, 'latest']);
  assert.deepEqual(EVM_PARAMS.eth_getBalance([EADDR, '0x1234']), [EADDR, '0x1234']);
  assert.equal(EVM_PARAMS.eth_getCode([EADDR, 'pending']), null);
  assert.equal(EVM_PARAMS.eth_getBalance(['0x123', 'latest']), null);

  assert.deepEqual(EVM_PARAMS.eth_getTransactionByHash([HASH]), [HASH]);
  assert.deepEqual(EVM_PARAMS.eth_getTransactionReceipt([HASH]), [HASH]);
  assert.equal(EVM_PARAMS.eth_getTransactionByHash(['0x' + 'b'.repeat(63)]), null);
  assert.equal(EVM_PARAMS.eth_getTransactionReceipt([HASH, 'latest']), null);
});

test('eth_call is view-only: exactly {to, data} plus a block tag', () => {
  assert.deepEqual(
    EVM_PARAMS.eth_call([{ to: EADDR, data: '0x70a08231' }, 'latest']),
    [{ to: EADDR, data: '0x70a08231' }, 'latest']);
  // from/value/gas would make it a state-changing shape — rejected
  assert.equal(EVM_PARAMS.eth_call([{ to: EADDR, data: '0x', value: '0x1' }, 'latest']), null);
  assert.equal(EVM_PARAMS.eth_call([{ to: EADDR, data: '0x', from: EADDR }, 'latest']), null);
  assert.equal(EVM_PARAMS.eth_call([{ to: EADDR }, 'latest']), null);
  assert.equal(EVM_PARAMS.eth_call([{ to: EADDR, data: 'xyz' }, 'latest']), null);
});

test('alchemy_getAssetTransfers allowlists fields and bounds', () => {
  const ok = {
    fromBlock: '0x0', toBlock: 'latest', fromAddress: EADDR,
    contractAddresses: [EADDR], category: ['erc20', 'external'],
    maxCount: '0x3e8', order: 'desc', withMetadata: true, excludeZeroValue: true,
    pageKey: 'abc_123-XYZ',
  };
  assert.deepEqual(EVM_PARAMS.alchemy_getAssetTransfers([ok]), [ok]);
  assert.deepEqual(EVM_PARAMS.alchemy_getAssetTransfers([{}]), [{}]);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ category: ['erc20', 'bogus'] }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ category: [] }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ maxCount: '0x3e9' }]), null); // 1001
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ maxCount: '0x0' }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ contractAddresses: Array(21).fill(EADDR) }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ order: 'sideways' }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ pageKey: 'has space' }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{ unknownField: 1 }]), null);
  assert.equal(EVM_PARAMS.alchemy_getAssetTransfers([{}, {}]), null);
});

test('EVM getTransaction delegates to the Solana builder', () => {
  assert.deepEqual(EVM_PARAMS.getTransaction([SIG]), [SIG, {}]);
  assert.equal(EVM_PARAMS.getTransaction(['short']), null);
});
