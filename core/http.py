from __future__ import annotations

from datetime import timedelta

from wreq import (
    Client,
    Method,
    redirect,
)

_client: Client | None = None

METHOD_MAP = {
    "GET": Method.GET,
    "POST": Method.POST,
    "PUT": Method.PUT,
    "PATCH": Method.PATCH,
    "DELETE": Method.DELETE,
    "HEAD": Method.HEAD,
    "OPTIONS": Method.OPTIONS,
}


async def get_client() -> Client:
    global _client
    if _client is None:
        _client = Client(
            user_agent="zne/0.0.1",
            timeout=timedelta(seconds=30),
            http2_only=True,
            pool_max_size=100,
            pool_max_idle_per_host=20,
            redirect=redirect.Policy.limited(10),
            cookie_store=True,
        )
    return _client


async def close_client() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None
