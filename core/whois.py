from __future__ import annotations

import asyncio
from datetime import datetime

from msgspec import Struct
from rich.text import Text


class whoisresult(Struct, frozen=True):
    domain: str
    registrar: str = ""
    whois_server: str = ""
    creation_date: str = ""
    expiration_date: str = ""
    updated_date: str = ""
    name_servers: tuple[str, ...] = ()
    status: str = ""
    dnssec: str = ""
    name: str = ""
    org: str = ""
    address: str = ""
    city: str = ""
    state: str = ""
    zipcode: str = ""
    country: str = ""


def _fmt_date(val) -> str:
    if val is None:
        return ""
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, list):
        first = val[0] if val else None
        if isinstance(first, datetime):
            return first.strftime("%Y-%m-%d")
        return str(first) if first is not None else ""
    return str(val)


def _fmt_str(val) -> str:
    if val is None:
        return ""
    if isinstance(val, list):
        return ", ".join(str(v).strip() for v in val)
    return str(val).strip()


def _fmt_nameservers(val) -> tuple[str, ...]:
    if val is None:
        return ()
    if isinstance(val, list):
        return tuple(str(v).strip().lower() for v in val)
    return (str(val).strip().lower(),)


async def lookup_whois(domain: str) -> whoisresult:
    import whois as _whois

    raw = await asyncio.to_thread(_whois.whois, domain)

    if not raw:
        raise ValueError("domain not found or no whois data available")

    return whoisresult(
        domain=domain,
        registrar=_fmt_str(raw.get("registrar")),
        whois_server=_fmt_str(raw.get("whois_server")),
        creation_date=_fmt_date(raw.get("creation_date")),
        expiration_date=_fmt_date(raw.get("expiration_date")),
        updated_date=_fmt_date(raw.get("updated_date")),
        name_servers=_fmt_nameservers(raw.get("name_servers")),
        status=_fmt_str(raw.get("status")),
        dnssec=_fmt_str(raw.get("dnssec")),
        name=_fmt_str(raw.get("name")),
        org=_fmt_str(raw.get("org")),
        address=_fmt_str(raw.get("address")),
        city=_fmt_str(raw.get("city")),
        state=_fmt_str(raw.get("state")),
        zipcode=_fmt_str(raw.get("zipcode")),
        country=_fmt_str(raw.get("country")),
    )


def format_whois_result(result: whoisresult) -> Text:
    text = Text()
    header_style = "bold #7755cc"
    label_style = "#9988bb"
    value_style = "#ccccee"

    reg_fields: list[tuple[str, str]] = [
        ("Domain", result.domain),
        ("Registrar", result.registrar),
        ("Whois Server", result.whois_server),
        ("Status", result.status),
        ("DNSSEC", result.dnssec),
    ]
    reg_has_data = any(v for _, v in reg_fields)
    if reg_has_data:
        text.append(" REGISTRATION", style=header_style)
        text.append("\n")
        for label, value in reg_fields:
            if value:
                text.append(f"  {label:<14s}", style=label_style)
                text.append(f" {value}", style=value_style)
                text.append("\n")

    date_fields: list[tuple[str, str]] = [
        ("Created", result.creation_date),
        ("Updated", result.updated_date),
        ("Expires", result.expiration_date),
    ]
    date_has_data = any(v for _, v in date_fields)
    if date_has_data:
        text.append(" DATES", style=header_style)
        text.append("\n")
        for label, value in date_fields:
            if value:
                text.append(f"  {label:<14s}", style=label_style)
                text.append(f" {value}", style=value_style)
                text.append("\n")

    regt_fields: list[tuple[str, str]] = [
        ("Name", result.name),
        ("Org", result.org),
        ("Address", result.address),
        ("City", result.city),
        ("State", result.state),
        ("Zip", result.zipcode),
        ("Country", result.country),
    ]
    regt_has_data = any(v for _, v in regt_fields)
    if regt_has_data:
        text.append(" REGISTRANT", style=header_style)
        text.append("\n")
        for label, value in regt_fields:
            if value:
                text.append(f"  {label:<14s}", style=label_style)
                text.append(f" {value}", style=value_style)
                text.append("\n")

    if result.name_servers:
        text.append(" NAMESERVERS", style=header_style)
        text.append("\n")
        for ns in result.name_servers:
            text.append(f"  {ns}", style=value_style)
            text.append("\n")

    return text
