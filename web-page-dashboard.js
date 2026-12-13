import {api} from "./web-api.js"; import {getUser,getDisplayName,tap,notify} from "./web-telegram.js"; import {icons} from "./web-icons.js"; import {esc,avatarHTML} from "./web-utils.js"; import {onActivity} from "./web-live.js";

// Big, bold cards. Each one fills its half of the screen and ends with a full-width action button.
const tiles=[
 {go:"convert",label:"Convert",sub:"NXB to BNB",icon:"convert",btn:"Convert Now",tone:"green"},
 {go:"invite",label:"Invite",sub:"Get more NXB",icon:"invite",btn:"Invite Friends",tone:"teal"},
 {go:"task",label:"Tasks",sub:"Complete & earn NXB",icon:"task",btn:"View Tasks",tone:"green"},
 {go:"promo",label:"Promo Code",sub:"Redeem rewards",icon:"promo",btn:"Redeem",tone:"teal"},
 {go:"leaderboard",label:"Leaderboard",sub:"Top earners",icon:"leaderboard",btn:"View Ranking",tone:"green"},
 {go:"wallet",label:"Wallet",sub:"Manage your funds",icon:"wallet",btn:"Open Wallet",tone:"teal"},
 {go:"campaign",label:"Create Campaign",sub:"Promote your project",icon:"campaign",btn:"Create Campaign",tone:"green"}
];
export default{async render(el,{go}){
 const draw=async()=>{
 const me=await api.getMe(),u=getUser(),name=getDisplayName();
 // The Admin Panel card is always on the dashboard for every ID listed in the ADMIN_IDS environment variable.
 const admin=me.is_admin?`<button class="banner admin" data-go="admin"><span class="bic">${icons.settings}</span><span class="btxt"><b>Admin Panel <em>ADMIN</em></b><small>Manage users, tasks, payouts & settings</small></span><span class="bbtn">Open ›</span></button>`:"";
 el.innerHTML=`<section class="page">
 <header class="hero"> <div class="brandline"><div class="gpxmark">N</div><div><b>NexBit</b><small>REWARDS NETWORK</small></div><span class="dots">•••</span></div>
 <div class="userbar"><div class="avatar">${avatarHTML(u,name)}</div><div><b>@${esc(u.username||name.replace(/\s+/g,""))}</b><small>Level ${me.level} <span class="verify">✓</span></small></div><div class="levelbar"><span style="width:${Math.min(100,me.level_progress)}%"></span></div><em>${me.referrals}/${me.next_level_referrals}</em></div></header>
 <div class="body homebody">
  <div class="balance"><div><small>Total Balance</small><strong>${Number(me.balance).toLocaleString(undefined,{maximumFractionDigits:2})} <i>NXB</i></strong><span>≈ ${Number(me.bnb_balance||0).toFixed(8)} BNB available</span></div><button class="wd" data-go="withdrawal">${icons.transfer}Withdraw</button></div>
  ${admin}
  <button class="banner checkin-banner" data-checkin ${me.checked_in_today?"disabled":""}><span class="bic">✦</span><span class="btxt"><b>Daily Check-in</b><small>${me.checked_in_today?"You have claimed today’s reward":"Claim your daily "+Number(me.daily_checkin_reward||25)+" NXB reward"}</small></span><span class="bbtn">${me.checked_in_today?"Claimed":"Claim ›"}</span></button>
  <button class="banner ad-banner" data-go="watchads"><span class="bic">▶</span><span class="btxt"><b>Watch Ads & Earn</b><small>Earn ${Number(me.ad_status?.reward_gpx||0).toLocaleString()} NXB per completed ad · ${Number(me.ad_status?.remaining||0)} left today</small></span><span class="bbtn">Watch ›</span></button>
  <button class="banner" data-go="onchain"><span class="bic">${icons.transfer}</span><span class="btxt"><b>Onchain Transfer</b><small>Send & receive NXB instantly</small></span><span class="bbtn">Open ›</span></button>
  <button class="banner" data-go="support"><span class="bic">?</span><span class="btxt"><b>Support</b><small>Chat with Nex Support AI</small></span><span class="bbtn">Chat ›</span></button>
  <div class="grid">${tiles.map(b=>`<div class="tile ${b.tone}" data-go="${b.go}" role="button" tabindex="0"><span class="ic">${icons[b.icon]}</span><b>${b.label}</b><small>${b.sub}</small><span class="tbtn">${b.btn}</span></div>`).join("")}</div>
 </div>${bottom("home")}</section>`;bind(el,go);
 const checkin=el.querySelector("[data-checkin]");if(checkin&&!checkin.disabled)checkin.onclick=async()=>{checkin.disabled=true;try{const r=await api.dailyCheckin();tap();notify(`Daily reward claimed: +${Number(r.reward).toLocaleString()} NXB`);await draw();}catch(e){checkin.disabled=false;notify(e.message||"Daily check-in failed.");}};
 };
 await draw();
 // Balance/level refresh instantly after watching an ad, completing a task, redeeming
 // a promo code, or converting — no need to leave and come back to Home.
 onActivity(()=>draw());
}};
function bottom(active){const n=(id,label,ic)=>`<button data-go="${id}" class="${active===id?"on":""}">${icons[ic]}<span>${label}</span></button>`;return `<nav class="bottom">${n("home","Home","home")}${n("task","Tasks","task")}${n("invite","Friends","invite")}${n("wallet","Wallet","wallet")}${n("profile","Profile","profile")}</nav>`}
export function bind(el,go){el.querySelectorAll("[data-go]").forEach(b=>{
 b.onclick=()=>{tap();go(b.dataset.go);};
});}
export {bottom};
