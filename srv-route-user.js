const express = require('express');
const crypto = require('crypto');
const { pool, getSettings, tx } = require('./srv-db');
const { requireAuth, requireGate } = require('./srv-auth');
const svc = require('./srv-services');
const tgApi = require('./srv-telegram');
const { PUBLIC_URL, state } = require('./srv-config');
const { HttpError, wrap } = require('./srv-errors');

const router = express.Router();
router.use(requireAuth);

// The Mini App calls this first. It always does a live check, and pays a pending referral
// as soon as the user is in every required channel.
router.get('/gate', wrap(async (req, res) => {
  if (req.isAdmin) return res.json({ passed: true, channels: [] });
  res.json(await svc.checkGate(req.user.id, { force: true }));
}));

// Everything below needs the user to be in all required channels.
router.use(requireGate);

router.get('/me', wrap(async (req,res)=>{
  const s=await getSettings();
  const ref=await pool.query(`SELECT COUNT(*) AS n,COALESCE(SUM(reward),0) AS earned FROM referrals WHERE referrer_id=$1 AND status='completed'`,[req.user.id]);
  const tasks=await pool.query(`SELECT COUNT(*) AS n FROM task_submissions WHERE user_id=$1 AND status='approved'`,[req.user.id]);
  const total=await pool.query(`SELECT COALESCE(SUM(amount),0) AS n FROM transactions WHERE user_id=$1 AND amount>0`,[req.user.id]);
  const referrals=Number(ref.rows[0].n); const level=Math.max(0, Number(req.user.level_override ?? Math.floor(referrals/100))); const next=(level+1)*100;
  const wallet=req.user.gpx_wallet_address || await svc.ensureGpxWallet(req.user.id);
  const ads=await svc.adStatus(req.user.id);const checked=await pool.query('SELECT 1 FROM daily_checkins WHERE user_id=$1 AND checkin_date=CURRENT_DATE',[req.user.id]);
  res.json({id:req.user.id,name:svc.displayName(req.user),first_name:req.user.first_name,username:req.user.username,balance:Number(req.user.balance),usdt_balance:Number(req.user.usdt_balance||0),bnb_balance:Number(req.user.bnb_balance||0),bnb_per_1000_nxb:s.bnb_per_1000_nxb,daily_checkin_reward:s.daily_checkin_reward,checked_in_today:!!checked.rowCount,min_conversion_gpx:s.min_conversion_gpx,referrals,is_admin:req.isAdmin,created_at:req.user.created_at,referral_link:`https://t.me/${state.bot.username}?startapp=ref${req.user.id}`,wallet_address:req.user.wallet_address||null,gpx_wallet_address:wallet,notifications_enabled:req.user.notifications_enabled!==false,level,level_progress:level>=10?100:(referrals%100),next_level_referrals:next,total_earned:Number(total.rows[0].n),tasks_completed:Number(tasks.rows[0].n),auto_payout:!!(s.payout_api_key&&s.payout_api_url),withdrawal_approval_required:s.withdrawal_approval_required!==false,referral_reward:s.referral_reward,min_withdraw:s.min_withdraw,max_withdraw:s.max_withdraw,withdrawals_per_day:s.withdrawals_per_day,ad_status:ads,automatic_ads_enabled:s.automatic_ads_enabled,withdrawals_enabled:s.withdrawals_enabled,support_telegram_link:s.support_telegram_link||''});
}));

