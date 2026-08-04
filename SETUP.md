# Complete setup guide (no channel admin access)

You **cannot** add a bot as admin on the signal channel. That means the old “Telegram bot webhook → Vercel” path **will not work**.

This project uses your **personal Telegram account** (as a normal channel subscriber) on a Windows PC/VPS to read messages, then forwards signals to Vercel, then places trades in MetaTrader 5.

```
You (subscriber) on FOREX TRADEMASTERS channel
        │
        ▼
Windows PC or Windows VPS (must stay on)
  1) telegram_listener.py   ← logs in as YOU, watches channel
  2) MetaTrader 5           ← logged into your broker
  3) mt5_bridge.py          ← places orders
        │
        │ HTTPS
        ▼
Vercel app (this repo)
  • stores signals in Redis
  • trade queue + dashboard
```

**Telegram Desktop is not required.**  
**A Telegram bot / BotFather is not required.**  
**You do need:** Python, Node/npm (for deploy), MT5, a free Upstash Redis, and a free Vercel account.

---

## Checklist of accounts / installs you will create

| # | What | Open this link | Why |
| --- | --- | --- | --- |
| 1 | Telegram API keys | https://my.telegram.org | Lets the listener log in as your user |
| 2 | Upstash Redis | https://console.upstash.com | Saves signals/trades on Vercel |
| 3 | Vercel account | https://vercel.com/signup | Hosts the dashboard + queue |
| 4 | MetaTrader 5 | From your broker, or https://www.metatrader5.com/en/download | Places trades |
| 5 | Python 3.10+ | https://www.python.org/downloads/ | Runs listener + MT5 bridge |
| 6 | Node.js 20+ | https://nodejs.org/ | Deploy / local dashboard |
| 7 | Git (optional) | https://git-scm.com/downloads | If you deploy from GitHub |

You must already be able to **open and read** the signal channel in Telegram (joined / subscribed). You do **not** need admin rights.

---

## Part 0 — Decide where Windows software runs

Pick one:

**Option A — Your home Windows PC**  
Leave it powered on whenever you want auto-trading. Sleep/hibernate will stop listening and trading.

**Option B — Cheap Windows VPS (recommended for 24/7)**  
Examples to search/buy (pick any Windows VPS provider you trust):

- https://www.contabo.com/
- https://www.ionos.com/
- https://azure.microsoft.com/ (Windows VM)

Install MT5 + Python on that VPS and keep it running.

---

## Part 1 — Get Telegram API credentials (your user account)

1. Open **https://my.telegram.org** in a browser.
2. Log in with the **same phone number** you use for Telegram.
3. Click **API development tools**.
4. Create an application if asked (app title can be anything, e.g. `MundaneCopier`).
5. Copy and save:
   - **App api_id** (a number)
   - **App api_hash** (a long string)

You will put these in `bridge/.env` later.

### Find the channel identity (`TELEGRAM_CHANNEL`)

**If the channel is public** (has a username like `t.me/SomeName`):

1. Open the channel in Telegram.
2. Tap the channel name → look for the public link.
3. Use `@SomeName` (with the `@`).

**If the channel is private** (invite link only, no `@username`):

1. Open **https://web.telegram.org/a/** and open the channel.
2. Look at the browser address bar. It often looks like:
   - `https://web.telegram.org/a/#-1001234567890`
3. The number including the minus sign (e.g. `-1001234567890`) is the chat id.
4. Put that full number in `TELEGRAM_CHANNEL` (no `@`).

If you cannot find the id, after the listener logs in once you can ask me to add a small “list my dialogs” helper script.

---

## Part 2 — Create Upstash Redis (free)

1. Open **https://console.upstash.com** and sign up / log in.
2. Click **Redis** → **Create database**.
3. Choose a name (e.g. `mundane`), region close to you, create it.
4. Open the database → **REST API** section.
5. Copy:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

---

## Part 3 — Create a shared secret

Invent a long random password. Example method in PowerShell:

```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})
```

Save it. You will use the **same value** in:

