// Everything that touches the Telegram WebApp SDK lives here.
export const tg = window.Telegram && window.Telegram.WebApp;

// initData is empty when the page is opened in a normal browser.
export const isTelegram = () => !!(tg && tg.initData && tg.initData.length > 0);

export function initTelegram() {
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor("#071c18");
    tg.setBackgroundColor("#071c18");
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
  } catch (e) { /* older clients */ }
}

export const getUser = () => (tg.initDataUnsafe && tg.initDataUnsafe.user) || {};

export function getDisplayName() {
  const u = getUser();
  return [u.first_name, u.last_name].filter(Boolean).join(" ") || "Telegram User";
}

export function notify(message) {
  const text = String(message).slice(0, 250); // Telegram popups allow max 256 characters
  try { tg.showPopup({ message: text, buttons: [{ type: "ok" }] }); }
  catch (e) { alert(text); }
}

export function confirmBox(message) {
  return new Promise((resolve) => {
    try { tg.showConfirm(String(message).slice(0, 250), (ok) => resolve(!!ok)); }
    catch (e) { resolve(window.confirm(message)); }
  });
}

export function haptic(type) { try { tg.HapticFeedback.notificationOccurred(type); } catch (e) {} }
export function tap() { try { tg.HapticFeedback.impactOccurred("light"); } catch (e) {} }

export function openLink(url) {
  let target;
  try {
    target = new URL(String(url), window.location.href);
    if (target.protocol !== "https:") throw new Error("Only secure HTTPS links can be opened.");
  } catch (e) {
    notify(e.message || "This payment link is invalid.");
    return false;
  }

  // Telegram's WebApp API is preferred because it opens external payment pages
  // outside the Mini App. In a normal browser, use a direct new-tab fallback.
  try {
    if (tg && typeof tg.openLink === "function") {
      tg.openLink(target.href);
      // A few Telegram clients accept openLink() but do not navigate. If the
      // Mini App remains visible, fall back to opening the URL in this webview.
      setTimeout(() => {
        if (document.visibilityState === "visible") {
          try { window.location.assign(target.href); } catch (_) {}
        }
      }, 900);
      return true;
    }
  } catch (e) { /* use browser fallback below */ }

  const tab = window.open(target.href, "_blank", "noopener,noreferrer");
  if (!tab) window.location.assign(target.href);
  return true;
}
export function openTelegramLink(url) {
  // tg.openTelegramLink() is the right call for t.me links, but on some Telegram
  // clients it silently does nothing instead of throwing. If we're still sitting
  // here a moment later (nothing took us away or backgrounded the app), fall back
  // to the more broadly-supported openLink, and finally to a plain window.open.
  let threw = false;
  try { tg.openTelegramLink(url); } catch (e) { threw = true; }
  if (threw) { openLink(url); return; }
  // Some Telegram clients accept the call without throwing but never actually
  // navigate. Check quickly (not the old 700ms) so the link still opens right
  // away on those clients instead of feeling like a delayed tap.
  setTimeout(() => {
    if (document.visibilityState === "visible") openLink(url);
  }, 200);
}
// Opens t.me links inside Telegram, everything else in the browser.
export function openAny(url) {
  const value = String(url || "").trim();
  if (!value) { notify("OxaPay did not return a payment link. Please try again."); return false; }
  if (/^https:\/\/(t|telegram)\.me\//i.test(value)) openTelegramLink(value);
  else return openLink(value);
  return true;
}

// Request permission to send bot messages. Telegram reports the grant to the bot
// as a message.write_access_allowed service update.
export function askWriteAccess() {
  return new Promise((resolve) => {
    try {
      if (getUser().allows_write_to_pm) return resolve(true);
      if (!tg || typeof tg.requestWriteAccess !== "function") return resolve(false);
      tg.requestWriteAccess((granted) => resolve(!!granted));
    } catch (e) { resolve(false); }
  });
}

export const backButton = {
  show: () => tg.BackButton.show(),
  hide: () => tg.BackButton.hide(),
  onClick: (fn) => tg.BackButton.onClick(fn)
};
