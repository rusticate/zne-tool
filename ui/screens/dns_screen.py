from __future__ import annotations

import asyncio
from pathlib import Path

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.screen import Screen
from textual.widgets import Button, Input, Label, Select

from core.theme import gradient_colours

_TITLE_LINES = (
    "███████╗███╗░░██╗███████╗",
    "╚════██║████╗░██║██╔════╝",
    "░░███╔═╝██╔██╗██║█████╗░░",
    "██╔══╝░░██║╚████║██╔══╝░░",
    "███████╗██║░╚███║███████╗",
    "╚══════╝╚═╝░░╚══╝╚══════╝",
)

_RECORD_TYPE_OPTIONS = [
    ("All", "all"),
    ("A", "A"),
    ("AAAA", "AAAA"),
    ("MX", "MX"),
    ("NS", "NS"),
    ("TXT", "TXT"),
    ("CNAME", "CNAME"),
    ("SOA", "SOA"),
]


class _dnsscreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "dns.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="dns-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"dns-logo-{i}")
            yield Label("DNS LOOKUP", id="dns-subtitle")
        with VerticalScroll(id="dns-body"):
            yield Label("Domain:", id="dns-domain-label")
            yield Input(
                placeholder="e.g. example.com",
                id="dns-domain",
            )
            with Horizontal(id="dns-opts-row"):
                yield Select(
                    _RECORD_TYPE_OPTIONS,
                    value="all",
                    id="dns-record-type",
                )
            with Horizontal(id="dns-btn-row"):
                yield Button("LOOKUP", id="dns-lookup", variant="primary")
                yield Button("CLEAR", id="dns-clear")
            yield Label("", id="dns-output")
        with Vertical(id="dns-footer"):
            yield Label("press esc to go back", id="dns-back-hint")

    def _gradient_text(self, line: str, offset: int) -> Text:
        text = Text()
        colours = gradient_colours()
        n = len(colours)
        for k, char in enumerate(line):
            colour = colours[(k + offset) % n]
            text.append(char, style=colour)
        return text

    async def on_mount(self) -> None:
        self._logo_labels = tuple(
            self.query_one(f"#dns-logo-{i}", Label) for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#dns-back-hint", Label)
        self._output = self.query_one("#dns-output", Label)
        self.run_worker(self._animate_header())

    async def _animate_header(self) -> None:
        offset = 0
        colours = gradient_colours()
        n = len(colours)
        while True:
            for i, line in enumerate(_TITLE_LINES):
                self._logo_labels[i].update(self._gradient_text(line, offset))
            self._back_hint.update(
                self._gradient_text("press esc to go back", offset=offset)
            )
            offset = (offset + 1) % n
            await asyncio.sleep(0.08)

    async def on_button_pressed(self, event: Button.Pressed) -> None:
        btn_id = event.button.id
        if btn_id == "dns-lookup":
            await self._do_lookup()
        elif btn_id == "dns-clear":
            self._do_clear()

    async def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id != "dns-domain":
            return
        await self._do_lookup()

    async def _do_lookup(self) -> None:
        domain = self.query_one("#dns-domain", Input).value.strip()
        if not domain:
            self._output.update(Text(" enter a domain", style="#ff4444"))
            return
        record_type = self.query_one("#dns-record-type", Select).value
        if record_type == "all" or not isinstance(record_type, str):
            record_types = None
        else:
            record_types = [record_type]
        self._output.update(Text(" Resolving...", style="#7755aa"))
        try:
            from core.dns import format_dns_result, lookup_dns

            result = await lookup_dns(domain, record_types)
            self._output.update(format_dns_result(result))
        except Exception as e:
            self._output.update(Text(f" Error: {e}", style="#ff4444"))

    def _do_clear(self) -> None:
        self.query_one("#dns-domain", Input).value = ""
        self._output.update(Text(""))
