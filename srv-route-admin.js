const express = require('express');
const { pool, getSettings, saveSettings } = require('./srv-db');
const { requireAuth, requireAdmin } = require('./srv-auth');
const svc = require('./srv-services');
const tgApi = require('./srv-telegram');
const { state } = require('./srv-config');
const { HttpError, wrap } = require('./srv-errors');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const round4 = (n) => Math.round(n * 10000) / 10000;

// ---------- Overview ----------
router.get('/overview', wrap(async (req, res) => {
  const { rows } = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE created_at > now() - interval '24 hours') AS new_today,
      (SELECT COUNT(*) FROM users WHERE last_seen > now() - interval '24 hours') AS active_today,
      (SELECT COALESCE(SUM(balance), 0) FROM users) AS total_balance,
      (SELECT COUNT(*) FROM referrals WHERE status = 'completed') AS referrals,
      (SELECT COUNT(*) FROM referrals WHERE status = 'pending') AS pending_referrals,
      (SELECT COUNT(*) FROM channels WHERE active) AS channels,
      (SELECT COUNT(*) FROM tasks WHERE active) AS active_tasks,
      (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') AS pending_withdrawals,
      (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending' AND payout_state = 'review') AS review_withdrawals,
      (SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE status = 'pending' AND currency='BNB') AS pending_amount,
      (SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE status = 'paid' AND currency='BNB') AS paid_out
  `);
  res.json(rows[0]);
}));

// ---------- Settings ----------
// The payout API key is never sent back to the browser, only a short hint of it.
function publicSettings(s) {
  const { payout_api_key, oxapay_api_key, ...rest } = s;
  return {
    ...rest,
    has_api_key: !!payout_api_key,
    has_oxapay_key: !!oxapay_api_key, oxapay_key_hint: oxapay_api_key ? oxapay_api_key.slice(0,4)+'…'+oxapay_api_key.slice(-4) : '',
    api_key_hint: payout_api_key ? payout_api_key.slice(0, 4) + '…' + payout_api_key.slice(-4) : ''
  };
}

router.get('/settings', wrap(async (req, res) => res.json(publicSettings(await getSettings()))));

router.put('/settings',wrap(async(req,res)=>{const b=req.body||{},cur=await getSettings();const num=(v,d)=>{const n=Number(v);return Number.isFinite(n)?n:d};const referral_reward=num(b.referral_reward,cur.referral_reward);const gpx_per_001_usdt=Math.max(1,Math.floor(num(b.gpx_per_001_usdt,cur.gpx_per_001_usdt)));const min_conversion_gpx=Math.max(1,Math.floor(num(b.min_conversion_gpx,cur.min_conversion_gpx)));const bnb_per_1000_nxb=Math.max(0,num(b.bnb_per_1000_nxb,cur.bnb_per_1000_nxb));const daily_checkin_reward=Math.max(0,num(b.daily_checkin_reward,cur.daily_checkin_reward));const withdrawals_per_day=Math.max(1,Math.floor(num(b.withdrawals_per_day,cur.withdrawals_per_day)));const min_withdraw=Math.max(0,num(b.min_withdraw,cur.min_withdraw));const max_withdraw=Math.max(0,num(b.max_withdraw,cur.max_withdraw));const withdrawal_fee=Math.max(0,num(b.withdrawal_fee,cur.withdrawal_fee));
  const ad_reward_gpx=Math.max(0,num(b.ad_reward_gpx,cur.ad_reward_gpx));
  const max_ads_per_day=Math.max(0,Math.floor(num(b.max_ads_per_day,cur.max_ads_per_day)));
  const required_ads_before_withdrawal=Math.max(0,Math.floor(num(b.required_ads_before_withdrawal,cur.required_ads_before_withdrawal)));
  const required_tasks_before_withdrawal=Math.max(0,Math.floor(num(b.required_tasks_before_withdrawal,cur.required_tasks_before_withdrawal)));
  const withdrawal_cooldown_hours=Math.max(0,num(b.withdrawal_cooldown_hours,cur.withdrawal_cooldown_hours));
  const withdrawal_cooldown_enabled=b.withdrawal_cooldown_enabled===true||b.withdrawal_cooldown_enabled==='true';
  const automatic_ads_enabled=b.automatic_ads_enabled!==false&&b.automatic_ads_enabled!=='false';
  const withdrawals_enabled=b.withdrawals_enabled!==false&&b.withdrawals_enabled!=='false';
  const monetag_zone_id=String(b.monetag_zone_id||cur.monetag_zone_id||'11878092').replace(/[^0-9]/g,'').slice(0,20) || '11878092';
  const referral_reward_message=String(b.referral_reward_message ?? cur.referral_reward_message ?? '').trim().slice(0,3500); if(!referral_reward_message) throw new HttpError(400,'Referral reward message cannot be empty.');
  const monetag_sdk_src=String(b.monetag_sdk_src||cur.monetag_sdk_src||'').trim().slice(0,1000);if(referral_reward<0||min_withdraw<0||max_withdraw<0||withdrawal_fee<0)throw new HttpError(400,'Enter valid numbers.');if(max_withdraw>0&&max_withdraw<min_withdraw)throw new HttpError(400,'Maximum withdrawal must be 0 or at least minimum.');let milestones=b.referral_milestones; if(typeof milestones==='string'){try{milestones=JSON.parse(milestones)}catch(_){throw new HttpError(400,'Referral milestones JSON is invalid.')}} if(!Array.isArray(milestones)||milestones.length>30||milestones.some(x=>!x||Number(x.referrals)<=0||Number(x.reward)<0))throw new HttpError(400,'Referral milestones are invalid.');milestones=milestones.map(x=>({referrals:Math.floor(Number(x.referrals)),reward:Number(x.reward)})).sort((a,b)=>a.referrals-b.referrals);const welcome_text=String(b.welcome_text||cur.welcome_text).trim().slice(0,1000);if(!welcome_text)throw new HttpError(400,'Welcome message cannot be empty.');const welcome_photo_url=String(b.welcome_photo_url||'').trim().slice(0,1000);const welcome_emoji_ids=String(b.welcome_emoji_ids||'').trim().slice(0,3000);if(welcome_photo_url&&!/^https:\/\/\S+$/i.test(welcome_photo_url))throw new HttpError(400,'Welcome photo URL must start with https://');const auto_payout=true;const withdrawal_approval_required=b.withdrawal_approval_required!==false&&b.withdrawal_approval_required!=='false';const payout_api_url=String(b.payout_api_url||cur.payout_api_url).trim();if(!/^https:\/\/\S+$/i.test(payout_api_url))throw new HttpError(400,'Payout API address must start with https://');const payout_channel_enabled=b.payout_channel_enabled===true||b.payout_channel_enabled==='true';const payout_channel=String(b.payout_channel||cur.payout_channel||'').trim().slice(0,200);if(payout_channel_enabled&&!payout_channel)throw new HttpError(400,'Add a payout channel first.');const payout_token_address='';const newKey=String(b.payout_api_key||'').trim();if(!withdrawal_approval_required&&!(newKey||cur.payout_api_key))throw new HttpError(400,'Add payout API key before disabling approval.');
  const oxapay_api_key=String(b.oxapay_api_key||'').trim();const campaign_point_usd_per_10=Math.max(0.000001,num(b.campaign_point_usd_per_10,cur.campaign_point_usd_per_10||0.1));const campaign_points_enabled=b.campaign_points_enabled!==false;const campaign_task_channel=String(b.campaign_task_channel??cur.campaign_task_channel??'').trim().slice(0,200);const support_telegram_link=String(b.support_telegram_link||cur.support_telegram_link||'').trim().slice(0,300);if(support_telegram_link&&!/^https:\/\/(t|telegram)\.me\/\S+$/i.test(support_telegram_link))throw new HttpError(400,'Support link must be a https://t.me/... link.');
  await saveSettings({referral_reward,gpx_per_001_usdt,min_conversion_gpx,bnb_per_1000_nxb,daily_checkin_reward,withdrawals_per_day,bnb_min_withdraw:min_withdraw,bnb_max_withdraw:max_withdraw,bnb_withdrawal_fee:withdrawal_fee,referral_milestones:JSON.stringify(milestones),referral_reward_message,notifications_default:String(b.notifications_default!==false),min_withdraw,max_withdraw,withdrawal_fee,ad_reward_gpx,max_ads_per_day,required_ads_before_withdrawal,required_tasks_before_withdrawal,withdrawal_cooldown_hours,withdrawal_cooldown_enabled:String(withdrawal_cooldown_enabled),automatic_ads_enabled:String(automatic_ads_enabled),withdrawals_enabled:String(withdrawals_enabled),monetag_zone_id,monetag_sdk_src,welcome_text,welcome_photo_url,welcome_emoji_ids,auto_payout:String(auto_payout),withdrawal_approval_required:String(withdrawal_approval_required),payout_api_url,payout_token_address,payout_channel_enabled:String(payout_channel_enabled),payout_channel,support_telegram_link,campaign_point_usd_per_10,campaign_points_enabled:String(campaign_points_enabled),campaign_task_channel,...(oxapay_api_key?{oxapay_api_key}:{}),...(newKey?{payout_api_key:newKey}:{})});res.json(publicSettings(await getSettings()));}));

// Promo codes are managed by admins.
router.get('/promo-codes',wrap(async(req,res)=>{const {rows}=await pool.query('SELECT * FROM promo_codes ORDER BY created_at DESC');res.json(rows);}));
router.post('/promo-codes',wrap(async(req,res)=>{const code=String((req.body||{}).code||'').trim().toUpperCase();const reward=Number((req.body||{}).reward);const maxUses=Math.max(0,Math.floor(Number((req.body||{}).max_uses||0)));if(!/^[A-Z0-9_-]{3,40}$/.test(code)||!Number.isFinite(reward)||reward<=0)throw new HttpError(400,'Invalid promo code.');await pool.query('INSERT INTO promo_codes(code,reward,max_uses) VALUES($1,$2,$3)',[code,reward,maxUses]);res.json({ok:true});}));
router.delete('/promo-codes/:code',wrap(async(req,res)=>{await pool.query('UPDATE promo_codes SET active=false WHERE code=$1',[req.params.code.toUpperCase()]);res.json({ok:true});}));
// ---------- Tasks ----------
async function validateTask(b) {
  const title = String(b.title || '').trim().slice(0, 120);
  const description = String(b.description || '').trim().slice(0, 500);
  const reward = round4(Number(b.reward));
  let url = String(b.url || '').trim().slice(0, 500);
  if (/^@?[A-Za-z0-9_]{5,32}$/.test(url)) url = 'https://t.me/' + url.replace(/^@/, '');
  const verify_type = b.verify_type === 'auto' ? 'auto' : 'timer';
  const active = b.active !== false;
  const max_completions = Math.max(0, Math.floor(Number(b.max_completions ?? 0)));

  if (!title) throw new HttpError(400, 'Enter a task title.');
  if (!Number.isFinite(reward) || reward < 0 || reward > 1000000) throw new HttpError(400, 'Enter a valid reward.');
  if (!Number.isFinite(max_completions) || max_completions < 0) throw new HttpError(400, 'Enter a valid completion limit.');
  if (url && !/^https?:\/\//i.test(url)) throw new HttpError(400, 'The link must start with https://');

  let chat_id = '';
  let timer_seconds = 10;
  if (verify_type === 'auto') {
    const chat = tgApi.normalizeChat(b.chat_id);
    if (chat === null) {
      throw new HttpError(400, 'Enter the channel or group as @username (private chats need their numeric ID).');
    }
    try {
      const me = await tgApi.getChatMember(chat, state.bot.id);
      if (!['administrator', 'creator'].includes(me.status)) {
        throw new HttpError(400, 'Make the bot an admin in that channel or group first.');
      }
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, "The bot can't access that channel or group. Add it as an admin, then try again.");
    }
    chat_id = String(chat);
  } else {
    if (!url) throw new HttpError(400, 'Add the link users should open for this task.');
    timer_seconds = Math.round(Number(b.timer_seconds));
    if (!Number.isFinite(timer_seconds) || timer_seconds < 3 || timer_seconds > 86400) {
      throw new HttpError(400, 'Countdown must be between 3 and 86400 seconds.');
    }
  }
  return {
    title, description, reward, url, verify_type, chat_id, timer_seconds, active,
    sort_order: Number.isFinite(Number(b.sort_order)) ? Math.max(0, Math.floor(Number(b.sort_order))) : 0,
    max_completions,
    // Always computed from the link/verify type — never taken from the request body,
    // so admins can't set it directly and it can't drift out of sync with the link.
    category: svc.categorizeTask({ verify_type, url })
  };
}

router.get('/tasks', wrap(async (req, res) => {
  const { rows } = await pool.query(`
    SELECT t.*,
      (SELECT COUNT(*) FROM task_submissions s WHERE s.task_id = t.id AND s.status = 'approved') AS completed
    FROM tasks t
    ORDER BY t.sort_order ASC, t.id ASC
  `);
  res.json(rows);
}));

router.post('/tasks', wrap(async (req, res) => {
  const t = await validateTask(req.body || {});
  const { rows } = await pool.query(
    `INSERT INTO tasks (title, description, reward, url, verify_type, chat_id, timer_seconds, active, sort_order, max_completions, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
       COALESCE((SELECT MAX(sort_order) + 1 FROM tasks), 1), $9, $10)
     RETURNING id`,
    [t.title, t.description, t.reward, t.url, t.verify_type, t.chat_id, t.timer_seconds, t.active, t.max_completions, t.category]
  );
  res.json({ id: rows[0].id });
}));

router.put('/tasks/:id', wrap(async (req, res) => {
  const t = await validateTask(req.body || {});
  const id = parseInt(req.params.id, 10);
  if (!id) throw new HttpError(404, 'Task not found.');
  const r = await pool.query(
    `UPDATE tasks
        SET title=$1, description=$2, reward=$3, url=$4, verify_type=$5, chat_id=$6,
            timer_seconds=$7, active=$8, sort_order=$9, max_completions=$10, category=$11
      WHERE id=$12`,
    [t.title, t.description, t.reward, t.url, t.verify_type, t.chat_id, t.timer_seconds, t.active, t.sort_order, t.max_completions, t.category, id]
  );
  if (!r.rowCount) throw new HttpError(404, 'Task not found.');
  res.json({ ok: true });
}));

router.post('/tasks/reorder', wrap(async (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((id) => parseInt(id, 10)).filter(Boolean)
    : [];
  if (!ids.length) throw new HttpError(400, 'No task order was provided.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id FROM tasks ORDER BY sort_order ASC, id ASC');
    const existingIds = existing.rows.map(r => Number(r.id));
    const unique = [...new Set(ids)];
    const ordered = unique.concat(existingIds.filter(id => !unique.includes(id)));

    for (let i = 0; i < ordered.length; i++) {
      await client.query('UPDATE tasks SET sort_order=$1 WHERE id=$2', [i + 1, ordered[i]]);
    }
    await client.query('COMMIT');
    res.json({ ok: true, order: ordered });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}));

router.delete('/tasks/:id', wrap(async (req, res) => {
  await pool.query('DELETE FROM tasks WHERE id = $1', [parseInt(req.params.id, 10)]);
  res.json({ ok: true });
}));

// Campaign Point admin adjustments; amount may be positive (add) or negative (deduct).
router.post('/users/:id/campaign-points',wrap(async(req,res)=>{const amount=Math.trunc(Number((req.body||{}).amount));if(!Number.isSafeInteger(amount)||amount===0)throw new HttpError(400,'Enter a non-zero whole number of points.');const r=await pool.query('UPDATE users SET campaign_points=campaign_points+$1 WHERE id=$2 AND campaign_points+$1>=0 RETURNING campaign_points',[amount,req.params.id]);if(!r.rowCount)throw new HttpError(400,'User not found or deduction exceeds their balance.');res.json({campaign_points:Number(r.rows[0].campaign_points)});}));

// ---------- Withdrawals ----------
router.get('/withdrawals', wrap(async (req, res) => {
  const status = ['pending', 'paid', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const { rows } = await pool.query(
    `SELECT w.id, w.amount, COALESCE(w.fee,0) AS fee, COALESCE(w.payout_amount,w.amount) AS payout_amount, w.currency, w.address, w.status, w.payout_state, w.tx_hash, w.note, w.created_at AS date,
            u.id AS user_id, u.first_name, u.last_name, u.username, u.banned
       FROM withdrawals w JOIN users u ON u.id = w.user_id
      WHERE w.status = $1 ORDER BY w.id ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 50`,
    [status]
  );
  res.json(rows.map((r) => ({ ...r, name: svc.displayName({ ...r, id: r.user_id }) })));
}));

router.post('/withdrawals/:id/send', wrap(async (req, res) => {
  await svc.sendPayoutNow(parseInt(req.params.id, 10));
  res.json({ ok: true });
}));

router.post('/withdrawals/:id/approve', wrap(async (req, res) => {
  res.json(await svc.approveWithdrawal(parseInt(req.params.id, 10), req.user.id));
}));

router.post('/withdrawals/:id/paid', wrap(async (req, res) => {
  await svc.processWithdrawal(parseInt(req.params.id, 10), 'paid', req.user.id);
  res.json({ ok: true });
}));

router.post('/withdrawals/:id/reject', wrap(async (req, res) => {
  await svc.processWithdrawal(parseInt(req.params.id, 10), 'rejected', req.user.id);
  res.json({ ok: true });
}));

// ---------- Users ----------
const USER_SELECT = `
  SELECT u.id, u.first_name, u.last_name, u.username, u.balance, u.campaign_points, u.created_at, u.wallet_address, u.level_override, u.banned,
         CASE WHEN EXISTS (SELECT 1 FROM admin_users a WHERE a.user_id=u.id) OR u.id = ANY($1::bigint[]) THEN true ELSE false END AS is_admin,
         (SELECT COUNT(*) FROM referrals r WHERE r.referrer_id = u.id AND r.status = 'completed') AS referrals
    FROM users u`;

router.get('/users', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^@/, '');
  let result;
  if (/^\d{3,}$/.test(q)) {
    result = await pool.query(`${USER_SELECT} WHERE u.id = $2`, [require('./srv-config').ADMIN_IDS, q]);
  } else if (q) {
    result = await pool.query(
      `${USER_SELECT} WHERE u.username ILIKE $2 OR u.first_name ILIKE $2 ORDER BY u.created_at DESC LIMIT 20`,
      [require('./srv-config').ADMIN_IDS, '%' + q + '%']
    );
  } else {
    result = await pool.query(`${USER_SELECT} ORDER BY u.created_at DESC LIMIT 20`, [require('./srv-config').ADMIN_IDS]);
  }
  res.json(result.rows.map((r) => ({ ...r, name: svc.displayName(r) })));
}));

router.post('/users/:id/ban', wrap(async (req,res)=>{ const banned=await svc.setUserBanned(req.params.id, (req.body||{}).banned!==false); res.json({banned}); }));

router.post('/users/:id/level', wrap(async (req, res) => {
  const level = await svc.setUserLevel(req.params.id, (req.body || {}).level);
  res.json({ level });
}));

router.get('/admins', wrap(async (req, res) => {
  const envIds = require('./srv-config').ADMIN_IDS;
  const { rows } = await pool.query(`SELECT a.user_id, a.created_at, u.username, u.first_name, u.last_name FROM admin_users a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC`);
  res.json({ env_ids: envIds, admins: rows.map(r => ({...r, id:r.user_id, name:svc.displayName(r)})) });
}));

router.post('/admins', wrap(async (req, res) => {
  await svc.addAdmin((req.body || {}).id, req.user.id);
  res.json({ ok:true });
}));

router.post('/admins/:id/remove', wrap(async (req, res) => {
  await svc.removeAdmin(req.params.id);
  res.json({ ok:true });
}));

router.post('/users/:id/balance', wrap(async (req, res) => {
  const amount = round4(Number((req.body || {}).amount));
  const note = String((req.body || {}).note || '').trim().slice(0, 80);
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1000000) {
    throw new HttpError(400, 'Enter an amount greater than 0.');
  }
  const balance = await svc.adjustBalance(req.params.id, amount, note);
  res.json({ balance });
}));

// ---------- Required channels (the join gate) ----------
async function validateChannel(b) {
  const chat = tgApi.normalizeChat(b.chat_id);
  if (chat === null) {
    throw new HttpError(400, 'Enter the channel or group as @username (private ones need their numeric ID).');
  }
  let info;
  try {
    const me = await tgApi.getChatMember(chat, state.bot.id);
    if (!['administrator', 'creator'].includes(me.status)) {
      throw new HttpError(400, 'Make the bot an admin in that channel or group first.');
    }
    info = await tgApi.getChat(chat);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "The bot can't access that channel or group. Add it as an admin, then try again.");
  }
  const title = String(b.title || '').trim().slice(0, 80) || info.title || String(chat);
  let url = String(b.url || '').trim().slice(0, 300);
  if (!url && typeof chat === 'string') url = 'https://t.me/' + chat.slice(1);
  if (!/^https?:\/\//i.test(url)) throw new HttpError(400, 'Add the join link (required for private channels). It must start with https://');
  return { title, chat_id: String(chat), url, active: b.active !== false };
}

router.get('/channels', wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM channels ORDER BY id');
  const out = await Promise.all(rows.map(async (ch) => {
    let bot_ok = false;
    try {
      const m = await tgApi.getChatMember(ch.chat_id, state.bot.id);
      bot_ok = ['administrator', 'creator'].includes(m.status);
    } catch (e) { /* bot not in the chat */ }
    return { ...ch, bot_ok };
  }));
  res.json(out);
}));

router.post('/channels', wrap(async (req, res) => {
  const c = await validateChannel(req.body || {});
  const { rows } = await pool.query(
    'INSERT INTO channels (title, chat_id, url, active) VALUES ($1, $2, $3, $4) RETURNING id',
    [c.title, c.chat_id, c.url, c.active]
  );
  svc.clearGateCache();
  res.json({ id: rows[0].id });
}));

router.put('/channels/:id', wrap(async (req, res) => {
  const c = await validateChannel(req.body || {});
  const r = await pool.query(
    'UPDATE channels SET title = $1, chat_id = $2, url = $3, active = $4 WHERE id = $5',
    [c.title, c.chat_id, c.url, c.active, parseInt(req.params.id, 10)]
  );
  if (!r.rowCount) throw new HttpError(404, 'Channel not found.');
  svc.clearGateCache();
  res.json({ ok: true });
}));

router.delete('/channels/:id', wrap(async (req, res) => {
  await pool.query('DELETE FROM channels WHERE id = $1', [parseInt(req.params.id, 10)]);
  svc.clearGateCache();
  res.json({ ok: true });
}));

// Lets a user save a different wallet (support case).
router.post('/users/:id/wallet/reset', wrap(async (req, res) => {
  const r = await pool.query(
    `UPDATE users SET wallet_address = NULL, wallet_connected_at = NULL WHERE id = $1`,
    [req.params.id]
  );
  if (!r.rowCount) throw new HttpError(404, 'User not found.');
  res.json({ ok: true });
}));

// ---------- Live support inbox ----------
router.get('/support/chats',wrap(async(req,res)=>{
 const {rows}=await pool.query(`SELECT u.id AS user_id,COALESCE(NULLIF(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.username,'User') AS name,u.username,MAX(m.created_at) AS last_message,COUNT(*) FILTER (WHERE m.sender='user' AND m.read_at IS NULL) AS unread,(SELECT message FROM support_messages x WHERE x.user_id=u.id ORDER BY x.id DESC LIMIT 1) AS preview FROM support_messages m JOIN users u ON u.id=m.user_id GROUP BY u.id,u.first_name,u.last_name,u.username ORDER BY last_message DESC LIMIT 100`); res.json(rows);
}));
router.get('/support/chats/:id',wrap(async(req,res)=>{
 const id=String(req.params.id); await pool.query(`UPDATE support_messages SET read_at=now() WHERE user_id=$1 AND sender='user' AND read_at IS NULL`,[id]); const {rows}=await pool.query(`SELECT id,sender,message,created_at FROM support_messages WHERE user_id=$1 ORDER BY id DESC LIMIT 150`,[id]); res.json(rows.reverse());
}));
router.post('/support/chats/:id',wrap(async(req,res)=>{
 const id=String(req.params.id),message=String((req.body||{}).message||'').trim(); if(!/^\d{1,20}$/.test(id)||!message||message.length>2000) throw new HttpError(400,'Enter a valid user and message.');
 const {rows}=await pool.query(`INSERT INTO support_messages(user_id,sender,message) VALUES($1,'admin',$2) RETURNING id,sender,message,created_at`,[id,message]); res.json(rows[0]);
}));

// ---------- Broadcast ----------
router.post('/broadcast', wrap(async (req, res) => {
  const body = req.body || {};
  const text = String(body.text || '').trim();
  const photo_url = String(body.photo_url || '').trim().slice(0, 1000);

  if (!text) throw new HttpError(400, 'Write a message first.');
  if (text.length > 3500) throw new HttpError(400, 'Message is too long (max 3500 characters).');
  if (photo_url && !/^https?:\/\//i.test(photo_url)) {
    throw new HttpError(400, 'Photo URL must start with http:// or https://');
  }

  let buttons = [];
  try {
    buttons = Array.isArray(body.buttons) ? body.buttons : [];
  } catch (_) { buttons = []; }

  if (buttons.length > 5) throw new HttpError(400, 'Maximum 5 inline buttons.');
  buttons = buttons.map((b) => ({
    text: String(b && b.text || '').trim().slice(0, 64),
    url: String(b && b.url || '').trim().slice(0, 500)
  })).filter((b) => b.text && /^https?:\/\//i.test(b.url));

  const { rows } = await pool.query(
    'INSERT INTO broadcasts (text, photo_url, buttons, created_by) VALUES ($1, $2, $3::jsonb, $4) RETURNING id',
    [text, photo_url, JSON.stringify(buttons), req.user.id]
  );
  svc.runBroadcast(rows[0].id, text, photo_url, buttons);
  res.json({ id: rows[0].id });
}));

router.get('/broadcasts', wrap(async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, text, photo_url, buttons, total, sent, failed, status, created_at AS date FROM broadcasts ORDER BY id DESC LIMIT 10'
  );
  res.json(rows);
}));

module.exports = router;
