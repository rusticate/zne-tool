from __future__ import annotations

import asyncio
from pathlib import Path

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.screen import Screen
from textual.widgets import Button, Input, Label

from core.theme import gradient_colours

_TITLE_LINES = (
    "███████╗███╗░░██╗███████╗",
    "╚════██║████╗░██║██╔════╝",
    "░░███╔═╝██╔██╗██║█████╗░░",
    "██╔══╝░░██║╚████║██╔══╝░░",
    "███████╗██║░╚███║███████╗",
    "╚══════╝╚═╝░░╚══╝╚══════╝",
)


class _whoisscreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "whois.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="whois-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"whois-logo-{i}")
            yield Label("WHOIS LOOKUP", id="whois-subtitle")
        with VerticalScroll(id="whois-body"):
            yield Label("Domain:", id="whois-domain-label")
            yield Input(
                placeholder="e.g. example.com",
                id="whois-domain",
            )
            with Horizontal(id="whois-btn-row"):
                yield Button("LOOKUP", id="whois-lookup", variant="primary")
                yield Button("CLEAR", id="whois-clear")
            yield Label("", id="whois-output")
        with Vertical(id="whois-footer"):
            yield Label("press esc to go back", id="whois-back-hint")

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
            self.query_one(f"#whois-logo-{i}", Label) for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#whois-back-hint", Label)
        self._output = self.query_one("#whois-output", Label)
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
        if btn_id == "whois-lookup":
            await self._do_lookup()
        elif btn_id == "whois-clear":
            self._do_clear()

    async def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id != "whois-domain":
            return
        await self._do_lookup()

    async def _do_lookup(self) -> None:
        domain = self.query_one("#whois-domain", Input).value.strip()
        if not domain:
            self._output.update(Text(" enter a domain", style="#ff4444"))
            return
        self._output.update(Text(" Looking up...", style="#7755aa"))
        try:
            from core.whois import format_whois_result, lookup_whois

            result = await lookup_whois(domain)
            self._output.update(format_whois_result(result))
        except Exception as e:
            self._output.update(Text(f" Error: {e}", style="#ff4444"))

    def _do_clear(self) -> None:
        self.query_one("#whois-domain", Input).value = ""
        self._output.update(Text(""))
