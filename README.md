# Nex Blockchain Telegram Mini App

Deploy on Render (Web Service, Node). Build command: `npm install`. Start command: `npm start`.

## Environment variables (Render > Environment)
| Name | Value |
|------|-------|
| BOT_TOKEN | token from @BotFather |
| DATABASE_URL | your Postgres connection string |
| PUBLIC_URL | your Render URL, e.g. https://your-app.onrender.com |
| ADMIN_IDS | Telegram user IDs allowed to use the admin panel, comma separated, e.g. `7995243814,123456789` |

Every ID in ADMIN_IDS always sees the Admin Panel card on the dashboard. After changing ADMIN_IDS, redeploy, then close and reopen the Mini App.


## Monetag rewarded ads
This build includes server-enforced daily ad limits and withdrawal requirements.
In **Admin Panel → Settings → Monetag Rewards** configure:
- Monetag zone ID (pre-filled with `11878092`)
- Monetag SDK script URL from your Monetag Publisher dashboard
- NEX reward per completed ad
- maximum ads per user per day
- required ads and tasks before withdrawal
- withdrawal cooldown in hours

The app only credits the ad reward after the Monetag `show_<zone>()` Promise resolves. The server also enforces the daily cap and one-time short-lived ad claim token.

The automatic In-App Interstitial is configured for a maximum of 2 impressions per session window with a 30-second interval, as requested.

Monetag's official TMA documentation says the publisher dashboard generates the exact SDK `<script src="..." data-zone="..." data-sdk="show_...">` tag; use that exact script URL rather than guessing it.


## Campaign Points and OxaPay

Campaign Points are configured in Admin → Settings → Campaign Points & OxaPay. Set the OxaPay Merchant API key, USD price per 10 CP (default $0.10), enable/disable top-ups, and the Telegram task broadcast channel. The merchant key is stored server-side and is never returned to the browser.

Set `PUBLIC_URL` to the public HTTPS URL of this app so OxaPay can call `https://YOUR-DOMAIN/oxapay/webhook`. The webhook verifies OxaPay's HMAC-SHA512 signature against the raw request body and credits an order only once after its status is `Paid`. Keep the Telegram bot as an administrator in the configured broadcast channel; otherwise task announcements cannot be posted.

Telegram channel/group tasks need the bot to have permission to check membership (normally add it as an administrator). For private invite links, the campaign creator must provide the numeric chat ID as well as the invite link.


Campaign task announcements are queued as tracked bot broadcasts and delivered by the bot to all users who have not blocked it. The announcement includes an Open Nex Blockchain Mini App button when PUBLIC_URL is configured; no channel is required.


## NexBit update

- User-facing reward currency is branded as **NXB** and the app name is **NexBit**.
- NXB conversion now credits an internal **BNB balance** using the admin-configured rate (BNB per 1,000 NXB).
- Admin settings include the BNB conversion rate and daily check-in reward.
- Daily check-in is limited to one successful claim per database calendar day and credits NXB.
- Buttons have a horizontal tap-expansion animation, and the startup loader uses a purple/gold NexBit orbit animation.

**Important payout limitation:** this codebase's existing withdrawal/payout workflow is still built around USDT token balances and a token-address payout API. The new BNB balance is an internal app balance; it is not yet wired to native BNB on-chain payouts. Do not advertise BNB withdrawals as live until a payout provider/API that supports native BNB on BNB Smart Chain is configured and the withdrawal flow is migrated and tested.

## BNB withdrawal update

- User withdrawals now debit the user's **BNB balance** and are recorded as BNB on BNB Smart Chain.
- Admin Settings includes **Require admin approval before sending withdrawals**. When enabled, requests remain pending for an admin. When disabled, the app submits the configured payout API request immediately and updates the receipt from the payout result.
- Configure the payout API URL, API key, and the native-BNB identifier required by your payout provider before disabling approval. The existing `/pay/bep20` integration must explicitly support native BNB; a BEP20 token contract such as WBNB is not automatically equivalent to native BNB.
- Campaign Point deposits and purchases remain USDT through OxaPay.
- The database migration expands withdrawal and transaction precision for BNB, introduces a currency marker, and preserves existing withdrawal records as legacy USDT. Legacy USDT withdrawals are blocked from the new BNB auto-send path and must be settled manually.
