from __future__ import annotations

import asyncio
import mmap
from dataclasses import dataclass, field
from pathlib import Path

from msgspec import Struct

from core.http import get_client
from core.serializer import jdecode, jencode

_store = Path.home() / ".config" / "zne" / "webhook_store.json"


class webhookentry(Struct, frozen=True):
    name: str
    urls: str
    content: str = ""
    username: str = ""
    avatar_url: str = ""
    thread_id: str = ""
    delay: float = 0.5
    count: int = 1
    concurrency: int = 5


def _ensure_store() -> None:
    _store.parent.mkdir(parents=True, exist_ok=True)
    if not _store.exists():
        _store.write_bytes(b"[]")


def load_webhooks() -> list[webhookentry]:
    _ensure_store()
    with _store.open("rb") as fh:
        with mmap.mmap(fh.fileno(), 0, access=mmap.ACCESS_READ) as m:
            return jdecode(m, type=list[webhookentry])


def save_webhook(entry: webhookentry) -> None:
    entries = load_webhooks()
    for i, e in enumerate(entries):
        if e.name == entry.name:
            entries[i] = entry
            _write_entries(entries)
            return
    entries.append(entry)
    _write_entries(entries)


def delete_webhook(name: str) -> bool:
    entries = load_webhooks()
    before = len(entries)
    entries = [e for e in entries if e.name != name]
    if len(entries) == before:
        return False
    _write_entries(entries)
    return True


def _write_entries(entries: list[webhookentry]) -> None:
    _ensure_store()
    _store.write_bytes(jencode(entries))


@dataclass
class WebhookResult:
    sent: int = 0
    failed: int = 0
    rate_limited: int = 0
    total: int = 0
    errors: list[str] = field(default_factory=list)


class WebhookSpammer:
    def __init__(self, entry: webhookentry) -> None:
        self.entry = entry
        self._sent = 0
        self._failed = 0
        self._rate_limited = 0
        self._errors: list[str] = []
        self._cancelled = False

    def _build_payload(self) -> dict:
        payload: dict = {}
        if self.entry.content:
            payload["content"] = self.entry.content
        if self.entry.username:
            payload["username"] = self.entry.username
        if self.entry.avatar_url:
            payload["avatar_url"] = self.entry.avatar_url
        return payload

    def _apply_url(self, url: str) -> str:
        if self.entry.thread_id:
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}thread_id={self.entry.thread_id}"
        return url

    async def _send_one(self, url: str, _retries: int = 0) -> bool:
        from wreq import (
            ConnectionError,
            RequestError,
            TimeoutError,
            TlsError,
        )

        target = self._apply_url(url)
        payload = self._build_payload()
        client = await get_client()

        try:
            resp = await client.post(target, json=payload)
            status = resp.status.as_int()
            resp_headers = dict(resp.headers)
            await resp.close()
        except (ConnectionError, TimeoutError, TlsError, RequestError) as e:
            self._failed += 1
            self._errors.append(f"{url} -> {type(e).__name__}: {e}")
            return False

        if 200 <= status < 300:
            self._sent += 1
            remaining = resp_headers.get("x-ratelimit-remaining")
            reset_after = resp_headers.get("x-ratelimit-reset-after")
            if remaining is not None:
                try:
                    if int(remaining) <= 0 and reset_after:
                        await asyncio.sleep(float(reset_after))
                        self._rate_limited += 1
                except (ValueError, TypeError):
                    pass
            return True

        if status == 429 and _retries < 5:
            retry_after = resp_headers.get("retry-after")
            reset_after = resp_headers.get("x-ratelimit-reset-after")
            wait = self.entry.delay
            if retry_after:
                try:
                    wait = float(retry_after)
                except (ValueError, TypeError):
                    pass
            elif reset_after:
                try:
                    wait = float(reset_after)
                except (ValueError, TypeError):
                    pass
            else:
                wait = self.entry.delay * 2
            await asyncio.sleep(wait)
            self._rate_limited += 1
            return await self._send_one(url, _retries + 1)

        self._failed += 1
        self._errors.append(f"{url} -> {status}")
        return False

    async def _spam_url(self, url: str, sem: asyncio.Semaphore) -> None:
        for i in range(self.entry.count):
            if self._cancelled:
                return
            async with sem:
                await self._send_one(url)
            if i < self.entry.count - 1:
                await asyncio.sleep(self.entry.delay)

    async def spam(self) -> WebhookResult:
        urls = [u.strip() for u in self.entry.urls.splitlines() if u.strip()]
        total = len(urls) * self.entry.count
        self._sent = 0
        self._failed = 0
        self._rate_limited = 0
        self._errors = []
        self._cancelled = False

        sem = asyncio.Semaphore(self.entry.concurrency)
        tasks = [self._spam_url(url, sem) for url in urls]
        await asyncio.gather(*tasks)

        return WebhookResult(
            sent=self._sent,
            failed=self._failed,
            rate_limited=self._rate_limited,
            total=total,
            errors=list(self._errors),
        )

    async def delete(self) -> WebhookResult:
        from wreq import (
            ConnectionError,
            RequestError,
            TimeoutError,
            TlsError,
        )

        urls = [u.strip() for u in self.entry.urls.splitlines() if u.strip()]
        self._sent = 0
        self._failed = 0
        self._rate_limited = 0
        self._errors = []
        self._cancelled = False

        client = await get_client()
        sem = asyncio.Semaphore(self.entry.concurrency)

        async def _delete_one(raw_url: str) -> None:
            url = self._apply_url(raw_url)
            async with sem:
                try:
                    resp = await client.delete(url)
                    status = resp.status.as_int()
                    await resp.close()
                    if 200 <= status < 300:
                        self._sent += 1
                    else:
                        self._failed += 1
                        self._errors.append(f"{raw_url} -> {status}")
                except (ConnectionError, TimeoutError, TlsError, RequestError) as e:
                    self._failed += 1
                    self._errors.append(f"{raw_url} -> {type(e).__name__}: {e}")

        tasks = [_delete_one(url) for url in urls]
        await asyncio.gather(*tasks)

        return WebhookResult(
            sent=self._sent,
            failed=self._failed,
            rate_limited=self._rate_limited,
            total=len(urls),
            errors=list(self._errors),
        )

    def cancel(self) -> None:
        self._cancelled = True

    @property
    def results(self) -> WebhookResult:
        urls = [u.strip() for u in self.entry.urls.splitlines() if u.strip()]
        return WebhookResult(
            sent=self._sent,
            failed=self._failed,
            rate_limited=self._rate_limited,
            total=len(urls) * self.entry.count,
            errors=list(self._errors),
        )
