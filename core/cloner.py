from __future__ import annotations

import asyncio
import shutil
import time
from pathlib import Path
from typing import Callable

from msgspec import Struct
from rich.text import Text

from core.serializer import jdecode, jencode
from core.theme import get_config

_CACHE_MARKER = Path.home() / ".config" / "zne" / "deno_cached"

_active_proc: asyncio.subprocess.Process | None = None


class cloneerror(Struct, frozen=True):
    url: str
    message: str


class cloneresult(Struct, frozen=True):
    pages: int
    assets: int
    errors: tuple[cloneerror, ...] = ()
    duration: float = 0.0
    output_path: str = ""


class cloneprogress(Struct, frozen=True):
    pages: int = 0
    assets: int = 0
    errors: int = 0
    pending: int = 0
    elapsed_ms: float = 0.0


async def find_deno() -> str | None:
    deno = shutil.which("deno")
    if deno is not None:
        return deno
    try:
        from deno import find_deno_bin

        return find_deno_bin()
    except ImportError:
        return None


def deps_cached() -> bool:
    return _CACHE_MARKER.exists()


def _count_deps() -> int:
    deno_json = Path(__file__).resolve().parent.parent / "typescript" / "deno.json"
    try:
        data = jdecode(deno_json.read_bytes())
        return len(data.get("imports", {}))
    except Exception:
        return 20


