from __future__ import annotations

from core.http import METHOD_MAP, get_client


async def execute(entry) -> dict:
    from wreq import (
        ConnectionError,
        RequestError,
        TimeoutError,
        TlsError,
    )

    from core.api_client import parse_response

    method = METHOD_MAP.get(entry.method)
    if method is None:
        return {
            "status": 0,
            "headers": {},
            "body": f"unsupported method: {entry.method}",
        }

    headers = dict(entry.headers)
    kwargs = {}

    if entry.auth_type == "bearer" and entry.auth_value:
        kwargs["bearer_auth"] = entry.auth_value
    elif entry.auth_type == "basic" and entry.auth_value:
        parts = entry.auth_value.split(":", 1)
        if len(parts) == 2:
            kwargs["basic_auth"] = (parts[0], parts[1])
        else:
            headers["Authorization"] = f"Basic {entry.auth_value}"
    elif entry.auth_type == "custom" and entry.auth_value:
        kwargs["auth"] = entry.auth_value

    if entry.body and entry.method in ("POST", "PUT", "PATCH"):
        kwargs["body"] = entry.body

    client = await get_client()

    try:
        resp = await client.request(method, entry.url, headers=headers, **kwargs)
        status = resp.status.as_int()
        resp_headers = dict(resp.headers)
        if "json" in resp_headers.get("content-type", ""):
            body = parse_response(await resp.bytes())
        else:
            body = await resp.text()
        await resp.close()
    except (ConnectionError, TimeoutError, TlsError, RequestError) as e:
        return {"status": 0, "headers": {}, "body": str(e)}

    return {"status": status, "headers": resp_headers, "body": body}
