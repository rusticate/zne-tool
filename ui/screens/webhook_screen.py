from __future__ import annotations

import asyncio
from pathlib import Path
from typing import TYPE_CHECKING

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import (
    Horizontal,
    Vertical,
    VerticalScroll,
)
from textual.screen import Screen
from textual.widgets import (
    Button,
    Input,
    Label,
    TextArea,
)

from core.theme import gradient_colours

if TYPE_CHECKING:
    from core.webhook import WebhookSpammer, webhookentry

_TITLE_LINES = (
    "███████╗███╗░░██╗███████╗",
    "╚════██║████╗░██║██╔════╝",
    "░░███╔═╝██╔██╗██║█████╗░░",
    "██╔══╝░░██║╚████║██╔══╝░░",
    "███████╗██║░╚███║███████╗",
    "╚══════╝╚═╝░░╚══╝╚══════╝",
)


class _webhookscreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "webhook.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="webhook-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"webhook-logo-{i}")
            yield Label("DISCORD WEBHOOK", id="webhook-subtitle")
        with VerticalScroll(id="webhook-body"):
            yield Label("Discord webhook URLs (one per line):", id="webhook-urls-label")
            yield TextArea(id="webhook-urls")
            yield Input(placeholder="message content", id="webhook-content")
            with Horizontal(id="webhook-name-url"):
                yield Input(placeholder="username override", id="webhook-username")
                yield Input(placeholder="avatar URL", id="webhook-avatar")
            with Horizontal(id="webhook-config-row"):
                yield Input(placeholder="config name (to save/load)", id="webhook-name")
                yield Input(placeholder="thread ID", id="webhook-thread-id")
            yield Label("Settings:", id="webhook-settings-label")
            with Horizontal(id="webhook-settings-row"):
                with Vertical(id="webhook-count-group"):
                    yield Label("Count", id="webhook-count-label")
                    yield Input(value="1", id="webhook-count")
                with Vertical(id="webhook-delay-group"):
                    yield Label("Delay (s)", id="webhook-delay-label")
                    yield Input(value="0.5", id="webhook-delay")
                with Vertical(id="webhook-concurrency-group"):
                    yield Label("Concurrency", id="webhook-concurrency-label")
                    yield Input(value="5", id="webhook-concurrency")
            with Horizontal(id="webhook-btn-row"):
                yield Button("SPAM", id="webhook-spam", variant="primary")
                yield Button("DELETE", id="webhook-delete", variant="error")
                yield Button("STOP", id="webhook-stop", variant="warning")
                yield Button("SAVE", id="webhook-save", variant="success")
                yield Button("LOAD", id="webhook-load")
            yield Label("", id="webhook-data")
        with Vertical(id="webhook-footer"):
            yield Label("press esc to go back", id="webhook-back-hint")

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
            self.query_one(f"#webhook-logo-{i}", Label)
            for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#webhook-back-hint", Label)
        self._data_label = self.query_one("#webhook-data", Label)
        self._spammer: WebhookSpammer | None = None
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

    def _build_entry(self) -> tuple[webhookentry | None, str]:
        from core.webhook import webhookentry

        urls = self.query_one("#webhook-urls", TextArea).text
        content = self.query_one("#webhook-content", Input).value.strip()
        username = self.query_one("#webhook-username", Input).value.strip()
        avatar_url = self.query_one("#webhook-avatar", Input).value.strip()
        name = self.query_one("#webhook-name", Input).value.strip()
        thread_id = self.query_one("#webhook-thread-id", Input).value.strip()
        count = int(self.query_one("#webhook-count", Input).value or "1")
        delay = float(self.query_one("#webhook-delay", Input).value or "0.5")
        concurrency = int(self.query_one("#webhook-concurrency", Input).value or "5")

        if not urls.strip():
            return None, "at least one webhook URL is required"
        if not content.strip():
            return None, "message content is required"

        entry = webhookentry(
            name=name or "unnamed",
            urls=urls,
            content=content,
            username=username,
            avatar_url=avatar_url,
            thread_id=thread_id,
            delay=delay,
            count=count,
            concurrency=concurrency,
        )
        return entry, ""

    def _render_result(self, result) -> Text:

        text = Text()
        text.append(" Sent: ", style="#9988bb")
        text.append(f"{result.sent}", style="#44ff88 bold")
        text.append("  Failed: ", style="#9988bb")
        text.append(f"{result.failed}", style="#ff4444 bold")
        text.append("  Rate-limited: ", style="#9988bb")
        text.append(f"{result.rate_limited}", style="#ffcc22 bold")
        text.append(
            f"  {result.total - result.sent - result.failed} remaining",
            style="#9988bb bold",
        )
        text.append("  Total: ", style="#9988bb")
        text.append(f"{result.total}", style="#ffcc22 bold")
        if result.errors:
            text.append("\n")
            for err in result.errors[:5]:
                text.append(f"   {err}\n", style="#ff6666")
            if len(result.errors) > 5:
                text.append(
                    f"   ... and {len(result.errors) - 5} more\n", style="#ff6666"
                )
        return text

    async def on_button_pressed(self, event: Button.Pressed) -> None:
        btn_id = event.button.id

        if btn_id == "webhook-spam":
            await self._do_spam()
        elif btn_id == "webhook-delete":
            await self._do_delete()
        elif btn_id == "webhook-stop":
            self._do_stop()
        elif btn_id == "webhook-save":
            self._do_save()
        elif btn_id == "webhook-load":
            self._do_load()

    async def _do_spam(self) -> None:
        entry, err = self._build_entry()
        if err or entry is None:
            self._data_label.update(Text(f" {err}", style="#ff4444"))
            return

        from core.webhook import WebhookSpammer

        spammer = WebhookSpammer(entry)
        self._spammer = spammer
        self._data_label.update(Text(" Spamming...", style="#7755aa"))

        async def _run():
            worker = asyncio.create_task(spammer.spam())
            while not worker.done():
                r = spammer.results
                self._data_label.update(
                    Text(
                        f" Sent: {r.sent}  Failed: {r.failed}  Rate-limited: {r.rate_limited}  {r.total - r.sent - r.failed} remaining",
                        style="#7755aa",
                    )
                )
                await asyncio.sleep(0.2)
            result = worker.result()
            self._data_label.update(self._render_result(result))

        self.run_worker(_run(), exclusive=True)

    async def _do_delete(self) -> None:
        entry, err = self._build_entry()
        if err or entry is None:
            self._data_label.update(Text(f" {err}", style="#ff4444"))
            return

        from core.webhook import WebhookSpammer

        spammer = WebhookSpammer(entry)
        self._spammer = spammer
        self._data_label.update(Text(" Deleting...", style="#7755aa"))

        async def _run():
            worker = asyncio.create_task(spammer.delete())
            while not worker.done():
                r = spammer.results
                self._data_label.update(
                    Text(
                        f" Deleted: {r.sent}  Failed: {r.failed}  Rate-limited: {r.rate_limited}  {r.total - r.sent - r.failed} remaining",
                        style="#7755aa",
                    )
                )
                await asyncio.sleep(0.2)
            result = worker.result()
            self._data_label.update(self._render_result(result))

        self.run_worker(_run(), exclusive=True)

    def _do_stop(self) -> None:
        if self._spammer is not None:
            self._spammer.cancel()
            self._data_label.update(Text(" Stopped.", style="#ffcc22"))
        else:
            self._data_label.update(Text(" Nothing to stop.", style="#ff4444"))

    def _do_save(self) -> None:
        entry, err = self._build_entry()
        if err or entry is None:
            self._data_label.update(Text(f" {err}", style="#ff4444"))
            return

        from core.webhook import save_webhook

        save_webhook(entry)
        self._data_label.update(Text(f" Saved as '{entry.name}'", style="#44ff88"))

    def _do_load(self) -> None:
        name = self.query_one("#webhook-name", Input).value.strip()
        if not name:
            self._data_label.update(
                Text(" Enter a config name to load", style="#ff4444")
            )
            return

        from core.webhook import load_webhooks

        entries = load_webhooks()
        match = None
        for e in entries:
            if e.name == name:
                match = e
                break

        if not match:
            self._data_label.update(Text(f" '{name}' not found", style="#ff4444"))
            return

        self.query_one("#webhook-urls", TextArea).text = match.urls
        self.query_one("#webhook-content", Input).value = match.content
        self.query_one("#webhook-username", Input).value = match.username
        self.query_one("#webhook-avatar", Input).value = match.avatar_url
        self.query_one("#webhook-thread-id", Input).value = match.thread_id
        self.query_one("#webhook-count", Input).value = str(match.count)
        self.query_one("#webhook-delay", Input).value = str(match.delay)
        self.query_one("#webhook-concurrency", Input).value = str(match.concurrency)

        self._data_label.update(Text(f" Loaded '{match.name}'", style="#44ff88"))

    def _do_delete_config(self) -> None:
        name = self.query_one("#webhook-name", Input).value.strip()
        if not name:
            self._data_label.update(
                Text(" Enter a config name to delete", style="#ff4444")
            )
            return

        from core.webhook import delete_webhook

        if delete_webhook(name):
            self._data_label.update(Text(f" Deleted '{name}'", style="#ffcc22"))
        else:
            self._data_label.update(Text(f" '{name}' not found", style="#ff4444"))
