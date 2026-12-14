import { api } from "./web-api.js";
import { tap, haptic, notify, openAny, confirmBox } from "./web-telegram.js";
import { esc, pageTop, fail } from "./web-utils.js";

export default {
 async render(el) {
  let wallet=await api.campaignPoints();
  let invoicePoll=null;
  const stopPoll=()=>{if(invoicePoll){clearInterval(invoicePoll);invoicePoll=null;}};
  const drawHome=()=>{stopPoll();
   el.innerHTML=`<section class="page campaign-page">${pageTop("Create Campaign","Buy Campaign Points and launch tasks on NexBit")}<div class="body">
    <div class="card"><div class="hint">AVAILABLE CAMPAIGN POINTS</div><div style="font-size:30px;font-weight:800;margin:6px 0" id="cp-balance">${Number(wallet.balance).toLocaleString()} CP</div>
    <div class="hint">10 Campaign Points = $${Number(wallet.usd_per_10||0.1).toFixed(2)}</div><div class="acts" style="margin-top:12px"><button class="btn sm" id="topup">Topup CP</button><button class="btn sm ghost" id="transfer">Transfer CP</button><button class="btn sm ghost" id="create">Create Task Order</button></div></div>
    <div class="card"><b>How Campaign Points work</b><p class="hint">Buy points with USDT through OxaPay. Creating a task costs 10 CP for every user you want to reach. Your points are deducted only after you confirm the task order.</p></div>
    <div class="card"><b>Recent top-ups</b><div id="orders" class="hint">Loading…</div></div>
   </div></section>`;
   el.querySelector('#topup').onclick=()=>{tap();drawTopup();};el.querySelector('#transfer').onclick=()=>{tap();drawTransfer();};el.querySelector('#create').onclick=()=>{tap();drawTask();};
   loadOrders();
  };
  async function refresh(){wallet=await api.campaignPoints();const b=el.querySelector('#cp-balance');if(b)b.textContent=Number(wallet.balance).toLocaleString()+' CP';}
  async function loadOrders(){try{const rows=await api.campaignOrders();const box=el.querySelector('#orders');if(!box)return;box.innerHTML=rows.length?rows.map(o=>`<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b>${esc(o.order_id)}</b><div class="hint">${Number(o.points).toLocaleString()} CP · $${Number(o.amount_usd).toFixed(2)}</div></div><span class="badge ${o.status==='paid'?'b-ok':'b-pend'}">${esc(o.status)}</span>${o.status==='pending'&&o.payment_url?`<button class="btn sm" data-view-order="${esc(o.order_id)}">View Payment</button>`:''}</div>`).join(''):'No top-ups yet.';box.querySelectorAll('[data-view-order]').forEach(b=>b.onclick=()=>{tap();const order=rows.find(x=>x.order_id===b.dataset.viewOrder);if(order)drawInvoice(order);});}catch(e){const b=el.querySelector('#orders');if(b)b.textContent=e.message;}}
  function drawInvoice(order){
   stopPoll();
   const expired=String(order.status).toLowerCase()==='expired';
   const paid=String(order.status).toLowerCase()==='paid';
   el.innerHTML=`<section class="page campaign-page">${pageTop('Payment Invoice', 'Complete your Campaign Points payment')}<div class="body">
    <div class="card" style="text-align:center;padding:24px 18px;background:linear-gradient(145deg,rgba(16,42,74,.98),rgba(5,13,27,.98));border:1px solid rgba(49,190,255,.42);box-shadow:0 0 28px rgba(0,174,255,.15)">
     <div class="hint">SEND THIS AMOUNT</div><div style="font-size:clamp(38px,11vw,54px);font-weight:900;letter-spacing:-1px;margin:12px 0;color:#66d9ff">$${Number(order.amount_usd).toFixed(6)}</div><div style="font-weight:700;color:#a9ddf4">USD · approximately the same USDT amount</div>
     <div style="font-size:18px;font-weight:800">${Number(order.points).toLocaleString()} Campaign Points</div>
     <div class="hint" style="margin-top:8px">Payment currency: USDT</div>
     <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px;text-align:left">
      <div class="info"><small class="hint">INVOICE ID</small><div style="font-weight:700;overflow-wrap:anywhere">${esc(order.order_id)}</div></div>
      <div class="info"><small class="hint">STATUS</small><div id="invoice-status" style="font-weight:800">${paid?'PAID':expired?'EXPIRED':'PENDING'}</div></div>
      <div class="info"><small class="hint">POINTS TO RECEIVE</small><div style="font-weight:700">${Number(order.points).toLocaleString()} CP</div></div>
      <div class="info"><small class="hint">PAYMENT NETWORK</small><div style="font-weight:700">USDT supported network</div></div>
     </div>
    </div>
    <div class="card"><p class="hint">Send the exact amount shown above through OxaPay. Your Campaign Points will be credited automatically after OxaPay confirms the payment.</p>
     <button class="btn" id="open-invoice" ${expired||paid?'disabled':''}>Open Invoice Link ↗</button>
     <button class="btn ghost" id="verify-invoice" ${expired||paid?'disabled':''}>Verify Payment</button>
     <div class="hint" id="invoice-message" style="margin-top:12px">${paid?'Payment confirmed. Your Campaign Points have been credited.':expired?'This invoice has expired. Please create a new invoice.':'Tap Verify Payment after sending USDT. This page will also check automatically.'}</div>
     <button class="btn ghost" id="invoice-back">Back to Campaigns</button>
    </div>
   </div></section>`;
   const statusEl=el.querySelector('#invoice-status'),messageEl=el.querySelector('#invoice-message');
   const setState=(state)=>{if(statusEl)statusEl.textContent=state.toUpperCase();if(state==='paid'){if(messageEl)messageEl.textContent='Payment confirmed! '+Number(order.points).toLocaleString()+' Campaign Points have been credited.';el.querySelector('#open-invoice').disabled=true;el.querySelector('#verify-invoice').disabled=true;stopPoll();refresh().catch(()=>{});}else if(state==='expired'){if(messageEl)messageEl.textContent='This invoice has expired. Do not send funds to it. Create a new invoice to continue.';el.querySelector('#open-invoice').disabled=true;el.querySelector('#verify-invoice').disabled=true;stopPoll();}};
   el.querySelector('#open-invoice').onclick=()=>{tap();if(!openAny(order.payment_url))notify('Unable to open the OxaPay invoice link.');};
   const verify=async()=>{const btn=el.querySelector('#verify-invoice');if(!btn||btn.disabled)return;btn.disabled=true;const old=btn.textContent;btn.textContent='Checking…';try{const r=await api.verifyCampaignOrder(order.order_id);if(r.status==='paid'||r.status==='expired')setState(r.status);else if(messageEl)messageEl.textContent='Payment not confirmed yet. Current invoice status: '+String(r.status||'pending')+'.';}catch(e){if(messageEl)messageEl.textContent=e.message||'Could not verify right now. Try again.';}finally{if(btn&&!['paid','expired'].includes(String(statusEl?.textContent||'').toLowerCase())){btn.disabled=false;btn.textContent=old;}}};
   el.querySelector('#verify-invoice').onclick=()=>{tap();verify();};el.querySelector('#invoice-back').onclick=async()=>{await refresh();drawHome();};
   if(!paid&&!expired){invoicePoll=setInterval(verify,10000);verify();}
  }
  function drawTopup(){stopPoll();el.innerHTML=`<section class="page campaign-page">${pageTop('Topup Campaign Points','Pay securely with USDT via OxaPay')}<div class="body"><div class="card"><div class="hint">Current balance</div><h2>${Number(wallet.balance).toLocaleString()} CP</h2><label>How many Campaign Points do you want to buy?</label><input id="points" type="number" min="10" step="10" placeholder="e.g. 1000"><div class="info" id="price" style="margin-top:12px">Amount: $0.00</div><p class="hint">Rate: 10 CP = $${Number(wallet.usd_per_10||0.1).toFixed(2)}. Minimum purchase: 10 CP.</p><button class="btn" id="proceed">Proceed to Payment</button><button class="btn ghost" id="back">Back</button></div></div></section>`;
   const inp=el.querySelector('#points');inp.oninput=()=>{const n=Math.floor(Number(inp.value)||0);el.querySelector('#price').textContent='Amount: $'+(n>=0?(n/10*Number(wallet.usd_per_10||0.1)).toFixed(2):'0.00');};
   el.querySelector('#back').onclick=drawHome;el.querySelector('#proceed').onclick=async()=>{const points=Math.floor(Number(inp.value));if(!Number.isSafeInteger(points)||points<10)return notify('Enter at least 10 points.');const btn=el.querySelector('#proceed');btn.disabled=true;try{const invoice=await api.topupCampaignPoints(points);drawInvoice(invoice);}catch(e){fail(e);btn.disabled=false;}};
  }
  function drawTransfer(){stopPoll();el.innerHTML=`<section class="page campaign-page">${pageTop('Transfer Campaign Points','Send CP to another NexBit user')}<div class="body"><div class="card"><label>Recipient Telegram User ID</label><input id="recipient" inputmode="numeric" placeholder="e.g. 123456789"><label>Campaign Points</label><input id="amount" type="number" min="1" step="1" placeholder="Amount"><button class="btn" id="send">Transfer CP</button><button class="btn ghost" id="back">Back</button></div></div></section>`;el.querySelector('#back').onclick=drawHome;el.querySelector('#send').onclick=async()=>{const id=el.querySelector('#recipient').value.trim(),n=Math.floor(Number(el.querySelector('#amount').value));if(!id||!Number.isSafeInteger(n)||n<1)return notify('Enter a valid user ID and points amount.');if(!(await confirmBox(`Transfer ${n} CP to Telegram user ${id}?`)))return;try{await api.transferCampaignPoints(id,n);haptic('success');notify('Campaign Points transferred.');await refresh();drawHome();}catch(e){fail(e);}};}
  function drawTask(){stopPoll();el.innerHTML=`<section class="page campaign-page">${pageTop('Create Task Order','Your task will appear in the NexBit Tasks page')}<div class="body"><div class="card"><div class="hint">Available: ${Number(wallet.balance).toLocaleString()} CP</div><label>Task type</label><select id="type"><option value="external">External link</option><option value="telegram">Telegram channel / group</option><option value="telegram_bot">Telegram bot link</option></select><label>Task name</label><input id="title" maxlength="100" placeholder="e.g. Join our community"><label>Task link</label><input id="url" placeholder="@username or https://t.me/username"><div id="private-wrap" hidden><label>Private channel/group numeric chat ID (required for private links)</label><input id="chat" placeholder="-1001234567890"></div><label>How many users do you need?</label><input id="users" type="number" min="1" step="1" placeholder="e.g. 100"><div class="info" id="cost">Required: 0 CP</div><p class="hint">Cost: 10 CP per requested user. Telegram channel/group tasks use automatic membership verification. External and bot links use timed verification.</p><button class="btn" id="submit">Create Task</button><button class="btn ghost" id="back">Back</button></div></div></section>`;
   const type=el.querySelector('#type'),url=el.querySelector('#url'),users=el.querySelector('#users');const update=()=>{el.querySelector('#private-wrap').hidden=type.value!=='telegram';el.querySelector('#cost').textContent='Required: '+(Math.max(0,Math.floor(Number(users.value)||0)*10)).toLocaleString()+' CP';};type.onchange=update;users.oninput=update;update();el.querySelector('#back').onclick=drawHome;el.querySelector('#submit').onclick=async()=>{const n=Math.floor(Number(users.value)),payload={task_type:type.value,title:el.querySelector('#title').value.trim(),url:url.value.trim(),users:n,chat_id:el.querySelector('#chat').value.trim()};if(!payload.title||!payload.url||!Number.isSafeInteger(n)||n<1)return notify('Complete all task details.');const cost=n*10;if(wallet.balance<cost)return notify('Insufficient Campaign Points. Please top up first.');if(!(await confirmBox(`Create this task for ${n} users? ${cost} Campaign Points will be deducted.`)))return;try{const r=await api.createCampaignTask(payload);wallet.balance=r.balance;haptic('success');notify(`Task #${r.task_id} created. ${cost} CP deducted.`);drawHome();}catch(e){fail(e);}};
  }
  drawHome();
 }
};
