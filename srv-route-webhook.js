// Receives updates from Telegram (set up automatically at startup).
const express = require('express');
const { pool, getSettings } = require('./srv-db');
const { WEBHOOK_SECRET, PUBLIC_URL } = require('./srv-config');
const svc = require('./srv-services');
const tgApi = require('./srv-telegram');
const { wrap } = require('./srv-errors');
const { buildWelcomeHtml } = require('./srv-welcome');

const router = express.Router();

async function handleUpdate(u) {
  // Someone blocked or unblocked the bot
  if (u.my_chat_member && u.my_chat_member.chat && u.my_chat_member.chat.type === 'private') {
    const status = u.my_chat_member.new_chat_member && u.my_chat_member.new_chat_member.status;
    if (status === 'kicked') await pool.query('UPDATE users SET bot_blocked = TRUE WHERE id = $1', [u.my_chat_member.chat.id]);
    if (status === 'member') await pool.query('UPDATE users SET bot_blocked = FALSE WHERE id = $1', [u.my_chat_member.chat.id]);
    return;
  }

  const m = u.message;
  if (!m || !m.from || m.from.is_bot || !m.chat || m.chat.type !== 'private') return;

  // A direct Mini App referral launch asks for PM permission. Telegram sends this
  // service message only after the user explicitly grants it.
  if (m.write_access_allowed) {
    await svc.registerUser(m.from, null);
    const claim = await pool.query(
      'UPDATE users SET bot_blocked=FALSE, bot_welcome_sent_at=now() WHERE id=$1 AND bot_welcome_sent_at IS NULL RETURNING id',
      [m.from.id]
    );
    if (!claim.rowCount) return;
    const s = await getSettings();
    const extra = PUBLIC_URL
      ? { reply_markup: { inline_keyboard: [[{ text: 'Open NexBit', web_app: { url: PUBLIC_URL } }]] } }
      : {};
    if (s.welcome_photo_url) {
      await tgApi.sendPhoto(m.chat.id, s.welcome_photo_url, buildWelcomeHtml(s.welcome_text, s.welcome_emoji_ids, m.from), { ...extra, parse_mode: 'HTML' });
    } else {
      await tgApi.sendMessage(m.chat.id, buildWelcomeHtml(s.welcome_text, s.welcome_emoji_ids, m.from), { ...extra, parse_mode: 'HTML' });
    }
    return;
  }

  // /start ref_12345  -> legacy bot-chat referral link
  const match = /^\/start(?:@\w+)?\s+ref_(\d{1,15})/.exec(m.text || '');
  await svc.registerUser(m.from, match ? Number(match[1]) : null);
  await pool.query('UPDATE users SET bot_blocked = FALSE WHERE id = $1 AND bot_blocked', [m.from.id]);

  const s = await getSettings();
  const extra = PUBLIC_URL
    ? { reply_markup: { inline_keyboard: [[{ text: 'Open NexBit', web_app: { url: PUBLIC_URL } }]] } }
    : {};

  // If the admin configured a welcome photo, send the /start message as a photo
  // with the welcome text as its caption. Otherwise keep the normal text message.
  if (s.welcome_photo_url) {
    await tgApi.sendPhoto(m.chat.id, s.welcome_photo_url, buildWelcomeHtml(s.welcome_text, s.welcome_emoji_ids, m.from), { ...extra, parse_mode: 'HTML' });
  } else {
    await tgApi.sendMessage(m.chat.id, buildWelcomeHtml(s.welcome_text, s.welcome_emoji_ids, m.from), { ...extra, parse_mode: 'HTML' });
  }
  await pool.query('UPDATE users SET bot_welcome_sent_at=COALESCE(bot_welcome_sent_at,now()) WHERE id=$1', [m.from.id]);
}

router.post('/webhook', express.json({ limit: '1mb' }), wrap(async (req, res) => {
  if (req.get('X-Telegram-Bot-Api-Secret-Token') !== WEBHOOK_SECRET) return res.sendStatus(403);
  res.sendStatus(200); // answer Telegram immediately
  handleUpdate(req.body || {}).catch((e) => console.error('Webhook error:', e.message));
}));

module.exports = router;
