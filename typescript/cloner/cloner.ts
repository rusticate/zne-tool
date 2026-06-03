import PQueue from "p-queue";
import { consola } from "consola";
import type {
    cloner_options,
    cloner_result,
    cloner_error,
    resource,
} from "./types.ts";
import type { robots_state } from "./robots.ts";
import type { url_state } from "./url.ts";
import type { downloader_state } from "./downloader.ts";
import type { store_state } from "./store.ts";
import type { renderer_state } from "./renderer.ts";
import {
    fetch_robots,
    is_allowed,
    get_crawl_delay,
    get_sitemaps,
} from "./robots.ts";
import { extract_links } from "./crawler.ts";
import {
    downloader_create,
    fetch_text,
    fetch_buffer,
    downloader_on_idle,
} from "./downloader.ts";
import { rewrite_html } from "./html.ts";
import { rewrite_css } from "./css.ts";
import { rewrite_js } from "./js.ts";
import { parse_sitemap_urls } from "./xml.ts";
import {
    url_create,
    url_normalize,
    is_internal,
    get_local_path,
    classify_resource,
} from "./url.ts";
import { store_create, store_init, save_to_path, store_has } from "./store.ts";
import { renderer_create, render_page, renderer_close } from "./renderer.ts";
import { classify_framework_url } from "./frameworks.ts";

interface clone_progress {
    type: "progress";
    pages: number;
    assets: number;
    errors: number;
    pending: number;
    elapsed_ms: number;
}

interface clone_state {
    options: cloner_options;
    robots: robots_state;
    dl: downloader_state;
    url_state: url_state;
    store: store_state;
    renderer: renderer_state;
    queue: PQueue;
    render_lock: Promise<void>;
    visited: Set<string>;
    errors: cloner_error[];
    page_count: number;
    asset_count: number;
}

function emit_progress(state: clone_state, start: number): void {
    const progress: clone_progress = {
        type: "progress",
        pages: state.page_count,
        assets: state.asset_count,
        errors: state.errors.length,
        pending: state.queue.pending + state.queue.size,
        elapsed_ms: performance.now() - start,
    };
    Deno.stderr.writeSync(
        new TextEncoder().encode(JSON.stringify(progress) + "\n"),
    );
}

/**
 * @param options
 */
export async function run_clone(
    options: cloner_options,
): Promise<cloner_result> {
    const start = performance.now();
    const base = new URL(options.url);

    const renderer = await renderer_create(
        options.renderer,
        options.browser_wait,
    );

    consola.info(`Cloning ${base.href}`);
    consola.info(
        `Output: ${options.output} | Depth: ${options.depth} | Concurrency: ${options.concurrency} | Renderer: ${renderer.mode}`,
    );

    const state: clone_state = {
        options,
        robots: { robots: null, crawl_delay: 0 },
        dl: downloader_create(options.concurrency, options.delay),
        url_state: url_create(base),
        store: store_create(options.output),
        renderer,
        queue: new PQueue({ concurrency: options.concurrency }),
        render_lock: Promise.resolve(),
        visited: new Set(),
        errors: [],
        page_count: 0,
        asset_count: 0,
    };

    await store_init(state.store);

    if (options.respect_robots) {
        state.robots = await fetch_robots(base);
        const robots_delay = get_crawl_delay(state.robots);
        if (robots_delay > options.delay) {
            consola.info(
                `Overriding delay to robots.txt crawl delay: ${robots_delay}ms`,
            );
            state.options.delay = robots_delay;
        }
    }

    await discover_sitemaps(state, base);
    await process_page(state, base, 0);

    const progress_timer = setInterval(() => {
        emit_progress(state, start);
    }, 500);

    await state.queue.onIdle();
    clearInterval(progress_timer);
    emit_progress(state, start);

    await downloader_on_idle(state.dl);
    await renderer_close(state.renderer);

    const duration = performance.now() - start;
    consola.success(
        `Done -- ${state.page_count} pages, ${state.asset_count} assets in ${(duration / 1000).toFixed(1)}s`,
    );

    return {
        pages: state.page_count,
        assets: state.asset_count,
        errors: state.errors,
        duration,
        output_path: options.output,
    };
}

