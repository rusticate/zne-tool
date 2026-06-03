import * as cheerio from "cheerio";
import type { url_state } from "./url.ts";
import { url_resolve, is_internal, get_local_path } from "./url.ts";

/**
 * @param html - the html string to rewrite
 * @param page_url - the url of the page being rewritten
 * @param url_state - the url state for path mapping
 */
export function rewrite_html(
    html: string,
    page_url: URL,
    url_state: url_state,
): string {
    const $ = cheerio.load(html);

    $("a[href]").each((_, el) => {
        const href = $(el).attr("href")!;
        if (
            href.startsWith("#") ||
            href.startsWith("javascript:") ||
            href.startsWith("mailto:")
        )
            return;
        const resolved = url_resolve(page_url, href);
        if (!resolved) return;
        if (is_internal(url_state, resolved)) {
            $(el).attr("href", get_local_path(url_state, resolved));
        }
    });

    $('link[rel="stylesheet"]').each((_, el) => {
        rewrite_attr($, $(el), "href", page_url, url_state);
    });

    $("script[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("img[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("img[srcset], source[srcset]").each((_, el) => {
        const srcset = $(el).attr("srcset");
        if (!srcset) return;
        const new_srcset = srcset
            .split(",")
            .map((entry) => {
                const parts = entry.trim().split(/\s+/);
                const url = parts[0]!;
                const desc = parts.slice(1).join(" ");
                const resolved = url_resolve(page_url, url);
                if (!resolved || !is_internal(url_state, resolved))
                    return entry;
                const local = get_local_path(url_state, resolved);
                return desc ? `${local} ${desc}` : local;
            })
            .join(", ");
        $(el).attr("srcset", new_srcset);
    });

    $(
        'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"], link[rel="manifest"]',
    ).each((_, el) => {
        rewrite_attr($, $(el), "href", page_url, url_state);
    });

    $(
        'link[rel="preload"], link[rel="prefetch"], link[rel="modulepreload"]',
    ).each((_, el) => {
        rewrite_attr($, $(el), "href", page_url, url_state);
    });

    $("video[src], video source[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("audio[src], audio source[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("object[data]").each((_, el) => {
        rewrite_attr($, $(el), "data", page_url, url_state);
    });

    $("embed[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("iframe[src]").each((_, el) => {
        rewrite_attr($, $(el), "src", page_url, url_state);
    });

    $("[style]").each((_, el) => {
        const style = $(el).attr("style") ?? "";
        $(el).attr("style", rewrite_inline_css(style, page_url, url_state));
    });

    $("style").each((_, el) => {
        const css = $(el).html() ?? "";
        $(el).html(rewrite_inline_css(css, page_url, url_state));
    });

    return $.html();
}

function rewrite_attr(
    $: cheerio.CheerioAPI,
    el: cheerio.Cheerio<cheerio.Element>,
    attr: string,
    page_url: URL,
    url_state: url_state,
): void {
    const value = el.attr(attr);
    if (
        !value ||
        value.startsWith("data:") ||
        value.startsWith("blob:") ||
        value.startsWith("javascript:") ||
        value.startsWith("#")
    )
        return;
    const resolved = url_resolve(page_url, value);
    if (!resolved || !is_internal(url_state, resolved)) return;
    el.attr(attr, get_local_path(url_state, resolved));
}

function rewrite_inline_css(
    css: string,
    base: URL,
    url_state: url_state,
): string {
    return css.replace(
        /url\(\s*['"]?(.*?)['"]?\s*\)/gi,
        (match, url_path: string) => {
            const resolved = url_resolve(base, url_path);
            if (!resolved || !is_internal(url_state, resolved)) return match;
            return `url('${get_local_path(url_state, resolved)}')`;
        },
    );
}
