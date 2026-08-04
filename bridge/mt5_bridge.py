"""
MT5 Bridge — runs on a Windows PC/VPS with MetaTrader 5 installed.

Polls the Vercel app for pending trades and places them on MT5.

Per signal the app queues 4 legs. For each leg this bridge:
  1. Reads account balance and maps it to lot size
  2. Places an order at entryPrice (zone high − 1) with SL + TP1

Lot tiers (account balance):
  >= $600 → 0.10
  >= $500 → 0.09
  >= $400 → 0.08
  >= $300 → 0.07
  >= $200 → 0.06
  >= $100 → 0.05
  <  $100 → skip

Setup:
  1. Install MetaTrader 5 and log in with your broker account
  2. In MT5: Tools → Options → Expert Advisors → Allow algorithmic trading
  3. pip install -r requirements.txt
  4. Copy .env.example to .env and fill values
  5. python mt5_bridge.py
"""

from __future__ import annotations

import json
import os
import time
from typing import Any

import requests

try:
    import MetaTrader5 as mt5
except ImportError:  # pragma: no cover
    mt5 = None  # type: ignore


def env(key: str, default: str | None = None) -> str:
    value = os.getenv(key, default)
    if value is None or value == "":
        raise RuntimeError(f"Missing required env var: {key}")
    return value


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


def api_headers() -> dict[str, str]:
    secret = os.getenv("BRIDGE_API_SECRET", "")
    headers = {"Accept": "application/json"}
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    return headers


def fetch_pending(base_url: str) -> list[dict[str, Any]]:
    res = requests.get(
        f"{base_url.rstrip('/')}/api/trades/pending",
        headers=api_headers(),
        timeout=30,
    )
    res.raise_for_status()
    data = res.json()
    return data.get("trades") or []


def complete_trade(
    base_url: str,
    trade_id: str,
    status: str,
    ticket: int | None = None,
    error: str | None = None,
    volume: float | None = None,
) -> None:
    payload: dict[str, Any] = {"status": status}
    if ticket is not None:
        payload["mt5Ticket"] = ticket
    if error:
        payload["error"] = error
    if volume is not None:
        payload["volume"] = volume

    res = requests.post(
        f"{base_url.rstrip('/')}/api/trades/{trade_id}/complete",
        headers={**api_headers(), "Content-Type": "application/json"},
        data=json.dumps(payload),
        timeout=30,
    )
    res.raise_for_status()


def init_mt5() -> None:
    if mt5 is None:
        raise RuntimeError("MetaTrader5 package is not installed")

    login = int(env("MT5_LOGIN"))
    password = env("MT5_PASSWORD")
    server = env("MT5_SERVER")
    path = os.getenv("MT5_PATH")  # optional terminal path

    ok = mt5.initialize(path) if path else mt5.initialize()
    if not ok:
        raise RuntimeError(f"MT5 initialize failed: {mt5.last_error()}")

    authorized = mt5.login(login, password=password, server=server)
    if not authorized:
        err = mt5.last_error()
        mt5.shutdown()
        raise RuntimeError(f"MT5 login failed: {err}")


def resolve_symbol(symbol: str) -> str | None:
    """Brokers often suffix symbols (XAUUSD.m, XAUUSDm, GOLD)."""
    assert mt5 is not None
    candidates = [
        symbol,
        f"{symbol}m",
        f"{symbol}.m",
        f"{symbol}.i",
        "GOLD" if symbol == "XAUUSD" else symbol,
        "XAUUSD" if symbol == "GOLD" else symbol,
    ]
    for name in candidates:
        info = mt5.symbol_info(name)
        if info is not None:
            if not info.visible:
                mt5.symbol_select(name, True)
            return name
    return None


def lot_size_from_balance(balance: float) -> float | None:
    """Map account balance to per-leg lot size."""
    if balance < 100:
        return None
    if balance >= 600:
        return 0.1
    if balance >= 500:
        return 0.09
    if balance >= 400:
        return 0.08
    if balance >= 300:
        return 0.07
    if balance >= 200:
        return 0.06
    return 0.05


def account_balance() -> float:
    assert mt5 is not None
    info = mt5.account_info()
    if info is None:
        raise RuntimeError(f"account_info failed: {mt5.last_error()}")
    return float(info.balance)


def normalize_volume(symbol: str, volume: float) -> float:
    assert mt5 is not None
    info = mt5.symbol_info(symbol)
    if info is None:
        return volume
    step = float(info.volume_step) or 0.01
    vmin = float(info.volume_min) or step
    vmax = float(info.volume_max) or volume
    steps = round(volume / step)
    adjusted = max(vmin, min(vmax, steps * step))
    # Avoid float dust (0.0600000001)
    decimals = max(0, len(str(step).split(".")[-1]) if "." in str(step) else 0)
    return float(f"{adjusted:.{decimals}f}")


def pick_filling_mode(symbol: str) -> int:
    assert mt5 is not None
    info = mt5.symbol_info(symbol)
    if info is None:
        return mt5.ORDER_FILLING_IOC
    filling = info.filling_mode
    # SYMBOL_FILLING_IOC = 1, FOK = 2, RETURN = 4 (bit flags)
    if filling & 1:
        return mt5.ORDER_FILLING_IOC
    if filling & 2:
        return mt5.ORDER_FILLING_FOK
    return mt5.ORDER_FILLING_RETURN


