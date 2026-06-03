from __future__ import annotations

from msgspec import Struct
from rich.text import Text

from core.http import get_client
from core.serializer import jdecode


class ipresult(Struct, frozen=True):
    ip: str
    hostname: str = ""
    city: str = ""
    region: str = ""
    country: str = ""
    country_code: str = ""
    lat: float = 0.0
    lon: float = 0.0
    isp: str = ""
    org: str = ""
    asn: str = ""
    timezone: str = ""
    zip_code: str = ""


async def lookup_ip(target: str) -> ipresult:
    client = await get_client()
    resp = await client.get(f"http://ip-api.com/json/{target}?fields=66846719")
    try:
        raw = await resp.bytes()
        data = jdecode(raw, type=dict)
    finally:
        await resp.close()

    if data.get("status") != "success":
        raise ValueError(data.get("message", "unknown error"))

    return ipresult(
        ip=data["query"],
        hostname=data.get("reverse", ""),
        city=data.get("city", ""),
        region=data.get("regionName", ""),
        country=data.get("country", ""),
        country_code=data.get("countryCode", ""),
        lat=data.get("lat", 0.0),
        lon=data.get("lon", 0.0),
        isp=data.get("isp", ""),
        org=data.get("org", ""),
        asn=data.get("as", ""),
        timezone=data.get("timezone", ""),
        zip_code=data.get("zip", ""),
    )


def format_ip_result(result: ipresult) -> Text:
    text = Text()

    text.append(" LOCATION\n", style="#7755cc bold")
    text.append("  IP: ", style="#9988bb")
    text.append(f"{result.ip}\n", style="#ccccee")
    text.append("  Hostname: ", style="#9988bb")
    text.append(f"{result.hostname}\n", style="#ccccee")
    text.append("  City: ", style="#9988bb")
    text.append(f"{result.city}\n", style="#ccccee")
    text.append("  Region: ", style="#9988bb")
    text.append(f"{result.region}\n", style="#ccccee")
    text.append("  Country: ", style="#9988bb")
    text.append(f"{result.country}\n", style="#ccccee")
    text.append("  Zip: ", style="#9988bb")
    text.append(f"{result.zip_code}\n", style="#ccccee")
    text.append("  Timezone: ", style="#9988bb")
    text.append(f"{result.timezone}\n", style="#ccccee")

    text.append(" NETWORK\n", style="#7755cc bold")
    text.append("  ISP: ", style="#9988bb")
    text.append(f"{result.isp}\n", style="#ccccee")
    text.append("  Org: ", style="#9988bb")
    text.append(f"{result.org}\n", style="#ccccee")
    text.append("  ASN: ", style="#9988bb")
    text.append(f"{result.asn}\n", style="#ccccee")

    text.append(" COORDINATES\n", style="#7755cc bold")
    text.append("  Lat: ", style="#9988bb")
    text.append(f"{result.lat}\n", style="#ccccee")
    text.append("  Lon: ", style="#9988bb")
    text.append(f"{result.lon}\n", style="#ccccee")
    return text
