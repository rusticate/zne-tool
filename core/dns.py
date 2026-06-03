from __future__ import annotations

import asyncio

import dns.exception
import dns.resolver
from msgspec import Struct
from rich.text import Text


class dnsrecord(Struct, frozen=True):
    type: str
    value: str
    ttl: int = 0


class dnsresult(Struct, frozen=True):
    domain: str
    records: tuple[dnsrecord, ...] = ()


async def lookup_dns(domain: str, record_types: list[str] | None = None) -> dnsresult:
    if record_types is None:
        record_types = ["A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA"]

    records: list[dnsrecord] = []

    def _resolve() -> list[dnsrecord]:
        results: list[dnsrecord] = []
        for rtype in record_types:
            try:
                answer = dns.resolver.resolve(domain, rtype)
                for rdata in answer:
                    ttl = answer.rrset.ttl if answer.rrset else 0
                    if rtype in ("A", "AAAA"):
                        value = str(rdata.address)
                    elif rtype == "MX":
                        value = f"{rdata.preference} {rdata.exchange}"
                    elif rtype == "NS":
                        value = str(rdata.target)
                    elif rtype == "TXT":
                        value = " ".join(s.decode() for s in rdata.strings)
                    elif rtype == "CNAME":
                        value = str(rdata.target)
                    elif rtype == "SOA":
                        value = (
                            f"{rdata.mname} {rdata.rname} "
                            f"{rdata.serial} {rdata.refresh} "
                            f"{rdata.retry} {rdata.expire} {rdata.minimum}"
                        )
                    else:
                        value = str(rdata)
                    results.append(dnsrecord(type=rtype, value=value, ttl=int(ttl)))
            except (
                dns.resolver.NoAnswer,
                dns.resolver.NXDOMAIN,
                dns.exception.DNSException,
            ):
                continue
        return results

    records = await asyncio.to_thread(_resolve)
    return dnsresult(domain=domain, records=tuple(records))


def format_dns_result(result: dnsresult) -> Text:
    text = Text()
    text.append(f" DNS RECORDS FOR {result.domain}", style="bold #7755cc")
    text.append("\n")
    for rec in result.records:
        text.append(f"  {rec.type:8s}", style="bold #bb88ff")
        text.append(f" {rec.ttl:>6d}s", style="#9988bb")
        text.append(f"  {rec.value}", style="#ccccee")
        text.append("\n")
    return text
