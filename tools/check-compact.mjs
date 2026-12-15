// solCompact exists twice: public/app.js (browser) and functions/_lib/compact.js
// (server, for /api/solscan). If one copy is fixed and the other is not, the
// browser and the server count rewards differently. This check cuts the
// function out of both files and fails if the two copies differ.
// Run: node tools/check-compact.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['public/app.js', 'functions/_lib/compact.js'];

// Return the source of `function solCompact(...) { ... }` in `src`, or null.
// Braces inside strings, comments and regex literals don't count.
function extract(src) {
  const start = src.search(/^(?:export )?function solCompact\(/m);
  if (start < 0) return null;
  let depth = 0, seenBody = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i], next = src[i + 1];
    if (c === '/' && next === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && next === '*') { i = src.indexOf('*/', i + 2); if (i < 0) return null; i++; continue; }
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '/') { // regex literal: a '/' that follows an operator or keyword, not a value
      const prev = src.slice(start, i).trimEnd().at(-1);
      if (prev && '=(:,[!&|?{};'.includes(prev)) {
        let inClass = false;
        for (i++; i < src.length; i++) {
          if (src[i] === '\\') i++;
          else if (src[i] === '[') inClass = true;
          else if (src[i] === ']') inClass = false;
          else if (src[i] === '/' && !inClass) break;
          else if (src[i] === '\n') return null;
        }
        continue;
      }
    }
    if (c === '{') { depth++; seenBody = true; }
    else if (c === '}' && seenBody && --depth === 0) {
      return src.slice(start, i + 1).replace(/^export /, '');
    }
  }
  return null;
}

const copies = FILES.map(f => {
  const fn = extract(readFileSync(join(root, f), 'utf8'));
  if (!fn) { console.error(`check-compact: no solCompact function found in ${f}`); process.exit(1); }
  return fn.split('\n');
});

const [a, b] = copies;
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  if (a[i] !== b[i]) {
    console.error(`check-compact: the two solCompact copies differ at line ${i + 1} of the function:`);
    console.error(`  ${FILES[0]}: ${a[i] ?? '(function ended)'}`);
    console.error(`  ${FILES[1]}: ${b[i] ?? '(function ended)'}`);
    console.error('Fix both copies the same way, then run this check again.');
    process.exit(1);
  }
}
console.log(`check-compact: both solCompact copies are identical (${a.length} lines).`);
