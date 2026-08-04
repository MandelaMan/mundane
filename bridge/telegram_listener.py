"""
Telegram user-client listener (Telethon).

Use this when you CANNOT add a bot as admin on the signal channel.
It logs in as YOUR personal Telegram account (you must already be a
subscriber/member of the channel) and forwards matching signals to
the Vercel app via POST /api/parse.

One-time login will ask for phone + code in the terminal.
Session is saved to telegram.session so you are not asked again.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys

import requests
from telethon import TelegramClient, events

SIGNAL_HINT = re.compile(r"(BUY|SELL)\s+SIGNAL", re.I)


def load_dotenv() -> None:
    path = os.path.join(os.path.dirname(__file__), ".env")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def env(key: str, default: str | None = None) -> str:
    value = os.getenv(key, default)
    if value is None or value == "":
        raise RuntimeError(f"Missing required env var: {key}")
    return value


def api_headers() -> dict[str, str]:
    secret = os.getenv("BRIDGE_API_SECRET", "")
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    return headers


def forward_signal(base_url: str, text: str, meta: dict) -> None:
    payload = {"text": text, "meta": meta}
    res = requests.post(
        f"{base_url.rstrip('/')}/api/ingest",
        headers=api_headers(),
        data=json.dumps(payload),
        timeout=30,
    )
    print(f"[listener] /api/ingest → {res.status_code} {res.text[:500]}")
    res.raise_for_status()


async def main() -> None:
    load_dotenv()

    api_id = int(env("TELEGRAM_API_ID"))
    api_hash = env("TELEGRAM_API_HASH")
    channel = env("TELEGRAM_CHANNEL")  # @username or numeric id
    base_url = env("APP_BASE_URL")
    session_name = os.path.join(
        os.path.dirname(__file__),
        os.getenv("TELEGRAM_SESSION", "telegram"),
    )

    client = TelegramClient(session_name, api_id, api_hash)

    print("[listener] Connecting… (first run: enter phone + login code)")
    await client.start()
    me = await client.get_me()
    print(f"[listener] Logged in as {me.username or me.id}")

    entity = await client.get_entity(channel)
    title = getattr(entity, "title", None) or getattr(entity, "username", channel)
    print(f"[listener] Watching channel: {title}")
    print(f"[listener] Forwarding signals to {base_url}/api/ingest")

    @client.on(events.NewMessage(chats=entity))
    async def handler(event: events.NewMessage.Event) -> None:  # type: ignore[name-defined]
        text = event.raw_text or ""
        if not text.strip():
            return
        if not SIGNAL_HINT.search(text):
            print(f"[listener] ignored non-signal msg id={event.id}")
            return

        print(f"[listener] signal candidate msg id={event.id}")
        try:
            await asyncio.to_thread(
                forward_signal,
                base_url,
                text,
                {
                    "sourceMessageId": event.id,
                    "sourceChatId": event.chat_id,
                },
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[listener] forward failed: {exc}", file=sys.stderr)

    print("[listener] Running. Keep this window open.")
    await client.run_until_disconnected()


if __name__ == "__main__":
    asyncio.run(main())
