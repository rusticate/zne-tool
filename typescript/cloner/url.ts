import normalizeUrl from "normalize-url";
import { extname } from "@std/path";
import { contentType as get_media_type } from "@std/media-types";
import { lookup as mime_lookup } from "mime-types";
import type { resource_type } from "./types.ts";

export interface url_state {
    base: URL;
    mapping: Map<string, string>;
}

export function url_create(base: URL): url_state {
    return { base, mapping: new Map() };
}

export function is_same_domain(state: url_state, url: URL): boolean {
    return url.hostname === state.base.hostname;
}

export function is_internal(state: url_state, url: URL): boolean {
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return url.hostname === state.base.hostname;
}

export function url_normalize(url: string): string {
    return normalizeUrl(url, {
        stripHash: true,
        removeTrailingSlash: true,
        stripAuthentication: false,
        stripProtocol: false,
    });
}

export function url_resolve(base: URL, href: string): URL | null {
    try {
        return new URL(href, base);
    } catch {
        return null;
    }
}

export function get_local_path(state: url_state, url: URL): string {
    const key = url_normalize(url.href);
    const existing = state.mapping.get(key);
    if (existing) return existing;

    let pathname = url.pathname;
    if (pathname === "/" || pathname === "") pathname = "/index.html";
    if (!extname(pathname)) pathname += "/index.html";

    const local_path = pathname.startsWith("/") ? pathname.slice(1) : pathname;
    state.mapping.set(key, local_path);
    return local_path;
}

export function register_url(
    state: url_state,
    url: URL,
    local_path: string,
): void {
    state.mapping.set(url_normalize(url.href), local_path);
}

export function classify_resource(url: URL): resource_type {
    const path = url.pathname;
    if (path.startsWith("/_next/data/")) return "document";
    if (path.startsWith("/_next/image")) return "image";

    const ext = extname(path).toLowerCase();
    const map: Record<string, resource_type> = {
        ".html": "html",
        ".htm": "html",
        ".xhtml": "html",
        ".css": "css",
        ".js": "javascript",
        ".mjs": "javascript",
        ".cjs": "javascript",
        ".jpg": "image",
        ".jpeg": "image",
        ".png": "image",
        ".gif": "image",
        ".svg": "image",
        ".webp": "image",
        ".ico": "image",
        ".avif": "image",
        ".apng": "image",
        ".woff": "font",
        ".woff2": "font",
        ".ttf": "font",
        ".otf": "font",
        ".eot": "font",
        ".mp4": "video",
        ".webm": "video",
        ".ogg": "video",
        ".mp3": "audio",
        ".wav": "audio",
        ".flac": "audio",
        ".aac": "audio",
        ".pdf": "document",
        ".doc": "document",
        ".docx": "document",
        ".xml": "document",
        ".json": "document",
        ".map": "other",
    };
    if (map[ext]) return map[ext];

    const mime = get_media_type(url.pathname) ?? mime_lookup(url.pathname);
    if (!mime) return "other";
    if (mime.includes("html")) return "html";
    if (mime.includes("css")) return "css";
    if (mime.includes("javascript")) return "javascript";
    if (mime.includes("image")) return "image";
    if (mime.includes("font")) return "font";
    if (mime.includes("video")) return "video";
    if (mime.includes("audio")) return "audio";
    if (mime.includes("pdf") || mime.includes("document")) return "document";
    return "other";
}
