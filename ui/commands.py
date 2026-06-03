from __future__ import annotations

_commands: dict[str, str] = {
    "/api": "test REST APIs",
    "/clone": "clone websites locally",
    "/codec": "encode, decode, hash and generate passwords",
    "/dns": "DNS record lookup",
    "/info": "monitor your systems resources in real-time",
    "/ip": "IP and domain intelligence lookup",
    "/obfuscate": "obfuscate python code",
    "/qr": "generate QR codes from text or URLs",
    "/search": "search the web from your terminal!",
    "/theme": "change app theme and colors",
    "/username": "check username across platforms",
    "/webhook": "spam and delete Discord webhooks",
    "/whois": "domain registration lookup",
}


def get_matches(prefix: str) -> list[tuple[str, str]]:
    if not prefix.startswith("/"):
        return []
    lower = prefix.lower()
    return [(cmd, desc) for cmd, desc in _commands.items() if cmd.startswith(lower)]