// Campaign Points wallet and OxaPay top-ups.
router.get('/campaign-points', wrap(async (req,res)=>{
 const {rows}=await pool.query('SELECT campaign_points FROM users WHERE id=$1',[req.user.id]);
 const s=await getSettings();res.json({balance:Number(rows[0]?.campaign_points||0), points_per_user:10, usd_per_10:s.campaign_point_usd_per_10||0.1});
}));
router.post('/campaign-points/topup', wrap(async(req,res)=>{
 const s=await getSettings(); if(!s.campaign_points_enabled) throw new HttpError(403,'Campaign Points top-ups are temporarily disabled.');
 if(!s.oxapay_api_key) throw new HttpError(503,'OxaPay is not configured yet.');
 const points=Math.floor(Number((req.body||{}).points));
 if(!Number.isSafeInteger(points)||points<10||points>10000000) throw new HttpError(400,'Enter at least 10 Campaign Points.');
 const amount=Number((points/10*s.campaign_point_usd_per_10).toFixed(6));
 const orderId=`NEXNET${req.user.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
 const callback=`${PUBLIC_URL || ''}/oxapay/webhook`;
 if(!/^https:\/\//i.test(callback)) throw new HttpError(503,'Public HTTPS URL is not configured for payment callbacks.');
 const r=await fetch('https://api.oxapay.com/v1/payment/invoice',{method:'POST',headers:{merchant_api_key:s.oxapay_api_key,'Content-Type':'application/json'},body:JSON.stringify({amount,currency:'USD',lifetime:30,fee_paid_by_payer:0, // Merchant absorbs OxaPay fees; payer is not charged extra.
 under_paid_coverage:0,to_currency:'USDT',auto_withdrawal:false,mixed_payment:true,order_id:orderId,description:`Nex Blockchain Campaign Points: ${points}`,thanks_message:'Thank you for purchasing NEX Campaign Points',callback_url:callback,sandbox:false}),signal:AbortSignal.timeout(20000)});
 const data=await r.json().catch(()=>({})); const d=data.data||{};
 const paymentUrl=String(d.payment_url||'').trim();
 let safePaymentUrl='';
 try { const parsed=new URL(paymentUrl); if(parsed.protocol==='https:') safePaymentUrl=parsed.toString(); } catch (_) {}
 if(!r.ok||Number(data.status)!==200||!safePaymentUrl||!d.track_id) throw new HttpError(502,data.message||data.error||'OxaPay could not create the invoice.');
 await pool.query("INSERT INTO campaign_orders(user_id,order_id,track_id,points,amount_usd,payment_url,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '30 minutes')",[req.user.id,orderId,String(d.track_id),points,amount,safePaymentUrl]);
 res.json({order_id:orderId,track_id:String(d.track_id),points,amount_usd:amount,payment_url:safePaymentUrl});
}));
router.get('/campaign-points/orders',wrap(async(req,res)=>{const {rows}=await pool.query('SELECT order_id,points,amount_usd,status,payment_url,created_at,expires_at FROM campaign_orders WHERE user_id=$1 ORDER BY id DESC LIMIT 20',[req.user.id]);res.json(rows);}));
router.post('/campaign-points/orders/:orderId/verify',wrap(async(req,res)=>{
 const s=await getSettings(); if(!s.oxapay_api_key) throw new HttpError(503,'OxaPay is not configured.');
 const q=await pool.query('SELECT * FROM campaign_orders WHERE order_id=$1 AND user_id=$2',[String(req.params.orderId),req.user.id]);
 if(!q.rowCount) throw new HttpError(404,'Invoice not found.');
 let order=q.rows[0]; if(order.status==='paid'||order.status==='expired') return res.json({status:order.status,points:order.points});
 let status='';
 try {
   const r=await fetch('https://api.oxapay.com/v1/payment/'+encodeURIComponent(String(order.track_id)),{method:'GET',headers:{merchant_api_key:s.oxapay_api_key,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000)});
   const data=await r.json().catch(()=>({})); status=String(data.data?.status||data.status_text||'').toLowerCase();
   if(!r.ok||Number(data.status)!==200) throw new Error(data.message||'Unable to check invoice status.');
 } catch(e) { if(e instanceof HttpError) throw e; throw new HttpError(502,'Could not verify with OxaPay. Please try again.'); }
 if(status==='paid'||status==='manual_accept') {
   await tx(async(c)=>{const lock=await c.query('SELECT * FROM campaign_orders WHERE id=$1 FOR UPDATE',[order.id]);if(lock.rows[0].status!=='paid'){await c.query("UPDATE campaign_orders SET status='paid',paid_at=now() WHERE id=$1",[order.id]);await c.query('UPDATE users SET campaign_points=campaign_points+$1 WHERE id=$2',[order.points,order.user_id]);await c.query("INSERT INTO transactions(user_id,amount,type,title,status) VALUES($1,$2,'campaign_topup',$3,'completed')",[order.user_id,order.points,`Campaign Points top-up (${order.order_id})`]);}});
   return res.json({status:'paid',points:order.points});
 }
 if(status==='expired'||status==='underpaid'||(order.expires_at&&new Date(order.expires_at).getTime()<=Date.now())) {
   await pool.query("UPDATE campaign_orders SET status='expired' WHERE id=$1 AND status<>'paid'",[order.id]);
   return res.json({status:'expired',points:order.points});
 }
 return res.json({status:status||'pending',points:order.points});
}));
router.post('/campaign-points/transfer',wrap(async(req,res)=>{
 const b=req.body||{},toId=String(b.user_id||'').trim(),points=Math.floor(Number(b.points));
 if(!/^\d{1,20}$/.test(toId)||!Number.isSafeInteger(points)||points<1) throw new HttpError(400,'Enter a valid recipient Telegram ID and points amount.');
 if(toId===String(req.user.id)) throw new HttpError(400,'You cannot transfer Campaign Points to yourself.');
 const client=await pool.connect();try{await client.query('BEGIN');const recipient=await client.query('SELECT id FROM users WHERE id=$1 AND banned=false',[toId]);if(!recipient.rowCount)throw new HttpError(404,'Recipient account not found.');const debit=await client.query('UPDATE users SET campaign_points=campaign_points-$1 WHERE id=$2 AND campaign_points >= $1 RETURNING campaign_points',[points,req.user.id]);if(!debit.rowCount)throw new HttpError(400,'Insufficient Campaign Points.');await client.query('UPDATE users SET campaign_points=campaign_points+$1 WHERE id=$2',[points,toId]);await client.query('INSERT INTO campaign_point_transfers(from_user_id,to_user_id,points) VALUES($1,$2,$3)',[req.user.id,toId,points]);await client.query('COMMIT');res.json({ok:true,balance:Number(debit.rows[0].campaign_points)});}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}));
router.post('/campaign-points/tasks',wrap(async(req,res)=>{
 const b=req.body||{},title=String(b.title||'').trim().slice(0,100),rawUrl=String(b.url||'').trim().slice(0,500),url=/^@?[A-Za-z0-9_]{5,32}$/.test(rawUrl)?'https://t.me/'+rawUrl.replace(/^@/,''):rawUrl,type=String(b.task_type||'');const users=Math.floor(Number(b.users));
 if(!title||!url||!['external','telegram','telegram_bot'].includes(type)||!Number.isSafeInteger(users)||users<1||users>100000)throw new HttpError(400,'Complete all task details correctly.');
 if(!/^https:\/\//i.test(url))throw new HttpError(400,'Enter a valid https:// link or Telegram username.');
 let verify='timer',chatId='';
 if(type==='telegram'){
   const privateId=String(b.chat_id||'').trim();
   if(privateId){if(!/^-?\d+$/.test(privateId))throw new HttpError(400,'Private channel ID must be numeric.');chatId=privateId;}
   else {const m=url.match(/^https:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,})\/?$/i);if(!m)throw new HttpError(400,'For Telegram auto-verification, use a public channel/group link or provide its numeric private channel ID.');chatId='@'+m[1];}
   // Do not accept paid orders for auto-verification unless Telegram confirms
   // the bot can actually inspect membership in the target chat.
   try {
     const chat = await tgApi.getChat(chatId);
     if (!['channel','supergroup','group'].includes(chat.type)) throw new Error('The Telegram target is not a supported group or channel.');
     if (!state.bot.id) throw new Error('The NexBit bot identity is unavailable.');
     const botMember = await tgApi.getChatMember(chat.id, state.bot.id);
     if (!['creator','administrator'].includes(botMember.status)) throw new Error('The bot is not an administrator in this chat.');
     chatId = String(chat.id);
   } catch (e) {
     console.warn('Campaign auto-verification preflight failed:', e.message);
     throw new HttpError(400, 'Auto-verification is not available for this group/channel. Make NexBit bot an administrator, check the public link or private chat ID, then try again. No Campaign Points were deducted.');
   }
   verify='auto';
 }
 const cost=users*10;const client=await pool.connect();let taskId;
 try{await client.query('BEGIN');const debit=await client.query('UPDATE users SET campaign_points=campaign_points-$1 WHERE id=$2 AND campaign_points >= $1 RETURNING campaign_points',[cost,req.user.id]);if(!debit.rowCount)throw new HttpError(400,'Not enough Campaign Points. Top up your balance first.');const ins=await client.query(`INSERT INTO tasks(title,description,reward,url,verify_type,timer_seconds,chat_id,active,sort_order,max_completions,category,owner_user_id) VALUES($1,'Campaign task',0,$2,$3,10,$4,true,COALESCE((SELECT MAX(sort_order)+1 FROM tasks),1),$5,$6,$7) RETURNING id`,[title,url,verify,chatId,users,type,req.user.id]);taskId=ins.rows[0].id;await client.query('INSERT INTO transactions(user_id,amount,type,title,status) VALUES($1,$2,\'campaign_task\',$3,\'completed\')',[req.user.id,-cost,`Created campaign task #${taskId}`]);await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 // Broadcast the new task to every user who has not blocked the bot.
 // Reuse the platform's tracked broadcast worker so Telegram rate limits and failures are handled.
 try {
   const publicUrl = String(PUBLIC_URL || '').trim();
   const message = `🚀 NEW CAMPAIGN TASK\n\n${title}\n👥 Users needed: ${users}\n🆔 Task ID: ${taskId}\n\nOpen NexBit and complete the task!`;
   const buttons = publicUrl ? [{ text: '🚀 Open NexBit', web_app_url: publicUrl }] : [];
   const broadcast = await pool.query(
     'INSERT INTO broadcasts (text, photo_url, buttons, created_by) VALUES ($1, $2, $3::jsonb, $4) RETURNING id',
     [message, '', JSON.stringify(buttons), req.user.id]
   );
   svc.runBroadcast(broadcast.rows[0].id, message, '', buttons);
 } catch (e) {
   console.error('Campaign task user broadcast could not be queued:', e.message);
 }
 const bal=await pool.query('SELECT campaign_points FROM users WHERE id=$1',[req.user.id]);res.json({ok:true,task_id:taskId,cost,balance:Number(bal.rows[0].campaign_points)});
}));