def pending_order_type(side: str, entry: float, ask: float, bid: float) -> int:
    """Choose limit vs stop so the pending can be accepted at current price."""
    assert mt5 is not None
    if side == "BUY":
        # BUY_LIMIT when market is above entry; BUY_STOP when below
        return mt5.ORDER_TYPE_BUY_LIMIT if ask > entry else mt5.ORDER_TYPE_BUY_STOP
    return mt5.ORDER_TYPE_SELL_LIMIT if bid < entry else mt5.ORDER_TYPE_SELL_STOP


def place_order(trade: dict[str, Any]) -> tuple[bool, int | None, str | None, float | None]:
    assert mt5 is not None

    symbol = resolve_symbol(trade["symbol"])
    if not symbol:
        return False, None, f"Symbol not found on broker: {trade['symbol']}", None

    side = trade["side"].upper()
    sl = float(trade["stopLoss"])
    entry = float(trade["entryPrice"])
    tps = trade.get("takeProfits") or []
    tp1 = float(tps[0]["price"]) if tps else 0.0

    try:
        balance = account_balance()
    except RuntimeError as exc:
        return False, None, str(exc), None

    lot = lot_size_from_balance(balance)
    if lot is None:
        return (
            False,
            None,
            f"Balance ${balance:.2f} below $100 minimum for sizing",
            None,
        )

    volume = normalize_volume(symbol, lot)
    print(
        f"[bridge] balance=${balance:.2f} → lot={volume} "
        f"entry={entry} sl={sl} tp={tp1} side={side}"
    )

    tick = mt5.symbol_info_tick(symbol)
    if tick is None:
        return False, None, f"No tick data for {symbol}", None

    info = mt5.symbol_info(symbol)
    point = float(info.point) if info else 0.01
    # If price is already at/through entry within ~2 points, fill at market.
    near_entry = abs((tick.ask if side == "BUY" else tick.bid) - entry) <= point * 2

    magic = int(os.getenv("MT5_MAGIC", "20260804"))
    deviation = int(os.getenv("MT5_DEVIATION", "20"))
    comment = f"mundane:{trade['id'][:20]}"
    filling = pick_filling_mode(symbol)

    if near_entry:
        order_type = mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL
        price = tick.ask if side == "BUY" else tick.bid
        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": symbol,
            "volume": volume,
            "type": order_type,
            "price": price,
            "sl": sl,
            "tp": tp1,
            "deviation": deviation,
            "magic": magic,
            "comment": comment,
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": filling,
        }
    else:
        order_type = pending_order_type(side, entry, tick.ask, tick.bid)
        request = {
            "action": mt5.TRADE_ACTION_PENDING,
            "symbol": symbol,
            "volume": volume,
            "type": order_type,
            "price": entry,
            "sl": sl,
            "tp": tp1,
            "deviation": deviation,
            "magic": magic,
            "comment": comment,
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": filling,
        }

    result = mt5.order_send(request)
    if result is None:
        return False, None, f"order_send returned None: {mt5.last_error()}", volume

    if result.retcode != mt5.TRADE_RETCODE_DONE:
        return (
            False,
            None,
            f"retcode={result.retcode} comment={result.comment}",
            volume,
        )

    ticket = int(result.order)
    return True, ticket, None, volume


def main() -> None:
    load_dotenv()
    base_url = env("APP_BASE_URL")
    poll = float(os.getenv("POLL_SECONDS", "3"))
    dry_bridge = os.getenv("BRIDGE_DRY_RUN", "false").lower() in (
        "1",
        "true",
        "yes",
    )

    print(f"[bridge] polling {base_url} every {poll}s")
    if dry_bridge:
        print("[bridge] BRIDGE_DRY_RUN=true — will acknowledge without MT5")
    else:
        init_mt5()
        bal = account_balance()
        lot = lot_size_from_balance(bal)
        print(f"[bridge] MT5 connected — balance=${bal:.2f} lot/leg={lot}")

    try:
        while True:
            try:
                pending = fetch_pending(base_url)
                for trade in pending:
                    tid = trade["id"]
                    leg = trade.get("leg")
                    leg_s = f" leg={leg}" if leg is not None else ""
                    print(
                        f"[bridge] processing {tid}{leg_s} "
                        f"{trade['side']} {trade['symbol']} @ {trade.get('entryPrice')}"
                    )
                    if dry_bridge:
                        complete_trade(
                            base_url, tid, "skipped", error="BRIDGE_DRY_RUN"
                        )
                        continue

                    ok, ticket, err, volume = place_order(trade)
                    if ok:
                        complete_trade(
                            base_url,
                            tid,
                            "submitted",
                            ticket=ticket,
                            volume=volume,
                        )
                        print(f"[bridge] submitted ticket={ticket} volume={volume}")
                    else:
                        complete_trade(
                            base_url, tid, "failed", error=err, volume=volume
                        )
                        print(f"[bridge] FAILED: {err}")
            except Exception as exc:  # noqa: BLE001
                print(f"[bridge] loop error: {exc}")

            time.sleep(poll)
    finally:
        if mt5 is not None and not dry_bridge:
            mt5.shutdown()


if __name__ == "__main__":
    main()
