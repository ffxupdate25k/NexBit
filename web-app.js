import { isTelegram, initTelegram, backButton, tap, tg, askWriteAccess } from "./web-telegram.js";
import { api } from "./web-api.js";
import { esc } from "./web-utils.js";
import gate from "./web-page-gate.js";
import dashboard from "./web-page-dashboard.js";
import profile from "./web-page-profile.js";
import invite from "./web-page-invite.js";
import convert from "./web-page-convert.js";
import onchain from "./web-page-onchain.js";
import wallet from "./web-page-wallet.js";
import task from "./web-page-task.js";
import leaderboard from "./web-page-leaderboard.js";
import promo from "./web-page-promo.js";
import support from "./web-page-support.js";
import campaign from "./web-page-campaign.js";
import watchads from "./web-page-watchads.js";
import withdrawal from "./web-page-withdrawal.js";
import history from "./web-page-history.js";
import admin from "./web-page-admin.js"; import {startInAppInterstitial} from "./web-ads.js";
const routes={home:dashboard,profile,invite,convert,onchain,wallet,task,leaderboard,promo,withdrawal,history,support,watchads,admin,campaign};
if(!isTelegram()){document.getElementById("blocked").hidden=false;document.getElementById("boot-loader")?.remove();document.getElementById("route-loader")?.remove();} else boot();
async function boot(){
 initTelegram();
 // Referral deep links open the Mini App directly. Ask Telegram for PM permission
 // immediately; the bot sends the welcome message after write_access_allowed arrives.
 const launchParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || "";
 if (/^ref_?\d{1,15}$/.test(launchParam)) askWriteAccess();
 const app=document.getElementById("app"); app.hidden=false;
 const bootLoader=document.getElementById("boot-loader"), routeLoader=document.getElementById("route-loader");
 const bootPercent=document.getElementById("boot-percent"), bootFill=document.getElementById("boot-progress-fill");
 let bootValue=1;
 const paintBootProgress=()=>{if(bootPercent)bootPercent.textContent=bootValue+"%";if(bootFill)bootFill.style.width=bootValue+"%";};
 paintBootProgress();
 // Start at 1%, steadily progress while the app initializes, and finish at 100% before hiding.
 const bootProgressTimer=setInterval(()=>{if(bootValue<90){bootValue=Math.min(90,bootValue+(bootValue<25?3:bootValue<60?2:1));paintBootProgress();}},95);
 const hideBoot=()=>{if(bootLoader){clearInterval(bootProgressTimer);bootValue=100;paintBootProgress();bootLoader.classList.add("is-complete");setTimeout(()=>{bootLoader.classList.add("hide");setTimeout(()=>bootLoader.remove(),300);},180);}};
 const showRoute=()=>{if(routeLoader){routeLoader.classList.add("show");}};
 const hideRoute=()=>{if(routeLoader){routeLoader.classList.remove("show");}};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));

 let onGate=false;
 function showError(err){hideBoot();hideRoute();app.innerHTML=`<div class="empty">${esc(err.message)}<div class="gap"></div><button class="btn" id="retry">Try again</button></div>`;app.querySelector("#retry").onclick=enter;}
 async function enter(){
  backButton.hide(); app.innerHTML=""; const started=performance.now();
  let g;
  try{g=await api.getGate();}
  catch(e){onGate=false;showError(e);return;}
  if(!g.passed){
   // The user still has channels to join: show the gate and take the loading screen away.
   onGate=true;
   try{await gate.render(app,{gate:g,onPass:enter});}
   catch(e){onGate=false;showError(e);return;}
   hideBoot();hideRoute();
   return;
  }
  onGate=false;
  try{await go("home",true);}
  finally{
   // Automatic interstitials are only for the main user app. Never show ads
   // to admin accounts; rewarded ads remain available from the Watch Ads page.
   try {
    const me = await api.getMe();
    if (!me.is_admin && me.automatic_ads_enabled !== false) setTimeout(() => startInAppInterstitial(), 2500);
   } catch (_) {}
   await wait(Math.max(0,700-(performance.now()-started)));
   hideBoot();hideRoute();
  }
 }
 const stack=[]; let current="home";
 async function go(name,silent=false){
  if(name==="home")stack.length=0;else if(!silent&&current!==name)stack.push(current);
  current=name;window.dispatchEvent(new Event("gpx:page-change"));const page=routes[name]||routes.home;window.scrollTo(0,0);name==="home"?backButton.hide():backButton.show();
  const navStarted=performance.now(); if(!silent)showRoute();
  try{await page.render(app,{go});
    if(!silent) await wait(Math.max(0,300-(performance.now()-navStarted)));
    if(!silent) hideRoute();
app.querySelectorAll(".page-back").forEach(b=>b.onclick=()=>go(stack.pop()||"home",true));app.querySelectorAll("[data-go]").forEach(b=>{if(!b.onclick)b.onclick=()=>{tap();go(b.dataset.go);};});}catch(e){hideRoute();if(e.gate)return enter();app.innerHTML=`<div class="empty">Couldn’t load this page.<br>${esc(e.message)}</div>`;}}
 backButton.onClick(()=>go(stack.pop()||"home",true)); window.addEventListener("gpx:gate",enter); enter(); setInterval(async()=>{if(document.hidden||current==="admin"||onGate)return;try{await api.getMe();}catch(e){if(e&&e.gate)enter();}},15000);
}