async function discover_sitemaps(state: clone_state, base: URL): Promise<void> {
    const sitemap_urls: URL[] = [];
    const declared = get_sitemaps(state.robots);
    for (const url of declared) {
        try {
            sitemap_urls.push(new URL(url));
        } catch {
            /* */
        }
    }
    // Only try /sitemap.xml if robots.txt didn't declare any sitemaps
    if (sitemap_urls.length === 0) {
        sitemap_urls.push(new URL("/sitemap.xml", base));
    }
    for (const sitemap_url of sitemap_urls) {
        const xml = await fetch_text(state.dl, sitemap_url);
        if (!xml) {
            consola.debug(`Sitemap not found: ${sitemap_url.pathname}`);
            continue;
        }
        const urls = parse_sitemap_urls(xml, base);
        consola.info(`Sitemap ${sitemap_url.pathname}: ${urls.length} URLs`);
        for (const url of urls) {
            if (is_internal(state.url_state, url)) {
                state.queue.add(() =>
                    process_page(state, url, 1).catch((err) => {
                        consola.debug(`Page error: ${(err as Error).message}`);
                    }),
                );
            }
        }
    }
}

/**
 * @param state
 * @param url
 * @param depth
 */
async function process_page(
    state: clone_state,
    url: URL,
    depth: number,
): Promise<void> {
    const key = url_normalize(url.href);
    if (state.visited.has(key)) return;
    if (depth > state.options.depth) return;
    if (state.options.respect_robots && !is_allowed(state.robots, url.href)) {
        consola.warn(`Blocked by robots.txt: ${url.href}`);
        return;
    }
    if (matches_filter(state.options.filter_patterns, url.href)) return;

    state.visited.add(key);
    consola.info(`Page [depth ${depth}]: ${url.href}`);

    let html: string | null = null;
    if (state.renderer.mode === "browser" && state.renderer.ws) {
        const prev = state.render_lock;
        let resolve: () => void = () => {};
        state.render_lock = new Promise((r) => {
            resolve = r;
        });
        await prev;
        try {
            html = await render_page(state.renderer, url);
            if (html) consola.info(`Rendered [browser]: ${url.href}`);
        } finally {
            resolve();
        }
    }
    if (!html) html = await fetch_text(state.dl, url);
    if (!html) {
        state.errors.push({ url: url.href, message: "Failed to fetch page" });
        consola.error(`Failed to fetch page: ${url.href}`);
        return;
    }

    const resources = extract_links(html, url, state.url_state);

    for (const asset of resources.filter((r) => r.type !== "html")) {
        if (is_next_data_url(asset.url)) {
            state.queue.add(() =>
                process_next_data(state, asset).catch((err) => {
                    consola.debug(`Next data error: ${(err as Error).message}`);
                }),
            );
        } else if (is_next_image_url(asset.url)) {
            state.queue.add(() =>
                process_next_image(state, asset).catch((err) => {
                    consola.debug(
                        `Next image error: ${(err as Error).message}`,
                    );
                }),
            );
        } else {
            state.queue.add(() =>
                process_asset(state, asset).catch((err) => {
                    consola.debug(`Asset error: ${(err as Error).message}`);
                }),
            );
        }
    }
    for (const page of resources.filter(
        (r) => r.type === "html" && is_internal(state.url_state, r.url),
    )) {
        state.queue.add(() =>
            process_page(state, page.url, depth + 1).catch((err) => {
                consola.debug(`Page error: ${(err as Error).message}`);
            }),
        );
    }

    const rewritten = rewrite_html(html, url, state.url_state);
    const local_path = get_local_path(state.url_state, url);
    await save_to_path(state.store, local_path, rewritten);
    state.page_count++;
}

/**
 * @param state
 * @param res
 */
async function process_asset(state: clone_state, res: resource): Promise<void> {
    const key = url_normalize(res.url.href);
    if (state.visited.has(key)) return;
    state.visited.add(key);

    if (state.options.respect_robots && !is_allowed(state.robots, res.url.href))
        return;
    if (matches_filter(state.options.filter_patterns, res.url.href)) return;

    const local_path = get_local_path(state.url_state, res.url);
    if (store_has(state.store, local_path)) return;

    // Skip non-essential framework resources, but only when both
    // the framework classifier and the extension-based classifier agree
    // the resource is "other". Framework classifiers use broad path prefixes
    // (e.g. /assets/) that can match CSS/JS files — we must not skip those.
    const fw_type = classify_framework_url(res.url);
    if (fw_type === "other" && res.type === "other") {
        consola.debug(`Skipping framework asset: ${res.url.href}`);
        return;
    }

    const content = await fetch_buffer(state.dl, res.url);
    if (!content) {
        state.errors.push({
            url: res.url.href,
            message: "Failed to fetch asset",
        });
        consola.error(`Failed to fetch asset: ${res.url.href}`);
        return;
    }

    let processed: string | Uint8Array = content;
    if (res.type === "css") {
        processed = rewrite_css(
            new TextDecoder().decode(content),
            res.url,
            state.url_state,
        );
    } else if (res.type === "javascript") {
        processed = await rewrite_js(
            new TextDecoder().decode(content),
            res.url,
            state.url_state,
        );
    }

    await save_to_path(state.store, local_path, processed);
    state.asset_count++;

    if (state.options.verbose) {
        const size =
            typeof processed === "string"
                ? processed.length
                : processed.byteLength;
        consola.debug(`Asset: ${local_path} (${res.type}, ${size} bytes)`);
    }
}

