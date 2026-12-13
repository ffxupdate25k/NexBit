import{api}from"./web-api.js";import{getUser,getDisplayName,haptic,notify}from"./web-telegram.js";import{esc,avatarHTML,fail}from"./web-utils.js";import{bottom}from"./web-page-dashboard.js";import{pinSheet,biometricManager,bmInit,bmRequest,bmAuth,bmUpdateToken}from"./web-security.js";import{onActivity}from"./web-live.js";
export default{async render(el,{go}){const me=await api.getMe(),u=getUser(),name=getDisplayName();let sec={has_pin:false,has_biometric:false};try{sec=await api.getSecurity();}catch(e){fail(e);}
 el.innerHTML=`<section class="page"><div class="top"><button class="page-back">‹</button><div class="top-copy"><h1>Profile</h1></div></div><div class="body"><div class="profilecard"><div class="avatar lg">${avatarHTML(u,name)}</div><div><b>@${esc(u.username||name)}</b><small>Level ${me.level}</small><div class="progress"><span style="width:${me.level_progress}%"></span></div></div><span class="verify">✓</span></div><div class="card listcard"><div>◉ <span>Telegram ID</span><b>${me.id}</b></div><div>◎ <span>Username</span><b>@${esc(u.username||"-")}</b></div><div>▣ <span>Joined</span><b>${new Date(me.created_at).toLocaleDateString()}</b></div></div><div class="card listcard"><h3>My Stats</h3><div>◉ <span>Total Earned</span><b>${Number(me.total_earned).toLocaleString()} NXB</b></div><div>♟ <span>Referrals</span><b>${me.referrals}</b></div><div>✓ <span>Tasks Completed</span><b>${me.tasks_completed}</b></div></div><div class="card"><button class="btn" id="history">📜 View History</button></div><div class="card listcard" id="securityCard"><h3>Security</h3><div>🔒 <span>Transaction PIN</span><button class="btn ghost sm" id="pinBtn">${sec.has_pin?"Change":"Set PIN"}</button></div><label>☝ <span>Biometric Login</span><input type="checkbox" id="bio" ${sec.has_biometric?"checked":""} ${sec.has_pin?"":"disabled"}></label>${sec.has_pin?"":'<div class="hint">Set a Transaction PIN first to enable biometrics.</div>'}<div class="hint">Your PIN (or biometrics, once turned on here) is required to confirm withdrawals and NXB transfers.</div></div><div class="card settings-list"><label>🔔 <span>Notifications</span><input type="checkbox" id="notif" ${me.notifications_enabled?"checked":""}></label><div>🌐 <span>Language</span><b>English</b></div><div>⌁ <span>Help & Support</span><b>›</b></div></div></div>${bottom("profile")}</section>`;
 el.querySelector("#history").onclick=()=>go("history");
 el.querySelector("#notif").onchange=async e=>{try{await api.setNotifications(e.target.checked);haptic("success");notify(e.target.checked?"Notifications enabled.":"Notifications disabled.")}catch(err){e.target.checked=!e.target.checked;fail(err)}};
 el.querySelector("#pinBtn").onclick=async()=>{
  if(!sec.has_pin){
   const made=await pinSheet(el,{title:"Set Transaction PIN",hint:"Create a 4-digit PIN. You will use it to authorize withdrawals and NXB transfers.",canUseBio:false,needSetup:true});
   if(!made)return;
   try{await api.setPin(made.pin,"");haptic("success");notify("Transaction PIN set.");this.render(el,{go});}catch(e){fail(e)}
  }else{
   const cur=await pinSheet(el,{title:"Current PIN",hint:"Enter your current 4-digit PIN.",canUseBio:false,needSetup:false});
   if(!cur)return;
   const made=await pinSheet(el,{title:"New PIN",hint:"Create your new 4-digit PIN.",canUseBio:false,needSetup:true});
   if(!made)return;
   try{await api.setPin(made.pin,cur.pin);haptic("success");notify("Transaction PIN updated.");}catch(e){fail(e)}
  }
 };
 el.querySelector("#bio").onchange=async e=>{
  const turnOn=e.target.checked;
  if(turnOn){
   const bm=await bmInit(biometricManager());
   if(!bm||!bm.isBiometricAvailable){e.target.checked=false;return notify("Biometrics are not available on this device.");}
   if(!bm.isAccessGranted){const ok=await bmRequest(bm,"Use biometrics to confirm NXB transfers and withdrawals.");if(!ok){e.target.checked=false;return notify("Biometric access was not granted.");}}
   const pinEntry=await pinSheet(el,{title:"Confirm PIN",hint:"Enter your Transaction PIN to enable biometrics.",canUseBio:false,needSetup:false});
   if(!pinEntry){e.target.checked=false;return;}
   // Create a per-user secret, store it in Telegram's biometric secure
   // storage, then register the same secret's hash with the NexBit backend.
   let token="";
   try{
    const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);
    token=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
   }catch(_){e.target.checked=false;return notify("Secure token generation is unavailable on this device.");}
   const saved=await bmUpdateToken(bm,token);
   if(!saved){e.target.checked=false;return notify("Telegram could not securely save your biometric token. Please try again.");}
   try{await api.registerBiometric(token,pinEntry.pin);haptic("success");notify("Biometrics enabled. You can now use them to confirm transfers and withdrawals.");sec.has_biometric=true;}
   catch(err){await bmUpdateToken(bm,"");e.target.checked=false;fail(err);}
  }else{
   try{
    await api.revokeBiometric();
    const bm=await bmInit(biometricManager());
    if(bm)await bmUpdateToken(bm,"");
    notify("Biometrics disabled.");sec.has_biometric=false;
   }catch(err){e.target.checked=true;fail(err);}
  }
 };
 // Stats (Total Earned, Tasks Completed) refresh instantly after watching an ad,
 // completing a task, redeeming a promo code, or converting.
 onActivity(()=>{if(!el.querySelector(".security-sheet"))this.render(el,{go});});
}};
