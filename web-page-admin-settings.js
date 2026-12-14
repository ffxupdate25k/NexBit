import{api}from"./web-api.js";
import{notify,haptic}from"./web-telegram.js";
import{esc,fail}from"./web-utils.js";

export default{async render(el){
  const s=await api.admin.getSettings();
  el.innerHTML=`
  <div class="card">
    <b>NexBit Economy</b>
    <label>Conversion rate (BNB per 1,000 NXB)</label><input id="bnbrate" type="number" min="0.0000000001" step="0.0000000001" value="${s.bnb_per_1000_nxb}"><label>Daily check-in reward (NXB)</label><input id="checkinreward" type="number" min="0" step="1" value="${s.daily_checkin_reward}">
    <label>Minimum conversion (NXB)</label><input id="minconv" type="number" value="${s.min_conversion_gpx}">
    <label>Referral reward (NXB)</label><input id="ref" type="number" value="${s.referral_reward}">
    <label class="check"><input id="withdrawals-enabled" type="checkbox" ${s.withdrawals_enabled!==false?"checked":""}> Enable user withdrawals</label>
    <p class="hint">Turn OFF to temporarily stop all new withdrawal requests. Existing pending withdrawals are not cancelled.</p>
    <label>Maximum withdrawals per day</label><input id="wdlimit" type="number" value="${s.withdrawals_per_day}">
    <label>Minimum withdrawal (BNB)</label><input id="minwd" type="number" step="0.00000001" value="${s.min_withdraw}">
    <label>Maximum withdrawal (BNB, 0 = no limit)</label><input id="maxwd" type="number" step="0.00000001" value="${s.max_withdraw}">
    <label>Withdrawal fee (BNB)</label><input id="wdf" type="number" min="0" step="0.00000001" value="${s.withdrawal_fee}">
    <p class="hint">The withdrawal fee is an admin-only setting and is not shown to users.</p>
  </div>

  <div class="card">
    <b>Referral reward message</b>
    <p class="hint">This is the Telegram message sent to the referrer after a referral is successfully completed.</p>
    <textarea id="refmsg" rows="10" maxlength="3500">${esc(s.referral_reward_message||"")}</textarea>
    <p class="hint">
      Variables:
      <b>{{name}}</b>, <b>{{username}}</b>, <b>{{first_name}}</b>, <b>{{last_name}}</b>,
      <b>{{user_id}}</b>, <b>{{reward}}</b>, <b>{{referrals}}</b>, <b>{{level}}</b>,
      <b>{{date}}</b>, <b>{{milestone}}</b>.
      You can use single braces too, e.g. <b>{name}</b>.
    </p>
  </div>

  <div class="card">
    <b>Monetag Rewards</b>
    <p class="hint">Users receive the NXB reward only after the Monetag rewarded ad Promise completes.</p>
    <p class="hint">Monetag is built into this version (Zone 11878092). The SDK URL is fixed in the app and is not editable here.</p>
    <label class="check"><input id="auto-ads" type="checkbox" ${s.automatic_ads_enabled!==false?"checked":""}> Enable automatic interstitial ads</label>
    <p class="hint">OFF stops automatic ads from appearing when users open NexBit. Rewarded ads on the Watch Ads page remain available.</p>
    <label>NXB reward per completed ad</label><input id="adreward" type="number" min="0" step="1" value="${s.ad_reward_gpx}">
    <label>Maximum ads per user per day</label><input id="admax" type="number" min="0" step="1" value="${s.max_ads_per_day}">
    <label>Ads required before withdrawal</label><input id="adreq" type="number" min="0" step="1" value="${s.required_ads_before_withdrawal}">
    <label>Tasks required before withdrawal</label><input id="taskreq" type="number" min="0" step="1" value="${s.required_tasks_before_withdrawal}">
    <label class="check"><input id="cooldown-enabled" type="checkbox" ${s.withdrawal_cooldown_enabled!==false?"checked":""}> Enable withdrawal cooldown</label>
    <label>Withdrawal cooldown duration (hours)</label><input id="cooldown" type="number" min="0" step="0.1" value="${s.withdrawal_cooldown_hours}">
    <p class="hint">When OFF, users can withdraw without waiting for the cooldown period. Daily withdrawal limits and other requirements still apply.</p>
  </div>

  <div class="card">
    <b>Referral milestones</b>
    <p class="hint">JSON format: [{"referrals":100,"reward":500},{"referrals":500,"reward":2500},{"referrals":1000,"reward":10000}]</p>
    <textarea id="milestones" rows="6">${esc(JSON.stringify(s.referral_milestones,null,2))}</textarea>
  </div>

  <div class="card">
    <b>Wallet & notifications</b>
    <label class="check"><input id="notify" type="checkbox" ${s.notifications_default?"checked":""}> Notifications enabled by default</label>
    <p class="hint">New referrals, successful withdrawals and incoming NXB transfers are sent by the bot to the user's Telegram chat.</p>
  </div>

  <div class="card">
    <b>Withdrawal payout service</b>
    <p class="hint">Choose whether withdrawals must be approved manually or sent automatically through the payout API.</p>
    <label>Payout API address</label><input id="url" value="${esc(s.payout_api_url)}">
    <label>Payout API key</label><input id="key" type="password" placeholder="${s.has_api_key?"Saved ("+s.api_key_hint+")":"Paste API key"}">
    <p class="hint">Request body sent to your payout API: api_key, to_address, amount and comment (NexBit). No token address is required.</p>
    <label class="check"><input id="approval" type="checkbox" ${s.withdrawal_approval_required!==false?"checked":""}> Require admin approval before sending withdrawals</label>
    <p class="hint">ON: requests wait for an admin to approve. OFF: the app sends the BNB payout request immediately and shows users a live receipt. Make sure your payout API is configured for native BNB before switching this off.</p>
    <label class="check"><input id="pch" type="checkbox" ${s.payout_channel_enabled?"checked":""}> Post approved withdrawals to payout channel</label>
    <label>Payout channel (@username or numeric ID)</label><input id="pchannel" value="${esc(s.payout_channel||"")}" placeholder="@your_payout_channel">
  </div>

  <div class="card">
    <b>Campaign Points & OxaPay</b>
    <p class="hint">Merchant key is stored server-side and never shown again. Use your OxaPay Merchant API key, not a payout key.</p>
    <label>OxaPay Merchant API Key</label><input id="oxakey" type="password" placeholder="${s.has_oxapay_key?"Saved ("+s.oxapay_key_hint+")":"Paste OxaPay merchant API key"}">
    <label>USD per 10 Campaign Points</label><input id="cppprice" type="number" min="0.000001" step="0.000001" value="${s.campaign_point_usd_per_10||0.1}">
    <label class="check"><input id="cpenabled" type="checkbox" ${s.campaign_points_enabled!==false?"checked":""}> Enable Campaign Points top-ups</label>
    <p class="hint">Add the bot as an administrator in the broadcast channel. The channel must allow the bot to post messages.</p>
  </div>

  <div class="card">
    <b>Campaign / Support</b>
    <p class="hint">Shown on the user-facing "Create Campaign" page and used as the "Contact Support" link. Users are warned there not to DM this contact for anything other than campaign creation.</p>
    <label>Support Telegram link (https://t.me/...)</label><input id="supportlink" value="${esc(s.support_telegram_link||"")}" placeholder="https://t.me/gpxlivesupport">
  </div>

  <div class="card">
    <b>Bot start message</b>
    <p class="hint">Generate a ready-to-use NexBit welcome message, or write and edit your own message manually. Supported variables: {firstname}, {fullname}, {username}, {userid}.</p>
    <div class="welcome-tools">
      <select id="welcomestyle" aria-label="Welcome message style">
        <option value="premium">Premium & energetic</option>
        <option value="friendly">Friendly & welcoming</option>
        <option value="short">Short & simple</option>
      </select>
      <button type="button" class="btn sm" id="generatewelcome">✨ Auto-generate message</button>
    </div>
    <textarea id="welcome" rows="7" placeholder="Write your own start message here...">${esc(s.welcome_text)}</textarea>
    <label>Welcome photo URL</label><input id="photo" value="${esc(s.welcome_photo_url||"")}">
    <label>Premium emoji IDs</label><input id="emojis" value="${esc(s.welcome_emoji_ids||"")}">
  </div>

  <button class="btn" id="save">Save all settings</button>`;

  const welcomeTemplates={
    premium:`👑 Welcome to NexBit, {firstname}!\n\n🚀 Your earning journey starts here. Complete tasks, watch ads, invite friends and grow your NXB rewards.\n\n💎 Earn NXB and withdraw your eligible rewards in BNB.\n🎯 Explore campaigns and discover more ways to earn.\n\n👇 Tap Open NexBit below to launch the app.`,
    friendly:`Hey {firstname}! 👋\n\nWelcome to NexBit! We're glad you're here. 💜\n\n✨ Complete tasks, invite friends and explore rewards at your own pace.\n💰 Build your NXB balance and withdraw eligible rewards in BNB.\n\nTap Open NexBit below and let's get started! 🚀`,
    short:`Welcome to NexBit, {firstname}! 💜\n\nComplete tasks, invite friends and earn NXB rewards. Withdraw eligible rewards in BNB.\n\nTap Open NexBit below to get started. 🚀`
  };
  el.querySelector("#generatewelcome").onclick=()=>{
    const style=el.querySelector("#welcomestyle").value;
    el.querySelector("#welcome").value=welcomeTemplates[style]||welcomeTemplates.premium;
    notify("Start message generated. You can still edit it manually.");
    haptic("success");
  };

  el.querySelector("#save").onclick=async()=>{
    const btn=el.querySelector("#save");
    btn.disabled=true;
    try{
      let ms;
      try{ms=JSON.parse(el.querySelector("#milestones").value)}
      catch(_){throw new Error("Referral milestones JSON is invalid.")}
      await api.admin.saveSettings({
        bnb_per_1000_nxb:el.querySelector("#bnbrate").value,
        daily_checkin_reward:el.querySelector("#checkinreward").value,
        min_conversion_gpx:el.querySelector("#minconv").value,
        referral_reward:el.querySelector("#ref").value,
        referral_reward_message:el.querySelector("#refmsg").value,
        withdrawals_enabled:el.querySelector("#withdrawals-enabled").checked,
        withdrawals_per_day:el.querySelector("#wdlimit").value,
        min_withdraw:el.querySelector("#minwd").value,
        max_withdraw:el.querySelector("#maxwd").value,
        withdrawal_fee:el.querySelector("#wdf").value,
        automatic_ads_enabled:el.querySelector("#auto-ads").checked,
        ad_reward_gpx:el.querySelector("#adreward").value,
        max_ads_per_day:el.querySelector("#admax").value,
        required_ads_before_withdrawal:el.querySelector("#adreq").value,
        required_tasks_before_withdrawal:el.querySelector("#taskreq").value,
        withdrawal_cooldown_hours:el.querySelector("#cooldown").value,
        withdrawal_cooldown_enabled:el.querySelector("#cooldown-enabled").checked,
        referral_milestones:ms,
        notifications_default:el.querySelector("#notify").checked,
        withdrawal_approval_required:el.querySelector("#approval").checked,
        payout_api_url:el.querySelector("#url").value,
        payout_api_key:el.querySelector("#key").value,
        payout_channel_enabled:el.querySelector("#pch").checked,
        payout_channel:el.querySelector("#pchannel").value,
        welcome_text:el.querySelector("#welcome").value,
        welcome_photo_url:el.querySelector("#photo").value,
        welcome_emoji_ids:el.querySelector("#emojis").value,
        support_telegram_link:el.querySelector("#supportlink").value,
        oxapay_api_key:el.querySelector("#oxakey").value,
        campaign_point_usd_per_10:el.querySelector("#cppprice").value,
        campaign_points_enabled:el.querySelector("#cpenabled").checked
      });
      el.querySelector("#key").value="";
      el.querySelector("#oxakey").value="";
      notify("Settings saved.");
      haptic("success");
    }catch(e){fail(e)}
    btn.disabled=false;
  };
}};
