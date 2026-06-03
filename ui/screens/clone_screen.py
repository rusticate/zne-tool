from __future__ import annotations

import asyncio
import time
from pathlib import Path

from rich.text import Text
from textual.app import ComposeResult
from textual.containers import Horizontal, Vertical, VerticalScroll
from textual.screen import Screen
from textual.widgets import Button, Input, Label, ProgressBar, Switch

from core.theme import get_config, gradient_colours

_TITLE_LINES = (
    "███████╗███╗░░██╗███████╗",
    "╚════██║████╗░██║██╔════╝",
    "░░███╔═╝██╔██╗██║█████╗░░",
    "██╔══╝░░██║╚████║██╔══╝░░",
    "███████╗██║░╚███║███████╗",
    "╚══════╝╚═╝░░╚══╝╚══════╝",
)


class _clonescreen(Screen):
    CSS_PATH = str(Path(__file__).parent.parent.parent / "styles" / "clone.css")
    BINDINGS = (("escape", "back", "back"),)

    def action_back(self) -> None:
        self.app.pop_screen()

    def compose(self) -> ComposeResult:
        with Vertical(id="clone-header"):
            for i, line in enumerate(_TITLE_LINES):
                yield Label(Text(line), id=f"clone-logo-{i}")
            yield Label("WEBSITE CLONER", id="clone-subtitle")
        with Horizontal(id="clone-body"):
            with VerticalScroll(id="clone-controls"):
                yield Input(placeholder="URL  e.g. https://example.com", id="clone-url")
                yield Input(
                    placeholder="Output path  (default: ./cloned)", id="clone-output"
                )
                yield Input(placeholder="Depth  (default: 3)", id="clone-depth")
                yield Input(
                    placeholder="Concurrency  (default: 6)", id="clone-concurrency"
                )
                yield Input(placeholder="Delay ms  (default: 0)", id="clone-wait")
                with Horizontal(id="clone-toggle-row"):
                    yield Switch(value=True, id="clone-robots")
                    yield Label("respect robots.txt", id="clone-robots-label")
                with Horizontal(id="clone-toggle-row-2"):
                    yield Switch(value=False, id="clone-renderer")
                    yield Label("browser renderer", id="clone-renderer-label")
                with Horizontal(id="clone-btn-row"):
                    yield Button("CLONE", id="clone-start", variant="primary")
                    yield Button("CLEAR", id="clone-clear")
                    yield Button(
                        "STOP", id="clone-stop", variant="error", disabled=True
                    )
            with VerticalScroll(id="clone-output-area"):
                yield ProgressBar(
                    id="clone-progress", show_eta=False, show_percentage=False
                )
                yield Label("", id="clone-progress-label")
                yield Label("", id="clone-result")
        with Vertical(id="clone-footer"):
            yield Label("press esc to go back", id="clone-back-hint")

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
            self.query_one(f"#clone-logo-{i}", Label) for i in range(len(_TITLE_LINES))
        )
        self._back_hint = self.query_one("#clone-back-hint", Label)
        self._result = self.query_one("#clone-result", Label)
        self._progress = self.query_one("#clone-progress", ProgressBar)
        self._progress_label = self.query_one("#clone-progress-label", Label)
        self._start_btn = self.query_one("#clone-start", Button)
        self._stop_btn = self.query_one("#clone-stop", Button)
        self._cloning = False
        self._clone_start_time: float = 0.0
        self._last_progress_time: float = 0.0
        self._progress.display = False
        self._progress_label.display = False
        self._result.display = False
        self.run_worker(self._animate_header())
        self.run_worker(self._ensure_deps())

    async def _ensure_deps(self) -> None:
        from core.cloner import deps_cached

        if deps_cached():
            return
        from ui.components.dep_install_modal import _depinstallmodal

        self.app.push_screen(_depinstallmodal())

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

    def on_button_pressed(self, event: Button.Pressed) -> None:
        btn_id = event.button.id
        if btn_id == "clone-start":
            self.run_worker(self._do_clone())
        elif btn_id == "clone-clear":
            self._do_clear()
        elif btn_id == "clone-stop":
            self._do_stop()

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "clone-url":
            self.run_worker(self._do_clone())

    def _set_cloning(self, active: bool) -> None:
        self._cloning = active
        self._start_btn.disabled = active
        self._stop_btn.disabled = not active
        self._progress.display = active
        self._progress_label.display = active
        self._result.display = not active

    def _on_progress(self, progress) -> None:
        if not self._cloning:
            return
        total_items = progress.pages + progress.assets + progress.pending
        done_items = progress.pages + progress.assets
        if total_items > 0:
            self._progress.update(total=total_items, progress=done_items)
        elapsed = progress.elapsed_ms / 1000.0
        now = time.monotonic()
        if now - self._last_progress_time < 0.3 and done_items > 0:
            return
        self._last_progress_time = now
        cfg = get_config()
        colour = cfg.accent2
        if done_items > 0 and elapsed > 0:
            rate = done_items / elapsed
            remaining = max(progress.pending, 0)
            eta = remaining / rate if rate > 0 else 0
            eta_str = f"{eta:.0f}s" if eta < 60 else f"{eta / 60:.1f}m"
            self._progress_label.update(
                Text(
                    f" {progress.pages} pages | {progress.assets} assets | {rate:.1f}/s | ETA {eta_str}",
                    style=colour,
                )
            )
        else:
            self._progress_label.update(Text(" Discovering pages...", style=colour))

    async def _do_clone(self) -> None:
        url = self.query_one("#clone-url", Input).value.strip()
        if not url:
            self._result.update(Text(" enter a URL", style="#ff4444"))
            self._result.display = True
            return
        output = self.query_one("#clone-output", Input).value.strip() or "./cloned"
        depth_str = self.query_one("#clone-depth", Input).value.strip()
        conc_str = self.query_one("#clone-concurrency", Input).value.strip()
        robots = self.query_one("#clone-robots", Switch).value
        use_browser = self.query_one("#clone-renderer", Switch).value
        wait_str = self.query_one("#clone-wait", Input).value.strip()
        depth = int(depth_str) if depth_str.isdigit() else 3
        concurrency = int(conc_str) if conc_str.isdigit() else 6
        delay = int(wait_str) if wait_str.isdigit() else 0
        renderer = "browser" if use_browser else "static"
        self._set_cloning(True)
        self._progress.update(progress=0, total=100)
        self._result.update(Text(""))
        cfg = get_config()
        self._progress_label.update(Text(" Starting clone...", style=cfg.accent2))
        self._clone_start_time = time.monotonic()
        try:
            from core.cloner import format_clone_result, run_clone

            result = await run_clone(
                url=url,
                output=output,
                depth=depth,
                concurrency=concurrency,
                delay=delay,
                respect_robots=robots,
                renderer=renderer,
                browser_wait=2000,
                progress_callback=self._on_progress,
            )
            if self._cloning:
                self._progress.update(total=100, progress=100)
                self._result.update(format_clone_result(result))
                self._result.display = True
                elapsed = time.monotonic() - self._clone_start_time
                self._progress_label.update(
                    Text(f" Done in {elapsed:.1f}s", style=cfg.accent2)
                )
        except asyncio.CancelledError:
            self._result.update(Text(" Clone cancelled", style="#ff8844"))
            self._result.display = True
        except Exception as e:
            self._result.update(Text(f" Error: {e}", style="#ff4444"))
            self._result.display = True
        finally:
            self._set_cloning(False)

    def _do_stop(self) -> None:
        if not self._cloning:
            return
        self._cloning = False
        from core.cloner import _kill_clone_proc

        _kill_clone_proc()
        cfg = get_config()
        self._progress_label.update(Text(" Stopped", style=cfg.btn_red))
        self._set_cloning(False)

    def _do_clear(self) -> None:
        self.query_one("#clone-url", Input).value = ""
        self.query_one("#clone-output", Input).value = ""
        self.query_one("#clone-depth", Input).value = ""
        self.query_one("#clone-concurrency", Input).value = ""
        self.query_one("#clone-renderer", Switch).value = False
        self.query_one("#clone-wait", Input).value = ""
        self._result.update(Text(""))
        self._result.display = False
        self._progress.update(progress=0, total=100)
        self._progress_label.update(Text(""))
