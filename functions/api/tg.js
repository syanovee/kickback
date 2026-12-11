// Telegram bot webhook: send a wallet, get what its last Kickback check found. A wallet with no check (or an old one)
// gets a button that opens the scan as a Mini App inside Telegram; when it finishes the page reports back (api/tgdone.js)
// and the result is posted in the chat. Telegram calls this with our secret (x-telegram-bot-api-secret-token).
import { bump } from '../_lib/ratelimit.js';
import { tg, byWallet, keyboard, text, same, SITE } from '../_lib/tgbot.js';
const SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, EVM = /\b0x[0-9a-fA-F]{40}\b/g;
const HELLO = `Send me a Solana or EVM wallet and I'll show what holding coins paid it: StonkFun, pump.fun, Flap, Pons and more.\n\nIn groups: <code>/kb wallet</code>\n\ngetkickback.fun is our only site. We never DM first and never ask for a seed phrase.`;

async function handle(env, ctx, u, origin, host) {
  const m = u.message || u.edited_message; if (!m?.chat || typeof m.text !== 'string') return;
  const chat = m.chat.id, txt = m.text.slice(0, 600), priv = m.chat.type === 'private';
  if (/^\/(start|help)\b/.test(txt)) return tg(env, 'sendMessage', { chat_id: chat, text: HELLO, parse_mode: 'HTML', disable_web_page_preview: true });
  if (!priv && !/^\/(kb|check)\b/.test(txt)) return;          // in groups only answer the command
  const ws = [...new Set([...(txt.match(SOL) || []), ...(txt.match(EVM) || [])])].slice(0, 3);
  if (!ws.length) { if (priv) await tg(env, 'sendMessage', { chat_id: chat, text: 'Send a wallet address in full.', parse_mode: 'HTML' }); return; }
  const { wait } = await bump(ctx, 'tg|' + chat, [[60, 12], [3600, 120]]);
  if (wait) return;
  for (const w of ws) {
    const f = await byWallet(env, host, w);
    const body = { chat_id: chat, parse_mode: 'HTML', reply_markup: keyboard(origin, w, !!f, priv), reply_to_message_id: m.message_id, allow_sending_without_reply: true };
    if (f?.card && f.t >= 0.005) { const r = await tg(env, 'sendPhoto', { ...body, photo: `${SITE}/api/wcard?w=${encodeURIComponent(w)}&v=${f.ts}`, caption: text(w, f) }); if (r?.ok) continue; }
    await tg(env, 'sendMessage', { ...body, text: text(w, f), disable_web_page_preview: true });
  }
}
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!env.TG_BOT_TOKEN || !env.TG_WEBHOOK_SECRET || !env.DB) return new Response('off', { status: 503 });
  if (!same(request.headers.get('x-telegram-bot-api-secret-token') || '', env.TG_WEBHOOK_SECRET)) return new Response('no', { status: 403 });
  let u; try { u = await request.json(); } catch { return new Response('ok'); }
  const url = new URL(request.url);
  const work = handle(env, ctx, u, url.origin, url.hostname).catch(() => {});
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(work); else await work;
  return new Response('ok');
}
