import { consola } from "consola";
import type { renderer_mode } from "./types.ts";

export interface renderer_state {
    mode: renderer_mode;
    ws: WebSocket | null;
    browser_process: Deno.ChildProcess | null;
    wait_ms: number;
    _msg_id: number;
    _pending: Map<
        number,
        { resolve: (v: any) => void; reject: (e: Error) => void }
    >;
}

/**
 * @param mode
 * @param wait_ms
 */
export async function renderer_create(
    mode: renderer_mode,
    wait_ms: number,
): Promise<renderer_state> {
    const state: renderer_state = {
        mode,
        ws: null,
        browser_process: null,
        wait_ms,
        _msg_id: 0,
        _pending: new Map(),
    };

    if (mode !== "browser") return state;

    let browser_path = find_default_browser();
    if (!browser_path) browser_path = find_fallback_browser();
    if (!browser_path) browser_path = find_path_browser();

    if (!browser_path) {
        consola.warn("No browser found -- falling back to static mode.");
        state.mode = "static";
        return state;
    }

    try {
        const cmd = new Deno.Command(browser_path, {
            args: [
                "--headless",
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--single-process",
                "--disable-extensions",
                "--disable-software-rasterizer",
                "--js-flags=--max-old-space-size=256",
                "--remote-debugging-port=0",
                "about:blank",
            ],
            stdout: "piped",
            stderr: "piped",
        });
        const process = cmd.spawn();
        state.browser_process = process;

        const reader = process.stderr.readable.getReader();
        let ws_url = "";
        let buf = "";
        const deadline = Date.now() + 10_000;

        while (Date.now() < deadline) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += new TextDecoder().decode(value);
            const match = buf.match(/DevTools listening on (ws:\/\/.+)/);
            if (match) {
                ws_url = match[1];
                break;
            }
        }
        reader.releaseLock();

        if (!ws_url) throw new Error("Could not find DevTools websocket URL");

        state.ws = new WebSocket(ws_url);
        await new Promise<void>((resolve, reject) => {
            state.ws!.onopen = () => resolve();
            state.ws!.onerror = () =>
                reject(new Error("WebSocket connect failed"));
        });
        cdp_listen(state);

        consola.info(`Browser renderer: ${browser_path}`);
    } catch (err) {
        consola.warn(
            `Browser renderer failed, falling back to static: ${(err as Error).message}`,
        );
        state.mode = "static";
        if (state.browser_process) {
            try {
                state.browser_process.kill();
            } catch {
                /* */
            }
            state.browser_process = null;
        }
        if (state.ws) {
            try {
                state.ws.close();
            } catch {
                /* */
            }
            state.ws = null;
        }
    }

    return state;
}

/**
 * @param state
 * @param url
 */
export async function render_page(
    state: renderer_state,
    url: URL,
): Promise<string | null> {
    if (state.mode !== "browser" || !state.ws) return null;

    try {
        await cdp_send(state, "Page.enable");
        await cdp_send(state, "Page.navigate", { url: url.href });

        await new Promise((r) => setTimeout(r, 1000));

        if (state.wait_ms > 0) {
            await new Promise((r) => setTimeout(r, state.wait_ms));
        }

        const result = await cdp_send(state, "Runtime.evaluate", {
            expression: "document.documentElement.outerHTML",
            returnByValue: true,
        });

        return result?.result?.value ?? null;
    } catch (err) {
        consola.warn(
            `Browser render failed for ${url.href}: ${(err as Error).message}`,
        );
        return null;
    }
}

/**
 * @param state
 */
export async function renderer_close(state: renderer_state): Promise<void> {
    if (state.ws) {
        try {
            state.ws.close();
        } catch {
            /* */
        }
        state.ws = null;
    }
    if (state.browser_process) {
        try {
            state.browser_process.kill();
        } catch {
            /* */
        }
        try {
            await state.browser_process.status;
        } catch {
            /* */
        }
        state.browser_process = null;
    }
    if (state.mode === "browser") {
        consola.info("Headless browser closed");
    }
}

// ─── Primary: OS protocol handler detection ─────────────────────────────

function find_default_browser(): string | null {
    if (Deno.build.os === "windows") return find_default_browser_windows();
    if (Deno.build.os === "darwin") return find_default_browser_macos();
    return find_default_browser_linux();
}

