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


class _usernamescreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "username.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="username-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"username-logo-{i}")
            yield Label("USERNAME RECON", id="username-subtitle")
        with VerticalScroll(id="username-body"):
            yield Label("Username:", id="username-target-label")
            yield Input(placeholder="e.g. johndoe", id="username-target")
            with Horizontal(id="username-opts-row"):
                with Vertical(id="username-concurrency-group"):
                    yield Label("Concurrency", id="username-concurrency-label")
                    yield Input(value="20", id="username-concurrency")
            with Horizontal(id="username-btn-row"):
                yield Button("SEARCH", id="username-search", variant="primary")
                yield Button("CLEAR", id="username-clear")
            yield Label("", id="username-output")
        with Vertical(id="username-footer"):
            yield Label("press esc to go back", id="username-back-hint")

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
            self.query_one(f"#username-logo-{i}", Label)
            for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#username-back-hint", Label)
        self._output = self.query_one("#username-output", Label)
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

    async def _do_search(self) -> None:
        username = self.query_one("#username-target", Input).value.strip()
        if not username:
            self._output.update(Text(" enter a username", style="#ff4444"))
            return
        try:
            concurrency = int(self.query_one("#username-concurrency", Input).value)
        except ValueError:
            concurrency = 20
        self._output.update(
            Text(" checking platforms; this might take a while.", style="#7755aa")
        )
        try:
            from core.username import format_username_result, lookup_username

            result = await lookup_username(username, concurrency)
            self._output.update(format_username_result(result))
        except Exception as e:
            self._output.update(Text(f" error: {e}", style="#ff4444"))

    def _do_clear(self) -> None:
        self.query_one("#username-target", Input).value = ""
        self._output.update(Text(""))

    async def on_button_pressed(self, event: Button.Pressed) -> None:
        btn_id = event.button.id
        if btn_id == "username-search":
            await self._do_search()
        elif btn_id == "username-clear":
            self._do_clear()

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "username-target":
            self.run_worker(self._do_search())
