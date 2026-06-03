from __future__ import annotations

import asyncio
from pathlib import Path

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.screen import Screen
from textual.widgets import Button, Input, Label

from core.ip import format_ip_result, lookup_ip
from core.theme import gradient_colours

_TITLE_LINES = (
    "███████╗███╗░░██╗███████╗",
    "╚════██║████╗░██║██╔════╝",
    "░░███╔═╝██╔██╗██║█████╗░░",
    "██╔══╝░░██║╚████║██╔══╝░░",
    "███████╗██║░╚███║███████╗",
    "╚══════╝╚═╝░░╚══╝╚══════╝",
)


class _ipscreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "ip.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="ip-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"ip-logo-{i}")
            yield Label("IP INTEL", id="ip-subtitle")
        with VerticalScroll(id="ip-body"):
            yield Label("IP address or domain:", id="ip-target-label")
            yield Input(placeholder="e.g. 1.1.1.1 or example.com", id="ip-target")
            with Horizontal(id="ip-btn-row"):
                yield Button("LOOKUP", id="ip-lookup", variant="primary")
                yield Button("CLEAR", id="ip-clear")
            yield Label("", id="ip-output")
        with Vertical(id="ip-footer"):
            yield Label("press esc to go back", id="ip-back-hint")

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
            self.query_one(f"#ip-logo-{i}", Label) for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#ip-back-hint", Label)
        self._output = self.query_one("#ip-output", Label)
        self.run_worker(self._animate_header())

    async def _animate_header(self) -> None:
        colours = gradient_colours()
        n = len(colours)
        offset = 0
        while True:
            for i, line in enumerate(_TITLE_LINES):
                self._logo_labels[i].update(self._gradient_text(line, offset))
            self._back_hint.update(
                self._gradient_text("press esc to go back", offset=offset)
            )
            offset = (offset + 1) % n
            await asyncio.sleep(0.08)

    async def _do_lookup(self) -> None:
        target = self.query_one("#ip-target", Input).value.strip()
        if not target:
            self._output.update(Text(" enter an IP or domain", style="#ff4444"))
            return
        self._output.update(Text(" Looking up...", style="#7755aa"))
        try:
            result = await lookup_ip(target)
            self._output.update(format_ip_result(result))
        except Exception as e:
            self._output.update(Text(f" error: {e}", style="#ff4444"))

    def _do_clear(self) -> None:
        self.query_one("#ip-target", Input).value = ""
        self._output.update(Text(""))

    async def on_button_pressed(self, event: Button.Pressed) -> None:
        btn_id = event.button.id
        if btn_id == "ip-lookup":
            await self._do_lookup()
        elif btn_id == "ip-clear":
            self._do_clear()

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "ip-target":
            self.run_worker(self._do_lookup())