// ── Windows: Registry ProgId → ftype resolution ──────────────────────────
//
//   reg query "HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice" /v ProgId
//
//   ProgId values:
//     ChromeHTML    → Google Chrome
//     MSEdgeHTM     → Microsoft Edge
//     FirefoxURL-308046B0AF4A39CB → Mozilla Firefox (with suffix)
//     BraveHTML     → Brave
//     VivaldiHTM    → Vivaldi
//     OperaStable    → Opera
//
//   Then: ftype <ProgId> → extract the exe path from the shell open command
//
function find_default_browser_windows(): string | null {
    let progid: string | null = null;

    // Query the http UserChoice first, fall back to https
    for (const scheme of ["http", "https"]) {
        try {
            const r = new Deno.Command("reg", {
                args: [
                    "query",
                    `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\${scheme}\\UserChoice`,
                    "/v",
                    "ProgId",
                ],
                stdout: "piped",
                stderr: "piped",
            }).outputSync();
            if (r.success) {
                const out = new TextDecoder().decode(r.stdout);
                const m = out.match(/ProgId\s+REG_SZ\s+(\S+)/);
                if (m) {
                    progid = m[1];
                    break;
                }
            }
        } catch {
            /* */
        }
    }
    if (!progid) return null;

    // Try the well-known ProgId → path map first
    const mapped = progid_to_path(progid);
    if (mapped) return mapped;

    // Fall back to ftype: extracts the exe from the shell open command
    // e.g. ftype ChromeHTML → "C:\Program Files\Google\Chrome\Application\chrome.exe" -- "%1"
    try {
        const r = new Deno.Command("cmd", {
            args: ["/c", `ftype ${progid}`],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            const out = new TextDecoder().decode(r.stdout);
            // ftype output: ProgId="C:\path\to\browser.exe" -arg
            const m = out.match(/="([^"]+\.exe)"/i);
            if (m) return m[1];
        }
    } catch {
        /* */
    }

    return null;
}

function progid_to_path(progid: string): string | null {
    const pf = Deno.env.get("ProgramFiles") ?? "C:\\Program Files";
    const pf86 = Deno.env.get("ProgramFiles(X86)") ?? "C:\\Program Files (x86)";
    const local = Deno.env.get("LOCALAPPDATA") ?? "";

    // Match known ProgId prefixes — some ProgIds include a suffix (e.g. FirefoxURL-308046B0AF4A39CB)
    const lower = progid.toLowerCase();
    if (lower.startsWith("chromehtml")) {
        return try_stat(
            `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
            `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
            `${local}\\Google\\Chrome\\Application\\chrome.exe`,
        );
    }
    if (lower.startsWith("msedgehtm")) {
        return try_stat(
            `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`,
        );
    }
    if (lower.startsWith("firefoxurl")) {
        return try_stat(
            `${pf}\\Mozilla Firefox\\firefox.exe`,
            `${pf86}\\Mozilla Firefox\\firefox.exe`,
        );
    }
    if (lower.startsWith("bravehtml")) {
        return try_stat(
            `${local}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
            `${pf}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
        );
    }
    if (lower.startsWith("vivaldihtm")) {
        return try_stat(`${local}\\Vivaldi\\Application\\vivaldi.exe`);
    }
    if (lower.startsWith("operastable") || lower.startsWith("operahotel")) {
        return try_stat(
            `${local}\\Opera\\launcher.exe`,
            `${pf86}\\Opera\\launcher.exe`,
        );
    }
    return null;
}

