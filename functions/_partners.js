// Partner keys live in the PARTNER_KEYS secret, e.g.
// {"kb_ocula_xxx":{"name":"Ocula","origins":["https://ocula.fun","https://*.ocula.fun"],"hour":400,"dev":true}}
export const partners = env => { try { return JSON.parse(env.PARTNER_KEYS || '{}'); } catch { return {}; } };
// An origin is scheme + host + port only: parse it instead of suffix-matching the raw
// string, so "https://evil.example/.ocula.fun" is not read as a partner origin. A
// "*.domain" entry covers exactly one label, like the frame-ancestors wildcard it
// also feeds, so nested subdomains do not pass either.
export const originOk = (p, origin) => {
  if (!!p.dev && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  let u; try { u = new URL(origin); } catch { return false; }
  if (u.origin !== origin) return false;   // no path, query, fragment or userinfo
  return (p.origins || []).some(o => {
    if (o === origin) return true;
    const m = /^(https?):\/\/\*\.([a-z0-9.-]+?)(?::(\d+))?$/.exec(o);
    if (!m || u.protocol !== m[1] + ':' || u.port !== (m[3] || '')) return false;
    const suffix = '.' + m[2];
    return u.hostname.endsWith(suffix) && /^[a-z0-9-]+$/.test(u.hostname.slice(0, -suffix.length));
  });
};
export const frameAncestors = env => {
  const set = new Set();
  for (const p of Object.values(partners(env))) { for (const o of p.origins || []) set.add(o); if (p.dev) { set.add('http://localhost:*'); set.add('http://127.0.0.1:*'); } }
  return [...set].join(' ');
};
