const express = require('express');
const crypto = require('crypto');
const { pool, getSettings } = require('./srv-db');
const router = express.Router();
router.post('/webhook', express.raw({type:'application/json', limit:'100kb'}), async (req,res) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const data = JSON.parse(raw.toString('utf8'));
    const settings = await getSettings();
    const key = settings.oxapay_api_key;
    const signature = String(req.get('HMAC') || '').toLowerCase();
    if (!key || !signature) return res.status(400).send('Invalid signature');
    const expected = crypto.createHmac('sha512', key).update(raw).digest('hex');
    const a=Buffer.from(expected,'hex'), b=Buffer.from(signature,'hex');
    if (a.length!==b.length || !crypto.timingSafeEqual(a,b)) return res.status(400).send('Invalid signature');
    if (data.type !== 'invoice') return res.status(200).send('ok');
    const incomingStatus=String(data.status||'').toLowerCase();
    if (!['paid','manual_accept','expired','underpaid'].includes(incomingStatus)) return res.status(200).send('ok');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const q = await client.query('SELECT * FROM campaign_orders WHERE order_id=$1 AND track_id=$2 FOR UPDATE', [String(data.order_id||''), String(data.track_id||'')]);
      if (q.rowCount) {
        const order=q.rows[0];
        if (['paid','manual_accept'].includes(incomingStatus) && order.status !== 'paid') {
          await client.query("UPDATE campaign_orders SET status='paid',paid_at=now() WHERE id=$1",[order.id]);
          await client.query('UPDATE users SET campaign_points=campaign_points+$1 WHERE id=$2',[order.points,order.user_id]);
          await client.query("INSERT INTO transactions(user_id,amount,type,title,status) VALUES($1,$2,'campaign_topup',$3,'completed')",[order.user_id,order.points,`Campaign Points top-up (${order.order_id})`]);
        } else if (['expired','underpaid'].includes(incomingStatus) && order.status!=='paid') {
          await client.query("UPDATE campaign_orders SET status='expired' WHERE id=$1",[order.id]);
        }
      }
      await client.query('COMMIT');
    } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    return res.status(200).send('ok');
  } catch(e) { console.error('OxaPay webhook:',e.message); return res.status(400).send('Invalid callback'); }
});
module.exports = router;