router.get('/ads/status', wrap(async (req,res)=>res.json(await svc.adStatus(req.user.id))));
router.post('/ads/start', wrap(async (req,res)=>res.json(await svc.startAd(req.user.id))));
router.post('/ads/reward', wrap(async (req,res)=>res.json(await svc.rewardAd(req.user.id,(req.body||{}).nonce))));

router.get('/history', wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.title, t.amount, t.status, t.type, t.created_at AS date,
            w.id AS withdrawal_id, w.address AS withdrawal_address, w.tx_hash AS withdrawal_tx_hash,
            w.payout_state AS withdrawal_payout_state, w.note AS withdrawal_note,
            w.amount AS withdrawal_requested_amount, w.fee AS withdrawal_fee, w.payout_amount AS withdrawal_payout_amount, w.currency AS withdrawal_currency
       FROM transactions t
       LEFT JOIN withdrawals w ON w.transaction_id = t.id
      WHERE t.user_id = $1
      ORDER BY t.id DESC LIMIT 100`,
    [req.user.id]
  );
  res.json(rows);
}));

router.get('/referrals',wrap(async(req,res)=>{const s=await getSettings();const totals=await pool.query(`SELECT COUNT(*) FILTER(WHERE status='completed') AS count,COUNT(*) FILTER(WHERE status='pending') AS pending,COALESCE(SUM(reward) FILTER(WHERE status='completed'),0) AS earned FROM referrals WHERE referrer_id=$1`,[req.user.id]);const recent=await pool.query(`SELECT u.first_name,u.last_name,u.username,u.id,r.status,r.created_at AS date FROM referrals r JOIN users u ON u.id=r.referred_id WHERE r.referrer_id=$1 ORDER BY r.created_at DESC LIMIT 10`,[req.user.id]);res.json({count:Number(totals.rows[0].count),pending:Number(totals.rows[0].pending),earned:Number(totals.rows[0].earned),reward:s.referral_reward,milestones:s.referral_milestones.map(m=>({...m,level:Math.floor(Number(m.referrals)/100)})),recent:recent.rows.map(r=>({name:svc.displayName(r),status:r.status,date:r.date}))});}));

router.get('/leaderboard',wrap(async(req,res)=>{const {rows}=await pool.query(`SELECT u.username,u.first_name,u.last_name,u.balance,(SELECT COUNT(*) FROM referrals r WHERE r.referrer_id=u.id AND r.status='completed') AS referrals FROM users u ORDER BY u.balance DESC LIMIT 20`);res.json(rows.map(r=>({...r,name:svc.displayName(r)})));}));
router.get('/promo-codes',wrap(async(req,res)=>{const {rows}=await pool.query(`SELECT code,reward,max_uses,uses FROM promo_codes WHERE active ORDER BY created_at DESC LIMIT 20`);res.json(rows);}));
router.post('/promo-codes/redeem',wrap(async(req,res)=>{res.json(await svc.redeemPromo(req.user.id,(req.body||{}).code));}));
router.post('/convert',wrap(async(req,res)=>{res.json(await svc.convertGpx(req.user.id,(req.body||{}).amount));}));
router.post('/daily-checkin',wrap(async(req,res)=>{res.json(await svc.claimDailyCheckin(req.user.id));}));
router.post('/gpx-wallet/generate',wrap(async(req,res)=>{res.json({address:await svc.generateGpxWallet(req.user.id)});}));
router.post('/gpx-wallet/revoke',wrap(async(req,res)=>{res.json({ok:await svc.revokeGpxWallet(req.user.id)});}));
router.get('/onchain/recipient',wrap(async(req,res)=>{res.json(await svc.getRecipientByGpxWallet(req.query.address));}));
router.post('/security/pin',wrap(async(req,res)=>{res.json({ok:await svc.setTransactionPin(req.user.id,(req.body||{}).pin,(req.body||{}).current_pin||'')});}));
router.get('/security',wrap(async(req,res)=>{res.json(await svc.hasPin(req.user.id));}));
router.post('/security/verify-pin',wrap(async(req,res)=>{res.json({ok:await svc.verifyTransactionPin(req.user.id,(req.body||{}).pin)});}));
router.post('/security/biometric/register',wrap(async(req,res)=>{res.json({ok:await svc.registerBiometric(req.user.id,(req.body||{}).token,(req.body||{}).pin)});}));
router.post('/security/biometric/verify',wrap(async(req,res)=>{res.json({ok:await svc.verifyBiometric(req.user.id,(req.body||{}).token)});}));
router.post('/security/biometric/revoke',wrap(async(req,res)=>{res.json({ok:await svc.revokeBiometric(req.user.id)});}));
router.post('/onchain/transfer',wrap(async(req,res)=>{const b=req.body||{};const security=b.security||{};if(security.type==='biometric')await svc.verifyBiometric(req.user.id,security.token);else await svc.verifyTransactionPin(req.user.id,security.pin);res.json(await svc.transferGpx(req.user.id,b.address,b.amount));}));
// Live support inbox: messages are persisted and visible to admins in the Admin Panel.
router.get('/support/chat',wrap(async(req,res)=>{
 const {rows}=await pool.query(`SELECT id,sender,message,created_at FROM support_messages WHERE user_id=$1 ORDER BY id DESC LIMIT 100`,[req.user.id]);
 await pool.query(`UPDATE support_messages SET read_at=now() WHERE user_id=$1 AND sender='admin' AND read_at IS NULL`,[req.user.id]);
 res.json(rows.reverse());
}));
router.post('/support/chat',wrap(async(req,res)=>{
 const message=String((req.body||{}).message||'').trim(); if(!message||message.length>2000) throw new HttpError(400,'Write a message (up to 2000 characters).');
 const {rows}=await pool.query(`INSERT INTO support_messages(user_id,sender,message) VALUES($1,'user',$2) RETURNING id,sender,message,created_at`,[req.user.id,message]); res.json(rows[0]);
}));

router.post('/support',wrap(async(req,res)=>{
  const q=String((req.body||{}).message||'').trim().slice(0,500);
  if(!q) throw new HttpError(400,'Enter a message.');
  const low=q.toLowerCase();
  let answer='Welcome to Nex Blockchain Support. I can explain your dashboard, NEX balance, BNB withdrawals, wallet, transfers, referrals, tasks, ads, Campaign Points, OxaPay top-ups, history, security PIN, and live admin support. Tell me which feature you need help with.';
  if(/withdraw|cash.?out|payout|fee/.test(low)) answer='Withdrawals are reviewed by an admin before payout. Open Wallet → Withdraw, connect your BNB BEP20 wallet, enter the amount and submit. Your request stays Processing until it is approved or rejected.';
  else if(/transfer|send gpx|onchain|pin|biometric/.test(low)) answer='For NEX transfers, open Onchain Transfer, enter the recipient NEX wallet and amount, verify the recipient profile, then confirm with your 4-digit Transaction PIN or enabled biometrics.';
  else if(/referr|invite/.test(low)) answer='Your referral reward is credited after the referred user completes the required referral conditions. A pending referral does not trigger the referrer notification yet.';
  else if(/campaign|campaign points|oxapay|top.?up/.test(low)) answer='Open Create Campaign. Top Up CP lets you buy Campaign Points with USDT through OxaPay; pending invoices remain available in Recent Top-ups so you can reopen the original payment link. Transfer CP sends points to another user. Create Task Order publishes a task and deducts 10 CP per requested user after confirmation.';
  else if(/convert|rate|usdt/.test(low)) answer='NEX conversion uses the rate configured by the administrator. Open Convert to see the current conversion requirements available to your account.';
  else if(/task|reward/.test(low)) answer='Open Tasks to see available tasks and their NEX rewards. Follow each task instructions and complete its verification step.';
  else if(/wallet|address/.test(low)) answer='Your payout wallet is your saved BNB BEP20 address. Your Nex wallet address is shown in the Wallet or Onchain Transfer section. Never share your PIN or recovery details.';
  else if(/history|transaction/.test(low)) answer='Open History to review your transactions. Campaign top-ups show their order ID, amount, points and payment status. Pending top-ups keep their payment link available until the invoice expires.';
  else if(/ads|watch/.test(low)) answer='Open Watch Ads and complete the rewarded ad. Your reward is credited only after the ad provider confirms completion. Daily limits and withdrawal requirements are controlled by the admin.';
  else if(/pin|security|biometric/.test(low)) answer='Open Security in your profile/settings to create or verify your transaction PIN and manage biometric verification. Never share your PIN with anyone, including support.';
  else if(/leaderboard|ranking|top users/.test(low)) answer='Open Leaderboard to view top users and referral rankings. Use the tabs at the top to switch between balance rankings and referrals.';
  else if(/promo|coupon|code/.test(low)) answer='Open Promo Code, enter an active code exactly as provided, and tap Redeem. If the code is expired, disabled or has reached its usage limit, the app will explain why it cannot be redeemed.';
  else if(/profile|account|settings|notification/.test(low)) answer='Open Profile to review your account details and available account controls. Notification preferences can be managed from the relevant profile/settings section.';
  else if(/dashboard|home|balance/.test(low)) answer='Your Dashboard is the home page. It shows your NEX balance, account activity and shortcuts to earning tasks, referrals, wallet, conversion, ads and other features.';
  else if(/channel|join|verification|gate/.test(low)) answer='Some features require joining the channels configured by Nex Blockchain. Open the access verification screen, join every listed channel, then tap Verify to unlock the app.';
  else if(/live chat|admin|human|agent/.test(low)) answer='Tap Live Chat with Admin in this support page to send a message directly to the Nex Blockchain Admin Panel. An admin can reply there and you will see the reply in this chat.';
  res.json({answer});
}));

router.post('/notifications',wrap(async(req,res)=>{res.json({enabled:await svc.setNotifications(req.user.id,(req.body||{}).enabled)});}));

// Tasks with this user's progress. chat_id is never sent to users. For a timer task the
// user is currently waiting on, remaining_seconds tells the client how much longer to count.
router.get('/tasks', wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT t.id, t.title, t.description, t.reward, t.url, t.verify_type, t.timer_seconds, t.max_completions, t.category,
            COALESCE(s.status, 'todo') AS raw_status,
            GREATEST(0, t.timer_seconds - EXTRACT(EPOCH FROM (now() - s.created_at)))::int AS remaining_seconds
       FROM tasks t
       LEFT JOIN LATERAL (
         SELECT status, created_at FROM task_submissions
          WHERE task_id = t.id AND user_id = $1
          ORDER BY (status = 'approved') DESC, (status = 'pending') DESC, id DESC LIMIT 1
       ) s ON true
      WHERE t.active ORDER BY t.sort_order, t.id`,
    [req.user.id]
  );
  res.json(rows.map((r) => ({
    id: r.id, title: r.title, description: r.description, reward: r.reward, url: r.url,
    verify_type: r.verify_type, timer_seconds: r.timer_seconds, max_completions: Number(r.max_completions || 0),
    category: r.category || 'external',
    status: r.raw_status === 'approved' ? 'done' : r.raw_status === 'pending' ? 'pending' : 'todo',
    remaining_seconds: r.raw_status === 'pending' ? r.remaining_seconds : null
  })));
}));

