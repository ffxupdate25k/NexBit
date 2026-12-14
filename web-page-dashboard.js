import {api} from "./web-api.js";
import {getUser,getDisplayName,tap,notify} from "./web-telegram.js";
import {icons} from "./web-icons.js";
import {esc,avatarHTML} from "./web-utils.js";
import {onActivity} from "./web-live.js";

export default{async render(el,{go}){
 const draw=async()=>{
  const me=await api.getMe(),u=getUser(),name=getDisplayName();
  const admin=me.is_admin?`<button class="banner admin" data-go="admin"><span class="btxt"><b>Admin Panel</b><small>Manage users, tasks, payouts & settings</small></span><span class="bbtn">Open ›</span></button>`:"";
  const balance=Number(me.balance).toLocaleString(undefined,{maximumFractionDigits:2});
  const bnb=Number(me.bnb_balance||0).toFixed(8);
  el.innerHTML=`<section class="page nb-home">
   <header class="hero nb-home-hero">
    <div class="nb-brand">
     <div class="nb-brand-avatar">${avatarHTML(u,name)}</div>
     <div class="nb-brand-copy"><div class="nb-brand-title">NexBit <span class="nb-online"><i></i> Online</span></div>
      <small>@${esc(u.username||"NexBitBot")}</small><b class="nb-tagline">Earn · Withdraw · Get BNB 🚀</b>
     </div>
     <div class="nb-coin-art" aria-hidden="true">🪙</div>
    </div>
   </header>
   <div class="body homebody nb-homebody">
    <section class="nb-balance">
     <div class="nb-balance-top"><span class="nb-gem">💎</span><span>Your Balance</span></div>
     <div class="nb-balance-main"><strong>${balance}</strong><i>NXB</i><button class="nb-withdraw" data-go="withdrawal">${icons.transfer}<span>Withdraw</span><b>›</b></button></div>
     <div class="nb-balance-usd"><span>↗</span> ≈ ${Number(me.bnb_balance||0).toFixed(4)} BNB</div>
     <small class="nb-bnb-note">${bnb} BNB available</small>
    </section>
    ${admin}
    <div class="nb-shortcuts">
     <button class="nb-shortcut" data-checkin ${me.checked_in_today?"disabled":""}><span class="nb-shortcut-icon">🎁</span><b>Daily Bonus</b><small>${me.checked_in_today?"Claimed":`+${Number(me.daily_checkin_reward||25)} NXB`}</small></button>
     <button class="nb-shortcut" data-go="task"><span class="nb-shortcut-icon">📋</span><b>Tasks</b></button>
     <button class="nb-shortcut" data-go="invite"><span class="nb-shortcut-icon">👥</span><b>Invite Friends</b></button>
     <button class="nb-shortcut" data-go="leaderboard"><span class="nb-shortcut-icon">🏆</span><b>Leaderboard</b></button>
    </div>
    <div class="nb-earn-heading"><span>⚡</span><div><b>Earn <em>NexBit</em></b><small>Complete tasks and earn NXB easily!</small></div></div>
    <div class="nb-feature-grid">
     <article class="nb-feature"><div class="nb-feature-icon">🎬</div><div class="nb-feature-copy"><b>Watch Ads</b><small>Watch short ads<br>and earn NXB</small></div><button data-go="watchads">Start Watching <span>→</span></button></article>
     <article class="nb-feature"><div class="nb-feature-icon">☑️</div><div class="nb-feature-copy"><b>Complete Tasks</b><small>Do simple tasks<br>and earn more</small></div><button data-go="task">View Tasks <span>→</span></button></article>
     <article class="nb-feature"><div class="nb-feature-icon">👥</div><div class="nb-feature-copy"><b>Invite Friends</b><small>Invite friends and<br>earn commission</small></div><button data-go="invite">Invite Now <span>→</span></button></article>
     <article class="nb-feature"><div class="nb-feature-icon">🎯</div><div class="nb-feature-copy"><b>Earn More NXB</b><small>Explore rewards<br>and new activities</small></div><button data-go="task">Explore Now <span>→</span></button></article>
    </div>
    <section class="nb-convert-banner">
     <div class="nb-rocket">🚀</div><div class="nb-convert-copy"><b>Turn Your <em>NXB</em><br>Into <strong>BNB!</strong></b><small>Withdraw your earned NexBit<br>and receive BNB directly.</small></div>
     <div class="nb-coin-large">🪙</div><button data-go="withdrawal">Withdraw Now <span>→</span></button>
    </section>
   </div>
   <nav class="bottom nb-bottom">
    <button data-go="home" class="on">${icons.home}<span>Home</span></button>
    <button data-go="leaderboard">${icons.leaderboard}<span>Stats</span></button>
    <button class="nb-bottom-bonus" data-checkin aria-label="Daily Bonus">🎁</button>
    <button data-go="wallet">${icons.wallet}<span>Wallet</span></button>
    <button data-go="profile">${icons.profile}<span>Profile</span></button>
   </nav>
  </section>`;
  bind(el,go);
  el.querySelectorAll("[data-checkin]").forEach(checkin=>{
   if(checkin.disabled)return;
   checkin.onclick=async()=>{checkin.disabled=true;try{const r=await api.dailyCheckin();tap();notify(`Daily reward claimed: +${Number(r.reward).toLocaleString()} NXB`);await draw();}catch(e){checkin.disabled=false;notify(e.message||"Daily check-in failed.");}};
  });
 };
 await draw();
 onActivity(()=>draw());
}};
export function bottom(active){
 const n=(id,label,ic)=>`<button data-go="${id}" class="${active===id?"on":""}">${icons[ic]}<span>${label}</span></button>`;
 return `<nav class="bottom nb-bottom">
  ${n("home","Home","home")}
  ${n("leaderboard","Stats","leaderboard")}
  <button class="nb-bottom-bonus" data-go="home" aria-label="Daily Bonus">🎁</button>
  ${n("wallet","Wallet","wallet")}
  ${n("profile","Profile","profile")}
 </nav>`;
}
export function bind(el,go){el.querySelectorAll("[data-go]").forEach(b=>{b.onclick=()=>{tap();go(b.dataset.go);};});}
