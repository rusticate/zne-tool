import { run_clone } from "./cloner/cloner.ts";
import { url_create } from "./cloner/url.ts";
import {
    fetch_robots,
    is_allowed,
    get_crawl_delay,
    get_sitemaps,
} from "./cloner/robots.ts";
import { extract_links } from "./cloner/crawler.ts";
import {
    downloader_create,
    fetch_text,
    fetch_buffer,
} from "./cloner/downloader.ts";
import { rewrite_html } from "./cloner/html.ts";
import { rewrite_css, rewrite_css_postcss } from "./cloner/css.ts";
import { rewrite_js, rewrite_js_sync } from "./cloner/js.ts";
import {
    parse_sitemap_urls,
    rewrite_sitemap,
    rewrite_feed,
} from "./cloner/xml.ts";
import {
    url_normalize,
    url_resolve,
    is_internal,
    is_same_domain,
    get_local_path,
    classify_resource,
} from "./cloner/url.ts";
import {
    store_create,
    store_init,
    save_to_path,
    save_url,
    hash_content,
    detect_mime,
    store_has,
} from "./cloner/store.ts";

export type {
    cloner_options,
    cloner_result,
    cloner_error,
    resource,
    resource_type,
    renderer_mode,
} from "./cloner/types.ts";

export {
    run_clone,
    url_create,
    url_normalize,
    url_resolve,
    is_internal,
    is_same_domain,
    get_local_path,
    classify_resource,
    fetch_robots,
    is_allowed,
    get_crawl_delay,
    get_sitemaps,
    extract_links,
    downloader_create,
    fetch_text,
    fetch_buffer,
    rewrite_html,
    rewrite_css,
    rewrite_css_postcss,
    rewrite_js,
    rewrite_js_sync,
    parse_sitemap_urls,
    rewrite_sitemap,
    rewrite_feed,
    store_create,
    store_init,
    save_to_path,
    save_url,
    hash_content,
    detect_mime,
    store_has,
};

async function main() {
    const raw = Deno.args[0];
    if (!raw) {
        console.error(
            JSON.stringify({
                error: "No arguments provided. Pass a JSON object as the first argument.",
            }),
        );
        Deno.exit(1);
    }

    let args: Record<string, unknown>;
    try {
        args = JSON.parse(raw);
    } catch {
        console.error(JSON.stringify({ error: "Invalid JSON in arguments" }));
        Deno.exit(1);
    }

    if (!args.url || typeof args.url !== "string") {
        console.error(
            JSON.stringify({ error: "Missing or invalid 'url' field" }),
        );
        Deno.exit(1);
    }

    const options = {
        url: args.url as string,
        output: (args.output as string) ?? "./cloned",
        depth: (args.depth as number) ?? 3,
        concurrency: (args.concurrency as number) ?? 6,
        delay: (args.delay as number) ?? 100,
        respect_robots: (args.respect_robots as boolean) ?? true,
        filter_patterns: (args.filter_patterns as string[]) ?? [],
        verbose: (args.verbose as boolean) ?? false,
        user_agent: (args.user_agent as string) ?? "ZNECloner/1.0",
        renderer: (args.renderer as string) ?? "static",
        browser_wait: (args.browser_wait as number) ?? 2000,
    };

    try {
        const result = await run_clone(options);
        console.log(JSON.stringify(result));
    } catch (err) {
        const message =
            err instanceof Error
                ? err.message
                : typeof err === "string"
                  ? err
                  : String(err);
        console.error(JSON.stringify({ error: message }));
        Deno.exit(1);
    }
}

if (import.meta.main) main();
