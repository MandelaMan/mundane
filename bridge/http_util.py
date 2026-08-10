"""
Resilient HTTP helpers for bridge + listener.

Handles transient Vercel / DNS / connect blips with:
  - retries + exponential backoff (connect, read, 5xx)
  - trust_env=False (ignore broken system proxies)
  - split connect/read timeouts
  - rate-limited error logs (quiet during outages, loud on recover)
"""

from __future__ import annotations

import time
from typing import Any, Callable

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# (connect, read) — fail fast on dead routes, allow slower responses
DEFAULT_TIMEOUT = (5, 30)

_session: requests.Session | None = None
_fail_streak: dict[str, int] = {}
_last_ok_log: dict[str, float] = {}


def get_session() -> requests.Session:
    global _session
    if _session is not None:
        return _session

    session = requests.Session()
    # Broken HTTP(S)_PROXY / WinINET proxy settings are a common
    # cause of ConnectTimeout while curl.exe still works.
    session.trust_env = False

    retry = Retry(
        total=6,
        connect=6,
        read=4,
        status=4,
        backoff_factor=0.6,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(["GET", "POST", "PUT", "DELETE"]),
        raise_on_status=False,
        respect_retry_after_header=True,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=8, pool_maxsize=8)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    _session = session
    return session


def request(
    method: str,
    url: str,
    *,
    label: str = "http",
    timeout: tuple[float, float] | float = DEFAULT_TIMEOUT,
    max_attempts: int = 4,
    **kwargs: Any,
) -> requests.Response:
    """
    Perform an HTTP request with Session retries plus an outer backoff loop.
    Logs sparsely while failing; prints a recovery line when service returns.
    """
    session = get_session()
    last_exc: Exception | None = None
    delay = 1.0

    for attempt in range(1, max_attempts + 1):
        try:
            res = session.request(method, url, timeout=timeout, **kwargs)
            _note_success(label)
            return res
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
            last_exc = exc
            _note_failure(label, exc, attempt, max_attempts)
            if attempt >= max_attempts:
                break
            time.sleep(delay)
            delay = min(delay * 2, 20.0)
        except requests.exceptions.RequestException as exc:
            last_exc = exc
            _note_failure(label, exc, attempt, max_attempts)
            break

    assert last_exc is not None
    raise last_exc


def get(url: str, **kwargs: Any) -> requests.Response:
    return request("GET", url, **kwargs)


def post(url: str, **kwargs: Any) -> requests.Response:
    return request("POST", url, **kwargs)


def with_retries(
    fn: Callable[[], Any],
    *,
    label: str,
    attempts: int = 4,
    base_delay: float = 1.0,
) -> Any:
    """Retry a callable on transient network-style failures."""
    delay = base_delay
    last_exc: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            result = fn()
            _note_success(label)
            return result
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
            last_exc = exc
            _note_failure(label, exc, attempt, attempts)
            if attempt >= attempts:
                break
            time.sleep(delay)
            delay = min(delay * 2, 20.0)
    assert last_exc is not None
    raise last_exc


def _note_failure(label: str, exc: Exception, attempt: int, max_attempts: int) -> None:
    streak = _fail_streak.get(label, 0) + 1
    _fail_streak[label] = streak
    # Log first failure, then every 10th, and always the final attempt.
    if streak == 1 or streak % 10 == 0 or attempt >= max_attempts:
        print(
            f"[{label}] network error (#{streak}, try {attempt}/{max_attempts}): {exc}",
            flush=True,
        )


def _note_success(label: str) -> None:
    streak = _fail_streak.get(label, 0)
    if streak > 0:
        print(f"[{label}] recovered after {streak} failed attempt(s)", flush=True)
        _fail_streak[label] = 0
        _last_ok_log[label] = time.time()
