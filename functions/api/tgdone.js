// POST {init, wallets, run, tok}: the scan opened from the bot as a Telegram Mini App has finished.
// init is Telegram's signed launch data (checked with the bot token, as Telegram documents), so we know which user
// to message; the run token proves this page ran this check. The bot then posts the result in that user's chat.
import { json } from '../_lib/cache.js';
import { readRun } from '../_lib/sec.js';
import { bump } from '../_lib/ratelimit.js';
import { tg, byRun, keyboard, text } from '../_lib/tgbot.js';
const enc = new TextEncoder();
const hmac = async (key, msg) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(msg)));
const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
async function tgUser(env, init) {
  if (typeof init !== 'string' || init.length > 4096) return null;
  const p = new URLSearchParams(init), hash = p.get('hash'); if (!hash) return null; p.delete('hash');
  const dcs = [...p.entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), env.TG_BOT_TOKEN);
  if (hex(await hmac(secret, dcs)) !== hash) return null;
  if (!(+p.get('auth_date') > Date.now() / 1000 - 86400)) return null;
  try { const u = JSON.parse(p.get('user') || 'null'); return u && Number.isSafeInteger(u.id) ? u.id : null; } catch { return null; }
}
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!env.TG_BOT_TOKEN || !env.DB) return json({ error: 'off' }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const uid = await tgUser(env, b?.init); if (!uid) return json({ error: 'not from telegram' }, 403);
  const ws = Array.isArray(b?.wallets) ? b.wallets.slice(0, 3) : [];
  const tok = await readRun(env, b?.tok, ws, 3600); if (!tok || tok.run !== b?.run) return json({ error: 'bad run token' }, 403);
  const { wait } = await bump(ctx, 'tgdone|' + uid, [[3600, 30]]); if (wait) return json({ error: 'too many requests' }, 429);
  const url = new URL(request.url);
  let f = null; for (let i = 0; i < 4 && !f; i++) { f = await byRun(env, url.hostname, b.run); if (!f) await new Promise(r => setTimeout(r, 1500)); }
  if (!f) return json({ error: 'no logged check' }, 404);
  const w = ws[0], caption = text(w, f, true), markup = keyboard(url.origin, w, true, true);
  // the card the page drew for this check, sent as the photo (a JPEG, size-capped like /api/card)
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof b.img === 'string' ? b.img : '');
  if (m && m[1].length <= 450000 && caption.length <= 1000) {
    const bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
    if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
      const fd = new FormData();
      fd.append('chat_id', String(uid)); fd.append('caption', caption); fd.append('parse_mode', 'HTML'); fd.append('reply_markup', JSON.stringify(markup));
      fd.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'kickback.jpg');
      const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendPhoto`, { method: 'POST', body: fd }).catch(() => null);
      if (r?.ok) return json({ ok: true });
    }
  }
  await tg(env, 'sendMessage', { chat_id: uid, parse_mode: 'HTML', text: caption, reply_markup: markup, disable_web_page_preview: true });
  return json({ ok: true });
}
