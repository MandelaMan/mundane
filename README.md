# Mundane — Telegram Signal → MetaTrader 5

Because you **cannot add admins** to the signal channel, this app does **not** rely on a Telegram bot.

**Use the full guide:** [SETUP.md](./SETUP.md) — step-by-step with every link and command.

## Architecture

```
Signal channel (you are a normal member/subscriber)
        │
        ▼
Windows PC / Windows VPS (always on for live trading)
  • telegram_listener.py  — your Telegram user account (Telethon)
  • mt5_bridge.py         — places orders
  • MetaTrader 5          — broker login
        │
        ▼
Vercel (this Next.js app)
  • /api/ingest  — receives signals from the listener
  • Redis queue + dashboard
```

| Always on? | Component |
| --- | --- |
| No | Vercel (serverless) |
| **Yes** | Windows machine with MT5 + both Python scripts |
| No | Telegram Desktop (not required) |

## Quick links used during setup

| Purpose | URL |
| --- | --- |
| Telegram API id/hash | https://my.telegram.org |
| Upstash Redis | https://console.upstash.com |
| Vercel signup / dashboard | https://vercel.com/signup · https://vercel.com/dashboard |
| Python | https://www.python.org/downloads/ |
| Node.js | https://nodejs.org/ |
| MT5 | https://www.metatrader5.com/en/download (or your broker’s installer) |

## Scripts

```powershell
# Web app (local UI)
npm install
npm run dev

# Parser unit test
npm run test:parser

# On Windows with MT5 (see SETUP.md)
cd bridge
.\.venv\Scripts\activate
python telegram_listener.py
python mt5_bridge.py
```