// ── macOS: LaunchServices bundle identifier resolution ────────────────────
//
//   defaults read ~/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist \
//     | grep -B1 "https" | grep LSHandlerRoleAll
//
//   If no override exists, the system defaults to Safari.
//
function find_default_browser_macos(): string | null {
    // Method 1: defaults read — the canonical way
    try {
        const plist =
            Deno.env.get("HOME") +
            "/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist";
        const r = new Deno.Command("defaults", {
            args: ["read", plist],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            const out = new TextDecoder().decode(r.stdout);
            const bundle = parse_ls_handlers(out);
            if (bundle) return bundle_to_path(bundle);
        }
    } catch {
        /* */
    }

    // Method 2: plutil -extract as fallback (handles binary plists)
    try {
        const plist =
            Deno.env.get("HOME") +
            "/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist";
        const r = new Deno.Command("plutil", {
            args: ["-extract", "LSHandlers", "xml1", "-o", "-", plist],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            const xml = new TextDecoder().decode(r.stdout);
            const blocks = xml.split("<dict>");
            for (const block of blocks) {
                if (!block.includes("LSHandlerURLScheme")) continue;
                if (!block.includes("https")) continue;
                const m = block.match(
                    /<key>LSHandlerRoleAll<\/key>\s*<string>([^<]+)<\/string>/,
                );
                if (m) return bundle_to_path(m[1]);
            }
        }
    } catch {
        /* */
    }

    // No override found — macOS defaults to Safari
    const safari = "/Applications/Safari.app/Contents/MacOS/Safari";
    if (file_exists(safari)) return safari;

    return null;
}

/**
 * Parse the text output of `defaults read` to find the bundle ID
 * that handles the https scheme.
 *
 * Output looks like:
 *     LSHandlers =     (
 *             {
 *                 LSHandlerURLScheme = https;
 *                 LSHandlerRoleAll = "com.google.chrome";
 *             },
 *             ...
 *     );
 */
function parse_ls_handlers(text: string): string | null {
    // Split on handler entries — each starts with {
    // We look for blocks containing both LSHandlerURLScheme = https AND LSHandlerRoleAll
    const entries = text.split(/\{\s*/);
    let lastHttpBundle: string | null = null;

    for (const entry of entries) {
        const schemeMatch = entry.match(
            /LSHandlerURLScheme\s*=\s*"?(https?)"?\s*;/,
        );
        if (!schemeMatch) continue;

        const roleMatch = entry.match(/LSHandlerRoleAll\s*=\s*"([^"]+)"\s*;/);
        if (roleMatch) {
            // Prefer https, fall back to http
            if (schemeMatch[1] === "https") return roleMatch[1];
            lastHttpBundle = roleMatch[1];
        }
    }

    return lastHttpBundle;
}

// ── Linux: xdg-settings / xdg-mime → .desktop → Exec ─────────────────────
//
//   xdg-settings get default-web-browser
//   xdg-mime query default x-scheme-handler/http
//
//   Both return a .desktop filename (e.g. google-chrome.desktop, firefox.desktop)
//   which is resolved to an executable by parsing the Exec= line.
//
function find_default_browser_linux(): string | null {
    // Method A: xdg-settings get default-web-browser
    try {
        const r = new Deno.Command("xdg-settings", {
            args: ["get", "default-web-browser"],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            const desktop = new TextDecoder().decode(r.stdout).trim();
            if (desktop) {
                const resolved = resolve_linux_browser(desktop);
                if (resolved) return resolved;
            }
        }
    } catch {
        /* */
    }

    // Method B: xdg-mime query default x-scheme-handler/http
    try {
        const r = new Deno.Command("xdg-mime", {
            args: ["query", "default", "x-scheme-handler/http"],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            const desktop = new TextDecoder().decode(r.stdout).trim();
            if (desktop) {
                const resolved = resolve_linux_browser(desktop);
                if (resolved) return resolved;
            }
        }
    } catch {
        /* */
    }

    return null;
}

/**
 * Resolve a .desktop file name to a browser executable.
 * Tries: 1) Parse Exec= from the .desktop file, 2) `which` the basename.
 */
function resolve_linux_browser(desktop: string): string | null {
    // Try parsing the .desktop file for Exec= line
    const resolved = resolve_desktop_exec(desktop);
    if (resolved) return resolved;

    // Fall back to `which` using the desktop basename
    const base = desktop.replace(".desktop", "");
    for (const suffix of ["", "-stable", "-browser", "-bin"]) {
        const p = try_which(base + suffix);
        if (p) return p;
    }

    return null;
}

// ─── Secondary: $PATH lookup ────────────────────────────────────────────

function find_path_browser(): string | null {
    const candidates =
        Deno.build.os === "windows"
            ? ["chrome", "msedge", "firefox", "brave", "vivaldi", "opera"]
            : Deno.build.os === "darwin"
              ? [
                    "google-chrome-stable",
                    "google-chrome",
                    "chromium",
                    "microsoft-edge-stable",
                    "firefox",
                    "brave-browser",
                    "vivaldi",
                    "opera",
                    "epiphany",
                ]
              : [
                    "google-chrome-stable",
                    "google-chrome",
                    "chromium-browser",
                    "chromium",
                    "microsoft-edge-stable",
                    "microsoft-edge",
                    "firefox",
                    "firefox-esr",
                    "brave-browser",
                    "vivaldi-stable",
                    "vivaldi",
                    "opera",
                    "epiphany",
                    "midori",
                    "falkon",
                    "qutebrowser",
                ];
    for (const cmd of candidates) {
        const p = try_which(cmd);
        if (p && file_exists(p)) return p;
    }
    return null;
}

// ─── Tertiary: Known install paths ───────────────────────────────────────

function find_fallback_browser(): string | null {
    const candidates: string[] = [];

    if (Deno.build.os === "windows") {
        const pf = Deno.env.get("ProgramFiles") ?? "C:\\Program Files";
        const pf86 =
            Deno.env.get("ProgramFiles(X86)") ?? "C:\\Program Files (x86)";
        const local = Deno.env.get("LOCALAPPDATA") ?? "";
        candidates.push(
            `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
            `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
            `${local}\\Google\\Chrome\\Application\\chrome.exe`,
            `${pf}\\Mozilla Firefox\\firefox.exe`,
            `${pf86}\\Mozilla Firefox\\firefox.exe`,
            `${local}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
            `${local}\\Vivaldi\\Application\\vivaldi.exe`,
            `${local}\\Opera\\launcher.exe`,
            `${pf}\\Chromium\\Application\\chrome.exe`,
            `${pf86}\\Chromium\\Application\\chrome.exe`,
            `${local}\\Chromium\\Application\\chrome.exe`,
        );
    } else if (Deno.build.os === "darwin") {
        candidates.push(
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Firefox.app/Contents/MacOS/firefox",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
            "/Applications/Vivaldi.app/Contents/MacOS/Vivaldi",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            "/Applications/Safari.app/Contents/MacOS/Safari",
        );
    } else {
        const bins = [
            "google-chrome-stable",
            "google-chrome",
            "chromium-browser",
            "chromium",
            "microsoft-edge-stable",
            "microsoft-edge",
            "firefox",
            "firefox-esr",
            "brave-browser",
            "vivaldi-stable",
            "vivaldi",
            "opera",
        ];
        for (const b of bins) {
            const p = try_which(b);
            if (p) candidates.push(p);
        }
    }

    for (const p of candidates) {
        if (file_exists(p)) return p;
    }
    return null;
}

// ─── Utilities ──────────────────────────────────────────────────────────

function file_exists(path: string): boolean {
    try {
        return Deno.statSync(path).isFile;
    } catch {
        return false;
    }
}

function try_stat(...paths: string[]): string | null {
    for (const p of paths) {
        if (file_exists(p)) return p;
    }
    return null;
}

function try_which(cmd: string): string | null {
    // On Windows use `where`, everywhere else use `which`
    const bin = Deno.build.os === "windows" ? "where" : "which";
    try {
        const r = new Deno.Command(bin, {
            args: [cmd],
            stdout: "piped",
            stderr: "piped",
        }).outputSync();
        if (r.success) {
            // `where` can return multiple lines; take the first
            const out = new TextDecoder().decode(r.stdout).trim();
            const first = out.split(/\r?\n/)[0]!.trim();
            return first || null;
        }
    } catch {
        /* */
    }
    return null;
}

function resolve_desktop_exec(desktop: string): string | null {
    const dirs = [
        "/usr/share/applications",
        "/usr/local/share/applications",
        `${Deno.env.get("HOME") ?? ""}/.local/share/applications`,
        `/var/lib/snapd/desktop/applications`,
        `${Deno.env.get("HOME") ?? ""}/.nix-profile/share/applications`,
        `/run/current-system/sw/share/applications`,
    ];
    for (const d of dirs) {
        try {
            const content = Deno.readTextFileSync(`${d}/${desktop}`);
            // Exec= line — take the command, strip arguments and % placeholders
            const m = content.match(/^Exec\s*=\s*(.+)$/m);
            if (m) {
                let exec = m[1].trim();
                // Remove Desktop File % placeholders (%u, %U, %f, %F, etc.)
                exec = exec.replace(/\s%[uUfFdk].*$/, "");
                // If the exec path is quoted, extract it
                const quoted = exec.match(/^"([^"]+)"/);
                if (quoted) return quoted[1];
                // Otherwise take the first token
                return exec.split(/\s+/)[0]!;
            }
        } catch {
            continue;
        }
    }
    return null;
}

function bundle_to_path(bundle: string): string | null {
    const map: Record<string, string> = {
        "com.google.chrome":
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "org.mozilla.firefox":
            "/Applications/Firefox.app/Contents/MacOS/firefox",
        "com.microsoft.edgemac":
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "com.apple.safari": "/Applications/Safari.app/Contents/MacOS/Safari",
        "com.brave.browser":
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "com.vivaldi.vivaldi":
            "/Applications/Vivaldi.app/Contents/MacOS/Vivaldi",
        "org.chromium.chromium":
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "com.operasoftware.Opera":
            "/Applications/Opera.app/Contents/MacOS/Opera",
        "com.arc": "/Applications/Arc.app/Contents/MacOS/Arc",
    };
    const path = map[bundle];
    if (path && file_exists(path)) return path;
    return null;
}

async function cdp_send(
    state: renderer_state,
    method: string,
    params: Record<string, unknown> = {},
): Promise<any> {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        throw new Error("CDP websocket not connected");
    }
    const id = ++state._msg_id;
    const msg = JSON.stringify({ id, method, params });
    return new Promise((resolve, reject) => {
        state._pending.set(id, { resolve, reject });
        state.ws!.send(msg);
    });
}

function cdp_listen(state: renderer_state): void {
    if (!state.ws) return;
    state.ws.onmessage = (ev) => {
        const data = JSON.parse(ev.data);
        const id = data.id;
        if (id && state._pending.has(id)) {
            const { resolve, reject } = state._pending.get(id)!;
            state._pending.delete(id);
            if (data.error) reject(new Error(data.error.message));
            else resolve(data.result);
        }
    };
    state.ws.onclose = () => {
        for (const [, p] of state._pending) p.reject(new Error("ws closed"));
        state._pending.clear();
    };
}
