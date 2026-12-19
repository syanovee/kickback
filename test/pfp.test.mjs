// Run: node --test test/pfp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// An avatar answer with no Content-Length (chunked) must be cut off at the
// 2MB cap while reading, like /api/img does — not buffered whole and only
// then measured, which lets a broken or hostile upstream fill the worker.
test('pfp stops reading an oversized chunked avatar at the cap', async () => {
  let pulled = 0;
  const CHUNK = 65536, TOTAL = 10_000_000;
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async (u) => {
    if (String(u).includes('fxtwitter')) return Response.json({ user: { avatar_url: 'https://pbs.twimg.com/a_normal.jpg' } });
    let mine = 0;
    const body = new ReadableStream({
      pull(c) {
        if (mine >= TOTAL) return c.close();
        mine += CHUNK; pulled += CHUNK;
        c.enqueue(new Uint8Array(CHUNK));
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'image/jpeg' } });
  };
  const { onRequestGet } = await import('../functions/api/pfp.js');
  const res = await onRequestGet({ request: new Request('https://getkickback.fun/api/pfp?h=someone'), waitUntil() {} });
  assert.equal(res.status, 404);
  // both sources are tried, each cut off just past the 2MB cap
  assert.ok(pulled <= 4_200_000, `pulled ${pulled} bytes, want each read stopped at the cap`);
});