async function getTask(idParam, verifyType) {
  const id = parseInt(idParam, 10);
  if (!id) throw new HttpError(404, 'Task not found.');
  const { rows } = await pool.query('SELECT * FROM tasks WHERE id = $1 AND active', [id]);
  if (!rows.length) throw new HttpError(404, 'Task not found.');
  if (rows[0].verify_type !== verifyType) throw new HttpError(400, 'This task is checked a different way. Reload the page.');
  return rows[0];
}

// Timer task, step 1: the user tapped "Start" and (usually) opened the task's link. This
// starts the server-side clock; it's idempotent, so reopening the task never restarts it.
router.post('/tasks/:id/start', wrap(async (req, res) => {
  const task = await getTask(req.params.id, 'timer');
  const startedAt = await svc.startTimerTask(task, req.user.id);
  const remaining = Math.max(0, task.timer_seconds - Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  res.json({ remaining_seconds: remaining });
}));

// Auto-verify: the bot checks that the user is a member of the task's channel/group.
router.post('/tasks/:id/claim', wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) throw new HttpError(404, 'Task not found.');
  const { rows } = await pool.query('SELECT * FROM tasks WHERE id = $1 AND active', [id]);
  if (!rows.length) throw new HttpError(404, 'Task not found.');
  const task = rows[0];

  let balance;
  if (task.verify_type === 'auto') {
    let member;
    try {
      member = await tgApi.getChatMember(task.chat_id, req.user.id);
    } catch (e) {
      console.error(`Verification failed for task ${task.id}:`, e.message);
      throw new HttpError(503, "We couldn't check this task right now. Please try again later.");
    }
    const joined =
      ['creator', 'administrator', 'member'].includes(member.status) ||
      (member.status === 'restricted' && member.is_member);
    if (!joined) throw new HttpError(400, "We couldn't find you there yet. Join first, then tap Verify again.");
    balance = await svc.completeAutoTask(task, req.user.id);
  } else {
    balance = await svc.completeTimerTask(task, req.user.id);
  }
  res.json({ reward: task.reward, balance });
}));