- Vercel env: `BRIDGE_API_SECRET`
- `bridge/.env`: `BRIDGE_API_SECRET`

---

## Part 4 — Deploy the web app to Vercel

### 4.1 Install tools on your PC (one time)

1. Install Node.js LTS from **https://nodejs.org/** (includes npm).
2. Open PowerShell in the project folder:

```powershell
cd c:\Workspace\mundane
npm install
```

### 4.2 Log in to Vercel CLI

1. Create/login at **https://vercel.com/signup**
2. In PowerShell:

```powershell
cd c:\Workspace\mundane
npx vercel login
```

Follow the browser login prompts.

### 4.3 First deploy

```powershell
cd c:\Workspace\mundane
npx vercel
```

Answer the prompts (link to your Vercel account / create project).  
When finished, note the URL, e.g.:

`https://mundane-xxxx.vercel.app`

That is your `NEXT_PUBLIC_APP_URL` / `APP_BASE_URL`.

### 4.4 Set environment variables on Vercel

1. Open **https://vercel.com/dashboard**
2. Click your project → **Settings** → **Environment Variables**
3. Add these (Production + Preview):

| Name | Value |
| --- | --- |
| `UPSTASH_REDIS_REST_URL` | from Upstash |
| `UPSTASH_REDIS_REST_TOKEN` | from Upstash |
| `BRIDGE_API_SECRET` | the shared secret from Part 3 |
| `NEXT_PUBLIC_APP_URL` | `https://your-app.vercel.app` (your real URL) |
| `DRY_RUN` | `true` |
| `AUTO_EXECUTE` | `true` |
| `DEFAULT_LOT_SIZE` | `0` |
| `TRADES_PER_SIGNAL` | `4` |
| `MAX_OPEN_TRADES` | `12` |
| `ALLOWED_SYMBOLS` | `XAUUSD` |

4. Redeploy so env vars apply:

```powershell
cd c:\Workspace\mundane
npx vercel --prod
```

5. Open your Vercel URL in a browser. You should see the Mundane dashboard.
6. Click **Parse & queue** with the sample text. You should see a signal appear. With `DRY_RUN=true`, trades show as `skipped`.

---

## Part 5 — Install MetaTrader 5 on the Windows machine

1. Download MT5 from your **broker’s website** (preferred) or **https://www.metatrader5.com/en/download**
2. Install and log in with:
   - login number
   - password
   - server name (shown by the broker)
3. In MT5 menu: **Tools → Options → Expert Advisors**
4. Enable:
   - **Allow algorithmic trading**
   - (optional) **Allow DLL imports** only if your broker docs say so
5. Click the **Algo Trading** button in the toolbar so it is green/on.
6. Note your symbol name for gold (might be `XAUUSD`, `XAUUSDm`, `GOLD`, etc.). The bridge tries common variants.

---

## Part 6 — Install Python + bridge dependencies

On the **same Windows machine** that runs MT5:

1. Install Python from **https://www.python.org/downloads/**  
   During setup, check **“Add python.exe to PATH”**.
2. Open PowerShell:

```powershell
cd c:\Workspace\mundane\bridge
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
notepad .env
```

### Fill `bridge/.env`

```env
APP_BASE_URL=https://your-app.vercel.app
BRIDGE_API_SECRET=paste-same-secret-as-vercel

TELEGRAM_API_ID=12345678
TELEGRAM_API_HASH=paste-from-my-telegram-org
TELEGRAM_CHANNEL=@YourChannelUsername

MT5_LOGIN=your-login-number
MT5_PASSWORD=your-mt5-password
MT5_SERVER=YourBroker-Server

BRIDGE_DRY_RUN=true
POLL_SECONDS=3
```

Save the file.

---

## Part 7 — Start the Telegram listener (first login)

You must be logged into Telegram on your phone to receive the login code.

```powershell
cd c:\Workspace\mundane\bridge
.\.venv\Scripts\activate
python telegram_listener.py
```

What happens:

