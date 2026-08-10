"""
Launch MetaTrader 5 already logged in using credentials from bridge/.env.

Writes a short-lived config.ini and starts terminal64.exe with /config:…
so the GUI logs in (bare start "" terminal64.exe does not).
"""

from __future__ import annotations

import os
import subprocess
import sys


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


def main() -> int:
    load_dotenv()

    login = env("MT5_LOGIN")
    password = env("MT5_PASSWORD")
    server = env("MT5_SERVER")
    terminal = os.getenv(
        "MT5_PATH",
        r"C:\Program Files\Pepperstone KE MetaTrader 5 Terminal\terminal64.exe",
    )

    if not os.path.isfile(terminal):
        print(f"[mt5] ERROR: terminal not found: {terminal}", flush=True)
        print("[mt5] Set MT5_PATH in bridge/.env to your terminal64.exe", flush=True)
        return 1

    # Skip launch if this terminal is already running (avoids second instance errors).
    try:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32  # type: ignore[attr-defined]
        EnumWindows = user32.EnumWindows
        GetWindowTextW = user32.GetWindowTextW
        GetWindowTextLengthW = user32.GetWindowTextLengthW
        IsWindowVisible = user32.IsWindowVisible

        found: list[str] = []

        @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
        def _each(hwnd: int, _lparam: int) -> bool:
            if not IsWindowVisible(hwnd):
                return True
            length = GetWindowTextLengthW(hwnd)
            if length <= 0:
                return True
            buf = ctypes.create_unicode_buffer(length + 1)
            GetWindowTextW(hwnd, buf, length + 1)
            title = buf.value
            if "MetaTrader" in title or "Pepperstone" in title:
                found.append(title)
            return True

        EnumWindows(_each, 0)
        if found:
            print(f"[mt5] Already running ({found[0]!r}) — skipping launch", flush=True)
            return 0
    except Exception:  # noqa: BLE001
        pass

    cfg_path = os.path.join(os.path.dirname(__file__), "mt5_auto.ini")
    # Password lives only on this machine; file is gitignored.
    cfg = (
        "[Common]\n"
        f"Login={login}\n"
        f"Password={password}\n"
        f"Server={server}\n"
        "KeepPrivate=1\n"
        "ProxyEnable=0\n"
        "NewsEnable=0\n"
        "\n"
        "[Experts]\n"
        "AllowLiveTrading=1\n"
        "AllowDllImport=0\n"
        "Enabled=1\n"
        "Account=0\n"
        "Profile=0\n"
    )
    with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(cfg)

    print(f"[mt5] Starting {terminal}", flush=True)
    print(f"[mt5] Login={login} Server={server} (via {cfg_path})", flush=True)
    # DETACHED_PROCESS so closing the bat launcher doesn't kill MT5
    creationflags = 0
    if hasattr(subprocess, "DETACHED_PROCESS"):
        creationflags |= subprocess.DETACHED_PROCESS  # type: ignore[attr-defined]
    if hasattr(subprocess, "CREATE_NEW_PROCESS_GROUP"):
        creationflags |= subprocess.CREATE_NEW_PROCESS_GROUP

    subprocess.Popen(
        [terminal, f"/config:{cfg_path}"],
        cwd=os.path.dirname(terminal),
        creationflags=creationflags,
        close_fds=True,
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"[mt5] ERROR: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