// Saves the BNB BEP20 wallet address the user typed. Can only be set once; an admin can
// reset it in Users if the user made a mistake.
router.post('/wallet', wrap(async (req, res) => {
  const address = String((req.body || {}).address || '').trim().toLowerCase();
  if (!/^0x[a-fA-F0-9]{40}$/.test(address) || /^0x0{40}$/.test(address)) {
    throw new HttpError(400, 'That is not a valid BNB BEP20 wallet address.');
  }
  let r;
  try {
    r = await pool.query(
      `UPDATE users SET wallet_address = $1, wallet_connected_at = now()
        WHERE id = $2 AND wallet_address IS NULL RETURNING wallet_address`,
      [address, req.user.id]
    );
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'This wallet address is already linked to another account.');
    throw e;
  }
  if (!r.rowCount) throw new HttpError(409, 'Your wallet is already saved.');
  res.json({ wallet_address: r.rows[0].wallet_address });
}));

router.get('/withdrawals/:id/status', wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) throw new HttpError(404, 'Withdrawal not found.');
  const { rows } = await pool.query(
    `SELECT id, amount, fee, payout_amount, address, status, payout_state, tx_hash, note, created_at
       FROM withdrawals WHERE id = $1 AND user_id = $2`,
    [id, req.user.id]
  );
  if (!rows.length) throw new HttpError(404, 'Withdrawal not found.');
  const w = rows[0];
  res.json({
    id: w.id,
    amount: Number(w.amount),
    fee: Number(w.fee || 0),
    payout_amount: Number(w.payout_amount ?? w.amount),
    address: w.address,
    status: w.status,
    payout_state: w.payout_state,
    tx_hash: w.tx_hash || null,
    note: w.note || null,
    created_at: w.created_at
  });
}));

router.post('/withdrawals', wrap(async (req, res) => {
  const settings = await getSettings();
  if (settings.withdrawals_enabled === false) throw new HttpError(403, 'Withdrawals are temporarily disabled by the admin. Please try again later.');
  const b = req.body || {};
  const security = b.security || {};
  if (security.type === 'biometric') await svc.verifyBiometric(req.user.id, security.token);
  else await svc.verifyTransactionPin(req.user.id, security.pin);
  const result = await svc.createWithdrawal(req.user, b.amount);
  res.json({ ok: true, id: result.id, balance: result.balance, auto: result.auto, approval_required: result.approval_required });
}));

module.exports = router;