1. It asks for your **phone number** (international format, e.g. `+2547…`).
2. Telegram sends a **login code** to your Telegram app — type it in the terminal.
3. If you use 2FA, it asks for your cloud password.
4. It creates `telegram.session` in the `bridge` folder (do not delete; do not share).
5. It prints that it is watching your channel.

**Leave this window open.**  
When a message containing `BUY SIGNAL` / `SELL SIGNAL` appears, it POSTs to  
`https://your-app.vercel.app/api/ingest`  
and the dashboard should show it within seconds.

Telegram Desktop does **not** need to be installed or open.

---

## Part 8 — Start the MT5 bridge

Open a **second** PowerShell window (MT5 must already be running and logged in):

```powershell
cd c:\Workspace\mundane\bridge
.\.venv\Scripts\activate
python mt5_bridge.py
```

With `BRIDGE_DRY_RUN=true` it acknowledges pending trades without sending real orders.

---

## Part 9 — Go live (real money — be careful)

Only after:

- Live channel signals appear correctly on the Vercel dashboard
- Entry / SL / TP1 look correct
- You accept the risk of automated trading

### On Vercel

1. **https://vercel.com/dashboard** → project → **Settings → Environment Variables**
2. Set `DRY_RUN` = `false`
3. Redeploy: `npx vercel --prod`

### On the Windows machine

1. In `bridge/.env` set `BRIDGE_DRY_RUN=false`
2. Restart `mt5_bridge.py`
3. Keep **both** running:
   - `python telegram_listener.py`
   - `python mt5_bridge.py`
4. Keep MT5 open and logged in, Algo Trading ON

---

## Everyday use (after setup)

Every time the Windows machine restarts, do this:

1. Start MetaTrader 5 and log in; enable Algo Trading.
2. Terminal 1:

```powershell
cd c:\Workspace\mundane\bridge
.\.venv\Scripts\activate
python telegram_listener.py
```

3. Terminal 2:

```powershell
cd c:\Workspace\mundane\bridge
.\.venv\Scripts\activate
python mt5_bridge.py
```

4. Optional: open your Vercel dashboard URL to monitor signals/trades.

---

## Local dashboard only (optional, no Vercel)

Useful to test the UI on this PC:

```powershell
cd c:\Workspace\mundane
copy .env.example .env.local
notepad .env.local
```

You can leave Redis empty locally (memory store). Then:

```powershell
npm install
npm run dev
```

Open **http://localhost:3000**

For full autonomous flow you still need the listener + bridge; point `APP_BASE_URL` in `bridge/.env` to `http://localhost:3000` only while `npm run dev` is running (fine for tests, not for 24/7).

---

## What you do NOT need

| Thing | Needed? |
| --- | --- |
| Add bot as channel admin | **No** (you can’t) |
| BotFather / bot token | **No** for this setup |
| Telegram Desktop installed | **No** |
| Channel owner cooperation | **No** (only membership/subscription) |

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Listener: `Missing TELEGRAM_API_ID` | Fill `bridge/.env` from https://my.telegram.org |
| Listener cannot find channel | Wrong `@username` or private id; confirm you joined the channel with the same account |
| Dashboard empty after channel post | Listener not running; or message doesn’t contain `BUY SIGNAL` / `SELL SIGNAL` |
| `401 Unauthorized` on ingest | `BRIDGE_API_SECRET` mismatch between Vercel and `bridge/.env` |
| Trades stay `skipped` | `DRY_RUN=true` on Vercel — expected until you go live |
| Bridge: MT5 login failed | Wrong login/password/server; or MT5 terminal not installed/running |
| Bridge: symbol not found | Broker uses a different gold symbol; check Market Watch in MT5 |
| PC sleeps | Disable sleep, or use a Windows VPS |

---

## Security warnings

- Never commit `.env`, `.env.local`, `bridge/.env`, or `telegram.session` to GitHub.
- `telegram.session` = full access to your Telegram account. Treat it like a password.
- Start with tiny capital and `DRY_RUN` until parsing is proven on **real** channel messages.
