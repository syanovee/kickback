// Coin icons through our own domain, cached at the edge. Third-party icon hosts and the resizer are slow or flaky
// from some networks, so the page asks us instead and gets the same picture back fast after the first time.
const MAX = 3_000_000;
// a trailing dot is the same host (localhost. is localhost), so strip it before the check
const allowed = u => u.protocol === 'https:' && !/(^|\.)(localhost|getkickback\.fun|pages\.dev)$/i.test(u.hostname.replace(/\.$/, '')) && !/^[\d.:[\]]+$/.test(u.hostname);
export async function onRequestGet(ctx) {
  const raw = new URL(ctx.request.url).searchParams.get('u') || '';
  let u; try { u = new URL(raw); } catch { return new Response('bad url', { status: 400 }); }
  if (!allowed(u)) return new Response('bad url', { status: 400 });
  const key = new Request('https://kb.cache/img/' + encodeURIComponent(u.toString()));
  const hit = await caches.default.match(key); if (hit) return hit;
  let r = null;
  // follow redirects by hand, checking every hop: a public icon host must not bounce us to a blocked one
  for (let hop = 0; hop <= 3; hop++) {
    try { r = await fetch(u.toString(), { headers: { 'User-Agent': 'Mozilla/5.0 kickback' }, redirect: 'manual', cf: { cacheTtl: 86400, cacheEverything: true } }); } catch { r = null; break; }
    if (r.status < 300 || r.status >= 400 || !r.headers.get('Location')) break;
    let next; try { next = new URL(r.headers.get('Location'), u); } catch { break; }
    if (r.body) r.body.cancel().catch(() => {});
    if (!allowed(next)) return new Response('bad url', { status: 400 });
    u = next; r = null;
  }
  let ok = r && r.ok && /^image\//.test(r.headers.get('Content-Type') || '');
  if (!ok && r?.body) r.body.cancel().catch(() => {});
  if (!ok) { // some hosts refuse us: try the resizer once
    try { r = await fetch('https://wsrv.nl/?url=' + encodeURIComponent(u.toString()) + '&w=256&h=256&fit=cover&output=png'); ok = r.ok; } catch { ok = false; }
  }
  if (!ok) return new Response('not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=600' } });
  // size first from the header, then while reading: never more than MAX bytes in memory
  if (+(r.headers.get('Content-Length') || 0) > MAX) return new Response('too big', { status: 413 });
  const buf = await capped(r.body, MAX); if (!buf) return new Response('too big', { status: 413 });
  const res = new Response(buf, { headers: {
    'Content-Type': /^image\/[a-z0-9.+-]+$/i.test((r.headers.get('Content-Type') || '').split(';')[0].trim()) ? r.headers.get('Content-Type').split(';')[0].trim() : 'image/png',
    'Cache-Control': 'public, max-age=604800',
    // an svg opened directly must not run anything on our origin
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff' } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
async function capped(body, max) {
  if (!body) return null;
  const rd = body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; if (n > max) { rd.cancel().catch(() => {}); return null; } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.byteLength; } return out.buffer;
}