async def cache_deno_deps(
    progress_callback: Callable[[int, int, float], None] | None = None,
) -> None:
    deno = await find_deno()
    if deno is None:
        raise RuntimeError(
            "deno not found. install with: pip install deno  or  https://deno.land"
        )

    total = _count_deps()
    start = time.monotonic()
    downloaded = 0

    proc = await asyncio.create_subprocess_exec(
        deno,
        "cache",
        _script_path(),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    while True:
        line = await proc.stderr.readline()
        if not line:
            break
        text = line.decode(errors="replace").strip()
        if "Download" in text:
            downloaded += 1
            elapsed = time.monotonic() - start
            if progress_callback:
                progress_callback(downloaded, total, elapsed)

    try:
        await asyncio.wait_for(proc.wait(), timeout=300)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        raise RuntimeError("deno cache timed out after 300s")

    if proc.returncode != 0:
        raise RuntimeError("deno cache failed")

    _CACHE_MARKER.parent.mkdir(parents=True, exist_ok=True)
    _CACHE_MARKER.write_text("1")


def _script_path() -> str:
    return str(Path(__file__).resolve().parent.parent / "typescript" / "mod.ts")


async def run_clone(
    url: str,
    output: str = "./cloned",
    depth: int = 3,
    concurrency: int = 6,
    delay: int = 0,
    respect_robots: bool = True,
    filter_patterns: tuple[str, ...] = (),
    verbose: bool = False,
    renderer: str = "static",
    browser_wait: int = 2000,
    progress_callback: Callable[[cloneprogress], None] | None = None,
) -> cloneresult:
    deno = await find_deno()
    if deno is None:
        raise RuntimeError(
            "deno not found. install with: pip install deno  or  https://deno.land"
        )

    if not url.startswith("http://") and not url.startswith("https://"):
        url = f"https://{url}"

    args_json = jencode(
        {
            "url": url,
            "output": output,
            "depth": depth,
            "concurrency": concurrency,
            "delay": delay,
            "respect_robots": respect_robots,
            "filter_patterns": list(filter_patterns),
            "verbose": verbose,
            "renderer": renderer,
            "browser_wait": browser_wait,
        }
    ).decode()

    proc = await asyncio.create_subprocess_exec(
        deno,
        "run",
        "--allow-net",
        "--allow-read",
        "--allow-write",
        "--allow-env",
        "--allow-run",
        _script_path(),
        args_json,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    global _active_proc
    _active_proc = proc

    stderr_lines: list[str] = []

    async def _read_stderr() -> None:
        assert proc.stderr is not None
        while True:
            line = await proc.stderr.readline()
            if not line:
                break
            text = line.decode(errors="replace").strip()
            if not text:
                continue
            stderr_lines.append(text)
            if text.startswith("{") and text.endswith("}"):
                try:
                    parsed = jdecode(text.encode())
                    if isinstance(parsed, dict) and parsed.get("type") == "progress":
                        prog = cloneprogress(
                            pages=parsed.get("pages", 0),
                            assets=parsed.get("assets", 0),
                            errors=parsed.get("errors", 0),
                            pending=parsed.get("pending", 0),
                            elapsed_ms=parsed.get("elapsed_ms", 0.0),
                        )
                        if progress_callback:
                            progress_callback(prog)
                        continue
                except Exception:
                    pass

    try:
        stderr_task = asyncio.create_task(_read_stderr())
        assert proc.stdout is not None
        stdout_data = await asyncio.wait_for(proc.stdout.read(), timeout=600)
        await proc.wait()
        await stderr_task
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        raise RuntimeError("clone timed out after 600s")
    finally:
        _active_proc = None

    if proc.returncode != 0:
        err_raw = (
            "\n".join(stderr_lines) or stdout_data.decode().strip() or "unknown error"
        )
        try:
            for line in reversed(stderr_lines):
                stripped = line.strip()
                if stripped.startswith("{") and stripped.endswith("}"):
                    parsed = jdecode(stripped.encode())
                    if isinstance(parsed, dict) and "error" in parsed:
                        err_raw = parsed["error"]
                        break
        except Exception:
            pass
        lines = err_raw.split("\n")
        cleaned = []
        for line in lines:
            s = line.strip()
            if (
                s
                and not s.startswith("WARN")
                and not s.startswith("ERROR")
                and not s.startswith("INFO")
                and not s.startswith("LOG")
            ):
                cleaned.append(s)
        if cleaned:
            err_raw = cleaned[-1]
        raise RuntimeError(f"clone failed: {err_raw}")

    raw = stdout_data.decode(errors="replace").strip()
    json_line = raw.rsplit("\n", 1)[-1]
    try:
        data = jdecode(json_line.encode())
    except Exception:
        raise RuntimeError(f"unexpected deno output: {raw}")

    return cloneresult(
        pages=data.get("pages", 0),
        assets=data.get("assets", 0),
        errors=tuple(cloneerror(**e) for e in data.get("errors", [])),
        duration=data.get("duration", 0.0),
        output_path=data.get("output_path", ""),
    )


def _kill_clone_proc() -> None:
    global _active_proc
    if _active_proc is not None and _active_proc.returncode is None:
        _active_proc.kill()
    _active_proc = None


def format_clone_result(result: cloneresult) -> Text:
    cfg = get_config()
    header = f"bold {cfg.accent}"
    label = f"bold {cfg.accent2}"
    value = cfg.output_text
    muted = cfg.muted_2
    err_header = f"bold {cfg.btn_red}"
    err_url = cfg.btn_red
    err_msg = cfg.btn_red

    text = Text()
    text.append(" CLONE COMPLETE", style=header)
    text.append("\n")
    text.append(f"  Pages:   ", style=label)
    text.append(f"{result.pages}", style=value)
    text.append("\n")
    text.append(f"  Assets:  ", style=label)
    text.append(f"{result.assets}", style=value)
    text.append("\n")
    secs = result.duration / 1000
    text.append(f"  Time:    ", style=label)
    text.append(f"{secs:.1f}s", style=value)
    text.append("\n")
    text.append(f"  Output:  ", style=label)
    text.append(f"{result.output_path}", style=value)

    if result.errors:
        text.append("\n")
        text.append(f"  Errors:  ", style=err_header)
        text.append(f"{len(result.errors)}", style=err_url)
        for err in result.errors[:10]:
            text.append("\n")
            text.append(f"    {err.url}", style=err_url)
            text.append(f" — {err.message}", style=err_msg)

    return text
