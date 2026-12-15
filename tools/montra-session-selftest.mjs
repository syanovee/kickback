// The Montra route charges the caller's session (functions/api/montra/[wallet].js
// calls charge()), so the middleware must require a session for it like every
// other charged route. Without one, charge() is a no-op and a script can fan
// out uncached Montra reads (up to 5 pages + stats + 15 reward reads each)
// with no session budget at all.
// Run: node tools/montra-session-selftest.mjs
import { onRequest } from '../functions/api/_middleware.js';

let nextCalled = false;
const ctx = {
  request: new Request('https://getkickback.fun/api/montra/0x0000000000000000000000000000000000000001', {
    headers: { 'sec-fetch-site': 'same-origin' },
  }),
  env: {},
  data: {},
  next: async () => { nextCalled = true; return new Response('ok'); },
};

const res = await onRequest(ctx);
if (nextCalled || res.status !== 401) {
  console.error(`FAIL: sessionless /api/montra request reached the route (status ${res.status}, nextCalled=${nextCalled}), want 401`);
  process.exit(1);
}
console.log('PASS: sessionless /api/montra request is refused with 401');

// The page only attaches x-kb-s to paths its own KB_PAID regex matches, so the
// client list must name montra too or the site's own Montra calls would 401.
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const m = app.match(/const KB_PAID = (\/.+\/);/);
if (!m || !eval(m[1]).test('/api/montra/0x0000000000000000000000000000000000000001')) {
  console.error('FAIL: client KB_PAID does not match /api/montra/... so the page would not send x-kb-s');
  process.exit(1);
}
console.log('PASS: client KB_PAID matches /api/montra/...');
