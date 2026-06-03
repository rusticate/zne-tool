import { XMLParser, XMLBuilder } from "fast-xml-parser";
import type { url_state } from "./url.ts";
import { url_resolve, is_internal, get_local_path } from "./url.ts";

const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: false,
    allowBooleanAttributes: true,
});

const builder = new XMLBuilder({
    ignoreAttributes: false,
    preserveOrder: false,
    format: true,
});

/**
 * @param xml - the sitemap xml string
 * @param base - the base url for resolving
 */
export function parse_sitemap_urls(xml: string, base: URL): URL[] {
    const urls: URL[] = [];
    let parsed: any;
    try {
        parsed = parser.parse(xml);
    } catch {
        return urls;
    }

    const urlset = parsed.urlset ?? parsed;
    if (urlset.url) {
        const entries = Array.isArray(urlset.url) ? urlset.url : [urlset.url];
        for (const entry of entries) {
            if (!entry.loc) continue;
            try {
                urls.push(new URL(entry.loc, base));
            } catch {
                /* skip */
            }
        }
    }
    if (urlset.sitemap) {
        const sitemaps = Array.isArray(urlset.sitemap)
            ? urlset.sitemap
            : [urlset.sitemap];
        for (const sm of sitemaps) {
            if (!sm.loc) continue;
            try {
                urls.push(new URL(sm.loc, base));
            } catch {
                /* skip */
            }
        }
    }
    return urls;
}

/**
 * @param xml - the sitemap xml string
 * @param base - the base url for resolving
 * @param url_state - the url state for path mapping
 */
export function rewrite_sitemap(
    xml: string,
    base: URL,
    url_state: url_state,
): string {
    let parsed: any;
    try {
        parsed = parser.parse(xml);
    } catch {
        return xml;
    }

    const urlset = parsed.urlset ?? parsed;
    if (urlset.url) {
        const entries = Array.isArray(urlset.url) ? urlset.url : [urlset.url];
        for (const entry of entries) {
            if (!entry.loc) continue;
            const resolved = url_resolve(base, entry.loc);
            if (resolved && is_internal(url_state, resolved)) {
                entry.loc = get_local_path(url_state, resolved);
            }
        }
    }
    try {
        return builder.build({ urlset });
    } catch {
        return xml;
    }
}

/**
 * @param xml - the feed xml string
 * @param base - the base url for resolving
 * @param url_state - the url state for path mapping
 */
export function rewrite_feed(
    xml: string,
    base: URL,
    url_state: url_state,
): string {
    let parsed: any;
    try {
        parsed = parser.parse(xml);
    } catch {
        return xml;
    }

    if (parsed.rss?.channel) {
        const ch = parsed.rss.channel;
        rewrite_feed_link(ch, "link", base, url_state);
        if (ch.item) {
            const items = Array.isArray(ch.item) ? ch.item : [ch.item];
            for (const item of items)
                rewrite_feed_link(item, "link", base, url_state);
        }
    }
    if (parsed.feed) {
        const feed = parsed.feed;
        if (feed.link?.href) {
            const resolved = url_resolve(base, feed.link.href);
            if (resolved && is_internal(url_state, resolved)) {
                feed.link.href = get_local_path(url_state, resolved);
            }
        }
        if (feed.entry) {
            const entries = Array.isArray(feed.entry)
                ? feed.entry
                : [feed.entry];
            for (const entry of entries) {
                if (!entry.link?.href) continue;
                const resolved = url_resolve(base, entry.link.href);
                if (resolved && is_internal(url_state, resolved)) {
                    entry.link.href = get_local_path(url_state, resolved);
                }
            }
        }
    }

    try {
        return builder.build(parsed);
    } catch {
        return xml;
    }
}

function rewrite_feed_link(
    obj: any,
    key: string,
    base: URL,
    url_state: url_state,
): void {
    if (!obj[key]) return;
    const resolved = url_resolve(base, obj[key]);
    if (resolved && is_internal(url_state, resolved)) {
        obj[key] = get_local_path(url_state, resolved);
    }
}
