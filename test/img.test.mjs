import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/img.js';

function setup(fetchImpl) {
  const calls = [];
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async (url, opts) => { calls.push(String(url)); return fetchImpl(String(url), opts); };
  return calls;
}
const ctx = u => ({ request: new Request('https://getkickback.fun/api/img?u=' + encodeURIComponent(u)), waitUntil() {} });
const png = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'Content-Type': 'image/png' } });

test('a trailing dot does not sneak a blocked host past the check', async () => {
  const calls = setup(async () => png());
  for (const u of ['https://localhost./icon.png', 'https://getkickback.fun./icon.png', 'https://foo.pages.dev./icon.png']) {
    const r = await onRequestGet(ctx(u));
    assert.equal(r.status, 400, u);
  }
  assert.deepEqual(calls, []);
});

test('a redirect to a blocked host is not followed or handed to the resizer', async () => {
  const calls = setup(async url => url.startsWith('https://icons.example/')
    ? new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/admin.png' } })
    : png());
  const r = await onRequestGet(ctx('https://icons.example/icon.png'));
  assert.ok(r.status >= 400, `status ${r.status}`);
  assert.deepEqual(calls, ['https://icons.example/icon.png']);
});

test('a redirect to another public https host still serves the icon', async () => {
  const calls = setup(async url => url.startsWith('https://icons.example/')
    ? new Response(null, { status: 302, headers: { Location: 'https://cdn.example/icon.png' } })
    : png());
  const r = await onRequestGet(ctx('https://icons.example/icon.png'));
  assert.equal(r.status, 200);
  assert.deepEqual(calls, ['https://icons.example/icon.png', 'https://cdn.example/icon.png']);
});
