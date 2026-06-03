from __future__ import annotations

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import Label

from core.theme import gradient_colours


class _depinstallmodal(ModalScreen):
    BINDINGS = (("escape", "dismiss_error", "Close"),)

    def __init__(self, **kwargs) -> None:
        self._total = 0
        self._downloaded = 0
        self._elapsed = 0.0
        self._error: str | None = None
        super().__init__(**kwargs)

    def compose(self) -> ComposeResult:
        with Vertical(id="dep-install-modal"):
            yield Label("Installing Deno Dependencies", id="dep-install-title")
            yield Label("", id="dep-install-bar")
            yield Label("", id="dep-install-info")

    async def on_mount(self) -> None:
        self._title_label = self.query_one("#dep-install-title", Label)
        self._bar_label = self.query_one("#dep-install-bar", Label)
        self._info_label = self.query_one("#dep-install-info", Label)
        self._update_display()
        self.run_worker(self._run_cache())

    async def _run_cache(self) -> None:
        from core.cloner import cache_deno_deps

        try:
            await cache_deno_deps(progress_callback=self._on_progress)
        except Exception as e:
            self._error = str(e)
            self._title_label.update(Text("Installation Failed", style="bold #ff4444"))
            self._bar_label.update(Text(""))
            self._info_label.update(
                Text(f" {self._error}\n Press Esc to close", style="#ff4444")
            )
            return
        self.app.pop_screen()

    def _on_progress(self, downloaded: int, total: int, elapsed: float) -> None:
        self._downloaded = downloaded
        self._total = max(total, downloaded)
        self._elapsed = elapsed
        self._update_display()

    def _update_display(self) -> None:
        if self._total <= 0:
            return

        colours = gradient_colours()
        pct = min(self._downloaded / self._total, 1.0)
        bar_len = 20
        filled = int(pct * bar_len)
        bar = "█" * filled + "░" * (bar_len - filled)

        speed = self._downloaded / self._elapsed if self._elapsed > 0 else 0
        remaining = max(self._total - self._downloaded, 0)
        eta = remaining / speed if speed > 0 else 0

        colour = colours[min(self._downloaded, len(colours) - 1)]

        self._title_label.update(
            Text("Installing Deno Dependencies", style=f"bold {colour}")
        )
        self._bar_label.update(
            Text(
                f" [{bar}] {self._downloaded}/{self._total} {pct:.0%}",
                style=f"bold {colour}",
            )
        )

        if self._downloaded > 0 and speed > 0:
            self._info_label.update(
                Text(f" {speed:.1f} deps/s | ~{eta:.0f}s remaining", style=colour)
            )
        else:
            self._info_label.update(Text(" Calculating...", style=colour))

    def action_dismiss_error(self) -> None:
        self.app.pop_screen()