/**
 * @param patterns
 * @param url
 */
function matches_filter(patterns: string[], url: string): boolean {
    if (patterns.length === 0) return false;
    for (const pattern of patterns) {
        try {
            if (new RegExp(pattern).test(url)) return true;
        } catch {
            if (url.includes(pattern)) return true;
        }
    }
    return false;
}

function is_next_data_url(url: URL): boolean {
    return url.pathname.startsWith("/_next/data/");
}

function is_next_image_url(url: URL): boolean {
    return url.pathname.startsWith("/_next/image");
}

/**
 * @param state
 * @param res
 */
async function process_next_data(
    state: clone_state,
    res: resource,
): Promise<void> {
    const key = url_normalize(res.url.href);
    if (state.visited.has(key)) return;
    state.visited.add(key);

    const content = await fetch_text(state.dl, res.url);
    if (!content) {
        state.errors.push({
            url: res.url.href,
            message: "Failed to fetch next data",
        });
        consola.error(`Failed to fetch next data: ${res.url.href}`);
        return;
    }

    let json: any;
    try {
        json = JSON.parse(content);
    } catch {
        /* */
    }
    if (json?.pageProps) {
        crawl_json_for_urls_in_data(json.pageProps, res.url, state);
    }

    const pathname = res.url.pathname
        .replace(/\.json$/, "")
        .replace(/^\/_next\/data\/[^/]+/, "");
    const local = (pathname || "/index") + ".json";
    await save_to_path(state.store, local.slice(1), content);
    state.asset_count++;
}

/**
 * @param state
 * @param res
 */
async function process_next_image(
    state: clone_state,
    res: resource,
): Promise<void> {
    const key = url_normalize(res.url.href);
    if (state.visited.has(key)) return;
    state.visited.add(key);

    const source_url = res.url.searchParams.get("url");
    if (!source_url) {
        state.queue.add(() => process_asset(state, res));
        return;
    }

    try {
        const src = new URL(source_url);
        if (is_internal(state.url_state, src)) {
            state.queue.add(() => process_asset(state, { ...res, url: src }));
            return;
        }
    } catch {
        /* */
    }

    const content = await fetch_buffer(state.dl, res.url);
    if (!content) {
        state.errors.push({
            url: res.url.href,
            message: "Failed to fetch next image",
        });
        return;
    }
    const local_path = get_local_path(state.url_state, res.url);
    await save_to_path(state.store, local_path, content);
    state.asset_count++;
}

function crawl_json_for_urls_in_data(
    obj: unknown,
    base: URL,
    state: clone_state,
    depth: number = 3,
): void {
    if (depth <= 0 || !obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
        for (const item of obj)
            crawl_json_for_urls_in_data(item, base, state, depth - 1);
        return;
    }
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof val === "string" && val.length > 0) {
            const lower = key.toLowerCase();
            if (
                lower.includes("url") ||
                lower.includes("image") ||
                lower.includes("src") ||
                lower.includes("href") ||
                lower.includes("logo") ||
                lower.includes("avatar") ||
                lower.includes("thumbnail") ||
                lower.includes("icon") ||
                lower.includes("photo") ||
                lower.includes("media") ||
                lower.includes("banner")
            ) {
                const resolved = url_resolve(base, val);
                if (
                    resolved &&
                    is_internal(state.url_state, resolved) &&
                    (resolved.protocol === "http:" ||
                        resolved.protocol === "https:")
                ) {
                    const key2 = url_normalize(resolved.href);
                    if (!state.visited.has(key2)) {
                        state.queue.add(() =>
                            process_asset(state, {
                                url: resolved,
                                type: classify_resource(resolved),
                                depth: 0,
                                parent_url: base.href,
                            }),
                        );
                    }
                }
            }
        }
        if (val && typeof val === "object") {
            crawl_json_for_urls_in_data(val, base, state, depth - 1);
        }
    }
}
