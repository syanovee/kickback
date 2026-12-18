# Payout attribution tests (real wallet data)

Regression tests for the Montra and Etchy payout normalization shared by the page
(`public/payout-map.js`). All fixtures are unmodified captures of real production
responses or a real Solana transaction, not synthetic shapes.

## Wallets and transactions

- **Montra** wallet `0x0c175c6a0065ee05f871a68783d2de432a1e6cbe` (Elysium) — 4 paid
  coins (`raw` = pushed + claimed), 2 with unclaimed rewards still waiting.
  Fixture: `tests/fixtures/montra-wallet-0x0c175c6a0065ee05f871a68783d2de432a1e6cbe.json`
  from production `/api/montra/<wallet>`, which reads Montra's
  `/api/wallets/<wallet>/earned` and per-token reward endpoints.
- **Etchy** wallet `9eeQ2gtHWJesWRbQWpiQM43RQny46TBC6qJrJFDL73BD` (Solana) — 6 coins,
  326 indexed hourly holder payouts (5,332,074 raw WBTC units).
  Fixture: `tests/fixtures/etchy-wallet-9eeQ2gtHWJesWRbQWpiQM43RQny46TBC6qJrJFDL73BD.json`
  from production `/api/etchy/<wallet>`.
- **Etchy round 114 transaction**
  `3qnXjD47WE9TKK2wMTE1EgcFYZ5Wrs1sJ4DQc5yxwSJ3m48FWZPaPi5C4Zvp8bZ92AgaqqusKLa4vaQ2hipXS3Fh`
  paid 20,708 raw WBTC units (`0.00020708`) to that wallet. Fixtures:
  `tests/fixtures/etchy-round114.json` (Etchy round record, holder rank 1) and
  `tests/fixtures/etchy-tx-round114-holder1.json` (real Solana RPC transaction,
  blockTime 1797613171) showing the matching `transferChecked` and token balance change.

## Run

```sh
node tests/payout-map.test.mjs
```

No dependencies, no network, no keys.
