"""
Telegram user-client listener (Telethon).

Use this when you CANNOT add a bot as admin on the signal channel.
It logs in as YOUR personal Telegram account (you must already be a
subscriber/member of the channel) and forwards matching signals to
the Vercel app via POST /api/ingest.

One-time login will ask for phone + code in the terminal.
Session is saved to telegram.session so you are not asked again.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys

import http_util
from telethon import TelegramClient, events
from telethon.tl.types import PeerChannel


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


def report_channel_message(base_url: str, text: str, meta: dict) -> None:
    """Send every channel text to the app for latest-message + evaluation."""
    payload = {"text": text, "meta": meta}
    # Many attempts: dropping a signal on a blip is worse than a slow POST.
    res = http_util.post(
        f"{base_url.rstrip('/')}/api/channel/latest",
        headers=api_headers(),
        data=json.dumps(payload),
        label="listener:channel",
        max_attempts=8,
        timeout=(5, 45),
    )
    print(f"[listener] /api/channel/latest → {res.status_code} {res.text[:500]}")
    res.raise_for_status()


def send_heartbeat(base_url: str, detail: str = "") -> None:
    payload = {"source": "listener", "detail": detail}
    try:
        res = http_util.post(
            f"{base_url.rstrip('/')}/api/bridge/heartbeat",
            headers=api_headers(),
            data=json.dumps(payload),
            label="listener:heartbeat",
            timeout=(5, 15),
            max_attempts=3,
        )
        if res.status_code >= 400:
            print(
                f"[listener] heartbeat HTTP {res.status_code}: {res.text[:200]}",
                file=sys.stderr,
            )
    except Exception:  # noqa: BLE001
        # http_util already logged sparsely
        pass


async def heartbeat_loop(base_url: str, detail: str) -> None:
    while True:
        await asyncio.to_thread(send_heartbeat, base_url, detail)
        await asyncio.sleep(20)


def channel_numeric_id(value: str) -> int | None:
    text = value.strip()
    if not text.lstrip("-").isdigit():
        return None
    return int(text)


async def resolve_channel(client: TelegramClient, channel: str):
    """
    Resolve @username or -100… id. Loads dialogs first so private
    channels the account already joined are visible to Telethon.
    """
    channel = channel.strip()
    print("[listener] Loading dialogs (needed for private channels)…")
    dialogs = await client.get_dialogs()

    numeric = channel_numeric_id(channel)
    if numeric is not None:
        for d in dialogs:
            if d.id == numeric:
                return d.entity
            ent = d.entity
            ent_id = getattr(ent, "id", None)
            if ent_id is not None and numeric in (
                ent_id,
                int(f"-100{ent_id}"),
                -ent_id,
            ):
                return ent

        bare = numeric
        as_text = str(numeric)
        if as_text.startswith("-100"):
            bare = int(as_text[4:])
        elif numeric < 0:
            bare = abs(numeric)

        try:
            return await client.get_entity(PeerChannel(bare))
        except Exception:  # noqa: BLE001
            pass

        try:
            return await client.get_entity(numeric)
        except Exception:  # noqa: BLE001
            pass

        print("[listener] Could not resolve channel. Your channel dialogs:")
        for d in dialogs:
            if d.is_channel:
                print(f"  id={d.id}  title={d.title!r}")
        raise ValueError(
            f'Cannot find channel "{channel}". '
            "Open that channel in Telegram with THIS same account, "
            "then run again. Or set TELEGRAM_CHANNEL to an id printed above."
        )

    return await client.get_entity(channel)


async def main() -> None:
    load_dotenv()

    api_id = int(env("TELEGRAM_API_ID"))
    api_hash = env("TELEGRAM_API_HASH")
    channel = env("TELEGRAM_CHANNEL")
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

    entity = await resolve_channel(client, channel)
    title = getattr(entity, "title", None) or getattr(entity, "username", channel)
    print(f"[listener] Watching channel: {title}")
    print(f"[listener] Reporting messages to {base_url}/api/channel/latest")

    asyncio.create_task(heartbeat_loop(base_url, f"watching:{title}"))

    @client.on(events.NewMessage(chats=entity))
    async def handler(event: events.NewMessage.Event) -> None:  # type: ignore[name-defined]
        text = event.raw_text or ""
        if not text.strip():
            return
        await asyncio.to_thread(send_heartbeat, base_url, f"msg:{event.id}")
        print(f"[listener] channel msg id={event.id} chars={len(text)}")
        try:
            await asyncio.to_thread(
                report_channel_message,
                base_url,
                text,
                {
                    "sourceMessageId": event.id,
                    "sourceChatId": event.chat_id,
                },
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[listener] report failed: {exc}", file=sys.stderr)

    print("[listener] Running. Keep this window open.")
    await client.run_until_disconnected()


if __name__ == "__main__":
    asyncio.run(main())
