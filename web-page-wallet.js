import{api}from"./web-api.js";import{notify}from"./web-telegram.js";import{fail,esc}from"./web-utils.js";import{bottom}from"./web-page-dashboard.js";import{onActivity}from"./web-live.js";
export default{async render(el,{go}){
 const draw=async()=>{
  const [me,h]=await Promise.all([api.getMe(),api.getHistory()]);
  // Withdrawals show the final amount actually sent (payout_amount, after fees) —
  // matching the full History page — never the amount originally requested.
  const rowAmount=(x)=>x.type==="withdrawal"&&x.withdrawal_payout_amount!=null?Number(x.withdrawal_payout_amount):Math.abs(Number(x.amount||0));
  el.innerHTML=`<section class="page"><div class="top"><button class="page-back">‹</button><div class="top-copy"><h1>Wallet</h1></div></div><div class="body"><div class="walletbalance"><div><small>Total NXB Balance</small><strong>${Number(me.balance).toLocaleString()} NXB</strong><span>≈ $${(Number(me.balance)*0.0001).toFixed(2)} USD</span></div><div class="coin">G</div></div><div class="wallet-actions"><button data-go="convert">${"↔"}<b>Convert</b></button><button data-go="withdrawal">↓<b>Withdraw</b></button><button data-go="onchain">↗<b>Transfer</b></button></div><div class="card"><div class="sectionhead"><b>Transactions</b><button class="linkbtn" id="view-history">View All ›</button></div>${h.slice(0,6).map(x=>`<div class="txrow"><span class="txicon">${x.amount>=0?"↗":"↘"}</span><div><b>${esc(x.title)}</b><small>${new Date(x.date).toLocaleString()}</small></div><strong class="${x.amount>=0?"plus":"minus"}">${x.type==='withdrawal'?(x.amount>=0?"+":"−")+rowAmount(x).toFixed(x.withdrawal_currency==="USDT"?2:8)+" "+(x.withdrawal_currency||"BNB"):(x.amount>=0?"+":"−")+rowAmount(x).toLocaleString()+" NXB"}</strong></div>`).join("")||`<div class="empty">No transactions yet.</div>`}</div></div>${bottom("wallet")}</section>`;
  el.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>go(b.dataset.go));
  el.querySelector("#view-history").onclick=()=>go("history");
 };
 await draw();
 // Balance and the recent-transactions list refresh instantly after watching an ad,
 // completing a task, redeeming a promo code, or converting.
 onActivity(()=>draw());
}};
