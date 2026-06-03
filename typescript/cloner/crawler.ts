import * as cheerio from "cheerio";
import { parse as parse_html } from "node-html-parser";
import type { resource, resource_type } from "./types.ts";
import type { url_state } from "./url.ts";
import { url_normalize, url_resolve, classify_resource } from "./url.ts";
import { extract_framework_data } from "./frameworks.ts";

const SKIP = ["data:", "blob:", "javascript:", "mailto:", "tel:", "#"];

function should_skip(href: string): boolean {
    if (!href || href.trim() === "") return true;
    for (const prefix of SKIP) {
        if (href.startsWith(prefix)) return true;
    }
    return false;
}

/**
 * @param html - the html string to extract links from
 * @param base - the base url for resolving relative links
 * @param url_state - the url state for normalization
 */
export function extract_links(
    html: string,
    base: URL,
    url_state: url_state,
): resource[] {
    const resources: resource[] = [];
    const seen = new Set<string>();

    const add = (href: string | undefined, type: resource_type) => {
        if (!href || should_skip(href)) return;
        const resolved = url_resolve(base, href);
        if (!resolved) return;
        if (resolved.protocol !== "http:" && resolved.protocol !== "https:")
            return;
        const key = url_normalize(resolved.href);
        if (seen.has(key)) return;
        seen.add(key);
        resources.push({
            url: resolved,
            type,
            depth: 0,
            parent_url: base.href,
        });
    };

    try {
        extract_cheerio(html, base, url_state, add);
    } catch {
        extract_fallback(html, base, add);
    }

    extract_next_data(html, base, add);
    extract_framework_data(html, base, add);

    return resources;
}

function extract_cheerio(
    html: string,
    base: URL,
    url_state: url_state,
    add: (href: string | undefined, type: resource_type) => void,
): void {
    const $ = cheerio.load(html);

    $("a[href]").each((_, el) => add($(el).attr("href"), "html"));

    $('link[rel="stylesheet"], link[rel="preload"][as="style"]').each((_, el) =>
        add($(el).attr("href"), "css"),
    );

    $("script[src]").each((_, el) => add($(el).attr("src"), "javascript"));

    $("img[src]").each((_, el) => add($(el).attr("src"), "image"));

    $("img[srcset], source[srcset]").each((_, el) => {
        const srcset = $(el).attr("srcset") ?? "";
        for (const entry of srcset.split(",")) {
            const url = entry.trim().split(/\s+/)[0];
            if (url) add(url, "image");
        }
    });

    $('[style*="background"]').each((_, el) => {
        const style = $(el).attr("style") ?? "";
        for (const match of style.matchAll(/url\(\s*['"]?(.*?)['"]?\s*\)/gi)) {
            add(match[1], "image");
        }
    });

    $(
        'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"], link[rel="manifest"]',
    ).each((_, el) => add($(el).attr("href"), "image"));

    $(
        'link[rel="preload"], link[rel="prefetch"], link[rel="modulepreload"]',
    ).each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        const resolved = url_resolve(base, href);
        if (resolved) add(href, classify_resource(resolved));
    });

    $('link[rel="preload"][as="font"]').each((_, el) => {
        add($(el).attr("href"), "font");
    });

    $("video[src], video source[src]").each((_, el) =>
        add($(el).attr("src"), "video"),
    );
    $("audio[src], audio source[src]").each((_, el) =>
        add($(el).attr("src"), "audio"),
    );

    $("object[data]").each((_, el) => add($(el).attr("data"), "other"));
    $("embed[src]").each((_, el) => add($(el).attr("src"), "other"));
    $("iframe[src]").each((_, el) => add($(el).attr("src"), "html"));

    $('meta[http-equiv="refresh"]').each((_, el) => {
        const content = $(el).attr("content") ?? "";
        const match = content.match(/url=(.+)/i);
        if (match) add(match[1], "html");
    });
}

function extract_fallback(
    html: string,
    base: URL,
    add: (href: string | undefined, type: resource_type) => void,
): void {
    const root = parse_html(html);
    for (const a of root.querySelectorAll("a[href]")) {
        add(a.getAttribute("href"), "html");
    }
    for (const img of root.querySelectorAll("img[src]")) {
        add(img.getAttribute("src"), "image");
    }
}

function extract_next_data(
    html: string,
    base: URL,
    add: (href: string | undefined, type: resource_type) => void,
): void {
    const m = html.match(
        /<script\s+id\s*=\s*["']__NEXT_DATA__["'][^>]*>\s*([\s\S]*?)\s*<\/script>/,
    );
    if (!m) return;
    try {
        const data = JSON.parse(m[1]);
        const build_id = data?.buildId;
        if (build_id && typeof build_id === "string") {
            add(`/_next/static/${build_id}/_buildManifest.js`, "javascript");
            add(`/_next/static/${build_id}/_ssgManifest.js`, "javascript");
        }
        const page = data?.page;
        if (page && typeof page === "string") {
            const resolved = url_resolve(base, page);
            if (resolved) add(page, "html");
        }
        crawl_json_for_urls(data?.props?.pageProps, base, add, 3);
    } catch {
        /* */
    }
}

function crawl_json_for_urls(
    obj: unknown,
    base: URL,
    add: (href: string | undefined, type: resource_type) => void,
    depth: number,
): void {
    if (depth <= 0 || !obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
        for (const item of obj) crawl_json_for_urls(item, base, add, depth - 1);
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
                    (resolved.protocol === "http:" ||
                        resolved.protocol === "https:")
                ) {
                    add(val, classify_resource(resolved));
                }
            }
        }
        if (val && typeof val === "object") {
            crawl_json_for_urls(val, base, add, depth - 1);
        }
    }
}
