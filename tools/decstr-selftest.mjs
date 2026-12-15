// decStr (public/app.js) decodes the eth_call result of symbol() for the coin
// a reward is attributed to. Older ERC20s return symbol() as bytes32 instead
// of an ABI string, and a coin can also return an empty string or '0x'.
// Those must not decode to '' — symOf caches '' as the coin's symbol, so the
// UI shows '$?' even when the symbol is already known from the transfers,
// instead of falling back to it. bytes32 symbols should decode to the symbol.
// Run: node tools/decstr-selftest.mjs
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const m = app.match(/const decStr = [\s\S]*?\n(?=const addrOf)/);
if (!m) { console.error('FAIL: decStr not found in public/app.js'); process.exit(1); }
const decStr = eval(m[0].replace('const decStr =', '').replace(/;\n$/, ''));

const word = n => n.toString(16).padStart(64, '0');
const abiStr = s => '0x' + word(32) + word(s.length) + Buffer.from(s).toString('hex').padEnd(64, '0');
const bytes32 = s => '0x' + Buffer.from(s).toString('hex').padEnd(64, '0');

const cases = [
  ['ABI string', abiStr('MKR'), 'MKR'],
  ['bytes32 symbol', bytes32('MKR'), 'MKR'],
  ['empty ABI string', abiStr(''), null],
  ['empty return', '0x', null],
  ['truncated ABI string', '0x' + word(32) + word(10) + '4d4b52', null],
];
let bad = 0;
for (const [name, input, want] of cases) {
  const got = decStr(input);
  if (got !== want) { console.error(`FAIL: ${name}: decStr -> ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); bad++; }
  else console.log(`PASS: ${name} -> ${JSON.stringify(got)}`);
}
// symOf must fall back to the symbol seen in the transfers when the
// symbol() call yields nothing usable, not cache an empty symbol.
if (!/return coinSym\[c\]=\(r && decStr\(r\)\) \|\| syms\[c\] \|\| null;/.test(app)) {
  console.error('FAIL: symOf does not fall back to syms[c] when decStr yields nothing');
  bad++;
} else console.log('PASS: symOf falls back to the transfer symbol');
process.exit(bad ? 1 : 0);
