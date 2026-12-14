// Shared by the Telegram bot (api/tg.js) and the "check finished" callback from the Mini App (api/tgdone.js).
export const SITE = 'https://getkickback.fun';
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = v => { v = Number(v || 0); return '$' + v.toLocaleString('en-US', v >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };   // $1,139 · $564.37
const ago = t => { const s = Date.now() / 1000 - t; return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 86400 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; };
export const short = w => w.slice(0, 4) + '…' + w.slice(-4);
// the log keeps an EVM wallet as it was typed (often checksummed, mixed case), so EVM lookups compare lower-cased
const col = w => w.startsWith('0x') ? 'lower(wallets)' : 'wallets';
export const logTable = host => /(^|\.)getkickback\.fun$/.test(host) ? 'scan_log' : 'scan_log_test';
const NOT = `COALESCE(flags,'') NOT LIKE '%tease%' AND COALESCE(flags,'') NOT LIKE '%studio%' AND COALESCE(flags,'') NOT LIKE '%embed%' AND COALESCE(flags,'') NOT LIKE '%event-only%'`;
const COLS = 'COALESCE(total_final,total) AS t, COALESCE(ts_final,ts) AS ts, plats, payouts, coins';

export async function tg(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.ok ? r.json().catch(() => null) : null;
}
function shape(r) {
  let plats = [], coins = [];
  try { plats = Object.entries(JSON.parse(r.plats || '{}')).filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 6); } catch {}
  try { coins = JSON.parse(r.coins || '[]').filter(c => c.u >= 0.01).sort((a, b) => b.u - a.u).slice(0, 5); } catch {}
  return { t: +r.t || 0, ts: r.ts, payouts: r.payouts || 0, plats, coins };
}
// the latest finished check of one wallet: this site's log first, then the live site's
export async function byWallet(env, host, w) {
  const k = w.startsWith('0x') ? w.toLowerCase() : w;
  for (const T of [...new Set([logTable(host), 'scan_log'])]) {
    const r = await env.DB.prepare(`SELECT ${COLS} FROM ${T} WHERE ${col(k)} = ?1 AND ${NOT} ORDER BY ts DESC LIMIT 1`).bind(k).first().catch(() => null);
    if (r) { const f = shape(r); f.card = !!(await env.DB.prepare('SELECT 1 AS y FROM wcard WHERE w = ?1').bind(k).first().catch(() => null)); return f; }
  }
  return null;
}
export async function byRun(env, host, run) {
  const r = await env.DB.prepare(`SELECT ${COLS} FROM ${logTable(host)} WHERE run = ?1`).bind(run).first().catch(() => null);
  return r ? { ...shape(r), card: false } : null;
}
// buttons: inside a private chat the check opens as a Mini App (the scan runs in Telegram, on the user's phone);
// in groups a plain link
export function keyboard(origin, w, found, priv) {
  const open = (text, url) => priv ? { text, web_app: { url } } : { text, url };
  const check = `${origin}/?wallet=${encodeURIComponent(w)}&go`;
  return { inline_keyboard: [found ? [{ text: 'Full result', url: `${SITE}/w/${w}` }, open('Re-check', check)] : [open('Check it now', check)]] };
}
export function text(w, f, fresh) {
  if (!f) return `<b>${esc(short(w))}</b> hasn't been checked yet.\n\nTap <b>Check it now</b>. It runs right here and takes about 30 seconds, then the result lands in this chat.`;
  const when = fresh ? 'just checked' : `checked ${ago(f.ts)}`;
  if (f.t < 0.005) return `<b>${esc(short(w))}</b>: no holder rewards found yet.\n<i>${when}</i>`;
  let s = `<b>${usd(f.t)}</b> in holder rewards\n${esc(short(w))} · ${f.payouts.toLocaleString('en-US')} payouts · <i>${when}</i>\n`;
  if (f.plats.length) s += '\n' + f.plats.map(([k, v]) => `${esc(k)}  <b>${usd(v)}</b>`).join('\n') + '\n';
  if (f.coins.length) s += '\nTop: ' + f.coins.map(c => `${esc(String(c.s || '?').startsWith('$') ? c.s : '$' + c.s)} ${usd(c.u)}`).join(' · ');
  if (!fresh && Date.now() / 1000 - f.ts > 86400) s += `\n\n<i>Older than a day. Tap Re-check for today's numbers.</i>`;
  return s;
}
export function same(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
